/**
 * 智能体灵魂（SOUL.md）前端服务：走主进程 IPC 读写角色人设。
 *
 * 每个 agent 对应 <appPath>/soul/<agentName>/SOUL.md，
 * 存储角色人格定义与固化记忆要点，不再追加聊天原文。
 * 对话流水记忆由 Hermes 记忆引擎独立管理。
 */

export interface AgentMemorySnapshot {
  agentDir: string
  soulPath: string
  content: string
  createdFile: boolean
}

export interface AgentMemoryItem {
  agentName: string
  soulPath: string
  content: string
  updatedAt: number
  fragmentCount: number
}

/** Agent 灵魂目录键：名称可能重复，ID 才是稳定边界。 */
export function agentSoulKey(
  agentId?: number,
  agentName?: string,
): string {
  const name = String(agentName || '').trim() || 'agent'
  const id = Number(agentId)
  return Number.isFinite(id) && id > 0 ? `${Math.trunc(id)}-${name}` : name
}

/** 加载某 agent 的 soul（Electron 环境；浏览器环境返回 null） */
export async function loadAgentMemory(agentName: string): Promise<AgentMemorySnapshot | null> {
  if (!window.ipcRenderer || !agentName.trim()) return null
  try {
    return await window.ipcRenderer.invoke('memory:load-agent', agentName)
  } catch {
    return null
  }
}

/** 列出所有 agent 记忆 */
export async function listAgentMemories(): Promise<AgentMemoryItem[]> {
  if (!window.ipcRenderer) return []
  try {
    return await window.ipcRenderer.invoke('memory:list-agents')
  } catch {
    return []
  }
}

/** 整体覆写 agent 的 SOUL.md（角色人设编辑 / 提炼覆写） */
export async function saveAgentMemory(agentName: string, content: string): Promise<void> {
  if (!window.ipcRenderer || !agentName.trim()) return
  try {
    await window.ipcRenderer.invoke('memory:save-agent-soul', agentName, content)
  } catch {
    // 静默
  }
}
