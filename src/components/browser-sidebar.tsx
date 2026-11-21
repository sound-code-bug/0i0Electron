import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { message } from '@/components/ui/message'
import { normalizeBrowserUrl } from '@/services/browser-tools'
import {
  getBrowserControlSnapshot,
  releaseBrowserToAgent,
  resetBrowserControl,
  subscribeBrowserControl,
  takeOverBrowser,
  type BrowserControlSnapshot,
} from '@/services/browser-control'
import BrowserResizeHandle from './browser/BrowserResizeHandle'
import BrowserTabView from './browser/BrowserTabView'
import BrowserTabs from './browser/BrowserTabs'
import BrowserToolbar from './browser/BrowserToolbar'
import BrowserViewport from './browser/BrowserViewport'
import type {
  BrowserControlApi,
  BrowserSidebarProps,
  BrowserTabHandle,
  BrowserTabModel,
  BrowserViewState,
} from './browser/browser-types'

export type { BrowserControlApi, BrowserSidebarProps } from './browser/browser-types'

const DEFAULT_WIDTH_RATIO = 0.45
const MIN_WIDTH = 320
const WIDTH_STORAGE_KEY = '0i0:browser-sidebar-width'
/** 拖动时给左侧对话区保留的最小宽度 */
const CHAT_MIN_WIDTH = 360
/** 展开 / 收起动画时长，与样式里的 duration 保持一致 */
const PANEL_TRANSITION_MS = 320

const EMPTY_STATE: BrowserViewState = {
  url: '',
  title: '',
  isLoading: false,
  canGoBack: false,
  canGoForward: false,
  error: undefined,
}

let tabSequence = 0

function nextTabId(): string {
  tabSequence += 1
  return `tab-${Date.now()}-${tabSequence}`
}

function makeTab(url = ''): BrowserTabModel {
  return {
    id: nextTabId(),
    url,
    title: '',
    isLoading: Boolean(url),
    canGoBack: false,
    canGoForward: false,
    error: undefined,
  }
}

/** 地址栏输入：明确网址/本地路径走导航，其余当关键词搜索。 */
function normalizeAddressInput(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  const looksLikeUrl =
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value) ||
    /^[a-zA-Z]:[\\/]/.test(value) ||
    /^localhost(:\d+)?([/?#]|$)/i.test(value) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#]|$)/.test(value) ||
    /^[^\s/?#]+\.[^\s/?#]{2,}([/?#]|$)/.test(value)
  if (looksLikeUrl) return normalizeBrowserUrl(value)
  return `https://www.bing.com/search?q=${encodeURIComponent(value)}`
}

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
  const initialTabRef = useRef<BrowserTabModel | null>(null)
  if (!initialTabRef.current) {
    initialTabRef.current = makeTab(url || '')
  }

  const [tabs, setTabs] = useState<BrowserTabModel[]>(() => [initialTabRef.current as BrowserTabModel])
  const [activeTabId, setActiveTabId] = useState(() => (initialTabRef.current as BrowserTabModel).id)
  const [address, setAddress] = useState(url || '')
  const [addressFocused, setAddressFocused] = useState(false)
  const [activeControl, setActiveControl] = useState<BrowserControlApi | null>(null)
  const [control, setControl] = useState<BrowserControlSnapshot>(() =>
    getBrowserControlSnapshot(),
  )

  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const activeTabIdRef = useRef(activeTabId)
  activeTabIdRef.current = activeTabId
  const lastNotifiedUrlRef = useRef(initialTabRef.current.url || '')
  const onUrlChangeRef = useRef(onUrlChange)
  onUrlChangeRef.current = onUrlChange
  const onControlReadyRef = useRef(onControlReady)
  onControlReadyRef.current = onControlReady
  const tabRefs = useRef<Record<string, BrowserTabHandle | null>>({})
  const tabControls = useRef<Record<string, BrowserControlApi | null>>({})
  const inputRef = useRef<HTMLInputElement | null>(null)
  const sidebarRef = useRef<HTMLDivElement | null>(null)

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0]
  const activeState = activeTab ?? EMPTY_STATE

  useEffect(() => {
    const unsubscribe = subscribeBrowserControl(() =>
      setControl(getBrowserControlSnapshot()),
    )
    return () => {
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    onControlReadyRef.current?.(activeControl)
  }, [activeControl])

  useEffect(() => {
    if (!addressFocused) setAddress(activeState.url || '')
  }, [activeState.url, addressFocused])

  const notifyUrl = useCallback((tabId: string, nextUrl: string) => {
    if (tabId !== activeTabIdRef.current) return
    if (nextUrl === lastNotifiedUrlRef.current) return
    lastNotifiedUrlRef.current = nextUrl
    onUrlChangeRef.current?.(nextUrl)
  }, [])

  useEffect(() => {
    if (!activeTab) return
    lastNotifiedUrlRef.current = activeTab.url
    onUrlChangeRef.current?.(activeTab.url)
    setActiveControl(tabControls.current[activeTab.id] ?? null)
  }, [activeTabId])

  const handleTabState = useCallback((tabId: string, next: BrowserViewState) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === tabId ? { ...tab, ...next } : tab)),
    )
    notifyUrl(tabId, next.url)
  }, [notifyUrl])

  const handleUrlChange = useCallback((tabId: string, nextUrl: string) => {
    notifyUrl(tabId, nextUrl)
  }, [notifyUrl])

  const handleControlReady = useCallback(
    (tabId: string, next: BrowserControlApi | null) => {
      tabControls.current[tabId] = next
      if (tabId === activeTabIdRef.current) setActiveControl(next)
    },
    [],
  )

  const createTab = useCallback((target = '') => {
    const tab = makeTab(target)
    tabsRef.current = [...tabsRef.current, tab]
    setTabs(tabsRef.current)
    activeTabIdRef.current = tab.id
    setActiveTabId(tab.id)
    lastNotifiedUrlRef.current = target
    onUrlChangeRef.current?.(target)
    setActiveControl(null)
    return tab
  }, [])

  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc?.on || !ipc?.off) return
    const onOpenInTab = (_event: unknown, rawUrl: unknown) => {
      const target = String(rawUrl ?? '').trim()
      if (!/^https?:\/\//i.test(target)) return
      takeOverBrowser('新页面已在侧栏打开')
      createTab(target)
    }
    ipc.on('browser:open-tab', onOpenInTab)
    return () => {
      ipc.off('browser:open-tab', onOpenInTab)
    }
  }, [createTab])

  const selectTab = useCallback((tabId: string) => {
    if (!tabsRef.current.some((tab) => tab.id === tabId)) return
    activeTabIdRef.current = tabId
    setActiveTabId(tabId)
  }, [])

  const closeTab = useCallback((tabId: string) => {
    const current = tabsRef.current
    const index = current.findIndex((tab) => tab.id === tabId)
    if (index < 0) return

    let next = current.filter((tab) => tab.id !== tabId)
    let nextActiveId = activeTabIdRef.current
    if (next.length === 0) {
      const blank = makeTab()
      next = [blank]
      nextActiveId = blank.id
    } else if (tabId === activeTabIdRef.current) {
      nextActiveId = next[Math.min(index, next.length - 1)].id
    }

    delete tabRefs.current[tabId]
    delete tabControls.current[tabId]
    tabsRef.current = next
    setTabs(next)
    activeTabIdRef.current = nextActiveId
    setActiveTabId(nextActiveId)
    if (nextActiveId === tabId) return
    setActiveControl(tabControls.current[nextActiveId] ?? null)
  }, [])

  const newTab = useCallback(() => {
    createTab('')
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [createTab])

  const navigateTo = useCallback((target: string) => {
    const nextUrl = normalizeAddressInput(target)
    if (!nextUrl) return
    const active = tabsRef.current.find(
      (tab) => tab.id === activeTabIdRef.current,
    )
    if (!active) {
      createTab(nextUrl)
      return
    }

    takeOverBrowser('你已接管浏览器')
    lastNotifiedUrlRef.current = nextUrl
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === active.id
          ? { ...tab, url: nextUrl, title: '', isLoading: true, error: undefined }
          : tab,
      ),
    )
    setAddress(nextUrl)
    onUrlChangeRef.current?.(nextUrl)

    const handle = tabRefs.current[active.id]
    if (handle) {
      void handle.open(nextUrl).catch((error: unknown) => {
        message.error(error instanceof Error ? error.message : '页面打开失败')
      })
    }
  }, [createTab])

  const goBack = useCallback(() => {
    takeOverBrowser('你已接管浏览器')
    tabRefs.current[activeTabIdRef.current]?.back()
  }, [])

  const goForward = useCallback(() => {
    takeOverBrowser('你已接管浏览器')
    tabRefs.current[activeTabIdRef.current]?.forward()
  }, [])

  const reload = useCallback(() => {
    takeOverBrowser('你已接管浏览器')
    tabRefs.current[activeTabIdRef.current]?.reload()
  }, [])

  const stop = useCallback(() => {
    tabRefs.current[activeTabIdRef.current]?.stop()
  }, [])

  const goHome = useCallback(() => {
    const active = tabsRef.current.find(
      (tab) => tab.id === activeTabIdRef.current,
    )
    if (!active) return
    tabRefs.current[active.id]?.home()
    setTabs((prev) =>
      prev.map((tab) => (tab.id === active.id ? { ...tab, ...EMPTY_STATE } : tab)),
    )
    lastNotifiedUrlRef.current = ''
    setAddress('')
    onUrlChangeRef.current?.('')
  }, [])

  const copyUrl = useCallback(async () => {
    const active = tabsRef.current.find(
      (tab) => tab.id === activeTabIdRef.current,
    )
    if (!active?.url || active.url === 'about:blank') return
    try {
      await navigator.clipboard.writeText(active.url)
      message.success('已复制页面地址')
    } catch {
      message.error('复制失败，请手动选择地址')
    }
  }, [])

  const retry = useCallback(() => {
    const active = tabsRef.current.find(
      (tab) => tab.id === activeTabIdRef.current,
    )
    if (active?.url && active.url !== 'about:blank') {
      navigateTo(active.url)
    } else {
      goHome()
    }
  }, [goHome, navigateTo])

  const toggleControl = useCallback(() => {
    if (control.controller === 'user') {
      releaseBrowserToAgent('已交还给 AI')
    } else {
      takeOverBrowser('你已接管浏览器')
    }
  }, [control.controller])

  const onAddressKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        navigateTo(address)
        event.currentTarget.blur()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        setAddress(activeState.url || url)
        event.currentTarget.blur()
      }
    },
    [activeState.url, address, navigateTo, url],
  )

  // 外部 URL（AI 工具 / 对话切换）同步到当前标签；同一 URL 不重复加载。
  useEffect(() => {
    if (!url) return
    const active = tabsRef.current.find(
      (tab) => tab.id === activeTabIdRef.current,
    )
    if (!active) {
      createTab(url)
      return
    }
    if (active.url === url || url === lastNotifiedUrlRef.current) return
    const handle = tabRefs.current[active.id]
    if (!handle) {
      // 面板还没挂载 webview：先把 URL 落到 tab 模型，等挂载时用初始 URL 加载。
      setTabs((prev) =>
        prev.map((tab) => (tab.id === active.id ? { ...tab, url } : tab)),
      )
      return
    }
    void handle.open(url).catch((error: unknown) => {
      message.error(error instanceof Error ? error.message : '页面打开失败')
    })
  }, [createTab, url, activeTabId, isOpen, backgroundMounted])

  // 快捷键：地址栏、刷新、历史、标签页。
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (mod && key === 'l') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }
      if (mod && key === 't') {
        event.preventDefault()
        newTab()
        return
      }
      if (mod && key === 'w') {
        event.preventDefault()
        closeTab(activeTabIdRef.current)
        return
      }
      if (mod && event.key === 'Tab') {
        event.preventDefault()
        const list = tabsRef.current
        if (list.length < 2) return
        const currentIndex = list.findIndex(
          (tab) => tab.id === activeTabIdRef.current,
        )
        const offset = event.shiftKey ? -1 : 1
        const next = list[(currentIndex + offset + list.length) % list.length]
        if (next) selectTab(next.id)
        return
      }
      if (mod && key === 'r') {
        event.preventDefault()
        reload()
        return
      }
      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault()
        goBack()
        return
      }
      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault()
        goForward()
        return
      }
      if (event.key === 'Escape') {
        if (document.activeElement === inputRef.current) {
          setAddress(activeState.url || url)
          inputRef.current?.blur()
        } else if (activeState.isLoading) {
          stop()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [
    activeState.isLoading,
    activeState.url,
    closeTab,
    goBack,
    goForward,
    isOpen,
    newTab,
    reload,
    selectTab,
    stop,
    url,
  ])

  // 宽度：像素拖拽 + localStorage 记忆 + 双击复位。
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = Number(localStorage.getItem(WIDTH_STORAGE_KEY))
    if (Number.isFinite(saved) && saved >= MIN_WIDTH) return Math.round(saved)
    return Math.round(window.innerWidth * DEFAULT_WIDTH_RATIO)
  })
  /** 拖拽过程中的真实宽度：直接写 DOM，不经过 React，避免整棵树每帧重渲染 */
  const widthRef = useRef(sidebarWidth)
  const draggingRef = useRef(false)
  /** 拖拽调宽时关掉 width 过渡，否则每一帧都会被动画拖慢 */
  const [resizing, setResizing] = useState(false)
  const startXRef = useRef(0)
  const startWidthRef = useRef(0)
  const pointerXRef = useRef(0)
  const rafRef = useRef<number | null>(null)

  // state 是唯一事实来源：初始化 / 双击复位 / 窗口变化都从它同步到 CSS 变量
  useEffect(() => {
    widthRef.current = sidebarWidth
    sidebarRef.current?.style.setProperty('--browser-w', `${sidebarWidth}px`)
  }, [sidebarWidth])

  /**
   * 拖动上限：给左侧对话区留 360px。除此之外不设固定最大宽度，
   * 拖到多宽就是多宽。
   */
  const availableWidth = useCallback(() => {
    const parent = sidebarRef.current?.parentElement
    const total = parent?.clientWidth ?? window.innerWidth
    return Math.max(MIN_WIDTH, total - CHAT_MIN_WIDTH)
  }, [])

  /**
   * 拖拽期直接改 CSS 变量：内外两层同时跟随，一次写入，不触发 React 重渲染。
   * 之前每帧 setState 会连同标签栏、地址栏、webview 一起重渲染，这才是卡顿的主因。
   */
  const applyDragWidth = useCallback(
    (next: number) => {
      const clamped = Math.max(
        MIN_WIDTH,
        Math.min(Math.round(next), availableWidth()),
      )
      widthRef.current = clamped
      sidebarRef.current?.style.setProperty('--browser-w', `${clamped}px`)
    },
    [availableWidth],
  )

  useEffect(() => {
    const flush = () => {
      rafRef.current = null
      applyDragWidth(
        startWidthRef.current + (startXRef.current - pointerXRef.current),
      )
    }
    const onPointerMove = (event: PointerEvent) => {
      if (!draggingRef.current) return
      pointerXRef.current = event.clientX
      // 一帧只算一次：高频 pointermove 下也不会写出比屏幕刷新更多的样式
      if (rafRef.current !== null) return
      rafRef.current = window.requestAnimationFrame(flush)
    }
    const endDrag = () => {
      if (!draggingRef.current) return
      draggingRef.current = false
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      setResizing(false)
      // 落库：把最终宽度交回 state，后续重渲染和持久化都以它为准
      setSidebarWidth(widthRef.current)
      localStorage.setItem(WIDTH_STORAGE_KEY, String(Math.round(widthRef.current)))
      const webviews = sidebarRef.current?.querySelectorAll('webview')
      webviews?.forEach((webview) => {
        ;(webview as HTMLElement).style.pointerEvents = ''
      })
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', endDrag)
    document.addEventListener('pointercancel', endDrag)
    window.addEventListener('blur', endDrag)
    document.documentElement.addEventListener('mouseleave', endDrag)
    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerup', endDrag)
      document.removeEventListener('pointercancel', endDrag)
      window.removeEventListener('blur', endDrag)
      document.documentElement.removeEventListener('mouseleave', endDrag)
    }
  }, [applyDragWidth])

  // 窗口变窄时只收不放，保证面板不会超出容器
  useEffect(() => {
    const onResize = () => {
      setSidebarWidth((prev) => Math.min(prev, availableWidth()))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [availableWidth])

  const onDragStart = (event: React.PointerEvent) => {
    if (!sidebarRef.current || event.button !== 0) return
    draggingRef.current = true
    setResizing(true)
    startXRef.current = event.clientX
    pointerXRef.current = event.clientX
    startWidthRef.current = widthRef.current
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    sidebarRef.current.querySelectorAll('webview').forEach((webview) => {
      ;(webview as HTMLElement).style.pointerEvents = 'none'
    })
  }

  const resetWidth = useCallback(() => {
    const next = Math.round(window.innerWidth * DEFAULT_WIDTH_RATIO)
    setSidebarWidth(next)
    localStorage.setItem(WIDTH_STORAGE_KEY, String(next))
  }, [])

  useEffect(() => {
    return () => {
      resetBrowserControl('浏览器页面已卸载')
      onControlReadyRef.current?.(null)
    }
  }, [])

  /**
   * 收起时把「已展开」标记多保留一帧动画的时间。
   * webview 一旦卸载会重新加载页面，直接跟着 isOpen 走会在滑动过程中闪白。
   */
  const [expanded, setExpanded] = useState(isOpen)
  useEffect(() => {
    if (isOpen) {
      setExpanded(true)
      return
    }
    const timer = window.setTimeout(() => setExpanded(false), PANEL_TRANSITION_MS)
    return () => window.clearTimeout(timer)
  }, [isOpen])

  const mounted = isOpen || expanded || backgroundMounted

  return (
    /* 外框只做「宽度 + 透明度」过渡：内层宽度固定，收起时内容被裁掉而不是被压扁，
       这样 webview 不会在动画过程中反复重排、对话区也不会先塌一下。 */
    <div
      ref={sidebarRef}
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`relative h-full shrink-0 overflow-hidden ${
        resizing
          ? ''
          : 'transition-[width,opacity] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
      } ${isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      style={{
        /* 宽度统一走 CSS 变量：拖拽时只改这一个值，内外两层同步，不触发重渲染。
           只保留「对话区至少 360px」这一条边界，不设固定最大宽度。 */
        width: isOpen ? 'var(--browser-w)' : 0,
        ['--browser-w' as string]: `${sidebarWidth}px`,
      }}
    >
      <div
        className="absolute inset-y-0 right-0 flex flex-col border-l border-[var(--color-border)] bg-[var(--color-bg-secondary)]"
        style={{ width: 'var(--browser-w)' }}
      >
      <BrowserResizeHandle
        onPointerDown={onDragStart}
        onReset={resetWidth}
      />

      <BrowserTabs
        tabs={tabs}
        activeId={activeTabId}
        onSelect={selectTab}
        onClose={closeTab}
        onNew={newTab}
      />

      <BrowserToolbar
        state={activeState}
        address={address}
        inputRef={inputRef}
        control={control}
        showPopupButton={showPopupButton}
        onAddressChange={setAddress}
        onAddressFocus={() => setAddressFocused(true)}
        onAddressBlur={() => setAddressFocused(false)}
        onAddressKeyDown={onAddressKeyDown}
        onBack={goBack}
        onForward={goForward}
        onReload={reload}
        onStop={stop}
        onHome={goHome}
        onCopy={copyUrl}
        onToggleControl={toggleControl}
        onOpenPopup={onOpenPopup}
        onClose={onToggle}
      />

      <BrowserViewport state={activeState} onOpen={navigateTo} onRetry={retry}>
        {mounted
          ? tabs.map((tab) => (
              <BrowserTabView
                key={tab.id}
                ref={(handle) => {
                  if (handle) {
                    tabRefs.current[tab.id] = handle
                  } else {
                    delete tabRefs.current[tab.id]
                  }
                }}
                tabId={tab.id}
                initialUrl={tab.url}
                active={tab.id === activeTabId}
                onStateChange={handleTabState}
                onUrlChange={handleUrlChange}
                onControlReady={handleControlReady}
              />
            ))
          : null}
      </BrowserViewport>

      <style>{`
        @keyframes browser-loading {
          0%   { margin-left: -33%; }
          100% { margin-left: 133%; }
        }
      `}</style>
      </div>
    </div>
  )
}
