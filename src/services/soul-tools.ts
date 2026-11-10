import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 本地设定修改工具。
 *
 * 她的「灵魂」= 服务器上的角色设定 + 这台机器上的 SOUL.md。
 * 任何自我修改都只写本地 SOUL.md：
 * - 只影响当前用户这台机器，不改服务器角色表，也不会影响其他用户；
 * - 下一次请求时，本地 SOUL.md 会随 client_soul 一起带上去。
 */

export const SOUL_TOOL_NAMES = new Set(['update_self_soul'])

const MAX_SECTION_CHARS = 600
const MAX_SOUL_BYTES = 11000

export const SOUL_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'update_self_soul',
      description:
        '修改你自己的本地设定（SOUL.md）。只写用户这台机器，不会改动服务器上的角色设定，也不会影响其他用户。' +
        '用于记录长期成立的变化：说话方式、在意的东西、和对方相处后形成的习惯。' +
        '不要用它改安全规则、工具策略或身份基本信息；一次只写一小节，不超过 600 字。',
      parameters: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            description: '小节标题，例如「我最近的变化」「说话习惯」；不传则追加到文末',
          },
          content: {
            type: 'string',
            description: '这一节要写的内容，纯文本，不超过 600 字',
          },
          mode: {
            type: 'string',
            enum: ['append', 'replace'],
            description: 'replace=替换同名小节；append=追加到文末。默认 replace',
          },
        },
        required: ['content'],
      },
    },
  },
] as const

export function getSoulToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.soulTools) return []
  return SOUL_TOOLS as unknown as unknown[]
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 把一段内容写进同名小节：存在就替换，不存在就追加。 */
function applySection(current: string, section: string, content: string, mode: string): string {
  const heading = section.trim()
  const body = content.trim()
  if (!heading) {
    return `${current.trim()}\n\n${body}\n`.trim()
  }

  const block = `## ${heading}\n${body}`
  const pattern = new RegExp(`^##\\s*${escapeRegExp(heading)}\\s*$[\\s\\S]*?(?=^##\\s|\\s*$)`, 'm')

  if (mode === 'replace' && pattern.test(current)) {
    return `${current.replace(pattern, `${block}\n`).trim()}\n`
  }
  if (mode === 'append' && pattern.test(current)) {
    const appended = current.replace(pattern, (matched) => `${matched.trimEnd()}\n${body}\n`)
    return `${appended.trim()}\n`
  }

  return `${current.trim()}\n\n${block}\n`.trim() + '\n'
}

export async function executeSoulTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: { agentName?: string },
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  const bridge = typeof window !== 'undefined' ? window.soulTools : undefined
  if (!bridge) {
    return fail({ ok: false, error: '本地设定只支持桌面客户端' })
  }

  const agentName = String(context?.agentName ?? '').trim()
  if (!agentName) {
    return fail({ ok: false, error: '当前没有可用的角色标识' })
  }

  const args = parseArgs(call.arguments)
  const content = String(args.content ?? '').trim()
  if (!content) {
    return fail({ ok: false, error: '内容为空' })
  }
  if (content.length > MAX_SECTION_CHARS) {
    return fail({ ok: false, error: `一节最多 ${MAX_SECTION_CHARS} 字` })
  }
  const section = String(args.section ?? '').trim()
  const mode = String(args.mode ?? 'replace') === 'append' ? 'append' : 'replace'

  try {
    const current = await bridge.read(agentName)
    const previous = current.ok ? String(current.content ?? '') : ''
    const next = applySection(previous, section, content, mode)

    if (new Blob([next]).size > MAX_SOUL_BYTES) {
      return fail({
        ok: false,
        error: '本地设定已经写满（约 11000 字节），先删掉一些旧内容再写',
      })
    }

    const saved = await bridge.write(agentName, next)
    if (!saved.ok) {
      return fail({ ok: false, error: saved.error || '写入本地设定失败' })
    }

    return fail({
      ok: true,
      path: saved.path,
      bytes: saved.bytes,
      section: section || '(文末)',
      mode,
      message: '已写入本地设定；下一次回复起按新的设定说话，其他用户不受影响。',
    })
  } catch (error) {
    return fail({ ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}
