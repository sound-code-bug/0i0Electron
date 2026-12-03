import { useEffect, useState } from 'react'

import ConfirmDialog from '@/components/ui/confirm-dialog'

/**
 * 开启「最大权限」前的风险确认。
 *
 * 勾选框属于业务状态，放在调用方而不是弹窗里：弹窗只提供 title / children / footer
 * 三个位置，勾选逻辑和禁用条件都由这里控制。
 */
export default function MaxPermissionDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const [acked, setAcked] = useState(false)

  // 每次重新打开都要重新勾选，避免上次的勾选被继承。
  useEffect(() => {
    if (open) setAcked(false)
  }, [open])

  return (
    <ConfirmDialog
      open={open}
      title="确认启用完全权限？"
      status="warning"
      confirmText="启用完全权限"
      confirmDisabled={!acked}
      onClose={onCancel}
      onConfirm={onConfirm}
      footer={
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-(--color-border) px-3 py-2.5 transition-colors hover:bg-(--color-surface-muted)/50">
          <input
            type="checkbox"
            checked={acked}
            onChange={(event) => setAcked(event.target.checked)}
            className="mt-px size-3.5 shrink-0 cursor-pointer accent-(--color-accent)"
          />
          <span className="text-[12.5px] leading-relaxed text-(--color-text-secondary)">
            我已了解风险，并愿意继续
          </span>
        </label>
      }
    >
      启用完全权限后，智能体将减少确认步骤，并且可以直接执行更多操作，包括敏感操作、文件修改或外部命令。仅建议在你信任当前任务时使用。
    </ConfirmDialog>
  )
}
