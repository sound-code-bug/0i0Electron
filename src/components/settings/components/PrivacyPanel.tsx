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
      <SettingGroup title="个人展示">
        <SettingRow
          icon={settings.profileVisible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          label="个人资料可见"
          desc="允许其他用户查看我的资料与作品"
        >
          <Switch checked={settings.profileVisible} onCheckedChange={(profileVisible) => update({ profileVisible })} />
        </SettingRow>
        <SettingRow
          icon={<UserRound className="size-4" />}
          label="在线状态"
          desc="向其他用户展示我的在线状态"
        >
          <Switch checked={settings.onlineStatus} onCheckedChange={(onlineStatus) => update({ onlineStatus })} />
        </SettingRow>
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="消息隐私">
          <SettingRow
            icon={<MessageCircle className="size-4" />}
            label="已读回执"
            desc="向对方展示我已读消息"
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
            desc="允许基于使用行为推荐内容"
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
