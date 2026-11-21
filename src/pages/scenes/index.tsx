import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  ChevronDown,
  ImageIcon,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Swords,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { LABEL, useScenesStore, type SceneItem } from "@/stores/scenesStore";
import {
  cancelMyCreatedAgent,
  cancelMyCreatedSkill,
  deleteMyAgent,
  getMyCreatedSkills,
  getMyAgents,
  submitMyCreatedAgent,
  submitMyCreatedSkill,
  type CreatedSkill,
  type MyAgent,
} from "@/services/api/client-characters";
import { skillCategoryLabel } from "@/services/capability-label";
import { message } from "@/components/ui/message";
import { attachUrl } from "@/utils/attach";
import SceneDetailModal from "./components/SceneDetailModal";

/* ───────── 类型 ───────── */

type CategoryKey = "all" | "role" | "plot" | "skill";

const TABS: { key: CategoryKey; label: string; icon: React.ReactNode }[] = [
  { key: "all", label: "全部", icon: null },
  { key: "role", label: "角色", icon: <User className="size-3.5" /> },
  { key: "plot", label: "剧情", icon: <BookOpen className="size-3.5" /> },
  { key: "skill", label: "技能", icon: <Swords className="size-3.5" /> },
];

const PAGE_SIZE = 12;

/** 技能来源筛选 */
type SkillOrigin = "user" | "agent";

const SKILL_ORIGINS: { key: SkillOrigin; label: string }[] = [
  { key: "user", label: "我创建" },
  { key: "agent", label: "Agent 创建" },
];

function toSceneItem(agent: MyAgent): SceneItem {
  return {
    id: agent.id,
    name: agent.name,
    categoryName: agent.category_name ?? "",
    description: agent.description ?? "",
    gender: agent.gender ?? "",
    avatar: agent.avatar ? attachUrl(agent.avatar) : undefined,
    cover: agent.cover ? attachUrl(agent.cover) : undefined,
    image:
      agent.cover || agent.avatar
        ? attachUrl(agent.cover || agent.avatar || "")
        : undefined,
    category: (agent.category === 2 ? 2 : agent.category === 3 ? 3 : 1),
    useCount: 0,
    auditStatus: agent.audit_status,
    auditReason: agent.audit_reason ?? "",
    identity: agent.identity,
    personality: agent.personality,
    storySetting: agent.story_setting,
    userSetting: agent.user_setting,
    narration: agent.narration,
    openingLines: agent.opening_lines,
    tags:
      agent.tags?.length
        ? agent.tags
        : agent.category_name
          ? [agent.category_name]
          : [],
    participantAgentIds: agent.participant_agent_ids,
    participantAgents: agent.participant_agents,
    prompt: agent.system_prompt,
  };
}

function toSkillSceneItem(skill: CreatedSkill): SceneItem {
  const category = (skill.category ?? "").trim();
  return {
    id: skill.skill_id,
    name: skill.name,
    display_name: skill.display_name,
    call_name: skill.call_name,
    categoryName: category ? skillCategoryLabel(category) : "技能",
    description: skill.description ?? skill.remark ?? "",
    // Skill 没有封面，列表用统一占位图，不展示 icon 作为封面
    image: undefined,
    category: 3,
    useCount: skill.installed_count ?? 0,
    auditStatus: skill.audit_status,
    auditReason: skill.audit_reason ?? "",
    skillCategory: category,
    version: skill.version,
    triggers: skill.tags ?? [],
    prompt: skill.body ?? "",
    importSource: "custom",
    skillOrigin: skill.origin ?? (skill.created_by_agent_id ? "agent" : "user"),
    canSubmit:
      skill.can_submit ??
      ((skill.origin ?? (skill.created_by_agent_id ? "agent" : "user")) ===
        "user" &&
        (skill.audit_status === -2 || skill.audit_status === -1)),
  };
}

/* ───────── 主页面 ───────── */

export default function Scenes() {
  const navigate = useNavigate();

  /** 「创建」入口：角色 / 剧情与扩展分两个页面 */
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!createMenuRef.current?.contains(event.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCreateMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [createMenuOpen]);

  const [category, setCategory] = useState<CategoryKey>("all");
  // 默认只加载用户自己创建的技能；Agent 创建的技能切到对应筛选才显示
  const [skillOrigin, setSkillOrigin] = useState<SkillOrigin>("user");
  const [detailItem, setDetailItem] = useState<SceneItem | null>(null);
  /** 自己创建的角色 id → 头像/名称，用于详情里补全参与角色 */
  const roleDirectoryRef = useRef(
    new Map<number, { id: number; name: string; avatar?: string }>(),
  );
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
  const updateItem = useScenesStore((s) => s.updateItem);

  /* 首屏只取第一页，后续滚动追加 */
  useEffect(() => {
    // 详情需要显示参与角色的头像与名称：先缓存一份自己创建的角色
    void getMyAgents({ page: 1, pageSize: 200 })
      .then((response) => {
        const map = new Map<
          number,
          { id: number; name: string; avatar?: string }
        >();
        (response.data?.data ?? [])
          .filter((agent) => agent.category === 1)
          .forEach((agent) => {
            map.set(agent.id, {
              id: agent.id,
              name: agent.name,
              avatar: agent.avatar,
            });
          });
        roleDirectoryRef.current = map;

        setDetailItem((current) => {
          if (!current || current.category !== 2) return current;
          const ids = current.participantAgentIds ?? [];
          if (ids.length === 0) return current;
          const byId = new Map(
            (current.participantAgents ?? []).map((item) => [item.id, item]),
          );
          ids.forEach((id) => {
            const found = map.get(id);
            if (found && !byId.has(id)) byId.set(id, found);
          });
          return { ...current, participantAgents: Array.from(byId.values()) };
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getMyAgents({ page: 1, pageSize: PAGE_SIZE }).catch(() => null),
      getMyCreatedSkills({ page: 1, pageSize: PAGE_SIZE, origin: "user" }).catch(() => null),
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
          origin: skillOrigin,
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

  /* 技能来源切换：服务端按 origin 重新取第一页，替换列表中的技能 */
  const changeSkillOrigin = async (origin: SkillOrigin) => {
    if (origin === skillOrigin) return;
    setSkillOrigin(origin);
    try {
      const response = await getMyCreatedSkills({
        page: 1,
        pageSize: PAGE_SIZE,
        origin,
      });
      const rows = response?.data?.data ?? [];
      const current = useScenesStore
        .getState()
        .items.filter((item) => item.category !== 3);
      setItems([...current, ...rows.map(toSkillSceneItem)]);
      setSkillPage(1);
      setSkillHasMore(PAGE_SIZE < (response?.data?.total ?? rows.length));
    } catch {
      message.error("技能加载失败，请稍后重试");
    }
  };

  /* 切回「全部 / 角色 / 剧情」时，技能恢复为用户创建，避免 Agent 技能混进全部 */
  const changeCategory = (key: CategoryKey) => {
    setCategory(key);
    if (key !== "skill" && skillOrigin === "agent") {
      void changeSkillOrigin("user");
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

  const goCreate = () => navigate("/scenes/create?type=role");
  const goEdit = (id: number, category?: number) => navigate(`/scenes/create?id=${id}&type=${category === 2 ? "plot" : "role"}`);
  const remove = async (id: number) => {
    await deleteMyAgent(id);
    setItems(items.filter((item) => item.id !== id));
    message.success("删除成功");
  };

  /* 用户主动上传 Skill：上传后才进入审核 */
  const submitSkill = async (id: number) => {
    try {
      const response = await submitMyCreatedSkill(id);
      if (response.status !== 200) {
        throw new Error(response.info || "提交失败");
      }
      updateItem(id, { auditStatus: 0, canSubmit: false });
      message.success("已提交审核");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "提交失败");
    }
  };

  /* 打开详情：剧情用自己创建的角色补全参与角色头像与名称 */
  const openDetail = (item: SceneItem) => {
    let next = item;
    if (item.category === 2) {
      const ids = item.participantAgentIds ?? [];
      if (ids.length > 0) {
        const byId = new Map(
          (item.participantAgents ?? []).map((participant) => [
            participant.id,
            participant,
          ]),
        );
        ids.forEach((id) => {
          const found = roleDirectoryRef.current.get(id);
          if (found && !byId.has(id)) byId.set(id, found);
        });
        next = { ...item, participantAgents: Array.from(byId.values()) };
      }
    }
    setDetailItem(next);
  };

  /* 提交审核：被驳回的创作重新提交、草稿技能上传 */
  const [reviewBusy, setReviewBusy] = useState(false);
  const submitReview = async (item: SceneItem) => {
    if (reviewBusy) return;
    setReviewBusy(true);
    try {
      const response =
        item.category === 3
          ? await submitMyCreatedSkill(item.id)
          : await submitMyCreatedAgent(item.id);
      if (response.status !== 200) {
        throw new Error(response.info || "提交失败");
      }
      updateItem(item.id, {
        auditStatus: 0,
        auditReason: "",
        canSubmit: false,
      });
      setDetailItem((current) =>
        current && current.id === item.id
          ? {
              ...current,
              auditStatus: 0,
              auditReason: "",
              canSubmit: false,
            }
          : current,
      );
      message.success("已提交审核");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "提交失败");
    } finally {
      setReviewBusy(false);
    }
  };

  /* 取消审核：退回未提交状态 */
  const cancelReview = async (item: SceneItem) => {
    if (reviewBusy) return;
    setReviewBusy(true);
    try {
      const response =
        item.category === 3
          ? await cancelMyCreatedSkill(item.id)
          : await cancelMyCreatedAgent(item.id);
      if (response.status !== 200) {
        throw new Error(response.info || "取消审核失败");
      }
      updateItem(item.id, {
        auditStatus: -2,
        auditReason: "",
        canSubmit: true,
      });
      setDetailItem((current) =>
        current && current.id === item.id
          ? {
              ...current,
              auditStatus: -2,
              auditReason: "",
              canSubmit: true,
            }
          : current,
      );
      message.success("已取消审核");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "取消审核失败");
    } finally {
      setReviewBusy(false);
    }
  };

  const visible = useMemo(() => {
    let list = items;
    // 「我创建」模式下任何 tab 都不展示 Agent 创建的技能
    if (skillOrigin === "user") {
      list = list.filter(
        (i) => !(i.category === 3 && i.skillOrigin === "agent"),
      );
    }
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
      <div className="mx-auto w-full max-w-[1320px] px-[clamp(16px,2.4vw,40px)] pt-[clamp(20px,3vw,34px)] pb-16">
        {/* ───── 页头 ───── */}
        <header className="mb-6 flex flex-wrap items-end justify-between gap-5 border-b border-(--color-border) pb-5">
          <div className="min-w-0">
            <h1 className="m-0 text-[clamp(26px,2.4vw,34px)] leading-[1.1] font-semibold tracking-[-0.03em]">
              我的创作
            </h1>
            <p className="mt-2 max-w-[62ch] text-[13px] leading-6 text-(--color-text-secondary)">
              角色、剧情和技能扩展都收在这里；点开一件继续打磨，或者从右上角新建。
            </p>
          </div>

          <div ref={createMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={createMenuOpen}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-(--color-accent-strong) px-5 text-[13px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
            >
              <Plus className="size-4" />
              新建创作
              <ChevronDown
                className={`size-3.5 transition-transform ${createMenuOpen ? "rotate-180" : ""}`}
              />
            </button>

            {createMenuOpen && (
              <div
                role="menu"
                className="absolute top-full right-0 z-30 mt-2 w-64 overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-1.5 shadow-[var(--shadow-panel)]"
              >
                <CreateMenuItem
                  icon={User}
                  title="创建角色"
                  description="可对话的 AI 人格"
                  onSelect={() => {
                    setCreateMenuOpen(false);
                    navigate("/scenes/create?type=role");
                  }}
                />
                <CreateMenuItem
                  icon={BookOpen}
                  title="创建剧情"
                  description="带世界观的互动故事"
                  onSelect={() => {
                    setCreateMenuOpen(false);
                    navigate("/scenes/create?type=plot");
                  }}
                />
                <CreateMenuItem
                  icon={Swords}
                  title="扩展"
                  description="可安装的技能，给 Agent 增加方法"
                  onSelect={() => {
                    setCreateMenuOpen(false);
                    navigate("/extensions/create?from=scenes");
                  }}
                />
              </div>
            )}
          </div>
        </header>

        {/* ───── 工具栏 ───── */}
        <div className="mb-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="创作类型"
            className="inline-flex w-fit items-center gap-1 rounded-full border border-(--color-border) bg-(--color-surface-muted)/60 p-1"
          >
            {TABS.map(({ key, label }) => {
              const active = category === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => changeCategory(key)}
                  className={
                    "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] whitespace-nowrap transition-colors " +
                    (active
                      ? "bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-[0_1px_2px_rgba(16,24,40,0.08)]"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)")
                  }
                >
                  {label}
                  <span
                    className={
                      "tabular-nums " +
                      (active ? "text-(--color-accent-text)" : "text-(--color-text-secondary)")
                    }
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {category === "skill" && (
              <div className="inline-flex items-center gap-0.5 rounded-full border border-(--color-border) bg-(--color-bg-secondary) p-1">
                {SKILL_ORIGINS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void changeSkillOrigin(key)}
                    className={
                      "h-7 shrink-0 cursor-pointer rounded-full px-3 text-[12px] transition-colors " +
                      (skillOrigin === key
                        ? "bg-(--color-surface-muted) font-medium text-(--color-text-primary)"
                        : "text-(--color-text-secondary) hover:text-(--color-text-primary)")
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <label className="relative block w-full sm:w-60">
              <span className="sr-only">搜索创作</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索名称或描述"
                className="h-10 w-full rounded-full border border-(--color-border) bg-(--color-bg-secondary) pr-3 pl-9 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/55"
              />
            </label>
          </div>
        </div>

        {/* ───── 卡片网格 ───── */}
        {loading ? (
          <Skeleton />
        ) : visible.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {/* 新建入口，作为网格的第一张卡 */}
            <button
              type="button"
              onClick={goCreate}
              className="group flex cursor-pointer flex-col text-left"
            >
              <span className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-secondary) transition-colors group-hover:border-(--color-accent)/50 group-hover:text-(--color-accent-text)">
                <span className="grid size-11 place-items-center rounded-full bg-(--color-accent)/10 text-(--color-accent-text) transition-transform group-hover:scale-105">
                  <Plus className="size-5" />
                </span>
                <span className="text-[12.5px] font-medium">新建创作</span>
              </span>
              <span className="mt-3 block text-[14px] font-semibold text-(--color-text-primary)">
                从一张白纸开始
              </span>
              <span className="mt-1 block text-[12px] leading-5 text-(--color-text-secondary)">
                角色、剧情，或者一个可安装的技能扩展
              </span>
            </button>

            {visible.map((item) => (
              <Card
                key={item.id}
                item={item}
                onClick={() => openDetail(item)}
                onEdit={() =>
                  item.category === 3
                    ? navigate(`/extensions/create?id=${item.id}&from=scenes`)
                    : goEdit(item.id, item.category)
                }
                onDelete={() => void remove(item.id)}
                onUpload={() => void submitSkill(item.id)}
              />
            ))}
          </div>
        ) : (
          <Empty
            keyword={keyword}
            onAction={goCreate}
            onPlot={() => navigate("/scenes/create?type=plot")}
            onExtension={() => navigate("/extensions/create?from=scenes")}
          />
        )}

        <div ref={loadMoreRef} className="h-1" aria-hidden="true" />
        {loadingMore && (
          <div className="py-8 text-center text-[12px] text-(--color-text-secondary)">
            加载更多创作…
          </div>
        )}
      </div>

      <SceneDetailModal
        item={detailItem}
        submitting={reviewBusy}
        onSubmit={(item) => void submitReview(item)}
        onCancel={(item) => void cancelReview(item)}
        onClose={() => setDetailItem(null)}
        onStartChat={(item) => {
          setDetailItem(null);
          navigate(`/chat/new?agent=${item.id}`);
        }}
      />
    </div>
  );
}

/* ───────── 卡片 ───────── */

function Card({
  item,
  onClick,
  onEdit,
  onDelete,
  onUpload,
}: {
  item: SceneItem;
  onClick: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onUpload: () => void;
}) {
  const hue = item.name ? (item.name.charCodeAt(0) * 7) % 360 : 200;
  const isAgentSkill = item.category === 3 && item.skillOrigin === "agent";
  const audit =
    isAgentSkill
      ? { label: "Agent 创建", tone: "bg-blue-500/12 text-blue-600 dark:text-blue-400" }
      : item.auditStatus === -2
        ? { label: "未上传", tone: "bg-slate-500/12 text-slate-600 dark:text-slate-300" }
        : item.auditStatus === 1
          ? { label: "已通过", tone: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" }
          : item.auditStatus === -1
            ? { label: "已拒绝", tone: "bg-red-500/12 text-red-600 dark:text-red-400" }
            : { label: "待审核", tone: "bg-amber-500/12 text-amber-600 dark:text-amber-400" };

  return (
    <article onClick={onClick} className="group cursor-pointer">
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-muted)">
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
              background: `linear-gradient(160deg, color-mix(in srgb, hsl(${hue} 45% 60%) 20%, var(--color-surface-muted)), color-mix(in srgb, hsl(${(hue + 40) % 360} 50% 60%) 12%, var(--color-surface-muted)))`,
            }}
          >
            {item.category === 3 ? (
              <Swords className="size-7 text-(--color-text-secondary)" strokeWidth={1.6} />
            ) : (
              <ImageIcon className="size-7 text-(--color-text-secondary)" strokeWidth={1.6} />
            )}
          </div>
        )}

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="rounded-full bg-black/35 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
            {item.categoryName || LABEL[item.category]}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium backdrop-blur-sm ${audit.tone}`}
          >
            <span className="size-1.5 rounded-full bg-current" aria-hidden />
            {audit.label}
          </span>
        </div>

        <div className="absolute inset-0 flex items-end justify-end gap-1.5 bg-gradient-to-t from-black/55 via-black/0 to-black/0 p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
          {item.canSubmit && (
            <IconBtn title="上传审核" onClick={onUpload}>
              <Upload className="size-3.5" />
            </IconBtn>
          )}
          <IconBtn title="编辑" onClick={onEdit}>
            <Pencil className="size-3.5" />
          </IconBtn>
          <IconBtn title="删除" danger onClick={onDelete}>
            <Trash2 className="size-3.5" />
          </IconBtn>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="m-0 truncate text-[14px] font-semibold text-(--color-text-primary)">
            {item.name}
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-(--color-text-secondary)">
            <MessageCircle className="size-3" />
            {item.useCount}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 min-h-9 text-[12px] leading-[1.6] text-(--color-text-secondary)">
          {item.description || "暂无描述"}
        </p>
      </div>
    </article>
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
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={
        "flex size-8 cursor-pointer items-center justify-center rounded-full text-white backdrop-blur-sm transition-colors " +
        (danger ? "bg-black/45 hover:bg-red-500/85" : "bg-black/45 hover:bg-black/75")
      }
    >
      {children}
    </button>
  );
}

/* ───────── 骨架 ───────── */

function Skeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[4/5] w-full rounded-2xl bg-(--color-surface-muted)" />
          <div className="mt-3 h-3 w-2/3 rounded bg-(--color-surface-muted)" />
          <div className="mt-2 h-3 w-full rounded bg-(--color-surface-muted)" />
        </div>
      ))}
    </div>
  );
}

/* ───────── 空状态 ───────── */

function Empty({
  keyword,
  onAction,
  onPlot,
  onExtension,
}: {
  keyword: string;
  onAction: () => void;
  onPlot: () => void;
  onExtension: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) px-6 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-(--color-accent)/10 text-(--color-accent-text)">
        <Swords className="size-5" />
      </span>
      <p className="mt-4 text-[14px] font-semibold text-(--color-text-primary)">
        {keyword ? "没有找到匹配的创作" : "还没有创作"}
      </p>
      <p className="mt-1.5 max-w-[44ch] text-[12.5px] leading-6 text-(--color-text-secondary)">
        {keyword
          ? "换个关键词，或者把分类切回「全部」再看看。"
          : "先做一个角色或一段剧情，它们会出现在这里，随时可以回来继续写。"}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onAction}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-(--color-accent-strong) px-4 text-[12.5px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
        >
          <Plus className="size-3.5" />
          创建角色
        </button>
        <button
          type="button"
          onClick={onPlot}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) px-4 text-[12.5px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
        >
          <BookOpen className="size-3.5" />
          创建剧情
        </button>
        <button
          type="button"
          onClick={onExtension}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) px-4 text-[12.5px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
        >
          <Swords className="size-3.5" />
          新建扩展
        </button>
      </div>
    </div>
  );
}

/* ───────── 创建菜单项 ───────── */

function CreateMenuItem({
  icon: Icon,
  title,
  description,
  onSelect,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors hover:bg-(--color-surface-muted)"
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent-text)">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium text-(--color-text-primary)">
          {title}
        </span>
        <span className="mt-0.5 block text-[11px] leading-relaxed text-(--color-text-secondary)">
          {description}
        </span>
      </span>
    </button>
  );
}




