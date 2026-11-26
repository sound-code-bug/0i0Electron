import type { AiMessage, DialogueMessage } from "../data";

function messageKey(message: DialogueMessage): string {
  if (message.role === "user") {
    return `user:${message.text}`;
  }
  if (message.role === "narration") {
    return `narration:${message.text}`;
  }
  return `ai:${message.lines.join("\n")}`;
}

/**
 * 历史接口返回时，保留尚未被后端历史确认的本地乐观消息。
 *
 * 首条消息可能在历史请求返回前发出；如果直接替换消息列表，用户刚发送的
 * 气泡会被旧历史覆盖。这里优先使用服务端消息去重，只追加服务端尚未包含的
 * 负数临时 ID 消息。
 */
export function mergeLoadedDialogueMessages(
  loadedMessages: DialogueMessage[],
  localMessages: DialogueMessage[],
): DialogueMessage[] {
  const loadedCounts = new Map<string, number>();
  let latestLoadedTimestamp = 0;
  for (const message of loadedMessages) {
    const key = messageKey(message);
    loadedCounts.set(key, (loadedCounts.get(key) ?? 0) + 1);
    if (
      typeof message.timestamp === "number" &&
      Number.isFinite(message.timestamp)
    ) {
      latestLoadedTimestamp = Math.max(latestLoadedTimestamp, message.timestamp);
    }
  }

  // 乐观用户消息用负数 id；正在流式输出的 AI 气泡用 Date.now() 量级的正数 id，
  // 两者都还没被后端历史确认，必须一起保留，否则流式途中加载历史会把回复抹掉。
  const pendingMessages = localMessages.filter(
    (message) =>
      (typeof message.id === "number" && message.id < 0) ||
      (message.role !== "user" &&
        message.streaming === true &&
        (
          latestLoadedTimestamp === 0 ||
          typeof message.timestamp !== "number" ||
          message.timestamp > latestLoadedTimestamp
        )),
  );
  /*
   * 服务端历史里没有 elapsedMs（本地计时），直接替换会让刚生成完的
   * 「耗时」在同步那一刻消失。这里按消息内容把本地值迁移到服务端消息上，
   * 只有刷新页面/重新拉会话才回落到后端 metadata 里的 total_ms。
   */
  const localElapsed = new Map<string, number>();
  for (const message of localMessages) {
    if (message.role !== "ai") continue;
    const elapsed = (message as AiMessage).elapsedMs;
    if (typeof elapsed === "number" && Number.isFinite(elapsed)) {
      localElapsed.set(messageKey(message), elapsed);
    }
  }
  const merged = loadedMessages.map((message) => {
    if (message.role !== "ai") return message;
    const elapsed = localElapsed.get(messageKey(message));
    return typeof elapsed === "number"
      ? ({ ...(message as AiMessage), elapsedMs: elapsed } as DialogueMessage)
      : message;
  });
  for (const message of pendingMessages) {
    const key = messageKey(message);
    const matchedCount = loadedCounts.get(key) ?? 0;
    if (matchedCount > 0) {
      loadedCounts.set(key, matchedCount - 1);
      continue;
    }
    merged.push(message);
  }

  return merged;
}
