import { ShieldCheck } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import {
  SYSTEM_PERMISSION_OPTIONS,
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

  return (
    <div className="mt-4 rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-(--dlg-text)">
        <ShieldCheck className="size-3.5 text-(--color-accent)" />
        系统权限
      </div>
      <p className="mt-1 text-[9px] leading-relaxed text-(--dlg-text-faint)">
        关闭后角色无法调用对应能力；输入区选择“完全访问”，或对当前对话开启“最大权限”时，会临时覆盖这些单项开关。
      </p>
      <div className="mt-2 space-y-2">
        {SYSTEM_PERMISSION_OPTIONS.map((option) => (
          <div
            key={option.key}
            className="flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[10px] text-(--dlg-text-mid)">
                {option.label}
              </div>
              <div className="mt-0.5 text-[9px] leading-relaxed text-(--dlg-text-faint)">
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
    </div>
  )
}
