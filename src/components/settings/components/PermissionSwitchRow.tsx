import {
  Camera,
  FolderOpen,
  Monitor,
  Pencil,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import {
  SYSTEM_PERMISSION_OPTIONS,
  setGlobalSystemPermission,
  useAgentPermissionState,
  type SystemPermissionKey,
} from '@/services/system-permissions'

const PERMISSION_ICONS: Partial<Record<SystemPermissionKey, React.ElementType>> = {
  filesystem_read: FolderOpen,
  filesystem_write: Pencil,
  system_admin: ShieldAlert,
  terminal: Terminal,
  desktop_control: Monitor,
  camera: Camera,
  execute: Play,
}

/** 全局单项权限开关行：开关显示保存值，覆盖层命中时标出实际开启。 */
export default function PermissionSwitchRow({
  permissionKey,
}: {
  permissionKey: SystemPermissionKey
}) {
  const { raw, overridden } = useAgentPermissionState(undefined)
  const option = SYSTEM_PERMISSION_OPTIONS.find(
    (item) => item.key === permissionKey,
  )
  if (!option) return null
  const Icon = PERMISSION_ICONS[permissionKey] ?? ShieldCheck

  return (
    <div className="settings-row flex items-center justify-between gap-4 px-5 py-3.5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[14px] font-medium text-(--color-text-primary)">
            {option.label}
            {overridden && !raw[permissionKey] ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[10.5px] font-medium text-(--color-accent-text)">
                <ShieldCheck className="size-3" aria-hidden="true" />
                覆盖中，实际开启
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-[12px] leading-[18px] text-(--color-text-secondary)">
            {option.description}
            {option.defaultEnabled ? ' · 默认开' : ' · 默认关'}
          </div>
        </div>
      </div>
      <Switch
        checked={raw[permissionKey]}
        onCheckedChange={(enabled) =>
          setGlobalSystemPermission(permissionKey, enabled)
        }
        aria-label={`${option.label}权限（全局）`}
      />
    </div>
  )
}
