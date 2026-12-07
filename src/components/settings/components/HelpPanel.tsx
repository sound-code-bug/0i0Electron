import { useEffect, useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  Headphones,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  ScrollText,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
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

/** 常见问题（本地静态数据） */
const FAQS = [
  { q: '如何修改登录密码？', a: '进入「账户」-「登录与安全」-「修改密码」，按提示完成身份验证后即可重置。' },
  {
    q: '积分与会员如何使用？',
    a: '充值积分可用于调用高级模型；会员权益与余额在「账户」页顶部和「积分充值」页可以看到。',
  },
  { q: '如何导出我的对话数据？', a: '前往「数据与记忆」，点击「导出设置数据」即可生成 JSON 备份文件。' },
  { q: '我的数据存储在哪里？', a: '应用数据默认保存在本地设备，重要内容请定期导出备份以防丢失。' },
  { q: '怎么接入自己的模型？', a: '前往「模型」，选一家供应商填地址与 API Key，或用「自定义配置」接任意兼容接口；填完可以点「测试连接」确认能通。' },
]

/** 帮助与反馈面板：常见问题 + 意见反馈 + 客服 + 版本与协议 */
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

  const handleOpenDoc = (name: string) => () => notify(`${name}全文即将开放阅读，敬请期待`)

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
    <SettingsPanel title="帮助与反馈" desc="常见问题、意见反馈、版本与协议">
      {/* 应用信息卡：原来「关于」那一屏的头部 */}
      <div className="mb-1 flex items-center gap-4 rounded-[10px] border border-(--color-border) bg-(--color-bg-primary) p-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent)">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-(--color-text-primary)">0i0</div>
          <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">
            版本 v{appVersion || '—'}
            {BUILD_DATE ? ` · 构建于 ${BUILD_DATE}` : ''}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-(--color-text-secondary)">
            沉浸式剧情互动创作平台，让每个人都能轻松创作与体验精彩故事。
          </div>
        </div>
      </div>

      <SettingGroup title="常见问题">
        {FAQS.map((item, index) => {
          const open = openIndex === index
          return (
            <div key={item.q} className="divide-y divide-(--color-border)">
              <button
                type="button"
                onClick={() => setOpenIndex(open ? -1 : index)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
              >
                <span className="min-w-0 flex-1 text-sm text-(--color-text-primary)">{item.q}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-(--color-text-secondary) transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                />
              </button>
              {open && (
                <div className="animate-page-enter px-4 pb-4 pt-1 text-xs leading-relaxed text-(--color-text-secondary)">
                  {item.a}
                </div>
              )}
            </div>
          )
        })}
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="意见反馈">
          <div className="p-4">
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
                  className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] transition-colors ${
                    category === item
                      ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                      : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-text-primary)'
                  }`}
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
              className="w-full resize-none rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className={`text-[11px] ${content.length >= 480 ? 'text-red-500' : 'text-(--color-text-secondary)'}`}>
                {content.length}/500
              </span>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:opacity-50"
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
      </div>

      <div className="mt-5">
        <SettingGroup title="联系客服">
          <ClickableRow
            icon={<Headphones className="size-4" />}
            label="在线客服"
            desc="工作日 9:00-21:00 在线响应"
            value="已接入"
            onClick={() => notify('正在为你接入人工客服，请稍候…')}
          />
        </SettingGroup>
      </div>

      {/* 版本与协议：原「关于」页的内容 */}
      <div className="mt-5">
        <SettingGroup title="版本与协议">
          <ClickableRow
            icon={<RefreshCw className="size-4" />}
            label="检查更新"
            desc="查看当前版本与可用更新"
            value={`v${appVersion || '—'}`}
            onClick={handleCheckUpdate}
          />
          <ClickableRow
            icon={<BookOpen className="size-4" />}
            label="用户协议"
            desc="使用本应用前请仔细阅读"
            onClick={handleOpenDoc('用户协议')}
          />
          <ClickableRow
            icon={<ShieldCheck className="size-4" />}
            label="隐私政策"
            desc="了解数据收集与保护方式"
            onClick={handleOpenDoc('隐私政策')}
          />
          <ClickableRow
            icon={<ScrollText className="size-4" />}
            label="开源许可"
            desc="查看第三方开源组件许可"
            onClick={handleOpenDoc('开源许可')}
          />
          <ClickableRow
            icon={<Star className="size-4" />}
            label="给应用评分"
            desc="你的评价是我们前进的动力"
            onClick={() => notify('感谢支持！评分入口即将开放，敬请期待')}
          />
        </SettingGroup>
      </div>
    </SettingsPanel>
  )
}
