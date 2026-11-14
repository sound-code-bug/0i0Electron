import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, PackageCheck } from "lucide-react";
import {
  getMySkills,
  toggleSkill,
  type InstalledSkill,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { SkillCard } from "@/pages/characters/skill";

export default function InstalledSkills() {
  const navigate = useNavigate();
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="min-h-full p-4 text-(--color-text-primary) sm:p-6 lg:p-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <header className="flex flex-col gap-4 border-b border-(--color-border) pb-4">
          <button
            type="button"
            onClick={() => navigate("/extensions")}
            className="
              inline-flex w-fit items-center gap-1.5 text-[11.5px] font-medium
              text-(--color-text-secondary) transition-colors
              hover:text-(--color-text-primary)
            "
          >
            <ArrowLeft className="size-3.5" />
            返回扩展中心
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
              这里是你已安装的扩展，随时可以停用或回到扩展中心发现更多
            </p>
          </div>
        </header>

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
              还没有安装任何扩展
            </p>
            <p className="mt-1 text-[11.5px] text-(--color-text-secondary)">
              去扩展中心看看，安装后会出现在这里
            </p>
            <button
              type="button"
              onClick={() => navigate("/extensions")}
              className="mt-3 text-[11px] font-bold text-(--color-accent-text) hover:underline"
            >
              前往扩展中心
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
