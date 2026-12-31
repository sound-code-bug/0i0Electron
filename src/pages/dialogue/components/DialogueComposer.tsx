import {
  ArrowUp,
  BellDot,
  Camera,
  Sparkles,
  Lightbulb,
  Mic,
  Paperclip,
  Plus,
  Shirt,
  Check,
  ShieldCheck,
  Shield,
  ShieldAlert,
  Square,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { message } from "@/components/ui/message";
import ComposerAttachments from "@/components/composer/ComposerAttachments";
import {
  MAX_COMPOSER_ATTACHMENTS,
  createComposerAttachments,
  dataUrlToBlob,
  isImageFile,
  releaseComposerAttachment,
  uploadComposerAttachment,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import { useSpeechInput } from "@/hooks/useSpeechInput";
import { conversationModelKey } from "@/stores/modelStore";
import { appendInputText } from "../utils/composer";
import {
  LONG_TEXT_MARKER,
  LONG_TEXT_THRESHOLD,
  uploadLongTextAsAttachment,
} from "../utils/long-text";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import DialogueIconButton from "./DialogueIconButton";
import ModelPickerButton from "./ModelPickerButton";
import WardrobeDrawer from "./WardrobeDrawer";
import ExtensionPickerMenu from "./ExtensionPickerMenu";
import { attachUrl } from "@/utils/attach";
import type { ClientImageReferenceAsset } from "@/services/api/client-image-reference";
import {
  TERMINAL_APPROVAL_MODE_OPTIONS,
  type TerminalApprovalMode,
} from "@/services/terminal-approval-mode";
import {
  setExecutionFirstMode,
  useExecutionFirstMode,
} from "@/services/execution-first-mode";
import { useSendKey } from "@/components/settings/useSettings";

const MAX_ATTACHMENTS = 12;
/** 当前桌面输入区完整工具条能舒适排布所需的最小宽度。 */
const COMPACT_COMPOSER_WIDTH = 460;
/** 退出紧凑布局需要更大的宽度，避免在阈值附近来回切换。 */
const EXPANDED_COMPOSER_WIDTH = 500;
/** 操作宫格在更宽时从 4 列增加到 5 列。 */
const FIVE_COLUMN_ACTIONS_WIDTH = 480;

function observeBorderBoxWidth(entry: ResizeObserverEntry): number {
  const inlineSize = entry.borderBoxSize?.[0]?.inlineSize;
  return Number.isFinite(inlineSize) && Number(inlineSize) > 0
    ? Number(inlineSize)
    : entry.target.getBoundingClientRect().width;
}

/**
 * 权限模式的下拉图标：从收紧到放开递进。
 * 手动=盾牌（每次都要问）、自动=带勾的盾、完全=警示盾。
 */
const APPROVAL_MODE_ICON: Record<TerminalApprovalMode, LucideIcon> = {
  manual: Shield,
  auto: ShieldCheck,
  full: ShieldAlert,
};

function ComposerActionCell({
  icon: Icon,
  label,
  active = false,
  disabled = false,
  onClick,
  title,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active || undefined}
      title={title ?? label}
      className="group flex min-w-0 cursor-pointer flex-col items-center gap-1.5 outline-none disabled:cursor-not-allowed disabled:opacity-35 focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
    >
      <span
        className={`grid size-12 place-items-center rounded-2xl transition-[background-color,color,transform] duration-150 group-hover:-translate-y-0.5 group-active:scale-95 ${
          active
            ? "bg-(--color-accent)/14 text-(--color-accent)"
            : "bg-(--dlg-surface) text-(--dlg-text) group-hover:bg-(--dlg-hover)"
        }`}
      >
        <Icon className="size-5" strokeWidth={active ? 2.2 : 1.9} />
      </span>
      <span className="max-w-full truncate text-[10.5px] leading-4 text-(--dlg-text-muted)">
        {label}
      </span>
    </button>
  );
}

interface DialogueComposerProps {
  isGroup: boolean;
  isStory: boolean;
  responderName?: string;
  showHints: boolean;
  disabled?: boolean;
  /** disabled 时的输入框提示文案（默认是微信会话提示） */
  disabledHint?: string;
  /** 允许继续编辑和添加附件，但暂时禁止发送（例如群聊详情仍在加载） */
  submitDisabled?: boolean;
  sending?: boolean;
  /** The current tool is paused until the user answers an interaction card. */
  waitingForInteraction?: boolean;
  onShowHintsChange: (visible: boolean) => void;
  onSend: (
    text: string,
    attachments: ComposerAttachment[],
    skillIds?: number[],
  ) => void;
  /** 当前轮仍在执行时，把新消息追加到队列。 */
  onBusySend?: (
    mode: "insert" | "wait",
    text: string,
    attachments: ComposerAttachment[],
    skillIds?: number[],
  ) => void;
  onStop: () => void;
  proactiveEnabled?: boolean;
  proactiveLoading?: boolean;
  onToggleProactive?: (enabled: boolean) => void;
  /** 思考模式：开启时模型先思考再回答，关闭时首字更快 */
  thinkingEnabled?: boolean;
  /** 当前模型是否支持输出思考（后台开关）；false 时整个「思考」按钮不出现 */
  thinkingAvailable?: boolean;
  onToggleThinking?: () => void;
  /**
   * 当前模型是否支持图片识别（后台开关）。
   * false 时输入框不接受图片：文件选择、拖拽、粘贴里的图片都会被过滤掉，
   * 普通文档附件不受影响。
   */
  imageAttachmentsEnabled?: boolean;
  /* ---- 以下原本在顶栏，现统一收进输入区工具条 ---- */
  cameraSessionActive: boolean;
  terminalApprovalMode: TerminalApprovalMode;
  /** 当前会话 uuid */
  conversationId?: string;
  onToggleCameraSession: () => void;
  onTerminalApprovalModeChange: (mode: TerminalApprovalMode) => void;
}

export default function DialogueComposer({
  isGroup,
  isStory,
  responderName,
  showHints,
  disabled = false,
  disabledHint,
  submitDisabled = false,
  sending = false,
  waitingForInteraction = false,
  onShowHintsChange,
  onSend,
  onBusySend,
  onStop,
  proactiveEnabled = false,
  proactiveLoading = false,
  onToggleProactive,
  thinkingEnabled = true,
  thinkingAvailable = true,
  onToggleThinking,
  imageAttachmentsEnabled = true,
  cameraSessionActive,
  terminalApprovalMode,
  conversationId,
  onToggleCameraSession,
  onTerminalApprovalModeChange,
}: DialogueComposerProps) {
  // 输入框草稿按会话保存：切到别的页面/对话再回来、甚至刷新页面，文字都还在。
  const draftKey = conversationId ? `dialogue-draft:${conversationId}` : "";
  const [input, setInput] = useState(() => {
    if (!draftKey || typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(draftKey) ?? "";
    } catch {
      return "";
    }
  });
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  /** 素材库选择器 */
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  /** 窄宽下由右侧「+」展开的微信式操作宫格 */
  const [compactActionsOpen, setCompactActionsOpen] = useState(false);
  /** 操作宫格当前页（每页 4×2 格） */
  const [compactActionPage, setCompactActionPage] = useState(0);
  /** 按输入区自身宽度切换，侧边浏览器挤压聊天列时也会及时响应。 */
  const [compactLayout, setCompactLayout] = useState(false);
  const [composerWidth, setComposerWidth] = useState(0);
  /** 本轮指定要加载的技能 id（空数组交给模型自动匹配） */
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const approvalRef = useRef<HTMLDivElement>(null);
  const composerRootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  /** 已发送的附件仍被气泡引用，保留到页面卸载时统一回收 */
  const sentAttachmentsRef = useRef<ComposerAttachment[]>([]);
  const identity = useDialogueIdentity();
  /** 发送键偏好（设置页「通用 - 输入与窗口」），跟随设置广播实时更新 */
  const sendKey = useSendKey();
  const submitBlocked = disabled || submitDisabled;
  const allowFileAttachments = !isStory;
  const busy = sending || waitingForInteraction;
  const hasDraft = Boolean(input.trim() || attachments.length > 0);

  /*
   * 草稿读写合并成一个 effect：切换会话时只「载入新草稿」，不把旧会话的
   * 输入写进新 key（两个 effect 分开写会出现：载入 B 的同时把 A 的内容
   * 存成 B 的草稿，导致串台）。
   */
  const draftKeyRef = useRef(draftKey);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (draftKeyRef.current !== draftKey) {
      // 会话切换：先把旧的收好（上面的写入已经在 input 变化时完成），
      // 再载入新会话自己的草稿。
      draftKeyRef.current = draftKey;
      if (!draftKey) {
        setInput("");
        return;
      }
      try {
        setInput(window.localStorage.getItem(draftKey) ?? "");
      } catch {
        setInput("");
      }
      return;
    }
    if (!draftKey) return;
    try {
      if (input) window.localStorage.setItem(draftKey, input);
      else window.localStorage.removeItem(draftKey);
    } catch {
      // 存储不可用（隐私模式/配额满）时只是没有草稿，不影响发送。
    }
  }, [draftKey, input]);

  /*
   * 生成中的状态（「思考中」占位）由消息时间线末尾承载：放在输入框内部会把它
   * 顶高一行，一发送/一结束消息区就重新排版一次。输入框这里只保留边框高亮和
   * 顶部扫光线（不占布局）。
   */
  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    const root = composerRootRef.current;
    if (!root) return;
    const update = (width: number) => {
      if (width <= 0) return;
      setComposerWidth(width);
      setCompactLayout((current) =>
        current
          ? width < EXPANDED_COMPOSER_WIDTH
          : width < COMPACT_COMPOSER_WIDTH,
      );
    };
    update(root.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) update(observeBorderBoxWidth(entry));
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (compactLayout) return;
    setCompactActionsOpen(false);
  }, [compactLayout]);

  useEffect(
    () => () => {
      attachmentsRef.current.forEach(releaseComposerAttachment);
      sentAttachmentsRef.current.forEach(releaseComposerAttachment);
    },
    [],
  );

  useEffect(() => {
    if (allowFileAttachments) return;
    setAttachments((current) => {
      current.forEach(releaseComposerAttachment);
      return [];
    });
  }, [allowFileAttachments]);

  const insertIntoInput = useCallback((value: string) => {
    setInput((current) => appendInputText(current, value));
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  const { listening, toggle: toggleVoiceInput } = useSpeechInput(
    insertIntoInput,
  );

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    // 换行而不是横向滚动：一行高度起步，内容多了按行往上长，到上限才内部纵向滚。
    const maxHeight = compactLayout ? 120 : 160;
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
    textarea.style.overflowX = "hidden";
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [compactLayout, input]);

  /**
   * 打开 / 切换会话后自动聚焦输入框：进来就能直接打字。
   * - 有交互卡片等回答时让出焦点：此时数字键要用来选选项，抢焦点会让按键既输入又选中
   * - 焦点已在别的输入控件上（编辑某条消息、搜会话）时不抢，避免打断用户正在做的事
   */
  useEffect(() => {
    if (disabled || waitingForInteraction) return;
    const frame = requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && active !== textarea) {
        const editingElsewhere =
          active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.isContentEditable;
        if (editingElsewhere) return;
      }
      textarea.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [conversationId, disabled, waitingForInteraction]);

  // 点外面 / Esc 关闭弹出层
  useEffect(() => {
    if (!approvalOpen) return;
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (approvalRef.current?.contains(target)) return;
      setApprovalOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setApprovalOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [approvalOpen]);

  useEffect(() => {
    if (!compactActionsOpen) return;
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (composerRootRef.current?.contains(event.target as Node)) return;
      setCompactActionsOpen(false);
      setApprovalOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setCompactActionsOpen(false);
      setApprovalOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [compactActionsOpen]);

  const addFiles = useCallback((files: File[]) => {
    if (!allowFileAttachments) {
      message.warning("剧情模式仅支持纯文字对话");
      return;
    }
    if (files.length === 0) return;
    // 后台关闭「支持图片识别」时，图片一律不进输入框。
    // 文档类附件照旧可用，只是模型看不到图片。
    let accepted = files;
    if (!imageAttachmentsEnabled) {
      accepted = files.filter((file) => !isImageFile(file));
      if (accepted.length < files.length) {
        message.warning("当前模型未开启图片识别，无法上传图片");
      }
      if (accepted.length === 0) return;
    }
    const available = MAX_ATTACHMENTS - attachmentsRef.current.length;
    if (available <= 0) {
      message.warning(`最多添加 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    const created = createComposerAttachments(accepted.slice(0, available));
    setAttachments((current) => [...current, ...created]);
    // 选中即上传，避免发送时才发现附件不可用。
    created.forEach((item) => {
      if (item.isImage || !item.file) return;
      void uploadComposerAttachment(item).then((uploaded) => {
        setAttachments((current) =>
          current.map((entry) =>
            entry.id === uploaded.id
              ? {
                ...entry,
                uploadStatus: uploaded.uploadStatus,
                serverId: uploaded.serverId,
                uploadError: uploaded.uploadError,
              }
              : entry,
          ),
        );
      });
    });
  }, [allowFileAttachments, imageAttachmentsEnabled]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target) releaseComposerAttachment(target);
      return current.filter((item) => item.id !== id);
    });
  }, []);

  const clearInput = useCallback(() => {
    setInput("");
    setAttachments((current) => {
      current.forEach(releaseComposerAttachment);
      return [];
    });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  const handleAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    addFiles(files);
  };

  /**
   * 粘贴文件：从资源管理器复制的文件、截图工具生成的图片都走这里。
   *
   * 普通文本粘贴不受影响——没有文件时直接返回，交给浏览器默认行为。
   * Windows 上复制文件时有效数据在 clipboardData.files；
   * 少数场景（部分截图工具）只在 items 里给 file，所以两处都取。
   */
  const handlePaste = (event: ClipboardEvent<HTMLElement>) => {
    if (disabled || !allowFileAttachments) return;
    const clipboard = event.clipboardData;
    if (!clipboard) return;

    const files: File[] = Array.from(clipboard.files ?? []);
    if (files.length === 0) {
      for (const item of Array.from(clipboard.items ?? [])) {
        if (item.kind !== "file") continue;
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length === 0) return;

    event.preventDefault();
    addFiles(files);
  };

  // 拖拽整窗生效：文件拖到程序任意位置都算「拖进当前对话」，
  // 不再要求精确落在输入框上。window 级监听避免嵌套元素反复触发 dragleave。
  useEffect(() => {
    if (!allowFileAttachments) return;
    const hasFiles = (event: globalThis.DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");

    const onDragEnter = (event: globalThis.DragEvent) => {
      if (disabled || !hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setDragging(true);
    };
    const onDragOver = (event: globalThis.DragEvent) => {
      if (disabled || !hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDragLeave = (event: globalThis.DragEvent) => {
      if (disabled || !hasFiles(event)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragging(false);
    };
    const onDrop = (event: globalThis.DragEvent) => {
      if (disabled) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) addFiles(files);
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [addFiles, allowFileAttachments, disabled]);

  const uploading = attachments.some(
    (item) => item.uploadStatus === "uploading",
  );

  /**
   * 长文本自动转附件：把输入框里那一大段包成文件上传，再发一条短消息。
   *
   * 桌面端普通附件默认只传本地路径，这里是客户端合成的文本，没有真实路径，
   * 必须走上传接口，服务端才能把正文注入模型上下文。
   */
  const sendLongTextAsAttachment = async (text: string) => {
    try {
      const attachment = await uploadLongTextAsAttachment(text);
      const marker = LONG_TEXT_MARKER;
      const nextAttachments = [...attachments, attachment];
      const nextSkillIds = selectedSkillIds;
      setInput("");
      setAttachments([]);
      setSelectedSkillIds([]);
      setCompactActionsOpen(false);
      sentAttachmentsRef.current.push(...nextAttachments);
      if (busy && onBusySend) {
        onBusySend("wait", marker, nextAttachments, nextSkillIds);
        return;
      }
      onSend(marker, nextAttachments, nextSkillIds);
    } catch (error) {
      message.error(
        `长内容转附件失败：${
          error instanceof Error ? error.message : "请拆短后重试或手动上传文件"
        }`,
      );
    }
  };

  const submit = () => {
    const text = input.trim();
    if (submitBlocked || (!text && attachments.length === 0)) return;
    if (uploading) {
      message.warning("附件上传中，请稍候");
      return;
    }
    if (attachments.some((item) => item.uploadStatus === "error")) {
      message.warning("有附件上传失败，请移除后重试");
      return;
    }
    /*
     * 超长文本自动转附件：服务端消息上限 4000 字，请求体校验上限 2 万字，
     * 直接发会先提示过长、再长就是 422。转成文件后模型按附件读，不受消息长度限制。
     */
    if (text.length > LONG_TEXT_THRESHOLD) {
      if (!allowFileAttachments) {
        message.warning("内容过长，当前会话不支持附件，请拆成几条消息发送");
        return;
      }
      const readyFiles = attachments.filter(
        (item) => !item.isImage && item.uploadStatus === "ready",
      ).length;
      if (readyFiles >= 4) {
        message.warning("附件已满 4 个，长内容请拆成几条消息发送");
        return;
      }
      void sendLongTextAsAttachment(text);
      return;
    }
    if (busy && onBusySend) {
      onBusySend("wait", text, attachments, selectedSkillIds);
      sentAttachmentsRef.current.push(...attachments);
      setInput("");
      setAttachments([]);
      setSelectedSkillIds([]);
      setCompactActionsOpen(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
      return;
    }
    onSend(text, attachments, selectedSkillIds);
    sentAttachmentsRef.current.push(...attachments);
    setInput("");
    // 已发送的附件仍被乐观消息引用，这里只清空列表，预览地址随页面卸载回收。
    setAttachments([]);
    // 技能选择是「本轮」的，发出去就清空，下一轮回到自动匹配。
    setSelectedSkillIds([]);
    setCompactActionsOpen(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    /*
     * 输入法组合态（拼音选词等）不处理回车 / Esc：组合中的 Enter 是上屏，
     * 不是发送。isComposing 之外再挡 keyCode 229，兼容部分输入法。
     */
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !submitBlocked) {
      const withCtrl = event.ctrlKey || event.metaKey;
      const shouldSend =
        sendKey === "ctrl-enter"
          ? withCtrl && !event.shiftKey
          : !event.shiftKey;
      if (shouldSend) {
        event.preventDefault();
        submit();
        return;
      }
      // 不发送时走 textarea 默认换行（Ctrl+Enter 模式下的 Enter、
      // Enter 模式下的 Shift+Enter）。
    }
    if (event.key === "Escape") clearInput();
  };

  /**
   * 把素材插成图片附件：同一维度只保留一张，再选会替换旧的。
   * 支持传素材直链（浏览器弹窗）或 data URL（独立窗口选完回传）。
   */
  const insertWardrobeAttachment = useCallback(
    async (type: string, source: string, name: string, assetId?: number) => {
      try {
        const isDataUrl = source.startsWith("data:");
        // data URL 不能用 fetch：页面 CSP 的 connect-src 不放行 data:，
        // 独立素材库窗口回传的正是 data URL，走 fetch 会直接失败。
        const blob = isDataUrl
          ? dataUrlToBlob(source)
          : await (async () => {
              const response = await fetch(source);
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              return response.blob();
            })();
        const ext =
          /\.(webp|png|jpe?g|gif)$/i.exec(source)?.[1] ??
          /^data:image\/([a-z0-9+.-]+)/i.exec(source)?.[1] ??
          "webp";
        const safeName =
          String(name || "素材")
            .replace(/[\\/:*?"<>|]+/g, " ")
            .trim() || "素材";
        const file = new File([blob], `${safeName}.${ext}`, {
          type: blob.type || "image/webp",
        });
        const [created] = createComposerAttachments([file]);
        if (!created) return;
        created.wardrobeType = type;
        created.wardrobeAssetId = assetId;

        // 同维度替换：先去掉该维度的旧图，再加新的
        const withoutSameType = attachmentsRef.current.filter(
          (item) => item.wardrobeType !== type,
        );
        if (withoutSameType.length >= MAX_ATTACHMENTS) {
          message.warning(`最多添加 ${MAX_ATTACHMENTS} 个附件`);
          return;
        }
        setAttachments([...withoutSameType, created]);
      } catch {
        message.error("素材图片加载失败，换一张试试");
      }
    },
    [],
  );

  /** 素材库弹窗里点选一张（浏览器回退用；每维度一张，可继续选别的维度） */
  const handlePickWardrobeAsset = (asset: ClientImageReferenceAsset) => {
    void insertWardrobeAttachment(
      asset.type,
      attachUrl(asset.image),
      asset.title || "素材",
      asset.id,
    );
  };


  // 顶栏（侧边浏览器按钮左侧）的素材库入口通过事件打开抽屉：
  // 抽屉状态和素材转附件的逻辑都在输入框这边，避免状态跨组件提升。
  // 素材库和右侧角色面板共用同一个位置，只能开一个，所以两边都留了事件。
  useEffect(() => {
    const openWardrobe = () => setWardrobeOpen(true);
    const closeWardrobe = () => setWardrobeOpen(false);
    window.addEventListener("dialogue:open-wardrobe", openWardrobe);
    window.addEventListener("dialogue:close-wardrobe", closeWardrobe);
    return () => {
      window.removeEventListener("dialogue:open-wardrobe", openWardrobe);
      window.removeEventListener("dialogue:close-wardrobe", closeWardrobe);
    };
  }, []);

  /**
   * 把开关状态同步给对话页：右侧面板是靠「消息区左边距」让位的，
   * 素材库要表现一致，页面得知道它现在是开还是关。
   */
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent<boolean>("dialogue:wardrobe-state", {
        detail: wardrobeOpen,
      }),
    );
  }, [wardrobeOpen]);

  /** 已选素材按维度整理给抽屉用；预览地址取附件的本地 blob 地址 */
  const wardrobeSelected = useMemo(
    () =>
      attachments
        .filter((item) => item.wardrobeType)
        .map((item) => ({
          type: item.wardrobeType as string,
          preview: item.previewUrl ?? "",
          name: item.name,
          assetId: item.wardrobeAssetId,
        })),
    [attachments],
  );

  /** 抽屉底部托盘移除某个维度：同步删掉输入框里的附件 */
  const handleRemoveWardrobeType = useCallback((type: string) => {
    setAttachments((current) =>
      current.filter((item) => item.wardrobeType !== type),
    );
  }, []);

  const canSubmit =
    !submitBlocked &&
    !uploading &&
    (Boolean(input.trim()) || attachments.length > 0);
  const handlePrimaryAction = () => {
    if (listening) {
      toggleVoiceInput();
      return;
    }
    if (sending && !canSubmit) {
      onStop();
      return;
    }
    submit();
  };

  const approvalOption =
    TERMINAL_APPROVAL_MODE_OPTIONS.find(
      (option) => option.value === terminalApprovalMode,
    ) ?? TERMINAL_APPROVAL_MODE_OPTIONS[0];

  /** 会话级「执行优先」：全量执行工具 + 持续循环，贴近 Hermes 的执行型 agent */
  const executionFirst = useExecutionFirstMode(conversationId);
  const handleToggleExecutionFirst = () => {
    if (!conversationId) return;
    setExecutionFirstMode(conversationId, !executionFirst);
  };

  /** 模型选择按会话保存：没有会话时不显示入口，避免选了无处可存 */
  const modelPickerKey = conversationModelKey(conversationId);

  /** 「+」宫格的操作项：按屏铺满，每页 4 列 × 2 行 */
  const compactActionCells: ReactNode[] = [
    <ComposerActionCell
      key="attach"
      icon={Paperclip}
      label="附件"
      disabled={disabled || !allowFileAttachments}
      onClick={() => {
        setCompactActionsOpen(false);
        fileInputRef.current?.click();
      }}
    />,
    <ComposerActionCell
      key="wardrobe"
      icon={Shirt}
      label="素材"
      disabled={disabled || !allowFileAttachments}
      onClick={() => {
        setCompactActionsOpen(false);
        setWardrobeOpen(true);
      }}
    />,
    onToggleProactive ? (
      <ComposerActionCell
        key="proactive"
        icon={BellDot}
        label="主动"
        active={proactiveEnabled}
        disabled={disabled && !proactiveEnabled}
        title="主动回复：模型自行判断何时接着说话"
        onClick={() => {
          setCompactActionsOpen(false);
          onToggleProactive(!proactiveEnabled);
        }}
      />
    ) : null,
    onToggleThinking && thinkingAvailable ? (
      <ComposerActionCell
        key="thinking"
        icon={Sparkles}
        label="思考"
        active={thinkingEnabled}
        disabled={disabled}
        title="思考：开启时模型先思考再回答"
        onClick={() => {
          setCompactActionsOpen(false);
          onToggleThinking();
        }}
      />
    ) : null,
    isStory ? (
      <ComposerActionCell
        key="hints"
        icon={Lightbulb}
        label="提示"
        active={showHints}
        disabled={disabled}
        onClick={() => {
          setCompactActionsOpen(false);
          onShowHintsChange(!showHints);
        }}
      />
    ) : (
      <ComposerActionCell
        key="execution"
        icon={Zap}
        label="执行"
        active={executionFirst}
        disabled={disabled || !conversationId}
        title="执行优先：全量下发执行工具并持续推进任务"
        onClick={() => {
          setCompactActionsOpen(false);
          handleToggleExecutionFirst();
        }}
      />
    ),
    !isStory ? (
      <ComposerActionCell
        key="approval"
        icon={APPROVAL_MODE_ICON[terminalApprovalMode]}
        label="权限"
        active={terminalApprovalMode !== "manual"}
        disabled={disabled}
        title={`${approvalOption.label} · ${approvalOption.description}`}
        onClick={() => setApprovalOpen((value) => !value)}
      />
    ) : null,
    <ComposerActionCell
      key="camera"
      icon={Camera}
      label={cameraSessionActive ? "关镜头" : "镜头"}
      active={cameraSessionActive}
      disabled={disabled}
      onClick={() => {
        setCompactActionsOpen(false);
        onToggleCameraSession();
      }}
    />,
    <div
      key="extension"
      className="flex min-w-0 flex-col items-center gap-1.5"
    >
      <ExtensionPickerMenu
        selectedSkillIds={selectedSkillIds}
        onChange={setSelectedSkillIds}
        disabled={disabled}
        buttonClassName="size-12 rounded-2xl bg-(--dlg-surface) [&_svg]:size-5"
      />
      <span className="max-w-full truncate text-[10.5px] leading-4 text-(--dlg-text-muted)">
        扩展
      </span>
    </div>,
  ].filter(Boolean) as ReactNode[];
  const actionColumnCount =
    composerWidth >= FIVE_COLUMN_ACTIONS_WIDTH ? 5 : 4;
  const actionPageSize = actionColumnCount * 2;
  const compactActionPages: ReactNode[][] = [];
  for (let index = 0; index < compactActionCells.length; index += actionPageSize) {
    compactActionPages.push(
      compactActionCells.slice(index, index + actionPageSize),
    );
  }
  const visibleActionPage = Math.min(
    compactActionPage,
    Math.max(0, compactActionPages.length - 1),
  );
  const visibleActionCells = compactActionPages[visibleActionPage] ?? [];

  return (
    <div
      ref={composerRootRef}
      className={
        compactLayout
          ? // 微信式底部输入条：左右几乎不留白，贴边铺满
            "flex w-full justify-center border-t border-(--dlg-border-soft) bg-(--dlg-panel-solid) px-3 py-2.5"
          : "dialogue-column flex justify-center pb-6 pt-2"
      }
    >
      {/* 整窗拖放提示：文件可以丢在程序任意位置，不止输入框 */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/45 backdrop-blur-sm">
          <div className="rounded-2xl border border-dashed border-(--color-accent)/60 bg-(--dlg-panel) px-8 py-6 text-center shadow-2xl">
            <p className="text-sm text-(--dlg-text)">松手添加到当前对话</p>
            <p className="mt-1 text-[11px] text-(--dlg-text-muted)">
              图片与文档会作为本轮附件
            </p>
          </div>
        </div>
      )}

      <div
        // 挂在容器上而不是 textarea：焦点落在「+」等按钮时粘贴文件也要生效
        onPaste={handlePaste}
        className="relative w-full"
      >
        <div
          className={`relative bg-(--dlg-panel-solid) ${
            compactLayout
              ? ""
              : `rounded-[20px] border shadow-(--shadow-composer) ${
                  dragging
                    ? "border-(--color-accent)/60"
                    : "border-(--dlg-border) focus-within:border-(--dlg-border-strong)"
                }`
          }`}
        >
          {attachments.length > 0 && (
            <ComposerAttachments
              items={attachments}
              onRemove={removeAttachment}
              className={compactLayout ? "px-1 pb-2 pt-1" : "px-3 pt-3"}
            />
          )}
          {compactLayout ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  disabled={disabled}
                  aria-label={listening ? "停止语音输入" : "语音输入"}
                  aria-pressed={listening}
                  title={listening ? "停止语音输入" : "语音输入"}
                  className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:cursor-not-allowed disabled:opacity-40 ${
                    listening
                      ? "bg-(--color-accent)/14 text-(--color-accent)"
                      : "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                  }`}
                >
                  <Mic
                    className="size-4"
                    strokeWidth={listening ? 2.1 : 1.8}
                    aria-hidden="true"
                  />
                </button>

                <div
                  className="flex min-w-0 flex-1 items-end overflow-hidden rounded-[12px] border border-(--dlg-border) bg-(--dlg-surface-strong) transition-colors focus-within:border-(--color-accent)/40"
                >
                  <textarea
                    ref={textareaRef}
                    data-slot="dialogue-composer-input"
                    value={input}
                    disabled={disabled}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    placeholder={disabled ? disabledHint : "输入消息"}
                    title={disabled ? disabledHint : undefined}
                    aria-label="消息输入框"
                    className="block min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-3 py-2.5 text-[14px] leading-5 text-(--dlg-text) outline-none [scrollbar-width:none] placeholder:text-(--dlg-text-faint) [&::-webkit-scrollbar]:hidden disabled:cursor-not-allowed disabled:opacity-60"
                    style={{
                      minHeight: 40,
                      maxHeight: 120,
                      wordBreak: "break-word",
                    }}
                  />
                </div>

                {hasDraft || listening || (sending && !canSubmit) ? (
                  <button
                    type="button"
                    onClick={handlePrimaryAction}
                    disabled={!canSubmit && !listening && !sending}
                    aria-label={
                      listening
                        ? "停止语音输入"
                        : sending && !canSubmit
                          ? "停止生成"
                          : "发送消息"
                    }
                    aria-pressed={listening || sending}
                    title={
                      listening
                        ? "停止语音输入"
                        : sending && !canSubmit
                          ? "停止生成"
                          : "发送消息"
                    }
                    className={`grid size-9 shrink-0 animate-in cursor-pointer place-items-center rounded-full transition-all duration-150 outline-none zoom-in-95 fade-in-0 focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
                      canSubmit || listening || sending
                        ? "bg-(--dlg-send-bg) text-(--dlg-send-fg) hover:opacity-90 active:scale-95"
                        : "cursor-not-allowed bg-(--dlg-surface-strong) text-(--dlg-text-faint)"
                    }`}
                  >
                    {listening || (sending && !canSubmit) ? (
                      <Square className="size-2.5 fill-current" strokeWidth={1.8} />
                    ) : (
                      <ArrowUp className="size-3.5" strokeWidth={2.2} />
                    )}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setApprovalOpen(false);
                    setCompactActionPage(0);
                    setCompactActionsOpen((value) => !value);
                  }}
                  aria-label="更多输入操作"
                  aria-expanded={compactActionsOpen}
                  aria-haspopup="dialog"
                  title="更多输入操作"
                  className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
                    compactActionsOpen
                      ? "bg-(--color-accent)/14 text-(--color-accent)"
                      : "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                  }`}
                >
                  <Plus
                    className={`size-4 transition-transform duration-200 ${
                      compactActionsOpen ? "rotate-45" : ""
                    }`}
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <div
                aria-hidden={!compactActionsOpen}
                inert={!compactActionsOpen}
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  compactActionsOpen
                    ? "grid-rows-[1fr] opacity-100"
                    : "pointer-events-none grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div
                    role="dialog"
                    aria-label="更多输入操作"
                  className="mt-2.5 -mx-3 w-[calc(100%+1.5rem)] border-t border-(--dlg-border) bg-(--dlg-panel-solid) px-4 pb-4 pt-4"
                  >
                  {modelPickerKey && (
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-(--dlg-text-muted)">模型</span>
                      <ModelPickerButton conversationKey={modelPickerKey} disabled={disabled} />
                    </div>
                  )}
                  <div
                    className="grid w-full gap-x-1.5 gap-y-3.5"
                    style={{ gridTemplateColumns: `repeat(${actionColumnCount}, minmax(0, 1fr))` }}
                  >
                    {visibleActionCells}
                  </div>

                  {compactActionPages.length > 1 && (
                    <div className="mt-3 flex items-center justify-center gap-1.5">
                      {compactActionPages.map((_, index) => (
                        <button
                          key={index}
                          type="button"
                          aria-label={`第 ${index + 1} 页`}
                          onClick={() => setCompactActionPage(index)}
                          className={`size-1.5 cursor-pointer rounded-full transition-colors ${
                            index === visibleActionPage
                              ? "bg-(--dlg-text-muted)"
                              : "bg-(--dlg-text-faint)"
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {!isStory && approvalOpen && (
                    <div
                      role="menu"
                      aria-label="选择权限模式"
                      className="mt-3 border-t border-(--dlg-border) pt-2"
                    >
                      {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => {
                        const Icon = APPROVAL_MODE_ICON[option.value];
                        const active = option.value === terminalApprovalMode;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              onTerminalApprovalModeChange(option.value);
                              setApprovalOpen(false);
                            }}
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-xs text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
                          >
                            <Icon
                              className={`size-4 shrink-0 ${
                                active
                                  ? "text-(--color-accent)"
                                  : "text-(--dlg-text-muted)"
                              }`}
                              strokeWidth={1.7}
                            />
                            <span className="flex-1">{option.label}</span>
                            {active && (
                              <Check
                                className="size-3.5 shrink-0 text-(--color-accent)"
                                strokeWidth={2.4}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  </div>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleAttachment}
              />
            </>
          ) : (
            <>
          <textarea
            ref={textareaRef}
            data-slot="dialogue-composer-input"
            value={input}
            disabled={disabled}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={disabled ? disabledHint : "输入消息"}
            className="w-full resize-none bg-transparent px-5 pb-1 pt-4 text-sm text-(--dlg-text) outline-none [scrollbar-width:none] placeholder:text-(--dlg-text-faint) [&::-webkit-scrollbar]:hidden disabled:cursor-not-allowed disabled:opacity-60"
            style={{ minHeight: 48, maxHeight: 160, wordBreak: "break-word" }}
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleAttachment}
          />

          <div className="toolbar flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2">
            {/* 微信式工具条：左侧全图标单行，hover 出 tooltip，开启态用 accent 色 */}
            <div className="flex min-w-0 flex-wrap items-center gap-0.5">
              {modelPickerKey && (
                <ModelPickerButton conversationKey={modelPickerKey} disabled={disabled} />
              )}
              {allowFileAttachments && (
                <DialogueIconButton
                  icon={Paperclip}
                  label="添加附件"
                  onClick={() => fileInputRef.current?.click()}
                  size="sm"
                />
              )}
              <DialogueIconButton
                icon={Mic}
                label={listening ? "停止语音输入" : "语音输入"}
                active={listening}
                onClick={toggleVoiceInput}
                size="sm"
              />
              {onToggleProactive && (
                <DialogueIconButton
                  icon={BellDot}
                  label={proactiveEnabled ? "关闭主动回复" : "开启主动回复"}
                  title="主动回复：模型自行判断何时接着说话"
                  active={proactiveEnabled}
                  disabled={disabled && !proactiveEnabled}
                  onClick={() => onToggleProactive(!proactiveEnabled)}
                  size="sm"
                />
              )}
              {onToggleThinking && thinkingAvailable && (
                <DialogueIconButton
                  icon={Sparkles}
                  label={thinkingEnabled ? "关闭思考" : "开启思考"}
                  title="思考：开启时模型先思考再回答，关闭时首字更快"
                  active={thinkingEnabled}
                  onClick={onToggleThinking}
                  size="sm"
                />
              )}
              {isStory && (
                <DialogueIconButton
                  icon={Lightbulb}
                  label={showHints ? "关闭剧情提示" : "开启剧情提示"}
                  active={showHints}
                  onClick={() => onShowHintsChange(!showHints)}
                  size="sm"
                />
              )}
              <ExtensionPickerMenu
                selectedSkillIds={selectedSkillIds}
                onChange={setSelectedSkillIds}
              />
              {/* 执行优先：会话级开关，全量执行工具 + 持续循环 */}
              {!isStory && (
                <DialogueIconButton
                  icon={Zap}
                  label={executionFirst ? "关闭执行优先" : "开启执行优先"}
                  title={
                    executionFirst
                      ? "执行优先已开启：本对话将全量下发执行工具并持续推进到任务完成，点击关闭"
                      : "执行优先：让本对话像执行型 agent 一样，先动手拿结果再回答"
                  }
                  active={executionFirst}
                  onClick={handleToggleExecutionFirst}
                  size="sm"
                />
              )}
            </div>

            {/* 右侧：权限 + 清空 + 发送 */}
            <div className="flex shrink-0 items-center gap-1">
              {!isStory && (
                <div ref={approvalRef} className="relative">
                  <DialogueIconButton
                    icon={APPROVAL_MODE_ICON[terminalApprovalMode]}
                    label={`权限：${approvalOption.label}`}
                    title={`${approvalOption.label} · ${approvalOption.description}`}
                    aria-haspopup="menu"
                    aria-expanded={approvalOpen}
                    onClick={() => setApprovalOpen((value) => !value)}
                    size="sm"
                    className={
                      terminalApprovalMode === "full"
                        ? "text-red-500 hover:bg-red-500/10 hover:text-red-500"
                        : terminalApprovalMode === "auto"
                          ? "text-(--color-accent)"
                          : undefined
                    }
                  />
                  {approvalOpen && (
                    <div className="absolute bottom-9 right-0 z-50 w-[min(9.5rem,calc(100vw_-_2rem))] overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-xl">
                      {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => {
                        const Icon = APPROVAL_MODE_ICON[option.value];
                        const active = option.value === terminalApprovalMode;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            title={option.description}
                            onClick={() => {
                              onTerminalApprovalModeChange(option.value);
                              setApprovalOpen(false);
                            }}
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
                          >
                            <Icon
                              className={`size-4 shrink-0 ${active ? "text-(--color-accent)" : "text-(--dlg-text-muted)"}`}
                              strokeWidth={1.7}
                            />
                            <span className="flex-1">{option.label}</span>
                            {active && (
                              <Check
                                className="size-3.5 shrink-0 text-(--color-accent)"
                                strokeWidth={2.4}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {/* 固定宽度占位：清空键出现/消失时不挤动发送键 */}
              <span className="inline-flex size-7 items-center justify-center">
                {(input || attachments.length > 0) && (
                  <DialogueIconButton
                    icon={X}
                    label="清空输入"
                    tone="danger"
                    onClick={clearInput}
                    size="sm"
                  />
                )}
              </span>
              <button
                type="button"
                data-slot="dialogue-send-button"
                onClick={handlePrimaryAction}
                disabled={!canSubmit && !listening && !sending}
                aria-label={
                  listening
                    ? "停止语音输入"
                    : sending && !canSubmit
                      ? "停止生成"
                      : "发送消息"
                }
                aria-pressed={listening || sending}
                title={
                  listening
                    ? "停止语音输入"
                    : sending
                      ? "停止生成"
                      : "发送消息"
                }
                className={`relative flex h-8 min-w-14 cursor-pointer items-center justify-center gap-1 rounded-full px-3.5 text-xs font-medium transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${listening
                  ? "bg-(--color-accent) text-(--dlg-send-fg)"
                  : sending
                    ? "bg-(--color-accent) text-(--dlg-send-fg)"
                    : canSubmit
                      ? "bg-(--dlg-send-bg) text-(--dlg-send-fg) shadow-[var(--dlg-send-shadow)] hover:opacity-90 active:scale-95"
                      : "cursor-not-allowed bg-(--dlg-surface-strong) text-(--dlg-text-faint)"
                  }`}
              >
                {listening || (sending && !canSubmit) ? (
                  <>
                    <Square
                      className="relative size-3 fill-current"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>停止</span>
                  </>
                ) : (
                  <span>发送</span>
                )}
              </button>
            </div>
          </div>
            </>
          )}
        </div>

        {/* 素材库：右侧抽屉，tags 切维度 + 两列素材，点选即作为图片附件插入 */}
        <WardrobeDrawer
          open={wardrobeOpen}
          onClose={() => setWardrobeOpen(false)}
          onPick={(asset) => void handlePickWardrobeAsset(asset)}
          selected={wardrobeSelected}
          onRemove={handleRemoveWardrobeType}
        />
      </div>
    </div>
  );
}
