import { useState } from 'react'
import { ChevronDown, CircleHelp, Headphones, Loader2, MessageSquarePlus, Send } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import ClickableRow from './ClickableRow'
import { submitFeedback } from '@/services/api/client-settings'
import type { SettingsPanelProps } from '../useSettings'

/** 常见问题（本地静态数据） */
const FAQS = [
  { q: '如何修改登录密码？', a: '进入「安全中心」-「修改密码」，按提示完成身份验证后即可重置。' },
  { q: '积分与会员如何使用？', a: '充值积分可用于调用高级模型；会员权益可在「账户管理」-「会员中心」查看与续费。' },
  { q: '如何导出我的对话数据？', a: '前往「数据管理」，点击「导出对话记录」即可生成 JSON 备份文件。' },
  { q: '我的数据存储在哪里？', a: '应用数据默认保存在本地设备，重要内容请定期导出备份以防丢失。' },
]

/** 帮助与反馈面板：常见问题 + 意见反馈表单 */
export default function HelpPanel({ notify }: SettingsPanelProps) {
  /** 当前展开的 FAQ 序号（-1 表示全部收起） */
  const [openIndex, setOpenIndex] = useState(-1)
  /** 反馈内容 */
  const [content, setContent] = useState('')
  /** 反馈分类 */
  const [category, setCategory] = useState('功能建议')
  const [submitting, setSubmitting] = useState(false)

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
    <SettingsPanel icon={<CircleHelp className="size-5" />} title="帮助与反馈" desc="使用指南、常见问题与意见反馈">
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
    </SettingsPanel>
  )
}
