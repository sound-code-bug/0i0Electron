import { useEffect, useRef, useState } from 'react'
import { Check, PanelBottom, Power, X } from 'lucide-react'
import exitIllustration from '@/assets/close-dialog/exit-illustration.png'

/**
 * 关闭确认弹窗。
 *
 * 左侧插画 + 标题与提示；底部一行完成选择：左侧勾选「记住我的选择」，
 * 右侧是「最小化」和「直接退出」。
 * - 最小化：留在托盘，后台继续接收消息
 * - 直接退出：停止接收消息并关闭应用
 * 勾选后写入 closeBehavior，下次点关闭直接执行，不再询问。
 * Esc / 点击蒙层 / 右上角关闭只取消本次询问，不执行任何处理。
 */

const TITLE_ID = 'close-confirm-title'
const DESC_ID = 'close-confirm-desc'

interface CloseConfirmDialogProps {
  open: boolean
  /** 仅关闭弹窗：点蒙层 / Esc / 右上角按钮时触发，不执行任何行为 */
  onClose: () => void
  /** 最小化到托盘 */
  onMinimize: () => void
  /** 真正退出应用 */
  onQuit: () => void
  /** 记住选择（behavior: 'minimize' | 'quit'） */
  onRemember: (behavior: 'minimize' | 'quit') => void
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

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

  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

    // 每次重新询问都从「不记住」开始，避免上次的勾选在关闭重开后还留着
    setRemember(false)

    // 先记下触发弹窗的元素，关闭后把焦点还回去
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const dialog = dialogRef.current

    // 默认落在「最小化」上，回车即可确认；不用 autoFocus 是为了
    // 在焦点移进弹窗之前先记录好原来的焦点位置
    dialog
      ?.querySelector<HTMLElement>('[data-autofocus]')
      ?.focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialog) return

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => element.getClientRects().length > 0)
      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }, [open])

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
      className="app-dialog-backdrop close-dialog-scrim [-webkit-app-region:no-drag] fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/45"
      onClick={() => onCloseRef.current()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        aria-describedby={DESC_ID}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="close-dialog-panel relative my-auto w-full max-w-105 overflow-hidden rounded-[18px] border border-(--color-border) bg-(--color-surface-raised) text-left shadow-[0_24px_64px_-16px_rgba(16,24,40,0.28),0_2px_8px_rgba(16,24,40,0.06)] outline-none dark:shadow-[0_28px_72px_-16px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-start gap-4 px-5 pb-4 pt-5">
          {/* 纯装饰插画：留在左侧，含义由右侧标题和底部按钮表达 */}
          <img
            src={exitIllustration}
            alt=""
            aria-hidden="true"
            width={480}
            height={430}
            draggable={false}
            className="h-auto w-28 shrink-0 select-none object-contain"
          />
          <div className="flex min-w-0 flex-1 flex-col justify-center self-stretch">
            <h2
              id={TITLE_ID}
              className="text-[16px] font-semibold leading-6 text-(--color-text-primary)"
            >
              关闭 0i0
            </h2>
            <p
              id={DESC_ID}
              className="mt-1 text-[12.5px] leading-5 text-(--color-text-secondary)"
            >
              选择这次的退出方式
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="取消关闭"
            title="取消关闭 (Esc)"
            className="-mr-1.5 -mt-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-(--color-text-secondary) transition-[color,background-color,transform] duration-150 outline-none hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) focus-visible:ring-2 focus-visible:ring-(--color-accent-strong) active:scale-95"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        </div>

        {/* 底部操作栏：左边记住选择，右边两个操作按钮 */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-(--color-border) bg-(--color-surface-muted)/45 px-5 py-3.5">
          <label
            title="下次点关闭时直接执行本次选择"
            className="group flex w-fit cursor-pointer items-center gap-2 text-[12.5px] leading-[18px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
          >
            <span className="relative grid size-4 shrink-0 place-items-center">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                className="peer size-4 cursor-pointer appearance-none rounded-[5px] border border-(--color-text-secondary) bg-(--color-bg-primary) transition-[background-color,border-color,box-shadow] duration-150 outline-none group-hover:border-(--color-text-primary) checked:border-(--color-accent-strong) checked:bg-(--color-accent-strong) focus-visible:ring-2 focus-visible:ring-(--color-accent-strong) focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-surface-raised)"
              />
              <Check
                aria-hidden="true"
                strokeWidth={3}
                className="pointer-events-none absolute inset-0 m-auto size-3 text-(--color-accent-fg) opacity-0 transition-opacity duration-100 peer-checked:opacity-100"
              />
            </span>
            <span>记住我的选择</span>
          </label>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-autofocus
              title="最小化到托盘"
              onClick={() => finish('minimize')}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-(--color-accent-strong) px-3.5 text-[13px] font-semibold text-(--color-accent-fg) shadow-[0_1px_2px_rgba(21,128,61,0.24)] transition-[filter,transform,box-shadow] duration-150 outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-(--color-accent-strong) focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-surface-raised) active:scale-[0.97]"
            >
              <PanelBottom
                aria-hidden="true"
                className="size-[15px]"
                strokeWidth={2}
              />
              最小化
            </button>
            <button
              type="button"
              onClick={() => finish('quit')}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-(--color-border) bg-(--color-surface-raised) px-3.5 text-[13px] font-medium text-(--color-text-primary) transition-[background-color,border-color,color,transform] duration-150 outline-none hover:border-red-500/35 hover:bg-red-500/8 hover:text-red-700 focus-visible:border-red-600 focus-visible:ring-2 focus-visible:ring-red-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-surface-raised) active:scale-[0.97] dark:hover:bg-red-500/10 dark:hover:text-red-400 dark:focus-visible:border-red-400"
            >
              <Power
                aria-hidden="true"
                className="size-[15px]"
                strokeWidth={1.9}
              />
              直接退出
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
