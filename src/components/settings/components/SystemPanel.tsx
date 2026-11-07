import { Bell, Languages, Moon, Sun, Type, Volume2, Wand2 } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import SegmentedOptions from './SegmentedOptions'
import { FONT_SIZE_OPTIONS, LANGUAGE_OPTIONS } from '../data'
import type { SettingsPanelProps } from '../useSettings'

const THEME_OPTIONS = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
] as const

/** 通用设置：外观与语言 / 通知，只保留真正会生效的开关 */
export default function SystemPanel({ settings, update }: SettingsPanelProps) {
  const { theme, toggleTheme } = useTheme()

  return (
    <SettingsPanel title="通用" desc="外观、语言与通知偏好，修改后立即生效">
      <div className="flex flex-col gap-6">
        <SettingGroup title="外观与语言">
          <SettingRow
            icon={theme === 'light' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            label="主题模式"
            desc={theme === 'light' ? '当前为浅色模式' : '当前为深色模式'}
          >
            <SegmentedOptions
              value={theme}
              options={THEME_OPTIONS}
              onChange={(next) => {
                if (next !== theme) toggleTheme()
              }}
            />
          </SettingRow>
          <SettingRow icon={<Languages className="size-4" />} label="界面语言" desc="仅保存偏好，界面文案暂未全量切换">
            <SegmentedOptions
              value={settings.language}
              options={LANGUAGE_OPTIONS}
              onChange={(language) => update({ language })}
            />
          </SettingRow>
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
      </div>
    </SettingsPanel>
  )
}
