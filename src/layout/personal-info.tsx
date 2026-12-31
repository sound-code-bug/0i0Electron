import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChevronRight,
  CircleHelp,
  Coins,
  Fingerprint,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import type { SettingsKey } from "@/components/settings/data";
import { checkUpdateNow } from "@/components/update";
import { useTheme } from "@/contexts/ThemeContext";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";
import { getUserPoints } from "@/services/api/client-points";
import { attachUrl } from "@/utils/attach";
import { cn } from "@/lib/utils";

interface PersonalInfoProps {
  collapsed?: boolean;
  onOpenSettings?: (key?: SettingsKey) => void;
  notificationsSlot?: ReactNode;
  wechatSlot?: ReactNode;
}

const menuItemClass = cn(
  "flex min-h-9 w-full cursor-pointer items-center gap-[9px] rounded-lg border-0 bg-transparent px-[9px] text-left text-xs text-(--color-sidebar-muted) transition-colors duration-150 hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text)",
  "[&>svg]:size-[15px] [&>svg]:shrink-0 [&>span]:min-w-0 [&>span]:flex-1",
);

const staticItemClass = cn(
  "flex min-h-9 w-full cursor-default items-center gap-[9px] rounded-lg border-0 bg-transparent px-[9px] text-left text-xs text-(--color-sidebar-muted)",
  "[&>svg]:size-[15px] [&>svg]:shrink-0 [&>span]:min-w-0 [&>span]:flex-1",
  "[&>em]:max-w-33 [&>em]:truncate [&>em]:text-[10px] [&>em]:not-italic [&>em]:text-[color-mix(in_srgb,var(--color-sidebar-muted)_88%,transparent)]",
);

export function PersonalInfo({
  collapsed = false,
  onOpenSettings,
  notificationsSlot,
  wechatSlot,
}: PersonalInfoProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const userInfo = useAuthStore((state) => state.userInfo);
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo);
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshingPoints, setRefreshingPoints] = useState(false);
  const [accountPoints, setAccountPoints] = useState<number | null>(null);
  const [pointsUnavailable, setPointsUnavailable] = useState(false);
  const userAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isLoggedIn) setMenuOpen(false);
  }, [isLoggedIn]);

  useEffect(() => {
    if (isLoggedIn && menuOpen && !userInfo) void fetchUserInfo();
  }, [fetchUserInfo, isLoggedIn, menuOpen, userInfo]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!userAreaRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    useAuthStore.getState().clearSession();
    navigate("/login");
  };

  /**
   * 刷新积分余额：与对话页/充值页同一权威接口 getUserPoints，
   * 不读 userInfo.points 快照；不可用时明确提示，不显示旧余额兜底。
   */
  const refreshPoints = useCallback(async () => {
    if (refreshingPoints) return;
    setRefreshingPoints(true);
    try {
      const response = await getUserPoints();
      const value = Number(response.data?.points ?? NaN);
      if (response.status !== 200 || !Number.isFinite(value)) {
        setAccountPoints(null);
        setPointsUnavailable(true);
        return;
      }
      setAccountPoints(value);
      setPointsUnavailable(false);
    } catch {
      setAccountPoints(null);
      setPointsUnavailable(true);
    } finally {
      setRefreshingPoints(false);
    }
  }, [refreshingPoints]);

  // 每次打开头像菜单时自动刷新一次积分，避免显示上次登录的旧余额
  useEffect(() => {
    if (menuOpen) void refreshPoints();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuOpen]);

  const handleOpenSettings = (key: SettingsKey) => {
    setMenuOpen(false);
    onOpenSettings?.(key);
  };

  const displayName = userInfo?.user_nickname || "工作区账户";
  const displayAccount = userInfo?.account || "加载账户资料中";
  const displayUid =
    userInfo?.uid || (userInfo?.id ? String(userInfo.id) : "--");
  const displayPoints = pointsUnavailable
    ? "积分服务暂时不可用"
    : accountPoints !== null
      ? accountPoints.toLocaleString("zh-CN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : "--";

  if (!isLoggedIn) {
    return (
      <div
        ref={userAreaRef}
        className={cn(
          "rounded-2xl border border-(--color-sidebar-border) bg-(--color-surface-raised) px-3 py-3",
          collapsed && "border-transparent bg-transparent p-0",
        )}
      >
        {collapsed ? (
          <button
            type="button"
            title="登录 / 注册"
            onClick={() => navigate("/login")}
            className="mx-auto grid size-10 cursor-pointer place-items-center rounded-full border border-(--color-sidebar-border) bg-(--color-surface-raised) text-(--color-sidebar-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)"
          >
            <LogIn className="size-5" />
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-1 pt-0.5">
              <span className="grid size-8 flex-none place-items-center rounded-lg bg-(--color-sidebar-hover) text-(--color-sidebar-muted)">
                <UserRound className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-[11.5px] font-semibold text-(--color-sidebar-text)">
                  未登录
                </strong>
                <span className="mt-0.5 block truncate text-[9.5px] text-(--color-sidebar-muted)">
                  登录后同步账户与积分
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] bg-(--color-accent-strong) text-xs font-semibold text-(--color-accent-fg) transition-opacity hover:opacity-90"
            >
              <LogIn className="size-3.5" />
              登录 / 注册
            </button>
            {/* <div className="flex items-center justify-center gap-1">
              <button
                type="button"
                title="外观"
                onClick={toggleTheme}
                className="grid size-7 cursor-pointer place-items-center rounded-[7px] border-0 bg-transparent text-(--color-sidebar-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text)"
              >
                {theme === "dark" ? (
                  <Moon className="size-3.5" />
                ) : (
                  <Sun className="size-3.5" />
                )}
              </button>
              {wechatSlot}
            </div> */}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={userAreaRef} className="relative">
      {menuOpen && (
        <div
          className={cn(
            "fixed z-[90] w-[min(286px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-raised) p-1.5 text-(--color-sidebar-text) shadow-(--shadow-panel) animate-[sidebar-user-menu-enter_160ms_cubic-bezier(0.22,1,0.36,1)]",
            // 图标栏：菜单贴着栏右侧弹出，不压住栏本身；展开态保持原位置
            collapsed ? "bottom-3 left-[80px]" : "bottom-[68px] left-3",
          )}
          role="menu"
          aria-label="Account menu"
        >
          <div className="flex min-w-0 items-center gap-2.5 px-2 pb-2.25 pt-1.75">
            <span className="grid size-7.5 flex-none place-items-center overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] text-[11px] font-bold text-[color-mix(in_srgb,var(--color-accent)_68%,var(--color-sidebar-text))] [&>img]:object-cover">
              {userInfo?.avatar ? (
                <img
                  src={attachUrl(userInfo.avatar)}
                  alt=""
                  className="size-full object-cover"
                />
              ) : (
                <UserRound />
              )}
            </span>
            <div className="min-w-0 [&>strong]:block [&>strong]:truncate [&>strong]:text-xs [&>strong]:font-[650] [&>strong]:text-(--color-sidebar-text) [&>span]:mt-0.5 [&>span]:block [&>span]:truncate [&>span]:text-[10px] [&>span]:text-(--color-sidebar-muted)">
              <strong>{displayName}</strong>
              <span>{displayAccount}</span>
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              setMenuOpen(false);
              navigate("/personal");
            }}
          >
            <UserRound />
            <span>个人中心</span>
            <ChevronRight className="size-4 opacity-55" />
          </button>
          <div className={staticItemClass} role="menuitem">
            <Fingerprint />
            <span>UID</span>
            <em>{displayUid}</em>
          </div>
          <div className={staticItemClass} role="menuitem">
            <Coins />
            <span>剩余积分</span>
            <em title={displayPoints}>{displayPoints}</em>
            <button
              type="button"
              aria-label="刷新积分"
              title="刷新积分"
              disabled={refreshingPoints}
              onClick={() => void refreshPoints()}
              className="ml-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-(--color-sidebar-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) disabled:cursor-default disabled:opacity-60"
            >
              <RefreshCw
                className={cn("size-3.5", refreshingPoints && "animate-spin")}
              />
            </button>
          </div>

          <div className="mx-7.5 my-2.5 h-px bg-(--color-sidebar-border)" />

          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              setMenuOpen(false);
              void checkUpdateNow();
            }}
          >
            <RefreshCw />
            <span>检查更新</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => handleOpenSettings("system")}
          >
            <Settings />
            <span>系统配置</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => handleOpenSettings("help")}
          >
            <CircleHelp />
            <span>问题反馈</span>
          </button>

          <div className="mx-7.5 my-2.5 h-px bg-(--color-sidebar-border)" />

          <button
            type="button"
            role="menuitem"
            className={cn(
              menuItemClass,
              "text-[#ef6b73] hover:bg-red-500/10 hover:text-[#ff8b92]",
            )}
            onClick={handleLogout}
          >
            <LogOut />
            <span>退出登录</span>
          </button>
        </div>
      )}

      <div
        className={cn(
          "flex w-full items-center gap-1 transition-colors hover:bg-(--color-sidebar-hover)",
          collapsed ? "rounded-full px-1.5 py-1.5" : "rounded-lg px-2.5 py-1",
          menuOpen &&
            !collapsed &&
            "bg-[color-mix(in_srgb,var(--color-accent)_9%,transparent)]",
          collapsed &&
            "flex-col items-center gap-2 bg-transparent p-0 hover:bg-transparent max-[900px]:flex-row max-[900px]:justify-between max-[900px]:rounded-2xl max-[900px]:bg-(--color-surface-raised) max-[900px]:p-2.25",
        )}
      >
        <button
          type="button"
          title="账户菜单"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[7px] border-0 bg-transparent p-0.5 text-left text-inherit",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)",
            collapsed && "flex-none justify-center p-0 max-[900px]:flex-1 max-[900px]:justify-start",
          )}
        >
          <span
            className={cn(
              "grid size-10 flex-none place-items-center overflow-hidden rounded-full border border-(--color-sidebar-border) bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] text-[11px] font-bold text-[color-mix(in_srgb,var(--color-accent)_68%,var(--color-sidebar-text))] transition-shadow [&>img]:object-cover",
              menuOpen &&
                "shadow-[0_0_0_2px_var(--color-bg-sidebar),0_0_0_4px_color-mix(in_srgb,var(--color-accent)_55%,transparent)]",
            )}
          >
            {userInfo?.avatar ? (
              <img
                src={attachUrl(userInfo.avatar)}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              <UserRound className="size-4" />
            )}
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-(--color-sidebar-text)">
              {displayName}
            </span>
          )}
        </button>

        <div
          className={cn(
            "flex flex-none items-center gap-1",
            // 图标栏：通知 / 微信竖排在头像上方，功能不因收起而消失
            collapsed &&
              "order-first flex-col gap-2 max-[900px]:order-none max-[900px]:flex-row",
          )}
        >
          {notificationsSlot}
          {wechatSlot}
        </div>
      </div>
    </div>
  );
}
