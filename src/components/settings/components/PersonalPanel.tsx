import { Gift, Palette, Sparkles } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import type { SettingsPanelProps } from '../useSettings'

/** 主题色选项 */
const ACCENT_COLORS = [
  { value: 'default', label: '默认', color: 'var(--color-accent)' },
  { value: 'violet', label: '紫', color: '#8b5cf6' },
  { value: 'rose', label: '粉', color: '#f43f5e' },
  { value: 'amber', label: '金', color: '#f59e0b' },
  { value: 'cyan', label: '青', color: '#06b6d4' },
] as const

/** 个性化面板：内容推荐 + 主题偏好 */
export default function PersonalPanel({ settings, update, notify }: SettingsPanelProps) {
  return (
    <SettingsPanel icon={<Palette className="size-5" />} title="个性化" desc="定制内容推荐与界面偏好">
      <SettingGroup title="主题色">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
              <Palette className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm text-(--color-text-primary)">强调色</div>
              <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">用于按钮、链接与选中态高亮</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {ACCENT_COLORS.map(({ value, label, color }) => (
              <button
                key={value}
                type="button"
                title={label}
                onClick={() => {
                  update({ accentColor: value })
                  notify(`强调色已切换为「${label}」`)
                }}
                className={`size-5 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                  settings.accentColor === value ? 'ring-2 ring-(--color-accent)/40 ring-offset-1 ring-offset-(--color-bg-primary)' : ''
                }`}
                style={{
                  backgroundColor: color,
                  borderColor: settings.accentColor === value ? 'var(--color-accent)' : 'transparent',
                }}
              />
            ))}
          </div>
        </div>
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="内容推荐">
          <SettingRow icon={<Sparkles className="size-4" />} label="个性化推荐" desc="根据你的喜好推荐剧情与角色">
            <Switch checked={settings.personalizedRec} onCheckedChange={(personalizedRec) => update({ personalizedRec })} />
          </SettingRow>
          <SettingRow icon={<Gift className="size-4" />} label="新内容推送" desc="感兴趣的新剧情抢先体验提醒">
            <Switch checked={settings.newContentPush} onCheckedChange={(newContentPush) => update({ newContentPush })} />
          </SettingRow>
        </SettingGroup>
      </div>
    </SettingsPanel>
  )
}
