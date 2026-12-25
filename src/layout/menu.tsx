import { useEffect, useMemo, useRef, type ReactNode } from "react";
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
    const root = asideRef.current;
    if (!root || shouldReduceMotion()) return;
    const labels = Array.from(
      root.querySelectorAll<HTMLElement>("[data-sidebar-label]"),
    );
    const navItems = Array.from(
      root.querySelectorAll<HTMLElement>("[data-sidebar-item]"),
    );
    animate(labels, {
      opacity: [0, 1],
      translateX: [-6, 0],
      duration: 260,
      delay: stagger(35, { start: 40 }),
      ease: "out(3)",
    });
    animate(navItems, {
      opacity: [0, 1],
      translateX: [-10, 0],
      duration: 360,
      delay: stagger(24, { start: 90 }),
      ease: "out(3)",
    });
  }, [items.length]);

  return (
    <aside
      ref={asideRef}
      className="flex h-full min-h-0 w-full flex-col bg-(--color-bg-sidebar) text-(--color-sidebar-text) max-[900px]:pb-[env(safe-area-inset-bottom)]"
      data-collapsed={collapsed ? "true" : "false"}
    >
      <div
        className={cn(
          "flex min-h-[72px] flex-none items-center max-[900px]:min-h-14",
          collapsed
            ? "flex-col justify-center gap-0.5 px-2.5 py-0.5 max-[900px]:flex-row max-[900px]:justify-between max-[900px]:gap-2.5 max-[900px]:px-3 max-[900px]:py-3.5"
            : "justify-between px-3 py-3.5 pl-4 max-[900px]:py-3 max-[900px]:pl-3.5",
        )}
      >
        <NavLink
          to="/"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onRequestClose?.()}
          className="flex min-w-0 items-center gap-2.5"
          title="0i0"
        >
          <span className="grid size-9 flex-none place-items-center overflow-hidden rounded-[9px] border border-white/8 bg-white/6">
            <img
              src={logoIcon}
              alt=""
              className="size-full object-cover [filter:hue-rotate(72deg)_saturate(0.86)]"
            />
          </span>
          <span
            className={cn(
              "min-w-0",
              collapsed && "hidden max-[900px]:block",
            )}
          >
            <strong className="block text-[13px] font-[650] leading-tight tracking-[0.01em] text-(--color-sidebar-text)">
              0i0 Studio
            </strong>
            <span className="mt-0.5 block text-[9px] uppercase tracking-[0.08em] text-(--color-sidebar-muted)">
              AI workspace
            </span>
          </span>
        </NavLink>

        {/* 窄屏抽屉：右上角关闭（宽屏不渲染，宽屏收起靠顶栏按钮） */}
        {onRequestClose && (
          <button
            type="button"
            onClick={onRequestClose}
            aria-label="关闭导航"
            title="关闭导航"
            className="hidden size-8 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-(--color-sidebar-muted) transition-colors hover:bg-white/[0.07] hover:text-(--color-sidebar-text) active:bg-white/[0.1] max-[900px]:grid"
          >
            <X className="size-4" />
          </button>
        )}

        {/* {
          collapsed === false ? <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onToggle}
            className="grid size-7 flex-none cursor-pointer place-items-center rounded-[7px] border-0 bg-transparent text-(--color-sidebar-muted) transition-colors duration-150 hover:bg-white/[0.07] hover:text-(--color-sidebar-text) [&>svg]:size-3.5"
            title={collapsed ? "展开导航" : "收起导航"}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </button> : ''
        } */}
      </div>

      <nav className="min-h-0 flex-1 overflow-hidden px-2.5 pb-2 pt-3">
        <ScrollArea className="h-full">
          {SECTIONS.map((section) => {
            const sectionItems = items.filter(
              (item) => (item.section ?? "workspace") === section.key,
            );
            if (!sectionItems.length) return null;
            return (
              <div key={section.key} className="[&+&]:mt-4">
                {/* <p
                  className={cn(
                    "mx-2 mb-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-(--color-sidebar-muted)",
                    collapsed &&
                    "my-2 h-px overflow-hidden bg-(--color-sidebar-border) text-transparent max-[900px]:mx-0 max-[900px]:px-3",
                  )}
                  data-sidebar-label
                >
                  {section.label}
                </p> */}
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                  {sectionItems.map((item) => (
                    <li key={item.key}>
                      <NavLink
                        to={item.path}
                        end={item.path === "/"}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onRequestClose?.()}
                        title={collapsed ? item.label : undefined}
                        data-sidebar-item
                        className={({ isActive }) => {
                          const active = activeKey ? item.key === activeKey : isActive;
                          return cn(
                            "relative flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-(--color-sidebar-muted) transition-[color,background-color,transform] duration-150 hover:bg-white/[0.055] hover:text-(--color-sidebar-text) [&>svg]:size-4 [&>svg]:shrink-0",
                            active &&
                            "bg-(--color-sidebar-active-bg) text-(--theme-text) before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-sm before:bg-(--color-accent) before:shadow-[0_0_10px_color-mix(in_srgb,var(--color-accent)_50%,transparent)] before:content-['']",
                            collapsed &&
                            "mx-auto min-h-11 w-11 justify-center p-0 max-[900px]:mx-0 max-[900px]:min-h-10 max-[900px]:w-full max-[900px]:justify-start max-[900px]:px-2.5",
                            collapsed &&
                            active &&
                            "before:inset-y-3 max-[900px]:before:inset-y-2.5",
                          );
                        }}
                      >
                        <item.icon />
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate",
                            collapsed && "hidden max-[900px]:block",
                          )}
                        >
                          {item.label}
                        </span>
                        {item.key === "notifications" && notificationUnread > 0 && (
                          <span
                            className={cn(
                              "grid min-w-[18px] shrink-0 place-items-center rounded-full bg-(--color-accent) px-1 text-[9px] font-semibold leading-[16px] text-white",
                              collapsed &&
                                "absolute right-1 top-1 min-w-[14px] px-0.5 leading-[14px] max-[900px]:static",
                            )}
                          >
                            {notificationUnread > 99 ? "99+" : notificationUnread}
                          </span>
                        )}
                        {item.shortcut && (
                          <kbd
                            className={cn(
                              "font-[inherit] text-[9px] text-[color-mix(in_srgb,var(--color-sidebar-muted)_70%,transparent)]",
                              collapsed && "hidden max-[900px]:block",
                            )}
                          >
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

      <div className="">
        <PersonalInfo
          collapsed={collapsed}
          onOpenSettings={onOpenSettings}
          notificationsSlot={notificationsSlot}
          wechatSlot={wechatSlot}
        />
      </div>
    </aside>
  );
}
