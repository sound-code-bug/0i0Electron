import type {
  InstalledClientTool,
  InstalledSkill,
} from "@/services/api/client-characters";
import {
  getClientSystemPlugins,
  getExtensions,
  getInstalledClientTools,
  getMyCreatedExtensions,
  getMySkills,
  installClientTool,
  installSkill,
  toggleSkill,
  uninstallClientTool,
} from "@/services/api/client-characters";
import type { Skill } from "@/services/skill-catalog";
import { loadCustomToolRegistry } from "@/services/custom-tool-registry";
import { pruneLocalSkills, syncLocalSystemPlugins } from "@/services/local-skills";

export type ExtensionType = "skill" | "tool";

export interface CatalogExtension extends Omit<Skill, "extension_type"> {
  extension_type: ExtensionType;
}

export interface InstalledExtension extends CatalogExtension {
  installed: true;
  enabled: boolean;
  installed_at?: string;
}

export interface InstallSnapshot {
  skills: InstalledSkill[];
  tools: InstalledClientTool[];
  skillStateReady: boolean;
  toolStateReady: boolean;
  errors: string[];
}

export interface ExtensionWorkspace {
  catalog: CatalogExtension[];
  snapshot: InstallSnapshot;
  errors: string[];
}

export interface InstalledExtensionsResult {
  items: InstalledExtension[];
  errors: string[];
  skillStateReady: boolean;
  toolStateReady: boolean;
}

export interface ExtensionInstallState {
  installed: boolean;
  enabled: boolean;
  stateReady: boolean;
}

export interface ExtensionMutationResult {
  installed: boolean;
  enabled: boolean;
  localSaveError?: string;
}

type ApiResponse<T> = {
  status?: number;
  info?: string;
  data?: T;
};

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function ensureOk(response: ApiResponse<unknown>, fallback: string) {
  if (response.status !== 200) {
    throw new Error(response.info || fallback);
  }
}

function normalizeExtension(item: Skill): CatalogExtension {
  return {
    ...item,
    extension_type: item.extension_type === "tool" ? "tool" : "skill",
  };
}

export function extensionKey(
  item: Pick<CatalogExtension, "id" | "extension_type" | "extension_key">,
): string {
  return item.extension_key?.trim() || `${item.extension_type}:${item.id}`;
}

export function installedExtensionKey(
  type: ExtensionType,
  id: number,
): string {
  return `${type}:${id}`;
}

export function getExtensionInstallState(
  item: CatalogExtension,
  snapshot: InstallSnapshot | null,
): ExtensionInstallState {
  if (!snapshot) {
    return { installed: false, enabled: false, stateReady: false };
  }

  if (item.extension_type === "tool") {
    const row = snapshot.tools.find((tool) => tool.tool_id === item.id);
    return {
      installed: Boolean(row),
      enabled: Boolean(row?.is_enabled),
      stateReady: snapshot.toolStateReady,
    };
  }

  const row = snapshot.skills.find((skill) => skill.skill_id === item.id);
  return {
    installed: Boolean(row),
    enabled: Boolean(row?.is_enabled),
    stateReady: snapshot.skillStateReady,
  };
}

export async function loadExtensionCatalog(): Promise<{
  catalog: CatalogExtension[];
  errors: string[];
}> {
  const [publicResult, mineResult] = await Promise.allSettled([
    getExtensions(),
    getMyCreatedExtensions(),
  ]);

  if (publicResult.status === "rejected") {
    throw new Error(
      errorText(publicResult.reason, "扩展目录加载失败，请检查网络后重试"),
    );
  }

  const publicResponse = publicResult.value as ApiResponse<{
    data?: Skill[];
  }>;
  ensureOk(publicResponse, "扩展目录加载失败，请稍后重试");

  const errors: string[] = [];
  const merged = new Map<string, CatalogExtension>();

  for (const item of publicResponse.data?.data ?? []) {
    const normalized = normalizeExtension(item);
    merged.set(extensionKey(normalized), normalized);
  }

  if (mineResult.status === "fulfilled") {
    const mineResponse = mineResult.value as ApiResponse<{ data?: Skill[] }>;
    if (mineResponse.status === 200) {
      for (const item of mineResponse.data?.data ?? []) {
        const normalized = normalizeExtension(item);
        merged.set(extensionKey(normalized), normalized);
      }
    } else {
      errors.push(mineResponse.info || "个人扩展暂时没有加载出来");
    }
  } else {
    errors.push(
      errorText(mineResult.reason, "个人扩展暂时没有加载出来"),
    );
  }

  return {
    catalog: Array.from(merged.values()),
    errors,
  };
}

export async function loadInstallSnapshot(): Promise<InstallSnapshot> {
  const [skillsResult, toolsResult] = await Promise.allSettled([
    getMySkills(),
    getInstalledClientTools(),
  ]);
  const errors: string[] = [];

  let skills: InstalledSkill[] = [];
  let tools: InstalledClientTool[] = [];
  let skillStateReady = false;
  let toolStateReady = false;

  if (skillsResult.status === "fulfilled") {
    const response = skillsResult.value as ApiResponse<{
      data?: InstalledSkill[];
    }>;
    if (response.status === 200) {
      skills = response.data?.data ?? [];
      skillStateReady = true;
      // 后台删掉的技能、停用的插件，本地还留着副本，这里对齐一次
      void pruneLocalSkills(skills.map((item) => item.skill_id));
      void getClientSystemPlugins()
        .then((response) => syncLocalSystemPlugins(response.data?.data ?? []))
        .catch(() => undefined);
    } else {
      errors.push(response.info || "已安装技能状态读取失败");
    }
  } else {
    errors.push(
      errorText(skillsResult.reason, "已安装技能状态读取失败"),
    );
  }

  if (toolsResult.status === "fulfilled") {
    const response = toolsResult.value as ApiResponse<{
      data?: InstalledClientTool[];
    }>;
    if (response.status === 200) {
      tools = response.data?.data ?? [];
      toolStateReady = true;
    } else {
      errors.push(response.info || "已安装工具状态读取失败");
    }
  } else {
    errors.push(
      errorText(toolsResult.reason, "已安装工具状态读取失败"),
    );
  }

  return {
    skills,
    tools,
    skillStateReady,
    toolStateReady,
    errors,
  };
}

export async function loadExtensionWorkspace(): Promise<ExtensionWorkspace> {
  const [catalogResult, snapshotResult] = await Promise.allSettled([
    loadExtensionCatalog(),
    loadInstallSnapshot(),
  ]);

  if (catalogResult.status === "rejected") {
    throw catalogResult.reason;
  }
  if (snapshotResult.status === "rejected") {
    throw snapshotResult.reason;
  }

  return {
    catalog: catalogResult.value.catalog,
    snapshot: snapshotResult.value,
    errors: [...catalogResult.value.errors, ...snapshotResult.value.errors],
  };
}

/**
 * 已安装页同时读取技能和工具。目录暂时不可用时仍展示已安装记录，
 * 避免个人目录接口失败连带隐藏刚装好的扩展。
 */
export async function loadInstalledExtensions(): Promise<InstalledExtensionsResult> {
  const [catalogResult, snapshotResult] = await Promise.allSettled([
    loadExtensionCatalog(),
    loadInstallSnapshot(),
  ]);

  if (snapshotResult.status === "rejected") {
    throw snapshotResult.reason;
  }

  const errors: string[] = [];
  let catalog: CatalogExtension[] = [];

  if (catalogResult.status === "fulfilled") {
    catalog = catalogResult.value.catalog;
    errors.push(...catalogResult.value.errors);
  } else {
    errors.push(
      errorText(catalogResult.reason, "扩展目录详情暂时没有加载出来"),
    );
  }

  const snapshot = snapshotResult.value;
  errors.push(...snapshot.errors);

  return {
    items: buildInstalledExtensions({
      catalog,
      snapshot,
      errors: [],
    }),
    errors: Array.from(new Set(errors)),
    skillStateReady: snapshot.skillStateReady,
    toolStateReady: snapshot.toolStateReady,
  };
}

function fallbackSkill(skill: InstalledSkill): CatalogExtension {
  return normalizeExtension({
    id: skill.skill_id,
    extension_type: "skill",
    name: skill.name,
    display_name: skill.name,
    call_name: skill.name,
    icon: skill.icon || skill.avatar,
    category: skill.category,
    description: skill.description || skill.remark,
    remark: skill.remark,
    owner: skill.owner,
    source: skill.source,
    tags: skill.tags,
    version: skill.version,
    installed_count: skill.installed_count,
    rating: skill.rating,
  });
}

function fallbackTool(id: number): CatalogExtension {
  return {
    id,
    extension_type: "tool",
    name: `工具扩展 #${id}`,
    display_name: `工具扩展 #${id}`,
    description: "该工具已经安装，但目录详情暂时不可用。",
    category: "other",
    source: "installed",
  };
}

export function buildInstalledExtensions(
  workspace: ExtensionWorkspace,
): InstalledExtension[] {
  const catalogByIdentity = new Map(
    workspace.catalog.map((item) => [installedExtensionKey(item.extension_type, item.id), item]),
  );
  const rows: InstalledExtension[] = [];

  for (const skill of workspace.snapshot.skills) {
    const base =
      catalogByIdentity.get(installedExtensionKey("skill", skill.skill_id)) ??
      fallbackSkill(skill);
    rows.push({
      ...base,
      installed: true,
      enabled: skill.is_enabled,
      installed_at: skill.installed_at,
    });
  }

  for (const tool of workspace.snapshot.tools) {
    const base =
      catalogByIdentity.get(installedExtensionKey("tool", tool.tool_id)) ??
      fallbackTool(tool.tool_id);
    rows.push({
      ...base,
      installed: true,
      enabled: tool.is_enabled,
      installed_at: tool.created_at,
    });
  }

  return rows.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    const at = a.installed_at ? Date.parse(a.installed_at) : 0;
    const bt = b.installed_at ? Date.parse(b.installed_at) : 0;
    return bt - at;
  });
}

export async function setExtensionInstalled(
  item: CatalogExtension,
  shouldInstall: boolean,
): Promise<ExtensionMutationResult> {
  if (item.extension_type === "tool") {
    const response = shouldInstall
      ? await installClientTool(item.id)
      : await uninstallClientTool(item.id);
    ensureOk(response, shouldInstall ? "工具安装失败" : "工具卸载失败");
    await loadCustomToolRegistry().catch(() => undefined);
    return { installed: shouldInstall, enabled: shouldInstall };
  }

  const response = shouldInstall
    ? await installSkill(item.id)
    : await toggleSkill(item.id, false);
  ensureOk(response, shouldInstall ? "技能安装失败" : "技能卸载失败");

  return {
    installed: shouldInstall,
    enabled: shouldInstall,
    localSaveError: response.data?.local_save_error,
  };
}

export async function setSkillEnabled(
  skillId: number,
  enabled: boolean,
): Promise<ExtensionMutationResult> {
  const response = await toggleSkill(skillId, enabled);
  ensureOk(response, enabled ? "技能启用失败" : "技能停用失败");
  return {
    installed: true,
    enabled,
    localSaveError: response.data?.local_save_error,
  };
}

export function extensionErrorMessage(error: unknown, fallback: string) {
  return errorText(error, fallback);
}
