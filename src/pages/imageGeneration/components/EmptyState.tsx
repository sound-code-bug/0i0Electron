import { Image as ImageIcon } from 'lucide-react'

interface Props {
  onSelectPrompt: (prompt: string) => void
  /** 已有历史记录时，文案改成「选一张看看」而不是「开始第一次生成」 */
  hasHistory?: boolean
}

export default function EmptyState({ onSelectPrompt, hasHistory = false }: Props) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-(--color-surface-muted)">
        <ImageIcon className="size-6 text-(--color-text-secondary)" />
      </div>
      <p className="text-[14px] font-medium">
        {hasHistory ? '选一张历史记录看看' : '开始你的第一次生成'}
      </p>
      <p className="mt-1.5 max-w-[320px] text-[12px] leading-relaxed text-(--color-text-secondary)">
        {hasHistory
          ? '点底部任意一张缩略图就能切换查看，或直接在左侧输入新的提示词'
          : '在左侧输入提示词，选择比例和风格，点击生成即可看到画面'}
      </p>
    </div>
  )
}
