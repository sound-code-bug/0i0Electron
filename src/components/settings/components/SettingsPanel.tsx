/**
 * 设置面板的页面头：标题 + 说明。
 *
 * 参照 Codex / ChatGPT 的设置：内容区第一屏就是这一页的名字和一句话说明，
 * 不再套一层容器或图标，标题左侧对齐正文。
 */
export default function SettingsPanel({
  title,
  desc,
  actions,
  children,
}: {
  title: string
  desc?: string
  /** 标题右侧的操作（例如「恢复默认」） */
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <header className="mb-7 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-(--color-text-primary)">
            {title}
          </h2>
          {desc ? (
            <p className="mt-1.5 max-w-[60ch] text-[12.5px] leading-relaxed text-(--color-text-secondary)">
              {desc}
            </p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </header>
      <div className="flex flex-col gap-7">{children}</div>
    </div>
  )
}
