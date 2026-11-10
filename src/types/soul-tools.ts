/** 本地 SOUL.md 读写（只影响这台机器，不写服务器） */
export interface SoulSnapshotResult {
  ok: boolean
  content?: string
  path?: string
  bytes?: number
  error?: string
}

export interface SoulToolsApi {
  /** 读取某个 Agent 的本地 SOUL.md */
  read(agentName: string): Promise<SoulSnapshotResult>
  /** 覆写某个 Agent 的本地 SOUL.md（自动备份原文件） */
  write(agentName: string, content: string): Promise<SoulSnapshotResult>
}
