import { useRef, useState } from "react";
import {
  CheckCircle2,
  FileArchive,
  FileText,
  Info,
  Pencil,
  Swords,
  Upload,
  X,
} from "lucide-react";

import {
  BasicInfo,
  CreateTip,
  Hint,
  Input,
  Label,
  PromptField,
  SectionTitle,
} from "./CreateShared";
import type { CreateFieldsProps, SkillSource } from "./CreateShared";

/* ─────────────────────────────────────────────
   技能专属常量
   ───────────────────────────────────────────── */

const SKILL_SOURCES: {
  key: SkillSource;
  label: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    key: "md",
    label: "Markdown",
    desc: "导入单个 .md 技能定义",
    icon: <FileText className="size-4" />,
  },
  {
    key: "zip",
    label: "压缩包",
    desc: "导入打包好的技能目录",
    icon: <FileArchive className="size-4" />,
  },
  {
    key: "custom",
    label: "自定义",
    desc: "手动填写全部字段",
    icon: <Pencil className="size-4" />,
  },
];

const SKILL_TYPES = ["主动", "被动", "终极"] as const;

const SKILL_CATEGORIES = [
  "战斗",
  "辅助",
  "时空",
  "自然",
  "星辰",
  "古风",
  "守护",
];

const TRIGGER_MAX = 8;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ─────────────────────────────────────────────
   技能创建
   ───────────────────────────────────────────── */

export function SkillCreate({
  form,
  patch,
  example,
  editing,
}: CreateFieldsProps & { editing?: boolean }) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [triggerDraft, setTriggerDraft] = useState("");
  const [pickedFile, setPickedFile] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const { skillSource, skillType, skillCategory, version, triggers, prompt } =
    form;

  const isImportMode = !editing && skillSource !== "custom";
  const hasFile = Boolean(pickedFile);

  const pickFile = (file: File | null | undefined) => {
    if (!file) return;
    setPickedFile({ name: file.name, size: file.size });
  };

  const chooseSource = (key: SkillSource) => {
    patch({ skillSource: key });
    setPickedFile(null);
    setDragging(false);
  };

  const addTrigger = () => {
    const value = triggerDraft.trim().replace(/[,，]$/, "");
    if (!value) return;
    patch({
      triggers:
        triggers.includes(value) || triggers.length >= TRIGGER_MAX
          ? triggers
          : [...triggers, value],
    });
    setTriggerDraft("");
  };

  const removeTrigger = (value: string) =>
    patch({ triggers: triggers.filter((t) => t !== value) });

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_288px]">
      <div className="space-y-9">
        {/* ── 调用名 ── */}
        <section>
          <SectionTitle>调用名</SectionTitle>
          <div className="mt-4">
            <Label>
              英文调用名
              <span className="ml-1.5 font-normal text-(--color-text-secondary)">
                程序按这个名字引用，改名不受中文名称影响
              </span>
            </Label>
            <Input
              value={form.callName}
              onChange={(v) => patch({ callName: v })}
              placeholder="persona-diary"
              max={40}
            />
            <Hint>只允许小写字母、数字和连字符，例如 persona-diary；留空会自动生成。</Hint>
          </div>
        </section>

        {/* ── 导入方式（编辑模式隐藏） ── */}
        {!editing && (
          <section>
            <SectionTitle>导入方式</SectionTitle>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {SKILL_SOURCES.map(({ key, label, desc, icon }) => {
                const active = skillSource === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => chooseSource(key)}
                    aria-pressed={active}
                    className={`group relative flex flex-col items-start gap-2.5 overflow-hidden rounded-xl border p-3.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 ${
                      active
                        ? "border-(--color-accent)/50 bg-(--color-accent)/8 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                        : "border-(--color-border) hover:border-(--color-accent)/30 hover:bg-(--color-surface-muted)/50"
                    }`}
                  >
                    <span
                      className={`absolute inset-x-0 top-0 h-0.5 origin-left transition-transform duration-200 ${
                        active ? "scale-x-100" : "scale-x-0"
                      } bg-(--color-accent)`}
                      aria-hidden="true"
                    />
                    <span
                      className={`flex size-8 items-center justify-center rounded-lg transition-all duration-200 ${
                        active
                          ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                          : "bg-(--color-surface-muted) text-(--color-text-secondary) group-hover:bg-(--color-surface-muted)/80"
                      }`}
                    >
                      {icon}
                    </span>
                    <span className="text-[12.5px] font-medium text-(--color-text-primary)">
                      {label}
                    </span>
                    <span className="text-[10.5px] leading-relaxed text-(--color-text-secondary)">
                      {desc}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 导入模式：上传区 */}
            {isImportMode && (
              <div className="mt-4">
                <input
                  ref={importInputRef}
                  type="file"
                  accept={skillSource === "zip" ? ".zip" : ".md,.markdown"}
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                {pickedFile ? (
                  <div className="flex items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3.5 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent-text)">
                      {skillSource === "zip" ? (
                        <FileArchive className="size-4" />
                      ) : (
                        <FileText className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-(--color-text-primary)">
                        {pickedFile.name}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-(--color-text-secondary)">
                        {formatSize(pickedFile.size)} ·{" "}
                        {skillSource === "zip"
                          ? "包内需包含 SKILL.md"
                          : "支持 front-matter 字段"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="shrink-0 rounded-md px-2 py-1 text-[11.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                    >
                      重新选择
                    </button>
                    <button
                      type="button"
                      title="移除文件"
                      onClick={() => setPickedFile(null)}
                      className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      pickFile(e.dataTransfer.files?.[0]);
                    }}
                    className={`flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed px-6 py-10 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 ${
                      dragging
                        ? "border-(--color-accent) bg-(--color-accent)/8"
                        : "border-(--color-border) hover:border-(--color-accent)/40 hover:bg-(--color-surface-muted)/40"
                    }`}
                  >
                    <span
                      className={`flex size-10 items-center justify-center rounded-full transition-colors ${
                        dragging
                          ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                          : "bg-(--color-surface-muted) text-(--color-text-secondary)"
                      }`}
                    >
                      <Upload className="size-4" />
                    </span>
                    <span className="text-[12.5px] font-medium text-(--color-text-primary)">
                      拖拽
                      {skillSource === "zip" ? " .zip 压缩包" : " .md 文件"}
                      到这里，或点击选择
                    </span>
                    <span className="max-w-[380px] text-center text-[10.5px] leading-relaxed text-(--color-text-secondary)">
                      {skillSource === "zip"
                        ? "压缩包可包含 SKILL.md 与相关资源，导入后自动读取技能定义"
                        : "单个 Markdown 文件，可在开头用 front-matter 声明 name / description / triggers"}
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* ── 导入模式：文件解析回显 ── */}
        {isImportMode && hasFile && (
          <section>
            <SectionTitle>
              文件解析
              <span className="ml-2 text-[10.5px] font-normal text-(--color-text-secondary)">
                以下字段来自文件，无需手动填写
              </span>
            </SectionTitle>

            <div className="mt-4 overflow-hidden rounded-xl border border-(--color-border) bg-(--color-surface-muted)/30">
              <div className="flex items-center gap-2 border-b border-(--color-border) px-3.5 py-2.5">
                <CheckCircle2 className="size-3.5 text-(--color-accent)" />
                <span className="text-[11.5px] font-medium text-(--color-text-primary)">
                  已读取
                </span>
                <span className="min-w-0 flex-1 truncate text-right text-[10.5px] text-(--color-text-secondary)">
                  {pickedFile!.name} · {formatSize(pickedFile!.size)}
                </span>
              </div>

              <div className="space-y-3 px-3.5 py-3.5">
                <ParsedRow label="技能名" value={form.name} />
                <ParsedRow label="描述" value={form.description} />
                <ParsedRow label="触发词" value={triggers.join("、")} />
                <ParsedRow label="版本" value={version} />
              </div>
            </div>

            <Hint>
              <Info className="mr-1 inline size-3 align-[-2px]" />
              如需修改解析结果，请调整文件内容后重新上传。
            </Hint>
          </section>
        )}

        {/* ── 自定义模式：完整表单 ── */}
        {!isImportMode && (
          <>
            <BasicInfo form={form} patch={patch} example={example} />

            <section>
              <SectionTitle>技能属性</SectionTitle>
              <div className="mt-4 space-y-6">
                <div>
                  <Label>技能类型</Label>
                  <div className="flex flex-wrap gap-2">
                    {SKILL_TYPES.map((t) => {
                      const active = skillType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => patch({ skillType: t })}
                          aria-pressed={active}
                          className={`rounded-full border px-3.5 py-1.5 text-[12.5px] transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 ${
                            active
                              ? "border-(--color-accent)/30 bg-(--color-accent)/10 text-(--color-accent-text)"
                              : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                  <Hint>主动需触发发动，被动持续生效，终极有使用代价</Hint>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <Label>分类</Label>
                    <Input
                      value={skillCategory}
                      onChange={(v) => patch({ skillCategory: v })}
                      placeholder="例如：战斗 / 辅助 / 时空"
                      max={20}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SKILL_CATEGORIES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => patch({ skillCategory: c })}
                          className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                            skillCategory === c
                              ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                              : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <Label>版本</Label>
                    <Input
                      value={version}
                      onChange={(v) => patch({ version: v })}
                      placeholder="例如：v1.0"
                      max={16}
                    />
                    <Hint>便于后续更新时区分新旧版本</Hint>
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between">
                    <Label>触发词</Label>
                    <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
                      {triggers.length}/{TRIGGER_MAX}
                    </span>
                  </div>
                  <Input
                    value={triggerDraft}
                    onChange={setTriggerDraft}
                    placeholder="输入触发词后回车，例如：月圆"
                    max={12}
                    onEnter={addTrigger}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {triggers.map((t) => (
                      <span
                        key={t}
                        className="flex items-center gap-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) px-2 py-1 text-[11.5px] animate-[popIn_0.25s_ease]"
                      >
                        {t}
                        <button
                          type="button"
                          title="移除"
                          onClick={() => removeTrigger(t)}
                          className="text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={addTrigger}
                      disabled={
                        !triggerDraft.trim() || triggers.length >= TRIGGER_MAX
                      }
                      className="rounded-md px-2 py-1 text-[11.5px] text-(--color-accent-text) transition-colors hover:bg-(--color-accent)/10 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      + 添加
                    </button>
                  </div>
                  <Hint>
                    对话中出现这些词时更容易发动该技能，最多 {TRIGGER_MAX} 个
                  </Hint>
                </div>
              </div>
            </section>

            <PromptField
              value={prompt}
              onChange={(v) => patch({ prompt: v })}
              placeholder="描述技能何时发动、产生什么效果，例如：当对话满足触发条件时……"
            />
          </>
        )}

        {/* ── 导入模式：补充字段 ── */}
        {isImportMode && hasFile && (
          <section>
            <SectionTitle>
              补充信息
              <span className="ml-2 text-[10.5px] font-normal text-(--color-text-secondary)">
                文件通常不包含以下字段
              </span>
            </SectionTitle>

            <div className="mt-4 space-y-5">
              <div>
                <Label>技能类型</Label>
                <div className="flex flex-wrap gap-2">
                  {SKILL_TYPES.map((t) => {
                    const active = skillType === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => patch({ skillType: t })}
                        aria-pressed={active}
                        className={`rounded-full border px-3.5 py-1.5 text-[12.5px] transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 ${
                          active
                            ? "border-(--color-accent)/30 bg-(--color-accent)/10 text-(--color-accent-text)"
                            : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
                <Hint>文件未声明，需要手动指定</Hint>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <Label>分类</Label>
                  <Input
                    value={skillCategory}
                    onChange={(v) => patch({ skillCategory: v })}
                    placeholder="例如：战斗 / 辅助 / 时空"
                    max={20}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SKILL_CATEGORIES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => patch({ skillCategory: c })}
                        className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                          skillCategory === c
                            ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                            : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label>版本</Label>
                  <Input
                    value={version}
                    onChange={(v) => patch({ version: v })}
                    placeholder="例如：v1.0"
                    max={16}
                  />
                  <Hint>文件未声明时使用此值</Hint>
                </div>
              </div>
            </div>
          </section>
        )}

        <CreateTip>
          {isImportMode
            ? "文件中的字段会自动读取，只需补充类型与分类即可。"
            : "说清触发条件与效果上限，比如「每次战斗只能用一次」比「很强」更好。"}
        </CreateTip>
      </div>

      {/* ── 预览 ── */}
      <aside className="sticky top-24 hidden lg:block">
        <SkillPreview
          name={form.name}
          description={form.description}
          image={form.cover}
          skillType={skillType}
          skillCategory={skillCategory}
          version={version}
          triggers={triggers}
          prompt={prompt}
          source={editing ? "custom" : skillSource}
          fileName={pickedFile?.name ?? ""}
        />
      </aside>
    </div>
  );
}

/* ─────────────────────────────────────────────
   只读行
   ───────────────────────────────────────────── */

function ParsedRow({ label, value }: { label: string; value?: string }) {
  const empty = !value?.trim();
  return (
    <div className="flex items-start gap-3 text-[11.5px]">
      <span className="w-14 shrink-0 text-(--color-text-secondary)">
        {label}
      </span>
      <span
        className={`min-w-0 flex-1 break-words ${
          empty
            ? "text-(--color-text-secondary)/60"
            : "text-(--color-text-primary)"
        }`}
      >
        {empty ? "文件未声明" : value}
      </span>
    </div>
  );
}

/* ─────────────────────────────────────────────
   技能预览
   ───────────────────────────────────────────── */

function SkillPreview({
  name,
  description,
  image,
  skillType,
  skillCategory,
  version,
  triggers,
  prompt,
  source,
  fileName,
}: {
  name: string;
  description: string;
  image: string;
  skillType: string;
  skillCategory: string;
  version: string;
  triggers: string[];
  prompt: string;
  source: SkillSource;
  fileName: string;
}) {
  const picked = SKILL_SOURCES.find((s) => s.key === source);
  const hasName = Boolean(name.trim());

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60">
      <div className="relative h-20 bg-gradient-to-br from-(--color-accent)/12 via-(--color-accent)/4 to-transparent">
        <div className="absolute -bottom-5 left-4 flex size-12 items-center justify-center overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-sm">
          {image ? (
            <img src={image} alt="" className="size-full object-cover" />
          ) : (
            <Swords className="size-4 text-(--color-text-secondary)" />
          )}
        </div>
      </div>

      <div className="px-4 pb-4 pt-7">
        <p
          className={`truncate text-[13.5px] font-semibold ${
            hasName
              ? "text-(--color-text-primary)"
              : "text-(--color-text-secondary)"
          }`}
        >
          {name.trim() || "未命名技能"}
        </p>

        <p className="mt-2 flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full border border-(--color-accent)/30 bg-(--color-accent)/10 px-2 py-0.5 text-[10.5px] text-(--color-accent-text)"
          >
            {skillType}
          </span>
          <span className="rounded-full border border-(--color-border) px-2 py-0.5 text-[10.5px] text-(--color-text-secondary)">
            {skillCategory.trim() || "未分类"}
          </span>
          <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
            {version.trim() || "v1.0"}
          </span>
        </p>

        <p className="mt-3 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
          {description.trim() || "还没有描述"}
        </p>

        <div className="mt-4">
          <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-(--color-text-secondary)">
            触发词
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {triggers.length > 0 ? (
              triggers.map((t) => (
                <span
                  key={t}
                  className="rounded-md bg-(--color-surface-muted) px-2 py-0.5 text-[11px]"
                >
                  {t}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-(--color-text-secondary)">
                暂无
              </span>
            )}
          </div>
        </div>

        <div className="mt-4">
          <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-(--color-text-secondary)">
            提示词
          </p>
          <p className="mt-2 rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-2.5 font-mono text-[11px] leading-relaxed text-(--color-text-secondary) line-clamp-5 whitespace-pre-wrap break-words">
            {prompt.trim() || "留空则自动生成"}
          </p>
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-(--color-border) pt-3 text-[10.5px] text-(--color-text-secondary)">
          {picked?.icon}
          <span>{picked?.label}</span>
          {fileName && (
            <span className="min-w-0 flex-1 truncate text-right">
              {fileName}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}