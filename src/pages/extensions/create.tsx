import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Info,
  Layers,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  Tag,
  Wand2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/ui/image-upload";
import { message } from "@/components/ui/message";
import { RequireLogin } from "@/components/AuthGuard";
import { LoginRequiredState } from "@/components/ui/empty-state";
import {
  Input,
  Label,
  Hint,
  SectionTitle,
  CreateTip,
} from "@/pages/scenes/caeate/CreateShared";
import {
  createSkill,
  getMyCreatedSkillDetail,
  submitMyCreatedSkill,
  updateMyCreatedSkill,
} from "@/services/api/client-characters";
import {
  SKILL_CATEGORY_OPTIONS,
  skillCategoryLabel,
} from "@/services/capability-label";
import { useScenesStore } from "@/stores/scenesStore";
import { attachUrl } from "@/utils/attach";
import "./ext-create.css";

/* ─────────────────────────────────────────────
   常量
   ───────────────────────────────────────────── */

const LIMITS = {
  name: 30,
  description: 100,
  whenToUse: 500,
  body: 4000,
  callName: 40,
  version: 16,
  trigger: 12,
  triggers: 8,
};

const TRIGGER_MAX = LIMITS.triggers;

/** 技能指令模板：结构对齐后台的 instruction / workflow 配置 */
const INSTRUCTION_TEMPLATE = `## 目标
用一句话说明这个技能要解决的问题。

## 什么时候用
当用户……时使用本技能。

## 执行步骤
1. 确认用户的需求和当前上下文
2. 需要时调用可用工具获取真实信息
3. 整理结果并给出结论

## 输出要求
- 用简洁的中文回答
- 说明实际执行的动作和结果

## 失败处理
- 工具失败时说明原因和替代方案，不要编造结果
`;

/** 与后台一致：把调用名规范成小写字母 + 数字 + 连字符/下划线 */
function normalizeCallName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/[-_]{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, LIMITS.callName);
}

interface ExtensionForm {
  name: string;
  callName: string;
  description: string;
  icon: string;
  category: string;
  version: string;
  whenToUse: string;
  triggers: string[];
  body: string;
}

const INITIAL_FORM: ExtensionForm = {
  name: "",
  callName: "",
  description: "",
  icon: "",
  category: "other",
  version: "1.0.0",
  whenToUse: "",
  triggers: [],
  body: "",
};

/* ─────────────────────────────────────────────
   页面
   ───────────────────────────────────────────── */

function ExtensionCreateContent() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editingId = params.get("id") ? Number(params.get("id")) : null;
  const fromScenes = params.get("from") === "scenes";
  const backTarget = fromScenes ? "/scenes" : "/extensions";

  const addItem = useScenesStore((s) => s.addItem);
  const updateItem = useScenesStore((s) => s.updateItem);

  const [form, setForm] = useState<ExtensionForm>(INITIAL_FORM);
  const [triggerDraft, setTriggerDraft] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [loading, setLoading] = useState(editingId != null);
  const [saving, setSaving] = useState<"audit" | "draft" | null>(null);
  const [auditStatus, setAuditStatus] = useState<number | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const templateRef = useRef<HTMLDivElement>(null);

  /** 用户没填调用名时使用，避免每次渲染都变化 */
  const [autoCallName] = useState(
    () => `skill-${Math.random().toString(36).slice(2, 8)}`,
  );

  const isEditing = editingId != null;
  const patch = (next: Partial<ExtensionForm>) =>
    setForm((current) => ({ ...current, ...next }));

  const callNamePreview = useMemo(
    () =>
      normalizeCallName(form.callName) ||
      normalizeCallName(form.name) ||
      autoCallName,
    [form.callName, form.name, autoCallName],
  );

  /** 历史数据可能带非枚举分类（如「战斗」），补一个胶囊保证可选中 */
  const categoryOptions = useMemo(() => {
    const current = form.category.trim();
    if (
      current &&
      !SKILL_CATEGORY_OPTIONS.some((option) => option.value === current)
    ) {
      return [
        ...SKILL_CATEGORY_OPTIONS,
        { value: current, label: current, short: current },
      ];
    }
    return SKILL_CATEGORY_OPTIONS;
  }, [form.category]);

  const checks = useMemo(
    () => [
      { label: "扩展名称", ok: Boolean(form.name.trim()) },
      { label: "一句话描述", ok: Boolean(form.description.trim()) },
      { label: "分类", ok: Boolean(form.category.trim()) },
      {
        label: "技能指令",
        ok: form.body.trim().length >= 10,
      },
    ],
    [form.name, form.description, form.category, form.body],
  );
  const doneCount = checks.filter((item) => item.ok).length;

  /* 编辑：回填详情 */
  useEffect(() => {
    if (editingId == null) return;
    let cancelled = false;

    void getMyCreatedSkillDetail(editingId)
      .then((response) => {
        if (cancelled) return;
        if (response.status !== 200 || !response.data) {
          message.error(response.info || "扩展不存在或无权编辑");
          navigate(backTarget, { replace: true });
          return;
        }
        const detail = response.data;
        setForm({
          name: (detail.display_name || detail.name || "").trim(),
          callName: (detail.call_name || detail.name || "").trim(),
          description: (detail.description || detail.remark || "").trim(),
          icon: detail.icon || "",
          category: detail.category || "other",
          version: detail.version || "1.0.0",
          whenToUse: detail.when_to_use || "",
          triggers: detail.tags ?? [],
          body: detail.body || "",
        });
        setAuditStatus(detail.audit_status ?? null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        message.error(error instanceof Error ? error.message : "扩展加载失败");
        navigate(backTarget, { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  /* 模板弹层：点击外部关闭 */
  useEffect(() => {
    if (!templateOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!templateRef.current?.contains(event.target as Node)) {
        setTemplateOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [templateOpen]);

  const triggers = form.triggers;

  const addTrigger = () => {
    const value = triggerDraft.trim().replace(/[,，]$/, "");
    if (!value) return;
    if (triggers.includes(value) || triggers.length >= TRIGGER_MAX) {
      setTriggerDraft("");
      return;
    }
    patch({ triggers: [...triggers, value] });
    setTriggerDraft("");
  };

  const removeTrigger = (value: string) =>
    patch({ triggers: triggers.filter((item) => item !== value) });

  const insertTemplate = () => {
    setTemplateOpen(false);
    if (form.body.includes("## 执行步骤")) {
      message.info("技能指令里已经有模板结构了");
      return;
    }
    patch({
      body: form.body.trim()
        ? `${form.body.trim()}\n\n${INSTRUCTION_TEMPLATE}`
        : INSTRUCTION_TEMPLATE,
    });
  };

  /** 把这次保存的结果同步进「我的创作」列表，返回列表页时无需等待重新拉取 */
  const syncStore = (status: number, skillId: number) => {
    const category = form.category.trim() || "other";
    const item = {
      name: form.name.trim(),
      display_name: form.name.trim(),
      call_name: callNamePreview,
      category: 3 as const,
      categoryName: skillCategoryLabel(category),
      description: form.description.trim(),
      image: form.icon ? attachUrl(form.icon) : undefined,
      useCount: 0,
      auditStatus: status,
      skillCategory: category,
      version: form.version.trim() || "1.0.0",
      triggers: form.triggers,
      tags: form.triggers,
      prompt: form.body.trim(),
      importSource: "custom" as const,
      skillOrigin: "user" as const,
      canSubmit: status === -2 || status === -1,
    };
    if (editingId != null) updateItem(skillId, item);
    else addItem(item);
  };

  const submit = async (mode: "audit" | "draft") => {
    if (saving) return;
    if (!form.name.trim()) {
      message.warning("请填写扩展名称");
      return;
    }
    if (!form.description.trim()) {
      message.warning("请填写一句话描述");
      return;
    }
    if (form.body.trim().length < 10) {
      message.warning("技能指令至少写清楚这个技能要做什么");
      return;
    }

    setSaving(mode);
    /** 已写入服务器的技能 id：提交审核失败时仍算保存成功 */
    let savedId: number | null = null;
    try {
      const payload = {
        name: callNamePreview,
        display_name: form.name.trim(),
        call_name: callNamePreview,
        description: form.description.trim(),
        icon: form.icon || undefined,
        category: form.category.trim() || "other",
        version: form.version.trim() || "1.0.0",
        when_to_use: form.whenToUse.trim() || undefined,
        body: form.body.trim(),
        tags: form.triggers,
      };

      if (editingId != null) {
        const response = await updateMyCreatedSkill(editingId, payload);
        if (response.status !== 200) {
          throw new Error(response.info || "保存失败");
        }
        savedId = editingId;
        let status = response.data?.audit_status ?? -2;
        if (mode === "audit") {
          const submitResponse = await submitMyCreatedSkill(editingId);
          if (submitResponse.status !== 200) {
            throw new Error(submitResponse.info || "提交审核失败");
          }
          status = 0;
        }
        if (response.data?.local_save_error) {
          message.warning(
            `已保存，但本地技能目录同步失败：${response.data.local_save_error}`,
          );
        } else {
          message.success(mode === "audit" ? "已保存并提交审核" : "扩展已保存");
        }
        setAuditStatus(status);
        syncStore(status, editingId);
      } else {
        const response = await createSkill(payload);
        if (response.status !== 200 || !response.data?.skill_id) {
          throw new Error(response.info || "创建失败");
        }
        const skillId = response.data.skill_id;
        savedId = skillId;
        let status = -2;
        if (mode === "audit") {
          const submitResponse = await submitMyCreatedSkill(skillId);
          if (submitResponse.status !== 200) {
            throw new Error(submitResponse.info || "提交审核失败");
          }
          status = 0;
        }
        if (response.data.local_save_error) {
          message.warning(
            `扩展已创建，但本地副本保存失败：${response.data.local_save_error}`,
          );
        } else {
          message.success(
            mode === "audit"
              ? "扩展已创建并提交审核"
              : "扩展已保存为草稿，可在「我的创作」提交审核",
          );
        }
        setAuditStatus(status);
        syncStore(status, skillId);
      }
      navigate(backTarget);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "保存失败";
      if (savedId != null) {
        // 技能已经写进去了，只是提交审核失败：按草稿处理，避免用户重复创建
        syncStore(-2, savedId);
        setAuditStatus(-2);
        message.warning(`${reason}，已保存为草稿，可在「我的创作」提交审核`);
        navigate(backTarget);
        return;
      }
      message.error(reason);
    } finally {
      setSaving(null);
    }
  };

  const statusLabel =
    auditStatus === 1
      ? "已通过"
      : auditStatus === 0
        ? "待审核"
        : auditStatus === -1
          ? "已驳回"
          : "草稿";

  return (
    <div className="relative min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--color-accent)_9%,transparent),transparent_70%)]" />

      {/* ═════════ 顶栏 ═════════ */}
      <header className="sticky top-0 z-20 border-b border-(--color-border)/60 bg-(--color-bg-primary)/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            title={fromScenes ? "返回我的创作" : "返回扩展中心"}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="h-7 w-px shrink-0 bg-(--color-border)" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[10.5px] text-(--color-text-secondary)">
              <button
                type="button"
                onClick={() => navigate(backTarget)}
                className="transition-colors hover:text-(--color-text-primary)"
              >
                {fromScenes ? "我的创作" : "扩展中心"}
              </button>
              <ChevronRight className="size-3 opacity-60" />
              <span>扩展</span>
            </div>
            <h1 className="truncate text-[18px] font-semibold tracking-[-0.02em] leading-tight">
              {isEditing ? "编辑扩展" : "新建扩展"}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {(!isEditing || auditStatus === -2 || auditStatus === -1) && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={saving !== null}
                onClick={() => void submit("audit")}
              >
                {saving === "audit" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                <span className="hidden sm:inline">保存并提交审核</span>
                <span className="sm:hidden">提交审核</span>
              </Button>
            )}
            <Button
              size="sm"
              className="gap-1.5 bg-(--color-accent-strong) text-(--color-accent-fg) hover:bg-(--color-accent-hover)"
              disabled={saving !== null}
              onClick={() => void submit("draft")}
            >
              {saving === "draft" && (
                <Loader2 className="size-3.5 animate-spin" />
              )}
              {saving === "draft" ? "保存中…" : isEditing ? "保存修改" : "保存为草稿"}
            </Button>
          </div>
        </div>
      </header>

      {/* ═════════ 主体 ═════════ */}
      <main className="relative mx-auto grid max-w-6xl gap-8 px-5 pb-20 pt-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <div className="min-w-0">
          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-[12px] text-(--color-text-secondary)">
              <Loader2 className="size-4 animate-spin" />
              正在加载扩展…
            </div>
          ) : (
            <div className="ext-form">
              {isEditing && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--color-border) bg-(--color-surface-muted)/40 px-3.5 py-2.5 text-[11px] text-(--color-text-secondary)">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-(--color-bg-primary) px-2 py-0.5 font-medium text-(--color-text-primary)">
                    <span
                      className={`size-1.5 rounded-full ${
                        auditStatus === 1
                          ? "bg-emerald-500"
                          : auditStatus === 0
                            ? "bg-amber-500"
                            : auditStatus === -1
                              ? "bg-red-500"
                              : "bg-slate-400"
                      }`}
                    />
                    当前状态：{statusLabel}
                  </span>
                  保存后会回到草稿状态，需要重新提交审核
                </div>
              )}

              {/* ── 基础信息 ── */}
              <section>
                <SectionTitle>基础信息</SectionTitle>
                <div className="mt-4 space-y-5">
                  <div className="flex items-start gap-4">
                    <ImageUpload
                      value={form.icon}
                      onChange={(path) => patch({ icon: path })}
                      label="图标"
                      size="size-[64px]"
                    />
                    <div className="min-w-0 flex-1">
                      <Label required>扩展名称</Label>
                      <Input
                        value={form.name}
                        onChange={(value) => patch({ name: value })}
                        placeholder="例如：会议纪要整理"
                        max={LIMITS.name}
                      />
                    </div>
                  </div>

                  <div>
                    <Label required>一句话描述</Label>
                    <Input
                      value={form.description}
                      onChange={(value) => patch({ description: value })}
                      placeholder="例如：把零散对话整理成结构化会议纪要"
                      max={LIMITS.description}
                      textarea
                      rows={2}
                    />
                    <Hint>会显示在扩展卡片上，写清楚「解决什么问题」即可。</Hint>
                  </div>

                  <div>
                    <Label required>分类</Label>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {categoryOptions.map((option) => {
                        const active = form.category === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => patch({ category: option.value })}
                            aria-pressed={active}
                            className={`rounded-full border px-3 py-1 text-[11.5px] transition-colors ${
                              active
                                ? "border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)"
                                : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:text-(--color-text-primary)"
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                    <Hint>分类与后台保持一致，扩展中心会按它归类展示。</Hint>
                  </div>
                </div>
              </section>

              {/* ── 触发方式 ── */}
              <section>
                <SectionTitle>触发方式</SectionTitle>
                <div className="mt-4 space-y-5">
                  <div>
                    <Label>什么时候用</Label>
                    <Input
                      value={form.whenToUse}
                      onChange={(value) => patch({ whenToUse: value })}
                      placeholder="例如：用户需要总结会议、整理讨论结论时"
                      max={LIMITS.whenToUse}
                      textarea
                      rows={3}
                    />
                    <Hint>模型据此判断何时调用这个技能，写清场景比写清功能更有效。</Hint>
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
                      placeholder="输入触发词后回车，例如：会议纪要"
                      max={LIMITS.trigger}
                      onEnter={addTrigger}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {triggers.map((trigger) => (
                        <span
                          key={trigger}
                          className="flex items-center gap-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) px-2 py-1 text-[11.5px]"
                        >
                          {trigger}
                          <button
                            type="button"
                            title="移除"
                            onClick={() => removeTrigger(trigger)}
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
                      对话里出现这些词时更容易触发，最多 {TRIGGER_MAX} 个；对应后台的技能触发词。
                    </Hint>
                  </div>
                </div>
              </section>

              {/* ── 技能指令 ── */}
              <section>
                <div className="flex items-center justify-between gap-3">
                  <SectionTitle>技能指令</SectionTitle>
                  <div ref={templateRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setTemplateOpen((open) => !open)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                    >
                      <Wand2 className="size-3" />
                      插入模板
                      <ChevronDown
                        className={`size-3 transition-transform ${
                          templateOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {templateOpen && (
                      <div className="absolute right-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-1.5 shadow-[var(--shadow-panel)]">
                        <button
                          type="button"
                          onClick={insertTemplate}
                          className="flex w-full items-start gap-2 rounded-lg p-2 text-left transition-colors hover:bg-(--color-surface-muted)"
                        >
                          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-(--color-accent)/10 text-(--color-accent-text)">
                            <Layers className="size-3.5" />
                          </span>
                          <span>
                            <span className="block text-[11.5px] font-medium">
                              执行指令模板
                            </span>
                            <span className="mt-0.5 block text-[10px] leading-relaxed text-(--color-text-secondary)">
                              目标 / 使用场景 / 步骤 / 输出 / 失败处理
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-4">
                  <Input
                    value={form.body}
                    onChange={(value) => patch({ body: value })}
                    placeholder="描述这个技能的执行方法：什么时候用、按什么步骤做、输出什么、失败怎么办…"
                    max={LIMITS.body}
                    textarea
                    rows={12}
                    mono
                  />
                  <Hint>
                    对应后台的技能指令：写清步骤、工具规则与输出要求，模型会把它当成执行说明。
                  </Hint>
                </div>
              </section>

              {/* ── 高级 ── */}
              <section className="rounded-xl border border-(--color-border)/70">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((open) => !open)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[12.5px] font-semibold">高级设置</span>
                    <span className="truncate text-[10.5px] text-(--color-text-secondary)">
                      调用名 {callNamePreview} · v{form.version || "1.0.0"}
                    </span>
                  </span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 text-(--color-text-secondary) transition-transform ${
                      advancedOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {advancedOpen && (
                  <div className="grid gap-5 border-t border-(--color-border)/70 px-4 py-4 sm:grid-cols-2">
                    <div>
                      <Label>英文调用名</Label>
                      <Input
                        value={form.callName}
                        onChange={(value) => patch({ callName: value })}
                        placeholder={autoCallName}
                        max={LIMITS.callName}
                      />
                      <Hint>
                        程序按这个名字引用技能，留空会自动生成（当前：
                        {callNamePreview}）。
                      </Hint>
                    </div>
                    <div>
                      <Label>版本</Label>
                      <Input
                        value={form.version}
                        onChange={(value) => patch({ version: value })}
                        placeholder="1.0.0"
                        max={LIMITS.version}
                      />
                      <Hint>便于后续更新时区分新旧版本。</Hint>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* ── 右侧：预览与提示 ── */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-3">
            <ExtensionPreview
              form={form}
              callName={callNamePreview}
              categoryLabel={skillCategoryLabel(form.category)}
              editing={isEditing}
            />

            <div className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium">
                  <CheckCircle2 className="size-3.5 text-(--color-accent)" />
                  创建检查
                </span>
                <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
                  {doneCount}/{checks.length}
                </span>
              </div>
              <div className="mt-2.5 space-y-2">
                {checks.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-2 text-[11px]"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Circle className="size-3.5 shrink-0 text-(--color-text-secondary)/35" />
                    )}
                    <span
                      className={
                        item.ok
                          ? "text-(--color-text-primary)"
                          : "text-(--color-text-secondary)"
                      }
                    >
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
              {triggers.length === 0 && (
                <p className="mt-2.5 flex items-start gap-1.5 border-t border-(--color-border)/60 pt-2.5 text-[10px] leading-relaxed text-(--color-text-secondary)">
                  <Info className="mt-[1px] size-3 shrink-0 opacity-60" />
                  再补充 1–3 个触发词，模型更容易在对话里想起它。
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-5">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium">
                <Lightbulb className="size-3.5 text-(--color-accent)" />
                写作提示
              </div>
              <ul className="mt-2 space-y-1.5">
                {[
                  "描述写「解决什么问题」，而不是实现细节",
                  "技能指令写清步骤、输出格式和失败处理",
                  "触发词用用户真实会说的词，避免太宽泛",
                  "保存后可在「我的创作」里提交审核",
                ].map((tip) => (
                  <li
                    key={tip}
                    className="flex gap-1.5 text-[10.5px] leading-relaxed text-(--color-text-secondary)"
                  >
                    <span className="mt-[5px] size-1 shrink-0 rounded-full bg-(--color-text-secondary)/40" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

/* ─────────────────────────────────────────────
   预览卡片
   ───────────────────────────────────────────── */

function ExtensionPreview({
  form,
  callName,
  categoryLabel,
  editing,
}: {
  form: ExtensionForm;
  callName: string;
  categoryLabel: string;
  editing: boolean;
}) {
  const name = form.name.trim() || "未命名扩展";
  const version = form.version.trim() || "1.0.0";

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)">
      <div className="flex items-center justify-between border-b border-(--color-border)/60 px-4 py-2.5">
        <span className="text-[11.5px] font-medium">卡片预览</span>
        <span className="text-[10.5px] text-(--color-text-secondary)">
          {editing ? "编辑中" : "未发布"}
        </span>
      </div>

      <div className="p-4">
        <div className="flex items-start gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-(--color-accent)/10 text-(--color-accent-text)">
            {form.icon ? (
              <img
                src={attachUrl(form.icon)}
                alt=""
                className="size-full object-contain"
              />
            ) : (
              <Sparkles className="size-4" strokeWidth={1.9} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] font-semibold">{name}</p>
              <span className="shrink-0 rounded-full bg-(--color-accent)/12 px-1.5 py-0.5 text-[9px] font-bold text-(--color-accent-text)">
                我的扩展
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[10px] text-(--color-text-secondary)/80">
              {callName}
            </p>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
          <span className="inline-flex items-center gap-1 rounded border border-(--color-border) bg-(--color-surface-muted) px-1.5 py-0.5">
            <Sparkles className="size-2.5" />
            技能
          </span>
          <span className="inline-flex items-center gap-1">
            <Tag className="size-2.5" />
            {categoryLabel}
          </span>
          <span className="size-0.5 rounded-full bg-(--color-text-secondary)/45" />
          <span className="tabular-nums">v{version.replace(/^v/i, "")}</span>
        </div>

        <p className="mt-3 line-clamp-2 min-h-8 text-[11px] leading-relaxed text-(--color-text-secondary)">
          {form.description.trim() || "还没有描述"}
        </p>

        <div className="mt-2.5 flex min-h-5 flex-wrap items-center gap-1.5">
          {form.triggers.slice(0, 3).map((trigger) => (
            <span
              key={trigger}
              className="rounded-md border border-(--color-border) bg-(--color-surface-muted)/70 px-1.5 py-0.5 text-[9.5px] text-(--color-text-secondary)"
            >
              {trigger}
            </span>
          ))}
          {form.triggers.length > 3 && (
            <span className="text-[9.5px] text-(--color-text-secondary)">
              +{form.triggers.length - 3}
            </span>
          )}
          {form.triggers.length === 0 && (
            <span className="text-[9.5px] text-(--color-text-secondary)/70">
              暂无触发词
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-(--color-border)/60 pt-3">
          <span className="inline-flex items-center gap-1 text-[10px] text-(--color-text-secondary)">
            <Check className="size-3 text-emerald-500" />
            保存后进入「我的创作」
          </span>
          <span className="rounded-lg bg-(--color-accent-strong) px-2.5 py-1 text-[10px] font-bold text-(--color-accent-fg)">
            安装
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * 页面层登录守卫：未登录保留顶栏框架（返回扩展中心/我的创作 +
 * 面包屑 + 新建/编辑扩展标题，无保存/提交按钮），内容区统一未登录
 * 卡片；表单组件不挂载，不请求我的扩展详情。
 */
export default function ExtensionCreate() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fromScenes = params.get("from") === "scenes";
  const backTarget = fromScenes ? "/scenes" : "/extensions";
  const isEditing = params.get("id") != null;
  return (
    <RequireLogin
      fallback={
    <div className="relative min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--color-accent)_9%,transparent),transparent_70%)]" />
      <header className="sticky top-0 z-20 border-b border-(--color-border)/60 bg-(--color-bg-primary)/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            title={fromScenes ? "返回我的创作" : "返回扩展中心"}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="h-7 w-px shrink-0 bg-(--color-border)" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[10.5px] text-(--color-text-secondary)">
              <button
                type="button"
                onClick={() => navigate(backTarget)}
                className="transition-colors hover:text-(--color-text-primary)"
              >
                {fromScenes ? "我的创作" : "扩展中心"}
              </button>
              <ChevronRight className="size-3 opacity-60" />
              <span>扩展</span>
            </div>
            <h1 className="truncate text-[18px] font-semibold tracking-[-0.02em] leading-tight">
              {isEditing ? "编辑扩展" : "新建扩展"}
            </h1>
          </div>
        </div>
      </header>
      <main className="relative mx-auto max-w-6xl px-5 pb-20 pt-8 sm:px-8">
        <LoginRequiredState />
      </main>
    </div>
      }
    >
      <ExtensionCreateContent />
    </RequireLogin>
  );
}
