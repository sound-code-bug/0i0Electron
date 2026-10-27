import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { app, ipcMain, net, shell } from 'electron';
let activeDownloadTempPath = null;
let downloadController = null;
let isDownloading = false;
let updateHandlersRegistered = false;
function normalizeVersion(value) {
    return String(value ?? '').trim().replace(/^v/i, '');
}
function compareVersions(a, b) {
    const left = normalizeVersion(a)
        .split('.')
        .map((part) => Number.parseInt(part, 10) || 0);
    const right = normalizeVersion(b)
        .split('.')
        .map((part) => Number.parseInt(part, 10) || 0);
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index += 1) {
        const leftPart = left[index] ?? 0;
        const rightPart = right[index] ?? 0;
        if (leftPart > rightPart)
            return 1;
        if (leftPart < rightPart)
            return -1;
    }
    return 0;
}
function platformName() {
    if (process.platform === 'darwin')
        return 'mac';
    if (process.platform === 'linux')
        return 'linux';
    return 'win';
}
function joinUrl(base, url) {
    return `${String(base).replace(/\/+$/, '')}/${String(url).replace(/^\/+/, '')}`;
}
function resolveDownloadUrl(installUrl, attachBase) {
    if (/^https?:\/\//i.test(installUrl))
        return installUrl;
    return joinUrl(attachBase || '', installUrl);
}
function pendingUpdateDir() {
    return path.join(app.getPath('userData'), 'pending-update');
}
function pendingUpdateMetaPath() {
    return path.join(pendingUpdateDir(), 'pending.json');
}
function safeFileName(value) {
    const name = path
        .basename(value || '')
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
        .trim();
    return name || `0i0-update-${Date.now()}.exe`;
}
async function readPendingUpdate() {
    try {
        const raw = await fs.readFile(pendingUpdateMetaPath(), 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed?.filePath || !parsed?.version)
            return null;
        return parsed;
    }
    catch {
        return null;
    }
}
async function clearPendingUpdate() {
    await fs.rm(pendingUpdateMetaPath(), { force: true }).catch(() => { });
}
async function writePendingUpdate(pending) {
    await fs.mkdir(pendingUpdateDir(), { recursive: true });
    await fs.writeFile(pendingUpdateMetaPath(), JSON.stringify(pending, null, 2), 'utf8');
}
function spawnInstaller(filePath, silent) {
    const args = ['--updated'];
    if (silent)
        args.push('/S');
    args.push('--force-run');
    return new Promise((resolve, reject) => {
        const child = spawn(filePath, args, {
            detached: true,
            stdio: 'ignore',
            windowsHide: silent,
        });
        child.once('error', reject);
        child.once('spawn', () => {
            child.unref();
            resolve();
        });
    });
}
async function fetchLatestVersion(endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
        const url = `${joinUrl(endpoints.apiBase, 'app/version/latest')}?platform=${encodeURIComponent(platformName())}`;
        const response = await net.fetch(url, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });
        const text = await response.text();
        let envelope = {};
        try {
            envelope = text ? JSON.parse(text) : {};
        }
        catch {
            envelope = {};
        }
        if (response.status === 404)
            return null;
        if (!response.ok) {
            throw new Error(envelope?.info ||
                envelope?.message ||
                `检查更新失败（HTTP ${response.status}）`);
        }
        const businessStatus = Number(envelope?.status ?? response.status);
        if (businessStatus !== 0 && businessStatus !== 200) {
            throw new Error(envelope?.info || '检查更新失败');
        }
        const payload = envelope?.data ?? envelope;
        return payload?.version ? payload : null;
    }
    finally {
        clearTimeout(timer);
    }
}
async function downloadPackage(event, options) {
    if (isDownloading)
        return;
    isDownloading = true;
    downloadController = new AbortController();
    const directory = pendingUpdateDir();
    await fs.mkdir(directory, { recursive: true });
    const fileName = safeFileName(options.fileName || '');
    const finalPath = path.join(directory, fileName);
    const temporaryPath = `${finalPath}.download`;
    activeDownloadTempPath = temporaryPath;
    await fs.rm(temporaryPath, { force: true }).catch(() => { });
    try {
        const response = await net.fetch(options.url, {
            signal: downloadController.signal,
        });
        if (!response.ok || !response.body) {
            throw new Error(`下载更新失败（HTTP ${response.status}）`);
        }
        const total = Number(response.headers.get('content-length') || 0);
        let received = 0;
        const source = Readable.fromWeb(response.body);
        source.on('data', (chunk) => {
            const chunkLength = Buffer.byteLength(chunk);
            received += chunkLength;
            event.sender.send('update:download-progress', {
                bytesPerSecond: 0,
                delta: chunkLength,
                percent: total > 0 ? (received / total) * 100 : 0,
                total,
                transferred: received,
            });
        });
        await pipeline(source, createWriteStream(temporaryPath));
        await fs.rm(finalPath, { force: true }).catch(() => { });
        await fs.rename(temporaryPath, finalPath);
        await writePendingUpdate({
            createdAt: new Date().toISOString(),
            fileName,
            filePath: finalPath,
            version: normalizeVersion(options.version),
        });
        event.sender.send('update:downloaded', {
            filePath: finalPath,
            silent: Boolean(options.silent),
        });
        if (options.silent && process.platform === 'win32') {
            await spawnInstaller(finalPath, true);
            setTimeout(() => app.quit(), 300);
        }
    }
    catch (error) {
        await fs.rm(temporaryPath, { force: true }).catch(() => { });
        if (error?.name === 'AbortError')
            return;
        event.sender.send('update:error', {
            message: error instanceof Error ? error.message : String(error),
        });
    }
    finally {
        activeDownloadTempPath = null;
        downloadController = null;
        isDownloading = false;
    }
}
/**
 * 下载完成后没有立即安装的版本，会在下一次启动时静默安装。
 * 返回值表示当前启动是否应该退出（安装程序已经接管）。
 */
export async function installPendingUpdateOnBoot() {
    if (!app.isPackaged || process.platform !== 'win32')
        return false;
    const pending = await readPendingUpdate();
    if (!pending)
        return false;
    try {
        await fs.access(pending.filePath);
    }
    catch {
        await clearPendingUpdate();
        return false;
    }
    if (compareVersions(pending.version, app.getVersion()) <= 0) {
        await clearPendingUpdate();
        await fs.rm(pending.filePath, { force: true }).catch(() => { });
        return false;
    }
    try {
        await spawnInstaller(pending.filePath, true);
        setTimeout(() => app.quit(), 300);
        return true;
    }
    catch {
        return false;
    }
}
export function update(win) {
    if (!updateHandlersRegistered) {
        registerUpdateHandlers();
        updateHandlersRegistered = true;
    }
    win.webContents.once('destroyed', () => {
        downloadController?.abort();
        downloadController = null;
        isDownloading = false;
    });
}
function registerUpdateHandlers() {
    ipcMain.handle('update:check', async (_event, endpoints) => {
        const latest = await fetchLatestVersion(endpoints);
        const currentVersion = app.getVersion();
        if (!latest?.version) {
            return { update: false, version: currentVersion };
        }
        return {
            update: compareVersions(latest.version, currentVersion) > 0,
            version: currentVersion,
            newVersion: normalizeVersion(latest.version),
            update_log: latest.update_log || '',
            is_force: Boolean(latest.is_force),
            install_url: latest.install_url || '',
            file_name: latest.file_name || '',
            file_size: Number(latest.file_size || 0),
        };
    });
    ipcMain.handle('update:start-download', async (event, options) => {
        if (!options?.url) {
            throw new Error('更新包下载地址不能为空');
        }
        await downloadPackage(event, {
            fileName: options.fileName,
            silent: options.silent,
            url: resolveDownloadUrl(options.url, options.attachBase || ''),
            version: normalizeVersion(options.version) ||
                normalizeVersion(options.fileName) ||
                String(Date.now()),
        });
    });
    ipcMain.handle('update:cancel-download', async () => {
        downloadController?.abort();
        downloadController = null;
        isDownloading = false;
        if (activeDownloadTempPath) {
            await fs.rm(activeDownloadTempPath, { force: true }).catch(() => { });
        }
        activeDownloadTempPath = null;
        return true;
    });
    ipcMain.handle('update:install', async (_event, options) => {
        const pending = await readPendingUpdate();
        const filePath = options?.filePath || pending?.filePath;
        if (!filePath)
            throw new Error('没有可安装的更新包');
        if (process.platform !== 'win32') {
            await shell.openPath(filePath);
            return true;
        }
        await spawnInstaller(filePath, false);
        setTimeout(() => app.quit(), 300);
        return true;
    });
}
