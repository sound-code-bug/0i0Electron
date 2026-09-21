import { ImageIcon, Sparkles } from "lucide-react";
import type { DialogueCharacter } from "../data";

interface ImageGeneratingProps {
  character?: DialogueCharacter;
}

export default function ImageGenerating({
  character,
}: ImageGeneratingProps) {
  const name = character?.name || "AI";
  const color = character?.color || "#64748B";

  return (
    <div className="animate-fade-up">
      <div className="mb-3 flex items-center gap-3">
        <span
          className="h-px w-6"
          style={{ background: color, opacity: 0.5 }}
        />
        <span
          className="text-[11px] uppercase tracking-[0.3em]"
          style={{ color }}
        >
          {name}
        </span>
      </div>

      <div className="relative ml-9 w-[min(86%,420px)] overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong)">
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3">
          <div
            className="flex size-12 items-center justify-center rounded-2xl border"
            style={{
              background: `${color}18`,
              borderColor: `${color}45`,
              color,
            }}
          >
            <ImageIcon className="size-6 animate-pulse" />
          </div>
          <div className="flex items-center gap-2 text-xs text-(--dlg-text-muted)">
            <Sparkles className="size-3 animate-pulse" style={{ color }} />
            正在生成图片…
          </div>
          <div className="h-1 w-24 overflow-hidden rounded-full bg-(--dlg-border)">
            <span
              className="dialogue-image-progress block h-full w-1/2 rounded-full"
              style={{ background: color }}
            />
          </div>
        </div>
        <span className="dialogue-image-shimmer pointer-events-none absolute inset-0" />
      </div>
    </div>
  );
}
