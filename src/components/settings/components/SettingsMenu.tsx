import { Search } from 'lucide-react'

import { SETTINGS_MENU, type SettingsKey } from '../data'

/**
 * 设置项关键词索引：搜索时按设置项（而不是只按页名）匹配，
 * 点结果跳转到对应设置页。新增设置项时在这里补一条，
 * keywords 写用户可能搜的说法（功能名 + 同义词），label 写页内原名。
 */
interface SettingsSearchEntry {
  /** 所在设置页 */
  key: SettingsKey
  /** 设置项名称（与页内文案一致） */
  label: string
  /** 搜索关键词（空格分隔，含同义词） */
  keywords: string
}

const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  // 账户
  { key: 'account', label: '编辑资料', keywords: '头像 昵称 个人资料 性别' },
  { key: 'account', label: '手机号', keywords: '手机 绑定 换绑 登录' },
  { key: 'account', label: '绑定邮箱', keywords: '邮箱 邮件 找回密码' },
  { key: 'account', label: '微信 ClawBot', keywords: '微信 绑定 解绑 clawbot' },
  { key: 'account', label: '微信对话角色', keywords: '微信 角色 智能体' },
  { key: 'account', label: '修改密码', keywords: '密码 登录 安全 改密' },
  // 通用
  { key: 'system', label: '主题模式', keywords: '主题 深色 浅色 明亮 黑暗 跟随系统 外观 模式' },
  { key: 'system', label: '主题颜色', keywords: '主题颜色 颜色 强调色 绿色 蓝色 紫色 粉色 橙色 红色 黄色 青色' },
  { key: 'system', label: '语言', keywords: '语言 中文 简体中文 language' },
  { key: 'system', label: '字体大小', keywords: '字体 字号 文字大小' },
  { key: 'system', label: '减弱动效', keywords: '动效 动画 减少动画' },
  { key: 'system', label: '发送键', keywords: '发送 enter 回车 ctrl 换行 输入' },
  { key: 'system', label: '关闭窗口行为', keywords: '关闭 退出 最小化 托盘 窗口' },
  { key: 'system', label: '开机运行', keywords: '开机 运行 自启 启动 登录项' },
  { key: 'system', label: '保持唤醒', keywords: '唤醒 息屏 休眠 睡眠 防休眠' },
  { key: 'system', label: '全局快捷键', keywords: '快捷键 热键 ctrl shift 显示 隐藏 窗口' },
  { key: 'system', label: '显示托盘图标', keywords: '托盘 图标 系统托盘' },
  { key: 'system', label: '最小化到托盘', keywords: '最小化 托盘 任务栏' },
  { key: 'system', label: '自动检查更新', keywords: '更新 自动更新 版本 升级' },
  { key: 'system', label: '系统通知', keywords: '通知 推送 提醒' },
  { key: 'system', label: '剧情更新推送', keywords: '剧情 推送 角色发布 通知' },
  { key: 'system', label: '消息内容预览', keywords: '通知 预览 锁屏 内容' },
  { key: 'voice', label: '接通后自动打开麦克风', keywords: '语音通话 麦克风 开麦 自动' },
  { key: 'voice', label: '接通后自动打开扬声器', keywords: '语音通话 扬声器 字幕 声音' },
  { key: 'voice', label: '朗读音色', keywords: '音色 声音 tts 朗读 试听' },
  { key: 'voice', label: '语音语速', keywords: '语速 速度 朗读' },
  { key: 'voice', label: '应用到普通语音回复', keywords: '语音条 语音回复 音色 语速' },
  { key: 'voice', label: '消息提示音', keywords: '提示音 声音 通知音 铃声' },
  // 电脑使用
  { key: 'computer', label: '终端审批', keywords: '终端 命令 审批 最大权限 自动放行' },
  { key: 'computer', label: '允许查看本机画面', keywords: '本机画面 截图 私人图片 屏幕' },
  { key: 'computer', label: '虚拟生命', keywords: '虚拟生命 主动消息 动态' },
  { key: 'computer', label: '允许访问电脑', keywords: '电脑访问 允许访问电脑 全局' },
  { key: 'computer', label: '管理员模式', keywords: '管理员 权限 uac 提权' },
  // 文件系统访问权限
  { key: 'filesystem', label: '文件读取', keywords: '文件 读取 文件系统 访问' },
  { key: 'filesystem', label: '文件写入', keywords: '文件 写入 修改 删除 文件系统' },
  { key: 'filesystem', label: '被阻止的文件夹', keywords: '阻止 文件夹 禁止访问 黑名单' },
  // 权限（敏感权限全局）
  { key: 'permissions', label: '敏感权限', keywords: '权限 敏感 管理员权限 终端 桌面控制 摄像头 执行' },
  { key: 'permissions', label: '会话最大权限授权', keywords: '最大权限 授权 撤销 会话' },
  // 模型
  { key: 'models', label: '默认智能体', keywords: '默认 角色 智能体 agent' },
  { key: 'models', label: '模型供应商', keywords: '模型 供应商 api key 密钥 自定义' },
  { key: 'models', label: '自定义模型', keywords: '自定义 模型 接口 地址 key' },
  { key: 'models', label: '温度', keywords: '温度 temperature 随机性' },
  { key: 'models', label: '最大输出长度', keywords: '输出 长度 token max' },
  // 数据与记忆
  { key: 'data', label: '导出设置数据', keywords: '导出 备份 json 下载' },
  { key: 'data', label: '导入设置', keywords: '导入 恢复 json 备份' },
  { key: 'data', label: '打开数据目录', keywords: '数据目录 文件夹 userData 路径' },
  { key: 'data', label: '清理缓存', keywords: '缓存 清理 空间' },
  { key: 'data', label: '清除历史记录', keywords: '历史 对话 删除 清除' },
  { key: 'data', label: '恢复默认设置', keywords: '恢复 默认 重置 初始化' },
  { key: 'data', label: '云端记忆', keywords: '记忆 云端 长期记忆 清空' },
  { key: 'data', label: '本地记忆', keywords: '记忆 本地 笔记 obsidian 清空' },
  // 帮助与反馈
  { key: 'help', label: '常见问题', keywords: '帮助 faq 问题' },
  { key: 'help', label: '意见反馈', keywords: '反馈 建议 投诉' },
  { key: 'help', label: '检查更新', keywords: '更新 版本 升级 检查' },
]

const PAGE_LABEL: Record<SettingsKey, string> = Object.fromEntries(
  SETTINGS_MENU.map((item) => [item.key, item.label]),
) as Record<SettingsKey, string>

/**
 * 侧边导航：无搜索时菜单平铺；有搜索时列出匹配的设置项，
 * 点任意一条跳转到它所在的设置页。
 */
export default function SettingsMenu({
  activeKey,
  onSelect,
  search = '',
}: {
  activeKey: SettingsKey
  onSelect: (key: SettingsKey) => void
  search?: string
}) {
  const query = search.trim().toLowerCase()

  if (query) {
    const matches = SETTINGS_SEARCH_INDEX.filter(
      (entry) =>
        entry.label.toLowerCase().includes(query) ||
        entry.keywords.toLowerCase().includes(query) ||
        PAGE_LABEL[entry.key].toLowerCase().includes(query),
    )

    if (matches.length === 0) {
      return (
        <div className="flex flex-col items-center gap-1.5 px-5 py-12 text-center">
          <Search className="size-4 text-(--color-text-muted)" aria-hidden="true" />
          <p className="text-[12px] text-(--color-text-muted)">没有匹配的设置项</p>
        </div>
      )
    }

    return (
      <nav className="flex flex-col gap-1 px-3" aria-label="搜索结果">
        {matches.map((entry) => {
          const active = entry.key === activeKey
          return (
            <button
              key={`${entry.key}:${entry.label}`}
              type="button"
              onClick={() => onSelect(entry.key)}
              className={`settings-nav-item flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[13.5px] ${
                active ? 'is-active font-medium' : ''
              }`}
            >
              <span className="min-w-0 truncate">{entry.label}</span>
              <span className="shrink-0 text-[11px] text-(--color-text-muted)">
                {PAGE_LABEL[entry.key]}
              </span>
            </button>
          )
        })}
      </nav>
    )
  }

  return (
    <nav className="flex flex-col gap-1 px-3">
      {SETTINGS_MENU.map(({ key, label, icon: Icon }) => {
        const active = key === activeKey
        return (
          <button
            key={key}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelect(key)}
            className={`settings-nav-item flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-[13.5px] ${
              active ? 'is-active font-medium' : ''
            }`}
          >
            <Icon className="size-[18px] shrink-0" strokeWidth={1.7} />
            <span className="truncate">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
