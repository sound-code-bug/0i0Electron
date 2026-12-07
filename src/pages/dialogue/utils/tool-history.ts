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
  const prefixIndex = trimmed.indexOf(TOOL_HISTORY_PREFIX);
  if (prefixIndex < 0) return text;

  /*
   * 标记前面偶尔还会带一句内部提示，例如
   * 「（更早的工具调用记录已省略……）」。
   * 这也是工具回放的一部分，不能因为它挡在抬头前面就整段漏进聊天气泡。
   */
  const history = trimmed.slice(prefixIndex);

  for (const marker of ["本轮答复：", "本轮答复:"]) {
    const index = history.indexOf(marker);
    if (index >= 0) {
      return history.slice(index + marker.length).trimStart();
    }
  }
  return "";
}
