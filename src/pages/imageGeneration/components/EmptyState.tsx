import { Image as ImageIcon } from 'lucide-react'

interface Props {
  onSelectPrompt: (prompt: string) => void
  /** 已有历史记录时，文案改成「选一张看看」而不是「开始第一次生成」 */
  hasHistory?: boolean
}

export default function EmptyState({ onSelectPrompt, hasHistory = false }: Props) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-(--color-surface-muted)">
        <ImageIcon className="size-6 text-(--color-text-secondary)" />
      </div>
      <p className="text-[15px] font-semibold text-(--color-text-primary)">
        {hasHistory ? '选一张历史记录看看' : '开始你的第一次生成'}
      </p>
      <p className="mt-1.5 max-w-[320px] text-[12px] leading-relaxed text-(--color-text-secondary)">
        {hasHistory
          ? '在下方输入框继续描述新的画面，或从历史记录中重新生成'
          : '在下方输入提示词，选择比例和风格，点击发送即可看到画面'}
      </p>
    </div>
  )
}
