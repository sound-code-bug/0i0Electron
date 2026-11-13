import {
  Bot,
  Brain,
  CircleHelp,
  Database,
  Info,
  Lock,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

/** 设置项标识 */
export type SettingsKey =
  | 'system'
  | 'plugins'
  | 'account'
  | 'memory'
  | 'data'
  | 'security'
  | 'privacy'
  | 'help'
  | 'about'

/** 侧边菜单配置：分组展示，标签尽量短 */
export type SettingsMenuItem = {
  key: SettingsKey
  label: string
  icon: React.ElementType
}

export const SETTINGS_MENU_GROUPS: { label: string; items: SettingsMenuItem[] }[] = [
  {
    label: '账号',
    items: [
      { key: 'account', label: '账户', icon: UserRound },
      { key: 'security', label: '安全', icon: ShieldCheck },
      { key: 'privacy', label: '隐私', icon: Lock },
    ],
  },
  {
    label: '偏好',
    items: [
      { key: 'system', label: '通用', icon: Settings },
      { key: 'plugins', label: '插件与能力', icon: Bot },
      { key: 'memory', label: '记忆', icon: Brain },
      { key: 'data', label: '数据', icon: Database },
    ],
  },
  {
    label: '更多',
    items: [
      { key: 'help', label: '帮助与反馈', icon: CircleHelp },
      { key: 'about', label: '关于', icon: Info },
    ],
  },
]

/** 扁平列表：兼容仍按顺序遍历的调用方 */
export const SETTINGS_MENU: SettingsMenuItem[] = SETTINGS_MENU_GROUPS.flatMap(
  (group) => group.items,
)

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
