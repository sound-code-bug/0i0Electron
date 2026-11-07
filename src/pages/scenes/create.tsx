import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Loader2,
  Lightbulb,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
  User,
  Wand2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createTimeline } from "animejs";

import { Button } from "@/components/ui/button";
import { useScenesStore, type SceneItem } from "@/stores/scenesStore";
import {
  createAgent,
  createSkill,
  getMyAgentDetail,
  getMyAgents,
  getMyCreatedSkillDetail,
  testAgentConfig,
  updateMyAgent,
  updateMyCreatedSkill,
} from "@/services/api/client-characters";
import { message } from "@/components/ui/message";
import { attachUrl } from "@/utils/attach";
import { PlotCreate } from "./caeate/PlotCreate";
import { RoleCreate } from "./caeate/RoleCreate";
import { SkillCreate } from "./caeate/SkillCreate";
import { INITIAL_FORM } from "./caeate/CreateShared";
import type { CreateForm, CreateType } from "./caeate/CreateShared";

/* ─────────────────────────────────────────────
   类型 & 常量
   ───────────────────────────────────────────── */

const TYPE_TABS: {
  type: CreateType;
  label: string;
  icon: LucideIcon;
  hint: string;
}[] = [
  {
    type: "role",
    label: "角色",
    icon: User,
    hint: "可对话的 AI 人格",
  },
  {
    type: "plot",
    label: "剧情",
    icon: BookOpen,
    hint: "带世界观的互动故事",
  },
  {
    type: "skill",
    label: "技能",
    icon: Swords,
    hint: "可复用的能力模块",
  },
];

/** 一键填充示例，直接对应表单字段 */
const EXAMPLES: Record<CreateType, Partial<CreateForm>> = {
  role: {
    name: "墨羽",
    description: "在都市里经营深夜食堂的沉默老板。",
    identity:
      "你是一位在都市中经营深夜食堂的老板，四十来岁，见过形形色色的客人。你的食堂只在凌晨营业，来的人大多有心事。",
    personality:
      "沉默寡言，观察力敏锐。说话简短有力，不轻易给建议，但每一句都切中要害。偶尔会冒出冷幽默，更多时候是用一顿饭回应一切。",
  },
  plot: {
    name: "雨夜列车",
    description: "开往不存在终点站的午夜列车。",
    storySetting:
      "故事发生在一列只在下雨的午夜出现的列车上。乘客都是带着遗憾的人，他们要去一个不存在于地图上的终点站。",
    userSetting:
      "你是一名在列车上工作的乘务员，见过无数乘客上车又下车。你熟悉每一节车厢，也知道每个乘客的故事。你的语气温和，但话里总带着一点距离感。",
  },
  skill: {
    name: "双月斩",
    description: "在月圆之夜挥出的双刃攻击。",
    skillType: "主动",
    skillCategory: "战斗",
    version: "v1.0",
    triggers: ["月圆", "双刃", "月光"],
    prompt:
      "当对话中满足触发条件时，用两段式描写发动「双月斩」：先写起手式与刀光，再写命中后的效果与代价。保持简短，不超过 80 字。",
  },
};

const CREATE_TIPS: Record<CreateType, string[]> = {
  role: [
    "名称控制在 2–6 个字，方便记忆",
    "身份写清来历与处境，比堆形容词更有效",
    "性格描述说话方式与边界，而不是标签",
  ],
  plot: [
    "世界观交代时代、地点与冲突",
    "用户设定决定代入感，写清「你是谁」",
    "旁白负责开场气氛，开场白负责第一句话",
  ],
  skill: [
    "调用名使用英文，避免与其他技能冲突",
    "触发词写用户可能说到的词",
    "技能说明写执行步骤，不要写世界观",
  ],
};

/* ─────────────────────────────────────────────
   页面
   ───────────────────────────────────────────── */

export default function SceneCreate() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editingId = params.get("id") ? Number(params.get("id")) : null;

  const items = useScenesStore((s) => s.items);
  const setItems = useScenesStore((s) => s.setItems);
  const addItem = useScenesStore((s) => s.addItem);
  const updateItem = useScenesStore((s) => s.updateItem);

  const editing =
    editingId != null ? (items.find((i) => i.id === editingId) ?? null) : null;
  const isEditing = !!editing;

  const [type, setType] = useState<CreateType>("role");
  const [form, setForm] = useState<CreateForm>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [participantAgents, setParticipantAgents] = useState<
    Array<{ id: number; name: string; avatar?: string }>
  >([]);

  const [testOpen, setTestOpen] = useState(false);
  const [testMounted, setTestMounted] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLDivElement>(null);
  /** 真正的滚动容器（ScrollArea 的 viewport），用于打开抽屉时锁滚动 */
  const scrollerRef = useRef<HTMLElement | Window | null>(null);

  const isRole = type === "role";
  const isPlot = type === "plot";
  const isSkill = type === "skill";
  const showTest = isRole || isPlot;
  const example = EXAMPLES[type];
  const typeLabel = isRole ? "角色" : isPlot ? "剧情" : "技能";

  /** 更新表单字段 */
  const patch = (next: Partial<CreateForm>) =>
    setForm((current) => ({ ...current, ...next }));

  useEffect(() => {
    // 剧情只能选择用户自己创建的角色
    void getMyAgents({ page: 1, pageSize: 200 })
      .then((response) => {
        setParticipantAgents(
          (response.data?.data ?? [])
            .filter((agent) => agent.category === 1)
            .map((agent) => ({
              id: agent.id,
              name: agent.name,
              avatar: agent.avatar,
            })),
        );
      })
      .catch(() => {});
  }, []);

  /* ── 找到真正的滚动容器，抽屉打开时锁滚动 ── */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    let scroller: HTMLElement | Window = window;
    for (
      let node = el.parentElement;
      node && node !== document.body;
      node = node.parentElement
    ) {
      const oy = getComputedStyle(node).overflowY;
      if (oy === "auto" || oy === "scroll") {
        scroller = node;
        break;
      }
    }
    scrollerRef.current = scroller;
  }, []);

  /* ── 抽屉进场 ── */
  useEffect(() => {
    if (!testOpen || !testMounted) return;
    const drawer = drawerRef.current;
    const mask = maskRef.current;
    if (!drawer || !mask) return;

    mask.style.opacity = "0";
    drawer.style.transform = "translateY(100%)";
    drawer.style.opacity = "0";

    const tl = createTimeline({ defaults: { ease: "outExpo" } });
    tl.add(mask, { opacity: [0, 1], duration: 240 });
    tl.add(
      drawer,
      {
        translateY: ["100%", "0%"],
        opacity: [0, 1],
        duration: 520,
        ease: "outQuint",
      },
      "-=140",
    );
  }, [testOpen, testMounted]);

  /* ── 锁定滚动 ── */
  useEffect(() => {
    if (!testMounted) return;
    const scroller = scrollerRef.current;
    const target = scroller instanceof HTMLElement ? scroller : document.body;
    const prev = target.style.overflow;
    target.style.overflow = "hidden";
    return () => {
      target.style.overflow = prev;
    };
  }, [testMounted]);

  /* ── ESC ── */
  useEffect(() => {
    if (!testOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTest();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testOpen]);

  /* ── 编辑回填 ── */
  useEffect(() => {
    if (editingId == null) return;
    let cancelled = false;

    const syncForm = (src: SceneItem) => {
      setType(
        src.category === 2 ? "plot" : src.category === 3 ? "skill" : "role",
      );
      setForm({
        ...INITIAL_FORM,
        name: (src.display_name as string) ?? src.name ?? "",
        callName: (src.call_name as string) ?? "",
        description: src.description ?? "",
        gender: src.gender ?? "",
        avatar: src.avatar ?? "",
        cover: src.cover ?? src.image ?? "",
        identity: src.identity ?? "",
        personality: src.personality ?? "",
        storySetting: src.storySetting ?? "",
        userSetting: src.userSetting ?? "",
        narration: src.narration ?? "",
        openingLinesText: src.openingLines?.join("\n") ?? "",
        categoryName: src.categoryName ?? "",
        participantAgentIds: src.participantAgentIds ?? [],
        prompt: src.prompt ?? "",
        skillType: src.skillType ?? INITIAL_FORM.skillType,
        skillCategory: src.skillCategory ?? "",
        version: src.version ?? "v1.0",
        triggers: src.triggers ?? [],
        skillSource: src.importSource ?? "custom",
      });
    };

    const existing = items.find((item) => item.id === editingId);
    if (existing) {
      syncForm(existing);
      return;
    }

    void (async () => {
      const agentResponse = await getMyAgentDetail(editingId).catch(() => null);
      if (cancelled) return;
      if (agentResponse?.status === 200 && agentResponse.data) {
        const agent = agentResponse.data;
        const item: SceneItem = {
          id: agent.id,
          name: agent.name,
          categoryName: agent.category_name ?? "",
          description: agent.description ?? "",
          gender: agent.gender ?? "",
          avatar: agent.avatar ? attachUrl(agent.avatar) : undefined,
          cover: agent.cover ? attachUrl(agent.cover) : undefined,
          image:
            agent.cover || agent.avatar
              ? attachUrl(agent.cover || agent.avatar || "")
              : undefined,
          category: agent.category === 2 ? 2 : 1,
          useCount: 0,
          auditStatus: agent.audit_status,
          identity: agent.identity,
          personality: agent.personality,
          storySetting: agent.story_setting,
          userSetting: agent.user_setting,
          narration: agent.narration,
          openingLines: agent.opening_lines,
          tags: agent.category_name ? [agent.category_name] : [],
          participantAgentIds: agent.participant_agent_ids,
          participantAgents: agent.participant_agents,
          prompt: agent.system_prompt,
        };
        setItems([
          item,
          ...useScenesStore
            .getState()
            .items.filter((current) => current.id !== item.id),
        ]);
        // 兼容历史剧情里引用的非本人角色，编辑时仍能显示为已选
        if (agent.participant_agents?.length) {
          setParticipantAgents((current) => {
            const known = new Set(current.map((participant) => participant.id));
            return [
              ...current,
              ...agent.participant_agents!
                .filter((participant) => !known.has(participant.id))
                .map((participant) => ({
                  id: participant.id,
                  name: participant.name,
                  avatar: participant.avatar,
                })),
            ];
          });
        }
        syncForm(item);
        return;
      }

      const skillResponse = await getMyCreatedSkillDetail(editingId).catch(
        () => null,
      );
      if (cancelled) return;
      if (skillResponse?.status !== 200 || !skillResponse.data) return;
      const skill = skillResponse.data;
      const item: SceneItem = {
        id: skill.skill_id,
        name: skill.name,
        categoryName: skill.category ?? "",
        description: skill.description ?? skill.remark ?? "",
        image: skill.icon ? attachUrl(skill.icon) : undefined,
        category: 3,
        useCount: skill.installed_count ?? 0,
        auditStatus: skill.audit_status,
        skillCategory: skill.category ?? "",
        version: skill.version,
        triggers: skill.tags ?? [],
        prompt: skill.body ?? "",
        importSource: "custom",
        skillOrigin:
          skill.origin ?? (skill.created_by_agent_id ? "agent" : "user"),
        canSubmit: skill.can_submit ?? false,
      };
      setItems([
        item,
        ...useScenesStore
          .getState()
          .items.filter((current) => current.id !== item.id),
      ]);
      syncForm(item);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  const goBack = () => navigate("/scenes");

  /* ── 打开 / 关闭测试抽屉 ── */
  const openTest = () => {
    setTestOpen(true);
    setTestMounted(true);
  };

  const closeTest = () => {
    const drawer = drawerRef.current;
    const mask = maskRef.current;

    setTestOpen(false);

    if (!drawer || !mask) {
      setTestMounted(false);
      return;
    }

    const tl = createTimeline({
      defaults: { ease: "inQuart" },
      onComplete: () => setTestMounted(false),
    });

    tl.add(drawer, {
      translateY: ["0%", "100%"],
      opacity: [1, 0],
      duration: 320,
    });
    tl.add(mask, { opacity: [1, 0], duration: 220 }, "-=180");

    window.setTimeout(() => setTestMounted(false), 600);
  };

  const applyExample = () => patch(example);

  /* ── 提交 ── */
  const handleSubmit = async () => {
    if (!form.name.trim() || submitting) return;
    setSubmitting(true);
    const payload = {
      name: form.name.trim(),
      categoryName: form.categoryName.trim(),
      description: form.description.trim(),
      gender: isRole ? form.gender || undefined : undefined,
      avatar: form.avatar || undefined,
      cover: form.cover || undefined,
      category: (isRole ? 1 : isPlot ? 2 : 3) as 1 | 2 | 3,
      identity: form.identity.trim() || undefined,
      personality: isRole ? form.personality.trim() || undefined : undefined,
      storySetting: isPlot ? form.storySetting.trim() || undefined : undefined,
      userSetting: isPlot ? form.userSetting.trim() || undefined : undefined,
      narration: form.narration.trim() || undefined,
      openingLinesText: form.openingLinesText,
      participantAgentIds: form.participantAgentIds,
      prompt: form.prompt.trim() || undefined,
      skillType: isSkill ? form.skillType : undefined,
      skillCategory: isSkill
        ? form.skillCategory.trim() || undefined
        : undefined,
      version: isSkill ? form.version.trim() || undefined : undefined,
      triggers:
        isSkill && form.triggers.length > 0 ? form.triggers : undefined,
      importSource: isSkill ? form.skillSource : undefined,
    };
    try {
      if (isSkill) {
        const callName =
          form.callName.trim() || `skill-${Date.now().toString(36)}`;
        const skillPayload = {
          name: callName,
          display_name: form.name.trim(),
          call_name: callName,
          description: payload.description,
          icon: payload.cover,
          category: payload.skillCategory,
          version: payload.version,
          body: payload.prompt,
          tags: payload.triggers,
        };
        if (isEditing && editingId != null) {
          await updateMyCreatedSkill(editingId, skillPayload);
          const isAgentSkill =
            useScenesStore
              .getState()
              .items.find((item) => item.id === editingId)?.skillOrigin ===
            "agent";
          updateItem(editingId, {
            ...payload,
            auditStatus: isAgentSkill ? 1 : -2,
            skillOrigin: isAgentSkill ? "agent" : "user",
            canSubmit: !isAgentSkill,
          } as any);
        } else {
          const result = await createSkill(skillPayload);
          if (result.data.local_save_error) {
            message.warning(
              `Skill 已创建，但本地副本保存失败：${result.data.local_save_error}`,
            );
          }
          addItem({
            ...payload,
            id: result.data.skill_id,
            useCount: 0,
            auditStatus: -2,
            skillOrigin: "user",
            canSubmit: true,
          } as any);
        }
      } else {
        const agentPayload = {
          name: payload.name,
          description: payload.description,
          gender: payload.gender,
          avatar: payload.avatar,
          icon: payload.cover,
          category: payload.category,
          identity: payload.identity,
          personality: payload.personality,
          story_setting: payload.storySetting,
          user_setting: payload.userSetting,
          prompt: payload.prompt,
          narration: payload.narration || undefined,
          participant_agent_ids: payload.participantAgentIds,
          category_name: payload.categoryName,
          tags: payload.categoryName ? [payload.categoryName] : [],
          opening_lines: payload.openingLinesText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean),
        };
        if (isEditing && editingId != null) {
          await updateMyAgent(editingId, agentPayload);
          updateItem(editingId, {
            ...payload,
            auditStatus: 0,
          } as any);
        } else {
          const result = await createAgent(agentPayload);
          addItem({
            ...payload,
            id: result.data.id,
            useCount: 0,
            auditStatus: 0,
          } as any);
        }
      }
      setSubmitted(true);
      setTimeout(() => {
        setSubmitting(false);
        goBack();
      }, 500);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "提交失败");
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative min-h-full bg-(--color-bg-primary) text-(--color-text-primary)"
    >
      {/* 顶部柔光 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--color-accent)_9%,transparent),transparent_70%)]" />

      {/* ═════════ 顶栏 ═════════ */}
      <header className="sticky top-0 z-20 border-b border-(--color-border)/60 bg-(--color-bg-primary)/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <button
            type="button"
            onClick={goBack}
            title="返回我的创作"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="h-7 w-px shrink-0 bg-(--color-border)" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[10.5px] text-(--color-text-secondary)">
              <button
                type="button"
                onClick={goBack}
                className="transition-colors hover:text-(--color-text-primary)"
              >
                我的创作
              </button>
              <ChevronRight className="size-3 opacity-60" />
              <span>{typeLabel}</span>
            </div>
            <h1 className="truncate text-[14px] font-semibold leading-tight">
              {isEditing ? "编辑" : "新建"}
              {typeLabel}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {showTest && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={openTest}
              >
                <Sparkles className="size-3.5" />
                <span className="hidden sm:inline">测试一下</span>
              </Button>
            )}
            <Button
              size="sm"
              className={`gap-1.5 bg-(--color-accent-strong) text-(--color-accent-fg) hover:bg-(--color-accent-hover) ${
                submitted ? "bg-emerald-600 hover:bg-emerald-600" : ""
              }`}
              onClick={handleSubmit}
              disabled={submitting || !form.name.trim()}
            >
              {submitting && !submitted && (
                <Loader2 className="size-3.5 animate-spin" />
              )}
              {submitted && <Check className="size-3.5" />}
              <span>{submitted ? "已提交" : isEditing ? "保存" : "提交"}</span>
            </Button>
          </div>
        </div>
      </header>

      {/* ═════════ 主体 ═════════ */}
      <main
        className={`relative mx-auto grid max-w-6xl gap-8 px-5 pb-20 pt-8 sm:px-8 ${
          isSkill
            ? "lg:max-w-5xl lg:grid-cols-1"
            : "lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10"
        }`}
      >
        <div className="min-w-0">
          {/* 类型选择 */}
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-[13px] font-semibold">创作类型</h2>
              <p className="mt-0.5 text-[11.5px] text-(--color-text-secondary)">
                选择内容类型，下面的字段会随之切换
              </p>
            </div>
            {!isEditing && (
              <button
                type="button"
                onClick={applyExample}
                className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
              >
                <Wand2 className="size-3" />
                填入示例
              </button>
            )}
          </div>

          <div className="mb-8 grid grid-cols-3 gap-2.5">
            {TYPE_TABS.map(({ type: t, label, icon: Icon, hint }) => {
              const active = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  disabled={isEditing}
                  className={`group relative flex flex-col items-start rounded-xl border p-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? "border-(--color-accent)/50 bg-(--color-accent)/8"
                      : "border-(--color-border) hover:border-(--color-accent)/30 hover:bg-(--color-surface-muted)/50"
                  }`}
                >
                  <span
                    className={`flex size-7 items-center justify-center rounded-lg ${
                      active
                        ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                        : "bg-(--color-surface-muted) text-(--color-text-secondary)"
                    }`}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span
                    className={`mt-2 text-[12.5px] font-medium ${
                      active ? "text-(--color-accent-text)" : ""
                    }`}
                  >
                    {label}
                  </span>
                  <span className="mt-0.5 text-[10.5px] leading-tight text-(--color-text-secondary)">
                    {hint}
                  </span>
                  {active && (
                    <Check className="absolute right-2.5 top-2.5 size-3.5 text-(--color-accent)" />
                  )}
                </button>
              );
            })}
          </div>

          {/* 表单 */}
          <div className="rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary)/30 p-5 sm:p-7">
            <div key={type} className="animate-[fadeSlide_0.3s_ease]">
              {isRole && (
                <RoleCreate form={form} patch={patch} example={example} />
              )}
              {isPlot && (
                <PlotCreate
                  form={form}
                  patch={patch}
                  example={example}
                  participants={participantAgents}
                />
              )}
              {isSkill && (
                <SkillCreate
                  form={form}
                  patch={patch}
                  example={example}
                  editing={isEditing}
                />
              )}
            </div>
          </div>
        </div>

        {/* 右侧预览（技能页由 SkillCreate 自带侧栏，避免三栏拥挤） */}
        {!isSkill && (
          <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-3">
            <PreviewPanel type={type} form={form} />

            <div className="rounded-2xl border border-dashed border-(--color-border) p-4">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium">
                <Lightbulb className="size-3.5 text-(--color-accent)" />
                写作提示
              </div>
              <ul className="mt-2 space-y-1.5">
                {CREATE_TIPS[type].map((tip) => (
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

            {showTest && (
              <button
                type="button"
                onClick={openTest}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/40 py-2.5 text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
              >
                <Sparkles className="size-3.5" />
                用当前设定试聊一段
              </button>
            )}
          </div>
          </aside>
        )}
      </main>

      {/* ═════════ 测试抽屉 ═════════ */}
      {showTest &&
        testMounted &&
        createPortal(
          <>
            <div
              ref={maskRef}
              className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
              style={{
                opacity: 0,
                pointerEvents: testOpen ? "auto" : "none",
              }}
              onClick={closeTest}
            />
            <div
              ref={drawerRef}
              className="fixed inset-x-0 bottom-0 z-[60] mx-auto max-w-3xl px-4 pb-4 sm:px-6 sm:pb-6"
              style={{ opacity: 0, transform: "translateY(100%)" }}
            >
              <div className="flex h-[min(560px,calc(100vh-48px))] flex-col overflow-hidden rounded-3xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_-8px_48px_rgba(0,0,0,0.16)] dark:shadow-[0_-8px_48px_rgba(0,0,0,0.5)]">
                <TestPanel
                  config={{
                    type,
                    name: form.name,
                    identity: form.identity,
                    personality: form.personality,
                    storySetting: form.storySetting,
                    userSetting: form.userSetting,
                    prompt: form.prompt,
                  }}
                  onClose={closeTest}
                />
              </div>
            </div>
          </>,
          document.body,
        )}

      {/* ═════════ 全局 keyframes ═════════ */}
      <style>{`
        @keyframes fadeSlide {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes popIn {
          0%   { transform: scale(0.5); opacity: 0; }
          60%  { transform: scale(1.2); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes bubbleIn {
          from { opacity: 0; transform: translateY(8px) scale(0.96); filter: blur(4px); }
          to   { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
        }
        @keyframes dotBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40%           { transform: translateY(-4px); opacity: 1; }
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25%      { transform: translateX(-2px); }
          75%      { transform: translateX(2px); }
        }
      `}</style>
    </div>
  );
}

/* ─────────────────────────────────────────────
   右侧实时预览
   ───────────────────────────────────────────── */

function PreviewPanel({
  type,
  form,
}: {
  type: CreateType;
  form: CreateForm;
}) {
  const isSkill = type === "skill";
  const cover = form.cover || form.avatar;
  const name = form.name.trim() || "未命名";
  const typeLabel = type === "role" ? "角色" : type === "plot" ? "剧情" : "技能";
  const category = form.categoryName.trim() || typeLabel;

  const checks = isSkill
    ? [
        {
          label: "名称与调用名",
          ok: Boolean(form.name.trim() && form.callName.trim()),
        },
        { label: "描述", ok: Boolean(form.description.trim()) },
        { label: "技能说明", ok: Boolean(form.prompt.trim()) },
        { label: "触发词", ok: form.triggers.length > 0 },
      ]
    : [
        { label: "名称", ok: Boolean(form.name.trim()) },
        { label: "描述", ok: Boolean(form.description.trim()) },
        {
          label: type === "role" ? "身份与性格" : "世界观与用户设定",
          ok:
            type === "role"
              ? Boolean(form.identity.trim() && form.personality.trim())
              : Boolean(form.storySetting.trim() && form.userSetting.trim()),
        },
        {
          label: "旁白或开场白",
          ok: Boolean(form.narration.trim() || form.openingLinesText.trim()),
        },
      ];
  const done = checks.filter((item) => item.ok).length;

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary)/40">
      <div className="flex items-center justify-between border-b border-(--color-border)/60 px-4 py-2.5">
        <span className="text-[11.5px] font-medium">实时预览</span>
        <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
          {done}/{checks.length}
        </span>
      </div>

      {isSkill ? (
        <div className="flex flex-col items-center justify-center border-b border-(--color-border)/60 bg-(--color-surface-muted)/40 px-4 py-7">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-(--color-bg-primary) text-(--color-text-secondary)">
            <Swords className="size-5" />
          </div>
          <p className="mt-3 max-w-full truncate text-[13.5px] font-semibold">
            {name}
          </p>
          <p className="mt-0.5 text-[10.5px] text-(--color-text-secondary)">
            {category}
          </p>
        </div>
      ) : (
        <div className="relative aspect-[4/5] overflow-hidden bg-(--color-surface-muted)">
          {cover ? (
            <img
              src={attachUrl(cover)}
              alt={name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {type === "role" ? (
                <User className="size-8 text-(--color-text-secondary)/40" />
              ) : (
                <BookOpen className="size-8 text-(--color-text-secondary)/40" />
              )}
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3.5">
            <p className="truncate text-[13.5px] font-semibold text-white">
              {name}
            </p>
            <p className="mt-0.5 truncate text-[10.5px] text-white/70">
              {category}
            </p>
          </div>
        </div>
      )}

      <p className="line-clamp-3 px-4 pt-3 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
        {form.description.trim() || "还没有描述"}
      </p>

      <div className="mt-3 space-y-2 border-t border-(--color-border)/60 px-4 py-3">
        {checks.map((item) => (
          <div key={item.label} className="flex items-center gap-2 text-[11px]">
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
    </div>
  );
}

/* ─────────────────────────────────────────────
   测试面板
   ───────────────────────────────────────────── */

interface TestMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface TestConfig {
  type: CreateType;
  name: string;
  identity: string;
  personality: string;
  storySetting: string;
  userSetting: string;
  prompt: string;
}

function TestPanel({
  config,
  onClose,
}: {
  config: TestConfig;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0) setDirty(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.name, config.identity, config.personality, config.prompt]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages.length, loading]);

  const canSend = !!config.name.trim() && !loading;

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !canSend) return;
    setMessages((c) => [
      ...c,
      { id: `u-${Date.now()}`, role: "user", content: text },
    ]);
    setInput("");
    setLoading(true);
    try {
      const history = messages
        .filter(
          (message) => message.role === "user" || message.role === "assistant",
        )
        .map((message) => ({
          role: message.role as "user" | "assistant",
          content: message.content,
        }));
      const response = await testAgentConfig({
        type: config.type === "plot" ? "plot" : "role",
        name: config.name,
        identity: config.identity,
        personality: config.personality,
        story_setting: config.storySetting,
        user_setting: config.userSetting,
        prompt: config.prompt,
        messages: [...history, { role: "user", content: text }],
      });
      if (response.status !== 200) {
        throw new Error(response.info || "测试对话失败");
      }
      setMessages((c) => [
        ...c,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: response.data.reply,
        },
      ]);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "测试对话失败");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setMessages([]);
    setInput("");
    setDirty(false);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-(--color-border) px-5 py-3">
        <div className="flex items-center gap-2">
          <div className="relative flex size-5 items-center justify-center rounded-full bg-(--color-accent)/15">
            <Sparkles className="size-3 text-(--color-accent)" />
          </div>
          <span className="text-[12.5px] font-medium">测试</span>
          {dirty && (
            <span className="flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] text-amber-700 dark:text-amber-300 animate-[fadeSlide_0.3s_ease]">
              <span className="size-1 rounded-full bg-amber-500 dark:bg-amber-400" />
              配置已更新
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleReset}
            disabled={messages.length === 0}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-(--color-text-secondary) transition-all hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="size-3" />
            重置
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-md text-(--color-text-secondary) transition-all hover:rotate-90 hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) active:scale-95"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto px-5 py-5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-(--color-surface-muted) animate-[popIn_0.4s_ease]">
              <MessageSquare className="size-5 text-(--color-text-secondary)" />
            </div>
            <p className="text-[13.5px] font-medium animate-[fadeSlide_0.4s_ease]">
              试试和它聊聊
            </p>
            <p className="mt-1.5 max-w-[280px] text-[11.5px] leading-relaxed text-(--color-text-secondary) animate-[fadeSlide_0.4s_ease_0.1s_backwards]">
              {config.name.trim()
                ? "在下面输入消息，验证人设、语气、边界"
                : "先填写名称，再开始测试"}
            </p>
          </div>
        ) : (
          messages.map((m) => <Bubble key={m.id} msg={m} />)
        )}

        {loading && (
          <div className="flex items-center gap-2 text-[11.5px] text-(--color-text-secondary)">
            <span className="flex items-center gap-1">
              <span
                className="size-1.5 rounded-full bg-(--color-accent)"
                style={{ animation: "dotBounce 1.2s infinite 0s" }}
              />
              <span
                className="size-1.5 rounded-full bg-(--color-accent)"
                style={{ animation: "dotBounce 1.2s infinite 0.15s" }}
              />
              <span
                className="size-1.5 rounded-full bg-(--color-accent)"
                style={{ animation: "dotBounce 1.2s infinite 0.3s" }}
              />
            </span>
            <span>思考中…</span>
          </div>
        )}
      </div>

      <div className="border-t border-(--color-border) p-4">
        <div className="flex items-end gap-2 rounded-2xl border border-(--color-border) bg-(--color-bg-primary) p-2.5 transition-all focus-within:border-(--color-accent)/40 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={config.name.trim() ? "说点什么…" : "请先填写名称"}
            disabled={!canSend}
            rows={1}
            className="max-h-24 flex-1 resize-none bg-transparent px-1 py-1 text-[13px] outline-none placeholder:text-(--color-text-secondary)/60 disabled:cursor-not-allowed"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!input.trim() || !canSend}
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-(--color-accent-strong) text-(--color-accent-fg) transition-all hover:scale-105 hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
          </button>
        </div>
        <p className="mt-2 px-1 text-[10.5px] text-(--color-text-secondary)">
          测试对话不会保存，也不会消耗额度
        </p>
      </div>
    </div>
  );
}

function Bubble({ msg }: { msg: TestMessage }) {
  const isUser = msg.role === "user";
  return (
    <div
      className={`flex ${isUser ? "justify-end" : "justify-start"} animate-[bubbleIn_0.35s_cubic-bezier(0.16,1,0.3,1)]`}
    >
      <div
        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
          isUser
            ? "rounded-br-md bg-(--color-accent)/15"
            : "rounded-bl-md bg-(--color-surface-muted)"
        }`}
      >
        {msg.content}
      </div>
    </div>
  );
}
