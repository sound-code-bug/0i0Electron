import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { animate, stagger } from "animejs";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import type { SettingsKey } from "@/components/settings/data";
import { shouldReduceMotion } from "@/utils/motion";
import { cn } from "@/lib/utils";
import logoIcon from "@/assets/logo/icon.png";
import { PersonalInfo } from "./personal-info";
import { ScrollArea } from "./scroll-area";
import type { NavItem } from "./types";

const SECTIONS: Array<{
  key: NonNullable<NavItem["section"]>;
  label: string;
}> = [
  { key: "workspace", label: "工作区" },
  { key: "create", label: "发现与创作" },
  { key: "account", label: "账户" },
];

interface SidebarProps {
  items: NavItem[];
  collapsed?: boolean;
  onToggle?: () => void;
  /** 窄屏抽屉模式下的关闭按钮；宽屏不渲染 */
  onRequestClose?: () => void;
  onOpenSettings?: (key?: SettingsKey) => void;
  notificationsSlot?: ReactNode;
  wechatSlot?: ReactNode;
  notificationUnread?: number;
}

interface RailTooltip {
  label: string;
  shortcut?: string;
  x: number;
  y: number;
}

/**
 * 主菜单：默认极窄图标栏（纯图标竖排 + 圆形选中底 + 悬停名称），
 * 底部汉堡式按钮可展开回带文字的完整菜单，窄屏抽屉始终完整展示。
 * 选中态一律由主题变量 --color-accent 派生（color-mix 调淡），
 * 主题色切换时自动跟随，不写死任何品牌色值。
 * 底色与外层 --color-bg-sidebar 一致，和右侧悬浮主面板的留白同底，
 * 明暗模式下都是一整块安静的地面，而不是另一条异色竖带。
 * 图标栏几何统一：68px 栏宽内所有圆形目标（logo / 菜单项 / 通知 /
 * 微信 / 头像 / 展开按钮）同为 40px、同轴居中，左右内边距各 14px
 * （左对窗口边、右对主面板边），竖向间距只用 8 / 12 两档。
 */
export function Sidebar({
  items,
  collapsed = false,
  onToggle,
  onRequestClose,
  onOpenSettings,
  notificationsSlot,
  wechatSlot,
  notificationUnread = 0,
}: SidebarProps) {
  const asideRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const [tooltip, setTooltip] = useState<RailTooltip | null>(null);

  // NavLink 只看 pathname，图片/视频共用 /imageGeneration 时需要结合查询参数区分高亮
  const activeKey = useMemo(() => {
    const matches = (itemPath: string) => {
      const [itemPathname, itemQuery] = itemPath.split("?");
      const pathMatched =
        itemPathname === "/"
          ? location.pathname === "/"
          : location.pathname.startsWith(itemPathname);
      if (!pathMatched) return false;
      if (!itemQuery) return true;
      const want = new URLSearchParams(itemQuery);
      const have = new URLSearchParams(location.search);
      for (const [key, value] of want) {
        if (have.get(key) !== value) return false;
      }
      return true;
    };
    return (
      items.find((item) => item.path.includes("?") && matches(item.path))?.key ??
      items.find((item) => !item.path.includes("?") && matches(item.path))?.key
    );
  }, [items, location.pathname, location.search]);

  useEffect(() => {
    setTooltip(null);
  }, [collapsed, location.pathname]);

  useEffect(() => {
    const root = asideRef.current;
    if (!root || shouldReduceMotion()) return;
    const labels = Array.from(
      root.querySelectorAll<HTMLElement>("[data-sidebar-label]"),
    );
    const navItems = Array.from(
      root.querySelectorAll<HTMLElement>("[data-sidebar-item]"),
    );
    if (!collapsed && labels.length) {
      animate(labels, {
        opacity: [0, 1],
        translateX: [-6, 0],
        duration: 260,
        delay: stagger(35, { start: 40 }),
        ease: "out(3)",
      });
    }
    animate(navItems, {
      opacity: [0, 1],
      translateY: collapsed ? [6, 0] : [0, 0],
      translateX: collapsed ? [0, 0] : [-10, 0],
      duration: 320,
      delay: stagger(22, { start: 60 }),
      ease: "out(3)",
    });
  }, [collapsed, items.length]);

  const showTooltip = (
    event: { currentTarget: HTMLElement },
    label: string,
    shortcut?: string,
  ) => {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ label, shortcut, x: rect.right + 12, y: rect.top + rect.height / 2 });
  };
  const hideTooltip = () => setTooltip(null);

  return (
    <aside
      ref={asideRef}
      className="flex h-full min-h-0 w-full flex-col bg-(--color-bg-sidebar) text-(--color-sidebar-text) max-[900px]:pb-[env(safe-area-inset-bottom)]"
      data-collapsed={collapsed ? "true" : "false"}
    >
      <div
        className={cn(
          "flex flex-none items-center",
          collapsed
            ? "justify-center px-0 pb-2 pt-3"
            : "justify-between px-6 pb-2 pt-4 max-[900px]:py-2",
        )}
      >
        <NavLink
          to="/"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onRequestClose?.()}
          onMouseEnter={(event) => showTooltip(event, "0i0 Studio")}
          onMouseLeave={hideTooltip}
          onFocus={(event) => showTooltip(event, "0i0 Studio")}
          onBlur={hideTooltip}
          aria-label="0i0 Studio"
          className={cn(
            "flex min-w-0 items-center gap-2.5 rounded-full outline-none transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)",
            collapsed && "justify-center",
          )}
        >
          <span
            className={cn(
              "grid flex-none place-items-center overflow-hidden rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.14)] ring-1 ring-(--color-sidebar-border)",
              "size-10",
            )}
          >
            <img
              src={logoIcon}
              alt=""
              className="size-full object-cover [filter:hue-rotate(72deg)_saturate(0.86)]"
            />
          </span>
          {!collapsed && (
            <strong className="min-w-0 truncate text-[15px] font-semibold leading-tight tracking-[-0.01em] text-(--color-sidebar-text)">
              0i0 Studio
            </strong>
          )}
        </NavLink>

        {/* 窄屏抽屉：右上角关闭（宽屏不渲染，宽屏收起靠底部按钮） */}
        {onRequestClose && (
          <button
            type="button"
            onClick={onRequestClose}
            aria-label="关闭导航"
            title="关闭导航"
            className="hidden size-8 flex-none cursor-pointer place-items-center rounded-full border-0 bg-transparent text-(--color-sidebar-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) active:bg-(--color-sidebar-hover) max-[900px]:grid"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav
        className={cn(
          "min-h-0 flex-1 overflow-hidden pb-2 pt-2",
          collapsed ? "px-0" : "px-3",
        )}
        aria-label="主菜单"
      >
        <ScrollArea className="h-full" showScrollbar={!collapsed}>
          {SECTIONS.map((section, sectionIndex) => {
            const sectionItems = items.filter(
              (item) => (item.section ?? "workspace") === section.key,
            );
            if (!sectionItems.length) return null;
            return (
              <div
                key={section.key}
                className={collapsed ? "[&+&]:mt-3" : "[&+&]:mt-5"}
              >
                {collapsed ? (
                  sectionIndex > 0 && (
                    <div
                      aria-hidden
                      className="mx-auto mb-3 h-px w-6 bg-(--color-sidebar-border)"
                    />
                  )
                ) : (
                  <p
                    className="mb-1 px-3 text-[11px] font-normal leading-4 tracking-normal text-[color-mix(in_srgb,var(--color-sidebar-muted)_78%,transparent)]"
                    data-sidebar-label
                  >
                    {section.label}
                  </p>
                )}
                <ul
                  className={cn(
                    "m-0 flex list-none flex-col p-0",
                    collapsed ? "items-center gap-2" : "gap-0.5",
                  )}
                >
                  {sectionItems.map((item) => (
                    <li key={item.key} className={collapsed ? undefined : "w-full"}>
                      <NavLink
                        to={item.path}
                        end={item.path === "/"}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          hideTooltip();
                          onRequestClose?.();
                        }}
                        onMouseEnter={(event) =>
                          showTooltip(event, item.label, item.shortcut)
                        }
                        onMouseLeave={hideTooltip}
                        onFocus={(event) =>
                          showTooltip(event, item.label, item.shortcut)
                        }
                        onBlur={hideTooltip}
                        aria-label={item.label}
                        data-sidebar-item
                        className={({ isActive }) => {
                          const active = activeKey ? item.key === activeKey : isActive;
                          return cn(
                            "group relative flex items-center outline-none transition-[color,background-color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) [&>svg]:shrink-0 [&>svg]:transition-colors [&>svg]:[stroke-width:1.8]",
                            collapsed
                              ? "size-10 justify-center rounded-full text-(--color-sidebar-muted) hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) active:scale-95 [&>svg]:size-5"
                              : "min-h-9 w-full gap-2.5 rounded-lg px-3 text-[0.8125rem] font-normal leading-5 text-[color-mix(in_srgb,var(--color-sidebar-text)_85%,transparent)] hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) [&>svg]:size-[17px] [&>svg]:text-(--color-sidebar-muted) hover:[&>svg]:text-(--color-sidebar-text)",
                            active &&
                              (collapsed ? "bg-[color-mix(in_srgb,var(--color-accent)_16%,transparent)] font-medium text-(--color-sidebar-text) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_26%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-accent)_20%,transparent)] hover:text-(--color-sidebar-text) [&>svg]:text-[color-mix(in_srgb,var(--color-accent)_68%,var(--color-sidebar-text))] hover:[&>svg]:text-[color-mix(in_srgb,var(--color-accent)_68%,var(--color-sidebar-text))]" : "bg-[color-mix(in_srgb,var(--color-accent)_11%,transparent)] font-medium text-(--color-sidebar-text) hover:bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] hover:text-(--color-sidebar-text) [&>svg]:text-(--color-accent-text) hover:[&>svg]:text-(--color-accent-text) dark:bg-[color-mix(in_srgb,var(--color-accent)_16%,transparent)] dark:hover:bg-[color-mix(in_srgb,var(--color-accent)_20%,transparent)]"),
                          );
                        }}
                      >
                        <item.icon />
                        {!collapsed && (
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        )}
                        {item.key === "notifications" && notificationUnread > 0 && (
                          <span
                            className={cn(
                              "grid min-w-[18px] shrink-0 place-items-center rounded-full bg-(--color-accent) px-1 text-[9px] font-semibold leading-[16px] text-(--color-accent-fg)",
                              collapsed &&
                                "absolute right-0.5 top-0.5 min-w-[15px] px-0.5 leading-[15px] ring-2 ring-(--color-bg-sidebar)",
                            )}
                          >
                            {notificationUnread > 99 ? "99+" : notificationUnread}
                          </span>
                        )}
                        {!collapsed && item.shortcut && (
                          <kbd className="shrink-0 pr-0.5 font-[inherit] text-[10px] tabular-nums tracking-[0.02em] text-[color-mix(in_srgb,var(--color-sidebar-muted)_55%,transparent)] opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                            {item.shortcut.replace("Ctrl+", "⌘")}
                          </kbd>
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </ScrollArea>
      </nav>

      <div
        className={cn(
          "flex flex-none flex-col",
          collapsed ? "items-center gap-2 px-0 pb-3 pt-2" : "gap-1 px-3 pb-3 pt-2",
        )}
      >
        <PersonalInfo
          collapsed={collapsed}
          onOpenSettings={onOpenSettings}
          notificationsSlot={notificationsSlot}
          wechatSlot={wechatSlot}
        />
        {onToggle && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              hideTooltip();
              onToggle();
            }}
            onMouseEnter={(event) =>
              showTooltip(event, collapsed ? "展开导航" : "收起导航")
            }
            onMouseLeave={hideTooltip}
            onFocus={(event) =>
              showTooltip(event, collapsed ? "展开导航" : "收起导航")
            }
            onBlur={hideTooltip}
            aria-label={collapsed ? "展开导航" : "收起导航"}
            aria-expanded={!collapsed}
            className={cn(
              "cursor-pointer border-0 bg-transparent text-(--color-sidebar-muted) outline-none transition-colors duration-150 hover:bg-(--color-sidebar-hover) hover:text-(--color-sidebar-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) max-[900px]:hidden",
              collapsed
                ? "grid size-10 place-items-center rounded-full [&>svg]:size-5"
                : "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[0.8125rem] [&>svg]:size-[17px] [&>svg]:shrink-0",
            )}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
            {!collapsed && <span>收起导航</span>}
          </button>
        )}
      </div>

      {collapsed && tooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[120] flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-(--color-border) bg-(--color-surface-raised) py-1.5 pl-3 pr-3 text-xs font-medium text-(--color-sidebar-text) shadow-(--shadow-panel)"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.label}
          {tooltip.shortcut && (
            <kbd className="font-[inherit] text-[10px] tabular-nums text-(--color-sidebar-muted)">
              {tooltip.shortcut.replace("Ctrl+", "⌘")}
            </kbd>
          )}
        </div>
      )}
    </aside>
  );
}
