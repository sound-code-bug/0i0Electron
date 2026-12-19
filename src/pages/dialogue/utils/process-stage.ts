import type { ProcessStage, ProcessStageStatus, ToolRecord } from "../types";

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

/**
 * 首包之前的等待行：只放「正在做的一步」。
 *
 * 不再预先列出「理一理前因 / 正在组织回复」这类后续步骤——它们只是猜测，
 * 首包一到就会被真实阶段改名、换序，看起来像整段列表被替换掉。
 * 真实步骤统一由 `start` 里的 stages 向下追加。
 */
export function createPreviewStages(now = Date.now()): ProcessStage[] {
  return [
    {
      key: "understand",
      label: "我先看看你说的…",
      status: "active",
      startedAt: now,
    },
  ];
}

/** 等待占位要显示的内容：当前动作、补充说明和已完成步骤。 */
export interface PlaceholderActivity {
  /** 当前正在执行的动作，如「正在组织回复…」「联网搜索：东京天气」 */
  label: string
  /** 当前动作的简短解释，和主文案放在同一行 */
  detail: string
  /** 已完成步骤的走向，如「看了你的消息 · 理了理前因」；没有则为空串 */
  trail: string
  /** 当前阶段是否以失败收尾（文案标红） */
  errored: boolean
}

/** 等待气泡的阶段文案：比时间线里的步骤名更口语，但不改变阶段本身的含义。 */
const PLACEHOLDER_LABELS: Record<string, string> = {
  understand: "我先看看你说的…",
  memory: "翻翻之前的事…",
  context: "把前因理一理…",
  think: "想好了，正在组织回复…",
  reply: "正在认真打字…",
  review: "最后核对一下…",
}

const PLACEHOLDER_DETAILS: Record<string, string> = {
  understand: "先抓住重点，再看看上下文",
  memory: "把相关的旧事找出来",
  context: "把消息和记忆串起来",
  think: "挑最合适的话回你",
  reply: "马上就好，别急",
  review: "确认没有说错再发给你",
}

function placeholderCopy(stage?: ProcessStage, tool?: ToolRecord) {
  if (tool) {
    return {
      label: tool.label?.trim() || describeToolActivity(tool.name),
      detail: "结果一回来我就接着说",
    }
  }
  if (!stage) {
    return { label: "让我想想…", detail: "我正在把要说的话理顺" }
  }
  if (stage.status === "error") {
    return {
      label: stage.label?.trim() || "这一步不太顺…",
      detail: "正在换个方式继续，不会一直卡在这里",
    }
  }
  const key = stage.key.split(":")[0] ?? stage.key
  return {
    label: PLACEHOLDER_LABELS[key] ?? stage.label?.trim() ?? "让我继续处理…",
    detail:
      stage.detail?.trim() || PLACEHOLDER_DETAILS[key] || "马上就好",
  }
}

/**
 * 描述「现在在执行什么」，供首字到达前的等待气泡使用。
 *
 * 顺序：正在执行的工具 → 当前活动阶段 → 「让我想想…」。
 * 不直接沿用最后一个已完成阶段的文案：工具轮之间有一段「上一轮回复已完成、
 * 下一轮还没开始」的间隙，那时显示「说完了」会让人以为本轮已经结束。
 * 工具阶段（`tool:*`）的明细由气泡上方的「执行记录」承载，这里只取引擎阶段，
 * 否则同一件事会在两处各显示一遍。
 */
export function describePlaceholderActivity(
  stages: readonly ProcessStage[],
  runningTools: readonly ToolRecord[] = [],
): PlaceholderActivity {
  const liveStages = stages.filter(
    (stage) => stage.status !== "pending" && stage.key.startsWith("tool:"),
  )
  const activeStage = [...liveStages]
    .reverse()
    .find((stage) => stage.status === "active" || stage.status === "error")
  const runningTool = runningTools[runningTools.length - 1]
  const { label, detail } = placeholderCopy(activeStage, runningTool)
  const trail = runningTool
    ? ""
    : liveStages
        .filter(
          (stage) =>
            stage.key !== activeStage?.key && stage.status === "done",
        )
        .slice(-3)
        .map((stage) => stage.label.replace(/[…\s]+$/, "").trim())
        .filter(Boolean)
        .join(" · ")
  return {
    label,
    detail,
    trail,
    errored: activeStage?.status === "error",
  }
}

/**
 * 合并相邻且同名的已完成阶段。
 *
 * 每个工具轮收尾都会追加一行 `reply` 阶段，多轮工具跑下来就是
 * 「说完了 0.1s / 说完了 0.2s / 说完了 0.3s…」一串重复小字，
 * 把真正有信息量的步骤淹没了。显示层把相邻同名行折成一行：
 * 耗时累加、次数写进次要说明。带明细的行（如「想起了几件事 · 7 条」）
 * 信息各自独立，不参与合并。
 */
export function mergeRepeatedDoneStages(rows: ProcessStage[]): ProcessStage[] {
  const merged: ProcessStage[] = [];
  const counts: number[] = [];
  for (const row of rows) {
    const previous = merged[merged.length - 1];
    const repeatable =
      previous !== undefined &&
      previous.status === "done" &&
      row.status === "done" &&
      previous.label === row.label &&
      !previous.detail &&
      !row.detail;
    if (repeatable) {
      merged[merged.length - 1] = {
        ...previous,
        durationMs:
          previous.durationMs !== undefined || row.durationMs !== undefined
            ? (previous.durationMs ?? 0) + (row.durationMs ?? 0)
            : undefined,
      };
      counts[counts.length - 1] += 1;
      continue;
    }
    merged.push(row);
    counts.push(1);
  }
  return merged.map((row, index) =>
    counts[index] > 1 ? { ...row, detail: `共 ${counts[index]} 次` } : row,
  );
}

function toolStageKey(tool: Pick<ToolRecord, "id" | "name" | "args">): string {
  return tool.id || `${tool.name}:${tool.args}`;
}

/** 把工具调用记录转成过程行：等待区只显示具体动作和命令，不展示引擎准备阶段。 */
export function toolStageRows(tools: readonly ToolRecord[]): ProcessStage[] {
  const rows = new Map<string, ProcessStage>();
  for (const tool of tools) {
    const key = `tool:${toolStageKey(tool)}`;
    const running = tool.status === "running";
    rows.set(key, {
      key,
      label: tool.label?.trim() || describeToolActivity(tool.name),
      detail: running ? "正在本机执行" : undefined,
      status: running
        ? "active"
        : tool.status === "error"
          ? "error"
          : "done",
      startedAt: tool.startedAt,
      durationMs: tool.durationMs,
      speakerAgentId: tool.speakerAgentId,
    });
  }
  return Array.from(rows.values());
}

/**
 * 等待期状态行下面的步骤列表。
 *
 * 过程区统一只列工具动作（命令 / 文件 / 搜索 / 接口调用），
 * 服务端下发的 request_wait / understand / memory / context / think / review
 * 都是泛化准备步骤，不再出现在等待区。
 * 规则：
 * - 只保留 tool:* 阶段（由 toolStageRows 生成）；
 * - 当前进行中的那一步交给上方状态行，列表里去掉，避免同一动作写两遍；
 * - 相邻同名的已完成阶段合并。
 */
export function placeholderStageRows(
  stages: readonly ProcessStage[],
  runningTools: readonly ToolRecord[] = [],
): ProcessStage[] {
  const lastRunning = runningTools[runningTools.length - 1];
  const liveKey = lastRunning
    ? `tool:${toolStageKey(lastRunning)}`
    : [...stages]
        .reverse()
        .find(
          (stage) => stage.status === "active" && stage.key.startsWith("tool:"),
        )?.key;
  return mergeRepeatedDoneStages(
    stages.filter(
      (stage) =>
        stage.status !== "pending" &&
        stage.key.startsWith("tool:") &&
        stage.key !== liveKey,
    ),
  );
}


function normalizeStatus(value: unknown): ProcessStageStatus {
  return value === "done" || value === "error" || value === "pending"
    ? value
    : "active";
}

/** 阶段收尾后的文案：进行中的「让我想想…」不能原样留成一个已完成的步骤。 */
const COMPLETED_LABELS: Record<string, string> = {
  understand: "看了你的消息",
  memory: "想起了几件事",
  context: "理了理前因",
  think: "想好了",
  reply: "说完了",
  review: "核对过了",
};

/** 群聊接话时，阶段只属于当前发言人；换人不复用上一人的过程行。 */
function clearStagesForNextSpeaker(
  existing: ProcessStage[],
  speakerId: number,
  payload: Record<string, unknown>,
): ProcessStage[] {
  if (speakerId <= 0 || existing.length === 0) return existing;
  const hasCurrentSpeaker = existing.some(
    (stage) => Number(stage.speakerAgentId ?? 0) === speakerId,
  );
  if (hasCurrentSpeaker) return existing;

  const next: ProcessStage[] = [];
  const networkWaitMs = Number(payload.preflight_ms);
  if (Number.isFinite(networkWaitMs) && networkWaitMs >= 100) {
    next.push({
      key: 'request_wait',
      label: '请求与网络',
      detail: '消息送达服务端前',
      status: 'done',
      durationMs: networkWaitMs,
    });
  }
  return next;
}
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
 * - 后续工具轮不再重复插入「看了你的消息 / 理了理前因」，只追加本轮思考行；
 * - 同一阶段只保留第一次出现的记录，时间线向下累积。
 */
export function stagesFromStart(
  payload: Record<string, unknown>,
  now = Date.now(),
  round = 0,
  existing: ProcessStage[] = [],
): ProcessStage[] {
  const previewStage = existing.find(
    (stage) => stage.key === "understand" && stage.status === "active",
  );
  const localWaitMs =
    previewStage?.startedAt !== undefined
      ? Math.max(0, now - previewStage.startedAt)
      : 0;
  const serverPreflightMs = Number(payload.preflight_ms);
  const networkWaitMs =
    Number.isFinite(serverPreflightMs) && serverPreflightMs >= 0
      ? Math.max(0, localWaitMs - serverPreflightMs)
      : 0;

  const speakerId = Number(payload.speaker_agent_id ?? 0);
  const scoped = clearStagesForNextSpeaker(existing, speakerId, payload);
  const stamp = (stage: ProcessStage): ProcessStage =>
    speakerId > 0 ? { ...stage, speakerAgentId: speakerId } : stage;
  const next = scoped.filter(
    (stage) =>
      stage.status !== "pending" &&
      !(stage.key === "understand" && stage.status === "active"),
  );

  // 本地等待与后端准备不是同一段时间。先单独显示请求传输/排队，
  // 后面再按后端的真实阶段展开，避免把 6 秒总等待全算进「看了你的消息」。
  if (round === 0 && networkWaitMs >= 100) {
    next.push(stamp({
      key: "request_wait",
      label: "请求与网络",
      detail: "消息送达服务端前",
      status: "done",
      durationMs: networkWaitMs,
    }));
  }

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
    const decisionMs = Number(payload.decision_ms);
    const existingIndex = next.findIndex((stage) => stage.key === key);
    if (existingIndex >= 0) {
      // 已经显示过的步骤不再重复插入；只补上缺失的耗时。
      const current = next[existingIndex];
      if (current.durationMs === undefined && durationMs !== undefined) {
        next[existingIndex] = { ...current, durationMs };
      }
      continue;
    }
    next.push(stamp({
      key,
      label,
      detail:
        typeof row.detail === "string" && row.detail.trim()
          ? row.detail.trim()
          : key === "understand" &&
              Number.isFinite(decisionMs) &&
              decisionMs > 0
            ? `其中意图判断 ${formatStageDuration(decisionMs)}`
            : undefined,
      status: "done",
      durationMs,
    }));
  }

  // think 占位行已移除：思考关闭时它只是「等首字」的等待态，不再展示，
  // 避免「让我想想…/想好了」被误读为模型在长时间思考。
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
  const speakerId = Number(payload.speaker_agent_id ?? 0);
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
  // 否则「○ 正在打字」会卡在「✓ 让我想想…」前面，看起来像执行顺序错乱。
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
      "让我看看…",
    detail: detail ?? existing?.detail,
    status,
    durationMs: resolvedDuration,
    startedAt:
      status === "active" ? (existing?.startedAt ?? now) : existing?.startedAt,
  };

  const stamped: ProcessStage = {
    ...next,
    speakerAgentId:
      speakerId > 0 ? speakerId : base[index]?.speakerAgentId,
  };
  const updated =
    index >= 0
      ? base.map((stage, position) => (position === index ? stamped : stage))
      : [...base, stamped];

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
