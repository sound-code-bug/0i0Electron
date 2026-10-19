import { Eye, EyeOff, Lock, MessageCircle, UserRound } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import ClickableRow from './ClickableRow'
import type { SettingsPanelProps } from '../useSettings'

/** 隐私设置面板：个人展示 / 消息隐私 / 授权与政策 */
export default function PrivacyPanel({ settings, update, notify }: SettingsPanelProps) {
  return (
    <SettingsPanel icon={<Lock className="size-5" />} title="隐私设置" desc="管理个人信息的展示范围与使用授权">
      <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
        当前版本暂未开放公开主页、在线状态、已读回执和个性化推荐服务。以下开关会保存你的偏好，但暂不会影响其他用户看到的内容。
      </div>
      <SettingGroup title="个人展示">
        <SettingRow
          icon={settings.profileVisible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          label="个人资料可见"
          desc="仅保存偏好；当前版本暂未开放公开主页"
        >
          <Switch checked={settings.profileVisible} onCheckedChange={(profileVisible) => update({ profileVisible })} />
        </SettingRow>
        <SettingRow
          icon={<UserRound className="size-4" />}
          label="在线状态"
          desc="仅保存偏好；当前版本暂未对外展示在线状态"
        >
          <Switch checked={settings.onlineStatus} onCheckedChange={(onlineStatus) => update({ onlineStatus })} />
        </SettingRow>
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="消息隐私">
          <SettingRow
            icon={<MessageCircle className="size-4" />}
            label="已读回执"
            desc="仅保存偏好；当前版本暂未接入已读回执"
          >
            <Switch checked={settings.readReceipts} onCheckedChange={(readReceipts) => update({ readReceipts })} />
          </SettingRow>
        </SettingGroup>
      </div>

      <div className="mt-5">
        <SettingGroup title="授权与政策">
          <SettingRow
            icon={<Lock className="size-4" />}
            label="个性化推荐授权"
            desc="仅保存偏好；当前版本暂未接入个性化推荐"
          >
            <Switch
              checked={settings.personalizedRec}
              onCheckedChange={(personalizedRec) => update({ personalizedRec })}
            />
          </SettingRow>
          <ClickableRow
            icon={<Lock className="size-4" />}
            label="隐私政策"
            desc="了解我们如何收集与保护你的数据"
            onClick={() => notify('隐私政策全文即将开放阅读，敬请期待')}
          />
        </SettingGroup>
      </div>
    </SettingsPanel>
  )
}
