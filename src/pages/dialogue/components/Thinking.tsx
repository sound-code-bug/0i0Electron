import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import type { DialogueCharacter } from "../data";
import ReasoningBlock from "./ReasoningBlock";
import InteractionCard from "./InteractionCard";
import type { ProcessStage, ToolRecord } from "../types";
import {
  isInteractionTool,
  useInteractionSnapshot,
} from "@/services/interaction-tools";
import {
  describeToolActivity,
  formatStageDuration,
} from "../utils/process-stage";
import { attachUrl } from "@/utils/attach";

interface ThinkingProps {
  character: DialogueCharacter;
  /** 实时推理文本；有值时过程面板会提供「查看思考」入口 */
  reasoning?: string;
  tools?: ToolRecord[];
  /** 生成过程时间线；为空时退回单行状态（兼容旧调用与单元测试） */
  stages?: ProcessStage[];
  /** 本轮开始时间，用于显示总耗时 */
  startedAt?: number | null;
  /** 思考模式开启时，推理内容默认展开 */
  reasoningAutoExpand?: boolean;
}

/** 生成中每 250ms 刷新一次计时；没有开始时间时不做任何事。 */
function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return now;
}

function StageNode({ status }: { status: ProcessStage["status"] }) {
  if (status === "done") {
    return (
      <span className="flex size-3.5 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
        <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="flex size-3.5 items-center justify-center rounded-full bg-red-500/10 text-red-500">
        <X className="size-2.5" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="flex size-3.5 items-center justify-center">
        <span className="size-1.5 rounded-full border border-(--dlg-border-strong)" />
      </span>
    );
  }
  return (
    <span className="relative flex size-3.5 items-center justify-center">
      <span className="absolute size-2.5 animate-ping rounded-full bg-(--color-accent)/40 motion-reduce:animate-none" />
      <span className="relative size-1.5 rounded-full bg-(--color-accent)" />
    </span>
  );
}

export default function Thinking({
  character,
  reasoning = "",
  tools = [],
  stages = [],
  startedAt = null,
  reasoningAutoExpand = false,
}: ThinkingProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [reasoningExpanded, setReasoningExpanded] = useState(
    Boolean(reasoningAutoExpand),
  );
  const [avatarFailed, setAvatarFailed] = useState(false);
  const interactionSnapshot = useInteractionSnapshot();
  useEffect(() => {
    if (reasoningAutoExpand) setReasoningExpanded(true);
  }, [reasoningAutoExpand]);

  const uniqueTools = useMemo(
    () =>
      Array.from(
        new Map(
          tools.map((tool) => [
            tool.id || `${tool.name}:${tool.args}`,
            tool,
          ]),
        ).values(),
      ),
    [tools],
  );
  const waitingForUser = uniqueTools.some((tool) =>
    Boolean(interactionSnapshot.pending[tool.id]),
  );
  const pendingTool = uniqueTools.find((tool) =>
    Boolean(interactionSnapshot.pending[tool.id]),
  );
  const runningTool = [...uniqueTools]
    .reverse()
    .find((tool) => tool.status === "running" && !isInteractionTool(tool.name));
  const waitingAction = pendingTool?.name === "ask_user_choice" ? "选择" : "确认";
  const waitingLabel = reasoning
    ? `思考完成，等待你的${waitingAction}…`
    : `等待你的${waitingAction}…`;
  // 没有时间线数据时的兜底文案：保持旧行为，供测试和其他调用方使用。
  const fallbackLabel = waitingForUser
    ? waitingLabel
    : runningTool
      ? describeToolActivity(runningTool.name)
      : uniqueTools.length > 0
        ? "工具已完成，正在继续…"
        : reasoning
          ? "正在思考…"
          : "正在生成…";

  const rows = useMemo<ProcessStage[]>(() => {
    if (stages.length === 0) {
      return [{ key: "status", label: fallbackLabel, status: "active" }];
    }
    if (!waitingForUser || !pendingTool) return stages;
    // 等待用户确认时，工具行改说「等待你的确认」，具体动作放到 detail。
    const key = `tool:${pendingTool.id}`;
    return stages.map((stage) =>
      stage.key === key
        ? {
            ...stage,
            label: waitingLabel,
            detail: stage.detail ?? stage.label,
          }
        : stage,
    );
  }, [stages, waitingForUser, pendingTool, waitingLabel, fallbackLabel]);

  const activeRow = rows.find((row) => row.status === "active");
  // 只有最近一次「思考」行能展开正文：旧轮次的推理文本已经被下一轮清空。
  const latestThinkKey = [...rows]
    .reverse()
    .find((row) => row.key.split(":")[0] === "think")?.key;
  // 等待用户选择/确认时，模型已经停了；时间不应继续往上走，否则会误以为还在生成。
  const waitingOnUser =
    waitingForUser ||
    rows.some(
      (row) => row.status === "active" && row.label.startsWith("等待"),
    );
  const now = useNow(
    startedAt !== null && Boolean(activeRow) && !waitingOnUser,
  );
  const elapsed = startedAt !== null ? Math.max(0, now - startedAt) : 0;
  const stageElapsed = (stage: ProcessStage): string => {
    if (stage.status !== "active") return formatStageDuration(stage.durationMs);
    const from = stage.startedAt ?? startedAt;
    return from !== null ? formatStageDuration(Math.max(0, now - from)) : "";
  };

  const rowSignature = rows.map((row) => `${row.key}:${row.status}`).join("|");
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [rowSignature]);

  const avatarNode =
    character.avatarUrl && !avatarFailed ? (
      <img
        src={attachUrl(character.avatarUrl)}
        alt={character.name}
        onError={() => setAvatarFailed(true)}
        className="size-8 shrink-0 rounded-full border border-(--dlg-border) object-cover"
      />
    ) : (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full border border-(--dlg-border) text-[13px] font-medium text-white"
        style={{ background: character.color }}
        aria-hidden="true"
      >
        {(character.avatar || character.name).slice(0, 1)}
      </span>
    );

  return (
    <div className="animate-fade-up">
      <div className="flex items-start gap-3">
        {avatarNode}
        <div className="min-w-0 flex-1">
          <div className="flex min-h-8 items-center gap-2.5">
            <span
              className="text-[11px] font-medium tracking-[0.12em]"
              style={{ color: character.color }}
            >
              {character.name}
            </span>
            {startedAt !== null && (
              <span className="text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                {formatStageDuration(elapsed)}
              </span>
            )}
            <span className="sr-only" role="status" aria-live="polite">
              {activeRow?.label ?? ""}
            </span>
          </div>
          <div
            ref={listRef}
            className="scrollbar-hide mt-1 flex max-h-44 flex-col gap-1.5 overflow-y-auto"
            aria-label="回复生成过程"
          >
            {rows.map((row) => {
              const duration = stageElapsed(row);
              return (
                <div
                  key={row.key}
                  className="animate-stage-in flex items-start gap-2 text-[11.5px] leading-[1.7]"
                >
                  <span className="mt-[1px]">
                    <StageNode status={row.status} />
                  </span>
                  <span
                    className={`min-w-0 break-words ${
                      row.status === "active"
                        ? "font-medium text-(--dlg-text)"
                        : row.status === "pending"
                          ? "text-(--dlg-text-faint)"
                          : row.status === "error"
                            ? "text-red-500"
                            : "text-(--dlg-text-muted)"
                    }`}
                  >
                    {row.label}
                    {row.detail ? (
                      <span className="ml-1 font-normal text-(--dlg-text-faint)">
                        · {row.detail}
                      </span>
                    ) : null}
                  </span>
                  {row.key === latestThinkKey && reasoning ? (
                    <button
                      type="button"
                      onClick={() =>
                        setReasoningExpanded((value) => !value)
                      }
                      className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 pl-1 text-[10.5px] text-(--dlg-accent-text) hover:underline"
                    >
                      {reasoningExpanded ? "收起思考" : "查看思考"}
                      <ChevronDown
                        className={`size-3 transition-transform ${reasoningExpanded ? "" : "-rotate-90"}`}
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                  {duration ? (
                    <span className="shrink-0 pl-1 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                      {duration}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          {/* 有推理文本就提供入口；默认展开与否由思考模式决定 */}
          {reasoning && (
            <div className="mt-3">
              <ReasoningBlock
                messageId="dialogue-thinking"
                reasoning={reasoning}
                streaming
                expanded={reasoningExpanded}
                onToggle={() => setReasoningExpanded((value) => !value)}
              />
            </div>
          )}
          {uniqueTools.length > 0 && (
            <div className="mt-3 flex flex-col gap-2">
              {uniqueTools.map((tool) => (
                <InteractionCard
                  key={tool.id || `${tool.name}:${tool.args}`}
                  tool={tool}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
