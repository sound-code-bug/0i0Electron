/**
 * 执行监督事件（结构化 nudge 触发原因）。
 *
 * 以前客户端只上报 task_nudge=true 这一个布尔值，服务端看不出「为什么推」。
 * 排查一次「Agent 没有执行任务」要翻 llm_logs 的原始响应、看 execution_mode，
 * 再人工判断那句正文像不像旁白。这里把触发原因结构化，随推动轮一起上报，
 * 服务端落进 agent_task_events，之后可以直接统计：
 *   - 哪些触发类型最常出现（模型最容易在哪一种上只说不做）
 *   - 哪些期望动作从来没有被真正执行
 *   - 同一轮里推了几次才动手
 *
 * 这里只描述「发生了什么」，不参与任何决策：现有的推动逻辑、上限和收尾行为
 * 完全不变，服务端也只落库。
 */

/** 触发类型。 */
export type SupervisionTrigger =
  /** 模型只写了一句过程旁白（「我先翻一下目录」），没有发起任何 tool_call。 */
  | "process_narration"
  /** 一次工具都没调就宣称做不了（「这个我看不到」「我手上没有工具」）。 */
  | "cannot_access"
  /** 执行优先模式下，用过工具之后中途放弃或把话题拐去闲聊。 */
  | "task_abandoned"
  /** 用户明确要视频，模型声称已提交/正在生成，但 generate_video 从未被调用。 */
  | "unverified_video_claim";

export interface SupervisionEvent {
  trigger: SupervisionTrigger;
  /** 期望模型这一轮做什么，例如 call_api、generate_video、any_tool。 */
  expected_action: string;
  /** 它实际做了什么：none（没调工具）、text_only、claims_submitted 等。 */
  actual_action: string;
  /** 这是第几次推动（从 1 开始）。 */
  attempt: number;
  /** 这一类推动的上限，0 表示不设上限。 */
  max_attempts: number;
  /** 触发时本回合已经执行过几轮工具。 */
  tool_rounds: number;
  /** 触发时本回合用过哪些工具。 */
  tool_names: string[];
  /** 触发时服务端下发的执行模式（fast_chat / context_chat / task / tool_round）。 */
  execution_mode: string;
  /** 模型那一轮的正文摘要，用于人工复核判定是否准确。 */
  narration: string;
  /** 预留：编排层接入后填 task_id / step_id。 */
  task_id?: string;
  step_id?: string;
}

/** 正文摘要的截断长度：够人工复核判定，又不会把整段话灌进表里。 */
export const SUPERVISION_NARRATION_LIMIT = 500;

export function buildSupervisionEvent(input: {
  trigger: SupervisionTrigger;
  expectedAction: string;
  actualAction: string;
  attempt: number;
  maxAttempts: number;
  toolRounds: number;
  toolNames: Iterable<string>;
  executionMode: string;
  narration: string;
  taskId?: string;
  stepId?: string;
}): SupervisionEvent {
  const narration = String(input.narration ?? "").trim();
  return {
    trigger: input.trigger,
    expected_action: String(input.expectedAction ?? "").trim(),
    actual_action: String(input.actualAction ?? "").trim(),
    attempt: Math.max(1, Math.floor(input.attempt) || 1),
    max_attempts: Math.max(0, Math.floor(input.maxAttempts) || 0),
    tool_rounds: Math.max(0, Math.floor(input.toolRounds) || 0),
    tool_names: Array.from(input.toolNames ?? []),
    execution_mode: String(input.executionMode ?? "").trim(),
    narration:
      narration.length > SUPERVISION_NARRATION_LIMIT
        ? `${narration.slice(0, SUPERVISION_NARRATION_LIMIT)}…`
        : narration,
    ...(input.taskId ? { task_id: input.taskId } : {}),
    ...(input.stepId ? { step_id: input.stepId } : {}),
  };
}
