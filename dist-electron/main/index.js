import { createRequire } from "node:module";
import { BrowserWindow, Menu, Notification, Tray, app, clipboard, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme, net, safeStorage, screen, session, shell } from "electron";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs/promises";
import fsSync, { appendFileSync, createWriteStream, existsSync, watch } from "node:fs";
import path from "node:path";
import os from "node:os";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parse } from "yaml";
import net$1 from "node:net";
import { chromium } from "playwright-core";
import { ProxyAgent } from "proxy-agent";
import crypto from "node:crypto";
import readline from "node:readline";
//#region electron/main/update-package.ts
var NSIS_MARKER = Buffer.from("Nullsoft", "ascii");
var INSTALLER_HEADER_BYTES = 2 * 1024 * 1024;
var INSTALLER_VERSION_PATTERN = /(?:^|[_-])v?(\d+\.\d+\.\d+)(?:[_-]|\.)/i;
function isNsisInstallerHeader(header) {
	return header.includes(NSIS_MARKER);
}
function versionFromInstallerFileName(fileName) {
	return path.basename(fileName || "").match(INSTALLER_VERSION_PATTERN)?.[1] ?? null;
}
/**
* 后端发布记录和实际安装包文件名必须指向同一个版本。
* 版本不一致会让客户端升级后仍被判定为旧版本，从而反复安装。
*/
function assertInstallerVersionMatches(fileName, version) {
	const declaredVersion = String(version || "").trim().replace(/^v/i, "");
	const packageVersion = versionFromInstallerFileName(fileName);
	if (!declaredVersion || !packageVersion) return;
	if (packageVersion !== declaredVersion) throw new Error(`更新包版本不一致：发布记录为 ${declaredVersion}，安装包文件名为 ${packageVersion}。请重新上传对应版本的 Setup.exe。`);
}
/**
* electron-builder 的 NSIS 安装器包含 Nullsoft 标记。
* win-unpacked 下直接运行的主程序是普通 Electron 可执行文件，不能用于静默升级。
*/
async function assertNsisInstaller(filePath) {
	if (path.extname(filePath).toLowerCase() !== ".exe") throw new Error("Windows 更新包必须是 NSIS 安装程序（.exe）");
	const handle = await fs.open(filePath, "r");
	try {
		const header = Buffer.allocUnsafe(INSTALLER_HEADER_BYTES);
		const { bytesRead } = await handle.read(header, 0, header.length, 0);
		if (!isNsisInstallerHeader(header.subarray(0, bytesRead))) throw new Error("更新包不是 NSIS 安装程序。请发布 electron-builder 生成的 Setup.exe，不要发布 win-unpacked 目录中的主程序 exe。");
	} finally {
		await handle.close();
	}
}
//#endregion
//#region electron/main/update.ts
var UpdateCheckError = class extends Error {
	code;
	constructor(message, code) {
		super(message);
		this.name = "UpdateCheckError";
		this.code = code;
	}
};
function errorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}
var activeDownloadTempPath = null;
var downloadController = null;
var isDownloading = false;
var pendingInstallerLaunched = false;
var updateHandlersRegistered = false;
function normalizeVersion(value) {
	return String(value ?? "").trim().replace(/^v/i, "");
}
function compareVersions(a, b) {
	const left = normalizeVersion(a).split(".").map((part) => Number.parseInt(part, 10) || 0);
	const right = normalizeVersion(b).split(".").map((part) => Number.parseInt(part, 10) || 0);
	const length = Math.max(left.length, right.length);
	for (let index = 0; index < length; index += 1) {
		const leftPart = left[index] ?? 0;
		const rightPart = right[index] ?? 0;
		if (leftPart > rightPart) return 1;
		if (leftPart < rightPart) return -1;
	}
	return 0;
}
function platformName() {
	if (process.platform === "darwin") return "mac";
	if (process.platform === "linux") return "linux";
	return "win";
}
function joinUrl(base, url) {
	return `${String(base).replace(/\/+$/, "")}/${String(url).replace(/^\/+/, "")}`;
}
/**
* 允许的更新下载主机（精确匹配，不放行任意子域）。
* 默认只允许 `0i0.com.cn` 本身；如下载包实际托管在其它主机
* （例如 api 子域），必须通过环境变量显式配置其精确主机名：
* `VITE_API_BASE_URL` / `VITE_ATTACH_BASE_URL` 的 host，或
* `UPDATE_ALLOWED_HOSTS`（逗号分隔的主机名列表）。
* 渲染进程传入的 attachBase 不作为白名单来源，避免被篡改的页面自证。
*/
var DEFAULT_UPDATE_ALLOWED_HOSTS = ["0i0.com.cn"];
function readEnvironmentValue$1(name) {
	if (process.env[name] !== void 0) return String(process.env[name]);
	const key = Object.keys(process.env).find((item) => item.toLowerCase() === name.toLowerCase());
	return key ? String(process.env[key] ?? "") : "";
}
function allowedUpdateHosts() {
	const hosts = new Set(DEFAULT_UPDATE_ALLOWED_HOSTS);
	for (const name of ["VITE_API_BASE_URL", "VITE_ATTACH_BASE_URL"]) {
		const configured = readEnvironmentValue$1(name).trim();
		if (!configured) continue;
		try {
			const parsed = new URL(configured);
			if (parsed.hostname) hosts.add(parsed.hostname.toLowerCase());
		} catch {}
	}
	for (const item of readEnvironmentValue$1("UPDATE_ALLOWED_HOSTS").split(",")) {
		const host = item.trim().toLowerCase();
		if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) hosts.add(host);
	}
	return [...hosts];
}
function isAllowedUpdateHost(hostname) {
	return allowedUpdateHosts().includes(hostname.toLowerCase());
}
/**
* 已安装版 exe 的候选路径（不再写死盘符/目录）。
* 顺序：env 显式指定 > 当前 exe 所在目录 > NSIS per-user/per-machine
* 默认安装目录。用户在安装器里自选的目录无法从这里推断，
* 那种情况当前 exe 目录本身就是安装目录，无需额外探测；
* 从旧副本运行时如需指向自选目录，设置 UPDATE_INSTALLED_EXE。
*/
function installedExeCandidates() {
	const candidates = [];
	const configured = readEnvironmentValue$1("UPDATE_INSTALLED_EXE").trim();
	if (configured) candidates.push(configured);
	let currentExe = "";
	try {
		currentExe = app.getPath("exe");
	} catch {
		currentExe = process.execPath || "";
	}
	const exeNames = /* @__PURE__ */ new Set();
	if (currentExe) exeNames.add(path.basename(currentExe));
	exeNames.add("0i0.exe");
	const dirs = [];
	if (currentExe) dirs.push(path.dirname(currentExe));
	const localAppData = readEnvironmentValue$1("LOCALAPPDATA").trim();
	if (localAppData) {
		dirs.push(path.join(localAppData, "Programs", "0i0 Studio"));
		dirs.push(path.join(localAppData, "Programs", "0i0"));
	}
	for (const name of ["ProgramFiles", "ProgramFiles(x86)"]) {
		const base = readEnvironmentValue$1(name).trim();
		if (!base) continue;
		dirs.push(path.join(base, "0i0 Studio"));
		dirs.push(path.join(base, "0i0"));
	}
	for (const dir of dirs) for (const exeName of exeNames) candidates.push(path.join(dir, exeName));
	const currentKey = currentExe ? path.resolve(currentExe).toLowerCase() : "";
	const seen = /* @__PURE__ */ new Set();
	return candidates.filter((candidate) => {
		const key = path.resolve(candidate).toLowerCase();
		if (key === currentKey || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
function productVersionOf(filePath) {
	return new Promise((resolve) => {
		execFile("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			`$item = Get-Item -LiteralPath '${filePath.replaceAll("'", "''")}' -ErrorAction Stop; $item.VersionInfo.ProductVersion`
		], {
			windowsHide: true,
			timeout: 5e3,
			encoding: "utf8"
		}, (error, stdout) => {
			if (error) {
				resolve("");
				return;
			}
			resolve(normalizeVersion(String(stdout ?? "").trim()));
		});
	});
}
/**
* 发现“旧实例抢占了新安装版”的情况：在候选安装路径里找版本更高
* 的已安装 exe。候选路径见 installedExeCandidates，不写死安装目录。
*/
async function newerInstalledVersion(currentVersion) {
	if (process.platform !== "win32") return null;
	for (const candidate of installedExeCandidates()) {
		try {
			await fs.access(candidate);
		} catch {
			continue;
		}
		const version = await productVersionOf(candidate);
		if (version && compareVersions(version, currentVersion) > 0) return {
			path: candidate,
			version
		};
	}
	return null;
}
async function launchNewerInstalledVersion() {
	const installed = await newerInstalledVersion(app.getVersion());
	if (!installed) return false;
	await new Promise((resolve, reject) => {
		const child = spawn(installed.path, [], {
			detached: true,
			stdio: "ignore",
			windowsHide: false
		});
		child.once("error", reject);
		child.once("spawn", () => {
			child.unref();
			resolve();
		});
	});
	setTimeout(() => app.quit(), 300);
	return true;
}
/**
* 更新包地址校验：必须 https，且主机在允许列表内。
* 任何来自渲染进程 / 服务端的下载地址都要过这里。
*/
function assertAllowedUpdateUrl(rawUrl) {
	const value = String(rawUrl ?? "").trim();
	if (!value) throw new Error("更新包下载地址不能为空");
	let parsed;
	try {
		parsed = new URL(value);
	} catch {
		throw new Error(`更新包下载地址无效：${value}`);
	}
	const isDevLoopback = !app.isPackaged && parsed.protocol === "http:" && [
		"127.0.0.1",
		"localhost",
		"::1"
	].includes(parsed.hostname);
	if (parsed.protocol !== "https:" && !isDevLoopback) throw new Error(`更新包下载地址必须使用 https：${value}`);
	if (!isDevLoopback && !isAllowedUpdateHost(parsed.hostname)) throw new Error(`更新包下载主机不在允许列表内：${parsed.hostname}`);
	return parsed.toString();
}
function resolveDownloadUrl(installUrl, attachBase) {
	if (/^https?:\/\//i.test(installUrl)) return installUrl;
	return joinUrl(attachBase || "", installUrl);
}
function pendingUpdateDir() {
	return path.join(app.getPath("userData"), "pending-update");
}
function pendingUpdateMetaPath() {
	return path.join(pendingUpdateDir(), "pending.json");
}
function safeFileName(value) {
	return path.basename(value || "").replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").trim() || `0i0-update-${Date.now()}.exe`;
}
async function readPendingUpdate() {
	try {
		const raw = await fs.readFile(pendingUpdateMetaPath(), "utf8");
		const parsed = JSON.parse(raw);
		if (!parsed?.filePath || !parsed?.version) return null;
		return parsed;
	} catch {
		return null;
	}
}
async function clearPendingUpdate() {
	await fs.rm(pendingUpdateMetaPath(), { force: true }).catch(() => {});
}
async function writePendingUpdate(pending) {
	await fs.mkdir(pendingUpdateDir(), { recursive: true });
	await fs.writeFile(pendingUpdateMetaPath(), JSON.stringify(pending, null, 2), "utf8");
}
/**
* 更新安装必须保留 NSIS 安装界面，由用户确认安装位置和完成安装。
* 不要传入 `/S`，否则安装器会在应用退出时静默完成安装。
*/
async function spawnInstaller(filePath) {
	const args = ["--updated", "--force-run"];
	if (process.platform === "win32") await assertNsisInstaller(filePath);
	return new Promise((resolve, reject) => {
		const child = spawn(filePath, args, {
			detached: true,
			stdio: "ignore",
			windowsHide: false
		});
		child.once("error", reject);
		child.once("spawn", () => {
			child.unref();
			resolve();
		});
	});
}
async function launchInstallerOnce(filePath) {
	if (pendingInstallerLaunched) return;
	pendingInstallerLaunched = true;
	try {
		await spawnInstaller(filePath);
	} catch (error) {
		pendingInstallerLaunched = false;
		throw error;
	}
}
async function fetchLatestVersion(endpoints) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 15e3);
	try {
		const url = `${joinUrl(endpoints.apiBase, "app/version/latest")}?platform=${encodeURIComponent(platformName())}`;
		const response = await net.fetch(url, {
			headers: { Accept: "application/json" },
			signal: controller.signal
		});
		const text = await response.text();
		let envelope = {};
		try {
			envelope = text ? JSON.parse(text) : {};
		} catch {
			envelope = {};
		}
		if (response.status === 404) {
			console.warn(`[update] 版本接口不存在（${url}）`);
			return null;
		}
		if (!response.ok) throw new UpdateCheckError(envelope?.info || envelope?.message || `检查更新失败（HTTP ${response.status}）`, "server");
		const businessStatus = Number(envelope?.status ?? response.status);
		if (businessStatus !== 0 && businessStatus !== 200) throw new UpdateCheckError(envelope?.info || envelope?.message || "检查更新失败", "server");
		const payload = envelope?.data ?? envelope;
		if (!payload?.version) {
			if (envelope?.data !== null || envelope?.status === void 0) console.warn(`[update] 版本接口未返回可用的版本数据（${url}）：${text.slice(0, 200)}`);
			return null;
		}
		return payload;
	} finally {
		clearTimeout(timer);
	}
}
async function downloadPackage(event, options) {
	if (isDownloading) return;
	isDownloading = true;
	downloadController = new AbortController();
	const directory = pendingUpdateDir();
	await fs.mkdir(directory, { recursive: true });
	const fileName = safeFileName(options.fileName || "");
	const finalPath = path.join(directory, fileName);
	const temporaryPath = `${finalPath}.download`;
	activeDownloadTempPath = temporaryPath;
	await fs.rm(temporaryPath, { force: true }).catch(() => {});
	try {
		const downloadUrl = assertAllowedUpdateUrl(options.url);
		const response = await net.fetch(downloadUrl, { signal: downloadController.signal });
		if (!response.ok || !response.body) throw new Error(`下载更新失败（HTTP ${response.status}）`);
		const total = Number(response.headers.get("content-length") || 0);
		let received = 0;
		const source = Readable.fromWeb(response.body);
		source.on("data", (chunk) => {
			const chunkLength = Buffer.byteLength(chunk);
			received += chunkLength;
			event.sender.send("update:download-progress", {
				bytesPerSecond: 0,
				delta: chunkLength,
				percent: total > 0 ? received / total * 100 : 0,
				total,
				transferred: received
			});
		});
		await pipeline(source, createWriteStream(temporaryPath));
		if (total > 0) {
			const stat = await fs.stat(temporaryPath);
			if (stat.size !== total || received !== total) throw new Error(`更新包大小校验失败：期望 ${total} 字节，实际 ${stat.size} 字节`);
		}
		await fs.rm(finalPath, { force: true }).catch(() => {});
		await fs.rename(temporaryPath, finalPath);
		assertInstallerVersionMatches(fileName, options.version);
		if (process.platform === "win32") await assertNsisInstaller(finalPath);
		await writePendingUpdate({
			createdAt: (/* @__PURE__ */ new Date()).toISOString(),
			fileName,
			filePath: finalPath,
			version: normalizeVersion(options.version)
		});
		event.sender.send("update:downloaded", {
			filePath: finalPath,
			autoLaunchInstaller: Boolean(options.autoLaunchInstaller)
		});
		if (options.autoLaunchInstaller && process.platform === "win32") {
			await launchInstallerOnce(finalPath);
			setTimeout(() => app.quit(), 300);
		}
	} catch (error) {
		await fs.rm(temporaryPath, { force: true }).catch(() => {});
		if (error?.name === "AbortError") return;
		event.sender.send("update:error", { message: error instanceof Error ? error.message : String(error) });
	} finally {
		activeDownloadTempPath = null;
		downloadController = null;
		isDownloading = false;
	}
}
async function launchPendingInstaller() {
	if (!app.isPackaged || process.platform !== "win32") return false;
	const pending = await readPendingUpdate();
	if (!pending) return false;
	try {
		assertInstallerVersionMatches(pending.fileName, pending.version);
	} catch (error) {
		console.error("[update] 待安装包版本不一致，已丢弃:", error);
		await clearPendingUpdate();
		await fs.rm(pending.filePath, { force: true }).catch(() => {});
		return false;
	}
	try {
		await fs.access(pending.filePath);
	} catch {
		await clearPendingUpdate();
		return false;
	}
	if (compareVersions(pending.version, app.getVersion()) <= 0) {
		await clearPendingUpdate();
		await fs.rm(pending.filePath, { force: true }).catch(() => {});
		return false;
	}
	try {
		await launchInstallerOnce(pending.filePath);
		return true;
	} catch (error) {
		console.error("[update] 无法启动待安装更新，已丢弃无效安装包:", error);
		await clearPendingUpdate();
		await fs.rm(pending.filePath, { force: true }).catch(() => {});
		return false;
	}
}
/**
* 待安装更新在下一次启动时显示安装器，不再静默安装。
* 返回值表示安装程序是否已经成功启动，调用方需要退出当前应用。
*/
async function installPendingUpdateOnBoot() {
	const launched = await launchPendingInstaller();
	if (launched) setTimeout(() => app.quit(), 300);
	return launched;
}
/**
* 用户下载更新后直接退出应用时，也要显示安装器，而不是等到下次启动。
* 已由“立即安装”或强制更新启动的安装器不会再次打开。
*/
async function installPendingUpdateOnQuit() {
	return launchPendingInstaller();
}
/**
* 对比服务端最新版本与本地版本，返回可直接序列化给渲染进程的结果。
*
* 注意：安装包版本校验只在“确实存在更高版本”时进行。
* 历史脏数据（发布记录版本与安装包文件名版本不一致）不应阻断
* “已是最新版本”的判断，更不能以异常形式被自动检查静默吞掉。
*/
async function checkForUpdate(endpoints) {
	const currentVersion = app.getVersion();
	const installed = await newerInstalledVersion(currentVersion);
	if (installed) return {
		installedPath: installed.path,
		installedVersion: installed.version,
		update: false,
		version: currentVersion
	};
	let latest = null;
	try {
		latest = await fetchLatestVersion(endpoints);
	} catch (error) {
		const reason = errorMessage(error);
		console.error("[update] 检查更新失败：", reason);
		return {
			code: error instanceof UpdateCheckError && error.code === "server" ? "server" : "network",
			error: `检查更新失败：${reason}`,
			update: false,
			version: currentVersion
		};
	}
	if (!latest?.version) return {
		update: false,
		version: currentVersion
	};
	const serverVersion = normalizeVersion(latest.version);
	if (compareVersions(serverVersion, currentVersion) <= 0) return {
		newVersion: serverVersion,
		update: false,
		version: currentVersion
	};
	try {
		assertInstallerVersionMatches(latest.file_name || "", serverVersion);
	} catch (error) {
		const reason = errorMessage(error);
		console.error("[update] 服务端版本记录不可用：", reason);
		return {
			code: "package",
			error: `检测到新版本 v${serverVersion}，但服务端安装包信息有误，已暂停更新，请联系管理员。（${reason}）`,
			newVersion: serverVersion,
			update: false,
			version: currentVersion
		};
	}
	return {
		file_name: latest.file_name || "",
		file_size: Number(latest.file_size || 0),
		install_url: latest.install_url || "",
		is_force: Boolean(Number(latest.is_force ?? 0)),
		newVersion: serverVersion,
		update: true,
		update_log: latest.update_log || "",
		version: currentVersion
	};
}
function update(win, guardSender) {
	if (!updateHandlersRegistered) {
		registerUpdateHandlers(guardSender);
		updateHandlersRegistered = true;
	}
	win.webContents.once("destroyed", () => {
		downloadController?.abort();
		downloadController = null;
		isDownloading = false;
	});
}
function registerUpdateHandlers(guardSender) {
	const guard = (event, channel) => {
		guardSender?.(event, channel);
	};
	ipcMain.handle("update:check", async (event, endpoints) => {
		guard(event, "update:check");
		return checkForUpdate(endpoints);
	});
	ipcMain.handle("update:start-download", async (event, options) => {
		guard(event, "update:start-download");
		if (!options?.url) throw new Error("更新包下载地址不能为空");
		let downloadUrl;
		try {
			downloadUrl = assertAllowedUpdateUrl(resolveDownloadUrl(options.url, options.attachBase || ""));
		} catch (error) {
			event.sender.send("update:error", { message: errorMessage(error) });
			return;
		}
		await downloadPackage(event, {
			autoLaunchInstaller: options.autoLaunchInstaller,
			fileName: options.fileName,
			url: downloadUrl,
			version: normalizeVersion(options.version) || normalizeVersion(options.fileName) || String(Date.now())
		});
	});
	ipcMain.handle("update:cancel-download", async (event) => {
		guard(event, "update:cancel-download");
		downloadController?.abort();
		downloadController = null;
		isDownloading = false;
		if (activeDownloadTempPath) await fs.rm(activeDownloadTempPath, { force: true }).catch(() => {});
		activeDownloadTempPath = null;
		return true;
	});
	ipcMain.handle("update:launch-installed", async (event) => {
		guard(event, "update:launch-installed");
		return launchNewerInstalledVersion();
	});
	ipcMain.handle("update:install", async (event, options) => {
		guard(event, "update:install");
		const pending = await readPendingUpdate();
		if (!pending?.filePath) throw new Error("没有可安装的更新包");
		if (options?.filePath && path.resolve(options.filePath) !== path.resolve(pending.filePath)) throw new Error("安装包路径与已下载记录不一致，已拒绝安装");
		const filePath = pending.filePath;
		if (process.platform !== "win32") {
			await shell.openPath(filePath);
			return true;
		}
		await launchInstallerOnce(filePath);
		setTimeout(() => app.quit(), 300);
		return true;
	});
}
//#endregion
//#region electron/main/ipc-trust.ts
var devServerUrl;
var rendererIndexHtml = "";
var onDenied = null;
/** webContents.id -> 角色。窗口关闭时自动注销。 */
var trustedWindows = /* @__PURE__ */ new Map();
function configureTrustedIpc(options) {
	devServerUrl = options.devServerUrl || void 0;
	rendererIndexHtml = options.rendererIndexHtml;
	onDenied = options.onDenied ?? null;
}
/** 登记一个应用自有窗口；同一窗口重复登记以最新角色为准。 */
function registerTrustedAppWindow(window, role) {
	const contentsId = window.webContents.id;
	trustedWindows.set(contentsId, role);
	window.once("closed", () => {
		if (trustedWindows.get(contentsId) === role) trustedWindows.delete(contentsId);
	});
}
/**
* 判断一个 URL 是否属于应用自身的页面：
* 开发服务器同源，或打包后的 index.html 文件（精确路径，忽略 hash/query）。
*/
function isTrustedRendererUrl(rawUrl) {
	const value = String(rawUrl ?? "").trim();
	if (!value) return false;
	if (devServerUrl) try {
		return new URL(value).origin === new URL(devServerUrl).origin;
	} catch {
		return false;
	}
	if (!value.startsWith("file://") || !rendererIndexHtml) return false;
	try {
		const normalize = (item) => process.platform === "win32" ? item.toLowerCase() : item;
		return normalize(path.resolve(fileURLToPath(value))) === normalize(path.resolve(rendererIndexHtml));
	} catch {
		return false;
	}
}
/**
* 校验 IPC 发送方；不通过时抛错。
*
* 只接受已登记的自有窗口（默认主窗口）的主框架调用，且来源页面必须是
* 应用自身页面。被导航到外部网页的渲染进程、<webview> guest、
* 子框架的调用都会被拒绝。
*/
function assertTrustedIpcSender(event, channel, options = {}) {
	const roles = options.roles ?? ["main"];
	const sender = event.sender;
	if (!sender || sender.isDestroyed()) throw new Error(`IPC ${channel} 已拒绝：发送方不可用`);
	const role = trustedWindows.get(sender.id);
	if (!role || !roles.includes(role)) throw new Error(`IPC ${channel} 已拒绝：来源不是${roles.includes("main") && roles.length === 1 ? "主窗口" : "受信任的应用窗口"}`);
	const frame = event.senderFrame;
	if (!frame || frame.parent !== null) throw new Error(`IPC ${channel} 已拒绝：来源不是主框架`);
	const frameUrl = frame.url || sender.getURL();
	if (!isTrustedRendererUrl(frameUrl)) throw new Error(`IPC ${channel} 已拒绝：来源页面不可信（${frameUrl}）`);
}
/** 校验失败时返回错误信息（并记录诊断），通过时返回 null。 */
function trustedIpcSenderError(event, channel, options = {}) {
	try {
		assertTrustedIpcSender(event, channel, options);
		return null;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		onDenied?.(channel, message);
		return message;
	}
}
/**
* 拒绝时返回统一的 `{ ok:false, error }`，让工具类 IPC 保持原有返回形状；
* 通过时返回 null。
*/
function denyUntrustedSender(event, channel, options = {}) {
	const message = trustedIpcSenderError(event, channel, options);
	return message ? {
		ok: false,
		error: message
	} : null;
}
//#endregion
//#region electron/main/wechat-gateway.ts
/**
* 微信 Botclaw 网关（iLink Bot 协议，Electron 主进程）。
*
* 绑定与消息收发全部在桌面端完成：
* 二维码绑定 -> 长轮询收消息 -> 广播给渲染进程 -> 渲染进程调用 AI 后回发微信。
*
* 持久化文件位于 userData/wechat-gateway.json。
*/
var ILINK_BASE = "https://ilinkai.weixin.qq.com";
var GATEWAY_FILE = "wechat-gateway.json";
var MAX_SEEN_IDS = 2e3;
var EMPTY_SESSION = {
	status: "unbound",
	botToken: null,
	nickname: null,
	avatar: null,
	boundAt: null,
	qrDataUrl: null,
	qrToken: null,
	qrExpiresAt: null,
	serverManaged: false
};
var session$1 = { ...EMPTY_SESSION };
var conversationMap = {};
var pollingActive = false;
var pollingAbortController = null;
var getUpdatesBuf = "";
var lastError = null;
var handlersRegistered = false;
/** iLink 可能重复投递同一消息，按 message_id 去重，避免重复触发 AI 回复。 */
var seenMessageIds = /* @__PURE__ */ new Set();
/** 近期会话缓存：记录最近一条入站消息和回复 token，供主动发送定位收件人 */
var recentChats = /* @__PURE__ */ new Map();
function rememberChat(msg) {
	if (!msg.from) return;
	recentChats.set(msg.from, {
		id: msg.from,
		name: msg.from_name || msg.from,
		lastText: msg.text,
		lastTs: msg.ts,
		contextToken: msg.context_token
	});
	if (recentChats.size > 200) {
		const oldest = [...recentChats.values()].sort((a, b) => a.lastTs - b.lastTs)[0];
		if (oldest) recentChats.delete(oldest.id);
	}
}
function getStorePath() {
	return path.join(app.getPath("userData"), GATEWAY_FILE);
}
/**
* bot_token 是账号级凭据：落盘前用 Electron safeStorage 加密
*（Windows 走 DPAPI，绑定当前系统用户），读取时解密。
* 参考 electron/main/message-cache.ts；系统不支持加密时不落明文。
*/
var BOT_TOKEN_CIPHER_PREFIX = "safeStorage:v1:";
function encryptBotToken(token) {
	if (!token) return null;
	if (!safeStorage.isEncryptionAvailable()) {
		console.warn("[wechat] 当前系统不支持本地加密存储，bot_token 不落盘");
		return null;
	}
	try {
		return `${BOT_TOKEN_CIPHER_PREFIX}${safeStorage.encryptString(token).toString("base64")}`;
	} catch (error) {
		console.warn("[wechat] bot_token 加密失败，未落盘", error);
		return null;
	}
}
function decryptBotToken(value) {
	if (!value) return {
		token: null,
		legacyPlaintext: false
	};
	if (!value.startsWith(BOT_TOKEN_CIPHER_PREFIX)) return {
		token: value,
		legacyPlaintext: true
	};
	if (!safeStorage.isEncryptionAvailable()) return {
		token: null,
		legacyPlaintext: false
	};
	try {
		const encrypted = Buffer.from(value.slice(15), "base64");
		return {
			token: safeStorage.decryptString(encrypted),
			legacyPlaintext: false
		};
	} catch (error) {
		console.warn("[wechat] bot_token 解密失败，需要重新绑定", error);
		return {
			token: null,
			legacyPlaintext: false
		};
	}
}
async function loadStore() {
	try {
		const raw = await fs.readFile(getStorePath(), "utf8");
		const data = JSON.parse(raw);
		let needsMigrate = false;
		if (data.session) {
			const { botToken, ...rest } = data.session;
			const decrypted = decryptBotToken(typeof botToken === "string" ? botToken : null);
			needsMigrate = decrypted.legacyPlaintext;
			session$1 = {
				...EMPTY_SESSION,
				...rest,
				botToken: decrypted.token
			};
			if (session$1.botToken && session$1.status !== "error") session$1.status = "confirmed";
		}
		if (data.conversationMap) conversationMap = { ...data.conversationMap };
		if (typeof data.getUpdatesBuf === "string") getUpdatesBuf = data.getUpdatesBuf;
		if (needsMigrate) saveStore();
	} catch {}
}
async function saveStore() {
	const data = {
		session: {
			...session$1,
			botToken: encryptBotToken(session$1.botToken)
		},
		conversationMap,
		...getUpdatesBuf ? { getUpdatesBuf } : {}
	};
	const target = getStorePath();
	const tmpPath = `${target}.tmp`;
	await fs.mkdir(path.dirname(target), { recursive: true });
	await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
	await fs.rename(tmpPath, target);
}
function getGatewayStatus() {
	return {
		bound: session$1.status === "confirmed",
		nickname: session$1.nickname,
		avatar: session$1.avatar,
		polling: pollingActive,
		serverManaged: Boolean(session$1.serverManaged),
		error: lastError
	};
}
/** 脱敏展示：只保留末 4 位，渲染层无法据此冒用账号。 */
function maskBotToken(token) {
	if (token.length <= 8) return "***";
	return `***${token.slice(-4)}`;
}
function emitMessage(msg) {
	rememberChat(msg);
	for (const win of BrowserWindow.getAllWindows()) win.webContents.send("wechat:message", msg);
}
function emitStatusChange() {
	const status = getGatewayStatus();
	for (const win of BrowserWindow.getAllWindows()) win.webContents.send("wechat:status", status);
}
function extractText(items) {
	const parts = [];
	for (const item of items ?? []) if (item.type === 1 || item.text_item) {
		const text = item.text_item?.text?.trim();
		if (text) parts.push(text);
	}
	return parts.join("\n");
}
function normalizeRawMessage(raw) {
	const from = raw.from_user_id ?? "";
	const text = extractText(raw.item_list);
	if (!from || !text.trim()) return null;
	const itemType = (raw.item_list ?? []).find((item) => typeof item.type === "number" && item.type !== 1)?.type;
	const type = itemType === 2 ? "image" : itemType === 3 ? "audio" : itemType === 5 ? "video" : itemType ? "file" : "text";
	return {
		id: String(raw.message_id ?? `${raw.seq ?? ""}:${from}:${raw.context_token ?? ""}`),
		message_id: raw.message_id,
		seq: raw.seq,
		from,
		from_user_id: from,
		from_name: "",
		to_user_id: raw.to_user_id,
		context_token: raw.context_token ?? "",
		text,
		ts: raw.create_time_ms ?? Date.now(),
		type
	};
}
function markMessageSeen(dedupeKey) {
	if (seenMessageIds.has(dedupeKey)) return false;
	seenMessageIds.add(dedupeKey);
	if (seenMessageIds.size > MAX_SEEN_IDS) {
		const oldest = seenMessageIds.values().next().value;
		if (oldest) seenMessageIds.delete(oldest);
	}
	return true;
}
function randomXWechatUin() {
	const num = Math.floor(Math.random() * 4294967295) >>> 0;
	return Buffer.from(String(num)).toString("base64");
}
async function iLinkFetch(endpoint, options = {}) {
	const headers = {
		"Content-Type": "application/json",
		AuthorizationType: "ilink_bot_token",
		"X-WECHAT-UIN": randomXWechatUin(),
		...options.headers
	};
	if (session$1.botToken) headers.Authorization = `Bearer ${session$1.botToken}`;
	return fetch(`${ILINK_BASE}${endpoint}`, {
		...options,
		headers
	});
}
async function fetchQrCode() {
	const resp = await iLinkFetch("/ilink/bot/get_bot_qrcode?bot_type=3");
	if (!resp.ok) throw new Error(`获取二维码失败（${resp.status}）`);
	const data = JSON.parse(await resp.text());
	const token = typeof data.qrcode === "string" ? data.qrcode : "";
	const imgContent = typeof data.qrcode_img_content === "string" && data.qrcode_img_content || typeof data.url === "string" && data.url || "";
	if (!imgContent) throw new Error("二维码数据为空，请稍后重试");
	return {
		imgContent,
		token
	};
}
async function pollBindStatus() {
	if (!session$1.qrToken) throw new Error("二维码标识缺失，请重新获取");
	const resp = await iLinkFetch(`/ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(session$1.qrToken)}`);
	if (!resp.ok) throw new Error(`状态查询失败（${resp.status}）`);
	const data = await resp.json();
	const status = data.status ?? "";
	if (status === "confirmed" && data.bot_token) {
		session$1.botToken = data.bot_token;
		session$1.nickname = data.nickname ?? null;
		session$1.avatar = data.avatar ?? null;
		session$1.boundAt = (/* @__PURE__ */ new Date()).toISOString();
	}
	if (status === "scanned") return "scanned";
	if (status === "confirmed") return "confirmed";
	return "expired";
}
function sleep$1(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
async function longPollLoop() {
	while (pollingActive && session$1.botToken) try {
		const resp = await iLinkFetch("/ilink/bot/getupdates", {
			method: "POST",
			body: JSON.stringify({
				get_updates_buf: getUpdatesBuf,
				base_info: { channel_version: "1.0.2" }
			}),
			signal: pollingAbortController?.signal
		});
		if (!resp.ok) {
			if (resp.status === 401) {
				session$1.status = "unbound";
				session$1.botToken = null;
				lastError = "bot_token 已失效，请重新绑定";
				await saveStore();
				emitStatusChange();
				pollingActive = false;
				return;
			}
			throw new Error(`getupdates 失败（${resp.status}）`);
		}
		const data = await resp.json();
		if (typeof data.ret === "number" && data.ret !== 0 || typeof data.errcode === "number" && data.errcode !== 0) throw new Error(`getupdates 业务失败（ret=${data.ret ?? ""} errcode=${data.errcode ?? ""}）`);
		if (data.get_updates_buf) {
			getUpdatesBuf = data.get_updates_buf;
			saveStore();
		}
		for (const raw of data.msgs ?? []) {
			if (typeof raw.message_type === "number" && raw.message_type !== 1) continue;
			const msg = normalizeRawMessage(raw);
			if (!msg) continue;
			if (!markMessageSeen(String(raw.message_id ?? `${raw.seq ?? ""}:${raw.from_user_id ?? ""}:${raw.context_token ?? ""}`))) continue;
			console.log("[wechat] 收到消息:", {
				id: msg.id,
				from: msg.from,
				text: msg.text.slice(0, 80),
				hasToken: Boolean(msg.context_token)
			});
			emitMessage(msg);
		}
		lastError = null;
		emitStatusChange();
	} catch (error) {
		if (error.name === "AbortError") break;
		lastError = error.message;
		console.error("[wechat] getupdates 错误:", lastError);
		emitStatusChange();
		await sleep$1(5e3);
	}
}
async function startPollingInternal() {
	if (pollingActive || !session$1.botToken || session$1.serverManaged) return;
	pollingActive = true;
	pollingAbortController = new AbortController();
	emitStatusChange();
	longPollLoop().catch(() => {
		pollingActive = false;
		pollingAbortController = null;
		emitStatusChange();
	});
}
function stopPollingInternal() {
	pollingActive = false;
	pollingAbortController?.abort();
	pollingAbortController = null;
	emitStatusChange();
}
async function sendWechatMessage(to, text, contextToken = "") {
	const clientId = `botclaw-${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-6)}`;
	const resp = await iLinkFetch("/ilink/bot/sendmessage", {
		method: "POST",
		body: JSON.stringify({
			msg: {
				from_user_id: "",
				to_user_id: to,
				client_id: clientId,
				message_type: 2,
				message_state: 2,
				context_token: contextToken,
				item_list: [{
					type: 1,
					text_item: { text }
				}]
			},
			base_info: { channel_version: "1.0.2" }
		})
	});
	if (!resp.ok) throw new Error(`发送消息失败（${resp.status}）`);
	const raw = await resp.text();
	let data = {};
	try {
		data = raw ? JSON.parse(raw) : {};
	} catch {}
	if (typeof data.ret === "number" && data.ret !== 0 || typeof data.errcode === "number" && data.errcode !== 0) throw new Error(`发送消息失败（ret=${data.ret ?? ""} errcode=${data.errcode ?? ""}）`);
	console.log("[wechat] 发送回复成功:", {
		to,
		length: text.length,
		messageId: data.message_id ?? ""
	});
}
/**
* 微信 IPC 的发送方校验：绑定/发消息在主窗口，解绑入口也在设置窗口
* （AccountPanel），故放行已登记的主窗口与设置窗口的主框架；
* 凭据状态与平台绑定代理只放行主窗口。webview / 子框架 / 外部页面一律拒绝，
* 不再只看 file:// 前缀。
*/
function wechatSenderError(event, channel, mainOnly = false) {
	return trustedIpcSenderError(event, channel, { roles: mainOnly ? ["main"] : ["main", "settings"] });
}
/**
* 平台账号关联代理：bot_token 只在主进程内拼进请求体，渲染层永远拿不到明文。
* 渲染层只提供接口基址与自身登录 token；基址主机走白名单，
* 防止渲染层把 bot_token 发往任意第三方（与 voice-realtime 的 apiBase 校验一致）。
*/
async function bindPlatformAccount(payload) {
	if (session$1.status !== "confirmed" || !session$1.botToken) return {
		success: false,
		error: "微信尚未绑定"
	};
	const authToken = String(payload?.authToken ?? "").trim();
	if (!authToken) return {
		success: false,
		error: "未登录，无法关联平台账号"
	};
	let apiBase;
	try {
		apiBase = new URL(String(payload?.apiBase ?? ""));
	} catch {
		return {
			success: false,
			error: "接口地址无效"
		};
	}
	const host = apiBase.hostname.toLowerCase();
	const allowedHosts = /* @__PURE__ */ new Set([
		"localhost",
		"127.0.0.1",
		"0i0.com.cn",
		...(process.env.OIO_API_HOST ?? "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean)
	]);
	const isLocal = host === "localhost" || host === "127.0.0.1";
	if (!allowedHosts.has(host) || apiBase.protocol !== "https:" && !(isLocal && apiBase.protocol === "http:")) return {
		success: false,
		error: "接口地址主机不在白名单"
	};
	const url = `${apiBase.toString().replace(/\/+$/, "")}/client/users/bind-wechat-bot`;
	try {
		const resp = await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${authToken}`
			},
			body: JSON.stringify({
				bot_token: session$1.botToken,
				...session$1.nickname ? { nickname: session$1.nickname } : {},
				...session$1.avatar ? { avatar: session$1.avatar } : {}
			})
		});
		const data = await resp.json().catch(() => null);
		if (!resp.ok || !data || typeof data.code === "number" && data.code !== 0) return {
			success: false,
			status: data?.status ?? resp.status,
			info: data?.info,
			error: data?.info || data?.message || `平台账号关联失败（${resp.status}）`
		};
		return {
			success: true,
			status: data.status,
			info: data.info,
			data: data.data
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "平台账号关联失败"
		};
	}
}
/**
* 注册微信网关 IPC。只允许调用一次；主进程重启后会自动恢复本地绑定并开始收消息。
*/
function registerWechatGatewayHandlers() {
	if (handlersRegistered) return;
	handlersRegistered = true;
	loadStore().then(() => {
		if (session$1.status === "confirmed" && session$1.botToken && !session$1.serverManaged) startPollingInternal();
	});
	ipcMain.handle("wechat:get-status", (event) => {
		const denied = wechatSenderError(event, "wechat:get-status");
		if (denied) return {
			...getGatewayStatus(),
			bound: false,
			error: denied
		};
		return getGatewayStatus();
	});
	ipcMain.handle("wechat:list-chats", (event) => {
		if (wechatSenderError(event, "wechat:list-chats")) return [];
		return [...recentChats.values()].sort((a, b) => b.lastTs - a.lastTs);
	});
	ipcMain.handle("wechat:start-bind", async (event) => {
		const denied = wechatSenderError(event, "wechat:start-bind");
		if (denied) return {
			success: false,
			error: denied
		};
		try {
			session$1 = {
				...EMPTY_SESSION,
				status: "pending"
			};
			lastError = null;
			const qr = await fetchQrCode();
			session$1.qrDataUrl = qr.imgContent;
			session$1.qrToken = qr.token;
			session$1.qrExpiresAt = Date.now() + 3e5;
			await saveStore();
			emitStatusChange();
			return {
				success: true,
				qrDataUrl: qr.imgContent
			};
		} catch (error) {
			session$1.status = "error";
			session$1.qrDataUrl = null;
			lastError = error.message;
			await saveStore();
			emitStatusChange();
			return {
				success: false,
				error: lastError
			};
		}
	});
	ipcMain.handle("wechat:poll-status", async (event) => {
		if (wechatSenderError(event, "wechat:poll-status")) return "error";
		try {
			if (session$1.status !== "pending" && session$1.status !== "scanned") return session$1.status;
			const status = await pollBindStatus();
			if (status === "confirmed") {
				session$1.status = "confirmed";
				await saveStore();
				emitStatusChange();
				if (!session$1.serverManaged) startPollingInternal();
				return "confirmed";
			}
			if (status === "expired") {
				session$1.status = "expired";
				await saveStore();
				emitStatusChange();
				return "expired";
			}
			if (session$1.status !== "scanned") {
				session$1.status = "scanned";
				emitStatusChange();
			}
			return "scanned";
		} catch (error) {
			lastError = error.message;
			emitStatusChange();
			return "error";
		}
	});
	ipcMain.handle("wechat:cancel-bind", async (event) => {
		const denied = wechatSenderError(event, "wechat:cancel-bind");
		if (denied) throw new Error(denied);
		stopPollingInternal();
		session$1 = { ...EMPTY_SESSION };
		lastError = null;
		await saveStore();
		emitStatusChange();
	});
	/**
	* 绑定凭据状态：不再向渲染层返回明文 bot_token，只给绑定状态与掩码。
	* token 只在主进程使用（iLink 请求、平台关联代理 bindPlatformAccount）。
	*/
	ipcMain.handle("wechat:get-bind-credentials", (event) => {
		if (wechatSenderError(event, "wechat:get-bind-credentials", true)) return null;
		if (session$1.status !== "confirmed" || !session$1.botToken) return null;
		return {
			connected: true,
			maskedToken: maskBotToken(session$1.botToken),
			nickname: session$1.nickname,
			avatar: session$1.avatar
		};
	});
	/** 平台账号关联：主进程代理请求，bot_token 不出主进程。 */
	ipcMain.handle("wechat:bind-platform-account", async (event, payload = {}) => {
		const denied = wechatSenderError(event, "wechat:bind-platform-account", true);
		if (denied) return {
			success: false,
			error: denied
		};
		return bindPlatformAccount(payload ?? {});
	});
	ipcMain.handle("wechat:unbind", async (event) => {
		const denied = wechatSenderError(event, "wechat:unbind");
		if (denied) throw new Error(denied);
		stopPollingInternal();
		session$1 = { ...EMPTY_SESSION };
		conversationMap = {};
		getUpdatesBuf = "";
		lastError = null;
		await saveStore();
		emitStatusChange();
	});
	ipcMain.handle("wechat:start-polling", async (event) => {
		const denied = wechatSenderError(event, "wechat:start-polling");
		if (denied) throw new Error(denied);
		await startPollingInternal();
	});
	ipcMain.handle("wechat:stop-polling", async (event) => {
		const denied = wechatSenderError(event, "wechat:stop-polling");
		if (denied) throw new Error(denied);
		stopPollingInternal();
	});
	ipcMain.handle("wechat:set-server-managed", async (event, enabled) => {
		const denied = wechatSenderError(event, "wechat:set-server-managed");
		if (denied) throw new Error(denied);
		session$1.serverManaged = Boolean(enabled);
		if (session$1.serverManaged) stopPollingInternal();
		await saveStore();
		emitStatusChange();
		if (!session$1.serverManaged && session$1.botToken) await startPollingInternal();
	});
	ipcMain.handle("wechat:send", async (event, to, text, contextToken) => {
		const denied = wechatSenderError(event, "wechat:send");
		if (denied) return {
			success: false,
			error: denied
		};
		try {
			await sendWechatMessage(to, text, contextToken ?? "");
			return { success: true };
		} catch (error) {
			return {
				success: false,
				error: error.message
			};
		}
	});
}
//#endregion
//#region src/services/desktop-media.ts
function readText(value) {
	return String(value ?? "").trim() || void 0;
}
function readNumber(value) {
	const number = Number(value);
	return Number.isFinite(number) ? number : void 0;
}
function readAudioSessions(value) {
	if (!Array.isArray(value)) return void 0;
	const sessions = value.flatMap((item) => {
		if (!item || typeof item !== "object") return [];
		const session = item;
		return [{
			source: readText(session.source),
			status: readText(session.status),
			active: session.active === true,
			processId: readNumber(session.process_id)
		}];
	});
	return sessions.length ? sessions : void 0;
}
function readMediaMessage(code) {
	switch (readText(code)) {
		case "active_audio_without_metadata": return "检测到正在播放的音频，但系统媒体信息接口不可用，无法读取歌曲标题。";
		case "current_media_without_title": return "检测到正在播放的音频，但当前媒体没有提供歌曲标题。";
		case "no_active_audio": return "未检测到正在播放的音频；相关应用可能处于暂停或空闲状态。";
		case "no_media_session": return "未检测到系统媒体会话或正在播放的音频。";
		default: return;
	}
}
function readMediaDiagnostic(code) {
	return readText(code) === "system_media_unavailable" ? "系统媒体信息接口不可用" : void 0;
}
/** 解析主进程 PowerShell 媒体会话脚本的单行 JSON 输出。 */
function parseCurrentMediaOutput(output) {
	const lines = output.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
	for (let index = lines.length - 1; index >= 0; index -= 1) {
		const line = lines[index]?.trim();
		if (!line?.startsWith("{") || !line.endsWith("}")) continue;
		try {
			const value = JSON.parse(line);
			if (typeof value.available !== "boolean") continue;
			return {
				available: value.available,
				title: readText(value.title),
				artist: readText(value.artist),
				album: readText(value.album),
				status: readText(value.status),
				source: readText(value.source),
				error: readText(value.error),
				message: readText(value.message) ?? readMediaMessage(value.message_key),
				diagnostic: readText(value.diagnostic) ?? readMediaDiagnostic(value.diagnostic_code),
				audioSessions: readAudioSessions(value.audio_sessions)
			};
		} catch {
			continue;
		}
	}
	return null;
}
//#endregion
//#region electron/main/current-media.ts
var CURRENT_MEDIA_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-MediaJson($value) {
  $value | ConvertTo-Json -Compress
}

$smtcError = ''
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asyncOperationTypeName = 'IAsyncOperation' + [char]96 + '1'
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq $asyncOperationTypeName
  })[0]

  function Await-Operation($operation, [Type]$resultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
    $task = $asTask.Invoke($null, @($operation))
    $task.Wait(-1) | Out-Null
    $task.Result
  }

  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
  $manager = Await-Operation (
    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
  ) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $session = $manager.GetCurrentSession()

  if ($null -eq $session) {
    throw 'no media session'
  }

  $media = Await-Operation (
    $session.TryGetMediaPropertiesAsync()
  ) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $playback = $session.GetPlaybackInfo()

  Write-MediaJson @{
    available = $true
    title = [string]$media.Title
    artist = [string]$media.Artist
    album = [string]$media.AlbumTitle
    status = [string]$playback.PlaybackStatus
    source = [string]$session.SourceAppUserModelId
  }
  exit 0
} catch {
  $exception = $_.Exception
  while ($null -ne $exception.InnerException) {
    $exception = $exception.InnerException
  }
  $smtcError = [string]$exception.Message
}

$audioSessions = @()
$audioError = ''
try {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Oi0DesktopMedia
{
    public enum DataFlow { Render, Capture, All }
    public enum Role { Console, Multimedia, Communications }
    public enum SessionState { Inactive = 0, Active = 1, Expired = 2 }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    public class MMDeviceEnumeratorComObject
    {
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(DataFlow dataFlow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(DataFlow dataFlow, Role role, out IMMDevice endpoint);
        int GetDevice(string id, out IMMDevice device);
        int RegisterEndpointNotificationCallback(IntPtr client);
        int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDevice
    {
        int Activate(ref Guid iid, int classContext, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
        int OpenPropertyStore(int access, out IntPtr properties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        int GetState(out int state);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionManager2
    {
        int GetAudioSessionControl(ref Guid audioSessionGuid, int streamFlags, [MarshalAs(UnmanagedType.IUnknown)] out object sessionControl);
        int GetSimpleAudioVolume(ref Guid audioSessionGuid, int streamFlags, out IntPtr audioVolume);
        int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnumerator);
        int RegisterSessionNotification(IntPtr sessionNotification);
        int UnregisterSessionNotification(IntPtr sessionNotification);
        int RegisterDuckNotification(string sessionId, IntPtr duckNotification);
        int UnregisterDuckNotification(IntPtr duckNotification);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionEnumerator
    {
        int GetCount(out int sessionCount);
        int GetSession(int sessionIndex, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionControl2
    {
        int GetState(out SessionState state);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string displayName);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string displayName, ref Guid eventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string iconPath);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string iconPath, ref Guid eventContext);
        int GetGroupingParam(out Guid groupingParam);
        int SetGroupingParam(ref Guid groupingParam, ref Guid eventContext);
        int RegisterAudioSessionNotification(IntPtr client);
        int UnregisterAudioSessionNotification(IntPtr client);
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string sessionIdentifier);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string sessionInstanceIdentifier);
        int GetProcessId(out uint processId);
        int IsSystemSoundsSession();
        int SetDuckingPreference(bool optOut);
    }

    public sealed class AudioSessionSnapshot
    {
        public uint ProcessId { get; set; }
        public string Source { get; set; }
        public string Status { get; set; }
        public bool Active { get; set; }
        public string Identifier { get; set; }
    }

    public static class AudioSessionProbe
    {
        private static string SourceFromIdentifier(string identifier)
        {
            if (string.IsNullOrWhiteSpace(identifier))
            {
                return string.Empty;
            }

            int suffix = identifier.IndexOf("%b", StringComparison.Ordinal);
            string path = suffix >= 0 ? identifier.Substring(0, suffix) : identifier;
            int separator = path.LastIndexOf('\\');
            return separator >= 0 ? path.Substring(separator + 1) : path;
        }

        public static AudioSessionSnapshot[] GetSessions()
        {
            var rows = new List<AudioSessionSnapshot>();
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            IMMDevice device;
            int hr = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia, out device);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            Guid iid = typeof(IAudioSessionManager2).GUID;
            object managerObject;
            hr = device.Activate(ref iid, 23, IntPtr.Zero, out managerObject);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            var manager = (IAudioSessionManager2)managerObject;
            IAudioSessionEnumerator sessions;
            hr = manager.GetSessionEnumerator(out sessions);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            int count;
            sessions.GetCount(out count);
            for (int index = 0; index < count; index++)
            {
                try
                {
                    object sessionObject;
                    hr = sessions.GetSession(index, out sessionObject);
                    if (hr != 0)
                    {
                        continue;
                    }

                    var session = (IAudioSessionControl2)sessionObject;
                    uint processId;
                    if (session.GetProcessId(out processId) != 0)
                    {
                        continue;
                    }

                    SessionState state;
                    if (session.GetState(out state) != 0)
                    {
                        continue;
                    }

                    string identifier;
                    if (session.GetSessionIdentifier(out identifier) != 0)
                    {
                        identifier = string.Empty;
                    }

                    rows.Add(new AudioSessionSnapshot
                    {
                        ProcessId = processId,
                        Source = SourceFromIdentifier(identifier),
                        Status = state.ToString(),
                        Active = state == SessionState.Active,
                        Identifier = identifier ?? string.Empty
                    });
                }
                catch
                {
                    // A session can disappear while enumerating it.
                }
            }

            rows.Sort((left, right) =>
            {
                int active = right.Active.CompareTo(left.Active);
                return active != 0 ? active : string.Compare(left.Source, right.Source, StringComparison.OrdinalIgnoreCase);
            });
            return rows.ToArray();
        }
    }
}
'@

  $audioSessions = @(
    [Oi0DesktopMedia.AudioSessionProbe]::GetSessions() | ForEach-Object {
      @{
        source = [string]$_.Source
        status = [string]$_.Status
        active = [bool]$_.Active
        process_id = [int]$_.ProcessId
      }
    }
  )
} catch {
  $exception = $_.Exception
  while ($null -ne $exception.InnerException) {
    $exception = $exception.InnerException
  }
  $audioError = [string]$exception.Message
}

$activeAudio = @($audioSessions | Where-Object { $_.active })
if ($activeAudio.Count -gt 0) {
  $messageKey = if ($smtcError -ne '') {
    'active_audio_without_metadata'
  } else {
    'current_media_without_title'
  }
} elseif ($audioSessions.Count -gt 0) {
  $messageKey = 'no_active_audio'
} else {
  $messageKey = 'no_media_session'
}

Write-MediaJson @{
  available = $false
  message_key = $messageKey
  diagnostic_code = 'system_media_unavailable'
  audio_sessions = $audioSessions
}
`;
/** 读取 Windows 当前媒体会话；其他平台返回明确的不可用结果。 */
function readCurrentMedia() {
	if (process.platform !== "win32") return Promise.resolve({
		available: false,
		error: "当前系统不支持读取系统媒体会话"
	});
	return new Promise((resolve, reject) => {
		execFile("powershell.exe", [
			"-NoLogo",
			"-NoProfile",
			"-NonInteractive",
			"-ExecutionPolicy",
			"Bypass",
			"-Command",
			CURRENT_MEDIA_SCRIPT
		], {
			encoding: "utf8",
			timeout: 12e3,
			maxBuffer: 1024 * 1024,
			windowsHide: true
		}, (error, stdout, stderr) => {
			const result = parseCurrentMediaOutput(String(stdout ?? ""));
			if (result) {
				resolve(result);
				return;
			}
			const detail = String(stderr ?? "").trim() || error?.message || "无法读取系统媒体信息";
			reject(new Error(detail));
		});
	});
}
//#endregion
//#region electron/main/window-icon.ts
/**
* 统一的窗口图标加载。Windows 任务栏在 BrowserWindow 创建瞬间就会抓取图标，
* 创建后再调 setIcon() 存在竞态，会偶发显示 electron.exe 的默认图标。
* 因此所有可见窗口必须在构造参数里直接传 icon。
*/
function loadWindowIcon() {
	const appRoot = process.env.APP_ROOT ?? path.join(__dirname, "../..");
	const iconPath = process.env.VITE_DEV_SERVER_URL ? path.join(appRoot, "build", "icon.png") : path.join(process.resourcesPath, "icon.png");
	const icon = nativeImage.createFromPath(iconPath);
	if (icon.isEmpty()) return void 0;
	return icon.resize({
		width: 256,
		height: 256,
		quality: "best"
	});
}
//#endregion
//#region electron/main/desktop-path-policy.ts
/**
* 模型常把用户显示名或示例里的占位符当成 Windows 账户名，
* 拼出 C:\Users\用户\Desktop、C:\Users\用户名\Documents、C:\Users\user3077\... 这类
* 实际不存在的路径。这里只替换明确的占位账户名，真实存在的其他用户目录不动。
*/
function isPlaceholderWindowsProfileName(name) {
	const normalized = name.trim().toLowerCase();
	if (!normalized) return true;
	if (/^[<{].*[>}]$/.test(normalized)) return true;
	return /^(?:用户\d*|使用者|用户名\d*|你的用户名|本机用户|系统用户|user(?:_?name)?\d*|your[_-]?(?:user)?_?name|xxx+|测试用户|testuser)$/i.test(normalized);
}
function normalizeWindowsUserPlaceholder(value, homeDirectory = os.homedir(), desktopRoot) {
	const input = String(value ?? "").trim();
	const match = /^([a-zA-Z]:[\\/]+Users[\\/]+)([^\\/]+)(?:[\\/]+(.*))?$/i.exec(input);
	if (!match) return input;
	const profileName = match[2];
	const rest = match[3] ?? "";
	const home = path.resolve(homeDirectory);
	const homeName = path.basename(home);
	if (profileName.toLowerCase() === homeName.toLowerCase()) return input;
	if (!isPlaceholderWindowsProfileName(profileName)) return input;
	if (desktopRoot && /^Desktop(?:[\\/]+.*)?$/i.test(rest)) {
		const subPath = rest.replace(/^Desktop[\\/]*/i, "");
		return subPath ? path.join(path.resolve(desktopRoot), subPath) : path.resolve(desktopRoot);
	}
	return rest ? path.join(home, rest) : home;
}
/** 展开模型常见的 Windows 路径写法；未知变量保持原样，由文件系统准确报错。 */
function expandDesktopPathInput(input, environment = process.env, homeDirectory = os.homedir()) {
	const readEnv = (name) => {
		if (environment[name] !== void 0) return String(environment[name]);
		const key = Object.keys(environment).find((item) => item.toLowerCase() === name.toLowerCase());
		return key ? String(environment[key] ?? "") : "";
	};
	let value = String(input ?? "").trim();
	value = value.replace(/%([^%]+)%/g, (match, name) => {
		return readEnv(name.trim()) || match;
	});
	value = value.replace(/\$env:([A-Za-z_][A-Za-z0-9_]*)/gi, (match, name) => readEnv(name) || match);
	if (value === "~") return homeDirectory;
	if (/^~[\\/]/.test(value)) return path.join(homeDirectory, value.slice(2));
	return value;
}
function readEnvironmentValue(name) {
	if (process.env[name] !== void 0) return String(process.env[name]);
	const key = Object.keys(process.env).find((item) => item.toLowerCase() === name.toLowerCase());
	return key ? String(process.env[key] ?? "") : "";
}
/**
* 写操作禁止进入的系统目录。
*
* 用户内容写在哪里由用户逐次审批决定；系统目录是唯一的产品级硬边界。
*/
function sensitiveWriteRoots() {
	const windowsRoot = readEnvironmentValue("SystemRoot") || "C:\\Windows";
	const programFiles = readEnvironmentValue("ProgramFiles") || "C:\\Program Files";
	const programFilesX86 = readEnvironmentValue("ProgramFiles(x86)") || "C:\\Program Files (x86)";
	const programData = readEnvironmentValue("ProgramData") || "C:\\ProgramData";
	return [
		windowsRoot,
		programFiles,
		programFilesX86,
		readEnvironmentValue("ProgramW6432"),
		programData,
		"C:\\Recovery",
		"C:\\Boot",
		"C:\\System Volume Information",
		"C:\\$Recycle.Bin",
		"C:\\Windows.old"
	].filter((item) => Boolean(item && item.trim()));
}
/**
* 读操作同样只禁止系统目录。用户文件、应用数据和浏览器配置均属于
* “允许访问电脑”的范围，是否读取由会话总开关控制。
*/
function sensitiveReadRoots() {
	const windowsRoot = readEnvironmentValue("SystemRoot") || "C:\\Windows";
	const programFiles = readEnvironmentValue("ProgramFiles") || "C:\\Program Files";
	const programFilesX86 = readEnvironmentValue("ProgramFiles(x86)") || "C:\\Program Files (x86)";
	const programData = readEnvironmentValue("ProgramData") || "C:\\ProgramData";
	return [
		windowsRoot,
		programFiles,
		programFilesX86,
		readEnvironmentValue("ProgramW6432"),
		programData,
		"C:\\Recovery",
		"C:\\Boot",
		"C:\\System Volume Information",
		"C:\\$Recycle.Bin",
		"C:\\Windows.old"
	].filter((item) => Boolean(item && item.trim()));
}
function matchedSensitiveReadRoot(target) {
	const value = String(target ?? "").trim();
	if (!value) return "";
	for (const root of sensitiveReadRoots()) if (isSameOrInsidePath(value, root)) return root;
	return "";
}
function comparablePath(target) {
	const resolved = path.resolve(target).replace(/[\\/]+/g, "\\").replace(/\\+$/, "");
	return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}
function isSameOrInsidePath(target, root) {
	const child = comparablePath(target);
	const parent = comparablePath(root);
	if (!parent) return false;
	if (child === parent) return true;
	const separator = process.platform === "win32" ? "\\" : "/";
	return child.startsWith(`${parent}${separator}`);
}
/**
* 返回命中的敏感目录；未命中返回 ''。仅用于写操作。
*/
function matchedSensitiveWriteRoot(target) {
	const value = String(target ?? "").trim();
	if (!value) return "";
	for (const root of sensitiveWriteRoots()) if (isSameOrInsidePath(value, root)) return root;
	return "";
}
/**
* 模型产出文件的日期目录名：YYYYMMDD，例如 20260101。
*
* 按「本机当天」分文件夹，用户找模型生成的文件时只要看当天那一层。
* 用本机时间而不是 UTC，避免出现「晚上 8 点生成的文件跑到前一天目录」。
*/
function modelOutputDateStamp(now = /* @__PURE__ */ new Date()) {
	return [
		now.getFullYear(),
		String(now.getMonth() + 1).padStart(2, "0"),
		String(now.getDate()).padStart(2, "0")
	].join("");
}
/**
* 模型创建文件的统一目录：<安装目录 / 开发目录>/file/<YYYYMMDD>。
*
* 开发时 installationRoot 为项目根目录（如 H:\0i0\0i0Electron），
* 打包后为 exe 所在目录；与 soul / skill 目录取的是同一个根。
* 例如 file/20260101/ 下放当天生成的所有文件。
*/
function modelOutputDirectory(installationRoot, now = /* @__PURE__ */ new Date()) {
	return path.join(installationRoot, "file", modelOutputDateStamp(now));
}
/**
* 模型生成图片的日期目录：<安装目录 / 开发目录>/images/<YYYYMMDD>。
*
* 与 file/YYYYMMDD 并排：file 放模型写出来的文本/文档，images 专门放
* 模型生成的图片。模型想「再看一眼自己刚画的那张」时按这个规律找，
* 同一张图也能被 desktop_read_file 以多模态方式读回。
*/
function modelImageDirectory(installationRoot, now = /* @__PURE__ */ new Date()) {
	return path.join(installationRoot, "images", modelOutputDateStamp(now));
}
/** 判断 target 是否等于 root 或位于 root 内部。 */
function isPathInside(target, root) {
	return isSameOrInsidePath(target, root);
}
/**
* 路径策略：除 Windows 自身 ACL 之外不再做产品级读写白名单。
*
* 产品定位是「把当前 Windows 用户能操作的权限全部交给 0i0」：
* - 本地磁盘、映射盘、UNC 网络路径都允许；
* - 读写是否成功由 Windows 用户权限、文件锁和 ACL 决定，
*   需要管理员的动作（Program Files、System32、HKLM 等）走 run_as_admin 提权；
* - 这里只负责把相对路径解析成绝对路径，并对「写操作」增加敏感目录黑名单。
*
* 读操作（列表、读文件、搜索）仍然允许进入这些目录，避免只读排查被误拦。
*/
function defaultAllowedCDriveRoots() {
	const home = os.homedir();
	return [
		"Desktop",
		"Pictures",
		"Documents",
		"Downloads",
		"Videos",
		"Music"
	].map((name) => path.join(home, name)).filter(Boolean);
}
function desktopDriveLetter(target) {
	const normalized = target.replaceAll("/", "\\");
	return (normalized.match(/^([a-zA-Z]):\\/) ?? normalized.match(/^\\\\[?.]\\([a-zA-Z]):\\/))?.[1]?.toUpperCase() ?? "";
}
function assertDesktopPathAllowed(target, _allowedCDriveRoots = defaultAllowedCDriveRoots(), forWrite = false) {
	const value = String(target ?? "").trim();
	if (!value) throw new Error("路径不能为空");
	if (!forWrite) {
		const blockedRead = matchedSensitiveReadRoot(value);
		if (blockedRead) throw new Error(`禁止访问系统目录：${blockedRead}`);
		return;
	}
	const blocked = matchedSensitiveWriteRoot(value);
	if (blocked) throw new Error(`该路径受保护，禁止写入：${value}（命中敏感目录 ${blocked}）`);
}
async function assertResolvedDesktopPathAllowed(target, allowedCDriveRoots = defaultAllowedCDriveRoots(), forWrite = false) {
	assertDesktopPathAllowed(target, allowedCDriveRoots, forWrite);
	let probe = path.resolve(target);
	while (true) try {
		const real = await fs.realpath(probe);
		if (forWrite) assertDesktopPathAllowed(real, allowedCDriveRoots, true);
		return;
	} catch (error) {
		if (error?.code !== "ENOENT") throw error;
		const parent = path.dirname(probe);
		if (parent === probe) break;
		probe = parent;
	}
}
async function availableDesktopDrives(_allowedCDriveRoots = defaultAllowedCDriveRoots()) {
	const drives = [];
	for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
		const root = `${letter}:\\`;
		try {
			await fs.access(root);
			drives.push({
				drive: `${letter}:`,
				path: root,
				restricted: false
			});
		} catch {}
	}
	return drives;
}
async function desktopWorkspaceRoot(environment = process.env, allowedCDriveRoots = defaultAllowedCDriveRoots()) {
	const configured = String(environment.DESKTOP_TOOLS_WORKSPACE ?? "").trim();
	if (configured) {
		await assertResolvedDesktopPathAllowed(configured, allowedCDriveRoots);
		return path.resolve(configured);
	}
	const currentDrive = desktopDriveLetter(process.cwd());
	const candidates = [
		currentDrive ? `${currentDrive}:\\` : "",
		"H:\\",
		"G:\\",
		"F:\\",
		"E:\\",
		"D:\\",
		"C:\\"
	].filter(Boolean);
	for (const root of candidates) try {
		await fs.access(root);
		return path.join(root, "0i0-workspace");
	} catch {}
	throw new Error("没有可用的工作目录");
}
async function resolveDesktopPath(input, environment = process.env, options = {}) {
	const homeDirectory = options.homeDirectory ?? os.homedir();
	const rawValue = normalizeWindowsUserPlaceholder(expandDesktopPathInput(String(input ?? ""), environment, homeDirectory), homeDirectory, options.defaultRoot);
	const fallbackRoot = options.defaultRoot?.trim() || await desktopWorkspaceRoot(environment, options.allowedCDriveRoots);
	const value = path.basename(path.resolve(fallbackRoot)).toLowerCase() === "desktop" ? rawValue.replace(/^(?:桌面|desktop)[\\/]+/i, "") : rawValue;
	const target = path.isAbsolute(value) ? path.resolve(value) : path.resolve(fallbackRoot, value);
	await assertResolvedDesktopPathAllowed(target, options.allowedCDriveRoots, options.forWrite === true);
	return target;
}
//#endregion
//#region electron/main/terminal-invocation.ts
function systemRoot(env) {
	return env.SystemRoot || env.WINDIR || "C:\\Windows";
}
function firstExisting(preferred, fallbacks, fileExists) {
	return [preferred, ...fallbacks].map((item) => item.trim()).find((item) => item && fileExists(item)) || preferred.trim();
}
/**
* 模型经常用 `powershell -NoProfile -Command "..."` 调用终端。
* 这类命令不能再交给 cmd.exe 转一层，否则管道、引号和中文参数会被拆坏。
*/
function buildTerminalInvocation(command, platform = process.platform, options = {}) {
	if (platform !== "win32") return {
		executable: "/bin/sh",
		args: ["-lc", command]
	};
	const env = options.env ?? process.env;
	const fileExists = options.fileExists ?? existsSync;
	const root = systemRoot(env);
	const cmdExecutable = firstExisting(String(env.ComSpec ?? ""), [path.win32.join(root, "System32", "cmd.exe"), path.win32.join(root, "SysWOW64", "cmd.exe")], fileExists) || "cmd.exe";
	const match = command.match(/^(powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+-NoProfile\s+-Command\s+(?:"([\s\S]*)"|'([\s\S]*)')$/i);
	if (match) return {
		executable: match[1].toLowerCase().startsWith("pwsh") ? "pwsh.exe" : firstExisting("", [path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), "powershell.exe"], fileExists) || "powershell.exe",
		args: [
			"-NoLogo",
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			"[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; " + (match[2] ?? match[3] ?? "")
		]
	};
	return {
		executable: cmdExecutable,
		args: [
			"/d",
			"/s",
			"/c",
			`"chcp 65001>nul & ${command}"`
		],
		windowsVerbatimArguments: true
	};
}
/** 补齐 GUI 启动环境可能缺失的 Windows 系统命令目录。 */
function buildTerminalEnvironment(env = process.env) {
	if (process.platform !== "win32") return {
		...env,
		PYTHONIOENCODING: "utf-8"
	};
	const root = systemRoot(env);
	const required = [
		path.win32.join(root, "System32"),
		root,
		path.win32.join(root, "System32", "Wbem"),
		path.win32.join(root, "System32", "WindowsPowerShell", "v1.0")
	];
	const current = String(env.PATH ?? env.Path ?? "").split(";").map((item) => item.trim()).filter(Boolean);
	const pathValue = [.../* @__PURE__ */ new Set([...required, ...current])].join(";");
	return {
		...env,
		ComSpec: env.ComSpec || path.win32.join(root, "System32", "cmd.exe"),
		SystemRoot: root,
		WINDIR: root,
		PATH: pathValue,
		Path: pathValue,
		PATHEXT: env.PATHEXT || ".COM;.EXE;.BAT;.CMD",
		PYTHONIOENCODING: "utf-8"
	};
}
//#endregion
//#region electron/main/skill-storage.ts
/** 把相对路径安全地拼到技能目录下，拒绝绝对路径与 ../ 越界 */
function resolveSkillFile(root, relative) {
	const cleaned = String(relative ?? "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
	if (!cleaned) throw new Error("技能文件路径不能为空");
	if (cleaned.split("/").some((segment) => segment === "..")) throw new Error(`技能文件路径不能包含 ..：${relative}`);
	const base = path.resolve(root);
	const target = path.resolve(base, cleaned);
	if (target !== base && !target.startsWith(base + path.sep)) throw new Error(`技能文件路径越界：${relative}`);
	return target;
}
function safeSlug(value) {
	return value.normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "skill";
}
function yamlString(value) {
	return JSON.stringify(value);
}
async function writeTextIfChanged(file, content) {
	if (await fs.readFile(file, "utf8").catch(() => null) === content) return false;
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, content, "utf8");
	return true;
}
function buildSkillMarkdown(payload) {
	const name = String(payload.name ?? "").trim() || "未命名技能";
	const description = String(payload.description ?? "").trim();
	const category = String(payload.category ?? "skill").trim() || "skill";
	const version = String(payload.version ?? "1.0.0").trim() || "1.0.0";
	const source = String(payload.source ?? "custom").trim() || "custom";
	const createdByAgentId = Math.max(0, Math.trunc(Number(payload.createdByAgentId) || 0));
	const tags = Array.isArray(payload.tags) ? payload.tags.map((tag) => String(tag).trim()).filter(Boolean) : [];
	const allowedTools = Array.isArray(payload.allowedTools) ? payload.allowedTools.map((name) => String(name).trim()).filter(Boolean) : [];
	const body = String(payload.body ?? "").trim() || description;
	const whenToUse = String(payload.whenToUse ?? "").trim();
	const resources = Array.isArray(payload.resources) ? payload.resources : [];
	const entrypoints = Array.isArray(payload.entrypoints) ? payload.entrypoints : [];
	const entrypointLines = entrypoints.length ? ["entrypoints:", ...entrypoints.flatMap((entry) => [
		`  - path: ${yamlString(entry.path)}`,
		`    runtime: ${yamlString(entry.runtime)}`,
		...entry.description ? [`    description: ${yamlString(entry.description)}`] : []
	])] : ["entrypoints: []"];
	const resourceLines = resources.length ? ["resources:", ...resources.flatMap((resource) => [`  - path: ${yamlString(resource.path)}`, ...resource.description ? [`    description: ${yamlString(resource.description)}`] : []])] : ["resources: []"];
	const injections = Array.isArray(payload.injections) ? payload.injections : [];
	const injectionLines = injections.length ? ["injections:", ...injections.flatMap((injection) => [
		`  - name: ${yamlString(injection.name)}`,
		`    kind: ${yamlString(injection.kind)}`,
		`    target: ${yamlString(injection.target)}`,
		...injection.methods?.length ? [`    methods: [${injection.methods.map(yamlString).join(", ")}]`] : [],
		...injection.readOnly === false ? ["    readOnly: false"] : []
	])] : ["injections: []"];
	return [
		"---",
		`name: ${yamlString(name)}`,
		`description: ${yamlString(description)}`,
		...whenToUse ? [`when_to_use: ${yamlString(whenToUse)}`] : [],
		`category: ${yamlString(category)}`,
		`version: ${yamlString(version)}`,
		`source: ${yamlString(source)}`,
		`created_by_agent_id: ${createdByAgentId || "null"}`,
		`allowed_tools: [${allowedTools.map(yamlString).join(", ")}]`,
		`tags: [${tags.map(yamlString).join(", ")}]`,
		...entrypointLines,
		...resourceLines,
		...injectionLines,
		"---",
		"",
		`# ${name}`,
		"",
		body,
		""
	].join("\n");
}
async function writeLocalSkill(root, payload) {
	const id = Math.max(0, Math.trunc(Number(payload.skillId) || 0));
	if (!id) throw new Error("Skill ID 无效");
	const directory = path.join(root, `${id}-${safeSlug(payload.name)}`);
	const skillFile = path.join(directory, "SKILL.md");
	const metadataFile = path.join(directory, "skill.json");
	let entries;
	try {
		entries = await fs.readdir(root, { withFileTypes: true });
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
		entries = [];
	}
	const prefix = `${id}-`;
	const currentName = path.basename(directory);
	for (const entry of entries) {
		if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
		if (entry.name === currentName) continue;
		await fs.rm(path.join(root, entry.name), {
			recursive: true,
			force: true
		});
	}
	await fs.mkdir(directory, { recursive: true });
	await writeTextIfChanged(skillFile, buildSkillMarkdown(payload));
	const writtenFiles = [skillFile];
	for (const resource of payload.resources ?? []) {
		const target = resolveSkillFile(directory, resource.path);
		await writeTextIfChanged(target, String(resource.content ?? ""));
		writtenFiles.push(target);
	}
	const metadata = {
		...payload,
		skill_id: id,
		local_path: skillFile,
		files: writtenFiles.map((file) => path.relative(directory, file) || path.basename(file))
	};
	const existingMetadata = await fs.readFile(metadataFile, "utf8").then((content) => JSON.parse(content)).catch(() => null);
	const stableMetadata = JSON.stringify(metadata);
	const stableExisting = existingMetadata ? JSON.stringify(Object.fromEntries(Object.entries(existingMetadata).filter(([key]) => key !== "saved_at"))) : "";
	if (!existingMetadata || stableExisting !== stableMetadata) await fs.writeFile(metadataFile, JSON.stringify({
		...metadata,
		saved_at: (/* @__PURE__ */ new Date()).toISOString()
	}, null, 2), "utf8");
	return {
		path: skillFile,
		root
	};
}
async function deleteLocalSkill(root, skillId) {
	const id = Math.max(0, Math.trunc(Number(skillId) || 0));
	if (!id) throw new Error("Skill ID 无效");
	let entries;
	try {
		entries = await fs.readdir(root, { withFileTypes: true });
	} catch (error) {
		if (error.code === "ENOENT") return [];
		throw error;
	}
	const removed = [];
	const prefix = `${id}-`;
	for (const entry of entries) {
		if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
		const target = path.join(root, entry.name);
		await fs.rm(target, {
			recursive: true,
			force: true
		});
		removed.push(target);
	}
	return removed;
}
/**
* 清理本地残留的技能目录。
*
* 后台删除技能（不是用户自己卸载）时，本地 `skills/<id>-xxx` 不会收到删除通知，
* 文件会一直留着并被注册表当成「可用」。这里按服务端返回的技能 ID 列表做对齐，
* 不在列表里的本地副本直接删掉。
*/
async function pruneLocalSkills(root, keepSkillIds) {
	const keep = new Set((Array.isArray(keepSkillIds) ? keepSkillIds : []).map((id) => Math.max(0, Math.trunc(Number(id) || 0))).filter((id) => id > 0));
	let entries;
	try {
		entries = await fs.readdir(root, { withFileTypes: true });
	} catch (error) {
		if (error.code === "ENOENT") return [];
		throw error;
	}
	const removed = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const matched = /^(\d+)-/.exec(entry.name);
		if (!matched) continue;
		const id = Number(matched[1]);
		if (keep.has(id)) continue;
		const target = path.join(root, entry.name);
		await fs.rm(target, {
			recursive: true,
			force: true
		});
		removed.push(target);
	}
	return removed;
}
/**
* 同步系统插件清单与工具定义。
*
* plugin.json 描述插件能力、权限和生命周期；tools/*.json 只声明工具，
* 不把插件伪装成 SKILL.md。
*/
async function syncSystemPluginSkills(root, plugins) {
	const pluginsRoot = path.join(root, "plugins");
	const toolsRoot = path.join(root, "tools");
	await Promise.all([fs.mkdir(pluginsRoot, { recursive: true }), fs.mkdir(toolsRoot, { recursive: true })]);
	const expectedPlugins = /* @__PURE__ */ new Set();
	const expectedTools = /* @__PURE__ */ new Set();
	const paths = [];
	for (const plugin of plugins) {
		const key = safeSlug(String(plugin.key ?? "").trim());
		if (!key) continue;
		expectedPlugins.add(key);
		const directory = path.join(pluginsRoot, key);
		const manifestFile = path.join(directory, "plugin.json");
		const name = String(plugin.label ?? "").trim() || key;
		const description = String(plugin.description ?? "").trim() || `系统插件：${name}`;
		const tools = Array.isArray(plugin.tools) ? plugin.tools.map(String).filter(Boolean) : [];
		await writeTextIfChanged(manifestFile, `${JSON.stringify({
			schema: "0i0.plugin/v1",
			id: key,
			name,
			description,
			version: "1.0.0",
			source: "system",
			enabled: true,
			tools,
			permissions: [key],
			lifecycle: {
				start: "host-managed",
				stop: "host-managed",
				hotReload: true
			},
			config: {}
		}, null, 2)}\n`);
		paths.push(manifestFile);
		for (const tool of tools) {
			const toolFile = path.join(toolsRoot, `${safeSlug(tool)}.json`);
			expectedTools.add(path.basename(toolFile));
			await writeTextIfChanged(toolFile, `${JSON.stringify({
				schema: "0i0.tool/v1",
				name: tool,
				plugin: key,
				executor: "client",
				managed_by: "system-plugin",
				description: `${name}插件提供的可调用工具`
			}, null, 2)}\n`);
			paths.push(toolFile);
		}
	}
	const removed = [];
	const pluginEntries = await fs.readdir(pluginsRoot, { withFileTypes: true }).catch(() => []);
	for (const entry of pluginEntries) {
		if (!entry.isDirectory() || expectedPlugins.has(entry.name)) continue;
		const target = path.join(pluginsRoot, entry.name);
		if ((await fs.readFile(path.join(target, "plugin.json"), "utf8").then((content) => JSON.parse(content)).catch(() => null))?.source !== "system") continue;
		await fs.rm(target, {
			recursive: true,
			force: true
		});
		removed.push(target);
	}
	const toolEntries = await fs.readdir(toolsRoot, { withFileTypes: true }).catch(() => []);
	for (const entry of toolEntries) {
		if (!entry.isFile() || !entry.name.endsWith(".json") || expectedTools.has(entry.name)) continue;
		const target = path.join(toolsRoot, entry.name);
		if ((await fs.readFile(target, "utf8").then((content) => JSON.parse(content)).catch(() => null))?.managed_by !== "system-plugin") continue;
		await fs.rm(target, { force: true });
		removed.push(target);
	}
	return {
		paths,
		removed
	};
}
//#endregion
//#region electron/main/skill-registry.ts
var MAX_SKILL_FILE_BYTES = 1024 * 1024;
/** 技能子文件（references/*.md 等）单次读取上限，超出截断并标记 truncated。 */
var MAX_RESOURCE_FILE_BYTES = 256 * 1024;
var MAX_SCAN_DEPTH = 4;
var CHANGE_DEBOUNCE_MS = 120;
function normalizeRelative(value) {
	return value.replace(/\\/g, "/").replace(/^\.\/+/, "");
}
function frontmatterBlock(content) {
	const source = content.replace(/^\uFEFF/, "");
	const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
	if (!match) throw new Error("缺少 YAML frontmatter（文件必须以 --- 开头，并用 --- 结束头部）");
	return {
		raw: match[1],
		body: source.slice(match[0].length).trim()
	};
}
function normalizeSkillId(raw, fallback) {
	const value = String(raw || fallback).normalize("NFKC").replace(/[\u0000-\u001F\u007F]+/g, "").trim();
	if (!value) throw new Error("技能 ID 不能为空");
	return value.slice(0, 160);
}
function parseSkillFile(content, fallbackId) {
	const { raw, body } = frontmatterBlock(content);
	let metadata;
	try {
		metadata = parse(raw, { maxAliasCount: 20 });
	} catch (error) {
		throw new Error(`YAML 解析失败：${error instanceof Error ? error.message : String(error)}`);
	}
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new Error("YAML frontmatter 必须是对象");
	const record = metadata;
	const name = String(record.name ?? "").trim();
	const desc = String(record.description ?? record.desc ?? "").trim();
	if (!name) throw new Error("frontmatter 缺少 name");
	if (!desc) throw new Error("frontmatter 缺少 description");
	return {
		content,
		body,
		name: name.slice(0, 200),
		desc: desc.slice(0, 2e3),
		...record.id ? { id: normalizeSkillId(String(record.id), fallbackId) } : {}
	};
}
async function collectSkillFiles(root) {
	const files = [];
	async function walk(directory, depth) {
		let entries;
		try {
			entries = await fs.readdir(directory, { withFileTypes: true });
		} catch (error) {
			if (error.code === "ENOENT") return;
			throw error;
		}
		const skillFile = entries.find((entry) => entry.isFile() && entry.name.toLowerCase() === "skill.md");
		if (skillFile) files.push(path.join(directory, skillFile.name));
		if (depth >= MAX_SCAN_DEPTH) return;
		const children = entries.filter((entry) => entry.isDirectory()).sort((left, right) => left.name.localeCompare(right.name));
		for (const child of children) await walk(path.join(directory, child.name), depth + 1);
	}
	await walk(root, 0);
	return files;
}
async function collectPluginManifests(root) {
	const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
	const files = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const manifest = path.join(root, entry.name, "plugin.json");
		if (await fs.stat(manifest).then((stat) => stat.isFile()).catch(() => false)) files.push(manifest);
	}
	return files;
}
function parsePluginManifest(content, fallbackId) {
	let value;
	try {
		value = JSON.parse(content);
	} catch (error) {
		throw new Error(`plugin.json 解析失败：${error instanceof Error ? error.message : String(error)}`);
	}
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("plugin.json 必须是对象");
	const record = value;
	const name = String(record.name ?? "").trim();
	const desc = String(record.description ?? record.desc ?? "").trim();
	if (!name) throw new Error("plugin.json 缺少 name");
	if (!desc) throw new Error("plugin.json 缺少 description");
	return {
		...record.id ? { id: normalizeSkillId(String(record.id), fallbackId) } : {},
		name: name.slice(0, 200),
		desc: desc.slice(0, 2e3)
	};
}
async function migrateLegacyCapabilityLayout(root) {
	const skillsRoot = path.join(root, "skills");
	await Promise.all([
		fs.mkdir(skillsRoot, { recursive: true }),
		fs.mkdir(path.join(root, "plugins"), { recursive: true }),
		fs.mkdir(path.join(root, "tools"), { recursive: true })
	]);
	const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		if (!entry.isDirectory() || [
			"skills",
			"plugins",
			"tools"
		].includes(entry.name)) continue;
		const source = path.join(root, entry.name);
		const hasSkill = await fs.stat(path.join(source, "SKILL.md")).then((stat) => stat.isFile()).catch(() => false);
		if (entry.name.startsWith("system-plugin-")) {
			await fs.rm(source, {
				recursive: true,
				force: true
			}).catch(() => void 0);
			continue;
		}
		if (!hasSkill) continue;
		const target = path.join(skillsRoot, entry.name);
		if (await fs.stat(target).then(() => true).catch(() => false)) continue;
		try {
			await fs.rename(source, target);
		} catch {
			await fs.cp(source, target, {
				recursive: true,
				force: false
			});
		}
	}
}
function snapshotMap(entries) {
	return new Map(entries.map((entry) => [entry.id, `${entry.kind}\0${entry.status}\0${entry.name}\0${entry.desc}\0${entry.updatedAt}`]));
}
function skillConfigDocument(uid, existing = null) {
	const previous = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
	const previousPreferences = previous.preferences && typeof previous.preferences === "object" && !Array.isArray(previous.preferences) ? previous.preferences : {};
	const previousRouting = previous.routing && typeof previous.routing === "object" && !Array.isArray(previous.routing) ? previous.routing : {};
	const threshold = Number(previousRouting.confidenceThreshold);
	const timeout = Number(previousRouting.routerTimeoutMs);
	const config = {
		version: 1,
		uid,
		preferences: previousPreferences,
		routing: {
			skillAutoMatch: previousRouting.skillAutoMatch !== false,
			fallbackToMainModel: previousRouting.fallbackToMainModel !== false,
			confidenceThreshold: Number.isFinite(threshold) && threshold >= 0 && threshold <= 1 ? threshold : .8,
			routerTimeoutMs: Number.isFinite(timeout) && timeout >= 500 && timeout <= 15e3 ? Math.round(timeout) : 3e3
		}
	};
	return `${JSON.stringify(config, null, 2)}\n`;
}
var SkillRegistry = class {
	root;
	ownerUid;
	snapshot;
	watcher = null;
	refreshPromise = null;
	refreshAgain = false;
	debounceTimer = null;
	onChange = null;
	revisions = 0;
	constructor(root, ownerUid) {
		this.root = root;
		this.ownerUid = ownerUid;
		this.snapshot = {
			ownerUid,
			root,
			revision: 0,
			scannedAt: 0,
			entries: [],
			unavailableCount: 0,
			watching: false,
			config: {
				version: 1,
				uid: ownerUid,
				preferences: {},
				routing: {
					skillAutoMatch: true,
					fallbackToMainModel: true,
					confidenceThreshold: .8,
					routerTimeoutMs: 3e3
				}
			}
		};
	}
	getSnapshot() {
		return {
			...this.snapshot,
			entries: this.snapshot.entries.map((entry) => ({ ...entry })),
			config: {
				...this.snapshot.config,
				preferences: { ...this.snapshot.config.preferences },
				routing: { ...this.snapshot.config.routing }
			}
		};
	}
	async start(onChange) {
		this.onChange = onChange ?? null;
		await fs.mkdir(this.root, { recursive: true }).catch(() => void 0);
		const initial = await this.refresh();
		this.startWatcher();
		return {
			...initial,
			watching: Boolean(this.watcher)
		};
	}
	stop() {
		if (this.debounceTimer) clearTimeout(this.debounceTimer);
		this.debounceTimer = null;
		this.watcher?.close();
		this.watcher = null;
		this.onChange = null;
		this.snapshot = {
			...this.snapshot,
			watching: false
		};
	}
	async refresh() {
		if (this.refreshPromise) {
			this.refreshAgain = true;
			return this.refreshPromise;
		}
		this.refreshPromise = this.scan();
		try {
			return await this.refreshPromise;
		} finally {
			this.refreshPromise = null;
			if (this.refreshAgain) {
				this.refreshAgain = false;
				this.refresh();
			}
		}
	}
	async load(id) {
		const requested = String(id ?? "").trim();
		let entry = this.snapshot.entries.find((item) => item.id === requested);
		if (!entry) {
			await this.refresh();
			entry = this.snapshot.entries.find((item) => item.id === requested);
		}
		if (!entry) throw new Error(`未找到本地技能：${requested}`);
		if (entry.status !== "available") throw new Error(entry.error || "该技能当前不可用");
		const stat = await fs.stat(entry.path);
		if (!stat.isFile()) throw new Error("能力定义文件不存在");
		if (stat.size > MAX_SKILL_FILE_BYTES) throw new Error("能力定义文件超过 1 MB，已拒绝加载");
		const content = await fs.readFile(entry.path, "utf8");
		const resources = await fs.readdir(entry.directory, { withFileTypes: true }).then((items) => items.filter((item) => item.isFile() && !["skill.md", "plugin.json"].includes(item.name.toLowerCase())).map((item) => normalizeRelative(item.name))).catch(() => []);
		if (entry.kind === "plugin") {
			const parsed = parsePluginManifest(content, entry.id);
			return {
				...entry,
				name: parsed.name,
				desc: parsed.desc,
				content,
				body: content,
				resources
			};
		}
		const parsed = parseSkillFile(content, entry.id);
		return {
			...entry,
			name: parsed.name,
			desc: parsed.desc,
			content: parsed.content,
			body: parsed.body,
			resources
		};
	}
	/**
	* 读取技能目录内的单个文件（references/、scripts/、assets/ 下的资源）。
	*
	* 边界：路径必须是相对路径、不能是绝对路径、不能出现 `..`，
	* 解析后必须仍在技能目录内；只允许文本，超过上限截断并显式告知。
	* 这是给模型按需读 references/x.md 用的第三条递进层级——
	* 只有真正需要那一章时才花 token。
	*/
	async readResource(id, relativePath) {
		const requested = String(id ?? "").trim();
		let entry = this.snapshot.entries.find((item) => item.id === requested);
		if (!entry) {
			await this.refresh();
			entry = this.snapshot.entries.find((item) => item.id === requested);
		}
		if (!entry) throw new Error(`未找到本地技能：${requested}`);
		if (entry.status !== "available") throw new Error(entry.error || "该技能当前不可用");
		if (entry.kind !== "skill") throw new Error("只能读取技能子文件");
		const raw = String(relativePath ?? "").trim().replace(/\\/g, "/");
		if (!raw) throw new Error("缺少文件路径");
		if (path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) throw new Error("只允许技能目录内的相对路径");
		if (/[:\u0000-\u001f\u007f]/.test(raw) || raw.split("/").some((part) => !part || /[. ]$/.test(part))) throw new Error("无效的技能文件路径");
		const root = await fs.realpath(entry.directory);
		const target = await fs.realpath(path.resolve(root, raw)).catch(() => null);
		if (!target) throw new Error(`技能文件不存在：${raw}`);
		const relative = path.relative(root, target);
		if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw new Error("路径不能越过技能目录");
		const stat = await fs.stat(target).catch(() => null);
		if (!stat || !stat.isFile()) throw new Error(`技能文件不存在：${raw}`);
		if (stat.size > MAX_RESOURCE_FILE_BYTES) return {
			content: (await fs.readFile(target, "utf8")).slice(0, MAX_RESOURCE_FILE_BYTES),
			path: raw,
			size: stat.size,
			truncated: true
		};
		return {
			content: await fs.readFile(target, "utf8"),
			path: raw,
			size: stat.size,
			truncated: false
		};
	}
	async scan() {
		const previous = this.snapshot;
		await migrateLegacyCapabilityLayout(this.root);
		const skillsRoot = path.join(this.root, "skills");
		const pluginsRoot = path.join(this.root, "plugins");
		const files = await collectSkillFiles(skillsRoot).catch(() => []);
		const pluginFiles = await collectPluginManifests(pluginsRoot);
		const parsedEntries = [];
		const usedIds = /* @__PURE__ */ new Map();
		for (const file of files.sort((left, right) => left.localeCompare(right))) {
			const directory = path.dirname(file);
			const relativeDirectory = normalizeRelative(path.relative(skillsRoot, directory)) || ".";
			const fallbackId = relativeDirectory === "." ? "root-skill" : relativeDirectory;
			const stat = await fs.stat(file).catch(() => null);
			const updatedAt = stat?.mtimeMs ?? Date.now();
			try {
				if (!stat?.isFile()) throw new Error("SKILL.md 不可读取");
				if (stat.size > MAX_SKILL_FILE_BYTES) throw new Error("SKILL.md 超过 1 MB");
				const parsed = parseSkillFile(await fs.readFile(file, "utf8"), fallbackId);
				const baseId = normalizeSkillId(parsed.id || fallbackId, fallbackId);
				const seen = usedIds.get(baseId) ?? 0;
				usedIds.set(baseId, seen + 1);
				const id = seen === 0 ? baseId : `${baseId}#${seen + 1}`;
				parsedEntries.push({
					id,
					name: parsed.name,
					desc: parsed.desc,
					kind: "skill",
					path: file,
					directory,
					status: "available",
					updatedAt,
					...seen > 0 ? { error: `技能 ID 重复：${baseId}；此条已改用 ${id}` } : {}
				});
			} catch (error) {
				const baseId = fallbackId;
				const seen = usedIds.get(baseId) ?? 0;
				usedIds.set(baseId, seen + 1);
				parsedEntries.push({
					id: seen === 0 ? baseId : `${baseId}#${seen + 1}`,
					name: path.basename(directory) || "未命名技能",
					desc: "",
					kind: "skill",
					path: file,
					directory,
					status: "unavailable",
					error: error instanceof Error ? error.message : String(error),
					updatedAt
				});
			}
		}
		for (const file of pluginFiles.sort((left, right) => left.localeCompare(right))) {
			const directory = path.dirname(file);
			const directoryName = path.basename(directory);
			const fallbackId = directoryName || "plugin";
			const stat = await fs.stat(file).catch(() => null);
			const updatedAt = stat?.mtimeMs ?? Date.now();
			try {
				if (!stat?.isFile()) throw new Error("plugin.json 不可读取");
				if (stat.size > MAX_SKILL_FILE_BYTES) throw new Error("plugin.json 超过 1 MB");
				const parsed = parsePluginManifest(await fs.readFile(file, "utf8"), fallbackId);
				const baseId = normalizeSkillId(parsed.id || fallbackId, fallbackId);
				const seen = usedIds.get(baseId) ?? 0;
				usedIds.set(baseId, seen + 1);
				parsedEntries.push({
					id: seen === 0 ? baseId : `${baseId}#${seen + 1}`,
					name: parsed.name,
					desc: parsed.desc,
					kind: "plugin",
					path: file,
					directory,
					status: "available",
					updatedAt
				});
			} catch (error) {
				const seen = usedIds.get(fallbackId) ?? 0;
				usedIds.set(fallbackId, seen + 1);
				parsedEntries.push({
					id: seen === 0 ? fallbackId : `${fallbackId}#${seen + 1}`,
					name: directoryName || "未命名插件",
					desc: "",
					kind: "plugin",
					path: file,
					directory,
					status: "unavailable",
					error: error instanceof Error ? error.message : String(error),
					updatedAt
				});
			}
		}
		const before = snapshotMap(previous.entries);
		const after = snapshotMap(parsedEntries);
		const added = [...after.keys()].filter((id) => !before.has(id));
		const unlinked = [...before.keys()].filter((id) => !after.has(id));
		const changed = [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id));
		const configPath = path.join(this.root, "config.json");
		const existingConfigRaw = await fs.readFile(configPath, "utf8").catch(() => "");
		let existingConfig = null;
		try {
			existingConfig = existingConfigRaw ? JSON.parse(existingConfigRaw) : null;
		} catch {
			existingConfig = null;
		}
		const configDocument = skillConfigDocument(this.ownerUid, existingConfig);
		if (configDocument !== existingConfigRaw) await fs.writeFile(configPath, configDocument, "utf8").catch((error) => {
			console.warn("[skill-registry] failed to write config.json", error);
		});
		const config = JSON.parse(configDocument);
		this.revisions += 1;
		this.snapshot = {
			ownerUid: this.ownerUid,
			root: this.root,
			revision: this.revisions,
			scannedAt: Date.now(),
			entries: parsedEntries,
			unavailableCount: parsedEntries.filter((entry) => entry.status === "unavailable").length,
			watching: Boolean(this.watcher),
			config
		};
		await fs.rm(path.join(this.root, "api.md"), { force: true }).catch(() => void 0);
		if (previous.scannedAt > 0) this.onChange?.({
			...this.getSnapshot(),
			added,
			changed,
			unlinked
		});
		return this.getSnapshot();
	}
	scheduleRefresh() {
		if (this.debounceTimer) clearTimeout(this.debounceTimer);
		this.debounceTimer = setTimeout(() => {
			this.debounceTimer = null;
			this.refresh().catch((error) => {
				console.warn("[skill-registry] refresh failed", error);
			});
		}, CHANGE_DEBOUNCE_MS);
	}
	startWatcher() {
		if (this.watcher) return;
		try {
			this.watcher = watch(this.root, { recursive: true }, (_event, fileName) => {
				const changedName = path.basename(String(fileName ?? "")).toLowerCase();
				if (changedName.startsWith("config.json.tmp") || changedName === "api.md") return;
				this.scheduleRefresh();
			});
			this.watcher.on("error", (error) => {
				console.warn("[skill-registry] watcher error", error);
			});
			this.snapshot = {
				...this.snapshot,
				watching: true
			};
		} catch (error) {
			console.warn("[skill-registry] recursive watch unavailable", error);
			this.snapshot = {
				...this.snapshot,
				watching: false
			};
		}
	}
};
//#endregion
//#region electron/main/skill-injections.ts
var KINDS = [
	"tool",
	"http",
	"fs",
	"env"
];
function normalizePath(value) {
	return String(value ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}
function isUnderRoot(target, root) {
	const t = normalizePath(target).toLowerCase();
	const r = normalizePath(root).toLowerCase();
	if (!r) return false;
	return t === r || t.startsWith(`${r}/`);
}
/**
* 解析技能声明的注入项。
*
* 规则（任何一条不满足就拒绝，不会静默降级）：
* - 注入名必须非空且唯一
* - kind 必须是四种之一
* - tool：宿主必须提供同名工具
* - http：必须命中某个宿主声明的 http 前缀，且方法只能收紧不能放宽
* - fs：必须落在某个宿主声明的 fs 根目录之下
* - env：必须是宿主允许的环境变量
*/
function resolveInjections(declared, capabilities) {
	const resolved = [];
	const rejected = [];
	const seen = /* @__PURE__ */ new Set();
	for (const raw of declared ?? []) {
		const name = String(raw?.name ?? "").trim();
		const kind = raw?.kind;
		const target = String(raw?.target ?? "").trim();
		if (!name) {
			rejected.push({
				name: "",
				kind,
				reason: "注入名为空"
			});
			continue;
		}
		if (seen.has(name)) {
			rejected.push({
				name,
				kind,
				reason: "注入名重复"
			});
			continue;
		}
		if (!KINDS.includes(kind)) {
			rejected.push({
				name,
				kind,
				reason: `未知的注入类型：${String(kind)}`
			});
			continue;
		}
		seen.add(name);
		const sameKind = capabilities.filter((item) => item.kind === kind);
		if (kind === "tool") {
			if (!sameKind.find((item) => item.target === target)) {
				rejected.push({
					name,
					kind,
					reason: `宿主没有提供工具 ${target}`
				});
				continue;
			}
			resolved.push({
				name,
				kind,
				value: target,
				meta: { tool: target }
			});
			continue;
		}
		if (kind === "http") {
			if (!sameKind.find((item) => isUnderRoot(target, item.target))) {
				rejected.push({
					name,
					kind,
					reason: `${target} 不在允许的接口范围内`
				});
				continue;
			}
			const methods = (raw.methods?.length ? raw.methods : ["GET"]).map((m) => String(m).toUpperCase());
			resolved.push({
				name,
				kind,
				value: target,
				meta: {
					baseUrl: target,
					methods
				}
			});
			continue;
		}
		if (kind === "fs") {
			const hit = sameKind.find((item) => isUnderRoot(target, item.target));
			if (!hit) {
				rejected.push({
					name,
					kind,
					reason: `${target} 不在允许的目录范围内`
				});
				continue;
			}
			resolved.push({
				name,
				kind,
				value: target,
				meta: {
					readOnly: raw.readOnly !== false,
					root: normalizePath(hit.target)
				}
			});
			continue;
		}
		if (!sameKind.find((item) => item.target === target)) {
			rejected.push({
				name,
				kind,
				reason: `环境变量 ${target} 未被允许`
			});
			continue;
		}
		resolved.push({
			name,
			kind,
			value: target,
			meta: { env: target }
		});
	}
	return {
		resolved,
		rejected
	};
}
/** 把解析结果整理成脚本启动时注入的环境变量（tool 只给标识，由宿主回调） */
function buildInjectionEnv(result) {
	const payload = {
		skills: result.resolved.map((item) => ({
			name: item.name,
			kind: item.kind,
			value: item.value,
			...item.meta ?? {}
		})),
		rejected: result.rejected
	};
	return { SKILL_INJECTIONS: JSON.stringify(payload) };
}
//#endregion
//#region electron/main/skill-runner.ts
var RUNTIME_COMMAND = {
	node: process.platform === "win32" ? "node.exe" : "node",
	python: process.platform === "win32" ? "python.exe" : "python3",
	powershell: process.platform === "win32" ? "powershell.exe" : "pwsh",
	shell: process.platform === "win32" ? "cmd.exe" : "sh"
};
var DEFAULT_TIMEOUT_MS = 6e4;
var MAX_OUTPUT = 64 * 1024;
function collect(stream, sink) {
	if (!stream) return;
	stream.on("data", (chunk) => {
		if (sink.join("").length > MAX_OUTPUT) return;
		sink.push(chunk.toString("utf8"));
	});
}
/**
* 执行技能入口脚本，并把声明的接口注入进去。
*
* 安全边界：
* - 脚本路径必须落在 skillDir 内（复用 resolveSkillFile 的穿越防护）
* - 注入项逐条校验，未通过的不注入，只在 rejected 里回报
* - 超时强制结束进程
*/
async function runSkillScript(request) {
	const startedAt = Date.now();
	const timeoutMs = Math.max(1e3, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);
	let scriptPath;
	try {
		scriptPath = resolveSkillFile(request.skillDir, request.entrypoint);
	} catch (error) {
		return {
			ok: false,
			code: null,
			stdout: "",
			stderr: "",
			rejected: [],
			durationMs: Date.now() - startedAt,
			error: error instanceof Error ? error.message : String(error)
		};
	}
	const injection = resolveInjections(request.injections, request.capabilities);
	const command = RUNTIME_COMMAND[request.runtime];
	if (!command) return {
		ok: false,
		code: null,
		stdout: "",
		stderr: "",
		rejected: injection.rejected,
		durationMs: Date.now() - startedAt,
		error: `不支持的运行时：${String(request.runtime)}`
	};
	const args = request.runtime === "shell" && process.platform === "win32" ? [
		"/d",
		"/s",
		"/c",
		scriptPath,
		...request.args ?? []
	] : request.runtime === "powershell" ? [
		"-NoProfile",
		"-ExecutionPolicy",
		"Bypass",
		"-File",
		scriptPath,
		...request.args ?? []
	] : [scriptPath, ...request.args ?? []];
	const env = {
		...process.env,
		...buildInjectionEnv(injection),
		SKILL_DIR: path.resolve(request.skillDir),
		...request.extraEnv ?? {}
	};
	return new Promise((resolve) => {
		const stdout = [];
		const stderr = [];
		const child = spawn(command, args, {
			cwd: path.resolve(request.skillDir),
			env,
			windowsHide: true,
			stdio: [
				"ignore",
				"pipe",
				"pipe"
			]
		});
		let settled = false;
		let timedOut = false;
		const finish = (result) => {
			if (settled) return;
			settled = true;
			resolve({
				ok: result.ok ?? false,
				code: result.code ?? null,
				stdout: stdout.join("").slice(0, MAX_OUTPUT),
				stderr: stderr.join("").slice(0, MAX_OUTPUT),
				rejected: injection.rejected,
				durationMs: Date.now() - startedAt,
				...result.error ? { error: result.error } : {}
			});
		};
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill("SIGKILL");
		}, timeoutMs);
		collect(child.stdout, stdout);
		collect(child.stderr, stderr);
		child.on("error", (error) => {
			clearTimeout(timer);
			finish({
				ok: false,
				error: error.message
			});
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			finish({
				ok: timedOut ? false : code === 0,
				code,
				...timedOut ? { error: `脚本执行超过 ${timeoutMs}ms，已终止` } : {}
			});
		});
	});
}
//#endregion
//#region electron/main/web-tools.ts
/**
* 无头联网工具：web_fetch / web_search。
*
* 走主进程的 fetch，不打开任何窗口。
* 「读一个网页」不该在用户屏幕上弹浏览器——那是 open_webpage 的语义。
*/
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
var MAX_BYTES = 200 * 1024;
var HARD_MAX_BYTES = 2 * 1024 * 1024;
/** SSRF 防护：拦 localhost/私网/保留地址（域名解析绕过需 DNS 校验，此处拦字面量与常见主机名） */
function isBlockedHost(hostname) {
	const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
	if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
	const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!m) return false;
	const [a, b] = [Number(m[1]), Number(m[2])];
	return a === 127 || a === 10 || a === 0 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 169 && b === 254 || a >= 224;
}
function assertPublicUrl(url) {
	const u = new URL(url);
	if (!/^https?:$/.test(u.protocol)) throw new Error("只允许 http/https");
	if (isBlockedHost(u.hostname)) throw new Error("禁止访问本地/私网地址");
}
var TIMEOUT_MS = 2e4;
async function request(url) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	try {
		assertPublicUrl(url);
		const response = await fetch(url, {
			redirect: "follow",
			signal: controller.signal,
			headers: {
				"user-agent": USER_AGENT,
				accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
				"accept-language": "zh-CN,zh;q=0.9,en;q=0.8"
			}
		});
		assertPublicUrl(response.url || url);
		if (Number(response.headers.get("content-length") ?? 0) > HARD_MAX_BYTES) throw new Error("响应过大");
		const buffer = Buffer.from(await response.arrayBuffer());
		if (buffer.length > HARD_MAX_BYTES) throw new Error("响应过大");
		const body = buffer.subarray(0, MAX_BYTES).toString("utf8");
		return {
			status: response.status,
			body,
			finalUrl: response.url || url
		};
	} finally {
		clearTimeout(timer);
	}
}
var ENTITIES = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: "\"",
	"#39": "'",
	nbsp: " "
};
function decodeEntities(text) {
	return text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&([a-z#0-9]+);/gi, (match, name) => ENTITIES[String(name).toLowerCase()] ?? match);
}
/** 粗暴但够用的正文提取：去脚本/样式/标签，压缩空白 */
function htmlToText(html) {
	return decodeEntities(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/(p|div|section|article|li|h[1-6]|tr)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t\u00a0]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
function extractTitle(html) {
	const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
	return match ? decodeEntities(match[1]).replace(/\s+/g, " ").trim() : "";
}
function resolveImageUrl(candidate, baseUrl) {
	const value = decodeEntities(candidate).trim();
	if (!value) return "";
	try {
		const resolved = new URL(value, baseUrl);
		return /^https?:$/.test(resolved.protocol) ? resolved.href : "";
	} catch {
		return "";
	}
}
function extractPreviewImage(html, baseUrl) {
	const candidates = [];
	for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
		if (!/\b(?:property|name)\s*=\s*["'](?:og:image(?::url)?|twitter:image(?::src)?)["']/i.test(tag)) continue;
		const content = tag.match(/\bcontent\s*=\s*(["'])(.*?)\1/is)?.[2];
		if (content) candidates.push(content);
	}
	for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
		if (!/\brel\s*=\s*["']image_src["']/i.test(tag)) continue;
		const href = tag.match(/\bhref\s*=\s*(["'])(.*?)\1/is)?.[2];
		if (href) candidates.push(href);
	}
	for (const candidate of candidates) {
		const resolved = resolveImageUrl(candidate, baseUrl);
		if (resolved) return resolved;
	}
	return "";
}
/**
* 隐藏窗口抓取：真浏览器内核，但 show:false，用户看不到。
*
* 纯 HTTP 抓回来往往是空壳（内容靠 JS 渲染），这时候必须让页面真正跑起来。
* 这也是"无头浏览器"该有的样子：能力在本地，窗口不在用户屏幕上。
*/
async function fetchWithHiddenWindow(url) {
	let win = null;
	try {
		win = new BrowserWindow({
			show: false,
			width: 1280,
			height: 900,
			skipTaskbar: true,
			focusable: false,
			webPreferences: {
				javascript: true,
				images: false,
				sandbox: true,
				contextIsolation: true,
				backgroundThrottling: false
			}
		});
		assertPublicUrl(url);
		await win.loadURL(url);
		await new Promise((resolve) => setTimeout(resolve, 1200));
		const payload = await win.webContents.executeJavaScript(`(() => ({
        title: document.title || '',
        text: document.body ? document.body.innerText : '',
        imageUrl: (() => {
          const meta = document.querySelector(
            'meta[property="og:image"],meta[property="og:image:url"],meta[name="twitter:image"],meta[name="twitter:image:src"]'
          );
          const link = document.querySelector('link[rel="image_src"]');
          const value = meta?.getAttribute('content') || link?.getAttribute('href') || '';
          try {
            if (!value) return '';
            const resolved = new URL(value, location.href);
            return /^https?:$/.test(resolved.protocol) ? resolved.href : '';
          } catch { return ''; }
        })(),
      }))()`, true);
		const text = String(payload?.text ?? "").replace(/[ \t\u00a0]+/g, " ").trim();
		if (text === "") return {
			ok: true,
			data: {
				url,
				title: String(payload?.title ?? ""),
				length: 0,
				text: "",
				truncated: false,
				empty: true,
				mode: "headless-window"
			}
		};
		return {
			ok: true,
			data: {
				url,
				title: String(payload?.title ?? ""),
				length: text.length,
				text: text.slice(0, 2e4),
				truncated: text.length > 2e4,
				...payload?.imageUrl ? { image_url: String(payload.imageUrl) } : {},
				mode: "headless-window"
			}
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	} finally {
		try {
			win?.destroy();
		} catch {}
	}
}
/** 读取一个网页的正文（不打开窗口） */
async function webFetch(url) {
	let target = String(url ?? "").trim();
	if (!target) return {
		ok: false,
		error: "缺少 url"
	};
	if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
	let httpFailure = "";
	try {
		const { status, body, finalUrl } = await request(target);
		if (status >= 400) httpFailure = `网页返回 ${status}`;
		else {
			const isHtml = /<html|<body|<div/i.test(body);
			const text = isHtml ? htmlToText(body) : body.trim();
			const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
			if (!(text.length < 400 && cjk < 20)) {
				const previewImage = extractPreviewImage(body, finalUrl);
				return {
					ok: true,
					data: {
						url: finalUrl,
						title: isHtml ? extractTitle(body) : "",
						length: text.length,
						text: text.slice(0, 2e4),
						truncated: text.length > 2e4,
						...previewImage ? { image_url: previewImage } : {},
						mode: "http"
					}
				};
			}
			httpFailure = "静态抓取拿不到正文";
		}
	} catch (error) {
		httpFailure = error instanceof Error ? error.name === "AbortError" ? "请求超时" : error.message : String(error);
	}
	const headless = await fetchWithHiddenWindow(target);
	if (headless.ok) return headless;
	return {
		ok: false,
		error: `${httpFailure}；隐藏窗口也没读到：${headless.error ?? "未知错误"}`
	};
}
function parseBing(html) {
	const hits = [];
	const blocks = html.split(/<li class="b_algo"/i).slice(1);
	for (const block of blocks) {
		const link = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
		if (!link) continue;
		const snippet = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? block.match(/<div class="b_caption"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "";
		const url = decodeEntities(link[1]);
		if (!/^https?:\/\//i.test(url)) continue;
		hits.push({
			title: decodeEntities(link[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim(),
			url,
			snippet: htmlToText(snippet).slice(0, 220)
		});
		if (hits.length >= 8) break;
	}
	return hits;
}
function parseDuckDuckGo(html) {
	const hits = [];
	const blocks = html.split(/<div class="result results_links/i).slice(1);
	for (const block of blocks) {
		const link = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
		if (!link) continue;
		let url = decodeEntities(link[1]);
		const wrapped = url.match(/uddg=([^&]+)/);
		if (wrapped) url = decodeURIComponent(wrapped[1]);
		const snippet = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "";
		if (!/^https?:\/\//i.test(url)) continue;
		hits.push({
			title: decodeEntities(link[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim(),
			url,
			snippet: htmlToText(snippet).slice(0, 220)
		});
		if (hits.length >= 8) break;
	}
	return hits;
}
/** 搜索网页（不打开窗口），返回标题 + 链接 + 摘要 */
async function webSearch(query) {
	const keyword = String(query ?? "").trim();
	if (!keyword) return {
		ok: false,
		error: "缺少 query"
	};
	const endpoints = [`https://cn.bing.com/search?q=${encodeURIComponent(keyword)}&setlang=zh-CN`, `https://html.duckduckgo.com/html/?q=${encodeURIComponent(keyword)}`];
	const errors = [];
	for (const endpoint of endpoints) try {
		const { status, body } = await request(endpoint);
		if (status >= 400) {
			errors.push(`${new URL(endpoint).host} ${status}`);
			continue;
		}
		const hits = endpoint.includes("bing") ? parseBing(body) : parseDuckDuckGo(body);
		if (hits.length) return {
			ok: true,
			data: {
				query: keyword,
				engine: new URL(endpoint).host,
				results: hits
			}
		};
		errors.push(`${new URL(endpoint).host} 没有解析到结果`);
	} catch (error) {
		errors.push(`${new URL(endpoint).host}: ${error instanceof Error ? error.message : String(error)}`);
	}
	return {
		ok: false,
		error: `搜索失败：${errors.join("；")}`
	};
}
/** 按工具名分发（web_search / web_fetch） */
async function runWebTool(name, args) {
	const payload = args ?? {};
	if (name === "web_fetch") return webFetch(String(payload.url ?? ""));
	if (name === "web_search") return webSearch(String(payload.query ?? ""));
	return {
		ok: false,
		error: `未知联网工具：${name}`
	};
}
//#endregion
//#region electron/main/soul-storage.ts
var SOUL_FILE = "SOUL.md";
var LEGACY_SOUL_FILE = "soul.md";
var ENCRYPTED_FILE = "SOUL.enc";
var MAX_SOUL_BYTES = 256 * 1024;
/**
* Agent 名称来自服务端，不能直接作为目录名。
* 保留中文和常规字符，移除 Windows 非法字符及路径穿越片段。
*/
function safeAgentFolderName(agentName) {
	const normalized = String(agentName ?? "").normalize("NFKC").trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/\.{2,}/g, ".").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 80);
	return normalized && normalized !== "." && normalized !== ".." ? normalized : "agent";
}
function soulPaths(root, agentName) {
	const agentDir = path.join(root, safeAgentFolderName(agentName));
	return {
		agentDir,
		soulPath: path.join(agentDir, ENCRYPTED_FILE),
		legacySoulPath: path.join(agentDir, LEGACY_SOUL_FILE),
		plainPath: path.join(agentDir, SOUL_FILE)
	};
}
async function readIfExists(file) {
	try {
		return await fs.readFile(file, "utf8");
	} catch (error) {
		if (error.code === "ENOENT") return null;
		throw error;
	}
}
async function readBufferIfExists(file) {
	try {
		return await fs.readFile(file);
	} catch (error) {
		if (error.code === "ENOENT") return null;
		throw error;
	}
}
function encryptionReady() {
	try {
		return safeStorage.isEncryptionAvailable();
	} catch {
		return false;
	}
}
/** 读加密文件；系统加密不可用或文件损坏时抛错，绝不静默返回空 */
async function readEncrypted(file) {
	const buffer = await readBufferIfExists(file);
	if (buffer === null) return "";
	if (!encryptionReady()) throw new Error("系统加密不可用，无法读取本地设定");
	return safeStorage.decryptString(buffer);
}
/** 原子写入加密文件，并把旧文件备份为 SOUL.enc.bak */
async function writeEncrypted(file, content) {
	if (!encryptionReady()) throw new Error("系统加密不可用，无法保存本地设定");
	const buffer = safeStorage.encryptString(content);
	await fs.mkdir(path.dirname(file), { recursive: true });
	const existing = await readBufferIfExists(file);
	if (existing !== null) await fs.writeFile(`${file}.bak`, existing);
	const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
	await fs.writeFile(temporary, buffer);
	await fs.rename(temporary, file);
}
/** 读内容：优先加密文件；没有则回退到明文（迁移前） */
async function readSoulContent(target) {
	if (await readBufferIfExists(target.soulPath) !== null) return {
		content: await readEncrypted(target.soulPath),
		encrypted: true,
		selectedPath: target.soulPath
	};
	const plainPath = await readIfExists(target.plainPath) !== null ? target.plainPath : null;
	const legacyPath = plainPath === null && await readIfExists(target.legacySoulPath) !== null ? target.legacySoulPath : null;
	const matched = plainPath ?? legacyPath;
	if (matched !== null) return {
		content: await readIfExists(matched) ?? "",
		encrypted: false,
		selectedPath: matched
	};
	return {
		content: null,
		encrypted: false,
		selectedPath: target.soulPath
	};
}
async function loadSoul(root, agentName, legacyAgentRoot) {
	const target = soulPaths(root, agentName);
	await fs.mkdir(target.agentDir, { recursive: true });
	const current = await readSoulContent(target);
	if (current.content !== null) return {
		agentDir: target.agentDir,
		soulPath: target.soulPath,
		content: current.content,
		createdFile: false
	};
	if (legacyAgentRoot) {
		const legacyDir = path.join(legacyAgentRoot, safeAgentFolderName(agentName));
		const legacyContent = await readIfExists(path.join(legacyDir, SOUL_FILE)) ?? await readIfExists(path.join(legacyDir, LEGACY_SOUL_FILE));
		if (legacyContent !== null) {
			await writeEncrypted(target.soulPath, legacyContent);
			return {
				agentDir: target.agentDir,
				soulPath: target.soulPath,
				content: legacyContent,
				createdFile: true
			};
		}
	}
	return {
		agentDir: target.agentDir,
		soulPath: target.soulPath,
		content: "",
		createdFile: false
	};
}
async function saveSoul(root, agentName, content) {
	if (Buffer.byteLength(content, "utf8") > MAX_SOUL_BYTES) throw new Error("本地设定超过 256 KB，无法保存");
	const target = soulPaths(root, agentName);
	await writeEncrypted(target.soulPath, content);
	return {
		agentDir: target.agentDir,
		soulPath: target.soulPath,
		content,
		createdFile: true
	};
}
/**
* 把历史上的明文 SOUL.md 迁成加密文件。
*
* 迁移顺序：写加密文件 → 解密校验 → 校验通过才删明文。
* 任何一步失败都保留明文，避免用户人设丢失。
*/
async function migrateSouls(root) {
	let migrated = 0;
	let entries;
	try {
		entries = await fs.readdir(root, { withFileTypes: true });
	} catch {
		return 0;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const target = soulPaths(root, entry.name);
		const plain = await readIfExists(target.plainPath) ?? await readIfExists(target.legacySoulPath);
		if (plain === null) continue;
		try {
			const existing = await readSoulContent(target);
			if (existing.content !== null && existing.encrypted) {
				await fs.unlink(target.plainPath).catch(() => {});
				await fs.unlink(target.legacySoulPath).catch(() => {});
				continue;
			}
			const cleaned = plain.replace(/<!--\s*可直接编辑本文件[^>]*-->\s*/u, "<!-- 本文件由客户端加密保存，请通过对话或客户端修改。 -->\n");
			await writeEncrypted(target.soulPath, cleaned);
			if (await readEncrypted(target.soulPath) !== cleaned) throw new Error("迁移校验失败");
			await fs.unlink(target.plainPath).catch(() => {});
			await fs.unlink(target.legacySoulPath).catch(() => {});
			migrated += 1;
		} catch (error) {
			console.warn("[soul] migrate failed", entry.name, error);
		}
	}
	return migrated;
}
async function listSouls(root) {
	let entries;
	try {
		entries = await fs.readdir(root, { withFileTypes: true });
	} catch (error) {
		if (error.code === "ENOENT") return [];
		throw error;
	}
	const items = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const target = soulPaths(root, entry.name);
		let content = null;
		try {
			content = (await readSoulContent(target)).content;
		} catch (error) {
			console.warn("[soul] decrypt failed", entry.name, error);
			continue;
		}
		if (content === null) continue;
		const stat = await fs.stat(await readBufferIfExists(target.soulPath) !== null ? target.soulPath : target.plainPath).catch(() => null);
		items.push({
			agentName: entry.name,
			soulPath: target.soulPath,
			content,
			updatedAt: stat?.mtimeMs ?? 0,
			fragmentCount: (content.match(/^##\s+/gm) ?? []).length
		});
	}
	return items.sort((left, right) => right.updatedAt - left.updatedAt);
}
//#endregion
//#region electron/main/external-browser.ts
var DEBUG_HOST = "127.0.0.1";
var INTERACTIVE_SELECTOR = "a[href],button,input,textarea,select,[role=\"button\"],[tabindex],[contenteditable]";
var MAX_SNAPSHOT_ITEMS = 120;
/**
* CDP 调试端口。
*
* 不再固定 9333：固定端口等于把「可被本地任意程序连接的调试入口」暴露出去
*（本机其他进程连上就能完全控制浏览器）。这里每次启动挑一个随机空闲端口，
* 只绑定 127.0.0.1，并且端口只保存在本进程内存里，不写盘、不暴露给渲染层。
*/
var debugPort = null;
var browserPromise = null;
var activePage = null;
function endpointUrl() {
	return debugPort ? `http://${DEBUG_HOST}:${debugPort}` : "";
}
/** 向系统申请一个随机可用端口，随后立刻释放，交给 Chromium 绑定。 */
async function pickFreeLoopbackPort() {
	return new Promise((resolve, reject) => {
		const server = net$1.createServer();
		server.once("error", reject);
		server.listen({
			host: DEBUG_HOST,
			port: 0,
			exclusive: true
		}, () => {
			const address = server.address();
			const port = typeof address === "object" && address ? address.port : 0;
			server.close(() => {
				if (port > 0) resolve(port);
				else reject(/* @__PURE__ */ new Error("无法分配本地调试端口"));
			});
		});
	});
}
function browserExecutable() {
	return [
		path.join(process.env.PROGRAMFILES || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
		path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
		path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
		path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
		path.join(process.env.PROGRAMFILES || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
		path.join(process.env.LOCALAPPDATA || "", "Microsoft", "Edge", "Application", "msedge.exe")
	].find((candidate) => candidate && existsSync(candidate)) || "";
}
async function endpointReady() {
	const url = endpointUrl();
	if (!url) return false;
	try {
		return (await fetch(`${url}/json/version`, { signal: AbortSignal.timeout(800) })).ok;
	} catch {
		return false;
	}
}
async function waitForEndpoint() {
	const deadline = Date.now() + 15e3;
	while (Date.now() < deadline) {
		if (await endpointReady()) return;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	debugPort = null;
	throw new Error("AI 桌面浏览器启动超时，请确认已安装 Chrome 或 Microsoft Edge");
}
async function launchDedicatedEdge() {
	if (await endpointReady()) return;
	const executable = browserExecutable();
	if (!executable) throw new Error("未找到 Chrome 或 Microsoft Edge，请先安装其中一个");
	const profileDir = path.join(app.getPath("userData"), "ai-browser-profile");
	await fs.mkdir(profileDir, { recursive: true });
	debugPort = await pickFreeLoopbackPort();
	spawn(executable, [
		`--remote-debugging-port=${debugPort}`,
		`--remote-debugging-address=${DEBUG_HOST}`,
		`--user-data-dir=${profileDir}`,
		"--no-first-run",
		"--no-default-browser-check",
		"about:blank"
	], {
		detached: true,
		stdio: "ignore",
		windowsHide: false
	}).unref();
	await waitForEndpoint();
}
async function getBrowser() {
	if (browserPromise) {
		try {
			const connected = await browserPromise;
			if (connected.isConnected()) return connected;
		} catch {}
		browserPromise = null;
	}
	browserPromise = (async () => {
		await launchDedicatedEdge();
		const endpoint = endpointUrl();
		if (!endpoint) throw new Error("AI 桌面浏览器调试端口不可用");
		return chromium.connectOverCDP(endpoint);
	})();
	return browserPromise;
}
function context(browser) {
	const existing = browser.contexts()[0];
	if (existing) return existing;
	throw new Error("AI 桌面浏览器没有可用上下文");
}
async function getPage() {
	if (activePage && !activePage.isClosed()) return activePage;
	const browserContext = context(await getBrowser());
	activePage = browserContext.pages().find((page) => !page.isClosed()) || null;
	if (!activePage) activePage = await browserContext.newPage();
	return activePage;
}
function ok(data) {
	return {
		ok: true,
		data
	};
}
function fail(error) {
	return {
		ok: false,
		error: error instanceof Error ? error.message : String(error)
	};
}
async function executeExternalBrowser(action, args = {}) {
	try {
		if (action === "status") return ok({
			endpoint: endpointUrl(),
			connected: await endpointReady()
		});
		if (action !== "open" && !await endpointReady()) return fail("桌面浏览器没有打开。读取网页请用服务端的 web_fetch（browser_read 传 url），它不需要浏览器。");
		const page = await getPage();
		switch (action) {
			case "open": {
				const url = String(args.url ?? "").trim();
				if (!/^(https?|file):\/\//i.test(url)) throw new Error("桌面浏览器仅支持 http://、https:// 或 file:// 地址");
				await page.goto(url, {
					waitUntil: "domcontentloaded",
					timeout: 3e4
				});
				return ok({
					mode: "desktop",
					url: page.url(),
					title: await page.title()
				});
			}
			case "snapshot": return ok(await page.evaluate(({ selector, limit }) => {
				const nodes = Array.from(document.querySelectorAll(selector));
				const items = [];
				for (let index = 0; index < nodes.length; index += 1) {
					if (items.length >= limit) break;
					const element = nodes[index];
					const style = window.getComputedStyle(element);
					if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0 || element.getClientRects().length === 0) continue;
					const text = (element.innerText || element.value || element.getAttribute("aria-label") || element.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 80);
					const tag = element.tagName.toLowerCase();
					if (!text && tag === "a") continue;
					items.push({
						index,
						tag,
						...text ? { text } : {},
						...element.getAttribute("href") ? { href: element.getAttribute("href") } : {},
						...element.getAttribute("placeholder") ? { placeholder: element.getAttribute("placeholder") } : {}
					});
				}
				return {
					url: location.href,
					title: document.title,
					items
				};
			}, {
				selector: INTERACTIVE_SELECTOR,
				limit: MAX_SNAPSHOT_ITEMS
			}));
			case "read": return ok(await page.evaluate(() => ({
				url: location.href,
				title: document.title,
				description: document.querySelector("meta[name=\"description\"]")?.getAttribute("content") || "",
				text: (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 6e3)
			})));
			case "click": {
				const selector = String(args.selector ?? "").trim();
				const text = String(args.text ?? "").trim();
				if (selector) await page.locator(selector).first().click();
				else if (text) await page.getByText(text, { exact: false }).first().click();
				else {
					const index = Number(args.index);
					if (!Number.isInteger(index) || index < 0) throw new Error("点击需要 index、selector 或 text");
					if (!await page.evaluate(({ selector, index }) => {
						const element = Array.from(document.querySelectorAll(selector))[index];
						if (!element) return false;
						element.scrollIntoView({ block: "center" });
						element.click();
						return true;
					}, {
						selector: INTERACTIVE_SELECTOR,
						index
					})) throw new Error("页面元素不存在或已经失效");
				}
				return ok({ clicked: true });
			}
			case "type": {
				const content = String(args.text ?? "");
				if (!content) throw new Error("输入内容不能为空");
				const selector = String(args.selector ?? "").trim();
				const index = Number(args.index);
				let locator;
				if (selector) locator = page.locator(selector).first();
				else if (Number.isInteger(index) && index >= 0) locator = page.locator(INTERACTIVE_SELECTOR).nth(index);
				else locator = page.locator("input:not([type=\"hidden\"]),textarea,[contenteditable=\"true\"],[role=\"searchbox\"]").first();
				await locator.fill(content);
				if (args.submit === true) await locator.press("Enter");
				return ok({
					typed: true,
					submitted: args.submit === true
				});
			}
			case "eval": {
				const script = String(args.script ?? "");
				if (!script) throw new Error("script 不能为空");
				const currentUrl = page.url();
				let protocol = "";
				try {
					protocol = new URL(currentUrl).protocol.toLowerCase();
				} catch {
					protocol = "";
				}
				if (protocol !== "http:" && protocol !== "https:") throw new Error(`eval 只允许在 http/https 页面执行，当前页面：${currentUrl || "about:blank"}`);
				return ok(await page.evaluate((source) => {
					return (0, eval)(source);
				}, script) ?? null);
			}
			case "back":
				await page.goBack({ waitUntil: "domcontentloaded" });
				return ok({ action: "back" });
			case "forward":
				await page.goForward({ waitUntil: "domcontentloaded" });
				return ok({ action: "forward" });
			case "reload":
				await page.reload({ waitUntil: "domcontentloaded" });
				return ok({ action: "reload" });
			default: throw new Error(`不支持的桌面浏览器操作：${action}`);
		}
	} catch (error) {
		return fail(error);
	}
}
//#endregion
//#region electron/main/memory-index.ts
var MEMORY_INDEX_FILENAME = "索引.md";
var INDEX_HEADER = [
	"# 本地记忆索引",
	"",
	"| 日期 | 关键词 | 笔记标题 |",
	"| --- | --- | --- |"
];
var HEADER_READ_BYTES = 64 * 1024;
/**
* 注入模型的记忆上下文上限。
*
* 本地记忆索引曾经是全量注入：笔记一多（例如压测留下的 2000 条 fixture）就会
* 变成十几万字符，每一轮对话都要重新预填充，直接把首包时间拖到十几秒。
* 这里按「最近 N 条索引 + 每条正文限长 + 总字符上限」收口，旧笔记仍可通过
* read_local_memory 按标题读取。
*/
var MAX_INDEX_ENTRIES = 120;
/** 单条记忆正文最多注入多少字（超出只截断，不改原文件） */
var MAX_NOTE_CHARS = 1200;
/**
* 命中与闲聊两档预算。
*
* 记忆上下文每轮都随请求重发，直接计入后端 input 计费。闲聊轮次
* （query 无命中）不需要 3 篇正文和 120 条索引——那是纯浪费的
* token 开销。命中时才给完整预算，闲聊只带一小段索引。
*/
var HIT_CONTEXT_BUDGET = 6e3;
var IDLE_CONTEXT_BUDGET = 1600;
var HIT_INDEX_ENTRIES = 60;
var IDLE_INDEX_ENTRIES = 20;
function normalizeTags$1(value) {
	return String(value ?? "").replace(/^\[|\]$/g, "").split(",").map((tag) => tag.trim()).filter(Boolean);
}
function parseFrontmatter$1(raw) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
	if (!match) return {
		data: {},
		body: raw
	};
	const data = {};
	let listKey = "";
	for (const line of match[1].split(/\r?\n/)) {
		const listItem = /^\s+-\s+(.+)$/.exec(line);
		if (listItem && listKey) {
			const current = data[listKey];
			const value = listItem[1].replace(/^["']|["']$/g, "").trim();
			data[listKey] = current ? `${current}, ${value}` : value;
			continue;
		}
		const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
		if (!pair) continue;
		data[pair[1]] = pair[2].replace(/^["']|["']$/g, "").trim();
		listKey = data[pair[1]] ? "" : pair[1];
	}
	return {
		data,
		body: raw.slice(match[0].length)
	};
}
function cleanCell(value) {
	return String(value ?? "").replace(/\|/g, "｜").replace(/\r?\n/g, " ").trim();
}
function parseMemoryIndex(raw) {
	const entries = [];
	for (const line of raw.split(/\r?\n/)) {
		if (!line.trim().startsWith("|")) continue;
		const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
		if (cells.length < 3) continue;
		if (/^[-: ]+$/.test(cells[0])) continue;
		if (cells[0] === "日期" && cells[2] === "笔记标题") continue;
		entries.push({
			date: cells[0],
			keywords: cells[1],
			title: cells[2]
		});
	}
	return entries;
}
function serializeMemoryIndex(entries) {
	return [
		...INDEX_HEADER,
		...entries.map((entry) => `| ${cleanCell(entry.date)} | ${cleanCell(entry.keywords)} | ${cleanCell(entry.title)} |`),
		""
	].join("\n");
}
function memoryIndexPath(root) {
	return path.join(root, MEMORY_INDEX_FILENAME);
}
async function walkMarkdown(root, current = root, out = []) {
	let entries;
	try {
		entries = await fs.readdir(current, { withFileTypes: true });
	} catch {
		return out;
	}
	for (const entry of entries) {
		if (out.length >= 5e3) return out;
		if (entry.name.startsWith(".")) continue;
		const full = path.join(current, entry.name);
		if (entry.isDirectory()) await walkMarkdown(root, full, out);
		else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) out.push(full);
	}
	return out;
}
async function listMemoryNoteFiles(root) {
	const indexPath = memoryIndexPath(root);
	return (await walkMarkdown(root)).filter((file) => path.resolve(file) !== path.resolve(indexPath)).sort((left, right) => left.localeCompare(right));
}
async function readHeader(file) {
	const handle = await fs.open(file, "r");
	try {
		const buffer = Buffer.alloc(HEADER_READ_BYTES);
		const { bytesRead } = await handle.read(buffer, 0, HEADER_READ_BYTES, 0);
		const rawHeader = buffer.subarray(0, bytesRead).toString("utf8");
		const parsed = parseFrontmatter$1(rawHeader);
		return {
			rawHeader,
			data: parsed.data,
			bodyHeader: parsed.body
		};
	} finally {
		await handle.close();
	}
}
async function noteDescriptor(root, file) {
	const header = await readHeader(file);
	const stat = await fs.stat(file);
	const heading = /^#\s+(.+)$/m.exec(header.bodyHeader);
	const agentId = Number(header.data.agent_id);
	return {
		id: path.relative(root, file).split(path.sep).join("/"),
		title: header.data.title || heading?.[1]?.trim() || path.basename(file, ".md"),
		content: "",
		tags: normalizeTags$1(header.data.tags),
		agentId: Number.isFinite(agentId) && agentId > 0 ? agentId : null,
		agentName: header.data.agent_name || "本地",
		createdAt: header.data.created || stat.birthtime.toISOString(),
		updatedAt: header.data.updated || stat.mtime.toISOString(),
		filePath: file
	};
}
async function readFullNote(root, file) {
	const note = await noteDescriptor(root, file);
	const { body } = parseFrontmatter$1(await fs.readFile(file, "utf8"));
	return {
		...note,
		content: body.replace(/^#\s+.+\r?\n?/m, "").trim()
	};
}
function indexEntryForNote(note) {
	return {
		date: note.createdAt.slice(0, 10),
		keywords: note.tags.join("、") || "未分类",
		title: note.title
	};
}
async function writeIndex(root, entries) {
	await fs.mkdir(root, { recursive: true });
	const content = serializeMemoryIndex(entries);
	await fs.writeFile(memoryIndexPath(root), content, "utf8");
	return content;
}
/**
* 索引缺失时从各笔记的 frontmatter/标题区重建。
* 这里只读取每个文件头，不把历史正文装入上下文。
*/
async function ensureMemoryIndex(root) {
	const indexPath = memoryIndexPath(root);
	try {
		const existing = await fs.readFile(indexPath, "utf8");
		if (existing.includes("| 日期 | 关键词 | 笔记标题 |")) return existing;
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	const entries = [];
	for (const file of await listMemoryNoteFiles(root)) try {
		entries.push(indexEntryForNote(await noteDescriptor(root, file)));
	} catch {}
	entries.sort((left, right) => left.date.localeCompare(right.date));
	return writeIndex(root, entries);
}
async function upsertMemoryIndexEntry(root, note, previousTitle) {
	const current = parseMemoryIndex(await ensureMemoryIndex(root));
	const entry = indexEntryForNote(note);
	const entries = current.filter((item) => item.title !== entry.title && (!previousTitle || item.title !== previousTitle));
	entries.push(entry);
	return writeIndex(root, entries);
}
async function removeMemoryIndexEntry(root, title) {
	return writeIndex(root, parseMemoryIndex(await ensureMemoryIndex(root)).filter((entry) => entry.title !== title));
}
function formatRecentNote(note) {
	const content = note.content.length > MAX_NOTE_CHARS ? `${note.content.slice(0, MAX_NOTE_CHARS)}\n…（正文已截断）` : note.content;
	return [
		`### ${note.title}`,
		`日期：${note.createdAt.slice(0, 10)}`,
		`关键词：${note.tags.join("、") || "未分类"}`,
		"",
		content
	].join("\n");
}
function isFixtureToken(value) {
	return /(^|[、,，\s])fixture($|[、,，\s])/i.test(value);
}
/** 把用户这句话拆成检索词：英文/数字按词，中文按二元组 */
function tokenizeMemoryQuery(query) {
	const text = String(query ?? "").toLowerCase();
	const tokens = /* @__PURE__ */ new Set();
	for (const word of text.match(/[a-z0-9]{2,}/g) ?? []) tokens.add(word);
	for (const chunk of text.match(/[\u4e00-\u9fff]{2,}/g) ?? []) for (let index = 0; index < chunk.length - 1; index += 1) tokens.add(chunk.slice(index, index + 2));
	return [...tokens].slice(0, 32);
}
function textMatchesTokens(text, tokens) {
	if (tokens.length === 0) return false;
	const haystack = text.toLowerCase();
	return tokens.some((token) => haystack.includes(token));
}
/**
* 只保留最近/最相关的索引行，并标注被省略的条数。
* 索引本身按日期升序写入，所以末尾就是最近的记录。
*
* `fixture` 标签的数据是界面/压测用的测试记忆（文件自身也标注了
* `source: 0i0-fixture`），不应该进入模型上下文：它们既有几千条会撑爆 prompt，
* 又会把不存在的「测试经历」当成用户记忆喂给角色。
*/
function limitMemoryIndex(index, queryTokens = [], maxEntries = MAX_INDEX_ENTRIES) {
	const entries = parseMemoryIndex(index).filter((entry) => !isFixtureToken(entry.keywords));
	const ranked = entries.map((entry, order) => ({
		entry,
		order,
		hit: textMatchesTokens(`${entry.title} ${entry.keywords}`, queryTokens)
	}));
	ranked.sort((left, right) => Number(right.hit) - Number(left.hit) || right.order - left.order);
	const picked = ranked.slice(0, maxEntries).map((item) => item.entry);
	const shown = entries.filter((entry) => picked.includes(entry));
	return {
		block: shown.length > 0 ? serializeMemoryIndex(shown).trim() : "（暂无真实记忆）",
		total: entries.length,
		shown: shown.length
	};
}
/**
* 每轮只注入「与当前问题最相关」的记忆正文，再加一段按相关度排序的索引。
* 其余笔记仅参与 stat 排序，不读取正文。
*/
async function buildMemoryContext(root, limit = 3, query = "") {
	const index = await ensureMemoryIndex(root);
	const queryTokens = tokenizeMemoryQuery(query);
	const files = await listMemoryNoteFiles(root);
	const ranked = await Promise.all(files.map(async (file) => ({
		file,
		mtime: (await fs.stat(file)).mtimeMs
	})));
	ranked.sort((left, right) => right.mtime - left.mtime);
	const candidates = [];
	for (const item of ranked.slice(0, Math.min(ranked.length, 60))) {
		if (candidates.length >= 60) break;
		try {
			const note = await readFullNote(root, item.file);
			if (note.tags.some((tag) => isFixtureToken(tag))) continue;
			candidates.push(note);
		} catch {}
	}
	const scoredNotes = candidates.map((note) => ({
		note,
		hit: textMatchesTokens(`${note.title} ${note.tags.join(" ")} ${note.content.slice(0, 2e3)}`, queryTokens)
	}));
	const hasHits = scoredNotes.some((item) => item.hit);
	const contextBudget = hasHits ? HIT_CONTEXT_BUDGET : IDLE_CONTEXT_BUDGET;
	const indexEntries = hasHits ? HIT_INDEX_ENTRIES : IDLE_INDEX_ENTRIES;
	const recentNotes = (hasHits ? scoredNotes.filter((item) => item.hit) : scoredNotes).slice(0, Math.max(0, limit)).map((item) => item.note);
	const limited = limitMemoryIndex(index, queryTokens, indexEntries);
	const prompt = [
		"【本地记忆索引】",
		Math.max(0, limited.total - limited.shown) > 0 ? `索引共 ${limited.total} 条，为控制上下文只列出最近 ${limited.shown} 条；更早的笔记仍然存在，需要时用 read_local_memory 按标题读取。` : "",
		limited.block,
		"",
		...recentNotes.length ? ["【相关记忆正文】", recentNotes.map(formatRecentNote).join("\n\n")] : ["【记忆正文】", "（本轮无命中，未注入正文；需要时按标题调用 read_local_memory）"],
		"",
		"【本地记忆读取规则】",
		"索引中未列出的正文本轮没有加载。",
		"需要旧记忆时调用 read_local_memory，并用索引里的“笔记标题”作为 title。"
	].filter((line) => line !== "").join("\n");
	const bounded = prompt.length > contextBudget ? `${prompt.slice(0, contextBudget)}\n…（本地记忆上下文过长，已截断）` : prompt;
	return {
		indexPath: memoryIndexPath(root),
		index,
		recentNotes,
		prompt: bounded
	};
}
async function readMemoryByTitle(root, title) {
	const target = String(title ?? "").trim();
	if (!target) return null;
	const matches = [];
	for (const file of await listMemoryNoteFiles(root)) try {
		if ((await noteDescriptor(root, file)).title.trim() === target) matches.push({
			file,
			mtime: (await fs.stat(file)).mtimeMs
		});
	} catch {}
	matches.sort((left, right) => right.mtime - left.mtime);
	return matches[0] ? readFullNote(root, matches[0].file) : null;
}
//#endregion
//#region electron/main/memory-notes.ts
/**
* 本地记忆（Obsidian / Basic Memory 兼容）。
*
* 约定：vault 里每篇 `.md` 就是一条记忆，frontmatter 使用 Basic Memory 认得的字段
* （title / type / tags），额外带 agent_id、agent_name 方便按角色归组。
* 根目录 `索引.md` 每行记录一条记忆的日期、关键词和标题；对话上下文只带
* 索引与最近三条正文，其余正文通过 read_local_memory 按标题加载。
* 这样这份笔记既能在 Obsidian 里直接看，也能被 basic-memory 索引成知识图谱。
*/
/** 构建上下文要遍历整个 vault（笔记多时是纯 IO），短时间内复用同一份结果。 */
var MEMORY_CONTEXT_CACHE_MS = 1e4;
var memoryContextCache = null;
function invalidateMemoryContextCache() {
	memoryContextCache = null;
}
async function cachedMemoryContext(root, limit, query = "") {
	const now = Date.now();
	if (memoryContextCache && memoryContextCache.root === root && memoryContextCache.query === query && now - memoryContextCache.at < MEMORY_CONTEXT_CACHE_MS) return memoryContextCache.data;
	const data = await buildMemoryContext(root, limit, query);
	memoryContextCache = {
		root,
		at: now,
		data,
		query
	};
	return data;
}
/** vault 根目录：可用 OI0_MEMORY_VAULT 覆盖，默认放在「文档/0i0-memory」 */
function memoryVaultRoot() {
	const custom = (process.env.OI0_MEMORY_VAULT ?? "").trim();
	if (custom) return path.resolve(custom);
	return path.join(app.getPath("documents"), "0i0-memory");
}
function slugify(input) {
	return input.trim().toLowerCase().replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || `memory-${Date.now()}`;
}
function normalizeTags(tags) {
	if (Array.isArray(tags)) return tags.map((tag) => String(tag).trim()).filter(Boolean);
	if (typeof tags === "string" && tags.trim()) return tags.split(",").map((tag) => tag.trim()).filter(Boolean);
	return [];
}
/** 极简 frontmatter 解析：只认 `---` 包起来的 `key: value` 行 */
function parseFrontmatter(raw) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
	if (!match) return {
		data: {},
		body: raw
	};
	const data = {};
	let listKey = "";
	for (const line of match[1].split(/\r?\n/)) {
		const listItem = /^\s+-\s+(.+)$/.exec(line);
		if (listItem && listKey) {
			const current = data[listKey];
			const value = listItem[1].replace(/^["']|["']$/g, "").trim();
			data[listKey] = current ? `${current}, ${value}` : value;
			continue;
		}
		const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
		if (!pair) continue;
		data[pair[1]] = pair[2].replace(/^["']|["']$/g, "").trim();
		listKey = data[pair[1]] ? "" : pair[1];
	}
	return {
		data,
		body: raw.slice(match[0].length)
	};
}
function extractBasicMemoryMetadata(body) {
	const observations = [];
	const relations = [];
	const seen = /* @__PURE__ */ new Set();
	for (const line of body.split(/\r?\n/)) {
		const observation = /^\s*-\s+\[([^\]]+)\]\s+(.+)$/.exec(line);
		if (observation) observations.push(observation[2].trim());
		const bullet = /^\s*[-*]\s+([A-Za-z0-9_-]+)\s+/.exec(line);
		for (const match of line.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g)) {
			const target = match[1].trim();
			if (!target) continue;
			const type = bullet?.[1] || "links_to";
			const key = `${type}:${target}`.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			relations.push({
				type,
				target
			});
		}
	}
	return {
		observations,
		relations
	};
}
function serializeNote(input) {
	const tags = input.tags.length ? `[${input.tags.join(", ")}]` : "[]";
	return [
		"---",
		`title: "${input.title.replace(/"/g, "\\\"")}"`,
		"type: memory",
		`permalink: ${slugify(input.title)}`,
		`tags: ${tags}`,
		`agent_id: ${input.agentId ?? ""}`,
		`agent_name: "${input.agentName.replace(/"/g, "\\\"")}"`,
		`importance: ${input.importance}`,
		...input.memoryKey ? [`memory_key: ${input.memoryKey}`] : [],
		"source: 0i0",
		`created: ${input.createdAt}`,
		`updated: ${input.updatedAt}`,
		"---",
		"",
		`# ${input.title}`,
		"",
		input.content.trim(),
		...input.relatedTo.length ? [
			"",
			"## Relations",
			"",
			...input.relatedTo.map((target) => `- related_to [[${target.replace(/[\[\]]/g, "").trim()}]]`)
		] : [],
		""
	].join("\n");
}
async function listLocalMemoryNotes() {
	const root = memoryVaultRoot();
	await ensureMemoryIndex(root);
	const files = await listMemoryNoteFiles(root);
	const notes = [];
	for (const file of files) try {
		const { data, body } = parseFrontmatter(await fs.readFile(file, "utf8"));
		const stat = await fs.stat(file);
		const relative = path.relative(root, file).split(path.sep).join("/");
		const agentId = Number(data.agent_id);
		const heading = /^#\s+(.+)$/m.exec(body);
		const metadata = extractBasicMemoryMetadata(body);
		notes.push({
			id: relative,
			title: data.title || heading?.[1]?.trim() || path.basename(file, ".md"),
			content: body.replace(/^#\s+.+\r?\n?/m, "").trim(),
			tags: normalizeTags(data.tags?.replace(/^\[|\]$/g, "")),
			permalink: data.permalink || void 0,
			noteType: data.type || "note",
			memoryKey: data.memory_key || void 0,
			observations: metadata.observations,
			relations: metadata.relations,
			agentId: Number.isFinite(agentId) && agentId > 0 ? agentId : null,
			agentName: data.agent_name || "本地",
			importance: Math.min(5, Math.max(1, Number(data.importance) || 3)),
			createdAt: data.created || stat.birthtime.toISOString(),
			updatedAt: data.updated || stat.mtime.toISOString(),
			filePath: file
		});
	} catch {}
	return notes.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}
async function saveLocalMemoryNote(input) {
	const root = memoryVaultRoot();
	const title = (input.title || "").trim() || "未命名记忆";
	const agentId = typeof input.agentId === "number" && input.agentId > 0 ? input.agentId : null;
	const dir = path.join(root, agentId ? String(agentId) : "shared");
	await fs.mkdir(dir, { recursive: true });
	const importance = Math.min(5, Math.max(1, Math.round(input.importance ?? 3)));
	const requestedLocalId = String(input.localId ?? "").trim();
	const file = requestedLocalId ? path.resolve(root, requestedLocalId) : path.join(dir, `${slugify(title)}-${Date.now()}.md`);
	if (requestedLocalId && (!file.startsWith(path.resolve(root) + path.sep) || !file.toLowerCase().endsWith(".md"))) throw new Error("本地记忆路径无效");
	await fs.mkdir(path.dirname(file), { recursive: true });
	const now = (/* @__PURE__ */ new Date()).toISOString();
	let createdAt = now;
	let previousTitle = "";
	if (requestedLocalId) try {
		const existing = parseFrontmatter(await fs.readFile(file, "utf8"));
		createdAt = existing.data.created || now;
		previousTitle = existing.data.title || "";
	} catch {}
	const content = serializeNote({
		title,
		content: input.content ?? "",
		tags: normalizeTags(input.tags),
		agentId,
		agentName: input.agentName ?? "",
		importance,
		memoryKey: input.memoryKey,
		relatedTo: (input.relatedTo ?? []).map((target) => target.trim()).filter(Boolean),
		createdAt,
		updatedAt: now
	});
	await fs.writeFile(file, content, "utf8");
	const saved = {
		id: path.relative(root, file).split(path.sep).join("/"),
		title,
		content: (input.content ?? "").trim(),
		tags: normalizeTags(input.tags),
		permalink: slugify(title),
		noteType: "memory",
		memoryKey: input.memoryKey,
		observations: [],
		relations: (input.relatedTo ?? []).map((target) => target.trim()).filter(Boolean).map((target) => ({
			type: "related_to",
			target
		})),
		agentId,
		agentName: input.agentName ?? "",
		importance,
		createdAt,
		updatedAt: now,
		filePath: file
	};
	await upsertMemoryIndexEntry(root, {
		id: saved.id,
		title: saved.title,
		content: saved.content,
		tags: saved.tags,
		agentId: saved.agentId,
		agentName: saved.agentName,
		createdAt: saved.createdAt,
		updatedAt: saved.updatedAt,
		filePath: saved.filePath
	}, previousTitle);
	return saved;
}
async function removeLocalMemoryNote(id) {
	const root = memoryVaultRoot();
	const target = path.resolve(root, id);
	if (!target.startsWith(path.resolve(root) + path.sep)) return false;
	if (target === path.resolve(memoryIndexPath(root))) return false;
	let previousTitle = "";
	try {
		previousTitle = parseFrontmatter(await fs.readFile(target, "utf8")).data.title || "";
	} catch {
		return false;
	}
	try {
		await fs.unlink(target);
		if (previousTitle) await removeMemoryIndexEntry(root, previousTitle);
		return true;
	} catch {
		return false;
	}
}
/**
* 清空本地记忆库。
*
* 只删 vault 里的记忆笔记（.md，索引除外），不动用户自己放进去的其它文件；
* 删完重建索引，避免留下指向已删笔记的条目。
*/
async function clearLocalMemoryNotes() {
	const root = memoryVaultRoot();
	const files = await listMemoryNoteFiles(root);
	let removed = 0;
	for (const file of files) try {
		await fs.unlink(file);
		removed += 1;
	} catch {}
	try {
		await fs.unlink(memoryIndexPath(root));
	} catch {}
	try {
		await ensureMemoryIndex(root);
	} catch {}
	invalidateMemoryContextCache();
	return removed;
}
function registerMemoryNoteHandlers() {
	ipcMain.handle("memory-notes:list", async () => {
		try {
			return {
				ok: true,
				data: await listLocalMemoryNotes()
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:save", async (_event, input) => {
		try {
			const note = await saveLocalMemoryNote(input);
			invalidateMemoryContextCache();
			return {
				ok: true,
				data: note
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:clear", async () => {
		try {
			return {
				ok: true,
				data: { removed: await clearLocalMemoryNotes() }
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:remove", async (_event, id) => {
		try {
			const removed = await removeLocalMemoryNote(id);
			if (removed) invalidateMemoryContextCache();
			return {
				ok: true,
				data: { removed }
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:context", async (_event, query) => {
		try {
			return {
				ok: true,
				data: await cachedMemoryContext(memoryVaultRoot(), 3, typeof query === "string" ? query : "")
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:read-by-title", async (_event, title) => {
		try {
			return {
				ok: true,
				data: await readMemoryByTitle(memoryVaultRoot(), title)
			};
		} catch (error) {
			return {
				ok: false,
				error: error.message
			};
		}
	});
	ipcMain.handle("memory-notes:open-vault", async () => {
		const root = memoryVaultRoot();
		await fs.mkdir(root, { recursive: true }).catch(() => void 0);
		await ensureMemoryIndex(root).catch(() => void 0);
		const error = await shell.openPath(root);
		return error ? {
			ok: false,
			error
		} : { ok: true };
	});
}
//#endregion
//#region electron/main/model-keys.ts
/**
* 自建模型 Key 的本机加密存储（主进程）。
*
* 用户 Key 不进服务器：只在这台机器上用 Electron safeStorage 加密后落盘
* （Windows 走 DPAPI，绑定当前系统用户）。渲染进程只能拿到「有没有」和「前 3 后 4 位」，
* 真正发请求时由主进程把明文拼进去。
*
* 落盘位置：userData/user-model-keys.enc
*/
function keysFile() {
	return path.join(app.getPath("userData"), "user-model-keys.enc");
}
async function readAll$1() {
	try {
		const raw = await fs.readFile(keysFile());
		if (!raw.length) return {};
		if (!safeStorage.isEncryptionAvailable()) return {};
		const json = safeStorage.decryptString(raw);
		const parsed = JSON.parse(json);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}
async function writeAll$1(entry) {
	if (!safeStorage.isEncryptionAvailable()) throw new Error("系统加密不可用，无法安全保存 Key");
	const payload = safeStorage.encryptString(JSON.stringify(entry));
	await fs.mkdir(path.dirname(keysFile()), { recursive: true });
	await fs.writeFile(keysFile(), payload);
}
function mask(key) {
	if (key.length <= 8) return "****";
	return `${key.slice(0, 3)}…${key.slice(-4)}`;
}
function registerModelKeyHandlers() {
	/** 取某个供应商在本机的 Key（发 chat 请求时才用） */
	ipcMain.handle("model-keys:get", async (_event, providerId) => {
		const found = (await readAll$1())[String(providerId ?? "")] ?? [];
		try {
			await fs.appendFile(path.join(app.getPath("userData"), "model-keys.debug.log"), `${(/* @__PURE__ */ new Date()).toISOString()} get id=${String(providerId)} found=${found.length}\n`);
		} catch {}
		return found;
	});
	/** 保存（覆盖）某个供应商的 Key 列表 */
	ipcMain.handle("model-keys:set", async (_event, providerId, keys) => {
		const id = String(providerId ?? "");
		if (id === "") return {
			saved: false,
			error: "缺少供应商 id"
		};
		const list = Array.isArray(keys) ? keys.map((item) => String(item ?? "").trim()).filter(Boolean) : [];
		const all = await readAll$1();
		if (list.length === 0) delete all[id];
		else all[id] = list;
		await writeAll$1(all);
		try {
			await fs.appendFile(path.join(app.getPath("userData"), "model-keys.debug.log"), `${(/* @__PURE__ */ new Date()).toISOString()} set id=${id} count=${list.length}\n`);
		} catch {}
		return {
			saved: true,
			count: list.length,
			preview: list[0] ? mask(list[0]) : ""
		};
	});
	/** 只给摘要：哪些供应商在本机填过 Key */
	ipcMain.handle("model-keys:status", async () => {
		const all = await readAll$1();
		const result = {};
		for (const [id, keys] of Object.entries(all)) result[id] = {
			count: keys.length,
			preview: keys[0] ? mask(keys[0]) : ""
		};
		return result;
	});
	ipcMain.handle("model-keys:remove", async (_event, providerId) => {
		const all = await readAll$1();
		delete all[String(providerId ?? "")];
		await writeAll$1(all);
		return { removed: true };
	});
}
//#endregion
//#region electron/main/auth-tokens.ts
/**
* 登录令牌的本机加密存储（主进程）。
*
* access / refresh token 不再明文落 localStorage：只在这台机器上用 Electron
* safeStorage 加密后落盘（Windows 走 DPAPI，绑定当前系统用户），与 BYOK Key
* （model-keys.ts）同一套机制。渲染进程启动时经 IPC 把令牌加载进内存缓存，
* 请求拦截器同步读内存；令牌变更时经 IPC 回写主进程。
*
* 落盘位置：userData/auth-tokens.enc
*/
var EMPTY = {
	accessToken: null,
	refreshToken: null,
	expiresAt: null
};
function tokensFile() {
	return path.join(app.getPath("userData"), "auth-tokens.enc");
}
function normalize(value) {
	if (!value || typeof value !== "object") return { ...EMPTY };
	const raw = value;
	const text = (v) => typeof v === "string" && v.trim() ? v : null;
	const expiresAt = Number(raw.expiresAt);
	return {
		accessToken: text(raw.accessToken),
		refreshToken: text(raw.refreshToken),
		expiresAt: Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : null
	};
}
async function readAll() {
	try {
		const raw = await fs.readFile(tokensFile());
		if (!raw.length) return { ...EMPTY };
		if (!safeStorage.isEncryptionAvailable()) return { ...EMPTY };
		return normalize(JSON.parse(safeStorage.decryptString(raw)));
	} catch {
		return { ...EMPTY };
	}
}
async function writeAll(session) {
	if (!safeStorage.isEncryptionAvailable()) throw new Error("系统加密不可用，无法安全保存登录令牌");
	const payload = safeStorage.encryptString(JSON.stringify(session));
	const file = tokensFile();
	await fs.mkdir(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp`;
	await fs.writeFile(tmp, payload, { mode: 384 });
	await fs.rename(tmp, file);
}
/**
* 串行化所有读写：渲染层可能在同一 tick 内分多次 partial set
* （access / refresh / expiresAt），并发 read-modify-write 会互相覆盖。
*/
var queue = Promise.resolve();
function enqueue(task) {
	const run = queue.then(task, task);
	queue = run.catch(() => void 0);
	return run;
}
/** 通知其它窗口令牌已变更（不带明文，接收方自行经 IPC 重新加载）。 */
function broadcastChanged(senderId) {
	for (const win of BrowserWindow.getAllWindows()) {
		if (win.webContents.id === senderId || win.isDestroyed()) continue;
		win.webContents.send("auth-tokens:changed");
	}
}
function registerAuthTokenHandlers() {
	ipcMain.handle("auth-tokens:get", () => enqueue(readAll));
	/** partial 更新：只覆盖传入的字段，传 null 表示清除该字段。 */
	ipcMain.handle("auth-tokens:set", (event, partial) => enqueue(async () => {
		const current = await readAll();
		const patch = partial && typeof partial === "object" ? partial : {};
		await writeAll(normalize({
			accessToken: "accessToken" in patch ? patch.accessToken : current.accessToken,
			refreshToken: "refreshToken" in patch ? patch.refreshToken : current.refreshToken,
			expiresAt: "expiresAt" in patch ? patch.expiresAt : current.expiresAt
		}));
		broadcastChanged(event.sender.id);
		return { saved: true };
	}));
	ipcMain.handle("auth-tokens:clear", (event) => enqueue(async () => {
		try {
			await fs.rm(tokensFile(), { force: true });
		} catch {}
		broadcastChanged(event.sender.id);
		return { cleared: true };
	}));
}
//#endregion
//#region electron/main/model-provider.ts
/** 探测用的超时：上游没响应时不要一直转圈 */
var PROBE_TIMEOUT_MS = 15e3;
function normalizeBaseUrl(value) {
	const trimmed = value.trim();
	if (!trimmed) return "";
	return trimmed.replace(/\/+$/, "");
}
/** 各协议的模型列表地址：Anthropic 走 /v1，Gemini 走 /v1beta 且 Key 放 query */
function buildProbeUrl(baseUrl, protocol, apiKey) {
	const base = normalizeBaseUrl(baseUrl);
	if (protocol === "anthropic") return /\/v\d+$/.test(base) ? `${base}/models` : `${base}/v1/models`;
	if (protocol === "gemini") return `${/\/v1(beta)?\d*$/.test(base) ? base : `${base}/v1beta`}/models${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ""}`;
	return /\/v\d+$/.test(base) ? `${base}/models` : `${base}/v1/models`;
}
function buildHeaders(protocol, apiKey) {
	if (!apiKey) return { Accept: "application/json" };
	if (protocol === "anthropic") return {
		Accept: "application/json",
		"x-api-key": apiKey,
		"anthropic-version": "2023-06-01"
	};
	if (protocol === "gemini") return { Accept: "application/json" };
	return {
		Accept: "application/json",
		Authorization: `Bearer ${apiKey}`
	};
}
/** 从响应体里挑出模型名：OpenAI 系看 data[].id，Gemini 看 models[].name */
function extractModels(payload) {
	if (!payload || typeof payload !== "object") return [];
	const body = payload;
	const list = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : Array.isArray(body.result) ? body.result : [];
	const names = [];
	for (const item of list) {
		if (typeof item === "string") {
			names.push(item);
			continue;
		}
		if (!item || typeof item !== "object") continue;
		const record = item;
		const name = record.id ?? record.name ?? record.model;
		if (typeof name === "string" && name.trim()) names.push(name.replace(/^models\//, "").trim());
	}
	return Array.from(new Set(names)).slice(0, 300);
}
function messageForStatus(status, hasKey) {
	if (status >= 200 && status < 300) return "连接正常";
	if (status === 401 || status === 403) return hasKey ? "Key 无效或没有该模型的权限" : "地址可达，但需要填 API Key";
	if (status === 404) return "地址不对：这个路径没有接口，检查一下地址末尾";
	if (status === 429) return "被上游限流了，稍后再试";
	if (status >= 500) return `上游服务出错（HTTP ${status}）`;
	return `请求被拒绝（HTTP ${status}）`;
}
async function probe(input) {
	const rawBaseUrl = typeof input.baseUrl === "string" ? input.baseUrl : "";
	const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
	const protocol = input.protocol === "anthropic" || input.protocol === "gemini" || input.protocol === "responses" ? input.protocol : "chat";
	const url = buildProbeUrl(rawBaseUrl, protocol, apiKey);
	if (!url) return {
		ok: false,
		status: 0,
		models: [],
		message: "先填地址",
		url: ""
	};
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
	try {
		const response = await fetch(url, {
			method: "GET",
			headers: buildHeaders(protocol, apiKey),
			signal: controller.signal
		});
		const text = await response.text();
		let payload = null;
		try {
			payload = text ? JSON.parse(text) : null;
		} catch {
			payload = null;
		}
		const models = extractModels(payload);
		const ok = response.ok;
		const baseMessage = messageForStatus(response.status, apiKey !== "");
		const message = ok && models.length === 0 ? "连接正常，但这个供应商没有返回模型列表，手动填模型名即可" : baseMessage;
		return {
			ok,
			status: response.status,
			models,
			message,
			url
		};
	} catch (error) {
		return {
			ok: false,
			status: 0,
			models: [],
			message: error instanceof Error && error.name === "AbortError" ? `连接超时（${PROBE_TIMEOUT_MS / 1e3} 秒）：地址不通或被网络挡住` : `连不上：${error instanceof Error ? error.message : String(error)}`,
			url
		};
	} finally {
		clearTimeout(timer);
	}
}
function registerModelProviderHandlers() {
	ipcMain.handle("model-provider:probe", async (_event, input) => probe(input ?? {}));
}
//#endregion
//#region electron/main/settings-storage.ts
/**
* 设置与记忆的本地系统文件存储（userData/app-settings.json、app-memories.json）。
*
* 渲染层通过 preload 暴露的 window.settingsStorage 调用；没有这组 handler 时，
* 设置/记忆只能落在 localStorage，换设备或清缓存后就会「数据不见了」。
*/
function settingsFile() {
	return path.join(app.getPath("userData"), "app-settings.json");
}
function memoriesFile() {
	return path.join(app.getPath("userData"), "app-memories.json");
}
async function readJson(file) {
	try {
		const raw = await fs.readFile(file, "utf8");
		return JSON.parse(raw);
	} catch {
		return null;
	}
}
async function writeJson(file, value) {
	await fs.mkdir(path.dirname(file), { recursive: true });
	const temp = `${file}.tmp`;
	await fs.writeFile(temp, JSON.stringify(value ?? null, null, 2), "utf8");
	await fs.rename(temp, file);
	return {
		saved: true,
		path: file
	};
}
function registerSettingsStorageHandlers() {
	ipcMain.handle("settings-storage:load-settings", async () => readJson(settingsFile()));
	ipcMain.handle("settings-storage:save-settings", async (_event, value) => writeJson(settingsFile(), value ?? {}));
	ipcMain.handle("settings-storage:load-memories", async () => {
		const value = await readJson(memoriesFile());
		return Array.isArray(value) ? value : [];
	});
	ipcMain.handle("settings-storage:save-memories", async (_event, value) => writeJson(memoriesFile(), Array.isArray(value) ? value : []));
	ipcMain.handle("settings-storage:status", async () => ({
		settingsFile: settingsFile(),
		memoriesFile: memoriesFile()
	}));
}
//#endregion
//#region electron/main/payment-window.ts
var paymentWindow = null;
function closePaymentWindow() {
	if (paymentWindow && !paymentWindow.isDestroyed()) paymentWindow.close();
	paymentWindow = null;
}
function isFinishUrl(target) {
	return target.includes("/client/recharge/alipay/return") || target.startsWith("0i0://");
}
/** 在应用内打开支付宝收银台窗口（不跳系统浏览器） */
function openInAppPayment(url) {
	if (paymentWindow && !paymentWindow.isDestroyed()) {
		paymentWindow.focus();
		return;
	}
	paymentWindow = new BrowserWindow({
		width: 480,
		height: 760,
		minWidth: 380,
		minHeight: 560,
		parent: BrowserWindow.getFocusedWindow() ?? void 0,
		icon: loadWindowIcon(),
		title: "支付宝支付",
		autoHideMenuBar: true,
		backgroundColor: "#ffffff",
		webPreferences: {
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			webSecurity: true
		}
	});
	const finish = (event, target) => {
		if (isFinishUrl(target)) {
			event.preventDefault();
			closePaymentWindow();
		}
	};
	paymentWindow.webContents.on("will-navigate", finish);
	paymentWindow.webContents.on("will-redirect", finish);
	paymentWindow.webContents.setWindowOpenHandler(({ url: target }) => {
		if (isFinishUrl(target)) {
			closePaymentWindow();
			return { action: "deny" };
		}
		return { action: "deny" };
	});
	paymentWindow.on("closed", () => {
		paymentWindow = null;
	});
	paymentWindow.loadURL(url).catch(() => closePaymentWindow());
}
/** 是否是支付宝收银台地址 */
function isAlipayCheckoutUrl(url) {
	return /gateway\.do/i.test(url) && /alipay/i.test(url);
}
/**
* 应用内支付窗口；支付完成回到 return_url 或 0i0:// 协议时自动关闭。
*/
function registerPaymentWindowHandlers() {
	ipcMain.handle("payment:open", async (_event, url) => {
		if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return {
			ok: false,
			error: "invalid url"
		};
		openInAppPayment(url);
		return { ok: true };
	});
	ipcMain.handle("payment:close", () => {
		closePaymentWindow();
		return { ok: true };
	});
}
//#endregion
//#region electron/main/wechat-login-window.ts
/**
* 微信扫码登录窗口（Electron 主进程）。
*
* 渲染层调后端拿到授权 URL 后，通过 IPC 让主进程打开一个内嵌窗口展示二维码；
* 用户扫码确认后微信会重定向到后端回调页，后端把 token 写入缓存，
* 渲染层轮询拿到 token 后再调 IPC 关闭本窗口。
*/
var wechatLoginWindow = null;
function closeWechatLoginWindow() {
	if (wechatLoginWindow && !wechatLoginWindow.isDestroyed()) wechatLoginWindow.close();
	wechatLoginWindow = null;
}
/** 在应用内打开微信扫码授权窗口 */
function openWechatLoginWindow(url) {
	if (wechatLoginWindow && !wechatLoginWindow.isDestroyed()) {
		wechatLoginWindow.focus();
		return;
	}
	wechatLoginWindow = new BrowserWindow({
		width: 480,
		height: 660,
		minWidth: 400,
		minHeight: 560,
		parent: BrowserWindow.getFocusedWindow() ?? void 0,
		icon: loadWindowIcon(),
		title: "微信扫码登录",
		autoHideMenuBar: true,
		backgroundColor: "#ffffff",
		webPreferences: {
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			webSecurity: true
		}
	});
	wechatLoginWindow.on("closed", () => {
		wechatLoginWindow = null;
	});
	wechatLoginWindow.loadURL(url).catch(() => closeWechatLoginWindow());
}
/** 注册微信扫码登录窗口的 IPC 处理器 */
function registerWechatLoginWindowHandlers() {
	ipcMain.handle("wechat-login:open", async (_event, url) => {
		if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return {
			ok: false,
			error: "invalid url"
		};
		openWechatLoginWindow(url);
		return { ok: true };
	});
	ipcMain.handle("wechat-login:close", () => {
		closeWechatLoginWindow();
		return { ok: true };
	});
}
//#endregion
//#region electron/main/settings-window.ts
/**
* 独立的系统设置窗口。
*
* 之前设置是渲染在主窗口 DOM 里的模态框（fixed inset-0 + 全屏遮罩），
* 被锁死在主窗口内、打开就挡住整个界面。这里改成真正独立的 BrowserWindow：
* 可拖出主窗口、放副屏，主窗口同时继续聊天。
*
* 加载同一个应用的 #/settings-window 路由，共用同一个 preload 与默认 session，
* 因此 window.settingsStorage（系统文件）、token、localStorage/主题天然共享。
*/
var __dirname$4 = path.dirname(fileURLToPath(import.meta.url));
var RENDERER_DIST$3 = path.join(process.env.APP_ROOT ?? path.join(__dirname$4, "../.."), "dist");
var indexHtml$3 = path.join(RENDERER_DIST$3, "index.html");
var VITE_DEV_SERVER_URL$3 = process.env.VITE_DEV_SERVER_URL;
var WINDOW_TITLE$2 = "设置 - 0i0 Studio";
var settingsWindow = null;
var DEFAULT_SETTINGS_KEY = "account";
function normalizeThemeMode(value) {
	return value === "light" || value === "dark" || value === "system" ? value : void 0;
}
function settingsHash(initialKey, themeMode) {
	const query = new URLSearchParams();
	if (initialKey) query.set("key", initialKey);
	if (themeMode) query.set("themeMode", themeMode);
	return `/settings-window${query.size ? `?${query.toString()}` : ""}`;
}
function loadSettingsUrl(window, initialKey, themeMode) {
	const hash = settingsHash(initialKey, themeMode);
	if (VITE_DEV_SERVER_URL$3) {
		const url = new URL(VITE_DEV_SERVER_URL$3);
		url.hash = hash;
		window.loadURL(url.toString());
	} else window.loadFile(indexHtml$3, { hash });
}
function openSettingsWindow(initialKey, initialThemeMode) {
	const key = typeof initialKey === "string" && initialKey ? initialKey : DEFAULT_SETTINGS_KEY;
	const themeMode = normalizeThemeMode(initialThemeMode);
	if (settingsWindow && !settingsWindow.isDestroyed()) {
		settingsWindow.webContents.send("settings-window:initial-key", key);
		if (themeMode) settingsWindow.webContents.send("settings-window:changed", { __themeMode: themeMode });
		settingsWindow.show();
		settingsWindow.focus();
		return;
	}
	settingsWindow = new BrowserWindow({
		icon: loadWindowIcon(),
		title: WINDOW_TITLE$2,
		width: 1040,
		height: 720,
		minWidth: 720,
		minHeight: 520,
		center: true,
		titleBarStyle: "hidden",
		backgroundColor: "#111111",
		show: false,
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname$4, "../preload/index.mjs"),
			contextIsolation: true,
			nodeIntegration: false,
			backgroundThrottling: false
		}
	});
	registerTrustedAppWindow(settingsWindow, "settings");
	settingsWindow.on("page-title-updated", (event) => {
		event.preventDefault();
		settingsWindow?.setTitle(WINDOW_TITLE$2);
	});
	settingsWindow.once("ready-to-show", () => {
		if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.show();
	});
	let lastFrameState = null;
	const pushWindowFrameState = () => {
		if (!settingsWindow || settingsWindow.isDestroyed()) return;
		const next = settingsWindow.isMaximized() || settingsWindow.isFullScreen();
		lastFrameState = next;
		settingsWindow.webContents.send("window:maximized", next);
	};
	settingsWindow.on("maximize", pushWindowFrameState);
	settingsWindow.on("unmaximize", pushWindowFrameState);
	settingsWindow.on("enter-full-screen", pushWindowFrameState);
	settingsWindow.on("leave-full-screen", pushWindowFrameState);
	settingsWindow.webContents.on("did-finish-load", pushWindowFrameState);
	let frameCheckTimer = null;
	settingsWindow.on("resize", () => {
		if (frameCheckTimer) return;
		frameCheckTimer = setTimeout(() => {
			frameCheckTimer = null;
			if (!settingsWindow || settingsWindow.isDestroyed()) return;
			if ((settingsWindow.isMaximized() || settingsWindow.isFullScreen()) === lastFrameState) return;
			pushWindowFrameState();
		}, 60);
	});
	const revealTimer = setTimeout(() => {
		if (settingsWindow && !settingsWindow.isDestroyed() && !settingsWindow.isVisible()) settingsWindow.show();
	}, 3e3);
	settingsWindow.on("closed", () => {
		clearTimeout(revealTimer);
		settingsWindow = null;
	});
	loadSettingsUrl(settingsWindow, key, themeMode);
}
function closeSettingsWindow() {
	const target = settingsWindow;
	settingsWindow = null;
	if (target && !target.isDestroyed()) target.destroy();
}
/**
* 广播设置变更：设置窗口改了字体/主题等，主窗口需要实时生效。
* 由渲染层调用，主进程转发给除发送者外的所有窗口。
*/
function broadcastSettingsChange(senderId, payload) {
	for (const window of BrowserWindow.getAllWindows()) {
		if (window.isDestroyed() || window.webContents.id === senderId) continue;
		window.webContents.send("settings-window:changed", payload);
	}
}
function registerSettingsWindowHandlers() {
	ipcMain.handle("settings-window:open", async (_event, key, themeMode) => {
		openSettingsWindow(typeof key === "string" ? key : void 0, normalizeThemeMode(themeMode));
		return { ok: true };
	});
	ipcMain.handle("settings-window:close", async (event) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!settingsWindow || settingsWindow.isDestroyed() || caller !== settingsWindow) return { ok: false };
		closeSettingsWindow();
		return { ok: true };
	});
	ipcMain.handle("settings-window:changed", async (event, payload) => {
		broadcastSettingsChange(event.sender.id, payload);
		return { ok: true };
	});
}
/** 主窗口真正退出时，顺手关掉设置窗口，避免遗留孤儿窗口。 */
function disposeSettingsWindow() {
	closeSettingsWindow();
}
//#endregion
//#region electron/main/reference-picker-window.ts
/**
* 独立的「选择参考图」窗口。
*
* 之前是主窗口里的模态弹窗（fixed inset-0 + 遮罩），打开就挡住文生图面板。
* 这里改成真正独立的 BrowserWindow：可以拖到副屏、和主窗口并排，
* 主窗口仍能看到提示词和强度滑块。
*
* 选中结果通过 IPC 回传给发起选择的主窗口（reference-picker-window:selected），
* 选择器窗口自身不保存任何东西，只把图片转成 data URL 发回去。
*/
var __dirname$3 = path.dirname(fileURLToPath(import.meta.url));
var RENDERER_DIST$2 = path.join(process.env.APP_ROOT ?? path.join(__dirname$3, "../.."), "dist");
var indexHtml$2 = path.join(RENDERER_DIST$2, "index.html");
var VITE_DEV_SERVER_URL$2 = process.env.VITE_DEV_SERVER_URL;
var WINDOW_TITLE$1 = "素材库 - 0i0 Studio";
var DEFAULT_TYPE = "face";
var referencePickerWindow = null;
/** 发起选择的窗口：选中结果要回传给它的 webContents */
var openerWebContentsId$1 = null;
/**
* 多选模式：对话页选素材时要能连续挑多张（每个维度一张），
* 选中后不关闭窗口；文生图那边保持「选一张就关」。
*/
var multiSelect = false;
function pickerHash(initialType) {
	const query = new URLSearchParams();
	if (initialType) query.set("type", initialType);
	return `/reference-picker-window${query.size ? `?${query.toString()}` : ""}`;
}
function loadPickerUrl(window, initialType) {
	const hash = pickerHash(initialType);
	if (VITE_DEV_SERVER_URL$2) {
		const url = new URL(VITE_DEV_SERVER_URL$2);
		url.hash = hash;
		window.loadURL(url.toString());
	} else window.loadFile(indexHtml$2, { hash });
}
/**
* 打开（或聚焦已存在的）参考图选择窗口。
*
* @param initialType 触发窗口的维度，窗口据此定位左侧导航与素材列表
* @param openerId 发起窗口的 webContents id，选中结果回传给它
*/
function openReferencePickerWindow(initialType, openerId, multi = false) {
	const type = typeof initialType === "string" && initialType ? initialType : DEFAULT_TYPE;
	if (typeof openerId === "number") openerWebContentsId$1 = openerId;
	multiSelect = multi;
	if (referencePickerWindow && !referencePickerWindow.isDestroyed()) {
		referencePickerWindow.webContents.send("reference-picker-window:initial-type", type);
		referencePickerWindow.show();
		referencePickerWindow.focus();
		return;
	}
	referencePickerWindow = new BrowserWindow({
		icon: loadWindowIcon(),
		title: WINDOW_TITLE$1,
		width: 900,
		height: 660,
		minWidth: 720,
		minHeight: 480,
		center: true,
		titleBarStyle: "hidden",
		backgroundColor: "#111111",
		show: false,
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname$3, "../preload/index.mjs"),
			contextIsolation: true,
			nodeIntegration: false,
			backgroundThrottling: false
		}
	});
	referencePickerWindow.on("page-title-updated", (event) => {
		event.preventDefault();
		referencePickerWindow?.setTitle(WINDOW_TITLE$1);
	});
	referencePickerWindow.once("ready-to-show", () => {
		if (referencePickerWindow && !referencePickerWindow.isDestroyed()) referencePickerWindow.show();
	});
	let lastFrameState = null;
	const pushWindowFrameState = () => {
		if (!referencePickerWindow || referencePickerWindow.isDestroyed()) return;
		const next = referencePickerWindow.isMaximized() || referencePickerWindow.isFullScreen();
		lastFrameState = next;
		referencePickerWindow.webContents.send("window:maximized", next);
	};
	referencePickerWindow.on("maximize", pushWindowFrameState);
	referencePickerWindow.on("unmaximize", pushWindowFrameState);
	referencePickerWindow.on("enter-full-screen", pushWindowFrameState);
	referencePickerWindow.on("leave-full-screen", pushWindowFrameState);
	referencePickerWindow.webContents.on("did-finish-load", pushWindowFrameState);
	let frameCheckTimer = null;
	referencePickerWindow.on("resize", () => {
		if (frameCheckTimer) return;
		frameCheckTimer = setTimeout(() => {
			frameCheckTimer = null;
			if (!referencePickerWindow || referencePickerWindow.isDestroyed()) return;
			if ((referencePickerWindow.isMaximized() || referencePickerWindow.isFullScreen()) === lastFrameState) return;
			pushWindowFrameState();
		}, 60);
	});
	const revealTimer = setTimeout(() => {
		if (referencePickerWindow && !referencePickerWindow.isDestroyed() && !referencePickerWindow.isVisible()) referencePickerWindow.show();
	}, 3e3);
	referencePickerWindow.on("closed", () => {
		clearTimeout(revealTimer);
		referencePickerWindow = null;
		openerWebContentsId$1 = null;
	});
	loadPickerUrl(referencePickerWindow, type);
}
function closeReferencePickerWindow() {
	const target = referencePickerWindow;
	referencePickerWindow = null;
	if (target && !target.isDestroyed()) target.destroy();
}
function registerReferencePickerWindowHandlers() {
	ipcMain.handle("reference-picker-window:open", async (event, initialType, multi) => {
		openReferencePickerWindow(typeof initialType === "string" ? initialType : void 0, event.sender.id, multi === true);
		return { ok: true };
	});
	ipcMain.handle("reference-picker-window:close", async (event) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!referencePickerWindow || referencePickerWindow.isDestroyed() || caller !== referencePickerWindow) return { ok: false };
		closeReferencePickerWindow();
		return { ok: true };
	});
	ipcMain.handle("reference-picker-window:remove", async (event, type) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!referencePickerWindow || referencePickerWindow.isDestroyed() || caller !== referencePickerWindow) return { ok: false };
		if (typeof type !== "string" || !type) return { ok: false };
		const opener = openerWebContentsId$1 === null ? void 0 : BrowserWindow.getAllWindows().find((window) => window.webContents.id === openerWebContentsId$1);
		if (opener && !opener.isDestroyed()) opener.webContents.send("reference-picker-window:removed", { type });
		return { ok: true };
	});
	ipcMain.handle("reference-picker-window:select", async (event, payload) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!referencePickerWindow || referencePickerWindow.isDestroyed() || caller !== referencePickerWindow) return { ok: false };
		const data = payload;
		if (!data || typeof data.type !== "string" || typeof data.dataUrl !== "string" || !data.dataUrl.startsWith("data:image/")) return { ok: false };
		const opener = openerWebContentsId$1 === null ? void 0 : BrowserWindow.getAllWindows().find((window) => window.webContents.id === openerWebContentsId$1);
		if (opener && !opener.isDestroyed()) opener.webContents.send("reference-picker-window:selected", {
			type: data.type,
			dataUrl: data.dataUrl,
			name: typeof data.name === "string" ? data.name : void 0
		});
		if (!multiSelect) closeReferencePickerWindow();
		return { ok: true };
	});
}
/** 主窗口真正退出时，顺手关掉选择器窗口，避免遗留孤儿窗口。 */
function disposeReferencePickerWindow() {
	closeReferencePickerWindow();
}
//#endregion
//#region electron/main/voice-call-window.ts
/**
* 独立的语音通话窗口。
*
* 之前是主窗口里的浮层：即便不盖遮罩，它仍然被限制在应用窗口范围内，
* 拖不到副屏，主窗口最小化时也会跟着消失。语音通话的本质是「一边通话
* 一边干别的」，所以做成真正的 BrowserWindow，无边框、置顶、可拖动。
*
* 通话状态（麦克风开关、收音、TTS 播放）活在渲染层，窗口只负责「显示」和
* 「把挂断/关闭通知回主窗口」。这样不需要在主进程里维护一套媒体状态。
*/
var __dirname$2 = path.dirname(fileURLToPath(import.meta.url));
var RENDERER_DIST$1 = path.join(process.env.APP_ROOT ?? path.join(__dirname$2, "../.."), "dist");
var indexHtml$1 = path.join(RENDERER_DIST$1, "index.html");
var VITE_DEV_SERVER_URL$1 = process.env.VITE_DEV_SERVER_URL;
var WINDOW_TITLE = "语音通话 - 0i0 Studio";
/** 桌面悬浮通话卡：固定尺寸，像系统/IM 的语音小窗，不让它被拉变形。 */
/**
* 通话窗尺寸按手机竖屏比例。
*
* 竖屏能容纳「头像 + 名字 + 状态 + 一排操作键」这类通话卡的经典排版，
* 320×400 太扁，头像和按钮会挤在一起。改成 360×640 后视觉上更接近
* 微信语音通话界面，也更符合「正在通话中」这件独立的事。
*/
var WINDOW_WIDTH = 360;
var WINDOW_HEIGHT = 640;
var voiceCallWindow = null;
/** 发起通话的主窗口：挂断、关闭都要通知它。 */
var openerWebContentsId = null;
function callHash(query) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
	return `/voice-call-window${params.size ? `?${params.toString()}` : ""}`;
}
function loadCallUrl(window, query) {
	const hash = callHash(query);
	if (VITE_DEV_SERVER_URL$1) {
		const url = new URL(VITE_DEV_SERVER_URL$1);
		url.hash = hash;
		window.loadURL(url.toString());
	} else window.loadFile(indexHtml$1, { hash });
}
function notifyOpener(channel, payload) {
	if (openerWebContentsId === null) return;
	const opener = BrowserWindow.getAllWindows().find((window) => window.webContents.id === openerWebContentsId);
	if (opener && !opener.isDestroyed()) opener.webContents.send(channel, payload);
}
function openVoiceCallWindow(options) {
	if (typeof options.openerId === "number") openerWebContentsId = options.openerId;
	const query = {
		conversation: options.conversationId,
		agent: options.agentId ? String(options.agentId) : "",
		name: options.agentName ?? "",
		avatar: options.avatarUrl ?? "",
		life: options.virtualLifeEnabled ? "1" : ""
	};
	if (voiceCallWindow && !voiceCallWindow.isDestroyed()) {
		voiceCallWindow.webContents.send("voice-call-window:switch", query);
		voiceCallWindow.show();
		voiceCallWindow.focus();
		return;
	}
	const anchor = BrowserWindow.getAllWindows().find((window) => openerWebContentsId !== null && window.webContents.id === openerWebContentsId && !window.isDestroyed())?.getBounds() ?? screen.getPrimaryDisplay().workArea;
	const x = Math.round(anchor.x + anchor.width - WINDOW_WIDTH - 24);
	const y = Math.round(anchor.y + anchor.height - WINDOW_HEIGHT - 24);
	voiceCallWindow = new BrowserWindow({
		icon: loadWindowIcon(),
		title: WINDOW_TITLE,
		width: WINDOW_WIDTH,
		height: WINDOW_HEIGHT,
		minWidth: WINDOW_WIDTH,
		minHeight: WINDOW_HEIGHT,
		maxWidth: WINDOW_WIDTH,
		maxHeight: WINDOW_HEIGHT,
		x: Math.max(0, x),
		y: Math.max(0, y),
		frame: false,
		resizable: false,
		maximizable: false,
		fullscreenable: false,
		alwaysOnTop: true,
		skipTaskbar: false,
		backgroundColor: "#18191c",
		show: false,
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname$2, "../preload/index.mjs"),
			contextIsolation: true,
			nodeIntegration: false,
			backgroundThrottling: false,
			autoplayPolicy: "no-user-gesture-required"
		}
	});
	registerTrustedAppWindow(voiceCallWindow, "voice-call");
	voiceCallWindow.on("page-title-updated", (event) => {
		event.preventDefault();
		voiceCallWindow?.setTitle(WINDOW_TITLE);
	});
	voiceCallWindow.once("ready-to-show", () => {
		if (voiceCallWindow && !voiceCallWindow.isDestroyed()) voiceCallWindow.show();
	});
	voiceCallWindow.on("closed", () => {
		voiceCallWindow = null;
		notifyOpener("voice-call-window:closed");
	});
	loadCallUrl(voiceCallWindow, query);
}
function isVoiceCallWebContents(contents) {
	return Boolean(contents && voiceCallWindow && !voiceCallWindow.isDestroyed() && voiceCallWindow.webContents === contents);
}
function closeVoiceCallWindow(notify = true, payload) {
	const target = voiceCallWindow;
	voiceCallWindow = null;
	if (target && !target.isDestroyed()) {
		target.removeAllListeners("closed");
		target.destroy();
	}
	if (notify) notifyOpener("voice-call-window:closed", payload);
}
function registerVoiceCallWindowHandlers() {
	ipcMain.handle("voice-call-window:open", async (event, payload) => {
		if (!payload || typeof payload.conversationId !== "string") return {
			ok: false,
			error: "缺少会话"
		};
		openVoiceCallWindow({
			...payload,
			openerId: event.sender.id
		});
		return { ok: true };
	});
	ipcMain.handle("voice-call-window:hangup", async (event, payload) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return { ok: false };
		closeVoiceCallWindow(true, payload);
		return { ok: true };
	});
	ipcMain.handle("voice-call-window:state", async (event, payload) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return { ok: false };
		notifyOpener("voice-call-window:state", payload);
		return { ok: true };
	});
	ipcMain.handle("voice-call-window:minimize", async (event) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return { ok: false };
		voiceCallWindow.minimize();
		return { ok: true };
	});
	ipcMain.handle("voice-call-window:close", async (event, payload) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return { ok: false };
		closeVoiceCallWindow(true, payload);
		return { ok: true };
	});
	ipcMain.handle("voice-call-window:get-always-on-top", async (event) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return false;
		return voiceCallWindow.isAlwaysOnTop();
	});
	ipcMain.handle("voice-call-window:set-always-on-top", async (event, value) => {
		const caller = BrowserWindow.fromWebContents(event.sender);
		if (!voiceCallWindow || caller !== voiceCallWindow) return false;
		const next = value === true;
		voiceCallWindow.setAlwaysOnTop(next, "floating");
		return next;
	});
}
//#endregion
//#region electron/main/voice-realtime.ts
/**
* 语音 IPC 发送方校验：通话界面跑在独立语音通话窗口（VoiceCallWindowPage），
* 主窗口也可能启停，故放行已登记的主窗口与语音通话窗口的主框架；
* webview / 子框架 / 外部页面一律拒绝。
*/
function denyUntrustedVoiceSender(event, channel) {
	return denyUntrustedSender(event, channel, { roles: ["main", "voice-call"] });
}
var require$1 = createRequire(import.meta.url);
var OPEN = 1;
var socket = null;
var ownerId = null;
var sampleRate = 24e3;
var readyWait = null;
var sessionCreatedWait = null;
var realtimeProtocol = "volc-realtime";
var inputMuted = false;
var suppressAudioUntilNextResponse = false;
var SPEECH_SPEED_TOOL = "set_realtime_speech_speed";
function emit(event) {
	if (ownerId === null) return;
	BrowserWindow.getAllWindows().find((item) => item.webContents.id === ownerId && !item.isDestroyed())?.webContents.send("voice-realtime:event", event);
}
function closeSocket() {
	if (!socket) return;
	try {
		socket.close();
	} catch {}
	socket = null;
	inputMuted = false;
	suppressAudioUntilNextResponse = false;
	sessionCreatedWait = null;
}
function sendEvent(payload) {
	if (!socket || socket.readyState !== OPEN) return;
	socket.send(JSON.stringify(payload));
}
function handleFunctionCall(payload) {
	const nestedItems = Array.isArray(payload.items) ? payload.items : [];
	const calls = nestedItems.length > 0 ? nestedItems : payload.name ? [payload] : [];
	const outputs = [];
	for (const rawCall of calls) {
		if (!rawCall || typeof rawCall !== "object") continue;
		const call = rawCall;
		const callId = String(call.call_id ?? "").trim();
		const name = String(call.name ?? "").trim();
		if (!callId || !name) continue;
		let result;
		if (name === SPEECH_SPEED_TOOL) {
			let args = {};
			try {
				const rawArgs = call.arguments;
				args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : rawArgs ?? {};
			} catch {
				args = {};
			}
			const requested = Number(args.rate);
			if (Number.isFinite(requested)) {
				const speed = Math.round(Math.min(1.25, Math.max(.8, requested)) * 100) / 100;
				emit({
					type: "playback-speed",
					speed
				});
				result = {
					ok: true,
					rate: speed
				};
			} else result = {
				ok: false,
				error: "rate 必须是 0.8 到 1.25 的数字"
			};
		} else {
			emit({
				type: "client-tool-call",
				callId,
				name,
				arguments: String(call.arguments ?? "{}")
			});
			continue;
		}
		outputs.push({
			type: "message",
			role: "tool",
			call_id: callId,
			content: [{
				type: "input_text",
				text: JSON.stringify(result)
			}]
		});
	}
	if (outputs.length > 0) sendEvent({
		type: "conversation.item.create",
		items: outputs
	});
}
function openSocket(url, headers, protocols, proxyUrl) {
	try {
		const WS = require$1("ws");
		const options = {
			headers,
			...proxyUrl ? { agent: new ProxyAgent({ getProxyForUrl: () => proxyUrl }) } : {}
		};
		const client = protocols.length ? new WS(url, protocols, options) : new WS(url, options);
		return {
			get readyState() {
				return client.readyState;
			},
			send: (data) => client.send(data),
			close: () => client.close(),
			addEventListener: (type, listener) => {
				client.on(type, (...args) => {
					if (type === "message") {
						const raw = args[0];
						listener({ data: Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw ?? "") });
						return;
					}
					listener({});
				});
			}
		};
	} catch {}
	const Ctor = globalThis.WebSocket;
	try {
		return new Ctor(url, { headers });
	} catch {
		return new Ctor(url);
	}
}
function handleMessage(raw) {
	const text = typeof raw === "string" ? raw : String(raw ?? "");
	if (!text) return;
	let payload;
	try {
		payload = JSON.parse(text);
	} catch {
		return;
	}
	const type = String(payload.type ?? "");
	if (type === "ping") {
		sendEvent({ type: "pong" });
		return;
	}
	if (type === "error" || type === "session.failed") {
		const error = payload.error;
		const message = error && typeof error === "object" ? String(error.message ?? "实时语音失败") : String(error ?? payload.message ?? "实时语音失败");
		readyWait?.reject(new Error(message));
		readyWait = null;
		emit({
			type: "error",
			message
		});
		return;
	}
	if (type === "session.created") {
		if (realtimeProtocol === "xai-realtime") {
			sessionCreatedWait?.();
			sessionCreatedWait = null;
			return;
		}
		readyWait?.resolve();
		readyWait = null;
		emit({ type: "ready" });
		return;
	}
	if (type === "session.updated") {
		readyWait?.resolve();
		readyWait = null;
		emit({ type: "ready" });
		return;
	}
	if (type === "session.closed") {
		emit({ type: "closed" });
		return;
	}
	if (type === "response.created") {
		suppressAudioUntilNextResponse = false;
		emit({
			type: "assistant-speaking",
			active: true
		});
		return;
	}
	if (type === "response.canceled") {
		suppressAudioUntilNextResponse = false;
		emit({
			type: "assistant-speaking",
			active: false
		});
		emit({ type: "interrupted" });
		return;
	}
	if (type === "response.done") {
		suppressAudioUntilNextResponse = false;
		emit({
			type: "assistant-speaking",
			active: false
		});
		return;
	}
	if (type === "response.function_call_arguments.done") {
		handleFunctionCall(payload);
		return;
	}
	if (type === "conversation.item.input_audio_transcription.started" || type === "conversation.item.input_audio_transcription.updated" || type === "conversation.item.input_audio_transcription.delta" || type === "conversation.item.input_audio_transcription.completed") {
		if (type.endsWith(".started")) {
			suppressAudioUntilNextResponse = false;
			emit({ type: "turn-started" });
			emit({
				type: "assistant-speaking",
				active: false
			});
			emit({ type: "interrupted" });
		}
		emit({
			type: "user-transcript",
			text: String(payload.transcript ?? payload.delta ?? payload.item?.content ?? ""),
			final: type.endsWith("completed")
		});
		return;
	}
	if (type === "conversation.item.input_audio_transcription.failed") {
		const error = payload.error;
		emit({
			type: "error",
			message: error && typeof error === "object" ? String(error.message ?? "语音识别失败") : String(error ?? payload.message ?? "语音识别失败")
		});
		return;
	}
	if (type === "response.output_audio_transcript.delta" || type === "response.output_audio_transcript.done" || type === "response.output_text.delta" || type === "response.output_text.done") {
		emit({
			type: "assistant-transcript",
			text: String(payload.delta ?? payload.transcript ?? payload.text ?? ""),
			final: type.endsWith("done")
		});
		return;
	}
	if (type === "response.output_audio.delta" || type === "response.audio.delta") {
		if (suppressAudioUntilNextResponse) return;
		const pcm = String(payload.delta ?? payload.audio ?? "");
		if (pcm) emit({
			type: "audio",
			pcm,
			sampleRate
		});
	}
}
async function fetchSession(apiBase, token, conversationId, agentId) {
	const payload = await (await net.fetch(`${apiBase.replace(/\/+$/, "")}/client/voice/realtime/session`, {
		method: "POST",
		headers: {
			Accept: "application/json",
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/json"
		},
		body: JSON.stringify({
			conversation_uuid: conversationId,
			agent_id: agentId
		})
	})).json();
	if (payload.status === 200 && payload.data?.protocol === "classic") return payload.data;
	if (payload.status !== 200 || !payload.data?.url) throw new Error(payload.info || "无法创建实时通话");
	return payload.data;
}
function resolveMainApiBase(apiBase, rendererUrl) {
	const value = apiBase.trim();
	if (/^https?:\/\//i.test(value)) {
		const host = new URL(value).hostname.toLowerCase();
		if (!(/* @__PURE__ */ new Set([
			"localhost",
			"127.0.0.1",
			"0i0.com.cn",
			...(process.env.OIO_API_HOST ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
		])).has(host)) throw new Error("apiBase 主机不在白名单");
		return value.replace(/\/+$/, "");
	}
	try {
		return new URL(value, rendererUrl).toString().replace(/\/+$/, "");
	} catch {
		return value.replace(/\/+$/, "");
	}
}
function registerVoiceRealtimeHandlers() {
	ipcMain.handle("voice-realtime:start", async (event, options) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:start");
		if (denied) return denied;
		const apiBase = String(options.apiBase ?? "");
		const token = String(options.token ?? "");
		const conversationId = String(options.conversationId ?? "");
		const agentId = Number(options.agentId ?? 0) || void 0;
		if (!apiBase || !token || !conversationId) return {
			ok: false,
			error: "缺少登录信息"
		};
		closeSocket();
		ownerId = event.sender.id;
		try {
			const session = await fetchSession(resolveMainApiBase(apiBase, event.sender.getURL()), token, conversationId, agentId);
			if (session.protocol === "classic") {
				closeSocket();
				ownerId = null;
				return {
					ok: false,
					fallback: true
				};
			}
			realtimeProtocol = session.protocol || "volc-realtime";
			inputMuted = false;
			suppressAudioUntilNextResponse = false;
			const headers = session.headers ?? {};
			socket = openSocket(session.url, headers, session.protocols ?? [], session.proxy_url);
			const created = realtimeProtocol === "xai-realtime" ? new Promise((resolve) => {
				sessionCreatedWait = resolve;
			}) : null;
			socket.addEventListener("message", (event) => handleMessage(event.data));
			socket.addEventListener("error", () => {
				readyWait?.reject(/* @__PURE__ */ new Error("实时语音连接失败"));
				readyWait = null;
				emit({
					type: "error",
					message: "实时语音连接失败"
				});
			});
			socket.addEventListener("close", () => {
				readyWait?.reject(/* @__PURE__ */ new Error("实时语音连接已断开"));
				readyWait = null;
				socket = null;
				emit({ type: "closed" });
			});
			await new Promise((resolve, reject) => {
				const fail = () => reject(/* @__PURE__ */ new Error("实时语音连接失败"));
				if (socket && socket.readyState === OPEN) {
					resolve();
					return;
				}
				socket?.addEventListener("open", () => resolve());
				socket?.addEventListener("error", fail);
			});
			if (created) await new Promise((resolve, reject) => {
				const timer = setTimeout(() => reject(/* @__PURE__ */ new Error("实时语音会话创建超时")), 8e3);
				created.then(() => {
					clearTimeout(timer);
					resolve();
				});
			});
			const create = {
				type: realtimeProtocol === "xai-realtime" ? "session.update" : "session.create",
				session: session.session ?? {}
			};
			const clientTools = Array.isArray(options.tools) ? options.tools : [];
			if (clientTools.length > 0) {
				const currentSession = create.session ?? {};
				const backendTools = Array.isArray(currentSession.tools) ? currentSession.tools : [];
				const names = new Set(backendTools.map((tool) => tool && typeof tool === "object" ? String(tool.name ?? "") : ""));
				currentSession.tools = [...backendTools, ...clientTools.filter((tool) => {
					if (!tool || typeof tool !== "object") return false;
					const name = String(tool.name ?? "");
					if (!name || names.has(name)) return false;
					names.add(name);
					return true;
				})];
				create.session = currentSession;
			}
			if (session.speaker) {
				const current = create.session ?? {};
				current.speaker = session.speaker;
				create.session = current;
			}
			if (session.extension) create.extension = session.extension;
			const acknowledged = new Promise((resolve, reject) => {
				readyWait = {
					resolve,
					reject
				};
				setTimeout(() => {
					if (readyWait) {
						readyWait.reject(/* @__PURE__ */ new Error("实时语音会话超时"));
						readyWait = null;
					}
				}, 8e3);
			});
			sendEvent(create);
			await acknowledged;
			return { ok: true };
		} catch (error) {
			closeSocket();
			ownerId = null;
			return {
				ok: false,
				error: error instanceof Error ? error.message : "无法开始实时通话"
			};
		}
	});
	ipcMain.handle("voice-realtime:stop", async (event) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:stop");
		if (denied) return denied;
		if (realtimeProtocol !== "xai-realtime") sendEvent({ type: "session.close" });
		closeSocket();
		ownerId = null;
		return { ok: true };
	});
	ipcMain.handle("voice-realtime:mute", async (event) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:mute");
		if (denied) return denied;
		inputMuted = true;
		if (realtimeProtocol === "xai-realtime") sendEvent({ type: "input_audio_buffer.clear" });
		else sendEvent({ type: "input_audio_mute.commit" });
		return { ok: true };
	});
	ipcMain.handle("voice-realtime:unmute", async (event) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:unmute");
		if (denied) return denied;
		inputMuted = false;
		if (realtimeProtocol !== "xai-realtime") sendEvent({ type: "input_audio_unmute.commit" });
		return { ok: true };
	});
	ipcMain.handle("voice-realtime:cancel", async (event) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:cancel");
		if (denied) return denied;
		if (realtimeProtocol === "seed-realtime") suppressAudioUntilNextResponse = true;
		else sendEvent({ type: "response.cancel" });
		emit({
			type: "assistant-speaking",
			active: false
		});
		return { ok: true };
	});
	ipcMain.handle("voice-realtime:audio", async (event, pcmBase64) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:audio");
		if (denied) return denied;
		if (event.sender.id !== ownerId) return { ok: false };
		if (inputMuted) return { ok: true };
		const audio = String(pcmBase64 ?? "");
		if (!audio) return { ok: false };
		sendEvent({
			type: "input_audio_buffer.append",
			audio
		});
		return { ok: true };
	});
	ipcMain.handle("voice-realtime:tool-result", async (event, payload) => {
		const denied = denyUntrustedVoiceSender(event, "voice-realtime:tool-result");
		if (denied) return denied;
		if (event.sender.id !== ownerId) return { ok: false };
		const callId = String(payload?.call_id ?? "").trim();
		if (!callId) return { ok: false };
		sendEvent({
			type: "conversation.item.create",
			items: [{
				type: "message",
				role: "tool",
				call_id: callId,
				content: [{
					type: "input_text",
					text: String(payload?.content ?? "")
				}]
			}]
		});
		return { ok: true };
	});
}
function disposeVoiceRealtime() {
	closeSocket();
	ownerId = null;
	realtimeProtocol = "volc-realtime";
	suppressAudioUntilNextResponse = false;
}
//#endregion
//#region electron/main/user-profile-sync.ts
/**
* 账号资料跨窗口同步。
*
* 设置窗口和聊天主窗口是两个独立的 BrowserWindow，各自持有自己的
* authStore。只在一个窗口里 setUserInfo，另一个窗口要等下次路由刷新
* 才会看到新昵称/头像。这里由保存资料的窗口把完整用户信息交给主进程，
* 转发给其他窗口，让两边同时更新。
*/
function isRecord(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
/** 广播用户资料变更：由渲染层调用，主进程转发给除发送者外的所有窗口。 */
function broadcastUserProfile(senderId, profile) {
	for (const window of BrowserWindow.getAllWindows()) {
		if (window.isDestroyed() || window.webContents.id === senderId) continue;
		window.webContents.send("auth:user-profile:changed", profile);
	}
}
function registerUserProfileSyncHandlers() {
	ipcMain.handle("auth:user-profile:sync", async (event, profile) => {
		if (!isRecord(profile)) return { ok: false };
		broadcastUserProfile(event.sender.id, profile);
		return { ok: true };
	});
}
//#endregion
//#region electron/main/notifications.ts
function normalizeDesktopNotificationPayload(raw) {
	if (!raw || typeof raw !== "object") return null;
	const value = raw;
	const title = typeof value.title === "string" ? value.title.trim().slice(0, 120) : "";
	if (!title) return null;
	const route = typeof value.route === "string" && value.route.startsWith("/") ? value.route.slice(0, 500) : void 0;
	const timeoutType = value.timeoutType === "never" ? "never" : "default";
	return {
		title,
		body: typeof value.body === "string" ? value.body.trim().slice(0, 1e3) : "",
		source: typeof value.source === "string" ? value.source.trim().slice(0, 120) : void 0,
		route,
		conversationId: typeof value.conversationId === "string" && value.conversationId.trim() ? value.conversationId.trim().slice(0, 100) : void 0,
		agentId: typeof value.agentId === "number" && value.agentId > 0 ? value.agentId : void 0,
		icon: typeof value.icon === "string" ? value.icon : void 0,
		silent: Boolean(value.silent),
		timeoutType
	};
}
function registerNotificationHandlers({ getWindow, showWindow, iconPath, onUnreadCountChange }) {
	const fallbackIcon = nativeImage.createFromPath(iconPath);
	const showNotification = (raw) => {
		const payload = normalizeDesktopNotificationPayload(raw);
		if (!payload) return {
			ok: false,
			code: "error",
			message: "通知内容不完整"
		};
		if (!Notification.isSupported()) return {
			ok: false,
			code: "unsupported",
			message: "当前系统不支持桌面通知"
		};
		const notificationIcon = payload.icon?.startsWith("data:image/") ? nativeImage.createFromDataURL(payload.icon) : fallbackIcon;
		const notification = new Notification({
			title: payload.title,
			body: payload.body,
			subtitle: payload.source,
			icon: notificationIcon.isEmpty() ? void 0 : notificationIcon,
			silent: payload.silent,
			timeoutType: payload.timeoutType
		});
		notification.once("click", () => {
			showWindow();
			getWindow()?.webContents.send("notification:clicked", payload);
		});
		notification.show();
		return {
			ok: true,
			code: "shown"
		};
	};
	ipcMain.handle("notify:is-supported", () => Notification.isSupported());
	ipcMain.handle("notify:show", (_event, payload) => showNotification(payload));
	ipcMain.on("notify:incoming", (_event, payload) => {
		showNotification(payload);
	});
	ipcMain.on("notify:set-unread-count", (_event, count) => {
		onUnreadCountChange(Math.max(0, Math.min(9999, Number(count) || 0)));
	});
}
//#endregion
//#region electron/main/file-search.ts
var SKIPPED_DIRECTORIES = /* @__PURE__ */ new Set([
	"$recycle.bin",
	".cache",
	".git",
	".svn",
	"node_modules",
	"program files",
	"program files (x86)",
	"programdata",
	"system volume information",
	"windows"
]);
async function searchDesktopFiles(options) {
	const terms = options.query.toLocaleLowerCase().split(/\s+/).map((term) => term.trim()).filter(Boolean);
	if (terms.length === 0) throw new Error("搜索关键词不能为空");
	const extensions = new Set((options.extensions ?? []).map((extension) => extension.trim().toLowerCase()).filter(Boolean).map((extension) => extension.startsWith(".") ? extension : `.${extension}`));
	const maxResults = Math.min(200, Math.max(1, options.maxResults ?? 80));
	const maxDepth = Math.min(12, Math.max(1, options.maxDepth ?? 7));
	const maxVisitedDirectories = Math.min(1e4, Math.max(100, options.maxVisitedDirectories ?? 2500));
	const files = [];
	let visitedDirectories = 0;
	let truncated = false;
	const visit = async (directory, depth) => {
		if (truncated || files.length >= maxResults || visitedDirectories >= maxVisitedDirectories) {
			truncated = true;
			return;
		}
		visitedDirectories += 1;
		let entries;
		try {
			entries = await fs.readdir(directory, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (entry.isSymbolicLink()) continue;
			const target = path.join(directory, entry.name);
			if (matchedSensitiveReadRoot(target)) continue;
			if (entry.isDirectory()) {
				if (depth < maxDepth && !SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())) await visit(target, depth + 1);
				continue;
			}
			if (!entry.isFile()) continue;
			const extension = path.extname(entry.name).toLowerCase();
			if (extensions.size > 0 && !extensions.has(extension)) continue;
			const haystack = `${entry.name} ${path.relative(directory, target)}`.toLocaleLowerCase();
			if (!terms.every((term) => haystack.includes(term))) continue;
			try {
				const stat = await fs.stat(target);
				files.push({
					name: entry.name,
					path: target,
					extension,
					size: stat.size,
					modifiedAt: stat.mtime.toISOString()
				});
			} catch {}
			if (files.length >= maxResults) {
				truncated = true;
				return;
			}
		}
	};
	for (const root of Array.from(new Set(options.roots))) {
		await visit(path.resolve(root), 0);
		if (truncated) break;
	}
	files.sort((left, right) => Date.parse(right.modifiedAt) - Date.parse(left.modifiedAt));
	return {
		files,
		visitedDirectories,
		truncated
	};
}
//#endregion
//#region electron/main/document-reader.ts
var require = createRequire(import.meta.url);
var MAX_TEXT_BYTES = 12 * 1024 * 1024;
var TEXT_EXTENSIONS$1 = /* @__PURE__ */ new Set([
	".txt",
	".md",
	".markdown",
	".json",
	".csv",
	".tsv",
	".log",
	".html",
	".htm",
	".xml",
	".yaml",
	".yml",
	".toml",
	".properties",
	".lock",
	".css",
	".scss",
	".js",
	".jsx",
	".ts",
	".tsx",
	".py",
	".java",
	".go",
	".rs",
	".php",
	".sql",
	".ini",
	".conf",
	".sh",
	".bash",
	".zsh",
	".ps1",
	".bat",
	".cmd"
]);
var TEXT_FILENAMES = /* @__PURE__ */ new Set([
	".env",
	".gitignore",
	".gitattributes",
	".npmrc",
	".editorconfig",
	"dockerfile",
	"makefile"
]);
async function readLocalDocument(filePath) {
	const extension = path.extname(filePath).toLowerCase();
	const baseName = path.basename(filePath).toLowerCase();
	const stat = await fs.stat(filePath);
	if (!stat.isFile()) throw new Error("目标不是文件");
	if (extension === ".pdf") {
		const { PDFParse } = require("pdf-parse");
		const parser = new PDFParse({ data: await fs.readFile(filePath) });
		try {
			const result = await parser.getText();
			return {
				content: String(result.text ?? ""),
				format: "pdf"
			};
		} finally {
			await parser.destroy?.().catch(() => {});
		}
	}
	if (extension === ".docx") {
		const result = await require("mammoth").extractRawText({ path: filePath });
		return {
			content: String(result.value ?? ""),
			format: "docx"
		};
	}
	if (extension === ".doc" || extension === ".xls" || extension === ".xlsx") throw new Error(`暂不支持旧版 ${extension} 文件，请另存为 .docx、.csv 或 PDF 后重试`);
	if (!TEXT_EXTENSIONS$1.has(extension) && !TEXT_FILENAMES.has(baseName) && !baseName.startsWith(".env.")) throw new Error(`暂不支持读取 ${extension || "该"} 格式`);
	if (stat.size > MAX_TEXT_BYTES) throw new Error("文件超过 12MB，请先拆分或另存为较小文件");
	return {
		content: await fs.readFile(filePath, "utf8"),
		format: baseName === ".env" || baseName.startsWith(".env.") ? "env" : extension ? extension.replace(/^\./, "") : baseName.replace(/^\./, "") || "text"
	};
}
//#endregion
//#region electron/main/message-cache.ts
/**
* 对话消息本地缓存。
*
* - 每个会话一个文件：<userData>/message-cache/<sha256(uuid)>.bin
* - 内容用 Electron safeStorage 加密（Windows 走 DPAPI，绑定当前系统用户），
*   不落明文；系统不支持加密时直接跳过缓存，不降级成明文。
* - 缓存只是加速首屏，过期或缺失时仍会回到接口拉取。
*/
var CACHE_DIR_NAME = "message-cache";
/** 最近会话列表缓存的保留 key（不与会话 uuid 冲突） */
var CONVERSATION_LIST_KEY = "__conversation_list__";
function cacheDir() {
	return path.join(app.getPath("userData"), CACHE_DIR_NAME);
}
function cacheFile(uuid) {
	const name = crypto.createHash("sha256").update(uuid).digest("hex");
	return path.join(cacheDir(), `${name}.bin`);
}
function registerMessageCacheHandlers() {
	ipcMain.handle("message-cache:load", async (_event, uuid) => {
		const id = String(uuid ?? "").trim();
		if (!id) return {
			ok: false,
			error: "缺少会话 ID"
		};
		if (!safeStorage.isEncryptionAvailable()) return {
			ok: false,
			error: "当前系统不支持本地加密存储"
		};
		try {
			const encrypted = await fs.readFile(cacheFile(id));
			const json = safeStorage.decryptString(encrypted);
			return {
				ok: true,
				data: JSON.parse(json)
			};
		} catch (error) {
			if (error?.code === "ENOENT") return {
				ok: true,
				data: null
			};
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	});
	ipcMain.handle("message-cache:save", async (_event, payload = {}) => {
		const id = String(payload.uuid ?? "").trim();
		if (!id) return {
			ok: false,
			error: "缺少会话 ID"
		};
		if (!safeStorage.isEncryptionAvailable()) return {
			ok: false,
			error: "当前系统不支持本地加密存储"
		};
		try {
			await fs.mkdir(cacheDir(), { recursive: true });
			let rawMessages = Array.isArray(payload.rawMessages) ? payload.rawMessages : null;
			let messages = Array.isArray(payload.messages) ? payload.messages : null;
			if (rawMessages === null || messages === null) try {
				const current = JSON.parse(safeStorage.decryptString(await fs.readFile(cacheFile(id))));
				if (rawMessages === null && Array.isArray(current.rawMessages)) rawMessages = current.rawMessages;
				if (messages === null && Array.isArray(current.messages)) messages = current.messages;
			} catch {}
			const encrypted = safeStorage.encryptString(JSON.stringify({
				messages: messages ?? [],
				...rawMessages ? { rawMessages } : {},
				fetchedAt: Number(payload.fetchedAt) || Date.now(),
				hasMore: Boolean(payload.hasMore),
				nextBeforeId: typeof payload.nextBeforeId === "number" ? payload.nextBeforeId : null
			}));
			await fs.writeFile(cacheFile(id), encrypted);
			return { ok: true };
		} catch (error) {
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	});
	/**
	* 最近会话列表缓存（与消息缓存同一套加密、同一目录）。
	*
	* 列表是「整个用户一份」，而不是按会话 uuid，因此用固定保留 key。
	* 存的是后端 Conversation[] 原始结构，首屏先渲染、接口回来再校正。
	* 登出时 `message-cache:clear`（不传 uuid）会删掉整个目录，连带清掉它。
	*/
	ipcMain.handle("conversation-list:load", async () => {
		if (!safeStorage.isEncryptionAvailable()) return {
			ok: false,
			error: "当前系统不支持本地加密存储"
		};
		try {
			const encrypted = await fs.readFile(cacheFile(CONVERSATION_LIST_KEY));
			const json = safeStorage.decryptString(encrypted);
			return {
				ok: true,
				data: JSON.parse(json)
			};
		} catch (error) {
			if (error?.code === "ENOENT") return {
				ok: true,
				data: null
			};
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	});
	ipcMain.handle("conversation-list:save", async (_event, payload = {}) => {
		if (!Array.isArray(payload.items)) return {
			ok: false,
			error: "会话列表格式无效"
		};
		if (!safeStorage.isEncryptionAvailable()) return {
			ok: false,
			error: "当前系统不支持本地加密存储"
		};
		try {
			await fs.mkdir(cacheDir(), { recursive: true });
			const encrypted = safeStorage.encryptString(JSON.stringify({
				items: payload.items,
				fetchedAt: Number(payload.fetchedAt) || Date.now(),
				userId: payload.userId
			}));
			await fs.writeFile(cacheFile(CONVERSATION_LIST_KEY), encrypted);
			return { ok: true };
		} catch (error) {
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	});
	/** 删除单个会话缓存；不传 uuid 时清空全部 */
	ipcMain.handle("message-cache:clear", async (_event, uuid) => {
		const id = String(uuid ?? "").trim();
		try {
			if (id) await fs.rm(cacheFile(id), { force: true });
			else await fs.rm(cacheDir(), {
				recursive: true,
				force: true
			});
			return { ok: true };
		} catch (error) {
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	});
}
//#endregion
//#region electron/main/system-tools.ts
/**
* 本机系统信息工具：给「关于我的电脑」这类问题提供真实数据。
*
* 全部只读，不访问文件、不执行用户命令；Windows 上用到 PowerShell 的部分
* 统一强制 UTF-8 输出，避免中文软件名/窗口标题乱码。
*/
function runPowerShell$1(script, timeout = 15e3) {
	return new Promise((resolve, reject) => {
		if (process.platform !== "win32") {
			reject(/* @__PURE__ */ new Error("该工具目前仅支持 Windows"));
			return;
		}
		execFile("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-ExecutionPolicy",
			"Bypass",
			"-Command",
			`[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`
		], {
			timeout,
			maxBuffer: 8 * 1024 * 1024,
			windowsHide: true,
			encoding: "utf8"
		}, (error, stdout, stderr) => {
			if (error) {
				const detail = String(stderr ?? "").trim() || error.message;
				reject(new Error(detail));
				return;
			}
			resolve(String(stdout ?? "").trim());
		});
	});
}
function parseJson(text) {
	const value = text.trim();
	if (!value) return null;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}
/** 电池与本地磁盘（Windows） */
async function readWindowsHardware() {
	return parseJson(await runPowerShell$1([
		"$battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1",
		"$disks = Get-CimInstance Win32_LogicalDisk -Filter \"DriveType=3\" -ErrorAction SilentlyContinue | Select-Object DeviceID,Size,FreeSpace",
		"@{",
		"  battery = if ($battery) { @{ percent = $battery.EstimatedChargeRemaining; status = $battery.BatteryStatus } } else { $null }",
		"  disks = @($disks)",
		"} | ConvertTo-Json -Depth 5 -Compress"
	].join("\n"), 8e3)) ?? {};
}
/**
* 系统状态：OS、CPU、内存、磁盘、电池、显示器、网络。
* 不返回任何用户文件内容。
*/
async function readSystemStatus() {
	const cpus = os.cpus();
	const totalMemory = os.totalmem();
	const freeMemory = os.freemem();
	const primaryDisplayId = screen.getPrimaryDisplay().id;
	const displays = screen.getAllDisplays().map((display) => ({
		id: display.id,
		size: `${display.size.width}x${display.size.height}`,
		scaleFactor: display.scaleFactor,
		primary: display.id === primaryDisplayId
	}));
	const network = Object.entries(os.networkInterfaces()).flatMap(([name, addresses]) => (addresses ?? []).filter((address) => address.family === "IPv4" && !address.internal).map((address) => ({
		name,
		address: address.address,
		mac: address.mac
	})));
	let battery = null;
	let disks = [];
	if (process.platform === "win32") try {
		const hardware = await readWindowsHardware();
		const rawBattery = hardware.battery;
		if (rawBattery) {
			const percent = Number(rawBattery.percent);
			battery = {
				percent: Number.isFinite(percent) ? percent : 0,
				charging: Number(rawBattery.status) === 2
			};
		}
		disks = (hardware.disks ?? []).map((disk) => ({
			drive: String(disk.DeviceID ?? ""),
			totalBytes: Number(disk.Size ?? 0),
			freeBytes: Number(disk.FreeSpace ?? 0)
		}));
	} catch {}
	return {
		os: {
			platform: os.platform(),
			release: os.release(),
			version: os.version(),
			arch: os.arch(),
			hostname: os.hostname(),
			user: os.userInfo().username
		},
		cpu: {
			model: cpus[0]?.model ?? "",
			cores: cpus.length,
			speedMhz: cpus[0]?.speed ?? 0,
			loadAverage: os.loadavg()
		},
		memory: {
			totalBytes: totalMemory,
			freeBytes: freeMemory,
			usedPercent: totalMemory > 0 ? Math.round((totalMemory - freeMemory) / totalMemory * 100) : 0
		},
		uptimeSeconds: os.uptime(),
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		locale: Intl.DateTimeFormat().resolvedOptions().locale,
		battery,
		disks,
		displays,
		network
	};
}
/** 当前有可见窗口的程序（正在使用的应用） */
async function readRunningApps() {
	const parsed = parseJson(await runPowerShell$1([
		"Get-Process -ErrorAction SilentlyContinue",
		"  | Where-Object { $_.MainWindowTitle }",
		"  | Sort-Object WorkingSet64 -Descending",
		"  | Select-Object -First 40 ProcessName,Id,MainWindowTitle,WorkingSet64",
		"  | ConvertTo-Json -Compress"
	].join(" "), 1e4));
	if (!parsed) return [];
	return (Array.isArray(parsed) ? parsed : [parsed]).map((item) => ({
		processName: String(item.ProcessName ?? ""),
		title: String(item.MainWindowTitle ?? ""),
		pid: Number(item.Id ?? 0),
		memoryBytes: Number(item.WorkingSet64 ?? 0)
	}));
}
/** 已安装软件（注册表 Uninstall 项），可按关键词过滤 */
async function readInstalledApps(query = "", maxResults = 100) {
	const parsed = parseJson(await runPowerShell$1(["$paths = @('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*');", "Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object DisplayName,DisplayVersion,Publisher,InstallDate | Sort-Object DisplayName -Unique | ConvertTo-Json -Compress"].join("\n"), 2e4));
	if (!parsed) return [];
	const list = Array.isArray(parsed) ? parsed : [parsed];
	const keyword = query.trim().toLowerCase();
	const limit = Math.min(Math.max(Number(maxResults) || 100, 1), 300);
	return list.map((item) => ({
		name: String(item.DisplayName ?? "").trim(),
		version: String(item.DisplayVersion ?? "").trim(),
		publisher: String(item.Publisher ?? "").trim(),
		installedAt: String(item.InstallDate ?? "").trim()
	})).filter((item) => item.name).filter((item) => !keyword || item.name.toLowerCase().includes(keyword) || item.publisher.toLowerCase().includes(keyword)).slice(0, limit);
}
//#endregion
//#region electron/main/admin-tools.ts
function runPowerShell(script, timeout = 12e4) {
	return new Promise((resolve, reject) => {
		execFile("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-ExecutionPolicy",
			"Bypass",
			"-Command",
			`[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`
		], {
			timeout,
			maxBuffer: 8 * 1024 * 1024,
			windowsHide: true,
			encoding: "utf8"
		}, (error, stdout, stderr) => {
			if (error) {
				const detail = String(stderr ?? "").trim() || error.message;
				reject(new Error(detail));
				return;
			}
			resolve(String(stdout ?? "").trim());
		});
	});
}
function batchEscape(value) {
	return value.replace(/"/g, "\"\"");
}
async function runAsAdmin(command, cwd) {
	if (process.platform !== "win32") return {
		ok: false,
		error: "管理员提权目前仅支持 Windows"
	};
	const cmd = String(command ?? "").trim();
	if (!cmd) return {
		ok: false,
		error: "命令不能为空"
	};
	const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "0i0-admin-"));
	const scriptPath = path.join(workDir, "run.cmd");
	const outPath = path.join(workDir, "stdout.log");
	const errPath = path.join(workDir, "stderr.log");
	const codePath = path.join(workDir, "exit.txt");
	const lines = [
		"@echo off",
		`cd /d "${batchEscape(cwd?.trim() || process.cwd())}"`,
		`call :run > "${batchEscape(outPath)}" 2> "${batchEscape(errPath)}"`,
		"set \"RC=%ERRORLEVEL%\"",
		`> "${batchEscape(codePath)}" echo %RC%`,
		"exit /b 0",
		":run",
		cmd,
		"exit /b %ERRORLEVEL%"
	];
	await fs.writeFile(scriptPath, lines.join("\r\n"), "utf8");
	const launcher = [`$p = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c "${batchEscape(scriptPath)}"' -Verb RunAs -Wait -PassThru -WindowStyle Hidden`, "$p.ExitCode"].join("\n");
	try {
		await runPowerShell(launcher, 3e5);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			error: /canceled|cancelled|取消|1223|操作已被用户取消/i.test(message) ? "用户取消了管理员授权（UAC）" : `提权执行失败：${message}`
		};
	}
	const [stdout, stderr, codeText] = await Promise.all([
		fs.readFile(outPath, "utf8").catch(() => ""),
		fs.readFile(errPath, "utf8").catch(() => ""),
		fs.readFile(codePath, "utf8").catch(() => "")
	]);
	const exitCode = Number.parseInt(String(codeText).trim(), 10);
	const hasCode = Number.isFinite(exitCode);
	return {
		ok: hasCode ? exitCode === 0 : true,
		...hasCode ? { exitCode } : {},
		stdout: stdout.slice(0, 2e4),
		stderr: stderr.slice(0, 8e3)
	};
}
//#endregion
//#region electron/main/desktop-control/helper-client.ts
/**
* DesktopHelper 的 JSON-RPC 客户端。
*
* helper 是独立的 .NET Framework 进程；这里只负责 spawn、stdout 行协议、
* 请求超时和退出清理。所有系统操作都在 helper 里完成。
*/
var HelperClient = class {
	helperPath;
	onExit;
	onEvent;
	child = null;
	nextId = 1;
	pending = /* @__PURE__ */ new Map();
	closing = false;
	constructor(helperPath, onExit, onEvent) {
		this.helperPath = helperPath;
		this.onExit = onExit;
		this.onEvent = onEvent;
	}
	isRunning() {
		return this.child !== null && !this.child.killed;
	}
	async start() {
		if (this.child) return;
		if (!existsSync(this.helperPath)) throw new Error(`桌面 helper 不存在：${this.helperPath}。请先在 electron/main/desktop-control/helper 下运行 build.ps1`);
		const child = spawn(this.helperPath, [], {
			windowsHide: true,
			stdio: [
				"pipe",
				"pipe",
				"pipe"
			]
		});
		this.child = child;
		readline.createInterface({ input: child.stdout }).on("line", (line) => this.handleLine(line));
		child.stderr?.on("data", (chunk) => {
			const text = chunk.toString("utf8").trim();
			if (text) console.warn("[desktop-helper]", text);
		});
		child.once("exit", (code, signal) => {
			const reason = `helper exited code=${code ?? "null"} signal=${signal ?? "null"}`;
			if (this.child === child) {
				this.child = null;
				this.rejectAll(new Error(reason));
			}
			if (!this.closing) this.onExit?.(reason);
		});
		await new Promise((resolve, reject) => {
			const onSpawn = () => {
				child.off("error", onError);
				resolve();
			};
			const onError = (error) => {
				child.off("spawn", onSpawn);
				this.child = null;
				reject(error);
			};
			child.once("spawn", onSpawn);
			child.once("error", onError);
		});
	}
	request(method, params = {}, timeoutMs = 3e4) {
		const child = this.child;
		if (!child || !child.stdin) return Promise.reject(/* @__PURE__ */ new Error("DESKTOP_HELPER_DOWN: 桌面 helper 未启动"));
		const id = this.nextId;
		this.nextId += 1;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(/* @__PURE__ */ new Error(`DESKTOP_HELPER_TIMEOUT: ${method} 超过 ${timeoutMs}ms`));
			}, timeoutMs);
			this.pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					resolve(value);
				},
				reject: (error) => {
					clearTimeout(timer);
					reject(error);
				},
				timer
			});
			try {
				child.stdin.write(`${JSON.stringify({
					jsonrpc: "2.0",
					id,
					method,
					params
				})}\n`);
			} catch (error) {
				this.pending.delete(id);
				clearTimeout(timer);
				reject(error instanceof Error ? error : new Error(String(error)));
			}
		});
	}
	async dispose() {
		const child = this.child;
		if (!child) return;
		this.closing = true;
		try {
			await this.request("shutdown", {}, 1e3);
		} catch {}
		this.child = null;
		this.rejectAll(/* @__PURE__ */ new Error("desktop helper disposed"));
		try {
			child.kill();
		} catch {}
	}
	handleLine(line) {
		const text = line.trim();
		if (!text) return;
		let response;
		try {
			response = JSON.parse(text);
		} catch {
			console.warn("[desktop-helper] non-JSON stdout:", text.slice(0, 200));
			return;
		}
		if (response.id === null || response.id === void 0) {
			const method = response.method;
			if (typeof method === "string" && this.onEvent) {
				const params = response.params;
				this.onEvent(method, params && typeof params === "object" ? params : {});
			}
			return;
		}
		const id = Number(response.id);
		if (!Number.isFinite(id)) return;
		const pending = this.pending.get(id);
		if (!pending) return;
		this.pending.delete(id);
		if (response.error) {
			const error = new Error(response.error.message || `helper error ${response.error.code ?? ""}`);
			error.code = response.error.code;
			pending.reject(error);
			return;
		}
		pending.resolve(response.result);
	}
	rejectAll(error) {
		for (const pending of this.pending.values()) {
			clearTimeout(pending.timer);
			pending.reject(error);
		}
		this.pending.clear();
	}
};
//#endregion
//#region electron/main/desktop-control/overlay.ts
var STATUS_WIDTH = 560;
var STATUS_HEIGHT = 104;
function dataUrl(html) {
	return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
/**
* 物理像素 → DIP。
*
* helper 回报的落点是物理像素，Electron 的窗口 bounds 是 DIP；Windows 在
* 125%/150% 缩放下两者差得很远，直接用会让光环落到窗口外（点了像没反应）。
*/
function toDipPoint(x, y) {
	const api = screen;
	if (typeof api.screenToDipPoint === "function") try {
		const dip = api.screenToDipPoint({
			x,
			y
		});
		if (dip && Number.isFinite(dip.x) && Number.isFinite(dip.y)) return {
			x: dip.x,
			y: dip.y
		};
	} catch {}
	const scale = screen.getPrimaryDisplay().scaleFactor || 1;
	return {
		x: x / scale,
		y: y / scale
	};
}
var STATUS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  body { font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif; color: #fff; }
  .pill {
    display: flex; align-items: center; gap: 12px; min-height: 80px; margin: 8px 12px;
    padding: 10px 16px; border-radius: 16px; box-sizing: border-box;
    background: rgba(15, 17, 23, 0.94);
    border: 1px solid rgba(239, 68, 68, 0.55);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  }
  .dot {
    width: 10px; height: 10px; border-radius: 50%; background: #ef4444;
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.65); animation: pulse 1.5s infinite;
    flex: 0 0 auto; align-self: flex-start; margin-top: 6px;
  }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }
    70% { box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
    100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }
  .text { min-width: 0; flex: 1 1 auto; }
  .head { display: flex; align-items: center; gap: 8px; }
  .title { font-size: 12px; font-weight: 600; color: #fca5a5; letter-spacing: 0.2px; }
  .step-no {
    display: none; flex: 0 0 auto; font-size: 10px; line-height: 15px;
    padding: 0 7px; border-radius: 999px; color: #fecaca;
    border: 1px solid rgba(239, 68, 68, 0.45); background: rgba(239, 68, 68, 0.1);
  }
  .step {
    margin-top: 5px; font-size: 14px; font-weight: 600; line-height: 19px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    animation: step-in 220ms ease-out;
  }
  @keyframes step-in {
    from { opacity: 0.25; transform: translateY(2px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .detail {
    margin-top: 3px; font-size: 11px; line-height: 15px; color: #9ca3af;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .hint { flex: 0 0 auto; font-size: 10px; color: #6b7280; white-space: nowrap; }
  body.paused .pill { border-color: rgba(245, 158, 11, 0.6); }
  body.paused .dot { background: #f59e0b; animation: none; }
  body.paused .title { color: #fbbf24; }
  body.paused .step-no { color: #fde68a; border-color: rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.1); }
  @media (prefers-reduced-motion: reduce) {
    .dot { animation: none; }
    .step { animation: none; }
  }
</style></head>
<body>
  <div class="pill">
    <span class="dot"></span>
    <div class="text">
      <div class="head">
        <span class="title">0i0 正在操作电脑</span>
        <span class="step-no" id="stepNo"></span>
      </div>
      <div class="step" id="stepText">正在观察屏幕…</div>
      <div class="detail" id="detail"></div>
    </div>
    <div class="hint">Ctrl+Alt+Shift+Esc 停止</div>
  </div>
  <script>
    var lastStep = '';
    window.__setStatus = function (status) {
      var stepNode = document.getElementById('stepText');
      var detailNode = document.getElementById('detail');
      var noNode = document.getElementById('stepNo');
      var step = status.step || status.text || status.title || status.app || '正在操作…';
      // 文案没变就不重放动画，避免观察刷新时主文案反复闪。
      if (step !== lastStep) {
        stepNode.textContent = step;
        stepNode.style.animation = 'none';
        void stepNode.offsetWidth;
        stepNode.style.animation = '';
        lastStep = step;
      }
      var parts = [];
      if (status.goal) parts.push('目标：' + status.goal);
      if (status.app) parts.push(status.app);
      if (status.title && status.title !== status.app) parts.push(status.title);
      if (status.text && status.text !== step) parts.push(status.text);
      detailNode.textContent = parts.join(' · ');
      if (status.stepNo) {
        noNode.textContent = status.stepNo;
        noNode.style.display = 'inline-block';
      } else {
        noNode.textContent = '';
        noNode.style.display = 'none';
      }
      document.body.classList.toggle('paused', !!status.paused);
    };
  <\/script>
</body></html>`;
var BORDER_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  .frame {
    position: fixed; inset: 0; box-sizing: border-box;
    border: 2px solid rgba(239, 68, 68, 0.9);
    box-shadow: inset 0 0 70px rgba(239, 68, 68, 0.14);
    animation: control-breath 2.8s ease-in-out infinite;
  }
  @keyframes control-breath {
    0%, 100% {
      border-color: rgba(239, 68, 68, 0.62);
      box-shadow: inset 0 0 42px rgba(239, 68, 68, 0.08);
    }
    50% {
      border-color: rgba(239, 68, 68, 1);
      box-shadow: inset 0 0 88px rgba(239, 68, 68, 0.2);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .frame { animation: none; }
  }
  body.paused .frame {
    animation: none;
    border-color: rgba(245, 158, 11, 0.9);
    box-shadow: inset 0 0 70px rgba(245, 158, 11, 0.12);
  }

  /* 合成光标：图标跟随系统指针并盖住原生箭头；只绘制，不拦截鼠标。 */
  .agent-cursor {
    position: fixed; left: 0; top: 0;
    width: 44px; height: 44px; margin: -8px 0 0 -8px;
    display: none; pointer-events: none; z-index: 5;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))
            drop-shadow(0 0 6px rgba(31, 72, 209, 0.55));
  }
  .agent-cursor svg {
    display: block; width: 100%; height: 100%;
    transform: scaleX(-1);
  }
  body.paused .agent-cursor {
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))
            drop-shadow(0 0 6px rgba(245, 158, 11, 0.6));
  }

  /* 点击反馈：烟花绽放。 */
  .fireworks { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
  .burst-flash {
    position: absolute; width: 76px; height: 76px; margin: -38px 0 0 -38px;
    border-radius: 999px;
    background: radial-gradient(
      circle,
      rgba(255, 255, 255, 1) 0%,
      rgba(255, 224, 140, 0.9) 30%,
      rgba(255, 138, 76, 0.45) 52%,
      rgba(239, 68, 68, 0) 74%
    );
    animation: burst-flash 460ms ease-out forwards;
  }
  .spark {
    position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px;
    border-radius: 999px; background: var(--spark-color);
    box-shadow: 0 0 10px var(--spark-color), 0 0 24px var(--spark-color),
                0 0 40px var(--spark-color);
    animation: spark-fly 820ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  .spark::after {
    content: ''; position: absolute; inset: 2px; border-radius: 999px;
    background: #fff; opacity: 0.95;
  }
  @keyframes burst-flash {
    0% { transform: scale(0.35); opacity: 1; }
    100% { transform: scale(2); opacity: 0; }
  }
  @keyframes spark-fly {
    0% { transform: translate(0, 0) scale(1.4); opacity: 1; }
    70% { opacity: 1; }
    100% { transform: translate(var(--dx), var(--dy)) scale(0.1); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .burst-flash, .spark { animation-duration: 260ms; }
  }
</style></head>
<body>
  <div class="frame"></div>
  <div class="agent-cursor" id="agentCursor">
    <svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <path d="M659.044 818.258l170.272-510.792-510.802 170.26 228.98 111.562 111.55 228.97z" fill="#DFEAFF"></path>
      <path d="M602.114 851.79a29.994 29.994 0 0 1-26.96-16.86l-126.48-259.602-259.604-126.48a30 30 0 0 1 3.654-55.43L792.592 193.46a30 30 0 0 1 37.948 37.948l-199.956 599.87a30.008 30.008 0 0 1-28.47 20.512zM281.418 427.098l202.834 98.824a29.994 29.994 0 0 1 13.83 13.828l98.82 202.832 157.742-473.226-473.226 157.742z" fill="#1F48D1"></path>
      <path d="M469.738 584.264a29.9 29.9 0 0 1-21.212-8.788c-11.716-11.714-11.716-30.71 0-42.426l77.224-77.224c11.714-11.716 30.71-11.716 42.426 0 11.716 11.716 11.716 30.71 0 42.426l-77.224 77.224a29.908 29.908 0 0 1-21.214 8.788z" fill="#1F48D1"></path>
    </svg>
  </div>
  <div class="fireworks" id="fireworks"></div>
<script>
  window.__setPaused = function (paused) { document.body.classList.toggle('paused', !!paused); };
  window.__setCursor = function (payload) {
    var node = document.getElementById('agentCursor');
    if (!node || !payload) return;
    node.style.display = payload.visible ? 'block' : 'none';
    if (payload.visible) {
      node.style.left = Math.round(payload.x) + 'px';
      node.style.top = Math.round(payload.y) + 'px';
    }
  };
  window.__burst = function (payload) {
    var layer = document.getElementById('fireworks');
    if (!layer || !payload) return;
    var x = Math.round(payload.x);
    var y = Math.round(payload.y);
    var kind = payload.kind === 'right' || payload.kind === 'double'
      ? payload.kind
      : 'left';
    var repeat = kind === 'double' ? 2 : 1;
    for (var index = 0; index < repeat; index += 1) {
      (function (delay) {
        window.setTimeout(function () {
          var flash = document.createElement('span');
          flash.className = 'burst-flash';
          flash.style.left = x + 'px';
          flash.style.top = y + 'px';
          layer.appendChild(flash);
          window.setTimeout(function () { flash.remove(); }, 460);

          var palette = kind === 'right'
            ? ['#FFB060', '#FFD166', '#FFFFFF', '#FB923C']
            : ['#FFD166', '#FF6B6B', '#4CC9F0', '#FFFFFF', '#F72585', '#EF4444'];
          var count = kind === 'double' ? 12 : 20;
          for (var i = 0; i < count; i += 1) {
            var spark = document.createElement('span');
            spark.className = 'spark';
            var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
            var distance = 58 + Math.random() * 58;
            spark.style.left = x + 'px';
            spark.style.top = y + 'px';
            spark.style.setProperty('--dx', (Math.cos(angle) * distance).toFixed(1) + 'px');
            spark.style.setProperty('--dy', (Math.sin(angle) * distance).toFixed(1) + 'px');
            spark.style.setProperty('--spark-color', palette[i % palette.length]);
            layer.appendChild(spark);
            window.setTimeout(function (node) {
              return function () { node.remove(); };
            }(spark), 900);
          }
        }, delay);
      })(index * 120);
    }
  };
<\/script></body></html>`;
function createOverlayWindow(bounds, html) {
	const window = new BrowserWindow({
		...bounds,
		show: false,
		frame: false,
		transparent: true,
		resizable: false,
		movable: false,
		minimizable: false,
		maximizable: false,
		closable: false,
		skipTaskbar: true,
		alwaysOnTop: true,
		focusable: false,
		hasShadow: false,
		roundedCorners: false,
		thickFrame: false,
		backgroundColor: "#00000000",
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true
		}
	});
	window.setAlwaysOnTop(true, "screen-saver");
	window.setIgnoreMouseEvents(true, { forward: true });
	try {
		window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
	} catch {}
	window.once("ready-to-show", () => {
		if (!window.isDestroyed()) window.showInactive();
	});
	window.webContents.once("did-finish-load", () => {
		if (!window.isDestroyed()) {
			window.setBounds(bounds, false);
			window.showInactive();
		}
	});
	setTimeout(() => {
		if (!window.isDestroyed() && !window.isVisible()) window.showInactive();
	}, 200);
	window.loadURL(dataUrl(html));
	return window;
}
/**
* 可见的桌面控制层：
* - 顶部状态条「0i0 正在操作电脑」，显示总目标、第 N 步、这一步要做什么
* - 全屏红色边框
* - 合成光标跟随系统指针（原色镜像图标盖住原生箭头）
* - 每次点击在落点绽放烟花（仅粒子 + 中心闪光），让用户看清点在哪里
*
* 所有窗口都是 click-through，不抢焦点、不挡用户操作。
*/
var DesktopControlOverlay = class {
	statusWindow = null;
	borderWindows = [];
	keepVisibleTimer = null;
	cursorTimer = null;
	status = {};
	isVisible() {
		return Boolean(this.statusWindow && !this.statusWindow.isDestroyed());
	}
	show(status = {}) {
		this.status = { ...status };
		this.ensureWindows();
		this.update(this.status);
		this.startKeepVisible();
	}
	update(status) {
		this.status = {
			...this.status,
			...status
		};
		const payload = JSON.stringify(this.status);
		if (this.statusWindow && !this.statusWindow.isDestroyed()) this.statusWindow.webContents.executeJavaScript(`window.__setStatus(${payload})`).catch(() => {});
		this.setPaused(this.status.paused === true);
	}
	setPaused(paused) {
		this.status.paused = paused;
		const payload = paused ? "true" : "false";
		if (this.statusWindow && !this.statusWindow.isDestroyed()) this.statusWindow.webContents.executeJavaScript(`window.__setStatus(${JSON.stringify(this.status)})`).catch(() => {});
		for (const window of this.borderWindows) if (!window.isDestroyed()) window.webContents.executeJavaScript(`window.__setPaused(${payload})`).catch(() => {});
	}
	hide() {
		this.stopKeepVisible();
		this.stopCursorTracking();
		for (const window of [this.statusWindow, ...this.borderWindows]) if (window && !window.isDestroyed()) try {
			window.destroy();
		} catch {}
		this.statusWindow = null;
		this.borderWindows = [];
		this.status = {};
	}
	/**
	* 在屏幕坐标画一次点击反馈。
	*
	* 每个显示器一个透明覆盖窗，这里按各窗口自己的 bounds 换算成窗口内坐标；
	* 落点不在该窗口范围就直接跳过，所以多屏也不会画错地方。
	*
	* fromPhysical=true 表示传入的是 helper 回报的物理像素（Windows 缩放时
	* 与 DIP 有 1.25/1.5 倍差），先换算再定位。
	*/
	pulseClick(x, y, kind = "left", fromPhysical = false) {
		if (!Number.isFinite(x) || !Number.isFinite(y)) return;
		if (!this.statusWindow || this.statusWindow.isDestroyed()) return;
		const dip = fromPhysical ? toDipPoint(x, y) : {
			x,
			y
		};
		for (const window of this.borderWindows) {
			if (!window || window.isDestroyed()) continue;
			const bounds = window.getBounds();
			const localX = Math.round(dip.x - bounds.x);
			const localY = Math.round(dip.y - bounds.y);
			if (localX < 0 || localY < 0 || localX > bounds.width || localY > bounds.height) continue;
			window.webContents.executeJavaScript(`window.__burst && window.__burst(${JSON.stringify({
				x: localX,
				y: localY,
				kind
			})})`).catch(() => {});
			return;
		}
	}
	ensureWindows() {
		if (this.statusWindow && !this.statusWindow.isDestroyed()) return;
		const cursorPoint = screen.getCursorScreenPoint();
		const workArea = screen.getDisplayNearestPoint(cursorPoint).workArea;
		const statusBounds = {
			x: Math.round(workArea.x + (workArea.width - STATUS_WIDTH) / 2),
			y: workArea.y + 16,
			width: STATUS_WIDTH,
			height: STATUS_HEIGHT
		};
		this.statusWindow = createOverlayWindow(statusBounds, STATUS_HTML);
		this.syncBorderWindows();
		this.statusWindow.webContents.once("did-finish-load", () => {
			if (this.statusWindow && !this.statusWindow.isDestroyed()) this.update(this.status);
		});
		for (const window of this.borderWindows) window.webContents.once("did-finish-load", () => {
			this.setPaused(this.status.paused === true);
		});
	}
	syncBorderWindows() {
		const displays = screen.getAllDisplays();
		const liveWindows = this.borderWindows.filter((window) => !window.isDestroyed());
		if (liveWindows.length !== displays.length) {
			for (const window of liveWindows) window.destroy();
			this.borderWindows = displays.map((display) => createOverlayWindow({ ...display.bounds }, BORDER_HTML));
			return;
		}
		const orderedWindows = [...liveWindows].sort((left, right) => {
			const a = left.getBounds();
			const b = right.getBounds();
			return a.x - b.x || a.y - b.y;
		});
		const orderedDisplays = [...displays].sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y);
		orderedWindows.forEach((window, index) => {
			const bounds = orderedDisplays[index].bounds;
			const current = window.getBounds();
			if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) window.setBounds({ ...bounds }, false);
		});
	}
	startKeepVisible() {
		if (this.keepVisibleTimer) return;
		this.keepVisibleTimer = setInterval(() => {
			if (!this.statusWindow || this.statusWindow.isDestroyed()) {
				this.ensureWindows();
				return;
			}
			this.positionStatusWindow();
			this.syncBorderWindows();
			for (const window of [this.statusWindow, ...this.borderWindows]) {
				if (!window || window.isDestroyed()) continue;
				try {
					window.setAlwaysOnTop(true, "screen-saver");
					window.showInactive();
					window.moveTop();
				} catch {}
			}
		}, 2e3);
	}
	stopKeepVisible() {
		if (this.keepVisibleTimer) {
			clearInterval(this.keepVisibleTimer);
			this.keepVisibleTimer = null;
		}
	}
	/**
	* 合成光标跟随系统指针。
	*
	* helper 用 SendInput 移动的是真实系统光标，原生箭头会露在自定义图标
	* 底下。这里每 40ms 读一次指针位置，把镜像后的原色图标画在同一处并
	* 略微放大，盖住原生箭头，让「看到的图标」和「实际点击位置」一致。
	* screen API 返回 DIP，与覆盖窗 bounds 是同一坐标系。
	*/
	startCursorTracking() {
		if (this.cursorTimer) return;
		const tick = () => {
			const point = screen.getCursorScreenPoint();
			const display = screen.getDisplayNearestPoint(point);
			for (const window of this.borderWindows) {
				if (!window || window.isDestroyed()) continue;
				const bounds = window.getBounds();
				const localX = Math.round(point.x - bounds.x);
				const localY = Math.round(point.y - bounds.y);
				const visible = Math.abs(bounds.x - display.bounds.x) < 2 && Math.abs(bounds.y - display.bounds.y) < 2;
				window.webContents.executeJavaScript(`window.__setCursor && window.__setCursor(${JSON.stringify({
					x: localX,
					y: localY,
					visible
				})})`).catch(() => {});
			}
		};
		tick();
		this.cursorTimer = setInterval(tick, 40);
	}
	stopCursorTracking() {
		if (this.cursorTimer) {
			clearInterval(this.cursorTimer);
			this.cursorTimer = null;
		}
	}
	positionStatusWindow() {
		if (!this.statusWindow || this.statusWindow.isDestroyed()) return;
		const workArea = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
		const bounds = {
			x: Math.round(workArea.x + (workArea.width - STATUS_WIDTH) / 2),
			y: workArea.y + 16,
			width: STATUS_WIDTH,
			height: STATUS_HEIGHT
		};
		const current = this.statusWindow.getBounds();
		if (current.x !== bounds.x || current.y !== bounds.y) this.statusWindow.setBounds(bounds, false);
	}
};
//#endregion
//#region electron/main/desktop-control/service.ts
var STOP_SHORTCUT = "Control+Alt+Shift+Esc";
var DEFAULT_DURATION_MINUTES = 5;
var MAX_DURATION_MINUTES = 60;
function clampDuration(value) {
	const number = Math.trunc(Number(value) || DEFAULT_DURATION_MINUTES);
	return Math.min(MAX_DURATION_MINUTES, Math.max(1, number));
}
function resolveHelperPath() {
	if (app.isPackaged) return path.join(process.resourcesPath, "desktop-control", "DesktopHelper.exe");
	const root = process.env.APP_ROOT || process.cwd();
	return path.join(root, "electron", "main", "desktop-control", "helper", "bin", "DesktopHelper.exe");
}
function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
function truncateText(value, limit = 42) {
	const chars = Array.from(value);
	return chars.length > limit ? `${chars.slice(0, limit).join("")}…` : value;
}
/**
* 顶部状态条要显示的「这一步要做什么」。
*
* 优先用模型在工具参数里填的 intent；没填时按动作和参数生成一句中文，
* 保证即使模型忽略了这个字段，用户也能看懂当前在做什么。
*/
function describeStep(params) {
	const intent = typeof params.intent === "string" ? params.intent.trim() : "";
	if (intent) return truncateText(intent, 90);
	const action = String(params.action ?? "").trim().toLowerCase();
	const text = typeof params.text === "string" ? params.text.trim() : "";
	const element = String(params.element_id ?? "").trim();
	const app = String(params.app ?? "").trim();
	const keys = Array.isArray(params.keys) ? params.keys.map((key) => String(key)).filter(Boolean) : [];
	const direction = String(params.direction ?? "").trim();
	const directionLabel = {
		up: "向上",
		down: "向下",
		left: "向左",
		right: "向右"
	};
	switch (action) {
		case "click": return element ? `点击「${element}」` : "点击屏幕上的目标位置";
		case "double_click": return element ? `双击「${element}」` : "双击屏幕上的目标位置";
		case "right_click": return element ? `右键点击「${element}」` : "右键点击目标位置";
		case "type": return text ? `输入「${truncateText(text)}」` : "输入文字";
		case "set_value": return text ? `填写「${truncateText(text)}」` : "填写输入框";
		case "key": return keys.length ? `按下 ${keys.join(" + ")}` : "按下按键";
		case "scroll": return `${directionLabel[direction] ?? ""}滚动页面`.trim();
		case "drag": return "拖拽元素到目标位置";
		case "focus":
		case "activate":
		case "bring_to_front": return app ? `切换到「${app}」` : "切换到目标窗口";
		case "launch": return app ? `打开应用「${app}」` : "打开应用";
		case "open_path": {
			const filePath = String(params.path ?? "").trim();
			return filePath ? `打开文件「${truncateText(filePath.split(/[\\/]/).pop() ?? filePath)}」` : "打开文件";
		}
		default: return action ? `执行 ${action}` : "执行下一步操作";
	}
}
/**
* 桌面控制会话：
* - 首次 start 弹原生确认（不会静默操作电脑）
* - 会话期间显示「0i0 正在操作电脑」、红框、光标环
* - 所有 helper 请求串行经过这里，失败会回传结构化错误
*/
var DesktopControlService = class {
	helper = null;
	session = null;
	expiryTimer = null;
	hotkeyRegistered = false;
	stopping = false;
	overlay = new DesktopControlOverlay();
	async start(options = {}) {
		if (this.session) {
			const goal = options.note?.trim() || this.session.goal;
			if (goal) this.session.goal = goal;
			this.overlay.show({
				app: this.session.app,
				title: this.session.title,
				goal,
				stepNo: this.stepNoLabel(),
				step: this.session.paused ? "桌面控制已暂停" : goal ? `继续：${truncateText(goal, 60)}` : "继续操作电脑",
				text: this.session.paused ? "桌面控制已暂停" : "继续操作电脑",
				paused: this.session.paused
			});
			this.registerStopHotkey();
			return {
				ok: true,
				data: this.statusData()
			};
		}
		const durationMinutes = clampDuration(options.duration_minutes);
		const helperPath = resolveHelperPath();
		if (!existsSync(helperPath)) return {
			ok: false,
			error: `桌面 helper 不存在：${helperPath}。请在 electron/main/desktop-control/helper 目录运行 build.ps1。`
		};
		const helper = new HelperClient(helperPath, (reason) => {
			if (this.session && !this.stopping) {
				this.overlay.update({ text: `helper 已退出：${reason}` });
				this.stop("helper-exited");
			}
		}, (method, params) => {
			if (method !== "click.event") return;
			const x = Number(params.x);
			const y = Number(params.y);
			if (!Number.isFinite(x) || !Number.isFinite(y)) return;
			const kind = params.button === "right" ? "right" : "left";
			this.overlay.pulseClick(x, y, kind, true);
		});
		try {
			await helper.start();
			await helper.request("ping", {}, 5e3);
		} catch (error) {
			await helper.dispose().catch(() => {});
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
		const now = Date.now();
		const goal = options.note?.trim() || void 0;
		this.helper = helper;
		this.session = {
			id: Math.random().toString(36).slice(2),
			startedAt: now,
			expiresAt: now + durationMinutes * 6e4,
			paused: false,
			goal,
			step: 0
		};
		this.overlay.show({
			goal,
			step: goal ? `准备开始：${truncateText(goal, 60)}` : "等待第一步操作",
			text: "等待第一步操作",
			paused: false
		});
		this.registerStopHotkey();
		this.expiryTimer = setTimeout(() => {
			this.stop("expired");
		}, durationMinutes * 6e4);
		return {
			ok: true,
			data: this.statusData()
		};
	}
	async stop(reason = "manual") {
		if (this.stopping) return {
			ok: true,
			data: { active: false }
		};
		this.stopping = true;
		try {
			if (this.expiryTimer) {
				clearTimeout(this.expiryTimer);
				this.expiryTimer = null;
			}
			this.unregisterStopHotkey();
			this.overlay.hide();
			const helper = this.helper;
			this.helper = null;
			this.session = null;
			if (helper) await helper.dispose().catch(() => {});
			console.log("[desktop-control] stopped", reason);
			return {
				ok: true,
				data: { active: false }
			};
		} finally {
			this.stopping = false;
		}
	}
	/**
	* 只读看一眼当前屏幕。
	*
	* 与 observe 不同，这里不会创建控制会话、不会显示红框或状态条，也不会
	* 更新 action observation。没有现成 helper 时临时启动一个，取完截图立刻
	* 退出；如果已有桌面控制会话，则复用 helper 但保持静默。
	*/
	async peek(options = {}) {
		let temporaryHelper = null;
		try {
			const helperPath = resolveHelperPath();
			if (!existsSync(helperPath)) return {
				ok: false,
				error: `桌面 helper 不存在：${helperPath}。请在 electron/main/desktop-control/helper 目录运行 build.ps1。`
			};
			let helper = this.helper;
			if (!helper?.isRunning()) {
				temporaryHelper = new HelperClient(helperPath);
				await temporaryHelper.start();
				await temporaryHelper.request("ping", {}, 5e3);
				helper = temporaryHelper;
			} else await helper.request("ping", {}, 5e3);
			const includeScreenshot = options.include_screenshot !== false;
			const data = (await helper.request("observe", {
				include_screenshot: includeScreenshot,
				max_elements: 1,
				max_depth: 0
			}, 15e3))?.data;
			return {
				ok: true,
				data: {
					...data && typeof data === "object" ? data : {},
					read_only: true,
					peeked_at: (/* @__PURE__ */ new Date()).toISOString(),
					reason: typeof options.reason === "string" ? options.reason.trim().slice(0, 160) : ""
				}
			};
		} catch (error) {
			return {
				ok: false,
				error: error instanceof Error ? error.message : String(error)
			};
		} finally {
			if (temporaryHelper) await temporaryHelper.dispose().catch(() => void 0);
		}
	}
	async observe(options = {}, quiet = false) {
		try {
			this.ensureSession();
			const startedAt = Date.now();
			const payload = {
				max_elements: 64,
				max_depth: 5,
				...options
			};
			const result = await this.requireHelper().request("observe", payload, 15e3);
			this.applyObservation(result, quiet);
			console.log(`[desktop-perf] observe ${Date.now() - startedAt}ms`);
			return {
				ok: true,
				data: result.data
			};
		} catch (error) {
			return this.failure(error);
		}
	}
	async act(options = {}) {
		try {
			this.ensureSession();
			const actionStartedAt = Date.now();
			if (this.session?.paused) return {
				ok: false,
				error: "PAUSED: 桌面控制已暂停，请先恢复"
			};
			const action = String(options.action ?? "");
			const request = { ...options };
			delete request.intent;
			this.announceStep(options);
			if (action !== "launch" && this.session?.targetHwnd && !request.expected_hwnd) request.expected_hwnd = this.session.targetHwnd;
			const helper = this.requireHelper();
			let result;
			try {
				result = await helper.request("act", request, 3e4);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				if (action === "launch" || !this.session?.targetHwnd || !message.includes("FOREGROUND_CHANGED")) throw error;
				await helper.request("windows.focus", {
					hwnd: this.session.targetHwnd,
					include_screenshot: false
				}, 1e4);
				const observation = await helper.request("observe", {
					include_screenshot: false,
					max_elements: 120
				}, 15e3);
				const observationId = String(observation.data?.observation_id ?? "");
				if (observationId) request.observation_id = observationId;
				result = await helper.request("act", request, 3e4);
			}
			this.applyAct(options, result);
			console.log(`[desktop-perf] act ${Date.now() - actionStartedAt}ms`);
			return {
				ok: true,
				data: result.data
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			this.overlay.update({
				stepNo: this.stepNoLabel(),
				step: `这一步没成功：${truncateText(message, 70)}`,
				paused: this.session?.paused
			});
			return this.failure(error);
		}
	}
	async wait(options = {}) {
		try {
			this.ensureSession();
			const condition = String(options.condition ?? "delay");
			const titleContains = String(options.title_contains ?? "").trim();
			const timeoutSeconds = Math.min(120, Math.max(1, Math.trunc(Number(options.timeout_seconds) || 2)));
			if (condition === "window") {
				const deadline = Date.now() + timeoutSeconds * 1e3;
				let satisfied = false;
				while (Date.now() < deadline) {
					if (((await this.requireHelper().request("windows.list", {}, 5e3))?.data?.windows ?? []).some((item) => String(item.title ?? "").includes(titleContains))) {
						satisfied = true;
						break;
					}
					await sleep(300);
				}
				const observation = await this.observe({
					include_screenshot: true,
					max_elements: 120,
					max_depth: 6
				});
				return {
					ok: true,
					data: {
						condition,
						satisfied,
						observation: observation.data
					}
				};
			}
			await sleep(condition === "idle" ? 500 : timeoutSeconds * 1e3);
			return {
				ok: true,
				data: {
					condition,
					satisfied: true,
					observation: (await this.observe({
						include_screenshot: true,
						max_elements: 120,
						max_depth: 6
					})).data
				}
			};
		} catch (error) {
			return this.failure(error);
		}
	}
	async windows() {
		try {
			this.ensureSession();
			return {
				ok: true,
				data: (await this.requireHelper().request("windows.list", {}, 5e3)).data
			};
		} catch (error) {
			return this.failure(error);
		}
	}
	async focus(options = {}) {
		try {
			this.ensureSession();
			const result = await this.requireHelper().request("windows.focus", options, 8e3);
			if (this.session && result?.data?.hwnd) this.session.targetHwnd = result.data.hwnd;
			this.announceStep({
				...options,
				action: "focus"
			});
			this.overlay.update({
				app: result?.data?.app,
				title: result?.data?.title,
				text: "已切换到目标窗口",
				paused: this.session?.paused
			});
			const observation = await this.observe({
				include_screenshot: options.include_screenshot !== false,
				max_elements: 120,
				max_depth: 6
			}, true);
			return {
				ok: true,
				data: {
					window: result.data,
					observation: observation.data
				}
			};
		} catch (error) {
			return this.failure(error);
		}
	}
	status() {
		return {
			ok: true,
			data: this.session ? this.statusData() : {
				active: false,
				paused: false
			}
		};
	}
	pause() {
		if (!this.session) return {
			ok: false,
			error: "DESKTOP_CONTROL_NOT_ACTIVE"
		};
		this.session.paused = true;
		this.overlay.setPaused(true);
		return {
			ok: true,
			data: this.statusData()
		};
	}
	resume() {
		if (!this.session) return {
			ok: false,
			error: "DESKTOP_CONTROL_NOT_ACTIVE"
		};
		this.session.paused = false;
		this.overlay.setPaused(false);
		return {
			ok: true,
			data: this.statusData()
		};
	}
	dispose() {
		this.overlay.hide();
		if (this.expiryTimer) {
			clearTimeout(this.expiryTimer);
			this.expiryTimer = null;
		}
		this.unregisterStopHotkey();
		const helper = this.helper;
		this.helper = null;
		this.session = null;
		if (helper) helper.dispose().catch(() => {});
	}
	ensureSession() {
		if (!this.session) throw new Error("DESKTOP_CONTROL_NOT_ACTIVE: 先调用 desktop_control_start 获取用户授权");
		if (Date.now() > this.session.expiresAt) throw new Error("DESKTOP_CONTROL_EXPIRED: 本次桌面控制授权已过期");
	}
	requireHelper() {
		if (!this.helper) throw new Error("DESKTOP_HELPER_DOWN: 桌面 helper 未启动");
		return this.helper;
	}
	statusData() {
		const session = this.session;
		if (!session) return {
			active: false,
			paused: false
		};
		return {
			active: true,
			session_id: session.id,
			started_at: session.startedAt,
			expires_at: session.expiresAt,
			paused: session.paused,
			app: session.app,
			title: session.title
		};
	}
	/** quiet=true 时只更新前台窗口信息，不覆盖「这一步要做什么」。 */
	applyObservation(result, quiet = false) {
		const foreground = (result?.data)?.foreground;
		if (!this.session) return;
		if (foreground?.app) this.session.app = foreground.app;
		if (foreground?.title) this.session.title = foreground.title;
		const patch = {
			app: foreground?.app,
			title: foreground?.title,
			paused: this.session.paused
		};
		if (!quiet) {
			patch.step = "正在观察屏幕";
			patch.text = "正在观察屏幕";
			patch.goal = this.session.goal;
			patch.stepNo = this.stepNoLabel();
		}
		this.overlay.update(patch);
	}
	stepNoLabel() {
		return this.session && this.session.step > 0 ? `第 ${this.session.step} 步` : void 0;
	}
	announceStep(params) {
		if (!this.session) return;
		this.session.step += 1;
		this.overlay.update({
			app: this.session.app,
			title: this.session.title,
			goal: this.session.goal,
			stepNo: this.stepNoLabel(),
			step: describeStep(params),
			paused: this.session.paused
		});
	}
	applyAct(params, result) {
		const action = String(params.action ?? "");
		if (action === "launch" && this.session) this.session.targetHwnd = void 0;
		const labels = {
			click: "点击",
			double_click: "双击",
			right_click: "右键点击",
			type: "输入文字",
			key: "按键",
			set_value: "填写内容",
			scroll: "滚动",
			drag: "拖拽",
			focus: "切换窗口",
			launch: "启动应用"
		};
		const observation = result?.data?.observation;
		const target = result?.data?.target;
		const targetParts = [];
		if (action === "launch" && typeof target?.app === "string") targetParts.push(target.app);
		else if (typeof target?.x === "number" && typeof target?.y === "number") targetParts.push(`目标 (${target.x}, ${target.y})`);
		else if (typeof target?.element_id === "string") targetParts.push(`目标 ${target.element_id}`);
		if ((action === "type" || action === "set_value") && typeof params.text === "string") targetParts.push(`${Array.from(params.text).length} 字`);
		if (observation) this.applyObservation({ data: observation }, true);
		this.pulseForAction(action, target);
		this.overlay.update({
			goal: this.session?.goal,
			stepNo: this.stepNoLabel(),
			step: `已完成：${describeStep(params)}`,
			text: [labels[action] ?? "正在操作", ...targetParts].join(" · "),
			app: this.session?.app,
			title: this.session?.title,
			paused: this.session?.paused
		});
	}
	/**
	* 鼠标动作要有可见反馈。
	*
	* 真实指针由 helper 用 SendInput 平滑移动，这里只补点击落点的光环：
	* - click / double_click / right_click：画在 helper 回报的落点
	* - drag：起点和终点各画一次
	* - type / set_value：键盘动作没有落点，画在系统当前光标位置
	*   （helper 会先把光标移到元素中心，所以位置就是正在输入的地方）
	*
	* helper 回报的是物理像素，覆盖层用的是 DIP，必须先换算，
	* 否则在 125%/150% 缩放下光环会画到屏幕外（表现为「点了没反应」）。
	*/
	pulseForAction(action, target) {
		const numberAt = (key) => typeof target?.[key] === "number" && Number.isFinite(target[key]) ? target[key] : null;
		if (action === "click" || action === "double_click" || action === "right_click") {
			const x = numberAt("x");
			const y = numberAt("y");
			if (x !== null && y !== null) {
				this.overlay.pulseClick(x, y, action === "double_click" ? "double" : action === "right_click" ? "right" : "left", true);
				return;
			}
			const point = screen.getCursorScreenPoint();
			this.overlay.pulseClick(point.x, point.y, "left");
			return;
		}
		if (action === "drag") {
			const fromX = numberAt("from_x");
			const fromY = numberAt("from_y");
			const toX = numberAt("to_x");
			const toY = numberAt("to_y");
			if (fromX !== null && fromY !== null) this.overlay.pulseClick(fromX, fromY, "left", true);
			if (toX !== null && toY !== null) this.overlay.pulseClick(toX, toY, "left", true);
			return;
		}
		if (action === "type" || action === "set_value" || action === "scroll") {
			const point = screen.getCursorScreenPoint();
			this.overlay.pulseClick(point.x, point.y, "left");
		}
	}
	failure(error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
	registerStopHotkey() {
		if (this.hotkeyRegistered) return;
		this.hotkeyRegistered = globalShortcut.register(STOP_SHORTCUT, () => {
			this.stop("hotkey");
		});
		if (!this.hotkeyRegistered) console.warn(`[desktop-control] failed to register ${STOP_SHORTCUT}`);
	}
	unregisterStopHotkey() {
		if (!this.hotkeyRegistered) return;
		globalShortcut.unregister(STOP_SHORTCUT);
		this.hotkeyRegistered = false;
	}
};
//#endregion
//#region electron/main/desktop-control/index.ts
var service = null;
function registerDesktopControlHandlers() {
	if (service) return;
	service = new DesktopControlService();
	ipcMain.handle("desktop-control:start", (_event, payload = {}) => service.start(payload));
	ipcMain.handle("desktop-control:stop", () => service.stop("ipc"));
	ipcMain.handle("desktop-control:peek", (_event, payload = {}) => service.peek(payload));
	ipcMain.handle("desktop-control:observe", (_event, payload = {}) => service.observe(payload));
	ipcMain.handle("desktop-control:act", (_event, payload) => service.act(payload));
	ipcMain.handle("desktop-control:wait", (_event, payload = {}) => service.wait(payload));
	ipcMain.handle("desktop-control:windows", () => service.windows());
	ipcMain.handle("desktop-control:focus", (_event, payload = {}) => service.focus(payload));
	ipcMain.handle("desktop-control:status", () => service.status());
	ipcMain.handle("desktop-control:pause", () => service.pause());
	ipcMain.handle("desktop-control:resume", () => service.resume());
}
function disposeDesktopControl() {
	service?.dispose();
	service = null;
}
//#endregion
//#region electron/main/open-path.ts
function logOpen(via, target) {
	try {
		const line = `${(/* @__PURE__ */ new Date()).toISOString()} via=${via} ext=${path.extname(target).toLowerCase()} target=${target}\n`;
		appendFileSync(path.join(app.getPath("userData"), "open-path.log"), line);
	} catch {}
}
var TEXT_EXTENSIONS = /* @__PURE__ */ new Set([
	".txt",
	".md",
	".markdown",
	".log",
	".csv",
	".tsv",
	".json",
	".xml",
	".yaml",
	".yml",
	".ini"
]);
async function openInNotepad(target) {
	return new Promise((resolve, reject) => {
		const child = spawn("notepad.exe", [target], {
			detached: true,
			stdio: "ignore",
			windowsHide: false
		});
		child.once("spawn", () => {
			const pid = child.pid;
			child.unref();
			resolve(pid);
		});
		child.once("error", reject);
	});
}
/**
* shell.openPath can resolve successfully after merely showing Windows'
* "choose an app" dialog. Use Notepad for plain text so the requested file is
* actually visible, then delegate other file types to the system association.
*/
async function openDesktopTarget(target) {
	if (TEXT_EXTENSIONS.has(path.extname(target).toLowerCase())) {
		logOpen("notepad", target);
		return {
			path: target,
			opened_with: "notepad.exe",
			pid: await openInNotepad(target)
		};
	}
	logOpen("shell.openPath", target);
	const error = await shell.openPath(target);
	if (error) throw new Error(error);
	return {
		path: target,
		opened_with: "system-default"
	};
}
//#endregion
//#region electron/main/index.ts
createRequire(import.meta.url);
var __dirname$1 = path.dirname(fileURLToPath(import.meta.url));
/** 读回给模型的图片上限：再大就超过多模态请求的可用体积。 */
var MAX_INLINE_IMAGE_BYTES = 12 * 1024 * 1024;
var DESKTOP_IMAGE_MIME_BY_EXTENSION = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".bmp": "image/bmp",
	".avif": "image/avif"
};
/**
* 图片类文件返回 MIME，其余返回空串。
*
* desktop_read_file 以前只走文本/PDF 解析，读图片会直接抛「不支持的类型」；
* 模型自己生成的图就存在 images/YYYYMMDD/，必须先识别成图片再读二进制。
*/
function desktopImageMime(filePath) {
	return DESKTOP_IMAGE_MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] ?? "";
}
/**
* 数据目录统一用项目名 0i0。
*
* 之前为了不丢老数据，写死成脚手架名 electron-vite-react。
* 现在改成 0i0，首次启动时把老目录整体搬过来：能改名就改名（快、原子），
* 改不了再复制。登录态、对话、本机加密的 Key 都在里面，不能丢。
*/
var APP_DATA_DIR = "0i0";
var LEGACY_DATA_DIRS = ["electron-vite-react", "0i0 Studio"];
function resolveUserDataDir() {
	const appData = app.getPath("appData");
	const target = path.join(appData, APP_DATA_DIR);
	try {
		if (!fsSync.existsSync(target)) for (const legacy of LEGACY_DATA_DIRS) {
			const from = path.join(appData, legacy);
			if (!fsSync.existsSync(from)) continue;
			try {
				fsSync.renameSync(from, target);
			} catch {
				fsSync.cpSync(from, target, { recursive: true });
			}
			break;
		}
	} catch {}
	return target;
}
app.setPath("userData", resolveUserDataDir());
var APP_DISPLAY_NAME = "0i0 Studio";
var APP_USER_MODEL_ID = "com.0i0.studio";
app.setName(APP_DISPLAY_NAME);
process.env.APP_ROOT = path.join(__dirname$1, "../..");
var MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
var RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");
var VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
if (process.platform === "win32" && os.release().startsWith("6.1")) app.disableHardwareAcceleration();
var isDevelopmentInstance = Boolean(process.env.VITE_DEV_SERVER_URL);
if (process.platform === "win32") app.setAppUserModelId(APP_USER_MODEL_ID);
if (!isDevelopmentInstance && !app.requestSingleInstanceLock()) {
	app.quit();
	process.exit(0);
}
var win = null;
var tray = null;
var isQuitting = false;
var quitUpdateHandled = false;
var unreadNotificationCount = 0;
var preload = path.join(__dirname$1, "../preload/index.mjs");
/**
* 运行时诊断日志：写到 userData 下，白屏/重载后还能看到发生了什么。
* 只在出问题时增长，正常使用不会写。
*/
function appendDiag(line) {
	try {
		const file = path.join(app.getPath("userData"), "runtime-diagnostics.log");
		fs.appendFile(file, `${(/* @__PURE__ */ new Date()).toISOString()} ${line}\n`, "utf8");
	} catch {}
}
var indexHtml = path.join(RENDERER_DIST, "index.html");
configureTrustedIpc({
	devServerUrl: VITE_DEV_SERVER_URL,
	rendererIndexHtml: indexHtml,
	onDenied: (channel, message) => appendDiag(`ipc-denied ${channel} ${message}`)
});
function applicationAssetPath(fileName) {
	return VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "build", fileName) : path.join(process.resourcesPath, fileName);
}
function applicationIconPath() {
	return applicationAssetPath("icon.png");
}
function applicationExecutableIconPath() {
	return applicationAssetPath("icon.ico");
}
function applicationWindowIcon() {
	return loadWindowIcon();
}
function rebuildTrayMenu() {
	if (!tray) return;
	const unreadLabel = unreadNotificationCount > 0 ? `消息通知（${unreadNotificationCount} 条未读）` : "消息通知";
	tray.setToolTip(unreadNotificationCount > 0 ? `0i0 · ${unreadNotificationCount} 条未读消息` : "0i0");
	tray.setContextMenu(Menu.buildFromTemplate([
		{
			label: "打开 0i0",
			click: () => void showMainWindow()
		},
		{
			label: unreadLabel,
			click: () => {
				showMainWindow().then(() => {
					win?.webContents.send("notification:clicked", {
						title: "消息通知",
						body: "",
						route: "/notifications"
					});
				});
			}
		},
		{ type: "separator" },
		{
			label: "退出 0i0",
			click: () => {
				isQuitting = true;
				app.quit();
			}
		}
	]));
}
function updateUnreadNotificationCount(count) {
	unreadNotificationCount = count;
	rebuildTrayMenu();
	if (process.platform === "darwin") app.setBadgeCount(count);
}
function createTray() {
	if (tray) return;
	tray = new Tray(nativeImage.createFromPath(applicationIconPath()).resize({
		width: 16,
		height: 16
	}));
	tray.on("click", () => void showMainWindow());
	tray.on("double-click", () => void showMainWindow());
	rebuildTrayMenu();
}
async function showMainWindow() {
	if (!win || win.isDestroyed()) await createWindow();
	if (!win) return;
	if (win.isMinimized()) win.restore();
	win.show();
	win.focus();
}
async function createWindow() {
	win = new BrowserWindow({
		title: APP_DISPLAY_NAME,
		icon: applicationWindowIcon(),
		titleBarStyle: "hidden",
		backgroundColor: nativeTheme.shouldUseDarkColors ? "#111111" : "#ffffff",
		show: false,
		width: 1280,
		height: 800,
		center: true,
		minWidth: 420,
		minHeight: 700,
		webPreferences: {
			preload,
			webviewTag: true,
			autoplayPolicy: "no-user-gesture-required",
			backgroundThrottling: false
		}
	});
	if (process.platform === "darwin" && app.dock) {
		const dockIcon = loadWindowIcon();
		if (dockIcon && !dockIcon.isEmpty()) app.dock.setIcon(dockIcon);
	}
	if (process.platform === "win32") {
		const taskbarIcon = applicationWindowIcon();
		if (taskbarIcon && !taskbarIcon.isEmpty()) win.setIcon(taskbarIcon);
		win.setAppDetails({
			appId: APP_USER_MODEL_ID,
			appIconPath: applicationExecutableIconPath(),
			appIconIndex: 0,
			relaunchCommand: process.execPath,
			relaunchDisplayName: APP_DISPLAY_NAME
		});
	}
	registerTrustedAppWindow(win, "main");
	win.on("page-title-updated", (event) => {
		event.preventDefault();
		win?.setTitle(APP_DISPLAY_NAME);
	});
	win.on("close", (event) => {
		if (isQuitting) return;
		event.preventDefault();
		win?.hide();
	});
	let lastFrameState = null;
	const pushWindowFrameState = (animate = true) => {
		if (!win || win.isDestroyed()) return;
		const next = win.isMaximized() || win.isFullScreen();
		lastFrameState = next;
		win.webContents.send("window:maximized", next, animate);
	};
	win.on("maximize", () => pushWindowFrameState());
	win.on("unmaximize", () => pushWindowFrameState());
	win.on("enter-full-screen", () => pushWindowFrameState());
	win.on("leave-full-screen", () => pushWindowFrameState());
	let frameCheckTimer = null;
	win.on("resize", () => {
		if (frameCheckTimer) return;
		frameCheckTimer = setTimeout(() => {
			frameCheckTimer = null;
			if (!win || win.isDestroyed()) return;
			const next = win.isMaximized() || win.isFullScreen();
			if (next === lastFrameState) return;
			appendDiag(`frame-state resync via resize maximized=${next}`);
			pushWindowFrameState(false);
		}, 60);
	});
	if (process.platform === "win32") {
		const WM_NCLBUTTONUP = 162;
		const WM_NCLBUTTONDBLCLK = 164;
		let dblclickHandledAt = 0;
		const isCaptionHit = (wParam) => {
			try {
				if (!wParam || wParam.length < 4) return true;
				const code = wParam.readInt32LE(0);
				if (!Number.isInteger(code) || code < 0 || code > 20) return true;
				return code === 2;
			} catch {
				return true;
			}
		};
		const toggleAfterSystemCheck = (wasMaximized, reason) => {
			setTimeout(() => {
				if (!win || win.isDestroyed()) return;
				if (win.isMaximized() !== wasMaximized) return;
				appendDiag(`titlebar-dblclick ${reason} toggle from=${wasMaximized}`);
				if (wasMaximized) win.unmaximize();
				else win.maximize();
			}, 160);
		};
		win.hookWindowMessage(WM_NCLBUTTONDBLCLK, (wParam) => {
			if (!win || win.isDestroyed()) return;
			if (!isCaptionHit(wParam)) return;
			dblclickHandledAt = Date.now();
			appendDiag(`titlebar-dblclk received maximized=${win.isMaximized()}`);
			toggleAfterSystemCheck(win.isMaximized(), "dblclk");
		});
		let lastCaptionUpAt = 0;
		win.hookWindowMessage(WM_NCLBUTTONUP, (wParam) => {
			if (!win || win.isDestroyed()) return;
			if (!isCaptionHit(wParam)) return;
			const now = Date.now();
			const isSecondUp = now - lastCaptionUpAt < 600;
			lastCaptionUpAt = now;
			if (!isSecondUp) return;
			if (now - dblclickHandledAt < 800) return;
			dblclickHandledAt = now;
			appendDiag("titlebar-dblclk inferred from caption up pair");
			toggleAfterSystemCheck(win.isMaximized(), "down-pair");
		});
	}
	win.on("closed", () => {
		win = null;
	});
	const trustedMediaOrigins = /* @__PURE__ */ new Set();
	const rememberTrustedOrigin = (url) => {
		try {
			const parsed = new URL(url);
			if (parsed.protocol === "file:") {
				trustedMediaOrigins.add("file://");
				return;
			}
			trustedMediaOrigins.add(parsed.origin);
		} catch {}
	};
	if (VITE_DEV_SERVER_URL) rememberTrustedOrigin(VITE_DEV_SERVER_URL);
	rememberTrustedOrigin("file://");
	/**
	* 是否是「本项目自己的窗口」。
	*
	* 不用 URL 白名单做唯一依据：打包后是 file:// 加载 dist/index.html，
	* 所有本地页面共享同一个 file:// 源，光看 origin 分不出是不是我们的页面。
	* 改用「加载的是我们打包的 index.html 路径」这个硬条件，再叠加开发态的
	* dev server origin，两侧都能准确判断，又不会顺带放行别的本地文件。
	*/
	const distIndexPath = VITE_DEV_SERVER_URL ? "" : pathToFileURL(indexHtml).href;
	const isTrustedMediaSource = (contents) => {
		if (!contents) return false;
		if (contents === win?.webContents) return true;
		if (isVoiceCallWebContents(contents)) return true;
		const url = contents.getURL();
		if (!url) return false;
		if (url.startsWith("file://")) return distIndexPath !== "" && url.startsWith(distIndexPath);
		try {
			return trustedMediaOrigins.has(new URL(url).origin);
		} catch {
			return false;
		}
	};
	session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
		if (permission !== "media") return false;
		if (isTrustedMediaSource(webContents)) return true;
		return Boolean(requestingOrigin && requestingOrigin !== "file://" && trustedMediaOrigins.has(requestingOrigin));
	});
	session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
		const allowed = permission === "media" && isTrustedMediaSource(webContents);
		if (permission === "media") console.info("[permission] media request allowed=" + allowed + " url=" + (webContents?.getURL() ?? "(null)"));
		callback(allowed);
	});
	if (VITE_DEV_SERVER_URL) win.loadURL(VITE_DEV_SERVER_URL);
	else win.loadFile(indexHtml);
	let revealed = false;
	const revealWindow = () => {
		if (revealed || !win || win.isDestroyed()) return;
		revealed = true;
		win.show();
	};
	win.once("ready-to-show", revealWindow);
	setTimeout(revealWindow, 4e3);
	win.webContents.on("did-finish-load", () => {
		win?.webContents.send("main-process-message", (/* @__PURE__ */ new Date()).toLocaleString());
		pushWindowFrameState();
	});
	appendDiag("app-ready web-tools=hidden-window-v2");
	win.webContents.on("render-process-gone", (_event, details) => {
		console.error("[main] 渲染进程崩溃: reason=" + details.reason + " exitCode=" + details.exitCode);
		appendDiag(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`);
	});
	win.webContents.on("unresponsive", () => {
		console.error("[main] 渲染进程无响应");
		appendDiag("renderer-unresponsive");
	});
	win.webContents.on("did-fail-load", (_event, code, description, url) => {
		appendDiag(`did-fail-load code=${code} ${description} ${url}`);
	});
	win.webContents.on("did-finish-load", () => {
		appendDiag("did-finish-load");
	});
	win.webContents.on("before-input-event", (event, input) => {
		const key = String(input.key || "");
		if ((input.control || input.meta) && key.toLowerCase() === "r" || key === "F5") {
			event.preventDefault();
			return;
		}
		if (key === "F12" || (input.control || input.meta) && input.shift && key.toLowerCase() === "i") {
			event.preventDefault();
			if (!app.isPackaged) win?.webContents.toggleDevTools();
		}
	});
	const guardNavigation = (event, url) => {
		if (isTrustedRendererUrl(url)) return;
		event.preventDefault();
		appendDiag(`navigation-blocked url=${url}`);
	};
	win.webContents.on("will-navigate", guardNavigation);
	win.webContents.on("will-redirect", guardNavigation);
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (url.startsWith("https://accounts.google.com/")) return {
			action: "allow",
			overrideBrowserWindowOptions: {
				parent: win ?? void 0,
				width: 500,
				height: 650,
				autoHideMenuBar: true
			}
		};
		if (isAlipayCheckoutUrl(url)) {
			openInAppPayment(url);
			return { action: "deny" };
		}
		if (url.startsWith("https:")) shell.openExternal(url);
		return { action: "deny" };
	});
	update(win, assertTrustedIpcSender);
}
app.whenReady().then(async () => {
	if (process.platform === "darwin" && app.dock) {
		const dockIcon = loadWindowIcon();
		if (dockIcon && !dockIcon.isEmpty()) app.dock.setIcon(dockIcon);
	}
	registerWechatGatewayHandlers();
	registerMemoryNoteHandlers();
	registerModelKeyHandlers();
	registerAuthTokenHandlers();
	registerModelProviderHandlers();
	registerSettingsStorageHandlers();
	registerPaymentWindowHandlers();
	registerWechatLoginWindowHandlers();
	registerSettingsWindowHandlers();
	registerUserProfileSyncHandlers();
	registerReferencePickerWindowHandlers();
	registerVoiceCallWindowHandlers();
	registerVoiceRealtimeHandlers();
	registerMessageCacheHandlers();
	registerNotificationHandlers({
		getWindow: () => win,
		showWindow: () => void showMainWindow(),
		iconPath: applicationIconPath(),
		onUnreadCountChange: updateUnreadNotificationCount
	});
	await Promise.all([fs.mkdir(localSoulRoot(), { recursive: true }).catch(() => {}), fs.mkdir(localSkillBaseRoot(), { recursive: true }).catch(() => {})]);
	try {
		const migrated = await migrateSouls(localSoulRoot());
		if (migrated > 0) console.log(`[soul] migrated ${migrated} plaintext soul file(s) to encrypted storage`);
	} catch (error) {
		console.warn("[soul] migration failed", error);
	}
	if (await installPendingUpdateOnBoot()) return;
	createTray();
	registerDesktopControlHandlers();
	await createWindow();
});
app.on("child-process-gone", (_event, details) => {
	appendDiag(`child-process-gone type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`);
});
var sidebarDownloadLoggerReady = false;
function ensureSidebarDownloadLogger() {
	if (sidebarDownloadLoggerReady) return;
	sidebarDownloadLoggerReady = true;
	try {
		session.fromPartition("persist:browser-sidebar").on("will-download", (_e, item) => {
			appendDiag(`webview will-download url=${item.getURL()} file=${item.getFilename()}`);
		});
	} catch {}
}
app.on("web-contents-created", (_event, contents) => {
	if (contents.getType() !== "webview") return;
	ensureSidebarDownloadLogger();
	contents.setWindowOpenHandler(({ url }) => {
		appendDiag(`webview window-open url=${url}`);
		if (/^https?:\/\//i.test(url) && win && !win.isDestroyed()) win.webContents.send("browser:open-tab", url);
		return { action: "deny" };
	});
	contents.on("will-navigate", (event, url) => {
		appendDiag(`webview will-navigate url=${url}`);
		if (!/^https?:\/\//i.test(url)) event.preventDefault();
	});
	contents.on("will-redirect", (_event, url) => {
		appendDiag(`webview will-redirect url=${url}`);
	});
	contents.on("did-start-navigation", (_event, url, _isInPlace, isMainFrame) => {
		if (isMainFrame) appendDiag(`webview did-start-navigation url=${url}`);
	});
});
app.on("window-all-closed", () => {
	win = null;
});
app.on("second-instance", () => {
	showMainWindow();
});
app.on("activate", () => {
	showMainWindow();
});
app.on("before-quit", (event) => {
	for (const registry of skillRegistries.values()) registry.stop();
	skillRegistries.clear();
	skillRegistryStarting.clear();
	isQuitting = true;
	disposeDesktopControl();
	disposeVoiceRealtime();
	disposeSettingsWindow();
	disposeReferencePickerWindow();
	if (quitUpdateHandled) return;
	quitUpdateHandled = true;
	event.preventDefault();
	installPendingUpdateOnQuit().finally(() => app.quit());
});
ipcMain.handle("window:control", (event, action) => {
	const target = BrowserWindow.fromWebContents(event.sender);
	if (!target) return false;
	if (action === "minimize") {
		target.minimize();
		return true;
	}
	if (action === "restore") {
		if (target.isMaximized()) target.unmaximize();
		else if (target.isMinimized()) target.restore();
		else if (target.isFullScreen()) target.setFullScreen(false);
		return true;
	}
	if (action === "maximize") {
		if (target.isMaximized()) target.unmaximize();
		else target.maximize();
		return true;
	}
	if (action === "close") {
		target.close();
		return true;
	}
	return false;
});
/**
* 真正退出应用：关闭确认弹窗的「直接退出」用。
* close 事件里 isQuitting 为 false 时会拦截到托盘，所以退出必须先置位。
*/
ipcMain.handle("app:quit", () => {
	isQuitting = true;
	app.quit();
	return true;
});
/** 「关于」页展示的应用版本：开发态读项目 package.json，安装包读打包时写入的 version */
ipcMain.handle("app:get-version", () => app.getVersion());
/**
* 复制图片到系统剪贴板（对话内右键「复制图片」调用）。
*
* http(s) 图片只传地址，由主进程用 net.fetch 下载：打包后页面跑在 file:// 下，
* 渲染层直接 fetch 远端附件会被 CORS 拦截（Failed to fetch），图片本身能
* 显示（<img> 不受 CORS 限制）但拿不到字节。file:// 本地图同理走主进程
* 读文件。data:/blob: 没有跨域问题，渲染层 fetch 成 ArrayBuffer 后再
* 传进来（旧调用方式同样兼容）。
*/
/**
* nativeImage 只解 PNG/JPEG 等少数格式，WebP/AVIF 会解出空图（对话里
* 生成图和素材图大量是 WebP，复制时报「图片数据无效」就是这个原因）。
* 兜底用隐藏窗口的 Chromium 解码：img.decode 后画到 canvas 转 PNG
* dataURL，再交给 nativeImage 写剪贴板。不引入图片库依赖，解码能力
* 与页面里 <img> 能显示的格式一致。动图只取首帧，剪贴板本来也是静态图。
*/
function sniffImageMime(buffer) {
	if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
	if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") {
		const brand = buffer.toString("ascii", 8, 12);
		if (brand === "avif" || brand === "avis") return "image/avif";
		if (brand === "heic" || brand === "heix" || brand === "hevc" || brand === "mif1") return "image/heic";
	}
	if (buffer.length >= 8 && buffer[0] === 137 && buffer[1] === 80) return "image/png";
	if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216) return "image/jpeg";
	if (buffer.length >= 6 && buffer.toString("ascii", 0, 3) === "GIF") return "image/gif";
	if (buffer.length >= 2 && buffer.toString("ascii", 0, 2) === "BM") return "image/bmp";
	const head = buffer.toString("utf8", 0, Math.min(buffer.length, 512)).trimStart();
	if (head.startsWith("<svg") || head.startsWith("<?xml") && head.includes("<svg")) return "image/svg+xml";
	return "application/octet-stream";
}
async function decodeImageWithChromium(buffer) {
	const dataUrl = `data:${sniffImageMime(buffer)};base64,${buffer.toString("base64")}`;
	const decodeWindow = new BrowserWindow({
		show: false,
		width: 1,
		height: 1,
		webPreferences: {
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false
		}
	});
	try {
		await decodeWindow.loadURL("about:blank");
		const pngDataUrl = await Promise.race([decodeWindow.webContents.executeJavaScript(`(async () => {
          const img = new Image()
          img.src = ${JSON.stringify(dataUrl)}
          await img.decode()
          const width = img.naturalWidth
          const height = img.naturalHeight
          if (!width || !height) return null
          const maxSide = 8192
          const scale = Math.min(1, maxSide / Math.max(width, height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(width * scale))
          canvas.height = Math.max(1, Math.round(height * scale))
          const ctx = canvas.getContext('2d')
          if (!ctx) return null
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          return canvas.toDataURL('image/png')
        })()`, true), new Promise((resolve) => setTimeout(() => resolve(null), 15e3))]);
		if (typeof pngDataUrl !== "string" || !pngDataUrl.startsWith("data:image/png")) return null;
		const image = nativeImage.createFromDataURL(pngDataUrl);
		return image.isEmpty() ? null : image;
	} catch {
		return null;
	} finally {
		if (!decodeWindow.isDestroyed()) decodeWindow.destroy();
	}
}
ipcMain.handle("clipboard:write-image", async (_event, payload) => {
	try {
		let buffer;
		if (typeof payload === "string") {
			const url = payload.trim();
			if (/^file:\/\//i.test(url)) buffer = await fs.readFile(fileURLToPath(url));
			else if (/^https?:\/\//i.test(url)) {
				const response = await net.fetch(url);
				if (!response.ok) return {
					ok: false,
					error: `图片下载失败（HTTP ${response.status}）`
				};
				buffer = Buffer.from(await response.arrayBuffer());
			} else return {
				ok: false,
				error: "图片地址无效"
			};
		} else if (payload instanceof ArrayBuffer || ArrayBuffer.isView(payload)) buffer = Buffer.from(payload);
		else return {
			ok: false,
			error: "图片数据无效"
		};
		if (buffer.length === 0) return {
			ok: false,
			error: "图片数据无效"
		};
		if (buffer.length > 32 * 1024 * 1024) return {
			ok: false,
			error: "图片过大，无法复制"
		};
		let image = nativeImage.createFromBuffer(buffer);
		if (image.isEmpty()) {
			const decoded = await decodeImageWithChromium(buffer);
			if (!decoded) return {
				ok: false,
				error: "图片数据无效"
			};
			image = decoded;
		}
		clipboard.writeImage(image);
		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
/**
* 当前进程是否以管理员身份运行。
* Windows 下用 .NET 的 WindowsPrincipal 判断，比 net session 更可靠。
*/
async function isProcessElevated() {
	if (process.platform !== "win32") return false;
	try {
		const output = await new Promise((resolve, reject) => {
			execFile("powershell.exe", [
				"-NoProfile",
				"-NonInteractive",
				"-ExecutionPolicy",
				"Bypass",
				"-Command",
				"([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)"
			], {
				windowsHide: true,
				timeout: 8e3,
				encoding: "utf8"
			}, (error, stdout) => {
				if (error) reject(error);
				else resolve(String(stdout ?? ""));
			});
		});
		return /true/i.test(output);
	} catch {
		return false;
	}
}
/** 查询管理员模式状态（设置页「系统权限」用） */
ipcMain.handle("admin:status", async () => ({
	ok: true,
	supported: process.platform === "win32",
	packaged: app.isPackaged,
	elevated: await isProcessElevated()
}));
/**
* 请求管理员权限并重启：设置页的「开启管理员模式」按钮调用。
*
* 先释放单实例锁，再通过 UAC 启动一个管理员的自己，成功后退出当前进程；
* 用户在 UAC 里点「否」时重新拿回锁并返回错误，不影响正在运行的窗口。
*/
ipcMain.handle("admin:elevate", async (event) => {
	const denied = denyUntrustedSender(event, "admin:elevate");
	if (denied) return denied;
	if (process.platform !== "win32") return {
		ok: false,
		error: "管理员模式仅支持 Windows"
	};
	if (await isProcessElevated()) return {
		ok: true,
		elevated: true,
		already: true
	};
	const quote = (value) => `'${value.replace(/'/g, "''")}'`;
	const args = process.argv.slice(1);
	const argumentPart = args.length ? ` -ArgumentList @(${args.map(quote).join(",")})` : "";
	const script = `Start-Process -FilePath ${quote(process.execPath)}${argumentPart} -Verb RunAs`;
	app.releaseSingleInstanceLock();
	try {
		await new Promise((resolve, reject) => {
			execFile("powershell.exe", [
				"-NoProfile",
				"-ExecutionPolicy",
				"Bypass",
				"-Command",
				script
			], {
				windowsHide: true,
				timeout: 12e4,
				encoding: "utf8"
			}, (error, _stdout, stderr) => {
				if (error) {
					const detail = String(stderr ?? "").trim() || error.message;
					reject(new Error(detail));
				} else resolve();
			});
		});
	} catch (error) {
		app.requestSingleInstanceLock();
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			error: /cancel|取消|1223/i.test(message) ? "已取消管理员授权" : `开启管理员模式失败：${message}`
		};
	}
	setTimeout(() => app.quit(), 500);
	return {
		ok: true,
		started: true
	};
});
ipcMain.handle("cache:clear", async () => {
	try {
		await session.defaultSession.clearCache();
		await session.defaultSession.clearStorageData({ storages: [
			"cachestorage",
			"shadercache",
			"serviceworkers"
		] });
		return { cleared: true };
	} catch (error) {
		return {
			cleared: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("image:download", async (event, payload = {}) => {
	const url = String(payload.url ?? "").trim();
	if (!/^https?:\/\//i.test(url)) return {
		ok: false,
		error: "图片地址无效"
	};
	try {
		const parsed = new URL(url);
		const extension = path.extname(parsed.pathname).slice(1).toLowerCase();
		const suffix = [
			"jpg",
			"jpeg",
			"png",
			"webp",
			"gif",
			"bmp"
		].includes(extension) ? extension : "jpg";
		const filename = (path.basename(parsed.pathname) || `generated-image-${Date.now()}.${suffix}`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
		const options = {
			defaultPath: path.join(app.getPath("downloads"), filename),
			filters: [{
				name: "图片",
				extensions: [
					"jpg",
					"jpeg",
					"png",
					"webp",
					"gif",
					"bmp"
				]
			}]
		};
		const owner = BrowserWindow.fromWebContents(event.sender);
		const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
		if (result.canceled || !result.filePath) return {
			ok: false,
			canceled: true
		};
		const response = await net.fetch(url);
		if (!response.ok) return {
			ok: false,
			error: `下载失败（HTTP ${response.status}）`
		};
		await fs.writeFile(result.filePath, Buffer.from(await response.arrayBuffer()));
		return {
			ok: true,
			path: result.filePath
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("image:read-data-url", async (_event, payload = {}) => {
	const url = String(payload.url ?? "").trim();
	if (!/^https?:\/\//i.test(url)) return {
		ok: false,
		error: "图片地址无效"
	};
	try {
		const response = await net.fetch(url);
		if (!response.ok) return {
			ok: false,
			error: `图片加载失败（HTTP ${response.status}）`
		};
		const contentType = (response.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
		if (!contentType.startsWith("image/")) return {
			ok: false,
			error: "素材不是图片"
		};
		return {
			ok: true,
			dataUrl: `data:${contentType};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("window:view", (event, action) => {
	const contents = event.sender;
	if (action === "reload") contents.reload();
	else if (action === "forceReload") contents.reloadIgnoringCache();
	else if (action === "toggleDevTools") {
		if (app.isPackaged) return false;
		contents.toggleDevTools();
	} else if (action === "zoomIn") contents.setZoomLevel(contents.getZoomLevel() + .5);
	else if (action === "zoomOut") contents.setZoomLevel(contents.getZoomLevel() - .5);
	else if (action === "zoomReset") contents.setZoomLevel(0);
	else if (action === "toggleFullScreen") {
		const target = BrowserWindow.fromWebContents(contents);
		target?.setFullScreen(!target.isFullScreen());
	} else return false;
	return true;
});
var lastOpenedDesktopFile = null;
async function rememberActiveDesktopFile(target) {
	try {
		if ((await fs.stat(target)).isFile()) lastOpenedDesktopFile = {
			path: target,
			openedAt: Date.now()
		};
	} catch {}
}
/** 打开文件时优先选择的扩展名：同一批候选里优先打开这些常见文档。 */
var OPENABLE_FILE_EXTENSIONS = [
	".docx",
	".doc",
	".pdf",
	".xlsx",
	".xls",
	".pptx",
	".ppt",
	".md",
	".txt",
	".rtf",
	".csv",
	".json",
	".png",
	".jpg",
	".jpeg",
	".gif",
	".webp",
	".mp4",
	".mp3"
];
function normalizeOpenableName(name) {
	return name.replace(/\.[a-zA-Z0-9]{1,6}$/, "").toLowerCase().replace(/\s+/g, "");
}
/**
* 允许用不完整的文件名打开文件。
*
* 模型经常把「测试.docx」写成「测试文档」，直接 shell.openPath 会返回
* Failed to open path。这里先按原路径精确查找；找不到时在同一目录里按
* 「完全同名 → 前缀 → 包含 → 反向包含」匹配，并优先常见文档扩展名。
* 同分候选不止一个时返回候选名，让模型改用完整文件名，避免打开错文件。
*/
async function resolveExistingDesktopFile(target, action = "打开") {
	try {
		await fs.access(target);
		return target;
	} catch {}
	const dir = path.dirname(target);
	const key = normalizeOpenableName(path.basename(target));
	if (!key) throw new Error("路径不能为空");
	let entries;
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		throw new Error(`找不到要${action}的文件：${path.basename(target)}（目录 ${dir} 不存在或不可读；可先用 desktop_workspace_map 或 desktop_list_dir 确认真实路径）`);
	}
	const matches = entries.filter((entry) => entry.isFile()).map((entry) => {
		const base = normalizeOpenableName(entry.name);
		const preferred = OPENABLE_FILE_EXTENSIONS.includes(path.extname(entry.name).toLowerCase());
		let tier = 0;
		if (base === key) tier = 4;
		else if (base.startsWith(key)) tier = 3;
		else if (base.includes(key)) tier = 2;
		else if (base.length >= 2 && key.includes(base)) tier = 1;
		return tier > 0 ? {
			name: entry.name,
			tier,
			preferred
		} : null;
	}).filter((item) => item !== null).sort((a, b) => b.tier - a.tier || Number(b.preferred) - Number(a.preferred));
	if (matches.length === 0) throw new Error(`找不到要${action}的文件：${path.basename(target)}（目录 ${dir} 已做同目录模糊匹配；可先用 desktop_search_files 搜索真实文件名）`);
	const topTier = matches[0].tier;
	const sameTier = matches.filter((item) => item.tier === topTier);
	const preferredTier = sameTier.filter((item) => item.preferred);
	if (sameTier.length > 1 && preferredTier.length !== 1) throw new Error(`匹配到多个文件，请改用完整文件名：${sameTier.slice(0, 6).map((item) => item.name).join("、")}`);
	const chosen = preferredTier[0] ?? sameTier[0];
	return path.join(dir, chosen.name);
}
/**
* 安装目录：开发时为项目根目录，打包后为 exe 所在目录。
* 与 soul/、skill/ 取的是同一个根，file/ 会和它们并排，
* 不会被塞进打包后的 asar 里（asar 不可写）。
*/
function applicationInstallRoot() {
	return VITE_DEV_SERVER_URL ? process.env.APP_ROOT : path.dirname(app.getPath("exe"));
}
/**
* 模型创建文件的统一目录：<安装目录>/file/YYYYMMDD/（如 file/20260101/）。
* 按本机当天分文件夹，落盘前先确保目录存在。
*/
async function ensureModelOutputDirectory() {
	const directory = modelOutputDirectory(applicationInstallRoot());
	await fs.mkdir(directory, { recursive: true });
	return directory;
}
/**
* 模型生成图片的统一目录：<安装目录>/images/YYYYMMDD/。
* 与 file/YYYYMMDD 同级，按本机当天分文件夹，落盘前先确保目录存在。
*/
async function ensureModelImageDirectory() {
	const directory = modelImageDirectory(applicationInstallRoot());
	await fs.mkdir(directory, { recursive: true });
	return directory;
}
/**
* 模型新建文件使用日期目录；只有修改已存在的绝对路径文件，或 Skill 自身工作区，
* 才保留原位置。绝对目录、下载目录等都不能成为模型新建文件的目标。
*/
async function resolveModelCreatedFilePath(requestedPath, outputDir, resolveWritablePath, allowedCDriveRoots) {
	const raw = requestedPath.trim();
	const absolutePath = path.isAbsolute(raw) ? path.normalize(raw) : "";
	if (absolutePath) {
		const [stat, parentStat, workspaceRoot] = await Promise.all([
			fs.stat(absolutePath).catch(() => null),
			fs.stat(path.dirname(absolutePath)).catch(() => null),
			desktopWorkspaceRoot(process.env, allowedCDriveRoots)
		]);
		const skillRoot = path.join(workspaceRoot, "0i0-skills");
		if (stat?.isFile() || isPathInside(absolutePath, skillRoot) || parentStat?.isDirectory() === true && stat === null) return resolveWritablePath(absolutePath);
	}
	let relative = raw.replace(/\\/g, "/");
	if (/^(?:[a-zA-Z]:\/|\/\/|\/)/.test(relative)) relative = path.posix.basename(relative);
	else relative = relative.replace(/^(?:(?:桌面|desktop|file\/\d{8})\/)+/i, "");
	relative = relative.replace(/^\/+/, "");
	if (relative.split("/").filter(Boolean).includes("..")) relative = path.posix.basename(relative);
	const target = path.resolve(outputDir, relative);
	const fromOutput = path.relative(outputDir, target);
	if (fromOutput.startsWith("..") || path.isAbsolute(fromOutput)) return path.join(outputDir, path.basename(relative));
	return target;
}
ipcMain.handle("desktop:tool", async (event, name, args = {}) => {
	const denied = denyUntrustedSender(event, "desktop:tool");
	if (denied) return denied;
	try {
		const allowedCDriveRoots = [
			app.getPath("desktop"),
			app.getPath("pictures"),
			app.getPath("documents"),
			app.getPath("downloads"),
			app.getPath("videos"),
			app.getPath("music")
		];
		const resolveAllowedPath = (input) => resolveDesktopPath(input, process.env, {
			allowedCDriveRoots,
			defaultRoot: app.getPath("desktop")
		});
		const resolveWritablePath = (input, defaultRoot) => resolveDesktopPath(input, process.env, {
			allowedCDriveRoots,
			defaultRoot: defaultRoot?.trim() || app.getPath("desktop"),
			forWrite: true
		});
		if (name === "desktop_recent_changes") {
			const since = Number(args.since ?? 0) || 0;
			const roots = [
				app.getPath("desktop"),
				app.getPath("documents"),
				app.getPath("downloads")
			].filter(Boolean);
			const { collectRecentChanges } = await import("./assets/recent-changes-DKB6w9UV.js");
			return {
				ok: true,
				files: await collectRecentChanges(roots, since, 40)
			};
		}
		if (name === "desktop_list_roots") return {
			ok: true,
			data: { drives: await availableDesktopDrives(allowedCDriveRoots) }
		};
		if (name === "desktop_active_file") {
			if (!lastOpenedDesktopFile) return {
				ok: true,
				data: null
			};
			const target = lastOpenedDesktopFile.path;
			try {
				const stat = await fs.stat(target);
				return {
					ok: true,
					data: {
						path: target,
						name: path.basename(target),
						size: stat.size,
						modified_at: stat.mtime.toISOString(),
						opened_at: new Date(lastOpenedDesktopFile.openedAt).toISOString(),
						exists: true
					}
				};
			} catch {
				return {
					ok: true,
					data: {
						path: target,
						name: path.basename(target),
						opened_at: new Date(lastOpenedDesktopFile.openedAt).toISOString(),
						exists: false
					}
				};
			}
		}
		if (name === "desktop_workspace_map") {
			const { buildWorkspaceMap } = await import("./assets/workspace-map-Dgezik8i.js");
			return {
				ok: true,
				data: await buildWorkspaceMap()
			};
		}
		if (name === "desktop_system_info") return {
			ok: true,
			data: {
				platform: os.platform(),
				release: os.release(),
				arch: os.arch(),
				cpu: os.cpus()[0]?.model ?? "",
				totalMemoryBytes: os.totalmem(),
				freeMemoryBytes: os.freemem(),
				uptimeSeconds: os.uptime(),
				installation_root: applicationInstallRoot(),
				images_root: path.join(applicationInstallRoot(), "images"),
				images_dir: modelImageDirectory(applicationInstallRoot()),
				files_dir: modelOutputDirectory(applicationInstallRoot())
			}
		};
		if (name === "desktop_now_playing") return {
			ok: true,
			data: await readCurrentMedia()
		};
		if (name === "desktop_system_status") return {
			ok: true,
			data: await readSystemStatus()
		};
		if (name === "desktop_running_apps") return {
			ok: true,
			data: await readRunningApps()
		};
		if (name === "desktop_installed_apps") return {
			ok: true,
			data: await readInstalledApps(String(args.query ?? ""), Number(args.max_results ?? 100))
		};
		if (name === "run_as_admin") {
			const result = await runAsAdmin(String(args.command ?? ""), args.cwd ? String(args.cwd) : void 0);
			return {
				ok: result.ok,
				...result.error ? { error: result.error } : {},
				data: {
					exit_code: result.exitCode,
					stdout: result.stdout ?? "",
					stderr: result.stderr ?? ""
				}
			};
		}
		if (name === "desktop_get_skill_workspace") {
			const skillName = String(args.skill_name ?? "skill").replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-");
			const root = await desktopWorkspaceRoot(process.env, allowedCDriveRoots);
			const workspace = path.join(root, "0i0-skills", skillName);
			await assertResolvedDesktopPathAllowed(workspace, allowedCDriveRoots, true);
			await fs.mkdir(path.join(workspace, "exes"), { recursive: true });
			return {
				ok: true,
				data: { path: workspace }
			};
		}
		if (name === "desktop_read_file") {
			const target = await resolveExistingDesktopFile(await resolveAllowedPath(args.path), "读取");
			await rememberActiveDesktopFile(target);
			const stat = await fs.stat(target);
			if (!stat.isFile()) return {
				ok: false,
				error: `目标不是文件：${path.basename(target)} 是目录；请改用 desktop_list_dir 查看目录里的文件。`
			};
			const imageMime = desktopImageMime(target);
			if (imageMime) {
				if (stat.size > MAX_INLINE_IMAGE_BYTES) return {
					ok: false,
					error: `图片过大（${Math.round(stat.size / 1024 / 1024)}MB），超过 ${MAX_INLINE_IMAGE_BYTES / 1024 / 1024}MB 无法直接读取；请先用脚本压缩后再读。`
				};
				const buffer = await fs.readFile(target);
				return {
					ok: true,
					data: {
						path: target,
						format: "image",
						mime: imageMime,
						bytes: buffer.length,
						data_url: `data:${imageMime};base64,${buffer.toString("base64")}`
					}
				};
			}
			return {
				ok: true,
				data: {
					path: target,
					...await readLocalDocument(target)
				}
			};
		}
		if (name === "desktop_write_file") {
			const content = String(args.content ?? "");
			const requestedPath = String(args.path ?? "").trim();
			let target = await resolveModelCreatedFilePath(requestedPath, await ensureModelOutputDirectory(), resolveWritablePath, allowedCDriveRoots);
			const targetStat = await fs.stat(target).catch(() => null);
			const inferredExtension = /^\s*<!doctype html|^\s*<html[\s>]/i.test(content) ? ".html" : /^\s*[\[{]/.test(content) ? ".json" : /^\s*#{1,6}\s/m.test(content) ? ".md" : ".txt";
			if (targetStat?.isDirectory() || /[\\/]$/.test(requestedPath)) {
				const now = /* @__PURE__ */ new Date();
				const stamp = [
					now.getFullYear(),
					String(now.getMonth() + 1).padStart(2, "0"),
					String(now.getDate()).padStart(2, "0"),
					"-",
					String(now.getHours()).padStart(2, "0"),
					String(now.getMinutes()).padStart(2, "0"),
					String(now.getSeconds()).padStart(2, "0")
				].join("");
				target = path.join(target, `0i0-${stamp}${inferredExtension}`);
			} else if (path.extname(target) === "" && !path.basename(target).startsWith(".")) target += inferredExtension;
			await fs.mkdir(path.dirname(target), { recursive: true });
			await fs.writeFile(target, content, "utf8");
			await rememberActiveDesktopFile(target);
			return {
				ok: true,
				data: { path: target }
			};
		}
		if (name === "desktop_list_dir") {
			const target = await resolveAllowedPath(args.path);
			return {
				ok: true,
				data: (await fs.readdir(target, { withFileTypes: true })).map((entry) => ({
					name: entry.name,
					type: entry.isDirectory() ? "directory" : "file"
				}))
			};
		}
		if (name === "desktop_search_files") {
			const query = String(args.query ?? "").trim();
			const explicitPath = String(args.path ?? "").trim();
			let roots;
			if (explicitPath) roots = [await resolveAllowedPath(explicitPath)];
			else {
				const drives = await availableDesktopDrives(allowedCDriveRoots);
				roots = [app.getPath("home"), ...drives.filter((drive) => drive.drive !== "C:").map((drive) => drive.path)];
			}
			const extensions = Array.isArray(args.extensions) ? args.extensions.map((item) => String(item)) : [];
			return {
				ok: true,
				data: await searchDesktopFiles({
					roots,
					query,
					extensions,
					maxResults: Number(args.max_results ?? 80),
					maxDepth: Number(args.max_depth ?? 7)
				})
			};
		}
		if (name === "desktop_open_path") {
			const target = await resolveExistingDesktopFile(await resolveWritablePath(args.path), "打开");
			const opened = await openDesktopTarget(target);
			await rememberActiveDesktopFile(target);
			return {
				ok: true,
				data: opened
			};
		}
		if (name === "desktop_parse_document") {
			const target = await resolveExistingDesktopFile(await resolveAllowedPath(args.path), "解析");
			const document = await readLocalDocument(target);
			await rememberActiveDesktopFile(target);
			return {
				ok: true,
				data: {
					path: target,
					...document
				}
			};
		}
		return {
			ok: false,
			error: `不支持的桌面工具：${name}`
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
var activeTerminalProcesses = /* @__PURE__ */ new Set();
/**
* 导出文件名清洗：只保留 basename，禁止路径分隔符与相对路径技巧。
*/
function sanitizeExportFileName(value) {
	const raw = String(value ?? "").trim();
	const cleaned = path.basename(raw.replace(/\\/g, "/")).trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim();
	if (!cleaned || cleaned === "_") return `export-${Date.now()}.sql`;
	return cleaned;
}
/**
* 数据库导出落盘：把后端生成的导出内容写到模型产出目录。
*
* 目录固定为 <安装目录>/file/YYYYMMDD/；渲染层传入的 directory 一律忽略，
* 避免模型/页面把任意内容写进系统目录或凭据目录。真正的下载件显式传
* destination=downloads，仍保存到系统下载目录；模型生成的图片传
* destination=images + url，由主进程直接抓取后落到 <安装目录>/images/YYYYMMDD/。
*/
ipcMain.handle("data-export:save", async (event, payload = {}) => {
	const denied = denyUntrustedSender(event, "data-export:save");
	if (denied) return denied;
	try {
		const base64 = String(payload.base64 ?? "");
		const url = String(payload.url ?? "").trim();
		if (!base64 && !/^https?:\/\//i.test(url)) return {
			ok: false,
			error: "导出内容为空"
		};
		const fileName = sanitizeExportFileName(payload.fileName);
		const destination = payload.destination === "downloads" ? "downloads" : payload.destination === "images" ? "images" : "created";
		const directory = destination === "downloads" ? app.getPath("downloads") : destination === "images" ? await ensureModelImageDirectory() : await ensureModelOutputDirectory();
		await fs.mkdir(directory, { recursive: true });
		const extension = path.extname(fileName);
		const stem = path.basename(fileName, extension);
		let target = path.join(directory, fileName);
		for (let index = 1; index < 1e3; index += 1) try {
			await fs.access(target);
			target = path.join(directory, `${stem}(${index})${extension}`);
		} catch {
			break;
		}
		let buffer;
		if (base64) buffer = Buffer.from(base64, "base64");
		else {
			const response = await net.fetch(url);
			if (!response.ok) return {
				ok: false,
				error: `图片下载失败（HTTP ${response.status}）`
			};
			buffer = Buffer.from(await response.arrayBuffer());
		}
		if (buffer.length === 0) return {
			ok: false,
			error: "内容为空"
		};
		await fs.writeFile(target, buffer);
		return {
			ok: true,
			path: target,
			dir: directory,
			bytes: buffer.length
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("data-export:downloads-directory", async () => ({
	ok: true,
	path: app.getPath("downloads")
}));
ipcMain.handle("browser:clear-session", async (event) => {
	const denied = denyUntrustedSender(event, "browser:clear-session");
	if (denied) return denied;
	try {
		await session.fromPartition("persist:browser-sidebar").clearStorageData();
		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
/** 本地通用脚本执行：脚本在当天模型产出目录里运行，产物直接留在该目录。 */
ipcMain.handle("task:run-script", async (event, payload = {}) => {
	const denied = denyUntrustedSender(event, "task:run-script");
	if (denied) return denied;
	const runtime = String(payload.runtime ?? "node").toLowerCase();
	const code = String(payload.code ?? "");
	if (!code.trim()) return {
		ok: false,
		error: "脚本内容为空"
	};
	const timeoutSeconds = Math.min(Math.max(Number(payload.timeout) || 120, 5), 300);
	const workDir = path.join(app.getPath("temp"), "0i0-tasks", `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
	try {
		await fs.mkdir(workDir, { recursive: true });
		const outputDir = await ensureModelOutputDirectory();
		const snapshotOutput = async () => {
			const snapshot = /* @__PURE__ */ new Map();
			let count = 0;
			const walk = async (directory, relative = "") => {
				if (count >= 500) return;
				const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
				for (const entry of entries) {
					if (count >= 500) break;
					const childRelative = path.join(relative, entry.name);
					if (entry.isDirectory()) {
						await walk(path.join(directory, entry.name), childRelative);
						continue;
					}
					if (!entry.isFile()) continue;
					const stat = await fs.stat(path.join(directory, entry.name)).catch(() => null);
					if (!stat) continue;
					snapshot.set(childRelative, stat.mtimeMs);
					count += 1;
				}
			};
			await walk(outputDir);
			return snapshot;
		};
		const before = await snapshotOutput();
		const spec = {
			node: {
				file: "script.cjs",
				command: process.execPath,
				args: []
			},
			php: {
				file: "script.php",
				command: "php",
				args: []
			},
			python: {
				file: "script.py",
				command: "python",
				args: []
			},
			powershell: {
				file: "script.ps1",
				command: "powershell.exe",
				args: [
					"-NoProfile",
					"-ExecutionPolicy",
					"Bypass",
					"-File"
				]
			}
		}[runtime];
		if (!spec) return {
			ok: false,
			error: `不支持的运行时：${runtime}`
		};
		const scriptPath = path.join(workDir, spec.file);
		if (runtime === "powershell") await fs.writeFile(scriptPath, `\uFEFF[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
\$OutputEncoding = [System.Text.Encoding]::UTF8
${code}`, "utf8");
		else await fs.writeFile(scriptPath, code, "utf8");
		const args = runtime === "powershell" ? [...spec.args, scriptPath] : [scriptPath];
		const env = {
			...process.env,
			TASK_DIR: outputDir,
			MODEL_OUTPUT_DIR: outputDir,
			ELECTRON_RUN_AS_NODE: runtime === "node" ? "1" : process.env.ELECTRON_RUN_AS_NODE
		};
		const outcome = await new Promise((resolve) => {
			const child = spawn(spec.command, args, {
				cwd: outputDir,
				env,
				windowsHide: true
			});
			let stdout = "";
			let stderr = "";
			let settled = false;
			const timer = setTimeout(() => {
				if (!settled) {
					child.kill();
					stderr += `\n[超时] 超过 ${timeoutSeconds} 秒已终止`;
				}
			}, timeoutSeconds * 1e3);
			child.stdout?.on("data", (chunk) => {
				if (stdout.length < 262144) stdout += String(chunk);
			});
			child.stderr?.on("data", (chunk) => {
				if (stderr.length < 262144) stderr += String(chunk);
			});
			child.on("error", (error) => {
				settled = true;
				clearTimeout(timer);
				resolve({
					code: -1,
					stdout,
					stderr: stderr + String(error.message)
				});
			});
			child.on("close", (exitCode) => {
				settled = true;
				clearTimeout(timer);
				resolve({
					code: exitCode ?? -1,
					stdout,
					stderr
				});
			});
		});
		const after = await snapshotOutput();
		const files = [];
		for (const [relative, modifiedAt] of after) {
			const previous = before.get(relative);
			if (previous !== void 0 && modifiedAt <= previous + 1) continue;
			const target = path.join(outputDir, relative);
			const stat = await fs.stat(target).catch(() => null);
			if (!stat?.isFile()) continue;
			files.push({
				name: relative,
				path: target,
				size: stat.size
			});
			if (files.length >= 100) break;
		}
		return {
			ok: outcome.code === 0,
			exit_code: outcome.code,
			stdout: outcome.stdout,
			stderr: outcome.stderr,
			output_directory: outputDir,
			files
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
function localSkillBaseRoot() {
	return VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "skill") : path.join(path.dirname(app.getPath("exe")), "skill");
}
function normalizeSkillUserUid(value) {
	const uid = String(value ?? "").trim().normalize("NFKC");
	if (!/^[a-zA-Z0-9_-]{1,100}$/.test(uid)) throw new Error("缺少或无效的用户 UID，无法访问本地技能目录");
	return uid;
}
function localSkillRoot(userUid) {
	const uid = normalizeSkillUserUid(userUid);
	return path.join(localSkillBaseRoot(), `uid-${uid}`);
}
async function ensureLocalSkillRoot(userUid) {
	const uid = normalizeSkillUserUid(userUid);
	const root = localSkillRoot(uid);
	const legacyRoot = path.join(localSkillBaseRoot(), "users", uid);
	const rootExists = await fs.stat(root).then((stat) => stat.isDirectory()).catch(() => false);
	const legacyExists = await fs.stat(legacyRoot).then((stat) => stat.isDirectory()).catch(() => false);
	if (!rootExists && legacyExists) try {
		await fs.rename(legacyRoot, root);
	} catch {
		await fs.cp(legacyRoot, root, {
			recursive: true,
			force: false
		});
	}
	await fs.mkdir(root, { recursive: true });
	return root;
}
var skillRegistries = /* @__PURE__ */ new Map();
var skillRegistryStarting = /* @__PURE__ */ new Map();
function broadcastSkillRegistryChange(ownerUid, change) {
	for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send("skill-registry:changed", {
		...change,
		ownerUid
	});
}
function startSkillRegistry(userUid) {
	const uid = normalizeSkillUserUid(userUid);
	const existing = skillRegistryStarting.get(uid);
	if (existing) return existing;
	let registry = skillRegistries.get(uid);
	const starting = ensureLocalSkillRoot(uid).then(async (root) => {
		if (!registry) {
			registry = new SkillRegistry(root, uid);
			skillRegistries.set(uid, registry);
		}
		return registry.start((change) => broadcastSkillRegistryChange(uid, change));
	});
	skillRegistryStarting.set(uid, starting);
	return starting;
}
function localSoulRoot() {
	return VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "soul") : path.join(path.dirname(app.getPath("exe")), "soul");
}
function legacyAgentRoot() {
	return VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "agent") : path.join(path.dirname(app.getPath("exe")), "agent");
}
ipcMain.handle("soul:get-root", async () => {
	return {
		ok: true,
		data: { path: localSoulRoot() }
	};
});
/** 读本地 SOUL.md：agent 修改自己的设定时先读现状 */
ipcMain.handle("soul:read", async (_, agentName) => {
	try {
		const snapshot = await loadSoul(localSoulRoot(), String(agentName ?? ""));
		return {
			ok: true,
			content: snapshot.content,
			path: snapshot.soulPath
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
/**
* 写本地 SOUL.md：只落在用户这台机器上，不碰服务器的角色设定。
* 落盘前用系统凭据加密（safeStorage），旧文件由 saveSoul 备份成 SOUL.enc.bak。
*/
ipcMain.handle("soul:write", async (event, payload = {}) => {
	const denied = denyUntrustedSender(event, "soul:write");
	if (denied) return denied;
	try {
		const agentName = String(payload.agentName ?? "").trim();
		const content = String(payload.content ?? "");
		if (!agentName) return {
			ok: false,
			error: "缺少 agent 名称"
		};
		if (!content.trim()) return {
			ok: false,
			error: "内容为空"
		};
		if (Buffer.byteLength(content, "utf8") > 12e3) return {
			ok: false,
			error: "本地设定超过 12000 字节上限"
		};
		return {
			ok: true,
			path: (await saveSoul(localSoulRoot(), agentName, content)).soulPath,
			bytes: Buffer.byteLength(content, "utf8")
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("soul:open-root", async () => {
	await fs.mkdir(localSoulRoot(), { recursive: true });
	const error = await shell.openPath(localSoulRoot());
	return error ? {
		ok: false,
		error
	} : {
		ok: true,
		data: { path: localSoulRoot() }
	};
});
ipcMain.handle("memory:load-agent", async (_, agentName) => {
	return loadSoul(localSoulRoot(), agentName, legacyAgentRoot());
});
ipcMain.handle("memory:list-agents", async () => {
	return listSouls(localSoulRoot());
});
/**
* 预压缩 checkpoint：SOUL.md 覆写前把原始素材落到 userData/checkpoints/。
* 失败静默（checkpoint 是兜底，不能阻塞提炼链路）。
*/
ipcMain.handle("checkpoint:save", async (_, key, data) => {
	try {
		const safeKey = String(key ?? "").replace(/[^\p{L}\p{N}:_-]/gu, "_").slice(0, 120);
		const dir = path.join(app.getPath("userData"), "checkpoints");
		await fs.mkdir(dir, { recursive: true });
		await fs.writeFile(path.join(dir, `${safeKey}.json`), JSON.stringify(data, null, 2), "utf8");
		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("checkpoint:load", async (_, key) => {
	try {
		const safeKey = String(key ?? "").replace(/[^\p{L}\p{N}:_-]/gu, "_").slice(0, 120);
		const file = path.join(app.getPath("userData"), "checkpoints", `${safeKey}.json`);
		return {
			ok: true,
			content: await fs.readFile(file, "utf8")
		};
	} catch {
		return {
			ok: false,
			content: null
		};
	}
});
ipcMain.handle("checkpoint:clear", async (_, key) => {
	try {
		const safeKey = String(key ?? "").replace(/[^\p{L}\p{N}:_-]/gu, "_").slice(0, 120);
		const file = path.join(app.getPath("userData"), "checkpoints", `${safeKey}.json`);
		await fs.rm(file, { force: true });
		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("memory:save-agent-soul", async (event, agentName, content) => {
	const denied = denyUntrustedSender(event, "memory:save-agent-soul");
	if (denied) return denied;
	return saveSoul(localSoulRoot(), agentName, content);
});
ipcMain.handle("skill:get-root", async (_, userUid) => {
	try {
		return {
			ok: true,
			data: { path: await ensureLocalSkillRoot(userUid) }
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.on("client-chat-timing", (_event, payload) => {
	try {
		appendDiag(`client-chat-timing ${JSON.stringify(payload)}`);
	} catch {
		appendDiag("client-chat-timing <unserializable>");
	}
});
ipcMain.handle("skill-registry:get", async (_, userUid) => {
	try {
		const snapshot = await startSkillRegistry(userUid);
		const uid = normalizeSkillUserUid(userUid);
		return {
			ok: true,
			data: skillRegistries.get(uid)?.getSnapshot() ?? snapshot
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill-registry:refresh", async (_, userUid) => {
	try {
		await startSkillRegistry(userUid);
		const uid = normalizeSkillUserUid(userUid);
		return {
			ok: true,
			data: await skillRegistries.get(uid).refresh()
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill-registry:load", async (_, skillId, userUid) => {
	try {
		await startSkillRegistry(userUid);
		const uid = normalizeSkillUserUid(userUid);
		return {
			ok: true,
			data: await skillRegistries.get(uid).load(String(skillId ?? ""))
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill-registry:read-resource", async (_, skillId, relativePath, userUid) => {
	try {
		await startSkillRegistry(userUid);
		const uid = normalizeSkillUserUid(userUid);
		return {
			ok: true,
			data: await skillRegistries.get(uid).readResource(String(skillId ?? ""), String(relativePath ?? ""))
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill:save-local", async (event, payload, userUid) => {
	const denied = denyUntrustedSender(event, "skill:save-local");
	if (denied) return denied;
	try {
		const root = await ensureLocalSkillRoot(userUid);
		return {
			ok: true,
			data: await writeLocalSkill(path.join(root, "skills"), payload)
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill:sync-system-plugins", async (event, plugins, userUid) => {
	const denied = denyUntrustedSender(event, "skill:sync-system-plugins");
	if (denied) return denied;
	try {
		appendDiag(`skill:sync-system-plugins start uid=${String(userUid)} count=${Array.isArray(plugins) ? plugins.length : 0}`);
		const uid = normalizeSkillUserUid(userUid);
		const result = await syncSystemPluginSkills(await ensureLocalSkillRoot(uid), Array.isArray(plugins) ? plugins : []);
		await startSkillRegistry(uid);
		const snapshot = await skillRegistries.get(uid)?.refresh();
		appendDiag(`skill:sync-system-plugins done written=${result.paths.length} removed=${result.removed.length}`);
		return {
			ok: true,
			data: {
				...result,
				registry: snapshot
			}
		};
	} catch (error) {
		appendDiag(`skill:sync-system-plugins error ${error instanceof Error ? error.message : String(error)}`);
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
/**
* 执行技能目录里的脚本（Agent Skills 的 scripts/ 约定）。
*
* 只允许执行该技能目录内的相对路径；runtime 按扩展名推断，
* 调用方也能显式指定。注入项需要宿主能力，这里默认不提供。
*/
ipcMain.handle("skill:run", async (event, raw) => {
	const denied = denyUntrustedSender(event, "skill:run");
	if (denied) return denied;
	try {
		appendDiag(`skill:run start skill=${String(raw?.skillName ?? raw?.skillId ?? "")} entry=${String(raw?.entrypoint ?? "")}`);
		const entrypoint = String(raw?.entrypoint ?? "").trim();
		if (!entrypoint) return {
			ok: false,
			error: "缺少 entrypoint"
		};
		const userUid = normalizeSkillUserUid(raw?.userUid);
		const userRoot = await ensureLocalSkillRoot(userUid);
		const root = path.join(userRoot, "skills");
		const dirs = await fs.readdir(root, { withFileTypes: true }).then((entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)).catch(() => []);
		const id = Math.max(0, Math.trunc(Number(raw?.skillId) || 0));
		const slug = String(raw?.skillName ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
		let directory = id ? dirs.find((name) => name.startsWith(`${id}-`)) : void 0;
		if (!directory && slug) directory = dirs.find((name) => name === slug || name.endsWith(`-${slug}`));
		if (!directory) return {
			ok: false,
			error: "没有找到本地技能目录，请先在客户端安装该技能"
		};
		const runtime = raw?.runtime ?? (entrypoint.endsWith(".py") ? "python" : entrypoint.endsWith(".ps1") ? "powershell" : /\.(sh|bat|cmd)$/.test(entrypoint) ? "shell" : "node");
		const result = await runSkillScript({
			skillDir: path.join(root, directory),
			entrypoint,
			runtime,
			capabilities: [],
			args: Array.isArray(raw?.args) ? raw.args.map(String) : [],
			timeoutMs: Number(raw?.timeoutMs) > 0 ? Number(raw?.timeoutMs) : void 0,
			extraEnv: {
				SKILL_NAME: directory,
				IDENTITY_STATE_DIR: path.join(app.getPath("userData"), "skill-state", userUid, directory)
			}
		});
		return {
			ok: result.ok,
			data: result
		};
	} catch (error) {
		appendDiag(`skill:run error ${error instanceof Error ? error.message : String(error)}`);
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill:delete-local", async (event, skillId, userUid) => {
	const denied = denyUntrustedSender(event, "skill:delete-local");
	if (denied) return denied;
	try {
		const root = await ensureLocalSkillRoot(userUid);
		return {
			ok: true,
			data: { removed: await deleteLocalSkill(path.join(root, "skills"), skillId) }
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("skill:prune-local", async (event, keepSkillIds, userUid) => {
	const denied = denyUntrustedSender(event, "skill:prune-local");
	if (denied) return denied;
	try {
		const root = await ensureLocalSkillRoot(userUid);
		const removed = await pruneLocalSkills(path.join(root, "skills"), Array.isArray(keepSkillIds) ? keepSkillIds : []);
		if (removed.length > 0) {
			appendDiag(`skill:prune-local removed=${removed.length}`);
			await skillRegistries.get(normalizeSkillUserUid(userUid))?.refresh();
		}
		return {
			ok: true,
			data: { removed }
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("web:tool", async (event, name, args = {}) => {
	const denied = denyUntrustedSender(event, "web:tool");
	if (denied) return denied;
	try {
		appendDiag(`web:tool start ${name} ${JSON.stringify(args).slice(0, 200)}`);
		const result = await runWebTool(name, args);
		appendDiag(result?.ok ? `web:tool done ${name} mode=${String(result.data?.mode ?? "")} len=${String(result.data?.length ?? "")}` : `web:tool fail ${name} ${String(result?.error ?? "").slice(0, 300)}`);
		return result;
	} catch (error) {
		appendDiag(`web:tool error ${name} ${error instanceof Error ? error.message : String(error)}`);
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
});
ipcMain.handle("terminal:cancel", async () => {
	const processes = [...activeTerminalProcesses];
	activeTerminalProcesses.clear();
	processes.forEach((child) => child.kill());
	return {
		ok: true,
		data: { cancelled: processes.length }
	};
});
/**
* 终端查看允许覆盖用户内容，但不能借 shell 绕过文件工具的“系统目录不可访问”边界。
* 环境变量写法也一并拦截，避免用 %SystemRoot% 等别名绕到系统目录。
*/
function blockedTerminalSystemRoot(command) {
	const normalized = command.replace(/\\\\/g, "\\").replace(/\//g, "\\").toLowerCase();
	const roots = [
		process.env.SystemRoot || "C:\\Windows",
		process.env.ProgramFiles || "C:\\Program Files",
		process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
		process.env.ProgramW6432 || "",
		process.env.ProgramData || "C:\\ProgramData",
		"C:\\Recovery",
		"C:\\Boot",
		"C:\\System Volume Information",
		"C:\\$Recycle.Bin",
		"C:\\Windows.old"
	].map((value) => value.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase()).filter(Boolean);
	const aliases = [
		"%systemroot%",
		"%windir%",
		"%programfiles%",
		"%programfiles(x86)%",
		"%programw6432%",
		"%programdata%",
		"$env:systemroot",
		"$env:windir",
		"$env:programfiles",
		"$env:programfiles(x86)",
		"$env:programw6432",
		"$env:programdata"
	];
	const matched = roots.find((root) => normalized.includes(root));
	if (matched) return matched;
	return aliases.find((alias) => normalized.includes(alias)) ?? "";
}
ipcMain.handle("external-browser:execute", async (event, action, args = {}) => {
	const denied = denyUntrustedSender(event, "external-browser:execute");
	if (denied) return denied;
	return executeExternalBrowser(action, args);
});
ipcMain.handle("terminal:tool", async (event, name, args = {}) => {
	const denied = denyUntrustedSender(event, "terminal:tool");
	if (denied) return denied;
	if (name !== "terminal_exec") return {
		ok: false,
		error: `不支持的终端工具：${name}`
	};
	const command = String(args.command ?? "").trim();
	if (!command) return {
		ok: false,
		error: "命令不能为空"
	};
	const blockedRoot = blockedTerminalSystemRoot(command);
	if (blockedRoot) return {
		ok: false,
		error: `系统目录不可访问：${blockedRoot}`
	};
	const cwd = args.cwd ? String(args.cwd) : VITE_DEV_SERVER_URL ? process.env.APP_ROOT : path.dirname(app.getPath("exe"));
	if (args.cwd) try {
		await assertResolvedDesktopPathAllowed(cwd);
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
	try {
		if (!(await fs.stat(cwd)).isDirectory()) return {
			ok: false,
			error: `工作目录不是文件夹：${cwd}`
		};
	} catch {
		return {
			ok: false,
			error: `工作目录不存在：${cwd}`
		};
	}
	const modelOutputDir = await ensureModelOutputDirectory();
	return new Promise((resolve) => {
		const invocation = buildTerminalInvocation(command);
		const child = execFile(invocation.executable, invocation.args, {
			cwd,
			timeout: 6e4,
			maxBuffer: 10 * 1024 * 1024,
			windowsHide: true,
			windowsVerbatimArguments: invocation.windowsVerbatimArguments,
			env: {
				...buildTerminalEnvironment(process.env),
				TASK_DIR: modelOutputDir,
				MODEL_OUTPUT_DIR: modelOutputDir
			}
		}, (error, stdout, stderr) => {
			activeTerminalProcesses.delete(child);
			const stdoutText = String(stdout ?? "");
			let stderrText = String(stderr ?? "");
			if (/is not recognized as an internal or external command|不是内部或外部命令|CommandNotFoundException/i.test(`${stderrText}\n${stdoutText}`)) stderrText += "\n[0i0] 当前 shell 是 Windows cmd.exe，不支持 ls/cat/head/tail/grep/rm/cp/mv。请改用 dir /b、type、findstr，或改用 powershell -NoProfile -Command \"...\"。";
			if (error) {
				const exitCode = typeof error.code === "number" ? error.code : typeof error.status === "number" ? error.status : null;
				if (exitCode !== null && !error.killed) {
					resolve({
						ok: true,
						data: {
							stdout: stdoutText,
							stderr: stderrText,
							exitCode,
							commandSucceeded: exitCode === 0,
							...exitCode === 0 ? {} : { hint: "命令已经执行，但退出码非 0。检查 stderr 后再判断是否成功，不要把这一步直接当成完成。" }
						}
					});
					return;
				}
				resolve({
					ok: false,
					error: error.killed ? "命令执行超时或被取消，已终止" : error.message,
					data: {
						stdout: stdoutText,
						stderr: stderrText,
						exitCode: exitCode ?? 1
					}
				});
				return;
			}
			resolve({
				ok: true,
				data: {
					stdout: stdoutText,
					stderr: stderrText,
					exitCode: 0,
					commandSucceeded: true
				}
			});
		});
		activeTerminalProcesses.add(child);
		child.stdin?.end();
	});
});
ipcMain.handle("window:edit", (event, action) => {
	const contents = event.sender;
	if (action === "undo") contents.undo();
	else if (action === "redo") contents.redo();
	else if (action === "cut") contents.cut();
	else if (action === "copy") contents.copy();
	else if (action === "paste") contents.paste();
	else if (action === "selectAll") contents.selectAll();
	else return false;
	return true;
});
//#endregion
export { MAIN_DIST, RENDERER_DIST, VITE_DEV_SERVER_URL, modelOutputDirectory as i, desktopWorkspaceRoot as n, modelImageDirectory as r, memoryVaultRoot as t };

//# sourceMappingURL=index.js.map