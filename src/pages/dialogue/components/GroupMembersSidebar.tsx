import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { attachUrl } from "@/utils/attach";
import ModelPickerButton from "./ModelPickerButton";
import {
  getGroupMemberStates,
  type GroupMemberState,
  type GroupMemberStatesPayload,
} from "@/services/api/client-groups";

interface GroupMembersSidebarProps {
  visible: boolean;
  /** 群聊 uuid；只有群聊场景才传 */
  groupUuid?: string;
  onClose: () => void;
}

/** 状态刷新间隔：面板打开期间低频轮询，够新又不浪费请求 */
const REFRESH_MS = 30_000;

const WILLINGNESS_TEXT: Record<string, string> = {
  high: "很想说话",
  medium: "看情况接话",
  low: "不太想开口",
};

const AVAILABILITY_TEXT: Record<string, string> = {
  awake: "醒着",
  busy: "忙",
  asleep: "睡着",
  sleeping: "睡着",
  away: "不在",
};

function relativeTime(ts?: number | null): string {
  if (!ts || !Number.isFinite(ts)) return "还没说过话";
  const diff = Date.now() - ts;
  if (diff < 0) return "刚刚";
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return `${Math.floor(diff / 604_800_000)} 周前`;
}

function availabilityText(value: string): string {
  const key = (value || "").toLowerCase();
  return AVAILABILITY_TEXT[key] ?? (value || "醒着");
}

/** 心情色点：按情绪效价从冷到暖 */
function moodDot(valence: number): string {
  if (valence >= 0.35) return "bg-emerald-400";
  if (valence >= 0.05) return "bg-teal-400";
  if (valence > -0.25) return "bg-sky-400";
  if (valence > -0.55) return "bg-amber-400";
  return "bg-rose-400";
}

function MetricBar({
  value,
  max = 100,
  tone = "bg-(--dlg-accent)",
}: {
  value: number;
  max?: number;
  tone?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-(--dlg-hover)">
      <div
        className={cn("h-full rounded-full transition-all duration-500", tone)}
        // 早期增量只有零点几，按比例画出来等于看不见，非零给最小可见宽度。
        style={{ width: `${pct > 0 ? Math.max(3, pct) : 0}%` }}
      />
    </div>
  );
}

/** 关系数值早期增量只有零点几，取整后永远显示 0，低于 10 时保留一位小数。 */
function formatMetric(value: unknown): string {
  const n = Number(value) || 0;
  return n > 0 && n < 10 ? n.toFixed(1) : String(Math.round(n));
}

function MemberStateCard({
  member,
  groupUuid,
}: {
  member: GroupMemberState;
  /** 群 uuid：给这个成员配模型时用 */
  groupUuid?: string;
}) {
  const relationship = member.relationship ?? { stage: "", familiarity: 0, trust: 0 };
  const willingness = member.speak_willingness ?? { score: 0, level: "medium", reason: "" };
  const avatar = member.icon ? attachUrl(member.icon) : "";
  const asleep = (member.availability || "").toLowerCase().includes("sleep");

  return (
    <div
      className={cn(
        "rounded-2xl border border-(--dlg-border) bg-(--dlg-surface) p-3 transition-colors",
        asleep && "opacity-70",
      )}
    >
      {/* 身份行 */}
      <div className="flex items-start gap-2.5">
        <div className="relative shrink-0">
          {avatar ? (
            <img
              src={avatar}
              alt={member.name}
              className="h-9 w-9 rounded-full object-cover ring-1 ring-(--dlg-border)"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-(--dlg-hover) text-xs text-(--dlg-text-muted)">
              {(member.name || "?").slice(0, 1)}
            </div>
          )}
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-(--dlg-surface)",
              moodDot(member.valence),
            )}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-(--dlg-text)">{member.name}</span>
            {member.is_last_speaker ? (
              <span className="shrink-0 rounded-full bg-(--dlg-accent)/12 px-1.5 py-0.5 text-[9px] text-(--dlg-accent)">
                最近发言
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-(--dlg-text-muted)">
            <span>{member.mood || "平静"}</span>
            <span className="opacity-40">·</span>
            <span>{availabilityText(member.availability)}</span>
            {relationship.stage ? (
              <>
                <span className="opacity-40">·</span>
                <span className="truncate">{relationship.stage}</span>
              </>
            ) : null}
          </div>
          {/* 逐个成员配模型：群里 A 换成自己的模型，B 不受影响 */}
          {groupUuid ? (
            <div className="mt-1">
              <ModelPickerButton
                conversationKey={groupUuid}
                agentId={Number(member.agent_id)}
                compact
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* 情绪层次 */}
      {(member.emotion_layers ?? []).length > 0 ? (
        <div className="mt-2.5 space-y-1">
          {(member.emotion_layers ?? []).map((layer) => (
            <div key={`${member.agent_id}-${layer.kind}`} className="flex items-center gap-2">
              <span className="w-7 shrink-0 text-[9.5px] text-(--dlg-text-muted)/80">{layer.role}</span>
              <span className="w-12 shrink-0 text-[10.5px] text-(--dlg-text)">{layer.label}</span>
              <div className="min-w-0 flex-1">
                <MetricBar value={layer.intensity * 100} tone="bg-(--dlg-accent)/70" />
              </div>
              <span className="w-6 shrink-0 text-right text-[9.5px] text-(--dlg-text-muted)">
                {Math.round(Math.max(0, Math.min(1, layer.intensity)) * 100)}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {/* 正在做的事 */}
      <div className="mt-2.5 rounded-xl bg-(--dlg-hover)/60 px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11px] text-(--dlg-text)">
            {member.activity?.label ? member.activity.label : "待着"}
            {member.activity?.note ? (
              <span className="text-(--dlg-text-muted)"> · {member.activity.note}</span>
            ) : null}
          </span>
          {member.activity?.at ? (
            <span className="shrink-0 text-[9.5px] text-(--dlg-text-muted)">{member.activity.at}</span>
          ) : null}
        </div>
      </div>

      {/* 关系 */}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
        <div>
          <div className="flex items-center justify-between text-[9.5px] text-(--dlg-text-muted)">
            <span>熟悉度</span>
            <span>{formatMetric(relationship.familiarity)}</span>
          </div>
          <MetricBar value={relationship.familiarity ?? 0} tone="bg-sky-400/70" />
        </div>
        <div>
          <div className="flex items-center justify-between text-[9.5px] text-(--dlg-text-muted)">
            <span>信任度</span>
            <span>{formatMetric(relationship.trust)}</span>
          </div>
          <MetricBar value={relationship.trust ?? 0} tone="bg-emerald-400/70" />
        </div>
        {typeof relationship.affection === "number" ? (
          <div>
            <div className="flex items-center justify-between text-[9.5px] text-(--dlg-text-muted)">
              <span>好感</span>
              <span>{formatMetric(relationship.affection)}</span>
            </div>
            <MetricBar value={relationship.affection} tone="bg-rose-400/70" />
          </div>
        ) : null}
        {typeof relationship.conflict === "number" ? (
          <div>
            <div className="flex items-center justify-between text-[9.5px] text-(--dlg-text-muted)">
              <span>别扭</span>
              <span>{formatMetric(relationship.conflict)}</span>
            </div>
            <MetricBar value={relationship.conflict} tone="bg-amber-400/70" />
          </div>
        ) : null}
      </div>

      {/* 最近发言 + 发言意愿 */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-(--dlg-text-muted)">
        <span>上次说话 {relativeTime(member.last_spoke_ts)}</span>
        <span className={cn("shrink-0", willingness.level === "low" && "opacity-70")}>
          {WILLINGNESS_TEXT[willingness.level] ?? ""}
          {willingness.reason ? ` · ${willingness.reason}` : ""}
        </span>
      </div>
      <div className="mt-1">
        <MetricBar
          value={willingness.score * 100}
          tone={
            willingness.level === "high"
              ? "bg-emerald-400/70"
              : willingness.level === "low"
                ? "bg-slate-400/60"
                : "bg-amber-400/70"
          }
        />
      </div>
    </div>
  );
}

/**
 * 群聊专用右侧面板：逐成员展示心情 / 情绪层次 / 正在做的事 / 与用户关系 / 最近发言 / 发言意愿。
 *
 * 与单聊的 CharacterIdentitySidebar 刻意分离：单聊侧栏是"当前角色身份 + 关系记忆"，
 * 群聊需要的是"所有成员各自此刻的状态"，两者语义不同，不复用同一个组件。
 */
export default function GroupMembersSidebar({ visible, groupUuid, onClose }: GroupMembersSidebarProps) {
  const [payload, setPayload] = useState<GroupMemberStatesPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!groupUuid) return;
    try {
      const resp = await getGroupMemberStates(groupUuid);
      if (resp && resp.status === 200 && resp.data) {
        setPayload(resp.data);
        setError("");
      } else {
        setError(resp?.info || "读取成员状态失败");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取成员状态失败");
    }
  }, [groupUuid]);

  useEffect(() => {
    if (!visible || !groupUuid) return;
    let alive = true;
    setLoading(true);
    void load().finally(() => {
      if (alive) setLoading(false);
    });
    const timer = window.setInterval(() => {
      void load();
    }, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [visible, groupUuid, load]);

  const members = payload?.members ?? [];

  return (
    <aside
      aria-label="群成员状态"
      aria-hidden={!visible}
      className={cn(
        "dialogue-panel absolute right-0 top-0 z-40 flex h-full w-(--dlg-right-w) flex-col overflow-hidden border-l border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
        visible ? "pointer-events-auto translate-x-0 opacity-100" : "pointer-events-none translate-x-full opacity-0",
      )}
    >
      <header className="flex items-center justify-between border-b border-(--dlg-border) px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[12px] text-(--dlg-text)">
          <Users className="h-3.5 w-3.5 text-(--dlg-text-muted)" />
          <span>群成员状态</span>
          <span className="text-[10px] text-(--dlg-text-muted)">{members.length ? `${members.length} 人` : ""}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void load()}
            title="刷新"
            className="rounded-lg p-1 text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭"
            className="rounded-lg p-1 text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            <span className="text-[13px] leading-none">×</span>
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2.5">
        {error ? (
          <p className="rounded-xl bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-400">{error}</p>
        ) : null}

        {!error && members.length === 0 ? (
          <p className="px-1 py-6 text-center text-[11px] text-(--dlg-text-muted)">
            {loading ? "正在读取成员状态…" : "这个群里还没有成员"}
          </p>
        ) : null}

        {members.map((member) => (
          <MemberStateCard key={member.agent_id} member={member} groupUuid={groupUuid} />
        ))}
      </div>

      {payload?.updated_at ? (
        <footer className="border-t border-(--dlg-border) px-3 py-1.5 text-[9.5px] text-(--dlg-text-muted)">
          更新于 {payload.updated_at.slice(11, 16)}
        </footer>
      ) : null}
    </aside>
  );
}
