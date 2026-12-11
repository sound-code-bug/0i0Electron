import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { animate } from "animejs";
import { Heart, Loader2, Mars, Transgender, Venus } from "lucide-react";
import { Cover, IMAGE_URL } from "./agents";
import { getAgents } from "@/services/api/client-characters";

const BRAND = "var(--color-accent)";
const RANK_INITIAL = 5;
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
   * 分类筛选参数：一律用 tag。
   *
   * 左侧目录来自 /client/agents/categories，后端是把每条 tags 拆开聚合的，
   * 里面全是「妹妹」「同事」这种细分标签。之前角色走 group（后端拿它比
   * group_name 大类），点任何分类都查不到人，页面显示「没找到符合条件的角色」。
   */
  const groupField = "tag";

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

  const heroAgent = filtered[0] ?? displayAgents[0];
  /** 精选旁边两张：跳过主格那一位，取后面两位 */
  const featuredAgents = filtered.filter((item) => item.id !== heroAgent?.id).slice(0, 2);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[188px_minmax(0,1fr)] lg:gap-8">
      {/* 左侧：分类目录
          独立于右侧内容滚动：整页往下翻时这一列吸在滚动容器顶部，
          分类多到放不下时在自己容器里滚，不会把右栏一起顶走。
          高度留出顶部菜单栏与页面上下内边距，避免底部贴在视口外。 */}
      <aside className="hidden lg:sticky lg:top-4 lg:block lg:self-start">
        <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain pr-1">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] text-(--color-accent-text)">
            0i0 · {isStory ? "Narrative" : "Characters"}
          </p>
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
                  className={`flex h-8 shrink-0 items-center justify-between rounded-lg px-2.5 text-[13px] transition-colors ${
                    active
                      ? "bg-(--color-surface-raised) font-semibold text-(--color-text-primary) shadow-[inset_2px_0_0_var(--color-accent)]"
                      : "text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
                  }`}
                >
                  <span className="truncate">{item}</span>
                  <span
                    className={`ml-2 shrink-0 text-[11px] tabular-nums ${
                      active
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
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  active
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
        {heroAgent && (
          <section
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_minmax(0,1fr)]"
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
              共 {category === "全部" ? agents.length : filtered.length} {isStory ? "篇" : "位"}
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/50">
              <Loader2 className="size-5 animate-spin text-(--color-accent)" />
              <span className="text-[12px] text-(--color-text-secondary)">
                正在加载分类数据…
              </span>
            </div>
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
 * Section Title
 * ============================================================ */
function SectionTitle({ title, count, extra }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <h3 className="shrink-0 text-[14px] font-bold tracking-tight text-(--color-text-primary)">
        {title}
      </h3>

      {count !== undefined && (
        <span className="shrink-0 text-[11px] tabular-nums text-(--color-text-secondary)">
          {count}
        </span>
      )}

      <div className="h-px flex-1 bg-gradient-to-r from-(--color-border) to-transparent" />

      {extra}
    </div>
  );
}

/* ============================================================
 * 分类 —— 斜切档案索引条
 * 每项是一片斜切的索引卡：编号 / 数量 / 分类名 / 占比刻度
 * ============================================================ */
function CategoryTabs({
  items,
  active,
  onChange,
  counts,
  total,
}: {
  items: string[]
  active: string
  onChange: (item: string) => void
  counts: Record<string, number>
  total: number
}) {
  const safeTotal = total || 1;

  return (
    <div className="scrollbar-none flex snap-x snap-proximity items-stretch gap-2 overflow-x-auto overscroll-x-contain px-2 pb-3 pt-1 sm:gap-2.5 sm:px-3">
      {items.map((item, index) => {
        const selected = active === item;
        const count = item === "全部" ? total : (counts[item] ?? 0);
        // 占比刻度：空分类不画线，其余至少留 6% 保证可见
        const fill =
          count > 0 ? Math.max(6, Math.round((count / safeTotal) * 100)) : 0;

        return (
          <button
            key={item}
              type="button"
              onClick={() => onChange(item)}
              aria-pressed={selected}
              className={`
                group/tab relative shrink-0 snap-start touch-manipulation px-3 py-2 text-left
                transition-transform duration-200
                disabled:cursor-wait
                ${selected ? "-translate-y-0.5" : "hover:-translate-y-0.5"}
              `}
          >
            {/* 斜切索引片：仅装饰层倾斜，文字保持正置 */}
            <span
              aria-hidden
              className={`
                absolute inset-0 -skew-x-[9deg] rounded-[5px] border
                transition-colors duration-200
                ${
                  selected
                    ? "border-(--color-accent-strong) bg-(--color-accent-strong) shadow-[var(--shadow-panel)]"
                    : "border-(--color-border) bg-(--color-surface-muted) group-hover/tab:border-(--color-accent)/45"
                }
              `}
            />

            <span className="relative flex w-[72px] flex-col gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono text-[9px] tracking-[0.2em] ${
                    selected
                      ? "text-(--color-accent-fg)/70"
                      : "text-(--color-text-secondary)/70"
                  }`}
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  className={`text-[13px] font-black tabular-nums ${
                    selected
                      ? "text-(--color-accent-fg)"
                      : "text-(--color-text-primary)"
                  }`}
                >
                  {count}
                </span>
              </span>

              <span
                className={`truncate text-[12.5px] font-semibold ${
                  selected
                    ? "text-(--color-accent-fg)"
                    : "text-(--color-text-secondary) group-hover/tab:text-(--color-text-primary)"
                }`}
              >
                {item}
              </span>

              <span
                className={`mt-0.5 h-[3px] w-full overflow-hidden rounded-full ${
                  selected
                    ? "bg-(--color-accent-fg)/25"
                    : "bg-(--color-border)"
                }`}
              >
                <span
                  className={`block h-full rounded-full ${
                    selected ? "bg-(--color-accent-fg)" : "bg-(--color-accent)"
                  }`}
                  style={{ width: `${fill}%` }}
                />
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================
 * Hero —— 左图右文紧凑卡
 * ============================================================ */
function HeroAgent({ agent, total, onOpen }) {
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
        rounded-3xl border border-(--color-border)
        bg-(--color-surface-raised)
        shadow-[var(--shadow-panel)]
      "
    >
      <div className="grid h-full grid-cols-1 sm:grid-cols-[190px_minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* ---------- 图 ---------- */}
        <div
          ref={imageRef}
          className="
            relative aspect-[16/10] overflow-hidden
            border-b border-(--color-border)
            bg-(--color-surface-muted)
            transition-colors duration-500
            hover:border-(--color-accent)/50
            sm:aspect-auto sm:h-full sm:min-h-[228px]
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
            <span className="rounded-full border border-(--color-accent)/30 bg-(--color-accent)/10 px-2.5 py-1 text-[10.5px] font-semibold text-(--color-accent-text)">
              {agent.tags[0] ?? "精选"}
            </span>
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
              onClick={() => onOpen?.(agent.id)}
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
      <div className="rounded-2xl border border-dashed border-(--color-border) py-16 text-center">
        <div className="text-[13px] text-(--color-text-secondary)">
          没找到符合条件的角色
        </div>
        <div className="mt-2 text-[11px] text-(--color-text-secondary)/60">
          换个关键词试试
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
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

      {agent.tags?.[0] && (
        <span className="absolute left-2.5 top-2.5 rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-md">
          {agent.tags[0]}
        </span>
      )}

      {agent.gender && (
        <span
          className={`absolute right-2.5 top-2.5 inline-flex size-6 items-center justify-center rounded-full border border-white/15 bg-black/40 backdrop-blur-md ${genderColorOf(agent.gender)}`}
          title={agent.gender === "male" || agent.gender === "男" ? "男" : agent.gender === "female" || agent.gender === "女" ? "女" : "其他"}
        >
          <GenderIcon gender={agent.gender} className="size-3.5" />
        </span>
      )}

      <span className="absolute inset-x-3 bottom-2.5 truncate text-[14px] font-bold text-white">
        {agent.name}
      </span>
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
        hover:border-(--color-accent)/50
      "
    >
      <div className="relative aspect-[3/4] overflow-hidden">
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

        {/* 左上：分类 + 性别 */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1">
          {agent.tags && (
            <span className="rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[9.5px] font-semibold text-white/90 backdrop-blur-md">
              {agent.tags[0]}
            </span>
          )}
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
          className={`absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
            isFavorited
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

            <span className="shrink-0 rounded-full border border-white/15 bg-black/35 px-2 py-0.5 text-[9.5px] font-semibold tabular-nums text-white/85 backdrop-blur-md">
              {agent.hot ?? 9999} 🔥
            </span>
          </div>

          {agent.description && (
            <p className="mt-1.5 line-clamp-3 w-full text-[10.5px] leading-[1.5] text-white/70">
              {agent.description}
            </p>
          )}
        </div>

        {/* Hover：底部滑出操作条 */}
        <div className="absolute inset-x-0 bottom-0 translate-y-full transition-transform duration-300 group-hover/card:translate-y-0">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              navigate(`/dialogue?agent=${agent.id}`);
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

/* ============================================================
 * 排行榜 —— 列表
 * ============================================================ */
function RankSidebar({ ranked }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? ranked : ranked.slice(0, RANK_INITIAL);
  const hasMore = ranked.length > RANK_INITIAL;

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-raised) shadow-[var(--shadow-panel)]">
      <div className="border-b border-(--color-border) px-5 py-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-bold text-(--color-text-primary)">
            角色排名
          </h3>
          <span className="text-[9px] uppercase tracking-[0.18em] text-(--color-text-secondary)/70">
            TOP {ranked.length}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-(--color-text-secondary)">
          根据角色热度实时更新
        </p>
      </div>

      <ul className="p-2">
        {visible.map((agent, index) => (
          <RankRow key={agent.id} agent={agent} rank={index + 1} />
        ))}
      </ul>

      {hasMore && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full border-t border-(--color-border) px-5 py-3 text-[10.5px] font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
        >
          {expanded ? "收起" : "展开更多"}
        </button>
      )}
    </div>
  );
}

function RankRow({ agent, rank }) {
  // 前三名：金 / 银 / 铜（明暗两套均已达 WCAG AA）
  const medal =
    rank === 1
      ? "var(--medal-1)"
      : rank === 2
        ? "var(--medal-2)"
        : rank === 3
          ? "var(--medal-3)"
          : null;

  return (
    <li>
      <button
        type="button"
        className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-(--color-surface-muted)"
      >
        <span
          className="w-5 shrink-0 text-center text-[11.5px] font-black tabular-nums"
          style={{ color: medal ?? "var(--color-text-secondary)" }}
        >
          {rank}
        </span>

        <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-(--color-border)">
          <Cover src={agent.image} seed={String(agent.id)} name={agent.name} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-semibold text-(--color-text-primary)">
            {agent.name}
          </span>
          {agent.title && (
            <span className="block truncate text-[10px] text-(--color-text-secondary)">
              {agent.title}
            </span>
          )}
        </span>

        <span className="shrink-0 text-[10.5px] font-bold tabular-nums text-(--color-accent-text)">
          {agent.hot ?? 9999}
        </span>
      </button>
    </li>
  );
}

/* ============================================================
 * 热门分类 —— 占比条
 * ============================================================ */
function CategoryStats({ stats, total }) {
  if (!stats.length) return null;

  return (
    <div className="rounded-2xl border border-(--color-border) bg-(--color-surface-raised) p-5 shadow-[var(--shadow-panel)]">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-bold text-(--color-text-primary)">
          热门分类
        </h3>
        <span className="text-[9px] uppercase tracking-[0.18em] text-(--color-text-secondary)/70">
          {total} 位
        </span>
      </div>
      <p className="mt-1 text-[10px] text-(--color-text-secondary)">
        按角色数量占比
      </p>

      <ul className="mt-4 space-y-3">
        {stats.map((item) => (
          <li key={item.name}>
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-medium text-(--color-text-primary)">
                {item.name}
              </span>
              <span className="tabular-nums text-(--color-text-secondary)">
                {item.count}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-(--color-surface-muted)">
              <div
                className="h-full rounded-full"
                style={{ width: `${item.pct}%`, background: BRAND }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}



