/**
 * 能力预路由（客户端侧）。
 *
 * 发聊天请求之前先问一次后端「这一轮需要哪几组能力」：
 *   - 只传用户本轮消息原文，不传工具 schema，也不传技能清单
 *   - 服务端用决策模型判断（工具/插件/技能目录由服务端自查）
 *   - 客户端据此裁剪自己的工具定义
 *
 * 这样聊天请求体里不再出现几十个完整 function schema，
 * 而实际下发集合仍然由决策模型决定。
 *
 * 任何失败（未配置决策模型、超时、网络错误、返回格式异常）
 * 都返回 degraded=true，调用方回退到全量工具，不影响聊天可用性。
 */
import { post } from "@/utils/request";
import { getRuntimeTools } from "@/services/custom-tool-registry";
import { ALWAYS_KEEP_TOOL_NAMES } from "@/services/tool-catalog";
import { isObviousFastChat } from "@/services/fast-chat";
import {
  EXECUTION_FIRST_CAPABILITY_KEYS,
} from "@/services/execution-first-mode";

export interface CapabilityRouteResult {
  /** 决策模型选中的能力组 key */
  capability_keys: string[];
  /** 需要下发的工具名（服务端按目录展开） */
  tool_names: string[];
  /** 需要加载的已启用技能 id */
  skill_ids: number[];
  /** true 表示路由不可用，调用方应回退全量工具 */
  degraded: boolean;
  reason: string;
  ms: number;
}

/** 路由请求超时：必须在首包前完成，不能拖住聊天。 */
const ROUTE_TIMEOUT_MS = 4000;

/** 同一轮里避免重复请求（流式重试会重复调用同一消息）。 */
const inflight = new Map<string, Promise<CapabilityRouteResult>>();

const FALLBACK: CapabilityRouteResult = {
  capability_keys: [],
  tool_names: [],
  skill_ids: [],
  degraded: true,
  reason: "client_fallback",
  ms: 0,
};

function normalize(value: unknown, fallback: CapabilityRouteResult): CapabilityRouteResult {
  if (!value || typeof value !== "object") return fallback;
  const data = value as Record<string, unknown>;
  const toStrings = (input: unknown): string[] =>
    Array.isArray(input)
      ? input.map((item) => String(item ?? "").trim()).filter(Boolean)
      : [];
  const toNumbers = (input: unknown): number[] =>
    Array.isArray(input)
      ? input
          .map((item) => Number(item))
          .filter((item) => Number.isFinite(item) && item > 0)
      : [];

  return {
    capability_keys: toStrings(data.capability_keys),
    tool_names: toStrings(data.tool_names),
    skill_ids: toNumbers(data.skill_ids),
    degraded: data.degraded === true,
    reason: String(data.reason ?? ""),
    ms: Number(data.ms) || 0,
  };
}

/**
 * 请求一次能力预路由。
 *
 * @param message 用户本轮输入原文
 * @param toolNames 本机可用工具名（仍用于去重指纹；不再上报给服务端）
 * @param conversationUuid 当前会话 uuid；服务端可按会话维度做路由缓存/统计
 */
export async function routeCapabilities(
  message: string,
  toolNames: string[] = [],
  conversationUuid?: string,
): Promise<CapabilityRouteResult> {
  const text = String(message ?? "").trim();
  if (!text) {
    return { ...FALLBACK, degraded: false, reason: "skipped" };
  }

  // 用「消息 + 工具集指纹」做进程内去重：同一条消息的重试只算一次。
  const key = `${text}\u0000${toolNames.length}\u0000${toolNames[0] ?? ""}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<CapabilityRouteResult> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const uuid = String(conversationUuid ?? "").trim();
      const response = await Promise.race([
        post<{ status: number; info: string; data: unknown }>(
          "/client/capability/route",
          {
            message: text.slice(0, 4000),
            ...(uuid ? { uuid } : {}),
          },
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("route_timeout")), ROUTE_TIMEOUT_MS);
        }),
      ]);
      return normalize(response?.data, FALLBACK);
    } catch {
      return FALLBACK;
    } finally {
      if (timer) clearTimeout(timer);
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}

/**
 * 按路由结果裁剪工具定义。
 *
 * 常驻工具始终保留：没有它们，模型既看不到能力目录，也无法向用户确认。
 * 路由结果为空（纯聊天）时只留常驻工具，正是我们要的「秒回」形态。
 */
export function filterToolDefsByRoute<T>(
  tools: T[],
  toolNames: string[],
  alwaysKeep: readonly string[],
): T[] {
  const allowed = new Set<string>(alwaysKeep);
  for (const name of toolNames) allowed.add(name);

  return tools.filter((tool) => {
    const name = toolNameOf(tool);
    return name !== "" && allowed.has(name);
  });
}

/** 兼容各种 tool 结构取名。 */
export function toolNameOf(tool: unknown): string {
  if (!tool || typeof tool === "object") {
    const fn = (tool as { function?: { name?: unknown } }).function;
    return fn ? String(fn.name ?? "").trim() : "";
  }
  return "";
}

/**
 * 路由后也必须保留的工具：没有它们，模型既看不到能力目录，
 * 也无法向用户请求确认。
 *
 * 清单维护在 tool-catalog.ts（每条的 alwaysKeep 标记），这里只做派生：
 * 原来这份手写数组和权限、别名分散在三处，加一个常驻工具要记着改三个地方。
 */
export const ROUTE_ALWAYS_KEEP: readonly string[] = ALWAYS_KEEP_TOOL_NAMES;

/**
 * 会话级路由结果：工具续轮没有新的用户输入，必须沿用首轮算出的集合，
 * 否则第二轮工具会突然消失。新用户消息到达时覆盖。
 */
const routedToolNames = new Map<string, { names: Set<string>; at: number }>();
const ROUTE_CACHE_TTL_MS = 5 * 60 * 1000;
/** 预路由命中的技能 id，按会话缓存；请求体组装时取走 */
const routedSkillIdsByConversation = new Map<string, { ids: number[]; at: number }>();
/**
 * 预路由命中的能力组，按会话缓存；请求体组装时取走。
 * 后端已有 prefetched_capability_keys，但客户端一直没有传，
 * 导致服务端只能从裁剪后的 tools 反推，能力组信息在这一跳丢失。
 */
const routedCapabilityKeysByConversation = new Map<string, { keys: string[]; at: number }>();

/**
 * 本次运行期间刚创建的自建工具。
 *
 * 只补这一批，不补「所有自建工具」：后者会绕过预路由，工具一多就回到
 * 全量下发的老路。历史自建工具交给 self_tools 能力组正常判定。
 */
const freshToolNames = new Set<string>();

/** 记录刚创建的工具：它还没进入本会话的路由结果，下一轮请求要补上。 */
export function markFreshTool(name: string): void {
  const value = String(name ?? "").trim();
  if (value) freshToolNames.add(value);
}

/**
 * 把刚造出来的工具补进本轮工具集。
 *
 * 模型上一轮通过 create_client_tool 现场创建的工具，本会话的路由结果里
 * 不可能有它；补不进去，模型就只能凭记忆手写参数去调。
 */
export function appendSelfBuiltTools(tools: unknown[]): unknown[] {
  if (freshToolNames.size === 0) return tools;
  const present = new Set(tools.map((tool) => toolNameOf(tool)));
  const added = getRuntimeTools()
    .filter((tool) => freshToolNames.has(tool.name) && !present.has(tool.name))
    .map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
  return added.length === 0 ? tools : [...tools, ...added];
}

/**
 * 是否按路由结果裁剪工具。
 *
 * 试过关掉、全量下发 74 个工具，结果输入直接顶到 77663 字符，
 * 撞上 qwen 的 32768 上限，请求 400。体积必须控制，所以恢复裁剪。
 * 「模型拿不到工具」真正的原因不在这里，是后端那句
 * 「本轮不需要工具，不用先选能力组」——已经改掉。
 */
const ROUTE_TOOL_CROPPING = true;

export async function buildRoutedTools(
  conversationId: string,
  tools: unknown[],
  message: string,
  hasToolResults: boolean,
  executionFirst = false,
): Promise<unknown[]> {
  if (tools.length === 0) return tools;

  /*
   * 执行优先模式：完全绕开“对话优先”的决策模型裁剪。
   *
   * 预路由会在用户说“读桌面文件”时只命中 desktop 组，模型手里没有
   * desktop_read_file，只能凭空说“文件是空的”。执行优先下直接给一整套
   * 执行核心工具，并把全部本地能力组写进路由缓存，让后续请求原样上报。
   * 用 isExecutionCoreTool 前缀过滤而不是全量下发，避免撞 token 上限。
   */
  if (executionFirst) {
    const { isExecutionCoreTool } = await import("@/services/tool-catalog");
    const coreTools = tools.filter((tool) =>
      isExecutionCoreTool(toolNameOf(tool)),
    );
    // 长任务跨轮时路由缓存可能已过期，这里始终刷新，保证续轮不被收窄。
    routedToolNames.set(conversationId, {
      names: new Set(coreTools.map(toolNameOf).filter(Boolean)),
      at: Date.now(),
    });
    routedCapabilityKeysByConversation.set(conversationId, {
      keys: [...EXECUTION_FIRST_CAPABILITY_KEYS],
      at: Date.now(),
    });
    // 技能仍交给服务端按目录自主匹配，这里不缓存技能 id。
    routedSkillIdsByConversation.delete(conversationId);
    return coreTools;
  }

  if (!ROUTE_TOOL_CROPPING) return tools;

  const text = String(message ?? "").trim();
  // 新用户消息会重算路由，上一轮 select_capability 的扩展标记随之作废。
  if (text !== "") pendingCapabilityExpansions.delete(conversationId);
  const cached = routedToolNames.get(conversationId);
  const fresh = cached && Date.now() - cached.at < ROUTE_CACHE_TTL_MS ? cached : null;

  if (text === "") {
    // 工具续轮：沿用本会话首轮的路由结果；没有缓存（中断恢复等）就保持全量。
    if (hasToolResults && fresh) {
      return filterToolDefsByRoute(tools, [...fresh.names], ROUTE_ALWAYS_KEEP);
    }
    return tools;
  }

  /*
   * 续轮（同一回合里又带着工具结果回来）不能因为路由缓存过期就把工具收窄：
   * 多步任务跑满 5 分钟后 TTL 失效，缓存一没就只剩常驻工具，
   * 模型手里突然没有文件/终端工具，只能给一句总结收尾——
   * 表现就是任务做到一半自己停了。这里回退到首轮的全量集合。
   */
  if (hasToolResults && !fresh) {
    return tools;
  }

  // 纯寒暄（你好/谢谢/嗯）不问决策模型：直接只留常驻工具。
  // 这类消息不需要任何能力，省一次预路由请求的延迟和决策模型积分。
  if (isObviousFastChat(text)) {
    routedToolNames.delete(conversationId);
    routedSkillIdsByConversation.delete(conversationId);
    routedCapabilityKeysByConversation.delete(conversationId);
    return filterToolDefsByRoute(tools, [], ROUTE_ALWAYS_KEEP);
  }

  const names = tools.map(toolNameOf).filter(Boolean);
  const route = await routeCapabilities(text, names, conversationId);
  if (route.degraded) {
    routedToolNames.delete(conversationId);
    routedCapabilityKeysByConversation.delete(conversationId);
    return tools;
  }

  routedToolNames.set(conversationId, {
    names: new Set(route.tool_names),
    at: Date.now(),
  });
  // 决策模型命中的技能 id：下一轮请求体合并进 skill_ids，服务端注入对应 SKILL.md
  routedSkillIdsByConversation.set(conversationId, {
    ids: route.skill_ids,
    at: Date.now(),
  });
  // 能力组同样要带到主聊天请求；服务端据此跳过从 tools 反推这一步。
  routedCapabilityKeysByConversation.set(conversationId, {
    keys: route.capability_keys,
    at: Date.now(),
  });

  return filterToolDefsByRoute(tools, route.tool_names, ROUTE_ALWAYS_KEEP);
}

/**
 * 取走预路由命中的技能 id（取后即清，避免串轮复用）。
 *
 * useDialogueChat 在组装请求体时调用，把决策模型选出的技能合并进
 * 用户手动选择的 skillIds。没有命中返回空数组。
 */
export function takeRoutedSkillIds(conversationId: string): number[] {
  const cached = routedSkillIdsByConversation.get(conversationId);
  if (!cached) return [];
  routedSkillIdsByConversation.delete(conversationId);
  return cached.ids;
}

/**
 * 取走预路由命中的能力组（取后即清）。
 * 服务端已声明 prefetched_capability_keys，这里把它真正接上。
 */
export function takeRoutedCapabilityKeys(conversationId: string): string[] {
  const cached = routedCapabilityKeysByConversation.get(conversationId);
  if (!cached) return [];
  routedCapabilityKeysByConversation.delete(conversationId);
  return cached.keys;
}

/** 会话结束或删除会话时清掉缓存，避免串会话。 */
export function clearRoutedTools(conversationId: string): void {
  routedToolNames.delete(conversationId);
  routedSkillIdsByConversation.delete(conversationId);
  routedCapabilityKeysByConversation.delete(conversationId);
  pendingCapabilityExpansions.delete(conversationId);
}

/**
 * 需要在下一次请求里重新裁剪工具的会话。
 *
 * 模型中途调用 select_capability 时，客户端把新能力组的工具名并进路由缓存，
 * 但工具定义是在本轮开头一次性裁剪好的，必须打个标记让续轮重新裁剪。
 */
const pendingCapabilityExpansions = new Set<string>();

/**
 * 把 select_capability 选中能力组对应的工具名并入本会话路由结果。
 *
 * 之前只把选择结果回传给服务端，服务端再按能力组过滤客户端上报的 tools；
 * 客户端没上报过的工具（预路由判定为闲聊时整组都不上报）就永远补不回来，
 * 模型因此会反复看到「能力已选、但手里仍然没有工具」。
 *
 * 交给调用方解析工具名，是为了让「本机实际可执行 + 权限允许」这套判断
 * 只保留在一个地方（getDialogueToolDefs）。
 *
 * @returns 本次实际补进来的工具数
 */
export function expandRoutedCapabilities(
  conversationId: string,
  toolNames: string[],
): number {
  const id = String(conversationId ?? "").trim();
  if (!id || !Array.isArray(toolNames) || toolNames.length === 0) return 0;

  // 没有有效路由缓存说明本轮本来就是全量下发（预路由降级/未启用），
  // 不存在「工具被裁掉」的问题，此时再合并反而会把全量收窄。
  const cached = routedToolNames.get(id);
  if (!cached || Date.now() - cached.at >= ROUTE_CACHE_TTL_MS) return 0;

  const set = cached.names;
  let added = 0;
  for (const name of toolNames) {
    const value = String(name ?? "").trim();
    if (!value || set.has(value)) continue;
    set.add(value);
    added += 1;
  }
  if (added === 0) return 0;

  routedToolNames.set(id, { names: set, at: Date.now() });
  pendingCapabilityExpansions.add(id);
  return added;
}

/**
 * 若本轮有 select_capability 扩展过能力组，按最新路由结果重新裁剪工具定义。
 *
 * 返回 null 表示无需改动，调用方沿用原工具集。
 */
export function applyPendingCapabilityExpansion(
  conversationId: string,
  fullTools: unknown[],
): unknown[] | null {
  const id = String(conversationId ?? "").trim();
  if (!id || !pendingCapabilityExpansions.has(id)) return null;
  pendingCapabilityExpansions.delete(id);

  const cached = routedToolNames.get(id);
  if (!cached) return null;

  return filterToolDefsByRoute(fullTools, [...cached.names], ROUTE_ALWAYS_KEEP);
}
