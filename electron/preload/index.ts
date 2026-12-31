const { contextBridge, ipcRenderer, webUtils } = require('electron') as typeof import('electron')
import type { WechatGatewayApi } from '../../src/types/wechat-gateway'
import type {
  LocalSkillPayload,
  SkillRegistryChange,
  SystemPluginSkillPayload,
} from '../../src/types/skill-tools'
import type { ExternalBrowserApi } from '../../src/types/external-browser'
import type {
  MemoryNotesApi,
  SaveLocalMemoryInput,
} from '../../src/types/memory-notes'
import type { SettingsStorageApi } from '../../src/types/settings-storage'
import type { PaymentWindowApi } from '../../src/types/payment-window'
import type { WechatLoginWindowApi } from '../../src/types/wechat-login-window'
import type { SettingsWindowApi } from '../../src/types/settings-window'
import type { ModelProviderApi } from '../../src/types/model-provider'
import type { ModelKeysApi } from '../../src/types/model-keys'
import type { ReferencePickerWindowApi } from '../../src/types/reference-picker-window'
import type { VoiceCallWindowApi } from '../../src/types/voice-call-window'
import type { VoiceRealtimeApi } from '../../src/types/voice-realtime'
import type { DataExportApi } from '../../src/types/data-export'
import type { TaskRunnerApi } from '../../src/types/task-runner'
import type { SoulToolsApi } from '../../src/types/soul-tools'
import type { DesktopControlApi } from '../../src/types/desktop-control'
import type { AuthTokensApi } from '../../src/types/auth-tokens'
import type { ClipboardImageApi } from '../../src/types/clipboard-image'
import type { AppSettingsApi } from '../../src/types/app-settings'

// --------- IPC 通道白名单 ---------
//
// 两层白名单：
// 1. 通用 ipcRenderer（window.ipcRenderer.invoke/send/on/off）只放行
//    渲染层 src 里实际以通用方式调用的通道（GENERIC_*）。
//    具名 API 专属通道（terminal:tool、desktop-control:*、model-keys:*
//    等敏感能力）不再能经通用入口绕过具名包装直接调用。
// 2. 本文件具名 API（window.xxx）内部走 NAMED_* 白名单；
//    invokeChannel/sendChannel/onChannel/offChannel 校验
//    NAMED ∪ GENERIC，通用入口额外收紧到 GENERIC。
// 新增主进程能力时必须同步登记：具名 API 用到的进 NAMED_*，
// 渲染层通用调用的进 GENERIC_*，否则会收到明确的“未授权”错误。

/** 渲染层通用 ipcRenderer.invoke 实际使用的通道。 */
const GENERIC_INVOKE = new Set<string>([
  'admin:elevate',
  'admin:status',
  'app:get-version',
  'auth:user-profile:sync',
  'browser:clear-session',
  'clipboard:write-image',
  'image:download',
  'image:read-data-url',
  'memory:list-agents',
  'memory:load-agent',
  'memory:save-agent-soul',
  'checkpoint:save',
  'checkpoint:load',
  'checkpoint:clear',
  'conversation-list:load',
  'conversation-list:save',
  'message-cache:clear',
  'message-cache:load',
  'message-cache:save',
  'soul:open-root',
  'update:cancel-download',
  'update:check',
  'update:install',
  'update:launch-installed',
  'update:start-download',
])

/** 渲染层通用 ipcRenderer.send 实际使用的通道。 */
const GENERIC_SEND = new Set<string>([
  'client-chat-timing',
])

/** 渲染层通用 ipcRenderer.on/off 实际订阅的事件通道。 */
const GENERIC_EVENT_CHANNELS = new Set<string>([
  'auth:user-profile:changed',
  // 渲染层 api 层以通用 ipcRenderer.on 订阅令牌变更通知（无载荷，仅触发重加载）
  'auth-tokens:changed',
  'browser:open-tab',
  'main-process-message',
  'reference-picker-window:initial-type',
  'settings-window:initial-key',
  'update:download-progress',
  'update:downloaded',
  'update:error',
  'window:maximized',
  'settings-window:changed',
])

/** 具名 API 内部使用的 invoke 通道（不经通用入口放行）。 */
const NAMED_INVOKE = new Set<string>([
  'auth-tokens:get',
  'auth-tokens:set',
  'auth-tokens:clear',
  'wechat:bind-platform-account',
  'app:get-app-behavior',
  'app:get-close-behavior',
  'app:get-login-item',
  'app:open-user-data-directory',
  'app:quit',
  'app:set-global-shortcut',
  'app:set-keep-awake',
  'app:set-login-item',
  'cache:clear',
  'cache:size',
  'tray:get-visible',
  'tray:set-visible',
  'data-export:downloads-directory',
  'data-export:save',
  'desktop-control:act',
  'desktop-control:focus',
  'desktop-control:observe',
  'desktop-control:pause',
  'desktop-control:peek',
  'desktop-control:resume',
  'desktop-control:start',
  'desktop-control:status',
  'desktop-control:stop',
  'desktop-control:wait',
  'desktop-control:windows',
  'desktop:tool',
  'external-browser:execute',
  'memory-notes:clear',
  'memory-notes:context',
  'memory-notes:list',
  'memory-notes:open-vault',
  'memory-notes:read-by-title',
  'memory-notes:remove',
  'memory-notes:save',
  'model-keys:get',
  'model-keys:remove',
  'model-keys:set',
  'model-keys:status',
  'model-provider:probe',
  'notify:is-supported',
  'notify:show',
  'payment:close',
  'payment:open',
  'reference-picker-window:close',
  'reference-picker-window:open',
  'reference-picker-window:remove',
  'reference-picker-window:select',
  'settings-storage:load-memories',
  'settings-storage:load-settings',
  'settings-storage:save-memories',
  'settings-storage:save-settings',
  'settings-storage:status',
  'settings-window:changed',
  'settings-window:close',
  'settings-window:open',
  'skill-registry:get',
  'skill-registry:load',
  'skill-registry:read-resource',
  'skill-registry:refresh',
  'skill:delete-local',
  'skill:get-root',
  'skill:prune-local',
  'skill:run',
  'skill:save-local',
  'skill:sync-system-plugins',
  'soul:read',
  'soul:write',
  'task:run-script',
  'terminal:cancel',
  'terminal:tool',
  'voice-call-window:close',
  'voice-call-window:get-always-on-top',
  'voice-call-window:hangup',
  'voice-call-window:minimize',
  'voice-call-window:open',
  'voice-call-window:set-always-on-top',
  'voice-call-window:state',
  'voice-realtime:audio',
  'voice-realtime:cancel',
  'voice-realtime:mute',
  'voice-realtime:start',
  'voice-realtime:stop',
  'voice-realtime:tool-result',
  'voice-realtime:unmute',
  'web:tool',
  'wechat-login:close',
  'wechat-login:open',
  'wechat:cancel-bind',
  'wechat:get-bind-credentials',
  'wechat:get-status',
  'wechat:list-chats',
  'wechat:poll-status',
  'wechat:send',
  'wechat:set-server-managed',
  'wechat:start-bind',
  'wechat:start-polling',
  'wechat:stop-polling',
  'wechat:unbind',
  'window:control',
  'window:edit',
  'window:hide-to-tray',
  'window:view',
])

/** 具名 API 内部使用的 send 通道。 */
const NAMED_SEND = new Set<string>([
  'app:set-close-behavior',
  'app:set-minimize-to-tray',
  'notify:incoming',
  'notify:set-unread-count',
])

/** 具名 API 内部订阅的事件通道。 */
const NAMED_EVENT_CHANNELS = new Set<string>([
  'auth-tokens:changed',
  'notification:clicked',
  'reference-picker-window:removed',
  'reference-picker-window:selected',
  'settings-window:changed',
  'skill-registry:changed',
  'voice-call-window:closed',
  'voice-call-window:state',
  'voice-call-window:switch',
  'voice-realtime:event',
  'wechat:message',
  'window:close-hidden',
  'wechat:status',
])

const ALLOWED_INVOKE = new Set<string>([...GENERIC_INVOKE, ...NAMED_INVOKE])
const ALLOWED_SEND = new Set<string>([...GENERIC_SEND, ...NAMED_SEND])
const ALLOWED_EVENT_CHANNELS = new Set<string>([
  ...GENERIC_EVENT_CHANNELS,
  ...NAMED_EVENT_CHANNELS,
])

function unauthorizedChannel(kind: string, channel: unknown): Error {
  return new Error(`IPC ${kind} 通道未授权：${String(channel)}`)
}

function invokeChannel(
  channel: string,
  ...args: unknown[]
): Promise<any> {
  if (typeof channel !== 'string' || !ALLOWED_INVOKE.has(channel)) {
    return Promise.reject(unauthorizedChannel('invoke', channel))
  }
  return ipcRenderer.invoke(channel, ...args)
}

function sendChannel(channel: string, ...args: unknown[]): void {
  if (typeof channel !== 'string' || !ALLOWED_SEND.has(channel)) {
    throw unauthorizedChannel('send', channel)
  }
  ipcRenderer.send(channel, ...args)
}

/** 通用 ipcRenderer.invoke：只放行 GENERIC_INVOKE，不含具名专属通道。 */
function genericInvokeChannel(
  channel: string,
  ...args: unknown[]
): Promise<any> {
  if (typeof channel !== 'string' || !GENERIC_INVOKE.has(channel)) {
    return Promise.reject(unauthorizedChannel('invoke', channel))
  }
  return ipcRenderer.invoke(channel, ...args)
}

/** 通用 ipcRenderer.send：只放行 GENERIC_SEND。 */
function genericSendChannel(channel: string, ...args: unknown[]): void {
  if (typeof channel !== 'string' || !GENERIC_SEND.has(channel)) {
    throw unauthorizedChannel('send', channel)
  }
  ipcRenderer.send(channel, ...args)
}

// contextBridge 不能直接把渲染层函数交给 ipcRenderer.on（跨上下文），
// 必须包一层；同时保存「原函数 → 包装函数」映射，让 off 能真正移除，
// 否则每次 React effect 卸载都会残留一个监听器。
const eventWrapperMap = new WeakMap<
  (...args: any[]) => void,
  (event: Electron.IpcRendererEvent, ...args: any[]) => void
>()

function onChannel(
  channel: string,
  listener: (event: Electron.IpcRendererEvent, ...args: any[]) => void,
  allowed: Set<string> = ALLOWED_EVENT_CHANNELS,
) {
  if (typeof channel !== 'string' || !allowed.has(channel)) {
    throw unauthorizedChannel('event', channel)
  }
  const wrapped = (event: Electron.IpcRendererEvent, ...args: any[]) =>
    listener(event, ...args)
  eventWrapperMap.set(listener, wrapped)
  return ipcRenderer.on(channel, wrapped)
}

function offChannel(
  channel: string,
  listener: (...args: any[]) => void,
  allowed: Set<string> = ALLOWED_EVENT_CHANNELS,
): void {
  if (typeof channel !== 'string' || !allowed.has(channel)) {
    throw unauthorizedChannel('event', channel)
  }
  const wrapped = eventWrapperMap.get(listener)
  ipcRenderer.off(channel, wrapped ?? listener)
  if (wrapped) eventWrapperMap.delete(listener)
}

// --------- Expose some API to the Renderer process ---------
// 保持原有 on/off/send/invoke 签名，但通用入口只放行 GENERIC_* 通道。
// 通用入口只放行 GENERIC_*；具名专属通道必须走下面的 window.xxx API。
contextBridge.exposeInMainWorld('ipcRenderer', {
  on(...args: Parameters<typeof ipcRenderer.on>) {
    const [channel, listener] = args
    return onChannel(
      channel,
      (event, ...rest) => listener(event, ...rest),
      GENERIC_EVENT_CHANNELS,
    )
  },
  off(...args: Parameters<typeof ipcRenderer.off>) {
    const [channel, ...omit] = args
    return offChannel(channel, ...omit, GENERIC_EVENT_CHANNELS)
  },
  send(...args: Parameters<typeof ipcRenderer.send>) {
    const [channel, ...omit] = args
    return genericSendChannel(channel, ...omit)
  },
  invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
    const [channel, ...omit] = args
    return genericInvokeChannel(channel, ...omit)
  },
})

contextBridge.exposeInMainWorld('windowActions', {
  edit: (action: string) => invokeChannel('window:edit', action),
  view: (action: string) => invokeChannel('window:view', action),
  control: (action: string) => invokeChannel('window:control', action),
  /** 真正退出应用（关闭确认弹窗的「直接退出」）；置位 isQuitting 后 app.quit() */
  quit: () => invokeChannel('app:quit'),
})

/**
 * 复制图片到系统剪贴板：http(s) 只传地址、主进程下载（渲染层 fetch 远端
 * 图片会被 CORS 拦截）；data:/blob: 由渲染层 fetch 成 ArrayBuffer 再传。
 */
const clipboardImageApi: ClipboardImageApi = {
  writeImage: (source) => invokeChannel('clipboard:write-image', source),
}
contextBridge.exposeInMainWorld('clipboardImage', clipboardImageApi)

contextBridge.exposeInMainWorld('desktopTools', {
  tool: (name: string, args: unknown) => invokeChannel('desktop:tool', name, args),
})

const desktopControlApi: DesktopControlApi = {
  start: (options) => invokeChannel('desktop-control:start', options),
  stop: () => invokeChannel('desktop-control:stop'),
  peek: (options) => invokeChannel('desktop-control:peek', options),
  observe: (options) => invokeChannel('desktop-control:observe', options),
  act: (options) => invokeChannel('desktop-control:act', options),
  wait: (options) => invokeChannel('desktop-control:wait', options),
  windows: () => invokeChannel('desktop-control:windows'),
  focus: (options) => invokeChannel('desktop-control:focus', options),
  status: () => invokeChannel('desktop-control:status'),
  pause: () => invokeChannel('desktop-control:pause'),
  resume: () => invokeChannel('desktop-control:resume'),
}
contextBridge.exposeInMainWorld('desktopControl', desktopControlApi)

const dataExportApi: DataExportApi = {
  save: (payload) => invokeChannel('data-export:save', payload),
  downloadsDirectory: () => invokeChannel('data-export:downloads-directory'),
}
contextBridge.exposeInMainWorld('dataExport', dataExportApi)

const soulToolsApi: SoulToolsApi = {
  read: (agentName: string) => invokeChannel('soul:read', agentName),
  write: (agentName: string, content: string) =>
    invokeChannel('soul:write', { agentName, content }),
}
contextBridge.exposeInMainWorld('soulTools', soulToolsApi)

const taskRunnerApi: TaskRunnerApi = {
  run: (payload) => invokeChannel('task:run-script', payload),
}
contextBridge.exposeInMainWorld('taskRunner', taskRunnerApi)

contextBridge.exposeInMainWorld('terminalTools', {
  tool: (name: string, args: unknown) => invokeChannel('terminal:tool', name, args),
  cancel: () => invokeChannel('terminal:cancel'),
})

const paymentWindowApi: PaymentWindowApi = {
  open: (url: string) => invokeChannel('payment:open', url),
  close: () => invokeChannel('payment:close'),
}
contextBridge.exposeInMainWorld('paymentWindow', paymentWindowApi)

const wechatLoginWindowApi: WechatLoginWindowApi = {
  open: (url: string) => invokeChannel('wechat-login:open', url),
  close: () => invokeChannel('wechat-login:close'),
}
contextBridge.exposeInMainWorld('wechatLoginWindow', wechatLoginWindowApi)

const settingsWindowApi: SettingsWindowApi = {
  open: (key?: string, themeMode?: 'light' | 'dark' | 'system') =>
    invokeChannel('settings-window:open', key, themeMode),
  close: () => invokeChannel('settings-window:close'),
  broadcastChange: (payload: unknown) =>
    invokeChannel('settings-window:changed', payload),
  onChange: (callback: (payload: unknown) => void) => {
    const listener = (_event: unknown, payload: unknown) => callback(payload)
    onChannel('settings-window:changed', listener)
    return () => offChannel('settings-window:changed', listener)
  },
}
contextBridge.exposeInMainWorld('settingsWindow', settingsWindowApi)

const referencePickerWindowApi: ReferencePickerWindowApi = {
  open: (type?: string, multi?: boolean) =>
    invokeChannel('reference-picker-window:open', type, multi === true),
  close: () => invokeChannel('reference-picker-window:close'),
  select: (payload) => invokeChannel('reference-picker-window:select', payload),
  onSelected: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('reference-picker-window:selected', listener)
    return () => offChannel('reference-picker-window:selected', listener)
  },
  remove: (type: string) => invokeChannel('reference-picker-window:remove', type),
  onRemoved: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('reference-picker-window:removed', listener)
    return () => offChannel('reference-picker-window:removed', listener)
  },
}
contextBridge.exposeInMainWorld('referencePickerWindow', referencePickerWindowApi)

const voiceCallWindowApi: VoiceCallWindowApi = {
  open: (options) => invokeChannel('voice-call-window:open', options),
  hangup: (payload) => invokeChannel('voice-call-window:hangup', payload),
  syncState: (state) => invokeChannel('voice-call-window:state', state),
  minimize: () => invokeChannel('voice-call-window:minimize'),
  closeSelf: (payload) => invokeChannel('voice-call-window:close', payload),
  getAlwaysOnTop: () => invokeChannel('voice-call-window:get-always-on-top'),
  setAlwaysOnTop: (value) =>
    invokeChannel('voice-call-window:set-always-on-top', value),
  onClosed: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('voice-call-window:closed', listener)
    return () => offChannel('voice-call-window:closed', listener)
  },
  onState: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('voice-call-window:state', listener)
    return () => offChannel('voice-call-window:state', listener)
  },
  onSwitch: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('voice-call-window:switch', listener)
    return () => offChannel('voice-call-window:switch', listener)
  },
}
contextBridge.exposeInMainWorld('voiceCallWindow', voiceCallWindowApi)

const voiceRealtimeApi: VoiceRealtimeApi = {
  start: (options) => invokeChannel('voice-realtime:start', options),
  stop: () => invokeChannel('voice-realtime:stop'),
  mute: () => invokeChannel('voice-realtime:mute'),
  unmute: () => invokeChannel('voice-realtime:unmute'),
  cancel: () => invokeChannel('voice-realtime:cancel'),
  sendAudio: (pcmBase64) => invokeChannel('voice-realtime:audio', pcmBase64),
  sendToolResult: (payload) =>
    invokeChannel('voice-realtime:tool-result', payload),
  onEvent: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('voice-realtime:event', listener)
    return () => offChannel('voice-realtime:event', listener)
  },
}
contextBridge.exposeInMainWorld('voiceRealtime', voiceRealtimeApi)

const externalBrowserApi: ExternalBrowserApi = {
  execute: (action, args = {}) =>
    invokeChannel('external-browser:execute', action, args),
}
contextBridge.exposeInMainWorld('externalBrowser', externalBrowserApi)

const memoryNotesApi: MemoryNotesApi = {
  list: () => invokeChannel('memory-notes:list'),
  save: (input: SaveLocalMemoryInput) =>
    invokeChannel('memory-notes:save', input),
  context: (query?: string) =>
    invokeChannel('memory-notes:context', query),
  readByTitle: (title: string) =>
    invokeChannel('memory-notes:read-by-title', title),
  remove: (id: string) => invokeChannel('memory-notes:remove', id),
  clear: () => invokeChannel('memory-notes:clear'),
  openVault: () => invokeChannel('memory-notes:open-vault'),
}
contextBridge.exposeInMainWorld('memoryNotes', memoryNotesApi)

const settingsStorageApi: SettingsStorageApi = {
  loadSettings: () => invokeChannel('settings-storage:load-settings'),
  saveSettings: (settings: unknown) =>
    invokeChannel('settings-storage:save-settings', settings),
  loadMemories: () => invokeChannel('settings-storage:load-memories'),
  saveMemories: (memories: unknown[]) =>
    invokeChannel('settings-storage:save-memories', memories),
  getStatus: () => invokeChannel('settings-storage:status'),
}
contextBridge.exposeInMainWorld('settingsStorage', settingsStorageApi)

/** 自建供应商的连通性探测：渲染进程发不了跨域请求，走主进程 */
const modelProviderApi: ModelProviderApi = {
  probe: (input) => invokeChannel('model-provider:probe', input),
}
contextBridge.exposeInMainWorld('modelProvider', modelProviderApi)

/** 自建模型 Key 只存在本机，渲染进程只拿摘要 */
const modelKeysApi: ModelKeysApi = {
  get: (providerId) => invokeChannel('model-keys:get', providerId),
  set: (providerId, keys) => invokeChannel('model-keys:set', providerId, keys),
  status: () => invokeChannel('model-keys:status'),
  remove: (providerId) => invokeChannel('model-keys:remove', providerId),
}
contextBridge.exposeInMainWorld('modelKeys', modelKeysApi)

/** 登录令牌只存主进程 safeStorage 密文，渲染层启动时加载进内存缓存 */
const authTokensApi: AuthTokensApi = {
  get: () => invokeChannel('auth-tokens:get'),
  set: (partial) => invokeChannel('auth-tokens:set', partial),
  clear: () => invokeChannel('auth-tokens:clear'),
}
contextBridge.exposeInMainWorld('authTokens', authTokensApi)

contextBridge.exposeInMainWorld('skillTools', {
  saveLocal: (payload: LocalSkillPayload, userUid: string) =>
    invokeChannel('skill:save-local', payload, userUid),
  deleteLocal: (skillId: number, userUid: string) =>
    invokeChannel('skill:delete-local', skillId, userUid),
  getRoot: (userUid: string) => invokeChannel('skill:get-root', userUid),
  pruneLocal: (keepSkillIds: number[], userUid: string) =>
    invokeChannel('skill:prune-local', keepSkillIds, userUid),
  run: (request: unknown) => invokeChannel('skill:run', request),
  getRegistry: (userUid: string) =>
    invokeChannel('skill-registry:get', userUid),
  refreshRegistry: (userUid: string) =>
    invokeChannel('skill-registry:refresh', userUid),
  loadRegistrySkill: (skillId: string, userUid: string) =>
    invokeChannel('skill-registry:load', skillId, userUid),
  readSkillResource: (skillId: string, relativePath: string, userUid: string) =>
    invokeChannel('skill-registry:read-resource', skillId, relativePath, userUid),
  onRegistryChanged: (callback: (change: SkillRegistryChange) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, change: SkillRegistryChange) =>
      callback(change)
    onChannel('skill-registry:changed', listener)
    return () => offChannel('skill-registry:changed', listener)
  },
  syncSystemPlugins: (
    plugins: SystemPluginSkillPayload[],
    userUid: string,
  ) => invokeChannel('skill:sync-system-plugins', plugins, userUid),
})

contextBridge.exposeInMainWorld('webTools', {
  tool: (name: string, args: unknown) =>
    invokeChannel('web:tool', name, args),
})

contextBridge.exposeInMainWorld('fileTools', {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
})

contextBridge.exposeInMainWorld('cacheTools', {
  clear: () => invokeChannel('cache:clear'),
  size: () => invokeChannel('cache:size'),
})

/**
 * 设置补全具名 API：开机自启 / 缓存大小 / 数据目录 / 托盘 / 关闭行为。
 * setCloseBehavior / setMinimizeToTray 是同步 send 推送（无返回值），
 * 渲染层启动后与改设置时
 * 各推一次；其余为 invoke。形状见 src/types/app-settings.ts。
 */
const appSettingsApi: AppSettingsApi = {
  getLoginItem: () => invokeChannel('app:get-login-item'),
  setLoginItem: (input) => invokeChannel('app:set-login-item', input),
  getCacheSize: () => invokeChannel('cache:size'),
  openUserDataDirectory: () =>
    invokeChannel('app:open-user-data-directory'),
  hideToTray: () => invokeChannel('window:hide-to-tray'),
  getTrayVisible: () => invokeChannel('tray:get-visible'),
  setTrayVisible: (visible: boolean) =>
    invokeChannel('tray:set-visible', visible),
  getCloseBehavior: () => invokeChannel('app:get-close-behavior'),
  setCloseBehavior: (behavior) =>
    sendChannel('app:set-close-behavior', behavior),
  setMinimizeToTray: (enabled: boolean) =>
    sendChannel('app:set-minimize-to-tray', enabled),
  getAppBehavior: () => invokeChannel('app:get-app-behavior'),
  setKeepAwake: (enabled: boolean) =>
    invokeChannel('app:set-keep-awake', enabled),
  setGlobalShortcut: (enabled: boolean) =>
    invokeChannel('app:set-global-shortcut', enabled),
  onCloseHidden: (callback) => {
    const listener = (_event: unknown, payload: unknown) =>
      callback(payload as Parameters<typeof callback>[0])
    onChannel('window:close-hidden', listener)
    return () => offChannel('window:close-hidden', listener)
  },
}
contextBridge.exposeInMainWorld('appSettings', appSettingsApi)

contextBridge.exposeInMainWorld('notify', {
  isSupported: () => invokeChannel('notify:is-supported'),
  show: (payload: unknown) => invokeChannel('notify:show', payload),
  incoming: (payload: unknown) => sendChannel('notify:incoming', payload),
  setUnreadCount: (count: number) =>
    sendChannel('notify:set-unread-count', count),
  onClicked: (callback: (payload: unknown) => void) => {
    const listener = (_event: unknown, payload: unknown) => callback(payload)
    onChannel('notification:clicked', listener)
    return () => offChannel('notification:clicked', listener)
  },
})

const wechatGatewayApi: WechatGatewayApi = {
  getStatus: () => invokeChannel('wechat:get-status'),
  startBind: () => invokeChannel('wechat:start-bind'),
  pollBindStatus: () => invokeChannel('wechat:poll-status'),
  cancelBind: () => invokeChannel('wechat:cancel-bind'),
  unbind: () => invokeChannel('wechat:unbind'),
  getBindCredentials: () => invokeChannel('wechat:get-bind-credentials'),
  bindPlatformAccount: (params) =>
    invokeChannel('wechat:bind-platform-account', params),
  startPolling: () => invokeChannel('wechat:start-polling'),
  stopPolling: () => invokeChannel('wechat:stop-polling'),
  setServerManaged: (enabled: boolean) =>
    invokeChannel('wechat:set-server-managed', enabled),
  sendMessage: (to: string, text: string, contextToken?: string) =>
    invokeChannel('wechat:send', to, text, contextToken),
  listChats: () => invokeChannel('wechat:list-chats'),
  onMessage: (callback) => {
    const listener = (_event: unknown, message: unknown) =>
      callback(message as Parameters<typeof callback>[0])
    onChannel('wechat:message', listener)
    return () => offChannel('wechat:message', listener)
  },
  onStatusChange: (callback) => {
    const listener = (_event: unknown, status: unknown) =>
      callback(status as Parameters<typeof callback>[0])
    onChannel('wechat:status', listener)
    return () => offChannel('wechat:status', listener)
  },
}
contextBridge.exposeInMainWorld('wechatGateway', wechatGatewayApi)

// --------- Preload scripts loading ---------
function domReady(condition: DocumentReadyState[] = ['complete', 'interactive']) {
  return new Promise(resolve => {
    if (condition.includes(document.readyState)) {
      resolve(true)
    } else {
      document.addEventListener('readystatechange', () => {
        if (condition.includes(document.readyState)) {
          resolve(true)
        }
      })
    }
  })
}

const safeDOM = {
  append(parent: HTMLElement, child: HTMLElement) {
    if (!Array.from(parent.children).find(e => e === child)) {
      return parent.appendChild(child)
    }
  },
  remove(parent: HTMLElement, child: HTMLElement) {
    if (Array.from(parent.children).find(e => e === child)) {
      return parent.removeChild(child)
    }
  },
}

/**
 * https://tobiasahlin.com/spinkit
 * https://connoratherton.com/loaders
 * https://projects.lukehaas.me/css-loaders
 * https://matejkustec.github.io/SpinThatShit
 */
function useLoading() {
  const className = `app-loading`
  let titleText = '0i0'
  try {
    titleText =
      window.localStorage.getItem('system-config-loading-text') ||
      window.localStorage.getItem('system-config-site-name') ||
      titleText
  } catch {
    // localStorage 不可用时保留默认产品名
  }

  // 颜色与 src/theme.css 保持一致：loading 在 React / theme.css 加载前就显示，
  // 拿不到主题 CSS 变量，因此这里内置亮/暗两套值，靠 .dark 切换。
  // 改主题色时请同步 theme.css 的 --color-accent / --color-bg-primary / --color-text-primary。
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
    `
  const oStyle = document.createElement('style')
  const oDiv = document.createElement('div')
  const oLoader = document.createElement('div')
  const oTitle = document.createElement('div')

  oStyle.id = 'app-loading-style'
  oStyle.innerHTML = styleContent
  oDiv.className = 'app-loading-wrap'
  oLoader.className = className
  oTitle.className = 'app-loading-title'
  oTitle.textContent = titleText
  oDiv.append(oLoader, oTitle)

  // 只在渲染进程首次加载（= 应用启动）时显示：刷新 / dev server HMR 整页重载
  // 会重新执行 preload，但同一个 tab 的 sessionStorage 仍在，据此跳过。
  // 应用真正重启后默认 session（非 persist）清空，标记消失，loading 重新出现。
  const SHOWN_KEY = 'app-loading-shown'
  return {
    appendLoading() {
      // 独立系统设置窗口不是「应用启动」，不该闪启动画面。
      // 每个 BrowserWindow 有独立的 sessionStorage，光靠标记拦不住。
      try {
        if (
          window.location.hash.startsWith('#/settings-window') ||
          window.location.hash.startsWith('#/reference-picker-window')
        ) {
          return
        }
      } catch {
        // location 异常时继续走下面的常规判定
      }
      try {
        if (window.sessionStorage.getItem(SHOWN_KEY) === '1') return
        window.sessionStorage.setItem(SHOWN_KEY, '1')
      } catch {
        // sessionStorage 不可用（隐私模式等）时退回每次都显示，不影响主流程。
      }
      // 主题判断必须放在 domReady 之后：preload 早于 index.html 的同步主题脚本，
      // 在模块顶层读 documentElement 的 dark class 一定读不到，暗色主题会显示成亮色。
      if (document.documentElement?.classList.contains('dark')) {
        oDiv.classList.add('dark')
      }
      safeDOM.append(document.head, oStyle)
      safeDOM.append(document.body, oDiv)
    },
    removeLoading() {
      safeDOM.remove(document.head, oStyle)
      safeDOM.remove(document.body, oDiv)
    },
  }
}

// ----------------------------------------------------------------------

const { appendLoading, removeLoading } = useLoading()
domReady().then(appendLoading)

window.onmessage = (ev) => {
  if (ev.data?.payload === 'removeLoading') removeLoading()
}

setTimeout(removeLoading, 4999)


