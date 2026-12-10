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
  /** 当前登录用户 UID；技能只能从该用户的目录执行 */
  userUid: string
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

export type LocalSkillStatus = 'available' | 'unavailable'
export type LocalCapabilityKind = 'skill' | 'plugin'

export interface SkillRegistryEntry {
  id: string
  name: string
  desc: string
  kind: LocalCapabilityKind
  path: string
  directory: string
  status: LocalSkillStatus
  error?: string
  updatedAt: number
}

export interface LocalSkillRoutingConfig {
  skillAutoMatch: boolean
  fallbackToMainModel: boolean
  confidenceThreshold: number
  routerTimeoutMs: number
}

export interface LocalSkillConfig {
  version: 1
  uid: string
  preferences: Record<string, unknown>
  routing: LocalSkillRoutingConfig
}

export interface SkillRegistrySnapshot {
  /** 该注册表所属用户 UID */
  ownerUid: string
  root: string
  revision: number
  scannedAt: number
  entries: SkillRegistryEntry[]
  unavailableCount: number
  watching: boolean
  config: LocalSkillConfig
}

export interface SkillRegistryChange extends SkillRegistrySnapshot {
  added: string[]
  changed: string[]
  unlinked: string[]
}

export interface LoadedLocalSkill extends SkillRegistryEntry {
  content: string
  body: string
  resources: string[]
}

export interface SystemPluginSkillPayload {
  key: string
  label: string
  description: string
  tools: string[]
}

export interface SkillToolsApi {
  /** 将新建 Skill 写入客户端安装目录下的 skill 文件夹 */
  saveLocal(payload: LocalSkillPayload, userUid: string): Promise<{
    ok: boolean
    data?: { path: string; root: string }
    error?: string
  }>
  deleteLocal(skillId: number, userUid: string): Promise<{
    ok: boolean
    data?: { removed: string[] }
    error?: string
  }>
  /** 返回客户端安装目录下的 Skill 根目录 */
  /** 按服务端返回的技能 ID 清理本地残留副本 */
  pruneLocal(keepSkillIds: number[], userUid: string): Promise<{
    ok: boolean
    data?: { removed: string[] }
    error?: string
  }>
  getRoot(userUid: string): Promise<{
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
  /** 启动时构建并持续热更新的本地技能注册表 */
  getRegistry(userUid: string): Promise<{
    ok: boolean
    data?: SkillRegistrySnapshot
    error?: string
  }>
  refreshRegistry(userUid: string): Promise<{
    ok: boolean
    data?: SkillRegistrySnapshot
    error?: string
  }>
  /** 通过注册表 ID 读取完整 SKILL.md；不可用技能会被拒绝 */
  loadRegistrySkill(skillId: string, userUid: string): Promise<{
    ok: boolean
    data?: LoadedLocalSkill
    error?: string
  }>
  /**
   * 读取技能目录内的单个文件（references/*.md、scripts/*、assets/*）。
   * 路径必须是技能目录内的相对路径，越界一律拒绝。
   */
  readSkillResource(
    skillId: string,
    relativePath: string,
    userUid: string,
  ): Promise<{
    ok: boolean
    data?: { content: string; path: string; size: number; truncated: boolean }
    error?: string
  }>
  /** 订阅 add / change / unlink 触发的静默索引刷新 */
  onRegistryChanged(callback: (change: SkillRegistryChange) => void): () => void
  /** 将当前启用的系统插件同步为当前 UID 下的本地 Skill */
  syncSystemPlugins(
    plugins: SystemPluginSkillPayload[],
    userUid: string,
  ): Promise<{
    ok: boolean
    data?: {
      paths: string[]
      removed: string[]
      registry?: SkillRegistrySnapshot
    }
    error?: string
  }>
}
