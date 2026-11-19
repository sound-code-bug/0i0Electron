import type { ToolResultPayload } from '@/services/api/client-chat'
import type { AgentToolContext } from '@/services/agent-tools'
import {
  createClientTool,
  deleteClientTool,
  type ClientToolCreatePayload,
} from '@/services/api/client-characters'
import {
  getRuntimeTools,
  loadCustomToolRegistry,
} from '@/services/custom-tool-registry'
import { markFreshTool } from '@/services/capability-router'
import { createInteraction } from '@/services/interaction-tools'

/**
 * 让模型给自己造工具。
 *
 * 定位不是「临时救命」，而是「把反复要写的脚本固化成函数」：
 * - 一次性任务直接用 run_script 就够了，不该造工具；
 * - 同类任务出现过第二次、或者需要稳定参数契约时，才值得固化。
 *
 * 执行体是存在服务端的脚本（local_script），运行时在用户本机跑。
 * 创建前必须过一道审批：用户要看到完整代码，因为这段代码之后会被
 * 反复执行，而不是只跑一次。
 */

export const TOOL_BUILDER_TOOL_NAMES = new Set(['create_client_tool'])

const NAME_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/
const RUNTIMES = ['node', 'python', 'powershell', 'php'] as const
const MAX_CODE_LENGTH = 20000
const MAX_PARAMETERS = 12

const CREATE_TOOL_DEF = {
  type: 'function',
  function: {
    name: 'create_client_tool',
    description:
      '给自己新增一个可复用的工具，创建后立即可用。' +
      '用在：同类任务已经做过、还会再做，值得把这段脚本固化成一个带参数的工具时；' +
      '或者现有工具明显缺一个具体动作，而你每次都得重写同一段代码时。' +
      '不要用在一次性任务上——那种情况直接 run_script 更快，也不必让用户看代码。' +
      '也不要为了绕开某个工具的审批而另造一个功能相同的工具。' +
      '工具的执行体是脚本：运行时把调用参数放进 `__toolArgs`（PHP / PowerShell 里是 `$__toolArgs`），' +
      '脚本写到 stdout 的内容会作为工具结果返回。' +
      '创建需要用户确认，确认后本轮即可直接调用，不需要重新开始对话。',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description:
            '工具名，小写英文 + 下划线，例如 pdf_to_markdown、batch_rename_files。' +
            '要具体到动作，不要用 my_tool / helper 这类泛称；不能和已有工具重名。',
        },
        display_name: {
          type: 'string',
          description: '给人看的中文名，例如「PDF 转 Markdown」',
        },
        description: {
          type: 'string',
          description:
            '什么时候该用这个工具、它做什么、返回什么。这段话是以后唯一的选择依据，要写清楚触发场景和边界。',
        },
        parameters: {
          type: 'array',
          maxItems: MAX_PARAMETERS,
          description: '工具的参数列表。没有参数就传空数组。',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                description: '参数名，小写英文 + 下划线，例如 file_path',
              },
              type: {
                type: 'string',
                enum: ['string', 'number', 'boolean', 'array', 'object'],
                description: '参数类型',
              },
              description: { type: 'string', description: '参数含义与格式要求' },
              required: { type: 'boolean', description: '是否必填' },
            },
            required: ['name', 'type', 'description'],
          },
        },
        runtime: {
          type: 'string',
          enum: [...RUNTIMES],
          description: '脚本运行时，默认 node',
        },
        code: {
          type: 'string',
          description:
            '完整可执行的脚本文本。直接读 `__toolArgs.参数名` 拿参数，' +
            '用 console.log / print / Write-Output / echo 输出结果。' +
            '不要写占位符、伪代码或需要人工补充的部分。' +
            '需要临时文件时写到环境变量 TASK_DIR 指向的目录。',
        },
        overwrite: {
          type: 'boolean',
          description:
            '传 true 表示删除同名的旧自建工具再重建。仅在修复自己之前造坏的工具时使用。',
        },
        reason: {
          type: 'string',
          description: '一句话说明为什么要造这个工具，会显示在确认卡片上',
        },
      },
      required: ['name', 'description', 'parameters', 'code'],
    },
  },
}

export function getToolBuilderToolDefs(): unknown[] {
  return [CREATE_TOOL_DEF]
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function result(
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

interface NormalizedParameter {
  id: string
  name: string
  type: string
  description: string
  required: boolean
}

function normalizeParameters(value: unknown): NormalizedParameter[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const rows: NormalizedParameter[] = []
  for (const item of value.slice(0, MAX_PARAMETERS)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const name = String(row.name ?? '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const type = String(row.type ?? 'string').toLowerCase()
    rows.push({
      id: name,
      name,
      type: ['string', 'number', 'boolean', 'array', 'object'].includes(type)
        ? type
        : 'string',
      description: String(row.description ?? '').trim(),
      required: row.required === true,
    })
  }
  return rows
}

function previewCode(code: string, limit = 1200): string {
  const text = code.trim()
  return text.length > limit ? `${text.slice(0, limit)}\n…（共 ${text.length} 字）` : text
}

export async function executeToolBuilder(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: AgentToolContext,
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const name = String(args.name ?? '').trim()
  const description = String(args.description ?? '').trim()
  const displayName = String(args.display_name ?? '').trim() || name
  const code = String(args.code ?? '')
  const rawRuntime = String(args.runtime ?? 'node').toLowerCase()
  const runtime = (RUNTIMES as readonly string[]).includes(rawRuntime)
    ? rawRuntime
    : 'node'
  const overwrite = args.overwrite === true
  const reason = String(args.reason ?? '').trim()
  const parameters = normalizeParameters(args.parameters)

  if (!name || !NAME_PATTERN.test(name)) {
    return result(call, {
      ok: false,
      error:
        '工具名不合法：只能用小写字母开头、由小写字母/数字/下划线组成，例如 pdf_to_markdown。',
    })
  }
  if (!description) {
    return result(call, { ok: false, error: 'description 不能为空，它是以后判断该不该用这个工具的唯一依据。' })
  }
  if (!code.trim()) {
    return result(call, { ok: false, error: 'code 不能为空，需要写完整可执行的脚本。' })
  }
  if (code.length > MAX_CODE_LENGTH) {
    return result(call, {
      ok: false,
      error: `代码过长（${code.length} 字），上限 ${MAX_CODE_LENGTH} 字。把脚本写紧凑一些，或改为读写 TASK_DIR 下的文件。`,
    })
  }

  // 重名检查：同名旧工具通常是模型自己上一版写坏的。允许覆盖，但要显式声明，
  // 免得它把一个能用的工具手滑改掉。
  const existing = getRuntimeTools().find((tool) => tool.name === name)
  if (existing && !overwrite) {
    return result(call, {
      ok: false,
      error: `已存在同名工具 ${name}。如果这次是要修复它，把 overwrite 设为 true 重建；如果是新工具，请换个更具体的名字。`,
      existing_tool: { id: existing.id, name: existing.name, description: existing.description },
    })
  }

  const approval = await createInteraction(
    {
      id: `tool-build-${call.tool_call_id}`,
      toolCallId: call.tool_call_id,
      toolName: call.name,
      conversationId: context?.conversationId,
      kind: 'approval',
      title: `新增本机工具「${displayName}」？`,
      summary:
        `创建后这个工具会留在你的工具列表里，以后可以随时直接调用。` +
        `它的执行方式是在这台电脑上运行一段 ${runtime} 脚本。` +
        (reason ? `\n理由：${reason}` : ''),
      fields: [
        { label: '工具名', value: name },
        { label: '用途', value: description, long: true },
        {
          label: '参数',
          value:
            parameters.length === 0
              ? '无'
              : parameters
                  .map(
                    (item) =>
                      `${item.name}: ${item.type}${item.required ? '（必填）' : ''} — ${item.description}`,
                  )
                  .join('\n'),
          long: parameters.length > 0,
        },
        { label: '运行方式', value: `本机 ${runtime} 脚本，执行结果回传给模型` },
        { label: '代码', value: previewCode(code), long: true },
      ],
      options: [
        { id: 'allow', label: '创建并启用', tone: 'primary' },
        { id: 'deny', label: '不创建', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    },
    context?.signal,
  )

  if (!approval.approved) {
    return result(call, {
      ok: false,
      denied: true,
      error:
        approval.reason ||
        '用户没有允许创建这个工具。不要重试同一个工具；如果任务还要继续，改用 run_script 直接完成，或换一种不需要新工具的方案。',
    })
  }

  if (existing && overwrite) {
    try {
      await deleteClientTool(existing.id)
    } catch {
      // 删除失败时继续走创建：服务端唯一索引会给出明确冲突，比吞掉更清楚。
    }
  }

  const payload: ClientToolCreatePayload = {
    name,
    display_name: displayName,
    description,
    category: 'self_built',
    input_parameters: parameters,
    output_config: {},
    execution_config: {
      method: 'local_script',
      runtime,
      code,
    },
    execution_control: {
      timeout_seconds: 60,
      max_retries: 0,
    },
    self_built: true,
  }

  let response
  try {
    response = await createClientTool(payload)
  } catch (error) {
    return result(call, {
      ok: false,
      error: `工具创建失败：${error instanceof Error ? error.message : String(error)}`,
    })
  }

  if (response?.status !== 200) {
    const info = String(response?.info ?? '创建失败')
    return result(call, {
      ok: false,
      error: /taken|unique|已存在/i.test(info)
        ? `工具名 ${name} 已被占用（可能是内置工具），换一个更具体的名字，例如 ${name}_custom。`
        : info,
      hint: /taken|unique|已存在/i.test(info)
        ? '工具名必须全局唯一；内置工具不能覆盖。'
        : undefined,
    })
  }

  // 刷新注册表：executeAgentTool 兜底就是查这份内存列表，
  // 所以刷新后本轮后续的工具调用就能命中新工具，不用等下一轮请求。
  const refreshed = await loadCustomToolRegistry().catch(() => null)
  const registered = (refreshed ?? []).some((tool) => tool.name === name)
  if (registered) markFreshTool(name)

  return result(call, {
    ok: true,
    name,
    display_name: displayName,
    runtime,
    parameters: parameters.map((item) => ({
      name: item.name,
      type: item.type,
      required: item.required,
    })),
    registered,
    next_step: registered
      ? `工具已生效。现在可以直接调用 ${name}，参数按你刚才的定义传；不需要重新创建，也不需要让用户重发消息。`
      : '工具已提交，但本地注册表刷新失败。先用 run_script 完成当前任务，下一轮对话它会出现在工具列表里。',
  })
}
