import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'

import './index.css'

import './demos/ipc'
// If you want use Node.js, the`nodeIntegration` needs to be enabled in the Main process.
// import './demos/node'

import { ThemeProvider } from './contexts/ThemeContext'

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

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <ThemeProvider>
        <App />
        <AppBoot />
      </ThemeProvider>
    </HashRouter>
  </React.StrictMode>,
)
