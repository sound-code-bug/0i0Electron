import { useCallback, useRef, useState, type ReactNode } from 'react'

import ConfirmDialog, { type ConfirmStatus } from './confirm-dialog'

export interface ConfirmOptions {
  title: string
  /** 正文。要放段落、列表、图片时直接传 JSX */
  content?: ReactNode
  /** 兼容旧调用：等价于 content 传一段文字 */
  description?: string
  /** 按钮上方的附加内容（勾选框等） */
  footer?: ReactNode
  status?: ConfirmStatus
  confirmText?: string
  cancelText?: string
  confirmDisabled?: boolean
}

/**
 * 统一确认弹窗 Hook。
 *
 *   const confirmDialog = useConfirm()
 *   if (!(await confirmDialog.confirm({ title: '删除', content: '确定删除吗？' }))) return
 *   return <>{confirmDialog.dialog}</>
 */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolveRef = useRef<(ok: boolean) => void>(() => {})

  /** 打开确认弹窗，返回 Promise<boolean>：true = 确认，false = 取消 */
  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
      setOptions(opts)
    })
  }, [])

  const close = useCallback((ok: boolean) => {
    resolveRef.current(ok)
    resolveRef.current = () => {}
    setOptions(null)
  }, [])

  const dialog = options ? (
    <ConfirmDialog
      open
      title={options.title}
      onClose={() => close(false)}
      onConfirm={() => close(true)}
      status={options.status}
      confirmText={options.confirmText}
      cancelText={options.cancelText}
      confirmDisabled={options.confirmDisabled}
      footer={options.footer}
    >
      {options.content ?? options.description}
    </ConfirmDialog>
  ) : null

  return { confirm, dialog }
}
