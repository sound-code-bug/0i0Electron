import { ShieldCheck } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import {
  setPrivateImagePolicy,
  useCanSendPrivateImages,
} from '@/services/private-image-policy'
import {
  SYSTEM_PERMISSION_USER_OPTIONS,
  setAgentSystemPermission,
  useAgentSystemPermissions,
} from '@/services/system-permissions'

interface AgentSystemPermissionsProps {
  agentId: number
}

export default function AgentSystemPermissions({
  agentId,
}: AgentSystemPermissionsProps) {
  const permissions = useAgentSystemPermissions(agentId)
  const allowPrivateImages = useCanSendPrivateImages()

  return (
    <div className="mt-4 border-t border-(--dlg-border-soft) pt-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--dlg-text)">
          <ShieldCheck className="size-3.5 text-(--color-accent)" />
          敏感权限
        </div>
        <span className="rounded-full bg-(--dlg-surface) px-2 py-0.5 text-[9.5px] text-(--dlg-text-muted)">
          按角色 · 默认关闭
        </span>
      </div>
      <p className="mt-1 text-[9.5px] leading-relaxed text-(--dlg-text-faint)">
        只显示需要单独授权的敏感能力；默认开启的基础权限已隐藏。最大权限会临时覆盖这里的选择。
      </p>
      <div className="mt-2.5 divide-y divide-(--dlg-border-soft)">
        {SYSTEM_PERMISSION_USER_OPTIONS.map((option) => (
          <div
            key={option.key}
            className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium text-(--dlg-text-mid)">
                {option.label}
              </div>
              <div className="mt-0.5 text-[9.5px] leading-relaxed text-(--dlg-text-faint)">
                {option.description}
              </div>
            </div>
            <Switch
              checked={permissions[option.key]}
              onCheckedChange={(enabled) =>
                setAgentSystemPermission(agentId, option.key, enabled)
              }
              aria-label={`${option.label}权限`}
            />
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-(--dlg-border-soft) pt-3">
        <div className="min-w-0">
          <div className="text-[10.5px] font-medium text-(--dlg-text-mid)">
            允许模型查看本机画面
          </div>
          <div className="mt-0.5 text-[9.5px] leading-relaxed text-(--dlg-text-faint)">
            关闭时截图只留在本机，模型只能依据界面元素操作。打开后画面仅用于当前一轮推理，服务端不保存。
          </div>
        </div>
        <Switch
          checked={allowPrivateImages}
          onCheckedChange={(enabled) =>
            setPrivateImagePolicy(enabled ? 'model-ephemeral' : 'local-only')
          }
          aria-label="允许模型查看本机画面"
        />
      </div>
    </div>
  )
}
