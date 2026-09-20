import { useEffect, useState } from "react";
import { ArrowLeft, ImageIcon, MessageCircle } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { LABEL, type SceneItem } from "@/stores/scenesStore";
import { getMyAgents, type MyAgent } from "@/services/api/client-characters";
import { attachUrl } from "@/utils/attach";

function toSceneItem(agent: MyAgent): SceneItem {
  return {
    id: agent.id,
    name: agent.name,
    categoryName: agent.category_name ?? "",
    description: agent.description ?? "",
    avatar: agent.avatar ? attachUrl(agent.avatar) : undefined,
    cover: agent.cover ? attachUrl(agent.cover) : undefined,
    image:
      agent.cover || agent.avatar
        ? attachUrl(agent.cover || agent.avatar || "")
        : undefined,
    category: agent.category === 2 ? 2 : agent.category === 3 ? 3 : 1,
    useCount: 0,
    auditStatus: agent.audit_status,
    identity: agent.identity,
    personality: agent.personality,
    storySetting: agent.story_setting,
    userSetting: agent.user_setting,
    tags: agent.category_name ? [agent.category_name] : [],
    prompt: agent.system_prompt,
  };
}

/* ───────── 创作详情页 ───────── */

export default function SceneDetail() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [item, setItem] = useState<SceneItem | null>(null);

  const id = params.get("id");
  useEffect(() => {
    void getMyAgents({ page: 1, pageSize: 200 }).then((response) => {
      const rows = (response.data?.data ?? []).map(toSceneItem);
      setItem(rows.find((row) => String(row.id) === id) ?? rows[0] ?? null);
    });
  }, [id]);

  if (!item) {
    return (
      <div className="flex min-h-80 items-center justify-center text-sm text-(--color-text-secondary)">
        加载中…
      </div>
    );
  }

  const hue = item.name ? (item.name.charCodeAt(0) * 7) % 360 : 200;

  return (
    <div className="min-h-screen bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto max-w-6xl px-8 py-10">
        {/* ───── 顶部 ───── */}
        <header className="mb-8 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => navigate("/scenes")}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-(--color-surface-muted) px-3.5 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <ArrowLeft className="size-3.5" />
            返回
          </button>

          <span className="text-[11.5px] tabular-nums text-(--color-text-secondary)">
            #{item.id}
          </span>
        </header>

        <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
          {/* ───── 封面 ───── */}
          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-(--color-surface-muted)">
            {item.image ? (
              <img
                src={item.image}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center"
                style={{
                  /* 与主题底色混合，明暗模式下自动保持低饱和色块 */
                  background: `linear-gradient(160deg, color-mix(in srgb, hsl(${hue} 45% 60%) 20%, var(--color-surface-muted)), color-mix(in srgb, hsl(${(hue + 40) % 360} 50% 60%) 12%, var(--color-surface-muted)))`,
                }}
              >
                <ImageIcon className="size-6 text-(--color-text-secondary)" />
              </div>
            )}

            <span className="absolute left-2.5 top-2.5 rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90">
              {LABEL[item.category]}
            </span>

            {item.auditStatus !== undefined && (
              <span
                className={`absolute right-2.5 top-2.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-white ${
                  item.auditStatus === 1
                    ? "bg-emerald-500/85"
                    : item.auditStatus === -1
                      ? "bg-red-500/85"
                      : "bg-amber-500/85"
                }`}
              >
                {item.auditStatus === 1
                  ? "已通过"
                  : item.auditStatus === -1
                    ? "已拒绝"
                    : "待审核"}
              </span>
            )}
          </div>

          {/* ───── 信息 ───── */}
          <section className="min-w-0">
            <span className="inline-flex h-6 items-center rounded-md bg-(--color-surface-muted) px-2.5 text-[11.5px] text-(--color-text-secondary)">
              {LABEL[item.category]}
            </span>

            <h1 className="mt-4 text-[26px] font-semibold tracking-tight text-(--color-text-primary)">
              {item.name}
            </h1>

            <p className="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-(--color-text-secondary)">
              {item.description || "暂无描述"}
            </p>

            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-(--color-border) pt-6 sm:grid-cols-3">
              <Meta
                label="分类"
                value={item.categoryName || LABEL[item.category]}
              />
              <Meta
                label="使用次数"
                value={String(item.useCount)}
                icon={<MessageCircle className="size-3" />}
              />
              <Meta
                label="审核状态"
                value={
                  item.auditStatus === 1
                    ? "已通过"
                    : item.auditStatus === -1
                      ? "已拒绝"
                      : "待审核"
                }
              />
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ───────── 元信息 ───────── */

function Meta({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-[11px] text-(--color-text-secondary)">{label}</dt>
      <dd className="mt-1 flex items-center gap-1 text-[13px] text-(--color-text-primary)">
        {icon}
        <span className="tabular-nums">{value}</span>
      </dd>
    </div>
  );
}
