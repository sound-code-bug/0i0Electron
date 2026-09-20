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
      name: 'desktop_write_file',
      description:
        '在用户电脑上写入或新建一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。支持绝对路径（如 H:\\项目\\file.txt）和相对路径（相对桌面目录）。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang=\"zh-CN\">、<head><meta charset=\"UTF-8\"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style=\"color: red;\">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件路径（带扩展名）。支持绝对路径如 H:\\项目\\index.html，也支持相对路径（基于桌面），如 index.html 或 博客/demo.md；传目录名时系统自动生成默认文件名',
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
      description: '读取用户电脑上某个文本文件的内容。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件路径，支持绝对路径如 H:\\项目\\src\\main.py，也支持相对路径（基于桌面）',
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
        '解析用户本地的 PDF、Word(.docx)、Excel(.xlsx) 或文本文件并返回文件内容。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。支持绝对路径，也支持相对桌面的路径。旧版 .doc/.xls 需先另存为 .docx/.xlsx。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '文件完整绝对路径，或相对于桌面的路径，例如 C:\\Users\\xxx\\Desktop\\报告.pdf',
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
      description: '列出用户电脑上某个目录下的文件与子目录。支持绝对路径和相对路径（相对桌面）。用户想知道某目录有什么文件、整理文件、查找文件时使用。',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '目录路径，支持绝对路径如 H:\\AI剧情对话 或相对路径；留空表示桌面根目录',
          },
        },
        required: [],
      },
    },
  },
] as const

/** 仅在 Electron 桌面端可用时返回工具定义（浏览器预览模式不注入） */
export function getDesktopToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.desktopTools) return []
  return DESKTOP_TOOLS as unknown as unknown[]
}

/**
 * 判断用户消息是否可能涉及本机桌面/文件操作。
 *
 * 桌面工具只在明显命中“保存 / 生成文件 / 桌面 / 文件系统”等意图时注入，
 * 避免普通闲聊也带上 Function Calling schema，导致部分模型/网关改为
 * 整段返回、破坏逐字流式体验。
 */
const DESKTOP_FILE_RE =
  /(保存|存到|存储|写入|新建|创建|生成|导出|下载到|放到|提取|读取|查看|列出).{0,12}(桌面|文件|目录|文件夹|本地|脚本|文档|html|md|txt|py|js|json|css)/i

const DESKTOP_LOCATION_RE =
  /(桌面|桌面上|本地|文件系统|目录|文件夹|我的电脑).{0,8}(有|什么|文件|目录|保存|生成|创建|新建|查看|列)?/i

const DESKTOP_EXT_RE = /\.(html|htm|md|txt|py|js|json|css|bat|sh|pdf|docx?|xlsx?)\b/i

const ABSOLUTE_PATH_RE = /[A-Z]:\\[^\s]{2,}/i

const DESKTOP_VERB_RE =
  /(帮我)?(存|建|写|生成|创建|保存|导出|下载).{0,10}(文件|html|脚本|文档|md|txt|py|js|json|css|桌面)/i

export function isDesktopToolRequest(message: string): boolean {
  if (!message) return false
  const text = message
  return (
    DESKTOP_FILE_RE.test(text) ||
    DESKTOP_LOCATION_RE.test(text) ||
    DESKTOP_EXT_RE.test(text) ||
    DESKTOP_VERB_RE.test(text) ||
    ABSOLUTE_PATH_RE.test(text)
  )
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
  try {
    const api = window.desktopTools
    result = api
      ? await api.tool(call.name, parseArgs(call.arguments))
      : { ok: false, error: '桌面工具仅在桌面客户端可用' }
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}
