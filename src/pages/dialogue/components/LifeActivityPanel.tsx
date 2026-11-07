import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { getLifeActivity } from "@/services/api/client-chat";

interface LifeActivityItem {
  at: string;
  label: string;
  note: string;
}

/**
 * 「她在做什么」页签。
 *
 * 每行是 时间 + 她在做什么，按时间倒序。
 * 会话关掉虚拟生命时，这里显示未开启，而不是空白——空白会让人以为是坏了。
 */
export default function LifeActivityPanel({
  agentId,
  uuid,
  enabled,
}: {
  agentId?: number;
  uuid?: string;
  enabled: boolean;
}) {
  const [items, setItems] = useState<LifeActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!agentId) return;
    setLoading(true);
    setError("");
    try {
      const response = await getLifeActivity({ agent_id: agentId, uuid });
      setItems(response?.data?.items ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [agentId, uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!enabled) {
    return (
      <div className="p-4">
        <div className="rounded-xl border border-(--dlg-border) bg-(--dlg-surface) p-4 text-center">
          <div className="text-[12px] text-(--dlg-text)">虚拟生命未开启</div>
          <div className="mt-1.5 text-[11px] leading-relaxed text-(--dlg-text-muted)">
            开启后她会自己过日子：看书、写东西、整理、研究。
            <br />
            这里会按时间列出她手头在做什么。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-[0.2em] text-(--dlg-text-muted)">
          她在做什么
        </span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="刷新"
          className="grid size-7 place-items-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-(--dlg-border) p-3 text-[11px] text-(--dlg-text-muted)">
          {error}
        </div>
      ) : items.length === 0 && !loading ? (
        <div className="rounded-lg border border-(--dlg-border) p-3 text-[11px] text-(--dlg-text-muted)">
          还没有记录。她每 10 分钟会醒一次，做点自己的事。
        </div>
      ) : (
        <ul className="space-y-1">
          {items.map((item, index) => (
            <li
              key={`${item.at}-${index}`}
              className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[11.5px] transition-colors hover:bg-(--dlg-hover)"
            >
              <span className="w-[52px] shrink-0 tabular-nums text-(--dlg-text-muted)">
                {item.at}
              </span>
              <span className="shrink-0 text-(--dlg-text)">{item.label}</span>
              {item.note && item.note !== item.label ? (
                <span className="min-w-0 flex-1 truncate text-(--dlg-text-muted)">
                  {item.note}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
