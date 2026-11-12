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
const MAX_WIDTH_RATIO = 0.75
/** 侧浏览器停靠时给对话消息区保留的最小宽度 */
const MIN_CHAT_WIDTH = 520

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
  const draggingRef = useRef(false)
  const startXRef = useRef(0)
  const startWidthRef = useRef(0)

  /**
   * 停靠到对话页后按「可用区域」算宽度：给消息区留出最小宽度。
   * 初始宽度按整窗 45% 计算，在 1920 宽屏上会把对话列压成一条。
   */
  useEffect(() => {
    if (!isOpen) return
    const parent = sidebarRef.current?.parentElement
    if (!parent) return
    const available = parent.clientWidth
    if (available <= 0) return
    const max = Math.max(MIN_WIDTH, available - MIN_CHAT_WIDTH)
    setSidebarWidth((prev) => Math.min(prev, max))
  }, [isOpen])

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      if (!draggingRef.current || !sidebarRef.current) return
      const parent = sidebarRef.current.parentElement
      if (!parent) return
      const delta = startXRef.current - event.clientX
      const next = startWidthRef.current + delta
      const max = Math.max(
        MIN_WIDTH,
        Math.min(
          Math.round(parent.clientWidth * MAX_WIDTH_RATIO),
          parent.clientWidth - MIN_CHAT_WIDTH,
        ),
      )
      setSidebarWidth(Math.max(MIN_WIDTH, Math.min(next, max)))
    }
    const endDrag = () => {
      draggingRef.current = false
      if (sidebarRef.current) {
        localStorage.setItem(
          WIDTH_STORAGE_KEY,
          String(Math.round(sidebarRef.current.clientWidth)),
        )
      }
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
  }, [])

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

  const onDragStart = (event: React.PointerEvent) => {
    if (!sidebarRef.current || event.button !== 0) return
    draggingRef.current = true
    startXRef.current = event.clientX
    startWidthRef.current = sidebarRef.current.clientWidth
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

  const mounted = isOpen || backgroundMounted

  return (
    <div
      ref={sidebarRef}
      className={`relative flex shrink-0 flex-col border-l border-[var(--color-border)] bg-[var(--color-bg-secondary)] ${isOpen ? '' : 'hidden'}`}
      style={{
        width: `${sidebarWidth}px`,
        minWidth: MIN_WIDTH,
        maxWidth: `min(${MAX_WIDTH_RATIO * 100}%, calc(100% - ${MIN_CHAT_WIDTH}px))`,
      }}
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
                onNewWindow={(nextUrl) => {
                  createTab(nextUrl)
                }}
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
  )
}
