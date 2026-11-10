/**
 * 自评标签：让模型在回复末尾附一段自己的情绪评估，客户端解析后回写人格状态。
 *
 * 为什么不靠关键词猜用户的话：那只能反映「用户说了什么」，
 * 反映不了「她经历了这一轮之后是什么感受」。自评是模型对自己这一轮的内省。
 *
 * 格式（一行，尽量短，省输出 token）：
 *   <self_eval>{"valence":0.3,"arousal":0.1,"emotion":"affection","intensity":0.6}</self_eval>
 */

export interface SelfReport {
  /** -1..1 这一轮的情绪倾向 */
  valence?: number
  /** -1..1 唤醒度 */
  arousal?: number
  /** 主导情绪，取值与引擎的 EmotionKind 一致 */
  emotion?: string
  /** 0..1 强度 */
  intensity?: number
}

const TAG = /<self_eval>([\s\S]*?)<\/self_eval>/i
const OPEN_TAG = /<self_eval>[\s\S]*$/i

/**
 * 给模型的指令：要求它在回复末尾附一行自评。
 * 和正文一起流式输出，客户端解析后剥离，不展示给用户。
 */
export const SELF_REPORT_INSTRUCTION = [
  '回复的最后另起一行，输出一行自评（不要解释、不要代码块）：',
  '<self_eval>{"valence":0.3,"arousal":0.1,"emotion":"affection","intensity":0.6}</self_eval>',
  'valence/arousal 取 -1..1，intensity 取 0..1；emotion 从 joy/affection/calm/curious/excited/proud/shy/lonely/sad/annoyed/anxious/tired 里选一个。',
  '这行只给你自己看，不会展示给用户；不要因为自评改变回复内容。',
].join('\n')

function clampRange(value: unknown, min: number, max: number): number | undefined {
  const num = Number(value)
  if (!Number.isFinite(num)) return undefined
  return Math.min(max, Math.max(min, num))
}

/**
 * 从回复里取出自评并返回剥离后的正文。
 * 流式过程中标签可能只写了一半，用 `streaming` 把未闭合的尾巴也切掉。
 */
export function parseSelfReport(
  text: string,
  options: { streaming?: boolean } = {},
): { clean: string; report: SelfReport | null } {
  if (!text) return { clean: '', report: null }

  const matched = text.match(TAG)
  let report: SelfReport | null = null

  if (matched) {
    try {
      const raw = JSON.parse(matched[1]) as Record<string, unknown>
      report = {
        valence: clampRange(raw.valence, -1, 1),
        arousal: clampRange(raw.arousal, -1, 1),
        emotion:
          typeof raw.emotion === 'string' && raw.emotion.trim()
            ? raw.emotion.trim()
            : undefined,
        intensity: clampRange(raw.intensity, 0, 1),
      }
    } catch {
      report = null
    }
  }

  // 必须全局替换：模型偶尔会连写两个自评标签，
  // 只替换第一个会让第二个以字面量漏进气泡正文。
  let clean = text.replace(/<self_eval>[\s\S]*?<\/self_eval>/gi, '')
  if (options.streaming) {
    // 还没闭合：把从 <self_eval> 开始的内容全部去掉，避免闪一下
    clean = clean.replace(OPEN_TAG, '')
  }

  return { clean: clean.trim(), report }
}

/** 只取正文，用于渲染层（历史消息里也可能带着标签） */
export function stripSelfReport(text: string): string {
  return parseSelfReport(text).clean
}
