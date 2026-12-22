/**
 * 思考过程只留一个念头。
 *
 * 模型常把「用户问了什么」「准备怎么答」「保持简短」写进同一段。
 * 那些是安排，不是想法。留下第一句真正的判断或感觉。
 */
export function visibleReasoning(text: string): string {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!value) return "";
  const thoughts = value
    .split(/(?<=[。！？])|\n+/u)
    .map((part) => part.trim())
    .filter((part) => part !== "" && !isReplyDirection(part));
  if (thoughts.length === 0) return "";
  const thought = thoughts[0].replace(/[。！？\s]+$/u, "");
  return thought === "" ? "" : `${thought}。`;
}

function isReplyDirection(sentence: string): boolean {
  const flat = sentence.replace(/\s+/g, "");
  return /^(?:用户问|用户说|但不要|不要|可以|保持|这个回答|顺着|回一句|接一句)/u.test(
    flat,
  ) || /符合角色|跳出角色|简短|一到两句|嘴硬|别解释|不要解释|这么回|(?:爸|妈|他|她|用户)说[「“"']/u.test(flat);
}
