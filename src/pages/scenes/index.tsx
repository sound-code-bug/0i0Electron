import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  ImageIcon,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Swords,
  Trash2,
  User,
} from "lucide-react";

import { LABEL, useScenesStore, type SceneItem } from "@/stores/scenesStore";
import {
  deleteMyAgent,
  getMyCreatedSkills,
  getMyAgents,
  type CreatedSkill,
  type MyAgent,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { attachUrl } from "@/utils/attach";

/* ───────── 类型 ───────── */

type CategoryKey = "all" | "role" | "plot" | "skill";

const TABS: { key: CategoryKey; label: string; icon: React.ReactNode }[] = [
  { key: "all", label: "全部", icon: null },
  { key: "role", label: "角色", icon: <User className="size-3.5" /> },
  { key: "plot", label: "剧情", icon: <BookOpen className="size-3.5" /> },
  { key: "skill", label: "技能", icon: <Swords className="size-3.5" /> },
];

const PAGE_SIZE = 12;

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
    category: (agent.category === 2 ? 2 : agent.category === 3 ? 3 : 1),
    useCount: 0,
    auditStatus: agent.audit_status,
    identity: agent.identity,
    personality: agent.personality,
    storySetting: agent.story_setting,
    userSetting: agent.user_setting,
    narration: agent.narration,
    openingLines: agent.opening_lines,
    tags: agent.category_name ? [agent.category_name] : [],
    participantAgentIds: agent.participant_agent_ids,
    prompt: agent.system_prompt,
  };
}

function toSkillSceneItem(skill: CreatedSkill): SceneItem {
  return {
    id: skill.skill_id,
    name: skill.name,
    categoryName: skill.category ?? "",
    description: skill.description ?? skill.remark ?? "",
    image: skill.icon ? attachUrl(skill.icon) : undefined,
    category: 3,
    useCount: skill.installed_count ?? 0,
    auditStatus: skill.audit_status,
    skillCategory: skill.category ?? "",
    version: skill.version,
    triggers: skill.tags ?? [],
    prompt: skill.body ?? "",
    importSource: "custom",
  };
}

/* ───────── 主页面 ───────── */

export default function Scenes() {
  const navigate = useNavigate();

  const [category, setCategory] = useState<CategoryKey>("all");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [agentPage, setAgentPage] = useState(1);
  const [skillPage, setSkillPage] = useState(1);
  const [agentHasMore, setAgentHasMore] = useState(false);
  const [skillHasMore, setSkillHasMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const items = useScenesStore((s) => s.items);
  const setItems = useScenesStore((s) => s.setItems);

  /* 首屏只取第一页，后续滚动追加 */
  useEffect(() => {
    let active = true;
    void Promise.all([
      getMyAgents({ page: 1, pageSize: PAGE_SIZE }).catch(() => null),
      getMyCreatedSkills({ page: 1, pageSize: PAGE_SIZE }).catch(() => null),
    ])
      .then(([agentResponse, skillResponse]) => {
        if (!active) return;
        const agentRows = agentResponse?.data?.data ?? [];
        const skillRows = skillResponse?.data?.data ?? [];
        setItems([
          ...agentRows.map(toSceneItem),
          ...skillRows.map(toSkillSceneItem),
        ]);
        setAgentPage(1);
        setSkillPage(1);
        setAgentHasMore(
          PAGE_SIZE < (agentResponse?.data?.total ?? agentRows.length),
        );
        setSkillHasMore(
          PAGE_SIZE < (skillResponse?.data?.total ?? skillRows.length),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setItems]);

  const loadMore = async () => {
    if (loadingMore || (!agentHasMore && !skillHasMore)) return;
    setLoadingMore(true);
    try {
      if (agentHasMore) {
        const nextPage = agentPage + 1;
        const response = await getMyAgents({
          page: nextPage,
          pageSize: PAGE_SIZE,
        });
        const rows = response.data?.data ?? [];
        const current = useScenesStore.getState().items;
        const known = new Set(current.map((item) => item.id));
        setItems([
          ...current,
          ...rows.map(toSceneItem).filter((item) => !known.has(item.id)),
        ]);
        setAgentPage(nextPage);
        setAgentHasMore(
          nextPage * PAGE_SIZE < (response.data?.total ?? current.length + rows.length),
        );
      } else if (skillHasMore) {
        const nextPage = skillPage + 1;
        const response = await getMyCreatedSkills({
          page: nextPage,
          pageSize: PAGE_SIZE,
        });
        const rows = response.data?.data ?? [];
        const current = useScenesStore.getState().items;
        const known = new Set(current.map((item) => item.id));
        setItems([
          ...current,
          ...rows
            .map(toSkillSceneItem)
            .filter((item) => !known.has(item.id)),
        ]);
        setSkillPage(nextPage);
        setSkillHasMore(
          nextPage * PAGE_SIZE < (response.data?.total ?? current.length + rows.length),
        );
      }
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || loading || (!agentHasMore && !skillHasMore)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  });

  const goCreate = () => navigate("/scenes/create");
  const goEdit = (id: number) => navigate(`/scenes/create?id=${id}`);
  const remove = async (id: number) => {
    await deleteMyAgent(id);
    setItems(items.filter((item) => item.id !== id));
    message.success("删除成功");
  };

  const visible = useMemo(() => {
    let list = items;
    if (category !== "all") {
      const map = { role: 1, plot: 2, skill: 3 } as const;
      list = list.filter((i) => i.category === map[category]);
    }
    const kw = keyword.trim().toLowerCase();
    if (kw) {
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(kw) ||
          i.description.toLowerCase().includes(kw),
      );
    }
    return list;
  }, [items, category, keyword]);

  const counts = useMemo(() => {
    const c = { all: items.length, role: 0, plot: 0, skill: 0 };
    items.forEach((i) => {
      if (i.category === 1) c.role++;
      else if (i.category === 2) c.plot++;
      else if (i.category === 3) c.skill++;
    });
    return c;
  }, [items]);

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        {/* ───── 顶部 ───── */}
        <header className="mb-6 flex items-end justify-between gap-6 sm:mb-8">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-(--color-text-primary)">
              我的创作
            </h1>
            <p className="mt-1 text-[12.5px] text-(--color-text-secondary)">
              {items.length} 个作品
            </p>
          </div>

          <button
            type="button"
            onClick={goCreate}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-(--color-surface-muted) px-3.5 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <Plus className="size-3.5" />
            创建
          </button>
        </header>

        {/* ───── 工具栏 ───── */}
        <div className="mb-6 flex flex-col items-stretch gap-3 border-b border-(--color-border) pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          {/* 分类 */}
          <nav className="scrollbar-none -mx-1 flex items-center gap-1 overflow-x-auto px-1 sm:mx-0 sm:px-0">
            {TABS.map(({ key, label, icon }) => {
              const active = category === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(key)}
                  className={
                    "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12.5px] transition-colors " +
                    (active
                      ? "text-(--color-text-primary)"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)")
                  }
                >
                  {icon}
                  <span>{label}</span>
                  <span
                    className={
                      "text-[10.5px] tabular-nums " +
                      (active
                        ? "text-(--color-accent-text)"
                        : "text-(--color-text-secondary)")
                    }
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* 搜索 */}
          <div className="relative w-full sm:w-48">
            <Search className="pointer-events-none absolute left-0 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索"
              className="h-7 w-full border-b border-transparent bg-transparent pl-5 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)"
            />
          </div>
        </div>

        {/* ───── 内容 ───── */}
        {loading ? (
          <Skeleton />
        ) : visible.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((item) => (
              <Card
                key={item.id}
                item={item}
                onClick={() => navigate(`/chat/new?agent=${item.id}`)}
                onEdit={() => goEdit(item.id)}
                onDelete={() => void remove(item.id)}
              />
            ))}
          </div>
        ) : (
          <Empty keyword={keyword} onAction={goCreate} />
        )}
        <div ref={loadMoreRef} className="h-1" aria-hidden="true" />
        {loadingMore && (
          <div className="py-6 text-center text-[11.5px] text-(--color-text-secondary)">
            加载更多创作…
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── 卡片 ───────── */

function Card({
  item,
  onClick,
  onEdit,
  onDelete,
}: {
  item: SceneItem;
  onClick: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const hue = item.name ? (item.name.charCodeAt(0) * 7) % 360 : 200;
  const auditStatus =
    item.auditStatus === 1
      ? { label: "已通过", className: "bg-emerald-500/85 text-white" }
      : item.auditStatus === -1
        ? { label: "已拒绝", className: "bg-red-500/85 text-white" }
        : { label: "待审核", className: "bg-amber-500/85 text-white" };

  return (
    <div onClick={onClick} className="group cursor-pointer">
      {/* 封面 */}
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-(--color-surface-muted)">
        {item.image ? (
          <img
            src={item.image}
            alt=""
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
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

        {/* 分类标签 */}
        <span className="absolute left-2.5 top-2.5 rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90">
          {item.categoryName || LABEL[item.category]}
        </span>

        <span
          className={`absolute right-2.5 top-2.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium backdrop-blur-md ${auditStatus.className}`}
        >
          {auditStatus.label}
        </span>

        {/* hover 操作浮层 */}
        <div className="absolute inset-0 flex items-end justify-end gap-1 bg-gradient-to-t from-black/70 via-black/0 to-black/0 p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <IconBtn title="编辑" onClick={onEdit}>
            <Pencil className="size-3.5" />
          </IconBtn>
          <IconBtn title="删除" danger onClick={onDelete}>
            <Trash2 className="size-3.5" />
          </IconBtn>
        </div>
      </div>

      {/* 信息 */}
      <div className="mt-2.5 px-0.5">
        <h3 className="truncate text-[13px] font-medium text-(--color-text-primary)">
          {item.name}
        </h3>
        <p className="mt-0.5 truncate text-[11.5px] text-(--color-text-secondary)">
          {item.description || "暂无描述"}
        </p>
        <div className="mt-1.5 flex items-center gap-1 text-[10.5px] text-(--color-text-secondary)">
          <MessageCircle className="size-3" />
          <span className="tabular-nums">{item.useCount}</span>
        </div>
      </div>
    </div>
  );
}

function IconBtn({
  title,
  danger,
  onClick,
  children,
}: {
  title: string;
  danger?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={
        "flex size-7 items-center justify-center rounded-md text-white backdrop-blur-sm transition-colors " +
        (danger
          ? "bg-black/40 hover:bg-red-500/80"
          : "bg-black/40 hover:bg-black/70")
      }
    >
      {children}
    </button>
  );
}

/* ───────── 骨架 ───────── */

function Skeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[4/5] w-full rounded-xl bg-(--color-surface-muted)" />
          <div className="mt-2.5 h-3 w-2/3 rounded bg-(--color-surface-muted)" />
          <div className="mt-1.5 h-3 w-full rounded bg-(--color-surface-muted)" />
        </div>
      ))}
    </div>
  );
}

/* ───────── 空状态 ───────── */

function Empty({
  keyword,
  onAction,
}: {
  keyword: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-32 text-center">
      <p className="text-[13px] text-(--color-text-secondary)">
        {keyword ? "没有找到匹配的创作" : "还没有创作"}
      </p>
      <button
        type="button"
        onClick={onAction}
        className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-(--color-surface-muted) px-3.5 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:bg-(--color-sidebar-hover)"
      >
        <Plus className="size-3.5" />
        开始创作
      </button>
    </div>
  );
}
