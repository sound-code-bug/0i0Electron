import { ShieldCheck } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import {
  setPrivateImagePolicy,
  useCanSendPrivateImages,
} from '@/services/private-image-policy'
import {
  PERMISSION_OVERRIDE_LABELS,
  SYSTEM_PERMISSION_USER_OPTIONS,
  setAgentSystemPermission,
  useAgentPermissionState,
} from '@/services/system-permissions'

interface AgentSystemPermissionsProps {
  agentId: number
}

export default function AgentSystemPermissions({
  agentId,
}: AgentSystemPermissionsProps) {
  // 开关显示保存值（raw）；覆盖层命中时实际全开，用徽标说明，不刷基线。
  const { raw: permissions, overridden, overrideSources } =
    useAgentPermissionState(agentId)
  const allowPrivateImages = useCanSendPrivateImages()

  return (
    <div className="mt-5 border-t border-(--dlg-border-soft) pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[0.01em] text-(--dlg-text)">
          <ShieldCheck className="size-3.5 text-(--color-accent)" />
          敏感权限
        </div>
      </div>
      <p className="mt-1.5 text-[10.5px] leading-[1.7] text-(--dlg-text-faint)">
        需要单独授权的敏感能力；下面是保存的单项设置。
      </p>
      {overridden ? (
        <p className="mt-2 rounded-lg bg-(--color-accent)/10 px-2.5 py-2 text-[10.5px] leading-[1.65] text-(--color-accent-text)">
          当前实际全部开启（
          {overrideSources
            .map((source) => PERMISSION_OVERRIDE_LABELS[source])
            .join('、')}
          ）。关闭覆盖后按下面保存的单项设置生效。
        </p>
      ) : null}
      <div className="mt-2 divide-y divide-(--dlg-border-soft)">
        {SYSTEM_PERMISSION_USER_OPTIONS.map((option) => (
          <div
            key={option.key}
            className="flex items-center justify-between gap-3 py-3 first:pt-2 last:pb-1"
          >
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-(--dlg-text)">
                {option.label}
              </div>
              <div className="mt-0.5 text-[10.5px] leading-[1.65] text-(--dlg-text-muted)">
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

      <div className="mt-2 flex items-center justify-between gap-3 border-t border-(--dlg-border-soft) py-3">
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-(--dlg-text)">
            允许模型查看本机画面
          </div>
          <div className="mt-0.5 text-[10.5px] leading-[1.65] text-(--dlg-text-muted)">
            打开后画面仅用于当前一轮推理，服务端不保存。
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
