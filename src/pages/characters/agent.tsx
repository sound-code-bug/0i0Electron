import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { animate } from "animejs";
import { Heart, Mars, SearchX, Transgender, Venus } from "lucide-react";
import { Cover, IMAGE_URL } from "./agents";
import { getAgents } from "@/services/api/client-characters";
import { CardGridSkeleton, Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";

const BRAND = "var(--color-accent)";
const PAGE_SIZE = 16;

interface AgentCard {
  id: number
  name: string
  title?: string
  image?: string
  category?: string
  tags?: string[]
  hot?: number
  description?: string
  gender?: string
}

interface CategoryStat {
  name: string
  count: number
}

/** 性别配色：男蓝、女粉、其他中性紫 */
function genderColorOf(gender?: string): string {
  if (gender === "male" || gender === "男") return "text-sky-400";
  if (gender === "female" || gender === "女") return "text-pink-400";
  if (gender === "other" || gender === "其他") return "text-violet-400";
  return "text-white/90";
}

/** 性别小图标：男 ♂ / 女 ♀ / 其他 */
function GenderIcon({ gender, className }: { gender?: string; className?: string }) {
  if (gender === "male" || gender === "男") return <Mars className={className} />;
  if (gender === "female" || gender === "女") return <Venus className={className} />;
  if (gender === "other" || gender === "其他") return <Transgender className={className} />;
  return null;
}

export function AgentsView({
  agents = [],
  stats = { roleplay: 0, categories: [] },
  onOpen,
  favoriteIds = new Set<number>(),
  onToggleFavorite,
  total = 0,
  hasMore: parentHasMore = false,
  loadingMore: parentLoadingMore = false,
  loading: parentLoading = false,
  onLoadMore,
  header,
  search = "",
  /** 接口 category：1=角色，2=剧情。切 tab 时由父级传入，共用同一套布局 */
  categoryId = 1,
}: {
  agents?: AgentCard[]
  stats?: { roleplay?: number; categories?: CategoryStat[] }
  onOpen?: (id: number) => void
  favoriteIds?: Set<number>
  onToggleFavorite?: (id: number) => void
  total?: number
  hasMore?: boolean
  loadingMore?: boolean
  /** 首屏/搜索加载中：列表为空时显示骨架，不闪空状态 */
  loading?: boolean
  onLoadMore?: () => void
  header?: ReactNode
  search?: string
  categoryId?: number
}) {
  const isStory = categoryId === 2;
  const [category, setCategory] = useState("全部");
  /** 当前展示列表：初始为父级全量数据，点击分类 tag 时由后端筛选结果替换 */
  const [displayAgents, setDisplayAgents] = useState<AgentCard[]>(agents);
  /** 分类筛选请求中标记（保留旧列表避免闪烁，布局不变） */
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(parentHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // 切 tab 时父级换了 categoryId，分类状态回到「全部」，避免沿用上一个 tab 的分类
  useEffect(() => {
    setCategory("全部");
    setDisplayAgents(agents);
    setPage(1);
    setHasMore(parentHasMore);
  }, [categoryId]);

  // 父级数据更新时同步展示列表；已按分类筛选时保留筛选结果，避免被全量数据覆盖
  useEffect(() => {
    if (category === "全部") setDisplayAgents(agents);
  }, [agents, category]);

  useEffect(() => {
    if (category === "全部") {
      setPage(1);
      setHasMore(parentHasMore);
    }
  }, [category, parentHasMore]);

  /** 文本分类计数：来自后端 stats.categories，按 name 匹配 */
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    stats.categories?.forEach((item) => {
      map[item.name] = item.count;
    });
    return map;
  }, [stats.categories]);

  const categories = useMemo(
    () => ["全部", ...(stats.categories ?? []).map((item) => item.name)],
    [stats.categories],
  );

  /** 分类总览：保持前端聚合形态，仅调整数据源为后端 categories */
  const categoryStatsList = useMemo(() => {
    const total = (stats.roleplay ?? agents.length) || 1;
    return (stats.categories ?? [])
      .map((item) => ({
        name: item.name,
        count: item.count,
        pct: Math.round((item.count / total) * 100),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);
  }, [stats.categories, stats.roleplay, agents.length]);

  /**
   * 侧边栏只列主要分类：数量为 1 的长尾标签先收起来，否则标签一多
   * 左栏会比右侧卡片高出好几屏，滚到底全是空白。
   */
  const [showAllCategories, setShowAllCategories] = useState(false);
  const listedCategories = useMemo(() => {
    if (showAllCategories) return categories;
    const main = categories.filter(
      (item, index) => index === 0 || (counts[item] ?? 0) >= 2,
    );
    return main.length > 1 ? main : categories.slice(0, 12);
  }, [categories, counts, showAllCategories]);
  const hiddenCategoryCount = categories.length - listedCategories.length;

  /**
   * 分类筛选参数：一律用 group（左侧目录是后端按大类聚合的）。
   *
   * 左侧目录来自 /client/agents/categories，后端按 group_name 大类聚合，
   * 传 group 时后端按大类过滤。之前角色走 tag（后端拿它比
   * tags 细标签），点任何分类都查不到人，页面显示「没找到符合条件的角色」。
   */
  const groupField = "group";

  /** 点击分类：全部恢复父级全量，其余调用后端筛选重新拉取 */
  const handleCategoryChange = (item: string) => {
    setCategory(item);
    if (item === "全部") {
      setDisplayAgents(agents);
      return;
    }
    setLoading(true);
    getAgents({ category: categoryId, [groupField]: item, page: 1, pageSize: PAGE_SIZE })
      .then((res) => {
        const rows = (res?.data?.data ?? []) as AgentCard[];
        setDisplayAgents(rows);
        setPage(1);
        const totalCount = res?.data?.total ?? rows.length;
        setHasMore(PAGE_SIZE < totalCount);
      })
      .catch(() => {
        setDisplayAgents([]);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const loadMore = () => {
    if (!hasMore || loading || loadingMore || parentLoadingMore) return;

    if (category === "全部") {
      onLoadMore?.();
      return;
    }

    const nextPage = page + 1;
    setLoadingMore(true);
    getAgents({
      category: categoryId,
      [groupField]: category,
      page: nextPage,
      pageSize: PAGE_SIZE,
    })
      .then((response) => {
        const rows = (response.data?.data ?? []) as AgentCard[];
        setDisplayAgents((current) => {
          const known = new Set(current.map((agent) => agent.id));
          return [...current, ...rows.filter((agent) => !known.has(agent.id))];
        });
        setPage(nextPage);
        const totalCount = response.data?.total ?? displayAgents.length + rows.length;
        setHasMore(nextPage * PAGE_SIZE < totalCount);
      })
      .catch(() => {
        setHasMore(false);
      })
      .finally(() => setLoadingMore(false));
  };

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  });

  const ranked = [...displayAgents].sort(
    (a, b) => (b.hot ?? b.id) - (a.hot ?? a.id),
  );

  const filtered = displayAgents.filter((agent) => {
    const keyword = search.trim().toLowerCase();

    const matchSearch =
      !keyword ||
      agent.name?.toLowerCase().includes(keyword) ||
      agent.title?.toLowerCase().includes(keyword) ||
      agent.description?.toLowerCase().includes(keyword);

    return matchSearch;
  });

  /** 首屏或分类/搜索加载且还没有内容：骨架占位，空状态等数据回来再说 */
  const showSkeleton = (parentLoading || loading) && filtered.length === 0;

  const heroAgent = filtered[0] ?? displayAgents[0];
  /** 精选旁边两张：跳过主格那一位，取后面两位 */
  const featuredAgents = filtered.filter((item) => item.id !== heroAgent?.id).slice(0, 2);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-6">
      {/* 左侧：分类目录
          独立于右侧内容滚动：整页往下翻时这一列吸在滚动容器顶部，
          分类多到放不下时在自己容器里滚，不会把右栏一起顶走。
          高度留出顶部菜单栏与页面上下内边距，避免底部贴在视口外。 */}
      <aside className="hidden lg:sticky lg:top-4 lg:block lg:self-start">
        <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain pr-1">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] text-(--color-accent-text)">
            0i0 · {isStory ? "Narrative" : "Characters"}
          </p>
          {parentLoading && categories.length <= 1 ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="加载中">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-8 rounded-lg" />
              ))}
            </div>
          ) : (
          <nav className="flex flex-col gap-0.5" aria-label={isStory ? "剧情分类" : "角色分类"}>
            {listedCategories.map((item) => {
              const active = category === item;
              const count = counts?.[item];
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleCategoryChange(item)}
                  aria-current={active ? "true" : undefined}
                  className={`flex h-7 shrink-0 items-center justify-between rounded-md px-2 text-[12.5px] transition-colors ${active
                    ? "bg-(--color-accent)/15 font-semibold text-(--color-accent-text) shadow-[inset_2px_0_0_var(--color-accent)]"
                    : "text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
                    }`}
                >
                  <span className="truncate">{item}</span>
                  <span
                    className={`ml-2 shrink-0 text-[11px] tabular-nums ${active
                      ? "text-(--color-accent-text)"
                      : "text-(--color-text-secondary)/70"
                      }`}
                  >
                    {typeof count === "number" ? count : ""}
                  </span>
                </button>
              );
            })}

            {hiddenCategoryCount > 0 && !showAllCategories && (
              <button
                type="button"
                onClick={() => setShowAllCategories(true)}
                className="mt-1 flex h-8 shrink-0 items-center rounded-lg px-2.5 text-[12px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
              >
                显示全部 {categories.length} 个分类
              </button>
            )}
            {showAllCategories && (
              <button
                type="button"
                onClick={() => setShowAllCategories(false)}
                className="mt-1 flex h-8 shrink-0 items-center rounded-lg px-2.5 text-[12px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
              >
                收起
              </button>
            )}
          </nav>
          )}
        </div>
      </aside>

      <div className="min-w-0 space-y-6">
        {header}
        {/* 窄宽时分类收成一行横排 */}
        <div className="-mt-1 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden">
          {categories.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => handleCategoryChange(item)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${active
                  ? "border-(--color-accent) bg-(--color-accent) text-(--color-accent-fg)"
                  : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
                  }`}
              >
                {item}
              </button>
            );
          })}
        </div>

        {/* 精选：主格 + 右侧两张，右侧总高度与主格对齐 */}
        {showSkeleton ? (
          <section
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2.2fr_minmax(0,1fr)]"
            aria-busy="true"
            aria-label="加载中"
          >
            <Skeleton className="min-h-[320px] rounded-[28px] sm:col-span-2 lg:col-span-1" />
            <div className="flex min-w-0 flex-col gap-3 sm:col-span-2 sm:grid sm:grid-cols-2 lg:col-span-1 lg:flex lg:flex-col">
              <Skeleton className="min-h-[168px] flex-1 rounded-2xl" />
              <Skeleton className="min-h-[168px] flex-1 rounded-2xl" />
            </div>
          </section>
        ) : heroAgent && (
          <section
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2.2fr_minmax(0,1fr)]"
            data-anim
          >
            <div className="h-full min-w-0 sm:col-span-2 lg:col-span-1">
              <HeroAgent
                agent={heroAgent}
                total={filtered.length}
                onOpen={onOpen}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-3 sm:col-span-2 sm:grid sm:grid-cols-2 lg:col-span-1 lg:flex lg:flex-col">
              {featuredAgents.map((agent) => (
                <div key={agent.id} className="h-full min-h-0 lg:flex-1">
                  <FeaturedAgentTile agent={agent} onOpen={onOpen} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 全部剧情 / 全部角色 */}
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 className="text-[14px] font-bold tracking-tight text-(--color-text-primary)">
              {isStory ? "全部剧情" : "全部角色"}
            </h3>
            <span className="text-[11px] tabular-nums text-(--color-text-secondary)">
              {showSkeleton
                ? "加载中…"
                : `共 ${category === "全部" ? agents.length : filtered.length} ${isStory ? "篇" : "位"}`}
            </span>
          </div>

          {showSkeleton ? (
            <CardGridSkeleton count={12} lines={false} />
          ) : (
            <AllAgentsGrid
              agents={filtered}
              onOpen={onOpen}
              favoriteIds={favoriteIds}
              onToggleFavorite={onToggleFavorite}
            />
          )}
          <div ref={loadMoreRef} className="h-1" aria-hidden="true" />
          {(loadingMore || parentLoadingMore) && (
            <div className="py-5 text-center text-[11px] text-(--color-text-secondary)">
              加载更多{isStory ? "剧情" : "角色"}…
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ============================================================
 * Hero —— 左图右文紧凑卡
 * ============================================================ */
function HeroAgent({ agent, total, onOpen }) {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const imageRef = useRef(null);

  useEffect(() => {
    const el = imageRef.current;
    if (!el) return;

    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 100;
      const y = ((e.clientY - r.top) / r.height) * 100;
      el.style.setProperty("--mx", `${x}%`);
      el.style.setProperty("--my", `${y}%`);
    };

    el.addEventListener("mousemove", onMove);
    return () => el.removeEventListener("mousemove", onMove);
  }, []);

  if (!agent) return null;

  return (
    <article
      className="
        group/hero relative h-full overflow-hidden
        rounded-[28px] border border-white/10 ring-1 ring-white/5
        bg-(--color-surface-raised)
        shadow-[var(--shadow-panel)]
      "
    >
      <div className="grid h-full grid-cols-1 sm:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* ---------- 图 ---------- */}
        <div
          ref={imageRef}
          className="
            relative aspect-[16/10] overflow-hidden
            border-b border-(--color-border)
            bg-(--color-surface-muted)
            transition-colors duration-500
            hover:border-(--color-accent)/50
            sm:aspect-auto sm:h-full sm:min-h-[320px]
            sm:border-b-0 sm:border-r
          "
          style={{ "--mx": "50%", "--my": "50%" }}
        >
          <Cover src={agent.image} seed={String(agent.id)} name={agent.name} />

          {/* 鼠标光晕 */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at var(--mx) var(--my), rgba(255,255,255,.16) 0%, transparent 45%)",
            }}
          />

          {/* 底部渐深，保证图内白字可读 */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
            style={{
              background:
                "linear-gradient(to top, rgba(0,0,0,.72) 0%, transparent 100%)",
            }}
          />

          {/* 推荐徽章 */}
          <span
            className="
              absolute left-3 top-3
              inline-flex items-center gap-1.5
              rounded-full border border-white/15
              bg-black/40 px-2.5 py-1
              text-[9px] font-semibold uppercase tracking-[0.18em]
              text-white backdrop-blur-md
            "
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: BRAND, boxShadow: `0 0 8px ${BRAND}` }}
            />
            今日推荐
          </span>

          {/* 图内底部：编号 + 热度 */}
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3.5 pb-3">
            <span className="font-mono text-[10px] tracking-[0.24em] text-white/70">
              {String(1).padStart(3, "0")} / {String(total).padStart(3, "0")}
            </span>
            <span
              className="
                rounded-full border border-white/15
                bg-black/40 px-2 py-0.5
                text-[9.5px] font-semibold tabular-nums
                text-white/85 backdrop-blur-md
              "
            >
              {agent.hot ?? 9999} 🔥
            </span>
          </div>
        </div>

        {/* ---------- 文 ---------- */}
        <div className="flex min-w-0 flex-col justify-center gap-3.5 p-5 lg:p-7">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-(--color-text-secondary)">
              {agent.title}
            </span>
          </div>

          <h2 className="text-[30px] font-black leading-[1.05] tracking-[-0.03em] text-(--color-text-primary) sm:text-[36px] lg:text-[42px]">
            {agent.name}
          </h2>

          <p className="line-clamp-3 max-w-xl text-[13.5px] leading-[1.8] text-(--color-text-secondary)">
            {agent.description}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                // 「开始对话」是需登录动作；「查看档案」仍可公开看详情。
                if (!isLoggedIn) navigate("/login");
                else onOpen?.(agent.id);
              }}
              className="
                inline-flex h-10 items-center gap-2
                rounded-xl bg-(--color-accent-strong) px-5
                text-[13px] font-semibold text-(--color-accent-fg)
                transition-transform duration-200
                hover:-translate-y-0.5
              "
            >
              开始对话
              <span>→</span>
            </button>

            <button
              type="button"
              onClick={() => onOpen?.(agent.id)}
              className="
                inline-flex h-10 items-center
                rounded-xl border border-(--color-border) px-4
                text-[12.5px] font-medium text-(--color-text-secondary)
                transition-colors duration-200
                hover:border-(--color-accent)/40 hover:text-(--color-text-primary)
              "
            >
              查看档案
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ============================================================
 * 全部角色
 * ============================================================ */
function AllAgentsGrid({
  agents,
  onOpen,
  favoriteIds,
  onToggleFavorite,
}: {
  agents: AgentCard[]
  onOpen?: (id: number) => void
  favoriteIds: Set<number>
  onToggleFavorite?: (id: number) => void
}) {
  if (!agents.length) {
    return (
      <EmptyState
        compact
        icon={SearchX}
        title="没找到符合条件的角色"
        description="换个关键词试试"
        className="rounded-2xl border border-dashed border-(--color-border)"
      />
    );
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {agents.map((agent) => (
          <div key={agent.id} data-anim>
            <AgentCard
              agent={agent}
              onOpen={onOpen}
              isFavorited={favoriteIds.has(agent.id)}
              onToggleFavorite={onToggleFavorite}
            />
          </div>
        ))}
      </div>

    </div>
  );
}

/* ============================================================
 * 精选小卡 —— 图铺满，分类 + 名称压在图上
 * ============================================================ */
function FeaturedAgentTile({
  agent,
  onOpen,
}: {
  agent: AgentCard
  onOpen?: (id: number) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen?.(agent.id)}
      className="group/tile relative block h-full min-h-[168px] w-full overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-muted) text-left transition-colors duration-300 hover:border-(--color-accent)/50"
    >
      <Cover src={agent.image} seed={String(agent.id)} name={agent.name} />

      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(to top, rgba(0,0,0,.82) 0%, rgba(0,0,0,.18) 48%, transparent 76%)",
        }}
      />

      {agent.gender && (
        <span
          className={`absolute right-2.5 top-2.5 inline-flex size-6 items-center justify-center rounded-full border border-white/15 bg-black/40 backdrop-blur-md ${genderColorOf(agent.gender)}`}
          title={agent.gender === "male" || agent.gender === "男" ? "男" : agent.gender === "female" || agent.gender === "女" ? "女" : "其他"}
        >
          <GenderIcon gender={agent.gender} className="size-3.5" />
        </span>
      )}

      <span className="absolute inset-x-3 bottom-2.5 block"><span className="block truncate text-[15px] font-bold text-white">{agent.name}</span>{agent.title && <span className="mt-0.5 block truncate text-[10.5px] text-white/65">{agent.title}</span>}</span>
    </button>
  );
}
/* ============================================================
 * 角色卡 —— 竖版印刷卡
 * ============================================================ */
function AgentCard({
  agent,
  onOpen,
  isFavorited,
  onToggleFavorite,
}: {
  agent: AgentCard
  onOpen?: (id: number) => void
  isFavorited: boolean
  onToggleFavorite?: (id: number) => void
}) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const enter = () =>
      animate(el, { translateY: -6, duration: 350, ease: "out(3)" });
    const leave = () =>
      animate(el, { translateY: 0, duration: 350, ease: "out(3)" });

    el.addEventListener("mouseenter", enter);
    el.addEventListener("mouseleave", leave);
    return () => {
      el.removeEventListener("mouseenter", enter);
      el.removeEventListener("mouseleave", leave);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      onClick={() => onOpen?.(agent.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen?.(agent.id);
        }
      }}
      className="
        group/card relative block w-full overflow-hidden
        rounded-2xl border border-(--color-border)
        bg-(--color-surface-muted) text-left
        transition-colors duration-300
        hover:border-(--color-accent)/60 hover:shadow-[0_16px_40px_rgba(0,0,0,.45)]
      "
    >
      <div className="relative aspect-[3/4] overflow-hidden [&_img]:object-[50%_20%] [&_img]:transition-transform [&_img]:duration-500 group-hover/card:[&_img]:scale-105">
        <Cover src={agent.image} seed={String(agent.id)} name={agent.name} initialClassName="text-[84px]" initialColor="rgba(255,255,255,0.22)" />

        {/* Hover 遮罩 */}
        <div className="absolute inset-0 bg-black/0 transition-all duration-300 group-hover/card:bg-black/35" />

        {/* 底部渐变 */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-3/4"
          style={{
            background:
              "linear-gradient(to top, rgba(0,0,0,.94) 0%, rgba(0,0,0,.55) 32%, rgba(0,0,0,.12) 62%, transparent 100%)",
          }}
        />

        {/* 左上：性别（分类标签已去掉） */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1">
          {agent.gender && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[9.5px] font-semibold backdrop-blur-md ${genderColorOf(agent.gender)}`}
              title={agent.gender === "male" || agent.gender === "男" ? "男" : agent.gender === "female" || agent.gender === "女" ? "女" : "其他"}
            >
              <GenderIcon gender={agent.gender} className="size-3" />
            </span>
          )}
        </div>

        {/* 右上：喜欢 */}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite?.(agent.id);
          }}
          className={`absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-full border backdrop-blur-md transition-colors ${isFavorited
            ? "border-rose-400/50 bg-rose-500/80 text-white"
            : "border-white/20 bg-black/35 text-white/85 hover:bg-rose-500/70"
            }`}
          title={isFavorited ? "取消喜欢" : "加入我喜欢"}
        >
          <Heart className={`size-3.5 ${isFavorited ? "fill-current" : ""}`} />
        </button>

        {/* 底部：名字 + 职业 + 三行描述 + 热度（压在图上，描述占满整行宽度） */}
        <div className="absolute inset-x-0 bottom-0 p-3.5 transition-transform duration-300 group-hover/card:-translate-y-9">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h4 className="truncate text-[15px] font-bold leading-tight tracking-tight text-white">
                {agent.name}
              </h4>
              {agent.title && (
                <div className="mt-0.5 truncate text-[10px] font-medium text-white/65">
                  {agent.title}
                </div>
              )}
            </div>

            {/* <span className="shrink-0 rounded-full border border-white/15 bg-black/35 px-2 py-0.5 text-[9.5px] font-semibold tabular-nums text-white/85 backdrop-blur-md">
              {agent.hot ?? 9999} 🔥
            </span> */}
          </div>

          {/* {agent.description && (
            <p className="mt-1.5 line-clamp-3 w-full text-[10.5px] leading-[1.5] text-white/70">
              {agent.description}
            </p>
          )} */}
        </div>

        {/* Hover：底部滑出操作条 */}
        <div className="absolute inset-x-0 bottom-0 translate-y-full transition-transform duration-300 group-hover/card:translate-y-0">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              navigate(isLoggedIn ? `/dialogue?agent=${agent.id}` : "/login");
            }}
            className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 bg-(--color-accent-strong) text-[11.5px] font-bold text-(--color-accent-fg)"
          >
            开始对话
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  );
}