import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { animate, stagger } from "animejs";
import {
  AudioWaveform,
  Bell,
  BellRing,
  Blocks,
  CalendarClock,
  Check,
  ChevronRight,
  Clapperboard,
  CircleHelp,
  CircleUser,
  ClipboardPaste,
  Coins,
  Compass,
  Copy,
  Database,
  Download,
  FilePlus2,
  House,
  Image,
  ImagePlus,
  Info,
  LogIn,
  LogOut,
  Maximize,
  Menu,
  MessageCircle,
  MessagesSquare,
  Minus,
  MonitorCog,
  Moon,
  NotebookTabs,
  PanelLeft,
  QrCode,
  Redo2,
  RefreshCw,
  Scissors,
  Settings,
  Sparkles,
  Square,
  Sun,
  Terminal,
  TextSelect,
  Undo2,
  UserRound,
  Users,
  UsersRound,
  WalletCards,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import SettingsDialog from "@/components/settings";
import CameraSessionPanel from "@/components/CameraSessionPanel";
import NotificationFallback from "@/components/NotificationFallback";
import ScheduledTaskPump from "@/components/ScheduledTaskPump";
import { ProactivePollPump } from "@/components/ProactivePollPump";
import WechatMessageRouter from "@/components/WechatMessageRouter";
import type { SettingsKey } from "@/components/settings/data";
import { message } from "@/components/ui/message";
import { LoginRequiredState } from "@/components/ui/empty-state";
import { checkUpdateNow } from "@/components/update";
import { useTheme } from "@/contexts/ThemeContext";
import type { ClientMenuItem } from "@/services/api/client-menu";
import { syncInstalledSkillsToLocal } from "@/services/api/client-characters";
import { loadCustomToolRegistry } from "@/services/custom-tool-registry";
import {
  normalizeSkillUserUid,
  setActiveSkillUserUid,
} from "@/services/local-skill-identity";
import { unbindWechatBot } from "@/services/api/client-user";
import { getRequestConfig, getToken } from "@/utils/request";
import {
  clearUserScopedState,
  selectIsLoggedIn,
  useAuthStore,
} from "@/stores/authStore";
import { useMenuStore } from "@/stores/menuStore";
import { useSystemConfigStore } from "@/stores/systemConfigStore";
import {
  selectUnreadCount,
  useNotificationStore,
} from "@/stores/notificationStore";
import type {
  WechatBindStatus,
  WechatGatewayApi,
  WechatGatewayStatus,
} from "@/types/wechat-gateway";
import type {
  EditAction,
  ViewAction,
  WindowControl,
} from "@/types/window-actions";
import { shouldReduceMotion } from "@/utils/motion";
import { cn } from "@/lib/utils";
import { Header } from "./header";
import { Sidebar } from "./menu";
import { ScrollArea } from "./scroll-area";
import type { MenuContext, MenuNode, NavItem, TopMenu } from "./types";

export type { MenuContext, MenuNode, NavItem, TopMenu } from "./types";
export { ScrollArea } from "./scroll-area";


const ICONS: Record<string, LucideIcon> = {
  AudioWaveform,
  House,
  Home: House,
  MessageCircle,
  MessagesSquare,
  UserRound,
  User: UserRound,
  CircleUser,
  Users,
  UsersRound,
  Image,
  Picture: Image,
  ImagePlus,
  Clapperboard,
  Settings,
  Setting: Settings,
  NotebookTabs,
  Bell,
  BellRing,
  Notification: Bell,
  Coins,
  WalletCards,
  MoneyCollect: WalletCards,
  Sparkles,
  Compass,
  CalendarClock,
  Blocks,
};

const DEFAULT_NAV_ITEMS: NavItem[] = [
  {
    key: "home",
    label: "对话工作台",
    path: "/",
    icon: House,
    section: "workspace",
    shortcut: "Ctrl+1",
  },
  {
    key: "dialogue",
    label: "会话中心",
    path: "/dialogue",
    icon: MessagesSquare,
    section: "workspace",
    shortcut: "Ctrl+2",
  },
  {
    key: "scheduled-tasks",
    label: "定时任务",
    path: "/scheduled-tasks",
    icon: CalendarClock,
    section: "workspace",
    shortcut: "Ctrl+3",
  },
  // {
  //   key: "groups",
  //   label: "群聊空间",
  //   path: "/groups",
  //   icon: UsersRound,
  //   section: "workspace",
  //   shortcut: "Ctrl+3",
  // },
  {
    key: "characters",
    label: "角色广场",
    path: "/characters/agents",
    icon: Compass,
    section: "create",
  },
  {
    key: "extensions",
    label: "扩展中心",
    path: "/extensions",
    icon: Blocks,
    section: "create",
  },
  {
    key: "scenes",
    label: "我的创作",
    path: "/scenes",
    icon: Sparkles,
    section: "create",
  },
  // 图片与视频生成合并为同一入口，进入后通过页面左上角菜单切换模式
  {
    key: "image",
    label: "图片/视频生成",
    path: "/imageGeneration",
    icon: ImagePlus,
    section: "create",
  },
  {
    key: "voice-profiles",
    label: "我的音色",
    path: "/voice-profiles",
    icon: AudioWaveform,
    section: "account",
  },
  {
    key: "recharge",
    label: "积分充值",
    path: "/recharge",
    icon: Coins,
    section: "account",
  },
  {
    key: "personal",
    label: "个人中心",
    path: "/personal",
    icon: UserRound,
    section: "account",
  },
];

/* ================================================================== *
 * 3. 工具函数
/* ================================================================== *
 * 9. 页面骨架
 * ================================================================== */

function sectionForPath(path: string): NavItem["section"] {
  const pathname = path.split("?")[0];
  if (
    pathname === "/personal" ||
    pathname === "/voice-profiles" ||
    pathname === "/recharge" ||
    pathname === "/notifications" ||
    pathname === "/login"
  ) {
    return "account";
  }
  if (
    pathname.startsWith("/chat/characters") ||
    pathname.startsWith("/extensions") ||
    pathname === "/scenes" ||
    pathname === "/imageGeneration" ||
    pathname === "/videoGeneration"
  ) {
    return "create";
  }
  return "workspace";
}

/** 二级页面在移动端顶栏显示的板块标题 */
function mobileSectionTitle(path: string): string {
  if (path.startsWith("/characters")) return "角色广场";
  if (path.startsWith("/extensions")) return "扩展中心";
  if (path.startsWith("/groups")) return "群聊空间";
  if (path.startsWith("/notifications")) return "消息通知";
  if (path.startsWith("/voice-profiles")) return "我的音色";
  if (path.startsWith("/chat")) return "对话";
  if (path.startsWith("/scenes")) return "我的创作";
  if (path.startsWith("/imageGeneration")) return "图片/视频生成";
  return "0i0";
}

function toNavItems(items: ClientMenuItem[]): NavItem[] {
  const leaves: ClientMenuItem[] = [];
  const visit = (list: ClientMenuItem[]) => {
    for (const item of list) {
      if (item.children?.length) visit(item.children);
      else if (item.path) leaves.push(item);
    }
  };
  visit(items);

  return leaves.map((item, index) => {
    const iconName = item.icon?.toLowerCase();
    const iconKey = iconName
      ? Object.keys(ICONS).find((key) => key.toLowerCase() === iconName)
      : undefined;
    // 旧版远程菜单仍可能给出独立的视频生成路由，统一收敛到生成页的视频模式
    const path =
      item.path === "/videoGeneration" || item.path === "/videoGeneration/"
        ? "/imageGeneration?mode=video"
        : item.path;
    return {
      key: `${item.id || "menu"}:${item.path}`,
      label: item.label,
      path,
      icon: iconKey ? ICONS[iconKey] : House,
      shortcut: index < 9 ? `Ctrl+${index + 1}` : undefined,
      section: sectionForPath(path),
    };
  });
}

export async function runViewAction(action: ViewAction): Promise<void> {
  if (!window.windowActions) return;
  await window.windowActions.view(action);
}

export async function runEditAction(action: EditAction): Promise<void> {
  if (!window.windowActions) return;
  await window.windowActions.edit(action);
}

export async function runWindowControl(action: WindowControl): Promise<void> {
  if (!window.windowActions) return;
  await window.windowActions.control(action);
}

/* ================================================================== *
 * 4. 顶部菜单栏
 * ================================================================== */

export function buildMenuTree(ctx: MenuContext): TopMenu[] {
  const isElectron = Boolean(window.windowActions);

  return [
    {
      id: "file",
      label: "文件",
      mnemonic: "f",
      items: [
        {
          id: "file.new-chat",
          label: "新建对话",
          icon: FilePlus2,
          shortcut: "Ctrl+N",
          onSelect: () => ctx.navigate("/"),
        },
        {
          id: "file.settings",
          label: "设置",
          icon: Settings,
          shortcut: "Ctrl+,",
          onSelect: () => ctx.openSettings(),
        },
        ...(ctx.isLoggedIn
          ? [
              {
                id: "file.logout",
                label: "退出登录",
                icon: LogOut,
                separatorBefore: true,
                onSelect: ctx.logout,
              },
            ]
          : [
              {
                id: "file.login",
                label: "登录",
                icon: LogIn,
                separatorBefore: true,
                onSelect: () => ctx.navigate("/login"),
              },
            ]),
        {
          id: "file.close",
          label: "关闭到托盘",
          icon: X,
          shortcut: "Alt+F4",
          nativeShortcut: true,
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runWindowControl("close"),
        },
      ],
    },
    {
      id: "edit",
      label: "编辑",
      mnemonic: "e",
      items: [
        {
          id: "edit.undo",
          label: "撤销",
          icon: Undo2,
          shortcut: "Ctrl+Z",
          disabled: !isElectron,
          onSelect: () => void runEditAction("undo"),
        },
        {
          id: "edit.redo",
          label: "重做",
          icon: Redo2,
          shortcut: "Ctrl+Y",
          disabled: !isElectron,
          onSelect: () => void runEditAction("redo"),
        },
        {
          id: "edit.cut",
          label: "剪切",
          icon: Scissors,
          shortcut: "Ctrl+X",
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runEditAction("cut"),
        },
        {
          id: "edit.copy",
          label: "复制",
          icon: Copy,
          shortcut: "Ctrl+C",
          disabled: !isElectron,
          onSelect: () => void runEditAction("copy"),
        },
        {
          id: "edit.paste",
          label: "粘贴",
          icon: ClipboardPaste,
          shortcut: "Ctrl+V",
          disabled: !isElectron,
          onSelect: () => void runEditAction("paste"),
        },
        {
          id: "edit.select-all",
          label: "全选",
          icon: TextSelect,
          shortcut: "Ctrl+A",
          disabled: !isElectron,
          onSelect: () => void runEditAction("selectAll"),
        },
      ],
    },
    {
      id: "view",
      label: "视图",
      mnemonic: "v",
      items: [
        {
          id: "view.sidebar",
          label: "显示侧边栏",
          icon: PanelLeft,
          shortcut: "Ctrl+B",
          checked: !ctx.sidebarCollapsed,
          onSelect: ctx.toggleSidebar,
        },
        {
          id: "view.program-menu",
          label: "显示程序菜单",
          icon: Menu,
          shortcut: "Ctrl+Shift+B",
          checked: !ctx.navHidden,
          onSelect: ctx.toggleNavHidden,
        },
        {
          id: "view.appearance",
          label: "外观",
          icon:
            ctx.themeMode === "system"
              ? MonitorCog
              : ctx.theme === "light"
                ? Sun
                : Moon,
          separatorBefore: true,
          children: [
            {
              id: "view.appearance.light",
              label: "明亮",
              icon: Sun,
              checked: ctx.themeMode === "light",
              onSelect: () => ctx.applyTheme("light"),
            },
            {
              id: "view.appearance.dark",
              label: "黑暗",
              icon: Moon,
              checked: ctx.themeMode === "dark",
              onSelect: () => ctx.applyTheme("dark"),
            },
            {
              id: "view.appearance.system",
              label: "跟随主题",
              icon: MonitorCog,
              checked: ctx.themeMode === "system",
              onSelect: () => ctx.applyTheme("system"),
            },
          ],
        },
        {
          id: "view.zoom-in",
          label: "放大",
          icon: ZoomIn,
          shortcut: "Ctrl+=",
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runViewAction("zoomIn"),
        },
        {
          id: "view.zoom-out",
          label: "缩小",
          icon: ZoomOut,
          shortcut: "Ctrl+-",
          disabled: !isElectron,
          onSelect: () => void runViewAction("zoomOut"),
        },
        {
          id: "view.zoom-reset",
          label: "实际大小",
          shortcut: "Ctrl+0",
          disabled: !isElectron,
          onSelect: () => void runViewAction("zoomReset"),
        },
        {
          id: "view.fullscreen",
          label: "全屏",
          icon: Maximize,
          shortcut: "F11",
          nativeShortcut: true,
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runViewAction("toggleFullScreen"),
        },
        {
          id: "view.reload",
          label: "重新加载",
          icon: RefreshCw,
          shortcut: "Ctrl+R",
          nativeShortcut: true,
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runViewAction("reload"),
        },
        {
          id: "view.devtools",
          label: "开发者工具",
          icon: Terminal,
          shortcut: "F12",
          nativeShortcut: true,
          disabled: !isElectron,
          onSelect: () => void runViewAction("toggleDevTools"),
        },
      ],
    },
    {
      id: "tools",
      label: "工具",
      mnemonic: "t",
      items: [
        {
          id: "tools.data",
          label: "数据管理",
          icon: Database,
          onSelect: () => ctx.openSettings("data"),
        },
        {
          id: "tools.settings",
          label: "系统设置",
          icon: Settings,
          shortcut: "Ctrl+,",
          separatorBefore: true,
          onSelect: () => ctx.openSettings(),
        },
        {
          id: "tools.account",
          label: "账户管理",
          icon: UserRound,
          onSelect: () => ctx.openSettings("account"),
        },
      ],
    },
    {
      id: "window",
      label: "窗口",
      mnemonic: "w",
      items: [
        {
          id: "window.restore",
          label: "还原",
          icon: Copy,
          disabled: !isElectron || !ctx.windowMaximized,
          onSelect: () => void runWindowControl("restore"),
        },
        {
          id: "window.minimize",
          label: "最小化",
          icon: Minus,
          disabled: !isElectron,
          onSelect: () => void runWindowControl("minimize"),
        },
        {
          id: "window.maximize",
          label: "最大化",
          icon: Square,
          disabled: !isElectron || ctx.windowMaximized,
          onSelect: () => void runWindowControl("maximize"),
        },
        {
          id: "window.close",
          label: "关闭窗口",
          icon: X,
          shortcut: "Alt+F4",
          nativeShortcut: true,
          separatorBefore: true,
          disabled: !isElectron,
          onSelect: () => void runWindowControl("close"),
        },
      ],
    },
    {
      id: "help",
      label: "帮助",
      mnemonic: "h",
      items: [
        {
          id: "help.feedback",
          label: "帮助与反馈",
          icon: CircleHelp,
          shortcut: "F1",
          onSelect: () => ctx.openSettings("help"),
        },
        {
          id: "help.update",
          label: "检查更新",
          icon: Download,
          shortcut: "Ctrl+Shift+U",
          onSelect: () => void checkUpdateNow(),
        },
        {
          id: "help.about",
          label: "关于",
          icon: Info,
          separatorBefore: true,
          onSelect: () => ctx.openSettings("help"),
        },
      ],
    },
  ];
}

/* ================================================================== *
 * 5. 消息通知
 * ================================================================== */

/** 弹窗展开方向：菜单栏向下弹出，侧边栏向右弹出（侧边栏在左，不能被内容区盖住） */
type PopoverPlacement = "down" | "side";

/** 通知 / 微信 Botclaw 弹窗在菜单栏与侧边栏两种场景下共用的参数 */
interface SidebarPopoverProps {
  /** 图标栏模式：触发按钮放大为圆形，功能保持可用 */
  collapsed?: boolean;
  placement?: PopoverPlacement;
}

/** 触发按钮：菜单栏保持次级按钮观感，侧边栏与主菜单同为圆形图标按钮 */
function popoverTriggerClass(
  placement: PopoverPlacement,
  collapsed = false,
): string {
  return cn(
    "relative flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent transition-colors",
    placement === "side"
      ? cn(
          "rounded-full text-(--color-sidebar-muted) hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)",
          collapsed ? "size-10 [&>svg]:size-5" : "size-8 [&>svg]:size-4",
        )
      : "size-7 rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)",
  );
}

/** 弹窗面板定位：向下（菜单栏）或向右（侧边栏） */
function popoverPanelClass(placement: PopoverPlacement, width: string): string {
  return cn(
    "absolute z-[80] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-surface-raised) shadow-(--shadow-panel)",
    width,
    placement === "side"
      ? "bottom-0 left-[calc(100%+16px)]"
      : "right-0 top-full mt-1.5",
  );
}

function NotificationsPopover({
  collapsed = false,
  placement = "down",
}: SidebarPopoverProps = {}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const items = useNotificationStore((state) => state.notifications);
  const rawUnread = useNotificationStore(selectUnreadCount);
  // 未登录不显示未读角标（本地可能残留上个账号的持久化通知）
  const unread = isLoggedIn ? rawUnread : 0;
  const fetchNotifications = useNotificationStore(
    (state) => state.fetchNotifications,
  );
  const fetchUnreadCount = useNotificationStore(
    (state) => state.fetchUnreadCount,
  );
  const markRead = useNotificationStore((state) => state.markRead);
  const markAllRead = useNotificationStore((state) => state.markAllRead);
  const ref = useRef<HTMLDivElement>(null);

  // 角标不能只在打开弹窗时刷新：实时通知到达后同步未读数与列表。
  // 未登录不拉取，避免游客 401。
  useEffect(() => {
    if (!isLoggedIn) return;
    void fetchUnreadCount();
    const onRealtime = (event: Event) => {
      const detail = (event as CustomEvent<{ event?: string }>).detail;
      if (detail?.event?.startsWith('notification.')) {
        // RealtimeProvider 已刷新完整通知列表；这里只同步轻量未读数。
        void fetchUnreadCount();
      }
    };
    window.addEventListener("app-realtime-event", onRealtime);
    return () => window.removeEventListener("app-realtime-event", onRealtime);
  }, [fetchUnreadCount, isLoggedIn]);

  // 侧边栏折叠时收起弹窗
  useEffect(() => {
    if (collapsed) setOpen(false);
  }, [collapsed]);

  useEffect(() => {
    if (!open) return;
    if (isLoggedIn) void fetchNotifications();
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [fetchNotifications, isLoggedIn, open]);

  const typeIcon = (type?: string) => {
    switch (type) {
      case "dialogue":
      case "agent":
        return <MessageCircle className="size-3.5" />;
      case "recharge":
        return <Coins className="size-3.5" />;
      default:
        return <BellRing className="size-3.5" />;
    }
  };

  return (
    <div
      ref={ref}
      className="relative"
    >
      {/* 触发按钮：图标栏下同样保留，竖排在头像上方 */}
      <button
        type="button"
        title="消息通知"
        onClick={() => setOpen((v) => !v)}
        className={popoverTriggerClass(placement, collapsed)}
      >
        {unread > 0 ? (
          <BellRing className="size-3.5" />
        ) : (
          <Bell className="size-3.5" />
        )}
        {unread > 0 && (
          <span
            className={cn(
              "absolute flex min-w-[13px] items-center justify-center rounded-full bg-(--color-accent) px-1 text-[9px] font-bold leading-[13px] text-white",
              collapsed ? "right-0 top-0" : "-right-0.5 -top-0.5",
            )}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {/* 面板 */}
      {open && (
        <div
          className={popoverPanelClass(placement, "w-[260px]")}
          role="dialog"
        >
          {/* ───── 头部 ───── */}
          <div className="flex items-baseline justify-between border-b border-(--color-border) px-4 py-3 shadow-[0_1px_3px_rgba(0,0,0,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
            <div className="flex items-baseline gap-2">
              <h3 className="text-[13px] font-semibold text-(--color-text-primary)">
                消息通知
              </h3>
              {unread > 0 && (
                <span className="text-[11px] text-(--color-text-secondary)">
                  {unread} 条未读
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unread === 0}
              className="text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-40"
            >
              全部已读
            </button>
          </div>

          {/* ───── 列表 ───── */}
          <ul className="max-h-[380px] overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-4 py-12 text-center text-[12px] text-(--color-text-secondary)">
                暂无通知
              </li>
            ) : (
              items.map((item) => (
                <li key={item.id} className="relative">
                  {/* 未读竖线 */}
                  {!item.read && (
                    <span className="absolute left-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-r-full bg-(--color-accent)" />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      markRead(item.id);
                      if (item.route) {
                        navigate(
                          item.conversationId
                            ? `${item.route}?uuid=${encodeURIComponent(item.conversationId)}`
                            : item.route,
                        );
                        setOpen(false);
                      }
                    }}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors",
                      "hover:bg-(--color-sidebar-hover)/60",
                      !item.read && "bg-(--color-accent)/[0.03]",
                    )}
                  >
                    {/* 图标：细线样式，不抢眼 */}
                    <span
                      className={cn(
                        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md",
                        item.read
                          ? "text-(--color-text-secondary)/60"
                          : "text-(--color-accent)",
                      )}
                    >
                      {typeIcon(item.type)}
                    </span>

                    {/* 内容 */}
                    <span className="min-w-0 flex-1">
                      {/* 标题行 + 时间 */}
                      <span className="flex items-baseline justify-between gap-3">
                        <span
                          className={cn(
                            "min-w-0 truncate text-[12.5px]",
                            item.read
                              ? "text-(--color-text-secondary)"
                              : "font-medium text-(--color-text-primary)",
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10.5px] tabular-nums text-(--color-text-secondary)/60">
                          {new Date(item.time).toLocaleString("zh-CN")}
                        </span>
                      </span>

                      {/* 描述 */}
                      <span className="mt-0.5 block truncate text-[11.5px] leading-relaxed text-(--color-text-secondary)">
                        {item.desc}
                      </span>
                    </span>
                  </button>

                  {/* 分隔线（最后一条不加） */}
                  {item !== items[items.length - 1] && (
                    <div className="ml-13 mr-4 h-px bg-(--color-border)/50" />
                  )}
                </li>
              ))
            )}
          </ul>

          {/* ───── 底部 ───── */}
          <div className="border-t border-(--color-border) px-4 py-2.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/notifications");
              }}
              className="ml-auto flex items-center gap-1 text-[11.5px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              查看全部通知
              <ChevronRight className="size-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================== *
 * 6. 微信 Botclaw
 * ================================================================== */

/** 扫码绑定阶段（idle：初始 / 已完成） */
type WechatBindPhase =
  | "idle"
  | "loading"
  | "pending"
  | "scanned"
  | "expired"
  | "error";

/** 扫码结果轮询间隔（ms） */
const BIND_POLL_INTERVAL = 2000;

function WechatBotPopover({
  collapsed = false,
  placement = "down",
}: SidebarPopoverProps = {}) {
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<WechatGatewayStatus | null>(null);
  const [phase, setPhase] = useState<WechatBindPhase>("idle");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [unbinding, setUnbinding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<number | null>(null);

  const bound = status?.bound ?? false;

  const stopPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  /** 发起绑定：向网关取 iLink 二维码，进入等待扫码状态。未登录不取二维码。 */
  const startBind = useCallback(async () => {
    if (!useAuthStore.getState().user) return;
    const gateway = window.wechatGateway;
    if (!gateway) {
      message.warning("当前环境未接入微信网关，请在桌面端使用");
      return;
    }
    setPhase("loading");
    setErrorText(null);
    setQrDataUrl(null);
    try {
      const res = await gateway.startBind();
      if (!res.success || !res.qrDataUrl) {
        setPhase("error");
        setErrorText(res.error || "二维码获取失败，请重试");
        return;
      }
      setQrDataUrl(res.qrDataUrl);
      setPhase("pending");
    } catch (err) {
      setPhase("error");
      setErrorText(
        err instanceof Error ? err.message : "二维码获取失败，请重试",
      );
    }
  }, []);

  /** 扫码确认：把网关凭据关联到平台账号，并开启消息长轮询 */
  const finishBind = useCallback(async (gateway: WechatGatewayApi) => {
    const credentials = await gateway.getBindCredentials();
    if (!credentials?.connected) {
      setPhase("error");
      setErrorText("未获取到绑定凭据，请重新扫码");
      return;
    }

    let serverManaged = false
    try {
      // 平台关联由主进程代理：bot_token 不出主进程，渲染层只给基址与登录 token
      const bindResult = await gateway.bindPlatformAccount({
        apiBase: getRequestConfig().baseURL,
        authToken: getToken() ?? "",
      });
      if (!bindResult.success) {
        throw new Error(bindResult.error || "平台账号关联失败");
      }
      serverManaged = bindResult.data?.gateway_mode === "server"
      await useAuthStore.getState().fetchUserInfo();
    } catch {
      message.warning("微信已绑定本机，但未关联到平台账号，请登录后重试");
    }

    try {
      if (serverManaged) {
        await gateway.setServerManaged(true);
      } else {
        await gateway.startPolling();
      }
    } catch {
      /* 长轮询启动失败不影响绑定结果 */
    }

    // 先切到已绑定态，再以网关真实状态兜底刷新
    setStatus({
      bound: true,
      nickname: credentials.nickname,
      avatar: credentials.avatar,
      polling: !serverManaged,
      serverManaged,
      error: null,
    });
    void gateway
      .getStatus()
      .then(setStatus)
      .catch(() => {});
    setPhase("idle");
    message.success("微信 Botclaw 绑定成功");
  }, []);

  // 点击弹窗外 / Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // 打开弹窗：同步网关状态；未绑定时自动获取二维码。
  // 未登录只显示统一登录引导，不读网关状态、不取二维码。
  useEffect(() => {
    if (!open || !isLoggedIn) return;
    const gateway = window.wechatGateway;
    if (!gateway) return;

    let cancelled = false;
    void (async () => {
      let current: WechatGatewayStatus | null = null;
      try {
        current = await gateway.getStatus();
      } catch {
        /* 状态读取失败按未绑定处理 */
      }
      if (cancelled) return;
      setStatus(current);
      if (!current?.bound && phase === "idle") void startBind();
    })();

    return () => {
      cancelled = true;
      // 关闭弹窗只停止界面展示，扫码轮询继续在后台完成绑定。
    };
  }, [open, startBind, phase, isLoggedIn]);

  // 等待扫码期间持续轮询；即使弹窗关闭也继续，避免扫码结果丢失。
  useEffect(() => {
    const gateway = window.wechatGateway;
    if (!gateway || !isLoggedIn) return;
    if (phase !== "pending" && phase !== "scanned") return;

    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      let next: WechatBindStatus = "pending";
      try {
        next = await gateway.pollBindStatus();
      } catch {
        /* 单次轮询失败不中断 */
      }
      if (stopped) return;

      if (next === "confirmed") {
        await finishBind(gateway);
        return;
      }
      if (next === "expired") {
        setQrDataUrl(null);
        setPhase("expired");
        setErrorText("二维码已过期，请重新获取");
        return;
      }
      if (next === "error") {
        setQrDataUrl(null);
        setPhase("error");
        setErrorText("绑定失败，请重试");
        return;
      }
      setPhase(next === "scanned" ? "scanned" : "pending");
      pollTimerRef.current = window.setTimeout(tick, BIND_POLL_INTERVAL);
    };

    pollTimerRef.current = window.setTimeout(tick, BIND_POLL_INTERVAL);
    return () => {
      stopped = true;
      stopPollTimer();
    };
  }, [phase, finishBind, stopPollTimer, isLoggedIn]);

  // 主进程状态变更时同步绑定态（包括后台完成扫码确认）。
  useEffect(() => {
    const gateway = window.wechatGateway;
    if (!gateway) return;
    return gateway.onStatusChange((next) => {
      setStatus(next);
      if (next.bound) {
        setQrDataUrl(null);
        setErrorText(null);
        setPhase("idle");
      }
    });
  }, []);

  // 侧边栏折叠时收起弹窗
  useEffect(() => {
    if (collapsed) setOpen(false);
  }, [collapsed]);

  /** 解绑：先断本机网关，再解除平台账号关联 */
  const handleUnbind = async () => {
    if (unbinding) return;
    setUnbinding(true);
    try {
      const gateway = window.wechatGateway;
      if (gateway) {
        await gateway.stopPolling().catch(() => {});
        await gateway.unbind().catch(() => {});
      }
      await unbindWechatBot();
      setStatus(null);
      setQrDataUrl(null);
      setPhase("idle");
      await useAuthStore.getState().fetchUserInfo();
      message.success("微信 Botclaw 已解绑");
    } catch {
      message.error("解绑失败，请稍后重试");
    } finally {
      setUnbinding(false);
    }
  };

  /** 保存二维码：把页面实时生成的 SVG 导出为可扫描图片 */
  const saveQr = () => {
    if (!qrDataUrl) return;
    const svg = document.getElementById(
      "wechat-bot-qr-svg",
    ) as SVGSVGElement | null;
    if (!svg) return;
    const source = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "wechat-botclaw-qr.svg";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div
      ref={ref}
      className="relative"
    >
      <button
        type="button"
        title="微信 Botclaw"
        onClick={() => setOpen((v) => !v)}
        className={popoverTriggerClass(placement, collapsed)}
      >
        <QrCode className="size-3.5" />
        {bound && isLoggedIn && (
          <span className="absolute bottom-0.5 right-0.5 size-1.5 rounded-full bg-(--color-accent)" />
        )}
      </button>

      {open && (
        <div
          className={popoverPanelClass(placement, "w-[280px]")}
          role="dialog"
        >
          <div className="flex items-center justify-between border-b border-(--color-border) px-4 py-2.5">
            <div>
              <h3 className="text-[13px] font-semibold text-(--color-text-primary)">
                微信 Botclaw
              </h3>
              <p className="mt-0.5 text-[10.5px] text-(--color-text-secondary)">
                {!isLoggedIn
                  ? "登录后扫码绑定，在微信里直接对话"
                  : bound
                    ? "已绑定，在微信里直接对话"
                    : "扫码绑定，在微信里直接对话"}
              </p>
            </div>
            {bound && isLoggedIn && (
              <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-(--color-accent)">
                <Check className="size-3" />
                已绑定
              </span>
            )}
          </div>

          {!isLoggedIn ? (
            <LoginRequiredState compact />
          ) : !window.wechatGateway ? (
            <p className="px-4 py-6 text-center text-[11px] leading-relaxed text-(--color-text-secondary)">
              当前环境未接入微信网关（桌面端由 preload 暴露），
              <br />
              暂时无法完成扫码绑定。
            </p>
          ) : bound ? (
            <div className="flex flex-col items-center gap-3 px-4 py-4">
              <span className="grid size-12 place-items-center overflow-hidden rounded-xl bg-(--color-surface-muted) text-(--color-text-secondary) [&>img]:size-full [&>img]:object-cover">
                {status?.avatar ? (
                  <img src={status.avatar} alt="" />
                ) : (
                  <UserRound className="size-5" />
                )}
              </span>
              <div className="text-center">
                <strong className="block text-[12.5px] font-medium text-(--color-text-primary)">
                  {status?.nickname || "微信用户"}
                </strong>
                <span className="mt-1 block text-[10.5px] text-(--color-text-secondary)">
                  {status?.serverManaged
                    ? "服务端监听中，关闭客户端也能对话"
                    : status?.polling
                    ? "消息监听中，可直接在微信里对话"
                    : "已绑定，消息监听未开启"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleUnbind()}
                disabled={unbinding}
                className="flex h-8 w-full items-center justify-center rounded-lg border border-(--color-border) text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-red-500/40 hover:text-[#ef6b73] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {unbinding ? "解绑中…" : "解绑微信"}
              </button>
            </div>
          ) : phase === "loading" ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-[11px] text-(--color-text-secondary)">
              <RefreshCw className="size-5 animate-spin" />
              正在获取二维码…
            </div>
          ) : qrDataUrl ? (
            <div className="flex flex-col items-center gap-3 px-4 py-4">
              <div className="relative overflow-hidden rounded-xl border border-(--color-border) bg-white p-2">
                <QRCodeSVG
                  id="wechat-bot-qr-svg"
                  value={qrDataUrl}
                  size={180}
                  level="M"
                  marginSize={1}
                  title="微信 Botclaw 二维码"
                  className="block"
                />
              </div>

              <p className="text-center text-[11px] leading-relaxed text-(--color-text-secondary)">
                {phase === "scanned" ? (
                  <>
                    已扫码，请在微信中确认
                    <br />
                    确认后即可在微信里继续对话
                  </>
                ) : (
                  <>
                    打开微信，扫一扫
                    <br />
                    绑定后可在微信里继续对话
                  </>
                )}
              </p>

              <div className="flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={() => void startBind()}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-(--color-border) text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
                >
                  <RefreshCw className="size-3.5" />
                  刷新二维码
                </button>
                <button
                  type="button"
                  onClick={saveQr}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--color-border) text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
                  title="保存二维码"
                >
                  <Download className="size-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 px-4 py-6">
              {errorText && (
                <p className="text-center text-[11px] leading-relaxed text-[#ef6b73]">
                  {errorText}
                </p>
              )}
              <button
                type="button"
                onClick={() => void startBind()}
                className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-(--color-border) px-4 text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
              >
                <QrCode className="size-3.5" />
                获取二维码
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ================================================================== *
 * 9. 页面骨架
 * ================================================================== */

interface AppPageShellProps {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  header?: boolean;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  className?: string;
  contentClassName?: string;
}

export function AppPageShell({
  title,
  description,
  icon: Icon,
  header = false,
  eyebrow = "Workspace",
  actions,
  children,
  scroll = true,
  className = "",
  contentClassName = "",
}: AppPageShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>("[data-reveal]"),
    );
    if (!targets.length) return;
    animate(targets, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 420,
      delay: stagger(55, { start: 40 }),
      ease: "out(3)",
    });
  }, [title]);

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col bg-(--color-bg-secondary) text-(--color-text-primary)",
        className,
      )}
    >
      {header && (
        <header
          className="
            relative z-10 flex min-h-[60px] flex-none items-center justify-between gap-6
            border-b border-(--color-border)/60
            bg-(--color-bg-secondary)
            px-[clamp(20px,3vw,40px)] py-3
            max-[900px]:min-h-[56px] max-[900px]:px-4 max-[900px]:py-2.5
          "
          data-reveal
        >
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <span
                className="
                  grid size-8 flex-none place-items-center rounded-lg
                  text-(--color-text-secondary) [&>svg]:size-[18px] max-[640px]:hidden
                "
                aria-hidden
              >
                <Icon />
              </span>
            )}
            <div className="min-w-0">
              <p className="sr-only">
                {eyebrow}
              </p>
              <h1 className="m-0 text-xl font-semibold leading-[1.3] tracking-[-0.01em] text-(--color-text-primary) max-[640px]:text-base">
                {title}
              </h1>
              {description && (
                <p className="mt-1 overflow-hidden text-xs text-ellipsis whitespace-nowrap text-(--color-text-secondary) max-[900px]:hidden">
                  {description}
                </p>
              )}
            </div>
          </div>
          {actions && (
            <div className="flex flex-none items-center gap-2 max-[640px]:[&>a]:px-[9px] max-[640px]:[&>button]:px-[9px]">
              {actions}
            </div>
          )}
        </header>
      )}
      <div
        className={cn(
          "flex-1",
          scroll ? "overflow-y-auto" : "flex flex-col overflow-hidden",
          contentClassName,
        )}
        data-scroll={scroll ? "true" : "false"}
        data-reveal
      >
        {children}
      </div>
    </div>
  );
}


/* ================================================================== *
 * 12. 页面过渡
 * ================================================================== */

export function PageTransition({ children }: { children: ReactNode }) {
  const location = useLocation();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || shouldReduceMotion()) return;
    animate(root, {
      opacity: [0.72, 1],
      translateY: [8, 0],
      duration: 320,
      ease: "out(3)",
    });
    // 只跟随路径变化：切换会话只改 ?uuid=，不应该让整个对话页重新做一次入场过渡。
  }, [location.pathname]);

  return (
    <div ref={rootRef} className="h-full">
      {children}
    </div>
  );
}

/* ================================================================== *
 * 13. 主布局
 * ================================================================== */

/** 窄视口断点：与 CSS 里的 max-[900px] 保持一致，导航在此宽度以下转为抽屉 */
const NARROW_BREAKPOINT = 900;

function useNarrowViewport() {
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      window.innerWidth <= NARROW_BREAKPOINT,
  );

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${NARROW_BREAKPOINT}px)`);
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return narrow;
}

interface MainLayoutProps {
  children: ReactNode;
  hideSidebar?: boolean;
}

export function MainLayout({ children, hideSidebar = false }: MainLayoutProps) {
  // 主菜单默认极窄图标栏，底部按钮可展开回完整菜单
  const [collapsed, setCollapsed] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // 窗口最大化 / 全屏时外壳要收掉圆角和描边，否则四角会透出桌面
  const [windowMaximized, setWindowMaximized] = useState(false);
  const isNarrow = useNarrowViewport();
  const navigate = useNavigate();
  const location = useLocation();
  const { mode: themeMode, theme, setMode: setThemeMode } = useTheme();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const notificationUnread = useNotificationStore(selectUnreadCount);
  const skillUserUid = useAuthStore((state) =>
    normalizeSkillUserUid(state.userInfo?.uid),
  );
  const loadConfig = useSystemConfigStore((state) => state.loadConfig);
  const menus = useMenuStore((state) => state.menus);
  const loadMenus = useMenuStore((state) => state.loadMenus);
  // 程序菜单（全局导航栏）可以完全隐藏，只留顶部菜单栏与内容区。
  const [navHidden, setNavHidden] = useState(false);

  // 最大化 / 还原时给外壳挂一段短过渡（窗口尺寸是系统瞬间改的，只能补内容侧的位移）
  const [windowTransition, setWindowTransition] = useState<
    "expand" | "shrink" | null
  >(null);
  // null 表示还没收到过主进程的状态，首次同步不播动画
  const windowMaximizedRef = useRef<boolean | null>(null);
  const windowTransitionTimerRef = useRef<number | null>(null);

  // 主进程在最大化 / 全屏状态变化时通知渲染层，用来决定外壳是否保留圆角
  useEffect(() => {
    const ipc = window.ipcRenderer;
    if (!ipc) return;
    const handler = (
      _event: unknown,
      maximized: unknown,
      animate: unknown = true,
    ) => {
      const next = Boolean(maximized);
      const prev = windowMaximizedRef.current;
      windowMaximizedRef.current = next;
      setWindowMaximized(next);
      // 同步到 html：弹窗遮罩（Portal 到 body）据此收平圆角，避免最大化时四角留缝
      document.documentElement.classList.toggle("window-maximized", next);
      // 启动时窗口本来就可能是最大化，这种首次对齐不该抖一下
      if (prev === null || prev === next) return;
      // 拖边缘 / Aero Snap 拉下来时用户正在连续拖动，补间会和拖动打架
      if (animate === false) {
        if (windowTransitionTimerRef.current !== null) {
          window.clearTimeout(windowTransitionTimerRef.current);
          windowTransitionTimerRef.current = null;
        }
        setWindowTransition(null);
        return;
      }
      setWindowTransition(next ? "expand" : "shrink");
      if (windowTransitionTimerRef.current !== null) {
        window.clearTimeout(windowTransitionTimerRef.current);
      }
      // 比动画本身晚一点收尾，避免最后一帧被提前摘掉
      windowTransitionTimerRef.current = window.setTimeout(
        () => setWindowTransition(null),
        next ? 220 : 190,
      );
    };
    ipc.on("window:maximized", handler);
    return () => {
      ipc.off("window:maximized", handler);
      if (windowTransitionTimerRef.current !== null) {
        window.clearTimeout(windowTransitionTimerRef.current);
      }
    };
  }, []);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsKey, setSettingsKey] = useState<SettingsKey>("account");

  useEffect(() => {
    void loadConfig();
    void loadMenus();
  }, [loadConfig, loadMenus]);

  // 历史版本的「安装」只写服务器绑定。登录后静默把已启用技能补建到本地，
  // 这样 npm run dev 启动后即使 skill/ 被清空，也能恢复用户安装的技能目录。
  useEffect(() => {
    setActiveSkillUserUid(skillUserUid);
    if (!isLoggedIn || !skillUserUid) return;
    void loadCustomToolRegistry().catch((error) => {
      console.warn("[custom-tools] runtime registry load failed", error);
    });
    // 工具 schema 回传：聊天只传 tool_ids 的链路依赖服务端注册表里的
    // input_schema，登录启动时同步一次（指纹未变则跳过）。
    void import("@/services/tool-schema-sync")
      .then(({ syncToolSchemas }) => syncToolSchemas())
      .catch(() => undefined);
    if (!window.skillTools) return;
    void syncInstalledSkillsToLocal()
      .then((result) => {
        if (result.errors.length > 0) {
          console.warn('[local-skills] installed skill sync incomplete', result.errors);
        }
      })
      .catch((error) => {
        console.warn('[local-skills] installed skill sync failed', error);
      });
  }, [isLoggedIn, skillUserUid]);

  const openSettings = useCallback((key: SettingsKey = "account") => {
    // 桌面端：打开独立系统设置窗口（可拖出主窗口、放副屏，主窗口继续聊天）。
    // 浏览器预览 / 无 Electron API 时回退到原来的模态弹窗。
    if (window.settingsWindow) {
      void window.settingsWindow.open(key, themeMode);
      return;
    }
    setSettingsKey(key);
    setSettingsOpen(true);
  }, [themeMode]);

  const handleLogout = useCallback(() => {
    setActiveSkillUserUid("");
    // 统一清理通知、消息缓存、置顶、权限、记忆、体型参考图等用户态数据
    clearUserScopedState();
    useAuthStore.getState().clearSession();
    navigate("/login");
  }, [navigate]);

  /**
   * 顶栏按钮：
   * - 窄屏：侧栏是抽屉，按钮直接开 / 关抽屉（早期版本这里只切 collapsed，
   *   窄屏下表现为「点了没反应、导航再也打不开」）
   * - 宽屏：程序菜单被隐藏时先恢复，否则在展开 / 收起之间切换
   */
  const handleToggleSidebar = useCallback(() => {
    if (isNarrow) {
      // 导航被完全隐藏时，先恢复再直接展开抽屉，避免「点了没反应」
      if (navHidden) {
        setNavHidden(false);
        setCollapsed(false);
        setMobileNavOpen(true);
        return;
      }
      setMobileNavOpen((open) => !open);
      // 抽屉里始终以完整标签展示，所以顺手退掉宽屏的图标竖条状态
      setCollapsed(false);
      return;
    }
    if (navHidden) {
      setNavHidden(false);
      return;
    }
    setCollapsed((value) => !value);
  }, [isNarrow, navHidden]);

  const navItems = useMemo(() => {
    const remote = toNavItems(menus);
    if (remote.length === 0) return DEFAULT_NAV_ITEMS;
    const byPath = new Map(remote.map((item) => [item.path, item]));
    const defaults = DEFAULT_NAV_ITEMS.map(
      (item) => byPath.get(item.path) ?? item,
    );
    const defaultPaths = new Set(defaults.map((item) => item.path));
    const seen = new Set<string>();
    return [
      ...defaults,
      ...remote.filter(
        (item) =>
          !defaultPaths.has(item.path) &&
          // 远程菜单遗留的视频生成入口也收敛到单一生成菜单
          item.path !== "/imageGeneration?mode=video" &&
          item.path !== "/system-plugins" &&
          item.path !== "/notifications" &&
          item.path !== "/computer-use",
      ),
    ].filter((item) => {
      const identity = item.path || item.key;
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    });
  }, [menus]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  // 程序菜单被完全隐藏时，顺手关闭可能还开着的移动端导航浮层。
  useEffect(() => {
    if (navHidden) setMobileNavOpen(false);
  }, [navHidden]);

  // 窗口拉宽后侧栏回到常驻模式，抽屉状态要清掉，避免再次变窄时残留
  useEffect(() => {
    if (!isNarrow) setMobileNavOpen(false);
  }, [isNarrow]);

  // 抽屉打开时按 Esc 关闭
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  const menuTree = useMemo(
    () =>
      buildMenuTree({
        navigate: (path) => navigate(path),
        themeMode,
        theme,
        applyTheme: setThemeMode,
        sidebarCollapsed: collapsed || navHidden,
        toggleSidebar: handleToggleSidebar,
        navHidden,
        toggleNavHidden: () => setNavHidden((value) => !value),
        openSettings,
        isLoggedIn,
        logout: handleLogout,
        windowMaximized,
        navItems,
      }),
    [
      navigate,
      themeMode,
      theme,
      setThemeMode,
      collapsed,
      navHidden,
      handleToggleSidebar,
      openSettings,
      handleLogout,
      isLoggedIn,
      windowMaximized,
      navItems,
    ],
  );

  const currentNav = useMemo(() => {
    const [pathname, query] = [location.pathname, location.search];
    const matches = (itemPath: string) => {
      const [itemPathname, itemQuery] = itemPath.split("?");
      const pathMatched =
        itemPathname === "/"
          ? pathname === "/"
          : pathname.startsWith(itemPathname);
      if (!pathMatched) return false;
      if (!itemQuery) return true;
      const want = new URLSearchParams(itemQuery);
      const have = new URLSearchParams(query);
      for (const [key, value] of want) {
        if (have.get(key) !== value) return false;
      }
      return true;
    };
    return (
      navItems.find((item) => item.path.includes("?") && matches(item.path)) ??
      navItems.find((item) => !item.path.includes("?") && matches(item.path))
    );
  }, [navItems, location.pathname, location.search]);

  /** 移动端顶栏标题：没有对应一级菜单的子页面回落到板块名称 */
  const mobileTitle = currentNav?.label ?? mobileSectionTitle(location.pathname);

  const showMenuBar = Boolean(window.windowActions);
  // 对话页自带顶栏（标题 / 会话列表 / 角色面板），窄窗下不再叠一条
  // 「板块标题 + 登录态」的移动端横条；顶部菜单栏仍保留程序导航入口。
  const hideMobileSection =
    showMenuBar && location.pathname.startsWith("/dialogue");

  return (
    <div
      className={cn(
        "app-window flex h-screen min-w-0 flex-col overflow-hidden bg-(--color-bg-primary) text-(--color-text-primary)",
        windowMaximized && "app-window-maximized",
        windowTransition === "expand" && "app-window-expand",
        windowTransition === "shrink" && "app-window-shrink",
      )}
      data-with-menubar={showMenuBar ? "true" : "false"}
      data-nav-hidden={navHidden ? "true" : "false"}
    >
      {showMenuBar && (
        <Header
          menus={menuTree}
          notificationsSlot={<NotificationsPopover />}
          wechatSlot={<WechatBotPopover />}
          sidebarCollapsed={collapsed}
          navHidden={navHidden}
          narrow={isNarrow}
          narrowNavOpen={mobileNavOpen}
          maximized={windowMaximized}
          onToggleSidebar={
            hideSidebar || (isNarrow && !hideMobileSection)
              ? undefined
              : handleToggleSidebar
          }
        />
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden bg-(--color-bg-sidebar)">
        {!hideSidebar && !navHidden && (
          <>
            <div
              className={cn(
                // 宽屏不裁切：图标栏的通知 / 微信弹层要向右伸出栏外；窄屏抽屉仍裁切
                "relative z-40 shrink-0 overflow-visible transition-[width] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] max-[900px]:overflow-hidden",
                // 窄屏：脱离文档流变成抽屉，宽度跟着视口走，最宽 268px
                "max-[900px]:fixed max-[900px]:bottom-0 max-[900px]:left-0 max-[900px]:z-45",
                "max-[900px]:w-[min(84vw,268px)] max-[900px]:max-w-[calc(100vw_-_56px)]",
                "max-[900px]:shadow-[0_18px_60px_rgba(0,0,0,0.38)]",
                "max-[900px]:transition-transform max-[900px]:duration-[220ms] max-[900px]:ease-[cubic-bezier(0.22,1,0.36,1)]",
                showMenuBar ? "max-[900px]:top-9" : "max-[900px]:top-0",
                collapsed ? "w-[68px] min-w-[68px]" : "w-[216px] min-w-[216px]",
                mobileNavOpen
                  ? "max-[900px]:translate-x-0"
                  : "max-[900px]:invisible max-[900px]:translate-x-[-110%]",
              )}
              data-collapsed={collapsed ? "true" : "false"}
              data-mobile-open={mobileNavOpen ? "true" : "false"}
              // 抽屉收起时不参与焦点/朗读，避免 Tab 跑到屏幕外的导航上
              aria-hidden={isNarrow && !mobileNavOpen ? true : undefined}
              inert={isNarrow && !mobileNavOpen ? true : undefined}
            >
              <Sidebar
                items={navItems}
                // 抽屉里永远按完整样式渲染，不做图标竖条
                collapsed={collapsed && !isNarrow}
                onToggle={() => setCollapsed((value) => !value)}
                onRequestClose={() => setMobileNavOpen(false)}
                onOpenSettings={openSettings}
                notificationUnread={isLoggedIn ? notificationUnread : 0}
                notificationsSlot={
                  <NotificationsPopover
                    collapsed={collapsed && !isNarrow}
                    placement="side"
                  />
                }
                wechatSlot={
                  <WechatBotPopover
                    collapsed={collapsed && !isNarrow}
                    placement="side"
                  />
                }
              />
            </div>
            {mobileNavOpen && (
              <button
                type="button"
                className={cn(
                  "fixed inset-x-0 bottom-0 z-35 border-0 bg-[rgba(8,12,10,0.5)] backdrop-blur-[3px]",
                  showMenuBar ? "top-9" : "top-0",
                )}
                aria-label="关闭导航"
                onClick={() => setMobileNavOpen(false)}
              />
            )}
          </>
        )}

        <div
          className={cn(
            "app-main-panel relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            (hideSidebar || navHidden) && "app-main-panel--inset-left",
          )}
        >
          {!hideSidebar && !navHidden && !hideMobileSection && (
            <div className="hidden max-[900px]:flex max-[900px]:min-h-12 max-[900px]:flex-none max-[900px]:items-center max-[900px]:justify-between max-[900px]:gap-3 max-[900px]:border-b max-[900px]:border-(--color-border)/60 max-[900px]:bg-(--color-bg-secondary) max-[900px]:px-3 max-[900px]:py-[7px]">
              <button
                type="button"
                className="hidden size-8 cursor-pointer place-items-center rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-secondary) max-[900px]:grid"
                aria-label="打开导航"
                onClick={() => setMobileNavOpen(true)}
              >
                <PanelLeft className="size-4" />
              </button>
              {/* <strong className="overflow-hidden text-[11px] text-ellipsis whitespace-nowrap">
                {mobileTitle}
              </strong> */}
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-md bg-(--color-surface-muted) px-2 text-[11px] text-(--color-text-secondary)",
                  isLoggedIn &&
                    "border-[color-mix(in_srgb,var(--color-accent)_28%,var(--color-border))] bg-[color-mix(in_srgb,var(--color-accent)_7%,var(--color-bg-secondary))] text-(--color-accent)",
                )}
                data-accent={isLoggedIn ? "true" : "false"}
              >
                {isLoggedIn ? "在线" : "未登录"}
              </span>
            </div>
          )}

          {hideSidebar ? (
            <main className="h-full min-h-0 overflow-hidden">{children}</main>
          ) : (
            <ScrollArea className="flex-1">
              <main className="h-full">{children}</main>
            </ScrollArea>
          )}
        </div>
      </div>

      <SettingsDialog
        open={settingsOpen}
        initialKey={settingsKey}
        onClose={() => setSettingsOpen(false)}
      />
      <WechatMessageRouter />
      <ProactivePollPump />
      <NotificationFallback />
      <ScheduledTaskPump />
      <CameraSessionPanel />
    </div>
  );
}

export default MainLayout;


