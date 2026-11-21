import { useEffect, useState } from "react";

import { isInteractionTool } from "@/services/interaction-tools";
import { isSilentDesktopVisionTool } from "@/services/desktop-vision";
import type { ToolRecord } from "../types";
import { formatStageDuration } from "../utils/process-stage";
import LiveToolTrace from "./LiveToolTrace";

/**
 * 执行状态位：固定高度，生成 / 工具执行 / 等待选择都在这同一行里切换。
 *
 * 之前的「正在生成 12s」条在输入框内部，出现/消失会把输入框顶高 30px；
 * 工具活动条在输入框上方，工具开始/结束各顶一次。一次执行下来消息区要
 * 被重新排版四五次。这里把两者合并成一行恒定高度（h-8）的状态位；
 * 空闲时不渲染，避免最后一条消息和输入框之间留下无意义空白。
 */
export default function DialogueLiveStatus({
  sending,
  waitingForInteraction,
  tools,
  startedAt,
  label,
}: {
  sending: boolean;
  waitingForInteraction: boolean;
  tools: ToolRecord[];
  /** 本轮开始时间，用于显示耗时 */
  startedAt: number | null;
  /** 当前生成阶段；只在固定高度状态位内换字，不改变消息区布局 */
  label?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const active = sending || waitingForInteraction;

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active]);

  const elapsed =
    active && startedAt !== null
      ? formatStageDuration(Math.max(0, now - startedAt))
      : "";

  const hasRunningWork = tools.some(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !isSilentDesktopVisionTool(tool.name),
  );

  if (!active && !hasRunningWork) return null;

  return (
    <div
      className="mb-2 flex h-8 items-center justify-between gap-3"
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 items-center gap-2">
        {hasRunningWork ? (
          <LiveToolTrace tools={tools} />
        ) : active ? (
          <span className="flex h-8 w-fit max-w-full items-center gap-2 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-2.5 text-[11px] text-(--dlg-text-muted) backdrop-blur-xl">
            <span className="relative flex size-1.5 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-accent)/60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-1.5 rounded-full bg-(--color-accent)" />
            </span>
            <span className="min-w-0 truncate text-(--dlg-text)">
              {waitingForInteraction
                ? "等待你的选择"
                : label?.trim() || "正在生成"}
            </span>
            {elapsed && (
              <span className="shrink-0 tabular-nums opacity-60">{elapsed}</span>
            )}
          </span>
        ) : null}
      </div>
      {active && !waitingForInteraction && (
        <span className="shrink-0 truncate text-[10.5px] text-(--dlg-text-muted)">
          Enter 排队 · 点方块停止
        </span>
      )}
    </div>
  );
}
