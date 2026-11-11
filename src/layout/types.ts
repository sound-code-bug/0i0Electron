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
  theme: "light" | "dark";
  applyTheme: (theme: "light" | "dark") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** 程序菜单（全局导航栏）是否被完全隐藏 */
  navHidden: boolean;
  toggleNavHidden: () => void;
  openSettings: (key?: SettingsKey) => void;
  isLoggedIn: boolean;
  logout: () => void;
  navItems: NavItem[];
}
