/**
 * 换模型分隔条。
 *
 * 对齐时间分隔条的版式：居中一行灰字，两侧各一条细线，不套气泡、不带头像。
 * 例：———— DeepSeek V3.2 切换到 Claude Sonnet 5.5 · 正在同步上下文 ————
 */
export default function ModelSwitchNotice({
  text,
  tone = 'info',
}: {
  text: string
  /** error 用于「切换后首轮失败」 */
  tone?: 'info' | 'error'
}) {  return (
    <div className="flex items-center gap-3 px-5 py-2" role="note">
      <span className="h-px flex-1 bg-(--dlg-border)" aria-hidden="true" />
      <span
        className={`shrink-0 text-[11px] ${
          tone === 'error' ? 'text-red-400' : 'text-(--dlg-text-muted)'
        }`}
      >
        {text}
      </span>
      <span className="h-px flex-1 bg-(--dlg-border)" aria-hidden="true" />
    </div>
  )
}
