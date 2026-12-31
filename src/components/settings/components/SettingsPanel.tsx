/**
 * 设置面板的页面头：标题 + 一句副题（图二/图三语言）。
 *
 * 内容区第一屏就是这一页的名字和一句话说明，不套容器或图标，
 * 标题左侧对齐正文；组与组之间统一 32px 留白。
 */
export default function SettingsPanel({
  title,
  desc,
  actions,
  children,
}: {
  title: string
  desc?: string
  /** 标题右侧的操作（例如「自定义模型」） */
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <header className="mb-7 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-[22px] font-semibold leading-7 tracking-[-0.01em] text-(--color-text-primary)">
            {title}
          </h2>
          {desc ? (
            <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-(--color-text-secondary)">
              {desc}
            </p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0 pt-1">{actions}</div> : null}
      </header>
      <div className="flex flex-col gap-7">{children}</div>
    </div>
  )
}
