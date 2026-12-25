import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ImagePlus,
  Images,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import SettingSelect from '@/components/settings/components/SettingSelect'
import { RATIOS, REF_TYPES, STYLES } from './constants'
import type { ImageGenerationController } from './useImageGeneration'

export type SettingsTab = 'model' | 'canvas' | 'refs'

interface Props {
  open: boolean
  initialTab?: SettingsTab
  generation: ImageGenerationController
  onClose: () => void
}

const TABS: { key: SettingsTab; label: string; icon: typeof Sparkles }[] = [
  { key: 'model', label: '模型与提示词', icon: Sparkles },
  { key: 'canvas', label: '画面与风格', icon: SlidersHorizontal },
  { key: 'refs', label: '参考图', icon: Images },
]

const TAB_TITLES: Record<SettingsTab, { title: string; hint: string }> = {
  model: { title: '模型与提示词', hint: '选择图像模型，并补充不希望出现的元素' },
  canvas: { title: '画面与风格', hint: '设置比例、画质、风格与每次生成数量' },
  refs: { title: '参考图', hint: '按维度上传参考图，并调节参考强度' },
}

/**
 * 图片生成设置弹窗：外壳沿用「设置」窗口的样式与左侧分组导航，
 * 把原先左侧面板里的模型、负向提示词、参考图、比例、画质、风格、数量统一收进来。
 */
export default function ImageSettingsDialog({
  open,
  initialTab = 'model',
  generation,
  onClose,
}: Props) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)

  const {
    negative,
    setNegative,
    ratio,
    setRatio,
    quality,
    setQuality,
    tiers,
    imageModelId,
    setImageModelId,
    imageModels,
    minTier,
    style,
    setStyle,
    count,
    setCount,
    generating,
    refs,
    openReferencePicker,
    removeReference,
    updateReferenceWeight,
  } = generation

  useEffect(() => {
    if (open) setActiveTab(initialTab)
  }, [open, initialTab])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const imageModelOptions = imageModels.map((item) => {
    const firstTier = item.tiers.find((tier) => tier.available) ?? item.tiers[0]
    const priceText =
      firstTier && firstTier.unit > 0 ? `${firstTier.unit} 积分/张起` : '免费'
    return {
      value: item.model.identifier,
      label: item.model.name || item.model.identifier,
      hint: [item.model.provider, item.model.identifier, priceText]
        .filter(Boolean)
        .join(' · '),
    }
  })

  const activeRefCount = REF_TYPES.filter(({ key }) => Boolean(refs[key].url)).length
  const titleMeta = TAB_TITLES[activeTab]

  const renderNav = () => (
    <nav className="flex flex-col gap-0.5 px-2.5">
      <div className="settings-section-label px-3 pb-1 pt-3 text-[10px] font-medium">
        图片生成
      </div>
      {TABS.map(({ key, label, icon: Icon }) => {
        const active = key === activeTab
        return (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`settings-nav-item flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] ${
              active ? 'is-active font-medium' : ''
            }`}
          >
            <Icon className="size-4 shrink-0" strokeWidth={1.8} />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {key === 'refs' && activeRefCount > 0 && (
              <span className="shrink-0 text-[10.5px] tabular-nums text-(--color-text-muted)">
                {activeRefCount}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )

  const renderModelTab = () => (
    <div className="space-y-4">
      <section className="settings-group p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <label className="text-[12.5px] font-medium">图像模型</label>
          <span className="text-[10.5px] text-(--color-text-secondary)">
            {imageModels.length > 0 ? `${imageModels.length} 个可用` : ''}
          </span>
        </div>
        <SettingSelect
          value={imageModelId}
          options={imageModelOptions}
          onChange={setImageModelId}
          disabled={generating || imageModels.length === 0}
          placeholder={imageModels.length === 0 ? '正在读取模型…' : '请选择图像模型'}
          className="!h-10 w-full text-[12.5px]"
        />
      </section>

      <section className="settings-group p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <label className="text-[12.5px] font-medium">负向提示词</label>
          <span className="text-[10.5px] text-(--color-text-secondary)">可选</span>
        </div>
        <textarea
          value={negative}
          onChange={(event) => setNegative(event.target.value.slice(0, 200))}
          placeholder="不希望出现的元素，例如：模糊、畸变、多余手指"
          rows={4}
          className="w-full resize-none rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-[13px] leading-relaxed outline-none transition-all placeholder:text-(--color-text-secondary)/70 focus:border-(--color-accent) focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]"
        />
        <p className="mt-1.5 text-right text-[10.5px] tabular-nums text-(--color-text-secondary)">
          {negative.length}/200
        </p>
      </section>
    </div>
  )

  const renderCanvasTab = () => (
    <div className="space-y-4">
      <section className="settings-group p-4">
        <label className="mb-2 block text-[12.5px] font-medium">画面比例</label>
        <div className="flex flex-wrap gap-2">
          {RATIOS.map((item) => {
            const active = ratio === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setRatio(item.value)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[12px] transition-all ${
                  active
                    ? 'border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)'
                    : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:text-(--color-text-primary)'
                }`}
              >
                <span
                  className={`inline-block rounded-sm border ${
                    active ? 'border-(--color-accent)' : 'border-current'
                  }`}
                  style={{
                    width:
                      item.value === '1:1'
                        ? 14
                        : item.value === '4:3' || item.value === '16:9'
                          ? 16
                          : 11,
                    height:
                      item.value === '1:1'
                        ? 14
                        : item.value === '4:3' || item.value === '16:9'
                          ? 12
                          : 16,
                    opacity: 0.6,
                  }}
                />
                {item.label}
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-group p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <label className="text-[12.5px] font-medium">画质</label>
          <span className="text-[10.5px] text-(--color-text-secondary)">价格按张计算</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {tiers.length === 0 && (
            <div className="col-span-3 rounded-lg border border-dashed border-(--color-border) px-3 py-2.5 text-center text-[11px] text-(--color-text-secondary)">
              价格加载中…
            </div>
          )}
          {tiers.map((item) => {
            const active = quality === item.key
            const disabled = item.available === false
            return (
              <button
                key={item.key}
                type="button"
                disabled={disabled}
                onClick={() => setQuality(item.key)}
                title={
                  disabled
                    ? `当前模型最低支持 ${minTier.toUpperCase()}，无法生成 ${item.label}`
                    : `${item.label} 画质`
                }
                className={`rounded-lg border px-2 py-2 text-center transition-all ${
                  disabled
                    ? 'cursor-not-allowed border-(--color-border) opacity-40'
                    : active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10'
                      : 'border-(--color-border) hover:border-(--color-accent)/30'
                }`}
              >
                <span
                  className={`block text-[12.5px] font-medium ${
                    active && !disabled
                      ? 'text-(--color-accent-text)'
                      : 'text-(--color-text-primary)'
                  }`}
                >
                  {item.label}
                </span>
                <span className="mt-0.5 block text-[10px] tabular-nums text-(--color-text-secondary)">
                  {item.unit > 0 ? `${item.unit} 积分/张` : '免费'}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-group p-4">
        <label className="mb-2 block text-[12.5px] font-medium">风格</label>
        <div className="flex flex-wrap gap-2">
          {STYLES.map((item) => {
            const active = style === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setStyle(item.value)}
                className={`rounded-lg border px-3 py-1.5 text-[12px] transition-all ${
                  active
                    ? 'border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)'
                    : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30 hover:text-(--color-text-primary)'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-group p-4">
        <label className="mb-2 block text-[12.5px] font-medium">生成数量</label>
        <div className="flex items-center gap-1 rounded-lg border border-(--color-border) p-1">
          {[1, 2, 4].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setCount(value)}
              className={`flex-1 rounded-md py-1.5 text-[12px] transition-all ${
                count === value
                  ? 'bg-(--color-accent)/15 font-medium text-(--color-accent-text)'
                  : 'text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)'
              }`}
            >
              {value} 张
            </button>
          ))}
        </div>
      </section>
    </div>
  )

  const renderRefsTab = () => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-(--color-text-secondary)">
          可选 · 单次最多携带 6 张 · 强度 0 ~ 1
        </p>
        <button
          type="button"
          onClick={() => openReferencePicker('face')}
          className="flex shrink-0 items-center gap-1 rounded-md border border-(--color-border) px-2 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
        >
          <Images className="size-3" />
          从素材库选择
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {REF_TYPES.map(({ key, label, icon: Icon, hint }) => {
          const slot = refs[key]
          const hasImage = Boolean(slot.url)
          return (
            <div key={key} className="settings-group p-3">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => openReferencePicker(key)}
                  title={hasImage ? '更换图片' : '选择图片'}
                  className="group relative size-16 shrink-0 overflow-hidden rounded-xl border border-dashed border-(--color-border) bg-(--color-surface-muted) transition-colors hover:border-(--color-accent)/50"
                >
                  {hasImage ? (
                    <>
                      <img src={slot.url} alt={label} className="size-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                        <ImagePlus className="size-4 text-white" />
                      </span>
                    </>
                  ) : (
                    <span className="flex size-full items-center justify-center text-(--color-text-secondary) transition-colors group-hover:text-(--color-accent)">
                      <Icon className="size-5" />
                    </span>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Icon className="size-3 shrink-0 text-(--color-text-secondary)" />
                      <span className="truncate text-[12px] font-medium">{label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <span
                        className={`text-[10.5px] tabular-nums ${
                          hasImage
                            ? 'text-(--color-accent-text)'
                            : 'text-(--color-text-secondary)/70'
                        }`}
                      >
                        {slot.weight.toFixed(2)}
                      </span>
                      {hasImage && (
                        <button
                          type="button"
                          onClick={() => removeReference(key)}
                          title="移除参考图"
                          className="flex size-4 items-center justify-center rounded text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-red-500 dark:hover:text-red-400"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </span>
                  </div>

                  <p className="mt-0.5 truncate text-[10px] text-(--color-text-secondary)/70">
                    {hasImage ? slot.name : hint}
                  </p>

                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={slot.weight}
                    disabled={!hasImage}
                    onChange={(event) =>
                      updateReferenceWeight(key, Number(event.target.value))
                    }
                    className="mt-2 h-1 w-full cursor-pointer accent-(--color-accent) disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )

  // 挂到 body，避免被页面进场动画残留的 transform 当成 fixed 包含块
  return createPortal(
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="图片生成设置"
        onClick={(event) => event.stopPropagation()}
        className="settings-shell animate-page-enter flex h-[min(640px,88vh)] w-full max-w-[960px] overflow-hidden rounded-[22px] border border-(--color-border) shadow-[0_32px_90px_-32px_rgba(0,0,0,0.6)]"
      >
        <aside className="hidden w-[204px] shrink-0 flex-col border-r border-(--color-border)/60 md:flex">
          <div className="flex shrink-0 items-center gap-2.5 px-5 pb-4 pt-6">
            <span className="settings-title-mark">
              <SlidersHorizontal className="size-3.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold tracking-tight text-(--color-text-primary)">
                生成设置
              </div>
              <div className="mt-0.5 truncate text-[10.5px] text-(--color-text-muted)">
                模型、画面与参考图
              </div>
            </div>
          </div>
          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-4">{renderNav()}</div>
        </aside>

        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-5">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-(--color-text-primary)">
                {titleMeta.title}
              </h3>
              <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
                {titleMeta.hint}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* 小屏：左侧导航退化为横向标签 */}
          <div className="flex shrink-0 gap-1.5 overflow-x-auto px-6 pb-2 md:hidden">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = key === activeTab
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${
                    active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)'
                      : 'border-(--color-border) text-(--color-text-secondary)'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              )
            })}
          </div>

          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-1">
            {activeTab === 'model' && renderModelTab()}
            {activeTab === 'canvas' && renderCanvasTab()}
            {activeTab === 'refs' && renderRefsTab()}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
