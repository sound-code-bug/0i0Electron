import { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'

import './index.css'

import './demos/ipc'
// If you want use Node.js, the`nodeIntegration` needs to be enabled in the Main process.
// import './demos/node'

import { ThemeProvider } from './contexts/ThemeContext'
import { installAutoHideScrollbars } from './lib/scrollbar'


/**
 * 启动 loading 移除器：等 React 首帧渲染完成后（useEffect，绘制后）再移除
 * preload 注入的全屏 loading，避免在 React 渲染完成前移除导致的空白/闪动。
 * 客户端每次启动均默认落在首页 src/pages/index.tsx（HashRouter 无 hash 时解析到 '/'）。
 */
function AppBoot() {
  useEffect(() => {
    postMessage({ payload: 'removeLoading' }, '*')
  }, [])
  return null
}

/**
 * 桌面客户端标记：窗口是透明的（为了去掉系统那圈 1px 边框），
 * 外框的圆角和细线由 .app-window 自绘，这里先给根节点打标。
 */
if (typeof window !== 'undefined' && (window as unknown as { ipcRenderer?: unknown }).ipcRenderer) {
  document.documentElement.classList.add('electron-shell')
}

if (
  typeof window !== 'undefined' &&
  (window.location.hash.startsWith('#/settings-window') ||
    window.location.hash.startsWith('#/reference-picker-window') ||
    window.location.hash.startsWith('#/voice-call-window'))
) {
  document.documentElement.classList.add('settings-window-shell')
}

/* 全局统一滚动条：滚动时才显示（外观在 index.css） */
installAutoHideScrollbars()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <HashRouter>
    <ThemeProvider>
      <App />
      <AppBoot />
    </ThemeProvider>
  </HashRouter>,
)
