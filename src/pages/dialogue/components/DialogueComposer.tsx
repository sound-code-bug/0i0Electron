import {
  BellRing,
  ArrowUp,
  Brain,
  Camera,
  ChevronDown,
  Lightbulb,
  Mic,
  Paperclip,
  Plus,
  Check,
  ShieldCheck,
  Square,
  Waves,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { message } from "@/components/ui/message";
import ComposerAttachments from "@/components/composer/ComposerAttachments";
import {
  createComposerAttachments,
  releaseComposerAttachment,
  uploadComposerAttachment,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import { useSpeechInput } from "@/hooks/useSpeechInput";
import { getMySkills, type InstalledSkill } from "@/services/api/client-characters";
import { appendInputText, getComposerPlaceholder } from "../utils/composer";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import DialogueIconButton from "./DialogueIconButton";
import {
  TERMINAL_APPROVAL_MODE_OPTIONS,
  type TerminalApprovalMode,
} from "@/services/terminal-approval-mode";

const MAX_ATTACHMENTS = 4;

/** 输入框内的模式开关：常显，不再收进「更多」菜单 */
function ModeChip({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 text-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${active
          ? "border-(--color-accent)/45 bg-(--color-accent)/10 text-(--color-accent-text)"
          : "border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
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
  sending?: boolean;
  onShowHintsChange: (visible: boolean) => void;
  onSend: (
    text: string,
    attachments: ComposerAttachment[],
    skillIds: number[],
  ) => void;
  onStop: () => void;
  proactiveEnabled?: boolean;
  proactiveLoading?: boolean;
  onToggleProactive?: (enabled: boolean) => void;
  /* ---- 以下原本在顶栏，现统一收进输入区工具条 ---- */
  streamMode: boolean;
  thinkingMode: boolean;
  onToggleStreamMode: () => void;
  onToggleThinkingMode: () => void;
  cameraSessionActive: boolean;
  terminalApprovalMode: TerminalApprovalMode;
  onToggleCameraSession: () => void;
  onTerminalApprovalModeChange: (mode: TerminalApprovalMode) => void;
}

export default function DialogueComposer({
  isGroup,
  isStory,
  responderName,
  showHints,
  disabled = false,
  sending = false,
  onShowHintsChange,
  onSend,
  onStop,
  proactiveEnabled = false,
  proactiveLoading = false,
  onToggleProactive,
  cameraSessionActive,
  terminalApprovalMode,
  onToggleCameraSession,
  onTerminalApprovalModeChange,
}: DialogueComposerProps) {
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const approvalRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const skillMenuRef = useRef<HTMLDivElement>(null);
  const dragDepthRef = useRef(0);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  /** 已发送的附件仍被气泡引用，保留到页面卸载时统一回收 */
  const sentAttachmentsRef = useRef<ComposerAttachment[]>([]);
  const identity = useDialogueIdentity();

  const refreshInstalledSkills = useCallback(async () => {
    try {
      const response = await getMySkills();
      const enabled = (response.data?.data ?? []).filter(
        (skill) => skill.is_enabled,
      );
      setInstalledSkills(enabled);
      return enabled;
    } catch {
      setInstalledSkills([]);
      return [];
    }
  }, []);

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

  useEffect(() => {
    void refreshInstalledSkills();
  }, [refreshInstalledSkills]);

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
    const handleSkillsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{
        enabled?: boolean
        skillId?: number
      }>).detail
      void refreshInstalledSkills().then((skills) => {
        if (
          detail?.enabled &&
          detail.skillId &&
          skills.some((skill) => skill.skill_id === detail.skillId)
        ) {
          setSelectedSkillIds((current) =>
            current.includes(detail.skillId!)
              ? current
              : [...current, detail.skillId!],
          )
        }
      })
    }

    window.addEventListener('skills-changed', handleSkillsChanged)
    return () => {
      window.removeEventListener('skills-changed', handleSkillsChanged)
    }
  }, [refreshInstalledSkills]);

  useEffect(() => {
    if (!skillMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        skillMenuRef.current &&
        !skillMenuRef.current.contains(event.target as Node)
      ) {
        setSkillMenuOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setSkillMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [skillMenuOpen]);

  const addFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;
    const available = MAX_ATTACHMENTS - attachmentsRef.current.length;
    if (available <= 0) {
      message.warning(`最多添加 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    const created = createComposerAttachments(files.slice(0, available));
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
  }, []);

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
    if (disabled) return;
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
  }, [addFiles, disabled]);

  const uploading = attachments.some(
    (item) => item.uploadStatus === "uploading",
  );

  const submit = () => {
    const text = input.trim();
    if (disabled || (!text && attachments.length === 0)) return;
    if (uploading) {
      message.warning("附件上传中，请稍候");
      return;
    }
    if (attachments.some((item) => item.uploadStatus === "error")) {
      message.warning("有附件上传失败，请移除后重试");
      return;
    }
    onSend(text, attachments, selectedSkillIds);
    sentAttachmentsRef.current.push(...attachments);
    setInput("");
    // 已发送的附件仍被乐观消息引用，这里只清空列表，预览地址随页面卸载回收。
    setAttachments([]);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!disabled && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
    if (event.key === "Escape") clearInput();
  };

  const canSubmit =
    !disabled &&
    !uploading &&
    (Boolean(input.trim()) || attachments.length > 0);
  const handlePrimaryAction = () => {
    if (listening) {
      toggleVoiceInput();
      return;
    }
    if (sending) {
      onStop();
      return;
    }
    submit();
  };
  const toggleSkill = (skillId: number) => {
    setSelectedSkillIds((current) =>
      current.includes(skillId)
        ? current.filter((id) => id !== skillId)
        : [...current, skillId],
    );
  };

  const approvalOption =
    TERMINAL_APPROVAL_MODE_OPTIONS.find(
      (option) => option.value === terminalApprovalMode,
    ) ?? TERMINAL_APPROVAL_MODE_OPTIONS[0];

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
          className={`relative rounded-2xl border bg-(--dlg-panel) backdrop-blur-xl transition-colors duration-300 ${focused || dragging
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
                ? "该会话来自微信 ClawBot，请直接在微信中发送消息"
                : sending
                  ? "生成中，Enter 可排队发送下一条…"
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

          {/* 对话工具开关；流式与思考是唯一模式，不再提供关闭入口 */}


          <div className="toolbar flex items-center justify-between px-3 pb-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {/* 高频动作在左：附件优先，其次语音，再是工具 */}
              <DialogueIconButton
                icon={Paperclip}
                label="添加附件"
                onClick={() => fileInputRef.current?.click()}
                size="sm"
              />
              <DialogueIconButton
                icon={Mic}
                label={listening ? "停止语音输入" : "语音输入"}
                active={listening}
                onClick={toggleVoiceInput}
                size="sm"
              />
              <div ref={skillMenuRef} className="relative">
                <DialogueIconButton
                  icon={Plus}
                  label="选择 Skill"
                  active={selectedSkillIds.length > 0}
                  onClick={() => setSkillMenuOpen((value) => !value)}
                  size="sm"
                />
                {skillMenuOpen && (
                  <div className="absolute bottom-10 left-0 z-50 w-64 overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-2xl">
                    <div className="px-2.5 py-2 text-[10px] uppercase tracking-[0.16em] text-(--dlg-text-muted)">
                      已安装 Skill
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      {installedSkills.length === 0 ? (
                        <p className="px-3 py-5 text-center text-xs text-(--dlg-text-muted)">
                          暂无已启用 Skill
                        </p>
                      ) : (
                        installedSkills.map((skill) => {
                          const selected = selectedSkillIds.includes(skill.skill_id);
                          return (
                            <button
                              key={skill.skill_id}
                              type="button"
                              onClick={() => toggleSkill(skill.skill_id)}
                              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-(--dlg-hover)"
                            >
                              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-(--dlg-border)">
                                {selected && <Check className="size-3" />}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-xs text-(--dlg-text)">
                                  {skill.name}
                                </span>
                                <span className="mt-0.5 block line-clamp-2 text-[10px] text-(--dlg-text-muted)">
                                  {skill.remark || "暂无说明"}
                                </span>
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSkillIds([])}
                      className="mt-1 w-full rounded-lg px-2.5 py-2 text-left text-[10px] text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                    >
                      清除选择，使用自动匹配
                    </button>
                  </div>
                )}
              </div>

              <ModeChip
                icon={Camera}
                label="视觉"
                active={cameraSessionActive}
                onClick={onToggleCameraSession}
              />
              {!isGroup && onToggleProactive && (
                <ModeChip
                  icon={BellRing}
                  label="主动回复"
                  active={proactiveEnabled}
                  onClick={() => onToggleProactive(!proactiveEnabled)}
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
            </div>

            <div className="flex shrink-0 items-center gap-2 pl-2">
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
              <div ref={approvalRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={approvalOpen}
                  title={approvalOption.description}
                  onClick={() => {
                    setApprovalOpen((value) => !value);
                  }}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${terminalApprovalMode === "full"
                      ? "border-red-500/45 text-red-500"
                      : terminalApprovalMode === "auto"
                        ? "border-(--color-accent)/45 bg-(--color-accent)/10 text-(--color-accent)"
                        : "border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                    }`}
                >
                  <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.8} />
                  <span>{approvalOption.label}</span>
                  <ChevronDown
                    className={`size-3 shrink-0 transition-transform ${approvalOpen ? "rotate-180" : ""}`}
                    strokeWidth={2}
                  />
                </button>
                {approvalOpen && (
                  <div className="absolute bottom-9 right-0 z-50 w-60 overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-xl">
                    {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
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
              {sending && canSubmit && !listening && (
                <button
                  type="button"
                  onClick={submit}
                  aria-label="排队发送"
                  title="排队发送（当前回复结束后自动发送）"
                  className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-(--dlg-border) bg-(--dlg-surface) text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/45 hover:text-(--color-accent)"
                >
                  <ArrowUp className="size-4" strokeWidth={2} />
                </button>
              )}
              <button
                type="button"
                data-slot="dialogue-send-button"
                onClick={handlePrimaryAction}
                disabled={!canSubmit && !listening && !sending}
                aria-label={
                  listening
                    ? "停止语音输入"
                    : sending
                      ? "暂停生成"
                      : "发送消息"
                }
                aria-pressed={listening || sending}
                title={
                  listening
                    ? "停止语音输入"
                    : sending
                      ? "暂停生成"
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
                {listening || sending ? (
                  <>
                    {listening && (
                      <span
                        className="pointer-events-none absolute inset-0 animate-ping rounded-full border border-(--color-accent)/45"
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
      </div>
    </div>
  );
}
