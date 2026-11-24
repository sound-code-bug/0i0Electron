import type { LucideIcon } from "lucide-react";
import type { SettingsKey } from "@/components/settings/data";

export interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  path: string;
  shortcut?: string;
  section?: "workspace" | "create" | "account";
}

export interface MenuNode {
  id: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  nativeShortcut?: boolean;
  disabled?: boolean;
  checked?: boolean;
  activePath?: string;
  separatorBefore?: boolean;
  onSelect?: () => void;
  children?: MenuNode[];
}

export interface TopMenu {
  id: string;
  label: string;
  mnemonic: string;
  items: MenuNode[];
}

export interface MenuContext {
  navigate: (path: string) => void;
  /** 用户选择的主题模式：明亮 / 黑暗 / 跟随系统 */
  themeMode: "light" | "dark" | "system";
  /** 实际生效的外观，用于打勾当前项 */
  theme: "light" | "dark";
  applyTheme: (theme: "light" | "dark" | "system") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** 程序菜单（全局导航栏）是否被完全隐藏 */
  navHidden: boolean;
  toggleNavHidden: () => void;
  /** 窗口是否已最大化 / 全屏：决定「窗口」菜单里还原与最大化哪一项可用 */
  windowMaximized: boolean;
  openSettings: (key?: SettingsKey) => void;
  isLoggedIn: boolean;
  logout: () => void;
  navItems: NavItem[];
}
