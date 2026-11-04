import { useState } from "react";
import { ChevronDown, Wrench } from "lucide-react";

/**
 * 工具执行过程：折叠展示，默认收起。
 *
 * 和正文气泡分开渲染——「对话是对话，过程是过程」。
 * 样式对齐思考过程（ReasoningBlock）：同样的小标题行 + 折叠内容区。
 */
export default function ToolProcessBlock({ lines }: { lines: string[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!lines.length) return null;

  return (
    <div className="w-full max-w-[85%]">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-(--dlg-border) bg-(--dlg-surface)/60 px-2.5 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:text-(--dlg-text)"
      >
        <ChevronDown
          className={`size-3 shrink-0 transition-transform ${expanded ? "" : "-rotate-90"}`}
          strokeWidth={2}
          aria-hidden="true"
        />
        <Wrench className="size-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span>执行过程</span>
        <span className="tabular-nums opacity-60">{lines.length}</span>
      </button>

      {expanded && (
        <div className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45 px-3 py-2">
          <ol className="space-y-1.5">
            {lines.map((line, index) => (
              <li
                key={`${index}-${line.slice(0, 16)}`}
                className="break-words text-[11px] leading-relaxed text-(--dlg-text-muted) [font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace]"
              >
                {line}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
