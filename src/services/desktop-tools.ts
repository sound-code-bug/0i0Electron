import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 桌面工具：随聊天请求下发给模型（Function Calling）。
 * 模型调用后由 Electron 主进程执行（desktop:tool IPC），前端再回传结果继续对话。
 */

/** 桌面工具定义（OpenAI Function Calling 兼容结构） */
export const DESKTOP_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'desktop_control',
      description:
        '操作本机桌面 GUI：截图、OCR 识别屏幕文字、列窗口/找窗口/激活/最小化/关闭窗口、读取控件树、鼠标移动/点击/拖拽/滚动、键盘输入、按键、剪贴板读写、启动程序，以及通过微信桌面界面搜索会话并发送消息。用户要求操作微信/QQ/其他桌面软件时使用。click 的坐标使用最近一次 screenshot 中的像素坐标。每一步操作后应重新截图确认结果；不要凭工具返回成功就宣称完成。wechat_send 会自动搜索指定群/联系人、输入并发送消息，并检查输入框是否清空；只有返回 ok=true 且 data.verified=true 才能告诉用户已经发送。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'screenshot',
              'ocr',
              'list_windows',
              'find_window',
              'focus_window',
              'window_bounds',
              'window_action',
              'ui_tree',
              'click',
              'move',
              'drag',
              'scroll',
              'type',
              'key',
              'clipboard_read',
              'clipboard_write',
              'launch_app',
              'wechat_send',
            ],
            description: '要执行的动作',
          },
          x: { type: 'number', description: 'click/move/scroll 的横坐标' },
          y: { type: 'number', description: 'click/move/scroll 的纵坐标' },
          button: {
            type: 'string',
            enum: ['left', 'right', 'middle'],
            description: '鼠标按键，默认 left',
          },
          double: { type: 'boolean', description: '是否双击' },
          delta: {
            type: 'number',
            description: 'scroll 的滚动格数，正数向下、负数向上',
          },
          from_x: { type: 'number', description: 'drag 起点横坐标' },
          from_y: { type: 'number', description: 'drag 起点纵坐标' },
          to_x: { type: 'number', description: 'drag 终点横坐标' },
          to_y: { type: 'number', description: 'drag 终点纵坐标' },
          operation: {
            type: 'string',
            enum: ['minimize', 'maximize', 'restore', 'close'],
            description: 'window_action 的窗口操作',
          },
          app_path: {
            type: 'string',
            description: 'launch_app 要启动的程序路径或可执行文件名',
          },
          args: { type: 'string', description: 'launch_app 的启动参数' },
          text: { type: 'string', description: 'type 要输入的文本' },
          keys: {
            type: 'string',
            description:
              'key 的按键序列，SendKeys 语法，如 {ENTER}、^a、{TAB}',
          },
          title: { type: 'string', description: 'find_window / focus_window 的窗口标题片段' },
          process: { type: 'string', description: 'find_window 的进程名片段，如 Weixin' },
          pid: {
            type: 'number',
            description:
              '目标窗口进程 ID；screenshot 使用它截取窗口所在显示器，focus_window 使用它激活窗口',
          },
          chat: {
            type: 'string',
            description:
              'wechat_send 的目标群聊或联系人名称；留空则发送到微信当前打开的会话',
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wechat_send',
      description:
        '专用微信桌面发送工具。一次性完成搜索联系人、点击搜索结果打开会话、输入文字并发送，然后检查微信输入框是否清空。用户明确要求通过微信给某个人或群发送消息时必须直接调用本工具，不要先调用 desktop_control 的 find_window、focus_window 或 screenshot；只有返回 ok=true 且 data.verified=true 才算发送成功。',
      parameters: {
        type: 'object',
        properties: {
          chat: {
            type: 'string',
            description: '微信联系人姓名或群聊名称',
          },
          text: {
            type: 'string',
            description: '要发送的文字消息',
          },
        },
        required: ['chat', 'text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_list_roots',
      description:
        '列出本机可用的盘符。除 Windows ACL 之外不再限制路径：本地磁盘、映射盘、UNC 网络路径都可访问，需要管理员的目录由 run_as_admin 处理。用户没有给出具体路径、需要先确认数据位置时使用。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_active_file',
      description:
        '读取用户最近在 0i0 里打开、读取、解析或写入的文件路径。用户说“改打开的文件”“改这个文件”“刚才那个文件”但没给路径时先调用本工具；返回 null 表示 0i0 没有记录到，此时必须询问路径，不要猜。注意：只能看到通过 0i0 操作过的文件，无法可靠获知用户在 Word、VS Code 等外部编辑器里当前打开的文件。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_search_files',
      description:
        '按文件名或扩展名搜索用户电脑中的文件。未指定 path 时会搜索当前用户主目录和其他本地磁盘；默认跳过 Windows、Program Files 等系统目录以控制耗时，需要时可直接指定 path。用户只记得文件名、想找某类文件时使用。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '文件名关键词，多个词用空格分隔',
          },
          path: {
            type: 'string',
            description: '可选的搜索目录；留空搜索所有允许目录和本地磁盘',
          },
          extensions: {
            type: 'array',
            items: { type: 'string' },
            description: '可选扩展名，例如 .pdf、.docx、.xlsx',
          },
          max_results: {
            type: 'integer',
            minimum: 1,
            maximum: 200,
            description: '最多返回数量，默认 80',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_open_path',
      description:
        '使用系统默认应用打开一个允许访问的文件或文件夹。用户明确要求打开本机文件、目录或应用内容时使用；执行前会要求用户确认。'
        + '文件名可以只给关键词（例如「测试文档」），工具会在同一目录下自动匹配最接近的文件；'
        + '如果返回匹配到多个文件，请改用返回的完整文件名重试。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '要打开的文件或文件夹路径',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_system_info',
      description:
        '读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长。不会读取 C 盘文件。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_now_playing',
      description: '读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_system_status',
      description:
        '读取本机系统状态：Windows 版本、主机名、当前用户、CPU 型号与核心数、内存总量/占用、各磁盘剩余空间、电池电量、显示器分辨率、本机网络地址、运行时长。用户问电脑配置、内存或磁盘够不够、电量、卡不卡、什么系统时使用。只读，不访问文件内容。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_running_apps',
      description:
        '列出当前打开着窗口的程序：进程名、窗口标题、进程 ID、占用内存。用户问现在开着什么软件、在用哪个程序、哪个程序占内存时使用。只返回有可见窗口的应用，不返回后台服务。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_installed_apps',
      description:
        '列出本机已安装的软件，包含名称、版本、发行商和安装日期；可用 query 按名称或发行商过滤。用户问装了什么软件、某软件有没有安装、版本是多少时使用。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '可选关键词，按软件名或发行商模糊匹配；留空返回全部',
          },
          max_results: {
            type: 'integer',
            minimum: 1,
            maximum: 300,
            description: '最多返回数量，默认 100',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_write_file',
      description:
        '在用户电脑上写入或新建一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。支持绝对路径（如 H:\\项目\\file.txt）和相对路径（相对桌面目录）。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang=\"zh-CN\">、<head><meta charset=\"UTF-8\"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style=\"color: red;\">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件路径（带扩展名）。可以是任意本地盘、映射盘或 UNC 路径；写入系统目录需要管理员权限（run_as_admin）。相对路径以桌面为基准。',
          },
          content: {
            type: 'string',
            description: '文件完整内容，原样写入',
          },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_read_file',
      description:
        '读取用户电脑上的文档内容，支持常用文本、代码、Markdown、CSV、JSON、PDF 和 DOCX。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件路径。可以读取任意本地盘、映射盘或 UNC 路径，包括系统目录；相对路径以桌面为基准。',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_parse_document',
      description:
        '解析用户本地的 CSV、TSV、JSON、Markdown、文本、代码、PDF 或 DOCX 文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问任意本地盘、映射盘或 UNC 路径。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_list_dir',
      description: '列出用户电脑上可访问目录中的文件与子目录。任意本地盘、映射盘或 UNC 路径都可访问，最终是否可读由 Windows 用户权限决定。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\AI剧情对话；留空表示桌面',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_as_admin',
      description:
        '以管理员身份（UAC 提权）执行一条命令，用于安装软件、修改系统服务/注册表/HOSTS、写入 Program Files 等需要管理员的操作。调用后会弹出 Windows UAC 确认框，用户同意后才会执行；用户拒绝时返回错误。普通命令请用 terminal_exec。',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: '要执行的完整命令，由 cmd.exe 执行',
          },
          cwd: {
            type: 'string',
            description: '可选工作目录；省略时使用 0i0 当前目录',
          },
        },
        required: ['command'],
      },
    },
  },
] as const

/** 仅在 Electron 桌面端可用时返回工具定义（浏览器预览模式不注入） */
export function getDesktopToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.desktopTools) return []
  return DESKTOP_TOOLS as unknown as unknown[]
}

/** 解析模型返回的 arguments JSON 字符串 */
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
 * 执行单个桌面工具调用，并构造回传给后端的 tool_results 项。
 * 即使执行失败也不会抛错：失败信息会作为 content 返回，让模型接着判断。
 */
export async function executeDesktopTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  let result: unknown
  const args = parseArgs(call.arguments)
  try {
    const api = window.desktopTools
    result = api
      ? await api.tool(call.name, args)
      : { ok: false, error: '桌面工具仅在桌面客户端可用' }
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  const payload = result as {
    ok?: boolean
    data?: {
      image?: string
      width?: number
      height?: number
      sent?: boolean
      verified?: boolean
    }
  }
  // 微信发送不能仅凭“点击流程走完”判定成功。主进程未完成输入框清空验证时，
  // 强制把结果改成失败，避免主模型把执行尝试误说成已经发送。
  if (
    (call.name === 'wechat_send' ||
      (call.name === 'desktop_control' &&
        String(args.action ?? '') === 'wechat_send')) &&
    payload?.ok === true &&
    payload?.data?.sent === true &&
    payload?.data?.verified !== true
  ) {
    result = {
      ok: false,
      error: '微信发送结果未通过输入框验证，不能确认消息已经发出。',
      data: {
        ...payload.data,
        sent: false,
        verified: false,
        needsVisualVerification: true,
      },
    }
  }

  const normalized = result as {
    ok?: boolean
    data?: {
      image?: string
      width?: number
      height?: number
    }
  }
  const image =
    (call.name === 'desktop_control' || call.name === 'wechat_send') &&
    typeof normalized?.data?.image === 'string'
      ? normalized.data.image
      : undefined
  // base64 图片不写进 tool 结果（会被存进数据库并重复回传），
  // 只作为 clientImages 带到下一轮模型输入。
  const sanitized =
    image && normalized?.data
      ? {
          ...normalized,
          data: {
            ...normalized.data,
            image: undefined,
            imageAttached: true,
          },
        }
      : normalized

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof sanitized === 'string' ? sanitized : JSON.stringify(sanitized),
    ...(image ? { clientImages: [image] } : {}),
  }
}
