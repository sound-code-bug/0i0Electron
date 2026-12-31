import { useState } from 'react'
import { KeyRound, ShieldCheck, Trash2 } from 'lucide-react'

import {
  listConversationMaxPermissionIds,
  setConversationMaxPermission,
} from '@/services/conversation-max-permission'
import { SYSTEM_PERMISSION_USER_OPTIONS } from '@/services/system-permissions'
import type { SettingsPanelProps } from '../useSettings'
import PermissionSwitchRow from './PermissionSwitchRow'
import SettingGroup from './SettingGroup'
import SettingsPanel from './SettingsPanel'

/**
 * 「权限」页：敏感权限全局统一，不按角色。
 * 文件读写在「文件系统访问权限」页，终端/本机画面/电脑访问在「电脑使用」页。
 * 覆盖层（终端最大权限 / 全局电脑访问 / 会话最大权限）命中时实际全开，
 * 单项开关不被改写，行上会标出。
 */
const SENSITIVE_KEYS = SYSTEM_PERMISSION_USER_OPTIONS.map(
  (option) => option.key,
).filter((key) => key !== 'filesystem_write')

export default function PermissionsPanel({ notify }: SettingsPanelProps) {
  const [maxIds, setMaxIds] = useState<string[]>(() =>
    listConversationMaxPermissionIds(),
  )

  const revokeMax = (id: string) => {
    setConversationMaxPermission(id, false)
    setMaxIds(listConversationMaxPermissionIds())
    notify('已撤销该会话的最大权限')
  }

  return (
    <SettingsPanel
      title="权限"
      desc="敏感权限全部角色共用一套，默认关闭，按需开启"
    >
      <>
        <SettingGroup title="敏感权限">
          {SENSITIVE_KEYS.map((key) => (
            <PermissionSwitchRow key={key} permissionKey={key} />
          ))}
        </SettingGroup>

        {maxIds.length > 0 ? (
          <SettingGroup
            title="会话最大权限授权"
            desc="这些会话被单独授予过最大权限，可在此撤销"
          >
            {maxIds.map((id) => (
              <div
                key={id}
                className="settings-row flex items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                    <KeyRound className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[14px] font-medium text-(--color-text-primary)">
                      <ShieldCheck
                        className="size-3.5 text-(--color-accent)"
                        aria-hidden="true"
                      />
                      最大权限会话
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-(--color-text-secondary)">
                      {id}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="撤销该会话最大权限"
                  onClick={() => revokeMax(id)}
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--settings-hover) hover:text-red-500"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </SettingGroup>
        ) : null}
      </>
    </SettingsPanel>
  )
}
