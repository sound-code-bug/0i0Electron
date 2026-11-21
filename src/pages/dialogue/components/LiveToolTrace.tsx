import type { ToolRecord } from "../types";
import { isInteractionTool } from "@/services/interaction-tools";
import { isSilentDesktopVisionTool } from "@/services/desktop-vision";

/**
 * 实时活动条：贴在输入框上方，显示当前正在执行的工具与目标。
 *
 * 与 Thinking 面板的分工：
 * - Thinking 只在「还没开始出正文」时显示，负责等待/思考态；
 * - 这条只要还有工具在跑就一直显示，负责「正在查哪个网页 / 搜什么词」。
 */
export default function LiveToolTrace({ tools }: { tools: ToolRecord[] }) {
  // Choice/approval cards are not background work: the agent is intentionally
  // paused until the user answers. The card carries the waiting state itself.
  const visibleTools = tools.filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !isSilentDesktopVisionTool(tool.name),
  );
  if (!visibleTools.length) return null;

  const running = visibleTools.filter((tool) => tool.status === "running");
  const list = running.length > 0 ? running : visibleTools;
  const latest = list[list.length - 1];
  const failed = latest.status === "error";

  return (
    <div
      data-live-tool-trace
      className="flex h-8 w-fit max-w-full items-center gap-2 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-2.5 text-[11px] text-(--dlg-text-muted) backdrop-blur-xl"
      role="status"
      aria-live="polite"
    >
      <span className="relative flex size-1.5 shrink-0">
        {!failed && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-accent)/60" />
        )}
        <span
          className={`relative inline-flex size-1.5 rounded-full ${
            failed ? "bg-red-500" : "bg-(--color-accent)"
          }`}
        />
      </span>
      <span className="min-w-0 truncate text-(--dlg-text)">
        {latest.label || latest.name}
      </span>
      {running.length > 1 && (
        <span className="shrink-0 tabular-nums opacity-60">
          +{running.length - 1}
        </span>
      )}
      <span className="shrink-0 tabular-nums opacity-50">
        {running.length > 0 ? "进行中" : "已完成"}
      </span>
    </div>
  );
}
