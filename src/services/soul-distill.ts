/**
 * 灵魂提炼（Soul Distillation）。
 *
 * 每隔 N 轮对话，用模型从「旧 soul + Hermes 记忆事实」中提炼出精简的角色人设，
 * 整体覆写 soul.md。保证 soul.md 始终是一页紧凑的人格定义，不会无限膨胀。
 *
 * 触发时机：
 * - 自动：每 DISTILL_INTERVAL 轮对话后触发（默认 20 轮）
 * - 手动：UI 上的「提炼」按钮（调用 distillSoul）
 */
import { loadAgentMemory, saveAgentMemory } from '@/services/agent-memory'
import { clientFetch } from '@/services/api/index'
import { hermesMemory } from '@/services/hermes-memory'

/** 每多少轮对话触发一次自动提炼 */
const DISTILL_INTERVAL = 20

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
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '/Api'

/**
 * 提炼 soul.md：用模型从旧 soul + Hermes 记忆事实中生成新的人格定义。
 *
 * @param agentName  agent 标识（用于读写 soul.md）
 * @param latestTurn 最新一轮对话（可选，追加到素材末尾）
 * @returns 提炼后的 soul 文本，同时已写入 soul.md
 */
export async function distillSoul(
  agentName: string,
  latestTurn?: string,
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

  // 没有素材就跳过
  if (!factsText && !latestTurn && !currentSoul) {
    console.log('[SoulDistill] 无素材可提炼，跳过')
    return ''
  }

  const parts: string[] = []
  if (currentSoul) {
    parts.push('【当前人设文档】\n' + currentSoul)
  } else {
    parts.push('【当前人设文档】（空，首次提炼）')
  }
  if (factsText) {
    parts.push('【已提取的用户记忆事实】\n' + factsText)
  }
  if (latestTurn) {
    parts.push('【最近一轮对话】\n' + latestTurn.slice(0, 2000))
  }
  parts.push('\n请根据以上内容，输出更新后的人设文档。')

  const userPrompt = parts.join('\n\n')

  try {
    const response = await clientFetch(API_BASE_URL + '/client/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: userPrompt,
        stream: 0,
        split_reply: 0,
        thinking_mode: 'disabled',
      }),
    })

    if (!response.ok) {
      console.warn('[SoulDistill] API 请求失败:', response.status)
      return currentSoul
    }

    const data = await response.json()
    const newSoul = (data?.data?.reply ?? data?.reply ?? '').trim()

    if (!newSoul || newSoul.length < 10) {
      console.warn('[SoulDistill] 提炼结果太短，跳过覆写')
      return currentSoul
    }

    await saveAgentMemory(agentName, newSoul)
    resetTurnCount(agentName)
    console.log('[SoulDistill] 已提炼并覆写 ' + agentName + '/soul.md (' + newSoul.length + ' 字)')
    return newSoul
  } catch (error) {
    console.warn('[SoulDistill] 提炼失败:', error)
    return currentSoul
  }
}
