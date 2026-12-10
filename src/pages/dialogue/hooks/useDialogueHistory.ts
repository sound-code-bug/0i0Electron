import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useNavigate } from "react-router-dom";
import { getClientToken } from "@/services/api";
import {
  getConversationMessages,
  type ChatMessage,
} from "@/services/api/client-chat";
import type { DialogueConversation, DialogueMessage } from "../data";
import {
  dialogueMessageKey,
  endDialogueStreaming,
  toDialogueMessages,
  toStoryChoices,
} from "../utils/dialogue-data";
import { mergeLoadedDialogueMessages } from "../utils/history";

import {
  loadCachedMessages,
  saveCachedMessages,
} from "@/services/message-cache";

/**
 * 首次进入和每次向上分页都按 50 条原始消息取。
 *
 * 不能用 20：分页按「原始行」计数，而工具调用密集的会话里，后端会把
 * 空正文的 assistant + 工具记录合并成工具轮，20 行经常只剩 3~5 个可见气泡，
 * 连一屏都铺不满（容器不可滚动 → 用户滚不动也触发不了加载）。
 * 50 行在绝大多数会话里能直接铺满首屏，再配合时间线的自动补页兜底。
 */
const HISTORY_PAGE_SIZE = 50;

export interface ConversationHistoryState {
  loaded: boolean;
  loading: boolean;
  loadingOlder: boolean;
  hasMore: boolean;
  nextBeforeId: number | null;
  /** 最后一次从接口拉取的时间（本地缓存的新鲜度依据） */
  fetchedAt?: number;
  /**
   * 首屏历史连续失败次数。
   *
   * 历史接口偶发超时后，页面以前会停在「没有消息、也没有 loading」的状态，
   * 直到用户发消息触发另一条后台同步才恢复。页面据此做有上限的指数退避重试。
   */
  failureCount?: number;
}

interface HistoryBubbleBatch {
  messages: ChatMessage[];
  hasMore: boolean;
  nextBeforeId: number | null;
}

const EMPTY_HISTORY_STATE: ConversationHistoryState = {
  loaded: false,
  loading: false,
  loadingOlder: false,
  hasMore: false,
  nextBeforeId: null,
};

function mergeRawMessages(
  ...groups: Array<ChatMessage[] | undefined>
): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const group of groups) {
    for (const message of group ?? []) {
      byId.set(message.id, message);
    }
  }
  return [...byId.values()].sort((left, right) => left.id - right.id);
}

/**
 * 把「比本地更新」的服务端消息并入时间线。
 *
 * 轮询可能和当前回合并发：本回合的用户气泡还是本地乐观消息（负 id），
 * 服务端这个时候已经把同一条落库了；直接 append 就会让同一句话出现两次。
 * 所以这里做两件事：
 * 1. 按文本找到本地乐观用户消息，用服务端版本原地替换，而不是追加；
 * 2. 服务端工具轮里的 tool_call_id 本地已经有卡片了，就不再追加第二张。
 *
 * 返回 null 表示没有需要并入的内容。
 */
function mergeNewerDialogueMessages(
  localMessages: DialogueMessage[],
  incoming: DialogueMessage[],
): DialogueMessage[] | null {
  const existingKeys = new Set(localMessages.map(dialogueMessageKey));

  const pendingUserIndex = new Map<string, number>();
  const localToolIds = new Set<string>();
  localMessages.forEach((message, index) => {
    if (message.role === "user" && message.id < 0) {
      pendingUserIndex.set(message.text.trim(), index);
      return;
    }
    if (message.role !== "ai" || !Array.isArray(message.tools)) return;
    for (const tool of message.tools) {
      if (tool.id) localToolIds.add(tool.id);
    }
  });

  const replacements = new Map<number, DialogueMessage>();
  const appended: DialogueMessage[] = [];
  for (const item of incoming) {
    if (existingKeys.has(dialogueMessageKey(item))) continue;

    if (item.role === "user") {
      const text = item.text.trim();
      const pendingIndex = pendingUserIndex.get(text);
      if (pendingIndex !== undefined) {
        replacements.set(pendingIndex, item);
        pendingUserIndex.delete(text);
        continue;
      }
    }

    if (
      item.role === "ai" &&
      Array.isArray(item.tools) &&
      item.tools.length > 0 &&
      item.tools.some((tool) => tool.id && localToolIds.has(tool.id))
    ) {
      // 同一批工具调用已经在本地卡片里了，只等 turn 结束时统一校正状态。
      continue;
    }

    appended.push(item);
  }

  if (replacements.size === 0 && appended.length === 0) return null;
  const merged = localMessages.map(
    (message, index) => replacements.get(index) ?? message,
  );
  return [...merged, ...appended];
}

interface UseDialogueHistoryOptions {
  activeId: string;
  setActiveId: Dispatch<SetStateAction<string>>;
  setConversations: Dispatch<SetStateAction<DialogueConversation[]>>;
}

export function useDialogueHistory({
  activeId,
  setActiveId,
  setConversations,
}: UseDialogueHistoryOptions) {
  const navigate = useNavigate();
  const [historyStates, setHistoryStates] = useState<
    Record<string, ConversationHistoryState>
  >({});
  const historyStatesRef = useRef<Record<string, ConversationHistoryState>>({});
  const historyRequestSeqRef = useRef<Record<string, number>>({});
  const historyBatchInFlightRef = useRef<
    Map<string, Promise<HistoryBubbleBatch>>
  >(new Map());
  const rawMessagesByConversationRef = useRef<Map<string, ChatMessage[]>>(
    new Map(),
  );
  const activatedHistoryRef = useRef<Set<string>>(new Set());

  const updateHistoryState = useCallback(
    (conversationId: string, patch: Partial<ConversationHistoryState>) => {
      const previous =
        historyStatesRef.current[conversationId] ?? EMPTY_HISTORY_STATE;
      const next = {
        ...historyStatesRef.current,
        [conversationId]: { ...previous, ...patch },
      };
      historyStatesRef.current = next;
      setHistoryStates(next);
    },
    [],
  );

  const replaceConversationMessages = useCallback(
    (conversationId: string, sourceMessages: ChatMessage[]) => {
      const choices = toStoryChoices(sourceMessages);
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: mergeLoadedDialogueMessages(
                  toDialogueMessages(sourceMessages, conversation.agentId),
                  conversation.messages,
                ),
                ...(conversation.type === "story"
                  ? {
                      scene: {
                        ...conversation.scene,
                        choices,
                      },
                    }
                  : {}),
              }
            : conversation,
        ),
      );
    },
    [setConversations],
  );

  const fetchHistoryBubbleBatch = useCallback(
    async (
      conversationId: string,
      beforeId?: number,
    ): Promise<HistoryBubbleBatch> => {
      const requestKey = `${conversationId}:${beforeId ?? "initial"}`;
      const inFlight = historyBatchInFlightRef.current.get(requestKey);
      if (inFlight) return inFlight;

      const task = (async (): Promise<HistoryBubbleBatch> => {
        const response = await getConversationMessages(conversationId, {
          limit: HISTORY_PAGE_SIZE,
          before_id: beforeId,
        });
        if (response.status !== 200) {
          throw new Error(response.info || "加载对话消息失败");
        }

        const rows = response.data?.messages ?? [];
        const hasMore =
          response.data?.has_more ?? rows.length === HISTORY_PAGE_SIZE;
        const nextBeforeId =
          response.data?.next_before_id ??
          (typeof rows[0]?.id === "number" ? rows[0].id : null);

        return {
          messages: rows,
          hasMore,
          nextBeforeId,
        };
      })();

      historyBatchInFlightRef.current.set(requestKey, task);
      try {
        return await task;
      } finally {
        if (historyBatchInFlightRef.current.get(requestKey) === task) {
          historyBatchInFlightRef.current.delete(requestKey);
        }
      }
    },
    [],
  );

  const loadConversationHistory = useCallback(
    async (conversationId: string, beforeId?: number): Promise<boolean> => {
      if (!conversationId || !getClientToken()) return false;
      if (!activatedHistoryRef.current.has(conversationId)) return false;

      const current =
        historyStatesRef.current[conversationId] ?? EMPTY_HISTORY_STATE;
      const initial = beforeId === undefined;
      if (current.loading || current.loadingOlder) return false;
      if (initial && current.loaded) return true;
      if (!initial && (!current.loaded || !current.hasMore)) return false;

      const seq = (historyRequestSeqRef.current[conversationId] ?? 0) + 1;
      historyRequestSeqRef.current[conversationId] = seq;

      // 向上分页先查本地原始消息。缓存里如果已经有更早记录，
      // 直接插入，不访问网络；本地覆盖不足时才回落到云端接口。
      if (!initial && beforeId !== undefined) {
        const cached = await loadCachedMessages(conversationId);
        // 期间可能被清空/删除：序号变了就别再把旧消息插回列表
        if (historyRequestSeqRef.current[conversationId] !== seq) return false;
        const raw = mergeRawMessages(
          rawMessagesByConversationRef.current.get(conversationId),
          cached?.rawMessages,
        );
        if (raw.length > 0) {
          rawMessagesByConversationRef.current.set(conversationId, raw);
        }
        const localOlder = raw
          .filter((message) => message.id < beforeId)
          .slice(-HISTORY_PAGE_SIZE);
        if (localOlder.length > 0) {
          const oldestLocalId = localOlder[0]?.id ?? beforeId;
          const hasOlderLocally = raw.some(
            (message) => message.id < oldestLocalId,
          );
          setConversations((currentConversations) =>
            currentConversations.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;
              const olderMessages = toDialogueMessages(
                localOlder,
                conversation.agentId,
              );
              const existingKeys = new Set(
                conversation.messages.map(dialogueMessageKey),
              );
              const uniqueOlder = olderMessages.filter(
                (item) => !existingKeys.has(dialogueMessageKey(item)),
              );
              return uniqueOlder.length > 0
                ? {
                    ...conversation,
                    messages: [...uniqueOlder, ...conversation.messages],
                  }
                : conversation;
            }),
          );
          updateHistoryState(conversationId, {
            nextBeforeId: oldestLocalId,
            hasMore: hasOlderLocally || Boolean(cached?.hasMore),
          });
          return true;
        }
      }

      updateHistoryState(
        conversationId,
        initial ? { loading: true } : { loadingOlder: true },
      );

      let showedCachedMessages = false;
      try {
        // 先用本地加密缓存出首屏，再在后台请求服务端校正。
        if (initial) {
          const cached = await loadCachedMessages(conversationId);
          if (historyRequestSeqRef.current[conversationId] !== seq) return false;
          if (cached && cached.messages.length > 0) {
            if (cached.rawMessages?.length) {
              rawMessagesByConversationRef.current.set(
                conversationId,
                mergeRawMessages(
                  rawMessagesByConversationRef.current.get(conversationId),
                  cached.rawMessages,
                ),
              );
            }
            /*
             * 缓存是首屏快照，服务端历史还在后台请求。
             * 此时不能把 running 工具立即判成“已中断”：用户上一秒刚看到工具
             * 正在执行，下一秒缓存恢复却先闪一条失败，而服务端结果通常马上
             * 就会把这条状态纠正回来。这里只结束流式光标，工具状态等服务端
             * 历史校正；只有校正请求失败时才在 catch 里统一收口。
             */
            const cachedMessages = endDialogueStreaming(cached.messages, true);
            showedCachedMessages = true;
            setConversations((currentConversations) =>
              currentConversations.map((conversation) =>
                conversation.id === conversationId
                  ? {
                      ...conversation,
                      /*
                       * 缓存回来时页面可能已经发出了新消息并开始执行工具。
                       * 这里直接覆盖会把本轮用户气泡和流式工具轮暂时抹掉：
                       * 等历史同步重新带回内容时，工具轮就可能落在用户消息前面。
                       * 缓存只负责补首屏，仍需保留尚未落库的本地气泡。
                       */
                      messages: mergeLoadedDialogueMessages(
                        cachedMessages,
                        conversation.messages,
                      ),
                    }
                  : conversation,
              ),
            );
            updateHistoryState(conversationId, {
              loaded: true,
              loading: false,
              hasMore: cached.hasMore,
              nextBeforeId: cached.nextBeforeId,
              fetchedAt: cached.fetchedAt,
            });
            // 缓存只负责首屏。历史接口必须继续请求并在后台静默校正，
            // 否则一旦缓存里写入过错误的工具/消息合并顺序，过期前刷新也会一直复现。
            updateHistoryState(conversationId, { loading: true });
          }
        }

        const page = await fetchHistoryBubbleBatch(conversationId, beforeId);
        if (historyRequestSeqRef.current[conversationId] !== seq) return false;

        const sourceMessages = page.messages;
        const mergedRaw = mergeRawMessages(
          rawMessagesByConversationRef.current.get(conversationId),
          sourceMessages,
        );
        rawMessagesByConversationRef.current.set(conversationId, mergedRaw);
        // 只更新原始消息与分页游标：首屏气泡由页面按 messages 变化统一落盘，
        // 这里传空数组会把上一版可用缓存覆盖掉，导致下次打开无法秒开。
        void saveCachedMessages(conversationId, {
          rawMessages: mergedRaw,
          fetchedAt: Date.now(),
          hasMore: page.hasMore,
          nextBeforeId: page.nextBeforeId,
        });
        /*
         * 缓存只用来抢首屏，不能拿它当展示结果的最终依据。
         *
         * 原始消息相同并不代表 `messages` 一定仍然正确：旧版本、工具轮合并规则
         * 变化或一次中断写入，都可能让缓存里的气泡顺序与当前转换逻辑不一致。
         * 首屏接口回来后始终按服务端原始消息重建一次；尚未落库的本地消息由
         * mergeLoadedDialogueMessages 按时间戳插回，不会丢掉用户刚发的内容。
         */
        if (initial) {
          replaceConversationMessages(conversationId, sourceMessages);
        } else if (sourceMessages.length > 0) {
          setConversations((currentConversations) =>
            currentConversations.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;
              const olderMessages = toDialogueMessages(
                sourceMessages,
                conversation.agentId,
              );
              const existingKeys = new Set(
                conversation.messages.map(dialogueMessageKey),
              );
              const uniqueOlder = olderMessages.filter(
                (item) => !existingKeys.has(dialogueMessageKey(item)),
              );
              return uniqueOlder.length > 0
                ? {
                    ...conversation,
                    messages: [...uniqueOlder, ...conversation.messages],
                  }
                : conversation;
            }),
          );
        }

        const oldestId = sourceMessages[0]?.id;
        updateHistoryState(conversationId, {
          loaded: true,
          hasMore:
            page.hasMore,
          nextBeforeId:
            page.nextBeforeId ??
            (typeof oldestId === "number" ? oldestId : null),
          failureCount: 0,
          ...(initial ? { fetchedAt: Date.now() } : {}),
        });
        return initial || sourceMessages.length > 0;
      } catch {
        if (initial) {
          if (showedCachedMessages) {
            setConversations((currentConversations) =>
              currentConversations.map((conversation) =>
                conversation.id === conversationId
                  ? {
                      ...conversation,
                      messages: endDialogueStreaming(conversation.messages),
                    }
                  : conversation,
              ),
            );
          }
          const latest =
            historyStatesRef.current[conversationId] ?? EMPTY_HISTORY_STATE;
          updateHistoryState(conversationId, {
            failureCount: (latest.failureCount ?? 0) + 1,
          });
        }
        return false;
      } finally {
        updateHistoryState(
          conversationId,
          initial ? { loading: false } : { loadingOlder: false },
        );
      }
    },
    [
      replaceConversationMessages,
      fetchHistoryBubbleBatch,
      setConversations,
      updateHistoryState,
    ],
  );

  /**
   * 丢弃某个会话在内存里的历史（分页游标 + 原始消息）。
   *
   * 清空聊天记录 / 删除会话后必须调用：否则 `nextBeforeId` 还停在旧位置，
   * 而 `rawMessagesByConversationRef` 里仍留着已删除的原始消息，用户再往上
   * 翻一页时本地分页会把这些“已清空”的消息重新插回列表。
   * 同时推进请求序号，让仍在飞的首屏/分页响应作废。
   */
  const resetConversationHistory = useCallback((conversationId: string) => {
    if (!conversationId) return;
    historyRequestSeqRef.current[conversationId] =
      (historyRequestSeqRef.current[conversationId] ?? 0) + 1;
    rawMessagesByConversationRef.current.delete(conversationId);
    if (!(conversationId in historyStatesRef.current)) return;
    const next = { ...historyStatesRef.current };
    delete next[conversationId];
    historyStatesRef.current = next;
    setHistoryStates(next);
  }, []);

  /**
   * 只追加「比本地更新的消息」，用于刷新/断流后的补拉。
   *
   * 页面刷新会直接拆掉正在跑的 SSE，但服务端的工具循环有
   * ignore_user_abort，会继续把这一轮跑完并落库。刷新后前端只拿到
   * 那一刻的历史快照，后续落库的消息再没有任何通道送达，界面就停在
   * 「行，我进后端翻翻」这种中间态，看起来像断线。
   *
   * 这里不做分页、不覆盖已有气泡，只按 id 取出比本地最新一条更新的消息
   * 追加进去，因此重复调用是幂等的，也不会把已删除/已编辑的旧内容带回。
   */
  const appendNewerMessages = useCallback(
    async (conversationId: string): Promise<boolean> => {
      if (!conversationId || !getClientToken()) return false;
      const raw =
        rawMessagesByConversationRef.current.get(conversationId) ?? [];
      const newestKnownId = raw.reduce(
        (max, message) => (message.id > max ? message.id : max),
        0,
      );
      /*
       * 不复用 50 行的首屏批次：刷新后服务端可能已经又写了十几条工具轮，
       * 50 行原始记录经常装不下「刷新点之后」的全部内容，中间就会断层。
       * 这里按接口上限取，保证跨度足够覆盖一整轮长任务。
       */
      const response = await getConversationMessages(conversationId, {
        limit: 100,
      });
      if (response.status !== 200) return false;
      const rows = response.data?.messages ?? [];
      const newer = rows.filter(
        (message) => message.id > newestKnownId,
      );
      if (newer.length === 0) return false;

      rawMessagesByConversationRef.current.set(
        conversationId,
        mergeRawMessages(raw, newer),
      );
      setConversations((currentConversations) =>
        currentConversations.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          const incoming = toDialogueMessages(newer, conversation.agentId);
          const merged = mergeNewerDialogueMessages(
            conversation.messages,
            incoming,
          );
          if (merged === null) return conversation;
          return { ...conversation, messages: merged };
        }),
      );
      return true;
    },
    [fetchHistoryBubbleBatch],
  );

  /**
   * 确保某个会话已经进入历史加载状态。
   *
   * 点击会话和按 URL 深链会走两条不同路径；以前只有前者调用
   * `activateConversation`，后者一旦漏掉这一步，历史请求会被激活门禁静默拦下。
   */
  const ensureConversationHistory = useCallback(
    (conversationId: string): Promise<boolean> => {
      if (!conversationId) return Promise.resolve(false);
      activatedHistoryRef.current.add(conversationId);
      return loadConversationHistory(conversationId);
    },
    [loadConversationHistory],
  );

  const activateConversation = useCallback(
    (conversationId: string) => {
      if (!conversationId) return;

      setActiveId(conversationId);
      navigate(`/dialogue?uuid=${encodeURIComponent(conversationId)}`, {
        replace: true,
      });
      void ensureConversationHistory(conversationId);
    },
    [ensureConversationHistory, navigate, setActiveId],
  );

  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    if (!activeId) return false;
    const state = historyStatesRef.current[activeId] ?? EMPTY_HISTORY_STATE;
    if (!state.loaded || !state.hasMore || state.nextBeforeId === null) {
      return false;
    }
    return loadConversationHistory(activeId, state.nextBeforeId);
  }, [activeId, loadConversationHistory]);

  return {
    historyStates,
    activateConversation,
    ensureConversationHistory,
    loadConversationHistory,
    loadOlderMessages,
    appendNewerMessages,
    resetConversationHistory,
  };
}
