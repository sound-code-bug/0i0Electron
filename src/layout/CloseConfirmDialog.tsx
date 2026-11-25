import { useEffect, useRef, useState } from 'react'
import { LogOut, PanelBottom } from 'lucide-react'

/**
 * 关闭确认弹窗——站酷高赞作品风格的玻璃拟态弹窗。
 *
 * 参考站酷近一年高赞桌面端弹窗的共性（兰亭妙微对站酷趋势的整理）：
 * 玻璃拟态面板 + 顶部品牌光晕 + 图标呼吸光斑 + 按钮微交互。
 * 沿用项目 ConfirmDialog 的蒙层约定：不压暗整屏，靠描边投影浮出；
 * 点蒙层 / Esc 仅关闭弹窗，不执行任何行为——只有点按钮才会触发对应事件。
 *
 * 三个出口：
 * - 最小化到托盘（主推，实心品牌色按钮）
 * - 直接退出（描边按钮，hover 转危险色）
 * - 记住选择：写入设置 closeBehavior，之后点关闭直接执行不再询问
 */

interface CloseConfirmDialogProps {
  open: boolean
  /** 仅关闭弹窗：点蒙层 / Esc 时触发，不执行任何行为 */
  onClose: () => void
  /** 最小化到托盘 */
  onMinimize: () => void
  /** 真正退出应用 */
  onQuit: () => void
  /** 记住选择（behavior: 'minimize' | 'quit'） */
  onRemember: (behavior: 'minimize' | 'quit') => void
}

export default function CloseConfirmDialog({
  open,
  onClose,
  onMinimize,
  onQuit,
  onRemember,
}: CloseConfirmDialogProps) {
  const [remember, setRemember] = useState(false)
  const rememberRef = useRef(false)
  rememberRef.current = remember

  // Esc 只关闭弹窗，不执行任何行为
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const finish = (behavior: 'minimize' | 'quit') => {
    if (rememberRef.current) onRemember(behavior)
    if (behavior === 'quit') onQuit()
    else onMinimize()
  }

  return (
    <div
      // 弹窗挂在顶栏（-webkit-app-region: drag 拖动区）内部：不加 no-drag 时
      // 按钮点击会被窗口拖动吞掉，看起来像「弹窗点不动」。
      className="app-dialog-backdrop [-webkit-app-region:no-drag] fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="关闭 0i0"
        onClick={(e) => e.stopPropagation()}
        className="animate-page-enter relative w-full max-w-[420px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/85 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl"
      >
        {/* 顶部品牌光晕：玻璃拟态弹窗的标志性高光，指向性告诉用户这是一个重要决策 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-70"
          style={{
            background:
              'radial-gradient(120% 90% at 50% -20%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 68%)',
          }}
        />

        <div className="relative flex flex-col items-center px-6 pb-5 pt-7 text-center">
          {/* 图标 + 呼吸光斑 */}
          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute inset-0 -z-10 animate-pulse rounded-2xl bg-(--color-accent)/12 blur-md"
            />
            <span className="grid size-12 place-items-center rounded-2xl border border-(--color-border) bg-(--color-bg-primary) text-(--color-accent)">
              <LogOut className="size-5" strokeWidth={1.8} />
            </span>
          </div>

          <h3 className="mt-4 text-[16px] font-semibold leading-6 text-(--color-text-primary)">
            关闭 0i0
          </h3>
          <p className="mt-1.5 max-w-[300px] text-[12.5px] leading-relaxed text-(--color-text-secondary)">
            最小化到托盘后消息仍然照常接收，下次从任务栏托盘图标一键回到对话。
          </p>

          {/* 双主按钮：左主推 / 右次选，80-150ms 按压反馈 */}
          <div className="mt-6 grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={() => finish('minimize')}
              className="group flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-(--color-accent-strong) text-[13px] font-semibold text-(--color-accent-fg) transition-all outline-none hover:opacity-92 focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 active:scale-[0.97]"
            >
              <PanelBottom className="size-4 transition-transform group-hover:-translate-y-px" />
              最小化到托盘
            </button>
            <button
              type="button"
              onClick={() => finish('quit')}
              className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-(--color-border) bg-(--color-bg-primary) text-[13px] font-medium text-(--color-text-primary) transition-all outline-none hover:border-red-500/40 hover:bg-red-500/8 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-(--color-accent)/40 dark:hover:text-red-400 active:scale-[0.97]"
            >
              <LogOut className="size-4" />
              直接退出
            </button>
          </div>

          {/* 记住选择：语义化 checkbox，点击区覆盖整行 */}
          <label className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 text-[12px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-3.5 cursor-pointer accent-(--color-accent)"
            />
            记住我的选择，下次不再询问
          </label>
        </div>
      </div>
    </div>
  )
}
