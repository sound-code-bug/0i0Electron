import {
  AudioLines,
  CircleHelp,
  Cpu,
  Database,
  FolderLock,
  Laptop,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

/**
 * 设置项标识。
 *
 * 2026-12-31 按用户确认拆页：账户、通用、电脑使用、文件系统访问权限、
 * 权限、语音、模型、数据与记忆、帮助与反馈。
 * 不要设备 / 浏览器 / 连接器 / 钱包 / 安全存储 / 消息渠道页。
 */
export type SettingsKey =
  | 'account'
  | 'system'
  | 'computer'
  | 'filesystem'
  | 'permissions'
  | 'voice'
  | 'models'
  | 'data'
  | 'help'

/** 侧边菜单配置：9 项平铺，不分组 */
export type SettingsMenuItem = {
  key: SettingsKey
  label: string
  icon: React.ElementType
}

export const SETTINGS_MENU: SettingsMenuItem[] = [
  { key: 'account', label: '账户', icon: UserRound },
  { key: 'system', label: '通用', icon: Settings },
  { key: 'computer', label: '电脑使用', icon: Laptop },
  { key: 'filesystem', label: '文件系统访问权限', icon: FolderLock },
  { key: 'permissions', label: '权限', icon: ShieldCheck },
  { key: 'voice', label: '语音', icon: AudioLines },
  { key: 'models', label: '模型', icon: Cpu },
  { key: 'data', label: '数据与记忆', icon: Database },
  { key: 'help', label: '帮助与反馈', icon: CircleHelp },
]

/** 语言选项 */
export const LANGUAGE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
] as const

/** 字体大小选项 */
export const FONT_SIZE_OPTIONS = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
] as const

/** 模型选项 */
export const MODEL_OPTIONS = [
  { value: 'fast', label: '极速模型', desc: '响应快，适合日常对话' },
  { value: 'balanced', label: '均衡模型', desc: '速度与质量兼顾（默认）' },
  { value: 'premium', label: '高级模型', desc: '质量最佳，消耗更多积分' },
] as const

/** 最大输出长度选项 */
export const MAX_TOKENS_OPTIONS = [
  { value: 1024, label: '短篇 1K' },
  { value: 2048, label: '标准 2K' },
  { value: 4096, label: '长篇 4K' },
] as const

