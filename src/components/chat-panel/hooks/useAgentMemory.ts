import { useEffect, useRef } from 'react'
import { loadAgentMemory, saveAgentMemory } from '@/services/agent-memory'
import { getAgentDetail } from '@/services/api/client-characters'

/**
 * 智能体灵魂：加载 soul.md 快照（角色人设 / 固化记忆）。
 * 惰性初始化：soul.md 为空时自动从后端 agent 详情拉取人设字段写盘。
 * 对话流水记忆由 Hermes 记忆引擎独立处理。
 */
export function useAgentMemory(agentMemoryKey?: string, agentId?: number) {
  const agentMemoryRef = useRef<{ agentName?: string; soulPath?: string; content: string }>({
    content: '',
  })

  useEffect(() => {
    let cancelled = false
    agentMemoryRef.current = {
      agentName: agentMemoryKey || undefined,
      soulPath: undefined,
      content: '',
    }

    if (!agentMemoryKey) return

    loadAgentMemory(agentMemoryKey)
      .then(async (snapshot) => {
        if (cancelled || !snapshot) return

        // 惰性初始化：soul.md 为空时从后端 agent 详情生成初版人设
        if (!snapshot.content.trim() && agentId) {
          try {
            const resp = await getAgentDetail(agentId)
            const detail = resp?.data
            if (detail && !cancelled) {
              const parts: string[] = []
              parts.push(`# ${detail.name || agentMemoryKey}`)
              if (detail.Identity?.trim()) {
                parts.push(`\n## 身份\n${detail.Identity.trim()}`)
              }
              if (detail.Personality?.trim()) {
                parts.push(`\n## 性格\n${detail.Personality.trim()}`)
              }
              if (detail.soul?.trim()) {
                parts.push(`\n## 人设\n${detail.soul.trim()}`)
              }
              parts.push('\n## 说话风格\n（对话中逐步沉淀，勿手工填写）')
              const initialSoul = parts.join('\n')
              await saveAgentMemory(agentMemoryKey, initialSoul)
              snapshot.content = initialSoul
              console.log(`[Soul] 已从 agent 详情初始化 ${agentMemoryKey}/soul.md`)
            }
          } catch (err) {
            console.warn('[Soul] 惰性初始化失败:', err)
          }
        }

        agentMemoryRef.current = {
          agentName: agentMemoryKey,
          soulPath: snapshot.soulPath,
          content: snapshot.content,
        }
      })
      .catch((error) => {
        console.error('初始化智能体灵魂失败', error)
      })

    return () => {
      cancelled = true
    }
  }, [agentMemoryKey, agentId])

  return { agentMemoryRef }
}
