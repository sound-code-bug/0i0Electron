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
])

/** 页面标识 → 路由路径。只暴露用户真正会提到的页面。 */
const PAGE_ROUTES: Record<string, string> = {
  home: '/',
  dialogue: '/dialogue',
  characters: '/characters',
  memory: '/memory',
  scenes: '/scenes',
  images: '/imageGeneration',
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

export async function executeClientUiTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const active = bridge
  if (!active) {
    return result(call, {
      ok: false,
      error: '当前界面不支持界面操作（请先打开对话页）',
    })
  }

  const args = parseArgs(call.arguments)

  try {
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
