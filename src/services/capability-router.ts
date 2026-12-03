/**
 * 能力预路由（客户端侧）—— 异步旁路。
 *
 * 改版要点（2026-12-02）：
 *
 * 以前这个路由是**串行的**：发聊天请求前先等决策模型返回「这一轮要哪几组能力」，
 * 拿到结果再裁剪工具。它挡在首包前面 3-6 秒，而且裁错的代价极高——模型手里
 * 没有工具，只能嘴上说「我去看看」，用户看到的就是「说了却不做」。
 *
 * 现在改成**旁路预取**：
 *   - 聊天请求立即发出，工具集由渐进式能力目录（progressive-catalog）收口，
 *     不再依赖任何远端判断；
 *   - 路由结果只作为「下一轮的热启动」写进缓存：模型这一轮如果 load_capability
 *     展开过某组，下一轮同一会话直接从缓存放行，省掉一次往返；
 *   - 路由失败、超时、未配置决策模型都不影响聊天，只是没有热启动。
 *
 * 换句话说：路由从「首包前的阻塞闸门」降级成「后台的提示缓存」。
 * 语义判断仍归决策模型，客户端不做关键词猜测。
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

/**
 * 路由请求超时。
 *
 * 它已经不在首包关键路径上（见文件头），所以可以给足时间；
 * 即使超时也只是这一轮没有热启动，聊天照常。
 */
const ROUTE_TIMEOUT_MS = 6000;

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
 * 路由结果是否用于裁剪工具。
 *
 * 历史上是 true：全量 74 个工具约 77663 字符，撞上 qwen 32768 上限，
 * 所以必须靠决策模型裁剪来控制体积。
 *
 * 现在体积由渐进式能力目录控制（每轮只发元工具 + 已展开组 + 常驻组），
 * 不再需要这一层裁剪 —— 而裁剪正是「说了却不做」的根源：
 * 判错一次，模型这一轮就没有那个工具。保持 false。
 */
const ROUTE_TOOL_CROPPING = false;

export async function buildRoutedTools(
  conversationId: string,
  tools: unknown[],
  message: string,
  hasToolResults: boolean,
  executionFirst = false,
): Promise<unknown[]> {
  if (tools.length === 0) return tools;

  const text = String(message ?? "").trim();

  /*
   * 执行优先模式：把全部本地能力组写进路由缓存，供服务端按组放行。
   * 工具集本身不再按 isExecutionCoreTool 收窄——收窄等于提前替模型
   * 决定它能看见什么，正是执行优先要避免的。
   */
  if (executionFirst) {
    routedCapabilityKeysByConversation.set(conversationId, {
      keys: [...EXECUTION_FIRST_CAPABILITY_KEYS],
      at: Date.now(),
    });
    routedSkillIdsByConversation.delete(conversationId);
    if (text !== "") {
      kickPrefetch(conversationId, text, tools.map(toolNameOf).filter(Boolean));
    }
    return tools;
  }

  if (!ROUTE_TOOL_CROPPING) {
    // 关掉裁剪：工具集原样交给渐进式目录收口，预路由只做后台热启动。
    if (text !== "") {
      kickPrefetch(conversationId, text, tools.map(toolNameOf).filter(Boolean));
    }
    return tools;
  }

  // 新用户消息会重算路由，上一轮 select_capability 的扩展标记随之作废。
  if (text !== "") pendingCapabilityExpansions.delete(conversationId);
  const cached = routedToolNames.get(conversationId);
  const fresh = cached && Date.now() - cached.at < ROUTE_CACHE_TTL_MS ? cached : null;

  if (text === "") {
    /*
     * 工具续轮：直接返回全集。
     *
     * 以前这里按首轮的路由结果裁剪，于是「首轮判成闲聊 → 只留常驻工具」
     * 这个误判会一路传染到后面每一轮，模型手里始终没有文件/终端工具。
     * 现在工具集由渐进式目录收口，裁剪的责任不在这一层。
     */
    return tools;
  }

  // 续轮（带着工具结果回来）：无论缓存是否过期都保持全集，原因同上。
  if (hasToolResults) {
    return tools;
  }

  /*
   * 从这里往下不再阻塞：工具集直接返回调用方给的全集，
   * 由渐进式能力目录收口成「元工具 + 已展开组 + 常驻组」。
   * 预路由退到后台，结果写进缓存只做热启动。
   */
  kickPrefetch(conversationId, text, tools.map(toolNameOf).filter(Boolean));
  return tools;
}

/**
 * 后台预取：不 await、不阻塞、不抛错。
 *
 * 唯一用途是给「下一轮」省一次决策模型往返：如果模型这一轮已经
 * load_capability 展开过某几组，下一轮同一会话可以直接从缓存放行。
 * 任何失败都只是没有热启动。
 */
const prefetchInflight = new Map<string, number>();

function kickPrefetch(
  conversationId: string,
  text: string,
  toolNames: string[],
): void {
  const id = String(conversationId ?? "").trim();
  if (!id || !text) return;
  // 同一会话同一文本只预取一次
  const stamp = prefetchInflight.get(id);
  const now = Date.now();
  if (stamp && now - stamp < 2000) return;
  prefetchInflight.set(id, now);

  void routeCapabilities(text, toolNames, id)
    .then((route) => {
      if (route.degraded) {
        // 失败不留脏缓存：下一轮照常走渐进式目录。
        routedToolNames.delete(id);
        routedCapabilityKeysByConversation.delete(id);
        routedSkillIdsByConversation.delete(id);
        return;
      }
      routedToolNames.set(id, {
        names: new Set(route.tool_names),
        at: Date.now(),
      });
      routedCapabilityKeysByConversation.set(id, {
        keys: route.capability_keys,
        at: Date.now(),
      });
      // 决策模型命中的技能 id：下一轮合并进 skill_ids，服务端注入对应 SKILL.md。
      // 渐进式目录里的 load_skill 仍然是主路径，这里只是让高频技能少一次往返。
      routedSkillIdsByConversation.set(id, {
        ids: route.skill_ids,
        at: Date.now(),
      });
    })
    .catch(() => undefined);
}

/** 旁路预取是否还在进行（诊断用）。 */
export function isPrefetchPending(conversationId: string): boolean {
  return prefetchInflight.has(String(conversationId ?? "").trim());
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

  /*
   * 返回 null：不再用路由结果收窄工具集。
   *
   * 模型 load_capability 展开的组由 useDialogueChat 的渐进式收口
   * （composeProgressiveToolset）直接生效，这一层再裁一次会把刚展开的
   * 组裁回原点——这正是「批了，但手里还是没有」的老毛病。
   */
  return null;
}
