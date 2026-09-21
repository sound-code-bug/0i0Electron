import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import BrowserSidebar, {
  type BrowserControlApi,
} from "@/components/browser-sidebar";
import { message } from "@/components/ui/message";
import CharacterIdentitySidebar from "./components/CharacterIdentitySidebar";
import ConversationSidebar from "./components/ConversationSidebar";
import DialogueComposer from "./components/DialogueComposer";
import DialogueHeader from "./components/DialogueHeader";
import DynamicBackground from "./components/DynamicBackground";
import MessageTimeline from "./components/MessageTimeline";
import StoryChoices from "./components/StoryChoices";
import {
  characters,
  initialConversations,
  type DialogueCharacter,
  type DialogueCharacterId,
  type DialogueConversation,
  type DialogueChoice,
  type DialogueIdentity,
  type DialogueMessage,
  type RoleplayConversation,
} from "./data";
import { buildOutgoingMessage } from "./utils/composer";
import { mergeLoadedDialogueMessages } from "./utils/history";
import {
  getConversationMessages,
  getConversationState,
  getConversations,
  parseSSEStream,
  resetConversationIdentity,
  startConversation,
  streamChat,
  type Conversation,
  type ChatMessage,
  type HomeContextBinding,
  type ToolResultPayload,
  updateConversationIdentity,
} from "@/services/api/client-chat";
import { updateProfile, type UserInfo } from "@/services/api/client-user";
import { getClientToken } from "@/services/api";
import {
  executeAgentTool,
  describeToolCall,
  registerBrowserCallbacks,
} from "@/services/agent-tools";
import {
  BROWSER_TOOLS,
  isBrowserAvailable,
  isBrowserToolRequest,
} from "@/services/browser-tools";
import { getDesktopToolDefs } from "@/services/desktop-tools";
import { IMAGE_TOOLS, IMAGE_TOOL_NAMES } from "@/services/image-tools";
import { takeHomeEntry } from "@/services/home-entry";
import { useAuthStore } from "@/stores/authStore";
import { useWechatConversationUuids } from "./hooks/useWechatConversations";
import "./dialogue.css";

const DEFAULT_IDENTITY: DialogueIdentity = {
  name: "旅人",
  avatar: "旅",
  desc: "一个路过旧车站的人，话不多，但观察细致。",
};

const HISTORY_PAGE_SIZE = 20;

interface ConversationHistoryState {
  loaded: boolean;
  loading: boolean;
  loadingOlder: boolean;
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

function toDialogueIdentity(user: UserInfo): DialogueIdentity {
  const name = user.user_nickname || user.username || DEFAULT_IDENTITY.name;
  return {
    name,
    avatar:
      user.profile_avatar_text ||
      Array.from(name)[0] ||
      DEFAULT_IDENTITY.avatar,
    desc: user.profile_description || "",
  };
}

function isAvatarUrl(value: string): boolean {
  return (
    /^(https?:|data:|file:|\/)/i.test(value) ||
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(value)
  );
}

function toToolRecords(
  tools: Array<{
    id: string;
    name: string;
    arguments: string;
    status?: string;
    result?: string;
  }> = [],
) {
  return tools.map((tool) => ({
    id: tool.id,
    name: tool.name,
    args: tool.arguments,
    label: describeToolCall(tool.name, tool.arguments),
    status:
      tool.status === "running"
        ? ("running" as const)
        : tool.status === "error"
          ? ("error" as const)
          : ("done" as const),
    result: tool.result,
  }));
}

function toDialogueConversation(item: Conversation): DialogueConversation {
  if (item.conv_type === 2) {
    return {
      id: item.uuid,
      type: "group",
      title: item.title,
      subtitle: `${item.members?.length ?? 0} 位角色`,
      avatar: item.agent_icon || "群",
      color: "#60A5FA",
      members: ["su", "mo"],
      last: item.last_message_content ?? "",
      time: item.last_message_at ?? "",
      unread: item.unread_count ?? 0,
      messages: [],
    };
  }

  if (item.story_name || item.conv_type === 3) {
    return {
      id: item.uuid,
      type: "story",
      title: item.title,
      subtitle: item.story_name ?? "",
      avatar: item.agent_icon || "剧",
      color: "#A78BFA",
      last: item.last_message_content ?? "",
      time: item.last_message_at ?? "",
      unread: item.unread_count ?? 0,
      scene: {
        chapter: "第一幕",
        mood: "calm",
        progress: 0,
        members: ["su", "mo"],
        choices: [],
      },
      messages: [],
    };
  }

  const agentName = item.agent_name?.trim() || item.title?.trim() || "角色";
  const agentIcon = item.agent_icon?.trim() || "";
  const agentAvatarUrl = agentIcon && isAvatarUrl(agentIcon) ? agentIcon : "";
  const agentAvatar = agentAvatarUrl
    ? Array.from(agentName)[0] || "角"
    : agentIcon || Array.from(agentName)[0] || "角";

  return {
    id: item.uuid,
    type: "roleplay",
    charId: "su",
    agentName,
    agentAvatar,
    agentAvatarUrl,
    agentColor: "#A78BFA",
    agentTagline: item.title || "角色对话",
    last: item.last_message_content ?? "",
    time: item.last_message_at ?? "",
    unread: item.unread_count ?? 0,
    messages: [],
  };
}

function toDialogueMessages(messages: ChatMessage[]): DialogueMessage[] {
  return (messages ?? []).flatMap((message) => {
    if (message.msg_type === "narration") {
      return [
        {
          id: message.id,
          role: "narration" as const,
          text: message.content,
        },
      ];
    }
    if (message.msg_type === "story" && message.metadata) {
      const storyItems: DialogueMessage[] = [];
      const narration = String(message.metadata.narration ?? "").trim();
      if (narration) {
        storyItems.push({
          id: message.id * 1000,
          role: "narration",
          text: narration,
        });
      }
      (message.metadata.dialogue ?? []).forEach((item, index) => {
        const speaker = String(item.speaker ?? "").trim();
        const content = String(item.content ?? "").trim();
        if (!content) return;
        storyItems.push({
          id: message.id * 1000 + index + 1,
          role: "ai",
          charId: `story-${speaker || index}`,
          speakerName: speaker || "角色",
          lines: [content],
        });
      });
      if (storyItems.length > 0) return storyItems;
    }
    if (message.role === "user") {
      return [
        {
          id: message.id,
          role: "user" as const,
          text: message.content,
        },
      ];
    }
    const imageUrl = message.image_url?.trim();
    return [
      {
        id: message.id,
        role: "ai" as const,
        charId: "su" as const,
        lines: message.content ? [message.content] : [],
        imageUrl: imageUrl || undefined,
        reasoning: message.reasoning_content || undefined,
        tools: toToolRecords(message.tools),
      },
    ];
  });
}

function toStoryChoices(messages: ChatMessage[]): DialogueChoice[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.msg_type !== "story") continue;
    return (message.metadata?.choices ?? [])
      .map((choice) => ({
        id: String(choice.id ?? "").trim(),
        text: String(choice.text ?? "").trim(),
      }))
      .filter((choice) => choice.id && choice.text);
  }
  return [];
}

function dialogueMessageText(message?: DialogueMessage): string {
  if (!message) return "";
  return message.role === "ai"
    ? message.lines.join("\n") || (message.imageUrl ? "[图片]" : "")
    : message.text;
}

function getGeneratedImageUrls(result: ToolResultPayload): string[] {
  if (!IMAGE_TOOL_NAMES.has(result.name)) return [];

  try {
    const payload = JSON.parse(result.content || "{}") as {
      ok?: boolean;
      image_url?: unknown;
    };
    const imageUrl =
      payload.ok && typeof payload.image_url === "string"
        ? payload.image_url.trim()
        : "";
    return imageUrl ? [imageUrl] : [];
  } catch {
    return [];
  }
}

function getImageGenerationPrompt(text: string): string | null {
  const normalized = text.trim();
  const asksToCreate = /^(?:请|麻烦)?(?:帮我|给我)?(?:生成|绘制|制作|创建|画|生图)/i.test(
    normalized,
  );
  const hasImageTarget =
    /(图片|图像|照片|海报|插画|生图)/i.test(normalized);
  const isDrawCommand = /^(?:请|麻烦)?(?:帮我|给我)?画/i.test(normalized);
  if (!asksToCreate || (!hasImageTarget && !isDrawCommand)) {
    return null;
  }

  const prompt = normalized
    .replace(
      /^(?:请|麻烦)?(?:帮我|给我)?(?:生成|绘制|制作|创建|画)(?:一张|一幅|一个)?(?:图片|图像|照片|海报|插画)?[:：]?\s*/i,
      "",
    )
    .trim();
  return prompt || normalized;
}

export default function Dialogue() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [conversations, setConversations] =
    useState<DialogueConversation[]>(initialConversations);
  const [activeId, setActiveId] = useState("");
  const [imageGeneratingConversationId, setImageGeneratingConversationId] =
    useState<string | null>(null);
  const [historyStates, setHistoryStates] = useState<
    Record<string, ConversationHistoryState>
  >({});
  const historyStatesRef = useRef<
    Record<string, ConversationHistoryState>
  >({});
  const historyRequestSeqRef = useRef<Record<string, number>>({});
  const activatedHistoryRef = useRef<Set<string>>(new Set());
  const optimisticMessageIdRef = useRef(-1);
  const [thinking, setThinking] = useState<DialogueCharacterId | null>(null);
  const [thinkingReasoning, setThinkingReasoning] = useState("");
  const [speaking, setSpeaking] = useState<DialogueCharacterId>("su");
  const [showHints, setShowHints] = useState(true);
  const [streamMode, setStreamMode] = useState(false);
  const [thinkingMode, setThinkingMode] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState("");
  const browserControlRef = useRef<BrowserControlApi | null>(null);
  const browserControlWaitersRef = useRef<
    Array<{
      resolve: (control: BrowserControlApi) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }>
  >([]);
  const pendingStartRef = useRef<Promise<string> | null>(null);
  const [followSignal, setFollowSignal] = useState(0);

  const [leftOpen, setLeftOpen] = useState(false);
  const [leftHover, setLeftHover] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [rightHover, setRightHover] = useState(false);

  const [globalIdentity, setGlobalIdentity] =
    useState<DialogueIdentity>(DEFAULT_IDENTITY);
  const [localIdentities, setLocalIdentities] = useState<
    Record<string, DialogueIdentity | null>
  >({});
  const [savingGlobalIdentity, setSavingGlobalIdentity] = useState(false);
  const [savingLocalIdentity, setSavingLocalIdentity] = useState(false);
  const authUserInfo = useAuthStore((state) => state.userInfo);
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo);
  const isLoggedIn = useAuthStore((state) => Boolean(state.user));
  const wechatUuids = useWechatConversationUuids();
  const pendingAgentId = searchParams.get("agent");
  const pendingAgentsId = searchParams.get("agents");
  const conversationUuidParam = searchParams.get("uuid");
  const resolveBrowserControl = useCallback((control: BrowserControlApi) => {
    browserControlRef.current = control;
    const waiters = browserControlWaitersRef.current;
    browserControlWaitersRef.current = [];
    for (const waiter of waiters) {
      clearTimeout(waiter.timer);
      waiter.resolve(control);
    }
  }, []);

  const waitForBrowserControl = useCallback(() => {
    if (browserControlRef.current) {
      return Promise.resolve(browserControlRef.current);
    }
    return new Promise<BrowserControlApi>((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timer: undefined as unknown as ReturnType<typeof setTimeout>,
      };
      waiter.timer = setTimeout(() => {
        browserControlWaitersRef.current =
          browserControlWaitersRef.current.filter((item) => item !== waiter);
        reject(new Error("侧边栏浏览器启动超时，请重试"));
      }, 15000);
      browserControlWaitersRef.current.push(waiter);
    });
  }, []);

  const mergeServerConversations = useCallback((items: Conversation[]) => {
    setConversations((current) => {
      const messageCache = new Map(
        current.map((item) => [item.id, item.messages]),
      );
      const serverItems = items.map((item) => {
        const mapped = toDialogueConversation(item);
        return {
          ...mapped,
          messages: messageCache.get(mapped.id) ?? mapped.messages,
        };
      });
      const serverIds = new Set(serverItems.map((item) => item.id));
      const localOnly = current.filter((item) => !serverIds.has(item.id));
      return [...localOnly, ...serverItems];
    });
  }, []);

  const replaceConversationMessages = useCallback(
    (conversationId: string, sourceMessages: ChatMessage[]) => {
      const messages = toDialogueMessages(sourceMessages);
      const choices = toStoryChoices(sourceMessages);
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: mergeLoadedDialogueMessages(
                  messages,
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
    [],
  );

  const updateHistoryState = useCallback(
    (
      conversationId: string,
      patch: Partial<ConversationHistoryState>,
    ) => {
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
        const response = await getConversationMessages(conversationId, {
          limit: HISTORY_PAGE_SIZE,
          before_id: beforeId,
        });
        if (historyRequestSeqRef.current[conversationId] !== seq) return false;

        const sourceMessages = response.data?.messages ?? [];
        if (initial) {
          replaceConversationMessages(conversationId, sourceMessages);
        } else if (sourceMessages.length > 0) {
          const olderMessages = toDialogueMessages(sourceMessages);
          setConversations((currentConversations) =>
            currentConversations.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;
              const existingIds = new Set(
                conversation.messages.map((item) => item.id),
              );
              const uniqueOlder = olderMessages.filter(
                (item) => !existingIds.has(item.id),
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
    [replaceConversationMessages, updateHistoryState],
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
    [loadConversationHistory, navigate],
  );

  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    if (!activeId) return false;
    const state =
      historyStatesRef.current[activeId] ?? EMPTY_HISTORY_STATE;
    if (!state.loaded || !state.hasMore || state.nextBeforeId === null) {
      return false;
    }
    return loadConversationHistory(activeId, state.nextBeforeId);
  }, [activeId, loadConversationHistory]);

  const ensurePendingConversation = useCallback(async (): Promise<
    string | null
  > => {
    const targetId = pendingAgentsId || pendingAgentId;
    if (!targetId || !getClientToken()) return null;
    if (pendingStartRef.current) return pendingStartRef.current;

    const startPromise = (async () => {
      const started = await startConversation(Number(targetId));
      const conversationId = started.data.uuid;

      setActiveId(conversationId);
      setConversations((current) => {
        const mapped = {
          ...toDialogueConversation(started.data as any),
          messages: [],
        };
        return [
          mapped,
          ...current.filter((item) => item.id !== conversationId),
        ];
      });
      navigate(`/dialogue?uuid=${encodeURIComponent(conversationId)}`, {
        replace: true,
      });
      return conversationId;
    })();

    pendingStartRef.current = startPromise;
    try {
      return await startPromise;
    } finally {
      pendingStartRef.current = null;
    }
  }, [navigate, pendingAgentId, pendingAgentsId]);

  /**
   * 常驻注册浏览器工具回调。
   * 不能等 webview 就绪后再注册：AI 首次调用 open_webpage 时侧边栏通常还没打开，
   * 如果此时没有 sidebar 回调，工具会在打开浏览器之前就失败。
   */
  useEffect(() => {
    registerBrowserCallbacks({
      sidebar(url: string) {
        setBrowserUrl(url);
        setBrowserOpen(true);
      },
      async evalJs(script: string) {
        const control = await waitForBrowserControl();
        return control.evalJs(script);
      },
    });

    return () => {
      registerBrowserCallbacks(null);
      const waiters = browserControlWaitersRef.current;
      browserControlWaitersRef.current = [];
      for (const waiter of waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("对话页面已关闭，浏览器操作已取消"));
      }
    };
  }, [waitForBrowserControl]);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (!authUserInfo) {
      void fetchUserInfo();
      return;
    }
    setGlobalIdentity(toDialogueIdentity(authUserInfo));
  }, [authUserInfo, fetchUserInfo, isLoggedIn]);

  useEffect(() => {
    if (!getClientToken()) return;
    let active = true;
    void getConversations(1, 200)
      .then((response) => {
        if (!active) return;
        const items = response.data?.data ?? [];
        mergeServerConversations(items);
        const requested = conversationUuidParam;
        const selected =
          (requested
            ? items.find((item) => item.uuid === requested)?.uuid
            : "") ?? "";
        const targetConversationId = requested ? selected : items[0]?.uuid;
        if (!pendingAgentId && !pendingAgentsId && targetConversationId) {
          activateConversation(targetConversationId);
        }
      })
      .catch(() => {
        // 未登录或接口失败时保留空列表。
      });
    return () => {
      active = false;
    };
  }, [
    activateConversation,
    conversationUuidParam,
    mergeServerConversations,
    pendingAgentId,
    pendingAgentsId,
  ]);

  // 微信消息到达后刷新会话列表；历史消息只通过点击会话列表加载。
  useEffect(() => {
    const handleWechatMessage = () => {
      if (!getClientToken()) return;
      void getConversations(1, 200)
        .then((response) => {
          mergeServerConversations(response.data?.data ?? []);
        })
        .catch(() => {});
    };
    window.addEventListener("wechat-message", handleWechatMessage);
    return () =>
      window.removeEventListener("wechat-message", handleWechatMessage);
  }, [mergeServerConversations]);

  useEffect(() => {
    if (activeId || (!pendingAgentId && !pendingAgentsId)) return;
    void ensurePendingConversation().catch((error) => {
      message.error(error instanceof Error ? error.message : "创建会话失败");
    });
  }, [activeId, ensurePendingConversation, pendingAgentId, pendingAgentsId]);

  useEffect(() => {
    if (!activeId || !getClientToken()) return;
    let active = true;
    void getConversationState(activeId)
      .then((response) => {
        if (!active) return;
        setLocalIdentities((current) => ({
          ...current,
          [activeId]: response.data?.user_identity
            ? {
                name: response.data.user_identity.name ?? "",
                avatar: response.data.user_identity.avatar ?? "",
                desc: response.data.user_identity.description ?? "",
              }
            : null,
        }));
      })
      .catch(() => {
        // 新会话或未配置单独身份时保留全局身份。
      });
    return () => {
      active = false;
    };
  }, [activeId]);

  const active = conversations.find(
    (conversation) => conversation.id === activeId,
  );
  const isWechatConversation = Boolean(activeId && wechatUuids.has(activeId));
  const isGroup = active?.type === "group";
  const isStory = active?.type === "story";
  const currentLocalIdentity = localIdentities[activeId] ?? null;
  const effectiveIdentity = currentLocalIdentity || globalIdentity;
  const roleplayCharacter = useMemo<DialogueCharacter | undefined>(() => {
    if (active?.type !== "roleplay") return undefined;
    const fallback = characters[active.charId];
    const name = active.agentName || fallback?.name || "角色";
    return {
      id: `agent-${active.id}`,
      name,
      avatar: active.agentAvatar || Array.from(name)[0] || "角",
      color: active.agentColor || fallback?.color || "#64748B",
      tagline: active.agentTagline || fallback?.tagline || "",
      status: "在线",
      emotion: "自然",
      avatarUrl: active.agentAvatarUrl,
    };
  }, [active]);
  const canPersistActiveConversation =
    isLoggedIn && Boolean(activeId) && !activeId.startsWith("local-");
  const canSaveCurrentIdentity =
    canPersistActiveConversation && Boolean(currentLocalIdentity);

  const saveGlobalIdentity = async () => {
    if (!isLoggedIn) {
      message.warning("登录后才能保存全局身份");
      return;
    }

    const name = globalIdentity.name.trim();
    if (!name) {
      message.warning("请输入名字");
      return;
    }

    setSavingGlobalIdentity(true);
    try {
      const response = await updateProfile({
        user_nickname: name,
        profile_avatar_text: globalIdentity.avatar.slice(0, 1),
        profile_description: globalIdentity.desc,
      });
      if (response?.status !== 200) {
        throw new Error(response?.info || "保存全局身份失败");
      }
      const updated = await fetchUserInfo();
      if (updated) setGlobalIdentity(toDialogueIdentity(updated));
      message.success("全局身份已保存");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "保存全局身份失败",
      );
    } finally {
      setSavingGlobalIdentity(false);
    }
  };

  const saveCurrentIdentity = async () => {
    const identity = localIdentities[activeId];
    if (!identity || !canPersistActiveConversation) return;

    const name = identity.name.trim();
    if (!name) {
      message.warning("请输入名字");
      return;
    }

    setSavingLocalIdentity(true);
    try {
      const response = await updateConversationIdentity(activeId, {
        name,
        avatar: identity.avatar.slice(0, 1),
        description: identity.desc,
      });
      if (response?.status !== 200) {
        throw new Error(response?.info || "保存当前会话身份失败");
      }
      message.success("当前会话身份已保存");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "保存当前会话身份失败",
      );
    } finally {
      setSavingLocalIdentity(false);
    }
  };

  const setCurrentIdentityEnabled = async (enabled: boolean) => {
    if (!activeId) {
      message.warning("请先选择会话");
      return;
    }

    const previous = localIdentities[activeId] ?? null;
    if (!enabled) {
      setLocalIdentities((current) => ({ ...current, [activeId]: null }));
      if (!canPersistActiveConversation) return;

      setSavingLocalIdentity(true);
      try {
        const response = await resetConversationIdentity(activeId);
        if (response?.status !== 200) {
          throw new Error(response?.info || "恢复全局身份失败");
        }
        message.success("已恢复使用全局身份");
      } catch (error) {
        setLocalIdentities((current) => ({
          ...current,
          [activeId]: previous,
        }));
        message.error(
          error instanceof Error ? error.message : "恢复全局身份失败",
        );
      } finally {
        setSavingLocalIdentity(false);
      }
      return;
    }

    const nextIdentity = { ...effectiveIdentity };
    setLocalIdentities((current) => ({
      ...current,
      [activeId]: nextIdentity,
    }));
    if (!canPersistActiveConversation) return;

    setSavingLocalIdentity(true);
    try {
      const response = await updateConversationIdentity(activeId, {
        name: nextIdentity.name,
        avatar: nextIdentity.avatar.slice(0, 1),
        description: nextIdentity.desc,
      });
      if (response?.status !== 200) {
        throw new Error(response?.info || "启用会话身份失败");
      }
      message.success("已启用当前会话独立身份");
    } catch (error) {
      setLocalIdentities((current) => ({ ...current, [activeId]: previous }));
      message.error(
        error instanceof Error ? error.message : "启用会话身份失败",
      );
    } finally {
      setSavingLocalIdentity(false);
    }
  };

  const sessionMembers = useMemo<DialogueCharacterId[]>(() => {
    if (!active) return [];
    if (active.type === "group") return active.members;
    if (active.type === "story") return active.scene.members;
    return [active.charId];
  }, [active]);

  useEffect(() => {
    const nextActive = conversations.find(
      (conversation) => conversation.id === activeId,
    );
    if (!nextActive) return;

    if (nextActive.type === "roleplay") {
      setSpeaking(nextActive.charId);
    } else {
      const members =
        nextActive.type === "group"
          ? nextActive.members
          : nextActive.scene.members;
      setSpeaking(members[0] ?? "su");
    }
  }, [activeId]);

  const createConversation = () => {
    message.info("请先从角色或剧情广场选择要对话的对象");
    navigate("/characters/agents");
  };

  const send = async (
    textArg?: string,
    attachmentName = "",
    skillIds: number[] = [],
    contextBindings: HomeContextBinding[] = [],
  ) => {
    const text = buildOutgoingMessage(textArg ?? "", attachmentName);
    if (!text) return;

    if (isWechatConversation) {
      message.warning("该会话来自微信 ClawBot，请直接在微信中发送消息");
      return;
    }

    if (!getClientToken()) {
      message.warning("请先登录后再发送消息");
      return;
    }

    let conversationId = activeId;
    const storyMode = active?.type === "story";
    const requestedImagePrompt = storyMode
      ? null
      : getImageGenerationPrompt(text);
    if (!conversationId && (pendingAgentsId || pendingAgentId)) {
      try {
        conversationId = (await ensurePendingConversation()) || "";
      } catch (error) {
        message.error(error instanceof Error ? error.message : "创建会话失败");
        return;
      }
    }
    if (!conversationId) {
      message.warning("请先选择会话或从角色广场进入对话");
      return;
    }

    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              messages: [
                ...conversation.messages,
                {
                  id: optimisticMessageIdRef.current--,
                  role: "user",
                  text,
                },
              ],
              last: text,
              time: "刚刚",
            }
          : conversation,
      ),
    );
    setFollowSignal((value) => value + 1);
    setThinking(speaking);
    setThinkingReasoning("");
    if (requestedImagePrompt) {
      setImageGeneratingConversationId(conversationId);
    }

    if (conversationId) {
      const streamingMessageId = Date.now() + 1;
      void (async () => {
        try {
          const requestTools = storyMode
            ? []
            : [
                ...(IMAGE_TOOLS as unknown as unknown[]),
                ...(isBrowserAvailable() || isBrowserToolRequest(text)
                  ? (BROWSER_TOOLS as unknown as unknown[])
                  : []),
                ...(getDesktopToolDefs() as unknown as unknown[]),
              ];
          let toolResults: ToolResultPayload[] = [];
          let toolRoundReasoning = "";
          const maxToolRounds = 20;
          let generatedImageId = Date.now() + 1000;
          const generatedImageUrls: string[] = [];

          const appendGeneratedImages = (
            imageUrls: string[],
            removeMessageIds: number[] = [],
          ) => {
            setConversations((current) =>
              current.map((conversation) => {
                if (conversation.id !== conversationId) return conversation;

                const existingImageUrls = new Set(
                  conversation.messages.flatMap((item) =>
                    item.role === "ai" && item.imageUrl ? [item.imageUrl] : [],
                  ),
                );
                const newImageUrls = imageUrls.filter(
                  (url) => !existingImageUrls.has(url),
                );
                if (newImageUrls.length === 0) return conversation;

                const explicitRemoveIds = new Set(removeMessageIds);
                const messages = conversation.messages.filter(
                  (item) =>
                    !(
                      explicitRemoveIds.has(item.id) ||
                      (item.id === streamingMessageId &&
                        item.role === "ai" &&
                        !item.lines.join("").trim() &&
                        !item.reasoning)
                    ),
                );
                const imageMessages: DialogueMessage[] = newImageUrls.map(
                  (imageUrl) => ({
                    id: generatedImageId++,
                    role: "ai",
                    charId: speaking,
                    lines: [],
                    imageUrl,
                  }),
                );

                return {
                  ...conversation,
                  messages: [...messages, ...imageMessages],
                  last: "[图片]",
                  time: "刚刚",
                };
              }),
            );
            setFollowSignal((value) => value + 1);
            setThinking(null);
          };

          for (let round = 0; round <= maxToolRounds; round += 1) {
            if (round > 0) {
              setConversations((current) =>
                current.map((conversation) => {
                  if (conversation.id !== conversationId) return conversation;
                  const messages = [...conversation.messages];
                  const last = messages[messages.length - 1];
                  if (last?.role === "ai" && last.id === streamingMessageId) {
                    messages[messages.length - 1] = { ...last, lines: [""] };
                  }
                  return { ...conversation, messages };
                }),
              );
            }

            let assistantText = "";
            let assistantReasoning = "";
            let visibleAssistantText = "";
            let pendingAssistantText = "";
            let streamTimer: number | null = null;
            let streamError = "";
            const streamDrainWaiters: Array<() => void> = [];
            const pendingToolCalls: Array<{
              tool_call_id: string;
              name: string;
              arguments: string;
            }> = [];
            let awaitingTools = false;

            const commitAssistantText = (streaming: boolean) => {
              if (storyMode) return;
              if (generatedImageUrls.length > 0) return;
              if (!visibleAssistantText && !assistantText && streaming) {
                return;
              }
              setConversations((current) =>
                current.map((conversation) => {
                  if (conversation.id !== conversationId) return conversation;
                  const messages = [...conversation.messages];
                  const aiMessage = {
                    id: streamingMessageId,
                    role: "ai" as const,
                    charId: speaking,
                    lines: [visibleAssistantText],
                    reasoning: assistantReasoning || undefined,
                    streaming,
                  };
                  const last = messages[messages.length - 1];
                  if (last?.role === "ai" && last.id === aiMessage.id) {
                    messages[messages.length - 1] = aiMessage;
                  } else {
                    messages.push(aiMessage);
                  }
                  return {
                    ...conversation,
                    messages,
                    last: visibleAssistantText || assistantText,
                  };
                }),
              );
            };

            const drainAssistantText = () => {
              if (pendingAssistantText) {
                const characters = Array.from(pendingAssistantText);
                const take = Math.max(1, Math.ceil(characters.length / 60));
                visibleAssistantText += characters.slice(0, take).join("");
                pendingAssistantText = characters.slice(take).join("");
                commitAssistantText(true);
              }
              if (!pendingAssistantText && streamTimer !== null) {
                window.clearInterval(streamTimer);
                streamTimer = null;
                const waiters = streamDrainWaiters.splice(0);
                for (const resolve of waiters) resolve();
              }
            };

            const queueAssistantText = (chunk: string) => {
              pendingAssistantText += chunk;
              if (streamTimer === null) {
                streamTimer = window.setInterval(drainAssistantText, 16);
              }
            };

            const flushAssistantText = () =>
              new Promise<void>((resolve) => {
                if (!pendingAssistantText && streamTimer === null) {
                  commitAssistantText(streamMode);
                  resolve();
                  return;
                }
                streamDrainWaiters.push(resolve);
                if (streamTimer === null) {
                  streamTimer = window.setInterval(drainAssistantText, 16);
                }
              });

            const { stream, response } = await streamChat({
              conversationUuid: conversationId,
              message: text,
              stream: streamMode,
              splitReply: true,
              thinkingMode: thinkingMode ? "enabled" : "disabled",
              skillIds,
              skillAutoMatch: skillIds.length === 0,
              contextBindings:
                round === 0 && contextBindings.length
                  ? contextBindings
                  : undefined,
              tools: requestTools.length ? requestTools : undefined,
              toolResults: toolResults.length ? toolResults : undefined,
              assistantReasoningContent: toolRoundReasoning || undefined,
            });

            if (streamMode) {
              await parseSSEStream(
                stream,
                (event, payload) => {
                  if (event.startsWith("story_") || event === "story") {
                    setThinking(null);
                  }
                  if (
                    event === "story_narration" ||
                    event === "story_narration_replace"
                  ) {
                    const content = String(payload.content ?? "");
                    if (!content) return;
                    const firstId = streamingMessageId;
                    const replace = event === "story_narration_replace";
                    setConversations((current) =>
                      current.map((conversation) => {
                        if (conversation.id !== conversationId) {
                          return conversation;
                        }
                        const messages = [...conversation.messages];
                        const index = messages.findIndex(
                          (item) =>
                            item.id === firstId && item.role === "narration",
                        );
                        if (
                          index >= 0 &&
                          messages[index]?.role === "narration"
                        ) {
                          const currentMessage = messages[index];
                          messages[index] = {
                            ...currentMessage,
                            text: replace
                              ? content
                              : currentMessage.text + content,
                          };
                        } else {
                          messages.push({
                            id: firstId,
                            role: "narration",
                            text: content,
                          });
                        }
                        return {
                          ...conversation,
                          messages,
                          last:
                            dialogueMessageText(
                              messages[messages.length - 1],
                            ) || conversation.last,
                        };
                      }),
                    );
                  }
                  if (event === "story_dialogue_start") {
                    const index = Number(payload.index ?? 0);
                    const speaker = String(payload.speaker ?? "").trim();
                    const content = String(payload.content ?? "").trim();
                    if (!content) return;
                    const messageId = streamingMessageId + index + 1;
                    setConversations((current) =>
                      current.map((conversation) =>
                        conversation.id === conversationId
                          ? {
                              ...conversation,
                              messages: [
                                ...conversation.messages.filter(
                                  (item) => item.id !== messageId,
                                ),
                                {
                                  id: messageId,
                                  role: "ai",
                                  charId: `story-${speaker || index}`,
                                  speakerName: speaker || "角色",
                                  lines: [content],
                                  streaming: true,
                                },
                              ],
                              last: content,
                            }
                          : conversation,
                      ),
                    );
                  }
                  if (
                    event === "story_dialogue_delta" ||
                    event === "story_dialogue_replace"
                  ) {
                    const index = Number(payload.index ?? 0);
                    const content = String(payload.content ?? "");
                    if (!content) return;
                    const messageId = streamingMessageId + index + 1;
                    const replace = event === "story_dialogue_replace";
                    setConversations((current) =>
                      current.map((conversation) =>
                        conversation.id === conversationId
                          ? {
                              ...conversation,
                              messages: conversation.messages.map((item) =>
                                item.id === messageId && item.role === "ai"
                                  ? {
                                      ...item,
                                      lines: replace
                                        ? [content]
                                        : [`${item.lines.join("")}${content}`],
                                    }
                                  : item,
                              ),
                            }
                          : conversation,
                      ),
                    );
                  }
                  if (event === "story" || event === "story_complete") {
                    const narration = String(payload.narration ?? "").trim();
                    const dialogue = Array.isArray(payload.dialogue)
                      ? payload.dialogue
                      : [];
                    const streaming =
                      event === "story" && payload.streaming !== false;
                    const firstId = streamingMessageId;
                    const lastId = streamingMessageId + 1000;
                    const storyMessages: DialogueMessage[] = [];
                    if (narration) {
                      storyMessages.push({
                        id: firstId,
                        role: "narration",
                        text: narration,
                      });
                    }
                    dialogue.forEach((item, index) => {
                      const row = item as {
                        speaker?: unknown;
                        content?: unknown;
                      };
                      const speaker = String(row.speaker ?? "").trim();
                      const content = String(row.content ?? "").trim();
                      if (!content) return;
                      storyMessages.push({
                        id: firstId + index + 1,
                        role: "ai",
                        charId: `story-${speaker || index}`,
                        speakerName: speaker || "角色",
                        lines: [content],
                        streaming,
                      });
                    });
                    setConversations((current) =>
                      current.map((conversation) =>
                        conversation.id === conversationId
                          ? {
                              ...conversation,
                              messages: [
                                ...conversation.messages.filter(
                                  (item) =>
                                    item.id < firstId || item.id >= lastId,
                                ),
                                ...storyMessages,
                              ],
                              last:
                                dialogueMessageText(
                                  storyMessages[storyMessages.length - 1],
                                ) ||
                                narration ||
                                conversation.last,
                            }
                          : conversation,
                      ),
                    );
                  }
                  if (event === "choices" && Array.isArray(payload.choices)) {
                    const choices = payload.choices
                      .map((item) => {
                        const row =
                          item && typeof item === "object"
                            ? (item as Record<string, unknown>)
                            : {};
                        return {
                          id: String(row.id ?? "").trim(),
                          text: String(row.text ?? "").trim(),
                        };
                      })
                      .filter((choice) => choice.id && choice.text);
                    setConversations((current) =>
                      current.map((conversation) =>
                        conversation.id === conversationId &&
                        conversation.type === "story"
                          ? {
                              ...conversation,
                              scene: {
                                ...conversation.scene,
                                choices,
                              },
                            }
                          : conversation,
                      ),
                    );
                  }
                  if (
                    event === "chunk" &&
                    typeof payload.content === "string"
                  ) {
                    setThinking(null);
                    assistantText += payload.content;
                    queueAssistantText(payload.content);
                  }
                  if (
                    event === "reasoning" &&
                    typeof payload.content === "string"
                  ) {
                    assistantReasoning += payload.content;
                    setThinkingReasoning(
                      (current) => current + payload.content,
                    );
                  }
                  if (event === "tool_call") {
                    pendingToolCalls.push({
                      tool_call_id: String(payload.tool_call_id ?? ""),
                      name: String(payload.name ?? ""),
                      arguments: String(payload.arguments ?? "{}"),
                    });
                  }
                  if (event === "awaiting_tools") {
                    awaitingTools = true;
                  }
                  if (event === "error") {
                    streamError = String(payload.message ?? "流式对话失败");
                  }
                },
                () => {},
              );
            } else {
              const payload = (await response.json()) as {
                info?: string;
                data?: {
                  content?: string;
                  reasoning_content?: string;
                  awaiting_tools?: boolean;
                  tool_calls?: Array<{
                    tool_call_id?: string;
                    name?: string;
                    arguments?: string;
                  }>;
                };
              };
              if (
                payload.info &&
                payload.info !== "回复成功" &&
                !payload.data
              ) {
                throw new Error(payload.info);
              }
              const data = payload.data ?? {};
              assistantText = String(data.content ?? "");
              assistantReasoning = String(data.reasoning_content ?? "");
              visibleAssistantText = assistantText;
              setThinking(null);
              awaitingTools = Boolean(data.awaiting_tools);
              for (const call of data.tool_calls ?? []) {
                pendingToolCalls.push({
                  tool_call_id: String(call.tool_call_id ?? ""),
                  name: String(call.name ?? ""),
                  arguments: String(call.arguments ?? "{}"),
                });
              }
              commitAssistantText(false);
            }

            await flushAssistantText();
            if (streamError) {
              throw new Error(streamError);
            }

            if (!awaitingTools || pendingToolCalls.length === 0) break;
            if (round >= maxToolRounds) {
              throw new Error("工具调用轮次过多，请缩小请求范围后重试");
            }

            const results: ToolResultPayload[] = [];
            for (const call of pendingToolCalls) {
              const isImageCall = IMAGE_TOOL_NAMES.has(call.name);
              if (isImageCall) {
                setImageGeneratingConversationId(conversationId);
              }
              const result = await executeAgentTool(call);
              if (isImageCall) setImageGeneratingConversationId(null);
              results.push(result);

              const resultImageUrls = getGeneratedImageUrls(result);
              if (resultImageUrls.length > 0) {
                generatedImageUrls.push(...resultImageUrls);
              }
            }
            toolRoundReasoning = assistantReasoning;
            toolResults = [...toolResults, ...results];
          }

          if (generatedImageUrls.length > 0) {
            appendGeneratedImages(generatedImageUrls, [streamingMessageId]);
          }

          setThinking(null);
          setThinkingReasoning("");
          setImageGeneratingConversationId(null);
          const response = await getConversations(1, 200);
          mergeServerConversations(response.data?.data ?? []);
          setActiveId(conversationId);
        } catch (error) {
          setThinking(null);
          setThinkingReasoning("");
          setImageGeneratingConversationId(null);
          message.error(
            error instanceof Error ? error.message : "消息发送失败",
          );
        }
      })();
      return;
    }
  };

  const autoSendRequested = searchParams.get("autosend") === "1";
  const autoSentConversationRef = useRef("");
  useEffect(() => {
    if (
      !autoSendRequested ||
      !activeId ||
      !active ||
      autoSentConversationRef.current === activeId
    ) {
      return;
    }

    const entry = takeHomeEntry(activeId);
    if (!entry) return;

    autoSentConversationRef.current = activeId;
    navigate(`/dialogue?uuid=${encodeURIComponent(activeId)}`, {
      replace: true,
    });
    void send(entry.message, "", [], entry.bindings);
  }, [active, activeId, autoSendRequested, navigate, send]);

  const leftVisible = leftOpen || leftHover;
  const rightVisible = rightOpen || rightHover;
  const responderName =
    active?.type === "roleplay"
      ? roleplayCharacter?.name || characters[active.charId]?.name || "角色"
      : active?.type === "group"
        ? active.title
        : undefined;

  return (
    <div className="dialogue-root relative flex h-full w-full overflow-hidden bg-(--dlg-bg) font-sans text-(--dlg-text)">
      <DynamicBackground
        mood={active?.type === "story" ? active.scene.mood : "calm"}
      />

      <ConversationSidebar
        conversations={conversations}
        activeId={activeId}
        wechatUuids={wechatUuids}
        visible={leftVisible}
        onMouseEnter={() => setLeftHover(true)}
        onMouseLeave={() => setLeftHover(false)}
        onSelect={activateConversation}
        onCreate={createConversation}
        onCollapse={() => {
          setLeftOpen(false);
          setLeftHover(false);
        }}
      />

      <CharacterIdentitySidebar
        visible={rightVisible}
        members={sessionMembers}
        speaking={speaking}
        isStory={isStory}
        sceneProgress={active?.type === "story" ? active.scene.progress : 0}
        globalIdentity={globalIdentity}
        globalAvatarUrl={authUserInfo?.avatar || authUserInfo?.user_pic || ""}
        roleplayCharacter={roleplayCharacter}
        currentLocalIdentity={currentLocalIdentity}
        savingGlobalIdentity={savingGlobalIdentity}
        savingLocalIdentity={savingLocalIdentity}
        canSaveGlobalIdentity={isLoggedIn}
        canSaveLocalIdentity={canSaveCurrentIdentity}
        onMouseEnter={() => setRightHover(true)}
        onMouseLeave={() => setRightHover(false)}
        onSpeakingChange={setSpeaking}
        onGlobalIdentityChange={setGlobalIdentity}
        onSaveGlobalIdentity={() => void saveGlobalIdentity()}
        onUseLocalIdentity={(enabled) =>
          void setCurrentIdentityEnabled(enabled)
        }
        onLocalIdentityChange={(identity) =>
          setLocalIdentities((current) => ({
            ...current,
            [activeId]: identity,
          }))
        }
        onSaveLocalIdentity={() => void saveCurrentIdentity()}
        onClose={() => {
          setRightOpen(false);
          setRightHover(false);
        }}
      />

      <main
        className="relative z-10 h-full min-w-0 flex-1 transition-[padding] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ paddingLeft: leftOpen ? 280 : 0 }}
      >
        <DialogueHeader
          leftOpen={leftOpen}
          streamMode={streamMode}
          thinkingMode={thinkingMode}
          browserOpen={browserOpen}
          leftOffset={leftOpen ? 296 : 16}
          roleplayCharacter={roleplayCharacter}
          fallbackAvatar={characters[speaking]?.avatar}
          onToggleLeft={() => setLeftOpen((value) => !value)}
          onToggleStreamMode={() => setStreamMode((value) => !value)}
          onToggleThinkingMode={() => setThinkingMode((value) => !value)}
          onToggleBrowser={() => {
            setBrowserOpen((value) => !value);
          }}
          onToggleRight={() => setRightOpen((value) => !value)}
        />

        <MessageTimeline
          messages={active?.messages ?? []}
          conversationId={activeId}
          thinking={thinking}
          thinkingReasoning={thinkingReasoning}
          streamMode={streamMode}
          followSignal={followSignal}
          roleplayCharacter={roleplayCharacter}
          historyLoading={historyStates[activeId]?.loading ?? false}
          historyHasMore={historyStates[activeId]?.hasMore ?? false}
          historyLoadingOlder={
            historyStates[activeId]?.loadingOlder ?? false
          }
          imageGenerating={imageGeneratingConversationId === activeId}
          onLoadOlder={loadOlderMessages}
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30">
          <div className="pointer-events-auto mx-auto w-full max-w-[760px] px-6 pb-5">
            {active?.type === "story" &&
              !isWechatConversation &&
              showHints &&
              (active.scene.choices.length > 0 ? (
                <StoryChoices
                  choices={active.scene.choices}
                  onChoose={(choice) => send(choice.text)}
                />
              ) : (
                <div className="mb-4 rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/80 px-4 py-3 text-center text-xs text-(--dlg-text-muted) backdrop-blur-xl">
                  暂无可选剧情提示，可以直接输入你的行动。
                </div>
              ))}
            <DialogueComposer
              isGroup={isGroup}
              isStory={isStory}
              identityName={effectiveIdentity.name}
              responderName={responderName}
              showHints={showHints}
              onShowHintsChange={setShowHints}
              disabled={isWechatConversation}
              onSend={send}
            />
          </div>
        </div>
      </main>

      <BrowserSidebar
        isOpen={browserOpen}
        onToggle={() => setBrowserOpen((value) => !value)}
        url={browserUrl}
        onUrlChange={setBrowserUrl}
        onControlReady={(control) => {
          if (control) {
            resolveBrowserControl(control);
          } else {
            browserControlRef.current = null;
          }
        }}
      />
    </div>
  );
}
