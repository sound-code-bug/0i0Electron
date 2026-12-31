import { get } from "@/utils/request";

export interface BackendMenuRecord {
  id?: number | string;
  parent_id?: number | string | null;
  key?: string;
  title?: string;
  label?: string;
  name?: string;
  path?: string;
  route?: string;
  url?: string;
  icon?: string;
  sort?: number;
  hidden?: boolean | number;
  status?: boolean | number;
  children?: BackendMenuRecord[];
  child?: BackendMenuRecord[];
}

export interface ClientMenuItem {
  id: string;
  label: string;
  path: string;
  icon?: string;
  children?: ClientMenuItem[];
}

export interface ClientMenuResponse {
  status: number;
  info: string;
  data: BackendMenuRecord[];
}

function isVisible(menu: BackendMenuRecord): boolean {
  if (menu.hidden === true || menu.hidden === 2) return false;
  if (menu.status === false || menu.status === 0 || menu.status === 2) {
    return false;
  }
  return true;
}

function normalizePath(menu: BackendMenuRecord): string {
  const raw = menu.path ?? menu.route ?? menu.url ?? "";
  if (!raw) return "";
  return raw.startsWith("/") ? raw : `/${raw}`;
}

function normalizeRecord(menu: BackendMenuRecord): ClientMenuItem | null {
  const label = (menu.title ?? menu.label ?? menu.name ?? "").trim();
  const path = normalizePath(menu);
  if (!label || !isVisible(menu)) return null;

  const sourceChildren = menu.children ?? menu.child;
  const children = Array.isArray(sourceChildren)
    ? sourceChildren
        .map(normalizeRecord)
        .filter((item): item is ClientMenuItem => Boolean(item))
    : undefined;

  if (!path && !children?.length) return null;

  return {
    id: String(menu.id ?? menu.key ?? (path || label)),
    label,
    path,
    icon: menu.icon,
    ...(children?.length ? { children } : {}),
  };
}

export function normalizeMenus(records: BackendMenuRecord[]): ClientMenuItem[] {
  const hasNestedChildren = records.some((item) => {
    const children = item.children ?? item.child;
    return Array.isArray(children) && children.length > 0;
  });
  if (hasNestedChildren) {
    return records
      .map(normalizeRecord)
      .filter((item): item is ClientMenuItem => Boolean(item));
  }

  const normalized = records
    .map((item) => ({ record: item, item: normalizeRecord(item) }))
    .filter(
      (entry): entry is { record: BackendMenuRecord; item: ClientMenuItem } =>
        Boolean(entry.item),
    );
  const ids = new Set(normalized.map(({ item }) => item.id));
  const roots: ClientMenuItem[] = [];

  for (const { record, item } of normalized) {
    const parentId = record.parent_id == null ? "" : String(record.parent_id);
    if (parentId && parentId !== "0" && ids.has(parentId)) {
      const parent = normalized.find(
        (entry) => entry.item.id === parentId,
      )?.item;
      if (parent) {
        parent.children = [...(parent.children ?? []), item];
        continue;
      }
    }
    roots.push(item);
  }

  return roots.sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
}

export async function getClientMenus(): Promise<ClientMenuItem[]> {
  // 公开接口：未登录也要能加载菜单，skipAuth 避免游客 401 / 登录失效锁存短路
  const response = await get<ClientMenuResponse>("/client/menus", undefined, {
    repeatable: true,
    skipAuth: true,
    skipErrorToast: true,
    unwrapResponse: false,
  });

  const records = response?.data ?? [];
  return Array.isArray(records) && records.length > 0
    ? normalizeMenus(records)
    : [];
}
