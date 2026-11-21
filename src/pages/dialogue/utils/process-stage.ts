import type { ProcessStage, ProcessStageStatus } from "../types";

/**
 * 生成过程阶段的纯函数工具。
 *
 * 后端在首包前会做语言识别、技能匹配、意图判断、内容审查、记忆召回和上下文拼装，
 * 这些步骤的耗时随 `start` 事件一起下发；正文开始后则通过 `stage` 事件推进。
 * 客户端把两者合并成一条时间线，替代过去只有一句「正在生成…」的等待态。
 */

/** 进行中的工具 → 一句话说明（旧版无 stage 事件时的兜底文案）。 */
export function describeToolActivity(name: string): string {
  if (name === "terminal_exec") return "正在执行命令…";
  if (name.startsWith("browser_") || name === "open_webpage") {
    return "正在操作浏览器…";
  }
  if (name === "web_search") return "正在联网搜索…";
  if (name === "web_fetch") return "正在读取网页…";
  if (name === "desktop_write_file") return "正在写入文件…";
  if (name === "desktop_read_file" || name === "desktop_parse_document") {
    return "正在读取文件…";
  }
  if (name === "desktop_list_dir" || name === "desktop_list_roots") {
    return "正在查看目录…";
  }
  if (name === "desktop_system_info" || name === "desktop_now_playing") {
    return "正在读取系统信息…";
  }
  if (name === "desktop_peek") return "正在看一眼你的电脑…";
  if (name === "camera_look") return "正在获取摄像头画面…";
  if (name === "run_script") return "正在执行本机脚本…";
  if (name === "run_server_script") return "正在执行服务器脚本…";
  if (name === "create_client_tool") return "正在准备新工具…";
  return "正在使用工具…";
}

/** 毫秒 → 0.4s / 3.2s / 12s。低于 10 秒保留一位小数，避免每一步都是「0s」。 */
export function formatStageDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "";
  const seconds = ms / 1000;
  if (seconds < 10) {
    const rounded = Math.max(0.1, Math.round(seconds * 10) / 10);
    return `${rounded.toFixed(1)}s`;
  }
  return `${Math.round(seconds)}s`;
}

/** 首包之前的占位计划；`start` 到达后会被真实阶段替换。 */
export function createPreviewStages(now = Date.now()): ProcessStage[] {
  return [
    {
      key: "understand",
      label: "正在理解你的消息…",
      status: "active",
      startedAt: now,
    },
    { key: "context", label: "整理上下文", status: "pending" },
    { key: "reply", label: "组织回复", status: "pending" },
  ];
}

function normalizeStatus(value: unknown): ProcessStageStatus {
  return value === "done" || value === "error" || value === "pending"
    ? value
    : "active";
}

/** 阶段收尾后的文案：进行中的「正在思考…」不能原样留成一个已完成的步骤。 */
const COMPLETED_LABELS: Record<string, string> = {
  understand: "理解消息",
  context: "整理上下文",
  think: "思考完成",
  reply: "回复完成",
  review: "检查完成",
};

/** 每轮只出现一次的阶段（think/reply/review 用轮次后缀区分）。 */
const PHASE_KEYS = new Set(["think", "reply", "review"]);

/** 工具轮会把同一组阶段名再发一次；用轮次后缀拼出唯一 key 才能向下追加。 */
export function stageKeyForRound(key: string, round: number): string {
  if (!PHASE_KEYS.has(key)) return key;
  return round === 0 ? key : `${key}:${round}`;
}

function baseStageKey(key: string): string {
  return key.split(":")[0] ?? key;
}

function completedLabel(stage: ProcessStage): string {
  return COMPLETED_LABELS[baseStageKey(stage.key)] ?? stage.label;
}

/**
 * 合并 `start` 事件：
 * - 首轮把占位计划里的「理解 / 整理」收尾为已完成，保留本地计时，避免时间倒退；
 * - 后续工具轮不再重复插入「理解消息 / 整理上下文」，只追加本轮思考行；
 * - 同一阶段只保留第一次出现的记录，时间线向下累积。
 */
export function stagesFromStart(
  payload: Record<string, unknown>,
  now = Date.now(),
  round = 0,
  existing: ProcessStage[] = [],
): ProcessStage[] {
  const next = existing
    .map((stage) => {
      if (stage.key === "understand" && stage.status === "active") {
        return {
          ...stage,
          status: "done" as const,
          label: "理解消息",
          durationMs:
            stage.durationMs ??
            (stage.startedAt !== undefined
              ? Math.max(0, now - stage.startedAt)
              : undefined),
        };
      }
      if (stage.key === "context" && stage.status === "pending") {
        return {
          ...stage,
          status: "done" as const,
          label: "整理上下文",
        };
      }
      return stage;
    })
    // 占位计划里的「组织回复」只是预告，首包到达后移除，真正回复由 finish 阶段补。
    .filter((stage) => stage.status !== "pending");

  // 新的一轮开始时，上一轮还没收到 done 的阶段统一收尾（工具除外）。
  for (let index = 0; index < next.length; index += 1) {
    const stage = next[index];
    if (
      stage.status === "active" &&
      PHASE_KEYS.has(baseStageKey(stage.key))
    ) {
      next[index] = {
        ...stage,
        status: "done",
        label: completedLabel(stage),
        durationMs:
          stage.durationMs ??
          (stage.startedAt !== undefined
            ? Math.max(0, now - stage.startedAt)
            : undefined),
      };
    }
  }

  const source = Array.isArray(payload.stages) ? payload.stages : [];
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const key = String(row.key ?? "").trim();
    const label = String(row.label ?? "").trim();
    if (!key || !label || PHASE_KEYS.has(key)) continue;
    const ms = Number(row.ms);
    const durationMs =
      Number.isFinite(ms) && ms >= 0 ? ms : undefined;
    const existingIndex = next.findIndex((stage) => stage.key === key);
    if (existingIndex >= 0) {
      // 已经显示过的步骤不再重复插入；只补上缺失的耗时。
      const current = next[existingIndex];
      if (current.durationMs === undefined && durationMs !== undefined) {
        next[existingIndex] = { ...current, durationMs };
      }
      continue;
    }
    next.push({
      key,
      label,
      detail:
        typeof row.detail === "string" && row.detail.trim()
          ? row.detail.trim()
          : undefined,
      status: "done",
      durationMs,
    });
  }

  const thinkKey = stageKeyForRound("think", round);
  if (!next.some((stage) => stage.key === thinkKey)) {
    next.push({
      key: thinkKey,
      label: "正在思考…",
      status: "active",
      startedAt: now,
    });
  }
  return next;
}

/**
 * 合并一个 `stage` 事件。
 *
 * 规则：
 * - 同一 key 就地更新，保留已有的开始时间与耗时；
 * - 新的阶段点亮时，其他还在进行中的「阶段」自动收尾（只允许一个进行中的阶段）；
 * - 工具可以同时进行，但工具开始时思考/回复阶段应当结束。
 */
export function applyStageEvent(
  stages: ProcessStage[],
  payload: Record<string, unknown>,
  now = Date.now(),
): ProcessStage[] {
  const key = String(payload.key ?? "").trim();
  if (!key) return stages;
  const status = normalizeStatus(payload.status);
  const label =
    typeof payload.label === "string" && payload.label.trim()
      ? payload.label.trim()
      : undefined;
  const detail =
    typeof payload.detail === "string" && payload.detail.trim()
      ? payload.detail.trim()
      : undefined;
  const rawMs = Number(payload.ms);
  const explicitDuration =
    Number.isFinite(rawMs) && rawMs >= 0 ? rawMs : undefined;

  // 占位计划只服务于首包之前：一旦收到真实阶段事件，就丢掉还没发生的占位行，
  // 否则「○ 组织回复」会卡在「✓ 正在思考…」前面，看起来像执行顺序错乱。
  const base = stages.filter(
    (stage) => stage.status !== "pending" || stage.key === key,
  );

  const index = base.findIndex((stage) => stage.key === key);
  const existing = index >= 0 ? base[index] : undefined;
  const resolvedDuration =
    explicitDuration ??
    (status === "done" || status === "error"
      ? existing?.startedAt !== undefined
        ? Math.max(0, now - existing.startedAt)
        : existing?.durationMs
      : existing?.durationMs);

  const next: ProcessStage = {
    key,
    label:
      label ??
      (status === "done"
        ? COMPLETED_LABELS[baseStageKey(key)]
        : undefined) ??
      existing?.label ??
      "正在处理…",
    detail: detail ?? existing?.detail,
    status,
    durationMs: resolvedDuration,
    startedAt:
      status === "active" ? (existing?.startedAt ?? now) : existing?.startedAt,
  };

  const updated =
    index >= 0
      ? base.map((stage, position) => (position === index ? next : stage))
      : [...base, next];

  if (status !== "active") return updated;

  const incomingIsTool = key.startsWith("tool:");
  return updated.map((stage) => {
    if (stage.key === key || stage.status !== "active") return stage;
    // 工具之间可以并行执行，不要互相收尾。
    if (incomingIsTool && stage.key.startsWith("tool:")) return stage;
    return {
      ...stage,
      status: "done",
      label: completedLabel(stage),
      durationMs:
        stage.durationMs ??
        (stage.startedAt !== undefined
          ? Math.max(0, now - stage.startedAt)
          : undefined),
    };
  });
}
