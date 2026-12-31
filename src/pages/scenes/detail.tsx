import { useEffect, useState } from "react";
import { ArrowLeft, ImageIcon, MessageCircle, Sparkles } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { LABEL, type SceneItem } from "@/stores/scenesStore";
import { getMyAgents, type MyAgent } from "@/services/api/client-characters";
import { attachUrl } from "@/utils/attach";
import { EmptyState, LoginRequiredState } from "@/components/ui/empty-state";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";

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

const auditLabel = (status?: number) =>
  status === 1 ? "已通过" : status === -1 ? "已拒绝" : "待审核";

const auditTone = (status?: number) =>
  status === 1
    ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
    : status === -1
      ? "bg-red-500/12 text-red-700 dark:text-red-400"
      : "bg-amber-500/12 text-amber-700 dark:text-amber-400";

/* ───────── 创作详情页 ───────── */

export default function SceneDetail() {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [params] = useSearchParams();
  const [item, setItem] = useState<SceneItem | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const id = params.get("id");
  useEffect(() => {
    // 登录守卫兜底：未登录不请求我的创作，登出清掉已展示的详情。
    if (!isLoggedIn) {
      setItem(null);
      return;
    }
    let active = true;
    setLoadFailed(false);
    getMyAgents({ page: 1, pageSize: 200 })
      .then((response) => {
        if (!active) return;
        const rows = (response.data?.data ?? []).map(toSceneItem);
        const found = rows.find((row) => String(row.id) === id) ?? null;
        setItem(found);
        if (!found) setLoadFailed(true);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, isLoggedIn]);

  if (!isLoggedIn) {
    // 保留详情页框架（返回栏）+ 内容区未登录卡片，不整页只剩未登录
    return (
      <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
        <div className="mx-auto w-full max-w-[1120px] px-[clamp(16px,2.4vw,36px)] pt-[clamp(18px,2.6vw,30px)] pb-16">
          <header className="mb-7 flex flex-wrap items-center justify-between gap-4 border-b border-(--color-border) pb-4">
            <button
              type="button"
              onClick={() => navigate("/scenes")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <ArrowLeft className="size-4" />
              返回我的创作
            </button>
            <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
              创作详情
            </h1>
          </header>
          <LoginRequiredState />
        </div>
      </div>
    );
  }

  if (!item) {
    return loadFailed ? (
      <EmptyState
        icon={ImageIcon}
        title="没有找到这件创作"
        description="检查网络后重试，或返回我的创作。"
        actions={[
          { label: "返回我的创作", primary: true, onClick: () => navigate("/scenes") },
        ]}
      />
    ) : (
      <div className="flex min-h-80 items-center justify-center text-[13px] text-(--color-text-secondary)">
        加载中…
      </div>
    );
  }

  const hue = item.name ? (item.name.charCodeAt(0) * 7) % 360 : 200;
  const settings = [
    { label: "身份", value: item.identity },
    { label: "性格", value: item.personality },
    { label: "背景", value: item.storySetting },
    { label: "我的设定", value: item.userSetting },
  ].filter((row) => Boolean(row.value?.trim()));

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto w-full max-w-[1120px] px-[clamp(16px,2.4vw,36px)] pt-[clamp(18px,2.6vw,30px)] pb-16">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4 border-b border-(--color-border) pb-4">
          <button
            type="button"
            onClick={() => navigate("/scenes")}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <ArrowLeft className="size-4" />
            返回我的创作
          </button>
          <span className="text-[12px] tabular-nums text-(--color-text-secondary)">
            #{item.id}
          </span>
        </header>

        <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* 封面卡 */}
          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-muted)">
            {item.image ? (
              <img src={item.image} alt="" className="h-full w-full object-cover" />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center"
                style={{
                  background: `linear-gradient(160deg, color-mix(in srgb, hsl(${hue} 45% 60%) 20%, var(--color-surface-muted)), color-mix(in srgb, hsl(${(hue + 40) % 360} 50% 60%) 12%, var(--color-surface-muted)))`,
                }}
              >
                <ImageIcon className="size-7 text-(--color-text-secondary)" strokeWidth={1.6} />
              </div>
            )}

            <span className="absolute top-3 left-3 rounded-full bg-black/35 px-2.5 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
              {LABEL[item.category]}
            </span>
            {item.auditStatus !== undefined && (
              <span
                className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium backdrop-blur-sm ${auditTone(item.auditStatus)}`}
              >
                {auditLabel(item.auditStatus)}
              </span>
            )}
          </div>

          {/* 信息卡组 */}
          <div className="flex min-w-0 flex-col gap-5">
            <section className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6">
              <h1 className="m-0 text-[clamp(26px,2.6vw,34px)] leading-[1.15] font-semibold tracking-[-0.03em]">
                {item.name}
              </h1>
              <p className="mt-3 max-w-[70ch] text-[13.5px] leading-7 text-(--color-text-secondary)">
                {item.description || "暂无描述"}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate(`/chat/new?agent=${item.id}`)}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-(--color-accent-strong) px-5 text-[13px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
                >
                  <Sparkles className="size-4" />
                  开始对话
                </button>
                <button
                  type="button"
                  onClick={() =>
                    item.category === 3
                      ? navigate(`/extensions/create?id=${item.id}&from=scenes`)
                      : navigate(`/scenes/create?id=${item.id}&type=${item.category === 2 ? "plot" : "role"}`)
                  }
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) px-5 text-[13px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
                >
                  编辑
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6">
              <h2 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">概览</h2>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                <Meta label="分类" value={item.categoryName || LABEL[item.category]} />
                <Meta
                  label="使用次数"
                  value={String(item.useCount)}
                  icon={<MessageCircle className="size-3.5" />}
                />
                <Meta label="审核状态" value={auditLabel(item.auditStatus)} />
              </dl>
            </section>

            {settings.length > 0 && (
              <section className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6">
                <h2 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">设定摘要</h2>
                <dl className="mt-4 space-y-4">
                  {settings.map((row) => (
                    <div key={row.label}>
                      <dt className="text-[11.5px] text-(--color-text-secondary)">{row.label}</dt>
                      <dd className="m-0 mt-1 line-clamp-3 text-[13px] leading-6 text-(--color-text-primary)">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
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
      <dt className="text-[11.5px] text-(--color-text-secondary)">{label}</dt>
      <dd className="m-0 mt-1 flex items-center gap-1.5 text-[13.5px] font-medium text-(--color-text-primary)">
        {icon}
        <span className="tabular-nums">{value}</span>
      </dd>
    </div>
  );
}

