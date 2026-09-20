import type { ButtonHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const DIALOGUE_ICON_STROKE_WIDTH = 1.8;

interface DialogueIconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  tone?: "default" | "accent" | "danger";
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES = {
  sm: "size-7 [&_svg]:size-3.5",
  md: "size-8 [&_svg]:size-4",
  lg: "size-9 [&_svg]:size-4",
};

const TONE_CLASSES = {
  default:
    "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)",
  accent:
    "text-(--color-accent) hover:bg-(--color-accent)/12 active:bg-(--color-accent)/18",
  danger:
    "text-(--dlg-text-faint) hover:bg-red-500/10 hover:text-red-400 active:bg-red-500/15",
};

export default function DialogueIconButton({
  icon: Icon,
  label,
  active = false,
  tone = "default",
  size = "md",
  className,
  type = "button",
  ...props
}: DialogueIconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={props.title ?? label}
      aria-pressed={props["aria-pressed"] ?? (active || undefined)}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg transition-all duration-200",
        "outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
        "disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent",
        SIZE_CLASSES[size],
        active ? TONE_CLASSES.accent : TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      <Icon
        strokeWidth={active ? 2 : DIALOGUE_ICON_STROKE_WIDTH}
        aria-hidden="true"
      />
    </button>
  );
}