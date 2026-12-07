import type React from 'react'
import type { BrowserSidebarState } from '@/types/browser-view'
import type { BrowserEvalOptions } from '@/services/browser-tools'

interface BrowserCapturedImage {
  isEmpty(): boolean
  getSize(): { width: number; height: number }
  resize(options: {
    width?: number
    height?: number
    quality?: 'good' | 'better' | 'best'
  }): BrowserCapturedImage
  toDataURL(): string
}

/**
 * Electron webview 标签的 JSX 类型声明。
 * react-dom 不内置 webview，需要手动扩展 IntrinsicElements。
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

export interface WebviewTag extends HTMLElement {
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
  executeJavaScript(script: string): Promise<unknown>
  capturePage(): Promise<BrowserCapturedImage>
  addEventListener(
    type:
      | 'did-start-loading'
      | 'did-stop-loading'
      | 'page-title-updated'
      | 'did-navigate'
      | 'did-navigate-in-page'
      | 'did-fail-load'
      | 'dom-ready'
      | 'did-crash'
      | 'render-process-gone',
    listener: EventListener,
  ): void
  removeEventListener(
    type:
      | 'did-start-loading'
      | 'did-stop-loading'
      | 'page-title-updated'
      | 'did-navigate'
      | 'did-navigate-in-page'
      | 'did-fail-load'
      | 'dom-ready'
      | 'did-crash'
      | 'render-process-gone',
    listener: EventListener,
  ): void
}

/** 浏览器视图状态 + 错误态 */
export interface BrowserViewState extends BrowserSidebarState {
  error?: string
}

/** 一个标签页的完整状态（外壳渲染标签栏用） */
export interface BrowserTabModel extends BrowserViewState {
  id: string
}

/** 标签页对外暴露的命令接口（工具栏 / 外链导航共用） */
export interface BrowserTabHandle {
  open(url: string): Promise<void>
  back(): void
  forward(): void
  reload(): void
  stop(): void
  home(): void
}

/** 浏览器控制接口：在 webview 中执行 JS（供 AI 浏览器操作工具调用） */
export interface BrowserControlApi {
  evalJs(script: string, options?: BrowserEvalOptions): Promise<unknown>
  /** 截取当前 webview 的可见区域，返回可直接交给模型识别的 data URL。 */
  capturePage(): Promise<string>
  open(url: string): Promise<void>
  cancelAction(): Promise<void>
}

export interface BrowserSidebarProps {
  isOpen: boolean
  backgroundMounted?: boolean
  onToggle: () => void
  url: string
  onUrlChange: (url: string) => void
  showPopupButton?: boolean
  onOpenPopup?: () => void
  onControlReady?: (control: BrowserControlApi | null) => void
}
