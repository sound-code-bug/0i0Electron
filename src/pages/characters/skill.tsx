import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Code2,
  Database,
  Download,
  FileText,
  Globe2,
  Image as ImageIcon,
  Link2,
  Loader2,
  PackageCheck,
  Palette,
  Pencil,
  Power,
  Search,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { formatCount, skillCallName, skillLabel, type Skill } from "@/services/skill-catalog";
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

/** 专题卡顶部的深色渐变，按分类轮换 */
const SHELF_TONES = [
  "linear-gradient(118deg, #243b2f 0%, #17241d 56%, #101613 100%)",
  "linear-gradient(118deg, #1d3350 0%, #152131 56%, #0e1319 100%)",
  "linear-gradient(118deg, #1c2f46 0%, #141d28 56%, #0d1117 100%)",
  "linear-gradient(118deg, #202a3c 0%, #161c26 56%, #0e1116 100%)",
  "linear-gradient(118deg, #332a3f 0%, #1f1a26 56%, #121016 100%)",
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

export function SkillsView({ skills }: { skills: Skill[] }) {
  const navigate = useNavigate();
  const [installSnapshot, setInstallSnapshot] = useState<{
    skills: Set<number>;
    tools: Set<number>;
  }>({ skills: new Set(), tools: new Set() });
  const [filter, setFilter] = useState<ExtensionFilter>("skill");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<SortKey>("default");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [shelfOverflow, setShelfOverflow] = useState(false);
  const shelfRef = useRef<HTMLDivElement>(null);

  const reloadInstalled = () =>
    Promise.all([
      getMySkills().catch(() => null),
      getInstalledClientTools().catch(() => null),
    ])
      .then(([skillResponse, toolResponse]) => {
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
      })
      .catch(() => setInstallSnapshot({ skills: new Set(), tools: new Set() }));

  useEffect(() => {
    void reloadInstalled();
  }, []);

  useEffect(() => {
    const element = shelfRef.current;
    if (!element) return;
    const measure = () =>
      setShelfOverflow(element.scrollWidth - element.clientWidth > 4);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [skills]);

  const toggleInstall = async (extension: Skill) => {
    const isTool = extension.extension_type === "tool";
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
    skill.extension_type === "tool"
      ? installSnapshot.tools.has(skill.id)
      : installSnapshot.skills.has(skill.id);

  /** 分类统计：目录顶部的「专题卡」和下方标签共用 */
  const categories = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const skill of skills) {
      const key = skill.category?.trim() || "other";
      const label = categoryLabel(skill.extension_type, skill.category);
      const current = map.get(key);
      if (current) current.count += 1;
      else map.set(key, { key, label, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [skills]);

  const visible = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = skills.filter((skill) => {
      if (filter === "tool" && skill.extension_type !== "tool") return false;
      if (filter === "skill" && skill.extension_type === "tool") return false;
      if (category !== "all" && (skill.category?.trim() || "other") !== category) return false;
      if (ownedOnly && !skill.owned) return false;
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
  }, [skills, filter, keyword, category, sort, ownedOnly]);

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: "default", label: "综合" },
    { key: "hot", label: "最热" },
    { key: "latest", label: "最新" },
  ];

  // 扩展中心只有两个分类：工具、技能。专家/角色是独立的页面，不在这里。
  const typeTabs: {
    key: ExtensionFilter;
    label: string;
    icon: LucideIcon;
  }[] = [
    { key: "tool", label: "工具", icon: Link2 },
    { key: "skill", label: "技能", icon: Wrench },
  ];

  const shelves = categories.slice(0, 6).map((entry) => ({
    ...entry,
    items: skills
      .filter((skill) => (skill.category?.trim() || "other") === entry.key)
      .sort((a, b) => (b.installed_count ?? 0) - (a.installed_count ?? 0))
      .slice(0, 3),
  }));

  const scrollShelves = (direction: number) => {
    shelfRef.current?.scrollBy({ left: direction * 300, behavior: "smooth" });
  };

  return (
    <div className="text-(--color-text-primary)">
      {/* 顶部：类型导航 + 搜索 */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-7">
          {typeTabs.map(({ key, label, icon: Icon }) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(key)}
                className={`inline-flex cursor-pointer items-center gap-2 text-[16px] transition-colors ${
                  active
                    ? "font-semibold text-(--color-text-primary)"
                    : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                <Icon className="size-[19px]" strokeWidth={1.7} />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative block w-full sm:w-[248px]">
            <span className="sr-only">搜索技能</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--color-text-secondary)" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索扩展"
              className="h-9 w-full rounded-xl border border-(--color-border) bg-(--color-bg-secondary) pr-3 pl-9 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/55"
            />
          </label>
          <button
            type="button"
            onClick={() => navigate("/extensions/installed")}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3.5 text-[12.5px] font-medium text-(--color-text-primary) transition-colors hover:bg-(--color-surface-raised)"
          >
            <PackageCheck className="size-4" />
            我安装的
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] px-1.5 text-[11px] font-semibold tabular-nums">
              {installSnapshot.skills.size + installSnapshot.tools.size}
            </span>
          </button>
        </div>
      </div>

      {/* 专题卡：分类横滑 */}
      {shelves.length > 0 && (
        <div className="relative mb-9">
          <div
            ref={shelfRef}
            className="scrollbar-none flex gap-3.5 overflow-x-auto scroll-smooth pb-1"
          >
            {shelves.map((shelf, index) => {
              const Icon = categoryIcon(shelf.key);
              return (
                <div
                  key={shelf.key}
                  className="w-[320px] shrink-0 overflow-hidden rounded-2xl bg-(--color-bg-secondary) max-[640px]:w-[268px]"
                >
                  <button
                    type="button"
                    onClick={() => setCategory(shelf.key)}
                    className="relative flex h-[128px] w-full cursor-pointer items-end overflow-hidden p-5 text-left"
                  >
                    <span
                      className="absolute inset-0"
                      style={{ background: SHELF_TONES[index % SHELF_TONES.length] }}
                    />
                    <span
                      className="absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(120% 95% at 88% 8%, rgba(255,255,255,0.14), transparent 62%)",
                      }}
                    />
                    <Icon
                      className="pointer-events-none absolute top-1/2 right-2 size-28 -translate-y-1/2 text-white/[0.14]"
                      strokeWidth={1.1}
                      aria-hidden="true"
                    />
                    <span className="relative text-[20px] leading-7 font-bold tracking-[-0.01em] text-white">
                      {shelf.label}
                    </span>
                  </button>

                  <ul className="px-2.5 py-2">
                    {shelf.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setCategory(shelf.key)}
                          className="flex h-10 w-full cursor-pointer items-center gap-1 rounded-lg px-2.5 text-left text-[13.5px] text-(--color-text-secondary) transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)] hover:text-(--color-text-primary)"
                        >
                          <span className="truncate">{skillLabel(item)}</span>
                          <ChevronRight className="size-3.5 shrink-0 opacity-45" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          {shelfOverflow && (
            <>
              <button
                type="button"
                aria-label="向左查看更多"
                onClick={() => scrollShelves(-1)}
                className="absolute top-1/2 left-0 z-10 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-(--color-border) bg-(--color-surface-raised)/90 text-(--color-text-secondary) shadow-(--shadow-panel) backdrop-blur transition-colors hover:text-(--color-text-primary)"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="向右查看更多"
                onClick={() => scrollShelves(1)}
                className="absolute top-1/2 right-0 z-10 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-(--color-border) bg-(--color-surface-raised)/90 text-(--color-text-secondary) shadow-(--shadow-panel) backdrop-blur transition-colors hover:text-(--color-text-primary)"
              >
                <ChevronRight className="size-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* 列表标题 + 排序 */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setOwnedOnly(false)}
            className={`cursor-pointer text-[18px] font-bold tracking-[-0.01em] transition-colors ${
              ownedOnly
                ? "text-(--color-text-secondary)/70 hover:text-(--color-text-primary)"
                : "text-(--color-text-primary)"
            }`}
          >
            全部
          </button>
          <button
            type="button"
            onClick={() => setOwnedOnly(true)}
            className={`cursor-pointer text-[18px] font-bold tracking-[-0.01em] transition-colors ${
              ownedOnly
                ? "text-(--color-text-primary)"
                : "text-(--color-text-secondary)/70 hover:text-(--color-text-primary)"
            }`}
          >
            我创建的
          </button>
        </div>

        <div className="flex items-center gap-0.5 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)] p-0.5">
          {sortOptions.map((option) => {
            const active = sort === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => setSort(option.key)}
                className={`h-8 cursor-pointer rounded-[10px] px-4 text-[13px] transition-colors ${
                  active
                    ? "bg-[color-mix(in_srgb,var(--color-text-primary)_11%,transparent)] font-medium text-(--color-text-primary)"
                    : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 分类标签 */}
      <div className="scrollbar-none mb-5 flex items-center gap-1 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`h-9 shrink-0 cursor-pointer rounded-lg px-3.5 text-[13px] transition-colors ${
            category === "all"
              ? "bg-[color-mix(in_srgb,var(--color-text-primary)_10%,transparent)] font-medium text-(--color-text-primary)"
              : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
          }`}
        >
          全部
        </button>
        {categories.map((entry) => {
          const active = category === entry.key;
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => setCategory(entry.key)}
              className={`h-9 shrink-0 cursor-pointer rounded-lg px-3.5 text-[13px] whitespace-nowrap transition-colors ${
                active
                  ? "bg-[color-mix(in_srgb,var(--color-text-primary)_10%,transparent)] font-medium text-(--color-text-primary)"
                  : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-(--color-bg-secondary) px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-(--color-surface-raised) text-(--color-text-secondary)">
            <Sparkles className="size-5" />
          </span>
          <p className="mt-4 text-[14px] font-semibold text-(--color-text-primary)">
            {keyword.trim() || category !== "all" || ownedOnly
              ? "没有匹配的扩展"
              : "还没有可用的扩展"}
          </p>
          <p className="mt-1.5 max-w-[42ch] text-[12.5px] leading-6 text-(--color-text-secondary)">
            {keyword.trim() || category !== "all" || ownedOnly
              ? "换个关键词或分类，或者切回「全部」看看。"
              : "创建一个属于自己的技能扩展。"}
          </p>
          <button
            type="button"
            onClick={() => {
              if (keyword.trim() || category !== "all" || ownedOnly) {
                setKeyword("");
                setCategory("all");
                setOwnedOnly(false);
              } else {
                navigate("/extensions/create");
              }
            }}
            className="mt-5 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-(--color-accent-strong) px-4 text-[12.5px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
          >
            {keyword.trim() || category !== "all" || ownedOnly ? "清除筛选" : "创建扩展"}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visible.map((skill) => (
            <CatalogCard
              key={skill.id}
              skill={skill}
              installed={isInstalled(skill)}
              onToggleInstall={() => void toggleInstall(skill)}
              onEdit={
                skill.owned && skill.extension_type !== "tool"
                  ? () => navigate(`/extensions/create?id=${skill.id}`)
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── 目录卡片（专家式：头像 + 简介 + 标签 + 使用量） ───────── */

function CatalogCard({
  skill,
  installed,
  onToggleInstall,
  onEdit,
}: {
  skill: Skill;
  installed: boolean;
  onToggleInstall: () => void;
  onEdit?: () => void;
}) {
  const icon = skill.icon?.trim();
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));
  const description = (skill.remark || skill.description || "").trim();
  const CategoryIcon = categoryIcon(skill.category);
  const tone = toneFor(skill.category?.trim() || String(skill.id));

  return (
    <article
      className={`flex h-full flex-col rounded-2xl border bg-(--color-bg-secondary) p-4 transition-colors hover:bg-(--color-surface-raised) ${
        installed ? "border-(--color-accent)/30" : "border-transparent"
      }`}
    >
      <div className="flex items-start gap-3.5">
        <span
          className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl"
          style={icon ? undefined : { background: tone }}
        >
          {icon ? (
            <img
              src={attachUrl(icon)}
              alt=""
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <CategoryIcon className="size-7 text-white/80" strokeWidth={1.7} />
          )}
        </span>

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="truncate text-[16px] leading-6 font-semibold text-(--color-text-primary)">
              {skillLabel(skill)}
            </h3>
            {installed && (
              <span className="shrink-0 rounded-full bg-(--color-accent)/12 px-1.5 py-0.5 text-[10px] font-bold text-(--color-accent-text)">
                已安装
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[13px] text-(--color-text-secondary)">
            {description || "这个扩展还没有填写描述"}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex min-h-[26px] flex-wrap items-center gap-1.5">
        {tags.slice(0, 3).map((tag) => (
          <span
            key={tag}
            className="max-w-[140px] truncate rounded-md bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] px-2 py-1 text-[12px] text-(--color-text-secondary)"
          >
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-auto flex items-center gap-1.5 pt-4 text-[12.5px] text-(--color-text-secondary)">
        <Zap className="size-3.5" />
        <span className="tabular-nums">{formatCount(skill.installed_count ?? 0)}</span>

        <span className="ml-auto flex items-center gap-1.5">
          {onEdit && (
            <button
              type="button"
              title="编辑"
              onClick={onEdit}
              className="grid size-7 cursor-pointer place-items-center rounded-full border border-(--color-border) text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              <Pencil className="size-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleInstall}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
              installed
                ? "border border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
                : "bg-(--color-accent-strong) text-(--color-accent-fg) hover:bg-(--color-accent-hover)"
            }`}
          >
            {installed ? <Trash2 className="size-3" /> : <Download className="size-3" />}
            {installed ? "卸载" : "安装"}
          </button>
        </span>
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
  const icon = skill.icon?.trim();
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));
  const description = (skill.remark || skill.description || "").trim();
  const version = skill.version?.replace(/^v/i, "");
  const rating = Number(skill.rating ?? 0);
  const CategoryIcon = categoryIcon(skill.category);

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
    <article className="flex h-full flex-col rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-5 transition-colors hover:border-(--color-accent)/30">
      <div className="flex items-start gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)">
          {icon ? (
            <img src={attachUrl(icon)} alt="" className="size-full object-contain" loading="lazy" />
          ) : (
            <CategoryIcon className="size-5" strokeWidth={1.8} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="m-0 truncate text-[15px] font-semibold text-(--color-text-primary)">
              {skillLabel(skill)}
            </h3>
            {official && (
              <BadgeCheck className="size-3.5 shrink-0 text-(--color-accent)" aria-label="官方扩展" />
            )}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-(--color-text-secondary)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
          </p>
        </div>

        {status && (
          <span className="shrink-0 text-[11px] text-(--color-text-secondary)">{status}</span>
        )}
      </div>

      <p className="mt-3 line-clamp-2 min-h-10 text-[12.5px] leading-[1.65] text-(--color-text-secondary)">
        {description || "这个扩展还没有填写描述"}
      </p>

      {tags.length > 0 && (
        <div className="mt-3 flex min-h-5 flex-wrap items-center gap-1.5">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-[120px] truncate rounded-md bg-(--color-surface-muted) px-2 py-0.5 text-[11px] text-(--color-text-secondary)"
            >
              {tag}
            </span>
          ))}
          {tags.length > 3 && (
            <span className="text-[11px] tabular-nums text-(--color-text-secondary)">
              +{tags.length - 3}
            </span>
          )}
        </div>
      )}

      <div className="mt-auto flex items-center gap-4 pt-4 text-[11.5px] text-(--color-text-secondary)">
        <span className="inline-flex items-center gap-1">
          <Users className="size-3.5" />
          <b className="font-semibold tabular-nums text-(--color-text-primary)">
            {formatCount(installCount)}
          </b>
        </span>
        <span className="inline-flex items-center gap-1">
          <Star className="size-3.5 text-amber-500" aria-hidden="true" />
          <b className="font-semibold tabular-nums text-(--color-text-primary)">
            {rating > 0 ? rating.toFixed(1) : "—"}
          </b>
        </span>
        <span className="tabular-nums">{version ? `v${version}` : "—"}</span>

        <span className="ml-auto flex items-center gap-1.5">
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
