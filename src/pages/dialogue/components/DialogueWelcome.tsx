import {
  ArrowRight,
  MessagesSquare,
  PanelLeftOpen,
  Sparkles,
} from "lucide-react";

interface DialogueWelcomeProps {
  hasConversations: boolean;
  /** 会话列表当前是否已经展开（展开时不再给重复的「打开列表」按钮） */
  listOpen: boolean;
  onCreate: () => void;
  onOpenList: () => void;
}

/**
 * 没有激活会话时的空态。
 * 不展示任何假数据，只给两个真实出口：回到会话列表，或去角色广场开新对话。
 */
export default function DialogueWelcome({
  hasConversations,
  listOpen,
  onCreate,
  onOpenList,
}: DialogueWelcomeProps) {
  const openListFirst = hasConversations && !listOpen;
  const primaryAction = openListFirst
    ? { label: "打开会话列表", icon: PanelLeftOpen, onClick: onOpenList }
    : { label: "去角色广场", icon: ArrowRight, onClick: onCreate };
  const secondaryAction = listOpen
    ? null
    : hasConversations
      ? { label: "去角色广场", icon: ArrowRight, onClick: onCreate }
      : { label: "打开会话列表", icon: PanelLeftOpen, onClick: onOpenList };
  const PrimaryIcon = primaryAction.icon;
  const SecondaryIcon = secondaryAction?.icon;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6 pb-6">
      <div className="pointer-events-auto w-full max-w-[400px] text-center">
        {/* <div className="relative mx-auto grid size-16 place-items-center rounded-[22px] border border-(--dlg-border) bg-(--dlg-surface) shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)]">
          <MessagesSquare
            className="size-7 text-(--color-accent)"
            strokeWidth={1.5}
          />
          <span className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-(--dlg-border) bg-(--dlg-panel) text-(--color-accent)">
            <Sparkles className="size-3" strokeWidth={1.8} />
          </span>
        </div> */}

        {/* <h2 className="mt-6 text-[21px] font-semibold leading-tight tracking-[-0.02em] text-(--dlg-text)">
          {hasConversations ? "选一段对话继续" : "开始一段对话"}
        </h2>
        <p className="mx-auto mt-2 max-w-[300px] text-[12px] leading-relaxed text-(--dlg-text-muted)">
          {hasConversations
            ? "左侧保存着你最近的会话，挑一个角色接着聊；也可以去广场遇见新的故事。"
            : "去角色广场挑一个角色，或者打开会话列表，让故事从这里开始。"}
        </p> */}

        {/* <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={primaryAction.onClick}
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-(--color-accent-strong) px-4 text-[12px] font-semibold text-(--color-accent-fg) transition-all duration-150 hover:brightness-110 active:scale-[0.98]"
          >
            <PrimaryIcon className="size-3.5" strokeWidth={1.8} />
            {primaryAction.label}
          </button>
          {secondaryAction && SecondaryIcon && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-(--dlg-border) px-4 text-[12px] text-(--dlg-text-muted) transition-colors duration-150 hover:border-(--dlg-text-muted)/35 hover:text-(--dlg-text)"
            >
              <SecondaryIcon className="size-3.5" strokeWidth={1.8} />
              {secondaryAction.label}
            </button>
          )}
        </div> */}

        {/* {hasConversations && listOpen && (
          <p className="mt-3 text-[10px] text-(--dlg-text-faint)">
            也可以直接从左侧列表选择会话
          </p>
        )} */}

      </div>
    </div>
  );
}
