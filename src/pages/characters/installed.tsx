import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderTree,
  PackageCheck,
  Radio,
  RefreshCw,
} from "lucide-react";
import {
  getMySkills,
  syncInstalledSkillsToLocal,
  toggleSkill,
  type InstalledSkill,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { SkillCard } from "./skill";
import { useLocalSkillRegistry } from "@/hooks/use-local-skill-registry";

export default function InstalledSkills() {
  const navigate = useNavigate();
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const { snapshot: localRegistry, error: localRegistryError } =
    useLocalSkillRegistry();

  useEffect(() => {
    void getMySkills()
      .then((response) => setInstalledSkills(response.data?.data ?? []))
      .catch(() => setInstalledSkills([]))
      .finally(() => setLoading(false));
  }, []);

  const toggleInstall = async (skillId: number) => {
    const target = installedSkills.find((skill) => skill.skill_id === skillId);
    if (!target) return;
    const enabled = !target.is_enabled;
    const result = await toggleSkill(skillId, enabled);
    setInstalledSkills((current) =>
      current.map((skill) =>
        skill.skill_id === skillId ? { ...skill, is_enabled: enabled } : skill,
      ),
    );
    if (result.data?.local_save_error) {
      message.warning(
        `服务器状态已更新，但本地技能目录同步失败：${result.data.local_save_error}`,
      );
    } else {
      message.success(enabled ? "Skill 已启用" : "Skill 已停用");
    }
  };

  const resyncLocalSkills = async () => {
    setSyncingLocal(true);
    try {
      const result = await syncInstalledSkillsToLocal(true);
      const response = await getMySkills();
      setInstalledSkills(response.data?.data ?? []);
      if (result.errors.length > 0) {
        message.warning(`本地目录同步完成，但有 ${result.errors.length} 个失败`);
      } else {
        message.success(
          `本地目录已同步：${result.synced} 个可用，${result.removed} 个清理`,
        );
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "本地目录同步失败");
    } finally {
      setSyncingLocal(false);
    }
  };

  return (
    <div className="min-h-full p-4 text-(--color-text-primary) sm:p-6 lg:p-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <header className="flex flex-col gap-4 border-b border-(--color-border) pb-4">
          <button
            type="button"
            onClick={() => navigate("/characters/agents")}
            className="
              inline-flex w-fit items-center gap-1.5 text-[11.5px] font-medium
              text-(--color-text-secondary) transition-colors
              hover:text-(--color-text-primary)
            "
          >
            <ArrowLeft className="size-3.5" />
            返回技能市场
          </button>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.22em] text-(--color-accent-text)">
              <PackageCheck className="size-3" />
              My Skills
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[22px] font-bold tracking-tight text-(--color-text-primary)">
                我安装的
              </h1>
              <span className="rounded-md border border-(--color-accent)/30 bg-(--color-accent)/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-(--color-accent-text)">
                {installedSkills.length}
              </span>
            </div>
            <p className="text-[12.5px] text-(--color-text-secondary)">
              这里是你已安装的技能，随时可以卸载或回到市场发现更多
            </p>
          </div>
        </header>

        <section className="rounded-2xl border border-(--color-border) bg-(--color-surface-raised)/55 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-[13px] font-bold text-(--color-text-primary)">
                <FolderTree className="size-4 text-(--color-accent-text)" />
                本地技能注册表
                {localRegistry && (
                  <>
                    <span className="text-[10.5px] font-medium text-(--color-text-secondary)">
                      {localRegistry.entries.length} 个
                    </span>
                    <span className="rounded-md border border-(--color-border) px-1.5 py-0.5 font-mono text-[9px] text-(--color-text-secondary)">
                      UID {localRegistry.ownerUid}
                    </span>
                  </>
                )}
              </div>
              <p className="mt-1 text-[11px] text-(--color-text-secondary)">
                SKILL.md 的 YAML 头部会在启动时解析，文件变化后自动刷新。
              </p>
            </div>
            <div className="flex items-center gap-2">
              {localRegistry?.watching && (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/8 px-2.5 py-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <Radio className="size-3" />
                  热监听中
                </span>
              )}
              <button
                type="button"
                onClick={() => void resyncLocalSkills()}
                disabled={syncingLocal}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-surface-muted)/40 px-2.5 text-[10px] font-semibold text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw
                  className={`size-3 ${syncingLocal ? "animate-spin" : ""}`}
                />
                同步本地目录
              </button>
            </div>
          </div>

          {localRegistryError ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/8 px-3 py-2 text-[11px] text-red-600 dark:text-red-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              {localRegistryError}
            </p>
          ) : localRegistry ? (
            localRegistry.entries.length > 0 ? (
              <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {localRegistry.entries.map((entry) => {
                  const unavailable = entry.status === "unavailable";
                  return (
                    <div
                      key={entry.id}
                      className={`min-w-0 rounded-xl border px-3 py-2.5 ${
                        unavailable
                          ? "border-red-500/25 bg-red-500/6"
                          : "border-(--color-border) bg-(--color-surface-muted)/35"
                      }`}
                      title={entry.path}
                    >
                      <div className="flex items-center gap-2">
                        {unavailable ? (
                          <AlertTriangle className="size-3.5 shrink-0 text-red-500" />
                        ) : (
                          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-(--color-text-primary)">
                          {entry.name}
                        </span>
                        {entry.id.startsWith("system-plugin-") && (
                          <span className="shrink-0 rounded-full border border-(--color-accent)/25 bg-(--color-accent)/8 px-1.5 py-0.5 text-[8.5px] font-semibold text-(--color-accent-text)">
                            系统
                          </span>
                        )}
                        <span className="shrink-0 font-mono text-[9.5px] text-(--color-text-secondary)">
                          {entry.id}
                        </span>
                      </div>
                      <p
                        className={`mt-1 line-clamp-2 text-[10.5px] leading-relaxed ${
                          unavailable
                            ? "text-red-600 dark:text-red-400"
                            : "text-(--color-text-secondary)"
                        }`}
                      >
                        {unavailable
                          ? entry.error || "技能不可用"
                          : entry.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-(--color-border) px-3 py-4 text-center text-[11px] text-(--color-text-secondary)">
                本地技能目录中还没有 SKILL.md
              </p>
            )
          ) : (
            <p className="mt-3 text-[11px] text-(--color-text-secondary)">
              正在读取本地技能索引…
            </p>
          )}
        </section>

        {loading ? (
          <p className="py-12 text-center text-sm text-(--color-text-secondary)">
            加载中…
          </p>
        ) : installedSkills.length > 0 ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {installedSkills.map((skill) => (
              <SkillCard
                key={skill.skill_id}
                skill={{
                  id: skill.skill_id,
                  name: skill.name,
                  category: skill.category,
                  description: skill.description ?? skill.remark,
                  remark: skill.remark,
                  owner: skill.owner,
                  source: skill.source,
                  version: skill.version,
                  installed_count: skill.installed_count,
                  rating: skill.rating,
                  tags: skill.tags,
                }}
                installed
                onToggleInstall={() => void toggleInstall(skill.skill_id)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-(--color-border) bg-(--color-surface-muted)/30 px-6 py-12 text-center">
            <p className="text-[13px] font-semibold text-(--color-text-primary)">
              还没有安装任何技能
            </p>
            <p className="mt-1 text-[11.5px] text-(--color-text-secondary)">
              去技能市场看看，安装后会出现在这里
            </p>
            <button
              type="button"
              onClick={() => navigate("/characters/agents")}
              className="mt-3 text-[11px] font-bold text-(--color-accent-text) hover:underline"
            >
              前往技能市场
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
