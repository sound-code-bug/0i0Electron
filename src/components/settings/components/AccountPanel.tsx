import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  PencilLine,
  QrCode,
  ShieldEllipsis,
  Smartphone,
  Unplug,
  UserRound,
  Coins,
  Calendar,
  Link2,
} from "lucide-react";
import SettingsPanel from "./SettingsPanel";
import SettingGroup from "./SettingGroup";
import ClickableRow from "./ClickableRow";
import SettingRow from "./SettingRow";
import BindModal from "./BindModal";
import ChangePasswordModal from "./ChangePasswordModal";
import EditProfileModal, { GENDER_OPTIONS } from "./EditProfileModal";
import WechatAgentPicker from "./WechatAgentPicker";
import WechatConversationPicker from "./WechatConversationPicker";
import { Switch } from "@/components/ui/switch";
import {
  MEMBER_LEVEL_LABELS,
  updateProfile,
  unbindWechatBot,
  type UserInfo,
} from "@/services/api/client-user";
import { openWechatMpAuthFlow } from "@/services/wechat-mp";
import { useAuthStore } from "@/stores/authStore";
import { attachUrl } from "@/utils/attach";
import type { SettingsPanelProps } from "../useSettings";

/** 手机号脱敏：138****8000 */
function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return "未绑定";
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

/** 邮箱脱敏：ya***@example.com */
function maskEmail(email: string | null): string {
  if (!email) return "未绑定";
  const at = email.indexOf("@");
  if (at <= 2) return email;
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

/** 格式化日期：2026-07-04 → 2026/07/04 */
function formatDate(iso: string): string {
  try {
    return iso.slice(0, 10).replace(/-/g, "/");
  } catch {
    return iso;
  }
}

/** 积分格式化 */
function formatPoints(points: number): string {
  // 积分保留两位小数：按 token 计费天然带小数，整数化会让余额和账单对不上。
  if (points >= 10000) {
    return `${(points / 10000).toFixed(2)} 万`;
  }
  return points.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** 账户管理面板：从 store 读取用户数据并渲染 */
export default function AccountPanel({ settings, update, notify }: SettingsPanelProps) {
  const authUserInfo = useAuthStore((s) => s.userInfo);
  const fetchUserInfo = useAuthStore((s) => s.fetchUserInfo);
  const [user, setUser] = useState<UserInfo | null>(authUserInfo);
  // 如果 store 中已有数据，直接使用无需 loading
  const [loading, setLoading] = useState(!authUserInfo);
  /** 当前打开的绑定弹窗类型，null 表示关闭 */
  const [bindModal, setBindModal] = useState<"mobile" | "email" | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  /** 性别保存中（防止重复点击） */
  const [savingGender, setSavingGender] = useState(false);
  /** 微信 ClawBot 解绑中 */
  const [wechatUnbinding, setWechatUnbinding] = useState(false);
  /** 公众号授权获取昵称头像中 */
  const [mpProfileLoading, setMpProfileLoading] = useState(false);
  /** 修改密码弹窗（原「安全」页并进来的） */
  const [passwordOpen, setPasswordOpen] = useState(false);
  /** 隐私那些还没生效的开关默认收起，免得当成正常设置 */
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // 绑定成功后刷新用户信息
  const fetchUser = () => {
    fetchUserInfo()
      .then((u) => {
        if (u) setUser(u);
      })
      .catch(() => {});
  };

  // 挂载时：如果 store 中无数据，触发获取
  useEffect(() => {
    if (authUserInfo) {
      setUser(authUserInfo);
      setLoading(false);
      return;
    }
    let cancelled = false;
    fetchUserInfo()
      .then((u) => {
        if (cancelled) return;
        if (u) setUser(u);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authUserInfo, fetchUserInfo]);

  /** 切换性别：立即保存并刷新用户信息 */
  const handleGenderChange = async (value: "male" | "female" | "unknown") => {
    if (savingGender || (user?.gender ?? "unknown") === value) return;
    setSavingGender(true);
    try {
      const response = await updateProfile({ gender: value });
      if (response.status !== 200 || !response.data) {
        throw new Error(response.info || "性别更新失败");
      }
      // 直接用保存接口返回的完整资料同步全局状态，避免二次请求竞态导致旧值回写
      useAuthStore.getState().applyUserProfile(response.data);
      setUser(response.data);
      notify("性别已更新");
    } catch {
      notify("性别更新失败，请稍后重试", "error");
    } finally {
      setSavingGender(false);
    }
  };

  const nickname = user?.user_nickname || "用户";
  const uid = user?.uid || "—";
  const phone = user?.mobile || user?.user_mobile || "";
  const email = user?.email ?? null;
  const hasPhone = !!phone;
  const hasEmail = email !== null && email !== "";
  const memberLevel = user?.member_level ?? 1;
  const memberLabel = MEMBER_LEVEL_LABELS[memberLevel] || "普通会员";
  const memberLevelColors: Record<number, string> = {
    1: "bg-slate-500/10 text-slate-500 border-slate-500/20",
    2: "bg-amber-500/10 text-amber-500 border-amber-500/20",
    3: "bg-zinc-500/10 text-zinc-500 border-zinc-500/20",
    4: "bg-cyan-500/10 text-cyan-500 border-cyan-500/20",
  };
  const memberBadgeClass =
    memberLevelColors[memberLevel] || memberLevelColors[1];
  const createdAt = user?.created_at || "";
  const gender = user?.gender ?? "unknown";
  const wechatBound = !!user?.wechat_bound;
  const wechatNickname = user?.wechat_nickname || "微信用户";
  const wechatAvatar = user?.wechat_avatar
    ? attachUrl(user.wechat_avatar)
    : undefined;

  /** 解绑微信 ClawBot：同时清除本地网关绑定与后端账号关联 */
  const handleUnbindWechat = async () => {
    if (wechatUnbinding) return;
    setWechatUnbinding(true);
    try {
      if (window.wechatGateway) {
        await window.wechatGateway.unbind().catch(() => {});
      }
      await unbindWechatBot();
      notify("微信 ClawBot 已解绑");
    } catch {
      notify("解绑失败，请稍后重试", "error");
    } finally {
      setWechatUnbinding(false);
      await fetchUser();
    }
  };

  /** 通过公众号网页授权获取微信昵称头像 */
  const handleWechatMpAuth = async () => {
    if (mpProfileLoading) return;
    setMpProfileLoading(true);
    try {
      const ok = await openWechatMpAuthFlow();
      if (!ok) {
        notify("未完成授权或已取消", "error");
        return;
      }
      await fetchUser();
      notify("微信昵称头像已更新");
    } catch {
      notify("公众号授权失败，请检查后台配置", "error");
    } finally {
      setMpProfileLoading(false);
    }
  };

  return (
    <SettingsPanel
      title="账户"
      desc="管理账号信息、登录凭据与隐私偏好"
    >
      {/* 个人信息卡 */}
      <div className="settings-feature-card mb-6 flex items-center gap-4 p-5">
        {user?.avatar ? (
          <img
            src={attachUrl(user.avatar)}
            alt={nickname}
            className="size-14 shrink-0 rounded-2xl object-cover"
          />
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-(--color-accent)/10 text-xl font-bold text-(--color-accent)">
            {nickname.slice(0, 1)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-base font-semibold text-(--color-text-primary)">
              {loading ? "加载中..." : nickname}
            </span>
            <span
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${memberBadgeClass}`}
            >
              <Crown className="size-2.5" />
              {memberLabel}
            </span>
          </div>
          <div className="mt-1 truncate text-[11px] text-(--color-text-secondary)">
            ID：{loading ? "—" : uid}
          </div>
          {createdAt && (
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-(--color-text-secondary)">
              <Calendar className="size-2.5" />
              注册于 {formatDate(createdAt)}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setEditModalOpen(true)}
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-(--color-border) px-3 py-1.5 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
        >
          <PencilLine className="size-3" />
          编辑资料
        </button>
      </div>

      <SettingGroup title="账户信息">
        {/* 手机号：已绑定 → 脱敏展示；未绑定 → 绑定按钮 */}
        {hasPhone ? (
          <ClickableRow
            icon={<Smartphone className="size-4" />}
            label="手机号"
            desc="用于登录与安全验证"
            value={maskPhone(phone)}
            onClick={() => setBindModal("mobile")}
          />
        ) : (
          <SettingRow
            icon={<Smartphone className="size-4" />}
            label="手机号"
            desc="绑定手机号用于登录与安全验证"
          >
            <button
              type="button"
              onClick={() => setBindModal("mobile")}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-3 py-1.5 text-xs font-medium text-(--color-accent) transition-colors hover:bg-(--color-accent)/20"
            >
              <Link2 className="size-3" />
              绑定
            </button>
          </SettingRow>
        )}

        {/* 邮箱：已绑定 → 脱敏展示；未绑定 → 绑定按钮 */}
        {hasEmail ? (
          <ClickableRow
            icon={<Mail className="size-4" />}
            label="绑定邮箱"
            desc="用于找回密码与接收通知"
            value={maskEmail(email)}
            onClick={() => setBindModal("email")}
          />
        ) : (
          <SettingRow
            icon={<Mail className="size-4" />}
            label="绑定邮箱"
            desc="绑定邮箱用于找回密码与接收通知"
          >
            <button
              type="button"
              onClick={() => setBindModal("email")}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-3 py-1.5 text-xs font-medium text-(--color-accent) transition-colors hover:bg-(--color-accent)/20"
            >
              <Link2 className="size-3" />
              绑定
            </button>
          </SettingRow>
        )}

        {/* <ClickableRow
          icon={<Crown className="size-4" />}
          label="会员中心"
          desc="查看权益、续费与管理自动续费"
          value={loading ? "—" : memberLabel}
          onClick={() => notify("会员中心即将开放，可前往「积分充值」页开通")}
        /> */}
        {/* {user && (
          <ClickableRow
            icon={<Coins className="size-4" />}
            label="我的积分"
            desc="可用于兑换高级模型调用额度"
            value={formatPoints(user.points)}
            onClick={() =>
              notify(
                `当前积分余额：${formatPoints(user.points)}，可前往「积分充值」页获取更多`,
              )
            }
          />
        )} */}
      </SettingGroup>

      {/* 微信 ClawBot 绑定信息 */}
      <div className="mt-6">
        <SettingGroup title="微信绑定">
          <SettingRow
            icon={<QrCode className="size-4" />}
            label="微信 ClawBot"
            desc={
              wechatBound
                ? "已绑定，可通过微信直接与 AI 对话"
                : "未绑定，点击侧边栏二维码图标扫码绑定"
            }
          >
            {wechatBound ? (
              <div className="flex items-center gap-3">
                {/* {wechatAvatar ? (
                  <img
                    src={wechatAvatar}
                    alt={wechatNickname}
                    className="size-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-accent)/10 text-xs font-bold text-(--color-accent)">
                    {wechatNickname.slice(0, 1)}
                  </span>
                )} */}
                {/* <span className="max-w-28 truncate text-xs text-(--color-text-primary)">
                  {wechatNickname}
                </span> */}
                {/* <span className="flex shrink-0 items-center gap-1 rounded-full border border-green-500/30 bg-green-500/10 px-2 py-0.5 text-[10px] text-green-500">
                  <Check className="size-2.5" />
                  已绑定
                </span> */}
                <button
                  type="button"
                  onClick={handleUnbindWechat}
                  disabled={wechatUnbinding}
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-50"
                >
                  {wechatUnbinding ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Unplug className="size-3" />
                  )}
                  解绑
                </button>
                {/* <button
                  type="button"
                  onClick={handleWechatMpAuth}
                  disabled={mpProfileLoading}
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-2.5 py-1.5 text-xs text-(--color-accent) transition-colors hover:bg-(--color-accent)/20 disabled:opacity-50"
                >
                  {mpProfileLoading ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Link2 className="size-3" />
                  )}
                  公众号获取资料
                </button> */}
              </div>
            ) : (
              <span className="text-xs text-(--color-text-secondary)">未绑定</span>
            )}
          </SettingRow>
          <WechatAgentPicker
            settings={settings}
            update={update}
            notify={notify}
          />
          <WechatConversationPicker notify={notify} />
        </SettingGroup>
      </div>

      {/* 登录与安全：原来单独一屏，实际只有改密码和设备两件事 */}
      <div className="mt-6">
        <SettingGroup title="登录与安全">
          <ClickableRow
            icon={<KeyRound className="size-4" />}
            label="修改密码"
            desc="定期更换密码可提升账号安全性"
            onClick={() => setPasswordOpen(true)}
          />
          <ClickableRow
            icon={<Laptop className="size-4" />}
            label="Windows 设备（当前）"
            desc="本机 · 最近活跃于刚刚"
            value="当前设备"
            onClick={() => notify("当前设备信息：Windows · 安全状态正常")}
          />
          <ClickableRow
            icon={<ShieldEllipsis className="size-4" />}
            label="注销账号"
            desc="如需注销账号，请联系客服处理"
            onClick={() => notify("注销账号暂未开放，请联系客服处理", "error")}
          />
        </SettingGroup>
      </div>

      {/* 隐私：这几个开关还没有落地的能力，默认收起 */}
      <div className="mt-6">
        <SettingGroup
          title="隐私"
          desc="当前版本只保存偏好，尚未影响实际展示"
        >
          <button
            type="button"
            onClick={() => setPrivacyOpen((value) => !value)}
            aria-expanded={privacyOpen}
            className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
              <Lock className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-(--color-text-primary)">
                更多隐私项
              </span>
              <span className="mt-0.5 block text-[11px] text-(--color-text-secondary)">
                展示范围、在线状态、已读回执、个性化推荐
              </span>
            </span>
            <ChevronDown
              className={`size-4 shrink-0 text-(--color-text-secondary) transition-transform ${
                privacyOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {privacyOpen && (
            <>
              <SettingRow
                icon={
                  settings.profileVisible ? (
                    <Eye className="size-4" />
                  ) : (
                    <EyeOff className="size-4" />
                  )
                }
                label="个人资料可见"
                desc="当前版本暂未开放公开主页"
              >
                <Switch
                  checked={settings.profileVisible}
                  onCheckedChange={(profileVisible) => update({ profileVisible })}
                />
              </SettingRow>
              <SettingRow
                icon={<UserRound className="size-4" />}
                label="在线状态"
                desc="当前版本暂未对外展示在线状态"
              >
                <Switch
                  checked={settings.onlineStatus}
                  onCheckedChange={(onlineStatus) => update({ onlineStatus })}
                />
              </SettingRow>
              <SettingRow
                icon={<MessageCircle className="size-4" />}
                label="已读回执"
                desc="当前版本暂未接入已读回执"
              >
                <Switch
                  checked={settings.readReceipts}
                  onCheckedChange={(readReceipts) => update({ readReceipts })}
                />
              </SettingRow>
              <SettingRow
                icon={<Lock className="size-4" />}
                label="个性化推荐授权"
                desc="当前版本暂未接入个性化推荐"
              >
                <Switch
                  checked={settings.personalizedRec}
                  onCheckedChange={(personalizedRec) => update({ personalizedRec })}
                />
              </SettingRow>
            </>
          )}
        </SettingGroup>
      </div>

      {/* 绑定弹窗 */}
      {bindModal && (
        <BindModal
          type={bindModal}
          mode={
            bindModal === "mobile" ? (hasPhone ? "change" : "bind") : hasEmail ? "change" : "bind"
          }
          onClose={() => setBindModal(null)}
          onSuccess={fetchUser}
          notify={notify}
        />
      )}

      {/* 修改密码弹窗 */}
      {passwordOpen && (
        <ChangePasswordModal onClose={() => setPasswordOpen(false)} notify={notify} />
      )}

      {/* 编辑资料弹窗 */}
      {editModalOpen && user && (
        <EditProfileModal
          user={user}
          onClose={() => setEditModalOpen(false)}
          onSuccess={(updatedUser) => setUser(updatedUser)}
          notify={notify}
        />
      )}
    </SettingsPanel>
  );
}

