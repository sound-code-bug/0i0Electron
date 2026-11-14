import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  Download,
  FolderTree,
  PackageCheck,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserRound,
  Users,
  Wrench,
} from "lucide-react";
import { formatCount, skillCallName, skillLabel, type Skill } from "@/services/skill-catalog";
import { extensionCategoryLabel, extensionTypeLabel } from "@/services/capability-label";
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

export function SkillsView({
  skills,
}: {
  skills: Skill[];
}) {
  const navigate = useNavigate();
  const [installedIds, setInstalledIds] = useState<Set<number>>(new Set());
  const [installedToolIds, setInstalledToolIds] = useState<Set<number>>(
    new Set(),
  );
  const [filter, setFilter] = useState<ExtensionFilter>("all");

  const reloadInstalled = () =>
    Promise.all([
      getMySkills().catch(() => null),
      getInstalledClientTools().catch(() => null),
    ])
      .then(([skillResponse, toolResponse]) => {
        setInstalledIds(
          new Set(
            (skillResponse?.data?.data ?? [])
              .filter((item) => item.is_enabled)
              .map((item) => item.skill_id),
          ),
        );
        setInstalledToolIds(
          new Set(
            (toolResponse?.data?.data ?? [])
              .filter((item) => item.is_enabled)
              .map((item) => item.tool_id),
          ),
        );
      })
      .catch(() => {
        setInstalledIds(new Set());
        setInstalledToolIds(new Set());
      });

  useEffect(() => {
    void reloadInstalled();
  }, []);

  const toggleInstall = async (extension: Skill) => {
    const isTool = extension.extension_type === "tool";
    const installed = isTool
      ? installedToolIds.has(extension.id)
      : installedIds.has(extension.id);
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

  const toolCount = skills.filter((item) => item.extension_type === "tool").length;
  const skillCount = skills.filter((item) => item.extension_type !== "tool").length;
  const visibleSkills =
    filter === "all" ? skills : skills.filter((item) =>
      filter === "tool" ? item.extension_type === "tool" : item.extension_type !== "tool",
    );
  const installedCount = installedIds.size + installedToolIds.size;

  const filterOptions: { key: ExtensionFilter; label: string; count: number }[] = [
    { key: "all", label: "全部", count: skills.length },
    { key: "skill", label: "技能", count: skillCount },
    { key: "tool", label: "工具", count: toolCount },
  ];

  return (
    <div>
      <header className="mb-5 flex flex-col gap-4 border-b border-(--color-border) pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1.5 inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.22em] text-(--color-accent-text)">
            <Sparkles className="size-3" />
            Extension Center
          </div>
          <h2 className="text-[18px] font-bold tracking-tight text-(--color-text-primary)">
            探索扩展
          </h2>
          {/* <p className="mt-1 text-[12px] text-(--color-text-secondary)">
            工具负责执行，技能负责方法；按需组合成 Agent 的能力
          </p> */}
        </div>

        <div className="flex shrink-0 items-center gap-4 sm:pb-0.5">
          <div>
            <div className="text-[9.5px] font-medium uppercase tracking-[0.14em] text-(--color-text-secondary)/70">
              Available
            </div>
            <div className="mt-1 text-[15px] font-bold tabular-nums text-(--color-text-primary)">
              {skills.length}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate("/extensions/create")}
            className="
              inline-flex h-11 shrink-0 items-center gap-2 rounded-xl
              border border-(--color-border) bg-(--color-surface-raised) px-3.5
              text-[12px] font-bold text-(--color-text-primary)
              transition-colors hover:border-(--color-accent)/40
              hover:bg-(--color-surface-muted)
            "
          >
            <Plus className="size-4" />
            创建扩展
          </button>
          <button
            type="button"
            onClick={() => navigate("/extensions/installed")}
            title="查看我安装的扩展"
            className="
              group inline-flex h-11 shrink-0 items-center gap-2 rounded-xl
              bg-(--color-accent-strong) pl-3.5 pr-3
              text-[12.5px] font-bold text-(--color-accent-fg)
              shadow-[var(--shadow-panel)] transition-all duration-300
              hover:-translate-y-0.5 hover:bg-(--color-accent-hover)
            "
          >
            <PackageCheck className="size-4" />
            我安装的
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-black/15 px-1.5 text-[10.5px] font-bold tabular-nums">
              {installedCount}
            </span>
          </button>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {filterOptions.map((option) => {
          const active = filter === option.key;
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => setFilter(option.key)}
              aria-pressed={active}
              className={
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition-colors " +
                (active
                  ? "border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)"
                  : "border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary) hover:text-(--color-text-primary)")
              }
            >
              {option.label}
              <span className="tabular-nums opacity-70">{option.count}</span>
            </button>
          );
        })}
      </div>

      {visibleSkills.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-(--color-border) bg-(--color-surface-muted)/30 px-6 py-14 text-center">
          <p className="text-[13px] font-semibold text-(--color-text-primary)">
            还没有可用的扩展
          </p>
          <p className="mt-1 text-[11.5px] text-(--color-text-secondary)">
            创建自己的技能扩展，或切换筛选条件看看
          </p>
          <button
            type="button"
            onClick={() => navigate("/extensions/create")}
            className="mt-3 text-[11px] font-bold text-(--color-accent-text) hover:underline"
          >
            去创建扩展
          </button>
        </div>
      ) : (
        <div className="grid gap-3.5 grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4">
          {visibleSkills.map((skill) => {
            const installed =
              skill.extension_type === "tool"
                ? installedToolIds.has(skill.id)
                : installedIds.has(skill.id);
            return (
              <div key={skill.id} data-anim>
                <SkillCard
                  skill={skill}
                  installed={installed}
                  onToggleInstall={() => void toggleInstall(skill)}
                  onEdit={
                    skill.owned && skill.extension_type !== "tool"
                      ? () => navigate(`/extensions/create?id=${skill.id}`)
                      : undefined
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────── 扩展卡片 ───────── */

export function SkillCard({
  skill,
  installed,
  onToggleInstall,
  onEdit,
}: {
  skill: Skill;
  installed: boolean;
  onToggleInstall: () => void;
  /** 自己创建的技能可以进入编辑页 */
  onEdit?: () => void;
}) {
  const installCount = skill.installed_count ?? 0;
  const official = skill.source === "builtin";
  const isTool = skill.extension_type === "tool";
  const icon = skill.icon?.trim();
  const tags = (skill.tags ?? []).filter((tag) => Boolean(tag?.trim()));
  const description = (skill.remark || skill.description || "").trim();
  const version = skill.version?.replace(/^v/i, "");
  const rating = Number(skill.rating ?? 0).toFixed(1);

  const badges: { label: string; className: string }[] = [];
  if (skill.owned) {
    badges.push({
      label: skill.publish_status === "draft" ? "草稿" : "我的扩展",
      className: "bg-(--color-accent)/12 text-(--color-accent-text)",
    });
  }
  if (installed) {
    badges.push({
      label: "已安装",
      className: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    });
  }

  return (
    <article
      className={`
        group flex h-full flex-col overflow-hidden rounded-2xl border bg-(--color-surface-raised) transition-all duration-300 hover:-translate-y-0.5 hover:border-(--color-accent)/35 hover:shadow-[var(--shadow-panel)]
        ${installed ? "border-(--color-accent)/30" : "border-(--color-border)"}
      `}
    >
      <div className="flex flex-1 flex-col p-4">
        {/* 图标 + 名称 + 元信息 */}
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-(--color-accent)/10 text-(--color-accent-text)">
            {icon ? (
              <img
                src={attachUrl(icon)}
                alt=""
                className="size-full object-contain"
                loading="lazy"
              />
            ) : isTool ? (
              <Wrench className="size-[18px]" strokeWidth={1.9} />
            ) : (
              <Sparkles className="size-[18px]" strokeWidth={1.9} />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h3 className="truncate text-[15px] font-bold tracking-tight text-(--color-text-primary)">
                {skillLabel(skill)}
              </h3>
              {official && (
                <BadgeCheck
                  className="size-3.5 shrink-0 text-(--color-accent)"
                  aria-label="官方扩展"
                />
              )}
            </div>
            {/* 调用名单独一行：改中文名时它不会变，程序按它引用 */}
            <p className="mt-0.5 truncate font-mono text-[10px] text-(--color-text-secondary)/80">
              {skillCallName(skill)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
              <span className="rounded border border-(--color-border) bg-(--color-surface-muted) px-1.5 py-0.5 font-medium text-(--color-text-secondary)">
                {extensionTypeLabel(skill.extension_type)}
              </span>
              <span className="inline-flex min-w-0 items-center gap-1">
                <FolderTree className="size-3 shrink-0" />
                <span className="truncate">
                  {extensionCategoryLabel(skill.extension_type, skill.category)}
                </span>
              </span>
              <span className="size-0.5 shrink-0 rounded-full bg-(--color-text-secondary)/45" />
              <span className="shrink-0 tabular-nums">
                {version ? `v${version}` : "—"}
              </span>
            </div>
          </div>

          {badges.length > 0 && (
            <div className="flex shrink-0 flex-col items-end gap-1">
              {badges.map((badge) => (
                <span
                  key={badge.label}
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${badge.className}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 描述 */}
        <p className="mt-3 line-clamp-2 min-h-10 text-[11.5px] leading-[1.7] text-(--color-text-secondary)">
          {description || "这个扩展还没有填写描述"}
        </p>

        {/* 触发词 / 标签 */}
        <div className="mt-2.5 flex min-h-[22px] flex-wrap items-center gap-1.5">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="inline-flex max-w-[120px] items-center gap-1 truncate rounded-md border border-(--color-border) bg-(--color-surface-muted)/70 px-1.5 py-0.5 text-[9.5px] text-(--color-text-secondary)"
            >
              <Tag className="size-2.5 shrink-0 opacity-60" />
              <span className="truncate">{tag}</span>
            </span>
          ))}
          {tags.length > 3 && (
            <span className="text-[9.5px] tabular-nums text-(--color-text-secondary)">
              +{tags.length - 3}
            </span>
          )}
          {tags.length === 0 && (
            <span className="text-[9.5px] text-(--color-text-secondary)/70">
              暂无触发词
            </span>
          )}
        </div>

        {/* 数据 */}
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-(--color-border)/70 bg-(--color-surface-muted)/35 px-2.5 py-2 text-[10px] text-(--color-text-secondary)">
          <span className="inline-flex items-center gap-1" title="安装人数">
            <Users className="size-3" />
            <span className="font-semibold tabular-nums text-(--color-text-primary)">
              {formatCount(installCount)}
            </span>
            安装
          </span>
          <span
            className="inline-flex items-center justify-end gap-1"
            title="扩展评分"
          >
            <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-semibold tabular-nums text-(--color-text-primary)">
              {rating}
            </span>
          </span>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-(--color-border) bg-(--color-surface-muted)/30 px-4 py-2.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[10px] text-(--color-text-secondary)">
          <UserRound className="size-3 shrink-0" />
          <span className="truncate">
            {isTool
              ? `由 ${skill.owner || "0i0"} 提供`
              : `由 ${skill.owner || "-"} 创建`}
          </span>
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              title="编辑这个扩展"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--color-border) px-2.5 text-[10.5px] font-bold text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              <Pencil className="size-3" />
              编辑
            </button>
          )}
          <button
            type="button"
            onClick={onToggleInstall}
            aria-pressed={installed}
            title={
              installed
                ? isTool
                  ? "卸载该工具扩展并停止模型调用"
                  : "卸载该技能并移除本地技能目录"
                : isTool
                  ? "安装该工具扩展并允许模型选择调用"
                  : "安装并在本地 skill 目录生成技能文件夹"
            }
            className={`
              inline-flex h-8 shrink-0 items-center justify-center gap-1.5
              rounded-lg px-3 text-[10.5px] font-bold transition-colors
              ${
                installed
                  ? "border border-red-500/25 bg-red-500/8 text-red-600 hover:bg-red-500/12"
                  : "bg-(--color-accent-strong) text-(--color-accent-fg) hover:bg-(--color-accent-hover)"
              }
            `}
          >
            {installed ? (
              <>
                <Trash2 className="size-3.5" />
                卸载
              </>
            ) : (
              <>
                <Download className="size-3.5" />
                安装
              </>
            )}
          </button>
        </div>
      </footer>
    </article>
  );
}
