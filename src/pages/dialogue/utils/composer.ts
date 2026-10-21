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

export function getComposerPlaceholder({
  isGroup,
  isStory,
  identityName,
  responderName,
}: ComposerPlaceholderOptions) {
  if (isGroup) return "对全体成员说…";
  if (isStory) return "或自由说点什么，影响剧情走向…";
  return `以「${identityName || "你"}」的身份对 ${responderName || "角色"} 说…`;
}