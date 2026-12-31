import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { getLifeActivity } from "@/services/api/client-chat";

interface LifeActivityItem {
  at: string;
  label: string;
  note: string;
}

/** 后端给的 at 是「11-18 14:20」一整串，拆成日期和时间两列显示。 */
function splitAt(at: string): { date: string; time: string } {
  const trimmed = at.trim();
  if (!trimmed) return { date: "", time: "" };
  const [first, second] = trimmed.split(/\s+/);
  if (!second) return { date: "", time: first };
  return { date: first, time: second };
}

/** 日期换成「今天 / 昨天」，跨年或更早的仍显示月-日。 */
function dayLabel(date: string): string {
  if (!/^\d{1,2}-\d{1,2}$/.test(date)) return date;
  const [month, day] = date.split("-").map(Number);
  const now = new Date();
  const isSame = (value: Date) =>
    value.getMonth() + 1 === month && value.getDate() === day;
  if (isSame(now)) return "今天";
  if (isSame(new Date(now.getTime() - 86_400_000))) return "昨天";
  return date;
}

/**
 * 「她在做什么」页签。
 *
 * 每行是 时间 + 她在做什么，按时间倒序，一行一条。
 * 同一日期只在第一条显示日期，后面留空——否则 60 条记录里会有 60 次重复的「11-18」。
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
      <div className="p-5">
        <div className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center">
          <div className="text-[12.5px] font-medium text-(--dlg-text)">虚拟生命未开启</div>
          <div className="mt-1.5 text-[11px] leading-[1.7] text-(--dlg-text-muted)">
            开启后她会自己过日子：逛街、吃饭、赖床、洗澡、看剧、做饭、
            出门旅行、打理房间……
            <br />
            这里会按时间列出她手头在做什么。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="flex items-baseline gap-1.5">
          {items.length > 0 ? (
            <span className="text-[10.5px] tabular-nums text-(--dlg-text-faint)">
              {items.length >= 60 ? "最近 60 条" : `${items.length} 条`}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="刷新"
          className="grid size-7 cursor-pointer place-items-center rounded-full text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error ? (
        <div className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
          {error}
        </div>
      ) : items.length === 0 && !loading ? (
        <div className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
          还没有记录。她每隔几分钟就会醒一次，做点自己的事。
        </div>
      ) : (
        <ul className="-mx-1">
          {items.map((item, index) => {
            const { date, time } = splitAt(item.at);
            const previousDate = index > 0 ? splitAt(items[index - 1].at).date : "";
            const showDate = date !== "" && date !== previousDate;
            return (
              <li
                key={`${item.at}-${index}`}
                className="flex items-start gap-2.5 rounded-lg px-1.5 py-2 text-[12px] leading-[1.6] transition-colors hover:bg-(--dlg-hover)"
              >
                <span className="w-[32px] shrink-0 pt-px text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                  {showDate ? dayLabel(date) : ""}
                </span>
                <span className="w-[32px] shrink-0 pt-px text-[11px] tabular-nums text-(--dlg-text-muted)">
                  {time}
                </span>
                <div className="min-w-0 flex-1 break-words">
                  <span className="mr-1.5 font-medium text-(--dlg-text)">
                    {item.label}
                  </span>
                  {item.note && item.note !== item.label ? (
                    <span className="text-[11.5px] text-(--dlg-text-muted)">
                      {item.note}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
