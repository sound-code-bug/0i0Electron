import { AlignLeft, Check, Cpu, Thermometer } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import { MAX_TOKENS_OPTIONS, MODEL_OPTIONS } from '../data'
import type { SettingsPanelProps } from '../useSettings'

/** 模型面板：模型选择 + 生成参数 */
export default function ModelPanel({ settings, update, notify }: SettingsPanelProps) {
  return (
    <SettingsPanel icon={<Cpu className="size-5" />} title="模型" desc="选择模型与调整生成参数">
      {/* <SettingGroup title="模型选择">
        {MODEL_OPTIONS.map(({ value, label, desc }) => {
          const active = settings.modelId === value
          return (
            <button
              key={value}
              type="button"
              onClick={() => {
                update({ modelId: value })
                notify(`已切换至「${label}」`)
              }}
              className={`flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover) ${
                active ? 'bg-(--color-accent)/5' : ''
              }`}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                  active ? 'bg-(--color-accent)/10 text-(--color-accent)' : 'bg-(--color-sidebar-hover) text-(--color-text-secondary)'
                }`}
              >
                <Cpu className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${active ? 'font-medium text-(--color-accent)' : 'text-(--color-text-primary)'}`}>
                  {label}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">{desc}</span>
              </span>
              <span
                className={`flex size-4.5 shrink-0 items-center justify-center rounded-full border ${
                  active ? 'border-(--color-accent) bg-(--color-accent) text-white' : 'border-(--color-border)'
                }`}
              >
                {active && <Check className="size-3" />}
              </span>
            </button>
          )
        })}
      </SettingGroup> */}

      <div className="mt-5">
        <SettingGroup title="生成参数">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
                <Thermometer className="size-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm text-(--color-text-primary)">温度</div>
                <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">数值越高，回答越有创意</div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={settings.temperature}
                onChange={(e) => update({ temperature: Number(e.target.value) })}
                className="w-32 cursor-pointer"
                style={{ accentColor: 'var(--color-accent)' }}
              />
              <span className="w-8 text-right text-xs font-medium text-(--color-text-primary)">
                {Number(settings.temperature).toFixed(1)}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
                <AlignLeft className="size-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm text-(--color-text-primary)">最大输出长度</div>
                <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">单次回复的最大 token 数</div>
              </div>
            </div>
            <div className="flex shrink-0 rounded-lg bg-(--color-sidebar-hover) p-0.5">
              {MAX_TOKENS_OPTIONS.map(({ value, label }) => {
                const active = settings.maxTokens === value
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ maxTokens: value })}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'bg-(--color-bg-secondary) text-(--color-text-primary) shadow-sm'
                        : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        </SettingGroup>
      </div>
    </SettingsPanel>
  )
}
