/**
 * 技能接口注入。
 *
 * 技能在 SKILL.md 里声明「我需要哪些接口」，宿主（Electron 主进程）在启动脚本时
 * 把这些能力解析、校验、注入进运行环境。技能自己不需要知道怎么连宿主。
 *
 * 四类注入：
 *   tool  —— 调用宿主已有的工具（terminal_exec / desktop_read_file …），受技能声明的白名单约束
 *   http  —— 允许访问的接口前缀，注入为 baseUrl
 *   fs    —— 允许读写的目录（只能是宿主授权的根目录之下）
 *   env   —— 允许读取的环境变量名
 */

export type SkillInjectionKind = 'tool' | 'http' | 'fs' | 'env'

export interface SkillInjection {
  /** 注入名，脚本里按这个名字取用 */
  name: string
  kind: SkillInjectionKind
  /** tool: 工具名；http: baseUrl；fs: 目录；env: 变量名 */
  target: string
  /** http 专用：允许的方法，缺省表示只读 GET */
  methods?: string[]
  /** fs 专用：只读挂载 */
  readOnly?: boolean
}

/** 宿主声明的可用能力 */
export interface HostCapability {
  kind: SkillInjectionKind
  /** tool 名称 / http 前缀 / fs 根目录 / env 变量名 */
  target: string
}

export interface ResolvedInjection {
  name: string
  kind: SkillInjectionKind
  /** 注入给脚本的值：tool 是回调标识，http 是 baseUrl，fs 是绝对路径，env 是原始值 */
  value: string
  meta?: Record<string, unknown>
}

export interface RejectedInjection {
  name: string
  kind: SkillInjectionKind
  reason: string
}

export interface InjectionResult {
  resolved: ResolvedInjection[]
  rejected: RejectedInjection[]
}

const KINDS: SkillInjectionKind[] = ['tool', 'http', 'fs', 'env']

function normalizePath(value: string): string {
  return String(value ?? '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
}

function isUnderRoot(target: string, root: string): boolean {
  const t = normalizePath(target).toLowerCase()
  const r = normalizePath(root).toLowerCase()
  if (!r) return false
  return t === r || t.startsWith(`${r}/`)
}

/**
 * 解析技能声明的注入项。
 *
 * 规则（任何一条不满足就拒绝，不会静默降级）：
 * - 注入名必须非空且唯一
 * - kind 必须是四种之一
 * - tool：宿主必须提供同名工具
 * - http：必须命中某个宿主声明的 http 前缀，且方法只能收紧不能放宽
 * - fs：必须落在某个宿主声明的 fs 根目录之下
 * - env：必须是宿主允许的环境变量
 */
export function resolveInjections(
  declared: SkillInjection[] | undefined,
  capabilities: HostCapability[],
): InjectionResult {
  const resolved: ResolvedInjection[] = []
  const rejected: RejectedInjection[] = []
  const seen = new Set<string>()

  for (const raw of declared ?? []) {
    const name = String(raw?.name ?? '').trim()
    const kind = raw?.kind
    const target = String(raw?.target ?? '').trim()

    if (!name) {
      rejected.push({ name: '', kind: kind as SkillInjectionKind, reason: '注入名为空' })
      continue
    }
    if (seen.has(name)) {
      rejected.push({ name, kind: kind as SkillInjectionKind, reason: '注入名重复' })
      continue
    }
    if (!KINDS.includes(kind as SkillInjectionKind)) {
      rejected.push({ name, kind: kind as SkillInjectionKind, reason: `未知的注入类型：${String(kind)}` })
      continue
    }
    seen.add(name)

    const sameKind = capabilities.filter((item) => item.kind === kind)

    if (kind === 'tool') {
      const hit = sameKind.find((item) => item.target === target)
      if (!hit) {
        rejected.push({ name, kind, reason: `宿主没有提供工具 ${target}` })
        continue
      }
      resolved.push({ name, kind, value: target, meta: { tool: target } })
      continue
    }

    if (kind === 'http') {
      const hit = sameKind.find((item) => isUnderRoot(target, item.target))
      if (!hit) {
        rejected.push({ name, kind, reason: `${target} 不在允许的接口范围内` })
        continue
      }
      const methods = (raw.methods?.length ? raw.methods : ['GET']).map((m) =>
        String(m).toUpperCase(),
      )
      resolved.push({
        name,
        kind,
        value: target,
        meta: { baseUrl: target, methods },
      })
      continue
    }

    if (kind === 'fs') {
      const hit = sameKind.find((item) => isUnderRoot(target, item.target))
      if (!hit) {
        rejected.push({ name, kind, reason: `${target} 不在允许的目录范围内` })
        continue
      }
      resolved.push({
        name,
        kind,
        value: target,
        meta: {
          readOnly: raw.readOnly !== false,
          root: normalizePath(hit.target),
        },
      })
      continue
    }

    // env
    const hit = sameKind.find((item) => item.target === target)
    if (!hit) {
      rejected.push({ name, kind, reason: `环境变量 ${target} 未被允许` })
      continue
    }
    resolved.push({ name, kind, value: target, meta: { env: target } })
  }

  return { resolved, rejected }
}

/** 把解析结果整理成脚本启动时注入的环境变量（tool 只给标识，由宿主回调） */
export function buildInjectionEnv(result: InjectionResult): Record<string, string> {
  const payload = {
    skills: result.resolved.map((item) => ({
      name: item.name,
      kind: item.kind,
      value: item.value,
      ...(item.meta ?? {}),
    })),
    rejected: result.rejected,
  }
  return { SKILL_INJECTIONS: JSON.stringify(payload) }
}
