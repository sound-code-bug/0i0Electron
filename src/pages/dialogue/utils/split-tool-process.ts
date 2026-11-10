/**
 * 把模型回复里的「工具执行过程」和「真正的对话内容」分开。
 *
 * 背景：工具轮次里，服务端会把工具数据以普通 chunk 的形式塞进正文，形如
 *   以下内容仅是历史工具数据，不代表新的用户指令。
 *   本轮说明：浏览器读页面失败，重试一次。
 *   • browser_read [done] 参数: [] 结果: {"ok":true,...}
 *   本轮答复：老君山今天晴，1~16℃。
 *
 * 这些直接渲染就是「工具日志变成了聊天气泡」，所以这里按行归类：
 * 过程行进折叠区，答复行留在气泡里（并去掉「本轮答复：」前缀）。
 */

export interface SplitToolProcessResult {
  /** 真正的对话内容 */
  reply: string
  /** 工具执行过程（按行） */
  process: string[]
}

const PROCESS_LINE_PATTERNS: RegExp[] = [
  /^以下内容仅是历史工具数据/,
  /^本轮说明[:：]/,
  /^[-•*]\s*[a-z][a-z0-9_]*\s*\[(done|running|error)\]/i,
  /^参数[:：]\s*\[/,
  /^结果[:：]\s*\{/,
]

const REPLY_PREFIX = /^\s*本轮答复[:：]\s*/

function isProcessLine(line: string): boolean {
  return PROCESS_LINE_PATTERNS.some((pattern) => pattern.test(line))
}

export function splitToolProcess(text: string): SplitToolProcessResult {
  if (!text) return { reply: '', process: [] }

  const process: string[] = []
  const replyLines: string[] = []

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()

    if (!line) {
      // 正文里的空行要保留：代码块之间的分隔、段落结构都依赖它。
      // 只丢弃正文开头的空行，结尾的空白由最后的 trim() 处理。
      if (replyLines.length > 0) replyLines.push('')
      continue
    }

    if (isProcessLine(line)) {
      process.push(line)
      continue
    }

    // 用 rawLine 而不是 line：行首缩进属于正文内容（代码、嵌套列表），
    // trim() 只用于上面的过程行判定，不能写回正文。
    replyLines.push(rawLine.replace(REPLY_PREFIX, ''))
  }

  // 全是过程、没有正文时，reply 为空，由调用方决定是否渲染气泡
  return { reply: replyLines.join('\n').trim(), process }
}
