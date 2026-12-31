import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { animate, stagger } from "animejs";
import {
  Check,
  ChevronRight,
  Minus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Square,
  X,
} from "lucide-react";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";
import { shouldReduceMotion } from "@/utils/motion";
import type { WindowControl } from "@/types/window-actions";
import { DEFAULT_SETTINGS, useSettings, type CloseBehavior } from "@/components/settings/useSettings";
import { cn } from "@/lib/utils";
import type { MenuNode, TopMenu } from "./types";
import CloseConfirmDialog from "./CloseConfirmDialog";

const MORE_BUTTON_WIDTH = 64;
const SUBMENU_MIN_WIDTH = 224;
const SUBMENU_GAP = 4;
const VIEWPORT_GAP = 8;
const OVERFLOW_MENU_WIDTH = 144;
const OVERFLOW_SUBMENU_WIDTH = 188;

/**
 * Windows 风格的「向下还原」图标：两个错位叠放的方框。
 * lucide 里没有等价图形（Minimize2 / Maximize2 是箭头），自绘一个。
 */
function RestoreIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
      <rect
        x="5.7"
        y="2.6"
        width="7.7"
        height="7.7"
        rx="1.1"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M2.6 6.2v5a2.2 2.2 0 0 0 2.2 2.2h5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function fixedHostBox(el: Element | null): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const host = el?.closest<HTMLElement>(".app-window");
  if (!host) {
    return {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
  }
  const rect = host.getBoundingClientRect();
  const left = rect.left + host.clientLeft;
  const top = rect.top + host.clientTop;
  return {
    left,
    top,
    right: left + host.clientWidth,
    bottom: top + host.clientHeight,
  };
}

function hasEditableFocus(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA";
}

function matchShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parts = shortcut.split("+").map((part) => part.trim());
  const key = parts[parts.length - 1].toLowerCase();
  const needCtrl = parts.some((part) => /^(ctrl|cmd)$/i.test(part));
  const needShift = parts.some((part) => /^shift$/i.test(part));
  const needAlt = parts.some((part) => /^alt$/i.test(part));

  const ctrlPressed = event.ctrlKey || event.metaKey;
  if (needCtrl !== ctrlPressed) return false;
  if (needShift !== event.shiftKey) return false;
  if (needAlt !== event.altKey) return false;

  const eventKey = event.key.toLowerCase();
  if (/^[0-9]$/.test(key)) {
    return eventKey === key || event.code === `Digit${key}`;
  }
  return eventKey === key;
}

function collectShortcutNodes(
  items: MenuNode[],
  result: MenuNode[] = [],
): MenuNode[] {
  for (const item of items) {
    if (item.children) collectShortcutNodes(item.children, result);
    else if (item.shortcut && !item.nativeShortcut) result.push(item);
  }
  return result;
}

interface MenuListProps {
  items: MenuNode[];
  activePath: string;
  onClose: () => void;
  /** 这一层是内联子列表：不画面板边框、不弹浮层 */
  inline?: boolean;
  menuWidth?: number;
  submenuWidth?: number;
}

function MenuList({
  items,
  activePath,
  onClose,
  inline = false,
  menuWidth = SUBMENU_MIN_WIDTH,
  submenuWidth = SUBMENU_MIN_WIDTH,
}: MenuListProps) {
  const [openSubId, setOpenSubId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const [subPos, setSubPos] = useState<{ top: number; left: number } | null>(
    null,
  );
  const expandInline = inline;
  const openItem = items.find((item) => item.id === openSubId);
  const hasChildren = Boolean(openItem?.children?.length);

  useLayoutEffect(() => {
    if (expandInline) return;
    if (!openSubId) {
      setSubPos(null);
      return;
    }
    const item = itemRefs.current.get(openSubId);
    if (!item) return;
    const rect = item.getBoundingClientRect();
    const box = fixedHostBox(item);
    const estimatedHeight = Math.min(
      540,
      Math.max(44, (openItem?.children?.length ?? 1) * 30 + 16),
    );
    const top = Math.max(
      VIEWPORT_GAP,
      Math.min(
        rect.top - box.top,
        box.bottom - box.top - estimatedHeight - VIEWPORT_GAP,
      ),
    );
    const rightLeft = rect.right - box.left + SUBMENU_GAP;
    const fitsRight =
      rightLeft + submenuWidth + VIEWPORT_GAP <= box.right - box.left;
    const left = fitsRight
      ? rightLeft
      : Math.max(
          VIEWPORT_GAP,
          rect.left - box.left - submenuWidth - SUBMENU_GAP,
        );
    setSubPos({ top, left });
  }, [
    openSubId,
    expandInline,
    openItem?.children?.length,
    submenuWidth,
  ]);

  useEffect(() => {
    if (inline) return;
    const list = listRef.current;
    if (!list || shouldReduceMotion()) return;
    const entries = Array.from(
      list.querySelectorAll<HTMLElement>(":scope > li"),
    );
    animate(entries, {
      opacity: [0, 1],
      translateY: [-7, 0],
      duration: 260,
      delay: stagger(18),
      ease: "out(3)",
    });
  }, [items, inline]);

  return (
    <>
      <ul
        ref={listRef}
        role="menu"
        style={inline ? undefined : { width: menuWidth }}
        className={
          inline
            ? "overflow-y-auto py-0"
            : "max-h-[min(70vh,540px)] overflow-y-auto rounded-2xl border border-(--color-border) bg-(--color-surface-raised) p-1 shadow-(--shadow-panel)"
        }
      >
        {items.map((item) => {
          const isActive = Boolean(
            item.activePath && item.activePath === activePath,
          );
          const itemHasChildren = Boolean(item.children?.length);
          const subOpen = openSubId === item.id;

          return (
            <li
              key={item.id}
              ref={(element) => {
                if (element) itemRefs.current.set(item.id, element);
                else itemRefs.current.delete(item.id);
              }}
              className="relative"
            >
              {item.separatorBefore && (
                <div className="my-1.5 h-px bg-(--color-border)" />
              )}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() =>
                  setOpenSubId(itemHasChildren ? item.id : null)
                }
                onClick={() => {
                  if (item.disabled) return;
                  if (itemHasChildren) {
                    setOpenSubId(subOpen ? null : item.id);
                    return;
                  }
                  item.onSelect?.();
                  onClose();
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[13px] transition-colors ${
                  item.disabled
                    ? "cursor-not-allowed text-(--color-text-secondary) opacity-40"
                    : isActive
                      ? "bg-(--color-sidebar-active) text-(--color-sidebar-active-text)"
                      : subOpen
                        ? "bg-(--color-sidebar-hover) text-(--color-text-primary)"
                        : "text-(--color-text-primary) hover:bg-(--color-sidebar-hover)"
                }`}
              >
                <span className="flex size-4 shrink-0 items-center justify-center text-(--color-text-secondary)">
                  {item.checked ? (
                    <Check className="size-3.5 text-(--color-accent)" />
                  ) : item.icon ? (
                    <item.icon className="size-3.5" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.shortcut && (
                  <span className="shrink-0 text-[11px] tabular-nums text-(--color-text-secondary)">
                    {item.shortcut}
                  </span>
                )}
                {itemHasChildren && (
                  <ChevronRight
                    className={`size-3.5 shrink-0 text-(--color-text-secondary) transition-transform ${
                      expandInline && subOpen ? "rotate-90" : ""
                    }`}
                  />
                )}
              </button>

              {expandInline && itemHasChildren && subOpen && (
                <div className="ml-3 border-l border-(--color-border) pl-1">
                  <MenuList
                    items={item.children!}
                    activePath={activePath}
                    onClose={onClose}
                    inline
                    menuWidth={submenuWidth}
                    submenuWidth={submenuWidth}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!expandInline && openSubId && subPos && hasChildren && (
        <div
          className="fixed z-50"
          style={{ top: subPos.top, left: subPos.left }}
          onMouseLeave={() => setOpenSubId(null)}
        >
          <MenuList
            items={openItem!.children!}
            activePath={activePath}
            onClose={onClose}
            menuWidth={submenuWidth}
            submenuWidth={submenuWidth}
          />
        </div>
      )}
    </>
  );
}

interface HeaderProps {
  menus: TopMenu[];
  notificationsSlot?: ReactNode;
  wechatSlot?: ReactNode;
  sidebarCollapsed?: boolean;
  /** 程序菜单是否已完全隐藏 */
  navHidden?: boolean;
  /** 窄屏（导航为抽屉） */
  narrow?: boolean;
  /** 窄屏抽屉是否展开 */
  narrowNavOpen?: boolean;
  /** 窗口是否已最大化 / 全屏：决定控制按钮画「最大化」还是「还原」 */
  maximized?: boolean;
  onToggleSidebar?: () => void;
}

export function Header({
  menus,
  notificationsSlot,
  wechatSlot,
  sidebarCollapsed = false,
  navHidden = false,
  narrow = false,
  narrowNavOpen = false,
  maximized = false,
  onToggleSidebar,
}: HeaderProps) {
  const location = useLocation();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [openId, setOpenId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(menus.length);
  const [overflowMenuPos, setOverflowMenuPos] = useState<{
    left: number;
    top: number;
  } | null>(null);
  // 关闭确认弹窗：closeBehavior 为 ask 时点关闭先弹窗询问
  const { settings, update: updateSettings } = useSettings();
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const closeBehaviorRef = useRef<CloseBehavior>(
    settings.closeBehavior ?? DEFAULT_SETTINGS.closeBehavior,
  );
  closeBehaviorRef.current =
    settings.closeBehavior ?? DEFAULT_SETTINGS.closeBehavior;
  const barRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const overflowAnchorRef = useRef<HTMLDivElement>(null);
  const widthsRef = useRef<Map<string, number>>(new Map());
  const close = useCallback(() => setOpenId(null), []);

  useLayoutEffect(() => {
    if (openId !== "overflow") {
      setOverflowMenuPos(null);
      return;
    }
    const updatePosition = () => {
      const anchor = overflowAnchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const box = fixedHostBox(anchor);
      const maxLeft =
        box.right -
        box.left -
        OVERFLOW_MENU_WIDTH -
        SUBMENU_GAP -
        OVERFLOW_SUBMENU_WIDTH -
        VIEWPORT_GAP;
      setOverflowMenuPos({
        left: Math.max(
          VIEWPORT_GAP,
          Math.min(rect.left - box.left, maxLeft),
        ),
        top: rect.bottom - box.top + SUBMENU_GAP,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [openId]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    for (const element of Array.from(list.children) as HTMLElement[]) {
      const id = element.dataset.menuId;
      if (id && !widthsRef.current.has(id)) {
        widthsRef.current.set(id, element.offsetWidth);
      }
    }
  }, [menus]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const recalc = () => {
      // 只统计菜单区自身可用宽度，否则会把 logo 与右侧按钮的宽度也算进来，
      // 导致窄窗口下菜单不折叠、直接压到右侧按钮上。
      const available = list.clientWidth;
      if (available <= 0) return;
      const widths = menus.map((menu) => widthsRef.current.get(menu.id) ?? 0);
      if (widths.some((width) => width === 0)) {
        setVisibleCount(menus.length);
        return;
      }
      const total = widths.reduce((sum, width) => sum + width, 0);
      if (total <= available) {
        setVisibleCount(menus.length);
        return;
      }
      let used = 0;
      let count = 0;
      for (const width of widths) {
        if (used + width > available - MORE_BUTTON_WIDTH) break;
        used += width;
        count += 1;
      }
      setVisibleCount(count);
    };
    recalc();
    const observer = new ResizeObserver(recalc);
    observer.observe(list);
    return () => observer.disconnect();
  }, [menus]);

  const visibleMenus = menus.slice(0, visibleCount);
  const overflowMenus = menus.slice(visibleCount);

  const windowControls: {
    action: WindowControl;
    label: string;
    icon: ComponentType<{ className?: string }>;
  }[] = [
    { action: "minimize", label: "最小化", icon: Minus },
    {
      action: "maximize",
      label: maximized ? "向下还原" : "最大化",
      icon: maximized ? RestoreIcon : Square,
    },
    { action: "close", label: "关闭", icon: X },
  ];
  const isElectron = Boolean(window.windowActions?.control);

  /** 关闭按钮统一入口：每次询问先弹窗，已记住的行为直接执行 */
  const handleRequestClose = useCallback(() => {
    const behavior = closeBehaviorRef.current;
    if (behavior === "minimize") {
      void window.windowActions?.control("close");
      return;
    }
    if (behavior === "quit") {
      void window.windowActions?.quit();
      return;
    }
    setCloseDialogOpen(true);
  }, []);

  /** 关闭弹窗：仅关闭，不执行任何行为 */
  const handleCloseDialog = useCallback(() => {
    setCloseDialogOpen(false);
  }, []);

  /** 最小化到托盘：复用窗口 close 的托盘语义 */
  const handleMinimizeToTray = useCallback(() => {
    setCloseDialogOpen(false);
    void window.windowActions?.control("close");
  }, []);

  /** 真正退出：主进程置位 isQuitting 后 app.quit() */
  const handleQuitApp = useCallback(() => {
    setCloseDialogOpen(false);
    void window.windowActions?.quit();
  }, []);

  /** 记住选择：写入设置，之后点关闭直接执行 */
  const handleRememberClose = useCallback(
    (behavior: "minimize" | "quit") => {
      updateSettings({ closeBehavior: behavior });
    },
    [updateSettings],
  );

  const overflowItems = useMemo<MenuNode[]>(
    () =>
      overflowMenus.map((menu) => ({
        id: `overflow.${menu.id}`,
        label: menu.label,
        children: menu.items,
      })),
    [overflowMenus],
  );

  useEffect(() => {
    if (!openId) return;
    const onMouseDown = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [openId, close]);

  useEffect(() => {
    const shortcutNodes = collectShortcutNodes(menus.flatMap((menu) => menu.items));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (openId) {
          event.preventDefault();
          close();
        }
        return;
      }
      if (openId && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        const index = menus.findIndex((menu) => menu.id === openId);
        if (index === -1) return;
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % menus.length
            : (index - 1 + menus.length) % menus.length;
        setOpenId(menus[next].id);
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.length === 1) {
        const target = menus.find(
          (menu) => menu.mnemonic === event.key.toLowerCase(),
        );
        if (target) {
          event.preventDefault();
          setOpenId((current) => (current === target.id ? null : target.id));
          return;
        }
      }
      if (hasEditableFocus()) return;
      for (const node of shortcutNodes) {
        if (node.disabled || !node.shortcut) continue;
        if (matchShortcut(event, node.shortcut)) {
          event.preventDefault();
          node.onSelect?.();
          close();
          return;
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menus, openId, close]);

  const renderTop = (
    menu: { id: string; label: string; mnemonic?: string; items: MenuNode[] },
    isOverflow = false,
  ) => {
    const isOpen = openId === menu.id;
    return (
      <div
        key={menu.id}
        ref={isOverflow ? overflowAnchorRef : undefined}
        data-menu-id={menu.id}
        className="relative shrink-0 [-webkit-app-region:no-drag]"
      >
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOpenId(isOpen ? null : menu.id)}
          onMouseEnter={() => {
            if (openId) setOpenId(menu.id);
          }}
          className={`flex h-full cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs transition-colors ${
            isOpen
              ? "bg-(--color-sidebar-hover) text-(--color-text-primary)"
              : "text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          }`}
        >
          {isOverflow && <MoreHorizontal className="size-3.5" />}
          {!isOverflow && (
            <span className="flex items-center">
              {menu.label}
              {menu.mnemonic && (
                <span className="ml-px text-[11px] opacity-60">
                  ({menu.mnemonic.toUpperCase()})
                </span>
              )}
            </span>
          )}
        </button>
        {isOpen && (!isOverflow || overflowMenuPos) && (
          <div
            className={
              isOverflow
                ? "fixed z-40"
                : "absolute left-0 top-full z-40 mt-1"
            }
            style={
              isOverflow && overflowMenuPos
                ? {
                    left: overflowMenuPos.left,
                    top: overflowMenuPos.top,
                  }
                : undefined
            }
          >
            <MenuList
              items={menu.items}
              activePath={location.pathname}
              onClose={close}
              menuWidth={
                isOverflow ? OVERFLOW_MENU_WIDTH : SUBMENU_MIN_WIDTH
              }
              submenuWidth={
                isOverflow ? OVERFLOW_SUBMENU_WIDTH : SUBMENU_MIN_WIDTH
              }
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      ref={barRef}
      role="menubar"
      className={cn(
        "relative z-500 flex h-9 shrink-0 items-stretch gap-0.5 bg-(--color-bg-sidebar) px-1.5 [-webkit-app-region:drag] max-[520px]:px-1",
      )}
    >
      {onToggleSidebar && (
        <button
          type="button"
          title={
            narrow
              ? narrowNavOpen
                ? "关闭导航"
                : "打开导航"
              : navHidden
                ? "显示程序菜单"
                : sidebarCollapsed
                  ? "展开侧边栏"
                  : "收起侧边栏"
          }
          onClick={onToggleSidebar}
          className={cn(
            "[-webkit-app-region:no-drag] flex size-7 shrink-0 cursor-pointer items-center justify-center self-center rounded-md transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) ",
            (narrow ? narrowNavOpen : navHidden || sidebarCollapsed)
              ? "text-(--color-text-primary)"
              : "text-(--color-text-secondary)",
          )}
        >
          {narrow ? (
            narrowNavOpen ? (
              <PanelLeftClose className="size-4" />
            ) : (
              <PanelLeftOpen className="size-4" />
            )
          ) : navHidden || sidebarCollapsed ? (
            <PanelLeftOpen className="size-4" />
          ) : (
            <PanelLeftClose className="size-4" />
          )}
        </button>
      )}

      <div ref={listRef} className="flex min-w-0 flex-1 items-stretch gap-0.5">
        {visibleMenus.map((menu) => renderTop(menu))}
      </div>

      {overflowItems.length > 0 &&
        renderTop({ id: "overflow", label: "更多", items: overflowItems }, true)}

      <div className="ml-1 flex shrink-0 items-center gap-0 self-center max-[520px]:ml-0.5">
        {isLoggedIn && (
          <div className="[-webkit-app-region:no-drag]">
            {notificationsSlot}
          </div>
        )}
        <div className="[-webkit-app-region:no-drag]">{wechatSlot}</div>

        {isElectron && (
          <>
            <div className="mx-1.5 h-4 w-px bg-(--color-border) max-[520px]:mx-0.5" />
            {windowControls.map(({ action, label, icon: Icon }) => (
              <button
                key={action}
                type="button"
                title={label}
                onClick={() => {
                  if (action === "close") handleRequestClose();
                  else void window.windowActions?.control(action);
                }}
                className={cn(
                  "[-webkit-app-region:no-drag] flex h-7 w-12 cursor-pointer items-center justify-center text-(--color-text-secondary) transition",
                  action === "close"
                    ? "hover:bg-[#cf222e] hover:text-white"
                    : "hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)",
                )}
              >
                <Icon className="size-3.5" />
              </button>
            ))}
          </>
        )}
      </div>

      {isElectron && (
        <CloseConfirmDialog
          open={closeDialogOpen}
          onClose={handleCloseDialog}
          onMinimize={handleMinimizeToTray}
          onQuit={handleQuitApp}
          onRemember={handleRememberClose}
        />
      )}
    </div>
  );
}

