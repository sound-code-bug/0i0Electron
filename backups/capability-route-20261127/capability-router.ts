/**
 * 能力预路由（客户端侧）。
 *
 * 发聊天请求之前先问一次后端「这一轮需要哪几组能力」：
 *   - 只上报本机可用工具的**名字**（几十个短字符串）
 *   - 服务端用决策模型判断，返回需要下发的工具名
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
import { getMySkills, type InstalledSkill } from "@/services/api/client-characters";

export interface CapabilityRouteResult {
  /** 决策模型选中的能力组 key */
  capability_keys: string[];
  /** 需要下发的工具名（只包含本机确实拥有的） */
  tool_names: string[];
  /** 需要加载的已启用技能 id */
  skill_ids: number[];
  /** true 表示路由不可用，调用方应回退全量工具 */
  degraded: boolean;
  reason: string;
  ms: number;
}

export interface CapabilityRouteSkill {
  id: number;
  name: string;
  description?: string;
}

/**
 * 已安装技能候选（服务端 skill_ids 是 number），带 60s 缓存。
 *
 * 预路由要让决策模型看到技能目录，它才能从消息语义里选出本轮该启用的技能；
 * 不传 skills，路由结果的 skill_ids 就是空转。HTTP 失败回空数组，不影响路由。
 */
let skillCandidatesCache: { skills: CapabilityRouteSkill[]; at: number } | null = null;
const SKILL_CANDIDATES_TTL_MS = 60_000;

export async function getInstalledSkillCandidates(): Promise<CapabilityRouteSkill[]> {
  if (skillCandidatesCache && Date.now() - skillCandidatesCache.at < SKILL_CANDIDATES_TTL_MS) {
    return skillCandidatesCache.skills;
  }
  try {
    const response = await getMySkills();
    const items = (response.data?.data ?? []) as InstalledSkill[];
    const skills = items
      .filter((item) => item.is_enabled !== false && item.skill_id > 0)
      .slice(0, 40)
      .map((item) => ({
        id: item.skill_id,
        name: item.name,
        description: item.description || item.remark || "",
      }));
    skillCandidatesCache = { skills, at: Date.now() };
    return skills;
  } catch {
    return [];
  }
}

/** 供测试或登出时清缓存 */
export function clearSkillCandidatesCache(): void {
  skillCandidatesCache = null;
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
 * @param toolNames 本机可用工具名（不要传 schema）
 * @param skills 客户端可用的已启用技能
 */
export async function routeCapabilities(
  message: string,
  toolNames: string[],
  skills: CapabilityRouteSkill[] = [],
): Promise<CapabilityRouteResult> {
  const text = String(message ?? "").trim();
  if (!text || toolNames.length === 0) {
    return { ...FALLBACK, degraded: false, reason: "skipped" };
  }

  // 用「消息 + 工具集指纹」做进程内去重：同一条消息的重试只算一次。
  const key = `${text}\u0000${toolNames.length}\u0000${toolNames[0] ?? ""}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<CapabilityRouteResult> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const response = await Promise.race([
        post<{ status: number; info: string; data: unknown }>(
          "/client/capability/route",
          {
            message: text.slice(0, 4000),
            tool_names: toolNames,
            skills: skills.slice(0, 40),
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
  if (!tool || typeof tool !== "object") return "";
  const fn = (tool as { function?: { name?: unknown } }).function;
  return fn ? String(fn.name ?? "").trim() : "";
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
 */const routedToolNames = new Map<string, { names: Set<string>; at: number }>();
const ROUTE_CACHE_TTL_MS = 5 * 60 * 1000;
/** 预路由命中的技能 id，按会话缓存；请求体组装时取走 */
const routedSkillIdsByConversation = new Map<string, { ids: number[]; at: number }>();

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
 * 按决策模型的路由结果裁剪工具定义。
 *
 * 请求体只带本机工具名去换一份「本轮下发哪些工具」的答案，
 * 不再把全部 schema 传给后端。路由不可用时原样返回全量工具。
 */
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
): Promise<unknown[]> {
  if (tools.length === 0) return tools;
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

  // 纯寒暄（你好/谢谢/嗯）不问决策模型：直接只留常驻工具。
  // 这类消息不需要任何能力，省一次预路由请求的延迟和决策模型积分。
  if (isObviousFastChat(text)) {
    routedToolNames.delete(conversationId);
    routedSkillIdsByConversation.delete(conversationId);
    return filterToolDefsByRoute(tools, [], ROUTE_ALWAYS_KEEP);
  }

  const names = tools.map(toolNameOf).filter(Boolean);
  const skills = await getInstalledSkillCandidates();
  const route = await routeCapabilities(text, names, skills);
  if (route.degraded) {
    routedToolNames.delete(conversationId);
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

/** 会话结束或删除会话时清掉缓存，避免串会话。 */
export function clearRoutedTools(conversationId: string): void {
  routedToolNames.delete(conversationId);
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
