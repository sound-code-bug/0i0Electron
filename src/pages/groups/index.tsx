import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Users, Sparkles, Search, ArrowUpRight, X } from "lucide-react";
import { ScrollArea } from "@/layout";
import GroupAvatar from "@/components/groups/GroupAvatar";

import { getAgents, type Agent } from "@/services/api/client-characters";
import {
  createGroup,
  getGroups,
  type GroupConversation,
} from "@/services/api/client-groups";
import { attachUrl } from "@/utils/attach";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { message } from "@/components/ui/message";
import { AppPageShell } from "@/layout";

/** 群聊列表页：我的群聊 + 新建群聊（角色群聊 / 剧情群聊） */
export default function GroupsPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [keyword, setKeyword] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await getGroups();
      setGroups(res.data ?? []);
    } catch {
      // 未登录/网络错误静默
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = keyword.trim()
    ? groups.filter((g) =>
        `${g.name} ${g.members.map((m) => m.name).join(" ")}`
          .toLowerCase()
          .includes(keyword.trim().toLowerCase()),
      )
    : groups;

  const storyCount = groups.filter((g) => g.type === 2).length;
  const roleCount = groups.length - storyCount;

  return (
    <AppPageShell
      title="群聊"
      description="管理角色群聊与剧情群聊"
      icon={Users}
      scroll={false}
    >
      <ScrollArea className="flex-1">
        {/* 背景层：极细网格 + 顶部环境光 */}
        <div className="relative min-h-full">
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.4]"
            style={{
              backgroundImage:
                "linear-gradient(color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px)",
              backgroundSize: "56px 56px",
              maskImage:
                "radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)",
            }}
          />
          <div
            className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2
                       w-[900px] h-[400px] opacity-[0.18]"
            style={{
              background:
                "radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)",
              filter: "blur(100px)",
            }}
          />

          <div className="relative mx-auto w-full max-w-5xl px-8 pb-32 pt-8">
            {/* ================= 顶部统计 + 搜索 + 新建 ================= */}
            <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="mb-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)">
                  <span className="w-5 h-px bg-(--color-border)" />
                  <span>Workspace</span>
                </div>
                <h2 className="text-[26px] font-light tracking-tight text-(--color-text-primary) leading-none">
                  全部群聊
                </h2>
                <p className="mt-2 text-[12px] text-(--color-text-secondary)">
                  {loading
                    ? "载入中…"
                    : `共 ${groups.length} 个 · 角色 ${roleCount} · 剧情 ${storyCount}`}
                </p>
              </div>

              {/* 搜索 + 新建 */}
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-[280px]">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60" />
                  <input
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="搜索群聊或成员…"
                    className="w-full h-10 pl-9 pr-3 rounded-xl text-[13px]
                               bg-(--color-bg-secondary)
                               border border-(--color-border)
                               text-(--color-text-primary)
                               placeholder:text-(--color-text-secondary)/50
                               outline-none
                               focus:border-(--color-accent)
                               focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                               transition-all duration-300"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="shrink-0 h-10 px-4 rounded-xl
                             text-[12.5px] font-medium
                             bg-(--color-accent) text-white
                             hover:opacity-90
                             transition-all duration-300
                             inline-flex items-center gap-1.5
                             shadow-[0_8px_30px_-12px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]"
                >
                  <Plus className="size-3.5" strokeWidth={2.5} />
                  新建群聊
                </button>
              </div>
            </div>

            {/* ================= 主体 ================= */}
            {loading ? (
              <SkeletonGrid />
            ) : groups.length === 0 ? (
              <EmptyState onCreate={() => setCreateOpen(true)} />
            ) : filtered.length === 0 ? (
              <div className="py-24 text-center">
                <p className="text-[13px] text-(--color-text-secondary)">
                  没有匹配的群聊
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filtered.map((g, i) => (
                  <GroupCard
                    key={g.uuid}
                    group={g}
                    index={i}
                    onClick={() => navigate(`/dialogue?group=${g.uuid}`)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </ScrollArea>

      <CreateGroupDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSuccess={(g) => {
          setCreateOpen(false);
          void load();
          navigate(`/groups/${g.uuid}`);
        }}
      />
    </AppPageShell>
  );
}

/* ==================== 群聊卡片 ==================== */
function GroupCard({
  group,
  index,
  onClick,
}: {
  group: GroupConversation;
  index: number;
  onClick: () => void;
}) {
  const isStory = group.type === 2;
  const membersText = group.members.map((m) => m.name).join("、");
  const preview = group.last_message || `${membersText} 的群聊`;
  const memberCount = group.members.length;

  return (
    <button
      type="button"
      onClick={onClick}
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
      className="
        group/card relative w-full text-left overflow-hidden
        flex flex-col gap-4
        p-5 rounded-2xl
        bg-(--color-bg-secondary)
        border border-(--color-border)
        hover:border-[color-mix(in_srgb,var(--color-accent)_45%,transparent)]
        hover:-translate-y-[2px]
        hover:shadow-[0_20px_50px_-20px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]
        transition-all duration-500 ease-out
        animate-[cardIn_0.55s_cubic-bezier(0.22,1,0.36,1)_both]
      "
    >
      {/* 角标 - 类型标识 */}
      <span
        className="absolute top-4 right-4
                   inline-flex items-center gap-1
                   h-6 px-2 rounded-full
                   text-[10px] font-medium tracking-wider uppercase
                   border"
        style={
          isStory
            ? {
                background:
                  "color-mix(in srgb, var(--color-accent) 12%, transparent)",
                borderColor:
                  "color-mix(in srgb, var(--color-accent) 35%, transparent)",
                color: "var(--color-accent)",
              }
            : {
                background:
                  "color-mix(in srgb, var(--color-text-primary) 5%, transparent)",
                borderColor: "var(--color-border)",
                color: "var(--color-text-secondary)",
              }
        }
      >
        {isStory ? (
          <Sparkles className="size-2.5" strokeWidth={2.5} />
        ) : (
          <Users className="size-2.5" strokeWidth={2.5} />
        )}
        {isStory ? "剧情" : "角色"}
      </span>

      {/* 头部：头像 + 名称 */}
      <div className="flex items-start gap-3.5 pr-16">
        <div className="relative shrink-0">
          <GroupAvatar members={group.members} size={44} />
          <span
            className="absolute -bottom-2 left-1/2 -translate-x-1/2
                       w-8 h-2 rounded-full opacity-60 blur-md"
            style={{
              background: isStory
                ? "var(--color-accent)"
                : "var(--color-text-primary)",
            }}
          />
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="truncate text-[14.5px] font-medium text-(--color-text-primary) tracking-tight leading-tight">
            {group.name}
          </h3>
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-(--color-text-secondary)">
            <span className="tabular-nums">{memberCount}</span>
            <span className="opacity-60">·</span>
            <span className="truncate">{membersText}</span>
          </p>
        </div>
      </div>

      {/* 预览消息 */}
      <div
        className="relative rounded-xl px-3.5 py-3
                   bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]
                   border border-[color-mix(in_srgb,var(--color-border)_60%,transparent)]"
      >
        <p className="line-clamp-2 text-[12px] leading-relaxed text-(--color-text-secondary)">
          {preview}
        </p>
      </div>

      {/* 底部：进入提示 */}
      <div className="flex items-center justify-between pt-1">
        <span className="text-[10px] uppercase tracking-[0.2em] text-(--color-text-secondary) opacity-70">
          Open
        </span>
        <span
          className="inline-flex items-center gap-1 text-[11px] font-medium
                     text-(--color-text-primary) opacity-40
                     group-hover/card:opacity-100
                     transition-opacity duration-300"
        >
          进入
          <ArrowUpRight
            className="size-3 transition-transform duration-300
                       group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5"
            strokeWidth={2.2}
          />
        </span>
      </div>

      {/* 悬浮时左上角的高亮描边 */}
      <span
        className="pointer-events-none absolute inset-0 rounded-2xl
                   opacity-0 group-hover/card:opacity-100
                   transition-opacity duration-500"
        style={{
          background:
            "radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 45%)",
        }}
      />
    </button>
  );
}

/* ==================== 骨架 ==================== */
function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="p-5 rounded-2xl
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     animate-pulse"
          style={{ animationDelay: `${i * 120}ms` }}
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-(--color-border)" />
            <div className="flex-1 space-y-2 pt-1">
              <div className="h-3 w-28 rounded-full bg-(--color-border)" />
              <div className="h-2.5 w-40 rounded-full bg-(--color-border) opacity-60" />
            </div>
          </div>
          <div className="mt-4 h-14 rounded-xl bg-(--color-border) opacity-40" />
        </div>
      ))}
    </div>
  );
}

/* ==================== 空态 ==================== */
function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <div className="relative mx-auto mb-6 w-20 h-20">
        <div
          className="absolute inset-0 rounded-full blur-3xl opacity-60"
          style={{ background: "var(--color-accent)" }}
        />
        <div
          className="relative w-full h-full rounded-full
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     flex items-center justify-center"
        >
          <Users
            className="size-7 text-(--color-text-secondary)"
            strokeWidth={1.5}
          />
        </div>
      </div>

      <h3 className="text-[18px] font-light text-(--color-text-primary) tracking-tight">
        还没有群聊
      </h3>
      <p className="mt-2 text-[12.5px] leading-relaxed text-(--color-text-secondary)">
        创建角色群聊或剧情群聊后，会话会集中显示在这里。
      </p>

      <button
        type="button"
        onClick={onCreate}
        className="mt-7 h-10 px-5 rounded-full
                   text-[12.5px] font-medium
                   bg-(--color-accent) text-white
                   hover:opacity-90
                   transition-all duration-300
                   inline-flex items-center gap-2
                   shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]"
      >
        <Plus className="size-3.5" strokeWidth={2.5} />
        创建第一个群聊
      </button>
    </div>
  );
}

/* ==================== 新建群聊弹窗 ==================== */
function CreateGroupDialog({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (g: GroupConversation) => void;
}) {
  const [type, setType] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [characters, setCharacters] = useState<Agent[]>([]);
  const [stories, setStories] = useState<Agent[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [storyAgentId, setStoryAgentId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [charKeyword, setCharKeyword] = useState("");
  const [storyKeyword, setStoryKeyword] = useState("");

  useEffect(() => {
    if (!open) return;
    setType(1);
    setName("");
    setSelected([]);
    setStoryAgentId(null);
    setCharKeyword("");
    setStoryKeyword("");
    void Promise.all([getAgents({ category: 1 }), getAgents({ category: 2 })])
      .then(([c, s]) => {
        setCharacters(c.data?.data ?? []);
        setStories(s.data?.data ?? []);
      })
      .catch(() => {});
  }, [open]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) {
        message.warning("最多选择 5 个角色成员");
        return prev;
      }
      return [...prev, id];
    });
  };

  const filteredCharacters = charKeyword.trim()
    ? characters.filter((c) =>
        c.name.toLowerCase().includes(charKeyword.trim().toLowerCase()),
      )
    : characters;

  const filteredStories = storyKeyword.trim()
    ? stories.filter((s) =>
        s.name.toLowerCase().includes(storyKeyword.trim().toLowerCase()),
      )
    : stories;

  const selectedCharacters = characters.filter((c) => selected.includes(c.id));
  const selectedStory = stories.find((s) => s.id === storyAgentId) || null;

  const canSubmit =
    selected.length >= 2 &&
    selected.length <= 5 &&
    (type !== 2 || storyAgentId !== null);

  const handleCreate = async () => {
    if (selected.length < 2 || selected.length > 5) {
      message.warning("请选择 2~5 个角色成员");
      return;
    }
    if (type === 2 && !storyAgentId) {
      message.warning("剧情群聊请选择一个剧情 Agent");
      return;
    }
    setSubmitting(true);
    try {
      const res = await createGroup({
        name: name.trim() || undefined,
        type,
        agent_ids: selected,
        ...(type === 2 && storyAgentId ? { story_agent_id: storyAgentId } : {}),
      });
      if (res.status === 200 && res.data) {
        message.success("群聊创建成功");
        onSuccess(res.data);
      } else {
        message.error(res.info || "创建失败");
      }
    } catch (e: any) {
      message.error(e?.message || "创建失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      {/* DialogContent 只做 portal 容器，所有布局由内部 fixed wrapper 完成 */}
      <DialogContent
        className="
  !block !p-0 !gap-0 !bg-transparent !border-0 !shadow-none !max-w-none w-0 h-0
  [&>button]:hidden
"
      >
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          <div
            onClick={(e) => e.stopPropagation()}
            className="
              relative w-full sm:max-w-3xl
              flex flex-col
              h-[85vh] max-h-[85vh]
              bg-(--color-bg-secondary)
              border border-(--color-border)
              rounded-2xl overflow-hidden
              shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]
            "
          >
            {/* ============ 头部（固定） ============ */}
            <div className="relative shrink-0 px-6 pt-6 pb-5 border-b border-(--color-border)">
              <div
                className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2
                           w-[420px] h-[200px] opacity-30 blur-3xl"
                style={{
                  background:
                    "radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)",
                }}
              />
              <button
                type="button"
                onClick={onClose}
                className="absolute top-4 right-4 w-8 h-8 rounded-full
                           flex items-center justify-center
                           text-(--color-text-secondary)
                           hover:bg-(--color-bg-primary) hover:text-(--color-text-primary)
                           transition-colors duration-200"
                aria-label="关闭"
              >
                <X className="size-4" />
              </button>

              <DialogHeader className="relative">
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-5 h-px bg-(--color-border)" />
                  <span className="text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)">
                    New Group
                  </span>
                </div>
                <DialogTitle className="text-[20px] font-light tracking-tight text-(--color-text-primary)">
                  新建群聊
                </DialogTitle>
              </DialogHeader>

              {/* 步骤指示 */}
              <div className="relative mt-5 flex items-center gap-2 text-[11px]">
                <StepDot index={1} label="选择类型" done={type !== null} />
                <StepLine />
                <StepDot
                  index={2}
                  label={type === 2 ? "剧情与成员" : "选择成员"}
                  done={
                    selected.length >= 2 &&
                    (type !== 2 || storyAgentId !== null)
                  }
                />
                <StepLine />
                <StepDot
                  index={3}
                  label="命名群聊"
                  done={name.trim().length > 0}
                  optional
                />
              </div>
            </div>

            {/* ============ 主体（滚动） ============ */}
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide">
              <div className="space-y-7 px-6 py-6">
                {/* ① 类型 */}
                <Field label="① 群聊类型">
                  <div className="grid grid-cols-2 gap-3">
                    <TypeOption
                      active={type === 1}
                      icon={<Users className="size-4" strokeWidth={1.8} />}
                      title="角色群聊"
                      desc="多个角色同场对话，没有剧本约束"
                      onClick={() => {
                        setType(1);
                        setStoryAgentId(null);
                      }}
                    />
                    <TypeOption
                      active={type === 2}
                      icon={<Sparkles className="size-4" strokeWidth={1.8} />}
                      title="剧情群聊"
                      desc="围绕一个剧本推进叙事"
                      onClick={() => setType(2)}
                    />
                  </div>
                </Field>

                {/* ② 剧情剧本（仅剧情群聊） */}
                {type === 2 && (
                  <Field
                    label="② 剧情剧本"
                    hint={
                      selectedStory ? (
                        <span className="text-(--color-accent)">
                          已选：{selectedStory.name}
                        </span>
                      ) : (
                        <span className="text-(--color-text-secondary) opacity-70">
                          必选
                        </span>
                      )
                    }
                  >
                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60" />
                        <input
                          value={storyKeyword}
                          onChange={(e) => setStoryKeyword(e.target.value)}
                          placeholder="搜索剧本…"
                          className="
                            w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]
                            bg-(--color-bg-primary)
                            border border-(--color-border)
                            text-(--color-text-primary)
                            placeholder:text-(--color-text-secondary)/50
                            outline-none
                            focus:border-(--color-accent)
                            focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                            transition-all duration-300
                          "
                        />
                      </div>

                      <div
                        className="
                          max-h-[220px] overflow-y-auto scrollbar-hide
                          rounded-xl border border-(--color-border)
                          bg-(--color-bg-primary)
                        "
                      >
                        {filteredStories.length === 0 ? (
                          <div className="py-10 text-center text-[12px] text-(--color-text-secondary)">
                            {storyKeyword ? "没有匹配的剧本" : "暂无可用剧本"}
                          </div>
                        ) : (
                          filteredStories.map((s) => {
                            const active = s.id === storyAgentId;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setStoryAgentId(s.id)}
                                className={`
                                  relative w-full text-left
                                  flex items-start gap-3
                                  px-3.5 py-3
                                  border-b border-(--color-border) last:border-b-0
                                  transition-colors duration-200
                                  ${
                                    active
                                      ? "bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)]"
                                      : "hover:bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]"
                                  }
                                `}
                              >
                                {active && (
                                  <span
                                    className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r"
                                    style={{
                                      background: "var(--color-accent)",
                                    }}
                                  />
                                )}
                                <img
                                  src={attachUrl(s.image ?? "")}
                                  alt={s.name}
                                  className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-(--color-border)"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-[13px] font-medium text-(--color-text-primary)">
                                      {s.name}
                                    </span>
                                    {active && (
                                      <span
                                        className="shrink-0 text-[9px] font-medium px-1.5 py-0.5 rounded-full"
                                        style={{
                                          background:
                                            "color-mix(in srgb, var(--color-accent) 15%, transparent)",
                                          color: "var(--color-accent)",
                                        }}
                                      >
                                        已选
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
                                    {s.description || "未填写简介"}
                                  </p>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </Field>
                )}

                {/* ③ 成员 */}
                <Field
                  label={type === 2 ? "③ 群成员" : "② 群成员"}
                  hint={
                    <span className="tabular-nums">
                      {selected.length}
                      <span className="opacity-50"> / 5</span>
                      <span className="ml-2 opacity-70">至少 2 个</span>
                    </span>
                  }
                >
                  <div className="space-y-3">
                    {selectedCharacters.length > 0 && (
                      <div
                        className="
                          flex flex-wrap gap-1.5
                          rounded-xl border border-(--color-border)
                          bg-(--color-bg-primary)
                          px-3 py-2.5
                        "
                      >
                        {selectedCharacters.map((c) => (
                          <span
                            key={c.id}
                            className="
                              inline-flex items-center gap-1.5
                              h-7 pl-1 pr-1.5 rounded-full
                              bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)]
                              border border-[color-mix(in_srgb,var(--color-accent)_40%,transparent)]
                              text-[11.5px] text-(--color-text-primary)
                            "
                          >
                            <img
                              src={attachUrl(c.image ?? "")}
                              alt={c.name}
                              className="size-5 rounded-full object-cover"
                            />
                            <span className="max-w-[80px] truncate">
                              {c.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggle(c.id)}
                              className="
                                w-4 h-4 rounded-full
                                flex items-center justify-center
                                text-(--color-text-secondary)
                                hover:bg-[color-mix(in_srgb,var(--color-accent)_30%,transparent)]
                                hover:text-(--color-text-primary)
                                transition-colors
                              "
                              aria-label={`移除 ${c.name}`}
                            >
                              <svg
                                width="8"
                                height="8"
                                viewBox="0 0 8 8"
                                fill="none"
                              >
                                <path
                                  d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5"
                                  stroke="currentColor"
                                  strokeWidth="1.4"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => setSelected([])}
                          className="
                            ml-auto text-[11px] text-(--color-text-secondary)
                            hover:text-(--color-text-primary)
                            transition-colors
                            px-2
                          "
                        >
                          清空
                        </button>
                      </div>
                    )}

                    <div className="relative">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60" />
                      <input
                        value={charKeyword}
                        onChange={(e) => setCharKeyword(e.target.value)}
                        placeholder="搜索角色…"
                        className="
                          w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]
                          bg-(--color-bg-primary)
                          border border-(--color-border)
                          text-(--color-text-primary)
                          placeholder:text-(--color-text-secondary)/50
                          outline-none
                          focus:border-(--color-accent)
                          focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                          transition-all duration-300
                        "
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {filteredCharacters.length === 0 ? (
                        <div className="col-span-full py-10 text-center text-[12px] text-(--color-text-secondary)">
                          {charKeyword ? "没有匹配的角色" : "暂无可用角色"}
                        </div>
                      ) : (
                        filteredCharacters.map((c) => {
                          const active = selected.includes(c.id);
                          const disabled = !active && selected.length >= 5;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggle(c.id)}
                              disabled={disabled}
                              className={`
                                relative flex items-center gap-2.5
                                px-2.5 py-2.5 rounded-xl
                                text-left text-[12.5px]
                                border transition-all duration-300
                                ${
                                  active
                                    ? "bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_55%,transparent)] text-(--color-text-primary)"
                                    : disabled
                                      ? "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) opacity-40 cursor-not-allowed"
                                      : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) hover:border-[color-mix(in_srgb,var(--color-accent)_35%,transparent)] hover:text-(--color-text-primary)"
                                }
                              `}
                            >
                              <div className="relative shrink-0">
                                <img
                                  src={attachUrl(c.image ?? "")}
                                  alt={c.name}
                                  className="size-9 rounded-full object-cover ring-1 ring-(--color-border)"
                                />
                                {active && (
                                  <span
                                    className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full
                                               flex items-center justify-center
                                               ring-2 ring-(--color-bg-primary)"
                                    style={{
                                      background: "var(--color-accent)",
                                    }}
                                  >
                                    <svg
                                      width="9"
                                      height="9"
                                      viewBox="0 0 9 9"
                                      fill="none"
                                    >
                                      <path
                                        d="M2 4.5L3.8 6.3L7 3"
                                        stroke="white"
                                        strokeWidth="1.5"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </span>
                                )}
                              </div>
                              <span className="truncate flex-1 font-medium">
                                {c.name}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </Field>

                {/* ④ 群名 */}
                <Field label={type === 2 ? "④ 群名称" : "③ 群名称"} hint="可选">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="留空则默认使用成员姓名拼接"
                    maxLength={100}
                    className="
                      w-full h-11 px-3.5 rounded-xl text-[13px]
                      bg-(--color-bg-primary)
                      border border-(--color-border)
                      text-(--color-text-primary)
                      placeholder:text-(--color-text-secondary)/50
                      outline-none
                      focus:border-(--color-accent)
                      focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                      transition-all duration-300
                    "
                  />
                </Field>
              </div>
            </div>

            {/* ============ 底部（固定） ============ */}
            <div className="shrink-0 flex flex-col gap-3 border-t border-(--color-border) px-6 py-4 bg-(--color-bg-secondary)">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-(--color-text-secondary)">
                <SummaryItem
                  label="类型"
                  value={type === 2 ? "剧情群聊" : "角色群聊"}
                />
                <SummaryDot />
                <SummaryItem
                  label="成员"
                  value={`${selected.length} 人`}
                  warn={selected.length < 2}
                />
                {type === 2 && (
                  <>
                    <SummaryDot />
                    <SummaryItem
                      label="剧本"
                      value={selectedStory?.name || "未选择"}
                      warn={!selectedStory}
                    />
                  </>
                )}
                <SummaryDot />
                <SummaryItem
                  label="群名"
                  value={name.trim() || "自动生成"}
                  muted={!name.trim()}
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="
                    h-9 px-4 rounded-full text-[12px]
                    bg-transparent text-(--color-text-secondary)
                    border border-(--color-border)
                    hover:bg-(--color-bg-primary)
                    hover:text-(--color-text-primary)
                    transition-all duration-300
                  "
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleCreate}
                  disabled={submitting || !canSubmit}
                  className="
                    h-9 px-5 rounded-full text-[12px] font-medium
                    bg-(--color-accent) text-white
                    hover:opacity-90
                    disabled:opacity-40 disabled:cursor-not-allowed
                    transition-all duration-300
                    shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]
                  "
                >
                  {submitting ? "创建中…" : "创建群聊"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ==================== 步骤指示 ==================== */
function StepDot({
  index,
  label,
  done,
  optional,
}: {
  index: number;
  label: string;
  done?: boolean;
  optional?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={`
          w-5 h-5 rounded-full
          flex items-center justify-center
          text-[10px] font-medium tabular-nums
          border transition-all duration-300
          ${
            done
              ? "text-white border-transparent"
              : "text-(--color-text-secondary) border-(--color-border) bg-(--color-bg-primary)"
          }
        `}
        style={
          done
            ? {
                background: "var(--color-accent)",
                boxShadow:
                  "0 0 12px -2px color-mix(in srgb, var(--color-accent) 60%, transparent)",
              }
            : undefined
        }
      >
        {done ? (
          <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
            <path
              d="M2 4.5L3.8 6.3L7 3"
              stroke="white"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          index
        )}
      </span>
      <span
        className={`
          text-[11px] tracking-wide
          ${done ? "text-(--color-text-primary)" : "text-(--color-text-secondary)"}
        `}
      >
        {label}
        {optional && <span className="ml-1 text-[10px] opacity-50">可选</span>}
      </span>
    </div>
  );
}

function StepLine() {
  return <span className="flex-1 h-px bg-(--color-border) mx-1 min-w-[16px]" />;
}

/* ==================== 底部摘要项 ==================== */
function SummaryItem({
  label,
  value,
  warn,
  muted,
}: {
  label: string;
  value: string;
  warn?: boolean;
  muted?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="uppercase tracking-[0.18em] text-[9.5px] opacity-60">
        {label}
      </span>
      <span
        className={`
          font-medium
          ${warn ? "text-(--color-accent)" : ""}
          ${muted ? "text-(--color-text-secondary) opacity-70" : "text-(--color-text-primary)"}
        `}
      >
        {value}
      </span>
    </span>
  );
}

function SummaryDot() {
  return (
    <span className="w-1 h-1 rounded-full bg-(--color-border) opacity-80" />
  );
}

/* ==================== 类型选项卡 ==================== */
function TypeOption({
  active,
  icon,
  title,
  desc,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        relative text-left
        p-4 rounded-xl
        border transition-all duration-300
        ${
          active
            ? "bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_50%,transparent)]"
            : "bg-(--color-bg-primary) border-(--color-border) hover:border-(--color-text-secondary)/30"
        }
      `}
    >
      <div
        className={`flex items-center gap-2 mb-2
          ${active ? "text-(--color-accent)" : "text-(--color-text-secondary)"}`}
      >
        {icon}
        <span className="text-[13px] font-medium text-(--color-text-primary)">
          {title}
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-(--color-text-secondary)">
        {desc}
      </p>

      {active && (
        <span
          className="absolute top-3 right-3 w-1.5 h-1.5 rounded-full"
          style={{
            background: "var(--color-accent)",
            boxShadow:
              "0 0 10px color-mix(in srgb, var(--color-accent) 80%, transparent)",
          }}
        />
      )}
    </button>
  );
}

/* ==================== 表单字段 ==================== */
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <div className="text-[10px] uppercase tracking-[0.22em] text-(--color-text-secondary)">
          {label}
        </div>
        {hint && (
          <div className="text-[10.5px] text-(--color-text-secondary) opacity-80">
            {hint}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
