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
    // 完成的步骤只留一个弱化的灰色对勾：绿色圆徽章太抢眼，
    // 多个步骤排下来会把整个等待气泡染成一片绿，喧宾夺主。
    // 面板里唯一的强调色留给进行中的呼吸点。
    return (
      <span className="flex size-3.5 items-center justify-center">
        <Check
          className="size-2.5 text-emerald-500"
          strokeWidth={2.5}
          aria-hidden="true"
        />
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

function stageDuration(
  stage: ProcessStage,
  now: number,
  startedAt: number | null,
): string {
  if (stage.status !== "active") return formatStageDuration(stage.durationMs);
  const from = stage.startedAt ?? startedAt;
  return from !== null ? formatStageDuration(Math.max(0, now - from)) : "";
}

/**
 * 生成过程的步骤行：状态点 + 步骤名 + 次要说明 + 耗时。
 * 思考面板与「首字到达前」的等待气泡共用同一套渲染，保证两处口径一致。
 */
export function ProcessStageRows({
  rows,
  startedAt = null,
  now: nowProp,
  activeDurationMs,
}: {
  rows: ProcessStage[];
  startedAt?: number | null;
  /** 外部已有时钟时传入；不传则内部按 250ms 自行刷新进行中的耗时 */
  now?: number;
  /** 当前进行中步骤的强制耗时口径，避免 startedAt 缺失时右侧空白 */
  activeDurationMs?: number;
}) {
  const ticking = useNow(
    nowProp === undefined && rows.some((row) => row.status === "active"),
  );
  const now = nowProp ?? ticking;

  return (
    <>
      {rows.map((row, index) => {
        const duration =
          row.status === "active" && activeDurationMs !== undefined
            ? formatStageDuration(activeDurationMs)
            : stageDuration(row, now, startedAt);
        /*
         * 逐条推入：一包阶段同时到达时不能整块替换，按行淡入上推，
         * 相邻行给一点延迟，视觉上像一条条往下加。
         */
        const pushStyle = {
          animationDelay: `${Math.min(index, 4) * 45}ms`,
        };
        if (row.key === "decision") {
          return (
            <div key={row.key} className="dialogue-stage-push" style={pushStyle}>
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
            className="dialogue-stage-push flex items-start gap-2 text-[11.5px] leading-[1.7]"
            style={pushStyle}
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
              <span
                className="ml-auto shrink-0 pl-1 text-[10.5px] tabular-nums text-(--dlg-text-faint)"
              >
                {duration}
              </span>
            ) : row.status === "active" ? (
              <span className="ml-auto shrink-0 pl-1 text-[10.5px] text-(--dlg-text-faint)">
                …
              </span>
            ) : null}
          </div>
        );
      })}
    </>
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
    ? `想好了，等你的${waitingAction}…`
    : `等你的${waitingAction}…`;
  // 没有时间线数据时的兜底文案：保持旧行为，供测试和其他调用方使用。
  const fallbackLabel = waitingForUser
    ? waitingLabel
    : runningTool
      ? describeToolActivity(runningTool.name)
      : uniqueTools.length > 0
        ? "让我继续…"
        : reasoning
          ? "让我想想…"
          : "正在打字…";

  const rows = useMemo<ProcessStage[]>(() => {
    if (stages.length === 0) {
      return [{ key: "status", label: fallbackLabel, status: "active" }];
    }
    /*
     * 工具步骤原样进这条时间线。
     *
     * 以前它们被整段过滤掉，理由是「执行记录里已经有了」；可等待期间执行记录
     * 往往还是空的，用户只能看到「理了理前因」这类看不出干了什么的阶段。
     * 工具阶段的文案本身就是具体动作（联网搜索：东京天气 / 读取文件：…），
     * 按时间顺序排进去才像一份真实的操作日志。
     */
    if (waitingForUser && pendingTool) {
      // 等用户确认时必须保留这一行：它解释了这一轮为什么停下来。
      return [
        ...stages,
        {
          key: `tool:${pendingTool.id}`,
          label: waitingLabel,
          detail: pendingTool.label || pendingTool.name,
          status: "active",
        },
      ];
    }
    return stages;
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
  // 已完成的准备/思考/回复步骤由最终答案和工具卡片承载；
  // 工具步骤是「这一步做了什么」的唯一线索，全部保留。
  const compactRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.key.startsWith("tool:") ||
          row.key === "request_wait" ||
          row.key === "understand" ||
          row.key === "memory" ||
          row.key === "context" ||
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
  const preparationElapsed = rows
    .filter((row) =>
      ["request_wait", "understand", "memory", "context", "decision"].includes(
        row.key,
      ),
    )
    .reduce((total, row) => total + (row.durationMs ?? 0), 0);
  const activeElapsed = Math.max(0, elapsed - preparationElapsed);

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

  /*
   * 这一轮已经收尾（没有进行中/出错的步骤）就整块收起来。
   *
   * 之前完成了还留在正文下面，四行打勾加耗时贴在被回复气泡底下，
   * 既占高度又抢视线；步骤明细在上方「思考过程」里还能展开看。
   */
  const settled = rows.every(
    (row) => row.status !== "active" && row.status !== "error",
  );
  /*
   * 步骤默认只显示「正在做的这一步」，其余收进「N 步」。
   * 之前把走过的每一步都铺在正文下面，一屏被过程占满，正文反而看不见；
   * 常见做法是标题旁一个可展开的计数，需要复盘时再点开。
   */
  const [showAllSteps, setShowAllSteps] = useState(true);
  if (settled) return null;

  const runningRows = compactRows.filter(
    (row) => row.status === "active" || row.status === "error",
  );
  const visibleRows = showAllSteps
    ? compactRows
    : runningRows.length > 0
      ? runningRows
      : compactRows.slice(-1);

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
              <span className="flex items-center gap-2 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                {preparationElapsed > 0 && (
                  <span>准备 {formatStageDuration(preparationElapsed)}</span>
                )}
                <span>总计 {formatStageDuration(elapsed)}</span>
              </span>
            )}
            <span className="sr-only" role="status" aria-live="polite">
              {activeRow?.label ?? ""}
            </span>
            {compactRows.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllSteps((value) => !value)}
                aria-expanded={showAllSteps}
                className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10.5px] leading-none text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text-muted)"
              >
                {showAllSteps ? "收起步骤" : `${compactRows.length} 步`}
              </button>
            )}
          </div>
          <div
            ref={listRef}
            className="scrollbar-hide mt-1 flex max-h-44 flex-col gap-1.5 overflow-y-auto"
            aria-label="回复生成过程"
          >
            <ProcessStageRows
              rows={visibleRows}
              startedAt={startedAt}
              now={now}
              activeDurationMs={
                activeRow &&
                ["think", "reply", "review"].includes(
                  activeRow.key.split(":")[0] ?? activeRow.key,
                )
                  ? activeElapsed
                  : undefined
              }
            />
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
