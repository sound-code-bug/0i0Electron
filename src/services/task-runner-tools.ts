import type { ToolResultPayload } from '@/services/api/client-chat'
import { getToken, resolveApiBaseURL } from '@/utils/request'

/**
 * 通用执行层。
 *
 * 不针对具体功能做工具：模型自己写脚本，决定用哪台机器跑。
 * - run_script：在用户电脑上跑 node / php / python / powershell
 * - run_server_script：在应用服务器上跑 php / node，产物传回客户端日期目录
 *
 * 「导出订单表」只是其中一个脚本；迁移、批量改文件、查库统计、生成报表都走同一层。
 */

const API_BASE_URL = resolveApiBaseURL()

export const TASK_RUNNER_TOOL_NAMES = new Set(['run_script', 'run_server_script'])

export const TASK_RUNNER_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'run_script',
      description:
        '在用户电脑上执行一段脚本，用来完成任意本地任务（批处理文件、生成报表、调用本机命令、转换格式等）。' +
        '脚本工作目录就是应用安装目录下的 file/YYYYMMDD/（如 file/20260101/），环境变量 TASK_DIR 和 MODEL_OUTPUT_DIR 也指向这里；' +
        '新建文件直接写到该目录或它的子目录，结果会返回本轮生成的完整路径，不会再复制到系统下载目录。' +
        '不要在脚本里等待人工输入。',
      parameters: {
        type: 'object',
        properties: {
          runtime: {
            type: 'string',
            enum: ['node', 'php', 'python', 'powershell'],
            description: '运行时，默认 node',
          },
          code: {
            type: 'string',
            description: '完整脚本内容，直接执行；不要用占位符或伪代码',
          },
          timeout: {
            type: 'integer',
            minimum: 5,
            maximum: 300,
            description: '超时秒数，默认 120',
          },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_server_script',
      description:
        '在应用服务器上执行一段脚本（工作目录 = 项目根目录，php 运行时已自动 boot Laravel，可直接用 ' +
        '\\Illuminate\\Support\\Facades\\DB、config()、base_path() 等）。' +
        '任何需要数据库、服务器文件、迁移、批量处理的任务都用它，不要打开浏览器或让用户去点后台。' +
        '脚本产物（写到 TASK_DIR 里的文件）会传回客户端，保存到应用安装目录的 file/YYYYMMDD/ 并返回路径。' +
        '注意：它动的是线上数据，不是用户这台机器；每次都要求用户确认，写操作前把会改什么说清楚。' +
        '纯查询先用 SELECT 验证语句，再考虑改动。',
      parameters: {
        type: 'object',
        properties: {
          runtime: {
            type: 'string',
            enum: ['php', 'node', 'shell'],
            description: '服务器运行时，默认 php；shell 需要探测环境时用',
          },
          code: {
            type: 'string',
            description:
              '完整脚本内容。php 运行时无需自己 require/bootstrap（写了 <?php 开头也会被自动接管），' +
              '可直接用 DB::、config()、storage_path()；输出文件写到 getenv("TASK_DIR")，客户端会存到安装目录 file/YYYYMMDD/',
          },
          timeout: {
            type: 'integer',
            minimum: 5,
            maximum: 300,
            description: '超时秒数，默认 120',
          },
        },
        required: ['code'],
      },
    },
  },
] as const

export function getTaskRunnerToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return TASK_RUNNER_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function authHeaders(): Record<string, string> {
  const token = getToken()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function toResult(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: Record<string, unknown>,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  }
}

interface ServerRunResponse {
  status?: number
  info?: string
  data?: {
    task_id?: string
    runtime?: string
    exit_code?: number
    stdout?: string
    stderr?: string
    files?: Array<{ name: string; size: number; url: string }>
  }
}

async function runServerScript(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const code = String(args.code ?? '')
  if (!code.trim()) return toResult(call, { ok: false, error: '脚本内容为空' })
  const runtime = String(args.runtime ?? 'php').toLowerCase()
  const allowedRuntime = ['php', 'node', 'shell'].includes(runtime) ? runtime : 'php'
  const timeout = Number.isFinite(Number(args.timeout)) ? Math.trunc(Number(args.timeout)) : undefined

  try {
    const response = await fetch(`${API_BASE_URL}/client/tasks/run`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ runtime: allowedRuntime, code, ...(timeout ? { timeout } : {}) }),
    })
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      return toResult(call, {
        ok: false,
        error: `服务器返回了非 JSON 响应（HTTP ${response.status}）：/client/tasks/run 接口未部署、被网关拦截，或路由缓存未刷新`,
        hint: '确认后端已上传 ClientTaskRunnerController 并执行 php artisan route:clear',
      })
    }
    const json = (await response.json()) as ServerRunResponse
    if (!response.ok || json.status !== 200 || !json.data) {
      return toResult(call, { ok: false, error: json.info || `执行失败（HTTP ${response.status}）` })
    }

    const data = json.data
    const savedFiles: Array<{ name: string; path: string; size: number }> = []
    for (const file of data.files ?? []) {
      try {
        const download = await fetch(`${API_BASE_URL}${file.url}`, { headers: authHeaders() })
        if (!download.ok) continue
        const base64 = toBase64(await download.arrayBuffer())
        const saved = await window.dataExport?.save({ fileName: file.name, base64 })
        if (saved?.ok && saved.path) {
          savedFiles.push({ name: file.name, path: saved.path, size: saved.bytes ?? file.size })
        }
      } catch {
        // 单个产物下载失败不影响脚本结果
      }
    }

    const ok = (data.exit_code ?? 0) === 0
    return toResult(call, {
      ok,
      exit_code: data.exit_code,
      stdout: data.stdout ?? '',
      stderr: data.stderr ?? '',
      files: savedFiles,
      message: ok
        ? savedFiles.length
          ? `执行完成，${savedFiles.length} 个文件已保存到安装目录 file/YYYYMMDD/`
          : '执行完成'
        : '脚本以非 0 退出，请查看 stderr',
    })
  } catch (error) {
    return toResult(call, { ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

export async function executeTaskRunnerTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  if (call.name === 'run_server_script') {
    return runServerScript(call)
  }

  const api = typeof window !== 'undefined' ? window.taskRunner : undefined
  if (!api) {
    return toResult(call, { ok: false, error: '本地脚本执行仅在桌面客户端可用' })
  }

  const args = parseArgs(call.arguments)
  const code = String(args.code ?? '')
  if (!code.trim()) return toResult(call, { ok: false, error: '脚本内容为空' })
  const runtime = String(args.runtime ?? 'node').toLowerCase()
  const timeout = Number.isFinite(Number(args.timeout)) ? Math.trunc(Number(args.timeout)) : undefined

  const result = await api.run({ runtime, code, ...(timeout ? { timeout } : {}) })
  return toResult(call, {
    ok: result.ok,
    exit_code: result.exit_code,
    stdout: result.stdout?.slice(0, 20000) ?? '',
    stderr: result.stderr?.slice(0, 4000) ?? '',
    files: result.files ?? [],
    ...(result.output_directory ? { output_directory: result.output_directory } : {}),
    ...(result.error ? { error: result.error } : {}),
  })
}
