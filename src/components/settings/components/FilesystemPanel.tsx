import { useState } from 'react'
import { Ban, FolderOpen, Plus, Trash2 } from 'lucide-react'

import type { SettingsPanelProps } from '../useSettings'
import PermissionSwitchRow from './PermissionSwitchRow'
import SettingGroup from './SettingGroup'
import SettingsPanel from './SettingsPanel'

/**
 * 「文件系统访问权限」页：文件读写全局开关 + 被阻止文件夹。
 * 被阻止列表存本机设置（app-settings.json），主进程路径判定
 * 每次现读，命中目录内读写直接拒绝；系统目录始终除外。
 */
export default function FilesystemPanel({
  settings,
  update,
  notify,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState('')
  const blocked = settings.blockedFolders

  const addFolder = () => {
    const value = draft.trim().replace(/[\\/]+$/, '')
    if (!value) return
    if (!/^[a-zA-Z]:[\\/]/.test(value) && !value.startsWith('\\\\')) {
      notify('请输入完整路径，例如 D:\\私密资料', 'error')
      return
    }
    if (blocked.some((item) => item.toLowerCase() === value.toLowerCase())) {
      notify('这个文件夹已经在阻止列表里', 'error')
      return
    }
    update({ blockedFolders: [...blocked, value] })
    setDraft('')
    notify('已阻止访问该文件夹，立即生效')
  }

  return (
    <SettingsPanel
      title="文件系统访问权限"
      desc="全部角色共用；系统目录始终禁止访问，不受这里影响"
    >
      <>
        <SettingGroup title="文件访问">
          <PermissionSwitchRow permissionKey="filesystem_read" />
          <PermissionSwitchRow permissionKey="filesystem_write" />
        </SettingGroup>

        <SettingGroup
          title="被阻止的文件夹"
          desc="列表内文件夹及其子目录，读写都会被拒绝"
        >
          {blocked.length === 0 ? (
            <div className="settings-row flex items-center gap-3 px-5 py-3.5">
              <span className="flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                <FolderOpen className="size-4" aria-hidden="true" />
              </span>
              <div className="text-[13px] text-(--color-text-secondary)">
                暂无被阻止的文件夹
              </div>
            </div>
          ) : (
            blocked.map((folder) => (
              <div
                key={folder}
                className="settings-row flex items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                    <Ban className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 truncate text-[13.5px] text-(--color-text-primary)">
                    {folder}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`移除阻止 ${folder}`}
                  onClick={() => {
                    update({
                      blockedFolders: blocked.filter((item) => item !== folder),
                    })
                    notify('已移除阻止')
                  }}
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--settings-hover) hover:text-red-500"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))
          )}
          <div className="settings-row flex items-center gap-3 px-5 py-3.5">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addFolder()
              }}
              placeholder="输入文件夹完整路径，如 D:\私密资料"
              aria-label="被阻止文件夹路径"
              className="settings-search-input h-9 min-w-0 flex-1 rounded-full px-3.5 text-[13px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted)"
            />
            <button
              type="button"
              onClick={addFolder}
              className="settings-btn-text inline-flex shrink-0 items-center gap-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              添加文件夹
            </button>
          </div>
        </SettingGroup>
      </>
    </SettingsPanel>
  )
}
