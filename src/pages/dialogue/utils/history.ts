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
  const localCostMeta = new Map<
    string,
    { elapsedMs?: number; remainingPoints?: number }
  >();
  for (const message of localMessages) {
    if (message.role !== "ai") continue;
    const aiMessage = message as AiMessage;
    const elapsed = aiMessage.elapsedMs;
    const remainingPoints = aiMessage.remainingPoints;
    if (
      (typeof elapsed === "number" && Number.isFinite(elapsed)) ||
      (typeof remainingPoints === "number" && Number.isFinite(remainingPoints))
    ) {
      localCostMeta.set(messageKey(message), {
        ...(typeof elapsed === "number" && Number.isFinite(elapsed)
          ? { elapsedMs: elapsed }
          : {}),
        ...(typeof remainingPoints === "number" &&
        Number.isFinite(remainingPoints)
          ? { remainingPoints }
          : {}),
      });
    }
  }
  const merged = loadedMessages.map((message) => {
    if (message.role !== "ai") return message;
    const localCost = localCostMeta.get(messageKey(message));
    if (!localCost) return message;
    const aiMessage = message as AiMessage;
    return {
      ...aiMessage,
      // 服务端新版本会从 metadata 带回余额；旧数据则沿用完成瞬间的本地值。
      ...(aiMessage.elapsedMs === undefined && localCost.elapsedMs !== undefined
        ? { elapsedMs: localCost.elapsedMs }
        : {}),
      ...(aiMessage.remainingPoints === undefined &&
      localCost.remainingPoints !== undefined
        ? { remainingPoints: localCost.remainingPoints }
        : {}),
    } as DialogueMessage;
  });
  /**
   * 未落库的消息按时间戳插回原位，不能一律追加到末尾。
   *
   * 失败的用户发言（比如超长被服务端拒绝）不会进历史，如果直接 push 到
   * merged 末尾，它会从「发送时的位置」掉到后续 AI 回复的下面——用户看到的就是
   * 「回复完之后我那条消息跑下去了」。
   */
  const insertByTimestamp = (list: DialogueMessage[], message: DialogueMessage) => {
    const stamp = typeof message.timestamp === "number" ? message.timestamp : NaN;
    if (!Number.isFinite(stamp)) {
      list.push(message);
      return;
    }
    let insertAt = list.length;
    for (let index = 0; index < list.length; index += 1) {
      const other = list[index].timestamp;
      if (typeof other === "number" && Number.isFinite(other) && other > stamp) {
        insertAt = index;
        break;
      }
    }
    list.splice(insertAt, 0, message);
  };

  for (const message of pendingMessages) {
    const key = messageKey(message);
    const matchedCount = loadedCounts.get(key) ?? 0;
    if (matchedCount > 0) {
      loadedCounts.set(key, matchedCount - 1);
      continue;
    }
    insertByTimestamp(merged, message);
  }

  return merged;
}
