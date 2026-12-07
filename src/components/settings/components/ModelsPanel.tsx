import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import ModelProviderForm from './ModelProviderForm'
import CustomModelForm from './CustomModelForm'
import ProviderIcon from './ProviderIcon'
import { brandTileStyle } from './brand-tile'
import { isColoredProviderIcon } from '../provider-icons'
import {
  PROVIDER_CATEGORY_HINTS,
  PROVIDER_CATEGORY_TABS,
  PROVIDER_PRESETS,
  providerInitials,
  type ProviderCategory,
  type ProviderPreset,
} from '../model-data'
import { useModelStore } from '@/stores/modelStore'
import {
  useCustomModels,
  useUserProviders,
  type CustomModelEntry,
  type UserModelProvider,
} from '@/stores/modelStore'
import type { SettingsPanelProps } from '../useSettings'

/** 列表 / 三种表单：供应商预设、空白供应商、单条自定义模型 */
type View =
  | { kind: 'list' }
  | { kind: 'preset'; preset: ProviderPreset; providerId?: string }
  | { kind: 'custom'; providerId?: string }
  | { kind: 'customModel'; modelId?: string }

/** 自定义模型卡片上的标记：取展示名或模型 ID 的首字 */
function customModelInitials(model: CustomModelEntry): string {
  const source = (model.displayName || model.modelId).trim()
  return source.slice(0, 1).toUpperCase()
}

/**
 * 模型面板：供应商目录 + 用户自己接入的供应商与自定义模型。
 *
 * 平台模型由后台「模型接入」下发，客户端只负责给用户一个接入自己 Key 的入口；
 * 接入之后这些模型的调用不消耗积分。
 */
export default function ModelsPanel({ notify }: SettingsPanelProps) {
  const providers = useUserProviders()
  const customModels = useCustomModels()
  const [view, setView] = useState<View>({ kind: 'list' })
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ProviderCategory | 'all'>('all')

  // 配置存在服务端（换设备还在），Key 只在本地；打开面板时同步一次
  useEffect(() => {
    void useModelStore.getState().syncFromServer()
  }, [])

  const providerByPreset = useMemo(() => {
    const map = new Map<string, UserModelProvider>()
    for (const provider of providers) {
      if (provider.presetId) map.set(provider.presetId, provider)
    }
    return map
  }, [providers])

  const keyword = search.trim().toLowerCase()
  const matches = (preset: ProviderPreset) =>
    keyword === '' ||
    preset.name.toLowerCase().includes(keyword) ||
    preset.host.toLowerCase().includes(keyword)

  const visibleCategories = PROVIDER_CATEGORY_TABS.filter((tab) => tab.key !== 'all').filter(
    (tab) => category === 'all' || tab.key === category,
  )

  if (view.kind === 'customModel') {
    const model = customModels.find((item) => item.id === view.modelId)
    return (
      <CustomModelForm
        model={model}
        notify={notify}
        onBack={() => setView({ kind: 'list' })}
        onSaved={() => setView({ kind: 'list' })}
      />
    )
  }

  if (view.kind === 'preset' || view.kind === 'custom') {
    const provider = providers.find((item) => item.id === view.providerId)
    return (
      <ModelProviderForm
        preset={view.kind === 'preset' ? view.preset : undefined}
        provider={provider}
        notify={notify}
        onBack={() => setView({ kind: 'list' })}
        onSaved={() => setView({ kind: 'list' })}
      />
    )
  }

  const openPreset = (preset: ProviderPreset) => {
    const existing = providerByPreset.get(preset.id)
    setView({ kind: 'preset', preset, providerId: existing?.id })
  }

  return (
    <SettingsPanel
      title="模型"
      desc="平台下发的模型由后台统一配置，选定后只在你自己这里生效；接入自己的 Key 后，这部分调用不再消耗积分。"
      actions={
        <button
          type="button"
          onClick={() => setView({ kind: 'customModel' })}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-3 py-1.5 text-[12px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          自定义模型
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-muted)" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="查找供应商..."
            aria-label="查找供应商"
            className="h-9 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) pl-9 pr-3 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-muted) focus:border-(--color-accent)/60"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PROVIDER_CATEGORY_TABS.map((tab) => {
            const active = tab.key === category
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                className={`h-7 cursor-pointer rounded-full px-3 text-[12px] transition-colors ${
                  active
                    ? 'bg-(--color-sidebar-hover) text-(--color-text-primary) ring-1 ring-(--color-border)'
                    : 'text-(--color-text-secondary) ring-1 ring-(--color-border) hover:text-(--color-text-primary)'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* 已经接入的供应商排在前面，自定义加的也在这里，不用去预设里找 */}
        {providers.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline gap-2">
              <h3 className="text-[13px] font-semibold text-(--color-text-primary)">已接入</h3>
              <span className="text-[11px] text-(--color-text-secondary)">
                用自己的 Key 调用，不计积分
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
              {providers.map((provider) => {
                const preset = PROVIDER_PRESETS.find((item) => item.id === provider.presetId)
                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() =>
                      preset
                        ? setView({ kind: 'preset', preset, providerId: provider.id })
                        : setView({ kind: 'custom', providerId: provider.id })
                    }
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3 py-2.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border text-[12px] font-bold"
                      style={brandTileStyle(
                        preset?.color ?? '#8b8b93',
                        isColoredProviderIcon(preset?.id),
                      )}
                    >
                      <ProviderIcon
                        presetId={preset?.id}
                        size={18}
                        fallback={providerInitials(provider.name)}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-(--color-text-primary)">
                        {provider.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">
                        {provider.models.length} 个模型 · {provider.baseUrl.replace(/^https?:\/\//, '')}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* 自定义模型：一条记录一个模型，带自己的地址、Key 和采样参数 */}
        {customModels.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline gap-2">
              <h3 className="text-[13px] font-semibold text-(--color-text-primary)">自定义模型</h3>
              <span className="text-[11px] text-(--color-text-secondary)">
                一条记录一个模型，参数跟着走
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
              {customModels.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView({ kind: 'customModel', modelId: item.id })}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3 py-2.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border text-[11px] font-bold"
                    style={brandTileStyle('#8b8b93', false)}
                  >
                    {customModelInitials(item)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-(--color-text-primary)">
                      {item.displayName || item.modelId}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">
                      {item.modelId} · {item.baseUrl.replace(/^https?:\/\//, '')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {visibleCategories.map((tab) => {
          const presets = PROVIDER_PRESETS.filter(
            (preset) => preset.category === tab.key && matches(preset),
          )
          if (presets.length === 0) return null
          return (
            <section key={tab.key} className="flex flex-col gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[13px] font-semibold text-(--color-text-primary)">{tab.label}</h3>
                <span className="text-[11px] text-(--color-text-secondary)">
                  {PROVIDER_CATEGORY_HINTS[tab.key as ProviderCategory]}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
                {presets.map((preset) => {
                  const added = providerByPreset.has(preset.id)
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => openPreset(preset)}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-(--color-border) px-3 py-2.5 text-left transition-colors hover:border-(--color-border) hover:bg-(--color-sidebar-hover)"
                    >
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border text-[12px] font-bold"
                        style={brandTileStyle(preset.color, isColoredProviderIcon(preset.id))}
                      >
                        <ProviderIcon
                          presetId={preset.id}
                          size={18}
                          fallback={providerInitials(preset.name)}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-(--color-text-primary)">
                          {preset.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">
                          {preset.host}
                        </span>
                      </span>
                      {added && (
                        <span className="flex h-5 shrink-0 items-center rounded-full bg-(--color-accent)/12 px-2 text-[11px] text-(--color-accent)">
                          已添加
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}

        {visibleCategories.every(
          (tab) =>
            PROVIDER_PRESETS.filter((preset) => preset.category === tab.key && matches(preset))
              .length === 0,
        ) && (
          <p className="rounded-xl border border-dashed border-(--color-border) px-4 py-6 text-center text-[12px] text-(--color-text-secondary)">
            没有匹配的供应商，换个关键词，或者点右上角「自定义配置」自己填。
          </p>
        )}

        <p className="text-[11px] leading-relaxed text-(--color-text-muted)">
          星标是默认模型，Agent 请求这些模型名时会路由到这个供应商。Key 只保存在本机，随账号同步的接口接通后会改成服务端加密存储。
        </p>
      </div>
    </SettingsPanel>
  )
}
