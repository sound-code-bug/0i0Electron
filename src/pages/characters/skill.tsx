import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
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
    <div className="text-(--color-text-primary)">
      {/* 工具条：类型 + 搜索 + 操作 */}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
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
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors ${
                  active
                    ? "bg-(--color-surface-muted) font-semibold text-(--color-text-primary)"
                    : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                {tab.label}
                <span className="text-[11px] font-normal text-(--color-text-secondary) tabular-nums">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="relative block w-full sm:w-[220px]">
            <span className="sr-only">搜索扩展</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索扩展"
              className="h-8 w-full rounded-md border border-(--color-border) bg-(--color-bg-secondary) pr-2.5 pl-8 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/55"
            />
          </label>
          <button
            type="button"
            onClick={() => navigate("/extensions/installed")}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-(--color-border) bg-(--color-bg-secondary) px-2.5 text-[12.5px] text-(--color-text-primary) transition-colors hover:border-(--color-text-primary)/20"
          >
            我安装的
            <span className="text-[11px] text-(--color-text-secondary) tabular-nums">
              {installSnapshot.skills.size + installSnapshot.tools.size}
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/extensions/create")}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md bg-(--color-accent-strong) px-3 text-[12.5px] font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
          >
            <Plus className="size-3.5" />
            创建
          </button>
        </div>
      </div>

      {/* 分类 + 排序 */}
      <div className="flex flex-wrap items-center gap-2 border-b border-(--color-border) pb-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[12.5px] transition-colors ${
              category === "all"
                ? "font-semibold text-(--color-text-primary)"
                : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
            }`}
          >
            全部
            <span className="text-[11px] font-normal tabular-nums">{scoped.length}</span>
          </button>
          {categories.map((entry) => {
            const active = category === entry.key;
            return (
              <button
                key={entry.key}
                type="button"
                onClick={() => setCategory(entry.key)}
                className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[12.5px] whitespace-nowrap transition-colors ${
                  active
                    ? "font-semibold text-(--color-text-primary)"
                    : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                {entry.label}
                <span className="text-[11px] font-normal tabular-nums">{entry.count}</span>
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-3">
          {sortOptions.map((option) => {
            const active = sort === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => setSort(option.key)}
                className={`inline-flex h-7 cursor-pointer items-center text-[12px] transition-colors ${
                  active
                    ? "font-medium text-(--color-text-primary)"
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
        <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-(--color-border) px-6 py-12 text-center">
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
            className="mt-3 inline-flex h-7 cursor-pointer items-center rounded-md border border-(--color-border) px-3 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
          >
            {keyword.trim() || category !== "all" ? "清除筛选" : "创建扩展"}
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(216px,1fr))] gap-3">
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
  const icon = skill.icon?.trim();
  const CategoryIcon = categoryIcon(skill.category);
  const isTool = skill.extension_type === "tool";
  const tone = toneFor(skill.category?.trim() || String(skill.id));
  const description = (skill.remark || skill.description || "").trim();
  const version = skill.version?.replace(/^v/i, "");

  return (
    <article className="flex h-full flex-col rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-3 transition-colors hover:border-(--color-text-primary)/20">
      <div className="flex items-start gap-2.5">
        <span
          className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg"
          style={icon ? undefined : { background: tone }}
        >
          {icon ? (
            <img src={attachUrl(icon)} alt="" className="size-full object-cover" loading="lazy" />
          ) : (
            <CategoryIcon className="size-[18px] text-white/85" strokeWidth={1.7} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] leading-5 font-medium text-(--color-text-primary)">
            {skillLabel(skill)}
          </h3>
          <p className="truncate text-[11px] text-(--color-text-secondary)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
            {version ? ` · v${version}` : ""}
          </p>
        </div>
      </div>

      <p className="mt-2.5 mb-0 line-clamp-2 min-h-[34px] text-[12px] leading-[1.6] text-(--color-text-secondary)">
        {description || "还没有填写描述"}
      </p>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-(--color-border) pt-2.5">
        <span className="text-[11px] text-(--color-text-secondary) tabular-nums">
          {formatCount(skill.installed_count ?? 0)} 人安装
        </span>
        <button
          type="button"
          onClick={onToggleInstall}
          aria-pressed={installed}
          className={`group inline-flex h-7 w-[64px] cursor-pointer items-center justify-center rounded-md border text-[12px] transition-colors ${
            installed
              ? "border-(--color-border) text-(--color-text-secondary) hover:border-red-300/70 hover:text-red-600"
              : "border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent)/45 hover:text-(--color-accent-text)"
          }`}
        >
          {installed ? (
            <>
              <span className="group-hover:hidden">已安装</span>
              <span className="hidden group-hover:inline">卸载</span>
            </>
          ) : (
            "安装"
          )}
        </button>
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