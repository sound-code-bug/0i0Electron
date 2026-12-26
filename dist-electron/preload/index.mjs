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

//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXgubWpzIiwibmFtZXMiOltdLCJzb3VyY2VzIjpbIi4uLy4uL2VsZWN0cm9uL3ByZWxvYWQvaW5kZXgudHMiXSwic291cmNlc0NvbnRlbnQiOlsiY29uc3QgeyBjb250ZXh0QnJpZGdlLCBpcGNSZW5kZXJlciwgd2ViVXRpbHMgfSA9IHJlcXVpcmUoJ2VsZWN0cm9uJykgYXMgdHlwZW9mIGltcG9ydCgnZWxlY3Ryb24nKVxuaW1wb3J0IHR5cGUgeyBXZWNoYXRHYXRld2F5QXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3dlY2hhdC1nYXRld2F5J1xuaW1wb3J0IHR5cGUge1xuICBMb2NhbFNraWxsUGF5bG9hZCxcbiAgU2tpbGxSZWdpc3RyeUNoYW5nZSxcbiAgU3lzdGVtUGx1Z2luU2tpbGxQYXlsb2FkLFxufSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvc2tpbGwtdG9vbHMnXG5pbXBvcnQgdHlwZSB7IEV4dGVybmFsQnJvd3NlckFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9leHRlcm5hbC1icm93c2VyJ1xuaW1wb3J0IHR5cGUge1xuICBNZW1vcnlOb3Rlc0FwaSxcbiAgU2F2ZUxvY2FsTWVtb3J5SW5wdXQsXG59IGZyb20gJy4uLy4uL3NyYy90eXBlcy9tZW1vcnktbm90ZXMnXG5pbXBvcnQgdHlwZSB7IFNldHRpbmdzU3RvcmFnZUFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9zZXR0aW5ncy1zdG9yYWdlJ1xuaW1wb3J0IHR5cGUgeyBQYXltZW50V2luZG93QXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3BheW1lbnQtd2luZG93J1xuaW1wb3J0IHR5cGUgeyBXZWNoYXRMb2dpbldpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy93ZWNoYXQtbG9naW4td2luZG93J1xuaW1wb3J0IHR5cGUgeyBTZXR0aW5nc1dpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9zZXR0aW5ncy13aW5kb3cnXG5pbXBvcnQgdHlwZSB7IE1vZGVsUHJvdmlkZXJBcGkgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvbW9kZWwtcHJvdmlkZXInXG5pbXBvcnQgdHlwZSB7IE1vZGVsS2V5c0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9tb2RlbC1rZXlzJ1xuaW1wb3J0IHR5cGUgeyBSZWZlcmVuY2VQaWNrZXJXaW5kb3dBcGkgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMvcmVmZXJlbmNlLXBpY2tlci13aW5kb3cnXG5pbXBvcnQgdHlwZSB7IFZvaWNlQ2FsbFdpbmRvd0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy92b2ljZS1jYWxsLXdpbmRvdydcbmltcG9ydCB0eXBlIHsgVm9pY2VSZWFsdGltZUFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy92b2ljZS1yZWFsdGltZSdcbmltcG9ydCB0eXBlIHsgRGF0YUV4cG9ydEFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9kYXRhLWV4cG9ydCdcbmltcG9ydCB0eXBlIHsgVGFza1J1bm5lckFwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy90YXNrLXJ1bm5lcidcbmltcG9ydCB0eXBlIHsgU291bFRvb2xzQXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL3NvdWwtdG9vbHMnXG5pbXBvcnQgdHlwZSB7IERlc2t0b3BDb250cm9sQXBpIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzL2Rlc2t0b3AtY29udHJvbCdcbmltcG9ydCB0eXBlIHsgQXV0aFRva2Vuc0FwaSB9IGZyb20gJy4uLy4uL3NyYy90eXBlcy9hdXRoLXRva2VucydcblxuLy8gLS0tLS0tLS0tIElQQyDpgJrpgZPnmb3lkI3ljZUgLS0tLS0tLS0tXG4vL1xuLy8g5Lik5bGC55m95ZCN5Y2V77yaXG4vLyAxLiDpgJrnlKggaXBjUmVuZGVyZXLvvIh3aW5kb3cuaXBjUmVuZGVyZXIuaW52b2tlL3NlbmQvb24vb2Zm77yJ5Y+q5pS+6KGMXG4vLyAgICDmuLLmn5PlsYIgc3JjIOmHjOWunumZheS7pemAmueUqOaWueW8j+iwg+eUqOeahOmAmumBk++8iEdFTkVSSUNfKu+8ieOAglxuLy8gICAg5YW35ZCNIEFQSSDkuJPlsZ7pgJrpgZPvvIh0ZXJtaW5hbDp0b29s44CBZGVza3RvcC1jb250cm9sOirjgIFtb2RlbC1rZXlzOipcbi8vICAgIOetieaVj+aEn+iDveWKm++8ieS4jeWGjeiDvee7j+mAmueUqOWFpeWPo+e7lei/h+WFt+WQjeWMheijheebtOaOpeiwg+eUqOOAglxuLy8gMi4g5pys5paH5Lu25YW35ZCNIEFQSe+8iHdpbmRvdy54eHjvvInlhoXpg6jotbAgTkFNRURfKiDnmb3lkI3ljZXvvJtcbi8vICAgIGludm9rZUNoYW5uZWwvc2VuZENoYW5uZWwvb25DaGFubmVsL29mZkNoYW5uZWwg5qCh6aqMXG4vLyAgICBOQU1FRCDiiKogR0VORVJJQ++8jOmAmueUqOWFpeWPo+mineWkluaUtue0p+WIsCBHRU5FUklD44CCXG4vLyDmlrDlop7kuLvov5vnqIvog73lipvml7blv4XpobvlkIzmraXnmbvorrDvvJrlhbflkI0gQVBJIOeUqOWIsOeahOi/myBOQU1FRF8q77yMXG4vLyDmuLLmn5PlsYLpgJrnlKjosIPnlKjnmoTov5sgR0VORVJJQ18q77yM5ZCm5YiZ5Lya5pS25Yiw5piO56Gu55qE4oCc5pyq5o6I5p2D4oCd6ZSZ6K+v44CCXG5cbi8qKiDmuLLmn5PlsYLpgJrnlKggaXBjUmVuZGVyZXIuaW52b2tlIOWunumZheS9v+eUqOeahOmAmumBk+OAgiAqL1xuY29uc3QgR0VORVJJQ19JTlZPS0UgPSBuZXcgU2V0PHN0cmluZz4oW1xuICAnYWRtaW46ZWxldmF0ZScsXG4gICdhZG1pbjpzdGF0dXMnLFxuICAnYXBwOmdldC12ZXJzaW9uJyxcbiAgJ2F1dGg6dXNlci1wcm9maWxlOnN5bmMnLFxuICAnYnJvd3NlcjpjbGVhci1zZXNzaW9uJyxcbiAgJ2NsaXBib2FyZDp3cml0ZS1pbWFnZScsXG4gICdpbWFnZTpkb3dubG9hZCcsXG4gICdpbWFnZTpyZWFkLWRhdGEtdXJsJyxcbiAgJ21lbW9yeTpsaXN0LWFnZW50cycsXG4gICdtZW1vcnk6bG9hZC1hZ2VudCcsXG4gICdtZW1vcnk6c2F2ZS1hZ2VudC1zb3VsJyxcbiAgJ2NoZWNrcG9pbnQ6c2F2ZScsXG4gICdjaGVja3BvaW50OmxvYWQnLFxuICAnY2hlY2twb2ludDpjbGVhcicsXG4gICdjb252ZXJzYXRpb24tbGlzdDpsb2FkJyxcbiAgJ2NvbnZlcnNhdGlvbi1saXN0OnNhdmUnLFxuICAnbWVzc2FnZS1jYWNoZTpjbGVhcicsXG4gICdtZXNzYWdlLWNhY2hlOmxvYWQnLFxuICAnbWVzc2FnZS1jYWNoZTpzYXZlJyxcbiAgJ3NvdWw6b3Blbi1yb290JyxcbiAgJ3VwZGF0ZTpjYW5jZWwtZG93bmxvYWQnLFxuICAndXBkYXRlOmNoZWNrJyxcbiAgJ3VwZGF0ZTppbnN0YWxsJyxcbiAgJ3VwZGF0ZTpsYXVuY2gtaW5zdGFsbGVkJyxcbiAgJ3VwZGF0ZTpzdGFydC1kb3dubG9hZCcsXG5dKVxuXG4vKiog5riy5p+T5bGC6YCa55SoIGlwY1JlbmRlcmVyLnNlbmQg5a6e6ZmF5L2/55So55qE6YCa6YGT44CCICovXG5jb25zdCBHRU5FUklDX1NFTkQgPSBuZXcgU2V0PHN0cmluZz4oW1xuICAnY2xpZW50LWNoYXQtdGltaW5nJyxcbl0pXG5cbi8qKiDmuLLmn5PlsYLpgJrnlKggaXBjUmVuZGVyZXIub24vb2ZmIOWunumZheiuoumYheeahOS6i+S7tumAmumBk+OAgiAqL1xuY29uc3QgR0VORVJJQ19FVkVOVF9DSEFOTkVMUyA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdhdXRoOnVzZXItcHJvZmlsZTpjaGFuZ2VkJyxcbiAgLy8g5riy5p+T5bGCIGFwaSDlsYLku6XpgJrnlKggaXBjUmVuZGVyZXIub24g6K6i6ZiF5Luk54mM5Y+Y5pu06YCa55+l77yI5peg6L296I2377yM5LuF6Kem5Y+R6YeN5Yqg6L2977yJXG4gICdhdXRoLXRva2VuczpjaGFuZ2VkJyxcbiAgJ2Jyb3dzZXI6b3Blbi10YWInLFxuICAnbWFpbi1wcm9jZXNzLW1lc3NhZ2UnLFxuICAncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6aW5pdGlhbC10eXBlJyxcbiAgJ3NldHRpbmdzLXdpbmRvdzppbml0aWFsLWtleScsXG4gICd1cGRhdGU6ZG93bmxvYWQtcHJvZ3Jlc3MnLFxuICAndXBkYXRlOmRvd25sb2FkZWQnLFxuICAndXBkYXRlOmVycm9yJyxcbiAgJ3dpbmRvdzptYXhpbWl6ZWQnLFxuICAnc2V0dGluZ3Mtd2luZG93OmNoYW5nZWQnLFxuXSlcblxuLyoqIOWFt+WQjSBBUEkg5YaF6YOo5L2/55So55qEIGludm9rZSDpgJrpgZPvvIjkuI3nu4/pgJrnlKjlhaXlj6PmlL7ooYzvvInjgIIgKi9cbmNvbnN0IE5BTUVEX0lOVk9LRSA9IG5ldyBTZXQ8c3RyaW5nPihbXG4gICdhdXRoLXRva2VuczpnZXQnLFxuICAnYXV0aC10b2tlbnM6c2V0JyxcbiAgJ2F1dGgtdG9rZW5zOmNsZWFyJyxcbiAgJ3dlY2hhdDpiaW5kLXBsYXRmb3JtLWFjY291bnQnLFxuICAnYXBwOnF1aXQnLFxuICAnY2FjaGU6Y2xlYXInLFxuICAnZGF0YS1leHBvcnQ6ZG93bmxvYWRzLWRpcmVjdG9yeScsXG4gICdkYXRhLWV4cG9ydDpzYXZlJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDphY3QnLFxuICAnZGVza3RvcC1jb250cm9sOmZvY3VzJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpvYnNlcnZlJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpwYXVzZScsXG4gICdkZXNrdG9wLWNvbnRyb2w6cGVlaycsXG4gICdkZXNrdG9wLWNvbnRyb2w6cmVzdW1lJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpzdGFydCcsXG4gICdkZXNrdG9wLWNvbnRyb2w6c3RhdHVzJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDpzdG9wJyxcbiAgJ2Rlc2t0b3AtY29udHJvbDp3YWl0JyxcbiAgJ2Rlc2t0b3AtY29udHJvbDp3aW5kb3dzJyxcbiAgJ2Rlc2t0b3A6dG9vbCcsXG4gICdleHRlcm5hbC1icm93c2VyOmV4ZWN1dGUnLFxuICAnbWVtb3J5LW5vdGVzOmNsZWFyJyxcbiAgJ21lbW9yeS1ub3Rlczpjb250ZXh0JyxcbiAgJ21lbW9yeS1ub3RlczpsaXN0JyxcbiAgJ21lbW9yeS1ub3RlczpvcGVuLXZhdWx0JyxcbiAgJ21lbW9yeS1ub3RlczpyZWFkLWJ5LXRpdGxlJyxcbiAgJ21lbW9yeS1ub3RlczpyZW1vdmUnLFxuICAnbWVtb3J5LW5vdGVzOnNhdmUnLFxuICAnbW9kZWwta2V5czpnZXQnLFxuICAnbW9kZWwta2V5czpyZW1vdmUnLFxuICAnbW9kZWwta2V5czpzZXQnLFxuICAnbW9kZWwta2V5czpzdGF0dXMnLFxuICAnbW9kZWwtcHJvdmlkZXI6cHJvYmUnLFxuICAnbm90aWZ5OmlzLXN1cHBvcnRlZCcsXG4gICdub3RpZnk6c2hvdycsXG4gICdwYXltZW50OmNsb3NlJyxcbiAgJ3BheW1lbnQ6b3BlbicsXG4gICdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpjbG9zZScsXG4gICdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpvcGVuJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnJlbW92ZScsXG4gICdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpzZWxlY3QnLFxuICAnc2V0dGluZ3Mtc3RvcmFnZTpsb2FkLW1lbW9yaWVzJyxcbiAgJ3NldHRpbmdzLXN0b3JhZ2U6bG9hZC1zZXR0aW5ncycsXG4gICdzZXR0aW5ncy1zdG9yYWdlOnNhdmUtbWVtb3JpZXMnLFxuICAnc2V0dGluZ3Mtc3RvcmFnZTpzYXZlLXNldHRpbmdzJyxcbiAgJ3NldHRpbmdzLXN0b3JhZ2U6c3RhdHVzJyxcbiAgJ3NldHRpbmdzLXdpbmRvdzpjaGFuZ2VkJyxcbiAgJ3NldHRpbmdzLXdpbmRvdzpjbG9zZScsXG4gICdzZXR0aW5ncy13aW5kb3c6b3BlbicsXG4gICdza2lsbC1yZWdpc3RyeTpnZXQnLFxuICAnc2tpbGwtcmVnaXN0cnk6bG9hZCcsXG4gICdza2lsbC1yZWdpc3RyeTpyZWFkLXJlc291cmNlJyxcbiAgJ3NraWxsLXJlZ2lzdHJ5OnJlZnJlc2gnLFxuICAnc2tpbGw6ZGVsZXRlLWxvY2FsJyxcbiAgJ3NraWxsOmdldC1yb290JyxcbiAgJ3NraWxsOnBydW5lLWxvY2FsJyxcbiAgJ3NraWxsOnJ1bicsXG4gICdza2lsbDpzYXZlLWxvY2FsJyxcbiAgJ3NraWxsOnN5bmMtc3lzdGVtLXBsdWdpbnMnLFxuICAnc291bDpyZWFkJyxcbiAgJ3NvdWw6d3JpdGUnLFxuICAndGFzazpydW4tc2NyaXB0JyxcbiAgJ3Rlcm1pbmFsOmNhbmNlbCcsXG4gICd0ZXJtaW5hbDp0b29sJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OmNsb3NlJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OmdldC1hbHdheXMtb24tdG9wJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93Omhhbmd1cCcsXG4gICd2b2ljZS1jYWxsLXdpbmRvdzptaW5pbWl6ZScsXG4gICd2b2ljZS1jYWxsLXdpbmRvdzpvcGVuJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OnNldC1hbHdheXMtb24tdG9wJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOmF1ZGlvJyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOmNhbmNlbCcsXG4gICd2b2ljZS1yZWFsdGltZTptdXRlJyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOnN0YXJ0JyxcbiAgJ3ZvaWNlLXJlYWx0aW1lOnN0b3AnLFxuICAndm9pY2UtcmVhbHRpbWU6dG9vbC1yZXN1bHQnLFxuICAndm9pY2UtcmVhbHRpbWU6dW5tdXRlJyxcbiAgJ3dlYjp0b29sJyxcbiAgJ3dlY2hhdC1sb2dpbjpjbG9zZScsXG4gICd3ZWNoYXQtbG9naW46b3BlbicsXG4gICd3ZWNoYXQ6Y2FuY2VsLWJpbmQnLFxuICAnd2VjaGF0OmdldC1iaW5kLWNyZWRlbnRpYWxzJyxcbiAgJ3dlY2hhdDpnZXQtc3RhdHVzJyxcbiAgJ3dlY2hhdDpsaXN0LWNoYXRzJyxcbiAgJ3dlY2hhdDpwb2xsLXN0YXR1cycsXG4gICd3ZWNoYXQ6c2VuZCcsXG4gICd3ZWNoYXQ6c2V0LXNlcnZlci1tYW5hZ2VkJyxcbiAgJ3dlY2hhdDpzdGFydC1iaW5kJyxcbiAgJ3dlY2hhdDpzdGFydC1wb2xsaW5nJyxcbiAgJ3dlY2hhdDpzdG9wLXBvbGxpbmcnLFxuICAnd2VjaGF0OnVuYmluZCcsXG4gICd3aW5kb3c6Y29udHJvbCcsXG4gICd3aW5kb3c6ZWRpdCcsXG4gICd3aW5kb3c6dmlldycsXG5dKVxuXG4vKiog5YW35ZCNIEFQSSDlhoXpg6jkvb/nlKjnmoQgc2VuZCDpgJrpgZPjgIIgKi9cbmNvbnN0IE5BTUVEX1NFTkQgPSBuZXcgU2V0PHN0cmluZz4oW1xuICAnbm90aWZ5OmluY29taW5nJyxcbiAgJ25vdGlmeTpzZXQtdW5yZWFkLWNvdW50Jyxcbl0pXG5cbi8qKiDlhbflkI0gQVBJIOWGhemDqOiuoumYheeahOS6i+S7tumAmumBk+OAgiAqL1xuY29uc3QgTkFNRURfRVZFTlRfQ0hBTk5FTFMgPSBuZXcgU2V0PHN0cmluZz4oW1xuICAnYXV0aC10b2tlbnM6Y2hhbmdlZCcsXG4gICdub3RpZmljYXRpb246Y2xpY2tlZCcsXG4gICdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpyZW1vdmVkJyxcbiAgJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdGVkJyxcbiAgJ3NldHRpbmdzLXdpbmRvdzpjaGFuZ2VkJyxcbiAgJ3NraWxsLXJlZ2lzdHJ5OmNoYW5nZWQnLFxuICAndm9pY2UtY2FsbC13aW5kb3c6Y2xvc2VkJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJyxcbiAgJ3ZvaWNlLWNhbGwtd2luZG93OnN3aXRjaCcsXG4gICd2b2ljZS1yZWFsdGltZTpldmVudCcsXG4gICd3ZWNoYXQ6bWVzc2FnZScsXG4gICd3ZWNoYXQ6c3RhdHVzJyxcbl0pXG5cbmNvbnN0IEFMTE9XRURfSU5WT0tFID0gbmV3IFNldDxzdHJpbmc+KFsuLi5HRU5FUklDX0lOVk9LRSwgLi4uTkFNRURfSU5WT0tFXSlcbmNvbnN0IEFMTE9XRURfU0VORCA9IG5ldyBTZXQ8c3RyaW5nPihbLi4uR0VORVJJQ19TRU5ELCAuLi5OQU1FRF9TRU5EXSlcbmNvbnN0IEFMTE9XRURfRVZFTlRfQ0hBTk5FTFMgPSBuZXcgU2V0PHN0cmluZz4oW1xuICAuLi5HRU5FUklDX0VWRU5UX0NIQU5ORUxTLFxuICAuLi5OQU1FRF9FVkVOVF9DSEFOTkVMUyxcbl0pXG5cbmZ1bmN0aW9uIHVuYXV0aG9yaXplZENoYW5uZWwoa2luZDogc3RyaW5nLCBjaGFubmVsOiB1bmtub3duKTogRXJyb3Ige1xuICByZXR1cm4gbmV3IEVycm9yKGBJUEMgJHtraW5kfSDpgJrpgZPmnKrmjojmnYPvvJoke1N0cmluZyhjaGFubmVsKX1gKVxufVxuXG5mdW5jdGlvbiBpbnZva2VDaGFubmVsKFxuICBjaGFubmVsOiBzdHJpbmcsXG4gIC4uLmFyZ3M6IHVua25vd25bXVxuKTogUHJvbWlzZTxhbnk+IHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhQUxMT1dFRF9JTlZPS0UuaGFzKGNoYW5uZWwpKSB7XG4gICAgcmV0dXJuIFByb21pc2UucmVqZWN0KHVuYXV0aG9yaXplZENoYW5uZWwoJ2ludm9rZScsIGNoYW5uZWwpKVxuICB9XG4gIHJldHVybiBpcGNSZW5kZXJlci5pbnZva2UoY2hhbm5lbCwgLi4uYXJncylcbn1cblxuZnVuY3Rpb24gc2VuZENoYW5uZWwoY2hhbm5lbDogc3RyaW5nLCAuLi5hcmdzOiB1bmtub3duW10pOiB2b2lkIHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhQUxMT1dFRF9TRU5ELmhhcyhjaGFubmVsKSkge1xuICAgIHRocm93IHVuYXV0aG9yaXplZENoYW5uZWwoJ3NlbmQnLCBjaGFubmVsKVxuICB9XG4gIGlwY1JlbmRlcmVyLnNlbmQoY2hhbm5lbCwgLi4uYXJncylcbn1cblxuLyoqIOmAmueUqCBpcGNSZW5kZXJlci5pbnZva2XvvJrlj6rmlL7ooYwgR0VORVJJQ19JTlZPS0XvvIzkuI3lkKvlhbflkI3kuJPlsZ7pgJrpgZPjgIIgKi9cbmZ1bmN0aW9uIGdlbmVyaWNJbnZva2VDaGFubmVsKFxuICBjaGFubmVsOiBzdHJpbmcsXG4gIC4uLmFyZ3M6IHVua25vd25bXVxuKTogUHJvbWlzZTxhbnk+IHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhR0VORVJJQ19JTlZPS0UuaGFzKGNoYW5uZWwpKSB7XG4gICAgcmV0dXJuIFByb21pc2UucmVqZWN0KHVuYXV0aG9yaXplZENoYW5uZWwoJ2ludm9rZScsIGNoYW5uZWwpKVxuICB9XG4gIHJldHVybiBpcGNSZW5kZXJlci5pbnZva2UoY2hhbm5lbCwgLi4uYXJncylcbn1cblxuLyoqIOmAmueUqCBpcGNSZW5kZXJlci5zZW5k77ya5Y+q5pS+6KGMIEdFTkVSSUNfU0VOROOAgiAqL1xuZnVuY3Rpb24gZ2VuZXJpY1NlbmRDaGFubmVsKGNoYW5uZWw6IHN0cmluZywgLi4uYXJnczogdW5rbm93bltdKTogdm9pZCB7XG4gIGlmICh0eXBlb2YgY2hhbm5lbCAhPT0gJ3N0cmluZycgfHwgIUdFTkVSSUNfU0VORC5oYXMoY2hhbm5lbCkpIHtcbiAgICB0aHJvdyB1bmF1dGhvcml6ZWRDaGFubmVsKCdzZW5kJywgY2hhbm5lbClcbiAgfVxuICBpcGNSZW5kZXJlci5zZW5kKGNoYW5uZWwsIC4uLmFyZ3MpXG59XG5cbi8vIGNvbnRleHRCcmlkZ2Ug5LiN6IO955u05o6l5oqK5riy5p+T5bGC5Ye95pWw5Lqk57uZIGlwY1JlbmRlcmVyLm9u77yI6Leo5LiK5LiL5paH77yJ77yMXG4vLyDlv4XpobvljIXkuIDlsYLvvJvlkIzml7bkv53lrZjjgIzljp/lh73mlbAg4oaSIOWMheijheWHveaVsOOAjeaYoOWwhO+8jOiuqSBvZmYg6IO955yf5q2j56e76Zmk77yMXG4vLyDlkKbliJnmr4/mrKEgUmVhY3QgZWZmZWN0IOWNuOi9vemDveS8muaui+eVmeS4gOS4quebkeWQrOWZqOOAglxuY29uc3QgZXZlbnRXcmFwcGVyTWFwID0gbmV3IFdlYWtNYXA8XG4gICguLi5hcmdzOiBhbnlbXSkgPT4gdm9pZCxcbiAgKGV2ZW50OiBFbGVjdHJvbi5JcGNSZW5kZXJlckV2ZW50LCAuLi5hcmdzOiBhbnlbXSkgPT4gdm9pZFxuPigpXG5cbmZ1bmN0aW9uIG9uQ2hhbm5lbChcbiAgY2hhbm5lbDogc3RyaW5nLFxuICBsaXN0ZW5lcjogKGV2ZW50OiBFbGVjdHJvbi5JcGNSZW5kZXJlckV2ZW50LCAuLi5hcmdzOiBhbnlbXSkgPT4gdm9pZCxcbiAgYWxsb3dlZDogU2V0PHN0cmluZz4gPSBBTExPV0VEX0VWRU5UX0NIQU5ORUxTLFxuKSB7XG4gIGlmICh0eXBlb2YgY2hhbm5lbCAhPT0gJ3N0cmluZycgfHwgIWFsbG93ZWQuaGFzKGNoYW5uZWwpKSB7XG4gICAgdGhyb3cgdW5hdXRob3JpemVkQ2hhbm5lbCgnZXZlbnQnLCBjaGFubmVsKVxuICB9XG4gIGNvbnN0IHdyYXBwZWQgPSAoZXZlbnQ6IEVsZWN0cm9uLklwY1JlbmRlcmVyRXZlbnQsIC4uLmFyZ3M6IGFueVtdKSA9PlxuICAgIGxpc3RlbmVyKGV2ZW50LCAuLi5hcmdzKVxuICBldmVudFdyYXBwZXJNYXAuc2V0KGxpc3RlbmVyLCB3cmFwcGVkKVxuICByZXR1cm4gaXBjUmVuZGVyZXIub24oY2hhbm5lbCwgd3JhcHBlZClcbn1cblxuZnVuY3Rpb24gb2ZmQ2hhbm5lbChcbiAgY2hhbm5lbDogc3RyaW5nLFxuICBsaXN0ZW5lcjogKC4uLmFyZ3M6IGFueVtdKSA9PiB2b2lkLFxuICBhbGxvd2VkOiBTZXQ8c3RyaW5nPiA9IEFMTE9XRURfRVZFTlRfQ0hBTk5FTFMsXG4pOiB2b2lkIHtcbiAgaWYgKHR5cGVvZiBjaGFubmVsICE9PSAnc3RyaW5nJyB8fCAhYWxsb3dlZC5oYXMoY2hhbm5lbCkpIHtcbiAgICB0aHJvdyB1bmF1dGhvcml6ZWRDaGFubmVsKCdldmVudCcsIGNoYW5uZWwpXG4gIH1cbiAgY29uc3Qgd3JhcHBlZCA9IGV2ZW50V3JhcHBlck1hcC5nZXQobGlzdGVuZXIpXG4gIGlwY1JlbmRlcmVyLm9mZihjaGFubmVsLCB3cmFwcGVkID8/IGxpc3RlbmVyKVxuICBpZiAod3JhcHBlZCkgZXZlbnRXcmFwcGVyTWFwLmRlbGV0ZShsaXN0ZW5lcilcbn1cblxuLy8gLS0tLS0tLS0tIEV4cG9zZSBzb21lIEFQSSB0byB0aGUgUmVuZGVyZXIgcHJvY2VzcyAtLS0tLS0tLS1cbi8vIOS/neaMgeWOn+aciSBvbi9vZmYvc2VuZC9pbnZva2Ug562+5ZCN77yM5L2G6YCa55So5YWl5Y+j5Y+q5pS+6KGMIEdFTkVSSUNfKiDpgJrpgZPjgIJcbi8vIOmAmueUqOWFpeWPo+WPquaUvuihjCBHRU5FUklDXyrvvJvlhbflkI3kuJPlsZ7pgJrpgZPlv4XpobvotbDkuIvpnaLnmoQgd2luZG93Lnh4eCBBUEnjgIJcbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2lwY1JlbmRlcmVyJywge1xuICBvbiguLi5hcmdzOiBQYXJhbWV0ZXJzPHR5cGVvZiBpcGNSZW5kZXJlci5vbj4pIHtcbiAgICBjb25zdCBbY2hhbm5lbCwgbGlzdGVuZXJdID0gYXJnc1xuICAgIHJldHVybiBvbkNoYW5uZWwoXG4gICAgICBjaGFubmVsLFxuICAgICAgKGV2ZW50LCAuLi5yZXN0KSA9PiBsaXN0ZW5lcihldmVudCwgLi4ucmVzdCksXG4gICAgICBHRU5FUklDX0VWRU5UX0NIQU5ORUxTLFxuICAgIClcbiAgfSxcbiAgb2ZmKC4uLmFyZ3M6IFBhcmFtZXRlcnM8dHlwZW9mIGlwY1JlbmRlcmVyLm9mZj4pIHtcbiAgICBjb25zdCBbY2hhbm5lbCwgLi4ub21pdF0gPSBhcmdzXG4gICAgcmV0dXJuIG9mZkNoYW5uZWwoY2hhbm5lbCwgLi4ub21pdCwgR0VORVJJQ19FVkVOVF9DSEFOTkVMUylcbiAgfSxcbiAgc2VuZCguLi5hcmdzOiBQYXJhbWV0ZXJzPHR5cGVvZiBpcGNSZW5kZXJlci5zZW5kPikge1xuICAgIGNvbnN0IFtjaGFubmVsLCAuLi5vbWl0XSA9IGFyZ3NcbiAgICByZXR1cm4gZ2VuZXJpY1NlbmRDaGFubmVsKGNoYW5uZWwsIC4uLm9taXQpXG4gIH0sXG4gIGludm9rZSguLi5hcmdzOiBQYXJhbWV0ZXJzPHR5cGVvZiBpcGNSZW5kZXJlci5pbnZva2U+KSB7XG4gICAgY29uc3QgW2NoYW5uZWwsIC4uLm9taXRdID0gYXJnc1xuICAgIHJldHVybiBnZW5lcmljSW52b2tlQ2hhbm5lbChjaGFubmVsLCAuLi5vbWl0KVxuICB9LFxufSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnd2luZG93QWN0aW9ucycsIHtcbiAgZWRpdDogKGFjdGlvbjogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCd3aW5kb3c6ZWRpdCcsIGFjdGlvbiksXG4gIHZpZXc6IChhY3Rpb246IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnd2luZG93OnZpZXcnLCBhY3Rpb24pLFxuICBjb250cm9sOiAoYWN0aW9uOiBzdHJpbmcpID0+IGludm9rZUNoYW5uZWwoJ3dpbmRvdzpjb250cm9sJywgYWN0aW9uKSxcbiAgLyoqIOecn+ato+mAgOWHuuW6lOeUqO+8iOWFs+mXreehruiupOW8ueeql+eahOOAjOebtOaOpemAgOWHuuOAje+8ie+8m+e9ruS9jSBpc1F1aXR0aW5nIOWQjiBhcHAucXVpdCgpICovXG4gIHF1aXQ6ICgpID0+IGludm9rZUNoYW5uZWwoJ2FwcDpxdWl0JyksXG59KVxuXG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdkZXNrdG9wVG9vbHMnLCB7XG4gIHRvb2w6IChuYW1lOiBzdHJpbmcsIGFyZ3M6IHVua25vd24pID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3A6dG9vbCcsIG5hbWUsIGFyZ3MpLFxufSlcblxuY29uc3QgZGVza3RvcENvbnRyb2xBcGk6IERlc2t0b3BDb250cm9sQXBpID0ge1xuICBzdGFydDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDpzdGFydCcsIG9wdGlvbnMpLFxuICBzdG9wOiAoKSA9PiBpbnZva2VDaGFubmVsKCdkZXNrdG9wLWNvbnRyb2w6c3RvcCcpLFxuICBwZWVrOiAob3B0aW9ucykgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnBlZWsnLCBvcHRpb25zKSxcbiAgb2JzZXJ2ZTogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDpvYnNlcnZlJywgb3B0aW9ucyksXG4gIGFjdDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDphY3QnLCBvcHRpb25zKSxcbiAgd2FpdDogKG9wdGlvbnMpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDp3YWl0Jywgb3B0aW9ucyksXG4gIHdpbmRvd3M6ICgpID0+IGludm9rZUNoYW5uZWwoJ2Rlc2t0b3AtY29udHJvbDp3aW5kb3dzJyksXG4gIGZvY3VzOiAob3B0aW9ucykgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOmZvY3VzJywgb3B0aW9ucyksXG4gIHN0YXR1czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnN0YXR1cycpLFxuICBwYXVzZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnBhdXNlJyksXG4gIHJlc3VtZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnZGVza3RvcC1jb250cm9sOnJlc3VtZScpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnZGVza3RvcENvbnRyb2wnLCBkZXNrdG9wQ29udHJvbEFwaSlcblxuY29uc3QgZGF0YUV4cG9ydEFwaTogRGF0YUV4cG9ydEFwaSA9IHtcbiAgc2F2ZTogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ2RhdGEtZXhwb3J0OnNhdmUnLCBwYXlsb2FkKSxcbiAgZG93bmxvYWRzRGlyZWN0b3J5OiAoKSA9PiBpbnZva2VDaGFubmVsKCdkYXRhLWV4cG9ydDpkb3dubG9hZHMtZGlyZWN0b3J5JyksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdkYXRhRXhwb3J0JywgZGF0YUV4cG9ydEFwaSlcblxuY29uc3Qgc291bFRvb2xzQXBpOiBTb3VsVG9vbHNBcGkgPSB7XG4gIHJlYWQ6IChhZ2VudE5hbWU6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnc291bDpyZWFkJywgYWdlbnROYW1lKSxcbiAgd3JpdGU6IChhZ2VudE5hbWU6IHN0cmluZywgY29udGVudDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NvdWw6d3JpdGUnLCB7IGFnZW50TmFtZSwgY29udGVudCB9KSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3NvdWxUb29scycsIHNvdWxUb29sc0FwaSlcblxuY29uc3QgdGFza1J1bm5lckFwaTogVGFza1J1bm5lckFwaSA9IHtcbiAgcnVuOiAocGF5bG9hZCkgPT4gaW52b2tlQ2hhbm5lbCgndGFzazpydW4tc2NyaXB0JywgcGF5bG9hZCksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCd0YXNrUnVubmVyJywgdGFza1J1bm5lckFwaSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgndGVybWluYWxUb29scycsIHtcbiAgdG9vbDogKG5hbWU6IHN0cmluZywgYXJnczogdW5rbm93bikgPT4gaW52b2tlQ2hhbm5lbCgndGVybWluYWw6dG9vbCcsIG5hbWUsIGFyZ3MpLFxuICBjYW5jZWw6ICgpID0+IGludm9rZUNoYW5uZWwoJ3Rlcm1pbmFsOmNhbmNlbCcpLFxufSlcblxuY29uc3QgcGF5bWVudFdpbmRvd0FwaTogUGF5bWVudFdpbmRvd0FwaSA9IHtcbiAgb3BlbjogKHVybDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCdwYXltZW50Om9wZW4nLCB1cmwpLFxuICBjbG9zZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgncGF5bWVudDpjbG9zZScpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgncGF5bWVudFdpbmRvdycsIHBheW1lbnRXaW5kb3dBcGkpXG5cbmNvbnN0IHdlY2hhdExvZ2luV2luZG93QXBpOiBXZWNoYXRMb2dpbldpbmRvd0FwaSA9IHtcbiAgb3BlbjogKHVybDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQtbG9naW46b3BlbicsIHVybCksXG4gIGNsb3NlOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQtbG9naW46Y2xvc2UnKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3dlY2hhdExvZ2luV2luZG93Jywgd2VjaGF0TG9naW5XaW5kb3dBcGkpXG5cbmNvbnN0IHNldHRpbmdzV2luZG93QXBpOiBTZXR0aW5nc1dpbmRvd0FwaSA9IHtcbiAgb3BlbjogKGtleT86IHN0cmluZywgdGhlbWVNb2RlPzogJ2xpZ2h0JyB8ICdkYXJrJyB8ICdzeXN0ZW0nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXdpbmRvdzpvcGVuJywga2V5LCB0aGVtZU1vZGUpLFxuICBjbG9zZTogKCkgPT4gaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtd2luZG93OmNsb3NlJyksXG4gIGJyb2FkY2FzdENoYW5nZTogKHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtd2luZG93OmNoYW5nZWQnLCBwYXlsb2FkKSxcbiAgb25DaGFuZ2U6IChjYWxsYmFjazogKHBheWxvYWQ6IHVua25vd24pID0+IHZvaWQpID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+IGNhbGxiYWNrKHBheWxvYWQpXG4gICAgb25DaGFubmVsKCdzZXR0aW5ncy13aW5kb3c6Y2hhbmdlZCcsIGxpc3RlbmVyKVxuICAgIHJldHVybiAoKSA9PiBvZmZDaGFubmVsKCdzZXR0aW5ncy13aW5kb3c6Y2hhbmdlZCcsIGxpc3RlbmVyKVxuICB9LFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnc2V0dGluZ3NXaW5kb3cnLCBzZXR0aW5nc1dpbmRvd0FwaSlcblxuY29uc3QgcmVmZXJlbmNlUGlja2VyV2luZG93QXBpOiBSZWZlcmVuY2VQaWNrZXJXaW5kb3dBcGkgPSB7XG4gIG9wZW46ICh0eXBlPzogc3RyaW5nLCBtdWx0aT86IGJvb2xlYW4pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6b3BlbicsIHR5cGUsIG11bHRpID09PSB0cnVlKSxcbiAgY2xvc2U6ICgpID0+IGludm9rZUNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OmNsb3NlJyksXG4gIHNlbGVjdDogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdCcsIHBheWxvYWQpLFxuICBvblNlbGVjdGVkOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdGVkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnNlbGVjdGVkJywgbGlzdGVuZXIpXG4gIH0sXG4gIHJlbW92ZTogKHR5cGU6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgncmVmZXJlbmNlLXBpY2tlci13aW5kb3c6cmVtb3ZlJywgdHlwZSksXG4gIG9uUmVtb3ZlZDogKGNhbGxiYWNrKSA9PiB7XG4gICAgY29uc3QgbGlzdGVuZXIgPSAoX2V2ZW50OiB1bmtub3duLCBwYXlsb2FkOiB1bmtub3duKSA9PlxuICAgICAgY2FsbGJhY2socGF5bG9hZCBhcyBQYXJhbWV0ZXJzPHR5cGVvZiBjYWxsYmFjaz5bMF0pXG4gICAgb25DaGFubmVsKCdyZWZlcmVuY2UtcGlja2VyLXdpbmRvdzpyZW1vdmVkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3JlZmVyZW5jZS1waWNrZXItd2luZG93OnJlbW92ZWQnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3JlZmVyZW5jZVBpY2tlcldpbmRvdycsIHJlZmVyZW5jZVBpY2tlcldpbmRvd0FwaSlcblxuY29uc3Qgdm9pY2VDYWxsV2luZG93QXBpOiBWb2ljZUNhbGxXaW5kb3dBcGkgPSB7XG4gIG9wZW46IChvcHRpb25zKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpvcGVuJywgb3B0aW9ucyksXG4gIGhhbmd1cDogKHBheWxvYWQpID0+IGludm9rZUNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93Omhhbmd1cCcsIHBheWxvYWQpLFxuICBzeW5jU3RhdGU6IChzdGF0ZSkgPT4gaW52b2tlQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6c3RhdGUnLCBzdGF0ZSksXG4gIG1pbmltaXplOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzptaW5pbWl6ZScpLFxuICBjbG9zZVNlbGY6IChwYXlsb2FkKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpjbG9zZScsIHBheWxvYWQpLFxuICBnZXRBbHdheXNPblRvcDogKCkgPT4gaW52b2tlQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6Z2V0LWFsd2F5cy1vbi10b3AnKSxcbiAgc2V0QWx3YXlzT25Ub3A6ICh2YWx1ZSkgPT5cbiAgICBpbnZva2VDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpzZXQtYWx3YXlzLW9uLXRvcCcsIHZhbHVlKSxcbiAgb25DbG9zZWQ6IChjYWxsYmFjaykgPT4ge1xuICAgIGNvbnN0IGxpc3RlbmVyID0gKF9ldmVudDogdW5rbm93biwgcGF5bG9hZDogdW5rbm93bikgPT5cbiAgICAgIGNhbGxiYWNrKHBheWxvYWQgYXMgUGFyYW1ldGVyczx0eXBlb2YgY2FsbGJhY2s+WzBdKVxuICAgIG9uQ2hhbm5lbCgndm9pY2UtY2FsbC13aW5kb3c6Y2xvc2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OmNsb3NlZCcsIGxpc3RlbmVyKVxuICB9LFxuICBvblN0YXRlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN0YXRlJywgbGlzdGVuZXIpXG4gIH0sXG4gIG9uU3dpdGNoOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLWNhbGwtd2luZG93OnN3aXRjaCcsIGxpc3RlbmVyKVxuICAgIHJldHVybiAoKSA9PiBvZmZDaGFubmVsKCd2b2ljZS1jYWxsLXdpbmRvdzpzd2l0Y2gnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3ZvaWNlQ2FsbFdpbmRvdycsIHZvaWNlQ2FsbFdpbmRvd0FwaSlcblxuY29uc3Qgdm9pY2VSZWFsdGltZUFwaTogVm9pY2VSZWFsdGltZUFwaSA9IHtcbiAgc3RhcnQ6IChvcHRpb25zKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpzdGFydCcsIG9wdGlvbnMpLFxuICBzdG9wOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpzdG9wJyksXG4gIG11dGU6ICgpID0+IGludm9rZUNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOm11dGUnKSxcbiAgdW5tdXRlOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTp1bm11dGUnKSxcbiAgY2FuY2VsOiAoKSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTpjYW5jZWwnKSxcbiAgc2VuZEF1ZGlvOiAocGNtQmFzZTY0KSA9PiBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTphdWRpbycsIHBjbUJhc2U2NCksXG4gIHNlbmRUb29sUmVzdWx0OiAocGF5bG9hZCkgPT5cbiAgICBpbnZva2VDaGFubmVsKCd2b2ljZS1yZWFsdGltZTp0b29sLXJlc3VsdCcsIHBheWxvYWQpLFxuICBvbkV2ZW50OiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHBheWxvYWQ6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhwYXlsb2FkIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOmV2ZW50JywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3ZvaWNlLXJlYWx0aW1lOmV2ZW50JywgbGlzdGVuZXIpXG4gIH0sXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCd2b2ljZVJlYWx0aW1lJywgdm9pY2VSZWFsdGltZUFwaSlcblxuY29uc3QgZXh0ZXJuYWxCcm93c2VyQXBpOiBFeHRlcm5hbEJyb3dzZXJBcGkgPSB7XG4gIGV4ZWN1dGU6IChhY3Rpb24sIGFyZ3MgPSB7fSkgPT5cbiAgICBpbnZva2VDaGFubmVsKCdleHRlcm5hbC1icm93c2VyOmV4ZWN1dGUnLCBhY3Rpb24sIGFyZ3MpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnZXh0ZXJuYWxCcm93c2VyJywgZXh0ZXJuYWxCcm93c2VyQXBpKVxuXG5jb25zdCBtZW1vcnlOb3Rlc0FwaTogTWVtb3J5Tm90ZXNBcGkgPSB7XG4gIGxpc3Q6ICgpID0+IGludm9rZUNoYW5uZWwoJ21lbW9yeS1ub3RlczpsaXN0JyksXG4gIHNhdmU6IChpbnB1dDogU2F2ZUxvY2FsTWVtb3J5SW5wdXQpID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOnNhdmUnLCBpbnB1dCksXG4gIGNvbnRleHQ6IChxdWVyeT86IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdtZW1vcnktbm90ZXM6Y29udGV4dCcsIHF1ZXJ5KSxcbiAgcmVhZEJ5VGl0bGU6ICh0aXRsZTogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ21lbW9yeS1ub3RlczpyZWFkLWJ5LXRpdGxlJywgdGl0bGUpLFxuICByZW1vdmU6IChpZDogc3RyaW5nKSA9PiBpbnZva2VDaGFubmVsKCdtZW1vcnktbm90ZXM6cmVtb3ZlJywgaWQpLFxuICBjbGVhcjogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOmNsZWFyJyksXG4gIG9wZW5WYXVsdDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbWVtb3J5LW5vdGVzOm9wZW4tdmF1bHQnKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ21lbW9yeU5vdGVzJywgbWVtb3J5Tm90ZXNBcGkpXG5cbmNvbnN0IHNldHRpbmdzU3RvcmFnZUFwaTogU2V0dGluZ3NTdG9yYWdlQXBpID0ge1xuICBsb2FkU2V0dGluZ3M6ICgpID0+IGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXN0b3JhZ2U6bG9hZC1zZXR0aW5ncycpLFxuICBzYXZlU2V0dGluZ3M6IChzZXR0aW5nczogdW5rbm93bikgPT5cbiAgICBpbnZva2VDaGFubmVsKCdzZXR0aW5ncy1zdG9yYWdlOnNhdmUtc2V0dGluZ3MnLCBzZXR0aW5ncyksXG4gIGxvYWRNZW1vcmllczogKCkgPT4gaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtc3RvcmFnZTpsb2FkLW1lbW9yaWVzJyksXG4gIHNhdmVNZW1vcmllczogKG1lbW9yaWVzOiB1bmtub3duW10pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnc2V0dGluZ3Mtc3RvcmFnZTpzYXZlLW1lbW9yaWVzJywgbWVtb3JpZXMpLFxuICBnZXRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3NldHRpbmdzLXN0b3JhZ2U6c3RhdHVzJyksXG59XG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdzZXR0aW5nc1N0b3JhZ2UnLCBzZXR0aW5nc1N0b3JhZ2VBcGkpXG5cbi8qKiDoh6rlu7rkvpvlupTllYbnmoTov57pgJrmgKfmjqLmtYvvvJrmuLLmn5Pov5vnqIvlj5HkuI3kuobot6jln5/or7fmsYLvvIzotbDkuLvov5vnqIsgKi9cbmNvbnN0IG1vZGVsUHJvdmlkZXJBcGk6IE1vZGVsUHJvdmlkZXJBcGkgPSB7XG4gIHByb2JlOiAoaW5wdXQpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLXByb3ZpZGVyOnByb2JlJywgaW5wdXQpLFxufVxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnbW9kZWxQcm92aWRlcicsIG1vZGVsUHJvdmlkZXJBcGkpXG5cbi8qKiDoh6rlu7rmqKHlnosgS2V5IOWPquWtmOWcqOacrOacuu+8jOa4suafk+i/m+eoi+WPquaLv+aRmOimgSAqL1xuY29uc3QgbW9kZWxLZXlzQXBpOiBNb2RlbEtleXNBcGkgPSB7XG4gIGdldDogKHByb3ZpZGVySWQpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLWtleXM6Z2V0JywgcHJvdmlkZXJJZCksXG4gIHNldDogKHByb3ZpZGVySWQsIGtleXMpID0+IGludm9rZUNoYW5uZWwoJ21vZGVsLWtleXM6c2V0JywgcHJvdmlkZXJJZCwga2V5cyksXG4gIHN0YXR1czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbW9kZWwta2V5czpzdGF0dXMnKSxcbiAgcmVtb3ZlOiAocHJvdmlkZXJJZCkgPT4gaW52b2tlQ2hhbm5lbCgnbW9kZWwta2V5czpyZW1vdmUnLCBwcm92aWRlcklkKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ21vZGVsS2V5cycsIG1vZGVsS2V5c0FwaSlcblxuLyoqIOeZu+W9leS7pOeJjOWPquWtmOS4u+i/m+eoiyBzYWZlU3RvcmFnZSDlr4bmlofvvIzmuLLmn5PlsYLlkK/liqjml7bliqDovb3ov5vlhoXlrZjnvJPlrZggKi9cbmNvbnN0IGF1dGhUb2tlbnNBcGk6IEF1dGhUb2tlbnNBcGkgPSB7XG4gIGdldDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnYXV0aC10b2tlbnM6Z2V0JyksXG4gIHNldDogKHBhcnRpYWwpID0+IGludm9rZUNoYW5uZWwoJ2F1dGgtdG9rZW5zOnNldCcsIHBhcnRpYWwpLFxuICBjbGVhcjogKCkgPT4gaW52b2tlQ2hhbm5lbCgnYXV0aC10b2tlbnM6Y2xlYXInKSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2F1dGhUb2tlbnMnLCBhdXRoVG9rZW5zQXBpKVxuXG5jb250ZXh0QnJpZGdlLmV4cG9zZUluTWFpbldvcmxkKCdza2lsbFRvb2xzJywge1xuICBzYXZlTG9jYWw6IChwYXlsb2FkOiBMb2NhbFNraWxsUGF5bG9hZCwgdXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsOnNhdmUtbG9jYWwnLCBwYXlsb2FkLCB1c2VyVWlkKSxcbiAgZGVsZXRlTG9jYWw6IChza2lsbElkOiBudW1iZXIsIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbDpkZWxldGUtbG9jYWwnLCBza2lsbElkLCB1c2VyVWlkKSxcbiAgZ2V0Um9vdDogKHVzZXJVaWQ6IHN0cmluZykgPT4gaW52b2tlQ2hhbm5lbCgnc2tpbGw6Z2V0LXJvb3QnLCB1c2VyVWlkKSxcbiAgcHJ1bmVMb2NhbDogKGtlZXBTa2lsbElkczogbnVtYmVyW10sIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbDpwcnVuZS1sb2NhbCcsIGtlZXBTa2lsbElkcywgdXNlclVpZCksXG4gIHJ1bjogKHJlcXVlc3Q6IHVua25vd24pID0+IGludm9rZUNoYW5uZWwoJ3NraWxsOnJ1bicsIHJlcXVlc3QpLFxuICBnZXRSZWdpc3RyeTogKHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbC1yZWdpc3RyeTpnZXQnLCB1c2VyVWlkKSxcbiAgcmVmcmVzaFJlZ2lzdHJ5OiAodXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OnJlZnJlc2gnLCB1c2VyVWlkKSxcbiAgbG9hZFJlZ2lzdHJ5U2tpbGw6IChza2lsbElkOiBzdHJpbmcsIHVzZXJVaWQ6IHN0cmluZykgPT5cbiAgICBpbnZva2VDaGFubmVsKCdza2lsbC1yZWdpc3RyeTpsb2FkJywgc2tpbGxJZCwgdXNlclVpZCksXG4gIHJlYWRTa2lsbFJlc291cmNlOiAoc2tpbGxJZDogc3RyaW5nLCByZWxhdGl2ZVBhdGg6IHN0cmluZywgdXNlclVpZDogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OnJlYWQtcmVzb3VyY2UnLCBza2lsbElkLCByZWxhdGl2ZVBhdGgsIHVzZXJVaWQpLFxuICBvblJlZ2lzdHJ5Q2hhbmdlZDogKGNhbGxiYWNrOiAoY2hhbmdlOiBTa2lsbFJlZ2lzdHJ5Q2hhbmdlKSA9PiB2b2lkKSA9PiB7XG4gICAgY29uc3QgbGlzdGVuZXIgPSAoX2V2ZW50OiBFbGVjdHJvbi5JcGNSZW5kZXJlckV2ZW50LCBjaGFuZ2U6IFNraWxsUmVnaXN0cnlDaGFuZ2UpID0+XG4gICAgICBjYWxsYmFjayhjaGFuZ2UpXG4gICAgb25DaGFubmVsKCdza2lsbC1yZWdpc3RyeTpjaGFuZ2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3NraWxsLXJlZ2lzdHJ5OmNoYW5nZWQnLCBsaXN0ZW5lcilcbiAgfSxcbiAgc3luY1N5c3RlbVBsdWdpbnM6IChcbiAgICBwbHVnaW5zOiBTeXN0ZW1QbHVnaW5Ta2lsbFBheWxvYWRbXSxcbiAgICB1c2VyVWlkOiBzdHJpbmcsXG4gICkgPT4gaW52b2tlQ2hhbm5lbCgnc2tpbGw6c3luYy1zeXN0ZW0tcGx1Z2lucycsIHBsdWdpbnMsIHVzZXJVaWQpLFxufSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnd2ViVG9vbHMnLCB7XG4gIHRvb2w6IChuYW1lOiBzdHJpbmcsIGFyZ3M6IHVua25vd24pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2ViOnRvb2wnLCBuYW1lLCBhcmdzKSxcbn0pXG5cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2ZpbGVUb29scycsIHtcbiAgZ2V0UGF0aEZvckZpbGU6IChmaWxlOiBGaWxlKSA9PiB3ZWJVdGlscy5nZXRQYXRoRm9yRmlsZShmaWxlKSxcbn0pXG5cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ2NhY2hlVG9vbHMnLCB7XG4gIGNsZWFyOiAoKSA9PiBpbnZva2VDaGFubmVsKCdjYWNoZTpjbGVhcicpLFxufSlcblxuY29udGV4dEJyaWRnZS5leHBvc2VJbk1haW5Xb3JsZCgnbm90aWZ5Jywge1xuICBpc1N1cHBvcnRlZDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnbm90aWZ5OmlzLXN1cHBvcnRlZCcpLFxuICBzaG93OiAocGF5bG9hZDogdW5rbm93bikgPT4gaW52b2tlQ2hhbm5lbCgnbm90aWZ5OnNob3cnLCBwYXlsb2FkKSxcbiAgaW5jb21pbmc6IChwYXlsb2FkOiB1bmtub3duKSA9PiBzZW5kQ2hhbm5lbCgnbm90aWZ5OmluY29taW5nJywgcGF5bG9hZCksXG4gIHNldFVucmVhZENvdW50OiAoY291bnQ6IG51bWJlcikgPT5cbiAgICBzZW5kQ2hhbm5lbCgnbm90aWZ5OnNldC11bnJlYWQtY291bnQnLCBjb3VudCksXG4gIG9uQ2xpY2tlZDogKGNhbGxiYWNrOiAocGF5bG9hZDogdW5rbm93bikgPT4gdm9pZCkgPT4ge1xuICAgIGNvbnN0IGxpc3RlbmVyID0gKF9ldmVudDogdW5rbm93biwgcGF5bG9hZDogdW5rbm93bikgPT4gY2FsbGJhY2socGF5bG9hZClcbiAgICBvbkNoYW5uZWwoJ25vdGlmaWNhdGlvbjpjbGlja2VkJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ25vdGlmaWNhdGlvbjpjbGlja2VkJywgbGlzdGVuZXIpXG4gIH0sXG59KVxuXG5jb25zdCB3ZWNoYXRHYXRld2F5QXBpOiBXZWNoYXRHYXRld2F5QXBpID0ge1xuICBnZXRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpnZXQtc3RhdHVzJyksXG4gIHN0YXJ0QmluZDogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnN0YXJ0LWJpbmQnKSxcbiAgcG9sbEJpbmRTdGF0dXM6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpwb2xsLXN0YXR1cycpLFxuICBjYW5jZWxCaW5kOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQ6Y2FuY2VsLWJpbmQnKSxcbiAgdW5iaW5kOiAoKSA9PiBpbnZva2VDaGFubmVsKCd3ZWNoYXQ6dW5iaW5kJyksXG4gIGdldEJpbmRDcmVkZW50aWFsczogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OmdldC1iaW5kLWNyZWRlbnRpYWxzJyksXG4gIGJpbmRQbGF0Zm9ybUFjY291bnQ6IChwYXJhbXMpID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2VjaGF0OmJpbmQtcGxhdGZvcm0tYWNjb3VudCcsIHBhcmFtcyksXG4gIHN0YXJ0UG9sbGluZzogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnN0YXJ0LXBvbGxpbmcnKSxcbiAgc3RvcFBvbGxpbmc6ICgpID0+IGludm9rZUNoYW5uZWwoJ3dlY2hhdDpzdG9wLXBvbGxpbmcnKSxcbiAgc2V0U2VydmVyTWFuYWdlZDogKGVuYWJsZWQ6IGJvb2xlYW4pID0+XG4gICAgaW52b2tlQ2hhbm5lbCgnd2VjaGF0OnNldC1zZXJ2ZXItbWFuYWdlZCcsIGVuYWJsZWQpLFxuICBzZW5kTWVzc2FnZTogKHRvOiBzdHJpbmcsIHRleHQ6IHN0cmluZywgY29udGV4dFRva2VuPzogc3RyaW5nKSA9PlxuICAgIGludm9rZUNoYW5uZWwoJ3dlY2hhdDpzZW5kJywgdG8sIHRleHQsIGNvbnRleHRUb2tlbiksXG4gIGxpc3RDaGF0czogKCkgPT4gaW52b2tlQ2hhbm5lbCgnd2VjaGF0Omxpc3QtY2hhdHMnKSxcbiAgb25NZXNzYWdlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIG1lc3NhZ2U6IHVua25vd24pID0+XG4gICAgICBjYWxsYmFjayhtZXNzYWdlIGFzIFBhcmFtZXRlcnM8dHlwZW9mIGNhbGxiYWNrPlswXSlcbiAgICBvbkNoYW5uZWwoJ3dlY2hhdDptZXNzYWdlJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3dlY2hhdDptZXNzYWdlJywgbGlzdGVuZXIpXG4gIH0sXG4gIG9uU3RhdHVzQ2hhbmdlOiAoY2FsbGJhY2spID0+IHtcbiAgICBjb25zdCBsaXN0ZW5lciA9IChfZXZlbnQ6IHVua25vd24sIHN0YXR1czogdW5rbm93bikgPT5cbiAgICAgIGNhbGxiYWNrKHN0YXR1cyBhcyBQYXJhbWV0ZXJzPHR5cGVvZiBjYWxsYmFjaz5bMF0pXG4gICAgb25DaGFubmVsKCd3ZWNoYXQ6c3RhdHVzJywgbGlzdGVuZXIpXG4gICAgcmV0dXJuICgpID0+IG9mZkNoYW5uZWwoJ3dlY2hhdDpzdGF0dXMnLCBsaXN0ZW5lcilcbiAgfSxcbn1cbmNvbnRleHRCcmlkZ2UuZXhwb3NlSW5NYWluV29ybGQoJ3dlY2hhdEdhdGV3YXknLCB3ZWNoYXRHYXRld2F5QXBpKVxuXG4vLyAtLS0tLS0tLS0gUHJlbG9hZCBzY3JpcHRzIGxvYWRpbmcgLS0tLS0tLS0tXG5mdW5jdGlvbiBkb21SZWFkeShjb25kaXRpb246IERvY3VtZW50UmVhZHlTdGF0ZVtdID0gWydjb21wbGV0ZScsICdpbnRlcmFjdGl2ZSddKSB7XG4gIHJldHVybiBuZXcgUHJvbWlzZShyZXNvbHZlID0+IHtcbiAgICBpZiAoY29uZGl0aW9uLmluY2x1ZGVzKGRvY3VtZW50LnJlYWR5U3RhdGUpKSB7XG4gICAgICByZXNvbHZlKHRydWUpXG4gICAgfSBlbHNlIHtcbiAgICAgIGRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3JlYWR5c3RhdGVjaGFuZ2UnLCAoKSA9PiB7XG4gICAgICAgIGlmIChjb25kaXRpb24uaW5jbHVkZXMoZG9jdW1lbnQucmVhZHlTdGF0ZSkpIHtcbiAgICAgICAgICByZXNvbHZlKHRydWUpXG4gICAgICAgIH1cbiAgICAgIH0pXG4gICAgfVxuICB9KVxufVxuXG5jb25zdCBzYWZlRE9NID0ge1xuICBhcHBlbmQocGFyZW50OiBIVE1MRWxlbWVudCwgY2hpbGQ6IEhUTUxFbGVtZW50KSB7XG4gICAgaWYgKCFBcnJheS5mcm9tKHBhcmVudC5jaGlsZHJlbikuZmluZChlID0+IGUgPT09IGNoaWxkKSkge1xuICAgICAgcmV0dXJuIHBhcmVudC5hcHBlbmRDaGlsZChjaGlsZClcbiAgICB9XG4gIH0sXG4gIHJlbW92ZShwYXJlbnQ6IEhUTUxFbGVtZW50LCBjaGlsZDogSFRNTEVsZW1lbnQpIHtcbiAgICBpZiAoQXJyYXkuZnJvbShwYXJlbnQuY2hpbGRyZW4pLmZpbmQoZSA9PiBlID09PSBjaGlsZCkpIHtcbiAgICAgIHJldHVybiBwYXJlbnQucmVtb3ZlQ2hpbGQoY2hpbGQpXG4gICAgfVxuICB9LFxufVxuXG4vKipcbiAqIGh0dHBzOi8vdG9iaWFzYWhsaW4uY29tL3NwaW5raXRcbiAqIGh0dHBzOi8vY29ubm9yYXRoZXJ0b24uY29tL2xvYWRlcnNcbiAqIGh0dHBzOi8vcHJvamVjdHMubHVrZWhhYXMubWUvY3NzLWxvYWRlcnNcbiAqIGh0dHBzOi8vbWF0ZWprdXN0ZWMuZ2l0aHViLmlvL1NwaW5UaGF0U2hpdFxuICovXG5mdW5jdGlvbiB1c2VMb2FkaW5nKCkge1xuICBjb25zdCBjbGFzc05hbWUgPSBgYXBwLWxvYWRpbmdgXG4gIGxldCB0aXRsZVRleHQgPSAnMGkwJ1xuICB0cnkge1xuICAgIHRpdGxlVGV4dCA9XG4gICAgICB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oJ3N5c3RlbS1jb25maWctbG9hZGluZy10ZXh0JykgfHxcbiAgICAgIHdpbmRvdy5sb2NhbFN0b3JhZ2UuZ2V0SXRlbSgnc3lzdGVtLWNvbmZpZy1zaXRlLW5hbWUnKSB8fFxuICAgICAgdGl0bGVUZXh0XG4gIH0gY2F0Y2gge1xuICAgIC8vIGxvY2FsU3RvcmFnZSDkuI3lj6/nlKjml7bkv53nlZnpu5jorqTkuqflk4HlkI1cbiAgfVxuXG4gIC8vIOminOiJsuS4jiBzcmMvdGhlbWUuY3NzIOS/neaMgeS4gOiHtO+8mmxvYWRpbmcg5ZyoIFJlYWN0IC8gdGhlbWUuY3NzIOWKoOi9veWJjeWwseaYvuekuu+8jFxuICAvLyDmi7/kuI3liLDkuLvpopggQ1NTIOWPmOmHj++8jOWboOatpOi/memHjOWGhee9ruS6ri/mmpfkuKTlpZflgLzvvIzpnaAgLmRhcmsg5YiH5o2i44CCXG4gIC8vIOaUueS4u+mimOiJsuaXtuivt+WQjOatpSB0aGVtZS5jc3Mg55qEIC0tY29sb3ItYWNjZW50IC8gLS1jb2xvci1iZy1wcmltYXJ5IC8gLS1jb2xvci10ZXh0LXByaW1hcnnjgIJcbiAgY29uc3Qgc3R5bGVDb250ZW50ID0gYFxuLmFwcC1sb2FkaW5nLXdyYXAge1xuICAtLWxhLWJnOiAjZjVmN2ZhO1xuICAtLWxhLXRleHQ6ICMxNDE4MWY7XG4gIC0tbGEtYWNjZW50OiAjMTZhMzRhO1xuICAtLWxhLXNoYWRvdzogcmdiYSgyMiwgMTYzLCA3NCwgMC4zOCk7XG4gIHBvc2l0aW9uOiBmaXhlZDtcbiAgdG9wOiAwO1xuICBsZWZ0OiAwO1xuICB3aWR0aDogMTAwdnc7XG4gIGhlaWdodDogMTAwdmg7XG4gIGRpc3BsYXk6IGZsZXg7XG4gIGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47XG4gIGFsaWduLWl0ZW1zOiBjZW50ZXI7XG4gIGp1c3RpZnktY29udGVudDogY2VudGVyO1xuICBiYWNrZ3JvdW5kOiB2YXIoLS1sYS1iZyk7XG4gIGNvbG9yOiB2YXIoLS1sYS10ZXh0KTtcbiAgYm9yZGVyLXJhZGl1czogMTBweDtcbiAgei1pbmRleDogOTk5OTk7XG59XG4uYXBwLWxvYWRpbmctd3JhcC5kYXJrIHtcbiAgLS1sYS1iZzogIzBmMTExNTtcbiAgLS1sYS10ZXh0OiAjZThlY2YyO1xuICAtLWxhLWFjY2VudDogIzIyYzU1ZTtcbiAgLS1sYS1zaGFkb3c6IHJnYmEoMzQsIDE5NywgOTQsIDAuMzgpO1xufVxuLiR7Y2xhc3NOYW1lfSB7XG4gIHBvc2l0aW9uOiByZWxhdGl2ZTtcbiAgd2lkdGg6IDQ4cHg7XG4gIGhlaWdodDogNDhweDtcbn1cbi4ke2NsYXNzTmFtZX06OmJlZm9yZSB7XG4gIHBvc2l0aW9uOiBhYnNvbHV0ZTtcbiAgdG9wOiA2MHB4O1xuICBsZWZ0OiAwO1xuICB3aWR0aDogNDhweDtcbiAgaGVpZ2h0OiA1cHg7XG4gIGNvbnRlbnQ6ICcnO1xuICBiYWNrZ3JvdW5kOiB2YXIoLS1sYS1zaGFkb3cpO1xuICBib3JkZXItcmFkaXVzOiA1MCU7XG4gIGFuaW1hdGlvbjogYXBwLWxvYWRpbmctc2hhZG93IDAuNXMgbGluZWFyIGluZmluaXRlO1xufVxuLiR7Y2xhc3NOYW1lfTo6YWZ0ZXIge1xuICBwb3NpdGlvbjogYWJzb2x1dGU7XG4gIHRvcDogMDtcbiAgbGVmdDogMDtcbiAgd2lkdGg6IDEwMCU7XG4gIGhlaWdodDogMTAwJTtcbiAgY29udGVudDogJyc7XG4gIGJhY2tncm91bmQ6IHZhcigtLWxhLWFjY2VudCk7XG4gIGJvcmRlci1yYWRpdXM6IDRweDtcbiAgYW5pbWF0aW9uOiBhcHAtbG9hZGluZy1qdW1wIDAuNXMgbGluZWFyIGluZmluaXRlO1xufVxuLmFwcC1sb2FkaW5nLXRpdGxlIHtcbiAgbWFyZ2luLXRvcDogNjZweDtcbiAgZm9udC1zaXplOiAyMnB4O1xuICBmb250LXdlaWdodDogNjAwO1xuICBsZXR0ZXItc3BhY2luZzogMDtcbn1cbkBrZXlmcmFtZXMgYXBwLWxvYWRpbmctanVtcCB7XG4gIDE1JSB7IGJvcmRlci1ib3R0b20tcmlnaHQtcmFkaXVzOiAzcHg7IH1cbiAgMjUlIHsgdHJhbnNmb3JtOiB0cmFuc2xhdGVZKDlweCkgcm90YXRlKDIyLjVkZWcpOyB9XG4gIDUwJSB7XG4gICAgYm9yZGVyLWJvdHRvbS1yaWdodC1yYWRpdXM6IDQwcHg7XG4gICAgdHJhbnNmb3JtOiB0cmFuc2xhdGVZKDE4cHgpIHNjYWxlKDEsIDAuOSkgcm90YXRlKDQ1ZGVnKTtcbiAgfVxuICA3NSUgeyB0cmFuc2Zvcm06IHRyYW5zbGF0ZVkoOXB4KSByb3RhdGUoNjcuNWRlZyk7IH1cbiAgMTAwJSB7IHRyYW5zZm9ybTogdHJhbnNsYXRlWSgwKSByb3RhdGUoOTBkZWcpOyB9XG59XG5Aa2V5ZnJhbWVzIGFwcC1sb2FkaW5nLXNoYWRvdyB7XG4gIDAlLCAxMDAlIHsgdHJhbnNmb3JtOiBzY2FsZSgxLCAxKTsgfVxuICA1MCUgeyB0cmFuc2Zvcm06IHNjYWxlKDEuMiwgMSk7IH1cbn1cbiAgICBgXG4gIGNvbnN0IG9TdHlsZSA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ3N0eWxlJylcbiAgY29uc3Qgb0RpdiA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpXG4gIGNvbnN0IG9Mb2FkZXIgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdkaXYnKVxuICBjb25zdCBvVGl0bGUgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdkaXYnKVxuXG4gIG9TdHlsZS5pZCA9ICdhcHAtbG9hZGluZy1zdHlsZSdcbiAgb1N0eWxlLmlubmVySFRNTCA9IHN0eWxlQ29udGVudFxuICBvRGl2LmNsYXNzTmFtZSA9ICdhcHAtbG9hZGluZy13cmFwJ1xuICBvTG9hZGVyLmNsYXNzTmFtZSA9IGNsYXNzTmFtZVxuICBvVGl0bGUuY2xhc3NOYW1lID0gJ2FwcC1sb2FkaW5nLXRpdGxlJ1xuICBvVGl0bGUudGV4dENvbnRlbnQgPSB0aXRsZVRleHRcbiAgb0Rpdi5hcHBlbmQob0xvYWRlciwgb1RpdGxlKVxuXG4gIC8vIOWPquWcqOa4suafk+i/m+eoi+mmluasoeWKoOi9ve+8iD0g5bqU55So5ZCv5Yqo77yJ5pe25pi+56S677ya5Yi35pawIC8gZGV2IHNlcnZlciBITVIg5pW06aG16YeN6L29XG4gIC8vIOS8mumHjeaWsOaJp+ihjCBwcmVsb2Fk77yM5L2G5ZCM5LiA5LiqIHRhYiDnmoQgc2Vzc2lvblN0b3JhZ2Ug5LuN5Zyo77yM5o2u5q2k6Lez6L+H44CCXG4gIC8vIOW6lOeUqOecn+ato+mHjeWQr+WQjum7mOiupCBzZXNzaW9u77yI6Z2eIHBlcnNpc3TvvInmuIXnqbrvvIzmoIforrDmtojlpLHvvIxsb2FkaW5nIOmHjeaWsOWHuueOsOOAglxuICBjb25zdCBTSE9XTl9LRVkgPSAnYXBwLWxvYWRpbmctc2hvd24nXG4gIHJldHVybiB7XG4gICAgYXBwZW5kTG9hZGluZygpIHtcbiAgICAgIC8vIOeLrOeri+ezu+e7n+iuvue9rueql+WPo+S4jeaYr+OAjOW6lOeUqOWQr+WKqOOAje+8jOS4jeivpemXquWQr+WKqOeUu+mdouOAglxuICAgICAgLy8g5q+P5LiqIEJyb3dzZXJXaW5kb3cg5pyJ54us56uL55qEIHNlc3Npb25TdG9yYWdl77yM5YWJ6Z2g5qCH6K6w5oum5LiN5L2P44CCXG4gICAgICB0cnkge1xuICAgICAgICBpZiAoXG4gICAgICAgICAgd2luZG93LmxvY2F0aW9uLmhhc2guc3RhcnRzV2l0aCgnIy9zZXR0aW5ncy13aW5kb3cnKSB8fFxuICAgICAgICAgIHdpbmRvdy5sb2NhdGlvbi5oYXNoLnN0YXJ0c1dpdGgoJyMvcmVmZXJlbmNlLXBpY2tlci13aW5kb3cnKVxuICAgICAgICApIHtcbiAgICAgICAgICByZXR1cm5cbiAgICAgICAgfVxuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIC8vIGxvY2F0aW9uIOW8guW4uOaXtue7p+e7rei1sOS4i+mdoueahOW4uOinhOWIpOWumlxuICAgICAgfVxuICAgICAgdHJ5IHtcbiAgICAgICAgaWYgKHdpbmRvdy5zZXNzaW9uU3RvcmFnZS5nZXRJdGVtKFNIT1dOX0tFWSkgPT09ICcxJykgcmV0dXJuXG4gICAgICAgIHdpbmRvdy5zZXNzaW9uU3RvcmFnZS5zZXRJdGVtKFNIT1dOX0tFWSwgJzEnKVxuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIC8vIHNlc3Npb25TdG9yYWdlIOS4jeWPr+eUqO+8iOmakOengeaooeW8j+etie+8ieaXtumAgOWbnuavj+asoemDveaYvuekuu+8jOS4jeW9seWTjeS4u+a1geeoi+OAglxuICAgICAgfVxuICAgICAgLy8g5Li76aKY5Yik5pat5b+F6aG75pS+5ZyoIGRvbVJlYWR5IOS5i+WQju+8mnByZWxvYWQg5pep5LqOIGluZGV4Lmh0bWwg55qE5ZCM5q2l5Li76aKY6ISa5pys77yMXG4gICAgICAvLyDlnKjmqKHlnZfpobblsYLor7sgZG9jdW1lbnRFbGVtZW50IOeahCBkYXJrIGNsYXNzIOS4gOWumuivu+S4jeWIsO+8jOaal+iJsuS4u+mimOS8muaYvuekuuaIkOS6ruiJsuOAglxuICAgICAgaWYgKGRvY3VtZW50LmRvY3VtZW50RWxlbWVudD8uY2xhc3NMaXN0LmNvbnRhaW5zKCdkYXJrJykpIHtcbiAgICAgICAgb0Rpdi5jbGFzc0xpc3QuYWRkKCdkYXJrJylcbiAgICAgIH1cbiAgICAgIHNhZmVET00uYXBwZW5kKGRvY3VtZW50LmhlYWQsIG9TdHlsZSlcbiAgICAgIHNhZmVET00uYXBwZW5kKGRvY3VtZW50LmJvZHksIG9EaXYpXG4gICAgfSxcbiAgICByZW1vdmVMb2FkaW5nKCkge1xuICAgICAgc2FmZURPTS5yZW1vdmUoZG9jdW1lbnQuaGVhZCwgb1N0eWxlKVxuICAgICAgc2FmZURPTS5yZW1vdmUoZG9jdW1lbnQuYm9keSwgb0RpdilcbiAgICB9LFxuICB9XG59XG5cbi8vIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS1cblxuY29uc3QgeyBhcHBlbmRMb2FkaW5nLCByZW1vdmVMb2FkaW5nIH0gPSB1c2VMb2FkaW5nKClcbmRvbVJlYWR5KCkudGhlbihhcHBlbmRMb2FkaW5nKVxuXG53aW5kb3cub25tZXNzYWdlID0gKGV2KSA9PiB7XG4gIGlmIChldi5kYXRhPy5wYXlsb2FkID09PSAncmVtb3ZlTG9hZGluZycpIHJlbW92ZUxvYWRpbmcoKVxufVxuXG5zZXRUaW1lb3V0KHJlbW92ZUxvYWRpbmcsIDQ5OTkpXG5cblxuIl0sIm1hcHBpbmdzIjoiO0FBQUEsSUFBTSxFQUFFLGVBQWUsYUFBYSxhQUFhLFFBQVEsVUFBVTs7QUF5Q25FLElBQU0saUNBQWlCLElBQUksSUFBWTtDQUNyQztDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtBQUNGLENBQUM7O0FBR0QsSUFBTSwrQkFBZSxJQUFJLElBQVksQ0FDbkMsb0JBQ0YsQ0FBQzs7QUFHRCxJQUFNLHlDQUF5QixJQUFJLElBQVk7Q0FDN0M7Q0FFQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtBQUNGLENBQUM7O0FBR0QsSUFBTSwrQkFBZSxJQUFJLElBQVk7Q0FDbkM7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNBO0NBQ0E7Q0FDQTtDQUNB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