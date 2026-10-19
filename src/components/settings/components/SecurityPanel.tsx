import { useState } from 'react'
import { KeyRound, Laptop, ShieldCheck, ShieldEllipsis } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import ClickableRow from './ClickableRow'
import ChangePasswordModal from './ChangePasswordModal'
import type { SettingsPanelProps } from '../useSettings'

/** 安全中心面板：登录安全 / 登录设备 / 账号处置 */
export default function SecurityPanel({ settings, notify }: SettingsPanelProps) {
  const [passwordOpen, setPasswordOpen] = useState(false)

  return (
    <SettingsPanel icon={<ShieldCheck className="size-5" />} title="安全中心" desc="守护账号安全，管理登录凭据与设备">
      <SettingGroup title="登录安全">
        <ClickableRow
          icon={<KeyRound className="size-4" />}
          label="修改密码"
          desc="定期更换密码可提升账号安全性"
          onClick={() => setPasswordOpen(true)}
        />
        <SettingRow
          icon={<ShieldEllipsis className="size-4" />}
          label="双重验证"
          desc="暂未接入短信验证服务"
        >
          <Switch disabled checked={settings.twoFactor} />
        </SettingRow>
        <SettingRow
          icon={<ShieldEllipsis className="size-4" />}
          label="登录提醒"
          desc="暂未接入新设备短信提醒"
        >
          <Switch disabled checked={settings.loginAlert} />
        </SettingRow>
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="登录设备">
          <ClickableRow
            icon={<Laptop className="size-4" />}
            label="Windows 设备（当前）"
            desc="本机 · 最近活跃于刚刚"
            value="当前设备"
            onClick={() => notify('当前设备信息：Windows · 安全状态正常')}
          />
          <SettingRow icon={<Laptop className="size-4" />} label="其他登录设备" desc="多设备会话管理暂未开放">
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) opacity-50"
            >
              暂未开放
            </button>
          </SettingRow>
        </SettingGroup>
      </div>

      <div className="mt-5">
        <SettingGroup title="账号处置">
          <ClickableRow
            icon={<ShieldEllipsis className="size-4" />}
            label="注销账号"
            desc="如需注销账号，请联系客服处理"
            onClick={() => notify('账号注销暂未开放，请联系客服处理', 'error')}
          />
        </SettingGroup>
      </div>
      {passwordOpen && (
        <ChangePasswordModal
          onClose={() => setPasswordOpen(false)}
          notify={notify}
        />
      )}
    </SettingsPanel>
  )
}
