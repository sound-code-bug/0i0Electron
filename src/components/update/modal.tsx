import React, { type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

const ModalTemplate: React.FC<
  React.PropsWithChildren<{
    title?: ReactNode
    footer?: ReactNode
    onCancel?: () => void
    width?: number
    /** 是否显示关闭按钮、是否允许点击遮罩关闭（强制更新时传 false） */
    closable?: boolean
  }>
> = (props) => {
  const { title, children, footer, onCancel, width = 440, closable = true } = props

  return (
    <div className="app-dialog-backdrop fixed inset-0 z-[100] flex items-center justify-center overflow-hidden">
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-sm"
        onClick={closable ? onCancel : undefined}
      />
      <div
        className="relative w-full max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_24px_64px_-24px_rgba(0,0,0,0.4)]"
        style={{ width }}
      >
        {/* 头部：标题（居中）+ 关闭按钮 */}
        <div className="relative px-6 pt-5">
          {title ? <div className="text-center">{title}</div> : null}
          {closable ? (
            <button
              onClick={onCancel}
              className="absolute right-4 top-4 inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition hover:bg-(--color-bg-primary) hover:text-(--color-text-primary)"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>

        {/* 内容 */}
        <div className="px-6 pb-6 pt-4">{children}</div>

        {/* 底部操作区 */}
        {footer ? (
          <div className="flex items-center justify-end gap-2.5 border-t border-(--color-border) bg-(--color-bg-primary)/60 px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

const Modal = (props: Parameters<typeof ModalTemplate>[0] & { open: boolean }) => {
  const { open, ...omit } = props

  return createPortal(open ? <ModalTemplate {...omit} /> : null, document.body)
}

export default Modal
