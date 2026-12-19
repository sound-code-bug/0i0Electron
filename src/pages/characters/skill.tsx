import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  Check,
  Code2,
  Database,
  Download,
  FileText,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Power,
  Search,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { formatCount, skillCallName, skillLabel, type Skill } from "@/services/skill-catalog";
import { skillIconUrl } from "@/services/skill-icon";
import {
  findLocalFeaturedSkill,
  isLocalFeaturedSkill,
} from "@/services/local-featured-skills";
import { saveLocalSkill, deleteLocalSkill, refreshLocalSkillRegistry } from "@/services/local-skills";
import { getActiveSkillUserUid } from "@/services/local-skill-identity";
import { extensionCategoryLabel } from "@/services/capability-label";
import {
  getInstalledClientTools,
  getMySkills,
  installClientTool,
  installSkill,
  toggleSkill,
  uninstallClientTool,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { loadCustomToolRegistry } from "@/services/custom-tool-registry";
import { attachUrl } from "@/utils/attach";

type ExtensionFilter = "all" | "skill" | "tool";
type SortKey = "default" | "hot" | "latest";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  text: FileText,
  code: Code2,
  data: Database,
  image: ImageIcon,
  search: Search,
  system: Terminal,
  knowledge: Sparkles,
  reasoning: Power,
  web: Globe2,
  desktop: Terminal,
  content: FileText,
  communication: Users,
  automation: Power,
  media: ImageIcon,
  design: Palette,
  writing: FileText,
  analytics: Database,
  research: Search,
  efficiency: Sparkles,
};

const CATEGORY_LABELS: Record<string, string> = {
  writing: "写作",
  efficiency: "效率",
  research: "调研",
  analytics: "数据分析",
  knowledge: "知识检索",
  code: "代码",
  data: "数据",
  text: "文本",
  search: "检索",
  system: "系统",
  media: "媒体",
  image: "图像",
  design: "设计",
  web: "网页",
  desktop: "桌面",
  automation: "自动化",
  communication: "沟通",
  content: "内容",
  reasoning: "推理",
};

/** 彩色图标的浅色底，按分类轮换 */
const SHELF_TONES = [
  "linear-gradient(140deg, #eef7f0 0%, #e3f1e8 100%)",
  "linear-gradient(140deg, #eaf1fb 0%, #dee9f8 100%)",
  "linear-gradient(140deg, #f3eefb 0%, #e9e0f7 100%)",
  "linear-gradient(140deg, #fff2e8 0%, #fbe7d6 100%)",
  "linear-gradient(140deg, #f2f5f8 0%, #e5ebf0 100%)",
];

function toneFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return SHELF_TONES[hash % SHELF_TONES.length];
}

function categoryLabel(type: Skill["extension_type"], category?: string) {
  const key = (category ?? "").toLowerCase();
  return CATEGORY_LABELS[key] || extensionCategoryLabel(type, category) || key || "其他";
}
function categoryIcon(category?: string) {
  return CATEGORY_ICONS[(category ?? "").toLowerCase()] ?? Sparkles;
}

/** 分类图标 / 图片，统一在此渲染，避免三处各写一遍 */
function ExtensionGlyph({
  skill,
  className,
  iconClassName,
  tinted = false,
}: {
  skill: Skill;
  className: string;
  iconClassName: string;
  tinted?: boolean;
}) {
  const icon = skillIconUrl(skill);
  const CategoryIcon = categoryIcon(skill.category);
  return (
    <span
      className={className}
      style={
        tinted
          ? { background: toneFor(skill.category?.trim() || String(skill.id)) }
          : undefined
      }
    >
      {icon ? (
        <img src={attachUrl(icon)} alt="" className="size-[64%] object-contain" loading="lazy" />
      ) : (
        <CategoryIcon className={iconClassName} strokeWidth={1.7} />
      )}
    </span>
  );
}

/** 左栏分类项 */
function CategoryNavItem({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={`flex h-8 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] transition-colors ${
        active
          ? "bg-(--color-surface-muted) font-semibold text-(--color-text-primary)"
          : "text-(--color-text-secondary) hover:bg-(--color-surface-muted)/70 hover:text-(--color-text-primary)"
      }`}
    >
      <span className="truncate">{label}</span>
      <span
        className={`shrink-0 text-[11px] tabular-nums ${
          active ? "font-medium text-(--color-accent-text)" : "text-(--color-text-secondary)/70"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

export function SkillsView({ skills }: { skills: Skill[] }) {
  const navigate = useNavigate();
  const [installSnapshot, setInstallSnapshot] = useState<{
    skills: Set<number>;
    tools: Set<number>;
  }>({ skills: new Set(), tools: new Set() });
  const [localInstalled, setLocalInstalled] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<ExtensionFilter>("skill");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<SortKey>("default");

  const reloadInstalled = () =>
    Promise.all([
      getMySkills().catch(() => null),
      getInstalledClientTools().catch(() => null),
      (async () => {
        const uid = getActiveSkillUserUid();
        const api = typeof window === "undefined" ? undefined : window.skillTools;
        if (!uid || !api?.getRegistry) return [] as number[];
        try {
          const result = await api.getRegistry(uid);
          return (result.data?.entries ?? [])
            .filter(
              (entry) =>
                entry.status === "available" &&
                isLocalFeaturedSkill(Number(entry.id)),
            )
            .map((entry) => Number(entry.id));
        } catch {
          return [] as number[];
        }
      })(),
    ])
      .then(([skillResponse, toolResponse, localIds]) => {
        setInstallSnapshot({
          skills: new Set(
            (skillResponse?.data?.data ?? [])
              .filter((item) => item.is_enabled)
              .map((item) => item.skill_id),
          ),
          tools: new Set(
            (toolResponse?.data?.data ?? [])
              .filter((item) => item.is_enabled)
              .map((item) => item.tool_id),
          ),
        });
        setLocalInstalled(new Set(localIds));
      })
      .catch(() => {
        setInstallSnapshot({ skills: new Set(), tools: new Set() });
        setLocalInstalled(new Set());
      });

  useEffect(() => {
    void reloadInstalled();
  }, []);

  const toggleInstall = async (extension: Skill) => {
    const isTool = extension.extension_type === "tool";
    // 本地精选技能直接写入/移除本地 skills 目录，AI 可通过注册表加载。
    if (isLocalFeaturedSkill(extension.id)) {
      const installed = localInstalled.has(extension.id);
      try {
        if (installed) {
          const deleteError = await deleteLocalSkill(extension.id);
          if (deleteError) throw new Error(deleteError);
          await refreshLocalSkillRegistry();
        } else {
          const featured = findLocalFeaturedSkill(extension.id);
          if (!featured) throw new Error("技能定义不存在");
          const result = await saveLocalSkill({
            skillId: featured.id,
            name: featured.name,
            description: featured.description,
            whenToUse: featured.whenToUse,
            category: featured.category,
            version: featured.version,
            body: featured.body,
            tags: featured.tags,
            source: "featured",
          });
          if (result.error) throw new Error(result.error);
          await refreshLocalSkillRegistry();
        }
        await reloadInstalled();
        message.success(installed ? "技能已卸载" : "技能安装成功");
      } catch (error) {
        message.error(error instanceof Error ? error.message : "操作失败");
      }
      return;
    }
    const installed = isTool
      ? installSnapshot.tools.has(extension.id)
      : installSnapshot.skills.has(extension.id);
    try {
      if (isTool) {
        if (installed) await uninstallClientTool(extension.id);
        else await installClientTool(extension.id);
        await Promise.all([reloadInstalled(), loadCustomToolRegistry()]);
        message.success(installed ? "工具扩展已卸载" : "工具扩展已安装");
        return;
      }
      let localSaveError = "";
      if (installed) {
        const result = await toggleSkill(extension.id, false);
        localSaveError = result.data?.local_save_error || "";
      } else {
        const result = await installSkill(extension.id);
        localSaveError = result.data?.local_save_error || "";
      }
      await reloadInstalled();
      if (localSaveError) {
        message.warning(
          installed
            ? `服务器已停用，但本地技能目录移除失败：${localSaveError}`
            : `服务器已安装，但本地技能目录创建失败：${localSaveError}`,
        );
        return;
      }
      message.success(installed ? "技能已卸载" : "技能安装成功");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "操作失败");
    }
  };

  const isInstalled = (skill: Skill) =>
    isLocalFeaturedSkill(skill.id)
      ? localInstalled.has(skill.id)
      : skill.extension_type === "tool"
        ? installSnapshot.tools.has(skill.id)
        : installSnapshot.skills.has(skill.id);

  /** 当前类型下可用的扩展（草稿不进这个页面） */
  const scoped = useMemo(
    () =>
      skills.filter((skill) => {
        if (skill.publish_status === "draft") return false;
        return filter === "tool"
          ? skill.extension_type === "tool"
          : skill.extension_type !== "tool";
      }),
    [skills, filter],
  );

  const categories = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const skill of scoped) {
      const key = skill.category?.trim() || "other";
      const label = categoryLabel(skill.extension_type, skill.category);
      const current = map.get(key);
      if (current) current.count += 1;
      else map.set(key, { key, label, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [scoped]);

  const visible = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = scoped.filter((skill) => {
      if (category !== "all" && (skill.category?.trim() || "other") !== category)
        return false;
      if (!kw) return true;
      return [skillLabel(skill), skillCallName(skill), skill.description, skill.remark]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(kw));
    });
    if (sort === "hot")
      return [...list].sort(
        (a, b) => (b.installed_count ?? 0) - (a.installed_count ?? 0),
      );
    if (sort === "latest") return [...list].sort((a, b) => b.id - a.id);
    return list;
  }, [scoped, keyword, category, sort]);

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: "default", label: "综合" },
    { key: "hot", label: "最热" },
    { key: "latest", label: "最新" },
  ];

  const typeTabs: { key: ExtensionFilter; label: string; count: number }[] = [
    {
      key: "skill",
      label: "技能",
      count: skills.filter(
        (skill) =>
          skill.extension_type !== "tool" && skill.publish_status !== "draft",
      ).length,
    },
    {
      key: "tool",
      label: "工具",
      count: skills.filter(
        (skill) =>
          skill.extension_type === "tool" && skill.publish_status !== "draft",
      ).length,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[188px_minmax(0,1fr)] lg:gap-8">
      {/* 左：分类目录 */}
      <aside className="hidden lg:sticky lg:top-4 lg:block lg:self-start">
        <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain pr-1">
          <p className="mb-2 px-2.5 text-[11px] font-medium text-(--color-text-secondary)/80">
            分类
          </p>
          <nav className="flex flex-col gap-0.5" aria-label="扩展分类">
            <CategoryNavItem
              active={category === "all"}
              label="全部"
              count={scoped.length}
              onClick={() => setCategory("all")}
            />
            {categories.map((entry) => (
              <CategoryNavItem
                key={entry.key}
                active={category === entry.key}
                label={entry.label}
                count={entry.count}
                onClick={() => setCategory(entry.key)}
              />
            ))}
          </nav>
          <div className="mt-3 border-t border-(--color-border) pt-3">
            <button
              type="button"
              onClick={() => navigate("/extensions/installed")}
              className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <span className="truncate">我安装的</span>
              <span className="shrink-0 text-[11px] text-(--color-text-secondary)/70 tabular-nums">
                {installSnapshot.skills.size + installSnapshot.tools.size}
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* 右：页头 + 精选 + 列表 */}
      <div className="min-w-0 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <header className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight text-(--color-text-primary) md:text-[32px]">
              扩展中心
            </h1>
            <p className="mt-1.5 max-w-[54ch] text-[13px] leading-6 text-(--color-text-secondary)">
              安装技能与工具，让 0i0 获得你需要的能力。按分类浏览，或直接搜索。
            </p>
          </header>

          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-auto">
            <label className="relative block">
              <span className="sr-only">搜索扩展</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索扩展"
                className="h-[34px] w-[188px] rounded-full border border-(--color-border) bg-(--color-surface-raised) pr-3 pl-8 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/55"
              />
            </label>
            <button
              type="button"
              onClick={() => navigate("/extensions/installed")}
              className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-surface-raised) px-3.5 text-[12.5px] text-(--color-text-primary) transition-colors hover:border-(--color-text-primary)/25"
            >
              我安装的
              <span className="text-[11px] text-(--color-text-secondary) tabular-nums">
                {installSnapshot.skills.size + installSnapshot.tools.size}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/extensions/create")}
              className="inline-flex h-[34px] cursor-pointer items-center gap-1 rounded-full bg-(--color-accent-strong) px-4 text-[12.5px] font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
            >
              <Plus className="size-3.5" />
              创建
            </button>
          </div>
        </div>

        {/* 窄屏：分类横排 */}
        <div className="-mt-1 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
              category === "all"
                ? "border-(--color-accent-strong) bg-(--color-accent-strong) text-(--color-accent-fg)"
                : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
            }`}
          >
            全部 {scoped.length}
          </button>
          {categories.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setCategory(entry.key)}
              className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                category === entry.key
                  ? "border-(--color-accent-strong) bg-(--color-accent-strong) text-(--color-accent-fg)"
                  : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
              }`}
            >
              {entry.label} {entry.count}
            </button>
          ))}
        </div>

        {/* 类型切换 + 结果计数 + 排序 */}
        <div className="flex flex-wrap items-center gap-3 border-b border-(--color-border) pb-3">
          <div className="inline-flex items-center rounded-full border border-(--color-border) bg-(--color-surface-raised) p-1">
            {typeTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(tab.key);
                    setCategory("all");
                  }}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] transition-colors ${
                    active
                      ? "bg-(--color-accent-strong) font-medium text-(--color-accent-fg)"
                      : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`text-[10.5px] tabular-nums ${active ? "opacity-70" : "opacity-60"}`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="text-[12px] text-(--color-text-secondary) tabular-nums">
            {filter === "tool" ? "工具" : "技能"} · {visible.length} 个
          </span>

          <div className="ml-auto flex items-center gap-0.5">
            {sortOptions.map((option) => {
              const active = sort === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSort(option.key)}
                  className={`inline-flex h-7 cursor-pointer items-center rounded-md px-2 text-[12px] transition-colors ${
                    active
                      ? "bg-(--color-surface-muted) font-medium text-(--color-text-primary)"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60 px-6 py-14 text-center">
            <p className="text-[13px] font-medium text-(--color-text-primary)">
              {keyword.trim() || category !== "all" ? "没有匹配的扩展" : "还没有可用的扩展"}
            </p>
            <p className="mt-1 max-w-[40ch] text-[12px] leading-5 text-(--color-text-secondary)">
              {keyword.trim() || category !== "all"
                ? "换个关键词或分类试试。"
                : "创建一个属于自己的技能扩展。"}
            </p>
            <button
              type="button"
              onClick={() => {
                if (keyword.trim() || category !== "all") {
                  setKeyword("");
                  setCategory("all");
                } else {
                  navigate("/extensions/create");
                }
              }}
              className="mt-3 inline-flex h-7 cursor-pointer items-center rounded-full border border-(--color-border) px-3 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
            >
              {keyword.trim() || category !== "all" ? "清除筛选" : "创建扩展"}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-3.5">
            {visible.map((skill) => (
              <ExtensionCard
                key={`${skill.extension_type}:${skill.id}`}
                skill={skill}
                installed={isInstalled(skill)}
                onToggleInstall={() => void toggleInstall(skill)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── 目录卡片：图标 + 名称 + 简介 + 安装 ───────── */

function ExtensionCard({
  skill,
  installed,
  onToggleInstall,
}: {
  skill: Skill;
  installed: boolean;
  onToggleInstall: () => void;
}) {
  const isTool = skill.extension_type === "tool";
  const description = (skill.remark || skill.description || "").trim();
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));

  return (
    <article className="group flex h-full flex-col rounded-xl bg-(--color-bg-secondary) p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.28)] hover:ring-(--color-accent)/30">
      <div className="flex items-start gap-2.5">
        <ExtensionGlyph
          skill={skill}
          tinted
          className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-(--color-border)/60"
          iconClassName="size-[19px] text-white/85"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13.5px] leading-5 font-semibold text-(--color-text-primary)">
            {skillLabel(skill)}
          </h3>
          <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleInstall}
          aria-pressed={installed}
          title={installed ? "卸载" : "安装"}
          aria-label={installed ? "卸载" : "安装"}
          className={`grid size-7 shrink-0 cursor-pointer place-items-center rounded-full transition-colors ${
            installed
              ? "bg-(--color-surface-muted) text-(--color-text-secondary) hover:text-red-600"
              : "border border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:bg-(--color-accent)/10 hover:text-(--color-accent-text)"
          }`}
        >
          {installed ? (
            <>
              <Check className="size-3.5 group-hover:hidden" />
              <X className="hidden size-3.5 group-hover:block" />
            </>
          ) : (
            <Plus className="size-3.5" />
          )}
        </button>
      </div>

      <p className="mt-2.5 mb-0 line-clamp-2 min-h-[36px] text-[12px] leading-[1.55] text-(--color-text-secondary)">
        {description || "还没有填写描述"}
      </p>

      {tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-[110px] truncate rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center gap-1 pt-2.5 text-[11px] text-(--color-text-muted)">
        <Users className="size-3" />
        <span className="tabular-nums">{formatCount(skill.installed_count ?? 0)} 人使用</span>
      </div>
    </article>
  );
}

/* ───────── 扩展卡片 ───────── */

export function SkillCard({
  skill,
  installed,
  enabled = false,
  mode = "catalog",
  busy = false,
  onToggleInstall,
  onToggleEnabled,
  onEdit,
}: {
  skill: Skill;
  installed: boolean;
  enabled?: boolean;
  mode?: "catalog" | "installed";
  busy?: boolean;
  onToggleInstall?: () => void;
  onToggleEnabled?: () => void;
  onEdit?: () => void;
}) {
  const installCount = skill.installed_count ?? 0;
  const official = skill.source === "builtin";
  const isTool = skill.extension_type === "tool";
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));
  const description = (skill.remark || skill.description || "").trim();
  const rating = Number(skill.rating ?? 0);

  const status =
    mode === "installed"
      ? enabled
        ? "使用中"
        : "已停用"
      : installed
        ? "已安装"
        : skill.owned
          ? skill.publish_status === "draft"
            ? "草稿"
            : "我的扩展"
          : "";

  return (
    <article className="group flex h-full flex-col rounded-xl bg-(--color-bg-secondary) p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.28)] hover:ring-(--color-accent)/30">
      <div className="flex items-start gap-2.5">
        <ExtensionGlyph
          skill={skill}
          tinted
          className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-(--color-border)/60"
          iconClassName="size-5 text-white/85"
        />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="m-0 truncate text-[13.5px] font-semibold text-(--color-text-primary)">
              {skillLabel(skill)}
            </h3>
            {official && (
              <BadgeCheck className="size-3.5 shrink-0 text-(--color-accent)" aria-label="官方扩展" />
            )}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
          </p>
        </div>

        {status && (
          <span className="shrink-0 text-[10.5px] text-(--color-text-secondary)">{status}</span>
        )}
      </div>

      <p className="mt-2.5 line-clamp-2 min-h-[36px] text-[12px] leading-[1.55] text-(--color-text-secondary)">
        {description || "这个扩展还没有填写描述"}
      </p>

      {tags.length > 0 && (
        <div className="mt-2.5 flex min-h-5 flex-wrap items-center gap-1">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-[110px] truncate rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)"
            >
              {tag}
            </span>
          ))}
          {tags.length > 3 && (
            <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
              +{tags.length - 3}
            </span>
          )}
        </div>
      )}

      <div className="mt-auto flex items-center gap-3 pt-2.5 text-[11px] text-(--color-text-muted)">
        <span className="inline-flex items-center gap-1">
          <Users className="size-3" />
          <span className="tabular-nums">{formatCount(installCount)} 人使用</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <Star className="size-3 text-amber-500" aria-hidden="true" />
          <span className="tabular-nums">{rating > 0 ? rating.toFixed(1) : "—"}</span>
        </span>

        <span className="ml-auto flex items-center gap-1">
          {onEdit && mode === "catalog" && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-8 cursor-pointer items-center rounded-full px-2 text-[11.5px] font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <Pencil className="size-3" />
              编辑
            </button>
          )}

          {mode === "installed" ? (
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={enabled ? "停用该扩展" : "启用该扩展"}
              disabled={busy}
              onClick={onToggleEnabled}
              className={`relative h-5 w-9 cursor-pointer rounded-full transition-colors ${
                enabled ? "bg-(--color-accent-strong)" : "bg-(--color-surface-muted)"
              }`}
            >
              <span
                className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[left] ${
                  enabled ? "left-[18px]" : "left-0.5"
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onToggleInstall}
              aria-pressed={installed}
              className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[11.5px] font-semibold transition-colors ${
                installed
                  ? "border-(--color-border) text-(--color-text-secondary) hover:border-red-500/35 hover:text-red-600"
                  : "border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
              }`}
            >
              {busy ? (
                <Loader2 className="size-3 animate-spin" />
              ) : installed ? (
                <Trash2 className="size-3" />
              ) : (
                <Download className="size-3" />
              )}
              {installed ? "卸载" : "安装"}
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
