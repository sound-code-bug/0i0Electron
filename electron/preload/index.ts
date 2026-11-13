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
import type { DataExportApi } from '../../src/types/data-export'
import type { TaskRunnerApi } from '../../src/types/task-runner'
import type { SoulToolsApi } from '../../src/types/soul-tools'
import type { DesktopControlApi } from '../../src/types/desktop-control'

// --------- Expose some API to the Renderer process ---------
contextBridge.exposeInMainWorld('ipcRenderer', {
  on(...args: Parameters<typeof ipcRenderer.on>) {
    const [channel, listener] = args
    return ipcRenderer.on(channel, (event, ...args) => listener(event, ...args))
  },
  off(...args: Parameters<typeof ipcRenderer.off>) {
    const [channel, ...omit] = args
    return ipcRenderer.off(channel, ...omit)
  },
  send(...args: Parameters<typeof ipcRenderer.send>) {
    const [channel, ...omit] = args
    return ipcRenderer.send(channel, ...omit)
  },
  invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
    const [channel, ...omit] = args
    return ipcRenderer.invoke(channel, ...omit)
  },

  // You can expose other APTs you need here.
  // ...
})

contextBridge.exposeInMainWorld('windowActions', {
  edit: (action: string) => ipcRenderer.invoke('window:edit', action),
  view: (action: string) => ipcRenderer.invoke('window:view', action),
  control: (action: string) => ipcRenderer.invoke('window:control', action),
})

contextBridge.exposeInMainWorld('desktopTools', {
  tool: (name: string, args: unknown) => ipcRenderer.invoke('desktop:tool', name, args),
})

const desktopControlApi: DesktopControlApi = {
  start: (options) => ipcRenderer.invoke('desktop-control:start', options),
  stop: () => ipcRenderer.invoke('desktop-control:stop'),
  observe: (options) => ipcRenderer.invoke('desktop-control:observe', options),
  act: (options) => ipcRenderer.invoke('desktop-control:act', options),
  wait: (options) => ipcRenderer.invoke('desktop-control:wait', options),
  windows: () => ipcRenderer.invoke('desktop-control:windows'),
  focus: (options) => ipcRenderer.invoke('desktop-control:focus', options),
  status: () => ipcRenderer.invoke('desktop-control:status'),
  pause: () => ipcRenderer.invoke('desktop-control:pause'),
  resume: () => ipcRenderer.invoke('desktop-control:resume'),
}
contextBridge.exposeInMainWorld('desktopControl', desktopControlApi)

const dataExportApi: DataExportApi = {
  save: (payload) => ipcRenderer.invoke('data-export:save', payload),
  downloadsDirectory: () => ipcRenderer.invoke('data-export:downloads-directory'),
}
contextBridge.exposeInMainWorld('dataExport', dataExportApi)

const soulToolsApi: SoulToolsApi = {
  read: (agentName: string) => ipcRenderer.invoke('soul:read', agentName),
  write: (agentName: string, content: string) =>
    ipcRenderer.invoke('soul:write', { agentName, content }),
}
contextBridge.exposeInMainWorld('soulTools', soulToolsApi)

const taskRunnerApi: TaskRunnerApi = {
  run: (payload) => ipcRenderer.invoke('task:run-script', payload),
}
contextBridge.exposeInMainWorld('taskRunner', taskRunnerApi)

contextBridge.exposeInMainWorld('terminalTools', {
  tool: (name: string, args: unknown) => ipcRenderer.invoke('terminal:tool', name, args),
  cancel: () => ipcRenderer.invoke('terminal:cancel'),
})

const paymentWindowApi: PaymentWindowApi = {
  open: (url: string) => ipcRenderer.invoke('payment:open', url),
  close: () => ipcRenderer.invoke('payment:close'),
}
contextBridge.exposeInMainWorld('paymentWindow', paymentWindowApi)

const externalBrowserApi: ExternalBrowserApi = {
  execute: (action, args = {}) =>
    ipcRenderer.invoke('external-browser:execute', action, args),
}
contextBridge.exposeInMainWorld('externalBrowser', externalBrowserApi)

const memoryNotesApi: MemoryNotesApi = {
  list: () => ipcRenderer.invoke('memory-notes:list'),
  save: (input: SaveLocalMemoryInput) =>
    ipcRenderer.invoke('memory-notes:save', input),
  context: (query?: string) =>
    ipcRenderer.invoke('memory-notes:context', query),
  readByTitle: (title: string) =>
    ipcRenderer.invoke('memory-notes:read-by-title', title),
  remove: (id: string) => ipcRenderer.invoke('memory-notes:remove', id),
  openVault: () => ipcRenderer.invoke('memory-notes:open-vault'),
}
contextBridge.exposeInMainWorld('memoryNotes', memoryNotesApi)

const settingsStorageApi: SettingsStorageApi = {
  loadSettings: () => ipcRenderer.invoke('settings-storage:load-settings'),
  saveSettings: (settings: unknown) =>
    ipcRenderer.invoke('settings-storage:save-settings', settings),
  loadMemories: () => ipcRenderer.invoke('settings-storage:load-memories'),
  saveMemories: (memories: unknown[]) =>
    ipcRenderer.invoke('settings-storage:save-memories', memories),
  getStatus: () => ipcRenderer.invoke('settings-storage:status'),
}
contextBridge.exposeInMainWorld('settingsStorage', settingsStorageApi)

contextBridge.exposeInMainWorld('skillTools', {
  saveLocal: (payload: LocalSkillPayload, userUid: string) =>
    ipcRenderer.invoke('skill:save-local', payload, userUid),
  deleteLocal: (skillId: number, userUid: string) =>
    ipcRenderer.invoke('skill:delete-local', skillId, userUid),
  getRoot: (userUid: string) => ipcRenderer.invoke('skill:get-root', userUid),
  run: (request: unknown) => ipcRenderer.invoke('skill:run', request),
  getRegistry: (userUid: string) =>
    ipcRenderer.invoke('skill-registry:get', userUid),
  refreshRegistry: (userUid: string) =>
    ipcRenderer.invoke('skill-registry:refresh', userUid),
  loadRegistrySkill: (skillId: string, userUid: string) =>
    ipcRenderer.invoke('skill-registry:load', skillId, userUid),
  onRegistryChanged: (callback: (change: SkillRegistryChange) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, change: SkillRegistryChange) =>
      callback(change)
    ipcRenderer.on('skill-registry:changed', listener)
    return () => ipcRenderer.off('skill-registry:changed', listener)
  },
  syncSystemPlugins: (
    plugins: SystemPluginSkillPayload[],
    userUid: string,
  ) => ipcRenderer.invoke('skill:sync-system-plugins', plugins, userUid),
})

contextBridge.exposeInMainWorld('webTools', {
  tool: (name: string, args: unknown) =>
    ipcRenderer.invoke('web:tool', name, args),
})

contextBridge.exposeInMainWorld('fileTools', {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
})

contextBridge.exposeInMainWorld('cacheTools', {
  clear: () => ipcRenderer.invoke('cache:clear'),
})

contextBridge.exposeInMainWorld('notify', {
  isSupported: () => ipcRenderer.invoke('notify:is-supported'),
  show: (payload: unknown) => ipcRenderer.invoke('notify:show', payload),
  incoming: (payload: unknown) => ipcRenderer.send('notify:incoming', payload),
  setUnreadCount: (count: number) =>
    ipcRenderer.send('notify:set-unread-count', count),
  onClicked: (callback: (payload: unknown) => void) => {
    const listener = (_event: unknown, payload: unknown) => callback(payload)
    ipcRenderer.on('notification:clicked', listener)
    return () => ipcRenderer.off('notification:clicked', listener)
  },
})

const wechatGatewayApi: WechatGatewayApi = {
  getStatus: () => ipcRenderer.invoke('wechat:get-status'),
  startBind: () => ipcRenderer.invoke('wechat:start-bind'),
  pollBindStatus: () => ipcRenderer.invoke('wechat:poll-status'),
  cancelBind: () => ipcRenderer.invoke('wechat:cancel-bind'),
  unbind: () => ipcRenderer.invoke('wechat:unbind'),
  getBindCredentials: () => ipcRenderer.invoke('wechat:get-bind-credentials'),
  startPolling: () => ipcRenderer.invoke('wechat:start-polling'),
  stopPolling: () => ipcRenderer.invoke('wechat:stop-polling'),
  setServerManaged: (enabled: boolean) =>
    ipcRenderer.invoke('wechat:set-server-managed', enabled),
  sendMessage: (to: string, text: string, contextToken?: string) =>
    ipcRenderer.invoke('wechat:send', to, text, contextToken),
  listChats: () => ipcRenderer.invoke('wechat:list-chats'),
  onMessage: (callback) => {
    const listener = (_event: unknown, message: unknown) =>
      callback(message as Parameters<typeof callback>[0])
    ipcRenderer.on('wechat:message', listener)
    return () => ipcRenderer.off('wechat:message', listener)
  },
  onStatusChange: (callback) => {
    const listener = (_event: unknown, status: unknown) =>
      callback(status as Parameters<typeof callback>[0])
    ipcRenderer.on('wechat:status', listener)
    return () => ipcRenderer.off('wechat:status', listener)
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

  const styleContent = `
.app-loading-wrap {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #f4f7f9;
  color: #15221b;
  z-index: 99999;
}
.app-loading-wrap.dark {
  background: #0d0d10;
  color: #f8fafc;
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
  background: rgba(34, 198, 125, 0.38);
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
  background: #22c67d;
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
  // preload 可能在 documentElement 就绪前执行（例如首帧导航、dev server 冷启动），
  // 这里必须容错：一旦抛异常，后面所有 contextBridge 暴露的 IPC 都不会挂上，
  // 表现为浏览器工具 / 终端全部启动超时。
  if (document.documentElement?.classList.contains('dark')) {
    oDiv.classList.add('dark')
  }
  oLoader.className = className
  oTitle.className = 'app-loading-title'
  oTitle.textContent = titleText
  oDiv.append(oLoader, oTitle)

  return {
    appendLoading() {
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


