import {
  Brain,
  CircleHelp,
  Database,
  Info,
  Lock,
  Mic2,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

/** 设置项标识 */
export type SettingsKey =
  | 'system'
  | 'account'
  | 'memory'
  | 'voice'
  | 'data'
  | 'security'
  | 'privacy'
  | 'help'
  | 'about'

/** 侧边菜单配置：按展示顺序排列 */
export const SETTINGS_MENU: { key: SettingsKey; label: string; icon: React.ElementType }[] = [
  { key: 'system', label: '系统设置', icon: Settings },
  { key: 'account', label: '账户管理', icon: UserRound },
  { key: 'memory', label: '记忆', icon: Brain },
  { key: 'voice', label: '本地语音', icon: Mic2 },
  { key: 'data', label: '数据管理', icon: Database },
  { key: 'security', label: '安全中心', icon: ShieldCheck },
  { key: 'privacy', label: '隐私设置', icon: Lock },
  { key: 'help', label: '帮助与反馈', icon: CircleHelp },
  { key: 'about', label: '关于我们', icon: Info },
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
