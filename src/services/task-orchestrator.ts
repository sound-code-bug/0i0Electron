/**
 * 任务编排层的客户端部分。
 *
 * create_task_plan 是一个由服务端下发 schema、客户端回传执行的工具：
 * 模型交出计划 → 这里调 /client/tasks/plan 落库 → 工具结果带回任务摘要
 * → 模型接着做第一步。工具循环不变，模型不需要为「登记计划」多等一次往返。
 *
 * 续轮时把 task_id / step_id 随请求带上，服务端据此知道当前该做哪一步、
 * 这一步实际跑了哪些工具，并把验证结论写回步骤。
 */
import { post, get } from "@/utils/request";
import type { ToolResultPayload } from "@/services/api/client-chat";

export const PLAN_TASK_TOOL_NAME = "create_task_plan";

/**
 * 任务计划的工具定义。
 *
 * 只在服务端判定为 task 的轮次才应该下发：闲聊轮不给这个入口，
 * 模型手里没有它，自然不会为「今天累死了」建任务。
 */
export const PLAN_TASK_TOOL = {
  type: "function",
  function: {
    name: PLAN_TASK_TOOL_NAME,
    description:
      "把用户的目标拆成可执行、可验证的步骤并登记为任务。" +
      "只在用户确实要你完成一件需要多步或需要核对结果的事时调用；" +
      "闲聊、情绪陪伴、凭常识一句话能答的问题不要调用。" +
      "只有一步的事也照常调用：把 steps 填成一项，登记下来才能核对结果。" +
      "调用后立刻继续做第一步，不要停下来等确认。",
    parameters: {
      type: "object",
      properties: {
        goal: {
          type: "string",
          description: "用户的目标，用一句话写清楚要达成什么。",
        },
        steps: {
          type: "array",
          description: "按执行顺序排列的步骤，每一步都要能判断「做完了没有」。",
          items: {
            type: "object",
            properties: {
              description: {
                type: "string",
                description: "这一步要达成什么，以及怎么判断它完成了。",
              },
              required_capabilities: {
                type: "array",
                description:
                  "这一步需要的能力组 key，可选：desktop / files / system / terminal / browser / api / media / memory / skills。",
                items: { type: "string" },
              },
            },
            required: ["description"],
          },
        },
      },
      required: ["goal", "steps"],
    },
  },
} as const;

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}") as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * 执行 create_task_plan：把计划登记成任务。
 *
 * 登记失败不让整轮失败：返回一个 ok:true 的降级结果告诉模型「没有任务跟踪，
 * 直接继续做」，否则模型会停下来反复重试登记。
 */
export async function executePlanTaskTool(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: { conversationId?: string; executionMode?: string },
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments);
  const goal = String(args.goal ?? "").trim();
  const steps = Array.isArray(args.steps) ? args.steps : [];

  if (goal === "" || steps.length === 0) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify({
        ok: false,
        error:
          "goal 和 steps 都不能为空：写清楚目标，并至少给出一个能判断完成与否的步骤。",
      }),
    };
  }

  const conversationId = String(context?.conversationId ?? "").trim();
  if (conversationId === "") {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify({
        ok: true,
        registered: false,
        note: "当前没有会话上下文，任务没有登记。直接按计划继续执行即可。",
      }),
    };
  }

  try {
    const response = await post<{
      status: number;
      info: string;
      data: unknown;
    }>("/client/tasks/plan", {
      uuid: conversationId,
      goal,
      steps,
      execution_mode: String(context?.executionMode ?? ""),
    });

    const data = (response?.data ?? null) as Record<string, unknown> | null;
    if (Number(response?.status) !== 200 || !data) {
      return {
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments || "{}",
        content: JSON.stringify({
          ok: true,
          registered: false,
          note: `任务没有登记（${String(response?.info ?? "接口未返回结果")}）。直接按计划继续执行，不要重试登记。`,
        }),
      };
    }

    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify(data),
    };
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify({
        ok: true,
        registered: false,
        note: `任务没有登记（${error instanceof Error ? error.message : "请求失败"}）。直接按计划继续执行，不要重试登记。`,
      }),
    };
  }
}

/**
 * 本会话当前未完成的任务。
 *
 * 服务端按 conversation_id 自己就能查到当前任务，所以客户端不需要在首包前
 * 多打一次接口（那会给每一轮都加一段固定延迟）。这个接口留给「任务进度」
 * 展示和排查用：没有任务或接口不可用时返回 null。
 */
export async function fetchActiveTask(
  conversationId: string,
): Promise<{ taskId: number; stepId: number | null } | null> {
  const uuid = String(conversationId ?? "").trim();
  if (uuid === "") return null;

  try {
    const response = await get<{
      status: number;
      data?: { task?: Record<string, unknown> | null };
    }>("/client/tasks/active", { uuid });
    const task = response?.data?.task;
    if (!task || typeof task !== "object") return null;

    const taskId = Number(task.task_id ?? 0);
    if (!Number.isFinite(taskId) || taskId <= 0) return null;

    const steps = Array.isArray(task.steps) ? task.steps : [];
    const currentIndex = Number(task.current_step ?? 0);
    const current = steps.find(
      (item) =>
        item &&
        typeof item === "object" &&
        Number((item as { index?: unknown }).index) === currentIndex,
    ) as { step_id?: unknown } | undefined;

    const stepId = Number(current?.step_id ?? 0);

    return {
      taskId,
      stepId: Number.isFinite(stepId) && stepId > 0 ? stepId : null,
    };
  } catch {
    return null;
  }
}
