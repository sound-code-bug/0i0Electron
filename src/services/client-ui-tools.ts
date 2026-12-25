import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 客户端界面交互工具。
 *
 * 和 browser_* 的区别：browser_* 操作的是网页内部，这一组操作的是「0i0 自己的界面」——
 * 展开/收起侧边浏览器、切换侧栏面板、跳转页面、换主题、滚动消息、高亮控件。
 *
 * 模型能不能真正“把界面摆到用户眼前”全靠这组工具：
 * 以前 open_webpage 只会在后台挂载 webview，用户看不到任何变化。
 *
 * 执行通道：渲染层在对话页挂载时通过 registerClientUiBridge 注入回调。
 * 没有注册（例如后台任务、微信入口）就不下发这组 schema，避免模型调用必失败的假工具。
 */

export const CLIENT_UI_TOOL_NAMES = new Set([
  'client_open_browser',
  'client_close_browser',
  'client_switch_panel',
  'client_navigate',
  'client_set_theme',
  'client_scroll_messages',
  'client_highlight',
  'client_copy_text',
  'client_dom_snapshot',
  'client_dom_act',
])

/** 页面标识 → 路由路径。只暴露用户真正会提到的页面。 */
const PAGE_ROUTES: Record<string, string> = {
  home: '/',
  dialogue: '/dialogue',
  characters: '/characters',
  memory: '/memory',
  scenes: '/scenes',
  images: '/imageGeneration',
  videos: '/imageGeneration?mode=video',
  extensions: '/extensions',
  scheduled_tasks: '/scheduled-tasks',
  notifications: '/notifications',
  personal: '/personal',
  computer_use: '/computer-use',
  system_plugins: '/system-plugins',
}

export type ClientUiPanel = 'conversations' | 'identity'

export interface ClientUiBridge {
  /** 展开侧边浏览器；带 url 时同时导航。返回最终地址与标题 */
  openBrowser(input: { url?: string }): Promise<{ url?: string; title?: string }>
  closeBrowser(): Promise<void> | void
  /** 展开 / 收起左侧会话列表或右侧角色面板 */
  switchPanel(panel: ClientUiPanel, open: boolean): Promise<void> | void
  navigate(page: string, options?: { conversationId?: string }): Promise<void> | void
  setTheme(mode: 'light' | 'dark' | 'system'): Promise<void> | void
  scrollMessages(target: 'top' | 'bottom'): Promise<void> | void
  /** 高亮界面元素并给出提示，返回是否找到了目标 */
  highlight(input: {
    text?: string
    selector?: string
    message?: string
    durationMs?: number
  }): Promise<boolean> | boolean
  /** 写入系统剪贴板，返回是否成功 */
  copyText(text: string): Promise<boolean> | boolean
}

let bridge: ClientUiBridge | null = null

export function registerClientUiBridge(next: ClientUiBridge | null): void {
  bridge = next
}

export function hasClientUiBridge(): boolean {
  return bridge !== null
}

export const CLIENT_UI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'client_open_browser',
      description:
        '把侧边浏览器真正展开到用户眼前（可选同时打开网址）。当用户说“打开侧边栏/浏览器”“让我看看这个页面”，或你打开网页后需要用户看着你操作时使用。只操作网页内部用 browser_*；要让用户看见界面变化用本工具。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description:
              '可选。要打开的网址（http/https）或本机文件路径；不填则展开当前页面或空白页。',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_close_browser',
      description:
        '收起侧边浏览器，把空间还给对话区。用户说“关掉浏览器/收起来/不看了”时使用。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_switch_panel',
      description:
        '展开或收起对话页的两块侧栏：conversations 是会话列表，identity 是右侧角色/成员面板。用户说“打开会话列表”“把角色面板收起来”时使用。',
      parameters: {
        type: 'object',
        properties: {
          panel: {
            type: 'string',
            enum: ['conversations', 'identity'],
            description: 'conversations=左侧会话列表；identity=右侧角色/成员面板',
          },
          open: {
            type: 'boolean',
            description: 'true 展开，false 收起',
          },
        },
        required: ['panel', 'open'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_navigate',
      description:
        '在客户端内切换页面（对话、记忆、场景、角色、定时任务等）。用户说“带我去看看记忆/打开场景页/回到对话”时使用，不要用文字描述代替实际跳转。',
      parameters: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            enum: Object.keys(PAGE_ROUTES),
            description:
              'home=首页，dialogue=对话，characters=角色，memory=记忆，scenes=场景，images=图像生成，extensions=扩展，scheduled_tasks=定时任务，notifications=通知，personal=个人中心，computer_use=电脑操作，system_plugins=系统插件',
          },
          conversation_id: {
            type: 'string',
            description: '可选。跳转到对话页时指定会话 uuid，不填则停在当前会话。',
          },
        },
        required: ['page'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_set_theme',
      description:
        '切换客户端主题：light=明亮，dark=黑暗，system=跟随系统。用户说“换个深色/亮一点/跟随系统”时使用。',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['light', 'dark', 'system'],
            description: '主题模式',
          },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_scroll_messages',
      description:
        '滚动当前对话的消息区。用户说“往上翻看看前面”“拉到底部”“回到最新消息”时使用。',
      parameters: {
        type: 'object',
        properties: {
          target: {
            type: 'string',
            enum: ['top', 'bottom'],
            description: 'top=最上面（最早的消息），bottom=最下面（最新消息）',
          },
        },
        required: ['target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_highlight',
      description:
        '在界面上高亮一个控件并附一句提示，帮用户找到位置（例如“就是这个按钮”）。按可见文字或 CSS 选择器定位，找不到会返回 ok:false，此时改用文字描述。',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: '目标控件上显示的文字（优先匹配完整文字，其次包含匹配）',
          },
          selector: {
            type: 'string',
            description: '可选。CSS 选择器，text 找不到时作为兜底',
          },
          message: {
            type: 'string',
            description: '可选。高亮旁显示的提示语，一句话即可',
          },
          duration_ms: {
            type: 'number',
            description: '可选。高亮持续毫秒数，默认 4000，范围 1000-15000',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_copy_text',
      description:
        '把文本写入系统剪贴板。用户说“复制一下”“帮我拷下来”“方便我粘贴”时使用，不要只把内容再输出一遍。',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: '要复制的完整文本，不要截断或省略',
          },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_dom_snapshot',
      description:
        '读取当前客户端页面结构：标题、地址、可见文本、按钮、链接、输入框、下拉框和可操作元素，并返回可直接用于后续操作的选择器。复杂客户端操作前先用它观察真实界面。',
      parameters: {
        type: 'object',
        properties: {
          scope_selector: {
            type: 'string',
            description: '可选。只读取某个 CSS 选择器范围内的元素',
          },
          max_elements: {
            type: 'number',
            description: '最多返回多少个交互元素，默认 180，范围 20-500',
          },
          include_text: {
            type: 'boolean',
            description: '是否附带页面可见文本，默认 true',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'client_dom_act',
      description:
        '操作当前客户端的任意可见元素：点击、聚焦、填写、下拉选择、勾选、悬停、按键、滚动或按坐标点击。优先传 selector；不知道选择器时先用 client_dom_snapshot，或传 text 按可见文字定位。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'click',
              'focus',
              'fill',
              'select',
              'check',
              'uncheck',
              'hover',
              'press_key',
              'scroll',
              'click_at',
            ],
            description: '要执行的操作',
          },
          selector: {
            type: 'string',
            description: '目标元素 CSS 选择器',
          },
          text: {
            type: 'string',
            description: '按元素可见文字定位，找不到 selector 时使用',
          },
          value: {
            type: 'string',
            description: 'fill 或 select 操作的值',
          },
          key: {
            type: 'string',
            description: 'press_key 使用的键，例如 Enter、Escape、ArrowDown',
          },
          x: {
            type: 'number',
            description: 'click_at 的页面横坐标',
          },
          y: {
            type: 'number',
            description: 'click_at 的页面纵坐标',
          },
          scroll_x: {
            type: 'number',
            description: 'scroll 的横向偏移，正数向右',
          },
          scroll_y: {
            type: 'number',
            description: 'scroll 的纵向偏移，正数向下',
          },
        },
        required: ['action'],
      },
    },
  },
]

/** 没有渲染层回调时不下发，避免出现调用必然失败的工具 */
export function getClientUiToolDefs(): unknown[] {
  return bridge ? (CLIENT_UI_TOOLS as unknown[]) : []
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function result(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: unknown,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  }
}

const DOM_INTERACTIVE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'textarea',
  'select',
  'summary',
  '[role="button"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[contenteditable="true"]',
].join(',')

function isVisibleElement(element: Element): boolean {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  const style = window.getComputedStyle(element)
  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity || '1') > 0
  )
}

function escapeSelector(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&')
}

function clientElementSelector(element: Element): string {
  if (element.id) return `#${escapeSelector(element.id)}`
  const dataTestId = element.getAttribute('data-testid')
  if (dataTestId) {
    return `[data-testid="${dataTestId.replace(/["\\]/g, '\\$&')}"]`
  }
  const parts: string[] = []
  let current: Element | null = element
  while (current && current !== document.body) {
    let part = current.tagName.toLowerCase()
    const parent = current.parentElement
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        (sibling) => sibling.tagName === current?.tagName,
      )
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(current) + 1})`
      }
    }
    parts.unshift(part)
    current = current.parentElement
  }
  return parts.join(' > ')
}

function describeClientElement(element: Element) {
  const html = element as HTMLElement
  const input = element as HTMLInputElement
  return {
    selector: clientElementSelector(element),
    tag: element.tagName.toLowerCase(),
    role: element.getAttribute('role') || undefined,
    text: (html.innerText || element.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300),
    label:
      element.getAttribute('aria-label') ||
      element.getAttribute('title') ||
      element.getAttribute('placeholder') ||
      undefined,
    type: element.getAttribute('type') || undefined,
    placeholder: element.getAttribute('placeholder') || undefined,
    value:
      'value' in input && typeof input.value === 'string'
        ? input.value.slice(0, 500)
        : undefined,
    checked: 'checked' in input ? Boolean(input.checked) : undefined,
    disabled:
      element.hasAttribute('disabled') ||
      element.getAttribute('aria-disabled') === 'true',
  }
}

function findClientElement(input: {
  selector?: string
  text?: string
}): HTMLElement | null {
  if (input.selector) {
    try {
      return document.querySelector<HTMLElement>(input.selector)
    } catch {
      // Invalid selectors fall back to visible text matching.
    }
  }
  if (!input.text) return null
  const wanted = input.text.trim()
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(DOM_INTERACTIVE_SELECTOR),
  ).filter(isVisibleElement)
  const label = (element: HTMLElement) =>
    (
      element.getAttribute('aria-label') ||
      element.innerText ||
      element.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
  return (
    nodes.find((element) => label(element) === wanted) ??
    nodes.find((element) => label(element).includes(wanted)) ??
    null
  )
}

function setClientElementValue(element: HTMLElement, value: string): boolean {
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    setter?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  if (element.isContentEditable) {
    element.textContent = value
    element.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }),
    )
    return true
  }
  return false
}

export async function executeClientUiTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const active = bridge
  const directDomTool =
    call.name === 'client_dom_snapshot' || call.name === 'client_dom_act'
  if (!active && !directDomTool) {
    return result(call, {
      ok: false,
      error: '当前界面不支持界面操作（请先打开对话页）',
    })
  }

  const args = parseArgs(call.arguments)

  try {
    if (call.name === 'client_dom_snapshot') {
      const scopeSelector = String(args.scope_selector ?? '').trim()
      let scope: Element | null = document.body
      if (scopeSelector) {
        try {
          scope = document.querySelector(scopeSelector)
        } catch {
          scope = null
        }
      }
      if (!scope) {
        return result(call, { ok: false, error: '找不到指定的页面范围' })
      }
      const maxElements = Math.min(
        500,
        Math.max(20, Number(args.max_elements) || 180),
      )
      const elements = Array.from(
        scope.querySelectorAll(DOM_INTERACTIVE_SELECTOR),
      )
        .filter(isVisibleElement)
        // 审批/选择卡片留给用户，不要列进快照让模型去点。
        .filter((element) => !element.closest('[data-interaction-card]'))
        .slice(0, maxElements)
        .map(describeClientElement)
      const includeText = args.include_text !== false
      const visibleText =
        includeText && scope instanceof HTMLElement
          ? scope.innerText.replace(/\s+/g, ' ').trim().slice(0, 16000)
          : undefined
      return result(call, {
        ok: true,
        title: document.title,
        url: window.location.href,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        activeElement:
          document.activeElement instanceof Element
            ? describeClientElement(document.activeElement)
            : null,
        elements,
        text: visibleText,
      })
    }

    if (call.name === 'client_dom_act') {
      const action = String(args.action ?? '').trim()
      const selector = String(args.selector ?? '').trim()
      const text = String(args.text ?? '').trim()
      let target: HTMLElement | null = null
      if (action === 'click_at') {
        const x = Number(args.x)
        const y = Number(args.y)
        const hit = Number.isFinite(x) && Number.isFinite(y)
          ? document.elementFromPoint(x, y)
          : null
        target = hit instanceof HTMLElement ? hit : null
      } else if (action === 'scroll' && !selector && !text) {
        const scrollX = Number(args.scroll_x) || 0
        const scrollY = Number(args.scroll_y) || 0
        window.scrollBy({ left: scrollX, top: scrollY, behavior: 'smooth' })
      } else {
        target = findClientElement({ selector, text })
      }

      if (
        !target &&
        !(action === 'scroll' && !selector && !text)
      ) {
        return result(call, {
          ok: false,
          error: '没有找到目标元素，请先调用 client_dom_snapshot',
        })
      }

      /*
       * 审批卡和选项卡只能用户本人点。
       *
       * 同轮点不到：执行器正阻塞在 createInteraction 上等用户回答，模型发不出
       * 第二个工具调用。但跨轮残留的卡片、或者模型先把话说完再回头点，就不归
       * 时序管了。卡片带 data-interaction-card，这里按祖先节点硬拒。
       */
      if (target && target.closest('[data-interaction-card]')) {
        return result(call, {
          ok: false,
          error: '审批卡片和选项卡片只能由用户本人点击，工具不能替你确认。',
        })
      }

      if (target && action === 'click') {
        target.click()
      } else if (target && action === 'click_at') {
        target.click()
      } else if (target && action === 'focus') {
        target.focus()
      } else if (target && action === 'fill') {
        if (!setClientElementValue(target, String(args.value ?? ''))) {
          return result(call, { ok: false, error: '目标元素不可填写' })
        }
      } else if (target && action === 'select') {
        if (!(target instanceof HTMLSelectElement)) {
          return result(call, { ok: false, error: '目标元素不是下拉框' })
        }
        target.value = String(args.value ?? '')
        target.dispatchEvent(new Event('input', { bubbles: true }))
        target.dispatchEvent(new Event('change', { bubbles: true }))
      } else if (target && (action === 'check' || action === 'uncheck')) {
        const input = target as HTMLInputElement
        if (typeof input.checked === 'boolean') {
          input.checked = action === 'check'
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
        } else {
          target.click()
        }
      } else if (target && action === 'hover') {
        for (const type of ['pointerover', 'mouseover', 'mousemove']) {
          target.dispatchEvent(new MouseEvent(type, { bubbles: true }))
        }
      } else if (target && action === 'press_key') {
        target.focus()
        const key = String(args.key ?? 'Enter')
        for (const type of ['keydown', 'keypress', 'keyup']) {
          target.dispatchEvent(
            new KeyboardEvent(type, { key, bubbles: true, cancelable: true }),
          )
        }
        if (key === 'Enter' && target instanceof HTMLInputElement) {
          target.form?.requestSubmit()
        }
      } else if (target && action === 'scroll') {
        target.scrollBy({
          left: Number(args.scroll_x) || 0,
          top: Number(args.scroll_y) || 0,
          behavior: 'smooth',
        })
      } else {
        return result(call, { ok: false, error: `不支持的 DOM 操作：${action}` })
      }

      await new Promise((resolve) => window.setTimeout(resolve, 120))
      return result(call, {
        ok: true,
        action,
        element: target ? describeClientElement(target) : null,
        title: document.title,
        url: window.location.href,
      })
    }

    if (!active) {
      return result(call, {
        ok: false,
        error: '当前界面不支持该操作',
      })
    }

    if (call.name === 'client_open_browser') {
      const url = String(args.url ?? '').trim()
      const info = await active.openBrowser(url ? { url } : {})
      return result(call, { ok: true, ...info, visible: true })
    }

    if (call.name === 'client_close_browser') {
      await active.closeBrowser()
      return result(call, { ok: true })
    }

    if (call.name === 'client_switch_panel') {
      const panel = String(args.panel ?? '').trim()
      if (panel !== 'conversations' && panel !== 'identity') {
        return result(call, { ok: false, error: 'panel 只能是 conversations 或 identity' })
      }
      const open = args.open !== false
      await active.switchPanel(panel, open)
      return result(call, { ok: true, panel, open })
    }

    if (call.name === 'client_navigate') {
      const page = String(args.page ?? '').trim()
      const path = PAGE_ROUTES[page]
      if (!path) {
        return result(call, {
          ok: false,
          error: `未知页面：${page}，可用值：${Object.keys(PAGE_ROUTES).join(', ')}`,
        })
      }
      const conversationId = String(args.conversation_id ?? '').trim()
      await active.navigate(path, conversationId ? { conversationId } : undefined)
      return result(call, { ok: true, page, path })
    }

    if (call.name === 'client_set_theme') {
      const mode = String(args.mode ?? '').trim()
      if (mode !== 'light' && mode !== 'dark' && mode !== 'system') {
        return result(call, { ok: false, error: 'mode 只能是 light、dark 或 system' })
      }
      await active.setTheme(mode)
      return result(call, { ok: true, mode })
    }

    if (call.name === 'client_scroll_messages') {
      const target = String(args.target ?? '').trim()
      if (target !== 'top' && target !== 'bottom') {
        return result(call, { ok: false, error: 'target 只能是 top 或 bottom' })
      }
      await active.scrollMessages(target)
      return result(call, { ok: true, target })
    }

    if (call.name === 'client_highlight') {
      const text = String(args.text ?? '').trim()
      const selector = String(args.selector ?? '').trim()
      if (!text && !selector) {
        return result(call, { ok: false, error: 'text 和 selector 至少要给一个' })
      }
      const rawDuration = Number(args.duration_ms)
      const durationMs = Number.isFinite(rawDuration)
        ? Math.min(15000, Math.max(1000, Math.trunc(rawDuration)))
        : 4000
      const found = await active.highlight({
        text: text || undefined,
        selector: selector || undefined,
        message: String(args.message ?? '').trim() || undefined,
        durationMs,
      })
      return found
        ? result(call, { ok: true })
        : result(call, {
            ok: false,
            error: '界面上没找到对应控件，改用文字描述位置',
          })
    }

    if (call.name === 'client_copy_text') {
      const text = String(args.text ?? '')
      if (!text) return result(call, { ok: false, error: 'text 不能为空' })
      const copied = await active.copyText(text)
      return copied
        ? result(call, { ok: true, length: text.length })
        : result(call, { ok: false, error: '剪贴板写入被系统拒绝' })
    }

    return result(call, { ok: false, error: `未实现的界面工具：${call.name}` })
  } catch (error) {
    return result(call, {
      ok: false,
      error: error instanceof Error ? error.message : '界面操作失败',
    })
  }
}
