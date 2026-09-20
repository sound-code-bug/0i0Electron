import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  Check,
  Download,
  FolderTree,
  PackageCheck,
  Sparkles,
  Star,
  UserRound,
  Users,
} from "lucide-react";
import { formatCount, getSkillMeta, type Skill } from "@/services/skill-catalog";
import {
  getMySkills,
  installSkill,
  toggleSkill,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";

export function SkillsView({
  skills,
  skillTypeColor,
}: {
  skills: Skill[];
  skillTypeColor: Record<string, string>;
}) {
  const navigate = useNavigate();
  const [installedIds, setInstalledIds] = useState<Set<number>>(new Set());

  const reloadInstalled = () =>
    getMySkills()
      .then((response) =>
        setInstalledIds(
          new Set(
            (response.data?.data ?? [])
              .filter((item) => item.is_enabled)
              .map((item) => item.skill_id),
          ),
        ),
      )
      .catch(() => setInstalledIds(new Set()));

  useEffect(() => {
    void reloadInstalled();
  }, []);

  const toggleInstall = async (skillId: number) => {
    const installed = installedIds.has(skillId);
    try {
      if (installed) {
        await toggleSkill(skillId, false);
      } else {
        await installSkill(skillId);
      }
      await reloadInstalled();
      message.success(installed ? "Skill 已停用" : "Skill 安装成功");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "操作失败");
    }
  };

  return (
    <div>
      <header className="mb-5 flex flex-col gap-4 border-b border-(--color-border) pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1.5 inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.22em] text-(--color-accent-text)">
            <Sparkles className="size-3" />
            Skill Marketplace
          </div>
          <h2 className="text-[18px] font-bold tracking-tight text-(--color-text-primary)">
            探索技能
          </h2>
          <p className="mt-1 text-[12px] text-(--color-text-secondary)">
            发现社区创作者发布的技能，安装后即刻加入你的 Skill 库
          </p>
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
            onClick={() => navigate("/characters/installed")}
            title="查看我安装的技能"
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
              {installedIds.size}
            </span>
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {skills.map((skill) => {
          const installed = installedIds.has(skill.id);
          return (
            <div key={skill.id} data-anim>
              <SkillCard
                skill={skill}
                skillTypeColor={skillTypeColor}
                installed={installed}
                onToggleInstall={() => void toggleInstall(skill.id)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SkillCard({
  skill,
  skillTypeColor,
  installed,
  onToggleInstall,
}: {
  skill: Skill;
  skillTypeColor: Record<string, string>;
  installed: boolean;
  onToggleInstall: () => void;
}) {
  const meta = getSkillMeta(skill);
  const Icon = meta.Icon;
  const installCount =
    meta.installations + (installed && !meta.installed ? 1 : 0);

  return (
    <article
      className={`
        group flex h-full min-h-[226px] flex-col overflow-hidden rounded-2xl border bg-(--color-surface-raised) transition-all duration-300 hover:-translate-y-0.5 hover:border-(--color-accent)/35 hover:shadow-[var(--shadow-panel)] 
        ${installed ? "border-(--color-accent)/30" : "border-(--color-border)"}
      `}
    >
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <div
            className={`
              grid size-12 shrink-0 place-items-center rounded-xl
              ${meta.tone}
            `}
          >
            <Icon className="size-5" strokeWidth={1.9} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h3 className="truncate text-[15.5px] font-bold tracking-tight text-(--color-text-primary)">
                {skill.name}
              </h3>
              {meta.official && (
                <BadgeCheck
                  className="size-3.5 shrink-0 text-(--color-accent)"
                  aria-label="已验证创作者"
                />
              )}
            </div>

            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
              <UserRound className="size-3 shrink-0" />
              <span className="truncate">由 {meta.creator} 创建</span>
              <span className="size-0.5 shrink-0 rounded-full bg-(--color-text-secondary)/45" />
              <span className="shrink-0 tabular-nums">{meta.version}</span>
            </div>
          </div>
        </div>

        <p className="mt-3.5 line-clamp-2 min-h-10 text-[11.5px] leading-[1.7] text-(--color-text-secondary)">
          {skill.remark}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md border border-(--color-border) bg-(--color-surface-muted) px-2 py-1 text-[9.5px] font-medium text-(--color-text-secondary)">
            <FolderTree className="size-3" />
            {meta.category}
          </span>
          <span
            className={`rounded-md border px-2 py-1 text-[9.5px] font-semibold ${
              skillTypeColor[skill.type] ||
              "border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)"
            }`}
          >
            {skill.source || skill.type}
          </span>
          {skill.level > 0 && (
            <span className="rounded-md border border-(--color-border) bg-(--color-surface-muted) px-2 py-1 text-[9.5px] font-semibold tabular-nums text-(--color-text-secondary)">
              Lv.{skill.level}
            </span>
          )}
        </div>
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-(--color-border) bg-(--color-surface-muted)/30 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3 text-[10px] text-(--color-text-secondary)">
          <span className="inline-flex items-center gap-1.5" title="安装人数">
            <Users className="size-3.5" />
            <span className="font-semibold tabular-nums text-(--color-text-primary)">
              {formatCount(installCount)}
            </span>
            安装
          </span>
          <span className="inline-flex items-center gap-1" title="技能评分">
            <Star
              className="size-3.5 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span className="font-semibold tabular-nums text-(--color-text-primary)">
              {meta.rating}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleInstall}
          aria-pressed={installed}
          className={`
            inline-flex h-8 shrink-0 items-center justify-center gap-1.5
            rounded-lg px-3 text-[10.5px] font-bold transition-colors
            ${
              installed
                ? "border border-(--color-accent)/35 bg-(--color-accent)/10 text-(--color-accent-text) hover:bg-(--color-accent)/15"
                : "bg-(--color-accent-strong) text-(--color-accent-fg) hover:bg-(--color-accent-hover)"
            }
          `}
        >
          {installed ? (
            <>
              <Check className="size-3.5" />
              已安装
            </>
          ) : (
            <>
              <Download className="size-3.5" />
              安装
            </>
          )}
        </button>
      </footer>
    </article>
  );
}
