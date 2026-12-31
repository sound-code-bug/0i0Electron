//#region electron/preload/index.ts
var { contextBridge, ipcRenderer, webUtils } = require("electron");
/** 渲染层通用 ipcRenderer.invoke 实际使用的通道。 */
var GENERIC_INVOKE = /* @__PURE__ */ new Set([
	"admin:elevate",
	"admin:status",
	"app:get-version",
	"auth:user-profile:sync",
	"browser:clear-session",
	"clipboard:write-image",
	"image:download",
	"image:read-data-url",
	"memory:list-agents",
	"memory:load-agent",
	"memory:save-agent-soul",
	"checkpoint:save",
	"checkpoint:load",
	"checkpoint:clear",
	"conversation-list:load",
	"conversation-list:save",
	"message-cache:clear",
	"message-cache:load",
	"message-cache:save",
	"soul:open-root",
	"update:cancel-download",
	"update:check",
	"update:install",
	"update:launch-installed",
	"update:start-download"
]);
/** 渲染层通用 ipcRenderer.send 实际使用的通道。 */
var GENERIC_SEND = /* @__PURE__ */ new Set(["client-chat-timing"]);
/** 渲染层通用 ipcRenderer.on/off 实际订阅的事件通道。 */
var GENERIC_EVENT_CHANNELS = /* @__PURE__ */ new Set([
	"auth:user-profile:changed",
	"auth-tokens:changed",
	"browser:open-tab",
	"main-process-message",
	"reference-picker-window:initial-type",
	"settings-window:initial-key",
	"update:download-progress",
	"update:downloaded",
	"update:error",
	"window:maximized",
	"settings-window:changed"
]);
/** 具名 API 内部使用的 invoke 通道（不经通用入口放行）。 */
var NAMED_INVOKE = /* @__PURE__ */ new Set([
	"auth-tokens:get",
	"auth-tokens:set",
	"auth-tokens:clear",
	"wechat:bind-platform-account",
	"app:quit",
	"cache:clear",
	"data-export:downloads-directory",
	"data-export:save",
	"desktop-control:act",
	"desktop-control:focus",
	"desktop-control:observe",
	"desktop-control:pause",
	"desktop-control:peek",
	"desktop-control:resume",
	"desktop-control:start",
	"desktop-control:status",
	"desktop-control:stop",
	"desktop-control:wait",
	"desktop-control:windows",
	"desktop:tool",
	"external-browser:execute",
	"memory-notes:clear",
	"memory-notes:context",
	"memory-notes:list",
	"memory-notes:open-vault",
	"memory-notes:read-by-title",
	"memory-notes:remove",
	"memory-notes:save",
	"model-keys:get",
	"model-keys:remove",
	"model-keys:set",
	"model-keys:status",
	"model-provider:probe",
	"notify:is-supported",
	"notify:show",
	"payment:close",
	"payment:open",
	"reference-picker-window:close",
	"reference-picker-window:open",
	"reference-picker-window:remove",
	"reference-picker-window:select",
	"settings-storage:load-memories",
	"settings-storage:load-settings",
	"settings-storage:save-memories",
	"settings-storage:save-settings",
	"settings-storage:status",
	"settings-window:changed",
	"settings-window:close",
	"settings-window:open",
	"skill-registry:get",
	"skill-registry:load",
	"skill-registry:read-resource",
	"skill-registry:refresh",
	"skill:delete-local",
	"skill:get-root",
	"skill:prune-local",
	"skill:run",
	"skill:save-local",
	"skill:sync-system-plugins",
	"soul:read",
	"soul:write",
	"task:run-script",
	"terminal:cancel",
	"terminal:tool",
	"voice-call-window:close",
	"voice-call-window:get-always-on-top",
	"voice-call-window:hangup",
	"voice-call-window:minimize",
	"voice-call-window:open",
	"voice-call-window:set-always-on-top",
	"voice-call-window:state",
	"voice-realtime:audio",
	"voice-realtime:cancel",
	"voice-realtime:mute",
	"voice-realtime:start",
	"voice-realtime:stop",
	"voice-realtime:tool-result",
	"voice-realtime:unmute",
	"web:tool",
	"wechat-login:close",
	"wechat-login:open",
	"wechat:cancel-bind",
	"wechat:get-bind-credentials",
	"wechat:get-status",
	"wechat:list-chats",
	"wechat:poll-status",
	"wechat:send",
	"wechat:set-server-managed",
	"wechat:start-bind",
	"wechat:start-polling",
	"wechat:stop-polling",
	"wechat:unbind",
	"window:control",
	"window:edit",
	"window:view"
]);
/** 具名 API 内部使用的 send 通道。 */
var NAMED_SEND = /* @__PURE__ */ new Set(["notify:incoming", "notify:set-unread-count"]);
/** 具名 API 内部订阅的事件通道。 */
var NAMED_EVENT_CHANNELS = /* @__PURE__ */ new Set([
	"auth-tokens:changed",
	"notification:clicked",
	"reference-picker-window:removed",
	"reference-picker-window:selected",
	"settings-window:changed",
	"skill-registry:changed",
	"voice-call-window:closed",
	"voice-call-window:state",
	"voice-call-window:switch",
	"voice-realtime:event",
	"wechat:message",
	"wechat:status"
]);
var ALLOWED_INVOKE = /* @__PURE__ */ new Set([...GENERIC_INVOKE, ...NAMED_INVOKE]);
var ALLOWED_SEND = /* @__PURE__ */ new Set([...GENERIC_SEND, ...NAMED_SEND]);
var ALLOWED_EVENT_CHANNELS = /* @__PURE__ */ new Set([...GENERIC_EVENT_CHANNELS, ...NAMED_EVENT_CHANNELS]);
function unauthorizedChannel(kind, channel) {
	return /* @__PURE__ */ new Error(`IPC ${kind} 通道未授权：${String(channel)}`);
}
function invokeChannel(channel, ...args) {
	if (typeof channel !== "string" || !ALLOWED_INVOKE.has(channel)) return Promise.reject(unauthorizedChannel("invoke", channel));
	return ipcRenderer.invoke(channel, ...args);
}
function sendChannel(channel, ...args) {
	if (typeof channel !== "string" || !ALLOWED_SEND.has(channel)) throw unauthorizedChannel("send", channel);
	ipcRenderer.send(channel, ...args);
}
/** 通用 ipcRenderer.invoke：只放行 GENERIC_INVOKE，不含具名专属通道。 */
function genericInvokeChannel(channel, ...args) {
	if (typeof channel !== "string" || !GENERIC_INVOKE.has(channel)) return Promise.reject(unauthorizedChannel("invoke", channel));
	return ipcRenderer.invoke(channel, ...args);
}
/** 通用 ipcRenderer.send：只放行 GENERIC_SEND。 */
function genericSendChannel(channel, ...args) {
	if (typeof channel !== "string" || !GENERIC_SEND.has(channel)) throw unauthorizedChannel("send", channel);
	ipcRenderer.send(channel, ...args);
}
var eventWrapperMap = /* @__PURE__ */ new WeakMap();
function onChannel(channel, listener, allowed = ALLOWED_EVENT_CHANNELS) {
	if (typeof channel !== "string" || !allowed.has(channel)) throw unauthorizedChannel("event", channel);
	const wrapped = (event, ...args) => listener(event, ...args);
	eventWrapperMap.set(listener, wrapped);
	return ipcRenderer.on(channel, wrapped);
}
function offChannel(channel, listener, allowed = ALLOWED_EVENT_CHANNELS) {
	if (typeof channel !== "string" || !allowed.has(channel)) throw unauthorizedChannel("event", channel);
	const wrapped = eventWrapperMap.get(listener);
	ipcRenderer.off(channel, wrapped ?? listener);
	if (wrapped) eventWrapperMap.delete(listener);
}
contextBridge.exposeInMainWorld("ipcRenderer", {
	on(...args) {
		const [channel, listener] = args;
		return onChannel(channel, (event, ...rest) => listener(event, ...rest), GENERIC_EVENT_CHANNELS);
	},
	off(...args) {
		const [channel, ...omit] = args;
		return offChannel(channel, ...omit, GENERIC_EVENT_CHANNELS);
	},
	send(...args) {
		const [channel, ...omit] = args;
		return genericSendChannel(channel, ...omit);
	},
	invoke(...args) {
		const [channel, ...omit] = args;
		return genericInvokeChannel(channel, ...omit);
	}
});
contextBridge.exposeInMainWorld("windowActions", {
	edit: (action) => invokeChannel("window:edit", action),
	view: (action) => invokeChannel("window:view", action),
	control: (action) => invokeChannel("window:control", action),
	/** 真正退出应用（关闭确认弹窗的「直接退出」）；置位 isQuitting 后 app.quit() */
	quit: () => invokeChannel("app:quit")
});
contextBridge.exposeInMainWorld("clipboardImage", { writeImage: (source) => invokeChannel("clipboard:write-image", source) });
contextBridge.exposeInMainWorld("desktopTools", { tool: (name, args) => invokeChannel("desktop:tool", name, args) });
contextBridge.exposeInMainWorld("desktopControl", {
	start: (options) => invokeChannel("desktop-control:start", options),
	stop: () => invokeChannel("desktop-control:stop"),
	peek: (options) => invokeChannel("desktop-control:peek", options),
	observe: (options) => invokeChannel("desktop-control:observe", options),
	act: (options) => invokeChannel("desktop-control:act", options),
	wait: (options) => invokeChannel("desktop-control:wait", options),
	windows: () => invokeChannel("desktop-control:windows"),
	focus: (options) => invokeChannel("desktop-control:focus", options),
	status: () => invokeChannel("desktop-control:status"),
	pause: () => invokeChannel("desktop-control:pause"),
	resume: () => invokeChannel("desktop-control:resume")
});
contextBridge.exposeInMainWorld("dataExport", {
	save: (payload) => invokeChannel("data-export:save", payload),
	downloadsDirectory: () => invokeChannel("data-export:downloads-directory")
});
contextBridge.exposeInMainWorld("soulTools", {
	read: (agentName) => invokeChannel("soul:read", agentName),
	write: (agentName, content) => invokeChannel("soul:write", {
		agentName,
		content
	})
});
contextBridge.exposeInMainWorld("taskRunner", { run: (payload) => invokeChannel("task:run-script", payload) });
contextBridge.exposeInMainWorld("terminalTools", {
	tool: (name, args) => invokeChannel("terminal:tool", name, args),
	cancel: () => invokeChannel("terminal:cancel")
});
contextBridge.exposeInMainWorld("paymentWindow", {
	open: (url) => invokeChannel("payment:open", url),
	close: () => invokeChannel("payment:close")
});
contextBridge.exposeInMainWorld("wechatLoginWindow", {
	open: (url) => invokeChannel("wechat-login:open", url),
	close: () => invokeChannel("wechat-login:close")
});
contextBridge.exposeInMainWorld("settingsWindow", {
	open: (key, themeMode) => invokeChannel("settings-window:open", key, themeMode),
	close: () => invokeChannel("settings-window:close"),
	broadcastChange: (payload) => invokeChannel("settings-window:changed", payload),
	onChange: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("settings-window:changed", listener);
		return () => offChannel("settings-window:changed", listener);
	}
});
contextBridge.exposeInMainWorld("referencePickerWindow", {
	open: (type, multi) => invokeChannel("reference-picker-window:open", type, multi === true),
	close: () => invokeChannel("reference-picker-window:close"),
	select: (payload) => invokeChannel("reference-picker-window:select", payload),
	onSelected: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("reference-picker-window:selected", listener);
		return () => offChannel("reference-picker-window:selected", listener);
	},
	remove: (type) => invokeChannel("reference-picker-window:remove", type),
	onRemoved: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("reference-picker-window:removed", listener);
		return () => offChannel("reference-picker-window:removed", listener);
	}
});
contextBridge.exposeInMainWorld("voiceCallWindow", {
	open: (options) => invokeChannel("voice-call-window:open", options),
	hangup: (payload) => invokeChannel("voice-call-window:hangup", payload),
	syncState: (state) => invokeChannel("voice-call-window:state", state),
	minimize: () => invokeChannel("voice-call-window:minimize"),
	closeSelf: (payload) => invokeChannel("voice-call-window:close", payload),
	getAlwaysOnTop: () => invokeChannel("voice-call-window:get-always-on-top"),
	setAlwaysOnTop: (value) => invokeChannel("voice-call-window:set-always-on-top", value),
	onClosed: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("voice-call-window:closed", listener);
		return () => offChannel("voice-call-window:closed", listener);
	},
	onState: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("voice-call-window:state", listener);
		return () => offChannel("voice-call-window:state", listener);
	},
	onSwitch: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("voice-call-window:switch", listener);
		return () => offChannel("voice-call-window:switch", listener);
	}
});
contextBridge.exposeInMainWorld("voiceRealtime", {
	start: (options) => invokeChannel("voice-realtime:start", options),
	stop: () => invokeChannel("voice-realtime:stop"),
	mute: () => invokeChannel("voice-realtime:mute"),
	unmute: () => invokeChannel("voice-realtime:unmute"),
	cancel: () => invokeChannel("voice-realtime:cancel"),
	sendAudio: (pcmBase64) => invokeChannel("voice-realtime:audio", pcmBase64),
	sendToolResult: (payload) => invokeChannel("voice-realtime:tool-result", payload),
	onEvent: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("voice-realtime:event", listener);
		return () => offChannel("voice-realtime:event", listener);
	}
});
contextBridge.exposeInMainWorld("externalBrowser", { execute: (action, args = {}) => invokeChannel("external-browser:execute", action, args) });
contextBridge.exposeInMainWorld("memoryNotes", {
	list: () => invokeChannel("memory-notes:list"),
	save: (input) => invokeChannel("memory-notes:save", input),
	context: (query) => invokeChannel("memory-notes:context", query),
	readByTitle: (title) => invokeChannel("memory-notes:read-by-title", title),
	remove: (id) => invokeChannel("memory-notes:remove", id),
	clear: () => invokeChannel("memory-notes:clear"),
	openVault: () => invokeChannel("memory-notes:open-vault")
});
contextBridge.exposeInMainWorld("settingsStorage", {
	loadSettings: () => invokeChannel("settings-storage:load-settings"),
	saveSettings: (settings) => invokeChannel("settings-storage:save-settings", settings),
	loadMemories: () => invokeChannel("settings-storage:load-memories"),
	saveMemories: (memories) => invokeChannel("settings-storage:save-memories", memories),
	getStatus: () => invokeChannel("settings-storage:status")
});
contextBridge.exposeInMainWorld("modelProvider", { probe: (input) => invokeChannel("model-provider:probe", input) });
contextBridge.exposeInMainWorld("modelKeys", {
	get: (providerId) => invokeChannel("model-keys:get", providerId),
	set: (providerId, keys) => invokeChannel("model-keys:set", providerId, keys),
	status: () => invokeChannel("model-keys:status"),
	remove: (providerId) => invokeChannel("model-keys:remove", providerId)
});
contextBridge.exposeInMainWorld("authTokens", {
	get: () => invokeChannel("auth-tokens:get"),
	set: (partial) => invokeChannel("auth-tokens:set", partial),
	clear: () => invokeChannel("auth-tokens:clear")
});
contextBridge.exposeInMainWorld("skillTools", {
	saveLocal: (payload, userUid) => invokeChannel("skill:save-local", payload, userUid),
	deleteLocal: (skillId, userUid) => invokeChannel("skill:delete-local", skillId, userUid),
	getRoot: (userUid) => invokeChannel("skill:get-root", userUid),
	pruneLocal: (keepSkillIds, userUid) => invokeChannel("skill:prune-local", keepSkillIds, userUid),
	run: (request) => invokeChannel("skill:run", request),
	getRegistry: (userUid) => invokeChannel("skill-registry:get", userUid),
	refreshRegistry: (userUid) => invokeChannel("skill-registry:refresh", userUid),
	loadRegistrySkill: (skillId, userUid) => invokeChannel("skill-registry:load", skillId, userUid),
	readSkillResource: (skillId, relativePath, userUid) => invokeChannel("skill-registry:read-resource", skillId, relativePath, userUid),
	onRegistryChanged: (callback) => {
		const listener = (_event, change) => callback(change);
		onChannel("skill-registry:changed", listener);
		return () => offChannel("skill-registry:changed", listener);
	},
	syncSystemPlugins: (plugins, userUid) => invokeChannel("skill:sync-system-plugins", plugins, userUid)
});
contextBridge.exposeInMainWorld("webTools", { tool: (name, args) => invokeChannel("web:tool", name, args) });
contextBridge.exposeInMainWorld("fileTools", { getPathForFile: (file) => webUtils.getPathForFile(file) });
contextBridge.exposeInMainWorld("cacheTools", { clear: () => invokeChannel("cache:clear") });
contextBridge.exposeInMainWorld("notify", {
	isSupported: () => invokeChannel("notify:is-supported"),
	show: (payload) => invokeChannel("notify:show", payload),
	incoming: (payload) => sendChannel("notify:incoming", payload),
	setUnreadCount: (count) => sendChannel("notify:set-unread-count", count),
	onClicked: (callback) => {
		const listener = (_event, payload) => callback(payload);
		onChannel("notification:clicked", listener);
		return () => offChannel("notification:clicked", listener);
	}
});
contextBridge.exposeInMainWorld("wechatGateway", {
	getStatus: () => invokeChannel("wechat:get-status"),
	startBind: () => invokeChannel("wechat:start-bind"),
	pollBindStatus: () => invokeChannel("wechat:poll-status"),
	cancelBind: () => invokeChannel("wechat:cancel-bind"),
	unbind: () => invokeChannel("wechat:unbind"),
	getBindCredentials: () => invokeChannel("wechat:get-bind-credentials"),
	bindPlatformAccount: (params) => invokeChannel("wechat:bind-platform-account", params),
	startPolling: () => invokeChannel("wechat:start-polling"),
	stopPolling: () => invokeChannel("wechat:stop-polling"),
	setServerManaged: (enabled) => invokeChannel("wechat:set-server-managed", enabled),
	sendMessage: (to, text, contextToken) => invokeChannel("wechat:send", to, text, contextToken),
	listChats: () => invokeChannel("wechat:list-chats"),
	onMessage: (callback) => {
		const listener = (_event, message) => callback(message);
		onChannel("wechat:message", listener);
		return () => offChannel("wechat:message", listener);
	},
	onStatusChange: (callback) => {
		const listener = (_event, status) => callback(status);
		onChannel("wechat:status", listener);
		return () => offChannel("wechat:status", listener);
	}
});
function domReady(condition = ["complete", "interactive"]) {
	return new Promise((resolve) => {
		if (condition.includes(document.readyState)) resolve(true);
		else document.addEventListener("readystatechange", () => {
			if (condition.includes(document.readyState)) resolve(true);
		});
	});
}
var safeDOM = {
	append(parent, child) {
		if (!Array.from(parent.children).find((e) => e === child)) return parent.appendChild(child);
	},
	remove(parent, child) {
		if (Array.from(parent.children).find((e) => e === child)) return parent.removeChild(child);
	}
};
/**
* https://tobiasahlin.com/spinkit
* https://connoratherton.com/loaders
* https://projects.lukehaas.me/css-loaders
* https://matejkustec.github.io/SpinThatShit
*/
function useLoading() {
	const className = `app-loading`;
	let titleText = "0i0";
	try {
		titleText = window.localStorage.getItem("system-config-loading-text") || window.localStorage.getItem("system-config-site-name") || titleText;
	} catch {}
	const styleContent = `
.app-loading-wrap {
  --la-bg: #f5f7fa;
  --la-text: #14181f;
  --la-accent: #16a34a;
  --la-shadow: rgba(22, 163, 74, 0.38);
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--la-bg);
  color: var(--la-text);
  border-radius: 10px;
  z-index: 99999;
}
.app-loading-wrap.dark {
  --la-bg: #0f1115;
  --la-text: #e8ecf2;
  --la-accent: #22c55e;
  --la-shadow: rgba(34, 197, 94, 0.38);
}
.${className} {
  position: relative;
  width: 48px;
  height: 48px;
}
.${className}::before {
  position: absolute;
  top: 60px;
  left: 0;
  width: 48px;
  height: 5px;
  content: '';
  background: var(--la-shadow);
  border-radius: 50%;
  animation: app-loading-shadow 0.5s linear infinite;
}
.${className}::after {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  content: '';
  background: var(--la-accent);
  border-radius: 4px;
  animation: app-loading-jump 0.5s linear infinite;
}
.app-loading-title {
  margin-top: 66px;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0;
}
@keyframes app-loading-jump {
  15% { border-bottom-right-radius: 3px; }
  25% { transform: translateY(9px) rotate(22.5deg); }
  50% {
    border-bottom-right-radius: 40px;
    transform: translateY(18px) scale(1, 0.9) rotate(45deg);
  }
  75% { transform: translateY(9px) rotate(67.5deg); }
  100% { transform: translateY(0) rotate(90deg); }
}
@keyframes app-loading-shadow {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.2, 1); }
}
    `;
	const oStyle = document.createElement("style");
	const oDiv = document.createElement("div");
	const oLoader = document.createElement("div");
	const oTitle = document.createElement("div");
	oStyle.id = "app-loading-style";
	oStyle.innerHTML = styleContent;
	oDiv.className = "app-loading-wrap";
	oLoader.className = className;
	oTitle.className = "app-loading-title";
	oTitle.textContent = titleText;
	oDiv.append(oLoader, oTitle);
	const SHOWN_KEY = "app-loading-shown";
	return {
		appendLoading() {
			try {
				if (window.location.hash.startsWith("#/settings-window") || window.location.hash.startsWith("#/reference-picker-window")) return;
			} catch {}
			try {
				if (window.sessionStorage.getItem(SHOWN_KEY) === "1") return;
				window.sessionStorage.setItem(SHOWN_KEY, "1");
			} catch {}
			if (document.documentElement?.classList.contains("dark")) oDiv.classList.add("dark");
			safeDOM.append(document.head, oStyle);
			safeDOM.append(document.body, oDiv);
		},
		removeLoading() {
			safeDOM.remove(document.head, oStyle);
			safeDOM.remove(document.body, oDiv);
		}
	};
}
var { appendLoading, removeLoading } = useLoading();
domReady().then(appendLoading);
window.onmessage = (ev) => {
	if (ev.data?.payload === "removeLoading") removeLoading();
};
setTimeout(removeLoading, 4999);
//#endregion

//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXgubWpzIiwibmFtZXMiOltdLCJzb3VyY2VzIjpbIi4uLy4uL2VsZWN0cm9uL3ByZWxvYWQvaW5kZXgudHMiXSwic291cmNlc0NvbnRlbnQiOlsiY29uc3QgeyBjb250ZXh0QnJpZGdlLCBpcGNSZW5kZXJlciwgd2ViVXRpbHMgfSA9IHJlcXVpcmUoJ2VsZWN0cm9uJykgYXMgdHlwZW9mIGltcG9ydCgnZWxlY3Ryb24nKVxuaW1wb3J0IHR5cGUgeyBXZWNoYXRHYXRld2F5QXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3dlY2hhdC1nYXRld2F5J1xuaW1wb3J0IHR5cGUge1xuICBMb2NhbFNraWxsUGF5bG9hZCxcbiAgU2tpbGxSZWdpc3RyeUNoYW5nZSxcbiAgU3lzdGVtUGx1Z2luU2tpbGxQYXlsb2FkLFxufSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvc2tpbGwtdG9vbHMnXG5pbXBvcnQgdHlwZSB7IEV4dGVybmFsQnJvd3NlckFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9leHRlcm5hbC1icm93c2VyJ1xuaW1wb3J0IHR5cGUge1xuICBNZW1vcnlOb3Rlc0FwaSxcbiAgU2F2ZUxvY2FsTWVtb3J5SW5wdXQsXG59IGZyb20gJy4uLy4uL3NyYy90eXBlcy9tZW1vcnktbm90ZXMnXG5pbXBvcnQgdHlwZSB7IFNldHRpbmdzU3RvcmFnZUFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9zZXR0aW5ncy1zdG9yYWdlJ1xuaW1wb3J0IHR5cGUgeyBQYXltZW50V2luZG93QXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3BheW1lbnQtd2luZG93J1xuaW1wb3J0IHR5cGUgeyBXZWNoYXRMb2dpbldpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy93ZWNoYXQtbG9naW4td2luZG93J1xuaW1wb3J0IHR5cGUgeyBTZXR0aW5nc1dpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9zZXR0aW5ncy13aW5kb3cnXG5pbXBvcnQgdHlwZSB7IE1vZGVsUHJvdmlkZXJBcGkgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvbW9kZWwtcHJvdmlkZXInXG5pbXBvcnQgdHlwZSB7IE1vZGVsS2V5c0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9tb2RlbC1rZXlzJ1xuaW1wb3J0IHR5cGUgeyBSZWZlcmVuY2VQaWNrZXJXaW5kb3dBcGkgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvcmVmZXJlbmNlLXBpY2tlci13aW5kb3cnXG5pbXBvcnQgdHlwZSB7IFZvaWNlQ2FsbFdpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy92b2ljZS1jYWxsLXdpbmRvdydcbmltcG9ydCB0eXBlIHsgVm9pY2VSZWFsdGltZUFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy92b2ljZS1yZWFsdGltZSdcbmltcG9ydCB0eXBlIHsgRGF0YUV4cG9ydEFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9kYXRhLWV4cG9ydCdcbmltcG9ydCB0eXBlIHsgVGFza1J1bm5lckFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy90YXNrLXJ1bm5lcidcbmltcG9ydCB0eXBlIHsgU291bFRvb2xzQXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3NvdWwtdG9vbHMnXG5pbXBvcnQgdHlwZSB7IERlc2t0b3BDb250cm9sQXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL2Rlc2t0b3AtY29udHJvbCdcbmltcG9ydCB0eXBlIHsgQXV0aFRva2Vuc0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9hdXRoLXRva2VucydcbmltcG9ydCB0eXBlIHsgQ2xpcGJvYXJkSW1hZ2VBcGkgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvY2xpcGJvYXJkLWltYWdlJ1xuXG4vLyAtLS0tLS0tLS0gSVBDIOmAmumBk+eZveWQjeWNlSAtLS0tLS0tLS1cbi8vXG4vLyDkuKTlsYLnmb3lkI3ljZXvvJpcbi8vIDEuIOmAmueUqCBpcGNSZW5kZXJlcu+8iHdpbmRvdy5pcGNSZW5kZXJlci5pbnZva2Uvc2VuZC9vbi9vZmbvvInlj6rmlL7ooYxcbi8vICAgIOa4suafk+WxgiBzcmMg6YeM5a6e6ZmF5Lul6YCa55So5pa55byP6LCD55So55qE6YCa6YGT77yIR0VORVJJQ18q77yJ44CCXG4vLyAgICDlhbflkI0gQVBJIOS4k+WxnumAmumBk++8iHRlcm1pbmFsOnRvb2zjgIFkZXNrdG9wLWNvbnRyb2w6KuOAgW1vZGVsLWtleXM6KlxuLy8gICAg562J5pWP5oSf6IO95Yqb77yJ5LiN5YaN6IO957uP6YCa55So5YWl5Y+j57uV6L+H5YW35ZCN5YyF6KOF55u05o6l6LCD55So44CCXG4vLyAyLiDmnKzmlofku7blhbflkI0gQVBJ77yId2luZG93Lnh4eO+8ieWGhemDqOi1sCBOQU1FRF8qIOeZveWQjeWNle+8m1xuLy8gICAgaW52b2tlQ2hhbm5lbC9zZW5kQ2hhbm5lbC9vbkNoYW5uZWwvb2ZmQ2hhbm5lbCDmoKHpqoxcbi8vICAgIE5BTUVEIOKIqiBHRU5FUklD77yM6YCa55So5YWl5Y+j6aKd5aSW5pS257Sn5YiwIEdFTkVSSUPjgIJcbi8vIOaWsOWinuS4u+i/m+eoi+iDveWKm+aXtuW/hemhu+WQjOatpeeZu+iusO+8muWFt+WQjSBBUEkg55So5Yiw55qE6L+bIE5BTUVEXyrvvIxcbi8vIOa4suafk+WxgumAmueUqOiwg+eUqOeahOi/myBHRU5FUklDXyrvvIzlkKbliJnkvJrmlLbliLDmmI7noa7nmoTigJzmnKrmjojmnYPigJ3plJnor6/jgIJcblxuLyoqIOa4suafk+WxgumAmueUqCBpcGNSZW5kZXJlci5pbnZva2Ug5a6e6ZmF5L2/55So55qE6YCa6YGT44CCICovXG5jb25zdCBHRU5FUklDX0lOVk9LRSA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdhZG1pbjplbGV2YXRlJyxcbiAgJ2FkbWluOnN0YXR1cycsXG4gICdhcHA6Z2V0LXZlcnNpb24nLFxuICAnYXV0aDp1c2VyLXByb2ZpbGU6c3luYycsXG4gICdicm93c2VyOmNsZWFyLXNlc3Npb24nLFxuICAnY2xpcGJvYXJkOndyaXRlLWltYWdlJyxcbiAgJ2ltYWdlOmRvd25sb2FkJyxcbiAgJ2ltYWdlOnJlYWQtZGF0YS11cmwnLFxuICAnbWVtb3J5Omxpc3QtYWdlbnRzJyxcbiAgJ21lbW9yeTpsb2FkLWFnZW50JyxcbiAgJ21lbW9yeTpzYXZlLWFnZW50LXNvdWwnLFxuICAnY2hlY2twb2ludDpzYXZlJyxcbiAgJ2NoZWNrcG9pbnQ6bG9hZCcsXG4gICdjaGVja3BvaW50OmNsZWFyJyxcbiAgJ2NvbnZlcnNhdGlvbi1saXN0OmxvYWQnLFxuICAnY29udmVyc2F0aW9uLWxpc3Q6c2F2ZScsXG4gICdtZXNzYWdlLWNhY2hlOmNsZWFyJyxcbiAgJ21lc3NhZ2UtY2FjaGU6bG9hZCcsXG4gICdtZXNzYWdlLWNhY2hlOnNhdmUnLFxuICAnc291bDpvcGVuLXJvb3QnLFxuICAndXBkYXRlOmNhbmNlbC1kb3dubG9hZCcsXG4gICd1cGRhdGU6Y2hlY2snLFxuICAndXBkYXRlOmluc3RhbGwnLFxuICAndXBkYXRlOmxhdW5jaC1pbnN0YWxsZWQnLFxuICAndXBkYXRlOnN0YXJ0LWRvd25sb2FkJyxcbl0pXG5cbi8qKiDmuLLmn5PlsYLpgJrnlKggaXBjUmVuZGVyZXIuc2VuZCDlrp7pmYXkvb/nlKjnmoTpgJrpgZPjgIIgKi9cbmNvbnN0IEdFTkVSSUNfU0VORCA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdjbGllbnQtY2hhdC10aW1pbmcnLFxuXSlcblxuLyoqIOa4suafk+WxgumAmueUqCBpcGNSZW5kZXJlci5vbi9vZmYg5a6e6ZmF6K6i6ZiF55qE5LqL5Lu26YCa6YGT44CCICovXG5jb25zdCBHRU5FUklDX0VWRU5UX0NIQU5ORUxTID0gbmV3IFNldDxzdHJpbmc+KFtcbiAgJ2F1dGg6dXNlci1wcm9maWxlOmNoYW5nZWQnLFxuICAvLyDmuLLmn5PlsYIgYXBpIOWxguS7pemAmueUqCBpcGNSZW5kZXJlci5vbiDorqLpmIXku6TniYzlj5jmm7TpgJrnn6XvvIjml6Dovb3ojbfvvIzku4Xop6blj5Hph43liqDovb3vvIlcbiAgJ2F1dGgtdG9rZW5zOmNoYW5nZWQnLFxuICAnYnJvd3NlcjpvcGVuLXRhYicsXG4gICdtYWluLXByb2Nlc3MtbWVzc2FnZScsXG4gICdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzppbml0aWFsLXR5cGUnLFxuICAnc2V0dGluZ3Mtd2luZG93OmluaXRpYWwta2V5JyxcbiAgJ3VwZGF0ZTpkb3dubG9hZC1wcm9ncmVzcycsXG4gICd1cGRhdGU6ZG93bmxvYWRlZCcsXG4gICd1cGRhdGU6ZXJyb3InLFxuICAnd2luZG93Om1heGltaXplZCcsXG4gICdzZXR0aW5ncy13aW5kb3c6Y2hhbmdlZCcsXG5dKVxuXG4vKiog5YW35ZCNIEFQSSDlhoXpg6jkvb/nlKjnmoQgaW52b2tlIOmAmumBk++8iOS4jee7j+mAmueUqOWFpeWPo+aUvuihjO+8ieOAgiAqL1xuY29uc3QgTkFNRURfSU5WT0tFID0gbmV3IFNldDxzdHJpbmc+KFtcbiAgJ2F1dGgtdG9rZW5zOmdldCcsXG4gICdhdXRoLXRva2VuczpzZXQnLFxuICAnYXV0aC10b2tlbnM6Y2xlYXInLFxuICAnd2VjaGF0OmJpbmQtcGxhdGZvcm0tYWNjb3VudCcsXG4gICdhcHA6cXVpdCcsXG4gICdjYWNoZTpjbGVhcicsXG4gICdkYXRhLWV4cG9ydDpkb3dubG9hZHMtZGlyZWN0b3J5JyxcbiAgJ2RhdGEtZXhwb3J0OnNhdmUnLFxuICAnZGVza3RvcC1jb250cm9sOmFjdCcsXG4gICdkZXNrdG9wLWNvbnRyb2w6Zm9jdXMnLFxuICAnZGVza3RvcC1jb250cm9sOm9ic2VydmUnLFxuICAnZGVza3RvcC1jb250cm9sOnBhdXNlJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpwZWVrJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpyZXN1bWUnLFxuICAnZGVza3RvcC1jb250cm9sOnN0YXJ0JyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpzdGF0dXMnLFxuICAnZGVza3RvcC1jb250cm9sOnN0b3AnLFxuICAnZGVza3RvcC1jb250cm9sOndhaXQnLFxuICAnZGVza3RvcC1jb250cm9sOndpbmRvd3MnLFxuICAnZGVza3RvcDp0b29sJyxcbiAgJ2V4dGVybmFsLWJyb3dzZXI6ZXhlY3V0ZScsXG4gICdtZW1vcnktbm90ZXM6Y2xlYXInLFxuICAnbWVtb3J5LW5vdGVzOmNvbnRleHQnLFxuICAnbWVtb3J5LW5vdGVzOmxpc3QnLFxuICAnbWVtb3J5LW5vdGVzOm9wZW4tdmF1bHQnLFxuICAnbWVtb3J5LW5vdGVzOnJlYWQtYnktdGl0bGUnLFxuICAnbWVtb3J5LW5vdGVzOnJlbW92ZScsXG4gICdtZW1vcnktbm90ZXM6c2F2ZScsXG4gICdtb2RlbC1rZXlzOmdldCcsXG4gICdtb2RlbC1rZXlzOnJlbW92ZScsXG4gICdtb2RlbC1rZXlzOnNldCcsXG4gICdtb2RlbC1rZXlzOnN0YXR1cycsXG4gICdtb2RlbC1wcm92aWRlcjpwcm9iZScsXG4gICdub3RpZnk6aXMtc3VwcG9ydGVkJyxcbiAgJ25vdGlmeTpzaG93JyxcbiAgJ3BheW1lbnQ6Y2xvc2UnLFxuICAncGF5bWVudDpvcGVuJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OmNsb3NlJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93Om9wZW4nLFxuICAncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6cmVtb3ZlJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdCcsXG4gICdzZXR0aW5ncy1zdG9yYWdlOmxvYWQtbWVtb3JpZXMnLFxuICAnc2V0dGluZ3Mtc3RvcmFnZTpsb2FkLXNldHRpbmdzJyxcbiAgJ3NldHRpbmdzLXN0b3JhZ2U6c2F2ZS1tZW1vcmllcycsXG4gICdzZXR0aW5ncy1zdG9yYWdlOnNhdmUtc2V0dGluZ3MnLFxuICAnc2V0dGluZ3Mtc3RvcmFnZTpzdGF0dXMnLFxuICAnc2V0dGluZ3Mtd2luZG93OmNoYW5nZWQnLFxuICAnc2V0dGluZ3Mtd2luZG93OmNsb3NlJyxcbiAgJ3NldHRpbmdzLXdpbmRvdzpvcGVuJyxcbiAgJ3NraWxsLXJlZ2lzdHJ5OmdldCcsXG4gICdza2lsbC1yZWdpc3RyeTpsb2FkJyxcbiAgJ3NraWxsLXJlZ2lzdHJ5OnJlYWQtcmVzb3VyY2UnLFxuICAnc2tpbGwtcmVnaXN0cnk6cmVmcmVzaCcsXG4gICdza2lsbDpkZWxldGUtbG9jYWwnLFxuICAnc2tpbGw6Z2V0LXJvb3QnLFxuICAnc2tpbGw6cHJ1bmUtbG9jYWwnLFxuICAnc2tpbGw6cnVuJyxcbiAgJ3NraWxsOnNhdmUtbG9jYWwnLFxuICAnc2tpbGw6c3luYy1zeXN0ZW0tcGx1Z2lucycsXG4gICdzb3VsOnJlYWQnLFxuICAnc291bDp3cml0ZScsXG4gICd0YXNrOnJ1bi1zY3JpcHQnLFxuICAndGVybWluYWw6Y2FuY2VsJyxcbiAgJ3Rlcm1pbmFsOnRvb2wnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6Y2xvc2UnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6Z2V0LWFsd2F5cy1vbi10b3AnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6aGFuZ3VwJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93Om1pbmltaXplJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93Om9wZW4nLFxuICAndm9pY2UtY2FsbC13aW5kb3c6c2V0LWFsd2F5cy1vbi10b3AnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6c3RhdGUnLFxuICAndm9pY2UtcmVhbHRpbWU6YXVkaW8nLFxuICAndm9pY2UtcmVhbHRpbWU6Y2FuY2VsJyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOm11dGUnLFxuICAndm9pY2UtcmVhbHRpbWU6c3RhcnQnLFxuICAndm9pY2UtcmVhbHRpbWU6c3RvcCcsXG4gICd2b2ljZS1yZWFsdGltZTp0b29sLXJlc3VsdCcsXG4gICd2b2ljZS1yZWFsdGltZTp1bm11dGUnLFxuICAnd2ViOnRvb2wnLFxuICAnd2VjaGF0LWxvZ2luOmNsb3NlJyxcbiAgJ3dlY2hhdC1sb2dpbjpvcGVuJyxcbiAgJ3dlY2hhdDpjYW5jZWwtYmluZCcsXG4gICd3ZWNoYXQ6Z2V0LWJpbmQtY3JlZGVudGlhbHMnLFxuICAnd2VjaGF0OmdldC1zdGF0dXMnLFxuICAnd2VjaGF0Omxpc3QtY2hhdHMnLFxuICAnd2VjaGF0OnBvbGwtc3RhdHVzJyxcbiAgJ3dlY2hhdDpzZW5kJyxcbiAgJ3dlY2hhdDpzZXQtc2VydmVyLW1hbmFnZWQnLFxuICAnd2VjaGF0OnN0YXJ0LWJpbmQnLFxuICAnd2VjaGF0OnN0YXJ0LXBvbGxpbmcnLFxuICAnd2VjaGF0OnN0b3AtcG9sbGluZycsXG4gICd3ZWNoYXQ6dW5iaW5kJyxcbiAgJ3dpbmRvdzpjb250cm9sJyxcbiAgJ3dpbmRvdzplZGl0JyxcbiAgJ3dpbmRvdzp2aWV3Jyxcbl0pXG5cbi8qKiDlhbflkI0gQVBJIOWGhemDqOS9v+eUqOeahCBzZW5kIOmAmumBk+OAgiAqL1xuY29uc3QgTkFNRURfU0VORCA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdub3RpZnk6aW5jb21pbmcnLFxuICAnbm90aWZ5OnNldC11bnJlYWQtY291bnQnLFxuXSlcblxuLyoqIOWFt+WQjSBBUEkg5YaF6YOo6K6i6ZiF55qE5LqL5Lu26YCa6YGT44CCICovXG5jb25zdCBOQU1FRF9FVkVOVF9DSEFOTkVMUyA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdhdXRoLXRva2VuczpjaGFuZ2VkJyxcbiAgJ25vdGlmaWNhdGlvbjpjbGlja2VkJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnJlbW92ZWQnLFxuICAncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6c2VsZWN0ZWQnLFxuICAnc2V0dGluZ3Mtd2luZG93OmNoYW5nZWQnLFxuICAnc2tpbGwtcmVnaXN0cnk6Y2hhbmdlZCcsXG4gICd2b2ljZS1jYWxsLXdpbmRvdzpjbG9zZWQnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6c3RhdGUnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6c3dpdGNoJyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOmV2ZW50JyxcbiAgJ3dlY2hhdDptZXNzYWdlJyxcbiAgJ3dlY2hhdDpzdGF0dXMnLFxuXSlcblxuY29uc3QgQUxMT1dFRF9JTlZPS0UgPSBuZXcgU2V0PHN0cmluZz4oWy4uLkdFTkVSSUNfSU5WT0tFLCAuLi5OQU1FRF9JTlZPS0VdKVxuY29uc3QgQUxMT1dFRF9TRU5EID0gbmV3IFNldDxzdHJpbmc+KFsuLi5HRU5FUklDX1NFTkQsIC4uLk5BTUVEX1NFTkRdKVxuY29uc3QgQUxMT1dFRF9FVkVOVF9DSEFOTkVMUyA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gIC4uLkdFTkVSSUNfRVZFTlRfQ0hBTk5FTFMsXG4gIC4uLk5BTUVEX0VWRU5UX0NIQU5ORUxTLFxuXSlcblxuZnVuY3Rpb24gdW5hdXRob3JpemVkQ2hhbm5lbChraW5kOiBzdHJpbmcsIGNoYW5uZWw6IHVua25vd24pOiBFcnJvciB7XG4gIHJldHVybiBuZXcgRXJyb3IoYElQQyAke2tpbmR9IOmAmumBk+acquaOiOadg++8miR7U3RyaW5nKGNoYW5uZWwpfWApXG59XG5cbmZ1bmN0aW9uIGludm9rZUNoYW5uZWwoXG4gIGNoYW5uZWw6IHN0cmluZyxcbiAgLi4uYXJnczogdW5rbm93bltdXG4pOiBQcm9taXNlPGFueT4ge1xuICBpZiAodHlwZW9mIGNoYW5uZWwgIT09ICdzdHJpbmcnIHx8ICFBTExPV0VEX0lOVk9LRS5oYXMoY2hhbm5lbCkpIHtcbiAgICByZXR1cm4gUHJvbWlzZS5yZWplY3QodW5hdXRob3JpemVkQ2hhbm5lbCgnaW52b2tlJywgY2hhbm5lbCkpXG4gIH1cbiAgcmV0dXJuIGlwY1JlbmRlcmVyLmludm9rZShjaGFubmVsLCAuLi5hcmdzKVxufVxuXG5mdW5jdGlvbiBzZW5kQ2hhbm5lbChjaGFubmVsOiBzdHJpbmcsIC4uLmFyZ3M6IHVua25vd25bXSk6IHZvaWQge1xuICBpZiAodHlwZW9mIGNoYW5uZWwgIT09ICdzdHJpbmcnIHx8ICFBTExPV0VEX1NFTkQuaGFzKGNoYW5uZWwpKSB7XG4gICAgdGhyb3cgdW5hdXRob3JpemVkQ2hhbm5lbCgnc2VuZCcsIGNoYW5uZWwpXG4gIH1cbiAgaXBjUmVuZGVyZXIuc2VuZChjaGFubmVsLCAuLi5hcmdzKVxufVxuXG4vKiog6YCa55SoIGlwY1JlbmRlcmVyLmludm9rZe+8muWPquaUvuihjCBHRU5FUklDX0lOVk9LRe+8jOS4jeWQq+WFt+WQjeS4k+WxnumAmumBk+OAgiAqL1xuZnVuY3Rpb24gZ2VuZXJpY0ludm9rZUNoYW5uZWwoXG4gIGNoYW5uZWw6IHN0cmluZyxcbiAgLi4uYXJnczogdW5rbm93bltdXG4pOiBQcm9taXNlPGFueT4ge1xuICBpZiAodHlwZW9mIGNoYW5uZWwgIT09ICdzdHJpbmcnIHx8ICFHRU5FUklDX0lOVk9LRS5oYXMoY2hhbm5lbCkpIHtcbiAgICByZXR1cm4gUHJvbWlzZS5yZWplY3QodW5hdXRob3JpemVkQ2hhbm5lbCgnaW52b2tlJywgY2hhbm5lbCkpXG4gIH1cbiAgcmV0dXJuIGlwY1JlbmRlcmVyLmludm9rZShjaGFubmVsLCAuLi5hcmdzKVxufVxuXG4vKiog6YCa55SoIGlwY1JlbmRlcmVyLnNlbmTvvJrlj6rmlL7ooYwgR0VORVJJQ19TRU5E44CCICovXG5mdW5jdGlvbiBnZW5lcmljU2VuZENoYW5uZWwoY2hhbm5lbDogc3RyaW5nLCAuLi5hcmdzOiB1bmtub3duW10pOiB2b2lkIHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhR0VORVJJQ19TRU5ELmhhcyhjaGFubmVsKSkge1xuICAgIHRocm93IHVuYXV0aG9yaXplZENoYW5uZWwoJ3NlbmQnLCBjaGFubmVsKVxuICB9XG4gIGlwY1JlbmRlcmVyLnNlbmQoY2hhbm5lbCwgLi4uYXJncylcbn1cblxuLy8gY29udGV4dEJyaWRnZSDkuI3og73nm7TmjqXmiormuLLmn5PlsYLlh73mlbDkuqTnu5kgaXBjUmVuZGVyZXIub27vvIjot6jkuIrkuIvmlofvvInvvIxcbi8vIOW/hemhu+WMheS4gOWxgu+8m+WQjOaXtuS/neWtmOOAjOWOn+WHveaVsCDihpIg5YyF6KOF5Ye95pWw44CN5pig5bCE77yM6K6pIG9mZiDog73nnJ/mraPnp7vpmaTvvIxcbi8vIOWQpuWImeavj+asoSBSZWFjdCBlZmZlY3Qg5Y246L296YO95Lya5q6L55WZ5LiA5Liq55uR5ZCs5Zmo44CCXG5jb25zdCBldmVudFdyYXBwZXJNYXAgPSBuZXcgV2Vha01hcDxcbiAgKC4uLmFyZ3M6IGFueVtdKSA9PiB2b2lkLFxuICAoZXZlbnQ6IEVsZWN0cm9uLklwY1JlbmRlcmVyRXZlbnQsIC4uLmFyZ3M6IGFueVtdKSA9PiB2b2lkXG4+KClcblxuZnVuY3Rpb24gb25DaGFubmVsKFxuICBjaGFubmVsOiBzdHJpbmcsXG4gIGxpc3RlbmVyOiAoZXZlbnQ6IEVsZWN0cm9uLklwY1JlbmRlcmVyRXZlbnQsIC4uLmFyZ3M6IGFueVtdKSA9PiB2b2lkLFxuICBhbGxvd2VkOiBTZXQ8c3RyaW5nPiA9IEFMTE9XRURfRVZFTlRfQ0hBTk5FTFMsXG4pIHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhYWxsb3dlZC5oYXMoY2hhbm5lbCkpIHtcbiAgICB0aHJvdyB1bmF1dGhvcml6ZWRDaGFubmVsKCdldmVudCcsIGNoYW5uZWwpXG4gIH1cbiAgY29uc3Qgd3JhcHBlZCA9IChldmVudDogRWxlY3Ryb24uSXBjUmVuZGVyZXJFdmVudCwgLi4uYXJnczogYW55W10pID0+XG4gICAgbGlzdGVuZXIoZXZlbnQsIC4uLmFyZ3MpXG4gIGV2ZW50V3JhcHBlck1hcC5zZXQobGlzdGVuZXIsIHdyYXBwZWQpXG4gIHJldHVybiBpcGNSZW5kZXJlci5vbihjaGFubmVsLCB3cmFwcGVkKVxufVxuXG5mdW5jdGlvbiBvZmZDaGFubmVsKFxuICBjaGFubmVsOiBzdHJpbmcsXG4gIGxpc3RlbmVyOiAoLi4uYXJnczogYW55W10pID0+IHZvaWQsXG4gIGFsbG93ZWQ6IFNldDxzdHJpbmc+ID0gQUxMT1dFRF9FVkVOVF9DSEFOTkVMUyxcbik6IHZvaWQge1xuICBpZiAodHlwZW9mIGNoYW5uZWwgIT09ICdzdHJpbmcnIHx8ICFhbGxvd2VkLmhhcyhjaGFubmVsKSkge1xuICAgIHRocm93IHVuYXV0aG9yaXplZENoYW5uZWwoJ2V2ZW50JywgY2hhbm5lbClcbiAgfVxuICBjb25zdCB3cmFwcGVkID0gZXZlbnRXcmFwcGVyTWFwLmdldChsaXN0ZW5lcilcbiAgaXBjUmVuZGVyZXIub2ZmKGNoYW5uZWwsIHdyYXBwZWQgPz8gbGlzdGVuZXIpXG4gIGlmICh3cmFwcGVkKSBldmVudFdyYXBwZXJNYXAuZGVsZXRlKGxpc3RlbmVyKVxufVxuXG4vLyAtLS0tLS0tLS0gRXhwb3NlIHNvbWUgQVBJIHRvIHRoZSBSZW5kZXJlciBwcm9jZXNzIC0tLS0tLS0tLVxuLy8g5L+d5oyB5Y6f5pyJIG9uL29mZi9zZW5kL2ludm9rZSDnrb7lkI3vvIzkvYbpgJrnlKjlhaXlj6Plj6rmlL7ooYwgR0VORVJJQ18qIOmAmumBk+OAglxuLy8g6YCa55So5YWl5Y+j5Y+q5pS+6KGMIEdFTkVSSUNfKu+8m+WFt+WQjeS4k+WxnumAmumBk+W/hemhu+i1sOS4i+mdoueahCB3aW5kb3cueHh4IEFQSeOAglxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnaXBjUmVuZGVyZXInLCB7XG4gIG9uKC4uLmFyZ3M6IFBhcmFtZXRlcnM8dHlwZW9mIGlwY1JlbmRlcmVyLm9uPikge1xuICAgIGNvbnN0IFtjaGFubmVsLCBsaXN0ZW5lcl0gPSBhcmdzXG4gICAgcmV0dXJuIG9uQ2hhbm5lbChcbiAgICAgIGNoYW5uZWwsXG4gICAgICAoZXZlbnQsIC4uLnJlc3QpID0+IGxpc3RlbmVyKGV2ZW50LCAuLi5yZXN0KSxcbiAgICAgIEdFTkVSSUNfRVZFTlRfQ0hBTk5FTFMsXG4gICAgKVxuICB9LFxuICBvZmYoLi4uYXJnczogUGFyYW1ldGVyczx0eXBlb2YgaXBjUmVuZGVyZXIub2ZmPikge1xuICAgIGNvbnN0IFtjaGFubmVsLCAuLi5vbWl0XSA9IGFyZ3NcbiAgICByZXR1cm4gb2ZmQ2hhbm5lbChjaGFubmVsLCAuLi5vbWl0LCBHRU5FUklDX0VWRU5UX0NIQU5ORUxTKVxuICB9LFxuICBzZW5kKC4uLmFyZ3M6IFBhcmFtZXRlcnM8dHlwZW9mIGlwY1JlbmRlcmVyLnNlbmQ+KSB7XG4gICAgY29uc3QgW2NoYW5uZWwsIC4uLm9taXRdID0gYXJnc1xuICAgIHJldHVybiBnZW5lcmljU2VuZENoYW5uZWwoY2hhbm5lbCwgLi4ub21pdClcbiAgfSxcbiAgaW52b2tlKC4uLmFyZ3M6IFBhcmFtZXRlcnM8dHlwZW9mIGlwY1JlbmRlcmVyLmludm9rZT4pIHtcbiAgICBjb25zdCBbY2hhbm5lbCwgLi4ub21pdF0gPSBhcmdzXG4gICAgcmV0dXJuIGdlbmVyaWNJbnZva2VDaGFubmVsKGNoYW5uZWwsIC4uLm9taXQpXG4gIH0sXG59KVxuXG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCd3aW5kb3dBY3Rpb25zJywge1xuICBlZGl0OiAoYWN0aW9uOiBzdHJpbmcpID0+IGludm9rZUNoYW5uZWwoJ3dpbmRvdzplZGl0JywgYWN0aW9uKSxcbiAgdmlldzogKGFjdGlvbjogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCd3aW5kb3c6dmlldycsIGFjdGlvbiksXG4gIGNvbnRyb2w6IChhY3Rpb246IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnd2luZG93OmNvbnRyb2wnLCBhY3Rpb24pLFxuICAvKiog55yf5q2j6YCA5Ye65bqU55So77yI5YWz6Zet56Gu6K6k5by556qX55qE44CM55u05o6l6YCA5Ye644CN77yJ77yb572u5L2NIGlzUXVpdHRpbmcg5ZCOIGFwcC5xdWl0KCkgKi9cbiAgcXVpdDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnYXBwOnF1aXQnKSxcbn0pXG5cbi8qKlxuICog5aSN5Yi25Zu+54mH5Yiw57O757uf5Ymq6LS05p2/77yaaHR0cChzKSDlj6rkvKDlnLDlnYDjgIHkuLvov5vnqIvkuIvovb3vvIjmuLLmn5PlsYIgZmV0Y2gg6L+c56uvXG4gKiDlm77niYfkvJrooqsgQ09SUyDmi6bmiKrvvInvvJtkYXRhOi9ibG9iOiDnlLHmuLLmn5PlsYIgZmV0Y2gg5oiQIEFycmF5QnVmZmVyIOWGjeS8oOOAglxuICovXG5jb25zdCBjbGlwYm9hcmRJbWFnZUFwaTogQ2xpcGJvYXJkSW1hZ2VBcGkgPSB7XG4gIHdyaXRlSW1hZ2U6IChzb3VyY2UpID0+IGludm9rZUNoYW5uZWwoJ2NsaXBib2FyZDp3cml0ZS1pbWFnZScsIHNvdXJjZSksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdjbGlwYm9hcmRJbWFnZScsIGNsaXBib2FyZEltYWdlQXBpKVxuXG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdkZXNrdG9wVG9vbHMnLCB7XG4gIHRvb2w6IChuYW1lOiBzdHJpbmcsIGFyZ3M6IHVua25vd24pID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3A6dG9vbCcsIG5hbWUsIGFyZ3MpLFxufSlcblxuY29uc3QgZGVza3RvcENvbnRyb2xBcGk6IERlc2t0b3BDb250cm9sQXBpID0ge1xuICBzdGFydDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDpzdGFydCcsIG9wdGlvbnMpLFxuICBzdG9wOiAoKSA9PiBpbnZva2VDaGFubmVsKCdkZXNrdG9wLWNvbnRyb2w6c3RvcCcpLFxuICBwZWVrOiAob3B0aW9ucykgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnBlZWsnLCBvcHRpb25zKSxcbiAgb2JzZXJ2ZTogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDpvYnNlcnZlJywgb3B0aW9ucyksXG4gIGFjdDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDphY3QnLCBvcHRpb25zKSxcbiAgd2FpdDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDp3YWl0Jywgb3B0aW9ucyksXG4gIHdpbmRvd3M6ICgpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDp3aW5kb3dzJyksXG4gIGZvY3VzOiAob3B0aW9ucykgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOmZvY3VzJywgb3B0aW9ucyksXG4gIHN0YXR1czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnN0YXR1cycpLFxuICBwYXVzZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnBhdXNlJyksXG4gIHJlc3VtZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnJlc3VtZScpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnZGVza3RvcENvbnRyb2wnLCBkZXNrdG9wQ29udHJvbEFwaSlcblxuY29uc3QgZGF0YUV4cG9ydEFwaTogRGF0YUV4cG9ydEFwaSA9IHtcbiAgc2F2ZTogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ2RhdGEtZXhwb3J0OnNhdmUnLCBwYXlsb2FkKSxcbiAgZG93bmxvYWRzRGlyZWN0b3J5OiAoKSA9PiBpbnZva2VDaGFubmVsKCdkYXRhLWV4cG9ydDpkb3dubG9hZHMtZGlyZWN0b3J5JyksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdkYXRhRXhwb3J0JywgZGF0YUV4cG9ydEFwaSlcblxuY29uc3Qgc291bFRvb2xzQXBpOiBTb3VsVG9vbHNBcGkgPSB7XG4gIHJlYWQ6IChhZ2VudE5hbWU6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnc291bDpyZWFkJywgYWdlbnROYW1lKSxcbiAgd3JpdGU6IChhZ2VudE5hbWU6IHN0cmluZywgY29udGVudDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NvdWw6d3JpdGUnLCB7IGFnZW50TmFtZSwgY29udGVudCB9KSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3NvdWxUb29scycsIHNvdWxUb29sc0FwaSlcblxuY29uc3QgdGFza1J1bm5lckFwaTogVGFza1J1bm5lckFwaSA9IHtcbiAgcnVuOiAocGF5bG9hZCkgPT4gaW52b2tlQ2hhbm5lbCgndGFzazpydW4tc2NyaXB0JywgcGF5bG9hZCksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCd0YXNrUnVubmVyJywgdGFza1J1bm5lckFwaSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgndGVybWluYWxUb29scycsIHtcbiAgdG9vbDogKG5hbWU6IHN0cmluZywgYXJnczogdW5rbm93bikgPT4gaW52b2tlQ2hhbm5lbCgndGVybWluYWw6dG9vbCcsIG5hbWUsIGFyZ3MpLFxuICBjYW5jZWw6ICgpID0+IGludm9rZUNoYW5uZWwoJ3Rlcm1pbmFsOmNhbmNlbCcpLFxufSlcblxuY29uc3QgcGF5bWVudFdpbmRvd0FwaTogUGF5bWVudFdpbmRvd0FwaSA9IHtcbiAgb3BlbjogKHVybDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCdwYXltZW50Om9wZW4nLCB1cmwpLFxuICBjbG9zZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgncGF5bWVudDpjbG9zZScpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgncGF5bWVudFdpbmRvdycsIHBheW1lbnRXaW5kb3dBcGkpXG5cbmNvbnN0IHdlY2hhdExvZ2luV2luZG93QXBpOiBXZWNoYXRMb2dpbldpbmRvd0FwaSA9IHtcbiAgb3BlbjogKHVybDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQtbG9naW46b3BlbicsIHVybCksXG4gIGNsb3NlOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQtbG9naW46Y2xvc2UnKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3dlY2hhdExvZ2luV2luZG93Jywgd2VjaGF0TG9naW5XaW5kb3dBcGkpXG5cbmNvbnN0IHNldHRpbmdzV2luZG93QXBpOiBTZXR0aW5nc1dpbmRvd0FwaSA9IHtcbiAgb3BlbjogKGtleT86IHN0cmluZywgdGhlbWVNb2RlPzogJ2xpZ2h0JyB8ICdkYXJrJyB8ICdzeXN0ZW0nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXdpbmRvdzpvcGVuJywga2V5LCB0aGVtZU1vZGUpLFxuICBjbG9zZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtd2luZG93OmNsb3NlJyksXG4gIGJyb2FkY2FzdENoYW5nZTogKHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtd2luZG93OmNoYW5nZWQnLCBwYXlsb2FkKSxcbiAgb25DaGFuZ2U6IChjYWxsYmFjazogKHBheWxvYWQ6IHVua25vd24pID0+IHZvaWQpID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+IGNhbGxiYWNrKHBheWxvYWQpXG4gICAgb25DaGFubmVsKCdzZXR0aW5ncy13aW5kb3c6Y2hhbmdlZCcsIGxpc3RlbmVyKVxuICAgIHJldHVybiAoKSA9PiBvZmZDaGFubmVsKCdzZXR0aW5ncy13aW5kb3c6Y2hhbmdlZCcsIGxpc3RlbmVyKVxuICB9LFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnc2V0dGluZ3NXaW5kb3cnLCBzZXR0aW5nc1dpbmRvd0FwaSlcblxuY29uc3QgcmVmZXJlbmNlUGlja2VyV2luZG93QXBpOiBSZWZlcmVuY2VQaWNrZXJXaW5kb3dBcGkgPSB7XG4gIG9wZW46ICh0eXBlPzogc3RyaW5nLCBtdWx0aT86IGJvb2xlYW4pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6b3BlbicsIHR5cGUsIG11bHRpID09PSB0cnVlKSxcbiAgY2xvc2U6ICgpID0+IGludm9rZUNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OmNsb3NlJyksXG4gIHNlbGVjdDogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdCcsIHBheWxvYWQpLFxuICBvblNlbGVjdGVkOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdGVkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdGVkJywgbGlzdGVuZXIpXG4gIH0sXG4gIHJlbW92ZTogKHR5cGU6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6cmVtb3ZlJywgdHlwZSksXG4gIG9uUmVtb3ZlZDogKGNhbGxiYWNrKSA9PiB7XG4gICAgY29uc3QgbGlzdGVuZXIgPSAoX2V2ZW50OiB1bmtub3duLCBwYXlsb2FkOiB1bmtub3duKSA9PlxuICAgICAgY2FsbGJhY2socGF5bG9hZCBhcyBQYXJhbWV0ZXJzPHR5cGVvZiBjYWxsYmFjaz5bMF0pXG4gICAgb25DaGFubmVsKCdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpyZW1vdmVkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnJlbW92ZWQnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3JlZmVyZW5jZVBpY2tlcldpbmRvdycsIHJlZmVyZW5jZVBpY2tlcldpbmRvd0FwaSlcblxuY29uc3Qgdm9pY2VDYWxsV2luZG93QXBpOiBWb2ljZUNhbGxXaW5kb3dBcGkgPSB7XG4gIG9wZW46IChvcHRpb25zKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpvcGVuJywgb3B0aW9ucyksXG4gIGhhbmd1cDogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93Omhhbmd1cCcsIHBheWxvYWQpLFxuICBzeW5jU3RhdGU6IChzdGF0ZSkgPT4gaW52b2tlQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6c3RhdGUnLCBzdGF0ZSksXG4gIG1pbmltaXplOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzptaW5pbWl6ZScpLFxuICBjbG9zZVNlbGY6IChwYXlsb2FkKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpjbG9zZScsIHBheWxvYWQpLFxuICBnZXRBbHdheXNPblRvcDogKCkgPT4gaW52b2tlQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6Z2V0LWFsd2F5cy1vbi10b3AnKSxcbiAgc2V0QWx3YXlzT25Ub3A6ICh2YWx1ZSkgPT5cbiAgICBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpzZXQtYWx3YXlzLW9uLXRvcCcsIHZhbHVlKSxcbiAgb25DbG9zZWQ6IChjYWxsYmFjaykgPT4ge1xuICAgIGNvbnN0IGxpc3RlbmVyID0gKF9ldmVudDogdW5rbm93biwgcGF5bG9hZDogdW5rbm93bikgPT5cbiAgICAgIGNhbGxiYWNrKHBheWxvYWQgYXMgUGFyYW1ldGVyczx0eXBlb2YgY2FsbGJhY2s+WzBdKVxuICAgIG9uQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6Y2xvc2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OmNsb3NlZCcsIGxpc3RlbmVyKVxuICB9LFxuICBvblN0YXRlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJywgbGlzdGVuZXIpXG4gIH0sXG4gIG9uU3dpdGNoOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN3aXRjaCcsIGxpc3RlbmVyKVxuICAgIHJldHVybiAoKSA9PiBvZmZDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpzd2l0Y2gnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3ZvaWNlQ2FsbFdpbmRvdycsIHZvaWNlQ2FsbFdpbmRvd0FwaSlcblxuY29uc3Qgdm9pY2VSZWFsdGltZUFwaTogVm9pY2VSZWFsdGltZUFwaSA9IHtcbiAgc3RhcnQ6IChvcHRpb25zKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpzdGFydCcsIG9wdGlvbnMpLFxuICBzdG9wOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpzdG9wJyksXG4gIG11dGU6ICgpID0+IGludm9rZUNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOm11dGUnKSxcbiAgdW5tdXRlOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTp1bm11dGUnKSxcbiAgY2FuY2VsOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpjYW5jZWwnKSxcbiAgc2VuZEF1ZGlvOiAocGNtQmFzZTY0KSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTphdWRpbycsIHBjbUJhc2U2NCksXG4gIHNlbmRUb29sUmVzdWx0OiAocGF5bG9hZCkgPT5cbiAgICBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTp0b29sLXJlc3VsdCcsIHBheWxvYWQpLFxuICBvbkV2ZW50OiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOmV2ZW50JywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOmV2ZW50JywgbGlzdGVuZXIpXG4gIH0sXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCd2b2ljZVJlYWx0aW1lJywgdm9pY2VSZWFsdGltZUFwaSlcblxuY29uc3QgZXh0ZXJuYWxCcm93c2VyQXBpOiBFeHRlcm5hbEJyb3dzZXJBcGkgPSB7XG4gIGV4ZWN1dGU6IChhY3Rpb24sIGFyZ3MgPSB7fSkgPT5cbiAgICBpbnZva2VDaGFubmVsKCdleHRlcm5hbC1icm93c2VyOmV4ZWN1dGUnLCBhY3Rpb24sIGFyZ3MpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnZXh0ZXJuYWxCcm93c2VyJywgZXh0ZXJuYWxCcm93c2VyQXBpKVxuXG5jb25zdCBtZW1vcnlOb3Rlc0FwaTogTWVtb3J5Tm90ZXNBcGkgPSB7XG4gIGxpc3Q6ICgpID0+IGludm9rZUNoYW5uZWwoJ21lbW9yeS1ub3RlczpsaXN0JyksXG4gIHNhdmU6IChpbnB1dDogU2F2ZUxvY2FsTWVtb3J5SW5wdXQpID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOnNhdmUnLCBpbnB1dCksXG4gIGNvbnRleHQ6IChxdWVyeT86IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdtZW1vcnktbm90ZXM6Y29udGV4dCcsIHF1ZXJ5KSxcbiAgcmVhZEJ5VGl0bGU6ICh0aXRsZTogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ21lbW9yeS1ub3RlczpyZWFkLWJ5LXRpdGxlJywgdGl0bGUpLFxuICByZW1vdmU6IChpZDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCdtZW1vcnktbm90ZXM6cmVtb3ZlJywgaWQpLFxuICBjbGVhcjogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOmNsZWFyJyksXG4gIG9wZW5WYXVsdDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOm9wZW4tdmF1bHQnKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ21lbW9yeU5vdGVzJywgbWVtb3J5Tm90ZXNBcGkpXG5cbmNvbnN0IHNldHRpbmdzU3RvcmFnZUFwaTogU2V0dGluZ3NTdG9yYWdlQXBpID0ge1xuICBsb2FkU2V0dGluZ3M6ICgpID0+IGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXN0b3JhZ2U6bG9hZC1zZXR0aW5ncycpLFxuICBzYXZlU2V0dGluZ3M6IChzZXR0aW5nczogdW5rbm93bikgPT5cbiAgICBpbnZva2VDaGFubmVsKCdzZXR0aW5ncy1zdG9yYWdlOnNhdmUtc2V0dGluZ3MnLCBzZXR0aW5ncyksXG4gIGxvYWRNZW1vcmllczogKCkgPT4gaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtc3RvcmFnZTpsb2FkLW1lbW9yaWVzJyksXG4gIHNhdmVNZW1vcmllczogKG1lbW9yaWVzOiB1bmtub3duW10pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtc3RvcmFnZTpzYXZlLW1lbW9yaWVzJywgbWVtb3JpZXMpLFxuICBnZXRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXN0b3JhZ2U6c3RhdHVzJyksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdzZXR0aW5nc1N0b3JhZ2UnLCBzZXR0aW5nc1N0b3JhZ2VBcGkpXG5cbi8qKiDoh6rlu7rkvpvlupTllYbnmoTov57pgJrmgKfmjqLmtYvvvJrmuLLmn5Pov5vnqIvlj5HkuI3kuobot6jln5/or7fmsYLvvIzotbDkuLvov5vnqIsgKi9cbmNvbnN0IG1vZGVsUHJvdmlkZXJBcGk6IE1vZGVsUHJvdmlkZXJBcGkgPSB7XG4gIHByb2JlOiAoaW5wdXQpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLXByb3ZpZGVyOnByb2JlJywgaW5wdXQpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnbW9kZWxQcm92aWRlcicsIG1vZGVsUHJvdmlkZXJBcGkpXG5cbi8qKiDoh6rlu7rmqKHlnosgS2V5IOWPquWtmOWcqOacrOacuu+8jOa4suafk+i/m+eoi+WPquaLv+aRmOimgSAqL1xuY29uc3QgbW9kZWxLZXlzQXBpOiBNb2RlbEtleXNBcGkgPSB7XG4gIGdldDogKHByb3ZpZGVySWQpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLWtleXM6Z2V0JywgcHJvdmlkZXJJZCksXG4gIHNldDogKHByb3ZpZGVySWQsIGtleXMpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLWtleXM6c2V0JywgcHJvdmlkZXJJZCwga2V5cyksXG4gIHN0YXR1czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbW9kZWwta2V5czpzdGF0dXMnKSxcbiAgcmVtb3ZlOiAocHJvdmlkZXJJZCkgPT4gaW52b2tlQ2hhbm5lbCgnbW9kZWwta2V5czpyZW1vdmUnLCBwcm92aWRlcklkKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ21vZGVsS2V5cycsIG1vZGVsS2V5c0FwaSlcblxuLyoqIOeZu+W9leS7pOeJjOWPquWtmOS4u+i/m+eoiyBzYWZlU3RvcmFnZSDlr4bmlofvvIzmuLLmn5PlsYLlkK/liqjml7bliqDovb3ov5vlhoXlrZjnvJPlrZggKi9cbmNvbnN0IGF1dGhUb2tlbnNBcGk6IEF1dGhUb2tlbnNBcGkgPSB7XG4gIGdldDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnYXV0aC10b2tlbnM6Z2V0JyksXG4gIHNldDogKHBhcnRpYWwpID0+IGludm9rZUNoYW5uZWwoJ2F1dGgtdG9rZW5zOnNldCcsIHBhcnRpYWwpLFxuICBjbGVhcjogKCkgPT4gaW52b2tlQ2hhbm5lbCgnYXV0aC10b2tlbnM6Y2xlYXInKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2F1dGhUb2tlbnMnLCBhdXRoVG9rZW5zQXBpKVxuXG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdza2lsbFRvb2xzJywge1xuICBzYXZlTG9jYWw6IChwYXlsb2FkOiBMb2NhbFNraWxsUGF5bG9hZCwgdXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsOnNhdmUtbG9jYWwnLCBwYXlsb2FkLCB1c2VyVWlkKSxcbiAgZGVsZXRlTG9jYWw6IChza2lsbElkOiBudW1iZXIsIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbDpkZWxldGUtbG9jYWwnLCBza2lsbElkLCB1c2VyVWlkKSxcbiAgZ2V0Um9vdDogKHVzZXJVaWQ6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnc2tpbGw6Z2V0LXJvb3QnLCB1c2VyVWlkKSxcbiAgcHJ1bmVMb2NhbDogKGtlZXBTa2lsbElkczogbnVtYmVyW10sIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbDpwcnVuZS1sb2NhbCcsIGtlZXBTa2lsbElkcywgdXNlclVpZCksXG4gIHJ1bjogKHJlcXVlc3Q6IHVua25vd24pID0+IGludm9rZUNoYW5uZWwoJ3NraWxsOnJ1bicsIHJlcXVlc3QpLFxuICBnZXRSZWdpc3RyeTogKHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbC1yZWdpc3RyeTpnZXQnLCB1c2VyVWlkKSxcbiAgcmVmcmVzaFJlZ2lzdHJ5OiAodXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OnJlZnJlc2gnLCB1c2VyVWlkKSxcbiAgbG9hZFJlZ2lzdHJ5U2tpbGw6IChza2lsbElkOiBzdHJpbmcsIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbC1yZWdpc3RyeTpsb2FkJywgc2tpbGxJZCwgdXNlclVpZCksXG4gIHJlYWRTa2lsbFJlc291cmNlOiAoc2tpbGxJZDogc3RyaW5nLCByZWxhdGl2ZVBhdGg6IHN0cmluZywgdXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OnJlYWQtcmVzb3VyY2UnLCBza2lsbElkLCByZWxhdGl2ZVBhdGgsIHVzZXJVaWQpLFxuICBvblJlZ2lzdHJ5Q2hhbmdlZDogKGNhbGxiYWNrOiAoY2hhbmdlOiBTa2lsbFJlZ2lzdHJ5Q2hhbmdlKSA9PiB2b2lkKSA9PiB7XG4gICAgY29uc3QgbGlzdGVuZXIgPSAoX2V2ZW50OiBFbGVjdHJvbi5JcGNSZW5kZXJlckV2ZW50LCBjaGFuZ2U6IFNraWxsUmVnaXN0cnlDaGFuZ2UpID0+XG4gICAgICBjYWxsYmFjayhjaGFuZ2UpXG4gICAgb25DaGFubmVsKCdza2lsbC1yZWdpc3RyeTpjaGFuZ2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OmNoYW5nZWQnLCBsaXN0ZW5lcilcbiAgfSxcbiAgc3luY1N5c3RlbVBsdWdpbnM6IChcbiAgICBwbHVnaW5zOiBTeXN0ZW1QbHVnaW5Ta2lsbFBheWxvYWRbXSxcbiAgICB1c2VyVWlkOiBzdHJpbmcsXG4gICkgPT4gaW52b2tlQ2hhbm5lbCgnc2tpbGw6c3luYy1zeXN0ZW0tcGx1Z2lucycsIHBsdWdpbnMsIHVzZXJVaWQpLFxufSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnd2ViVG9vbHMnLCB7XG4gIHRvb2w6IChuYW1lOiBzdHJpbmcsIGFyZ3M6IHVua25vd24pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2ViOnRvb2wnLCBuYW1lLCBhcmdzKSxcbn0pXG5cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2ZpbGVUb29scycsIHtcbiAgZ2V0UGF0aEZvckZpbGU6IChmaWxlOiBGaWxlKSA9PiB3ZWJVdGlscy5nZXRQYXRoRm9yRmlsZShmaWxlKSxcbn0pXG5cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2NhY2hlVG9vbHMnLCB7XG4gIGNsZWFyOiAoKSA9PiBpbnZva2VDaGFubmVsKCdjYWNoZTpjbGVhcicpLFxufSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnbm90aWZ5Jywge1xuICBpc1N1cHBvcnRlZDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbm90aWZ5OmlzLXN1cHBvcnRlZCcpLFxuICBzaG93OiAocGF5bG9hZDogdW5rbm93bikgPT4gaW52b2tlQ2hhbm5lbCgnbm90aWZ5OnNob3cnLCBwYXlsb2FkKSxcbiAgaW5jb21pbmc6IChwYXlsb2FkOiB1bmtub3duKSA9PiBzZW5kQ2hhbm5lbCgnbm90aWZ5OmluY29taW5nJywgcGF5bG9hZCksXG4gIHNldFVucmVhZENvdW50OiAoY291bnQ6IG51bWJlcikgPT5cbiAgICBzZW5kQ2hhbm5lbCgnbm90aWZ5OnNldC11bnJlYWQtY291bnQnLCBjb3VudCksXG4gIG9uQ2xpY2tlZDogKGNhbGxiYWNrOiAocGF5bG9hZDogdW5rbm93bikgPT4gdm9pZCkgPT4ge1xuICAgIGNvbnN0IGxpc3RlbmVyID0gKF9ldmVudDogdW5rbm93biwgcGF5bG9hZDogdW5rbm93bikgPT4gY2FsbGJhY2socGF5bG9hZClcbiAgICBvbkNoYW5uZWwoJ25vdGlmaWNhdGlvbjpjbGlja2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ25vdGlmaWNhdGlvbjpjbGlja2VkJywgbGlzdGVuZXIpXG4gIH0sXG59KVxuXG5jb25zdCB3ZWNoYXRHYXRld2F5QXBpOiBXZWNoYXRHYXRld2F5QXBpID0ge1xuICBnZXRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpnZXQtc3RhdHVzJyksXG4gIHN0YXJ0QmluZDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnN0YXJ0LWJpbmQnKSxcbiAgcG9sbEJpbmRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpwb2xsLXN0YXR1cycpLFxuICBjYW5jZWxCaW5kOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQ6Y2FuY2VsLWJpbmQnKSxcbiAgdW5iaW5kOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQ6dW5iaW5kJyksXG4gIGdldEJpbmRDcmVkZW50aWFsczogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OmdldC1iaW5kLWNyZWRlbnRpYWxzJyksXG4gIGJpbmRQbGF0Zm9ybUFjY291bnQ6IChwYXJhbXMpID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2VjaGF0OmJpbmQtcGxhdGZvcm0tYWNjb3VudCcsIHBhcmFtcyksXG4gIHN0YXJ0UG9sbGluZzogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnN0YXJ0LXBvbGxpbmcnKSxcbiAgc3RvcFBvbGxpbmc6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpzdG9wLXBvbGxpbmcnKSxcbiAgc2V0U2VydmVyTWFuYWdlZDogKGVuYWJsZWQ6IGJvb2xlYW4pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnNldC1zZXJ2ZXItbWFuYWdlZCcsIGVuYWJsZWQpLFxuICBzZW5kTWVzc2FnZTogKHRvOiBzdHJpbmcsIHRleHQ6IHN0cmluZywgY29udGV4dFRva2VuPzogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3dlY2hhdDpzZW5kJywgdG8sIHRleHQsIGNvbnRleHRUb2tlbiksXG4gIGxpc3RDaGF0czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0Omxpc3QtY2hhdHMnKSxcbiAgb25NZXNzYWdlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIG1lc3NhZ2U6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhtZXNzYWdlIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3dlY2hhdDptZXNzYWdlJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3dlY2hhdDptZXNzYWdlJywgbGlzdGVuZXIpXG4gIH0sXG4gIG9uU3RhdHVzQ2hhbmdlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHN0YXR1czogdW5rbm93bikgPT5cbiAgICAgIGNhbGxiYWNrKHN0YXR1cyBhcyBQYXJhbWV0ZXJzPHR5cGVvZiBjYWxsYmFjaz5bMF0pXG4gICAgb25DaGFubmVsKCd3ZWNoYXQ6c3RhdHVzJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3dlY2hhdDpzdGF0dXMnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3dlY2hhdEdhdGV3YXknLCB3ZWNoYXRHYXRld2F5QXBpKVxuXG4vLyAtLS0tLS0tLS0gUHJlbG9hZCBzY3JpcHRzIGxvYWRpbmcgLS0tLS0tLS0tXG5mdW5jdGlvbiBkb21SZWFkeShjb25kaXRpb246IERvY3VtZW50UmVhZHlTdGF0ZVtdID0gWydjb21wbGV0ZScsICdpbnRlcmFjdGl2ZSddKSB7XG4gIHJldHVybiBuZXcgUHJvbWlzZShyZXNvbHZlID0+IHtcbiAgICBpZiAoY29uZGl0aW9uLmluY2x1ZGVzKGRvY3VtZW50LnJlYWR5U3RhdGUpKSB7XG4gICAgICByZXNvbHZlKHRydWUpXG4gICAgfSBlbHNlIHtcbiAgICAgIGRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3JlYWR5c3RhdGVjaGFuZ2UnLCAoKSA9PiB7XG4gICAgICAgIGlmIChjb25kaXRpb24uaW5jbHVkZXMoZG9jdW1lbnQucmVhZHlTdGF0ZSkpIHtcbiAgICAgICAgICByZXNvbHZlKHRydWUpXG4gICAgICAgIH1cbiAgICAgIH0pXG4gICAgfVxuICB9KVxufVxuXG5jb25zdCBzYWZlRE9NID0ge1xuICBhcHBlbmQocGFyZW50OiBIVE1MRWxlbWVudCwgY2hpbGQ6IEhUTUxFbGVtZW50KSB7XG4gICAgaWYgKCFBcnJheS5mcm9tKHBhcmVudC5jaGlsZHJlbikuZmluZChlID0+IGUgPT09IGNoaWxkKSkge1xuICAgICAgcmV0dXJuIHBhcmVudC5hcHBlbmRDaGlsZChjaGlsZClcbiAgICB9XG4gIH0sXG4gIHJlbW92ZShwYXJlbnQ6IEhUTUxFbGVtZW50LCBjaGlsZDogSFRNTEVsZW1lbnQpIHtcbiAgICBpZiAoQXJyYXkuZnJvbShwYXJlbnQuY2hpbGRyZW4pLmZpbmQoZSA9PiBlID09PSBjaGlsZCkpIHtcbiAgICAgIHJldHVybiBwYXJlbnQucmVtb3ZlQ2hpbGQoY2hpbGQpXG4gICAgfVxuICB9LFxufVxuXG4vKipcbiAqIGh0dHBzOi8vdG9iaWFzYWhsaW4uY29tL3NwaW5raXRcbiAqIGh0dHBzOi8vY29ubm9yYXRoZXJ0b24uY29tL2xvYWRlcnNcbiAqIGh0dHBzOi8vcHJvamVjdHMubHVrZWhhYXMubWUvY3NzLWxvYWRlcnNcbiAqIGh0dHBzOi8vbWF0ZWprdXN0ZWMuZ2l0aHViLmlvL1NwaW5UaGF0U2hpdFxuICovXG5mdW5jdGlvbiB1c2VMb2FkaW5nKCkge1xuICBjb25zdCBjbGFzc05hbWUgPSBgYXBwLWxvYWRpbmdgXG4gIGxldCB0aXRsZVRleHQgPSAnMGkwJ1xuICB0cnkge1xuICAgIHRpdGxlVGV4dCA9XG4gICAgICB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oJ3N5c3RlbS1jb25maWctbG9hZGluZy10ZXh0JykgfHxcbiAgICAgIHdpbmRvdy5sb2NhbFN0b3JhZ2UuZ2V0SXRlbSgnc3lzdGVtLWNvbmZpZy1zaXRlLW5hbWUnKSB8fFxuICAgICAgdGl0bGVUZXh0XG4gIH0gY2F0Y2gge1xuICAgIC8vIGxvY2FsU3RvcmFnZSDkuI3lj6/nlKjml7bkv53nlZnpu5jorqTkuqflk4HlkI1cbiAgfVxuXG4gIC8vIOminOiJsuS4jiBzcmMvdGhlbWUuY3NzIOS/neaMgeS4gOiHtO+8mmxvYWRpbmcg5ZyoIFJlYWN0IC8gdGhlbWUuY3NzIOWKoOi9veWJjeWwseaYvuekuu+8jFxuICAvLyDmi7/kuI3liLDkuLvpopggQ1NTIOWPmOmHj++8jOWboOatpOi/memHjOWGhee9ruS6ri/mmpfkuKTlpZflgLzvvIzpnaAgLmRhcmsg5YiH5o2i44CCXG4gIC8vIOaUueS4u+mimOiJsuaXtuivt+WQjOatpSB0aGVtZS5jc3Mg55qEIC0tY29sb3ItYWNjZW50IC8gLS1jb2xvci1iZy1wcmltYXJ5IC8gLS1jb2xvci10ZXh0LXByaW1hcnnjgIJcbiAgY29uc3Qgc3R5bGVDb250ZW50ID0gYFxuLmFwcC1sb2FkaW5nLXdyYXAge1xuICAtLWxhLWJnOiAjZjVmN2ZhO1xuICAtLWxhLXRleHQ6ICMxNDE4MWY7XG4gIC0tbGEtYWNjZW50OiAjMTZhMzRhO1xuICAtLWxhLXNoYWRvdzogcmdiYSgyMiwgMTYzLCA3NCwgMC4zOCk7XG4gIHBvc2l0aW9uOiBmaXhlZDtcbiAgdG9wOiAwO1xuICBsZWZ0OiAwO1xuICB3aWR0aDogMTAwdnc7XG4gIGhlaWdodDogMTAwdmg7XG4gIGRpc3BsYXk6IGZsZXg7XG4gIGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47XG4gIGFsaWduLWl0ZW1zOiBjZW50ZXI7XG4gIGp1c3RpZnktY29udGVudDogY2VudGVyO1xuICBiYWNrZ3JvdW5kOiB2YXIoLS1sYS1iZyk7XG4gIGNvbG9yOiB2YXIoLS1sYS10ZXh0KTtcbiAgYm9yZGVyLXJhZGl1czogMTBweDtcbiAgei1pbmRleDogOTk5OTk7XG59XG4uYXBwLWxvYWRpbmctd3JhcC5kYXJrIHtcbiAgLS1sYS1iZzogIzBmMTExNTtcbiAgLS1sYS10ZXh0OiAjZThlY2YyO1xuICAtLWxhLWFjY2VudDogIzIyYzU1ZTtcbiAgLS1sYS1zaGFkb3c6IHJnYmEoMzQsIDE5NywgOTQsIDAuMzgpO1xufVxuLiR7Y2xhc3NOYW1lfSB7XG4gIHBvc2l0aW9uOiByZWxhdGl2ZTtcbiAgd2lkdGg6IDQ4cHg7XG4gIGhlaWdodDogNDhweDtcbn1cbi4ke2NsYXNzTmFtZX06OmJlZm9yZSB7XG4gIHBvc2l0aW9uOiBhYnNvbHV0ZTtcbiAgdG9wOiA2MHB4O1xuICBsZWZ0OiAwO1xuICB3aWR0aDogNDhweDtcbiAgaGVpZ2h0OiA1cHg7XG4gIGNvbnRlbnQ6ICcnO1xuICBiYWNrZ3JvdW5kOiB2YXIoLS1sYS1zaGFkb3cpO1xuICBib3JkZXItcmFkaXVzOiA1MCU7XG4gIGFuaW1hdGlvbjogYXBwLWxvYWRpbmctc2hhZG93IDAuNXMgbGluZWFyIGluZmluaXRlO1xufVxuLiR7Y2xhc3NOYW1lfTo6YWZ0ZXIge1xuICBwb3NpdGlvbjogYWJzb2x1dGU7XG4gIHRvcDogMDtcbiAgbGVmdDogMDtcbiAgd2lkdGg6IDEwMCU7XG4gIGhlaWdodDogMTAwJTtcbiAgY29udGVudDogJyc7XG4gIGJhY2tncm91bmQ6IHZhcigtLWxhLWFjY2VudCk7XG4gIGJvcmRlci1yYWRpdXM6IDRweDtcbiAgYW5pbWF0aW9uOiBhcHAtbG9hZGluZy1qdW1wIDAuNXMgbGluZWFyIGluZmluaXRlO1xufVxuLmFwcC1sb2FkaW5nLXRpdGxlIHtcbiAgbWFyZ2luLXRvcDogNjZweDtcbiAgZm9udC1zaXplOiAyMnB4O1xuICBmb250LXdlaWdodDogNjAwO1xuICBsZXR0ZXItc3BhY2luZzogMDtcbn1cbkBrZXlmcmFtZXMgYXBwLWxvYWRpbmctanVtcCB7XG4gIDE1JSB7IGJvcmRlci1ib3R0b20tcmlnaHQtcmFkaXVzOiAzcHg7IH1cbiAgMjUlIHsgdHJhbnNmb3JtOiB0cmFuc2xhdGVZKDlweCkgcm90YXRlKDIyLjVkZWcpOyB9XG4gIDUwJSB7XG4gICAgYm9yZGVyLWJvdHRvbS1yaWdodC1yYWRpdXM6IDQwcHg7XG4gICAgdHJhbnNmb3JtOiB0cmFuc2xhdGVZKDE4cHgpIHNjYWxlKDEsIDAuOSkgcm90YXRlKDQ1ZGVnKTtcbiAgfVxuICA3NSUgeyB0cmFuc2Zvcm06IHRyYW5zbGF0ZVkoOXB4KSByb3RhdGUoNjcuNWRlZyk7IH1cbiAgMTAwJSB7IHRyYW5zZm9ybTogdHJhbnNsYXRlWSgwKSByb3RhdGUoOTBkZWcpOyB9XG59XG5Aa2V5ZnJhbWVzIGFwcC1sb2FkaW5nLXNoYWRvdyB7XG4gIDAlLCAxMDAlIHsgdHJhbnNmb3JtOiBzY2FsZSgxLCAxKTsgfVxuICA1MCUgeyB0cmFuc2Zvcm06IHNjYWxlKDEuMiwgMSk7IH1cbn1cbiAgICBgXG4gIGNvbnN0IG9TdHlsZSA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ3N0eWxlJylcbiAgY29uc3Qgb0RpdiA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpXG4gIGNvbnN0IG9Mb2FkZXIgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdkaXYnKVxuICBjb25zdCBvVGl0bGUgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdkaXYnKVxuXG4gIG9TdHlsZS5pZCA9ICdhcHAtbG9hZGluZy1zdHlsZSdcbiAgb1N0eWxlLmlubmVySFRNTCA9IHN0eWxlQ29udGVudFxuICBvRGl2LmNsYXNzTmFtZSA9ICdhcHAtbG9hZGluZy13cmFwJ1xuICBvTG9hZGVyLmNsYXNzTmFtZSA9IGNsYXNzTmFtZVxuICBvVGl0bGUuY2xhc3NOYW1lID0gJ2FwcC1sb2FkaW5nLXRpdGxlJ1xuICBvVGl0bGUudGV4dENvbnRlbnQgPSB0aXRsZVRleHRcbiAgb0Rpdi5hcHBlbmQob0xvYWRlciwgb1RpdGxlKVxuXG4gIC8vIOWPquWcqOa4suafk+i/m+eoi+mmluasoeWKoOi9ve+8iD0g5bqU55So5ZCv5Yqo77yJ5pe25pi+56S677ya5Yi35pawIC8gZGV2IHNlcnZlciBITVIg5pW06aG16YeN6L29XG4gIC8vIOS8mumHjeaWsOaJp+ihjCBwcmVsb2Fk77yM5L2G5ZCM5LiA5LiqIHRhYiDnmoQgc2Vzc2lvblN0b3JhZ2Ug5LuN5Zyo77yM5o2u5q2k6Lez6L+H44CCXG4gIC8vIOW6lOeUqOecn+ato+mHjeWQr+WQjum7mOiupCBzZXNzaW9u77yI6Z2eIHBlcnNpc3TvvInmuIXnqbrvvIzmoIforrDmtojlpLHvvIxsb2FkaW5nIOmHjeaWsOWHuueOsOOAglxuICBjb25zdCBTSE9XTl9LRVkgPSAnYXBwLWxvYWRpbmctc2hvd24nXG4gIHJldHVybiB7XG4gICAgYXBwZW5kTG9hZGluZygpIHtcbiAgICAgIC8vIOeLrOeri+ezu+e7n+iuvue9rueql+WPo+S4jeaYr+OAjOW6lOeUqOWQr+WKqOOAje+8jOS4jeivpemXquWQr+WKqOeUu+mdouOAglxuICAgICAgLy8g5q+P5LiqIEJyb3dzZXJXaW5kb3cg5pyJ54us56uL55qEIHNlc3Npb25TdG9yYWdl77yM5YWJ6Z2g5qCH6K6w5oum5LiN5L2P44CCXG4gICAgICB0cnkge1xuICAgICAgICBpZiAoXG4gICAgICAgICAgd2luZG93LmxvY2F0aW9uLmhhc2guc3RhcnRzV2l0aCgnIy9zZXR0aW5ncy13aW5kb3cnKSB8fFxuICAgICAgICAgIHdpbmRvdy5sb2NhdGlvbi5oYXNoLnN0YXJ0c1dpdGgoJyMvcmVmZXJlbmNlLXBpY2tlci13aW5kb3cnKVxuICAgICAgICApIHtcbiAgICAgICAgICByZXR1cm5cbiAgICAgICAgfVxuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIC8vIGxvY2F0aW9uIOW8guW4uOaXtue7p+e7rei1sOS4i+mdoueahOW4uOinhOWIpOWumlxuICAgICAgfVxuICAgICAgdHJ5IHtcbiAgICAgICAgaWYgKHdpbmRvdy5zZXNzaW9uU3RvcmFnZS5nZXRJdGVtKFNIT1dOX0tFWSkgPT09ICcxJykgcmV0dXJuXG4gICAgICAgIHdpbmRvdy5zZXNzaW9uU3RvcmFnZS5zZXRJdGVtKFNIT1dOX0tFWSwgJzEnKVxuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIC8vIHNlc3Npb25TdG9yYWdlIOS4jeWPr+eUqO+8iOmakOengeaooeW8j+etie+8ieaXtumAgOWbnuavj+asoemDveaYvuekuu+8jOS4jeW9seWTjeS4u+a1geeoi+OAglxuICAgICAgfVxuICAgICAgLy8g5Li76aKY5Yik5pat5b+F6aG75pS+5ZyoIGRvbVJlYWR5IOS5i+WQju+8mnByZWxvYWQg5pep5LqOIGluZGV4Lmh0bWwg55qE5ZCM5q2l5Li76aKY6ISa5pys77yMXG4gICAgICAvLyDlnKjmqKHlnZfpobblsYLor7sgZG9jdW1lbnRFbGVtZW50IOeahCBkYXJrIGNsYXNzIOS4gOWumuivu+S4jeWIsO+8jOaal+iJsuS4u+mimOS8muaYvuekuuaIkOS6ruiJsuOAglxuICAgICAgaWYgKGRvY3VtZW50LmRvY3VtZW50RWxlbWVudD8uY2xhc3NMaXN0LmNvbnRhaW5zKCdkYXJrJykpIHtcbiAgICAgICAgb0Rpdi5jbGFzc0xpc3QuYWRkKCdkYXJrJylcbiAgICAgIH1cbiAgICAgIHNhZmVET00uYXBwZW5kKGRvY3VtZW50LmhlYWQsIG9TdHlsZSlcbiAgICAgIHNhZmVET00uYXBwZW5kKGRvY3VtZW50LmJvZHksIG9EaXYpXG4gICAgfSxcbiAgICByZW1vdmVMb2FkaW5nKCkge1xuICAgICAgc2FmZURPTS5yZW1vdmUoZG9jdW1lbnQuaGVhZCwgb1N0eWxlKVxuICAgICAgc2FmZURPTS5yZW1vdmUoZG9jdW1lbnQuYm9keSwgb0RpdilcbiAgICB9LFxuICB9XG59XG5cbi8vIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS1cblxuY29uc3QgeyBhcHBlbmRMb2FkaW5nLCByZW1vdmVMb2FkaW5nIH0gPSB1c2VMb2FkaW5nKClcbmRvbVJlYWR5KCkudGhlbihhcHBlbmRMb2FkaW5nKVxuXG53aW5kb3cub25tZXNzYWdlID0gKGV2KSA9PiB7XG4gIGlmIChldi5kYXRhPy5wYXlsb2FkID09PSAncmVtb3ZlTG9hZGluZycpIHJlbW92ZUxvYWRpbmcoKVxufVxuXG5zZXRUaW1lb3V0KHJlbW92ZUxvYWRpbmcsIDQ5OTkpXG5cblxuIl0sIm1hcHBpbmdzIjoiO0FBQUEsSUFBTSxFQUFFLGVBQWUsYUFBYSxhQUFhLFFBQVEsVUFBVTs7QUEwQ25FLElBQU0saUNBQWlCLElBQUksSUFBWTtDQUNyQztDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtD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