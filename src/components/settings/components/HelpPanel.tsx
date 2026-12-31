import { useEffect, useState } from 'react'
import {
  ChevronDown,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import ClickableRow from './ClickableRow'
import { submitFeedback } from '@/services/api/client-settings'
import { checkUpdateNow, type UpdateCheckOutcome } from '@/components/update'
import type { SettingsPanelProps } from '../useSettings'

/** 构建期注入的版本与打包日期（浏览器预览等无主进程场景的兜底值） */
const BUILD_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
const BUILD_DATE = typeof __APP_BUILD_DATE__ === 'string' ? __APP_BUILD_DATE__ : ''

/** 常见问题（本地静态数据，与当前版本功能保持一致） */
const FAQS = [
  {
    q: '如何修改登录密码？',
    a: '进入「账户」-「登录与安全」-「修改密码」，按提示完成验证后即可重置。',
  },
  {
    q: '积分如何使用？',
    a: '对话、生图、语音等调用会按模型消耗积分，余额在账户信息和「积分充值」页可以看到；每轮消耗会在消息下方显示。',
  },
  {
    q: '如何备份或恢复我的设置？',
    a: '前往「数据与记忆」点击「导出设置数据」生成 JSON 备份；恢复时点「导入设置」选择该文件，校验通过并确认后覆盖当前设置。开机运行、托盘等机器相关设置只属于当前电脑，不会随导出/导入迁移。',
  },
  {
    q: '我的数据存储在哪里？',
    a: '设置保存在本机应用数据目录并同步到云端（机器相关设置只存本机）；对话与长期记忆保存在云端，本地记忆笔记保存在本机记忆库。可在「数据与记忆」打开数据目录查看。',
  },
  {
    q: '怎么接入自己的模型？',
    a: '前往「模型」，选一家供应商填地址与 API Key，或用「自定义配置」接任意兼容接口；填完可以点「测试连接」确认能通。自建模型的 Key 只保存在本机。',
  },
  {
    q: '发送键、关闭窗口行为在哪里改？',
    a: '在「通用」：外观可选明亮/黑暗/跟随系统与主题颜色；「应用行为」里有开机运行、保持唤醒、托盘图标、关闭窗口行为与自动检查更新；「快捷键」里发送键可选 Enter 或 Ctrl+Enter（输入法组合选词时回车不会误发），还能开启 Ctrl+Shift+O 全局快捷键显示/隐藏主窗口。',
  },
  {
    q: '语音通话的音色和语速怎么设置？',
    a: '在「通用」-「声音」选择朗读音色与语速，并决定接通后是否自动打开麦克风/扬声器；打开「应用到普通语音回复」后，对话里的新语音条也用同一套音色与语速，已合成的旧语音条不变。',
  },
  {
    q: '关闭自动检查更新后还能更新吗？',
    a: '可以。在「通用」关闭「自动检查更新」后不再自动弹窗，本页下方「检查更新」仍可随时手动检查。',
  },
]

/** 帮助与反馈面板：常见问题 + 意见反馈 + 版本与更新（无客服/协议/评分假入口） */
export default function HelpPanel({ notify }: SettingsPanelProps) {
  /** 当前展开的 FAQ 序号（-1 表示全部收起） */
  const [openIndex, setOpenIndex] = useState(-1)
  /** 反馈内容 */
  const [content, setContent] = useState('')
  /** 反馈分类 */
  const [category, setCategory] = useState('功能建议')
  const [submitting, setSubmitting] = useState(false)
  /** 应用版本（桌面端从主进程取，浏览器预览用构建期值） */
  const [appVersion, setAppVersion] = useState(BUILD_VERSION)

  useEffect(() => {
    window.ipcRenderer
      ?.invoke('app:get-version')
      .then((version: string) => {
        if (typeof version === 'string' && version) setAppVersion(version)
      })
      .catch(() => {
        /* 非桌面环境保持构建期版本 */
      })
  }, [])

  const handleCheckUpdate = async () => {
    if (!window.ipcRenderer) {
      notify('更新功能仅在桌面客户端可用')
      return
    }
    const outcome = await checkUpdateNow()
    if (!outcome) return // 已有更新流程在进行中
    const result = outcome as UpdateCheckOutcome
    if (result.error) {
      notify(`检查更新失败：${result.error}`)
      return
    }
    if (result.update) {
      notify(`发现新版本 v${result.newVersion}，正在打开更新窗口`)
      return
    }
    notify(`当前已是最新版本 v${result.version}`)
  }

  /** 提交反馈（空内容校验 + 成功提示） */
  const handleSubmit = async () => {
    const trimmed = content.trim()
    if (!trimmed) {
      notify('请先填写反馈内容', 'error')
      return
    }
    if (trimmed.length < 5) {
      notify('反馈内容至少需要 5 个字', 'error')
      return
    }
    setSubmitting(true)
    try {
      const result = await submitFeedback({ category, content: trimmed })
      if (result.status === 200) {
        setContent('')
        notify('感谢你的反馈，我们会尽快处理')
      } else {
        notify(result.info || '反馈提交失败，请稍后重试', 'error')
      }
    } catch {
      notify('反馈提交失败，请稍后重试', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SettingsPanel title="帮助与反馈" desc="常见问题、意见反馈、版本与更新">
      {/* 应用信息卡：原来「关于」那一屏的头部 */}
      <div className="settings-feature-card flex items-center gap-4 p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent)">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-(--color-text-primary)">0i0</div>
          <div className="mt-0.5 text-[12px] text-(--color-text-secondary)">
            版本 v{appVersion || '—'}
            {BUILD_DATE ? ` · 构建于 ${BUILD_DATE}` : ''}
          </div>
          <div className="mt-1 text-[12px] leading-relaxed text-(--color-text-secondary)">
            沉浸式剧情互动创作平台，让每个人都能轻松创作与体验精彩故事。
          </div>
        </div>
      </div>

      <SettingGroup title="常见问题">
        {FAQS.map((item, index) => {
          const open = openIndex === index
          return (
            <div key={item.q} className="divide-y divide-(--settings-hairline)">
              <button
                type="button"
                onClick={() => setOpenIndex(open ? -1 : index)}
                className="settings-row flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left"
              >
                <span className="min-w-0 flex-1 text-[14px] font-medium text-(--color-text-primary)">{item.q}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-(--color-text-secondary) transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                />
              </button>
              {open && (
                <div className="animate-page-enter px-5 pb-5 pt-1 text-[12.5px] leading-relaxed text-(--color-text-secondary)">
                  {item.a}
                </div>
              )}
            </div>
          )
        })}
      </SettingGroup>

      <SettingGroup title="意见反馈">
          <div className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <MessageSquarePlus className="size-4 text-(--color-accent)" />
              <span className="text-xs font-medium text-(--color-text-primary)">告诉我们你的想法</span>
            </div>
            <div className="mb-3 flex gap-2">
              {['功能建议', '问题反馈', '内容投诉'].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={`settings-chip ${category === item ? 'is-active' : ''}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={500}
              placeholder="请描述你遇到的问题或建议（5-500 字）"
              rows={4}
              className="settings-input w-full resize-none rounded-[12px] p-3.5 text-[13.5px] leading-relaxed"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className={`text-[11px] ${content.length >= 480 ? 'text-red-500' : 'text-(--color-text-secondary)'}`}>
                {content.length}/500
              </span>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="settings-btn settings-btn-primary"
              >
                {submitting ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Send className="size-3" />
                )}
                {submitting ? '提交中…' : '提交反馈'}
              </button>
            </div>
          </div>
        </SettingGroup>

      {/* 版本与更新：原「关于」页的内容，只留真实可用的检查更新 */}
      <SettingGroup title="版本与更新">
          <ClickableRow
            icon={<RefreshCw className="size-[18px]" />}
            label="检查更新"
            desc="查看当前版本与可用更新"
            value={`v${appVersion || '—'}`}
            onClick={handleCheckUpdate}
          />
        </SettingGroup>
    </SettingsPanel>
  )
}
