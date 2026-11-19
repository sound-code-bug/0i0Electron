import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import type { DialogueCharacter } from "../data";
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
  /** 剧情模式只显示姓名和生成状态，不显示角色头像。 */
  hideAvatar?: boolean;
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
      <span className="flex size-3.5 items-center justify-center rounded-full bg-emerald-500/10 dark:text-emerald-400">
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
  hideAvatar = false,
}: ThinkingProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const interactionSnapshot = useInteractionSnapshot();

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
    // 工具阶段不进思考时间线。工具执行统一由气泡上方的「工具执行记录」承载，
    // 这里再渲染一遍会让同一次调用出现两次；失败的调用（例如 run_script）
    // 还会变成角色名下面一行独立的红字，看起来像一条聊天消息。
    const engineStages = stages.filter(
      (stage) => !stage.key.startsWith("tool:"),
    );
    if (waitingForUser && pendingTool) {
      // 等用户确认时必须保留这一行：它解释了这一轮为什么停下来。
      return [
        ...engineStages,
        {
          key: `tool:${pendingTool.id}`,
          label: waitingLabel,
          detail: pendingTool.label || pendingTool.name,
          status: "active",
        },
      ];
    }
    return engineStages;
  }, [
    stages,
    waitingForUser,
    pendingTool,
    waitingLabel,
    fallbackLabel,
  ]);

  const activeRow = rows.find((row) => row.status === "active");
  // 只有最近一次「思考」行能展开正文：旧轮次的推理文本已经被下一轮清空。
  const latestThinkKey = [...rows]
    .reverse()
    .find((row) => row.key.split(":")[0] === "think")?.key;
  // 思考区保持简洁：只显示当前步骤、异常和决策结果。
  // 已完成的准备/思考/回复步骤由最终答案和工具卡片承载。
  const compactRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.key === "decision" ||
          row.status === "active" ||
          row.status === "error" ||
          (row.key === latestThinkKey && Boolean(reasoning)),
      ),
    [rows, latestThinkKey, reasoning],
  );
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

  const rowSignature = compactRows
    .map((row) => `${row.key}:${row.status}`)
    .join("|");
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [rowSignature]);

  // 没有可显示的过程行、也没有待用户处理的交互卡时，整块不渲染。
  // 否则一轮只跑了工具的消息会留下「角色名 + 耗时」这样一个空壳，
  // 看起来像角色刚说了一句空白的话。
  const hasInteractionCard = uniqueTools.some((tool) =>
    isInteractionTool(tool.name),
  );
  if (compactRows.length === 0 && !hasInteractionCard) return null;

  const avatarNode = hideAvatar ? null : character.avatarUrl && !avatarFailed ? (
      <img
        src={attachUrl(character.avatarUrl)}
        alt={character.name}
        onError={() => setAvatarFailed(true)}
        className="size-8 shrink-0 rounded-md border border-(--dlg-border) object-cover"
      />
    ) : (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-md border border-(--dlg-border) text-[13px] font-medium text-white"
        style={{ background: character.color }}
        aria-hidden="true"
      >
        {(character.avatar || character.name).slice(0, 1)}
      </span>
    );

  return (
    <div>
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
            {compactRows.map((row) => {
              const duration = stageElapsed(row);
              if (row.key === "decision") {
                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-(--dlg-border) bg-(--dlg-surface)/55 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 text-[11.5px] font-medium text-(--dlg-text)">
                      <StageNode status={row.status} />
                      <span>{row.label}</span>
                    </div>
                    {row.detail ? (
                      <div className="mt-1.5 whitespace-pre-line text-[11px] leading-[1.65] text-(--dlg-text-muted)">
                        {row.detail}
                      </div>
                    ) : null}
                  </div>
                );
              }
              return (
                <div
                  key={row.key}
                  className="flex items-start gap-2 text-[11.5px] leading-[1.7]"
                >
                  <span className="mt-px">
                    <StageNode status={row.status} />
                  </span>
                  <span
                    className={`min-w-0 wrap-break-word ${row.status === "active"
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
                  {duration ? (
                    <span className="shrink-0 pl-1 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                      {duration}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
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
