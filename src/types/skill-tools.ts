export interface LocalSkillResource {
  /** 相对技能目录的路径，例如 references/forms.md */
  path: string
  content: string
  description?: string
}

export interface LocalSkillEntrypoint {
  /** 相对路径，指向 resources 中的脚本 */
  path: string
  runtime: 'node' | 'python' | 'powershell' | 'shell'
  description?: string
}

export interface LocalSkillPayload {
  skillId: number
  createdByAgentId?: number
  name: string
  description?: string
  category?: string
  version?: string
  body?: string
  allowedTools?: string[]
  tags?: string[]
  source?: string
  /** 触发条件：什么时候该用这个技能 */
  whenToUse?: string
  /** 附带文件（参考资料 / 模板 / 脚本） */
  resources?: LocalSkillResource[]
  /** 可执行入口脚本 */
  entrypoints?: LocalSkillEntrypoint[]
  /** 需要宿主注入的接口 */
  injections?: LocalSkillInjection[]
}

export type LocalSkillInjectionKind = 'tool' | 'http' | 'fs' | 'env'

export interface LocalSkillInjection {
  name: string
  kind: LocalSkillInjectionKind
  target: string
  methods?: string[]
  readOnly?: boolean
}

export interface SkillRunRequest {
  /** 技能 ID：脚本只能在这个技能目录里执行 */
  skillId?: number
  /** 技能名称：没有 ID 时用它匹配目录 */
  skillName?: string
  /** 入口脚本相对路径，例如 scripts/report.mjs */
  entrypoint: string
  runtime?: 'node' | 'python' | 'powershell' | 'shell'
  args?: string[]
  timeoutMs?: number
}

export interface SkillRunResult {
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
  durationMs: number
  error?: string
}

export interface SkillToolsApi {
  /** 将新建 Skill 写入客户端安装目录下的 skill 文件夹 */
  saveLocal(payload: LocalSkillPayload): Promise<{
    ok: boolean
    data?: { path: string; root: string }
    error?: string
  }>
  deleteLocal(skillId: number): Promise<{
    ok: boolean
    data?: { removed: string[] }
    error?: string
  }>
  /** 返回客户端安装目录下的 Skill 根目录 */
  getRoot(): Promise<{
    ok: boolean
    data?: { path: string }
    error?: string
  }>
  /** 执行技能目录里的脚本（Agent Skills 的 scripts/ 约定） */
  run(request: SkillRunRequest): Promise<{
    ok: boolean
    data?: SkillRunResult
    error?: string
  }>
}
