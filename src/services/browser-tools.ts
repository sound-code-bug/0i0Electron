import type { ToolResultPayload } from '@/services/api/client-chat'
import { webFetchPage, webSearchPage } from '@/services/api/client-chat'
import {
  acquireBrowserAgentLease,
  finishBrowserAgentLease,
  isBrowserAgentLeaseCurrent,
  type BrowserControlError,
} from './browser-control'
import {
  buildAgentClickScript,
  buildAgentTypeScript,
} from './browser-agent-visual'

/**
 * 侧边栏浏览器工具集（Function Calling）。
 *
 * 通过聊天让 AI 打开/操作网页：
 * - open_webpage        在对话页右侧的侧边栏浏览器中打开 URL（所有浏览器操作的前置）
 * - browser_search      用关键词打开全网搜索结果（仅用于未指定站点的开放式搜索）
 * - browser_snapshot    列出页面可交互元素（含 index，供 click/type 使用）
 * - browser_read        读取页面正文
 * - browser_click       按 index/selector 点击
 * - browser_type        输入文本（兼容 React/Vue 受控组件）
 * - browser_eval        执行 JS 并返回结果
 * - browser_back / browser_forward / browser_reload  导航
 *
 * 执行通道：渲染层 webview（侧边栏）。聊天面板挂载时通过 registerBrowserCallbacks
 * 注入 sidebar / evalJs 回调；弹窗模式由主进程 browser:exec-js 兜底。
 */

/** 可交互元素选择器（snapshot / click / type 共用，保证索引一致） */
const INTERACTIVE_SELECTOR =
  'a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]'

/** 正文文本最大返回长度（避免撑爆模型上下文） */
const MAX_TEXT_LEN = 6000
/** 元素文本片段截断长度 */
const MAX_SNIPPET_LEN = 64
/** 单次快照最大元素数，避免每个隐藏节点都进入模型上下文 */
const MAX_SNAPSHOT_ITEMS = 120
/** 链接地址截断长度；保留路径和必要查询参数，去掉无关跟踪参数 */
const MAX_HREF_LEN = 160

/** ---------- 注入脚本构造 ---------- */

function collectInteractiveScript(): string {
  return `(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${INTERACTIVE_SELECTOR}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${MAX_SNAPSHOT_ITEMS}) break
    const el = nodes[i]
    if (seen.has(el)) continue
    seen.add(el)
    const style = window.getComputedStyle(el)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number(style.opacity) === 0 ||
      el.getClientRects().length === 0
    ) continue
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '')
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${MAX_SNIPPET_LEN})
    const tag = el.tagName.toLowerCase()
    // Feed images often render duplicate blank anchors. Keep icon buttons with an
    // accessible label, but drop empty decorative links to shrink the model context.
    if (!text && tag === 'a') continue

    const info = { index: i, tag }
    if (text) info.text = text
    if (tag === 'input' && el.type) info.type = el.type
    if (el.placeholder) info.placeholder = el.placeholder
    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      info.editable = true
    }
    const role = el.getAttribute('role')
    if (role) info.role = role
    if (tag === 'a' && el.href) {
      let href = el.href
      try {
        const parsed = new URL(el.href, location.href)
        for (const key of [
          'xsec_token',
          'xsec_source',
          'source',
          'channel_type',
          'parent_page_channel_type',
          'track_id',
        ]) {
          parsed.searchParams.delete(key)
        }
        href = parsed.origin + parsed.pathname
        const query = parsed.searchParams.toString()
        if (query) href += '?' + query
      } catch {
        /* Keep the raw href for unusual link formats. */
      }
      info.href = href.slice(0, ${MAX_HREF_LEN})
    }
    items.push(info)
  }
  return JSON.stringify({
    ok: true,
    data: {
      url: location.href.slice(0, 300),
      title: document.title.slice(0, 160),
      items,
    },
  })
})()`
}

function resolveElementScript(target: { index?: number; selector?: string; text?: string }): string {
  if (target.selector) {
    return `document.querySelector(${JSON.stringify(target.selector)})`
  }
  if (target.text) {
    return `Array.from(document.querySelectorAll('${INTERACTIVE_SELECTOR}')).find((el) => {
      const style = window.getComputedStyle(el)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) === 0 ||
        el.getClientRects().length === 0 ||
        el.disabled
      ) return false
      const label = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.placeholder || '')
        .toString().replace(/\\s+/g, ' ').trim()
      return label === ${JSON.stringify(target.text)} || label.includes(${JSON.stringify(target.text)})
    })`
  }
  const index = typeof target.index === 'number' ? target.index : 0
  return `Array.from(document.querySelectorAll('${INTERACTIVE_SELECTOR}'))[${index}]`
}

function clickScript(target: { index?: number; selector?: string; text?: string }): string {
  return buildAgentClickScript(resolveElementScript(target), MAX_SNIPPET_LEN)
}

function typeScript(
  target: { index?: number; selector?: string; text?: string },
  text: string,
  submit = false,
): string {
  return buildAgentTypeScript(resolveElementScript(target), text, submit)
}

function readScript(): string {
  return `(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${MAX_TEXT_LEN}) },
  })
})()`
}

function evalScript(script: string): string {
  return `(() => {
  try {
    const __r = eval(${JSON.stringify(script)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`
}

function navScript(action: 'back' | 'forward' | 'reload'): string {
  const code =
    action === 'back' ? 'history.back()' : action === 'forward' ? 'history.forward()' : 'location.reload()'
  return `(() => { ${code}; return JSON.stringify({ ok: true, data: { action: '${action}' } }) })()`
}

/** ---------- 工具定义 ---------- */

/**
 * 服务端直连联网工具。与 browser_* 完全分开：
 * 搜索和抓取都在后台完成，不打开、也不操作任何浏览器。
 */
export const WEB_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description:
        '直接使用当前对话模型所属提供商的原生联网搜索。适用于最新信息、实时数据、新闻、天气、价格、政策和事实核验。'
        + '本工具不会打开浏览器，也不会操作页面；返回标题、链接和摘要。'
        + '同一问题最多搜索两次，不要反复更换关键词。需要阅读某条结果时调用 web_fetch。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '要联网查询的关键词或完整问题',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_fetch',
      description:
        '直接读取一个公开网页的标题和正文。仅在 web_search 不足以回答、用户给出具体链接，'
        + '或需要核对原文时使用。本工具不会打开或操作浏览器。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '要读取的 http/https 网页地址',
          },
        },
        required: ['url'],
      },
    },
  },
] as const

export const BROWSER_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_desktop_browser',
      description:
        '打开由 0i0 管理的 AI 专用桌面浏览器（优先 Chrome，其次 Edge），并切换后续 browser_snapshot、browser_read、browser_click、browser_type、browser_eval 和导航工具到该窗口。用户要求操作桌面浏览器、真实浏览器窗口或希望看到浏览器操作过程时使用。该模式使用独立浏览器配置目录，不会接管用户当前已经打开的普通浏览器标签，也不能保证已有网站登录状态；首次使用可能需要在专用窗口中登录。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '要在 AI 桌面浏览器中打开的完整 URL',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_webpage',
      description:
        '在受管理的页面中打开一个网页或本地文件，供后续点击、输入、登录和多步页面操作使用。'
        + '只想知道用户给出的链接里写了什么时，不要用本工具：调用 web_fetch（传 url），'
        + '没有 web_fetch 时调用 browser_read。开放式关键词查询用 web_search / browser_search。'
        + '只有用户明确要求打开页面、查看页面、在站内操作，或任务确实需要 browser_snapshot → '
        + 'browser_click / browser_type 的多步交互时才使用本工具。'
        + '用户只提供 URL 并要求总结、摘录、翻译或回答问题，不属于“打开浏览器”。'
        + '参数 url 支持 http://、https:// 和本机文件路径；后台挂载时不会自动弹出侧边栏。'
        + '如果用户要看着操作页面，先调用 client_open_browser 展开侧边栏。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_search',
      description:
        '搜索网页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用。'
        + '全网搜索在后台完成并直接返回标题、链接和摘要，不会在用户电脑上打开浏览器。'
        + '用户指定小红书、知乎、百度、哔哩哔哩等站点时传 site_url 做站内搜索（这一步会打开页面，因为需要站点会话）。'
        + '拿到结果后，需要某条结果的正文就对它的链接调用 browser_read（传 url），不要为了看内容先打开浏览器。'
        + '不能只回复搜索结果或编造网页内容。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '要搜索的关键词，例如“AI 短剧 教程”',
          },
          site_url: {
            type: 'string',
            description:
              '站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_snapshot',
      description:
        '获取当前浏览器页面的可交互元素快照（按钮/链接/输入框等，含 index 索引）。必须先调用 open_webpage 打开页面后才能使用。执行 browser_click / browser_type 前必须先调用本工具获取元素索引。',
      // 无参数工具不能写 properties: {}（后端 PHP 序列化会把它转成 [] 导致 schema 校验失败）
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_read',
      description:
        '读取网页正文，返回标题、URL 与文本。传 url 时在后台直接抓取（不会在用户电脑上打开浏览器）；'
        + '不传 url 则读取当前浏览器页面。只想知道某个链接里写了什么时，用这个，不要用 open_webpage 先打开。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '要读取的网页地址（可选）；不传则读当前页面',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_click',
      description:
        '点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'number', description: 'browser_snapshot 返回的元素索引' },
          selector: { type: 'string', description: 'CSS 选择器，例如 "#search-btn" 或 ".nav a"' },
          text: { type: 'string', description: '按钮或链接上的可见文字，例如“搜索”“评论”“发布”' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_type',
      description:
        '在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'number', description: 'browser_snapshot 返回的元素索引' },
          selector: { type: 'string', description: 'CSS 选择器（与 index 二选一，优先 index）' },
          text: { type: 'string', description: '要输入的文本内容' },
          submit: {
            type: 'boolean',
            description: '输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。',
          },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_eval',
      description:
        '在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或执行高级操作。',
      parameters: {
        type: 'object',
        properties: {
          script: { type: 'string', description: 'JavaScript 表达式，例如 document.title' },
        },
        required: ['script'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_wait_for',
      description:
        '在当前页面反复检查一个 JS 条件，直到条件成立或超时。用于等待必须由用户本人完成的操作：登录、扫码、验证码、授权弹窗。'
        + '调用后会一直等到用户完成操作再返回，用户不需要再发消息叫醒你；条件成立后你应当直接继续下一步。'
        + '不要在条件明显不会成立时滥用；超时返回 satisfied=false 时把情况告诉用户。',
      parameters: {
        type: 'object',
        properties: {
          script: {
            type: 'string',
            description:
              '返回布尔值的 JS 表达式，例如 document.querySelector(".login-form")===null 或 !!document.cookie.includes("SESSDATA")',
          },
          timeout_seconds: {
            type: 'number',
            description: '最长等待秒数，默认 120，最大 600',
          },
        },
        required: ['script'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_back',
      description: '浏览器后退一页。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_forward',
      description: '浏览器前进一页。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_reload',
      description: '刷新当前页面。',
      parameters: { type: 'object' },
    },
  },
] as const

export const BROWSER_TOOL_NAMES = new Set(BROWSER_TOOLS.map((t) => t.function.name as string))

let browserTarget: 'desktop' | 'sidebar' = 'sidebar'

const EXTERNAL_BROWSER_ACTIONS: Record<string, string> = {
  browser_snapshot: 'snapshot',
  browser_read: 'read',
  browser_click: 'click',
  browser_type: 'type',
  browser_eval: 'eval',
  browser_back: 'back',
  browser_forward: 'forward',
  browser_reload: 'reload',
  open_webpage: 'open',
}

/**
 * 侧边浏览器是否真的打开着。
 *
 * 用户没打开侧边栏时，对话框仍然会注册 sidebar 回调（后台挂载），
 * 但那不是"用户在用它"。默认走桌面浏览器（browser use），
 * 只有用户主动展开侧边栏时才用侧边面板。
 */
let sidebarActive = false

/**
 * 这一轮允不允许弹出可见浏览器。
 *
 * 由发送逻辑根据用户原话决定：只有「打开浏览器」「给我看这个页面」
 * 「你操作一下这个网站」这类明确要求才算。工具列表可以被意图匹配放开，
 * 但执行层必须再拦一道——模型偶尔会自己挑 open_webpage。
 */
let visibleBrowserAllowed = false

export function setVisibleBrowserAllowed(allowed: boolean): void {
  visibleBrowserAllowed = allowed
}

export function isVisibleBrowserAllowed(): boolean {
  return visibleBrowserAllowed
}

/**
 * 普通“读这个链接”不应先走可见浏览器。
 *
 * 模型偶尔仍会选 open_webpage。执行前把它归一成 web_fetch，工具卡会显示
 * “阅读网页”，后台直接抓正文；只有用户明确要求打开/操作页面时才保留
 * 原工具，不会悄悄弹窗。
 */
export function normalizeBrowserReadToolCall<
  T extends { name: string; arguments: string },
>(call: T): T {
  if (
    visibleBrowserAllowed ||
    (call.name !== 'open_webpage' &&
      call.name !== 'open_desktop_browser')
  ) {
    return call
  }
  const args = parseArgs(call.arguments)
  const rawUrl = typeof args.url === 'string' ? args.url.trim() : ''
  const url = normalizeBrowserUrl(rawUrl)
  if (!/^https?:\/\//i.test(url)) return call
  return {
    ...call,
    name: 'web_fetch',
    arguments: JSON.stringify({ ...args, url }),
  } as T
}

/**
 * 连续抓取失败计数：失败三次就短路，别再让模型换参数硬试。
 * 截图里那次「9 项工具全红」就是这么刷出来的。
 */
let consecutiveWebFailures = 0

function noteWebResult(ok: boolean): void {
  consecutiveWebFailures = ok ? 0 : consecutiveWebFailures + 1
}

function shouldStopTrying(): boolean {
  return consecutiveWebFailures >= 3
}

export function setBrowserSidebarActive(active: boolean): void {
  sidebarActive = active
}

export function isBrowserSidebarActive(): boolean {
  return sidebarActive
}

export function resetBrowserToolTarget(): void {
  browserTarget = 'sidebar'
}

/** ---------- 回调注册（聊天面板挂载时注入） ---------- */

export interface BrowserCallbacks {
  /** 在侧边栏浏览器中导航到指定 URL，并在页面加载完成后返回 */
  sidebar(url: string): Promise<void> | void
  /** 在侧边栏 webview 中执行 JS，返回 JSON-safe 结果 */
  evalJs(script: string, options?: BrowserEvalOptions): Promise<unknown>
  /** 在独立弹出窗口中打开（可选，无则 open_webpage 仅走侧边栏） */
  popup?(url: string): Promise<unknown>
}

export interface BrowserEvalOptions {
  /** 执行前等待页面 loading 结束；仅快照、阅读和导航后需要。 */
  waitForIdle?: boolean
}

let browserCallbacks: BrowserCallbacks | null = null

/** 侧边栏浏览器是否可用（Electron + 聊天面板已注入回调） */
export function isBrowserAvailable(): boolean {
  return (
    browserCallbacks !== null ||
    (typeof window !== 'undefined' &&
      (!!window.browserView || !!window.externalBrowser))
  )
}

export function registerBrowserCallbacks(cb: BrowserCallbacks | null): void {
  browserCallbacks = cb
}

/**
 * 意图关键词：用户想让 AI 打开/浏览/搜索网页时启用浏览器工具组。
 * “侧边栏”本身是明确信号；此外也覆盖没有直接写“网页”的自然表达，
 * 例如“帮我找一个 AI 短剧教程”“搜一下最新资料”。
 */
const BROWSER_INTENT_RE =
  /(打开|进入|访问|浏览|看看|搜|查|找).{0,12}(网页|网站|网址|页面|浏览器|侧边栏|小红书|百度|谷歌|bing|淘宝|京东|教程|资料|攻略|新闻|视频)|(网页|网站|网址|浏览器|侧边栏|小红书|百度|谷歌).{0,8}(打开|进入|访问|搜|查|找|看看)|(搜|查|找).{0,12}(一下|一个|一下儿)?.{0,12}(教程|资料|攻略|新闻|网页|网站|内容)|https?:\/\/|\.(com|cn|net|org)\b/i

export function isBrowserToolRequest(message: string): boolean {
  if (!message) return false
  return BROWSER_INTENT_RE.test(message)
}

/** ---------- 工具执行 ---------- */

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * 把模型/用户传入的地址归一化为可加载的 URL。
 * - Windows 本地路径（C:\Users\...、C:/Users/...）→ file:///C:/Users/...
 * - file://C:/... → file:///C:/...（补第三个斜杠）
 * - 无协议头 → 补 http://
 */
export function normalizeBrowserUrl(raw: string): string {
  let value = (raw || '').trim()
  // 清洗模型常见的 Markdown 反引号包裹（如 `http://...` / `C:\...`）
  value = value.replace(/^`+|`+$/g, '').trim()
  // 兼容 Markdown 链接 [文字](https://...)
  const mdLink = value.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/)
  if (mdLink) value = mdLink[1].trim()
  // 去掉模型可能带上的成对引号 / 括号
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('“') && value.endsWith('”')) ||
    (value.startsWith('‘') && value.endsWith('’'))
  ) {
    value = value.slice(1, -1).trim()
  }
  // 去掉 URL 末尾误带的中文标点（如“打开小红书。”）
  value = value.replace(/[，。！？；;、]+$/g, '').trim()
  if (!value) return ''

  // 已有完整协议头（http/https/file 等）
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) {
    // file:// 只有两个斜杠时补到三个（file://C:/... → file:///C:/...）；
    // 已经是 file:/// 的不动，避免变成四个斜杠
    if (/^file:\/\/(?!\/)/i.test(value)) {
      return value.replace(/^file:\/\//i, 'file:///')
    }
    return value
  }

  // Windows 本地路径 → file:///（盘符 + 斜杠，反斜杠统一转正斜杠）
  if (/^[a-zA-Z]:[\\/]/.test(value)) {
    return 'file:///' + value.replace(/\\/g, '/')
  }

  // 其余按网址处理
  return `http://${value}`
}

function controlError(error: BrowserControlError) {
  return {
    ok: false,
    error: {
      code: error.code,
      message: error.message,
    },
  }
}

function lostControlError() {
  return controlError({
    code: 'BROWSER_CONTROL_LOST',
    message: '浏览器控制权已变更，本次操作已取消。',
  })
}

async function evalInBrowser(
  label: string,
  script: string,
  options?: BrowserEvalOptions,
): Promise<unknown> {  const cb = browserCallbacks
  if (!cb) {
    return { ok: false, error: '侧边栏浏览器尚未就绪' }
  }

  const lease = acquireBrowserAgentLease(label)
  if (!lease.ok) return controlError(lease.error)

  try {
    const raw = await cb.evalJs(script, options)
    if (!isBrowserAgentLeaseCurrent(lease.generation)) {
      return lostControlError()
    }
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw)
      } catch {
        return raw
      }
    }
    return raw
  } catch (err) {
    return {
      ok: false,
      error: {
        code: 'BROWSER_EXEC_FAILED',
        message: err instanceof Error ? err.message : String(err),
      },
    }
  } finally {
    finishBrowserAgentLease(lease.generation)
  }
}

function buildSearchUrl(query: string): string {
  return `https://www.bing.com/search?q=${encodeURIComponent(query)}`
}

/** 解析 readScript 的返回；页面正文为空时返回 null。 */
function parsePageReadResult(raw: unknown): Record<string, unknown> | null {
  let value: unknown = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const data = row.data
  if (row.ok !== true || !data || typeof data !== 'object') return null
  const page = data as Record<string, unknown>
  const text = typeof page.text === 'string' ? page.text.trim() : ''
  if (!text) return null
  return {
    title: typeof page.title === 'string' ? page.title : '',
    url: typeof page.url === 'string' ? page.url : '',
    description: typeof page.description === 'string' ? page.description : '',
    text,
  }
}

/**
 * 打开/搜索后顺手读取当前页面正文。
 *
 * 之前 open_webpage / browser_search 只回一句「已打开」，模型必须再花一整轮
 * 调 browser_read 才能拿到数据：每次搜索/打开都要多等 10～20 秒模型往返。
 * 这里在工具内部等页面加载完并返回正文，把两轮合并成一轮。
 */
async function readPageAfterNavigation(): Promise<Record<string, unknown> | null> {
  const cb = browserCallbacks
  if (!cb) return null
  try {
    const raw = await cb.evalJs(readScript(), { waitForIdle: true })
    return parsePageReadResult(raw)
  } catch {
    // 页面加载超时或 webview 尚未就绪：交给模型决定是否再调 browser_read。
    return null
  }
}

const SITE_ALIASES: Record<string, string> = {
  小红书: 'https://www.xiaohongshu.com',
  知乎: 'https://www.zhihu.com',
  百度: 'https://www.baidu.com',
  哔哩哔哩: 'https://www.bilibili.com',
  B站: 'https://www.bilibili.com',
}

export function normalizeSiteUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return normalizeBrowserUrl(SITE_ALIASES[value] || value)
}

/**
 * Known platforms expose stable search result URLs. Using them avoids relying on
 * dynamic element indexes after a search box or suggestion panel rerenders.
 */
export function buildSiteSearchUrl(siteUrl: string, query: string): string {
  let parsed: URL
  try {
    parsed = new URL(siteUrl)
  } catch {
    return ''
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  const encoded = encodeURIComponent(query)
  if (host === 'xiaohongshu.com' || host.endsWith('.xiaohongshu.com')) {
    return `https://www.xiaohongshu.com/search_result?keyword=${encoded}&source=web_search_result_notes`
  }
  if (host === 'baidu.com' || host.endsWith('.baidu.com')) {
    return `https://www.baidu.com/s?wd=${encoded}`
  }
  if (host === 'bing.com' || host.endsWith('.bing.com')) {
    return `https://www.bing.com/search?q=${encoded}`
  }
  if (host === 'zhihu.com' || host.endsWith('.zhihu.com')) {
    return `https://www.zhihu.com/search?type=content&q=${encoded}`
  }
  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
    return `https://search.bilibili.com/all?keyword=${encoded}`
  }
  return ''
}

/**
 * Generic fallback for sites without a known search URL. The actual Enter key is
 * dispatched on the next task so the IPC call can return before navigation starts.
 */
function siteSearchScript(query: string): string {
  return `(() => {
  const value = ${JSON.stringify(query)}
  const candidates = Array.from(document.querySelectorAll(
    'input[type="search"],input[placeholder],input[aria-label],[contenteditable="true"],[role="searchbox"]',
  ))
  const el = candidates.find((candidate) => {
    const style = window.getComputedStyle(candidate)
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity) !== 0 &&
      candidate.getClientRects().length > 0 &&
      !candidate.disabled
    )
  })
  if (!el) {
    return JSON.stringify({ ok: false, error: '未找到可见的站内搜索框，请改用 browser_snapshot 后手动操作。' })
  }

  const isInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
  if (isInput) {
    const prototype =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
    const setter = descriptor && descriptor.set
    if (setter) setter.call(el, value)
    else el.value = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  } else {
    el.focus({ preventScroll: true })
    if (typeof document.execCommand === 'function') {
      document.execCommand('selectAll', false)
      document.execCommand('delete', false)
      document.execCommand('insertText', false, value)
    }
    if ((el.textContent || '') !== value) el.textContent = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  }
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))

  window.setTimeout(() => {
    const keyboardInit = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
    }
    el.dispatchEvent(new KeyboardEvent('keydown', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keypress', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keyup', keyboardInit))
  }, 25)

  return JSON.stringify({
    ok: true,
    data: {
      submitted: true,
      placeholder: el.getAttribute('placeholder') || el.getAttribute('aria-label') || '',
    },
  })
})()`
}

/**
 * 执行单个浏览器工具并构造回传结构（失败不抛错，交由模型判断下一步）。
 */
/** 等待页面条件时的轮询间隔：登录/扫码通常几秒内完成，2.5 秒够用又不吵 */
const WAIT_POLL_MS = 2500

type BrowserEvalResult = { ok?: boolean; data?: unknown; error?: string }

/**
 * 只读地取一次页面状态。
 *
 * 等待期间用户正在页面上操作（输账号、扫码），这里刻意不走 agent 租约，
 * 否则会和用户抢控制权，导致「等待中」直接失败。
 */
async function evaluateOnce(script: string): Promise<BrowserEvalResult> {
  const externalApi =
    typeof window !== 'undefined' ? window.externalBrowser : undefined
  if (browserTarget === 'desktop' && externalApi) {
    const res = (await externalApi.execute('eval', { script })) as
      | BrowserEvalResult
      | null
    return res ?? { ok: false, error: '浏览器没有返回结果' }
  }

  const cb = browserCallbacks
  if (!cb) return { ok: false, error: '侧边栏浏览器尚未就绪' }

  const raw = await cb.evalJs(evalScript(script), { waitForIdle: false })
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as BrowserEvalResult
    } catch {
      return { ok: true, data: raw }
    }
  }
  return (raw ?? { ok: false }) as BrowserEvalResult
}

/**
 * 等一个页面条件成立（登录完成、扫码成功、弹窗关闭）。
 *
 * 模型调用后会一直挂在这里，用户完成操作的那一刻条件成立，
 * 工具返回 satisfied=true，模型接着往下做——不需要用户再发消息。
 */
async function waitForBrowserCondition(
  args: Record<string, unknown>,
): Promise<unknown> {
  const script = typeof args.script === 'string' ? args.script.trim() : ''
  if (!script) {
    return { ok: false, error: '缺少 script 参数' }
  }

  const timeoutSeconds = Math.min(
    600,
    Math.max(10, Number(args.timeout_seconds) || 120),
  )
  const startedAt = Date.now()
  let last: BrowserEvalResult | null = null
  let lastError = ''

  while (Date.now() - startedAt < timeoutSeconds * 1000) {
    try {
      const res = await evaluateOnce(script)
      last = res
      if (res.ok && res.data) {
        return {
          ok: true,
          data: {
            satisfied: true,
            waited_seconds: Math.round((Date.now() - startedAt) / 1000),
            value: res.data,
            hint: '条件已成立，可以继续下一步，不要再说“等你登录”。',
          },
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS))
  }

  return {
    ok: true,
    data: {
      satisfied: false,
      timed_out: true,
      waited_seconds: Math.round((Date.now() - startedAt) / 1000),
      last,
      last_error: lastError,
      hint: '等待超时，把现状告诉用户，不要继续假装已经登录。',
    },
  }
}

export async function executeBrowserTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  let result: unknown

  try {
    const args = parseArgs(call.arguments)
    const externalApi =
      typeof window !== 'undefined'
        ? window.externalBrowser
        : undefined

    // 目标选择：侧边栏开着 → 侧边栏；没开 → 桌面浏览器（browser use）。
    // 只有客户端不支持桌面浏览器时才退回侧边栏。
    browserTarget = sidebarActive || !externalApi ? 'sidebar' : 'desktop'

    // 执行层硬拦：用户没明确要求打开，就绝不弹可见浏览器。
    // 工具列表可以因为关键词被放开，模型也可能自己挑 open_webpage，
    // 所以这里必须再拦一次，而不是只靠提示词。
    if (
      (call.name === 'open_webpage' || call.name === 'open_desktop_browser') &&
      !visibleBrowserAllowed
    ) {
      const args = parseArgs(call.arguments)
      const url = normalizeBrowserUrl(
        typeof args.url === 'string' ? args.url : '',
      )
      if (!/^https?:\/\//i.test(url)) {
        result = {
          ok: false,
          error: '缺少可直接读取的 http/https 网页地址',
        }
      } else if (shouldStopTrying()) {
        result = {
          ok: false,
          error:
            '网页已经连续读取失败三次，不要再用别的链接重试。'
            + '如实告诉用户现在读不到。',
        }
      } else {
        const content = (await readHeadless(url)) ?? {
          ok: false,
          error: '网页抓取没有返回内容',
        }
        noteWebResult(Boolean((content as { ok?: boolean })?.ok))
        result = {
          ...content,
          redirected_from: call.name,
          read_mode: 'headless',
        }
      }
      return {
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments || '{}',
        content: JSON.stringify(result),
      }
    }

    // browser_read 必须走无头抓取，不能落到 desktop 分支。
    // 之前它被 EXTERNAL_BROWSER_ACTIONS 抢走，结果要去读"桌面浏览器里的当前页"，
    // 而桌面浏览器没开 → 每次都失败（日志里 5 次 browser_read 全是这个错）。
    if (call.name === 'browser_read') {
      const url = typeof args.url === 'string' ? args.url.trim() : ''
      if (shouldStopTrying()) {
        return {
          tool_call_id: call.tool_call_id,
          name: call.name,
          arguments: call.arguments || '{}',
          content: JSON.stringify({
            ok: false,
            error:
              '抓取已经连续失败三次，不要再用别的链接重试。'
              + '如实告诉用户现在查不到，并给出可行建议。',
          }),
        }
      }
      const content = !url
        ? {
            ok: false,
            error: '读取网页必须传 url（后台抓取不需要打开浏览器）。',
          }
        : (await readHeadless(url)) ?? {
            ok: false,
            error: '网页抓取没有返回内容（本地隐藏窗口与服务端都没成功）',
          }
      noteWebResult(Boolean((content as { ok?: boolean })?.ok))
      return {
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments || '{}',
        content: JSON.stringify(content),
      }
    }

    if (call.name === 'open_desktop_browser') {
      const rawUrl = typeof args.url === 'string' ? args.url : ''
      const url = normalizeBrowserUrl(rawUrl)
      if (!url) {
        result = { ok: false, error: '缺少有效的 URL，请提供完整网页地址' }
      } else if (!externalApi) {
        result = { ok: false, error: '当前客户端不支持 AI 桌面浏览器' }
      } else {
        const externalResult = (await externalApi.execute('open', {
          url,
        })) as Record<string, unknown> | null
        if (externalResult?.ok === true) browserTarget = 'desktop'
        result = externalResult
      }
    } else if (call.name === 'browser_wait_for') {
      // 等用户完成登录/扫码/验证码：一直轮询，直到条件成立或超时。
      // 这期间不需要用户再发消息，条件成立后模型会直接继续下一步。
      result = await waitForBrowserCondition(args)
    } else if (
      browserTarget === 'desktop' &&
      externalApi &&
      EXTERNAL_BROWSER_ACTIONS[call.name]
    ) {
      result = await externalApi.execute(
        EXTERNAL_BROWSER_ACTIONS[call.name],
        args,
      )
    } else {
      if (call.name === 'open_webpage' || call.name === 'browser_search') {
        browserTarget = 'sidebar'
      }

      switch (call.name) {
      case 'open_webpage': {
        const rawUrl = typeof args.url === 'string' ? args.url : ''
        const url = normalizeBrowserUrl(rawUrl)

        if (!url) {
          result = { ok: false, error: '缺少有效的 URL，请提供完整网页地址' }
          break
        }
        if (!/^(https?|file):\/\//i.test(url)) {
          result = { ok: false, error: '仅支持 http://、https:// 或 file:// 地址：' + url }
          break
        }
        if (!isBrowserAvailable() || !browserCallbacks?.sidebar) {
          result = { ok: false, error: '当前页面不支持侧边栏浏览器，无法打开网页' }
          break
        }
        const lease = acquireBrowserAgentLease('打开网页')
        if (!lease.ok) {
          result = controlError(lease.error)
          break
        }
        try {
          await browserCallbacks.sidebar(url)
          const page = await readPageAfterNavigation()
          result = {
            ok: true,
            data: {
              mode: 'sidebar',
              url,
              message: '已在侧边栏浏览器中打开：' + url,
              ...(page ? { page } : {}),
              hint: page
                ? '页面正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。'
                : '正文尚未读取成功，如需页面内容请调用 browser_read。',
            },
          }
        } finally {
          finishBrowserAgentLease(lease.generation, '已打开网页')
        }
        break
      }

      case 'browser_search': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        const rawSiteUrl = typeof args.site_url === 'string' ? args.site_url.trim() : ''
        if (!query) {
          result = { ok: false, error: '缺少搜索关键词 query' }
          break
        }
        if (shouldStopTrying()) {
          result = {
            ok: false,
            error:
              '联网已经连续失败三次，不要换关键词再试。'
              + '如实告诉用户现在查不到，并给出可行建议。',
          }
          break
        }
        const cb = browserCallbacks

        // 先走无头搜索（桌面端 → 服务端）：搜完把结果直接给模型，不在用户屏幕上开浏览器。
        // 两条都失败就如实报错，不再为了"有结果"去弹窗口。
        if (!rawSiteUrl) {
          const headless = await searchHeadless(query)
          if (headless) {
            result = headless
            noteWebResult(true)
            break
          }
          result = {
            ok: false,
            error: '联网搜索暂时不可用（桌面端与服务端都没返回结果）。可以改用 browser_read 直接读已知链接。',
          }
          noteWebResult(false)
          break
        }

        const siteUrl = rawSiteUrl ? normalizeSiteUrl(rawSiteUrl) : ''

        // 站内搜索也先走无头：用 site: 限定域名，不必打开那个站点。
        if (siteUrl) {
          let host = siteUrl
          try {
            host = new URL(siteUrl).hostname
          } catch {
            /* 保留原值 */
          }
          const headless = await searchHeadless(`${query} site:${host}`)
          if (headless) {
            result = headless
            break
          }
        }
        if (rawSiteUrl && !/^https?:\/\//i.test(siteUrl)) {
          result = { ok: false, error: 'site_url 必须是有效的 http:// 或 https:// 站点地址' }
          break
        }
        const directSiteSearchUrl = siteUrl ? buildSiteSearchUrl(siteUrl, query) : ''
        const url = directSiteSearchUrl || (siteUrl ? siteUrl : buildSearchUrl(query))

        // 没开侧边栏时用桌面浏览器执行搜索
        if (browserTarget === 'desktop' && externalApi) {
          const opened = (await externalApi.execute('open', { url })) as
            | Record<string, unknown>
            | null
          result =
            opened?.ok === true
              ? {
                  ok: true,
                  data: {
                    mode: 'desktop',
                    url,
                    message: '已在桌面浏览器中打开搜索结果：' + url,
                    hint: '需要正文时调用 browser_read。',
                  },
                }
              : (opened ?? { ok: false, error: '桌面浏览器未能打开搜索结果' })
          break
        }
        if (!isBrowserAvailable() || !cb?.sidebar) {
          result = { ok: false, error: '当前页面不支持侧边栏浏览器，无法搜索网页' }
          break
        }
        const lease = acquireBrowserAgentLease(siteUrl ? '站内搜索' : '搜索网页')
        if (!lease.ok) {
          result = controlError(lease.error)
          break
        }
        try {
          await cb.sidebar(url)

          // Unknown platforms: open the homepage, fill its search box, and press Enter.
          if (siteUrl && !directSiteSearchUrl) {
            const rawSubmit = await cb.evalJs(siteSearchScript(query), {
              waitForIdle: false,
            })
            const submitted: Record<string, unknown> =
              typeof rawSubmit === 'string'
                ? (JSON.parse(rawSubmit) as Record<string, unknown>)
                : rawSubmit && typeof rawSubmit === 'object'
                  ? (rawSubmit as Record<string, unknown>)
                  : {}
            if (submitted.ok !== true) {
              result = {
                ok: false,
                error:
                  typeof submitted.error === 'string'
                    ? submitted.error
                    : '站内搜索框提交失败',
              }
              break
            }
            await new Promise((resolve) => setTimeout(resolve, 500))
            const page = await readPageAfterNavigation()
            result = {
              ok: true,
              data: {
                mode: 'site',
                query,
                site_url: siteUrl,
                message: `已在 ${siteUrl} 内搜索：${query}`,
                ...(page ? { page } : {}),
                hint: page
                  ? '搜索结果正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。'
                  : '搜索结果正文尚未读取成功，可调用 browser_read。',
              },
            }
            break
          }

          const page = await readPageAfterNavigation()
          result = {
            ok: true,
            data: {
              mode: siteUrl ? 'site' : 'sidebar',
              query,
              site_url: siteUrl || undefined,
              url,
              message: siteUrl
                ? `已在站内搜索：${query}`
                : `已在侧边栏浏览器中搜索：${query}`,
              ...(page ? { page } : {}),
              hint: page
                ? '搜索结果正文已包含在 page.text，可直接据此回答；需要打开某条结果时再调用 open_webpage/browser_click。'
                : '搜索结果正文尚未读取成功，可调用 browser_read。',
            },
          }
        } finally {
          finishBrowserAgentLease(lease.generation, '已打开搜索结果')
        }
        break
      }

      case 'browser_snapshot':
        result = await evalInBrowser('分析页面元素', collectInteractiveScript(), {
          waitForIdle: true,
        })
        break

      case 'browser_read': {
        // 已经在上面统一走无头抓取了，这里不应该再进来
        result = { ok: false, error: '读取逻辑异常，请重试' }
        break
      }

      case 'browser_click': {
        const target = {
          index: typeof args.index === 'number' ? args.index : undefined,
          selector: typeof args.selector === 'string' ? args.selector : undefined,
          text: typeof args.text === 'string' ? args.text.trim() : undefined,
        }
        result = await evalInBrowser('点击页面元素', clickScript(target), {
          waitForIdle: false,
        })
        break
      }

      case 'browser_type': {
        const text = typeof args.text === 'string' ? args.text : ''
        if (!text) {
          result = { ok: false, error: '缺少 text 参数' }
          break
        }
        const submit = args.submit === true
        const target = {
          index: typeof args.index === 'number' ? args.index : undefined,
          selector: typeof args.selector === 'string' ? args.selector : undefined,
        }
        result = await evalInBrowser('输入页面文本', typeScript(target, text, submit), {
          waitForIdle: false,
        })
        break
      }

      case 'browser_eval': {
        const script = typeof args.script === 'string' ? args.script : ''
        if (!script) {
          result = { ok: false, error: '缺少 script 参数' }
          break
        }
        result = await evalInBrowser('执行页面脚本', evalScript(script), {
          waitForIdle: false,
        })
        break
      }

      case 'browser_back':
        result = await evalInBrowser('后退一页', navScript('back'))
        break

      case 'browser_forward':
        result = await evalInBrowser('前进一页', navScript('forward'))
        break

      case 'browser_reload':
        result = await evalInBrowser('刷新页面', navScript('reload'))
        break

        default:
          result = { ok: false, error: '未知浏览器工具：' + call.name }
      }
    }
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message : String(err) }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}

/**
 * 无头读取网页：先试桌面端 fetch，再走服务端抓取。
 *
 * 两条路都不需要打开浏览器——「读网页」和「打开网页」是两件事。
 * 没给 url 时返回 null，让调用方走"读当前页面"的老路。
 */
async function readHeadless(url: string): Promise<Record<string, unknown> | null> {
  if (!url) return null

  const api = typeof window === 'undefined' ? undefined : window.webTools
  let localError = ''
  if (api?.tool) {
    try {
      const response = (await api.tool('web_fetch', { url })) as {
        ok?: boolean
        data?: Record<string, unknown>
        error?: string
      }
      if (response?.ok) return { ok: true, ...(response.data ?? {}) }
      localError = String(response?.error ?? '')
    } catch (error) {
      localError = error instanceof Error ? error.message : String(error)
    }
  }

  try {
    const response = await webFetchPage(url)
    if (response?.data?.text) {
      return {
        ok: true,
        url: response.data.url,
        title: response.data.title,
        text: response.data.text,
        truncated: response.data.truncated,
        ...(response.data.image_url
          ? { image_url: response.data.image_url }
          : {}),
      }
    }
    return {
      ok: false,
      error: [localError, response?.info].filter(Boolean).join('；') || '网页抓取失败',
    }
  } catch (error) {
    return {
      ok: false,
      error:
        [localError, error instanceof Error ? error.message : String(error)]
          .filter(Boolean)
          .join('；') || '网页抓取失败',
    }
  }
}

/**
 * 无头搜索：桌面端 → 服务端，全都不开浏览器。
 * 两条都失败时返回 null，由调用方决定怎么说，而不是偷偷弹窗口。
 */
async function searchHeadless(
  query: string,
): Promise<Record<string, unknown> | null> {
  const api = typeof window === 'undefined' ? undefined : window.webTools
  if (api?.tool) {
    try {
      const response = (await api.tool('web_search', { query })) as {
        ok?: boolean
        data?: Record<string, unknown>
      }
      if (response?.ok) return { ok: true, ...(response.data ?? {}) }
    } catch {
      /* 继续走服务端 */
    }
  }

  try {
    const response = await webSearchPage(query)
    if (response?.data?.results?.length) {
      return {
        ok: true,
        query: response.data.query,
        results: response.data.results,
      }
    }
  } catch {
    /* 服务端也失败 */
  }

  return null
}

/** 把脚本压成一句话，放进工具卡片标题里 */function summarizeScript(script: string): string {
  const text = script.replace(/\s+/g, ' ').trim()
  if (!text) return '（空脚本）'
  return text.length > 60 ? text.slice(0, 60) + '…' : text
}

/** 工具执行中展示给用户的中文说明 */
export function describeBrowserTool(name: string, rawArgs: string): string {  const args = parseArgs(rawArgs)
  switch (name) {
    case 'open_webpage':
      return '打开网页：' + String(args.url ?? '')
    case 'open_desktop_browser':
      return '打开 AI 桌面浏览器：' + String(args.url ?? '')
    case 'browser_search':
      return '搜索网页：' + String(args.query ?? '')
    case 'browser_snapshot':
      return '分析页面元素'
    case 'browser_read':
      return args.url
        ? '阅读页面内容：' + summarizeScript(String(args.url))
        : '阅读页面内容'
    case 'browser_click':
      return '点击元素：' + String(args.text ?? args.selector ?? args.index ?? '')
    case 'browser_type':
      return args.submit === true ? '输入并提交文本' : '输入文本'
    case 'browser_eval':
      return '执行脚本：' + summarizeScript(String(args.script ?? ''))
    case 'browser_wait_for':
      return '等待页面条件：' + summarizeScript(String(args.script ?? ''))
    case 'browser_back':
      return '后退一页'
    case 'browser_forward':
      return '前进一页'
    case 'browser_reload':
      return '刷新页面'
    default:
      return name
  }
}
