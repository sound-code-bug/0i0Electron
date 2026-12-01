/**
 * 灵魂提炼（Soul Distillation）。
 *
 * 每隔 N 轮对话，用模型从「旧 soul + Hermes 记忆事实」中提炼出精简的角色人设，
 * 整体覆写 soul/<Agent>/SOUL.md。保证灵魂文件始终是一页紧凑的人格定义。
 *
 * 触发时机：
 * - 自动：每 DISTILL_INTERVAL 轮对话后触发（默认 20 轮）
 * - 手动：UI 上的「提炼」按钮（调用 distillSoul）
 */
import { loadAgentMemory, saveAgentMemory } from '@/services/agent-memory'
import { clientFetch } from '@/services/api/index'
import { getAgentMemories } from '@/services/api/client-settings'
import { hermesMemory } from '@/services/hermes-memory'
import {
  clearContextCheckpoint,
  loadContextCheckpoint,
  saveContextCheckpoint,
} from '@/services/context-checkpoint'
import { resolveApiBaseURL } from '@/utils/request'

/** 每多少轮对话触发一次自动提炼（20 轮太久，角色的人格记忆长时间空窗） */
const DISTILL_INTERVAL = 8

/** 每个 agent 的对话轮次计数（内存，重启归零） */
const turnCounters = new Map<string, number>()

/** 获取当前轮次计数 */
export function getTurnCount(agentName: string): number {
  return turnCounters.get(agentName) ?? 0
}

/** 递增轮次并返回是否达到提炼阈值 */
export function tickTurn(agentName: string): boolean {
  const count = (turnCounters.get(agentName) ?? 0) + 1
  turnCounters.set(agentName, count)
  return count > 0 && count % DISTILL_INTERVAL === 0
}

/** 重置轮次计数（提炼完成后调用） */
export function resetTurnCount(agentName: string): void {
  turnCounters.set(agentName, 0)
}

/** API 基地址 */
const API_BASE_URL = resolveApiBaseURL()

export interface SoulDistillOptions {
  agentId?: number
  conversationId?: string
}

/**
 * 提炼 SOUL.md：结合旧 soul、本地事实和服务端长期记忆，生成稳定人格。
 *
 * @param agentName  agent 标识（用于读写 soul.md）
 * @param latestTurn 最新一轮对话（可选，追加到素材末尾）
 * @returns 提炼后的 soul 文本，同时已写入 soul.md
 */
export async function distillSoul(
  agentName: string,
  latestTurn?: string,
  options: SoulDistillOptions = {},
): Promise<string> {
  const snapshot = await loadAgentMemory(agentName)
  const currentSoul = snapshot?.content?.trim() ?? ''

  // 从 Hermes 记忆引擎获取已提取的事实作为提炼素材
  let factsText = ''
  try {
    const facts = await hermesMemory.load()
    if (facts.length > 0) {
      factsText = facts
        .sort((a, b) => b.referenceCount - a.referenceCount)
        .slice(0, 30)
        .map((f) => ` - [${f.category}] ${f.content}`)
        .join('\n')
    }
  } catch {
    // Hermes 记忆加载失败不阻塞提炼
  }

  let serverFactsText = ''
  if (options.agentId && options.agentId > 0) {
    try {
      const response = await getAgentMemories({
        agentId: options.agentId,
        pageSize: 80,
      })
      const items = response.data?.items ?? []
      serverFactsText = items
        .filter((item) => item.memoryKey !== 'relationship_state')
        .sort((left, right) => right.importance - left.importance)
        .slice(0, 40)
        .map((item) => {
          const source =
            item.memoryKey === 'agent_learning'
              ? 'Agent 已学习知识'
              : '用户长期记忆'
          return ` - [${source}/${item.category}] ${item.content}`
        })
        .join('\n')
    } catch {
      // 服务端长期记忆加载失败时仍可只使用本地素材
    }
  }

  // 上次提炼失败留下的 checkpoint：把未消化的原始素材拼进本次输入，避免信息丢失
  const pendingCheckpoint = await loadContextCheckpoint(agentName)

  // 没有素材就跳过（checkpoint 本身也算素材）
  if (
    !factsText &&
    !serverFactsText &&
    !latestTurn &&
    !currentSoul &&
    !pendingCheckpoint?.rawTurn
  ) {
    console.log('[SoulDistill] 无素材可提炼，跳过')
    return ''
  }

  const parts: string[] = []
  if (pendingCheckpoint?.rawTurn) {
    parts.push('【上次提炼失败保留的原始对话】\n' + pendingCheckpoint.rawTurn.slice(0, 3000))
  }
  if (currentSoul) {
    parts.push('【当前人设文档】\n' + currentSoul.slice(0, 5000))
  } else {
    parts.push('【当前人设文档】（空，首次提炼）')
  }
  if (factsText) {
    parts.push('【已提取的用户记忆事实】\n' + factsText.slice(0, 3000))
  }
  if (serverFactsText) {
    parts.push(
      '【服务端长期记忆与 Agent 学习成果】\n'
      + serverFactsText.slice(0, 6000),
    )
  }
  if (latestTurn) {
    parts.push('【最近一轮对话】\n' + latestTurn.slice(0, 2000))
  }
  parts.push(
    '\n请根据以上内容，输出更新后的人设文档。'
    + '\n只沉淀稳定的身份、价值观、性格、表达习惯和关系模式。'
    + '\n具体事件、临时状态、任务结果、URL 和知识细节继续留在长期记忆，'
    + '不要复制进 SOUL.md。',
  )

  const userPrompt = parts.join('\n\n')

  // 预压缩 checkpoint：提炼会覆写 SOUL.md，把原始素材先落盘。
  // 提炼成功就清除，失败/结果太短就保留，下次提炼带上重试。
  const checkpointFacts = (factsText ? factsText.split('\n') : [])
    .map((line) => line.trim())
    .filter(Boolean)
  // checkpoint 是累积的：上次失败留下的 rawTurn 若被本次覆盖会永久丢失，
  // 所以拼接保留（截断上限 8000，防止无限膨胀）。
  const mergedRawTurn = [
    pendingCheckpoint?.rawTurn ?? '',
    latestTurn ?? '',
  ].filter(Boolean).join('\n\n').slice(0, 8000)
  await saveContextCheckpoint({
    agentKey: agentName,
    turn: getTurnCount(agentName),
    createdAt: new Date().toISOString(),
    rawTurn: mergedRawTurn,
    factsSnapshot: checkpointFacts,
  })

  try {
    // 用专门的提炼接口：走 /client/chat 会把这段提示词当成用户消息写进会话，
    // 用户就会在聊天里看到一整份人设文档。
    const response = await clientFetch(API_BASE_URL + '/client/soul/distill', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        agent_id: options.agentId,
        prompt: userPrompt,
      }),
    })

    if (!response.ok) {
      console.warn('[SoulDistill] API 请求失败:', response.status)
      return currentSoul
    }

    const data = await response.json()
    const newSoul = String(data?.data?.content ?? '').trim().slice(0, 12000)

    if (!newSoul || newSoul.length < 10) {
      console.warn('[SoulDistill] 提炼结果太短，跳过覆写')
      return currentSoul
    }

    await saveAgentMemory(agentName, newSoul)
    await clearContextCheckpoint(agentName)
    resetTurnCount(agentName)
    // 同步到服务端托管：聊天请求不再传 client_soul，服务端组装提示词时自取。
    // 同步失败不阻塞提炼（本地文件仍是权威副本，下次提炼会重试同步）。
    if (options.agentId && options.agentId > 0) {
      try {
        const { syncAgentSoul } = await import('@/services/api/client-characters')
        await syncAgentSoul(options.agentId, newSoul)
      } catch (syncError) {
        console.warn('[SoulDistill] 服务端 SOUL 同步失败（本地已保存，下次提炼重试）:', syncError)
      }
    }
    console.log('[SoulDistill] 已提炼并覆写 soul/' + agentName + '/SOUL.md (' + newSoul.length + ' 字)')
    return newSoul
  } catch (error) {
    console.warn('[SoulDistill] 提炼失败:', error)
    return currentSoul
  }
}
