import { ChevronRight } from "lucide-react";
import type { DialogueChoice } from "../data";

interface StoryChoicesProps {
  choices: DialogueChoice[];
  onChoose: (choice: DialogueChoice) => void;
}

export default function StoryChoices({
  choices,
  onChoose,
}: StoryChoicesProps) {
  return (
    <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
      {choices.map((choice) => (
        <button
          type="button"
          key={choice.id}
          onClick={() => onChoose(choice)}
          title={choice.text}
          className="group flex w-full items-start gap-1.5 rounded-xl border border-(--dlg-border) bg-(--dlg-surface) px-3 py-2.5 text-left text-[13px] leading-snug text-(--dlg-text) backdrop-blur-xl transition hover:border-(--color-accent) hover:bg-(--dlg-surface-strong) outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
        >
          <ChevronRight
            className="mt-0.5 size-3.5 shrink-0 text-(--color-accent) opacity-70 transition group-hover:translate-x-0.5 group-hover:opacity-100"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="line-clamp-2">{choice.text}</span>
        </button>
      ))}
    </div>
  );
}