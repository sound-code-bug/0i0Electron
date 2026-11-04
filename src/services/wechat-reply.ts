/**
 * 微信回复分条工具。
 *
 * 微信里一条消息只能占一个气泡，整段长文挤在一条里可读性很差。
 * 这里按句子拆分（句末标点 。！？!?… 为界，保留引号/括号），
 * 由调用方逐条发送，看起来就是连续几个气泡。
 */
export const WECHAT_REPLY_MAX_PARTS = 6

/** 句末标点（含省略号、感叹问号）后跟可选的收尾引号/括号 */
const SENTENCE_PATTERN = /[^。！？!?…]+[。！？!?…]+[”’」』）)]*|[^。！？!?…]+$/g

function toSentences(block: string): string[] {
  const sentences: string[] = []
  for (const line of block.split(/\n+/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const matched = trimmed.match(SENTENCE_PATTERN)
    if (!matched) {
      sentences.push(trimmed)
      continue
    }
    for (const sentence of matched) {
      const text = sentence.trim()
      if (text) sentences.push(text)
    }
  }
  return sentences
}

export function splitWechatReply(text: string): string[] {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim()
  if (!normalized) return []

  // 先按空行分段落（保留「一段一句」的语义），段内再按句子拆
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)

  const sentences: string[] = []
  for (const paragraph of paragraphs) {
    const list = toSentences(paragraph)
    if (list.length > 0) sentences.push(...list)
  }

  const parts = sentences.length > 0 ? sentences : [normalized]
  if (parts.length <= WECHAT_REPLY_MAX_PARTS) return parts

  // 超过上限：前面单发，剩下的合并进最后一条，避免刷屏。
  return [
    ...parts.slice(0, WECHAT_REPLY_MAX_PARTS - 1),
    parts.slice(WECHAT_REPLY_MAX_PARTS - 1).join(''),
  ]
}
