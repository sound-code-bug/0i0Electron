import type { ToolResultPayload } from '@/services/api/client-chat'
import { clampImageForModel } from '@/utils/image-reference'

/**
 * 桌面工具：随聊天请求下发给模型（Function Calling）。
 * 模型调用后由 Electron 主进程执行（desktop:tool IPC），前端再回传结果继续对话。
 */
export const DESKTOP_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'desktop_workspace_map',
      description:
        '拿到本机工作区地图：静态列出各根目录是干什么用的，并附当前真实存在的顶层文件夹/文件。'
        + '用户要找文件、改文件、问“什么放在哪儿”时，先调用本工具照图定位，'
        + '再用 desktop_list_dir / desktop_search_files 深入，不要凭空猜路径。只读，不返回文件内容。',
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
        '按文件名或扩展名搜索用户电脑中的文件。未指定 path 时会搜索当前用户主目录和其他本地磁盘；默认跳过 Windows、Program Files 等系统目录以控制耗时，需要时可直接指定 path。用户只记得文件名、想找某类文件时使用。'
        + '只返回文件名和路径，不返回文件内容；要了解文件里写了什么，必须再调用 desktop_read_file 或 desktop_parse_document。'
        + '查用户桌面时不要猜 C:\\Users\\Public\\Desktop 或 C:\\Users\\用户名\\Desktop，path 留空或使用工作区地图里的真实桌面路径。',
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
        '读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长；同时返回模型产出目录——' +
        'installation_root（安装目录）、files_dir（file/YYYYMMDD，模型写的文件）、images_dir（images/YYYYMMDD，模型生成的图片）。' +
        '需要找自己以前生成过的图片或文件时，先调用本工具拿到目录，再用 desktop_list_dir 查看。',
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
        '在用户电脑上新建或更新一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。模型新建的文件一律写入应用安装目录下的 file/YYYYMMDD/ 日期文件夹（如 file/20260101/），不能通过绝对目录改到别处；path 只传文件名或日期目录下的相对子路径，只有更新已经存在的绝对路径文件时才按原位置写入。写入成功后返回完整绝对路径，后续要读取请直接用这个绝对路径。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang=\"zh-CN\">、<head><meta charset=\"UTF-8\"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style=\"color: red;\">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件名或相对子路径（带扩展名）。模型新建文件会写入应用安装目录 file/YYYYMMDD/；传入的其他目录不会成为新建文件位置。已存在的绝对路径文件可按原位置更新。',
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
        '读取用户电脑上的文件内容，支持常用文本、代码、Markdown、CSV、JSON、PDF、DOCX，也支持图片（png/jpg/jpeg/webp/gif/bmp/avif）。' +
        '读图片时会返回图片本身，模型能直接看到画面内容。' +
        '模型自己生成的图片保存在客户端安装目录的 images/YYYYMMDD/ 下（工具结果里的 local_path 就是完整路径），' +
        '需要重新查看某张已生成的图时，直接用本工具读那个 local_path。' +
        '支持绝对路径和相对路径（相对真实桌面）。不知道真实路径时先调用 desktop_workspace_map、desktop_list_dir 或 desktop_search_files，' +
        '不要凭用户显示昵称或“用户名”占位符拼 C:\\Users\\... 路径；文件名不完整时会在同一目录自动匹配最接近的文件。' +
        '用户询问某个文件内容、需要基于文件回答时使用。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件路径。可读取任意本地盘、映射盘或 UNC 路径；相对路径或只写文件名时以当前用户的真实桌面为基准。不要用用户昵称充当 Windows 用户名。',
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
            description: '可访问文件路径，例如 H:\\资料\\报告.md，或相对真实桌面的 Desktop\\报告.md；不确定路径时先用 desktop_workspace_map / desktop_search_files 查找。',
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
      description: '列出用户电脑上可访问目录中的文件与子目录。任意本地盘、映射盘或 UNC 路径都可访问，最终是否可读由 Windows 用户权限决定。只返回文件名和类型，不返回文件内容；要读内容必须再调用 desktop_read_file 或 desktop_parse_document。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '目录路径，例如 H:\\0i0，或相对真实桌面的文件夹名；留空表示当前用户的真实桌面。不要凭用户昵称猜 C:\\Users\\... 路径。',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_get_skill_workspace',
      description:
        '取（必要时创建）一个专供某个技能使用的本地工作目录，返回绝对路径。' +
        '技能需要落盘临时文件、生成脚本或保存产物时用它拿目录，不要往桌面或用户文档里乱写。' +
        '目录固定在工作区下的 0i0-skills/<技能名>/，同名的技能会复用同一个目录。',
      parameters: {
        type: 'object',
        properties: {
          skill_name: {
            type: 'string',
            description:
              '技能名，只保留字母数字和短横线，例如 pdf-tools；省略时用 skill',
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

  // 图片文件走 data_url 回传：base64 不能进 content（会撑爆下一轮上下文），
  // 只保留元信息，把图片本体放进 clientImages 作为多模态输入。
  const inlineImage = extractInlineImage(result)
  if (inlineImage) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: inlineImage.content,
      clientImages: [await clampImageForModel(inlineImage.dataUrl)],
    }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}

/**
 * 从 desktop_read_file 的结果里取出图片，并把 data_url 从回传给模型的内容中摘掉。
 */
function extractInlineImage(
  result: unknown,
): { content: string; dataUrl: string } | null {
  if (!result || typeof result !== 'object') return null
  const row = result as Record<string, unknown>
  const data = row.data
  if (!data || typeof data !== 'object') return null
  const dataUrl = (data as Record<string, unknown>).data_url
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null
  }
  const { data_url: _omit, ...rest } = data as Record<string, unknown>
  return {
    content: JSON.stringify({
      ...row,
      data: { ...rest, image_included: true },
    }),
    dataUrl,
  }
}
