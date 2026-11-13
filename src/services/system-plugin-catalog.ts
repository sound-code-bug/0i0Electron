/**
 * 系统插件目录：默认能力插件（客户端工具组）。
 *
 * key 必须和 dialogue-toolset.ts 里的工具组名一致，关闭后才能真的
 * 从下发给模型的工具列表里移除；interaction 是常驻交互工具，单独匹配。
 *
 * 这里只展示需要用户管理的插件；终端、平台数据、脚本、出图等内置能力
 * 不在此页展示，但仍然由 Agent 按需使用。
 */
export interface SystemPluginCategory {
  key: string
  label: string
}

export interface SystemPluginMeta {
  key: string
  label: string
  description: string
  tools: string[]
  category: string
  /** 是否默认开启（目前系统插件全部默认开启） */
  defaultEnabled: boolean
}

export const SYSTEM_PLUGIN_CATEGORIES: SystemPluginCategory[] = [
  { key: 'all', label: '全部' },
  { key: 'web', label: '页面与浏览器' },
  { key: 'desktop', label: '桌面与文件' },
  { key: 'content', label: '内容与记忆' },
  { key: 'platform', label: '平台与角色' },
  { key: 'automation', label: '自动化' },
]

export const SYSTEM_PLUGINS: SystemPluginMeta[] = [
  {
    key: 'desktopControl',
    label: '桌面控制',
    description: '观察屏幕、移动鼠标、点击和输入原生应用；开始后顶部显示操作状态，可随时急停。',
    tools: [
      'desktop_control_start',
      'desktop_windows',
      'desktop_focus',
      'desktop_observe',
      'desktop_act',
      'desktop_wait',
    ],
    category: 'automation',
    defaultEnabled: true,
  },
  {
    key: 'browser',
    label: '浏览器控制',
    description: '打开网页、读取页面、点击/输入/填写表单，适合登录、查资料和后台操作。',
    tools: ['open_webpage', 'browser_search', 'browser_read', 'browser_click', 'browser_type'],
    category: 'web',
    defaultEnabled: true,
  },
  {
    key: 'desktopGui',
    label: '桌面界面操作',
    description: '截图、找窗口、激活窗口、鼠标点击、键盘输入；可操作微信等桌面软件。',
    tools: ['desktop_control', 'computer_use'],
    category: 'desktop',
    defaultEnabled: true,
  },
  {
    key: 'desktopFiles',
    label: '本地文件',
    description: '列目录、搜索、读取、写入、解析文档；支持本地盘和 UNC 路径。',
    tools: ['desktop_list_dir', 'desktop_read_file', 'desktop_write_file', 'desktop_search_files'],
    category: 'desktop',
    defaultEnabled: true,
  },
  {
    key: 'wechatGateway',
    label: '微信网关',
    description: '查看绑定/轮询状态、列出近期会话、发送微信消息；需要 iLink 绑定。',
    tools: ['wechat_gateway_status', 'wechat_gateway_list_chats', 'wechat_gateway_send'],
    category: 'platform',
    defaultEnabled: true,
  },
  {
    key: 'memory',
    label: '记忆读写',
    description: '读写本地记忆笔记、保存 Agent 学习记录，配合记忆页和脑区使用。',
    tools: ['read_local_memory', 'write_local_memory', 'save_agent_learning'],
    category: 'content',
    defaultEnabled: true,
  },
  {
    key: 'schedule',
    label: '定时任务',
    description: '创建、查看、暂停和取消后台定时任务。',
    tools: ['create_scheduled_task', 'list_scheduled_tasks', 'resolve_scheduled_task'],
    category: 'automation',
    defaultEnabled: true,
  },
  {
    key: 'personal',
    label: '角色互动',
    description: '更新人格/灵魂设定、串门留言、拜访其他角色、读取角色信息。',
    tools: ['update_self_soul', 'list_visit_targets', 'leave_visit', 'read_visits'],
    category: 'platform',
    defaultEnabled: true,
  },
]

const STORAGE_KEY = '0i0.system-plugins.disabled.v1'
const KNOWN_KEYS = new Set(SYSTEM_PLUGINS.map((plugin) => plugin.key))

export function getDisabledSystemPlugins(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    const list = Array.isArray(parsed) ? parsed.map(String) : []
    // 已从页面移除的插件不再保留关闭状态，避免隐藏后无法重新开启。
    return new Set(list.filter((key) => KNOWN_KEYS.has(key)))
  } catch {
    return new Set()
  }
}

export function isSystemPluginEnabled(key: string): boolean {
  return !getDisabledSystemPlugins().has(key)
}

export function setSystemPluginEnabled(key: string, enabled: boolean): void {
  if (typeof localStorage === 'undefined') return
  const disabled = getDisabledSystemPlugins()
  if (enabled) disabled.delete(key)
  else disabled.add(key)
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...disabled]))
}
