import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 技能脚本执行（Agent Skills 的 scripts/ 约定）。
 *
 * 技能目录里可以带 scripts/*.js、*.py、*.ps1、*.sh。
 * 模型按 SKILL.md 的说明调用这个工具，客户端在主进程里跑脚本，
 * 把 stdout 原样返回给模型判断下一步。
 */

export const SKILL_SCRIPT_TOOL = {
  type: 'function',
  function: {
    name: 'run_skill_script',
    description:
      '执行某个技能目录里的脚本并返回输出（scripts/*.js / *.mjs / *.py / *.ps1 / *.sh）。'
      + '当技能说明里要求“运行脚本”“生成文件”“跑一下这个脚本”时使用。'
      + '脚本只能在技能目录内执行，路径必须是相对路径；需要提示用户确认的敏感操作请先说明。',
    parameters: {
      type: 'object',
      properties: {
        skill: {
          type: 'string',
          description: '技能的调用名或 ID，例如 memory-keeper 或 12',
        },
        entrypoint: {
          type: 'string',
          description: '相对技能目录的脚本路径，例如 scripts/report.mjs',
        },
        args: {
          type: 'array',
          items: { type: 'string' },
          description: '传给脚本的命令行参数',
        },
        timeout_seconds: {
          type: 'number',
          description: '超时秒数，默认 60，最大 300',
        },
      },
      required: ['skill', 'entrypoint'],
    },
  },
} as const

export const SKILL_SCRIPT_TOOL_NAME = 'run_skill_script'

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

export function isSkillScriptTool(name: string): boolean {
  return name === SKILL_SCRIPT_TOOL_NAME
}

export async function executeSkillScript(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const skill = String(args.skill ?? '').trim()
  const entrypoint = String(args.entrypoint ?? '').trim()

  const done = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  if (!entrypoint) return done({ ok: false, error: '缺少 entrypoint' })

  const api = typeof window === 'undefined' ? undefined : window.skillTools
  if (!api?.run) {
    return done({
      ok: false,
      error: '当前客户端不支持执行技能脚本（需要 Electron 桌面端）',
    })
  }

  const numeric = Number(skill)
  const timeoutSeconds = Math.min(
    300,
    Math.max(5, Number(args.timeout_seconds) || 60),
  )

  try {
    const result = await api.run({
      skillId: Number.isFinite(numeric) && numeric > 0 ? numeric : undefined,
      skillName: Number.isFinite(numeric) && numeric > 0 ? undefined : skill,
      entrypoint,
      args: Array.isArray(args.args) ? args.args.map(String) : [],
      timeoutMs: timeoutSeconds * 1000,
    })

    if (!result.ok || !result.data) {
      return done({ ok: false, error: result.error ?? '脚本执行失败' })
    }

    const { code, stdout, stderr, durationMs, error } = result.data
    return done({
      ok: code === 0,
      exit_code: code,
      duration_ms: durationMs,
      stdout: stdout.slice(0, 20_000),
      stderr: stderr.slice(0, 4_000),
      ...(error ? { error } : {}),
    })
  } catch (error) {
    return done({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
