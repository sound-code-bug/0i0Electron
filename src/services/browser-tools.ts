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
 * - browser_snapshot    截取当前可见画面 + 列出页面可交互元素（含 index）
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

/**
 * browser_eval / browser_wait_for 的脚本闸门。
 *
 * 这两个工具都往页面里塞任意 JS。留着是因为 browser_snapshot / browser_read
 * 覆盖不到的页面结构还得靠它，但「能跑任意 JS」等于「能以用户身份调任何同源接口」：
 * 一条被注入的提示就能让模型 fetch('/api/...') 把数据带走，或读出 document.cookie。
 *
 * 按能力封：DOM 查询和交互随便用，网络、存储、跳转、动态加载一律拒。
 * 静态检查挡不住精心构造的绕过，但能挡住最常见的提示注入路径。
 *
 * 命中返回原因，没命中返回空串。
 */
export function blockedScriptReason(script: string): string {
  const text = String(script ?? '')
  if (text.trim() === '') return ''
  const rules: Array<[RegExp, string]> = [
    [/\bfetch\s*\(/, '发网络请求（fetch）'],
    [/\bXMLHttpRequest\b/, '发网络请求（XMLHttpRequest）'],
    [/\bWebSocket\b/, '建立 WebSocket'],
    [/\bEventSource\b/, '建立 EventSource'],
    [/sendBeacon/i, '发 beacon'],
    [/\bimport\s*\(/, '动态 import'],
    [/importScripts/, 'importScripts'],
    [/document\s*\.\s*cookie/, '读写 cookie'],
    [/\b(?:localStorage|sessionStorage|indexedDB)\b/, '读写页面本地存储'],
    [/\bserviceWorker\b/i, '操作 service worker'],
    [/\bwindow\s*\.\s*open\s*\(/, '打开新窗口'],
    [/\blocation\s*\.\s*(?:href|assign|replace)\b/, '跳转页面'],
    [/\blocation\s*=\s*['"`]/, '跳转页面'],
    [/\bnew\s+Function\s*\(/, '动态构造函数'],
    [/\beval\s*\(/, '二次 eval'],
  ]
  for (const [pattern, reason] of rules) {
    if (pattern.test(text)) return reason
  }
  return ''
}

/** 闸门命中时的统一错误，顺带告诉模型该换哪个工具。 */
function blockedScriptError(reason: string): Record<string, unknown> {
  return {
    ok: false,
    error:
      `页面脚本被限制：${reason}。` +
      'browser_eval 只能用于读取和操作页面元素，不能发请求、存取凭证或跳转。' +
      '要发请求请用服务端工具；要点页面请用 browser_click / browser_type；要换页面请用 open_webpage。',
  }
}

/**
 * file:// 打开本机文件的闸门。
 *
 * open_webpage 原来对 file:// 不做任何检查，模型可以用
 * open_webpage('file:///C:/Users/x/.ssh/id_rsa') 再 browser_read 把内容读出来，
 * 正好绕过 desktop-path-policy.ts 里那份凭据目录黑名单。
 *
 * 这里按「用途」收，不按目录：这个工具是拿来预览本地网页的，
 * 只放行 .html/.htm/.pdf。要读别的文件走 desktop_read_file，
 * 那边有完整的路径策略和权限门禁。
 */
const FILE_URL_ALLOWED_EXT = /\.(?:html?|pdf)$/i
const FILE_URL_BLOCKED_SEGMENT =
  /\/(?:\.ssh|\.aws|\.gnupg|\.config|appdata|credentials|user data|windows|program files(?: \(x86\))?)\//i

function localFileUrlBlockedReason(url: string): string {
  if (!/^file:\/\//i.test(url)) return ''
  let pathname = ''
  try {
    pathname = decodeURIComponent(new URL(url).pathname)
  } catch {
    return '文件地址无法解析'
  }
  const normalized = pathname.replace(/\\/g, '/').toLowerCase().split('#')[0].split('?')[0]
  if (!FILE_URL_ALLOWED_EXT.test(normalized)) {
    return '只能打开本地网页和 PDF（.html/.htm/.pdf）；读其他文件请用 desktop_read_file'
  }
  if (FILE_URL_BLOCKED_SEGMENT.test(normalized)) {
    return '这是系统或凭据目录，浏览器不打开'
  }
  return ''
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
        '直接使用当前对话模型所属提供商的原生联网搜索。适用于最新信息、实时数据、新闻、价格、政策和事实核验。'
        + '天气、温度、穿衣、出行这类问题不用它，直接调 weather_now。'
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
        + '或需要核对原文时使用。本工具不会打开或操作浏览器。'
        + '返回 empty:true 表示这个站靠前端渲染或需要登录，后台抓不到正文；'
        + '此时不要声称页面已经打开，改用 open_webpage 真正加载页面，'
        + '或直接告诉用户需要登录。',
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
  {
    type: 'function',
    function: {
      name: 'weather_now',
      description:
        '查询某个城市的实时天气和未来三天预报。用户问天气、温度、下雨、穿衣、出行时用它，'
        + '不要用 web_search 或打开浏览器去天气网站读页面。'
        + 'city 传城市名：用户这一轮说了地名就用那个；'
        + '没说但对话或记忆里有居住地/常用城市，就用那个并在回复里点明「按你说的 X 查的」；'
        + '两样都没有时不要自己猜，不传 city 直接调用，工具会返回 need_city，'
        + '再问用户是哪个城市。不要为了凑参数编造经纬度。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '城市名，例如 郑州 / 杭州 / Shanghai。拿不到就留空。',
          },
        },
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
        '在受管理的后台页面里加载一个网页或本地文件，不自动展开侧边栏，之后的 browser_snapshot / '
        + 'browser_click / browser_type / browser_eval 都作用在这个页面上。'
        + '用户让你「去某站搜一下」「打开看看」「进去操作」「登录后帮我弄」这类需要动手的请求，'
        + '一律用它；只要有页面交互，后台抓正文的 web_fetch 替代不了它。'
        + '纯阅读（给了链接只要摘要、翻译、回答）才用 web_fetch；开放式关键词查询用 web_search。'
        + '参数 url 支持 http://、https:// 和本机文件路径。'
        + '读取和操作过程在后台完成；只有用户明确要求亲眼看操作过程时，才展开侧边浏览器。',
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
        '获取后台受管理页面当前画面的快照，并返回按钮、链接、输入框等可交互元素（含 index 索引）。'
        + '后台页面不会因为快照自动弹到用户面前；需要查看网页、视频画面或排版内容时调用本工具。'
        + '执行 browser_click / browser_type 前必须先调用本工具获取最新元素索引。',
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
        + '不传 url 则读取后台受管理页面的正文，并附上当前画面。'
        + '只想知道某个链接里写了什么时，用这个，不要用 open_webpage 先打开。',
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
        '在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。'
        + '用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或做 browser_click / browser_type 覆盖不到的小操作。'
        + '不能发网络请求、读写 cookie 或本地存储、跳转页面、动态加载脚本；需要这些说明方案用错了，换对应的浏览器工具或服务端工具。',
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
              '返回布尔值的 JS 表达式，例如 document.querySelector(".login-form")===null 或 !!document.querySelector(".user-avatar")。不能发请求、读 cookie 或本地存储。',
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
  /** 截取侧边栏 webview 当前可见区域，返回图片 data URL */
  capturePage?(): Promise<string>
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

/**
 * 读取侧边栏当前画面。
 *
 * DOM 正文读不到视频帧、图片和复杂排版，所以视觉快照必须直接截 webview，
 * 而不是截整个桌面。每次调用都重新捕获，确保给模型的是用户此刻看到的内容。
 */
async function captureBrowserPage(): Promise<
  | { ok: true; image: string }
  | { ok: false; error: string }
> {
  const cb = browserCallbacks
  if (!cb?.capturePage) {
    return { ok: false, error: '当前客户端不支持截取侧边栏画面' }
  }

  const lease = acquireBrowserAgentLease('截取当前页面')
  if (!lease.ok) return { ok: false, error: lease.error.message }

  try {
    const image = String((await cb.capturePage()) ?? '')
    if (!/^data:image\//i.test(image)) {
      return { ok: false, error: '侧边栏画面截图为空' }
    }
    if (!isBrowserAgentLeaseCurrent(lease.generation)) {
      return { ok: false, error: '浏览器控制权已变更，本次截图已取消。' }
    }
    return { ok: true, image }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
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
  const blockedBy = blockedScriptReason(script)
  if (blockedBy) {
    return blockedScriptError(blockedBy)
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
  const clientImages: string[] = []

  try {
    const args = parseArgs(call.arguments)
    /*
     * 脚本闸门放在最前面：browser_eval / browser_wait_for 在侧边栏和桌面浏览器
     * 两条通道里都会跑，只在其中一条的分支上拦等于没拦。
     */
    if (call.name === 'browser_eval' || call.name === 'browser_wait_for') {
      const blockedBy = blockedScriptReason(String(args.script ?? ''))
      if (blockedBy) {
        return {
          tool_call_id: call.tool_call_id,
          name: call.name,
          arguments: call.arguments || '{}',
          content: JSON.stringify(blockedScriptError(blockedBy)),
        }
      }
    }
    const externalApi =
      typeof window !== 'undefined'
        ? window.externalBrowser
        : undefined

    /*
     * 目标选择只看运行环境，不看用户措辞。
     *
     * 这里原本有一份「用户原话命中关键词才允许弹可见浏览器」的正则白名单，
     * 任何没命中的 open_webpage 都会被静默改成 web_fetch。结果是：
     * 用户展开了侧边栏、说了「你去搜」，工具却从没到过侧边栏——
     * 抓回来一段空正文还报 ok，模型只能解释成「页面打开了但是白的」。
     *
     * 该不该开浏览器、开哪一个，是模型读完用户那句话后的判断（服务端的
     * 能力预路由也会给出 capability_keys），本地不该再用字词列表覆盖它。
     * 这里只回答一件事：当前环境有哪条通道可用。
     */
    // 侧边栏开着就用侧边栏，没开才用桌面浏览器；客户端没有桌面通道时退回侧边栏。
    browserTarget = sidebarActive || !externalApi ? 'sidebar' : 'desktop'

    // browser_read 必须走无头抓取，不能落到 desktop 分支。
    // 之前它被 EXTERNAL_BROWSER_ACTIONS 抢走，结果要去读"桌面浏览器里的当前页"，
    // 而桌面浏览器没开 → 每次都失败（日志里 5 次 browser_read 全是这个错）。
    if (call.name === 'browser_read') {
      const url = typeof args.url === 'string' ? args.url.trim() : ''
      // 熔断只针对无头抓取。读侧边栏当前页是本地 DOM 操作，不该被它拦住。
      if (url && shouldStopTrying()) {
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
      /** 读取侧边栏当前页面正文；失败时给出可操作的说明。 */
      const readSidebarPage = async (): Promise<Record<string, unknown>> => {
        if (!browserCallbacks?.evalJs) {
          return {
            ok: false,
            error:
              '侧边栏浏览器还没有打开页面。先在右侧打开网页，或给我一个网址走后台抓取。',
          }
        }
        const raw = await evalInBrowser('读取当前页面', readScript(), {
          waitForIdle: true,
        })
        const page = parsePageReadResult(raw)
        if (page) {
          return {
            ok: true,
            source: 'sidebar',
            ...page,
            hint:
              '这是用户侧边栏里当前可见页面的正文（含登录态与前端渲染内容），可直接据此回答。',
          }
        }
        const failure =
          raw && typeof raw === 'object'
            ? (raw as { error?: unknown }).error
            : null
        const message =
          typeof failure === 'string'
            ? failure
            : failure &&
                typeof failure === 'object' &&
                typeof (failure as { message?: unknown }).message === 'string'
              ? String((failure as { message?: unknown }).message)
              : ''
        return {
          ok: false,
          error:
            message ||
            '侧边栏当前页面没有读到正文（可能是空白页、登录墙，或页面仍在加载）。',
          hint:
            '可以改用 browser_snapshot 查看可交互元素；若页面需要登录态才能显示，请保持它在侧边栏打开。',
        }
      }

      /** 两个 URL 是否指向同一个页面（忽略 hash、末尾斜杠与查询顺序）。 */
      const samePage = (a: string, b: string): boolean => {
        try {
          const left = new URL(a)
          const right = new URL(b)
          const normalize = (value: URL) =>
            `${value.origin}${value.pathname.replace(/\/+$/, '')}`
          if (normalize(left) !== normalize(right)) return false
          const leftQuery = [...left.searchParams.entries()].sort().join('&')
          const rightQuery = [...right.searchParams.entries()].sort().join('&')
          return leftQuery === rightQuery
        } catch {
          return a.trim() === b.trim()
        }
      }

      let content: Record<string, unknown>
      // browser_read 传地址时同样能落到本地文件，走和 open_webpage 一样的闸门。
      const urlFileBlocked = url ? localFileUrlBlockedReason(url) : ''
      if (!url) {
        content = await readSidebarPage()
      } else if (urlFileBlocked) {
        content = { ok: false, error: urlFileBlocked + '。' }
      } else {
        /*
         * 用户侧边栏正停在同一地址时优先读它：真实 DOM 带登录态和前端渲染，
         * 比无头抓取更接近用户眼前看到的页面。地址不一致才走无头。
         */
        const sidebarFirst =
          browserTarget === 'sidebar' && browserCallbacks?.evalJs
            ? await readSidebarPage()
            : null
        const sidebarFirstUrl =
          sidebarFirst?.ok === true && typeof sidebarFirst.url === 'string'
            ? sidebarFirst.url
            : ''
        if (
          sidebarFirst?.ok === true &&
          sidebarFirstUrl &&
          samePage(sidebarFirstUrl, url)
        ) {
          content = sidebarFirst
        } else {
          const headless = await readHeadless(url)
          const hasText =
            headless?.ok === true &&
            typeof headless.text === 'string' &&
            headless.text.trim() !== ''
          if (hasText) {
            content = headless as Record<string, unknown>
          } else {
            // 无头抓不到：只在侧边栏当前页确实是同一地址时才回退，避免读错页。
            const sidebar = await readSidebarPage()
            const sidebarUrl =
              sidebar.ok === true && typeof sidebar.url === 'string'
                ? sidebar.url
                : ''
            if (sidebar.ok === true && sidebarUrl && samePage(sidebarUrl, url)) {
              content = sidebar
            } else if (headless && typeof headless === 'object') {
              content = {
                ...headless,
                hint:
                  '后台抓取拿不到正文，常见于前端渲染或需要登录的站点。如果该页面已在侧边栏打开，可以省略 url 让我直接读侧边栏。',
              }
            } else {
              content = {
                ok: false,
                error: '网页抓取没有返回内容（本地隐藏窗口与服务端都没成功）',
              }
            }
          }
        }
      }
      // 只有无头抓取参与连续失败计数；侧边栏读取结果不污染它。
      if (url) noteWebResult(Boolean((content as { ok?: boolean })?.ok))
      if (content.ok === true && content.source === 'sidebar') {
        const visual = await captureBrowserPage()
        if (visual.ok) clientImages.push(visual.image)
        content = {
          ...content,
          visual: visual.ok
            ? {
                included: true,
                timing: 'current_viewport',
                note: '截图是本次读取时的侧边栏可见区域，已作为图片输入附在本轮工具结果中。',
              }
            : { included: false, error: visual.error },
        }
      }
      return {
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments || '{}',
        content: JSON.stringify(content),
        ...(clientImages.length ? { clientImages } : {}),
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
        const fileBlockedBy = localFileUrlBlockedReason(url)
        if (fileBlockedBy) {
          result = { ok: false, error: fileBlockedBy + '。' }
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

      case 'browser_snapshot': {
        const snapshot = await evalInBrowser('分析页面元素', collectInteractiveScript(), {
          waitForIdle: true,
        })
        const visual = await captureBrowserPage()
        if (visual.ok) clientImages.push(visual.image)
        result =
          snapshot && typeof snapshot === 'object'
            ? {
                ...(snapshot as Record<string, unknown>),
                visual: visual.ok
                  ? {
                      included: true,
                      timing: 'current_viewport',
                      note: '截图是本次调用时的侧边栏可见区域，已作为图片输入附在本轮工具结果中。',
                    }
                  : { included: false, error: visual.error },
              }
            : snapshot
        break
      }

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
        const blockedBy = blockedScriptReason(script)
        if (blockedBy) {
          result = blockedScriptError(blockedBy)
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
    ...(clientImages.length ? { clientImages } : {}),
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
      return '截取页面画面并分析元素'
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
