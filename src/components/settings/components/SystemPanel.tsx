import { Bell, Languages, Moon, Save, Settings, Sun, Type, Volume2, Wand2 } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import SegmentedOptions from './SegmentedOptions'
import { FONT_SIZE_OPTIONS, LANGUAGE_OPTIONS } from '../data'
import type { SettingsPanelProps } from '../useSettings'

/** 系统设置面板：外观 / 通用 / 通知 / 声音（覆盖主流平台"通用设置 + 通知设置"） */
export default function SystemPanel({ settings, update }: SettingsPanelProps) {
  const { theme, toggleTheme } = useTheme()

  return (
    <SettingsPanel icon={<Settings className="size-5" />} title="系统设置" desc="通用与通知偏好，修改后实时生效并自动保存">
      <div className="flex flex-col gap-5">
        {/* 外观 */}
        <SettingGroup title="外观">
          <SettingRow
            icon={theme === 'light' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            label="主题模式"
            desc={theme === 'light' ? '当前使用浅色模式' : '当前使用深色模式'}
          >
            <div className="flex shrink-0 rounded-lg bg-(--color-sidebar-hover) p-0.5">
              <button
                type="button"
                onClick={() => theme === 'dark' && toggleTheme()}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors ${
                  theme === 'light'
                    ? 'bg-(--color-bg-secondary) text-(--color-text-primary) shadow-sm'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                浅色
              </button>
              <button
                type="button"
                onClick={() => theme === 'light' && toggleTheme()}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors ${
                  theme === 'dark'
                    ? 'bg-(--color-bg-secondary) text-(--color-text-primary) shadow-sm'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                深色
              </button>
            </div>
          </SettingRow>
        </SettingGroup>

        {/* 通用 */}
        <SettingGroup title="通用">
          <SettingRow icon={<Languages className="size-4" />} label="界面语言" desc="切换应用显示语言">
            <SegmentedOptions
              value={settings.language}
              options={LANGUAGE_OPTIONS}
              onChange={(language) => update({ language })}
            />
          </SettingRow>
          <SettingRow icon={<Type className="size-4" />} label="字体大小" desc="调整界面文字显示大小">
            <SegmentedOptions
              value={settings.fontSize}
              options={FONT_SIZE_OPTIONS}
              onChange={(fontSize) => update({ fontSize })}
            />
          </SettingRow>
          <SettingRow icon={<Wand2 className="size-4" />} label="减弱动效" desc="关闭页面切换与弹窗动画">
            <Switch checked={settings.reduceMotion} onCheckedChange={(reduceMotion) => update({ reduceMotion })} />
          </SettingRow>
          <SettingRow icon={<Save className="size-4" />} label="自动保存" desc="对话内容实时自动保存，防止丢失">
            <Switch checked={settings.autoSave} onCheckedChange={(autoSave) => update({ autoSave })} />
          </SettingRow>
        </SettingGroup>

        {/* 通知 */}
        <SettingGroup title="通知">
          <SettingRow icon={<Bell className="size-4" />} label="系统通知" desc="充值、积分变动等系统消息">
            <Switch checked={settings.notifications} onCheckedChange={(notifications) => update({ notifications })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-4" />} label="剧情更新推送" desc="新剧情 / 角色发布提醒">
            <Switch checked={settings.storyPush} onCheckedChange={(storyPush) => update({ storyPush })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-4" />} label="消息内容预览" desc="锁屏与通知栏显示消息内容">
            <Switch checked={settings.messagePreview} onCheckedChange={(messagePreview) => update({ messagePreview })} />
          </SettingRow>
        </SettingGroup>

        {/* 声音 */}
        <SettingGroup title="声音">
          <SettingRow icon={<Volume2 className="size-4" />} label="消息提示音" desc="收到新消息时播放提示音">
            <Switch checked={settings.sound} onCheckedChange={(sound) => update({ sound })} />
          </SettingRow>
        </SettingGroup>
      </div>
    </SettingsPanel>
  )
}
