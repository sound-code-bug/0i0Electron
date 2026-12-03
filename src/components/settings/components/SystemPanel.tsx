import { Bell, Languages, Mic, MonitorCog, Moon, Phone, ShieldCheck, Sun, Type, Volume2, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { THEME_MODE_OPTIONS, useTheme } from '@/contexts/ThemeContext'
import { useConfirm } from '@/components/ui/use-confirm'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import SegmentedOptions from './SegmentedOptions'
import { FONT_SIZE_OPTIONS, LANGUAGE_OPTIONS } from '../data'
import type { SettingsPanelProps } from '../useSettings'

const THEME_OPTIONS = THEME_MODE_OPTIONS.map(({ value, label }) => ({ value, label }))

interface AdminStatus {
  loading: boolean
  supported: boolean
  elevated: boolean
}

/** 通用设置：外观与语言 / 通知 / 系统权限 */
export default function SystemPanel({ settings, update, notify }: SettingsPanelProps) {
  const { mode, theme, setMode } = useTheme()
  const confirmDialog = useConfirm()
  const [adminStatus, setAdminStatus] = useState<AdminStatus>({
    loading: true,
    supported: false,
    elevated: false,
  })
  const [elevating, setElevating] = useState(false)

  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc) {
      setAdminStatus({ loading: false, supported: false, elevated: false })
      return
    }
    let alive = true
    ipc
      .invoke('admin:status')
      .then((result: { supported?: boolean; elevated?: boolean } | null) => {
        if (!alive) return
        setAdminStatus({
          loading: false,
          supported: Boolean(result?.supported),
          elevated: Boolean(result?.elevated),
        })
      })
      .catch(() => {
        if (alive) setAdminStatus({ loading: false, supported: false, elevated: false })
      })
    return () => {
      alive = false
    }
  }, [])

  /** 点击「开启」：确认后请求 UAC 并以管理员身份重启 */
  const handleEnableAdmin = async () => {
    if (elevating || adminStatus.elevated) return
    if (!window.ipcRenderer) {
      notify('管理员模式仅在桌面客户端可用')
      return
    }
    const ok = await confirmDialog.confirm({
      title: '开启管理员模式',
      description:
        '0i0 会请求管理员权限并重启。开启后终端命令、文件读写、注册表、系统服务等操作不再逐次弹出 UAC。是否继续？',
      status: 'warning',
      confirmText: '开启并重启',
      cancelText: '取消',
    })
    if (!ok) return

    setElevating(true)
    try {
      const result = (await window.ipcRenderer.invoke('admin:elevate')) as
        | { ok?: boolean; error?: string }
        | null
      if (result?.ok) {
        notify('正在以管理员身份重启…')
      } else {
        notify(result?.error || '开启管理员模式失败', 'error')
        setElevating(false)
      }
    } catch {
      notify('开启管理员模式失败，请稍后重试', 'error')
      setElevating(false)
    }
  }

  const adminDesc = adminStatus.loading
    ? '正在检查当前权限…'
    : !adminStatus.supported
      ? '仅 Windows 桌面客户端支持'
      : adminStatus.elevated
        ? '当前进程已拥有管理员权限，系统级操作不再逐次确认'
        : '开启后以管理员身份重启，终端、文件、注册表、服务等操作不再逐次弹 UAC'

  return (
    <SettingsPanel title="通用" desc="外观、语言、通知与系统权限，修改后立即生效">
      <div className="flex flex-col gap-6">
        <SettingGroup title="外观与语言">
          <SettingRow
            icon={
              mode === 'system' ? (
                <MonitorCog className="size-4" />
              ) : theme === 'light' ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )
            }
            label="主题模式"
            desc={
              mode === 'system'
                ? `跟随系统，当前为${theme === 'light' ? '明亮' : '黑暗'}`
                : theme === 'light'
                  ? '当前为明亮模式'
                  : '当前为黑暗模式'
            }
          >
            <SegmentedOptions
              value={mode}
              options={THEME_OPTIONS}
              onChange={(next) => setMode(next)}
            />
          </SettingRow>
          {/* <SettingRow icon={<Languages className="size-4" />} label="界面语言" desc="仅保存偏好，界面文案暂未全量切换">
            <SegmentedOptions
              value={settings.language}
              options={LANGUAGE_OPTIONS}
              onChange={(language) => update({ language })}
            />
          </SettingRow> */}
          <SettingRow icon={<Type className="size-4" />} label="字体大小" desc="调整界面文字大小">
            <SegmentedOptions
              value={settings.fontSize}
              options={FONT_SIZE_OPTIONS}
              onChange={(fontSize) => update({ fontSize })}
            />
          </SettingRow>
          <SettingRow icon={<Wand2 className="size-4" />} label="减弱动效" desc="关闭页面切换与弹窗动画">
            <Switch checked={settings.reduceMotion} onCheckedChange={(reduceMotion) => update({ reduceMotion })} />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="通知">
          <SettingRow icon={<Bell className="size-4" />} label="系统通知" desc="充值、积分变动等系统消息">
            <Switch checked={settings.notifications} onCheckedChange={(notifications) => update({ notifications })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-4" />} label="剧情更新推送" desc="新剧情、角色发布提醒">
            <Switch checked={settings.storyPush} onCheckedChange={(storyPush) => update({ storyPush })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-4" />} label="消息内容预览" desc="锁屏与通知栏显示消息内容">
            <Switch checked={settings.messagePreview} onCheckedChange={(messagePreview) => update({ messagePreview })} />
          </SettingRow>
          <SettingRow icon={<Volume2 className="size-4" />} label="消息提示音" desc="收到新消息时播放提示音">
            <Switch checked={settings.sound} onCheckedChange={(sound) => update({ sound })} />
          </SettingRow>
        </SettingGroup>

        {/*
         * 语音通话默认值。
         *
         * 这里的设置只决定「接通那一刻」的初值：麦克风、扬声器默认开不开，
         * 角色说话用哪个音色、多快。通话中的临时开关不会回写到这里，
         * 避免用户临时静音一次就被永久记住。
         */}
        <SettingGroup title="语音通话">
          <SettingRow
            icon={<Mic className="size-4" />}
            label="接通后自动打开麦克风"
            desc="关闭时接起来先只听，需要手动开麦"
          >
            <Switch
              checked={settings.voiceCall.autoMicrophone}
              onCheckedChange={(autoMicrophone) =>
                update({
                  voiceCall: { ...settings.voiceCall, autoMicrophone },
                })
              }
            />
          </SettingRow>
          <SettingRow
            icon={<Phone className="size-4" />}
            label="接通后自动打开扬声器"
            desc="关闭时只显示字幕，不播放角色声音"
          >
            <Switch
              checked={settings.voiceCall.autoSpeaker}
              onCheckedChange={(autoSpeaker) =>
                update({
                  voiceCall: { ...settings.voiceCall, autoSpeaker },
                })
              }
            />
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-4" />}
            label="朗读音色"
            desc="留空则沿用后台 TTS 模型的默认音色"
          >
            <input
              value={settings.voiceCall.voice}
              onChange={(event) =>
                update({
                  voiceCall: { ...settings.voiceCall, voice: event.target.value },
                })
              }
              placeholder="跟随后台默认"
              className="h-8 w-40 rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-2.5 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/50"
            />
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-4" />}
            label="朗读语速"
            desc={`当前 ${settings.voiceCall.speed.toFixed(1)} 倍`}
          >
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={settings.voiceCall.speed}
              onChange={(event) =>
                update({
                  voiceCall: {
                    ...settings.voiceCall,
                    speed: Number(event.target.value),
                  },
                })
              }
              className="h-6 w-40 accent-(--color-accent)"
            />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="系统权限">
          <SettingRow
            icon={<ShieldCheck className="size-4" />}
            label="管理员模式"
            desc={adminDesc}
          >
            {adminStatus.elevated ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="size-3" />
                已开启
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleEnableAdmin()}
                disabled={elevating || adminStatus.loading || !adminStatus.supported}
                className="cursor-pointer rounded-lg border border-(--color-accent)/40 px-3 py-1 text-[12px] text-(--color-accent) transition-colors hover:bg-(--color-accent)/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {elevating ? '正在请求…' : '开启'}
              </button>
            )}
          </SettingRow>
        </SettingGroup>
      </div>

      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
