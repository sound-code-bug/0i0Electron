import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Coins, Copy, Image as ImageIcon } from "lucide-react";

import { useTheme } from "@/contexts/ThemeContext";

import BrowserSidebar, {
  type BrowserControlApi,
} from "@/components/browser-sidebar";
import {
  dataUrlToBlob,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import { message } from "@/components/ui/message";
import { useConfirm } from "@/components/ui/use-confirm";
import { getClientToken } from "@/services/api";
import { getUserPoints } from "@/services/api/client-points";
import { useAuthStore } from "@/stores/authStore";
import { RequireLogin } from "@/components/AuthGuard";
import { LoginRequiredState } from "@/components/ui/empty-state";
import { ErrorKind, isRequestError } from "@/utils/request";
import { getAgentDetail } from "@/services/api/client-characters";
import { ackBatchProactive, toggleCurrent } from "@/services/api/client-proactive";
import {
  clearConversationMessages,
  deleteConversation,
  getConversations,
  startConversation,
  updateConversationVirtualLife,
  type Conversation,
} from "@/services/api/client-chat";
import { registerClientUiBridge, registerBrowserCallbacks } from "@/services/agent-tools";
import {
  AVATAR_PREFERENCE_CHANGED_EVENT,
  type AvatarPreferenceChangedDetail,
} from "@/services/avatar-tools";
import { setBrowserSidebarActive } from "@/services/browser-tools";
import {
  clearPendingHomeEntry,
  takeHomeEntry,
  takePendingHomeEntry,
} from "@/services/home-entry";
import {
  startCameraSession,
  stopCameraSession,
  useCameraSession,
} from "@/services/camera-session";
import CharacterIdentitySidebar from "./components/CharacterIdentitySidebar";
import ConversationSidebar from "./components/ConversationSidebar";
import CreateGroupDialog from "@/components/groups/CreateGroupDialog";
import GroupChatPanel from "@/components/groups/GroupChatPanel";
import GroupMembersSidebar from "./components/GroupMembersSidebar";
import ContentContextMenu, {
  type ContentMenuItem,
} from "./components/ContentContextMenu";
import DialogueComposer from "./components/DialogueComposer";
import MaxPermissionDialog from "./components/MaxPermissionDialog";
import DialogueHeader from "./components/DialogueHeader";
import DialogueWelcome from "./components/DialogueWelcome";
import AmbientDecor from "./components/AmbientDecor";
import DynamicBackground from "./components/DynamicBackground";
import MessageTimeline from "./components/MessageTimeline";
import QueuedMessages from "./components/QueuedMessages";
import StoryChoices from "./components/StoryChoices";
import { DialogueCharactersProvider } from "./contexts/DialogueCharactersContext";
import { DialogueIdentityProvider } from "./contexts/DialogueIdentityContext";
import {
  characters,
  initialConversations,
  type DialogueCharacter,
  type DialogueCharacterId,
  type DialogueConversation,
} from "./data";
import { useDialogueChat } from "./hooks/useDialogueChat";
import { useModelCapabilities } from "./hooks/useModelCapabilities";
import { getBrowserState, saveBrowserState } from "@/components/chat-panel/browserState";
import {
  setTerminalApprovalMode,
  useTerminalApprovalMode,
} from "@/services/terminal-approval-mode";
import {
  isConversationMaxPermission,
  setConversationMaxPermission,
} from "@/services/conversation-max-permission";
import { grantAllAgentSystemPermissions } from "@/services/system-permissions";
import {
  isVirtualLifeComputerAwarenessEnabled,
  setVirtualLifeComputerAwareness,
} from "@/services/virtual-life-computer-awareness";
import { clearAmbientDesktopFrame } from "@/services/desktop-vision";
import { useDialogueHistory } from "./hooks/useDialogueHistory";
import {
  LONG_TEXT_MARKER,
  LONG_TEXT_THRESHOLD,
  uploadLongTextAsAttachment,
} from "./utils/long-text";
import { useWechatConversationUuids } from "./hooks/useWechatConversations";
import { useProactiveSchedule } from "./hooks/useProactiveSchedule";
import {
  clearCachedMessages,
  saveCachedMessages,
} from "@/services/message-cache";
import {
  loadCachedConversationList,
  removeCachedConversation,
  saveCachedConversationList,
} from "@/services/conversation-list-cache";
import {
  sortConversationsByPin,
  usePinnedConversations,
} from "./hooks/usePinnedConversations";
import { mergePersonaWithLifeSnapshot, useDialoguePersona } from "./hooks/useDialoguePersona";
import { useAgentMemory } from "@/components/chat-panel/hooks/useAgentMemory";
import {
  toDialogueCharacter,
  toDialogueConversation,
} from "./utils/dialogue-data";
import {
  getActiveConversationUuid,
  setActiveConversationUuid,
} from "@/components/ProactivePollPump";
import { useNotificationStore } from "@/stores/notificationStore";
import { useModelStore } from "@/stores/modelStore";
import { getConversationDisplay } from "./utils/conversation-display";
import "./dialogue.css";

type ContentMenuState =
  | { kind: "image"; x: number; y: number; src: string }
  | { kind: "text"; x: number; y: number; text: string };

const CONVERSATION_PAGE_SIZE = 20;
/**
 * 首屏缓存延迟绘制时长（毫秒）。
 * 接口在这个时间内回来就只画接口结果，不画缓存，避免列表顺序先旧后新地跳一下。
 */
const CACHE_FIRST_PAINT_DELAY = 250;

function DialogueContent() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [conversations, setConversations] =
    useState<DialogueConversation[]>(initialConversations);
  const [activeId, setActiveId] = useState("");
  const conversationPageRef = useRef(0);
  const conversationHasMoreRef = useRef(false);
  const conversationLoadingMoreRef = useRef(false);
  const [conversationHasMore, setConversationHasMore] = useState(false);
  const [conversationLoadingMore, setConversationLoadingMore] = useState(false);
  /** 首屏会话列表加载中（侧栏骨架）；有缓存列表时不盖住 */
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [storyParticipants, setStoryParticipants] = useState<
    Array<{ id: number; name: string; avatar: string; description: string }>
  >([]);
  const [speaking, setSpeaking] = useState<DialogueCharacterId>("su");
  const [showHints, setShowHints] = useState(true);
  // 流式固定开启；思考模式可在输入框工具条切换，选择记在本机，默认关闭
  const streamMode = true;
  const [thinkingMode, setThinkingMode] = useState<boolean>(() => {
    try {
      // 换 key：旧版默认开启且挂载时无条件写回，区分不出用户是否主动开过；
      // 新 key 让所有人从关闭开始，主动开启后才记住。
      const saved = window.localStorage.getItem("dialogue.thinking-mode-v2");
      return saved === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(
        "dialogue.thinking-mode-v2",
        thinkingMode ? "1" : "0",
      );
    } catch {
      // 本地存储不可用时只影响记忆，不影响本次切换
    }
  }, [thinkingMode]);
  const terminalApprovalMode = useTerminalApprovalMode();
  // 模型可以通过 client_set_theme 改主题，和设置面板共用同一套模式
  const { setMode: setThemeMode } = useTheme();
  const confirmDialog = useConfirm();
  const [contentMenu, setContentMenu] = useState<ContentMenuState | null>(null);
  const cameraSession = useCameraSession();
  const [browserOpen, setBrowserOpen] = useState(false);
  /** 切到「最大权限」前的风险确认弹窗 */
  const [maxPermissionPromptOpen, setMaxPermissionPromptOpen] = useState(false);
  // 顶栏图标点击后请求侧边栏切到「功能配置」
  const [configTabNonce] = useState(0);
  // 虚拟生命开关：同一角色共享，默认关闭
  const [lifeEnabled, setLifeEnabled] = useState(false);
  const [, refreshComputerAwareness] = useState(0);
  const [lifeSaving, setLifeSaving] = useState(false);
  // AI 使用浏览器工具时只后台挂载 webview，不自动把侧边栏弹出来。
  const [browserBackground, setBrowserBackground] = useState(false);
  const [browserUrl, setBrowserUrl] = useState("");
  const browserOwnerRef = useRef(activeId);
  const switchingBrowserSession = browserOwnerRef.current !== activeId;
  const nextBrowserSession = switchingBrowserSession
    ? getBrowserState(activeId)
    : null;
  const effectiveBrowserOpen = nextBrowserSession
    ? nextBrowserSession.open
    : browserOpen;
  const effectiveBrowserUrl = nextBrowserSession
    ? nextBrowserSession.url
    : browserUrl;
  const browserControlRef = useRef<BrowserControlApi | null>(null);
  const browserControlWaitersRef = useRef<
    Array<{
      resolve: (control: BrowserControlApi) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }>
  >([]);
  const pendingStartRef = useRef<Promise<string> | null>(null);
  const bootLoadKeyRef = useRef("");
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  // 会话列表与角色面板默认常显；窄窗口放不下常驻侧栏时按档收起：
  // 1280 以下先收角色面板，1024 以下再收会话列表。
  // 收起后的入口都在顶栏头像上，消息区不会被侧栏压住。
  const [leftOpen, setLeftOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );
  const [rightOpen, setRightOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1280,
  );
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  /*
   * 右侧只有一个位置：角色面板（关系/记忆/功能配置）和素材库互斥。
   * 不管角色面板从哪个入口打开（顶栏按钮、配置页签跳转…），都把素材库收起来，
   * 避免两个右栏重叠、或者素材库把刚打开的角色面板压在下面。
   */
  useEffect(() => {
    if (rightOpen) {
      window.dispatchEvent(new Event("dialogue:close-wardrobe"));
    }
  }, [rightOpen]);

  /*
   * 素材库和角色面板同宽同位，打开时消息区要让出同样的宽度，
   * 否则它会盖住消息右侧，和角色面板的表现不一致。
   */
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  useEffect(() => {
    const sync = (event: Event) => {
      setWardrobeOpen(Boolean((event as CustomEvent<boolean>).detail));
    };
    window.addEventListener("dialogue:wardrobe-state", sync);
    return () => window.removeEventListener("dialogue:wardrobe-state", sync);
  }, []);

  useEffect(() => {
    let lastWidth = window.innerWidth;
    const handleResize = () => {
      const width = window.innerWidth;
      const previous = lastWidth;
      lastWidth = width;
      // 只在跨过断点时自动收起，避免用户手动打开抽屉后被一次轻微缩放关掉。
      if (width < 1024 && previous >= 1024) setLeftOpen(false);
      if (width < 1280 && previous >= 1280) setRightOpen(false);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // 侧边浏览器按会话保存“是否打开 + 当前地址 + 标签页会话”；
  // key={activeId} 让 BrowserSidebar 在切会话时重建，这里的缓存保证重建时
  // 首帧拿到的就是目标会话的地址，而不是上一个会话的 URL。
  useEffect(() => {
    if (browserOwnerRef.current === activeId) return;
    if (browserOwnerRef.current) {
      saveBrowserState(browserOwnerRef.current, {
        open: browserOpen,
        url: browserUrl,
      });
    }
    browserOwnerRef.current = activeId;
    const next = getBrowserState(activeId);
    setBrowserOpen(next.open);
    setBrowserUrl(next.url);
  }, [activeId]);

  const wechatUuids = useWechatConversationUuids();
  const pendingAgentId = searchParams.get("agent");
  const pendingAgentsId = searchParams.get("agents");
  const conversationUuidParam = searchParams.get("uuid");
  // 首页先跳转的待创建会话：地址里的 agent 参数之后会被清掉，这里记住最初的目标。
  const homeAutosendAgentRef = useRef(searchParams.get("agent") ?? "");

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

  const openLinkInSidebar = useCallback(
    async (url: string) => {
      const target = url.trim();
      if (!target) return;
      setBrowserOpen(true);
      try {
        const control = await waitForBrowserControl();
        await control.open(target);
      } catch (error) {
        message.error(
          error instanceof Error ? error.message : "侧边栏打开链接失败",
        );
      }
    },
    [waitForBrowserControl],
  );

  /**
   * 把服务端会话合并进本地列表。
   *
   * 服务端顺序是 `last_message_at desc`，本地可能已经翻了多页；`position` 决定
   * 这一批服务端数据插在已加载列表的哪一端：
   * - `head`：第 1 页 / 整体刷新（这批是「最新的一批」）
   * - `tail`：向上翻页拿到的更早一页（这批比本地已有的都旧）
   * 否则「只刷新第 1 页」会把最新的 20 条排到几十条旧会话后面。
   */
  // 专属头像覆盖变化（工具换头像/角色卡手动换/恢复默认）即时刷新：
  // 会话列表、消息气泡（characterOverride 源于 active 会话）、右侧角色卡
  // 共用同一份 agentAvatarUrl，这里更新一处三处同步。
  useEffect(() => {
    const handleAvatarChanged = (event: Event) => {
      const detail = (event as CustomEvent<AvatarPreferenceChangedDetail>)
        .detail;
      if (!detail?.agentId) return;
      setConversations((current) =>
        current.map((item) =>
          item.type === "roleplay" && item.agentId === detail.agentId
            ? {
                ...item,
                agentAvatarUrl: detail.effectiveAvatar || undefined,
                agentAvatarOverride: detail.avatarOverride ?? "",
                agentAvatarDefault:
                  detail.defaultAvatar || item.agentAvatarDefault || "",
              }
            : item,
        ),
      );
    };
    window.addEventListener(
      AVATAR_PREFERENCE_CHANGED_EVENT,
      handleAvatarChanged,
    );
    return () =>
      window.removeEventListener(
        AVATAR_PREFERENCE_CHANGED_EVENT,
        handleAvatarChanged,
      );
  }, []);

  const mergeServerConversations = useCallback(
    (items: Conversation[], position: "head" | "tail" = "head") => {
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
        return position === "head"
          ? [...serverItems, ...localOnly]
          : [...localOnly, ...serverItems];
      });
    },
    [],
  );

  const loadConversationPage = useCallback(
    async (page: number): Promise<{
      items: Conversation[];
      hasMore: boolean;
      total: number;
    }> => {
      const response = await getConversations(
        page,
        CONVERSATION_PAGE_SIZE,
        "",
      );
      const items = response.data?.data ?? [];
      const total = Number(
        response.data?.iTotalDisplayRecords ??
          response.data?.iTotalRecords ??
          items.length,
      );
      const hasMore =
        Number.isFinite(total) &&
        total > 0
          ? page * CONVERSATION_PAGE_SIZE < total
          : items.length >= CONVERSATION_PAGE_SIZE;
      mergeServerConversations(items, page === 1 ? "head" : "tail");
      conversationPageRef.current = page;
      conversationHasMoreRef.current = hasMore;
      setConversationHasMore(hasMore);
      return { items, hasMore, total };
    },
    [mergeServerConversations],
  );

  const loadMoreConversations = useCallback(async (): Promise<void> => {
    if (
      conversationLoadingMoreRef.current ||
      !conversationHasMoreRef.current
    ) {
      return;
    }
    conversationLoadingMoreRef.current = true;
    setConversationLoadingMore(true);
    try {
      await loadConversationPage(conversationPageRef.current + 1);
    } catch {
      // 保留已经加载的列表，下一次滚到底部再重试。
    } finally {
      conversationLoadingMoreRef.current = false;
      setConversationLoadingMore(false);
    }
  }, [loadConversationPage]);

  const {
    historyStates,
    activateConversation,
    ensureConversationHistory,
    loadOlderMessages,
    appendNewerMessages,
    resetConversationHistory,
  } = useDialogueHistory({
    activeId,
    setActiveId,
    setConversations,
  });


  // 本地加密缓存：消息变化（发送/流式/编辑）后防抖落盘，下次打开会话先读缓存
  useEffect(() => {
    if (!activeId || typeof window === "undefined" || !window.ipcRenderer) {
      return;
    }
    const conversation = conversations.find((item) => item.id === activeId);
    if (!conversation || conversation.messages.length === 0) return;
    const state = historyStates[activeId];
    const timer = window.setTimeout(() => {
      void saveCachedMessages(activeId, {
        messages: conversation.messages,
        fetchedAt: state?.fetchedAt ?? Date.now(),
        hasMore: state?.hasMore ?? false,
        nextBeforeId: state?.nextBeforeId ?? null,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [activeId, conversations, historyStates]);

  const ensurePendingConversation = useCallback(async (): Promise<
    string | null
  > => {
    const targetId = pendingAgentsId || pendingAgentId;
    if (!targetId || !getClientToken()) return null;
    if (pendingStartRef.current) return pendingStartRef.current;

    const startPromise = (async () => {
      const started = await startConversation(Number(targetId));
      if (started.status !== 200 || !started.data?.uuid) {
        throw new Error(started.info || "创建会话失败");
      }
      const conversationId = started.data.uuid;

      /*
       * 「最大权限」是按会话 id 记的。新对话在开出来之前是个临时 id，
       * 用户在这个阶段点开最大权限，授权会落在临时 id 上；等会话真正创建、
       * id 换成 uuid 之后，工具执行时比对不到，于是又开始弹「等待你确认」。
       * 这里把授权带到新 id 上。
       */
      if (activeId && activeId !== conversationId) {
        if (isConversationMaxPermission(activeId)) {
          setConversationMaxPermission(conversationId, true);
        }
      }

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
  }, [navigate, pendingAgentId, pendingAgentsId, activeId]);

  useEffect(() => {
    registerBrowserCallbacks({
      async sidebar(url: string) {
        // 不自动展开：后台挂载 webview 完成搜索/读取，用户需要时再手动打开侧边栏。
        setBrowserBackground(true);
        const control = await waitForBrowserControl();
        await control.open(url);
      },
      async evalJs(script: string) {
        const control = await waitForBrowserControl();
        return control.evalJs(script);
      },
      async capturePage() {
        const control = await waitForBrowserControl();
        return control.capturePage();
      },
    });

    return () => {
      registerBrowserCallbacks(null);
      setBrowserSidebarActive(false);
      const waiters = browserControlWaitersRef.current;
      browserControlWaitersRef.current = [];
      for (const waiter of waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("对话页面已关闭，浏览器操作已取消"));
      }
    };
  }, [waitForBrowserControl]);

  // 客户端界面操作回调：模型要真正把侧边浏览器 / 侧栏 / 页面摆到用户眼前，
  // 而不是只在本地说一句「已经帮你打开了」。没有这段回调，工具不会下发。
  useEffect(() => {
    registerClientUiBridge({
      async openBrowser({ url }) {
        // 关掉「只后台挂载」模式，侧栏才会真的展开
        setBrowserBackground(false);
        setBrowserOpen(true);
        // 空间不够时先收掉右侧角色面板，否则消息区会被压成窄条
        if (window.innerWidth < 1600) setRightOpen(false);
        const control = await waitForBrowserControl();
        if (url) await control.open(url);
        return { url: url || "" };
      },
      closeBrowser() {
        setBrowserOpen(false);
      },
      switchPanel(panel, open) {
        if (panel === "conversations") setLeftOpen(open);
        else setRightOpen(open);
      },
      navigate(path, options) {
        if (options?.conversationId) {
          navigate(`${path}?uuid=${encodeURIComponent(options.conversationId)}`);
          return;
        }
        navigate(path);
      },
      setTheme(mode) {
        setThemeMode(mode);
      },
      scrollMessages(target) {
        const container = document.querySelector(".dialogue-timeline");
        if (!container) return;
        container.scrollTo({
          top: target === "top" ? 0 : container.scrollHeight,
          behavior: "smooth",
        });
      },
      highlight(input) {
        return highlightClientElement(input);
      },
      async copyText(text) {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch {
          // 非安全上下文或被系统拒绝时，退回 textarea + execCommand
          const area = document.createElement("textarea");
          area.value = text;
          area.style.position = "fixed";
          area.style.opacity = "0";
          document.body.appendChild(area);
          area.select();
          const ok = document.execCommand("copy");
          area.remove();
          return ok;
        }
      },
    });

    return () => registerClientUiBridge(null);
  }, [waitForBrowserControl, navigate, setThemeMode]);

  // 侧边栏开着才走侧边面板；关着时浏览器工具默认用桌面浏览器（browser use）。
  useEffect(() => {
    /*
     * 后台挂载（AI 自己打开页面但没把侧栏弹出来）同样算“侧栏可用”：
     * webview 已经挂载、evalJs 能读。之前只看 browserOpen，后台页面会被
     * 判成“没开侧栏”，工具转而读桌面浏览器那个空白窗口，模型就说
     * “它给我的东西是空的”。
     */
    setBrowserSidebarActive(browserOpen || browserBackground);
  }, [browserOpen, browserBackground]);

  useEffect(() => {
    const token = getClientToken();
    if (!token) return;
    const bootLoadKey = [
      conversationUuidParam ?? "",
      pendingAgentId ?? "",
      pendingAgentsId ?? "",
    ].join("|");
    // StrictMode 会在开发环境重复执行 effect。相同首屏参数只启动一次，
    // 避免同一会话的 conversations / messages / state 被并行请求两遍。
    if (bootLoadKeyRef.current === bootLoadKey) return;
    // activateConversation 自己会把 uuid 写入 URL；这类回写不再触发第二轮首屏加载。
    if (
      conversationUuidParam &&
      activeIdRef.current === conversationUuidParam
    ) {
      bootLoadKeyRef.current = bootLoadKey;
      return;
    }
    bootLoadKeyRef.current = bootLoadKey;
    setConversationsLoading(true);
    let active = true;
    let activatedFromCache = false;
    /** 接口第 1 页是否已经成功返回，决定还要不要拿缓存兜底。 */
    let freshLoaded = false;
    let cachePaintTimer: ReturnType<typeof setTimeout> | null = null;

    // 首屏先用本地加密缓存填充列表，避免等接口时左侧一片空白。
    // 带 uuid / 待创建会话参数时交给接口结果决定选中项，防止缓存与路由打架。
    const cachedListPromise = loadCachedConversationList(token)
      .then((cached) => {
        if (!cached || cached.items.length === 0) return null;
        if (conversationUuidParam || pendingAgentId || pendingAgentsId) return null;
        return cached.items;
      })
      .catch(() => {
        // 缓存损坏 / 不支持加密时静默跳过，走接口
        return null;
      });

    /*
     * 缓存里是上一次的顺序，接口回来的顺序可能已经把别的会话顶到最前
     * （比如期间有会话收到新消息）。先画缓存再换成真列表，列表就会
     * 「先显示旧顺序、再整体跳一下」。
     * 所以缓存延迟一点再画：接口在 CACHE_FIRST_PAINT_DELAY 内回来就只画真列表，
     * 回来慢才用缓存顶住空白。
     */
    void cachedListPromise.then((cachedItems) => {
      if (!active || !cachedItems) return;
      cachePaintTimer = setTimeout(() => {
        cachePaintTimer = null;
        if (!active || freshLoaded) return;
        mergeServerConversations(cachedItems);
        const first = cachedItems[0]?.uuid;
        if (first) {
          activatedFromCache = true;
          bootLoadKeyRef.current = `${first}||`;
          activateConversation(first);
        }
      }, CACHE_FIRST_PAINT_DELAY);
    });

    void loadConversationPage(1)
      .then(async (firstPage) => {
        if (!active) return;
        freshLoaded = true;
        const requested = conversationUuidParam;
        let items = firstPage.items;
        let hasMore = firstPage.hasMore;
        let page = 1;

        // 深链接可能指向不在首屏的旧会话。逐页向后查找，始终保持单页请求，
        // 不再为了定位一条会话一次性拉取 200 条。
        while (
          requested &&
          active &&
          hasMore &&
          !items.some((item) => item.uuid === requested) &&
          page < 10
        ) {
          page += 1;
          const nextPage = await loadConversationPage(page);
          items = [...items, ...nextPage.items];
          hasMore = nextPage.hasMore;
        }
        if (!active) return;

        mergeServerConversations(items);
        // 接口结果同步回本地加密缓存（换账号 / 卸载由 clearCachedMessages 清理）
        void saveCachedConversationList(items, token);
        const selected =
          (requested
            ? items.find((item) => item.uuid === requested)?.uuid
            : "") ?? "";
        const targetConversationId = requested ? selected : items[0]?.uuid;
        if (!pendingAgentId && !pendingAgentsId && targetConversationId) {
          // 缓存已激活同一会话就不再重复 navigate + 拉历史
          if (!(activatedFromCache && targetConversationId === items[0]?.uuid)) {
            bootLoadKeyRef.current = `${targetConversationId}||`;
            activateConversation(targetConversationId);
          }
        }
      })
      .catch(() => {
        // 未登录或接口失败时保留缓存里的列表。
      })
      .finally(() => {
        if (active) setConversationsLoading(false);
      });
    return () => {
      active = false;
      if (cachePaintTimer) clearTimeout(cachePaintTimer);
      cachePaintTimer = null;
    };
  }, [
    activateConversation,
    conversationUuidParam,
    loadConversationPage,
    mergeServerConversations,
    pendingAgentId,
    pendingAgentsId,
  ]);

  useEffect(() => {
    const handleWechatMessage = () => {
      const token = getClientToken();
      if (!token) return;
      void loadConversationPage(1)
        .then((response) => {
          void saveCachedConversationList(response.items, token);
        })
        .catch(() => { });
    };
    window.addEventListener("wechat-message", handleWechatMessage);
    return () =>
      window.removeEventListener("wechat-message", handleWechatMessage);
  }, [loadConversationPage]);

  useEffect(() => {
    if (activeId || (!pendingAgentId && !pendingAgentsId)) return;
    void ensurePendingConversation().catch((error) => {
      clearPendingHomeEntry(pendingAgentsId || pendingAgentId || "");
      // 未登录不弹错（守卫会引导登录）；已登录的真实失败才提示。
      if (getClientToken()) {
        message.error(error instanceof Error ? error.message : "创建会话失败");
      }
    });
  }, [activeId, ensurePendingConversation, pendingAgentId, pendingAgentsId]);

  // 窄窗口里会话列表是抽屉：选中会话后自动收起，避免还挡在对话上。
  const handleSelectConversation = useCallback(
    (id: string) => {
      activateConversation(id);
      if (window.innerWidth < 1024) setLeftOpen(false);
    },
    [activateConversation],
  );

  /**
   * 展开侧边浏览器。
   *
   * 宽屏（≥1600）保持「角色面板 | 浏览器 | 消息区 | 会话列表」四栏并存；
   * 空间不够时先把右侧角色面板收成抽屉，否则消息区会被压到一两百像素。
   */
  const toggleBrowser = useCallback(() => {
    const next = !browserOpen;
    setBrowserOpen(next);
    if (next && window.innerWidth < 1600) setRightOpen(false);
  }, [browserOpen]);

  const active = conversations.find(
    (conversation) => conversation.id === activeId,
  );
  const activeConversationType = active?.type;
  const activeHistory = historyStates[activeId];
  const activeHistoryFailureCount = activeHistory?.failureCount ?? 0;
  /**
   * 首屏历史的兜底加载。
   *
   * 会话既可能从列表点击激活，也可能从通知 / 深链直接把 uuid 放进 URL。
   * 两条路径都必须能拉起历史；失败后也自动退避重试，避免页面停在空白态，
   * 直到用户发送下一条消息才由另一条同步链路把旧消息补回来。
   */
  useEffect(() => {
    if (
      !activeId ||
      !activeConversationType ||
      activeConversationType === "group"
    ) {
      return;
    }
    if (activeHistory?.loaded || activeHistory?.loading) return;

    const delay = activeHistoryFailureCount
      ? Math.min(1_000 * 2 ** (activeHistoryFailureCount - 1), 10_000)
      : 0;
    const timer = window.setTimeout(() => {
      void ensureConversationHistory(activeId);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    activeConversationType,
    activeHistory?.loaded,
    activeHistory?.loading,
    activeHistoryFailureCount,
    activeId,
    ensureConversationHistory,
  ]);
  const activeDisplay = useMemo(
    () => (active ? getConversationDisplay(active) : undefined),
    [active],
  );
  const isWechatConversation = Boolean(activeId && wechatUuids.has(activeId));
  const isGroup = active?.type === "group";
  const isStory = active?.type === "story";
  useEffect(() => {
    if (
      isStory &&
      (cameraSession.status === "active" ||
        cameraSession.status === "starting")
    ) {
      stopCameraSession();
    }
  }, [cameraSession.status, isStory]);
  useEffect(() => {
    setStoryParticipants([]);
    if (active?.type !== "story" || !active.agentId) return;

    let cancelled = false;
    void getAgentDetail(active.agentId)
      .then((response) => {
        if (cancelled || response.status !== 200) return;
        const participants = Array.isArray(response.data?.participants)
          ? response.data.participants
            .map((participant) => ({
              id: Number(participant.id) || 0,
              name: String(participant.name ?? "").trim(),
              avatar: String(participant.avatar ?? "").trim(),
              description: String(participant.description ?? "").trim(),
            }))
            .filter(
              (participant) => participant.id > 0 && participant.name,
            )
          : [];
        setStoryParticipants(participants);
      })
      .catch(() => {
        if (!cancelled) setStoryParticipants([]);
      });

    return () => {
      cancelled = true;
    };
  }, [active?.agentId, active?.id, active?.type]);
  /*
   * 账户积分：用于无积分时直接禁用发送，以后端 /client/user/points 为唯一权威。
   *
   * 历史消息上的 remainingPoints 是那条回复扣费当刻的快照，之后 TTS/工具/
   * 主动消息再扣费不会回写它（曾出现气泡显示剩余 208、横幅却报积分已用完：
   * 后端余额已被 TTS 扣到 0，气泡还停在旧快照）。所以这里必须在每轮
   * 对话/工具扣费后、窗口聚焦时、以及定时轮询时向后端重拉，不能只在切会话
   * 时拉一次；充值后也靠这条通道把「积分已用完」状态清掉。
   */
  const [accountPoints, setAccountPoints] = useState<number | null>(null);
  const [accountPointsRefreshing, setAccountPointsRefreshing] =
    useState(false);
  // 积分服务不可用（线上不可达 / 计费服务异常）：明确报错，不拿历史快照兜底。
  const [accountPointsUnavailable, setAccountPointsUnavailable] =
    useState(false);
  // 登录失效后暂停积分轮询：refresh 已失败并清 token 时继续每 20 秒
  // 请求只会重复 401。重新登录（user 恢复）或 token 静默轮换成功后恢复。
  const authUser = useAuthStore((state) => state.user);
  // 登出清会话状态：列表/选中/剧情参与者/建群弹窗与首屏加载标记一并清，
  // 不让上一账号的会话残留在界面上（重新登录走首屏加载重新拉）。
  const prevAuthUserRef = useRef(authUser);
  useEffect(() => {
    const prev = prevAuthUserRef.current;
    prevAuthUserRef.current = authUser;
    if (prev && !authUser) {
      setConversations([]);
      setActiveId("");
      setStoryParticipants([]);
      setCreateGroupOpen(false);
      setConversationsLoading(false);
      bootLoadKeyRef.current = "";
      pendingStartRef.current = null;
    }
  }, [authUser]);
  const [pointsPollingPaused, setPointsPollingPaused] = useState(false);
  const pointsPollingPausedRef = useRef(false);
  // 回复完成后的余额刷新可能瞬时失败/竞态：警告延迟确认，避免闪现。
  const pointsUnavailableTimerRef = useRef<number | null>(null);
  const pointsRequestSeqRef = useRef(0);
  const clearPointsUnavailable = useCallback(() => {
    if (pointsUnavailableTimerRef.current !== null) {
      window.clearTimeout(pointsUnavailableTimerRef.current);
      pointsUnavailableTimerRef.current = null;
    }
    setAccountPointsUnavailable(false);
  }, []);
  const schedulePointsUnavailable = useCallback(() => {
    if (pointsUnavailableTimerRef.current !== null) return;
    pointsUnavailableTimerRef.current = window.setTimeout(() => {
      pointsUnavailableTimerRef.current = null;
      setAccountPointsUnavailable(true);
    }, 3000);
  }, []);
  const setPointsPaused = useCallback((paused: boolean) => {
    pointsPollingPausedRef.current = paused;
    setPointsPollingPaused(paused);
  }, []);
  const refreshAccountPoints = useCallback(
    async (silent = false): Promise<number | null> => {
      if (pointsPollingPausedRef.current || !getClientToken()) return null;
      if (!silent) setAccountPointsRefreshing(true);
      const seq = ++pointsRequestSeqRef.current;
      try {
        const response = await getUserPoints();
        if (seq !== pointsRequestSeqRef.current) return null;
        const value = Number(response.data?.points ?? NaN);
        if (response.status !== 200 || !Number.isFinite(value)) {
          schedulePointsUnavailable();
          return null;
        }
        setAccountPoints(value);
        clearPointsUnavailable();
        return value;
      } catch (error) {
        if (seq !== pointsRequestSeqRef.current) return null;
        if (isRequestError(error) && error.kind === ErrorKind.Unauthorized) {
          setPointsPaused(true);
        }
        schedulePointsUnavailable();
        return null;
      } finally {
        if (!silent && seq === pointsRequestSeqRef.current) {
          setAccountPointsRefreshing(false);
        }
      }
    },
    [setPointsPaused, clearPointsUnavailable, schedulePointsUnavailable],
  );
  // 登录成功 / token 轮换成功后恢复积分拉取与轮询。
  useEffect(() => {
    if (!authUser) return;
    if (pointsPollingPausedRef.current) setPointsPaused(false);
    void refreshAccountPoints(true);
  }, [activeId, authUser, refreshAccountPoints, setPointsPaused]);
  useEffect(() => {
    const resume = () => {
      if (!pointsPollingPausedRef.current) return;
      setPointsPaused(false);
      void refreshAccountPoints(true);
    };
    window.addEventListener("0i0:auth-token-refreshed", resume);
    return () => window.removeEventListener("0i0:auth-token-refreshed", resume);
  }, [refreshAccountPoints, setPointsPaused]);
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshAccountPoints(true);
      }
    };
    // 对话 done 事件广播的扣费后余额先直接采用，再向后端确认一次，
    // 覆盖同一轮里随后发生的 TTS/工具扣费。
    const handlePointsUpdated = (event: Event) => {
      const value = Number(
        (event as CustomEvent<{ points?: unknown }>).detail?.points ?? NaN,
      );
      if (Number.isFinite(value)) {
        setAccountPoints(value);
        clearPointsUnavailable();
        if (pointsPollingPausedRef.current) setPointsPaused(false);
      }
      void refreshAccountPoints(true);
    };
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("points-updated", handlePointsUpdated);
    // 兜底轮询：TTS 合成、主动消息等不走本页发送流程的扣费，
    // 以及在其它窗口充值后，都靠它把余额与暂停状态同步回来。
    // 登录失效暂停期间不建轮询定时器；恢复后 effect 重跑重新建。
    const timer = pointsPollingPaused
      ? null
      : window.setInterval(refreshIfVisible, 20_000);
    return () => {
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("points-updated", handlePointsUpdated);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [pointsPollingPaused, refreshAccountPoints, clearPointsUnavailable]);
  /*
   * 这个会话里只要有一个成员在用自建模型，就不按积分拦截。
   *
   * 自建模型花的是用户自己的上游额度，不扣平台积分；以前这里只看积分余额，
   * 积分为 0 时连自己接的模型都发不出去。
   */
  const conversationModelSelections = useModelStore((state) => state.conversationModels);
  const usingOwnModel = (() => {
    if (!activeId) return false;
    return Object.entries(conversationModelSelections).some(
      ([key, selection]) =>
        (key === activeId || key.startsWith(`${activeId}::`)) &&
        selection.kind !== "platform",
    );
  })();
  /*
   * 余额只认后端 /client/user/points 的返回值（线上权威），历史消息的
   * remainingPoints 快照不参与判断：快照为 0 时若充值后后端余额已恢复，
   * 横幅必须能清掉；快照不为 0 时也不能掩盖后端真实的余额不足。
   * 「积分已用完」横幅只在后端返回真实余额不足（<= 0）时出现。
   */
  const effectivePoints = accountPoints;
  const outOfPoints =
    !usingOwnModel && effectivePoints !== null && effectivePoints <= 0;
  // 「查看余额」先真拉一次后端余额：已恢复就留在对话页（横幅随状态消失），
  // 仍为 0 才去个人中心看明细。
  const handleViewBalance = useCallback(async () => {
    const value = await refreshAccountPoints();
    if (value === null) {
      message.error("积分服务暂时不可用，请稍后重试");
      return;
    }
    if (value > 0) {
      message.success(
        `积分余额 ${value.toFixed(2)} 积分，可以继续对话了`,
      );
      return;
    }
    navigate("/personal");
  }, [navigate, refreshAccountPoints]);
  const proactiveSchedule = useProactiveSchedule(activeId);
  const {
    pinnedIds,
    pinnedSet,
    toggle: togglePin,
    remove: removePin,
  } = usePinnedConversations();
  // 置顶只影响展示顺序：置顶会话在前，其余保持服务端顺序
  const orderedConversations = useMemo(
    () => sortConversationsByPin(conversations, pinnedIds),
    [conversations, pinnedIds],
  );
  useAgentMemory(active?.agentName, active?.agentId);

  useEffect(() => {
    if (terminalApprovalMode !== "full") return;
    grantAllAgentSystemPermissions(active?.agentId);
  }, [active?.agentId, terminalApprovalMode]);

  /** 右键菜单：置顶 / 取消置顶 */
  const handleTogglePin = useCallback(
    (id: string) => {
      const willPin = !pinnedSet.has(id);
      togglePin(id);
      message.success(willPin ? "已置顶会话" : "已取消置顶");
    },
    [pinnedSet, togglePin],
  );

  /** 右键菜单：删除会话（连同聊天记录） */
  const handleDeleteConversation = useCallback(
    async (id: string) => {
      const target = conversations.find((item) => item.id === id);
      const title = target ? getConversationDisplay(target).title : "该会话";
      const ok = await confirmDialog.confirm({
        title: "删除会话",
        description: `确定删除「${title}」及其全部聊天记录吗？该操作不可恢复。`,
        status: "error",
        confirmText: "删除",
        cancelText: "取消",
      });
      if (!ok) return;

      try {
        await deleteConversation(id);
        void clearCachedMessages(id);
        resetConversationHistory(id);
        // DialogueConversation.id 即后端 uuid，缓存里按 uuid 存
        void removeCachedConversation(id, getClientToken());
        removePin(id);
        const remaining = conversations.filter((item) => item.id !== id);
        setConversations(remaining);
        if (activeId === id) {
          if (remaining.length > 0) {
            activateConversation(remaining[0].id);
          } else {
            setActiveId("");
            navigate("/dialogue", { replace: true });
          }
        }
        message.success("会话已删除");
      } catch {
        message.error("删除失败，请稍后重试");
      }
    },
    [
      activateConversation,
      activeId,
      confirmDialog,
      conversations,
      navigate,
      removePin,
      resetConversationHistory,
      setConversations,
    ],
  );

  /** 右键菜单：清空该会话的聊天记录（会话与设定保留） */
  const handleClearConversationHistory = useCallback(
    async (id: string) => {
      const target = conversations.find((item) => item.id === id);
      const title = target ? getConversationDisplay(target).title : "该会话";
      const ok = await confirmDialog.confirm({
        title: "清空聊天记录",
        description: `将删除「${title}」的全部聊天记录，角色与剧情设定会保留。该操作不可恢复。`,
        status: "warning",
        confirmText: "清空",
      });
      if (!ok) return;

      try {
        await clearConversationMessages(id);
        void clearCachedMessages(id);
        resetConversationHistory(id);
        setConversations((current) =>
          current.map((item) => {
            if (item.id !== id) return item;
            if (item.type === "story") {
              return {
                ...item,
                messages: [],
                last: "",
                scene: { ...item.scene, choices: [] },
              };
            }
            return { ...item, messages: [], last: "" };
          }),
        );
        message.success("聊天记录已清空");
      } catch {
        message.error("清空失败，请稍后重试");
      }
    },
    [confirmDialog, conversations, resetConversationHistory, setConversations],
  );

  /** 右键菜单：让该会话开始主动回复（开启心跳主动消息） */
  const handleStartProactive = useCallback(
    async (id: string) => {
      if (id === activeId) {
        // 当前会话走 hook，顶栏开关同步更新
        const enabled = await proactiveSchedule.toggle(true);
        if (!enabled) return;
        setConversations((current) =>
          current.map((conversation) =>
            conversation.id === id
              ? { ...conversation, proactiveEnabled: true }
              : conversation,
          ),
        );
        return;
      }
      try {
        const response = await toggleCurrent(id, true);
        if (response.status !== 200) {
          throw new Error(response.info || "开启主动回复失败");
        }
        setConversations((current) =>
          current.map((conversation) =>
            conversation.id === id
              ? { ...conversation, proactiveEnabled: true }
              : conversation,
          ),
        );
        message.success("已开启主动回复，TA 会择机主动联系你");
      } catch (error) {
        message.error(
          error instanceof Error ? error.message : "开启主动回复失败",
        );
      }
    },
    [activeId, proactiveSchedule, setConversations],
  );

  /** 图片复制到系统剪贴板 */
  const copyImageToClipboard = useCallback(async (src: string) => {
    try {
      // http(s)/file 图片交给主进程下载/读取再写剪贴板：打包后页面在
      // file:// 下，渲染层 fetch 远端附件会被 CORS 拦截（Failed to fetch）。
      if (/^(https?|file):\/\//i.test(src) && window.clipboardImage) {
        const result = await window.clipboardImage.writeImage(src);
        if (!result?.ok) throw new Error(result?.error || "复制图片失败");
        message.success("图片已复制到剪贴板");
        return;
      }
      // data:/blob: 不能 fetch：页面 CSP 的 connect-src 只放行
      // 'self'/https:/wss:，fetch(data:/blob:) 会被拦截报 Failed to fetch
      // （输入框附件预览图正是 blob: 地址）。data: 直接解码 base64；
      // blob: 用 img+canvas 转 PNG 字节（img-src 放行 blob:）。
      // 无主进程接口（浏览器环境）时退回 Clipboard API。
      let buffer: ArrayBuffer;
      let type = "image/png";
      if (src.startsWith("data:")) {
        const blob = dataUrlToBlob(src);
        type = blob.type || type;
        buffer = await blob.arrayBuffer();
      } else if (src.startsWith("blob:")) {
        buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
          const image = new Image();
          image.onload = () => {
            try {
              const canvas = document.createElement("canvas");
              canvas.width = image.naturalWidth;
              canvas.height = image.naturalHeight;
              const context = canvas.getContext("2d");
              if (!context || !canvas.width || !canvas.height) {
                throw new Error("图片读取失败");
              }
              context.drawImage(image, 0, 0);
              canvas.toBlob((blob) => {
                if (!blob) {
                  reject(new Error("图片读取失败"));
                  return;
                }
                blob.arrayBuffer().then(resolve, reject);
              }, "image/png");
            } catch (error) {
              reject(error);
            }
          };
          image.onerror = () => reject(new Error("图片读取失败"));
          image.src = src;
        });
      } else {
        const response = await fetch(src);
        if (!response.ok) throw new Error("图片读取失败");
        type = response.headers.get("content-type") || type;
        buffer = await response.arrayBuffer();
      }
      if (window.clipboardImage) {
        const result = await window.clipboardImage.writeImage(buffer);
        if (!result?.ok) throw new Error(result?.error || "复制图片失败");
      } else if (window.ipcRenderer) {
        const result = (await window.ipcRenderer.invoke(
          "clipboard:write-image",
          buffer,
        )) as { ok?: boolean; error?: string } | null;
        if (!result?.ok) throw new Error(result?.error || "复制图片失败");
      } else {
        const blob = new Blob([buffer], { type });
        await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
      }
      message.success("图片已复制到剪贴板");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "复制图片失败");
    }
  }, []);

  const copyTextToClipboard = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success("文字已复制");
    } catch {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
        message.success("文字已复制");
      } catch {
        message.error("复制失败");
      }
    }
  }, []);

  // 对话区右键：图片 → 复制图片；消息内容 → 复制文字
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || !target.closest(".dialogue-root")) return;

      const image = target.closest("img") as HTMLImageElement | null;
      if (image?.src) {
        event.preventDefault();
        setContentMenu({
          kind: "image",
          x: event.clientX,
          y: event.clientY,
          src: image.src,
        });
        return;
      }

      const row = target.closest("[data-message-row]") as HTMLElement | null;
      if (!row) return;
      event.preventDefault();
      const selection = window.getSelection()?.toString().trim() ?? "";
      const markdown = row.querySelector(".markdown-body") as HTMLElement | null;
      const text = (selection || markdown?.innerText || row.innerText || "").trim();
      if (!text) return;
      setContentMenu({
        kind: "text",
        x: event.clientX,
        y: event.clientY,
        text,
      });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  const contentMenuItems = useMemo<ContentMenuItem[]>(() => {
    if (!contentMenu) return [];
    if (contentMenu.kind === "image") {
      return [
        {
          id: "copy-image",
          label: "复制图片",
          icon: ImageIcon,
          onSelect: () => void copyImageToClipboard(contentMenu.src),
        },
      ];
    }
    return [
      {
        id: "copy-text",
        label: "复制文字",
        icon: Copy,
        onSelect: () => void copyTextToClipboard(contentMenu.text),
      },
    ];
  }, [contentMenu, copyImageToClipboard, copyTextToClipboard]);

  // 虚拟生命按角色共享：切换会话时同步该会话的开关
  useEffect(() => {
    setLifeEnabled(Boolean(active?.virtualLifeEnabled));
  }, [active?.id, active?.virtualLifeEnabled]);

  // 直接在渲染时按当前会话读取授权，切换会话不会短暂保留上一个会话的
  // true；revision 只用于本地切换后触发重新渲染。
  const conversationLifeEnabled = lifeSaving
    ? lifeEnabled
    : Boolean(active?.virtualLifeEnabled);
  const computerAwarenessEnabled =
    Boolean(active?.id) &&
    conversationLifeEnabled &&
    isVirtualLifeComputerAwarenessEnabled(active?.id);

  const toggleLife = async () => {
    if (lifeSaving) return;
    const next = !conversationLifeEnabled;
    // 积分为 0 时禁止开启虚拟生命（关闭始终允许）
    if (next && (outOfPoints || (accountPoints !== null && accountPoints <= 0))) {
      message.warning("积分为 0，无法开启虚拟生命，请先充值");
      return;
    }
    setLifeSaving(true);
    setLifeEnabled(next);
    if (!next && active?.id) {
      setVirtualLifeComputerAwareness(active.id, false);
      clearAmbientDesktopFrame(active.id);
      refreshComputerAwareness((value) => value + 1);
    }
    if (!active?.id) {
      setLifeSaving(false);
      return;
    }
    try {
      const response = await updateConversationVirtualLife(active.id, next);
      if (response.status !== 200) {
        throw new Error(response.info || "保存虚拟生命设置失败");
      }
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === active.id || (Boolean(active.agentId) && conversation.agentId === active.agentId)
            ? {
              ...conversation,
              virtualLifeEnabled: next,
              proactiveEnabled: next ? conversation.proactiveEnabled : false,
            }
            : conversation,
        ),
      );
      if (!next) proactiveSchedule.refresh();
    } catch (error) {
      if (activeIdRef.current === active.id) setLifeEnabled(!next);
      const text = error instanceof Error ? error.message : "";
      // 重复点击被请求层拦截时静默，不弹「请勿重复提交」
      if (!text.includes("请勿重复提交") && !text.includes("请求已取消")) {
        message.error(text || "保存虚拟生命设置失败");
      }
    } finally {
      setLifeSaving(false);
    }
  };

  const toggleComputerAwareness = async () => {
    if (!active?.id) return;
    if (!conversationLifeEnabled) {
      message.warning("请先开启虚拟生命");
      return;
    }
    if (
      typeof window === "undefined" ||
      (typeof window.desktopTools?.tool !== "function" &&
        typeof window.terminalTools?.tool !== "function")
    ) {
      message.warning("电脑访问仅在 Electron 桌面客户端可用");
      return;
    }

    const next = !computerAwarenessEnabled;
    setVirtualLifeComputerAwareness(active.id, next);
    if (!next) {
      clearAmbientDesktopFrame(active.id);
    }
    refreshComputerAwareness((value) => value + 1);
  };

  // 通知点击后通过 ?uuid= 打开对应角色会话；记录当前视图，
  // 只有窗口聚焦且会话匹配时才把主动消息视为已读。
  useEffect(() => {
    if (!activeId) return
    setActiveConversationUuid(activeId)

    const markRead = () => {
      if (document.hasFocus() && getActiveConversationUuid() === activeId) {
        setConversations((current) =>
          current.map((conversation) =>
            conversation.id === activeId
              ? { ...conversation, unread: 0 }
              : conversation,
          ),
        )
        useNotificationStore.getState().markConversationRead(activeId)
        void ackBatchProactive(activeId).catch(() => { })
      }
    }

    markRead()
    window.addEventListener("focus", markRead)
    return () => {
      window.removeEventListener("focus", markRead)
      if (getActiveConversationUuid() === activeId) {
        setActiveConversationUuid("")
      }
    }
  }, [activeId, setConversations])

  // 新的行动选项到达时自动展开提示区：否则用户手动收过一次提示后，
  // 后续每轮生成的选项都会被 showHints 挡住，看起来像"选项没生成"。
  const storyChoicesKeyRef = useRef("");
  useEffect(() => {
    if (active?.type !== "story") return;
    const key = active.scene.choices.map((choice) => `${choice.id}:${choice.text}`).join("|");
    if (!key || key === storyChoicesKeyRef.current) return;
    storyChoicesKeyRef.current = key;
    setShowHints(true);
  }, [active]);

  // 仅开发环境：把工具实时状态挂到 window 上，方便自动化采样，
  // 不参与任何业务逻辑，生产构建会被 import.meta.env.DEV 去掉。
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__dlgDebug = {
      sending: isSending,
      thinking: Boolean(thinking),
      tools: thinkingTools.map((tool) => ({
        name: tool.name,
        status: tool.status,
        label: tool.label,
      })),
    };
  });
  const roleplayCharacter = useMemo<DialogueCharacter | undefined>(() => {
    if (!active || (active.type !== "roleplay" && active.type !== "story")) {
      return undefined;
    }
    const fallback =
      active.type === "roleplay"
        ? characters[active.charId]
        : characters[String(active.agentId)];
    const name =
      active.agentName ||
      fallback?.name ||
      active.title ||
      (active.type === "story" ? "剧情角色" : "角色");
    const storyAvatar = active.type === "story" ? active.avatar : "";
    const storyAvatarUrl =
      /^(https?:|data:|file:|\/)/i.test(storyAvatar) ||
        /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(storyAvatar)
        ? storyAvatar
        : "";
    return {
      id: `agent-${active.id}`,
      name,
      avatar:
        (active.type === "roleplay" ? active.agentAvatar : fallback?.avatar) ||
        Array.from(name)[0] ||
        "角",
      color:
        (active.type === "roleplay" ? active.agentColor : fallback?.color) ||
        fallback?.color ||
        (active.type === "story" ? "#A78BFA" : "#64748B"),
      tagline:
        (active.type === "roleplay"
          ? active.agentTagline
          : fallback?.tagline) ||
        (active.type === "story" ? active.subtitle : "") ||
        "",
      status: "在线",
      emotion: "自然",
      avatarUrl:
        active.type === "roleplay"
          ? active.agentAvatarUrl
          : fallback?.avatarUrl || storyAvatarUrl || undefined,
    };
  }, [active]);

  const storyParticipantCharacters = useMemo(
    () =>
      Object.fromEntries(
        storyParticipants.map((participant) => {
          const id = String(participant.id);
          return [
            id,
            toDialogueCharacter(id, {
              name: participant.name,
              avatar: participant.avatar,
              description: participant.description,
            }),
          ];
        }),
      ),
    [storyParticipants],
  );

  const sessionMembers = useMemo<DialogueCharacterId[]>(() => {
    if (!active) return [];
    if (active.type === "group") return active.members;
    if (active.type === "story") {
      return Array.from(
        new Set(
          [
            active.agentId ? String(active.agentId) : "",
            ...(storyParticipants.length > 0
              ? storyParticipants.map((participant) => String(participant.id))
              : active.scene.members),
          ].filter(Boolean),
        ),
      );
    }
    return [active.charId];
  }, [active, storyParticipants]);

  const toggleCameraSession = useCallback(async () => {
    if (
      cameraSession.status === "active" ||
      cameraSession.status === "starting"
    ) {
      stopCameraSession();
      return;
    }
    try {
      await startCameraSession();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "摄像头开启失败",
      );
    }
  }, [cameraSession.status]);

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
  }, [activeId, conversations]);

  /**
   * 当前角色模型的四项能力开关（后台「能力与提示词」配置）。
   * 关闭「支持输出思考」时思考模式对这台模型无效，统一按关闭处理：
   * 界面不显示开关、不请求推理、历史里的思考内容也不渲染。
   */
  const modelCapabilities = useModelCapabilities(active?.agentId, activeId);
  const effectiveThinkingMode = thinkingMode && modelCapabilities.reasoning;

  const {
    send,
    retryUserMessage,
    dropFailedMessage,
    editMessage,
    stop,
    isSending,
    waitingForInteraction,
    sendingConversationIds,
    waitingInteractionIds,
    resolvePersistedInteraction,
    resumePendingTools,
    thinking,
    thinkingReasoning,
    thinkingTools,
    thinkingStages,
    thinkingStartedAt,
    queuedMessages,
    updateQueuedMessage,
    removeQueuedMessage,
    sendQueuedMessageNow,
    clearQueuedMessages,
    recordVoiceCallEnd,
    followSignal,
    personaSnapshot,
  } = useDialogueChat({
    activeId,
    active,
    setActiveId,
    setConversations,
    mergeServerConversations,
    ensurePendingConversation,
    isWechatConversation,
    speaking,
    agentName: active?.agentName,
    streamMode,
    thinkingMode: effectiveThinkingMode,
    lifeEnabled,
    computerAwarenessEnabled,
    capabilities: modelCapabilities,
    capabilitiesAgentId: active?.agentId,
  });
  const persona = useDialoguePersona(
    activeId,
    active?.agentId,
    active?.agentName,
    isSending,
  );

  // 每轮对话/工具扣费结束（isSending 落沿）后向后端重拉余额：done 事件的
  // remaining_points 只覆盖对话本身，工具/TTS 等后续扣费要靠这次确认，
  // 否则余额与「积分已用完」横幅会停在旧值。
  const wasSendingRef = useRef(false);
  useEffect(() => {
    if (wasSendingRef.current && !isSending) {
      void refreshAccountPoints(true);
    }
    wasSendingRef.current = isSending;
  }, [isSending, refreshAccountPoints]);


  /*
   * 刷新后的补拉。
   *
   * 页面刷新会拆掉正在跑的 SSE，但服务端的工具循环带 ignore_user_abort，
   * 会继续把这一轮跑完并落库。刷新后前端只拿到那一刻的快照，之后写入的
   * 消息再没有任何通道送达，界面就停在「行，我进后端翻翻」这种中间态。
   *
   * 这里在「本地没有正在生成」时定期把更新的消息合并进来：只追加 id 更大
   * 的消息，不覆盖已有气泡，所以重复执行是安全的。开头几轮节奏快一点，
   * 之后放慢，避免长时间空转把接口打出压力。
   */
  const hasRunningThinkingTool = thinkingTools.some(
    (tool) => tool.status === "running",
  );
  // 时间线里还挂着一张等用户选择的卡片（ask_user_choice / request_user_approval）：
  // 这一轮其实没结束，只是服务端在等客户端把选择结果回传。
  const hasPendingInteraction =
    active?.messages.some(
      (message) =>
        message.role === "ai" &&
        Array.isArray(message.tools) &&
        message.tools.some(
          (tool) =>
            tool.status === "running" &&
            (tool.name === "ask_user_choice" ||
              tool.name === "request_user_approval"),
        ),
    ) ?? false;

  useEffect(() => {
    if (!activeId || typeof window === "undefined") return;
    if (!historyStates[activeId]?.loaded) return;
    // 本地正在流式生成：气泡由 SSE 自己维护，轮询会和它抢同一批消息。
    if (isSending) return;
    // 还有工具在等结果（尤其是 ask_user_choice 等用户选择）时同样不能补拉：
    // 这一轮还没落定，服务端已经先把用户消息落库了，补拉会把同一条再追加一次。
    if (hasRunningThinkingTool || hasPendingInteraction) return;

    let cancelled = false;
    let timer: number | undefined;
    let attempt = 0;
    const tick = async () => {
      if (cancelled) return;
      try {
        await appendNewerMessages(activeId);
      } catch {
        // 补拉失败不影响界面，下一轮继续试。
      }
      if (cancelled) return;
      attempt += 1;
      timer = window.setTimeout(tick, attempt <= 5 ? 4000 : 15000);
    };
    timer = window.setTimeout(tick, 3000);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [activeId, isSending, hasRunningThinkingTool, hasPendingInteraction, historyStates, appendNewerMessages]);

  /**
   * 「数据管理 → 清除历史记录」成功后，后端已删掉全部会话与消息。
   * 如果此刻正停在对话页，必须立刻停流并清空本地列表/消息，
   * 否则界面还停留在已删除的会话上，甚至能继续往旧会话发消息。
   */
  useEffect(() => {
    const handleHistoryCleared = () => {
      stop();
      clearQueuedMessages();
      void clearCachedMessages();
      setConversations([]);
      setActiveId("");
      pendingStartRef.current = null;
      navigate("/dialogue", { replace: true });
    };
    window.addEventListener("conversations-cleared", handleHistoryCleared);
    // 设置是独立窗口，其清除历史的 CustomEvent 到不了这里，
    // 需监听主进程经 settings-window:changed 转发来的跨窗口广播。
    const unsubscribe = window.settingsWindow?.onChange((payload) => {
      if (
        payload &&
        typeof payload === "object" &&
        "__conversationsCleared" in payload
      ) {
        handleHistoryCleared();
      }
    });
    return () => {
      window.removeEventListener("conversations-cleared", handleHistoryCleared);
      unsubscribe?.();
    };
  }, [stop, clearQueuedMessages, setConversations, setActiveId, navigate]);

  const createConversation = () => {
    // 新建会话未登录拦截（路由守卫之外组件自身兜底）
    if (!authUser) {
      navigate("/login");
      return;
    }
    setCreateGroupOpen(true);
  };

  /*
   * 自动发送意图只在进入页面时读取一次并记住。
   * 会话激活 / 创建后会把地址改写为纯 ?uuid=...，不能再从地址里判断，
   * 否则参数被清掉的那一刻就会被当成「不需要发送」，消息静默丢失。
   */
  const autoSendRequestedRef = useRef(searchParams.get("autosend") === "1");
  const autoSendRequested = autoSendRequestedRef.current;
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

    // 兼容按会话 uuid 暂存的旧入口；首页先跳转的入口按助手 id 暂存。
    const pendingAgent = homeAutosendAgentRef.current;
    const pendingForActive =
      pendingAgent !== "" &&
      Number(active.agentId) === Number(pendingAgent);
    const entry =
      takeHomeEntry(activeId) ??
      (pendingForActive ? takePendingHomeEntry(pendingAgent) : null);
    if (!entry) return;

    autoSentConversationRef.current = activeId;
    navigate(`/dialogue?uuid=${encodeURIComponent(activeId)}`, {
      replace: true,
    });
    const attachments: ComposerAttachment[] = (entry.attachments ?? []).map(
      (item, index) => ({
        id: `home-entry-${index}`,
        name: item.name,
        size: 0,
        isImage: item.isImage,
        previewUrl: item.dataUrl,
        dataUrl: item.dataUrl,
        // 首页已上传过非图片附件，这里直接复用服务端文件 ID。
        uploadStatus: item.isImage || item.serverId ? "ready" : "error",
        serverId: item.serverId,
        uploadError: item.isImage || item.serverId ? undefined : "附件尚未上传",
      }),
    );
    void send(entry.message, attachments, [], entry.bindings);
  }, [active, activeId, autoSendRequested, navigate, send]);

  const responderName =
    active?.type === "roleplay"
      ? roleplayCharacter?.name || characters[active.charId]?.name || "角色"
      : active?.type === "group"
        ? active.title
        : undefined;

  /*
   * 语音通话改为独立窗口后，主窗口只负责「发起」和「收尾」：
   * 点击按钮通过 IPC 让主进程开窗，通话本身完全在通话窗里跑。
   * 这样主窗口最小化/切会话都不影响这通电话，也不用在这里维护媒体状态。
   */
  const [voiceCallActive, setVoiceCallActive] = useState(false)

  const startVoiceCall = useCallback(() => {
    if (!activeId || !active) return
    setVoiceCallActive(true)
    void window.voiceCallWindow?.open({
      conversationId: activeId,
      // 通话窗据此读取角色开场白，接通时主动说第一句。
      agentId: active.agentId,
      agentName: responderName || active.agentName || active.title || "",
      avatarUrl:
        active.type === "roleplay"
          ? active.agentAvatarUrl || active.agentAvatar || ""
          : "",
      virtualLifeEnabled: Boolean(active.virtualLifeEnabled),
    })
  }, [active, activeId, responderName])

  // 通话窗关闭（挂断或点右上角）：主窗口同步按钮状态。
  useEffect(() => {
    return window.voiceCallWindow?.onClosed((payload) => {
      setVoiceCallActive(false)
      if (payload?.conversationId) {
        void recordVoiceCallEnd(
          payload.conversationId,
          Number(payload.durationSeconds) || 0,
        )
      }
    })
  }, [recordVoiceCallEnd])
  // 顶栏与角色速览共用：关系阶段/情绪优先用 agent 自己的反思状态（模型产出），
  // 虚拟生命只补充 availability（睡着了/忙）。只有 agent 还没有反思版本时才回落到生命快照。
  const agentPersona =
    persona.persona.version > 0 ? persona.persona : null;
  // 虚拟生命开启时，页头和关系卡片必须使用同一份实时生命快照；
  // 否则会出现页头显示“想找你说话”、关系卡却还停留在旧心情的分裂状态。
  const displayPersona = useMemo(
    () => mergePersonaWithLifeSnapshot(
      persona.persona,
      lifeEnabled ? personaSnapshot : null,
    ),
    [lifeEnabled, persona.persona, personaSnapshot],
  );
  const headerPersona = active
    ? {
      stage: displayPersona.stage,
      mood: displayPersona.mood,
      availability: lifeEnabled ? personaSnapshot?.availability : undefined,
      scene: lifeEnabled ? personaSnapshot?.scene : undefined,
      sceneNote: lifeEnabled ? personaSnapshot?.sceneNote : undefined,
      sceneText: lifeEnabled ? personaSnapshot?.sceneText : undefined,
      conversationScene:
        lifeEnabled ? undefined : agentPersona?.scene?.trim() || undefined,
    }
    : undefined;
  const liveProcessLabel = useMemo(
    () =>
      [...thinkingStages]
        .reverse()
        .find(
          (stage) => stage.status === "active" || stage.status === "error",
        )?.label,
    [thinkingStages],
  );

  return (
    <DialogueIdentityProvider activeId={activeId}>
      <DialogueCharactersProvider
        /*
         * 单角色会话也要按数字 id 拉一次角色详情：
         * 侧栏角色卡片要展示简介（agents.description），只靠会话列表拿不到；
         * 会话里的 charId 是 "agent-1077" 这种带前缀的 id，接口只认数字，
         * 所以这里统一换回 agentId 再交给详情加载器。
         */
        members={
          active?.type === "roleplay"
            ? active.agentId
              ? [String(active.agentId)]
              : []
            : sessionMembers
        }
        initialCharacters={
          active?.type === "story" ? storyParticipantCharacters : undefined
        }
      >
        <div className="dialogue-root relative flex h-full w-full overflow-hidden bg-(--dlg-bg) font-sans text-(--dlg-text)">
          <DynamicBackground
            mood={active?.type === "story" ? active.scene.mood : "calm"}
          />

          <AmbientDecor />
          {/* 窄窗口下两侧栏变成抽屉：加一层可点击关闭的遮罩，避免直接压住对话 */}
          {leftOpen && (
            <div
              className="dialogue-scrim absolute inset-0 z-[35] bg-black/20 backdrop-blur-[2px] min-[1024px]:hidden"
              onClick={() => setLeftOpen(false)}
              aria-hidden="true"
            />
          )}
          {rightOpen && (
            <div
              className="dialogue-scrim absolute inset-0 z-[35] bg-black/20 backdrop-blur-[2px] min-[1280px]:hidden"
              onClick={() => setRightOpen(false)}
              aria-hidden="true"
            />
          )}

          <ConversationSidebar
            conversations={orderedConversations}
            activeId={activeId}
            wechatUuids={wechatUuids}
            pinnedIds={pinnedSet}
            generatingIds={sendingConversationIds}
            waitingInteractionIds={waitingInteractionIds}
            visible={leftOpen}
            hasMore={conversationHasMore}
            loadingMore={conversationLoadingMore}
            loading={conversationsLoading}
            onLoadMore={() => void loadMoreConversations()}
            onSelect={handleSelectConversation}
            onCreate={createConversation}
            onCollapse={() => setLeftOpen(false)}
            onTogglePin={handleTogglePin}
            onStartProactive={(id) => void handleStartProactive(id)}
            onClearHistory={(id) => void handleClearConversationHistory(id)}
            onDelete={(id) => void handleDeleteConversation(id)}
          />

          <CreateGroupDialog
            open={createGroupOpen}
            onClose={() => setCreateGroupOpen(false)}
            onSuccess={(group) => {
              setCreateGroupOpen(false);
              navigate(`/dialogue?uuid=${encodeURIComponent(group.uuid)}`, {
                replace: true,
              });
            }}
          />

          {/* 群聊专用成员状态面板：逐成员展示状态，与单聊身份侧栏语义不同，不复用 */}
          <GroupMembersSidebar
            visible={rightOpen && isGroup}
            groupUuid={isGroup ? activeId : undefined}
            onClose={() => setRightOpen(false)}
          />

          <CharacterIdentitySidebar
            visible={rightOpen && Boolean(active) && !isGroup}
            members={sessionMembers}
            speaking={speaking}
            isStory={isStory}
            sceneProgress={active?.type === "story" ? active.scene.progress : 0}
            agentId={active?.agentId}
            roleplayCharacter={roleplayCharacter}
            personaState={displayPersona}
            lifeEnabled={conversationLifeEnabled}
            onToggleLife={() => void toggleLife()}
            computerAwarenessEnabled={computerAwarenessEnabled}
            onToggleComputerAwareness={() => void toggleComputerAwareness()}
            requestedTab="config"
            requestedTabNonce={configTabNonce}
            conversationUuid={active?.id}
            onOpenMemory={() => {
              const agentId = active?.agentId;
              navigate(agentId ? `/memory?agent=${agentId}` : "/memory");
            }}
            onSpeakingChange={setSpeaking}
            onClose={() => setRightOpen(false)}
          />

          {/*
            右侧停靠区：侧浏览器要和角色面板一起排在消息区右侧。
            之前 BrowserSidebar 是根容器的 flex 兄弟，会被 absolute 的角色面板压住，
            同时角色面板预留的 mr 又把它推出去，结果三者互相覆盖。
            这里把「消息区 + 侧浏览器」包成一层，右侧 margin 由这层承担：
            从右到左 = 角色面板 → 侧浏览器 → 消息区。
          */}
          <div
            className={`relative z-10 flex min-h-0 min-w-0 flex-1 overflow-hidden transition-[margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${leftOpen ? "min-[1024px]:ml-(--dlg-left-w)" : ""
              } ${(rightOpen && active) || wardrobeOpen ? "min-[1280px]:mr-(--dlg-right-w)" : ""}`}
          >
            <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {active ? (
                <>
                  <DialogueHeader
                    leftOpen={leftOpen}
                    rightOpen={rightOpen}
                    title={active?.type === "group"
                      ? active.title
                      : responderName || active?.title || ""}
                    persona={headerPersona}
                    accentColor={activeDisplay?.color}
                    browserOpen={browserOpen}
                    conversations={orderedConversations}
                    activeId={activeId}
                    onSelectConversation={handleSelectConversation}
                    onCreateConversation={createConversation}
                    onToggleLeft={() => setLeftOpen((value) => !value)}
                    onToggleRight={() => setRightOpen((value) => !value)}
                    onToggleBrowser={toggleBrowser}
                    onStartVoiceCall={startVoiceCall}
                    voiceCallActive={voiceCallActive}
                    cameraActive={cameraSession.status === "active"}
                    onToggleCamera={() => void toggleCameraSession()}
                  />
                  {isGroup ? (
                    <GroupChatPanel
                      uuid={activeId}
                      showHeader={false}
                      onDeleted={() => {
                        setActiveId("");
                        setConversations((current) =>
                          current.filter((item) => item.id !== activeId),
                        );
                        navigate("/dialogue", { replace: true });
                      }}
                      onConversationsChanged={() => {
                        const token = getClientToken();
                        void loadConversationPage(1)
                          .then((response) => {
                            if (token) {
                              void saveCachedConversationList(
                                response.items,
                                token,
                              );
                            }
                          })
                          .catch(() => { });
                      }}
                    />
                  ) : (
                    <>
                      <div className="relative min-h-0 flex-1" data-dialogue-viewport>
                        <MessageTimeline
                          showReasoning={effectiveThinkingMode}
                          messages={active?.messages ?? []}
                          conversationId={activeId}
                          agentId={active?.agentId}
                          thinking={thinking}
                          thinkingReasoning={thinkingReasoning}
                          onRetryMessage={(text, messageId) => {
                            /*
                             * 和常见对话产品一致：失败那条原地重发，不新增气泡。
                             * 只有长文本会换成附件消息，这时把原失败气泡摘掉。
                             */
                            const value = text.trim();
                            if (value.length > LONG_TEXT_THRESHOLD) {
                              void (async () => {
                                try {
                                  const attachment =
                                    await uploadLongTextAsAttachment(value);
                                  dropFailedMessage(messageId);
                                  await send(LONG_TEXT_MARKER, [attachment], [], []);
                                } catch (error) {
                                  message.error(
                                    `长内容转附件失败：${
                                      error instanceof Error
                                        ? error.message
                                        : "请拆短后重试或手动上传文件"
                                    }`,
                                  );
                                }
                              })();
                              return;
                            }
                            retryUserMessage(messageId, text);
                          }}
                          thinkingTools={thinkingTools}
                          thinkingStages={thinkingStages}
                          thinkingStartedAt={thinkingStartedAt}
                          sending={isSending}
                          streamMode={streamMode}
                          followSignal={followSignal}
                          roleplayCharacter={roleplayCharacter}
                          fallbackCharacter={isStory ? roleplayCharacter : undefined}
                          storyMode={isStory}
                          characterOverrideScope={isStory ? "message" : "conversation"}
                          historyLoading={historyStates[activeId]?.loading ?? false}
                          historyHasMore={historyStates[activeId]?.hasMore ?? false}
                          historyLoadingOlder={
                            historyStates[activeId]?.loadingOlder ?? false
                          }
                          onLoadOlder={loadOlderMessages}
                          onOpenLink={openLinkInSidebar}
                          onSelectChoice={(text) => void send(text)}
                          onResolveInteraction={resolvePersistedInteraction}
                          onResumeTools={resumePendingTools}
                          onEditMessage={editMessage}
                          editDisabled={isSending || waitingForInteraction}
                        />
                      </div>

                      <div className="relative z-30 w-full shrink-0">
                        <div className="dialogue-column flex flex-col gap-3 pb-3 empty:pb-0">
                          <QueuedMessages
                            items={queuedMessages}
                            onEdit={updateQueuedMessage}
                            onRemove={removeQueuedMessage}
                            onSendNow={sendQueuedMessageNow}
                          />
                          {effectivePoints !== null &&
                            effectivePoints > 0 &&
                            effectivePoints <= 30 && (
                              <button
                                type="button"
                                onClick={() => navigate("/recharge")}
                                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-700 transition-colors hover:bg-amber-500/15 dark:text-amber-300"
                              >
                                <Coins className="size-3.5" />
                                积分即将耗尽（积分余额剩余{" "}
                                {effectivePoints.toFixed(2)}）· 去充值
                              </button>
                            )}
                          {!outOfPoints &&
                            active?.type === "story" &&
                            !isWechatConversation &&
                            showHints &&
                            (active.scene.choices.length > 0 ? (
                              <StoryChoices
                                choices={active.scene.choices}
                                onChoose={(choice) => send(choice.text)}
                              />
                            ) : (
                              <div className="rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/80 px-4 py-3 text-center text-xs text-(--dlg-text-muted)">
                                暂无可选剧情提示，可以直接输入你的行动。
                              </div>
                            ))}
                          {/* {accountPointsUnavailable && !usingOwnModel && (
                            <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11.5px] text-red-600 dark:text-red-300">
                              <span>积分服务暂时不可用，请稍后重试</span>
                              <button
                                type="button"
                                disabled={accountPointsRefreshing}
                                onClick={() => {
                                  setPointsPaused(false);
                                  void refreshAccountPoints();
                                }}
                                className="cursor-pointer font-medium underline underline-offset-2 disabled:cursor-wait disabled:opacity-60"
                              >
                                {accountPointsRefreshing ? "刷新中…" : "重试"}
                              </button>
                            </div>
                          )} */}
                          {outOfPoints && (
                            <div className="overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface) shadow-[0_18px_48px_-32px_rgba(0,0,0,0.45)]">
                              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-start gap-3">
                                  {/* <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--color-accent)/12 text-(--color-accent)">
                          <Coins className="size-5" />
                        </span> */}
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-[13px] font-semibold text-(--dlg-text)">
                                        积分已用完
                                      </p>
                                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                        对话已暂停
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[11.5px] leading-4 text-(--dlg-text-muted)">
                                      积分余额{" "}
                                      {effectivePoints !== null
                                        ? effectivePoints.toFixed(2)
                                        : "--"}{" "}
                                      积分。充值后即可继续发送消息，TA
                                      还在等你回来。
                                    </p>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2 max-sm:w-full">
                                  <button
                                    type="button"
                                    onClick={() => navigate("/recharge")}
                                    className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--color-accent-strong) px-3.5 text-[12px] font-semibold text-(--color-accent-fg) transition-all hover:brightness-110 active:scale-[0.98] sm:flex-none"
                                  >
                                    <Coins className="size-3.5" />
                                    去充值
                                  </button>
                                  <button
                                    type="button"
                                    disabled={accountPointsRefreshing}
                                    onClick={() => void handleViewBalance()}
                                    className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-(--dlg-border) px-3 text-[12px] text-(--dlg-text-muted) transition-colors hover:border-(--dlg-text-muted)/40 hover:text-(--dlg-text) disabled:cursor-wait disabled:opacity-60 max-sm:flex-1"
                                  >
                                    {accountPointsRefreshing
                                      ? "刷新中…"
                                      : "查看余额"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                        <DialogueComposer
                            disabled={outOfPoints}
                            disabledHint="积分已用完，充值后即可继续发送"
                            isGroup={isGroup}
                            isStory={isStory}
                            responderName={responderName}
                            showHints={showHints}
                            sending={isSending}
                            waitingForInteraction={waitingForInteraction}
                            onShowHintsChange={setShowHints}
                            onSend={send}
                            onBusySend={(mode, text, busyAttachments, skillIds) => {
                              void send(text, busyAttachments, skillIds ?? [], [], {
                                queueMode: mode,
                              });
                            }}
                            onStop={stop}
                            proactiveEnabled={proactiveSchedule.enabled}
                            proactiveLoading={proactiveSchedule.loading}
                            thinkingEnabled={effectiveThinkingMode}
                            thinkingAvailable={modelCapabilities.reasoning}
                            imageAttachmentsEnabled={modelCapabilities.vision}
                            onToggleThinking={() =>
                              setThinkingMode((current) => !current)
                            }
                            onToggleProactive={(enabled) => {
                              if (proactiveSchedule.loading) return;
                              void proactiveSchedule.toggle(enabled).then((saved) => {
                                if (!saved) return;
                                setConversations((current) =>
                                  current.map((conversation) =>
                                    conversation.id === activeId
                                      ? { ...conversation, proactiveEnabled: enabled }
                                      : conversation,
                                  ),
                                );
                              });
                            }}
                            cameraSessionActive={cameraSession.status === "active"}
                            terminalApprovalMode={terminalApprovalMode}
                            conversationId={activeId}
                            onToggleCameraSession={() => void toggleCameraSession()}
                            onTerminalApprovalModeChange={(mode) => {
                              if (mode === "full" && terminalApprovalMode !== "full") {
                                setMaxPermissionPromptOpen(true);
                                return;
                              }
                              setTerminalApprovalMode(mode);
                            }}
                          />
                        </div>
                    </>
                  )}
                </>
              ) : (
                <DialogueWelcome />
              )}
            </main>

            <BrowserSidebar
              key={activeId || "new"}
              isOpen={effectiveBrowserOpen}
              backgroundMounted={browserBackground}
              onToggle={toggleBrowser}
              url={effectiveBrowserUrl}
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

          {confirmDialog.dialog}

          <MaxPermissionDialog
            open={maxPermissionPromptOpen}
            onCancel={() => setMaxPermissionPromptOpen(false)}
            onConfirm={() => {
              setMaxPermissionPromptOpen(false);
              setTerminalApprovalMode("full");
            }}
          />

          {contentMenu && (
            <ContentContextMenu
              anchor={contentMenu}
              items={contentMenuItems}
              onClose={() => setContentMenu(null)}
            />
          )}
        </div>
      </DialogueCharactersProvider>
    </DialogueIdentityProvider>
  );
}





/**
 * 在界面上高亮一个元素并浮出一条提示，供 client_highlight 使用。
 *
 * 纯 DOM 实现：不引入额外组件、不改动原有渲染树，几秒后自动清理。
 * 按可见文字优先匹配（用户说的通常是「那个按钮」），选择器只作兜底。
 */
function highlightClientElement(input: {
  text?: string;
  selector?: string;
  message?: string;
  durationMs?: number;
}): boolean {
  if (typeof document === "undefined") return false;
  const duration = input.durationMs ?? 4000;

  let target: HTMLElement | null = null;
  if (input.selector) {
    try {
      target = document.querySelector<HTMLElement>(input.selector);
    } catch {
      // 非法选择器（模型偶尔会给出带空格的描述），回落到文字匹配
      target = null;
    }
  }
  if (!target && input.text) {
    const wanted = input.text.trim();
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, a, [role="button"], input, textarea, label, h1, h2, h3',
      ),
    );
    target =
      nodes.find((el) => (el.textContent ?? "").trim() === wanted) ??
      nodes.find((el) => (el.textContent ?? "").includes(wanted)) ??
      null;
  }
  if (!target) return false;

  const element = target;
  element.scrollIntoView({ block: "center", behavior: "smooth" });
  element.classList.add("client-highlight");

  const rect = element.getBoundingClientRect();
  const bubble = document.createElement("div");
  bubble.className = "client-highlight-bubble";
  bubble.textContent = input.message || "看这里";
  bubble.style.left = `${rect.left + rect.width / 2}px`;
  bubble.style.top = `${Math.max(8, rect.top - 38)}px`;
  document.body.appendChild(bubble);

  window.setTimeout(() => {
    element.classList.remove("client-highlight");
  }, duration);
  window.setTimeout(() => bubble.remove(), duration);
  return true;
}

/**
 * 页面层登录守卫（不依赖路由整页守卫）：未登录保留会话栏框架
 * （「会话」标题栏，无计数/搜索/新建）+ 主内容区统一未登录卡片；
 * DialogueContent 不挂载，会话/积分等需登录请求不会发出，
 * 也不展示初始假会话。登录后原样渲染对话页。
 */
export default function Dialogue() {
  return (
    <RequireLogin
      fallback={
    <div className="dialogue-root relative flex h-full w-full overflow-hidden bg-(--dlg-bg) font-sans text-(--dlg-text)">
      <aside
        aria-label="会话列表"
        className="dialogue-panel flex h-full w-[var(--dlg-left-w)] shrink-0 flex-col border-r border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl max-[1023px]:hidden"
      >
        <div className="shrink-0 px-3 pb-3 pt-4">
          <div className="flex items-center gap-2 px-1">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-(--dlg-text)">
              会话
            </h2>
          </div>
        </div>
      </aside>
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="flex min-h-full items-center justify-center">
          <LoginRequiredState />
        </div>
      </main>
    </div>
      }
    >
      <DialogueContent />
    </RequireLogin>
  );
}
