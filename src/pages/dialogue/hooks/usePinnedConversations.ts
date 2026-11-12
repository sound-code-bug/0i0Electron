import { useCallback, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "dialogue:pinned-conversations";

function loadPinned(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function persist(ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // 隐私模式等情况下写不进去，置顶只在本次会话生效
  }
}

/**
 * 置顶排序：置顶会话按置顶先后排在最前，其余保持服务端顺序。
 * 单独导出成纯函数，列表刷新/搜索后都能复用同一套顺序。
 */
export function sortConversationsByPin<T extends { id: string }>(
  list: T[],
  pinnedIds: string[],
): T[] {
  if (pinnedIds.length === 0) return list;
  const order = new Map(pinnedIds.map((id, index) => [id, index]));
  const pinned = list
    .filter((item) => order.has(item.id))
    .sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
  const rest = list.filter((item) => !order.has(item.id));
  return [...pinned, ...rest];
}

/**
 * 会话置顶：只影响本机展示顺序，不改后端数据。
 * 置顶 id 保存在 localStorage，按置顶先后倒序（最近置顶的排最前）。
 */
export function usePinnedConversations() {
  const [pinnedIds, setPinnedIds] = useState<string[]>(loadPinned);

  // 多个窗口之间保持同步
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setPinnedIds(loadPinned());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = useCallback((id: string) => {
    setPinnedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [id, ...prev];
      persist(next);
      return next;
    });
  }, []);

  /** 会话被删除后顺带清掉置顶记录 */
  const remove = useCallback((id: string) => {
    setPinnedIds((prev) => {
      if (!prev.includes(id)) return prev;
      const next = prev.filter((item) => item !== id);
      persist(next);
      return next;
    });
  }, []);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  return { pinnedIds, pinnedSet, toggle, remove };
}
