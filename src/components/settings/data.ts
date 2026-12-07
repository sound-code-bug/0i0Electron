import {
  CircleHelp,
  Cpu,
  Database,
  Settings,
  UserRound,
} from 'lucide-react'

/**
 * 设置项标识。
 *
 * 菜单从 9 项收到 5 项：安全、隐私并进「账户」，记忆并进「数据」，
 * 关于并进「帮助与反馈」。这些页原来各只有 4~6 行，单开一屏太空。
 */
export type SettingsKey = 'account' | 'system' | 'models' | 'data' | 'help'

/** 侧边菜单配置：5 项一屏放得下，不再分组 */
export type SettingsMenuItem = {
  key: SettingsKey
  label: string
  icon: React.ElementType
}

export const SETTINGS_MENU: SettingsMenuItem[] = [
  { key: 'account', label: '账户', icon: UserRound },
  { key: 'system', label: '通用', icon: Settings },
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

/** 当前账户信息（脱敏展示） */
export const ACCOUNT_INFO = {
  nickname: '青竹客',
  id: '12345678',
  phone: '138****5678',
  email: 'qzk***@example.com',
  member: '年度会员',
  memberExpire: '2026-12-31',
}
