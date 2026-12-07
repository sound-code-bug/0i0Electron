import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Clock3,
  Coins,
  Compass,
  Copy,
  Flame,
  Gift,
  Heart,
  ImagePlus,
  Info,
  Link2,
  LoaderCircle,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  MessagesSquare,
  Palette,
  ReceiptText,
  Settings,
  ShieldCheck,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  UserRound,
  Wallet,
  X,
} from "lucide-react";

import {
  MEMBER_LEVEL_LABELS,
  bindInviteCode,
  getInviteOverview,
  type InviteOverview,
} from "@/services/api/client-user";
import {
  getMyCreatedSkills,
  getMyAgents,
  getMySkills,
  getFavoriteAgents,
  type CreatedSkill,
  type FavoriteAgent,
  type InstalledSkill,
  type MyAgent,
} from "@/services/api/client-characters";
import {
  getUserOverview,
  getUserPoints,
  getUserProfile,
  getUsageHistory,
  getUsageStats,
  type PointsOverview,
  type UsageHistoryItem,
  type UsageStats,
  type UserProfile,
  type UserOverview,
} from "@/services/api/client-points";
import { AppPageShell } from "@/layout";
import { useAuthStore } from "@/stores/authStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { message } from "@/components/ui/message";
import { attachUrl } from "@/utils/attach";

function formatDate(value?: null | string) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("zh-CN");
}

/** 近 7 天兜底序列：接口失败或返回空时也能画出坐标轴，而不是一片空白 */
const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

function buildWeekFallback(): UsageStats["use_series"] {
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (6 - index),
    );
    const month = String(day.getMonth() + 1).padStart(2, "0");
    const date = String(day.getDate()).padStart(2, "0");
    return {
      date: `${day.getFullYear()}-${month}-${date}`,
      label: WEEKDAY_LABELS[day.getDay()],
      value: 0,
    };
  });
}

function formatTime(value?: null | string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function daysSince(value?: null | string) {
  if (!value) return 0;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

interface ActivityItem {
  id: string;
  title: string;
  desc: string;
  time: string;
  read: boolean;
  route: string;
}

interface WorkItem {
  id: string;
  type: "role" | "plot" | "skill";
  name: string;
  useCount: number;
  tags: string[];
}

interface SecurityItem {
  key: string;
  label: string;
  desc: string;
  badge: string;
  done: boolean;
  icon: typeof Bell;
}
/* ─────────────────────────────────────────────
   工具函数
   ───────────────────────────────────────────── */

function formatNumber(value: number) {
  return value.toLocaleString("zh-CN");
}

const SECURITY_ITEMS: SecurityItem[] = [
  {
    key: "password",
    label: "登录密码",
    desc: "建议定期更换密码",
    badge: "已设置",
    done: true,
    icon: Lock,
  },
  {
    key: "mobile",
    label: "手机绑定",
    desc: "用于登录与找回密码",
    badge: "已绑定",
    done: true,
    icon: Smartphone,
  },
  {
    key: "email",
    label: "邮箱绑定",
    desc: "接收通知与账单",
    badge: "未绑定",
    done: false,
    icon: Mail,
  },
  {
    key: "wechat",
    label: "微信绑定",
    desc: "扫码快捷登录",
    badge: "已绑定",
    done: true,
    icon: MessageCircle,
  },
];

const MEDAL_COLORS = ["var(--medal-1)", "var(--medal-2)", "var(--medal-3)"];

const QUICK_ENTRIES = [
  {
    label: "角色广场",
    desc: "发现新角色",
    icon: Compass,
    route: "/characters/agents",
  },
  {
    label: "图片生成",
    desc: "把灵感画出来",
    icon: ImagePlus,
    route: "/imageGeneration",
  },
  {
    label: "视频生成",
    desc: "让画面动起来",
    icon: Clapperboard,
    route: "/videoGeneration",
  },
  {
    label: "会话中心",
    desc: "继续上次剧情",
    icon: MessagesSquare,
    route: "/dialogue",
  },
  { label: "积分充值", desc: "补充创作额度", icon: Coins, route: "/recharge" },
  { label: "充值记录", desc: "查看充值到账", icon: ReceiptText, route: "/recharge/records" },
];

const TYPE_LABEL: Record<WorkItem["type"], string> = {
  role: "角色",
  plot: "剧情",
  skill: "技能",
};

const WORK_FILTERS = [
  { key: "all" as const, label: "全部" },
  { key: "role" as const, label: "角色" },
  { key: "plot" as const, label: "剧情" },
  { key: "skill" as const, label: "技能" },
];

type MainTab =
  | "overview"
  | "account"
  | "invite"
  | "works"
  | "interests"
  | "settings";

const MAIN_TABS = [
  { key: "overview", label: "概览", icon: Activity },
  { key: "account", label: "账户", icon: Wallet },
  { key: "invite", label: "邀请", icon: Gift },
  { key: "works", label: "创作", icon: Palette },
  { key: "interests", label: "兴趣", icon: Heart },
  { key: "settings", label: "设置", icon: Settings },
] as const;

const TAB_DESCRIPTIONS: Record<MainTab, string> = {
  overview: "你的创作数据、使用趋势与最近动态",
  account: "账户资产、个人资料与安全状态",
  invite: "邀请好友，双方一起获得积分奖励",
  works: "管理你创建的角色、剧情与技能",
  interests: "按兴趣标签浏览你的创作偏好",
  settings: "常用设置与账户操作",
};

function toWorkItem(
  agent: MyAgent,
  usage: Map<number, { use_count: number }>,
): WorkItem {
  return {
    id: "agent-" + agent.id,
    type: agent.category === 2 ? "plot" : "role",
    name: agent.name,
    useCount: usage.get(agent.id)?.use_count ?? 0,
    tags: agent.category_name ? [agent.category_name] : [],
  };
}

function toSkillWorkItem(skill: CreatedSkill): WorkItem {
  const isAgentSkill = skill.origin === "agent" || Boolean(skill.created_by_agent_id);
  return {
    id: "skill-" + skill.skill_id,
    type: "skill",
    name: skill.name,
    useCount: skill.installed_count ?? 0,
    // Agent 自行创建的技能单独打标，和个人创建的技能区分开
    tags: [...(skill.tags ?? []), ...(isAgentSkill ? ["Agent 创建"] : [])],
  };
}

/* __PREVIEW_MOCK_START__ */
const PREVIEW_USER: any = { id: 1, account: "qingzhuke" };
const PREVIEW_USER_INFO: any = {
  id: 1,
  uid: 10086,
  account: "qingzhuke",
  user_nickname: "青竹客",
  member_level: 3,
  points: 24800,
  created_at: "2024-01-01T00:00:00Z",
  avatar: null,
  mobile: "138****8888",
  email: "hi@0i0.studio",
  wechat_bound: true,
  wechat_nickname: "青竹客",
  last_login_at: "2026-11-20T09:30:00Z",
};
const PREVIEW_OVERVIEW: any = {
  total_agents: 12,
  total_messages: 3820,
  conversation_count: 246,
  total_recharged: 32000,
  total_consumed: 7200,
};
const PREVIEW_PROFILE: any = {
  expire_at: "2027-12-31",
  points_expire_at: "长期有效",
  last_login_at: "2026-11-20T09:30:00Z",
};
const PREVIEW_STATS: any = {
  use_series: [
    { date: "2026-11-14", label: "六", value: 18 },
    { date: "2026-11-15", label: "日", value: 32 },
    { date: "2026-11-16", label: "一", value: 24 },
    { date: "2026-11-17", label: "二", value: 46 },
    { date: "2026-11-18", label: "三", value: 38 },
    { date: "2026-11-19", label: "四", value: 58 },
    { date: "2026-11-20", label: "五", value: 41 },
  ],
  agent_use_rank: [
    { name: "墨羽的复仇之路", value: 1280 },
    { name: "星瑶的命运占卜", value: 860 },
    { name: "霜月", value: 642 },
    { name: "雾姬的情报交易", value: 380 },
  ],
};
const PREVIEW_AGENTS: any[] = [
  { id: 1, name: "墨羽的复仇之路", category: 2, category_name: "古风剧情" },
  { id: 2, name: "星瑶的命运占卜", category: 1, category_name: "奇幻" },
  { id: 3, name: "霜月", category: 1, category_name: "治愈" },
  { id: 4, name: "夜影", category: 1, category_name: "悬疑" },
];
const PREVIEW_SKILLS: any[] = [
  { skill_id: 1, name: "剧情分支生成器", installed_count: 128, tags: ["剧情"] },
  { skill_id: 2, name: "古风对白润色", installed_count: 86, tags: ["古风"] },
];
const PREVIEW_FAVORITES: any[] = [
  { id: 1, name: "霜月", category: 1, category_name: "治愈", image: "" },
  { id: 2, name: "凌霄", category: 1, category_name: "机关", image: "" },
  { id: 3, name: "星瑶", category: 1, category_name: "占卜", image: "" },
];
const PREVIEW_INVITE: any = {
  invited_count: 12,
  recharged_count: 5,
  pending_count: 7,
  earned_points: 1500,
  reward_points_per_recharge: 300,
  code: "QZK2026",
  share_url: "https://0i0.studio/invite/QZK2026",
  bound_invite_code: null,
  records: [
    { id: 1, invitee_name: "墨白", registered_at: "2026-11-18T10:00:00Z", recharge_status: "recharged", reward_points: 300 },
    { id: 2, invitee_name: "听雪", registered_at: "2026-11-19T15:20:00Z", recharge_status: "pending", reward_points: 0 },
  ],
};
/* __PREVIEW_MOCK_END__ */

export default function Personal() {
  const navigate = useNavigate();
  const user = PREVIEW_USER;
  const userInfo = PREVIEW_USER_INFO;
  const fetchUserInfo = useAuthStore((s) => s.fetchUserInfo);
  const clearSession = useAuthStore((s) => s.clearSession);

  const [mainTab, setMainTab] = useState<MainTab>("overview");
  const [tab, setTab] = useState<"all" | WorkItem["type"]>("all");
  const [tag, setTag] = useState<string | null>(null);
  const [personalLoading, setPersonalLoading] = useState(true);
  const [overviewData, setOverviewData] = useState<UserOverview | null>(null);
  const [pointsData, setPointsData] = useState<PointsOverview | null>(null);
  const [personalProfile, setPersonalProfile] = useState<UserProfile | null>(
    null,
  );
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [usageHistory, setUsageHistory] = useState<UsageHistoryItem[]>([]);
  const [myAgents, setMyAgents] = useState<MyAgent[]>([]);
  const [myCreatedSkills, setMyCreatedSkills] = useState<CreatedSkill[]>([]);
  const [mySkills, setMySkills] = useState<InstalledSkill[]>([]);
  const [favorites, setFavorites] = useState<FavoriteAgent[]>([]);
  const notifications = useNotificationStore((state) => state.notifications);

  useEffect(() => {
    if (user && !userInfo) void fetchUserInfo();
  }, [fetchUserInfo, user, userInfo]);

  useEffect(() => {
    if (!user || !userInfo) return;
    let active = true;
    setPersonalLoading(true);

    Promise.resolve([
      { data: PREVIEW_OVERVIEW },
      { data: { total_recharged: 32000, total_consumed: 7200 } },
      { data: PREVIEW_PROFILE },
      { data: PREVIEW_STATS },
      { data: { records: [] } },
      { data: { data: PREVIEW_AGENTS } },
      { data: { data: PREVIEW_SKILLS } },
      { data: { data: [1, 2, 3] } },
      { data: { data: PREVIEW_FAVORITES } },
    ] as any)
      .then(
        ([
          overviewResponse,
          pointsResponse,
          profileResponse,
          statsResponse,
          historyResponse,
          agentsResponse,
          createdSkillsResponse,
          skillsResponse,
          favoritesResponse,
        ]) => {
          if (!active) return;
          setOverviewData(overviewResponse?.data ?? null);
          setPointsData(pointsResponse?.data ?? null);
          setPersonalProfile(profileResponse?.data ?? null);
          setUsageStats(statsResponse?.data ?? null);
          setUsageHistory(historyResponse?.data?.records ?? []);
          setMyAgents(agentsResponse?.data?.data ?? []);
          setMyCreatedSkills(createdSkillsResponse?.data?.data ?? []);
          setMySkills(skillsResponse?.data?.data ?? []);
          setFavorites(favoritesResponse?.data?.data ?? []);
        },
      )
      .finally(() => {
        if (active) setPersonalLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, userInfo?.id]);

  if (!user) {
    return (
      <div className="flex min-h-80 items-center justify-center text-sm text-(--color-text-secondary)">
        请先登录
      </div>
    );
  }

  if (!userInfo || personalLoading) {
    return (
      <div className="flex min-h-80 items-center justify-center gap-2 text-sm text-(--color-text-secondary)">
        <LoaderCircle className="size-4 animate-spin" />
        加载中
      </div>
    );
  }

  const name = userInfo.user_nickname || userInfo.account || "用户";
  const joined = daysSince(userInfo.created_at);
  const level = userInfo.member_level ?? 1;
  const uid = String(userInfo.uid || userInfo.id || "—");
  const points = userInfo.points ?? 0;

  const usageMap = new Map(
    usageHistory.map((item) => [item.agent_id, { use_count: item.use_count }]),
  );
  const allWorks = [
    ...myAgents.map((agent) => toWorkItem(agent, usageMap)),
    ...myCreatedSkills.map(toSkillWorkItem),
  ];
  const works = allWorks.filter((w) => {
    if (tab !== "all" && w.type !== tab) return false;
    if (tag && !w.tags.includes(tag)) return false;
    return true;
  });
  const favoriteTags = favorites
    .map((item) => item.category_name)
    .filter(Boolean);
  const interestCountsMap = [...favoriteTags, ...allWorks.flatMap((item) => item.tags)]
    .reduce((map, interest) => {
      const tagName = String(interest).trim();
      if (!tagName) return map;
      map.set(tagName, (map.get(tagName) ?? 0) + 1);
      return map;
    }, new Map<string, number>());
  const interests = Array.from(interestCountsMap.keys()).slice(0, 8);
  const interestCounts = interests.map((interest) => ({
    tag: interest,
    count: interestCountsMap.get(interest) ?? 0,
  }));
  const maxInterestCount = Math.max(
    1,
    ...interestCounts.map((item) => item.count),
  );
  const usageSeries = (() => {
    const fallback = buildWeekFallback();
    const remote = usageStats?.use_series ?? [];
    if (!remote.length) return fallback;
    const byDate = new Map(
      remote.filter((point) => point.date).map((point) => [point.date, point]),
    );
    // 新接口带 date：按自然日对齐，避免服务端时区/缺天导致错位
    if (byDate.size > 0) {
      return fallback.map((day) => ({
        ...day,
        value: byDate.get(day.date)?.value ?? 0,
      }));
    }
    // 老接口没有 date：按返回顺序一一对应
    return fallback.map((day, index) => ({
      ...day,
      value: remote[index]?.value ?? 0,
    }));
  })();
  const agentRank = usageStats?.agent_use_rank ?? [];
  const activities: ActivityItem[] = notifications.slice(0, 4).map((item) => ({
    id: item.id,
    title: item.title,
    desc: item.desc,
    time: formatTime(new Date(item.time).toISOString()),
    read: item.read,
    route: item.route ?? "/notifications",
  }));
  const securityItems = SECURITY_ITEMS.map((item) => {
    if (item.key === "mobile") {
      const bound = Boolean(userInfo.mobile || userInfo.user_mobile);
      return {
        ...item,
        done: bound,
        badge: bound ? "已绑定" : "未绑定",
      };
    }
    if (item.key === "email") {
      const bound = Boolean(userInfo.email);
      return {
        ...item,
        done: bound,
        badge: bound ? "已绑定" : "未绑定",
      };
    }
    if (item.key === "wechat") {
      const bound = Boolean(userInfo.wechat_bound);
      return {
        ...item,
        done: bound,
        badge: bound ? "已绑定" : "未绑定",
      };
    }
    return item;
  });

  /* 选定兴趣后跳转到创作标签，筛选结果立即可见 */
  const handleInterestSelect = (next: string | null) => {
    setTag(next);
    if (next) setMainTab("works");
  };

  const heroStats = [
    { label: "创作作品", value: overviewData?.total_agents ?? allWorks.length },
    { label: "累计对话", value: overviewData?.conversation_count ?? 0 },
    { label: "累计被使用", value: overviewData?.total_messages ?? 0 },
    { label: "我的收藏", value: favorites.length },
  ];

  const activeTab = MAIN_TABS.find((item) => item.key === mainTab)!;

  return (
    <AppPageShell
      title="个人中心"
      description="查看账户资料、创作数据与邀请奖励"
      icon={UserRound}
      contentClassName="scrollbar-none"
    >
      <div className="workspace-canvas flex w-full flex-col gap-5 pb-10">
        {/* ① 个人资料横幅：把原左侧资料卡的信息收编为页面锚点 */}
        <ProfileHero
          name={name}
          account={userInfo.account}
          uid={uid}
          joined={joined}
          level={level}
          avatar={userInfo.avatar}
          avatarFailed={avatarFailed}
          points={points}
          stats={heroStats}
          onRecharge={() => navigate("/recharge")}
          onRecords={() => navigate("/recharge/records")}
          onLogout={clearSession}
        />

        {/* ② 左侧导航 rail + 右侧内容区 */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
        {/* ═════════ 左：导航 rail ═════════ */}
        <aside className="lg:sticky lg:top-0 lg:w-[204px] lg:shrink-0">
          <div className="rounded-2xl bg-(--color-bg-secondary) p-3">
            <p className="hidden px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-(--color-text-secondary) lg:block">
              个人中心
            </p>
            <nav
              role="tablist"
              aria-label="个人中心"
              className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible"
            >
              {MAIN_TABS.map(({ key, label, icon: Icon }) => {
                const active = mainTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMainTab(key)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] transition-colors lg:w-full ${
                      active
                        ? "bg-(--color-sidebar-active) font-medium text-(--color-sidebar-active-text)"
                        : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
                    }`}
                  >
                    <Icon
                      className={`size-4 shrink-0 ${active ? "text-(--color-accent)" : ""}`}
                    />
                    <span className="whitespace-nowrap">{label}</span>
                    {key === "works" && (
                      <span className="ml-auto text-[11px] tabular-nums opacity-70">
                        {allWorks.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* 会员权益：从原资料卡收编，作为 rail 的补充信息 */}
          <div className="mt-4 hidden rounded-2xl bg-(--color-bg-secondary) p-4 lg:block">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-(--color-text-primary)">
              <Sparkles className="size-3.5 text-(--color-accent)" />
              会员权益
            </div>
            <dl className="mt-3 space-y-2 text-[11.5px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-(--color-text-secondary)">会员到期</dt>
                <dd className="truncate font-medium text-(--color-text-primary)">
                  {personalProfile?.expire_at || "长期有效"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-(--color-text-secondary)">积分到期</dt>
                <dd className="truncate font-medium text-(--color-text-primary)">
                  {personalProfile?.points_expire_at || "长期有效"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-(--color-border) pt-2">
                <dt className="text-(--color-text-secondary)">已安装技能</dt>
                <dd className="font-medium tabular-nums text-(--color-text-primary)">
                  {mySkills.length} 个
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => navigate("/recharge")}
              className="mt-3 flex items-center gap-1 text-[11.5px] font-medium text-(--color-accent-text) transition-opacity hover:opacity-80"
            >
              查看会员套餐
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </aside>

        {/* ═════════ 右：标签内容 ═════════ */}
        <section className="flex min-w-0 flex-1 flex-col">
          {/* 内容区标题：标题层级上移，去掉悬浮 Tab 条 */}
          <div className="mb-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-(--color-accent)">
              My Profile
            </p>
            <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-(--color-text-primary)">
              {activeTab.label}
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-(--color-text-secondary)">
              {TAB_DESCRIPTIONS[mainTab]}
            </p>
          </div>

          {/* 标签内容 */}
          <div role="tabpanel" className="flex-1">
            {mainTab === "overview" && (
              <OverviewPanel
                name={name}
                points={points}
                overview={overviewData}
                usageSeries={usageSeries}
                agentRank={agentRank}
                activities={activities}
                favorites={favorites}
                onNavigate={(route) => navigate(route)}
                onOpenFavorite={(id) => {
                  const favorite = favorites.find((item) => item.id === id);
                  navigate(
                    favorite?.category === 2
                      ? `/dialogue?agents=${id}`
                      : `/dialogue?agent=${id}`,
                  );
                }}
                onTab={setMainTab}
              />
            )}

            {mainTab === "account" && (
              <AccountPanel
                points={points}
                level={level}
                totalRecharged={pointsData?.total_recharged ?? 0}
                totalConsumed={pointsData?.total_consumed ?? 0}
                mobile={userInfo.mobile || "未绑定"}
                email={userInfo.email || "未绑定"}
                wechat={
                  userInfo.wechat_bound
                    ? userInfo.wechat_nickname || "已绑定"
                    : "未绑定"
                }
                createdAt={formatDate(userInfo.created_at)}
                lastLogin={formatTime(
                  personalProfile?.last_login_at || userInfo.last_login_at,
                )}
                uid={uid}
                membershipExpireAt={
                  personalProfile?.expire_at || "长期有效"
                }
                securityItems={securityItems}
                onRecharge={() => navigate("/recharge")}
              />
            )}

            {mainTab === "invite" && (
              <InvitePanel
                identity={{ id: userInfo.id, uid: uid, name }}
                onRecharge={() => navigate("/recharge")}
              />
            )}

            {mainTab === "works" && (
              <WorksPanel
                works={works}
                allWorks={allWorks}
                interestCounts={interestCounts}
                maxInterestCount={maxInterestCount}
                tab={tab}
                onTab={setTab}
                tag={tag}
                onClearTag={() => setTag(null)}
                onTagClick={setTag}
              />
            )}

            {mainTab === "interests" && (
              <InterestsPanel
                tag={tag}
                interestCounts={interestCounts}
                maxInterestCount={maxInterestCount}
                agentRank={agentRank}
                allWorks={allWorks}
                onSelect={handleInterestSelect}
                onClear={() => setTag(null)}
              />
            )}

            {mainTab === "settings" && (
              <SettingsPanel onLogout={clearSession} />
            )}
          </div>
        </section>
        </div>
      </div>
    </AppPageShell>
  );
}

/* ─────────────────────────────────────────────
   个人资料横幅（页面锚点）
   ───────────────────────────────────────────── */

interface HeroStat {
  label: string;
  value: number;
}

function ProfileHero({
  name,
  account,
  uid,
  joined,
  level,
  avatar,
  avatarFailed,
  points,
  stats,
  onRecharge,
  onRecords,
  onLogout,
}: {
  name: string;
  account?: string;
  uid: string;
  joined: number;
  level: number;
  avatar?: string | null;
  avatarFailed: boolean;
  points: number;
  stats: HeroStat[];
  onRecharge: () => void;
  onRecords: () => void;
  onLogout: () => void;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) px-5 py-5 sm:px-6 sm:py-6">
      {/* 品牌绿柔光：只做质感，不改主色 */}
      <div
        className="pointer-events-none absolute -right-20 -top-28 size-72 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_70%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--color-accent)_7%,transparent),transparent_70%)]"
        aria-hidden
      />

      <div className="relative flex flex-wrap items-start justify-between gap-6">
        {/* 身份信息 */}
        <div className="flex min-w-0 items-center gap-4">
          <div className="grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--color-accent)_20%,var(--color-border))] bg-(--color-surface-muted)">
            {avatar && !avatarFailed ? (
              <img className="size-full object-cover" src={avatar} alt="" />
            ) : (
              <UserRound className="size-8 text-(--color-text-secondary)" />
            )}
          </div>
          <div className="min-w-0">
            <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-(--color-accent)">
              My Profile
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="m-0 truncate text-[22px] font-semibold tracking-[-0.02em] text-(--color-text-primary)">
                {name}
              </h1>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--color-accent)_28%,var(--color-border))] bg-(--color-accent)/10 px-2 py-0.5 text-[11px] font-medium text-(--color-accent-text)">
                <Sparkles className="size-3" />
                {MEMBER_LEVEL_LABELS[level] ?? `VIP ${level}`}
              </span>
            </div>
            <p className="m-0 mt-1 truncate text-[12px] text-(--color-text-secondary)">
              @{account || "—"}
            </p>
            <p className="m-0 mt-1.5 flex items-center gap-2 text-[11px] text-(--color-text-secondary)">
              <span>加入 {joined} 天</span>
              <span className="opacity-40">·</span>
              <span>UID {uid}</span>
            </p>
          </div>
        </div>

        {/* 积分余额 + 主要操作 */}
        <div className="flex w-[248px] shrink-0 flex-col gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--color-accent)_28%,var(--color-border))] bg-[color-mix(in_srgb,var(--color-accent)_7%,var(--color-bg-primary))] px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-(--color-text-secondary)">
              当前积分余额
            </span>
            <Coins className="size-4 text-(--color-accent)" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[30px] font-semibold leading-none tabular-nums tracking-tight text-(--color-accent)">
              {formatNumber(points)}
            </span>
            <span className="text-[11px] text-(--color-text-secondary)">积分</span>
          </div>
          <button
            type="button"
            onClick={onRecharge}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-(--color-accent-strong) text-[12px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
          >
            <Wallet className="size-3.5" />
            积分充值
          </button>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onRecords}
              className="inline-flex items-center gap-1 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              <ReceiptText className="size-3" />
              充值记录
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 text-[11px] text-(--color-text-secondary) transition-colors hover:text-red-500 dark:hover:text-red-400"
            >
              <LogOut className="size-3" />
              退出登录
            </button>
          </div>
        </div>
      </div>

      {/* 核心数据：原资料卡统计上移，去掉写死的「收藏 0」 */}
      <div className="relative mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((item) => (
          <div
            key={item.label}
            className="rounded-xl bg-(--color-surface-muted) px-4 py-3"
          >
            <p className="m-0 text-[22px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
              {formatNumber(item.value)}
            </p>
            <p className="m-0 mt-1.5 text-[11px] text-(--color-text-secondary)">
              {item.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────
   通用卡片外壳
   ───────────────────────────────────────────── */

function PanelCard({
  title,
  extra,
  children,
  className = "",
}: {
  title?: string;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[18px] bg-(--color-bg-secondary) p-5 ${className}`}
    >
      {(title || extra) && (
        <div className="mb-4 flex items-center justify-between gap-2">
          {title && (
            <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-(--color-text-primary)">
              {title}
            </h3>
          )}
          {extra}
        </div>
      )}
      {children}
    </div>
  );
}

/* ─────────────────────────────────────────────
   标签页：概览
   ───────────────────────────────────────────── */

function OverviewPanel({
  name,
  points,
  overview,
  usageSeries,
  agentRank,
  activities,
  favorites,
  onNavigate,
  onOpenFavorite,
  onTab,
}: {
  name: string;
  points: number;
  overview: UserOverview | null;
  usageSeries: UsageStats["use_series"];
  agentRank: UsageStats["agent_use_rank"];
  activities: ActivityItem[];
  favorites: FavoriteAgent[];
  onNavigate: (route: string) => void;
  onOpenFavorite: (id: number) => void;
  onTab: (t: MainTab) => void;
}) {
  const kpis = [
    {
      label: "创作作品",
      value: overview?.total_agents ?? 0,
      unit: "个",
      meta: "累计发布",
      icon: Palette,
    },
    {
      label: "被使用",
      value: overview?.total_messages ?? 0,
      unit: "次",
      meta: "累计调用",
      icon: TrendingUp,
    },
    {
      label: "收藏",
      value: favorites.length,
      unit: "个",
      meta: "收藏的角色",
      icon: Heart,
    },
    {
      label: "对话",
      value: overview?.conversation_count ?? 0,
      unit: "条",
      meta: "累计会话",
      icon: MessagesSquare,
    },
  ];

  const maxUsage = Math.max(1, ...usageSeries.map((d) => d.value));
  const weekTotal = usageSeries.reduce((sum, d) => sum + d.value, 0);
  const rankMax = Math.max(1, ...agentRank.map((r) => r.value));

  return (
    <div className="space-y-4">
      {/* 欢迎 + KPI */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-[18px] bg-(--color-bg-secondary) p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11.5px] text-(--color-text-secondary)">
                {k.label}
              </span>
              <span className="grid size-7 place-items-center rounded-lg bg-(--color-accent)/10 text-(--color-accent-text)">
                <k.icon className="size-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[28px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
                {formatNumber(k.value)}
              </span>
              <span className="text-[11px] text-(--color-text-secondary)">
                {k.unit}
              </span>
            </div>
            <p className="mt-2 text-[10.5px] text-(--color-text-secondary)">
              {k.meta}
            </p>
          </div>
        ))}
      </div>

      {/* 积分 + 趋势 */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <PanelCard
          title="近 7 天使用趋势"
          extra={
            <span className="text-[11.5px] text-(--color-text-secondary)">
              合计{" "}
              <span className="font-semibold tabular-nums">{weekTotal}</span> 次
            </span>
          }
        >
          <div className="relative h-44 pt-1">
            <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
              {[0, 1, 2, 3].map((line) => (
                <div
                  key={line}
                  className="border-t border-dashed border-(--color-border)/60"
                />
              ))}
            </div>
            <div className="relative flex h-full items-end gap-1.5">
              {usageSeries.map((d, index) => (
                <div
                  key={`${d.date ?? d.label}-${index}`}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span
                    className={`text-[10px] tabular-nums ${
                      d.value > 0
                        ? "text-(--color-text-primary)"
                        : "text-(--color-text-secondary)/60"
                    }`}
                  >
                    {d.value}
                  </span>
                  <div
                    title={`${d.date ?? d.label} · ${d.value} 次`}
                    className={`w-full max-w-9 rounded-t-[4px] transition-colors ${
                      d.value > 0
                        ? "bg-(--color-accent)/45 hover:bg-(--color-accent)/70"
                        : "bg-(--color-border)"
                    }`}
                    style={{
                      height:
                        d.value > 0
                          ? `${Math.max(8, (d.value / maxUsage) * 100)}%`
                          : "3px",
                    }}
                  />
                  <span className="text-[10px] text-(--color-text-secondary)">
                    {d.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {weekTotal === 0 ? (
            <p className="mt-2 text-[10.5px] text-(--color-text-secondary)">
              近 7 天暂无使用记录，聊几句后这里会显示趋势
            </p>
          ) : null}
        </PanelCard>

        <div className="space-y-4">
          <PanelCard
            title="积分余额"
            extra={
              <button
                type="button"
                onClick={() => onNavigate("/recharge")}
                className="rounded-md bg-(--color-accent)/12 px-2 py-1 text-[11.5px] font-medium text-(--color-accent-text) transition-colors hover:bg-(--color-accent)/20"
              >
                充值
              </button>
            }
          >
            <p className="text-[30px] font-semibold leading-none tabular-nums">
              {formatNumber(points)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11.5px]">
              <div className="rounded-lg bg-(--color-surface-muted) px-2.5 py-2">
                <p className="text-(--color-text-secondary)">累计充值</p>
                <p className="mt-0.5 font-semibold tabular-nums">
                  {formatNumber(overview?.total_recharged ?? 0)}
                </p>
              </div>
              <div className="rounded-lg bg-(--color-surface-muted) px-2.5 py-2">
                <p className="text-(--color-text-secondary)">累计消耗</p>
                <p className="mt-0.5 font-semibold tabular-nums">
                  {formatNumber(overview?.total_consumed ?? 0)}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[10.5px] leading-4 text-(--color-text-secondary)">
              积分用于对话与图片生成，按实际消耗扣减
            </p>
          </PanelCard>

          <PanelCard title="角色使用排行">
            <ul className="space-y-2.5">
              {agentRank.map((r, i) => (
                <li key={r.name} className="flex items-center gap-2.5">
                  <span
                    className="flex size-5 shrink-0 items-center justify-center rounded-md text-[10.5px] font-bold"
                    style={
                      i < 3
                        ? {
                            color: MEDAL_COLORS[i],
                            background: "var(--color-surface-muted)",
                          }
                        : undefined
                    }
                  >
                    {i < 3 ? <Flame className="size-3" /> : i + 1}
                  </span>
                  <span className="w-16 shrink-0 truncate text-[12px]">
                    {r.name}
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--color-surface-muted)">
                    <span
                      className="block h-full rounded-full bg-(--color-accent)"
                      style={{ width: `${(r.value / rankMax) * 100}%` }}
                    />
                  </span>
                  <span className="w-6 shrink-0 text-right text-[11.5px] tabular-nums text-(--color-text-secondary)">
                    {r.value}
                  </span>
                </li>
              ))}
            </ul>
          </PanelCard>
        </div>
      </div>

      {/* 最近动态 + 快捷入口 */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <PanelCard
          title="最近动态"
          extra={
            <button
              type="button"
              onClick={() => onNavigate("/notifications")}
              className="text-[11.5px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              全部通知
            </button>
          }
        >
          {activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Bell className="size-5 text-(--color-text-secondary)/50" />
              <p className="mt-2 text-[11.5px] text-(--color-text-secondary)">
                暂无新动态，去角色广场看看？
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-(--color-border)">
              {activities.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(a.route)}
                    className="group flex w-full items-start gap-3 py-2.5 text-left"
                  >
                    <span className="mt-1.5 flex size-2 shrink-0 items-center justify-center">
                      {!a.read && (
                        <span className="size-2 rounded-full bg-(--color-accent)" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[12.5px] font-medium">
                          {a.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-(--color-text-secondary)">
                          {a.time}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-(--color-text-secondary)">
                        {a.desc}
                      </span>
                    </span>
                    <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-(--color-text-secondary)/50 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PanelCard>

        <PanelCard
          title="快捷入口"
          extra={
            <button
              type="button"
              onClick={() => onTab("account")}
              className="text-[11.5px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              账户设置
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            {QUICK_ENTRIES.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => onNavigate(q.route)}
                className="group flex flex-col gap-1.5 rounded-xl bg-(--color-surface-muted) p-3.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent)_9%,var(--color-surface-muted))]"
              >
                <q.icon className="size-4 text-(--color-accent-text)" />
                <span className="text-[12px] font-medium">{q.label}</span>
                <span className="text-[10.5px] text-(--color-text-secondary)">
                  {q.desc}
                </span>
              </button>
            ))}
          </div>
        </PanelCard>
      </div>

      <PanelCard
        title="我喜欢"
        extra={
          <span className="text-[11.5px] text-(--color-text-secondary)">
            {favorites.length} 个
          </span>
        }
      >
        {favorites.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {favorites.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenFavorite(item.id)}
                className="group flex min-w-0 items-center gap-3 rounded-xl bg-(--color-surface-muted) p-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent)_9%,var(--color-surface-muted))]"
              >
                <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-(--color-surface-muted)">
                  {item.image ? (
                    <img
                      src={attachUrl(item.image)}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="grid size-full place-items-center text-sm font-semibold text-(--color-text-secondary)">
                      {item.name.slice(0, 1)}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">
                    {item.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-(--color-text-secondary)">
                    {item.category_name ||
                      (item.category === 2 ? "剧情" : "角色")}
                  </span>
                </span>
                <Heart className="size-3.5 shrink-0 fill-current text-rose-500" />
              </button>
            ))}
          </div>
        ) : (
          <div className="py-8 text-center text-[12px] text-(--color-text-secondary)">
            还没有喜欢的内容
          </div>
        )}
      </PanelCard>

      <p className="text-[11.5px] text-(--color-text-secondary)">
        {name}，欢迎回来。今天的创作额度已就绪，随时可以继续上次的故事。
      </p>
    </div>
  );
}

async function copyText(value: string, successText: string) {
  try {
    await navigator.clipboard.writeText(value);
    message.success(successText);
    return true;
  } catch {
    const input = document.createElement("textarea");
    input.value = value;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(input);
    if (copied) {
      message.success(successText);
      return true;
    }
    message.error("复制失败，请手动复制");
    return false;
  }
}

function InvitePanel({
  identity,
  onRecharge,
}: {
  identity: { id: number; uid: string; name: string };
  onRecharge: () => void;
}) {
  const [overview, setOverview] = useState<InviteOverview | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [binding, setBinding] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.resolve(PREVIEW_INVITE as any).then((data) => {
      if (active) setOverview(data);
    });
    return () => {
      active = false;
    };
  }, [identity.id, identity.uid]);

  const handleBind = async () => {
    if (!inviteCode.trim() || binding) return;
    setBinding(true);
    try {
      const next = await bindInviteCode(inviteCode, identity);
      setOverview(next);
      setInviteCode("");
      message.success("邀请码绑定成功，充值后可参与邀请奖励");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "邀请码绑定失败");
    } finally {
      setBinding(false);
    }
  };

  const handleShare = async () => {
    if (!overview) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "0i0 Studio 邀请",
          text: "加入 0i0 Studio，充值后我可获得积分奖励",
          url: overview.share_url,
        });
        return;
      } catch {
        return;
      }
    }
    await copyText(overview.share_url, "邀请链接已复制");
  };

  if (!overview) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-(--color-text-secondary)">
        <LoaderCircle className="size-4 animate-spin" />
        加载邀请信息
      </div>
    );
  }

  const stats = [
    {
      label: "已邀请",
      value: overview.invited_count,
      unit: "人",
      icon: UserPlus,
    },
    {
      label: "已充值",
      value: overview.recharged_count,
      unit: "人",
      icon: CheckCircle2,
    },
    {
      label: "待充值",
      value: overview.pending_count,
      unit: "人",
      icon: Clock3,
    },
    {
      label: "累计奖励",
      value: overview.earned_points,
      unit: "积分",
      icon: Coins,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-[18px] bg-(--color-bg-secondary)">
        <div className="flex flex-col gap-4 border-b border-(--color-border) p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-(--color-accent-text)">
              <Gift className="size-3.5" />
              Invite rewards
            </p>
            <h2 className="mt-2 text-[18px] font-semibold tracking-tight">
              邀请好友，充值后一起获得积分
            </h2>
            <p className="mt-1 text-[12px] text-(--color-text-secondary)">
              好友通过你的邀请链接注册并完成首次充值后，你将获得{" "}
              <strong className="font-semibold text-(--color-accent-text)">
                {formatNumber(overview.reward_points_per_recharge)} 积分
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-(--color-accent-strong) px-4 text-[12.5px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)"
          >
            <Share2 className="size-3.5" />
            分享邀请链接
          </button>
        </div>

        <div className="grid gap-4 p-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="rounded-xl bg-(--color-surface-muted) p-4">
            <p className="text-[11px] text-(--color-text-secondary)">
              我的邀请码
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="font-mono text-[23px] font-bold tracking-[0.06em] text-(--color-text-primary)">
                {overview.code}
              </span>
              <button
                type="button"
                onClick={() => void copyText(overview.code, "邀请码已复制")}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
                title="复制邀请码"
              >
                <Copy className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="min-w-0 rounded-xl bg-(--color-surface-muted) p-4">
            <p className="text-[11px] text-(--color-text-secondary)">
              邀请链接
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-(--color-surface-muted) px-3 py-2">
                <Link2 className="size-3.5 shrink-0 text-(--color-text-secondary)" />
                <span className="truncate text-[11.5px] text-(--color-text-secondary)">
                  {overview.share_url}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyText(overview.share_url, "邀请链接已复制")
                }
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-(--color-border) px-3 text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
              >
                <Copy className="size-3.5" />
                复制链接
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((item) => (
          <div
            key={item.label}
            className="rounded-[18px] bg-(--color-bg-secondary) p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-(--color-text-secondary)">
                {item.label}
              </span>
              <item.icon className="size-3.5 text-(--color-accent-text)" />
            </div>
            <p className="mt-2 flex items-baseline gap-1">
              <span className="text-[26px] font-semibold leading-none tabular-nums">
                {formatNumber(item.value)}
              </span>
              <span className="text-[10.5px] text-(--color-text-secondary)">
                {item.unit}
              </span>
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <PanelCard title="邀请记录">
          {overview.records.length ? (
            <ul className="divide-y divide-(--color-border)">
              {overview.records.map((record) => {
                const recharged = record.recharge_status === "recharged";
                return (
                  <li key={record.id} className="flex items-center gap-3 py-3">
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full ${
                        recharged
                          ? "bg-(--color-accent)/12 text-(--color-accent-text)"
                          : "bg-(--color-surface-muted) text-(--color-text-secondary)"
                      }`}
                    >
                      {recharged ? (
                        <CheckCircle2 className="size-3.5" />
                      ) : (
                        <Clock3 className="size-3.5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">
                        {record.invitee_name}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-(--color-text-secondary)">
                        注册于 {formatTime(record.registered_at)}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-[11.5px] font-semibold tabular-nums ${
                        recharged
                          ? "text-(--color-accent-text)"
                          : "text-(--color-text-secondary)"
                      }`}
                    >
                      {recharged ? `+${record.reward_points}` : "待充值"}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="py-12 text-center">
              <UserPlus className="mx-auto size-6 text-(--color-text-secondary)/50" />
              <p className="mt-2 text-[12px] text-(--color-text-secondary)">
                还没有邀请记录
              </p>
            </div>
          )}
        </PanelCard>

        <div className="space-y-4">
          <PanelCard title="绑定邀请码">
            {overview.bound_invite_code ? (
              <div className="rounded-xl border border-(--color-accent)/25 bg-(--color-accent)/8 p-3">
                <div className="flex items-center gap-2 text-[12px] text-(--color-accent-text)">
                  <CheckCircle2 className="size-3.5" />
                  已绑定邀请码
                </div>
                <p className="mt-1.5 font-mono text-[15px] font-semibold">
                  {overview.bound_invite_code}
                </p>
                <p className="mt-1 text-[10.5px] text-(--color-text-secondary)">
                  完成首次充值后，邀请人将自动获得奖励积分
                </p>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <input
                    value={inviteCode}
                    onChange={(event) =>
                      setInviteCode(event.target.value.toUpperCase())
                    }
                    placeholder="填写好友邀请码"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 font-mono text-[12px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary)/60 focus:border-(--color-accent)/50"
                  />
                  <button
                    type="button"
                    onClick={() => void handleBind()}
                    disabled={!inviteCode.trim() || binding}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-(--color-accent-strong) px-3 text-[11.5px] font-semibold text-(--color-accent-fg) transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {binding ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : (
                      "绑定"
                    )}
                  </button>
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-(--color-text-secondary)">
                  每个账号只能绑定一次，绑定后不可更换。
                </p>
              </>
            )}
          </PanelCard>

          <PanelCard title="奖励规则">
            <ol className="space-y-2.5 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
              <li className="flex gap-2">
                <span className="font-semibold text-(--color-accent-text)">
                  1
                </span>
                分享邀请码或邀请链接给好友。
              </li>
              <li className="flex gap-2">
                <span className="font-semibold text-(--color-accent-text)">
                  2
                </span>
                好友注册时填写邀请码，完成邀请关系绑定。
              </li>
              <li className="flex gap-2">
                <span className="font-semibold text-(--color-accent-text)">
                  3
                </span>
                好友完成首次充值后，你将获得{" "}
                {formatNumber(overview.reward_points_per_recharge)} 积分。
              </li>
            </ol>
            <button
              type="button"
              onClick={onRecharge}
              className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-(--color-accent-text)"
            >
              查看充值套餐
              <ChevronRight className="size-3.5" />
            </button>
          </PanelCard>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   标签页：账户
   ───────────────────────────────────────────── */

function AccountPanel({
  points,
  level,
  totalRecharged,
  totalConsumed,
  mobile,
  email,
  wechat,
  createdAt,
  lastLogin,
  uid,
  membershipExpireAt,
  securityItems,
  onRecharge,
}: {
  points: number;
  level: number;
  totalRecharged: number;
  totalConsumed: number;
  mobile: string;
  email: string;
  wechat: string;
  createdAt: string;
  lastLogin: string;
  uid: string;
  membershipExpireAt: string;
  securityItems: SecurityItem[];
  onRecharge: () => void;
}) {
  const assets = [
    {
      label: "积分余额",
      value: formatNumber(points),
      unit: "积分",
      action: "充值",
      onAction: onRecharge,
    },
    {
      label: "会员等级",
      value: MEMBER_LEVEL_LABELS[level] ?? `VIP ${level}`,
      unit: `有效期至 ${membershipExpireAt}`,
      action: level > 1 ? "续费" : "升级",
      onAction: onRecharge,
    },
    {
      label: "累计充值",
      value: formatNumber(totalRecharged),
      unit: "积分",
    },
    {
      label: "累计消耗",
      value: formatNumber(totalConsumed),
      unit: "积分",
    },
  ];

  const profile = [
    { label: "手机", value: mobile },
    { label: "邮箱", value: email },
    { label: "微信", value: wechat },
    { label: "注册时间", value: createdAt },
    { label: "UID", value: uid },
    { label: "最近登录", value: lastLogin },
  ];

  return (
    <div className="space-y-4">
      {/* 资产 */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {assets.map((a) => (
          <div
            key={a.label}
            className="rounded-[18px] bg-(--color-bg-secondary) p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-(--color-text-secondary)">
                {a.label}
              </span>
              {a.action && (
                <button
                  type="button"
                  onClick={a.onAction}
                  className="rounded-md bg-(--color-accent)/12 px-2 py-1 text-[11.5px] font-medium text-(--color-accent-text) transition-colors hover:bg-(--color-accent)/20"
                >
                  {a.action}
                </button>
              )}
            </div>
            <p className="mt-2.5 text-[24px] font-semibold leading-none tabular-nums">
              {a.value}
            </p>
            <p className="mt-1.5 text-[11px] text-(--color-text-secondary)">
              {a.unit}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* 账号资料 */}
        <PanelCard title="账号资料">
          <dl className="grid gap-2.5 sm:grid-cols-2">
            {profile.map((it) => (
              <div
                key={it.label}
                className="flex items-center justify-between gap-3 rounded-xl bg-(--color-surface-muted) px-3 py-2.5"
              >
                <dt className="shrink-0 text-[12px] text-(--color-text-secondary)">
                  {it.label}
                </dt>
                <dd className="truncate text-[12.5px]">{it.value}</dd>
              </div>
            ))}
          </dl>
        </PanelCard>

        {/* 账号安全 */}
        <PanelCard title="账号安全">
          <ul className="divide-y divide-(--color-border)">
            {securityItems.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  className="group flex w-full items-center gap-3 py-2.5 text-left"
                >
                  <s.icon className="size-4 shrink-0 text-(--color-text-secondary)" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium">
                      {s.label}
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-(--color-text-secondary)">
                      {s.desc}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-medium ${
                      s.done
                        ? "bg-(--color-accent)/12 text-(--color-accent-text)"
                        : "bg-(--color-surface-muted) text-(--color-text-secondary)"
                    }`}
                  >
                    {s.badge}
                  </span>
                  <ChevronRight className="size-3.5 shrink-0 text-(--color-text-secondary)/50 transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
        </PanelCard>
      </div>

      <PanelCard title="常用入口">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {QUICK_ENTRIES.map((q) => (
            <div
              key={q.label}
              className="flex items-center gap-2.5 rounded-xl bg-(--color-surface-muted) px-3 py-2.5"
            >
              <q.icon className="size-4 shrink-0 text-(--color-accent-text)" />
              <div className="min-w-0">
                <p className="truncate text-[12px] font-medium">{q.label}</p>
                <p className="truncate text-[10.5px] text-(--color-text-secondary)">
                  {q.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

/* ─────────────────────────────────────────────
   标签页：创作
   ───────────────────────────────────────────── */

function WorksPanel({
  works,
  allWorks,
  interestCounts,
  maxInterestCount,
  tab,
  onTab,
  tag,
  onClearTag,
  onTagClick,
}: {
  works: WorkItem[];
  allWorks: WorkItem[];
  interestCounts: Array<{ tag: string; count: number }>;
  maxInterestCount: number;
  tab: "all" | WorkItem["type"];
  onTab: (t: "all" | WorkItem["type"]) => void;
  tag: string | null;
  onClearTag: () => void;
  onTagClick: (t: string) => void;
}) {
  const countOf = (key: "all" | WorkItem["type"]) =>
    key === "all"
      ? allWorks.length
      : allWorks.filter((w) => w.type === key).length;

  const totalUse = allWorks.reduce((sum, w) => sum + w.useCount, 0);
  const topWork = allWorks.reduce<WorkItem | null>(
    (a, b) => (!a || b.useCount > a.useCount ? b : a),
    null,
  );

  return (
    <div className="space-y-4">
      {/* 创作概览 */}
      <div className="grid gap-4 sm:grid-cols-3">
        <PanelCard>
          <p className="text-[12px] text-(--color-text-secondary)">作品总数</p>
          <p className="mt-2 text-[24px] font-semibold leading-none tabular-nums">
            {allWorks.length}
          </p>
          <p className="mt-1.5 text-[11px] text-(--color-text-secondary)">
            角色 {countOf("role")} · 剧情 {countOf("plot")} · 技能{" "}
            {countOf("skill")}
          </p>
        </PanelCard>
        <PanelCard>
          <p className="text-[12px] text-(--color-text-secondary)">
            累计被使用
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-none tabular-nums">
            {formatNumber(totalUse)}
          </p>
          <p className="mt-1.5 text-[11px] text-(--color-text-secondary)">
            所有作品合计次数
          </p>
        </PanelCard>
        <PanelCard>
          <p className="text-[12px] text-(--color-text-secondary)">最受欢迎</p>
          <p className="mt-2 truncate text-[20px] font-semibold leading-none">
            {topWork?.name ?? "暂无"}
          </p>
          <p className="mt-1.5 text-[11px] text-(--color-text-secondary)">
            {topWork?.useCount ?? 0} 次使用
          </p>
        </PanelCard>
      </div>

      <PanelCard title="我的作品">
        <div className="flex flex-wrap items-center gap-2">
          {WORK_FILTERS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => onTab(t.key)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] transition-all ${
                  active
                    ? "border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)"
                    : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:text-(--color-text-primary)"
                }`}
              >
                {t.label}
                <span className="text-[10.5px] tabular-nums opacity-70">
                  {countOf(t.key)}
                </span>
              </button>
            );
          })}

          {tag && (
            <button
              type="button"
              onClick={onClearTag}
              className="ml-auto flex items-center gap-1 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-2.5 py-1.5 text-[11.5px] text-(--color-accent-text)"
              title="清除兴趣筛选"
            >
              #{tag}
              <X className="size-3" />
            </button>
          )}
        </div>

        {works.length > 0 ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {works.map((w) => (
              <WorkRow key={w.id} item={w} onTagClick={onTagClick} />
            ))}
          </ul>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-(--color-border) px-6 py-14 text-center">
            <p className="text-[12.5px] text-(--color-text-secondary)">
              没有匹配的创作
            </p>
            {(tag || tab !== "all") && (
              <button
                type="button"
                onClick={() => {
                  onClearTag();
                  onTab("all");
                }}
                className="mt-2 text-[12px] text-(--color-accent-text) transition-colors hover:opacity-80"
              >
                清除筛选条件
              </button>
            )}
          </div>
        )}
      </PanelCard>
    </div>
  );
}

/* ─────────────────────────────────────────────
   标签页：兴趣
   ───────────────────────────────────────────── */

function InterestsPanel({
  tag,
  interestCounts,
  maxInterestCount,
  agentRank,
  allWorks,
  onSelect,
  onClear,
}: {
  tag: string | null;
  interestCounts: Array<{ tag: string; count: number }>;
  maxInterestCount: number;
  agentRank: UsageStats["agent_use_rank"];
  allWorks: WorkItem[];
  onSelect: (t: string | null) => void;
  onClear: () => void;
}) {
  const matched = tag
    ? allWorks.filter((w) => w.tags.includes(tag)).length
    : allWorks.length;

  return (
    <div className="space-y-4">
      <PanelCard
        title="兴趣标签"
        extra={
          tag && (
            <button
              type="button"
              onClick={onClear}
              className="text-[11.5px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              清除
            </button>
          )
        }
      >
        <div className="flex flex-wrap gap-2">
          {interestCounts.map(({ tag: t, count }) => {
            const active = tag === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onSelect(active ? null : t)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] transition-all ${
                  active
                    ? "border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)"
                    : count === 0
                      ? "border-(--color-border) text-(--color-text-secondary)/60 hover:border-(--color-accent)/30 hover:text-(--color-text-primary)"
                      : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:text-(--color-text-primary)"
                }`}
              >
                {t}
                <span className="text-[10.5px] tabular-nums opacity-70">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-4 border-t border-(--color-border) pt-3 text-[11.5px] text-(--color-text-secondary)">
          {tag
            ? `已选择「${tag}」，共 ${matched} 个创作，切换到「创作」标签可查看`
            : "标签后的数字为匹配的创作数量，点击标签可直接筛选创作"}
        </p>
      </PanelCard>

      <PanelCard title="兴趣分布">
        <ul className="space-y-2.5">
          {interestCounts.map(({ tag: t, count }) => (
            <li key={t} className="flex items-center gap-3">
              <span className="w-14 shrink-0 truncate text-[12px]">{t}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--color-surface-muted)">
                <span
                  className="block h-full rounded-full bg-(--color-accent)"
                  style={{
                    width: `${count === 0 ? 0 : Math.max(8, (count / maxInterestCount) * 100)}%`,
                  }}
                />
              </span>
              <span className="w-6 shrink-0 text-right text-[11.5px] tabular-nums text-(--color-text-secondary)">
                {count}
              </span>
            </li>
          ))}
        </ul>
      </PanelCard>

      <PanelCard title="可能感兴趣">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {agentRank.map((r) => (
            <div
              key={r.name}
              className="flex items-center gap-2.5 rounded-xl bg-(--color-surface-muted) px-3 py-2.5"
            >
              <Sparkles className="size-4 shrink-0 text-(--color-accent-text)" />
              <div className="min-w-0">
                <p className="truncate text-[12px] font-medium">{r.name}</p>
                <p className="text-[10.5px] text-(--color-text-secondary)">
                  你已使用 {r.value} 次
                </p>
              </div>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

/* ─────────────────────────────────────────────
   标签页：设置
   ───────────────────────────────────────────── */

function SettingsPanel({ onLogout }: { onLogout: () => void }) {
  const groups: {
    title: string;
    rows: { label: string; value: string; icon: typeof Bell }[];
  }[] = [
    {
      title: "通用",
      rows: [
        { label: "外观", value: "跟随系统", icon: Palette },
        { label: "消息通知", value: "已开启", icon: Bell },
        { label: "隐私", value: "默认", icon: ShieldCheck },
      ],
    },
    {
      title: "其他",
      rows: [
        { label: "清除缓存", value: "128 MB", icon: Trash2 },
        { label: "关于我们", value: "v1.0.0", icon: Info },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <PanelCard key={g.title} title={g.title}>
          <ul className="divide-y divide-(--color-border)">
            {g.rows.map((r) => (
              <li key={r.label}>
                <button
                  type="button"
                  className="group flex w-full items-center justify-between px-0 py-3 text-left"
                >
                  <span className="flex items-center gap-2.5 text-[12.5px] text-(--color-text-primary)">
                    <r.icon className="size-4 text-(--color-text-secondary)" />
                    {r.label}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] text-(--color-text-secondary)">
                    {r.value}
                    <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </PanelCard>
      ))}

      <button
        type="button"
        onClick={onLogout}
        className="flex w-full items-center justify-center gap-1.5 rounded-[18px] bg-(--color-bg-secondary) py-3 text-[12.5px] text-(--color-text-secondary) transition-colors hover:text-red-500 dark:hover:text-red-400"
      >
        <LogOut className="size-3.5" />
        退出登录
      </button>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Row
   ───────────────────────────────────────────── */

function WorkRow({
  item,
  onTagClick,
}: {
  item: WorkItem;
  onTagClick: (t: string) => void;
}) {
  return (
    <li className="group rounded-2xl bg-(--color-surface-muted) p-4 transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent)_9%,var(--color-surface-muted))]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium">
              {item.name}
            </span>
            <span className="shrink-0 rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)">
              {TYPE_LABEL[item.type]}
            </span>
          </div>
          <p className="mt-1 text-[11.5px] text-(--color-text-secondary)">
            {item.useCount} 次使用
          </p>
        </div>

        <ChevronRight className="size-3.5 shrink-0 text-(--color-text-secondary)/50 transition-transform group-hover:translate-x-0.5" />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {item.tags.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onTagClick(t)}
            className="rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-accent-text)"
          >
            #{t}
          </button>
        ))}
      </div>
    </li>
  );
}

