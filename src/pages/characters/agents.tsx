import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stagger, createTimeline, animate } from "animejs";
import {
  ArrowRight,
  BookOpen,
  Clock3,
  Eye,
  Flame,
  Heart,
  Play,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import CharacterDetailModal from "@/components/CharacterDetailModal/CharacterDetailModal";
import { attachUrl } from "@/utils/attach";
import { message } from "@/components/ui/message";
import {
  favoriteAgent,
  getAgentCategories,
  getAgents,
  getAgentDetail,
  getAgentStats,
  getFavoriteAgents,
  unfavoriteAgent,
  type Agent,
  type AgentStats,
} from "@/services/api/client-characters";
import { AgentsView } from "./agent";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "@/components/ui/empty-state";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";

/* ============================================================
 *  全局图片
 * ============================================================ */
export const IMAGE_URL = "";

/* ============================================================
 *  兜底配色：图片加载失败时才露出
 * ============================================================ */
const PALETTES = [["", ""]];

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h << 5) - h + str.charCodeAt(i);
  return Math.abs(h);
}

function gradientFor(seed) {
  const pair = PALETTES[hash(seed) % PALETTES.length];
  return `linear-gradient(135deg, ${pair[0]} 0%, ${pair[1]} 100%)`;
}

/* ============================================================
 *  统一的封面组件
 * ============================================================ */
export function Cover({ src, seed, name, objectPosition = "center", initialClassName = "text-[140px]", initialColor = "rgba(255,255,255,0.15)" }) {
  const [failed, setFailed] = useState(false);
  const g = gradientFor(seed);
  const char = (name || "?").trim().charAt(0) || "?";

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: g }}>
      <div
        className={`absolute font-black tracking-tighter select-none pointer-events-none ${initialClassName}`}
        style={{
          right: "-0.05em",
          bottom: "-0.2em",
          color: initialColor,
          lineHeight: 1,
        }}
      >
        {char}
      </div>

      {!failed && src && (
        <img
          src={attachUrl(src)}
          alt={name}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ objectPosition }}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

const BRAND = "#22c67d";

const STORY_TEXT_TITLES = {
  online: "连载中",
  intro: "故事背景",
  soul: "世界观",
  identity: "主要角色",
  personality: "章节梗概",
  chats: "章节",
  likes: "点赞",
  rating: "浏览",
  close: "关闭",
  start: "进入剧情",
};

/** 角色弹窗的栏目名：左边封面，右边介绍 */
const CHARACTER_TEXTS = {
  online: "可对话",
  intro: "角色介绍",
  soul: "背景设定",
  identity: "身份",
  personality: "性格",
  chats: "对话",
  likes: "收藏",
  rating: "浏览",
  close: "关闭",
  start: "开始对话",
};


const STORY_TAG_COLORS = [
  { bg: "rgba(34, 198, 125, 0.12)", color: "#22c67d" },
  { bg: "rgba(59, 130, 246, 0.12)", color: "#3b82f6" },
  { bg: "rgba(245, 158, 11, 0.12)", color: "#f59e0b" },
  { bg: "rgba(168, 85, 247, 0.12)", color: "#a855f7" },
];

const LIST_PAGE_SIZE = 16;

function storyTagStyle(tag) {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return STORY_TAG_COLORS[hash % STORY_TAG_COLORS.length];
}

function getStoryTags(story: any) {
  const tags = Array.isArray(story?.tags)
    ? story.tags.map((tag: unknown) => String(tag).trim()).filter(Boolean)
    : [];
  if (tags.length > 0) return Array.from(new Set(tags));
  return story?.tag ? [String(story.tag)] : [];
}

function storyTagText(story: any, limit = 3, separator = " · ") {
  return getStoryTags(story).slice(0, limit).join(separator);
}

function toStoryDetail(story: any) {
  return {
    title: story.title,
    desc: story.background,
    images: story.image ? [story.image] : [],
    tags: [...getStoryTags(story), story.length].filter(Boolean),
    category: "dialogue",
    stats: {
      chats: story.stats.chapters,
      likes: story.stats.likes,
      rating: story.stats.views,
    },
    soul: story.worldview,
    identity: story.characters
      .map(
        (character) =>
          `${character.name}（${character.role}）${character.desc}`,
      )
      .join("；"),
    personality: story.chapters
      .map(
        (chapter, index) =>
          `第 ${index + 1} 章 ${chapter.title}：${chapter.summary}`,
      )
      .join("；"),
  };
}

/* ============================================================
 *  剧情列表主组件 —— 卡片布局
 * ============================================================ */
export function StoriesView({
  stories = [],
  favoriteIds = new Set<number>(),
  onToggleFavorite,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: {
  stories?: any[]
  favoriteIds?: Set<number>
  onToggleFavorite?: (id: number) => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
}) {
  const rootRef = useRef(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [category, setCategory] = useState("全部");
  const [activeStory, setActiveStory] = useState(null);
  const [imageIndex, setImageIndex] = useState(0);

  // 按后端归好的题材大类分组（group_name），不用把细标签全展开
  const categories = [
    "全部",
    ...Array.from(new Set(stories.map((story) => story.category_name).filter(Boolean))),
  ];

  const visibleStories =
    category === "全部"
      ? stories
      : stories.filter((story) => story.category === category);

  const rankedStories = [...stories].sort(
    (a, b) => (b.stats?.views ?? 0) - (a.stats?.views ?? 0),
  );
  const heroStory = visibleStories[0] ?? stories[0];
  const continueStory = rankedStories[2] ?? rankedStories[0];

  const openStory = async (story) => {
    await getAgentDetail(story.id);
    setImageIndex(0);
    setActiveStory(story);
  };

  const closeStory = () => setActiveStory(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = root.querySelectorAll("[data-anim]");
    if (!els.length) return;
    els.forEach((el) => (el.style.opacity = "0"));
    const t = createTimeline({ autoplay: true });
    t.add(els, {
      opacity: [0, 1],
      translateY: [18, 0],
      duration: 620,
      ease: "out(3)",
      delay: stagger(60),
    });
    return () => {
      t.pause();
    };
  }, [stories, category]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasMore || !onLoadMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore) onLoadMore();
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, onLoadMore]);

  if (!stories.length) {
    return (
      <EmptyState
        icon={BookOpen}
        title="还没有故事"
        description="敬请期待"
        className="rounded-2xl border border-dashed border-(--color-border)"
      />
    );
  }

  return (
    <div ref={rootRef} className="space-y-6">
      {heroStory && (
        <div data-anim>
          <FeaturedStory story={heroStory} onOpen={openStory} />
        </div>
      )}

      <div className="min-w-0">
        <div
            className="
              mb-4
              rounded-2xl border border-(--color-border)
              bg-(--color-bg-secondary)/90 px-3 pt-3
              shadow-[var(--shadow-panel)] backdrop-blur-xl
            "
          >
            <div className="flex items-center justify-between gap-4 px-1">
              <div>
                <h3 className="text-[14px] font-bold tracking-tight text-(--color-text-primary)">
                  全部剧情
                </h3>
                <p className="mt-0.5 text-[10.5px] text-(--color-text-secondary)">
                  找到下一段想走进去的故事
                </p>
              </div>
              <span className="shrink-0 text-[10.5px] tabular-nums text-(--color-text-secondary)">
                {visibleStories.length} 篇
              </span>
            </div>

            <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-3 scrollbar-none">
              {categories.map((item) => {
                const selected = category === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={`
                      shrink-0 rounded-full border px-3.5 py-1.5
                      text-[11.5px] font-semibold transition-colors duration-200
                      ${
                        selected
                          ? "border-(--color-accent) bg-(--color-accent) text-[#04140c]"
                          : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                      }
                    `}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {visibleStories.map((story, index) => (
              <div key={story.id} data-anim>
                <StoryPosterCard
                  story={story}
                  index={index}
                  onOpen={openStory}
                  isFavorited={favoriteIds.has(story.id)}
                  onToggleFavorite={onToggleFavorite}
                />
              </div>
            ))}
          </div>
          <div ref={loadMoreRef} className="h-1" aria-hidden="true" />
          {loadingMore && (
            <div className="py-5 text-center text-[11px] text-(--color-text-secondary)">
              加载更多剧情…
            </div>
          )}
        </div>

      <CharacterDetailModal
        open={activeStory !== null}
        characterId={activeStory?.id ?? null}
        detail={activeStory ? toStoryDetail(activeStory) : null}
        currentImageIndex={imageIndex}
        onClose={closeStory}
        onPrevImage={(event) => event.stopPropagation()}
        onNextImage={(event) => event.stopPropagation()}
        onImageSelect={setImageIndex}
        onChat={closeStory}
        onPrimary={closeStory}
        isFavorited={activeStory ? favoriteIds.has(activeStory.id) : false}
        onToggleFavorite={
          onToggleFavorite && activeStory
            ? () => onToggleFavorite(activeStory.id)
            : undefined
        }
        getTagStyle={storyTagStyle}
        texts={STORY_TEXT_TITLES}
      />
    </div>
  );
}

/* ============================================================
 *  精选剧情
 * ============================================================ */
function FeaturedStory({ story, onOpen }) {
  const gradient =
    "linear-gradient(120deg, #07150f 0%, #174a33 58%, #22c67d 135%)";
  const chapter = story.chapters?.[0];

  return (
    <article
      className="
        group/feature relative min-h-[330px] overflow-hidden
        rounded-2xl border border-(--color-border)
        bg-[#101713]
      "
    >
      <div className="absolute inset-0" style={{ background: gradient }}>
        <span
          className="
            pointer-events-none absolute -right-4 -top-16 select-none
            text-[260px] font-black leading-none text-white/[0.06]
          "
        >
          {story.title.charAt(0)}
        </span>
        {story.image && (
          <img
            src={attachUrl(story.image)}
            alt={story.title}
            className="absolute inset-0 h-full w-full object-cover object-[50%_30%] opacity-45 mix-blend-luminosity"
          />
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/10" />
      <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/75 to-transparent" />

      <div className="relative flex min-h-[330px] max-w-[720px] flex-col justify-end p-5 sm:p-7 lg:p-8">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#04140c]"
            style={{ background: BRAND }}
          >
            <Sparkles className="size-3" />
            本周精选
          </span>
          <span className="rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[9.5px] font-semibold text-white/80 backdrop-blur-md">
            {storyTagText(story)}
          </span>
          <span className="rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[9.5px] font-semibold text-white/80 backdrop-blur-md">
            {story.length}
          </span>
        </div>

        <h2 className="max-w-xl text-[28px] font-black leading-[1.08] tracking-tight text-white sm:text-[36px]">
          {story.title}
        </h2>
        <p className="mt-3 line-clamp-3 max-w-xl text-[12.5px] leading-relaxed text-white/75 sm:text-[13.5px]">
          {story.excerpt}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10.5px] text-white/55">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="size-3.5" />
            {story.stats?.chapters ?? 0} 章
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="size-3.5" />
            {formatCompact(story.stats?.views)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Heart className="size-3.5" />
            {formatCompact(story.stats?.likes)}
          </span>
          {chapter && (
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="size-3.5" />
              {chapter.title}
            </span>
          )}
        </div>

        <div className="mt-5">
          <button
            type="button"
            onClick={() => onOpen(story)}
            className="
              inline-flex h-10 items-center gap-2 rounded-xl px-4
              text-[12px] font-bold text-[#04140c]
              transition-transform duration-200 group-hover/feature:-translate-y-0.5
            "
            style={{ background: BRAND }}
          >
            <Play className="size-3.5 fill-current" />
            进入剧情
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

/* ============================================================
 *  剧情卡片
 * ============================================================ */
function StoryPosterCard({
  story,
  index,
  onOpen,
  isFavorited,
  onToggleFavorite,
}: {
  story: any
  index: number
  onOpen: (story: any) => void
  isFavorited: boolean
  onToggleFavorite?: (id: number) => void
}) {
  const ref = useRef(null);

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
      onClick={() => onOpen(story)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(story);
        }
      }}
      className="
        group/card flex h-full w-full flex-col overflow-hidden
        rounded-2xl border border-(--color-border)
        bg-(--color-surface-raised) text-left
        transition-colors duration-300
        hover:border-(--color-accent)/50
      "
    >
      <div className="relative aspect-[4/5] overflow-hidden">
        <div
          className="absolute inset-0"
          style={{ background: gradientFor(`story-${story.id}`) }}
        >
          <span
            className="
              pointer-events-none absolute -bottom-10 -right-2 select-none
              text-[150px] font-black leading-none text-white/[0.12]
            "
          >
            {story.title.charAt(0)}
          </span>
          {story.image && (
            <img
              src={attachUrl(story.image)}
              alt={story.title}
              className="absolute inset-0 h-full w-full object-cover opacity-60 mix-blend-luminosity transition-transform duration-500 group-hover/card:scale-[1.035]"
              style={{ objectPosition: `${35 + (index % 3) * 15}% 32%` }}
            />
          )}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

        <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[9px] font-bold text-white/85 backdrop-blur-md">
          {story.category || story.length}
        </span>
        <span
          className="absolute right-12 top-3 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold text-[#04140c]"
          style={{ background: BRAND }}
        >
          <Flame className="size-2.5 fill-current" />
          {formatCompact(story.stats?.views)}
        </span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite?.(story.id);
          }}
          className={`absolute right-3 top-3 flex size-7 items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
            isFavorited
              ? "border-rose-400/50 bg-rose-500/80 text-white"
              : "border-white/20 bg-black/35 text-white/85 hover:bg-rose-500/70"
          }`}
          title={isFavorited ? "取消喜欢" : "加入我喜欢"}
        >
          <Heart className={`size-3.5 ${isFavorited ? "fill-current" : ""}`} />
        </button>

        <span className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[9.5px] font-semibold text-white/85 backdrop-blur-md">
          {storyTagText(story, 2)}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        <div className="flex items-start justify-between gap-3">
          <h4 className="line-clamp-1 text-[14.5px] font-bold tracking-tight text-(--color-text-primary)">
            {story.title}
          </h4>
          <span className="shrink-0 pt-0.5 font-mono text-[9px] tracking-[0.18em] text-(--color-text-secondary)/60">
            {String(index + 1).padStart(2, "0")}
          </span>
        </div>
        <p className="mt-2 line-clamp-4 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
          {story.excerpt}
        </p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3 text-[10px] text-(--color-text-secondary)">
          <span className="inline-flex items-center gap-1">
            <BookOpen className="size-3" />
            {story.stats?.chapters ?? 0} 章
          </span>
          <span className="inline-flex items-center gap-1">
            <Heart className="size-3" />
            {formatCompact(story.stats?.likes)}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-(--color-accent-text)">
            阅读
            <ArrowRight className="size-3 transition-transform duration-200 group-hover/card:translate-x-0.5" />
          </span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 *  续读与榜单
 * ============================================================ */
function ContinueReading({ story, onOpen }) {
  const progress = Math.min(88, Math.max(24, ((story.id * 13) % 76) + 12));
  const chapter =
    story.chapters?.[Math.min(story.chapters.length - 1, 1)] ??
    story.chapters?.[0];

  return (
    <section className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-raised) shadow-[var(--shadow-panel)]">
      <div className="border-b border-(--color-border) px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Clock3 className="size-3.5 text-(--color-accent)" />
          <h3 className="text-[12.5px] font-bold text-(--color-text-primary)">
            继续阅读
          </h3>
        </div>
      </div>

      <div className="p-3.5">
        <div className="flex gap-3">
          <StoryThumb story={story} className="h-20 w-16 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-(--color-accent-text)">
              {storyTagText(story, 2)}
            </div>
            <h4 className="mt-1 line-clamp-2 text-[13px] font-bold leading-snug text-(--color-text-primary)">
              {story.title}
            </h4>
            <p className="mt-1 line-clamp-1 text-[10px] text-(--color-text-secondary)">
              {chapter?.title}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[9.5px] text-(--color-text-secondary)">
            <span>阅读进度</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-(--color-surface-muted)">
            <div
              className="h-full rounded-full"
              style={{ width: `${progress}%`, background: BRAND }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpen(story)}
          className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-(--color-accent) text-[11.5px] font-bold text-white transition-opacity hover:opacity-90"
        >
          继续阅读
          <ArrowRight className="size-3.5" />
        </button>
      </div>
    </section>
  );
}

function TrendingStories({ stories, onOpen }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-raised) shadow-[var(--shadow-panel)]">
      <div className="flex items-center justify-between border-b border-(--color-border) px-4 py-3.5">
        <div className="flex items-center gap-2">
          <TrendingUp className="size-3.5 text-(--color-accent)" />
          <h3 className="text-[12.5px] font-bold text-(--color-text-primary)">
            本周热读
          </h3>
        </div>
        <span className="text-[9px] uppercase tracking-[0.16em] text-(--color-text-secondary)/60">
          TOP 5
        </span>
      </div>

      <ol className="p-2">
        {stories.map((story, index) => (
          <li key={story.id}>
            <button
              type="button"
              onClick={() => onOpen(story)}
              className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-(--color-surface-muted)"
            >
              <span
                className={`w-4 shrink-0 text-center text-[11px] font-black tabular-nums ${
                  index < 3
                    ? "text-(--color-accent-text)"
                    : "text-(--color-text-secondary)/60"
                }`}
              >
                {index + 1}
              </span>
              <StoryThumb story={story} className="h-10 w-10 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11.5px] font-semibold text-(--color-text-primary)">
                  {story.title}
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-[9.5px] text-(--color-text-secondary)">
                  {storyTagText(story, 2)}
                  <span className="size-0.5 rounded-full bg-current opacity-50" />
                  {story.stats?.chapters ?? 0} 章
                </span>
              </span>
              <span className="shrink-0 text-[9.5px] tabular-nums text-(--color-text-secondary)">
                {formatCompact(story.stats?.views)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StoryTags({ stories, onSelect, active }) {
  const counts = stories.reduce((map, story) => {
    for (const tag of getStoryTags(story)) {
      map.set(tag, (map.get(tag) ?? 0) + 1);
    }
    return map;
  }, new Map<string, number>());

  return (
    <section className="rounded-2xl border border-(--color-border) bg-(--color-surface-raised) p-4 shadow-[var(--shadow-panel)]">
      <div className="flex items-center gap-2">
        <Sparkles className="size-3.5 text-(--color-accent)" />
        <h3 className="text-[12.5px] font-bold text-(--color-text-primary)">
          剧情分类
        </h3>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {Array.from(counts.entries()).map(([tag, count]) => (
          <button
            key={tag}
            type="button"
            onClick={() => onSelect(active === tag ? "全部" : tag)}
            className={`
              rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors
              ${
                active === tag
                  ? "border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent-text)"
                  : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
              }
            `}
          >
            #{tag} · {count}
          </button>
        ))}
      </div>
    </section>
  );
}

function StoryThumb({ story, className = "" }) {
  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-(--color-border) ${className}`}
    >
      <div
        className="absolute inset-0"
        style={{ background: gradientFor(`thumb-${story.id}`) }}
      >
        <span className="absolute inset-0 grid place-items-center text-[15px] font-black text-white/45">
          {story.title.charAt(0)}
        </span>
        {story.image && (
          <img
            src={attachUrl(story.image)}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-65 mix-blend-luminosity"
          />
        )}
      </div>
    </div>
  );
}

function formatCompact(value = 0) {
  if (value >= 10000)
    return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

/* ============================================================
 *  主组件
 * ============================================================ */
export default function Agents() {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [activeTab, setActiveTab] = useState("agents");
  const [apiAgents, setApiAgents] = useState<Agent[]>([]);
  const [apiStories, setApiStories] = useState<Agent[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  // 角色详情弹窗：左封面 + 右介绍，点进去聊之前先看详情
  const [activeAgentId, setActiveAgentId] = useState<number | null>(null);
  const [agentImageIndex, setAgentImageIndex] = useState(0);
  const [pagination, setPagination] = useState<
    Record<string, { page: number; total: number; hasMore: boolean }>
  >({
    agents: { page: 1, total: 0, hasMore: false },
    stories: { page: 1, total: 0, hasMore: false },
  });
  const [loadingMoreTab, setLoadingMoreTab] = useState<string | null>(null);
  /** 首屏/切 tab 首拉加载中（骨架屏）；已加载过的 tab 不再进 */
  const [loadingTab, setLoadingTab] = useState<string | null>("agents");
  const [searching, setSearching] = useState(false);
  const loadedTabsRef = useRef<Set<string>>(new Set());
  /** 当前搜索词，供 loadMore 追加页沿用（搜索结果分页也要带 keyword） */
  const searchKeywordRef = useRef("");
  /** 后端统计接口数据（顶部 tabs 栏计数 + 角色分类计数） */
  const [agentStats, setAgentStats] = useState<AgentStats | null>(null);
  const [agentCategories, setAgentCategories] = useState<
    Array<{ name: string; count: number }>
  >([]);

  const loadTab = useCallback(
    async (tab: string, force = false, page = 1) => {
      if (!force && page === 1 && loadedTabsRef.current.has(tab)) return;
      const append = page > 1;
      if (append) setLoadingMoreTab(tab);
      else setLoadingTab(tab);

      try {
        if (tab === "agents") {
          const response = await getAgents({
            category: 1,
            page,
            pageSize: LIST_PAGE_SIZE,
            keyword: searchKeywordRef.current,
          });
          const rows = response.data?.data ?? [];
          setApiAgents((current) => append ? [...current, ...rows] : rows);
          const total = response.data?.total ?? rows.length;
          setPagination((current) => ({
            ...current,
            agents: {
              page,
              total,
              hasMore: page * LIST_PAGE_SIZE < total,
            },
          }));
        } else if (tab === "stories") {
          const response = await getAgents({
            category: 2,
            page,
            pageSize: LIST_PAGE_SIZE,
          });
          const rows = response.data?.data ?? [];
          setApiStories((current) => append ? [...current, ...rows] : rows);
          const total = response.data?.total ?? rows.length;
          setPagination((current) => ({
            ...current,
            stories: {
              page,
              total,
              hasMore: page * LIST_PAGE_SIZE < total,
            },
          }));
        }
        loadedTabsRef.current.add(tab);
      } catch {
        loadedTabsRef.current.delete(tab);
      } finally {
        if (append) setLoadingMoreTab(null);
        else setLoadingTab((current) => (current === tab ? null : current));
      }
    },
    [],
  );

  const loadMore = useCallback(
    (tab: "agents" | "stories") => {
      const state = pagination[tab];
      if (!state?.hasMore || loadingMoreTab) return;
      void loadTab(tab, true, state.page + 1);
    },
    [loadTab, loadingMoreTab, pagination],
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      getAgentStats().catch(() => null),
      getAgentCategories().catch(() => null),
    ]).then(([statsResponse, categoriesResponse]) => {
      if (!active) return;
      setAgentStats(statsResponse?.data ?? null);
      setAgentCategories(categoriesResponse?.data?.data ?? []);
    });
    void loadTab("agents");
    return () => {
      active = false;
    };
  }, [loadTab]);

  // 收藏是账号数据：未登录不请求，登出立即清空，避免残留上一账号的红心。
  useEffect(() => {
    if (!isLoggedIn) {
      setFavoriteIds(new Set());
      return;
    }
    let active = true;
    getFavoriteAgents()
      .then((response) => {
        if (active) setFavoriteIds(new Set(response?.data?.ids ?? []));
      })
      .catch(() => {
        if (active) setFavoriteIds(new Set());
      });
    return () => {
      active = false;
    };
  }, [isLoggedIn]);

  const agentCards = apiAgents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    title: agent.category_name || "AI 角色",
    image: agent.image ?? "",
    category: agent.category_name || String(agent.category ?? ""),
    tags: agent.tags ?? [],
    hot: agent.total_chats ?? agent.chat_count ?? agent.usage_count ?? 0,
    description: agent.description ?? "",
    gender: agent.gender ?? "",
  }));

  // 剧情复用角色卡片结构，让两个 tab 走同一套 AgentsView 布局
  const storyCards = apiStories.map((story) => ({
    id: story.id,
    name: story.name,
    title: story.category_name || "连载剧情",
    image: story.image ?? "",
    category: story.category_name || "剧情",
    tags: story.tags?.length ? story.tags : [story.business_keywords || "剧情"],
    hot: story.total_chats ?? story.usage_count ?? 0,
    description: story.description ?? "",
    gender: "",
  }));

  // 剧情分类：后端 categories 接口只统计角色，这里从剧情 tags 本地聚合
  const storyCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const story of storyCards) {
      for (const tag of story.tags) {
        const name = String(tag).trim();
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [storyCards]);

  // 统计未回来前计数为 null（不渲染），不拿已加载条数/0 冒充总数。
  const tabs = [
    {
      key: "agents",
      label: "角色",
      count: agentStats ? agentStats.roleplay : null,
    },
    {
      key: "stories",
      label: "剧情",
      count: agentStats ? agentStats.story : null,
    },
  ];

  const openAgent = (id: number) => {
    // 先弹详情（左封面 / 右介绍），由弹窗自己拉数据；点「开始对话」才跳转。
    setAgentImageIndex(0);
    setActiveAgentId(id);
  };

  const closeAgent = () => setActiveAgentId(null);

  const toggleFavorite = async (id: number) => {
    // 未登录先去登录：不乐观更新、不发请求、不弹错。
    if (!isLoggedIn) {
      navigate("/login");
      return;
    }
    const isFavorited = favoriteIds.has(id);
    setFavoriteIds((current) => {
      const next = new Set(current);
      if (isFavorited) next.delete(id);
      else next.add(id);
      return next;
    });
    try {
      if (isFavorited) await unfavoriteAgent(id);
      else await favoriteAgent(id);
    } catch (error) {
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (isFavorited) next.add(id);
        else next.delete(id);
        return next;
      });
      message.error(error instanceof Error ? error.message : "操作失败，请稍后重试");
    }
  };

  const contentRef = useRef(null);
  const pageMeta =
    activeTab === "agents"
      ? {
          eyebrow: "Characters",
          title: "角色广场",
          description: "",
        }
      : {
          eyebrow: "Narrative",
          title: "剧情广场",
          description: "",
        };

  const [agentSearch, setAgentSearch] = useState("");

  // 搜索走后端接口：输入防抖后带 keyword 重新拉第一页，替换角色列表
  const searchTimerRef = useRef<number | null>(null);
  const searchInitRef = useRef(true);
  useEffect(() => {
    if (activeTab !== "agents") return;
    // 首次挂载由下面的 loadTab 加载全部，这里跳过，避免重复请求
    if (searchInitRef.current) {
      searchInitRef.current = false;
      return;
    }
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    setSearching(true);
    searchTimerRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          const keyword = agentSearch.trim();
          searchKeywordRef.current = keyword;
          const response = await getAgents({
            category: 1,
            keyword,
            page: 1,
            pageSize: LIST_PAGE_SIZE,
          });
          const rows = response.data?.data ?? [];
          setApiAgents(rows);
          const total = response.data?.total ?? rows.length;
          setPagination((current) => ({
            ...current,
            agents: {
              page: 1,
              total,
              hasMore: LIST_PAGE_SIZE < total,
            },
          }));
        } catch {
          // 搜索失败保持现有列表
        } finally {
          setSearching(false);
        }
      })();
    }, 300);
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [agentSearch, activeTab]);

  const headerNode = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <header className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-(--color-text-secondary)">
          <span className="h-px w-6 bg-(--color-border)" />
          <span>{pageMeta.eyebrow}</span>
        </div>
        <h1 className="text-[26px] font-bold tracking-tight text-(--color-text-primary) md:text-[32px]">
          {pageMeta.title}
        </h1>
        {/* <p className="text-[13px] text-(--color-text-secondary)">
          {pageMeta.description}
        </p> */}
      </header>

      <div className="flex shrink-0 items-center gap-3 self-start">
        {activeTab === "agents" && (
          <div className="flex h-10 w-64 shrink-0 items-center gap-2 rounded-full border border-white/10 bg-(--color-surface-raised) px-4 shadow-[var(--shadow-panel)] transition-colors focus-within:border-(--color-accent)/60">
            <input
              value={agentSearch}
              onChange={(event) => setAgentSearch(event.target.value)}
              placeholder="搜索角色、标签"
              className="w-full bg-transparent text-[13px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-secondary)"
            />
          </div>
        )}
        <div className="inline-flex shrink-0 items-center rounded-full border border-(--color-border) bg-(--color-surface-raised)/85 p-1.5 shadow-[var(--shadow-panel)] backdrop-blur-2xl">
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => {
                  setActiveTab(t.key);
                  void loadTab(t.key);
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-[12.5px] font-medium transition-all duration-300
                  ${
                    active
                      ? "bg-(--color-accent-strong) text-(--color-accent-fg)"
                      : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                  }
                `}
              >
                <span>{t.label}</span>
                {t.count !== null && (
                  <span
                    className={`tabular-nums text-[10.5px] ${
                      active ? "opacity-70" : "opacity-60"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const els = root.querySelectorAll("[data-anim]");
    if (!els.length) return;
    els.forEach((el) => (el.style.opacity = "0"));
    const t = createTimeline({ autoplay: true });
    t.add(els, {
      opacity: [0, 1],
      translateY: [20, 0],
      duration: 620,
      ease: "out(3)",
      delay: stagger(70),
    });
    return () => t.pause();
  }, [activeTab]);

  return (
    <div className="min-h-full bg-[radial-gradient(900px_420px_at_75%_-10%,rgba(34,197,94,.10),transparent_60%)] p-4 text-(--color-text-primary) sm:p-6 lg:p-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <div ref={contentRef} className="flex flex-col gap-6">
          {(activeTab === "agents" || activeTab === "stories") && (
            <AgentsView
              header={headerNode}
              agents={activeTab === "agents" ? agentCards : storyCards}
              categoryId={activeTab === "agents" ? 1 : 2}
              onOpen={openAgent}
              favoriteIds={favoriteIds}
              onToggleFavorite={(id) => void toggleFavorite(id)}
              total={pagination[activeTab].total}
              hasMore={pagination[activeTab].hasMore}
              loadingMore={loadingMoreTab === activeTab}
              loading={loadingTab === activeTab || (activeTab === "agents" && searching)}
              onLoadMore={() => loadMore(activeTab as "agents" | "stories")}
              stats={{
                roleplay: agentStats
                  ? activeTab === "agents"
                    ? agentStats.roleplay
                    : agentStats.story
                  : undefined,
                categories:
                  activeTab === "agents" ? agentCategories : storyCategories,
              }}
            />
          )}
        </div>
      </div>

      {/* 角色详情：左侧封面图，右侧介绍；点「开始对话」才进入对话页 */}
      <CharacterDetailModal
        open={activeAgentId !== null}
        characterId={activeAgentId}
        detail={null}
        currentImageIndex={agentImageIndex}
        onClose={closeAgent}
        onPrevImage={(event) => event.stopPropagation()}
        onNextImage={(event) => event.stopPropagation()}
        onImageSelect={setAgentImageIndex}
        onChat={closeAgent}
        onPrimary={closeAgent}
        isFavorited={
          activeAgentId !== null ? favoriteIds.has(activeAgentId) : false
        }
        onToggleFavorite={
          activeAgentId !== null
            ? () => void toggleFavorite(activeAgentId)
            : undefined
        }
        getTagStyle={storyTagStyle}
        texts={CHARACTER_TEXTS}
      />
    </div>
  );
}



