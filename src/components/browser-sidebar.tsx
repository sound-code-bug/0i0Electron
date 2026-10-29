import { useCallback, useEffect, useRef, useState } from 'react'
import type { BrowserSidebarState } from '@/types/browser-view'
import {
  BROWSER_VISUAL_RUNTIME_SCRIPT,
  CANCEL_BROWSER_VISUAL_SCRIPT,
} from '@/services/browser-agent-visual'
import {
  normalizeBrowserUrl,
  type BrowserEvalOptions,
} from '@/services/browser-tools'
import { resetBrowserControl } from '@/services/browser-control'

/**
 * Electron webview 标签的 JSX 类型声明
 * （react-dom 不内置 webview，需手动扩展 IntrinsicElements）
 */
declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string
          preload?: string
          nodeintegration?: string
          plugins?: string
          disablewebsecurity?: string
          allowpopups?: string
          partition?: string
          style?: React.CSSProperties
          ref?: React.Ref<WebviewTag>
        },
        HTMLElement
      >
    }
  }
}

/** Electron webview DOM 接口（精简，仅声明本组件用到的属性和方法） */
interface WebviewTag extends HTMLElement {
  src: string
  goBack(): void
  goForward(): void
  reload(): void
  stop(): void
  canGoBack(): boolean
  canGoForward(): boolean
  getURL(): string
  getTitle(): string
  isLoading(): boolean
  /** 在 webview 页面上下文中执行 JS，返回求值结果（供 AI 浏览器操作工具使用） */
  executeJavaScript(script: string): Promise<unknown>
  addEventListener(
    type: 'did-start-loading' | 'did-stop-loading' | 'page-title-updated' | 'did-navigate' | 'did-navigate-in-page' | 'did-fail-load' | 'dom-ready' | 'did-crash' | 'render-process-gone',
    listener: EventListener,
  ): void
  removeEventListener(
    type: 'did-start-loading' | 'did-stop-loading' | 'page-title-updated' | 'did-navigate' | 'did-navigate-in-page' | 'did-fail-load' | 'dom-ready' | 'did-crash' | 'render-process-gone',
    listener: EventListener,
  ): void
  /** 拦截新窗口请求（Electron 42 仍可能触发该兼容事件） */
  addEventListener(type: 'new-window', listener: (e: NewWindowEvent) => void): void
  removeEventListener(type: 'new-window', listener: (e: NewWindowEvent) => void): void
}

type NewWindowEvent = Event & {
  url?: string
  detail?: { url?: string; frameName?: string }
}

export interface BrowserSidebarProps {
  /** 侧边栏是否展开 */
  isOpen: boolean
  /**
   * 面板保持收起，但 webview 仍挂载（供 AI 后台搜索/读取）。
   * 为 true 时不会自动把侧边栏弹出来。
   */
  backgroundMounted?: boolean
  /** 切换展开/收起 */
  onToggle: () => void
  /** 当前浏览器中访问的 URL */
  url: string
  /** URL 变更时通知父组件 */
  onUrlChange: (url: string) => void
  /** 是否显示「弹出窗口」按钮（浏览器模式专用） */
  showPopupButton?: boolean
  /** 点击弹出窗口按钮 */
  onOpenPopup?: () => void
  /** webview 就绪后回调，暴露浏览器控制接口（AI 浏览器操作工具使用）；组件卸载时回调 null */
  onControlReady?: (control: BrowserControlApi | null) => void
}

/** 浏览器控制接口：在 webview 中执行 JS（供 AI 浏览器操作工具调用） */
export interface BrowserControlApi {
  /** 执行 JS 并返回结果。webview 未就绪时抛出错误。 */
  evalJs(script: string, options?: BrowserEvalOptions): Promise<unknown>
  /** 导航到指定 URL，并在页面加载完成后返回。 */
  open(url: string): Promise<void>
  /** 立即停止页面内的光标动画和后续点击/输入。 */
  cancelAction(): Promise<void>
}

/** 默认侧边栏宽度（占视口比例） */
const DEFAULT_WIDTH_RATIO = 0.45
const MIN_WIDTH = 320
/** 拖拽时最大宽度（占父容器比例） */
const MAX_WIDTH_RATIO = 0.75
export default function BrowserSidebar({
  isOpen,
  backgroundMounted = false,
  onToggle,
  url,
  onUrlChange,
  showPopupButton = true,
  onOpenPopup,
  onControlReady,
}: BrowserSidebarProps) {
  const webviewRef = useRef<WebviewTag | null>(null)
  const sidebarRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const draggingRef = useRef(false)
  const startXRef = useRef(0)
  const startWidthRef = useRef(0)
  /** webview dom-ready 完成前禁止调用任何 webview 方法 */
  const readyRef = useRef(false)
  /** webview 未就绪时挂起的导航地址（打开侧边栏后立刻输入的场景） */
  const pendingUrlRef = useRef('')
  /** 当前外部导航完成 Promise：AI 的后续 snapshot/read 会等待它，避免在旧页面或 about:blank 上执行 */
  const navigationReadyRef = useRef<Promise<void>>(Promise.resolve())
  const resolveNavigationReadyRef = useRef<(() => void) | null>(null)
  /** webview 连续崩溃次数（>=2 后停止自动恢复，避免死循环） */
  const crashCountRef = useRef(0)
  /**
   * webview 当前加载的 src。
   * 外部导航（open_webpage / 地址栏）通过更新 src 触发，而不是调 loadURL：
   * Electron <webview> 在 about:blank 上 loadURL('file:///...') 会被 Chromium 拦截
   * （Not allowed to load local resource），导致本地 HTML 打不开、停留空白。
   */
  const [webviewSrc, setWebviewSrc] = useState(() => url || 'about:blank')
  /** 最近一次由外部/地址栏请求的目标 URL：用于区分外部导航与 webview 内部链接跳转，避免回环 reload */
  const requestedUrlRef = useRef(url || '')
  /** webview 是否已 dom-ready（响应式，用于外部 URL 变更同步） */
  const [webviewReady, setWebviewReady] = useState(false)

  // 控制接口：webview 就绪后通过 onControlReady 暴露给外部（AI 浏览器操作工具）
  const openRef = useRef<((url: string) => Promise<void>) | null>(null)
  const controlRef = useRef<BrowserControlApi | null>(null)
  if (!controlRef.current) {
    controlRef.current = {
      async evalJs(script: string, options?: BrowserEvalOptions) {
        const wv = webviewRef.current
        if (!wv || !readyRef.current) {
          throw new Error('浏览器尚未就绪')
        }
        await Promise.race([
          navigationReadyRef.current,
          new Promise<void>((_, reject) => {
            setTimeout(() => reject(new Error('页面加载超时，请重试')), 15000)
          }),
        ])
        if (options?.waitForIdle) {
          // 站内链接、回车搜索等由页面自身触发的导航不会经过 open()。
          // 只在快照/阅读前等待，普通点击和输入不再承担固定延迟。
          await new Promise((resolve) => setTimeout(resolve, 45))
          const deadline = Date.now() + 15000
          while (Date.now() < deadline) {
            let loading = false
            try {
              loading = webviewRef.current?.isLoading() ?? false
            } catch {
              break
            }
            if (!loading) break
            await new Promise((resolve) => setTimeout(resolve, 80))
          }
          if (webviewRef.current?.isLoading()) {
            throw new Error('页面加载超时，请重试')
          }
          await new Promise((resolve) => setTimeout(resolve, 45))
        }
        if (!webviewRef.current || !readyRef.current) {
          throw new Error('浏览器页面已关闭')
        }
        return wv.executeJavaScript(script)
      },
      async open(url: string) {
        const open = openRef.current
        if (!open) throw new Error('浏览器尚未就绪')
        await open(url)
      },
      async cancelAction() {
        const wv = webviewRef.current
        if (!wv || !readyRef.current) return
        try {
          await wv.executeJavaScript(CANCEL_BROWSER_VISUAL_SCRIPT)
        } catch {
          /* The page may have navigated before cancellation reached it. */
        }
      },
    }
  }
  const onControlReadyRef = useRef(onControlReady)
  onControlReadyRef.current = onControlReady

  const [state, setState] = useState<BrowserSidebarState>({
    url: '',
    title: '',
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
  })

  /** 侧边栏宽度（像素）。用 px 而非 vw：拖拽按鼠标位移 1:1 计算，避免 vw/父容器宽度换算导致的跳变与不跟手 */
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    Math.round(window.innerWidth * DEFAULT_WIDTH_RATIO),
  )

  /** 同步 webview 导航状态（loading / title / URL / history） */
  const syncState = useCallback(() => {
    const wv = webviewRef.current
    if (!wv || !readyRef.current) return
    // 延迟一帧，避免事件触发时状态尚未更新
    requestAnimationFrame(() => {
      try {
        const current = wv.getURL() || ''
        if (current === 'about:blank') {
          setState((prev) => ({ ...prev, isLoading: false }))
          return
        }
        requestedUrlRef.current = current
        setState({
          url: current,
          title: wv.getTitle() || '',
          isLoading: wv.isLoading(),
          canGoBack: wv.canGoBack(),
          canGoForward: wv.canGoForward(),
        })
      } catch {
        /* webview 可能尚未就绪 */
      }
    })
  }, [])

  /**
   * 应用一次外部导航：同步 state 并直接设置 webview 的 src 属性。
   * 直接 setAttribute('src') 是 webview 最可靠的加载通道，能覆盖 file:// 本地资源；
   * 仅调 loadURL 在 from about:blank 时会被 Chromium 拦截。两者同值，不会重复导航。
   */
  const applyNavigation = useCallback((target: string) => {
    if (!target) return
    navigationReadyRef.current = new Promise<void>((resolve) => {
      resolveNavigationReadyRef.current = resolve
    })
    requestedUrlRef.current = target
    setWebviewSrc(target)
    setState((prev) => ({ ...prev, url: target, isLoading: true }))
    const wv = webviewRef.current
    if (wv) {
      try {
        // 先取消旧导航，避免它在 src 切换后以 ERR_ABORTED 形式抛出未处理错误。
        if (wv.isLoading()) wv.stop()
        wv.setAttribute('src', target)
      } catch {
        /* 忽略 */
      }
    }
  }, [])

  openRef.current = async (target: string) => {
    const url = normalizeBrowserUrl(target)
    if (!url) throw new Error('无效的浏览器地址')
    if (!webviewRef.current || !readyRef.current) {
      throw new Error('浏览器尚未就绪')
    }

    applyNavigation(url)
    onUrlChange(url)
    await Promise.race([
      navigationReadyRef.current,
      new Promise<void>((_, reject) => {
        setTimeout(() => reject(new Error('页面加载超时，请重试')), 15000)
      }),
    ])
  }

  /** 输入什么就打开什么：网页地址 / file:// / 本地 Windows 路径统一归一化 */
  const navigateTo = useCallback(
    (target: string) => {
      const value = target.trim()
      if (!value) return
      const url = normalizeBrowserUrl(value)
      if (!url) return
      requestedUrlRef.current = url
      const wv = webviewRef.current
      if (!wv || !readyRef.current) {
        // webview 未就绪：记录挂起地址，onDomReady 再执行
        pendingUrlRef.current = value
        return
      }
      applyNavigation(url)
      onUrlChange(url)
    },
    [applyNavigation, onUrlChange],
  )

  // 导航后同步输入框显示（uncontrolled defaultValue 不会自动更新）
  useEffect(() => {
    if (inputRef.current) inputRef.current.value = state.url || url
  }, [state.url, url])

  // 外部 URL 变更时同步到 webview（如 AI 工具传入新 URL）。
  // 用 requestedUrlRef 区分外部请求与 webview 内部跳转，避免回环 reload；
  // webviewReady 作为依赖，webview 就绪后再补一次检查（覆盖「侧边栏刚打开就收到 URL」的场景）
  useEffect(() => {
    if (!url) return
    if (url === requestedUrlRef.current) return
    // 已就绪且 webview 已停留在目标地址：仅记录，避免重复导航
    const wv = webviewRef.current
    if (wv && readyRef.current && wv.getURL() === url) {
      requestedUrlRef.current = url
      return
    }
    applyNavigation(url)
  }, [url, webviewReady, applyNavigation])

  // 注册 webview 事件 → 同步状态 + 回调父组件
  useEffect(() => {
    // 只有「完全卸载」（未展开且不需要后台保活）时才复位就绪状态并通知控制接口失效，
    // 避免 AI 浏览器工具拿到已失效的引用；重开时重新注册新 webview 事件。
    // backgroundMounted 为 true 时面板不可见，但 webview 仍挂载，供 AI 搜索/读取使用。
    if (!isOpen && !backgroundMounted) {
      readyRef.current = false
      setWebviewReady(false)
      resetBrowserControl('侧边栏已关闭')
      onControlReadyRef.current?.(null)
      return
    }
    const wv = webviewRef.current
    if (!wv) return

    const onDomReady = async () => {
      readyRef.current = true
      crashCountRef.current = 0
      setWebviewReady(true)
      syncState()

      // Install the persistent cursor before exposing browser tools. It remains
      // visible in idle state and is recreated after every full navigation.
      try {
        await wv.executeJavaScript(BROWSER_VISUAL_RUNTIME_SCRIPT)
      } catch {
        /* A restrictive page may still allow the action-time fallback check. */
      }

      // 暴露控制接口给外部（AI 浏览器操作工具）
      onControlReadyRef.current?.(controlRef.current)
      // 执行挂起的导航（打开侧边栏后立刻输入地址的场景）
      if (pendingUrlRef.current) {
        const pending = pendingUrlRef.current
        pendingUrlRef.current = ''
        try {
          const normalized = normalizeBrowserUrl(pending)
          if (normalized) {
            applyNavigation(normalized)
          }
        } catch {
          /* 忽略 */
        }
      }
    }
    const onStartLoading = () => {
      setState((prev) => ({ ...prev, isLoading: true }))
    }
    const onStopLoading = () => {
      const current = webviewRef.current
      if (current?.isLoading()) return
      resolveNavigationReadyRef.current?.()
      resolveNavigationReadyRef.current = null
      syncState()
    }
    const onTitleUpdated = () => syncState()
    const onNavigate = (e: Event) => {
      const navUrl = (e as Event & { url?: string }).url || wv.getURL()
      if (!navUrl || navUrl === 'about:blank') return
      // 记录 webview 已到达的真实地址，避免 [url] effect 对内部链接跳转二次 reload
      requestedUrlRef.current = navUrl
      setState((prev) => ({ ...prev, url: navUrl }))
      onUrlChange(navUrl)
      syncState()
    }
    const onFailLoad = (e: Event) => {
      const detail = e as Event & {
        errorCode?: number
        errorDescription?: string
        validatedURL?: string
      }
      // ERR_ABORTED 表示旧导航被新导航取代，或在页面切换时被主动 stop。
      // 这是正常控制流，不应当作加载失败，也不能提前结束最新导航的等待态。
      if (detail.errorCode === -3 || detail.errorDescription === 'ERR_ABORTED') {
        return
      }
      resolveNavigationReadyRef.current?.()
      resolveNavigationReadyRef.current = null
      setState((prev) => ({
        ...prev,
        isLoading: false,
        title: `加载失败: ${detail.errorDescription ?? '未知错误'}`,
      }))
    }
    // webview 崩溃：只刷新 webview 自身，不让整个主窗口跟着重载
    const onCrash = () => {
      if (crashCountRef.current >= 2 || !readyRef.current) return
      crashCountRef.current += 1
      console.warn('[browser-sidebar] webview 崩溃，自动恢复中…')
      setTimeout(() => {
        if (webviewRef.current) {
          try {
            webviewRef.current.reload()
          } catch {
            /* 忽略 */
          }
        }
      }, 200)
    }
    // 拦截 _blank / window.open，在侧边栏内导航
    const onNewWindow = (e: NewWindowEvent) => {
      // 旧版 webview 事件把 URL 放在 e.url，兼容层可能放在 e.detail.url。
      // 统一走 applyNavigation，不再直接调用 loadURL()，避免未处理的 ERR_ABORTED。
      const rawUrl = e.url || e.detail?.url || ''
      const url = normalizeBrowserUrl(rawUrl)
      if (!url || !/^(https?|file):\/\//i.test(url)) return
      applyNavigation(url)
      onUrlChange(url)
    }

    wv.addEventListener('dom-ready', onDomReady)
    wv.addEventListener('did-start-loading', onStartLoading)
    wv.addEventListener('did-stop-loading', onStopLoading)
    wv.addEventListener('page-title-updated', onTitleUpdated)
    wv.addEventListener('did-navigate', onNavigate)
    wv.addEventListener('did-navigate-in-page', onNavigate)
    wv.addEventListener('did-fail-load', onFailLoad)
    wv.addEventListener('did-crash', onCrash)
    wv.addEventListener('render-process-gone', onCrash)
    wv.addEventListener('new-window', onNewWindow as EventListener)

    return () => {
      wv.removeEventListener('dom-ready', onDomReady)
      wv.removeEventListener('did-start-loading', onStartLoading)
      wv.removeEventListener('did-stop-loading', onStopLoading)
      wv.removeEventListener('page-title-updated', onTitleUpdated)
      wv.removeEventListener('did-navigate', onNavigate)
      wv.removeEventListener('did-navigate-in-page', onNavigate)
      wv.removeEventListener('did-fail-load', onFailLoad)
      wv.removeEventListener('did-crash', onCrash)
      wv.removeEventListener('render-process-gone', onCrash)
      wv.removeEventListener('new-window', onNewWindow as EventListener)
    }
  }, [isOpen, backgroundMounted, syncState, onUrlChange, applyNavigation])

  // 组件卸载时通知外部控制接口失效
  useEffect(() => {
    return () => {
      resetBrowserControl('浏览器页面已卸载')
      onControlReadyRef.current?.(null)
    }
  }, [])

  // ========== 宽度拖拽调整 ==========
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current || !sidebarRef.current) return
      const parent = sidebarRef.current.parentElement
      if (!parent) return
      const parentWidth = parent.clientWidth
      const delta = startXRef.current - e.clientX
      const newWidthPx = startWidthRef.current + delta
      // 纯像素计算：鼠标移动多少，宽度变化多少（1:1 跟手）
      const maxWidth = Math.round(parentWidth * MAX_WIDTH_RATIO)
      setSidebarWidth(Math.max(MIN_WIDTH, Math.min(newWidthPx, maxWidth)))
    }
    /**
     * 结束拖拽：幂等清理（无条件执行，任何入口触发都能恢复状态）。
     * 注意：不能用 `if (!draggingRef.current) return` 提前退出，
     * 否则 webview 吞掉 pointerup 导致状态残留时无法恢复。
     */
    const endDrag = () => {
      draggingRef.current = false
      if (webviewRef.current) webviewRef.current.style.pointerEvents = ''
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', endDrag)
    document.addEventListener('pointercancel', endDrag)
    // 兜底：鼠标移出窗口 / 窗口失焦时强制结束拖拽，避免拖拽状态卡死
    window.addEventListener('blur', endDrag)
    document.documentElement.addEventListener('mouseleave', endDrag)
    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerup', endDrag)
      document.removeEventListener('pointercancel', endDrag)
      window.removeEventListener('blur', endDrag)
      document.documentElement.removeEventListener('mouseleave', endDrag)
    }
  }, [])

  // 窗口尺寸变化时按比例缩放侧边栏宽度，避免 px 固定导致窗口缩小后占比过大
  useEffect(() => {
    const onResize = () => {
      setSidebarWidth((prev) => {
        const ratio = prev / window.innerWidth
        return Math.round(window.innerWidth * ratio)
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const onDragStart = (e: React.PointerEvent) => {
    if (!sidebarRef.current || e.button !== 0) return
    draggingRef.current = true
    startXRef.current = e.clientX
    startWidthRef.current = sidebarRef.current.clientWidth
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    // 关键：webview 是独立 guest 进程，鼠标在其区域时事件不会传到宿主页面，
    // 拖拽期间禁用它，让鼠标事件穿透到宿主 document（pointerup/pointermove 才能收到）
    if (webviewRef.current) webviewRef.current.style.pointerEvents = 'none'
  }

  return (
    <div
      ref={sidebarRef}
      className={`relative flex shrink-0 flex-col border-l border-[var(--color-border)] bg-[var(--color-bg-secondary)] ${isOpen ? '' : 'hidden'} w-85 max-w-165`}
      style={{ width: `${sidebarWidth}px`, minWidth: MIN_WIDTH }}
    >
      {/* ---- 拖拽手柄（左边缘） ---- */}
      <div
        className="absolute left-0 top-0 z-20 h-full w-1.5 cursor-col-resize transition-colors hover:bg-[var(--color-accent)]/30 active:bg-[var(--color-accent)]/50"
        onPointerDown={onDragStart}
      />

      {/* ---- 工具栏 ---- */}
      <div className="flex items-center gap-1.5 border-b border-[var(--color-border)] px-2 py-1.5">
        {/* 后退 / 前进 */}
        <button
          type="button"
          disabled={!state.canGoBack}
          title="后退"
          onClick={() => webviewRef.current?.goBack()}
          className="flex size-6 items-center justify-center rounded text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] disabled:opacity-30"
        >
          &#8592;
        </button>
        <button
          type="button"
          disabled={!state.canGoForward}
          title="前进"
          onClick={() => webviewRef.current?.goForward()}
          className="flex size-6 items-center justify-center rounded text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] disabled:opacity-30"
        >
          &#8594;
        </button>

        {/* 刷新 / 停止 */}
        {state.isLoading ? (
          <button
            type="button"
            title="停止"
            onClick={() => webviewRef.current?.stop()}
            className="flex size-6 items-center justify-center rounded text-xs text-red-500 transition-colors hover:bg-[var(--color-border)]"
          >
            &#10005;
          </button>
        ) : (
          <button
            type="button"
            title="刷新"
            onClick={() => webviewRef.current?.reload()}
            className="flex size-6 items-center justify-center rounded text-xs text-(--color-text-secondary) transition-colors hover:bg-(--color-border)"
          >
            &#8635;
          </button>
        )}

        {/* URL 输入栏 */}
        <input
          ref={inputRef}
          className="h-7 flex-1 min-w-0 rounded-md border border-(--color-border) bg-(--color-bg-secondary) px-2 text-xs text-(--color-text-primary) outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-accent)]"
          placeholder="输入网址或关键词..."
          defaultValue={state.url || url}
          onKeyDown={(e) => {
            if (e.key === 'Enter') navigateTo(e.currentTarget.value)
          }}
        />

        {/* 弹出窗口 */}
        {showPopupButton && onOpenPopup && (
          <button
            type="button"
            title="在独立窗口中打开"
            onClick={onOpenPopup}
            className="shrink-0 rounded px-2 py-0.5 text-xs text-(--color-text-secondary) transition-colors hover:bg-(--color-border) hover:text-(--color-accent)"
          >
            弹出
          </button>
        )}

        {/* 收起 */}
        <button
          type="button"
          title="收起侧边栏"
          onClick={onToggle}
          className="flex size-6 shrink-0 items-center justify-center rounded text-xs text-(--color-text-secondary) transition-colors hover:bg-(--color-border)"
        >
          &#10005;
        </button>
      </div>

      {/* ---- 加载状态条 ---- */}
      {state.isLoading && (
        <div className="h-0.5 w-full overflow-hidden bg-(--color-border)">
          <div className="h-full w-1/3 animate-[browser-loading_1.2s_ease-in-out_infinite] rounded-full bg-(--color-accent)]" />
        </div>
      )}

      {/* ---- Electron Webview ----
          展开时渲染；AI 在后台使用时（backgroundMounted）也保持挂载，
          但面板本身仍是 hidden，不会自动弹出来打扰用户。
          完全关闭且无后台任务时卸载 webview：guest 渲染进程随之销毁，CPU/内存立即释放 */}
      {(isOpen || backgroundMounted) && (
        <webview
          ref={webviewRef}
          src={webviewSrc}
          className="flex-1"
          style={{ width: '100%', height: '100%' }}
          {...({ nodeintegration: 'false', allowpopups: 'true', disablewebsecurity: 'true', partition: 'persist:browser-sidebar' } as Record<string, string>)}
        />
      )}

      <style>{`
        @keyframes browser-loading {
          0%   { margin-left: -33%; }
          100% { margin-left: 133%; }
        }
      `}</style>
    </div>
  )
}
