interface ComposerPlaceholderOptions {
  isGroup: boolean;
  isStory: boolean;
  identityName: string;
  responderName?: string;
}

export function appendInputText(value: string, addition: string) {
  return `${value}${addition}`;
}

export function buildOutgoingMessage(text: string, attachmentName: string) {
  const normalized = text.trim();
  if (!attachmentName) return normalized;
  // 只发附件时避免消息以空行开头。
  return normalized ? `${normalized}\n\n[附件] ${attachmentName}` : `[附件] ${attachmentName}`;
}

/**
 * 把发送时拼在正文里的「[附件] 文件名」标记拆出来。
 *
 * 标记是给后端和模型看的，不应该出现在气泡正文里：
 * - 乐观消息自己带着 attachments 字段，正文再显示一遍就是重复；
 * - 刷新后历史消息只剩正文，需要根据标记还原出文件卡片。
 */
export function splitAttachmentMarkers(content: string): {
  text: string;
  files: string[];
} {
  const files: string[] = [];
  const text = String(content ?? "")
    .replace(/\s*\[附件\]\s*([^[\]\n]*)/g, (_match, raw: string) => {
      String(raw ?? "")
        .split("、")
        .map((name) => name.trim())
        .filter(Boolean)
        .forEach((name) => files.push(name));
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text, files };
}

export function getComposerPlaceholder({
  isGroup,
  isStory,
  identityName,
  responderName,
}: ComposerPlaceholderOptions) {
  if (isGroup) {
    return `以「${identityName || "你"}」的身份对 ${responderName || "全体成员"} 说…`;
  }
  if (isStory) return "或自由说点什么，影响剧情走向…";
  return `以「${identityName || "你"}」的身份对 ${responderName || "角色"} 说…`;
}
