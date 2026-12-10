/**
 * 按路由结果把工具定义映射为 tool_ids。
 *
 * 聊天请求只传 tool_ids（服务端按 id 从注册表还原 schema）；
 * 没有登记 id 的工具（同步失败、新建未同步）回退传完整 schema。
 */
import { getDialogueToolDefs } from "@/services/dialogue-toolset";
import { toolNameOf } from "@/services/capability-router";

let toolIdByName = new Map<string, number>();
let toolIdMapAt = 0;
const TOOL_ID_MAP_TTL_MS = 60 * 1000;

async function refreshToolIdMap(): Promise<void> {
  const now = Date.now();
  if (now - toolIdMapAt < TOOL_ID_MAP_TTL_MS) return;
  try {
    const { getRuntimeToolDefinitions } = await import("@/services/api/client-characters");
    const response = await getRuntimeToolDefinitions();
    const items = response.data?.data ?? [];
    toolIdByName = new Map(
      items
        .filter((item) => item?.name && Number(item?.id) > 0)
        .map((item) => [String(item.name), Number(item.id)]),
    );
    toolIdMapAt = now;
  } catch {
    /*
     * 刷新失败不要清空已有映射。
     *
     * 过去这里把 toolIdByName 置空并写入 toolIdMapAt，等于「一次网络抖动
     * → 接下来 60 秒内所有非内置工具都退化成内联 schema」。内联 schema 一旦
     * 非空，服务端旧逻辑就会丢掉整包 tool_ids，工具整批消失。
     * 现在保留上一次的有效映射，只更新时间戳避免连续重试。
     */
    toolIdMapAt = now;
  }
}

/**
 * 内置工具 id 表：与服务端 tools 注册表（source=builtin）对应。
 * 同步层保证 schema 已回传，这里只做名字 → id 的静态映射。
 */
const BUILTIN_TOOL_IDS: Record<string, number> = {
  desktop_control_start: 1,
  desktop_control_stop: 2,
  desktop_windows: 3,
  desktop_focus: 4,
  desktop_observe: 5,
  desktop_act: 6,
  desktop_wait: 7,
  computer_use: 8,
  open_desktop_browser: 10,
  open_webpage: 11,
  browser_search: 12,
  browser_snapshot: 13,
  browser_read: 14,
  browser_click: 15,
  browser_type: 16,
  browser_eval: 17,
  browser_wait_for: 18,
  browser_back: 19,
  browser_forward: 20,
  browser_reload: 21,
  desktop_list_roots: 22,
  desktop_active_file: 23,
  desktop_search_files: 24,
  desktop_open_path: 25,
  desktop_write_file: 26,
  desktop_read_file: 27,
  desktop_parse_document: 28,
  desktop_list_dir: 29,
  desktop_system_info: 30,
  desktop_now_playing: 31,
  desktop_system_status: 32,
  desktop_running_apps: 33,
  desktop_installed_apps: 34,
  terminal_exec: 35,
  run_as_admin: 36,
  run_script: 37,
  run_server_script: 38,
  save_agent_learning: 39,
  write_local_memory: 40,
  read_local_memory: 41,
  create_scheduled_task: 42,
  list_scheduled_tasks: 43,
  resolve_scheduled_task: 44,
  send_proactive_message: 45,
  wechat_gateway_status: 46,
  wechat_gateway_start_polling: 47,
  wechat_gateway_stop_polling: 48,
  wechat_gateway_list_chats: 49,
  wechat_gateway_send: 50,
  create_client_skill: 51,
  // 修改 / 删除模型自己创建的技能（服务端 2026-12-03 登记 id 111）
  manage_client_skill: 111,
  run_skill_script: 52,
  load_local_skill: 53,
  // 渐进式能力目录（服务端 2026-12-02 登记 id 108-109；list_capabilities 复用 88）
  load_capability: 108,
  load_skill: 109,
  // 收尾闭环的出口（服务端 2026-12-02 登记）
  finish_turn: 110,
  call_api: 54,
  update_self_soul: 55,
  list_visit_targets: 56,
  leave_visit: 57,
  read_visits: 58,
  read_agent_info: 59,
  generate_selfie: 60,
  camera_look: 61,
  ask_user_choice: 62,
  request_user_approval: 63,
  send_progress_message: 64,
  // 常驻元工具：服务端 2026-11-27 补登记（id 87-93）
  select_capability: 87,
  list_capabilities: 88,
  web_search: 89,
  web_fetch: 90,
  // 实时天气：服务端 tools 表 id 71（city 可选，缺城市返回 need_city）
  weather_now: 71,
  remember_memory: 91,
  desktop_peek: 92,
  create_client_tool: 93,
  // 删除模型自己造的工具（服务端 2026-12-03 登记 id 112）
  delete_client_tool: 112,
  // 客户端 UI / 语音工具：服务端 2026-11-27 补登记（id 94-104）
  speak_text: 94,
  client_open_browser: 95,
  client_close_browser: 96,
  client_switch_panel: 97,
  client_navigate: 98,
  client_set_theme: 99,
  client_scroll_messages: 100,
  client_highlight: 101,
  client_copy_text: 102,
  client_dom_snapshot: 103,
  client_dom_act: 104,
  generate_image: 105,
  generate_video: 113,
  // 任务编排：登记计划（服务端 2026-12-09 登记）
  create_task_plan: 114,
};

export interface ToolIdsPayload {
  toolIds: number[];
  /** 无法映射 id 的工具：回退时随请求带完整 schema */
  fallbackDefs: unknown[];
}

/** 把裁剪后的工具定义转成 tool_ids（+ 无法映射时的完整定义兜底）。 */
export function toToolIdsPayload(defs: unknown[]): ToolIdsPayload {
  const ids: number[] = [];
  const fallback: unknown[] = [];
  for (const def of defs) {
    const name = toolNameOf(def);
    if (!name) continue;
    const id = BUILTIN_TOOL_IDS[name] ?? toolIdByName.get(name);
    if (id && id > 0) {
      ids.push(id);
    } else {
      fallback.push(def);
    }
  }
  return { toolIds: ids, fallbackDefs: fallback };
}

/**
 * 先刷新动态注册表再映射。
 *
 * 请求装配必须走这个入口：只调同步版本时，toolIdByName 永远为空，
 * 所有非内置工具（custom / 插件 / 新登记）都会退化成内联 schema，
 * 而内联 schema 与 tool_ids 混发会让服务端误判工具集，最终整批丢失。
 */
export async function toToolIdsPayloadAsync(
  defs: unknown[],
): Promise<ToolIdsPayload> {
  await refreshToolIdMap();
  return toToolIdsPayload(defs);
}

/** 登出时清缓存。 */
export function clearToolIdMap(): void {
  toolIdByName = new Map();
  toolIdMapAt = 0;
}
