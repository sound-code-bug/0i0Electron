export interface LocalSkillPayload {
  skillId: number
  name: string
  description?: string
  category?: string
  version?: string
  body?: string
  tags?: string[]
  source?: string
}

export interface SkillToolsApi {
  /** 将新建 Skill 写入客户端用户数据目录下的 skills 文件夹 */
  saveLocal(payload: LocalSkillPayload): Promise<{
    ok: boolean
    data?: { path: string; root: string }
    error?: string
  }>
  /** 返回客户端用户数据目录下的 Skill 根目录 */
  getRoot(): Promise<{
    ok: boolean
    data?: { path: string }
    error?: string
  }>
}
