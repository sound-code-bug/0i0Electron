import { Image as ImageIcon } from 'lucide-react'

interface Props {
  onSelectPrompt: (prompt: string) => void
}

const SUGGESTED_PROMPTS = [
  '雨夜的东京街头，霓虹灯倒映在湿漉漉的柏油路上',
  '黄昏的海边，一个女孩坐在旧木船上望向远方',
  '赛博朋克风格的书房，全息投影悬浮在空中',
]

export default function EmptyState({ onSelectPrompt }: Props) {
  return (
    <div className="flex h-full max-h-[75%] flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-(--color-surface-muted)">
        <ImageIcon className="size-6 text-(--color-text-secondary)" />
      </div>
      <p className="text-[14px] font-medium">开始你的第一次生成</p>
      <p className="mt-1.5 max-w-[320px] text-[12px] leading-relaxed text-(--color-text-secondary)">
        在左侧输入提示词，选择比例和风格，点击生成即可看到画面
      </p>

      <div className="mt-8 w-full max-w-md">
        <p className="mb-3 text-left text-[10.5px] font-semibold uppercase tracking-[0.14em] text-(--color-text-secondary)">
          试试这些
        </p>
        <div className="grid grid-cols-1 gap-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectPrompt(prompt)}
              className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/50 px-3.5 py-2.5 text-left text-[11.5px] leading-relaxed text-(--color-text-secondary) transition-all hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
