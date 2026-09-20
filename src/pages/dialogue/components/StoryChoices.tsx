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
    <div className="mb-4 space-y-2">
      {choices.map((choice) => (
        <button
          type="button"
          key={choice.id}
          onClick={() => onChoose(choice)}
          className="group flex w-full items-center gap-2 rounded-xl border border-(--dlg-border) bg-(--dlg-surface) px-4 py-3 text-left text-sm text-(--dlg-text) backdrop-blur-xl transition hover:border-(--color-accent) hover:bg-(--dlg-surface-strong) outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
        >
          <ChevronRight
            className="size-4 shrink-0 text-(--color-accent) opacity-70 transition group-hover:translate-x-0.5 group-hover:opacity-100"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          {choice.text}
        </button>
      ))}
    </div>
  );
}