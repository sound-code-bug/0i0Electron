import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Images,
  Loader2,
  PencilLine,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import SettingSelect from '@/components/settings/components/SettingSelect'
import { RATIOS, REF_TYPES, STYLES } from './constants'
import ReferencePickerDialog from './ReferencePickerDialog'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  generation: ImageGenerationController
}

export default function PromptPanel({ generation }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  /** 参考图默认只露前三个核心维度，其余收进「更多」 */
  const [showAllRefs, setShowAllRefs] = useState(false)

  const {
    prompt,
    setPrompt,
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
    unitPrice,
    totalPrice,
    availablePoints,
    minTier,
    style,
    setStyle,
    count,
    setCount,
    generating,
    editSource,
    refs,
    generate,
    removeEditSource,
    removeReference,
    updateReferenceWeight,
    refPickerKey,
    refPicking,
    openReferencePicker,
    closeReferencePicker,
    pickReferenceFromLibrary,
    pickReferenceLocal,
  } = generation

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [prompt])

  /*
   * 参考图默认只显示三个核心维度（面部 / 人物 / 动作）。
   *
   * 但只要有维度已经传了图或写了描述，就必须露出来 —— 否则用户上传完
   * 折叠起来就找不到入口，也无法确认这次到底带了哪些参考。
   */
  const coreRefKeys = ['face', 'character', 'action'] as const
  const visibleRefTypes = REF_TYPES.filter(
    (ref) =>
      showAllRefs ||
      (coreRefKeys as readonly string[]).includes(ref.key) ||
      Boolean(refs[ref.key].url),
  )
  const hiddenRefCount = REF_TYPES.length - visibleRefTypes.length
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

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      void generate()
    }
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-(--color-border) bg-(--color-bg-secondary)/30 md:h-full md:w-[360px] md:border-b-0 md:border-r">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-(--color-border) px-4 sm:px-5">
        <div className="flex size-7 items-center justify-center rounded-lg bg-(--color-accent)/15">
          <Wand2 className="size-3.5 text-(--color-accent)" />
        </div>
        <h1 className="text-[14px] font-semibold">
          {editSource ? '图片修改' : '文生图'}
        </h1>
      </div>

      <div className="flex-1 space-y-5 p-4 sm:p-5 md:overflow-y-auto">
        <div>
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
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">
              提示词 <span className="text-red-500 dark:text-red-400">*</span>
            </label>
            <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
              {prompt.length}/500
            </span>
          </div>
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value.slice(0, 500))}
            onKeyDown={handleKeyDown}
            placeholder="描述你想要的画面，例如：雨夜的东京街头，霓虹灯倒映在湿漉漉的柏油路上，一个撑伞的女人走过…"
            rows={5}
            className="w-full resize-none rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-[13px] leading-relaxed outline-none transition-all placeholder:text-(--color-text-secondary)/70 focus:border-(--color-accent) focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]"
          />
          <p className="mt-1.5 text-[10.5px] text-(--color-text-secondary)">
            ⌘ + Enter 快速生成
          </p>
        </div>

        {editSource && (
          <div className="rounded-xl border border-(--color-accent)/25 bg-(--color-accent)/8 p-3">
            <div className="flex items-center gap-3">
              <img
                src={editSource.url}
                alt="待修改图片"
                className="size-14 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12px] font-medium">
                  <PencilLine className="size-3.5 text-(--color-accent)" />
                  修改图片
                </div>
                <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-(--color-text-secondary)">
                  当前图片会作为参考图，新的提示词会用于生成修改结果
                </p>
              </div>
              <button
                type="button"
                onClick={removeEditSource}
                title="退出修改模式"
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-red-500 dark:hover:text-red-400"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">负向提示词</label>
            <span className="text-[10.5px] text-(--color-text-secondary)">可选</span>
          </div>
          <textarea
            value={negative}
            onChange={(event) => setNegative(event.target.value.slice(0, 200))}
            placeholder="不希望出现的元素，例如：模糊、畸变、多余手指"
            rows={2}
            className="w-full resize-none rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-[13px] leading-relaxed outline-none transition-all placeholder:text-(--color-text-secondary)/70 focus:border-(--color-accent) focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label className="text-[12.5px] font-medium">
              参考图
              <span className="ml-1 text-[10.5px] font-normal text-(--color-text-secondary)">
                可选 · 强度 0 ~ 1
              </span>
            </label>
            <button
              type="button"
              onClick={() => openReferencePicker('face')}
              className="flex shrink-0 items-center gap-1 rounded-md border border-(--color-border) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
            >
              <Images className="size-3" />
              从素材库选择
            </button>
          </div>

          <div className="space-y-2.5">
            {visibleRefTypes.map(({ key, label, icon: Icon }) => {
              const slot = refs[key]
              const hasImage = Boolean(slot.url)
              return (
                <div
                  key={key}
                  className="rounded-xl border border-(--color-border) bg-(--color-bg-primary) p-2.5"
                >
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openReferencePicker(key)}
                      title={hasImage ? '更换图片' : '选择图片'}
                      className="group relative size-12 shrink-0 overflow-hidden rounded-lg border border-dashed border-(--color-border) bg-(--color-surface-muted) transition-colors hover:border-(--color-accent)/50"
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
                        className="mt-1.5 h-1 w-full cursor-pointer accent-(--color-accent) disabled:cursor-not-allowed disabled:opacity-40"
                      />

                      <p className="mt-1 truncate text-[10px] text-(--color-text-secondary)/70">
                        {hasImage ? slot.name : '点击图标上传'}
                      </p>
                    </div>
                  </div>

                </div>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowAllRefs((value) => !value)}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-(--color-border) py-1.5 text-[11px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
          >
            {showAllRefs ? (
              <>
                <ChevronUp className="size-3" />
                收起更多维度
              </>
            ) : (
              <>
                <ChevronDown className="size-3" />
                展开更多维度
                {hiddenRefCount > 0 && (
                  <span className="tabular-nums">（{hiddenRefCount}）</span>
                )}
              </>
            )}
          </button>
        </div>

        {/* 选择参考图弹窗：上方维度 tags，下方素材卡片，第一张为本地添加 */}
        <ReferencePickerDialog
          open={refPickerKey !== null}
          initialType={refPickerKey ?? 'face'}
          picking={refPicking}
          onClose={closeReferencePicker}
          onPickLibrary={(key, asset) => void pickReferenceFromLibrary(key, asset)}
          onPickLocal={(key, file) => void pickReferenceLocal(key, file)}
        />

        <div>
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
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">画质</label>
            <span className="text-[10.5px] text-(--color-text-secondary)">
              价格按张计算
            </span>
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
        </div>

        <div>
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
        </div>

        <div>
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
        </div>
      </div>

      <div className="sticky bottom-0 z-10 shrink-0 border-t border-(--color-border) bg-(--color-bg-secondary) p-4 md:static md:bg-transparent">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-(--color-text-secondary)">
            预计消耗
            <b
              className={`ml-1 tabular-nums ${
                tiers.length > 0 && totalPrice > availablePoints
                  ? 'text-red-500 dark:text-red-400'
                  : 'text-(--color-accent-text)'
              }`}
            >
              {totalPrice}
            </b>
            积分
          </span>
          <span className="text-(--color-text-secondary)">
            {tiers.length === 0
              ? '价格加载中…'
              : unitPrice > 0
                ? `${unitPrice} 积分/张 × ${count} 张`
                : '当前模型免费'}
            {tiers.length > 0 && availablePoints > 0 && ` · 余额 ${availablePoints}`}
          </span>
        </div>
        <Button
          className="h-11 w-full gap-2 bg-(--color-accent-strong) text-(--color-accent-fg) transition-all hover:opacity-90 active:scale-[0.98]"
          onClick={() => void generate()}
          disabled={generating || !prompt.trim()}
        >
          {generating ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              生成中…
            </>
          ) : editSource ? (
            <>
              <PencilLine className="size-4" />
              生成修改图
            </>
          ) : (
            <>
              <Sparkles className="size-4" />
              生成
            </>
          )}
        </Button>
      </div>
    </aside>
  )
}
