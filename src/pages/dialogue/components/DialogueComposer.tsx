import {
  ArrowUp,
  Lightbulb,
  Mic,
  Paperclip,
  Plus,
  Check,
  Smile,
  Square,
  VenetianMask,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { message } from "@/components/ui/message";
import ComposerAttachments, {
  ComposerDropOverlay,
} from "@/components/composer/ComposerAttachments";
import {
  CHAT_FILE_ACCEPT,
  createComposerAttachments,
  isComposerAttachmentReady,
  releaseComposerAttachment,
  uploadComposerAttachment,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import { useSpeechInput } from "@/hooks/useSpeechInput";
import { getMySkills, type InstalledSkill } from "@/services/api/client-characters";
import { appendInputText, getComposerPlaceholder } from "../utils/composer";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import DialogueIconButton from "./DialogueIconButton";

const MAX_ATTACHMENTS = 4;

interface DialogueComposerProps {
  isGroup: boolean;
  isStory: boolean;
  responderName?: string;
  showHints: boolean;
  disabled?: boolean;
  onShowHintsChange: (visible: boolean) => void;
  onSend: (
    text: string,
    attachments: ComposerAttachment[],
    skillIds: number[],
  ) => void;
}

export default function DialogueComposer({
  isGroup,
  isStory,
  responderName,
  showHints,
  disabled = false,
  onShowHintsChange,
  onSend,
}: DialogueComposerProps) {
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const skillMenuRef = useRef<HTMLDivElement>(null);
  const dragDepthRef = useRef(0);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  /** 已发送的附件仍被气泡引用，保留到页面卸载时统一回收 */
  const sentAttachmentsRef = useRef<ComposerAttachment[]>([]);
  const identity = useDialogueIdentity();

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
    void getMySkills()
      .then((response) =>
        setInstalledSkills(
          (response.data?.data ?? []).filter((skill) => skill.is_enabled),
        ),
      )
      .catch(() => setInstalledSkills([]));
  }, []);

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
    const current = attachmentsRef.current;
    const available = MAX_ATTACHMENTS - current.length;
    if (available <= 0) {
      message.warning(`最多添加 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    const created = createComposerAttachments(files.slice(0, available));
    const next = [...current, ...created];
    attachmentsRef.current = next;
    setAttachments(next);
    created
      .filter((item) => !item.isImage)
      .forEach((item) => {
        void uploadComposerAttachment(item)
          .then((uploaded) => {
            setAttachments((items) => {
              const updated = items.map((currentItem) =>
                currentItem.id === uploaded.id ? uploaded : currentItem,
              );
              attachmentsRef.current = updated;
              return updated;
            });
          })
          .catch((error: unknown) => {
            const reason =
              error instanceof Error ? error.message : "附件上传失败";
            setAttachments((items) => {
              const updated = items.map((currentItem) =>
                currentItem.id === item.id
                  ? {
                      ...currentItem,
                      uploadStatus: "error" as const,
                      uploadError: reason,
                    }
                  : currentItem,
              );
              attachmentsRef.current = updated;
              return updated;
            });
            message.error(`${item.name}：${reason}`);
          });
      });
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target) releaseComposerAttachment(target);
      const next = current.filter((item) => item.id !== id);
      attachmentsRef.current = next;
      return next;
    });
  }, []);

  const clearInput = useCallback(() => {
    setInput("");
    setAttachments((current) => {
      current.forEach(releaseComposerAttachment);
      attachmentsRef.current = [];
      return [];
    });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  const handleAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    addFiles(files);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    if (disabled) return;
    addFiles(Array.from(event.dataTransfer.files));
  };

  const submit = () => {
    const text = input.trim();
    if (disabled || (!text && attachments.length === 0)) return;
    if (!attachments.every(isComposerAttachmentReady)) {
      message.warning("附件仍在上传或上传失败，请稍候或重新选择");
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

  const attachmentsReady = attachments.every(isComposerAttachmentReady);
  const canSubmit =
    !disabled &&
    attachmentsReady &&
    (Boolean(input.trim()) || attachments.length > 0);
  const handlePrimaryAction = () => {
    if (listening) {
      toggleVoiceInput();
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

  return (
    <div className="flex justify-center">

      <div
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ) {
            return;
          }
          setFocused(false);
        }}
        className="relative"
        style={{
          width: "min(92vw, 100%, 720px)",
        }}
      >
        <div
          className="pointer-events-none absolute transition-opacity duration-700"
          style={{
            bottom: -30,
            left: "50%",
            transform: "translateX(-50%)",
            width: 900,
            height: 160,
            background:
              "radial-gradient(ellipse at center, color-mix(in srgb, var(--color-accent) 18%, transparent) 0%, transparent 70%)",
            filter: "blur(40px)",
            opacity: focused ? 1 : 0,
          }}
          aria-hidden="true"
        />

        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-2xl border bg-(--dlg-panel) backdrop-blur-2xl transition-colors duration-300 ${focused || dragging
            ? "border-(--color-accent) shadow-[0_0_50px_-15px_color-mix(in_srgb,var(--color-accent)_45%,transparent)]"
            : "border-(--dlg-border)"
            }`}
        >
          <ComposerDropOverlay visible={dragging} />

          {attachments.length > 0 && (
            <ComposerAttachments
              items={attachments}
              onRemove={removeAttachment}
              className="px-3 pt-3"
            />
          )}

          <textarea
            ref={textareaRef}
            value={input}
            disabled={disabled}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={
              disabled
                ? "该会话来自微信 ClawBot，请直接在微信中发送消息"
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
            accept={CHAT_FILE_ACCEPT}
            className="hidden"
            onChange={handleAttachment}
          />

          <div className="toolbar flex items-center justify-between px-3 pb-2.5">
            <div className="flex items-center gap-1">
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
              <DialogueIconButton
                icon={Mic}
                label={listening ? "停止语音输入" : "语音输入"}
                active={listening}
                onClick={toggleVoiceInput}
                size="sm"
              />
              <DialogueIconButton
                icon={Paperclip}
                label="添加附件"
                onClick={() => fileInputRef.current?.click()}
                size="sm"
              />
              {isStory && (
                <DialogueIconButton
                  icon={Lightbulb}
                  label={showHints ? "隐藏剧情提示" : "显示剧情提示"}
                  active={showHints}
                  onClick={() => onShowHintsChange(!showHints)}
                  size="sm"
                />
              )}

              {focused && (
                <>
                  <span className="mx-1 h-4 w-px bg-(--dlg-border)" />
                  <DialogueIconButton
                    icon={Smile}
                    label="插入表情"
                    onClick={() => insertIntoInput("🙂")}
                    size="sm"
                  />
                  <DialogueIconButton
                    icon={VenetianMask}
                    label="插入动作描述"
                    onClick={() => insertIntoInput("（动作：）")}
                    size="sm"
                  />
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {(input || attachments.length > 0) && (
                <DialogueIconButton
                  icon={X}
                  label="清空输入"
                  tone="danger"
                  onClick={clearInput}
                  size="sm"
                />
              )}
              <span className="hidden text-[10px] tracking-wider text-(--dlg-text-faint) sm:block">
                ENTER 发送 · SHIFT+ENTER 换行
              </span>
              <button
                type="button"
                data-slot="dialogue-send-button"
                onClick={handlePrimaryAction}
                disabled={!canSubmit && !listening}
                aria-label={listening ? "停止语音输入" : "发送消息"}
                aria-pressed={listening}
                title={listening ? "停止语音输入" : "发送消息"}
                className={`relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-all duration-300 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${listening
                  ? "scale-105 bg-(--color-accent) text-(--dlg-send-fg) shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_22%,transparent),var(--dlg-send-shadow)]"
                  : canSubmit
                    ? "bg-(--dlg-send-bg) text-(--dlg-send-fg) shadow-[var(--dlg-send-shadow)] hover:scale-110 active:scale-95"
                    : "cursor-not-allowed bg-(--dlg-surface-strong) text-(--dlg-text-faint)"
                  }`}
              >
                {listening ? (
                  <>
                    <span
                      className="pointer-events-none absolute inset-0 animate-ping rounded-full border border-(--color-accent)/45"
                      aria-hidden="true"
                    />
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
