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
}
