import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode, type RefObject } from "react";
import Editor from "@/components/editor/Editor";
import ComposerAttachments, {
  ComposerDropOverlay,
} from "@/components/composer/ComposerAttachments";
import type { ComposerAttachment } from "@/components/composer/attachments";
import HomeIntro from "./HomeIntro";

interface OverviewHeroProps {
  homeRef: RefObject<HTMLElement | null>;
  glowRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  tools: ReactNode;
  clearSignal: number;
  focusSignal: number;
  insertSignal: { n: number; text: string };
  attachments: ComposerAttachment[];
  onRemoveAttachment: (id: string) => void;
  onFilesDropped: (files: File[]) => void;
  onTextChange: (text: string) => void;
  onSend: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

export default function OverviewHero({
  homeRef,
  glowRef,
  stageRef,
  tools,
  clearSignal,
  focusSignal,
  insertSignal,
  attachments,
  onRemoveAttachment,
  onFilesDropped,
  onTextChange,
  onSend,
  onFocus,
  onBlur,
}: OverviewHeroProps) {
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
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
    onFilesDropped(Array.from(event.dataTransfer.files));
  };

  /**
   * 粘贴文件：与对话框一致，从资源管理器复制的文件、截图都能直接进来。
   * 没有文件时直接返回，普通文本粘贴不受影响。
   */
  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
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
    onFilesDropped(files);
  };

  return (
    <section
      ref={homeRef}
      className="relative flex min-h-full flex-1 flex-col items-center justify-center overflow-hidden px-6 max-[640px]:min-h-[calc(100vh-92px)] max-[640px]:px-0 max-[640px]:py-8 "
    >
      <div className="home-grid" aria-hidden />

      <div
        ref={glowRef}
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 -ml-[380px] -mt-[230px] h-[460px] w-[760px] bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-accent)_14%,transparent)_0%,transparent_70%)] blur-[80px]"
        style={{ opacity: 0 }}
      />

      <div
        ref={stageRef}
        className="relative z-[1] flex w-full max-w-[680px] flex-col items-center bottom-20"
      >
        <HomeIntro />

        <div
          className={`relative w-full overflow-hidden rounded-[20px] border bg-(--color-bg-secondary) shadow-[0_0_0_0.5px_rgba(15,23,42,0.04),0_1px_2px_rgba(15,23,42,0.04),0_4px_10px_rgba(15,23,42,0.03),0_22px_52px_-26px_rgba(15,23,42,0.28)] transition-[border-color,box-shadow] duration-[250ms] ${
            dragging
              ? "border-(--color-accent) shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_12%,transparent),0_16px_40px_-16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]"
              : "border-(--color-border) focus-within:border-(--color-accent) focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_12%,transparent),0_16px_40px_-16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]"
          }`}
          data-home-composer
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onPaste={handlePaste}
        >
          {attachments.length > 0 && (
            <ComposerAttachments
              items={attachments}
              onRemove={onRemoveAttachment}
              className="px-3 pt-3"
            />
          )}
          <Editor
            placeholder="说点什么，或者开始一段故事…"
            onChange={onTextChange}
            onEnter={onSend}
            onFocus={onFocus}
            onBlur={onBlur}
            tools={tools}
            clearSignal={clearSignal}
            focusSignal={focusSignal}
            insertSignal={insertSignal}
            height="120px"
          />
          <ComposerDropOverlay visible={dragging} />
        </div>
      </div>
    </section>
  );
}
