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
import type { DialogueConversation } from "../data";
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

/** 首次进入和每次向上分页都严格获取 20 条原始消息。 */
const HISTORY_PAGE_SIZE = 20;

export interface ConversationHistoryState {
  loaded: boolean;
  loading: boolean;
  loadingOlder: boolean;
  hasMore: boolean;
  nextBeforeId: number | null;
  /** 最后一次从接口拉取的时间（本地缓存的新鲜度依据） */
  fetchedAt?: number;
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

      try {
        let cachedRawSnapshot: ChatMessage[] = [];
        let displayedFromCache = false;
        // 先用本地加密缓存出首屏；缓存还在有效期内就不再请求接口。
        if (initial) {
          const cached = await loadCachedMessages(conversationId);
          if (historyRequestSeqRef.current[conversationId] !== seq) return false;
          if (cached && cached.messages.length > 0) {
            if (cached.rawMessages?.length) {
              cachedRawSnapshot = cached.rawMessages;
              rawMessagesByConversationRef.current.set(
                conversationId,
                mergeRawMessages(
                  rawMessagesByConversationRef.current.get(conversationId),
                  cached.rawMessages,
                ),
              );
            }
            const cachedMessages = endDialogueStreaming(cached.messages);
            setConversations((currentConversations) =>
              currentConversations.map((conversation) =>
                conversation.id === conversationId
                  ? { ...conversation, messages: cachedMessages }
                  : conversation,
              ),
            );
            displayedFromCache = true;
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
        void saveCachedMessages(conversationId, {
          messages: [],
          rawMessages: mergedRaw,
          fetchedAt: Date.now(),
          hasMore: page.hasMore,
          nextBeforeId: page.nextBeforeId,
        });
        const cachedById = new Map(
          cachedRawSnapshot.map((message) => [
            message.id,
            JSON.stringify(message),
          ]),
        );
        const cloudMatchesCache =
          displayedFromCache &&
          sourceMessages.length > 0 &&
          sourceMessages.every(
            (message) =>
              cachedById.get(message.id) === JSON.stringify(message),
          );
        if (initial && !cloudMatchesCache) {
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
          ...(initial ? { fetchedAt: Date.now() } : {}),
        });
        return initial || sourceMessages.length > 0;
      } catch {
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

  const activateConversation = useCallback(
    (conversationId: string) => {
      if (!conversationId) return;

      activatedHistoryRef.current.add(conversationId);
      setActiveId(conversationId);
      navigate(`/dialogue?uuid=${encodeURIComponent(conversationId)}`, {
        replace: true,
      });
      void loadConversationHistory(conversationId);
    },
    [loadConversationHistory, navigate, setActiveId],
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
    loadConversationHistory,
    loadOlderMessages,
  };
}
