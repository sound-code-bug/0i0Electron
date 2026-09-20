import { useCallback, useRef, useState } from 'react'

import ConfirmDialog, { type ConfirmStatus } from './confirm-dialog'

export interface ConfirmOptions {
  title: string
  description?: string
  status?: ConfirmStatus
  confirmText?: string
  cancelText?: string
}

/**
 * 统一确认弹窗 Hook：内部渲染同一个 ConfirmDialog 组件。
 *
 * 用法：
 *   const confirmDialog = useConfirm()
 *   if (!(await confirmDialog.confirm({ title: '删除', description: '确定删除吗？' }))) return
 *   ...
 *   return <>... {confirmDialog.dialog}</>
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
      description={options.description}
      status={options.status}
      confirmText={options.confirmText}
      cancelText={options.cancelText}
      onClose={() => close(false)}
      onConfirm={() => close(true)}
    />
  ) : null

  return { confirm, dialog }
}
