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

import { loadCachedMessages } from "@/services/message-cache";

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

const EMPTY_HISTORY_STATE: ConversationHistoryState = {
  loaded: false,
  loading: false,
  loadingOlder: false,
  hasMore: false,
  nextBeforeId: null,
};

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
      updateHistoryState(
        conversationId,
        initial ? { loading: true } : { loadingOlder: true },
      );

      try {
        // 先用本地加密缓存出首屏；缓存还在有效期内就不再请求接口。
        if (initial) {
          const cached = await loadCachedMessages(conversationId);
          if (historyRequestSeqRef.current[conversationId] !== seq) return false;
          if (cached && cached.messages.length > 0) {
            const cachedMessages = endDialogueStreaming(cached.messages);
            setConversations((currentConversations) =>
              currentConversations.map((conversation) =>
                conversation.id === conversationId
                  ? { ...conversation, messages: cachedMessages }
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

        const response = await getConversationMessages(conversationId, {
          limit: HISTORY_PAGE_SIZE,
          before_id: beforeId,
        });
        if (historyRequestSeqRef.current[conversationId] !== seq) return false;

        const sourceMessages = response.data?.messages ?? [];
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
            response.data?.has_more ??
            sourceMessages.length === HISTORY_PAGE_SIZE,
          nextBeforeId:
            response.data?.next_before_id ??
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
