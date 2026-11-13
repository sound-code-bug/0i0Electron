import type { ToolResultPayload } from '@/services/api/client-chat'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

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

/**
 * 每轮对话前自动读取身份状态（identity 技能的 inject）。
 *
 * 用户不需要说「查一下你的身份」——她自己带着这套状态开口。
 * 读取失败不阻塞对话，只是这一轮没有身份块。
 */
let identityCache: { uid: string; at: number; block: string } | null = null
/** 连续失败就暂时跳过，避免每条消息都等一次超时 */
const identityFailures = new Map<string, number>()

export async function loadIdentityContext(): Promise<string> {
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  if (!api?.run) return ''
  const userUid = getActiveSkillUserUid()
  if (!userUid) return ''
  if ((identityFailures.get(userUid) ?? 0) >= 3) return ''

  const now = Date.now()
  if (
    identityCache?.uid === userUid &&
    now - identityCache.at < 60_000
  ) {
    return identityCache.block
  }

  try {
    // 硬超时：身份注入是锦上添花，不能拖慢或打断发送
    const result = await Promise.race([
      api.run({
        userUid,
        skillName: 'identity',
        entrypoint: 'scripts/identity.mjs',
        args: ['inject'],
        timeoutMs: 8000,
      }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
    ])
    if (!result) {
      identityFailures.set(userUid, (identityFailures.get(userUid) ?? 0) + 1)
      return ''
    }
    if (!result.ok || !result.data) {
      identityFailures.set(userUid, (identityFailures.get(userUid) ?? 0) + 1)
      return ''
    }
    const parsed = JSON.parse(result.data.stdout) as { ok?: boolean; block?: string }
    // 即使还没积累内容也返回一个标记：后端要据此下发"该怎么记"的规则
    const block =
      parsed?.ok && parsed.block
        ? parsed.block.trim()
        : '（还没有积累的记忆或 traits，这是刚开始的状态）'
    identityFailures.set(userUid, 0)
    identityCache = { uid: userUid, at: now, block }
    return block
  } catch {
    identityFailures.set(userUid, (identityFailures.get(userUid) ?? 0) + 1)
    return ''
  }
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
  const userUid = getActiveSkillUserUid()
  if (!userUid) {
    return done({
      ok: false,
      error: '当前用户 UID 尚未就绪，无法执行技能脚本',
    })
  }

  const numeric = Number(skill)
  const timeoutSeconds = Math.min(
    300,
    Math.max(5, Number(args.timeout_seconds) || 60),
  )

  try {
    const result = await api.run({
      userUid,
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
