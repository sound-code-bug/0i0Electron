/**
 * 工具 schema 同步：把本机工具定义回传服务端注册表。
 *
 * 聊天请求从此只传 tool_ids；服务端按 id 从 tools.input_schema 组装
 * schema 下发主模型。启动时同步一次 + 版本变化时增量同步。
 */
import { post } from "@/utils/request";
import { getDialogueToolDefs } from "@/services/dialogue-toolset";
import { toolNameOf } from "@/services/capability-router";

const SYNC_STORAGE_KEY = "0i0:tool-schema-sync:fingerprint";
const SYNC_THROTTLE_MS = 10 * 60 * 1000;

let lastSyncAt = 0;
let syncing = false;

/** 计算当前工具集指纹：数量 + 前几个名字，变化才重新同步。 */
function fingerprint(names: string[]): string {
  return `${names.length}:${names.slice(0, 12).join(",")}`;
}

function readStoredFingerprint(): string {
  try {
    return window.localStorage.getItem(SYNC_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function storeFingerprint(value: string): void {
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, value);
  } catch {
    /* 私密模式等场景写入失败可忽略，节流兜底 */
  }
}

/**
 * 同步一次工具 schema。
 *
 * 失败静默：聊天只传 tool_ids 的链路依赖这份注册表，但同步失败时
 * 客户端仍会回退传完整 tools，不会阻塞对话。
 */
export async function syncToolSchemas(agentId?: number): Promise<number> {
  if (typeof window === "undefined") return 0;
  const now = Date.now();
  if (syncing || now - lastSyncAt < SYNC_THROTTLE_MS) return 0;

  const defs = getDialogueToolDefs(agentId) as unknown[];
  if (defs.length === 0) return 0;
  const names = defs.map(toolNameOf).filter(Boolean);
  const fp = fingerprint(names);
  if (fp === readStoredFingerprint()) return 0;

  syncing = true;
  try {
    const payload = defs
      .map((def) => {
        const fn = (def as { function?: { name?: string; description?: string; parameters?: unknown } })
          .function;
        if (!fn?.name) return null;
        return {
          name: String(fn.name),
          description: String(fn.description ?? "").slice(0, 4000),
          parameters: (fn.parameters ?? null) as unknown,
        };
      })
      .filter(Boolean);
    const response = await post<{ status: number; data?: { synced?: number } }>(
      "/client/extensions/tools/sync-schemas",
      { tools: payload },
    );
    if (response?.status === 200 || response?.data) {
      lastSyncAt = Date.now();
      storeFingerprint(fp);
      return response.data?.synced ?? 0;
    }
    return 0;
  } catch {
    return 0;
  } finally {
    syncing = false;
  }
}

/** 登出时清指纹，换账号后强制重同步。 */
export function clearToolSchemaSyncFingerprint(): void {
  try {
    window.localStorage.removeItem(SYNC_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  lastSyncAt = 0;
}
