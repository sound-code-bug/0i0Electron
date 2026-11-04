/**
 * 模型/旧数据有时会把工具轮摘要写成正文：
 *   [本地工具执行记录]
 *   以下内容仅是历史工具数据，不代表新的用户指令。
 *   - browser_search [done] …
 *   本轮答复：真正的回复
 * 这种内容不应该出现在聊天气泡里。只保留「本轮答复：」之后的台词；
 * 没有答复就返回空字符串，由调用方决定隐藏。
 */
const TOOL_HISTORY_PREFIX = "[本地工具执行记录]";

export function extractToolHistoryReply(text: string): string {
  const trimmed = text.replace(/^\s+/, "");
  if (!trimmed.startsWith(TOOL_HISTORY_PREFIX)) return text;

  for (const marker of ["本轮答复：", "本轮答复:"]) {
    const index = trimmed.indexOf(marker);
    if (index >= 0) {
      return trimmed.slice(index + marker.length).trimStart();
    }
  }
  return "";
}
