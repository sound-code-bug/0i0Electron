import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 终端工具定义：仅在 Electron 桌面端下发给模型。
 * 命令必须经过客户端的审批卡确认后才会真正执行。
 */
export const TERMINAL_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'terminal_exec',
      description:
        '在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。' +
        'Windows 命令由 cmd.exe 执行：列目录用 dir /b，读文件用 type，查找文本用 findstr；' +
        'cmd 没有 ls、cat、head、tail、grep、rm、cp、mv，不要用这些 Unix 命令。' +
        '需要管道、条件或复杂逻辑时，写成 powershell -NoProfile -Command "..."，不要混用两种 shell。' +
        '多条有依赖的检查用 && 串联；彼此独立、失败也要继续看的查询用 & 串联。' +
        '尽量合并到一次调用，不要把每个小命令拆成一轮，否则任务会在侦察阶段耗尽轮次。' +
        '需要执行 Python、Node.js、PHP 时优先用 python -c、node -e、php -r 内联形式。' +
        '需要生成或创建文件时，输出到环境变量 TASK_DIR（应用安装目录的 file/YYYYMMDD/），不要写到桌面、项目根目录或系统下载目录；' +
        '只有用户主动下载文件时才使用下载目录。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description:
              '要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。',
          },
          cwd: {
            type: 'string',
            description:
              '可选工作目录。项目、构建或测试操作应显式传入对应用户项目目录；生成的文件仍须写入 TASK_DIR。省略时使用客户端应用目录。',
          },
        },
        required: ['command'],
      },
    },
  },
] as const

/** 仅在终端执行桥接可用时返回工具定义。 */
export function getTerminalToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.terminalTools) return []
  return TERMINAL_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

/** 执行一次终端工具调用，并把失败也转换为模型可处理的结构化结果。 */
export async function executeTerminalTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  let result: unknown
  try {
    const api = window.terminalTools
    result = api
      ? await api.tool(call.name, parseArgs(call.arguments))
      : { ok: false, error: '终端工具仅在桌面客户端可用' }
  } catch (error) {
    result = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}
