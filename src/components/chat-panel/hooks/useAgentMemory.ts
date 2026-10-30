import { useEffect, useRef } from 'react'
import {
  agentSoulKey,
  loadAgentMemory,
  saveAgentMemory,
} from '@/services/agent-memory'
import { getAgentDetail } from '@/services/api/client-characters'

/**
 * 智能体灵魂：加载 soul/<Agent>/SOUL.md 快照（角色人设 / 固化记忆）。
 * 惰性初始化：SOUL.md 为空时自动从后端 agent 详情拉取人设字段写盘。
 * 对话流水记忆由 Hermes 记忆引擎独立处理。
 */
export function useAgentMemory(agentMemoryKey?: string, agentId?: number) {
  const agentMemoryRef = useRef<{ agentName?: string; soulPath?: string; content: string }>({
    content: '',
  })

  useEffect(() => {
    let cancelled = false
    const memoryKey = agentSoulKey(agentId, agentMemoryKey)
    agentMemoryRef.current = {
      agentName: memoryKey || undefined,
      soulPath: undefined,
      content: '',
    }

    if (!agentMemoryKey) return

    loadAgentMemory(memoryKey)
      .then(async (snapshot) => {
        if (cancelled || !snapshot) return

        // 惰性初始化：SOUL.md 为空时从后端 agent 详情生成初版人设
        if (!snapshot.content.trim() && agentId) {
          try {
            const resp = await getAgentDetail(agentId)
            const detail = resp?.data
            if (detail && !cancelled) {
              const parts: string[] = []
              parts.push(`# ${detail.name || agentMemoryKey}`)
              parts.push(
                '<!-- 可直接编辑本文件。修改会在下一条消息生效；注释不会发送给模型。 -->',
              )
              if (detail.Identity?.trim()) {
                parts.push(`\n## 身份\n${detail.Identity.trim()}`)
              }
              if (detail.Personality?.trim()) {
                parts.push(`\n## 性格\n${detail.Personality.trim()}`)
              }
              parts.push('\n## 底层设定')
              if (detail.description?.trim()) {
                parts.push(`角色定位：${detail.description.trim()}`)
              }
              parts.push('行为准则：')
              parts.push('- ')
              parts.push('边界：')
              parts.push('- ')
              if (detail.soul?.trim()) {
                parts.push(`\n## 人设\n${detail.soul.trim()}`)
              }
              parts.push('\n## 表达习惯')
              parts.push('<!-- 由对话和长期记忆逐步提炼，也可以手工调整。 -->')
              const initialSoul = parts.join('\n')
              await saveAgentMemory(memoryKey, initialSoul)
              snapshot.content = initialSoul
              console.log(`[Soul] 已从 agent 详情初始化 soul/${memoryKey}/SOUL.md`)
            }
          } catch (err) {
            console.warn('[Soul] 惰性初始化失败:', err)
          }
        }

        agentMemoryRef.current = {
          agentName: memoryKey,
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
