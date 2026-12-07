import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import {
  BROWSER_VISUAL_RUNTIME_SCRIPT,
  CANCEL_BROWSER_VISUAL_SCRIPT,
} from '@/services/browser-agent-visual'
import {
  normalizeBrowserUrl,
  type BrowserEvalOptions,
} from '@/services/browser-tools'
import type {
  BrowserControlApi,
  BrowserTabHandle,
  BrowserViewState,
  WebviewTag,
} from './browser-types'

interface BrowserTabViewProps {
  tabId: string
  initialUrl: string
  active: boolean
  onStateChange: (tabId: string, state: BrowserViewState) => void
  onUrlChange: (tabId: string, url: string) => void
  onControlReady: (tabId: string, control: BrowserControlApi | null) => void
}

/**
 * 一个独立 webview 标签页。
 *
 * 每个标签保留自己的历史栈、加载状态和控制接口；非激活标签只是 hidden，
 * 切回来不会重新加载页面。所有标签共用侧边栏外壳的工具栏。
 */
const BrowserTabView = forwardRef<BrowserTabHandle, BrowserTabViewProps>(
  function BrowserTabView(
    {
      tabId,
      initialUrl,
      active,
      onStateChange,
      onUrlChange,
      onControlReady,
    },
    ref,
  ) {
    const webviewRef = useRef<WebviewTag | null>(null)
    const readyRef = useRef(false)
    const pendingUrlRef = useRef('')
    const navigationReadyRef = useRef<Promise<void>>(Promise.resolve())
    const resolveNavigationReadyRef = useRef<(() => void) | null>(null)
    const crashCountRef = useRef(0)
    const requestedUrlRef = useRef(initialUrl || '')
    const onStateChangeRef = useRef(onStateChange)
    const onUrlChangeRef = useRef(onUrlChange)
    const onControlReadyRef = useRef(onControlReady)
    onStateChangeRef.current = onStateChange
    onUrlChangeRef.current = onUrlChange
    onControlReadyRef.current = onControlReady

    const [state, setState] = useState<BrowserViewState>({
      url: initialUrl || '',
      title: '',
      isLoading: Boolean(initialUrl),
      canGoBack: false,
      canGoForward: false,
      error: undefined,
    })
    const [webviewSrc, setWebviewSrc] = useState(initialUrl || 'about:blank')

    useEffect(() => {
      onStateChangeRef.current(tabId, state)
    }, [state, tabId])

    const syncState = useCallback(() => {
      const wv = webviewRef.current
      if (!wv || !readyRef.current) return
      requestAnimationFrame(() => {
        try {
          const current = wv.getURL() || ''
          if (current === 'about:blank') {
            setState((prev) => ({ ...prev, isLoading: false }))
            return
          }
          requestedUrlRef.current = current
          setState((prev) => ({
            ...prev,
            url: current,
            title: wv.getTitle() || prev.title,
            isLoading: wv.isLoading(),
            canGoBack: wv.canGoBack(),
            canGoForward: wv.canGoForward(),
          }))
        } catch {
          /* webview may not be ready */
        }
      })
    }, [])

    const applyNavigation = useCallback((target: string) => {
      if (!target) return
      navigationReadyRef.current = new Promise<void>((resolve) => {
        resolveNavigationReadyRef.current = resolve
      })
      requestedUrlRef.current = target
      setWebviewSrc(target)
      setState((prev) => ({
        ...prev,
        url: target,
        title: '',
        isLoading: true,
        error: undefined,
      }))
      const wv = webviewRef.current
      if (wv) {
        try {
          if (wv.isLoading()) wv.stop()
          wv.setAttribute('src', target)
        } catch {
          /* ignore */
        }
      }
    }, [])

    const open = useCallback(
      async (target: string) => {
        const url = normalizeBrowserUrl(target)
        if (!url) throw new Error('无效的浏览器地址')
        applyNavigation(url)
        onUrlChangeRef.current(tabId, url)
        await Promise.race([
          navigationReadyRef.current,
          new Promise<void>((_, reject) => {
            setTimeout(() => reject(new Error('页面加载超时，请重试')), 25000)
          }),
        ])
      },
      [applyNavigation, tabId],
    )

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
              setTimeout(() => reject(new Error('页面加载超时，请重试')), 25000)
            }),
          ])
          if (options?.waitForIdle) {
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
        async capturePage() {
          const wv = webviewRef.current
          if (!wv || !readyRef.current) {
            throw new Error('浏览器尚未就绪')
          }
          await Promise.race([
            navigationReadyRef.current,
            new Promise<void>((_, reject) => {
              setTimeout(() => reject(new Error('页面加载超时，请重试')), 25000)
            }),
          ])
          const image = await wv.capturePage()
          if (image.isEmpty()) {
            throw new Error('当前页面没有可截取的画面')
          }
          const { width } = image.getSize()
          const maxWidth = 1280
          const output =
            width > maxWidth
              ? image.resize({ width: maxWidth, quality: 'good' })
              : image
          return output.toDataURL()
        },
        async open(url: string) {
          await open(url)
        },
        async cancelAction() {
          const wv = webviewRef.current
          if (!wv || !readyRef.current) return
          try {
            await wv.executeJavaScript(CANCEL_BROWSER_VISUAL_SCRIPT)
          } catch {
            /* page may have navigated */
          }
        },
      }
    }

    const goHome = useCallback(() => {
      requestedUrlRef.current = ''
      pendingUrlRef.current = ''
      resolveNavigationReadyRef.current?.()
      resolveNavigationReadyRef.current = null
      navigationReadyRef.current = Promise.resolve()
      setWebviewSrc('about:blank')
      setState({
        url: '',
        title: '',
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        error: undefined,
      })
      onUrlChangeRef.current(tabId, '')
    }, [tabId])

    useImperativeHandle(
      ref,
      () => ({
        open,
        back() {
          try {
            webviewRef.current?.goBack()
          } catch {
            /* ignore */
          }
        },
        forward() {
          try {
            webviewRef.current?.goForward()
          } catch {
            /* ignore */
          }
        },
        reload() {
          try {
            webviewRef.current?.reload()
          } catch {
            /* ignore */
          }
        },
        stop() {
          try {
            webviewRef.current?.stop()
          } catch {
            /* ignore */
          }
          resolveNavigationReadyRef.current?.()
          resolveNavigationReadyRef.current = null
          setState((prev) => ({ ...prev, isLoading: false }))
        },
        home: goHome,
      }),
      [goHome, open],
    )

    useEffect(() => {
      const wv = webviewRef.current
      if (!wv) return

      const onDomReady = async () => {
        readyRef.current = true
        crashCountRef.current = 0
        syncState()
        try {
          await wv.executeJavaScript(BROWSER_VISUAL_RUNTIME_SCRIPT)
        } catch {
          /* restrictive page */
        }
        onControlReadyRef.current(tabId, controlRef.current)
        if (pendingUrlRef.current) {
          const pending = pendingUrlRef.current
          pendingUrlRef.current = ''
          try {
            const url = normalizeBrowserUrl(pending)
            if (url) applyNavigation(url)
          } catch {
            /* ignore */
          }
        }
      }
      const onStartLoading = () => {
        setState((prev) => ({ ...prev, isLoading: true, error: undefined }))
      }
      const onStopLoading = () => {
        const current = webviewRef.current
        if (current?.isLoading()) return
        resolveNavigationReadyRef.current?.()
        resolveNavigationReadyRef.current = null
        syncState()
      }
      const onTitleUpdated = () => syncState()
      const onNavigate = (event: Event) => {
        const navUrl = (event as Event & { url?: string }).url || wv.getURL()
        if (!navUrl || navUrl === 'about:blank') return
        requestedUrlRef.current = navUrl
        setState((prev) => ({ ...prev, url: navUrl, error: undefined }))
        onUrlChangeRef.current(tabId, navUrl)
        syncState()
      }
      const onFailLoad = (event: Event) => {
        const detail = event as Event & {
          errorCode?: number
          errorDescription?: string
        }
        if (detail.errorCode === -3 || detail.errorDescription === 'ERR_ABORTED') {
          return
        }
        resolveNavigationReadyRef.current?.()
        resolveNavigationReadyRef.current = null
        setState((prev) => ({
          ...prev,
          isLoading: false,
          title: `加载失败: ${detail.errorDescription ?? '未知错误'}`,
          error: `加载失败：${detail.errorDescription ?? detail.errorCode ?? '未知错误'}`,
        }))
      }
      const onCrash = () => {
        if (crashCountRef.current >= 2 || !readyRef.current) return
        crashCountRef.current += 1
        window.setTimeout(() => {
          try {
            webviewRef.current?.reload()
          } catch {
            /* ignore */
          }
        }, 200)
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
      }
    }, [applyNavigation, syncState, tabId])

    useEffect(() => {
      return () => {
        onControlReadyRef.current(tabId, null)
      }
    }, [tabId])

    return (
      <div className={active ? 'absolute inset-0' : 'absolute inset-0 hidden'}>
        {/*
          安全基线：侧边浏览器保留分区（partition）和 nodeintegration=false，
          不关闭同源策略。保留 allowpopups 是必要的浏览器行为开关，主进程会拦截
          所有新窗口请求，只把合法 http(s) 地址转交侧栏新建标签页。
        */}
        <webview
          ref={webviewRef}
          src={webviewSrc}
          className="h-full w-full"
          style={{ width: '100%', height: '100%' }}
          {...({
            nodeintegration: 'false',
            partition: 'persist:browser-sidebar',
            allowpopups: 'true',
          } as Record<string, string>)}
        />
      </div>
    )
  },
)

export default BrowserTabView
