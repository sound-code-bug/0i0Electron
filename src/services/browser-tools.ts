import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  acquireBrowserAgentLease,
  finishBrowserAgentLease,
  isBrowserAgentLeaseCurrent,
  type BrowserControlError,
} from './browser-control'

/**
 * 侧边栏浏览器工具集（Function Calling）。
 *
 * 通过聊天让 AI 打开/操作网页：
 * - open_webpage        在对话页右侧的侧边栏浏览器中打开 URL（所有浏览器操作的前置）
 * - browser_search      用关键词在侧边栏浏览器中打开搜索结果（用户只给关键词时使用）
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
const MAX_SNIPPET_LEN = 80
/** 单次快照最大元素数，避免每个隐藏节点都进入模型上下文 */
const MAX_SNAPSHOT_ITEMS = 160

/** ---------- 注入脚本构造 ---------- */

function collectInteractiveScript(): string {
  return `(() => {
  const seen = new Set()
  const items = []
  Array.from(document.querySelectorAll('${INTERACTIVE_SELECTOR}')).forEach((el, i) => {
    if (items.length >= ${MAX_SNAPSHOT_ITEMS}) return
    if (seen.has(el)) return
    seen.add(el)
    const style = window.getComputedStyle(el)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number(style.opacity) === 0 ||
      el.getClientRects().length === 0
    ) return
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '')
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${MAX_SNIPPET_LEN})
    const tag = el.tagName.toLowerCase()
    const info = { index: i, tag, text, visible: true }
    if (tag === 'a' && el.href) info.href = el.href
    if (el.type) info.type = el.type
    if (el.placeholder) info.placeholder = el.placeholder
    items.push(info)
  })
  return JSON.stringify({ ok: true, data: { url: location.href, title: document.title, items } })
})()`
}

function resolveElementScript(target: { index?: number; selector?: string }): string {
  if (target.selector) {
    return `document.querySelector(${JSON.stringify(target.selector)})`
  }
  const index = typeof target.index === 'number' ? target.index : 0
  return `Array.from(document.querySelectorAll('${INTERACTIVE_SELECTOR}'))[${index}]`
}

function clickScript(target: { index?: number; selector?: string }): string {
  return `(() => {
  const el = ${resolveElementScript(target)}
  if (!el) return JSON.stringify({ ok: false, error: '未找到目标元素，请先用 browser_snapshot 获取有效索引' })
  el.scrollIntoView({ block: 'center' })
  el.focus()
  el.click()
  const text = (el.innerText || el.value || el.getAttribute('aria-label') || '')
    .toString().replace(/\\s+/g, ' ').trim().slice(0, ${MAX_SNIPPET_LEN})
  return JSON.stringify({ ok: true, data: { tag: el.tagName.toLowerCase(), text } })
})()`
}

function typeScript(target: { index?: number; selector?: string }, text: string): string {
  return `(() => {
  const el = ${resolveElementScript(target)}
  if (!el) return JSON.stringify({ ok: false, error: '未找到目标元素，请先用 browser_snapshot 获取有效索引' })
  el.focus()
  const proto = (el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement).prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set
  if (setter) setter.call(el, ${JSON.stringify(text)})
  else el.value = ${JSON.stringify(text)}
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return JSON.stringify({ ok: true, data: { tag: el.tagName.toLowerCase() } })
})()`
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

export const BROWSER_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_webpage',
      description:
        '在侧边栏浏览器中打开一个明确的网页地址或本地文件（必须最先调用！所有浏览器操作的前置步骤）。用户明确给出网页地址、站名或本地文件路径时使用。只有关键词、要求搜索或“找一个教程/资料/视频”时，不要猜 URL，改用 browser_search。必须实际调用工具，不能只用文字声称已打开。参数 url 可以是 http://、https:// 开头的网页地址，也可以是本机文件：传 file:///C:/Users/xxx/Desktop/index.html 或直接传 Windows 路径 C:\\Users\\xxx\\Desktop\\index.html（自动转 file://）。打开后可用 browser_snapshot → browser_click/browser_type → browser_read 等工具链操作页面。',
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
        '在侧边栏浏览器中用关键词搜索。用户只给出要找的内容、教程、资料或视频，没有提供具体网址时，必须调用此工具，不能编造 URL，也不能只回复搜索结果。执行后继续用 browser_snapshot / browser_read 阅读真实搜索结果，再从结果中选择页面打开。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '要搜索的关键词，例如“AI 短剧 教程”',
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
        '读取当前浏览器页面的内容：标题、URL、meta 描述与正文文本（截断）。用于了解页面里有什么，例如搜索结果、文章内容、表单字段。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_click',
      description:
        '点击页面中的元素。index 参数来自 browser_snapshot 返回的元素索引（推荐）；也可用 selector 指定 CSS 选择器（与 index 二选一，优先 index）。',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'number', description: 'browser_snapshot 返回的元素索引' },
          selector: { type: 'string', description: 'CSS 选择器，例如 "#search-btn" 或 ".nav a"' },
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
        '在输入框/文本域中输入文本（兼容 React/Vue 受控组件）。index 参数来自 browser_snapshot 返回的元素索引（推荐）；也可用 selector 指定 CSS 选择器。',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'number', description: 'browser_snapshot 返回的元素索引' },
          selector: { type: 'string', description: 'CSS 选择器（与 index 二选一，优先 index）' },
          text: { type: 'string', description: '要输入的文本内容' },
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

/** ---------- 回调注册（聊天面板挂载时注入） ---------- */

export interface BrowserCallbacks {
  /** 在侧边栏浏览器中导航到指定 URL */
  sidebar(url: string): void
  /** 在侧边栏 webview 中执行 JS，返回 JSON-safe 结果 */
  evalJs(script: string): Promise<unknown>
  /** 在独立弹出窗口中打开（可选，无则 open_webpage 仅走侧边栏） */
  popup?(url: string): Promise<unknown>
}

let browserCallbacks: BrowserCallbacks | null = null

/** 侧边栏浏览器是否可用（Electron + 聊天面板已注入回调） */
export function isBrowserAvailable(): boolean {
  return (
    browserCallbacks !== null ||
    (typeof window !== 'undefined' && !!window.browserView)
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
    message: '用户已接管浏览器，本次操作已取消。',
  })
}

async function evalInBrowser(label: string, script: string): Promise<unknown> {
  const cb = browserCallbacks
  if (!cb) {
    return { ok: false, error: '侧边栏浏览器尚未就绪' }
  }

  const lease = acquireBrowserAgentLease(label)
  if (!lease.ok) return controlError(lease.error)

  try {
    const raw = await cb.evalJs(script)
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

/**
 * 执行单个浏览器工具并构造回传结构（失败不抛错，交由模型判断下一步）。
 */
export async function executeBrowserTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  let result: unknown

  try {
    const args = parseArgs(call.arguments)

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
          browserCallbacks.sidebar(url)
          result = {
            ok: true,
            data: { mode: 'sidebar', url, message: '已在侧边栏浏览器中打开：' + url },
          }
        } finally {
          finishBrowserAgentLease(lease.generation, '已打开网页')
        }
        break
      }

      case 'browser_search': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (!query) {
          result = { ok: false, error: '缺少搜索关键词 query' }
          break
        }
        if (!isBrowserAvailable() || !browserCallbacks?.sidebar) {
          result = { ok: false, error: '当前页面不支持侧边栏浏览器，无法搜索网页' }
          break
        }
        const url = buildSearchUrl(query)
        const lease = acquireBrowserAgentLease('搜索网页')
        if (!lease.ok) {
          result = controlError(lease.error)
          break
        }
        try {
          browserCallbacks.sidebar(url)
          result = {
            ok: true,
            data: {
              mode: 'sidebar',
              query,
              url,
              message: `已在侧边栏浏览器中搜索：${query}`,
            },
          }
        } finally {
          finishBrowserAgentLease(lease.generation, '已打开搜索结果')
        }
        break
      }

      case 'browser_snapshot':
        result = await evalInBrowser('分析页面元素', collectInteractiveScript())
        break

      case 'browser_read':
        result = await evalInBrowser('阅读页面内容', readScript())
        break

      case 'browser_click': {
        const target = {
          index: typeof args.index === 'number' ? args.index : undefined,
          selector: typeof args.selector === 'string' ? args.selector : undefined,
        }
        result = await evalInBrowser('点击页面元素', clickScript(target))
        break
      }

      case 'browser_type': {
        const text = typeof args.text === 'string' ? args.text : ''
        if (!text) {
          result = { ok: false, error: '缺少 text 参数' }
          break
        }
        const target = {
          index: typeof args.index === 'number' ? args.index : undefined,
          selector: typeof args.selector === 'string' ? args.selector : undefined,
        }
        result = await evalInBrowser('输入页面文本', typeScript(target, text))
        break
      }

      case 'browser_eval': {
        const script = typeof args.script === 'string' ? args.script : ''
        if (!script) {
          result = { ok: false, error: '缺少 script 参数' }
          break
        }
        result = await evalInBrowser('执行页面脚本', evalScript(script))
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

/** 工具执行中展示给用户的中文说明 */
export function describeBrowserTool(name: string, rawArgs: string): string {
  const args = parseArgs(rawArgs)
  switch (name) {
    case 'open_webpage':
      return '打开网页：' + String(args.url ?? '')
    case 'browser_search':
      return '搜索网页：' + String(args.query ?? '')
    case 'browser_snapshot':
      return '分析页面元素'
    case 'browser_read':
      return '阅读页面内容'
    case 'browser_click':
      return '点击元素：' + String(args.selector ?? args.index ?? '')
    case 'browser_type':
      return '输入文本'
    case 'browser_eval':
      return '执行脚本'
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
