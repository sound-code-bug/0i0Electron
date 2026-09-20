import { KeyRound, Laptop, LogOut, ShieldCheck, ShieldEllipsis } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import ClickableRow from './ClickableRow'
import { useConfirm } from '@/components/ui/use-confirm'
import type { SettingsPanelProps } from '../useSettings'

/** 安全中心面板：登录安全 / 登录设备 / 账号处置 */
export default function SecurityPanel({ settings, update, notify }: SettingsPanelProps) {
  const confirmDialog = useConfirm()
  const handleChangePassword = () => notify('已发送验证邮件，请按指引完成密码修改')

  /** 退出其他设备（带二次确认） */
  const handleLogoutOthers = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '退出其他设备',
        description: '确定要退出其他设备的登录吗？当前设备不受影响。',
        status: 'warning',
        confirmText: '退出',
      }))
    ) {
      return
    }
    notify('已退出其他 2 台设备的登录')
  }

  /** 注销账号（带二次确认） */
  const handleDeleteAccount = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '注销账号',
        description: '注销后账号数据将被删除且无法恢复，确定继续吗？',
        status: 'error',
        confirmText: '注销',
      }))
    ) {
      return
    }
    notify('注销申请已提交，将在 7 天冷静期后生效', 'error')
  }

  return (
    <SettingsPanel icon={<ShieldCheck className="size-5" />} title="安全中心" desc="守护账号安全，管理登录凭据与设备">
      <SettingGroup title="登录安全">
        <ClickableRow
          icon={<KeyRound className="size-4" />}
          label="修改密码"
          desc="定期更换密码可提升账号安全性"
          onClick={handleChangePassword}
        />
        <SettingRow
          icon={<ShieldEllipsis className="size-4" />}
          label="双重验证"
          desc="登录时额外输入短信 / 验证码"
        >
          <Switch checked={settings.twoFactor} onCheckedChange={(twoFactor) => update({ twoFactor })} />
        </SettingRow>
        <SettingRow
          icon={<ShieldEllipsis className="size-4" />}
          label="登录提醒"
          desc="新设备登录时通过短信通知我"
        >
          <Switch checked={settings.loginAlert} onCheckedChange={(loginAlert) => update({ loginAlert })} />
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
          <SettingRow icon={<Laptop className="size-4" />} label="其他登录设备" desc="共 2 台设备保持登录状态">
            <button
              type="button"
              onClick={handleLogoutOthers}
              className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) transition-colors hover:border-red-500/40 hover:text-red-500"
            >
              <span className="flex items-center gap-1">
                <LogOut className="size-3" />
                退出
              </span>
            </button>
          </SettingRow>
        </SettingGroup>
      </div>

      <div className="mt-5">
        <SettingGroup title="账号处置">
          <ClickableRow
            icon={<ShieldEllipsis className="size-4" />}
            label="注销账号"
            desc="删除账号与全部本地数据，操作不可恢复"
            onClick={handleDeleteAccount}
          />
        </SettingGroup>
      </div>
      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
