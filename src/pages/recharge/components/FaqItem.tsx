import { useState } from "react";
import { HelpCircle, Zap } from "lucide-react";

export function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/30 transition-colors hover:border-(--color-accent)/30">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <HelpCircle className="size-3.5 shrink-0 text-(--color-text-secondary)" />
        <span className="flex-1 text-[12.5px] font-medium">{q}</span>
        <span
          className={`text-(--color-text-secondary) transition-transform duration-200 ${
            open ? "rotate-45" : ""
          }`}
        >
          <Zap className="size-3.5" />
        </span>
      </button>
      {open && (
        <div className="border-t border-(--color-border) px-4 pb-3 pt-2.5 text-[11.5px] leading-relaxed text-(--color-text-secondary) animate-[fadeSlide_0.2s_ease]">
          {a}
        </div>
      )}
    </div>
  );
}