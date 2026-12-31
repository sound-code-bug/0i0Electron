import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlarmClock,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  CloudSun,
  Code2,
  Coins,
  Database,
  Dices,
  Download,
  FileText,
  FolderOpen,
  Globe2,
  Heart,
  Image as ImageIcon,
  Languages,
  Loader2,
  Mail,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  PenLine,
  Pencil,
  Plus,
  Power,
  QrCode,
  Quote,
  Receipt,
  Scale,
  ScrollText,
  Search,
  Settings,
  Shuffle,
  Sparkles,
  Star,
  Table2,
  Terminal,
  Trash2,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { formatCount, skillCallName, skillLabel, type Skill } from "@/services/skill-catalog";
import {
  findLocalFeaturedSkill,
  isLocalFeaturedSkill,
} from "@/services/local-featured-skills";
import { saveLocalSkill, deleteLocalSkill, refreshLocalSkillRegistry } from "@/services/local-skills";
import { getActiveSkillUserUid } from "@/services/local-skill-identity";
import { extensionCategoryLabel } from "@/services/capability-label";
import {
  getExtensionCategories,
  getInstalledClientTools,
  getMySkills,
  installClientTool,
  installSkill,
  toggleSkill,
  uninstallClientTool,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { EmptyState } from "@/components/ui/empty-state";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";
import { loadCustomToolRegistry } from "@/services/custom-tool-registry";

type ExtensionFilter = "all" | "skill" | "tool";
type SortKey = "default" | "hot" | "latest";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  text: FileText,
  code: Code2,
  data: BarChart3,
  image: ImageIcon,
  search: Search,
  system: Settings,
  knowledge: BookOpen,
  reasoning: Brain,
  web: Globe2,
  desktop: Monitor,
  content: PenLine,
  communication: Mail,
  automation: Zap,
  media: ImageIcon,
  design: Palette,
  writing: PenLine,
  analytics: BarChart3,
  research: Search,
  efficiency: Zap,
  character: Users,
  story: ScrollText,
  companion: Heart,
  language: Languages,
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
  character: "角色",
  story: "剧情",
  companion: "陪伴",
  language: "语言",
};

/** 图标底色：用 color-mix 与主题底色混合，明暗主题都成立 */
const SHELF_TONES = [
  { bg: "linear-gradient(135deg, color-mix(in srgb, #5da87c 20%, var(--color-bg-secondary)), color-mix(in srgb, #5da87c 8%, var(--color-bg-secondary)))", fg: "#5da87c" },
  { bg: "linear-gradient(135deg, color-mix(in srgb, #6b93c4 20%, var(--color-bg-secondary)), color-mix(in srgb, #6b93c4 8%, var(--color-bg-secondary)))", fg: "#6b93c4" },
  { bg: "linear-gradient(135deg, color-mix(in srgb, #9a82c2 20%, var(--color-bg-secondary)), color-mix(in srgb, #9a82c2 8%, var(--color-bg-secondary)))", fg: "#9a82c2" },
  { bg: "linear-gradient(135deg, color-mix(in srgb, #c49a58 20%, var(--color-bg-secondary)), color-mix(in srgb, #c49a58 8%, var(--color-bg-secondary)))", fg: "#c49a58" },
  { bg: "linear-gradient(135deg, color-mix(in srgb, #c47f9a 20%, var(--color-bg-secondary)), color-mix(in srgb, #c47f9a 8%, var(--color-bg-secondary)))", fg: "#c47f9a" },
  { bg: "linear-gradient(135deg, color-mix(in srgb, #5da3b3 20%, var(--color-bg-secondary)), color-mix(in srgb, #5da3b3 8%, var(--color-bg-secondary)))", fg: "#5da3b3" },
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

/** 按名称/调用名/标签关键词映射 Lucide 线性图标，统一视觉，不再用 emoji/彩色 SVG */
const KEYWORD_ICONS: Array<[RegExp, LucideIcon]> = [
  [/character-card|角色卡|人设/, Users],
  [/story-outline|剧情大纲|世界观/, ScrollText],
  [/relationship-diary|关系日记|日记/, Heart],
  [/bedtime|睡前|哄睡/, Moon],
  [/language-practice|语言陪练|口语/, Languages],
  [/schedule-reminder|日程提醒|提醒我/, AlarmClock],
  [/invoice|发票|报销|票据/, Receipt],
  [/raffle|抽奖|随机|dice/, Dices],
  [/meeting|会议|纪要|待办/, ClipboardList],
  [/file|文件|整理|归档|folder/, FolderOpen],
  [/email|mail|邮件|沟通|comms|通知/, Mail],
  [/writing|writer|写作|文案|润色|polish|文章|article|digest|摘要/, PenLine],
  [/translate|翻译|terms/, Languages],
  [/weather|天气/, CloudSun],
  [/currency|汇率|货币|钱/, Coins],
  [/qr|二维码/, QrCode],
  [/holiday|假期|节日|日历|calendar/, CalendarDays],
  [/clock|时钟|world.?time/, Clock],
  [/domain|域名/, Globe2],
  [/theme|配色|颜色|color|palette/, Palette],
  [/quote|一言|名言|hitokoto/, Quote],
  [/decision|选择|硬币|coin|flip/, Shuffle],
  [/contract|合同|风险|risk|法律/, Scale],
  [/interview|面试/, MessageSquare],
  [/weekly|周报|report|复盘|retro/, ClipboardList],
  [/excel|表格|spreadsheet/, Table2],
  [/sql|database|数据库/, Database],
  [/github|code|代码|编程|repo/, Code2],
  [/paper|论文|doi|crossref|学术|research|调研/, BookOpen],
  [/resume|简历/, FileText],
  [/data|数据|analysis|分析|chart|统计/, BarChart3],
  [/search|检索|查找|ip_lookup/, Search],
  [/image|图像|图片|media|媒体|视频/, ImageIcon],
  [/design|设计/, Palette],
  [/web|网页|browser|globe/, Globe2],
  [/desktop|桌面|电脑|terminal|终端/, Monitor],
  [/reasoning|推理|brain|思考/, Brain],
  [/efficiency|效率|automation|自动化|zap/, Zap],
  [/system|系统|settings|设置/, Settings],
];

function extensionIcon(skill: Skill): LucideIcon {
  const haystack = [skill.call_name, skill.name, skillLabel(skill), skill.category, ...(skill.tags ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  for (const [pattern, icon] of KEYWORD_ICONS) {
    if (pattern.test(haystack)) return icon;
  }
  if (skill.category && CATEGORY_ICONS[skill.category.toLowerCase()]) {
    return categoryIcon(skill.category);
  }
  return skill.extension_type === "tool" ? Wrench : Sparkles;
}

/** 扩展图标：统一 Lucide 线性图标 + 柔和淡色渐变底 */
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
  const Icon = extensionIcon(skill);
  const tone = toneFor(skill.category?.trim() || String(skill.id));
  return (
    <span
      className={className}
      style={tinted ? { background: tone.bg, color: tone.fg } : { color: tone.fg }}
    >
      <Icon className={iconClassName} strokeWidth={1.8} />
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
  count: number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={`relative flex h-9 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-[13px] transition-all ${
        active
          ? "bg-(--color-accent)/10 font-semibold text-(--color-accent-text) ring-1 ring-(--color-accent)/25"
          : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
      }`}
    >
      <span className="truncate">{label}</span>
      {count !== null && count > 0 && (
        <span
          className={`shrink-0 rounded-full px-1.5 py-px text-[10.5px] tabular-nums ${
            active
              ? "bg-(--color-accent)/15 font-semibold text-(--color-accent-text)"
              : "bg-(--color-surface-muted) text-(--color-text-secondary)"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

export function SkillsView({
  skills,
  loading = false,
}: {
  skills: Skill[];
  /** 目录加载中：tab/分类计数不显示 0，列表区不闪空状态 */
  loading?: boolean;
}) {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  /** 需登录动作统一入口：未登录去登录，不发请求、不弹错 */
  const requireLogin = () => {
    if (isLoggedIn) return true;
    navigate("/login");
    return false;
  };
  /** 已安装快照是否已拉回（未拉回前「我安装的」不显示 0） */
  const [installedLoaded, setInstalledLoaded] = useState(false);
  // id -> 是否启用；已安装但停用也算已安装
  const [installSnapshot, setInstallSnapshot] = useState<{
    skills: Map<number, boolean>;
    tools: Map<number, boolean>;
  }>({ skills: new Map(), tools: new Map() });
  const [remoteCategories, setRemoteCategories] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [localInstalled, setLocalInstalled] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<ExtensionFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<SortKey>("default");

  const reloadInstalled = () => {
    // 未登录不请求已安装，并清空快照（登出残留一并清掉）。
    if (!isLoggedIn) {
      setInstallSnapshot({ skills: new Map(), tools: new Map() });
      setLocalInstalled(new Set());
      setInstalledLoaded(false);
      return Promise.resolve();
    }
    return Promise.all([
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
        setInstalledLoaded(true);
        setInstallSnapshot({
          skills: new Map(
            (skillResponse?.data?.data ?? []).map((item) => [
              item.skill_id,
              Boolean(item.is_enabled),
            ]),
          ),
          tools: new Map(
            (toolResponse?.data?.data ?? []).map((item) => [
              item.tool_id,
              Boolean(item.is_enabled),
            ]),
          ),
        });
        setLocalInstalled(new Set(localIds));
      })
      .catch(() => {
        setInstallSnapshot({ skills: new Map(), tools: new Map() });
        setLocalInstalled(new Set());
        setInstalledLoaded(true);
      });
  };

  useEffect(() => {
    void reloadInstalled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn]);
  useEffect(() => {
    // 分类优先走后端接口，失败回退到列表推导
    getExtensionCategories()
      .then((r) => {
        const list = (r.data ?? []).filter(Boolean);
        if (list.length) setRemoteCategories(list);
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => { setPage(1); }, [filter, category, keyword, sort]);

  const toggleInstall = async (extension: Skill) => {
    if (!requireLogin()) return;
    const isTool = extension.extension_type === "tool";
    // 本地精选技能直接写入/移除本地 skills 目录，AI 可通过注册表加载。
    if (isLocalFeaturedSkill(extension.id) && extension.source === "featured") {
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
      const enabled = installSnapshot.skills.get(extension.id);
      if (installed) {
        // 技能“卸载”实际是停用；已停用时点击为重新启用，文案与实际一致
        const result = await toggleSkill(extension.id, !enabled);
        localSaveError = result.data?.local_save_error || "";
      } else {
        const result = await installSkill(extension.id);
        localSaveError = result.data?.local_save_error || "";
      }
      await reloadInstalled();
      if (localSaveError) {
        message.warning(
          installed
            ? `服务器状态已更新，但本地技能目录同步失败：${localSaveError}`
            : `服务器已安装，但本地技能目录创建失败：${localSaveError}`,
        );
        return;
      }
      message.success(installed ? (enabled ? "技能已停用" : "技能已启用") : "技能安装成功");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "操作失败");
    }
  };

  const isInstalled = (skill: Skill) =>
    isLocalFeaturedSkill(skill.id) && skill.source === "featured"
      ? localInstalled.has(skill.id)
      : skill.extension_type === "tool"
        ? installSnapshot.tools.has(skill.id)
        : installSnapshot.skills.has(skill.id);
  const isEnabled = (skill: Skill) =>
    isLocalFeaturedSkill(skill.id) && skill.source === "featured"
      ? localInstalled.has(skill.id)
      : skill.extension_type === "tool"
        ? Boolean(installSnapshot.tools.get(skill.id))
        : Boolean(installSnapshot.skills.get(skill.id));
  const installedTotal =
    installSnapshot.skills.size + installSnapshot.tools.size + localInstalled.size;

  /** 当前类型下可用的扩展（草稿不进这个页面） */
  const scoped = useMemo(
    () =>
      skills.filter((skill) => {
        if (skill.publish_status === "draft") return false;
        if (filter === "all") return true;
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
    for (const key of remoteCategories) {
      if (!map.has(key))
        map.set(key, { key, label: categoryLabel(undefined, key), count: 0 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [scoped, remoteCategories]);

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

  const typeTabs: { key: ExtensionFilter; label: string; count: number | null }[] = [
    {
      key: "all",
      label: "全部",
      count: loading
        ? null
        : skills.filter((skill) => skill.publish_status !== "draft").length,
    },
    {
      key: "skill",
      label: "技能",
      count: loading
        ? null
        : skills.filter(
            (skill) =>
              skill.extension_type !== "tool" && skill.publish_status !== "draft",
          ).length,
    },
    {
      key: "tool",
      label: "工具",
      count: loading
        ? null
        : skills.filter(
            (skill) =>
              skill.extension_type === "tool" && skill.publish_status !== "draft",
          ).length,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[204px_minmax(0,1fr)] lg:gap-6">
      {/* 左：分类目录 */}
      <aside className="hidden lg:sticky lg:top-4 lg:block lg:self-start">
        <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-2xl bg-(--color-bg-secondary) p-2.5 ring-1 ring-(--color-border)/70">
          <p className="mb-2 px-2 pt-1 text-[11px] font-semibold tracking-wide text-(--color-text-muted) uppercase">
            分类
          </p>
          <nav className="flex flex-col gap-1" aria-label="扩展分类">
            <CategoryNavItem
              active={category === "all"}
              label="全部"
              count={loading ? null : scoped.length}
              onClick={() => setCategory("all")}
            />
            {categories.map((entry) => (
              <CategoryNavItem
                key={entry.key}
                active={category === entry.key}
                label={entry.label}
                count={loading ? null : entry.count}
                onClick={() => setCategory(entry.key)}
              />
            ))}
          </nav>
        </div>
      </aside>

      {/* 右：页头 + 精选 + 列表 */}
      <div className="min-w-0 space-y-4">
        <div className="relative overflow-hidden rounded-3xl bg-(--color-bg-secondary) px-5 py-5 ring-1 ring-(--color-border)/70 sm:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_13%,transparent),transparent_62%)]"
          />
          <div className="relative flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <header className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-(--color-accent)/10 px-2.5 py-1 text-[11px] font-semibold text-(--color-accent-text)">
              <Sparkles className="size-3" />
              技能 · 工具
            </p>
            <h1 className="mt-2.5 text-[26px] font-bold tracking-tight text-(--color-text-primary) md:text-[30px]">
              扩展中心
            </h1>
            <p className="mt-1 max-w-[54ch] text-[13px] leading-6 text-(--color-text-secondary)">
              安装技能与工具，让 0i0 获得你需要的能力。按分类浏览，或直接搜索。
            </p>
          </header>

          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-auto">
            <label className="relative block">
              <span className="sr-only">搜索扩展</span>
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-(--color-text-muted)" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索扩展"
                className="h-10 w-[220px] max-w-full rounded-full border border-(--color-border) bg-(--color-bg-primary) pr-3 pl-9 text-[13px] text-(--color-text-primary) shadow-inner outline-none transition-all placeholder:text-(--color-text-muted) focus:border-(--color-accent)/60 focus:ring-4 focus:ring-(--color-accent)/10"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                if (requireLogin()) navigate("/extensions/installed");
              }}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-bg-primary) px-4 text-[13px] font-medium text-(--color-text-primary) transition-all hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
            >
              我安装的
              {isLoggedIn && installedLoaded && (
                <span className="text-[11px] text-(--color-text-secondary) tabular-nums">
                  {installedTotal}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (requireLogin()) navigate("/extensions/create");
              }}
              className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] px-4 text-[13px] font-semibold text-(--color-accent-fg) transition-all hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)] active:scale-[0.98]"
            >
              <Plus className="size-3.5" />
              创建扩展
            </button>
          </div>
          </div>
        </div>

        {/* 窄屏：分类横排 */}
        <div className="-mt-1 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
              category === "all"
                ? "border-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] text-(--color-accent-fg)"
                : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
            }`}
          >
            全部{!loading && scoped.length > 0 ? ` ${scoped.length}` : ""}
          </button>
          {categories.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setCategory(entry.key)}
              className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                category === entry.key
                  ? "border-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] text-(--color-accent-fg)"
                  : "border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)"
              }`}
            >
              {entry.label}
              {!loading && entry.count > 0 ? ` ${entry.count}` : ""}
            </button>
          ))}
        </div>

        {/* 类型切换 + 结果计数 + 排序 */}
        <div className="sticky top-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-(--color-bg-secondary)/90 px-3 py-2.5 ring-1 ring-(--color-border)/70 backdrop-blur-xl">
          <div className="inline-flex items-center rounded-full bg-(--color-surface-muted) p-1">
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
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[13px] transition-all ${
                    active
                      ? "bg-(--color-bg-secondary) font-semibold text-(--color-text-primary) shadow-[0_1px_3px_rgba(16,24,40,0.12)] ring-1 ring-(--color-border)/60"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                  }`}
                >
                  {tab.label}
                  {tab.count !== null && (
                    <span
                      className={`text-[10.5px] tabular-nums ${active ? "opacity-70" : "opacity-60"}`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!loading && (
            <span className="text-[12px] text-(--color-text-secondary) tabular-nums">
              {filter === "tool" ? "工具" : filter === "skill" ? "技能" : "全部"} · {visible.length} 个
            </span>
          )}

          <div className="ml-auto flex items-center gap-0.5">
            {sortOptions.map((option) => {
              const active = sort === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSort(option.key)}
                  className={`inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[12.5px] transition-all ${
                    active
                      ? "bg-(--color-accent)/10 font-semibold text-(--color-accent-text)"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {visible.length === 0 && !loading ? (
          <EmptyState
            icon={Search}
            title={
              keyword.trim() || category !== "all"
                ? "没有匹配的扩展"
                : "还没有可用的扩展"
            }
            description={
              keyword.trim() || category !== "all"
                ? "换个关键词或分类试试。"
                : "创建一个属于自己的技能扩展。"
            }
            className="rounded-3xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/60"
            actions={[
              keyword.trim() || category !== "all"
                ? {
                    label: "清除筛选",
                    onClick: () => {
                      setKeyword("");
                      setCategory("all");
                    },
                  }
                : {
                    label: "创建扩展",
                    icon: Plus,
                    primary: true,
                    onClick: () => {
                      if (requireLogin()) navigate("/extensions/create");
                    },
                  },
            ]}
          />
        ) : visible.length === 0 ? null : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3">
            {visible.slice((page - 1) * 24, page * 24).map((skill) => (
              <ExtensionCard
                key={`${skill.extension_type}:${skill.id}`}
                skill={skill}
                installed={isInstalled(skill)}
                enabled={isEnabled(skill)}
                onToggleInstall={() => void toggleInstall(skill)}
              />
            ))}
          </div>
        )}
        {visible.length > 24 && (
          <nav className="flex items-center justify-center gap-2 pt-2 text-[12.5px] text-(--color-text-secondary)" aria-label="分页">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="h-9 cursor-pointer rounded-full border border-(--color-border) bg-(--color-bg-secondary) px-4 font-medium transition-all hover:border-(--color-accent)/40 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-40">上一页</button>
            <span className="rounded-full bg-(--color-surface-muted) px-3 py-1.5 font-medium tabular-nums">{page} / {Math.ceil(visible.length / 24)}</span>
            <button type="button" disabled={page >= Math.ceil(visible.length / 24)} onClick={() => setPage(page + 1)} className="h-9 cursor-pointer rounded-full border border-(--color-border) bg-(--color-bg-secondary) px-4 font-medium transition-all hover:border-(--color-accent)/40 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-40">下一页</button>
          </nav>
        )}
      </div>
    </div>
  );
}

/* ───────── 目录卡片：图标 + 名称 + 简介 + 安装 ───────── */

function ExtensionCard({
  skill,
  installed,
  enabled = false,
  onToggleInstall,
}: {
  skill: Skill;
  installed: boolean;
  enabled?: boolean;
  onToggleInstall: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isTool = skill.extension_type === "tool";
  const description = (skill.remark || skill.description || "").trim();
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl bg-(--color-bg-secondary) p-3.5 ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgba(16,24,40,0.35)] hover:ring-(--color-accent)/35">
      <div className="flex items-start gap-2.5">
        <ExtensionGlyph
          skill={skill}
          tinted
          className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-(--color-border)/50"
          iconClassName="size-5"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] leading-5 font-semibold tracking-[-0.01em] text-(--color-text-primary)">
            {skillLabel(skill)}
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-(--color-text-muted)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
          </p>
        </div>
      </div>

      <p className="mt-2 mb-0 line-clamp-2 min-h-[36px] text-[12px] leading-[1.5] text-(--color-text-secondary)">
        {description || "还没有填写描述"}
      </p>

      {tags.length > 0 && (
        <div className="mt-2 mb-2.5 flex flex-wrap gap-1">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-[110px] truncate rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[10.5px] font-medium text-(--color-text-secondary) ring-1 ring-(--color-border)/50"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center gap-2 border-t border-(--color-border)/60 pt-2.5 text-[11.5px] text-(--color-text-muted)">
        {(skill.installed_count ?? 0) > 0 ? (
          <span className="inline-flex items-center gap-1">
            <Users className="size-3.5" />
            <span className="tabular-nums">{formatCount(skill.installed_count ?? 0)} 人使用</span>
          </span>
        ) : skill.source === "featured" || skill.source === "builtin" || skill.source === "official" || skill.owned ? (
          <span className="rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[10.5px] font-medium">
            {skill.owned ? "我的" : skill.source === "featured" ? "本地精选" : "官方"}
          </span>
        ) : null}
        {installed && !enabled && (
          <span className="rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[10.5px] font-medium">已停用</span>
        )}
        <button type="button" onClick={() => setExpanded(!expanded)} className="cursor-pointer font-medium text-(--color-text-secondary) transition-colors hover:text-(--color-accent-text)">
          {expanded ? "收起" : "详情"}
        </button>
        <button
          type="button"
          onClick={onToggleInstall}
          aria-pressed={installed}
          className={`ml-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition-all active:scale-[0.97] ${
            installed
              ? "border border-(--color-border) text-(--color-text-secondary) hover:border-red-500/40 hover:text-red-600"
              : "bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] text-(--color-accent-fg) hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)]"
          }`}
        >
          {installed ? <Check className="size-3.5" /> : <Download className="size-3.5" />}
          {installed ? (enabled ? (isTool || skill.source === "featured" ? "卸载" : "停用") : "启用") : "安装"}
        </button>
      </div>
      {expanded && (
        <dl className="mt-3 space-y-1 rounded-xl bg-(--color-surface-muted)/60 px-3 py-2.5 text-[11.5px] leading-5 text-(--color-text-secondary)">
          <div>来源：{skill.source === "featured" ? "本地精选" : skill.source === "builtin" || skill.source === "official" ? "官方" : skill.owner ? `由 ${skill.owner} 提供` : skill.source || "社区"}</div>
          {skill.version && <div>版本：v{String(skill.version).replace(/^v/i, "")}</div>}
          <div>分类：{categoryLabel(skill.extension_type, skill.category)}</div>
          {skill.call_name && <div>调用名：{skill.call_name}</div>}
          {Array.isArray((skill as { permissions?: unknown }).permissions) &&
            ((skill as { permissions?: string[] }).permissions?.length ?? 0) > 0 && (
              <div>权限：{(skill as { permissions?: string[] }).permissions!.join("、")}</div>
            )}
        </dl>
      )}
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
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl bg-(--color-bg-secondary) p-3.5 ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgba(16,24,40,0.35)] hover:ring-(--color-accent)/35">
      <div className="flex items-start gap-2.5">
        <ExtensionGlyph
          skill={skill}
          tinted
          className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-(--color-border)/50"
          iconClassName="size-5"
        />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="m-0 truncate text-[14px] leading-5 font-semibold tracking-[-0.01em] text-(--color-text-primary)">
              {skillLabel(skill)}
            </h3>
            {official && (
              <BadgeCheck className="size-3.5 shrink-0 text-(--color-accent)" aria-label="官方扩展" />
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-(--color-text-muted)">
            {isTool ? "工具" : "技能"} · {categoryLabel(skill.extension_type, skill.category)}
          </p>
        </div>

        {status && (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${enabled || status === "已安装" ? "bg-(--color-accent)/10 text-(--color-accent-text)" : "bg-(--color-surface-muted) text-(--color-text-secondary)"}`}>{status}</span>
        )}
      </div>

      <p className="mt-2 line-clamp-2 min-h-[36px] text-[12px] leading-[1.5] text-(--color-text-secondary)">
        {description || "这个扩展还没有填写描述"}
      </p>

      {tags.length > 0 && (
        <div className="mt-2 mb-2.5 flex min-h-5 flex-wrap items-center gap-1">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="max-w-[110px] truncate rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[10.5px] font-medium text-(--color-text-secondary) ring-1 ring-(--color-border)/50"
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

      <div className="mt-auto flex items-center gap-2 border-t border-(--color-border)/60 pt-2.5 text-[11.5px] text-(--color-text-muted)">
        {installCount > 0 ? (
          <span className="inline-flex items-center gap-1">
            <Users className="size-3" />
            <span className="tabular-nums">{formatCount(installCount)} 人使用</span>
          </span>
        ) : skill.owned || skill.source === "featured" || official || skill.source === "official" ? (
          <span className="rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[10.5px] font-medium">
            {skill.owned ? "我的" : skill.source === "featured" ? "本地精选" : "官方"}
          </span>
        ) : null}
        {rating > 0 && (
          <span className="inline-flex items-center gap-1">
            <Star className="size-3 text-amber-500" aria-hidden="true" />
            <span className="tabular-nums">{rating.toFixed(1)}</span>
          </span>
        )}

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
              className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60 ${
                enabled ? "bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)]" : "bg-(--color-surface-muted)"
              }`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${
                  enabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onToggleInstall}
              aria-pressed={installed}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition-all active:scale-[0.97] disabled:opacity-60 ${
                installed
                  ? "border border-(--color-border) text-(--color-text-secondary) hover:border-red-500/40 hover:text-red-600"
                  : "bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] text-(--color-accent-fg) hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)]"
              }`}
            >
              {busy ? (
                <Loader2 className="size-3 animate-spin" />
              ) : installed ? (
                <Trash2 className="size-3" />
              ) : (
                <Download className="size-3" />
              )}
              {installed ? (isTool ? "卸载" : "停用") : "安装"}
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
