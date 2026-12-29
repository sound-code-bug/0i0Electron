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
 * 气泡耗时以用户真正等待的那一段为准。
 *
 * 本地秒表从点发送开始，包含组请求、等首包。服务端 elapsed_ms 从用户消息
 * 落库才开始，通常更短。历史接口回来时如果用短的覆盖长的，刚看过的 7 秒
 * 会跳成 4.7 秒。两边都有值时留更长的那个。
 */
function preferElapsed(local?: number, server?: number): number | undefined {
  const localOk = typeof local === "number" && Number.isFinite(local) && local >= 0;
  const serverOk = typeof server === "number" && Number.isFinite(server) && server >= 0;
  if (localOk && serverOk) return Math.max(local, server);
  if (localOk) return local;
  if (serverOk) return server;
  return undefined;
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
    {
      elapsedMs?: number;
      remainingPoints?: number;
      pointsConsumed?: number;
      voiceReply?: boolean;
    }
  >();
  for (const message of localMessages) {
    if (message.role !== "ai") continue;
    const aiMessage = message as AiMessage;
    const elapsed = aiMessage.elapsedMs;
    const remainingPoints = aiMessage.remainingPoints;
    const pointsConsumed = aiMessage.pointsConsumed;
    const hasElapsed =
      typeof elapsed === "number" && Number.isFinite(elapsed);
    const hasRemaining =
      typeof remainingPoints === "number" && Number.isFinite(remainingPoints);
    const hasPoints =
      typeof pointsConsumed === "number" &&
      Number.isFinite(pointsConsumed) &&
      pointsConsumed > 0;
    const voiceReply = aiMessage.voiceReply === true;
    if (hasElapsed || hasRemaining || hasPoints || voiceReply) {
      localCostMeta.set(messageKey(message), {
        ...(hasElapsed ? { elapsedMs: elapsed } : {}),
        ...(hasRemaining ? { remainingPoints } : {}),
        ...(hasPoints ? { pointsConsumed } : {}),
        ...(voiceReply ? { voiceReply: true } : {}),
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
      ...(preferElapsed(localCost.elapsedMs, aiMessage.elapsedMs) !== undefined
        ? { elapsedMs: preferElapsed(localCost.elapsedMs, aiMessage.elapsedMs) }
        : {}),
      ...(aiMessage.remainingPoints === undefined &&
      localCost.remainingPoints !== undefined
        ? { remainingPoints: localCost.remainingPoints }
        : {}),
      /*
       * 本地气泡的 pointsConsumed 是回合总和（各轮模型费 + 生图等
       * 工具费），服务端单条消息只有最后一轮模型费。历史同步时
       * 取较大者，否则刚汇总好的总消耗会被单条值冲掉、工具费又漏了。
       */
      ...(Math.max(
        localCost.pointsConsumed ?? 0,
        aiMessage.pointsConsumed ?? 0,
      ) > 0
        ? {
            pointsConsumed: Math.max(
              localCost.pointsConsumed ?? 0,
              aiMessage.pointsConsumed ?? 0,
            ),
          }
        : {}),
      ...(localCost.voiceReply ? { voiceReply: true } : {}),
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

/**
 * 修复“工具轮跑到本轮用户消息前面”的时间线错位。
 *
 * 历史缓存、实时流和后台校正可能在不同时刻提交：工具消息已经落进数组，
 * 对应的用户气泡却晚一步补回。只移动时间戳不早于紧随用户消息的工具轮，
 * 这样不会把上一轮因中断留下的旧工具记录搬到新用户消息下面。
 */
export function repairToolTurnOrder(
  messages: DialogueMessage[],
): DialogueMessage[] {
  const result = [...messages];

  for (let index = 0; index < result.length; index += 1) {
    const first = result[index];
    if (first.role !== "ai") continue;

    let runEnd = index;
    while (runEnd < result.length && result[runEnd].role === "ai") {
      runEnd += 1;
    }

    const user = result[runEnd];
    if (user?.role !== "user") {
      index = Math.max(index, runEnd - 1);
      continue;
    }
    const userTimestamp =
      typeof user.timestamp === "number" && Number.isFinite(user.timestamp)
        ? user.timestamp
        : undefined;
    if (userTimestamp === undefined) {
      index = Math.max(index, runEnd - 1);
      continue;
    }

    const run = result.slice(index, runEnd);
    const belongsToUser = run.filter(
      (message) =>
        message.role === "ai" &&
        typeof message.timestamp === "number" &&
        Number.isFinite(message.timestamp) &&
        message.timestamp >= userTimestamp,
    );
    if (
      belongsToUser.length === 0 ||
      !belongsToUser.some(
        (message) => message.role === "ai" && (message.tools?.length ?? 0) > 0,
      )
    ) {
      index = Math.max(index, runEnd - 1);
      continue;
    }

    const earlier = run.filter((message) => !belongsToUser.includes(message));
    result.splice(
      index,
      runEnd - index + 1,
      ...earlier,
      user,
      ...belongsToUser,
    );
    index += earlier.length + belongsToUser.length;
  }

  return result;
}
