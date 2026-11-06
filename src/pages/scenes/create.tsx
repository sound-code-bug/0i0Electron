import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
  User,
  Wand2,
  X,
} from "lucide-react";
import { animate, createTimeline } from "animejs";

import { Button } from "@/components/ui/button";
import { useScenesStore, type SceneItem } from "@/stores/scenesStore";
import {
  createAgent,
  createSkill,
  getAgents,
  getMyAgentDetail,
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

const TYPE_TABS = [
  {
    type: "role" as const,
    label: "角色",
    icon: <User className="size-3.5" />,
    hint: "可对话的 AI 人格",
  },
  {
    type: "plot" as const,
    label: "剧情",
    icon: <BookOpen className="size-3.5" />,
    hint: "带世界观的互动故事",
  },
  {
    type: "skill" as const,
    label: "技能",
    icon: <Swords className="size-3.5" />,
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
  const [scrolled, setScrolled] = useState(false);
  const [participantAgents, setParticipantAgents] = useState<
    Array<{ id: number; name: string }>
  >([]);

  const [testOpen, setTestOpen] = useState(false);
  const [testMounted, setTestMounted] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLDivElement>(null);
  /** 真正的滚动容器（ScrollArea 的 viewport），供滚动监听与滚动锁共用 */
  const scrollerRef = useRef<HTMLElement | Window | null>(null);

  const isRole = type === "role";
  const isPlot = type === "plot";
  const isSkill = type === "skill";
  const showTest = isRole || isPlot;
  const example = EXAMPLES[type];
  const activeHint = TYPE_TABS.find((t) => t.type === type)?.hint;

  /** 更新表单字段 */
  const patch = (next: Partial<CreateForm>) =>
    setForm((current) => ({ ...current, ...next }));

  useEffect(() => {
    void getAgents({ category: 1, page: 1, pageSize: 100 })
      .then((response) => {
        setParticipantAgents(
          (response.data?.data ?? []).map((agent) => ({
            id: agent.id,
            name: agent.name,
          })),
        );
      })
      .catch(() => {});
  }, []);

  /* ── 滚动 ── */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    // 页面滚动发生在 ScrollArea 的 viewport 上，window 不会滚动，
    // 因此需要向上找到真正的滚动容器再监听。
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

    const onScroll = () => {
      const y =
        scroller instanceof Window
          ? window.scrollY
          : (scroller as HTMLElement).scrollTop;
      setScrolled(y > 4);
    };

    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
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
    // 页面滚动在 ScrollArea 的 viewport 上，锁 body 没用，要锁真正的滚动容器
    const scroller = scrollerRef.current;
    const target =
      scroller instanceof HTMLElement ? scroller : document.body;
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

  /* ── 回填 ── */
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
          prompt: agent.system_prompt,
        };
        setItems([
          item,
          ...useScenesStore
            .getState()
            .items.filter((current) => current.id !== item.id),
        ]);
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

  /* ── 打开抽屉 ── */
  const openTest = () => {
    setTestOpen(true);
    setTestMounted(true);
  };

  /* ── 关闭抽屉 ── */
  const closeTest = () => {
    const drawer = drawerRef.current;
    const mask = maskRef.current;

    // 先解锁交互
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

    // 兜底
    window.setTimeout(() => setTestMounted(false), 600);
  };

  /* ── 一键填充示例 ── */
  const applyExample = () => patch(example);

  /* ── 提交 ── */
  const handleSubmit = async () => {
    if (!form.name.trim() || submitting) return;
    setSubmitting(true);
    const payload = {
      name: form.name.trim(),
      categoryName: form.categoryName.trim(),
      description: form.description.trim(),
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
        // 技能用两个名字：name 是中文展示名，callName 是程序引用的英文名
        const callName =
          form.callName.trim() ||
          `skill-${Date.now().toString(36)}`;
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
          updateItem(editingId, {
            ...payload,
            auditStatus: 0,
          } as any);
        } else {
          const result = await createSkill(skillPayload);
          if (result.data.local_save_error) {
            message.warning(`Skill 已创建，但本地副本保存失败：${result.data.local_save_error}`);
          }
          addItem({
            ...payload,
            id: result.data.skill_id,
            useCount: 0,
            auditStatus: 0,
          } as any);
        }
      } else {
        const agentPayload = {
          name: payload.name,
          description: payload.description,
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
      {/* ═════════ 背景图 ═════════ */}
      <BackgroundDecor type={type} />

      {/* ═════════ 顶部栏 ═════════ */}
      <header
        className={`sticky top-0 z-20 border-b transition-all duration-300 ${
          scrolled
            ? "border-(--color-border) bg-(--color-bg-primary)/85 backdrop-blur-xl"
            : "border-transparent bg-transparent"
        }`}
      >
        <div
          className={`mx-auto flex h-14 items-center gap-3 px-6 ${
            isSkill ? "max-w-5xl" : "max-w-3xl"
          }`}
        >
          <button
            type="button"
            onClick={goBack}
            title="返回我的创作"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--color-text-secondary) transition-all hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) active:scale-95"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[14px] font-semibold leading-tight">
              {isEditing ? "编辑" : "创建"}
              {isRole ? "角色" : isPlot ? "剧情" : "技能"}
            </h1>
            <p className="truncate text-[10.5px] text-(--color-text-secondary)">
              {activeHint}
            </p>
          </div>

          <Button
            size="sm"
            className={`relative gap-1.5 overflow-hidden bg-(--color-accent-strong) text-(--color-accent-fg) transition-all hover:bg-(--color-accent-hover) ${
              submitted
                ? "bg-emerald-700 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-500"
                : ""
            }`}
            onClick={handleSubmit}
            disabled={submitting || !form.name.trim()}
          >
            {submitting && !submitted && (
              <Loader2 className="size-3.5 animate-spin" />
            )}
            {submitted && (
              <Check className="size-3.5 animate-[popIn_0.3s_ease]" />
            )}
            <span>{submitted ? "已提交" : isEditing ? "保存" : "提交"}</span>
          </Button>
        </div>
      </header>

      {/* ═════════ 主表单 ═════════ */}
      <main
        className={`relative mx-auto px-6 pt-8 ${
          isSkill ? "max-w-5xl" : "max-w-3xl"
        } ${showTest ? "pb-40" : "pb-16"}`}
      >
        {/* 类型 pill */}
        <div className="mb-8 flex flex-wrap items-center gap-2">
          {TYPE_TABS.map(({ type: t, label, icon }) => {
            const active = type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                disabled={isEditing}
                className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? "bg-(--color-accent)/15 font-medium text-(--color-accent-text)"
                    : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                }`}
              >
                <span
                  className={`transition-transform duration-200 ${
                    active ? "scale-110" : "scale-100"
                  }`}
                >
                  {icon}
                </span>
                {label}
              </button>
            );
          })}

          {/* 一键填充示例 */}
          {!isEditing && (
            <button
              type="button"
              onClick={applyExample}
              className="ml-auto flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <Wand2 className="size-3" />
              填入示例
            </button>
          )}
        </div>

        {/* 内容 */}
        <div key={type} className="animate-[fadeSlide_0.3s_ease]">
          {isRole && <RoleCreate form={form} patch={patch} example={example} />}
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
      </main>

      {/* ═════════ 悬浮测试入口 ═════════
          页面外层有 PageTransition 的 transform（会成为 fixed 的包含块），
          用 portal 挂到 body 才能相对视口定位。 */}
      {showTest &&
        !testMounted &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center">
            <FloatingTestButton onClick={openTest} />
          </div>,
          document.body,
        )}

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
        @keyframes floaty {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(-8px); }
        }
        @keyframes drift {
          0%   { transform: translate(0, 0) rotate(0deg); opacity: 0; }
          20%  { opacity: 0.6; }
          80%  { opacity: 0.4; }
          100% { transform: translate(30px, -40px) rotate(15deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

/* ─────────────────────────────────────────────
   背景装饰（渐变 + 粒子 + 网格）
   ───────────────────────────────────────────── */

function BackgroundDecor({ type }: { type: CreateType }) {
  /** 每种类型一套色相 */
  const hue = type === "role" ? 200 : type === "plot" ? 280 : 30;

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {/* 顶部渐变光晕 */}
      <div
        className="absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full blur-[120px] transition-all duration-1000"
        style={{
          background: `radial-gradient(circle, hsla(${hue}, 70%, 55%, 0.18), transparent 70%)`,
        }}
      />

      {/* 底部渐变光晕 */}
      <div
        className="absolute -bottom-40 right-0 h-[500px] w-[700px] rounded-full blur-[140px] transition-all duration-1000"
        style={{
          background: `radial-gradient(circle, hsla(${hue + 40}, 70%, 50%, 0.10), transparent 70%)`,
        }}
      />

      {/* 网格 */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(hsl(${hue}, 50%, 60%) 1px, transparent 1px),
                            linear-gradient(90deg, hsl(${hue}, 50%, 60%) 1px, transparent 1px)`,
          backgroundSize: "48px 48px",
          maskImage:
            "radial-gradient(ellipse at 50% 0%, black 20%, transparent 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at 50% 0%, black 20%, transparent 70%)",
        }}
      />

      {/* 漂浮粒子 */}
      {[
        { top: "12%", left: "8%", size: 4, delay: 0, hue: 200 },
        { top: "22%", left: "85%", size: 3, delay: 2, hue: 280 },
        { top: "55%", left: "5%", size: 5, delay: 4, hue: 30 },
        { top: "70%", left: "92%", size: 3, delay: 1, hue: 200 },
        { top: "40%", left: "50%", size: 2, delay: 3, hue: 280 },
      ].map((p, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={{
            top: p.top,
            left: p.left,
            width: p.size,
            height: p.size,
            background: `hsl(${p.hue}, 80%, 70%)`,
            opacity: 0.5,
            filter: "blur(0.5px)",
            animation: `floaty 6s ease-in-out ${p.delay}s infinite, drift 14s linear ${p.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────────
   悬浮按钮
   ───────────────────────────────────────────── */

function FloatingTestButton({ onClick }: { onClick: () => void }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (btnRef.current) {
      animate(btnRef.current, {
        opacity: [0, 1],
        translateY: [16, 0],
        scale: [0.9, 1],
        duration: 560,
        ease: "outElastic(1, 0.65)",
      });
    }
    if (glowRef.current) {
      animate(glowRef.current, {
        scale: [1, 1.7],
        opacity: [0.55, 0],
        duration: 1700,
        loop: true,
        ease: "outQuad",
      });
    }
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={onClick}
      style={{ opacity: 0 }}
      className="pointer-events-auto group flex items-center gap-2 rounded-full border border-(--color-border) bg-(--color-bg-secondary)/90 px-4 py-2.5 text-[12.5px] shadow-[0_8px_32px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-colors hover:border-(--color-accent)/40 dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
    >
      <span className="relative flex size-4 items-center justify-center">
        <span
          ref={glowRef}
          className="absolute inset-0 rounded-full bg-(--color-accent)/30"
        />
        <Sparkles className="relative size-3.5 text-(--color-accent)" />
      </span>
      <span className="font-medium">测试一下</span>
      <ChevronDown className="size-3.5 rotate-180 text-(--color-text-secondary) transition-transform duration-200 group-hover:-translate-y-0.5" />
    </button>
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
        .filter((message) => message.role === "user" || message.role === "assistant")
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
        { id: `a-${Date.now()}`, role: "assistant", content: response.data.reply },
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
            className="flex size-7 items-center justify-center rounded-md text-(--color-text-secondary) transition-all hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) hover:rotate-90 active:scale-95"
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
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-(--color-accent-strong) text-(--color-accent-fg) transition-all hover:opacity-90 hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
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
