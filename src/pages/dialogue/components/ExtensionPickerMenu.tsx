import { useEffect, useRef, useState } from "react";
import { Blocks, Check, Loader2, Puzzle, Search, Wrench } from "lucide-react";
import { message } from "@/components/ui/message";
import {
  getInstalledClientTools,
  getMySkills,
  installClientTool,
  uninstallClientTool,
} from "@/services/api/client-characters";
import DialogueIconButton from "./DialogueIconButton";

interface Props {
  /** 本轮已选的技能 id（会随消息发给后端，指定要加载的技能） */
  selectedSkillIds: number[];
  onChange: (skillIds: number[]) => void;
  disabled?: boolean;
  /** 窄宽输入区里把触发按钮做成 44px 的操作宫格 */
  buttonClassName?: string;
}

interface Row {
  id: number;
  name: string;
  kind: "skill" | "tool";
  enabled: boolean;
  hint?: string;
}

/**
 * 输入框里的「扩展」选择器（菜单版）。
 *
 * 以前是居中弹窗，打断输入；现在和模型选择一样是贴着按钮展开的菜单：
 * - 技能：勾选后随消息以 skill_ids 提交，本轮加载该 Skill，可多选
 * - 工具：点击切换启用 / 停用（调后端 install / uninstall），启用后本轮自动生效
 */
export default function ExtensionPickerMenu({
  selectedSkillIds,
  onChange,
  disabled,
  buttonClassName,
}: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [keyword, setKeyword] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  // 打开时拉一次清单：刚在扩展中心装好的技能/工具要能立刻出现
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      getMySkills().catch(() => null),
      getInstalledClientTools().catch(() => null),
    ])
      .then(([skillResponse, toolResponse]) => {
        if (cancelled) return;
        const skills: Row[] = (skillResponse?.data?.data ?? [])
          .filter((item) => item.is_enabled)
          .map((item) => ({
            id: Number(item.skill_id),
            name: item.name || `技能 ${item.skill_id}`,
            kind: "skill" as const,
            enabled: true,
          }));
        const tools: Row[] = (toolResponse?.data?.data ?? []).map((item) => ({
          id: Number(item.tool_id),
          name: item.name || `工具 ${item.tool_id}`,
          kind: "tool" as const,
          enabled: Boolean(item.is_enabled),
        }));
        setRows([...skills, ...tools]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // 点外面、按 Esc 收起；关闭后清搜索词
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setKeyword("");
  }, [open]);

  const query = keyword.trim().toLowerCase();
  const visible = query
    ? rows.filter((row) => row.name.toLowerCase().includes(query))
    : rows;
  const skills = visible.filter((row) => row.kind === "skill");
  const tools = visible.filter((row) => row.kind === "tool");

  const toggleSkill = (id: number) => {
    onChange(
      selectedSkillIds.includes(id)
        ? selectedSkillIds.filter((item) => item !== id)
        : [...selectedSkillIds, id],
    );
  };

  /** 工具：点一下切换启用 / 停用（真实调用后端，影响本轮能不能用） */
  const toggleTool = async (row: Row) => {
    if (busyId === row.id) return;
    const enable = !row.enabled;
    setBusyId(row.id);
    try {
      const response = enable
        ? await installClientTool(row.id)
        : await uninstallClientTool(row.id);
      if (response.status !== 200) {
        throw new Error(response.info || "操作失败");
      }
      setRows((current) =>
        current.map((item) =>
          item.kind === "tool" && item.id === row.id
            ? { ...item, enabled: enable }
            : item,
        ),
      );
      message.success(enable ? "扩展已启用" : "扩展已停用");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={rootRef} className="relative flex items-center">
      <DialogueIconButton
        icon={Blocks}
        label={
          selectedSkillIds.length > 0
            ? `扩展 ${selectedSkillIds.length}`
            : "扩展技能"
        }
        title="选择本轮要加载的技能"
        active={selectedSkillIds.length > 0 || open}
        onClick={() => setOpen((value) => !value)}
        size="sm"
        disabled={disabled}
        className={buttonClassName}
      />

      {open && (
        <div
          role="dialog"
          aria-label="选择扩展"
          className="absolute bottom-9 right-0 z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel-solid) shadow-xl"
        >
          <div className="p-1.5 pb-0">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-(--dlg-text-faint)"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索技能 / 工具..."
                aria-label="搜索技能或工具"
                className="h-8 w-full rounded-lg bg-(--dlg-surface) pl-7 pr-2 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint)"
              />
            </div>
          </div>

          <div className="scrollbar-none max-h-[19rem] overflow-y-auto p-1.5">
            {loading ? (
              <div className="flex h-24 items-center justify-center text-(--dlg-text-muted)">
                <Loader2 className="size-4 animate-spin" />
              </div>
            ) : rows.length === 0 ? (
              <div className="flex h-24 flex-col items-center justify-center gap-1.5 text-[11.5px] text-(--dlg-text-muted)">
                <Puzzle className="size-4" />
                还没有安装任何扩展
              </div>
            ) : visible.length === 0 ? (
              <p className="px-2.5 py-4 text-center text-[11px] text-(--dlg-text-muted)">
                没有匹配的扩展
              </p>
            ) : (
              <>
                {skills.length > 0 && (
                  <div>
                    <div className="px-2.5 pb-1 pt-2 text-[10px] font-medium text-(--dlg-text-faint)">
                      技能（勾选后本轮加载，可多选）
                    </div>
                    {skills.map((row) => {
                      const checked = selectedSkillIds.includes(row.id);
                      return (
                        <button
                          key={`skill-${row.id}`}
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={checked}
                          onClick={() => toggleSkill(row.id)}
                          className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-(--dlg-text) transition-colors ${
                            checked
                              ? "bg-(--color-accent)/10"
                              : "hover:bg-(--dlg-hover)"
                          }`}
                        >
                          <span
                            className={`grid size-3.5 shrink-0 place-items-center rounded border ${
                              checked
                                ? "border-(--color-accent) bg-(--color-accent) text-white"
                                : "border-(--dlg-border)"
                            }`}
                            aria-hidden="true"
                          >
                            {checked && (
                              <Check className="size-2.5" strokeWidth={3} />
                            )}
                          </span>
                          <Wrench
                            className="size-3.5 shrink-0 text-(--dlg-text-muted)"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {row.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {tools.length > 0 && (
                  <div>
                    <div className="px-2.5 pb-1 pt-2 text-[10px] font-medium text-(--dlg-text-faint)">
                      工具（点击启用 / 停用）
                    </div>
                    {tools.map((row) => (
                      <button
                        key={`tool-${row.id}`}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={row.enabled}
                        onClick={() => void toggleTool(row)}
                        disabled={busyId === row.id}
                        className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors disabled:opacity-60 ${
                          row.enabled
                            ? "bg-(--color-accent)/10 text-(--dlg-text)"
                            : "text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                        }`}
                      >
                        <span
                          className={`grid size-3.5 shrink-0 place-items-center rounded border ${
                            row.enabled
                              ? "border-(--color-accent) bg-(--color-accent) text-white"
                              : "border-(--dlg-border)"
                          }`}
                          aria-hidden="true"
                        >
                          {row.enabled && (
                            <Check className="size-2.5" strokeWidth={3} />
                          )}
                        </span>
                        <Puzzle
                          className="size-3.5 shrink-0 text-(--dlg-text-muted)"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {row.name}
                        </span>
                        {busyId === row.id && (
                          <Loader2 className="size-3.5 shrink-0 animate-spin" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="border-t border-(--dlg-border) px-3 py-2 text-[10.5px] text-(--dlg-text-faint)">
            {selectedSkillIds.length > 0
              ? `已选 ${selectedSkillIds.length} 个技能，本轮生效`
              : "不选则由模型自动匹配技能"}
          </div>
        </div>
      )}
    </div>
  );
}
