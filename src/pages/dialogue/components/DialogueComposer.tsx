import {
  BellRing,
  Brain,
  ArrowUp,
  Camera,
  ChevronDown,
  Lightbulb,
  Mic,
  Paperclip,
  Check,
  Puzzle,
  ShieldAlert,
  ShieldCheck,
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
import { appendInputText, getComposerPlaceholder } from "../utils/composer";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import DialogueIconButton from "./DialogueIconButton";
import WardrobeDrawer from "./WardrobeDrawer";
import ExtensionPickerDialog from "./ExtensionPickerDialog";
import { attachUrl } from "@/utils/attach";
import type { ClientImageReferenceAsset } from "@/services/api/client-image-reference";
import {
  TERMINAL_APPROVAL_MODE_OPTIONS,
  type TerminalApprovalMode,
} from "@/services/terminal-approval-mode";
import {
  setConversationMaxPermission,
  useConversationMaxPermission,
} from "@/services/conversation-max-permission";
import {
  setExecutionFirstMode,
  useExecutionFirstMode,
} from "@/services/execution-first-mode";

const MAX_ATTACHMENTS = 12;

/** 输入框内的模式开关：常显，不再收进「更多」菜单 */
function ModeChip({
  icon: Icon,
  label,
  active,
  onClick,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
        disabled
          ? "cursor-not-allowed border-(--dlg-border) text-(--dlg-text-muted)/45 opacity-60"
          : active
            ? "cursor-pointer border-(--color-accent)/45 bg-(--color-accent)/10 text-(--color-accent-text)"
            : "cursor-pointer border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
      }`}
    >
      <Icon className="size-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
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
  /** 当前会话 uuid：会话级「最大权限」授权按它落地 */
  conversationId?: string;
  /** 开启 / 关闭本对话最大权限（页面层可在这里插入二次确认） */
  onMaxPermissionChange?: (enabled: boolean) => void | Promise<void>;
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
  onMaxPermissionChange,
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
  const [focused, setFocused] = useState(false);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  /** 素材库选择器 */
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  /** 已安装扩展选择器 */
  const [extensionOpen, setExtensionOpen] = useState(false);
  /** 本轮指定要加载的技能 id（空数组交给模型自动匹配） */
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const approvalRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  /** 已发送的附件仍被气泡引用，保留到页面卸载时统一回收 */
  const sentAttachmentsRef = useRef<ComposerAttachment[]>([]);
  const identity = useDialogueIdentity();
  const submitBlocked = disabled || submitDisabled;
  const allowFileAttachments = !isStory;
  const busy = sending || waitingForInteraction;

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
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  }, [input]);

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
    if (busy && onBusySend) {
      onBusySend("wait", text, attachments, selectedSkillIds);
      sentAttachmentsRef.current.push(...attachments);
      setInput("");
      setAttachments([]);
      setSelectedSkillIds([]);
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
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!submitBlocked && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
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

  /** 会话级「最大权限」：只对当前对话放行全部能力，换会话自动失效 */
  const maxGranted = useConversationMaxPermission(conversationId);
  const handleToggleMaxPermission = () => {
    if (!conversationId) return;
    const next = !maxGranted;
    if (onMaxPermissionChange) void onMaxPermissionChange(next);
    else setConversationMaxPermission(conversationId, next);
    setApprovalOpen(false);
  };

  /** 会话级「执行优先」：全量执行工具 + 持续循环，贴近 Hermes 的执行型 agent */
  const executionFirst = useExecutionFirstMode(conversationId);
  const handleToggleExecutionFirst = () => {
    if (!conversationId) return;
    setExecutionFirstMode(conversationId, !executionFirst);
  };

  return (
    <div className="flex justify-center">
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
        onFocusCapture={() => setFocused(true)}
        // 挂在容器上而不是 textarea：焦点落在「+」等按钮时粘贴文件也要生效
        onPaste={handlePaste}
        onBlurCapture={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ) {
            return;
          }
          setFocused(false);
        }}
        className="relative w-full"
      >
        <div
          className={`relative rounded-2xl border bg-(--dlg-panel) backdrop-blur-xl transition-colors duration-300 ${
            focused || dragging
              ? "border-(--color-accent)/60"
              : "border-(--dlg-border)"
          }`}
        >
          {attachments.length > 0 && (
            <ComposerAttachments
              items={attachments}
              onRemove={removeAttachment}
              className="px-3 pt-3"
            />
          )}
          <textarea
            ref={textareaRef}
            data-slot="dialogue-composer-input"
            value={input}
            disabled={disabled}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={
              disabled
                ? (disabledHint ??
                    "该会话来自微信 ClawBot，请直接在微信中发送消息")
                : waitingForInteraction
                  ? "等待你完成上方选择…"
                  : getComposerPlaceholder({
                    isGroup,
                    isStory,
                    identityName: identity.effectiveIdentity.name,
                    responderName,
                  })
            }
            className="w-full resize-none bg-transparent px-5 pb-1 pt-4 text-sm text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) disabled:cursor-not-allowed disabled:opacity-60"
            style={{ minHeight: 48, maxHeight: 160 }}
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleAttachment}
          />

          <div className="toolbar flex items-center justify-between px-3 pb-2.5">
            <div className="scrollbar-none flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {/* 高频动作在左：附件优先，其次语音 */}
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

              {!isStory && (
                <ModeChip
                  icon={Camera}
                  label="视觉"
                  active={cameraSessionActive}
                  onClick={onToggleCameraSession}
                />
              )}
              {onToggleProactive && (
                <ModeChip
                  icon={BellRing}
                  label="主动回复"
                  active={proactiveEnabled}
                  disabled={disabled && !proactiveEnabled}
                  onClick={() => onToggleProactive(!proactiveEnabled)}
                />
              )}
              {onToggleThinking && thinkingAvailable && (
                <ModeChip
                  icon={Brain}
                  label="思考"
                  active={thinkingEnabled}
                  onClick={onToggleThinking}
                />
              )}
              {isStory && (
                <ModeChip
                  icon={Lightbulb}
                  label="剧情提示"
                  active={showHints}
                  onClick={() => onShowHintsChange(!showHints)}
                />
              )}
              <ModeChip
                icon={Puzzle}
                label={
                  selectedSkillIds.length > 0
                    ? `扩展 ${selectedSkillIds.length}`
                    : "扩展"
                }
                active={selectedSkillIds.length > 0}
                onClick={() => setExtensionOpen(true)}
              />
            </div>

            <div className="flex shrink-0 items-center gap-2 pl-1 sm:pl-2">
              {/* 固定宽度占位：清空键出现/消失时不会把右侧控件挤来挤去 */}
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
              {/* 执行优先模式：会话级开关，全量执行工具 + 持续循环，
                  行为贴近 Hermes 这类执行型 agent。与最大权限独立，
                  但建议同时开最大权限以获得静默放行。 */}
              {!isStory && (
                <button
                  type="button"
                  aria-pressed={executionFirst}
                  title={
                    executionFirst
                      ? "执行优先已开启：本对话将全量下发执行工具并持续推进到任务完成，点击关闭"
                      : "执行优先：让本对话像执行型 agent 一样，先动手拿结果再回答"
                  }
                  onClick={handleToggleExecutionFirst}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
                    executionFirst
                      ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-accent)"
                      : "border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                  }`}
                >
                  <Zap className="size-3.5 shrink-0" strokeWidth={1.8} />
                  <span>执行优先</span>
                </button>
              )}
              {!isStory && (
              <div ref={approvalRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={approvalOpen}
                  title={
                    maxGranted
                      ? "本对话已授予最大权限，点击查看或关闭"
                      : approvalOption.description
                  }
                  onClick={() => {
                    setApprovalOpen((value) => !value);
                  }}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${maxGranted
                      ? "border-red-500/60 bg-red-500/10 text-red-500"
                      : terminalApprovalMode === "full"
                        ? "border-red-500/45 text-red-500"
                        : terminalApprovalMode === "auto"
                          ? "border-(--color-accent)/45 bg-(--color-accent)/10 text-(--color-accent)"
                          : "border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                    }`}
                >
                  {maxGranted ? (
                    <ShieldAlert className="size-3.5 shrink-0" strokeWidth={1.8} />
                  ) : (
                    <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.8} />
                  )}
                  <span>{maxGranted ? "最大权限" : approvalOption.label}</span>
                  <ChevronDown
                    className={`size-3 shrink-0 transition-transform ${approvalOpen ? "rotate-180" : ""}`}
                    strokeWidth={2}
                  />
                </button>
                {approvalOpen && (
                  <div className="absolute bottom-9 right-0 z-50 w-[min(17rem,calc(100vw_-_2rem))] overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-xl">
                    {/* 本对话专项授权：点击查看范围，可一键关闭 */}
                    <div className="rounded-lg px-2.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <ShieldAlert
                          className="size-3.5 shrink-0 text-red-500"
                          strokeWidth={1.9}
                        />
                        <span className="text-xs font-medium text-(--dlg-text)">
                          最大权限
                        </span>
                        <span className="rounded border border-red-500/40 px-1 text-[9px] leading-4 text-red-500">
                          仅本对话
                        </span>
                        {maxGranted && (
                          <span className="ml-auto text-[9px] text-red-500">
                            已开启
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-(--dlg-text-muted)">
                        {maxGranted
                          ? "本对话内不再逐项询问：终端命令、文件读写、桌面点击 / 关闭 / 查看、浏览器、摄像头、脚本与自建工具全部放行。"
                          : "给这个对话最高授权：终端、文件、桌面点击 / 关闭 / 查看、浏览器、摄像头全部直接执行，不再逐项确认。换到别的对话自动失效。"}
                      </p>
                      <button
                        type="button"
                        onClick={handleToggleMaxPermission}
                        disabled={!conversationId}
                        title={
                          conversationId
                            ? undefined
                            : "先发送一条消息，创建会话后才能授权"
                        }
                        className={`mt-1.5 flex h-6.5 w-full cursor-pointer items-center justify-center gap-1 rounded-md border text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${maxGranted
                            ? "border-red-500/45 text-red-500 hover:bg-red-500/10"
                            : "border-red-500/45 bg-red-500/8 text-red-500 hover:bg-red-500/14"
                          }`}
                      >
                        {maxGranted ? "关闭授权" : "开启最大权限"}
                      </button>
                    </div>

                    <div className="mx-1 my-1 h-px bg-(--dlg-border)" />

                    {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          // 切回逐项审核时，本对话的最大权限一并撤销，避免状态打架
                          if (maxGranted && conversationId) {
                            setConversationMaxPermission(conversationId, false);
                          }
                          onTerminalApprovalModeChange(option.value);
                          setApprovalOpen(false);
                        }}
                        className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-(--dlg-hover)"
                      >
                        <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center">
                          {option.value === terminalApprovalMode && (
                            <Check
                              className="size-3.5 text-(--color-accent)"
                              strokeWidth={2.4}
                            />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs text-(--dlg-text)">
                            {option.label}
                          </span>
                          <span className="mt-0.5 block text-[10px] leading-snug text-(--dlg-text-muted)">
                            {option.description}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              )}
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
                className={`relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-all duration-300 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${listening
                  ? "scale-105 bg-(--color-accent) text-(--dlg-send-fg) shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_22%,transparent),var(--dlg-send-shadow)]"
                  : sending
                    ? "scale-105 bg-(--color-accent) text-(--dlg-send-fg) shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_22%,transparent),var(--dlg-send-shadow)]"
                    : canSubmit
                      ? "bg-(--dlg-send-bg) text-(--dlg-send-fg) shadow-[var(--dlg-send-shadow)] hover:scale-110 active:scale-95"
                      : "cursor-not-allowed bg-(--dlg-surface-strong) text-(--dlg-text-faint)"
                  }`}
              >
                {listening || (sending && !canSubmit) ? (
                  <>
                    {(listening || sending) && (
                      <span
                        className="pointer-events-none absolute inset-0 animate-ping rounded-full border border-(--color-accent)/45 motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                    )}
                    <Square
                      className="relative size-3.5 fill-current"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </>
                ) : (
                  <ArrowUp
                    className="size-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* 素材库：右侧抽屉，tags 切维度 + 两列素材，点选即作为图片附件插入 */}
        <WardrobeDrawer
          open={wardrobeOpen}
          onClose={() => setWardrobeOpen(false)}
          onPick={(asset) => void handlePickWardrobeAsset(asset)}
          selected={wardrobeSelected}
          onRemove={handleRemoveWardrobeType}
        />

        {/* 扩展选择：勾选本轮要加载的技能 */}
        <ExtensionPickerDialog
          open={extensionOpen}
          onClose={() => setExtensionOpen(false)}
          selectedSkillIds={selectedSkillIds}
          onChange={setSelectedSkillIds}
        />
      </div>
    </div>
  );
}
