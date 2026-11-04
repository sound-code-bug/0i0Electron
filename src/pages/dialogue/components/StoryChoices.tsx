import { ChevronRight } from "lucide-react";
import type { DialogueChoice } from "../data";

interface StoryChoicesProps {
  choices: DialogueChoice[];
  onChoose: (choice: DialogueChoice) => void;
}

/**
 * 剧情选项：贴着输入框上方的竖排选择列表。
 *
 * 版式与输入区「更多」「权限」下拉保持一致（同圆角、同内边距、同悬停行高），
 * 只把主色换成紫色，和绿色的操作色区分开——一眼能看出这是「选一个」而不是「按一个」。
 */
export default function StoryChoices({
  choices,
  onChoose,
}: StoryChoicesProps) {
  if (!choices.length) return null;

  return (
    <div className="mb-2 w-full overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-xl">
      <div className="px-2.5 py-1.5 text-[10px] uppercase tracking-[0.16em] text-(--dlg-text-muted)">
        剧情选择
      </div>
      <div className="max-h-56 overflow-y-auto">
        {choices.map((choice) => (
          <button
            type="button"
            key={choice.id}
            onClick={() => onChoose(choice)}
            title={choice.text}
            className="group flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs leading-relaxed text-(--dlg-text) transition-colors outline-none hover:bg-violet-500/10 focus-visible:ring-2 focus-visible:ring-violet-500/35"
          >
            <ChevronRight
              className="mt-0.5 size-3.5 shrink-0 text-violet-500 transition group-hover:translate-x-0.5 dark:text-violet-400"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="line-clamp-2 min-w-0 flex-1">{choice.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
