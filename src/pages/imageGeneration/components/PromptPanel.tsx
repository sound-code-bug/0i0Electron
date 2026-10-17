import { useEffect, useRef, type KeyboardEvent } from 'react'
import { ImagePlus, Loader2, PencilLine, Sparkles, Wand2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RATIOS, REF_TYPES, STYLES } from './constants'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  generation: ImageGenerationController
}

export default function PromptPanel({ generation }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const refInputs = useRef<Partial<Record<string, HTMLInputElement | null>>>({})

  const {
    prompt,
    setPrompt,
    negative,
    setNegative,
    ratio,
    setRatio,
    style,
    setStyle,
    count,
    setCount,
    generating,
    editSource,
    refs,
    generate,
    removeEditSource,
    changeReference,
    removeReference,
    updateReferenceWeight,
  } = generation

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [prompt])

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
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">参考图</label>
            <span className="text-[10.5px] text-(--color-text-secondary)">
              可选 · 强度 0 ~ 1
            </span>
          </div>

          <div className="space-y-2.5">
            {REF_TYPES.map(({ key, label, icon: Icon }) => {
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
                      onClick={() => refInputs.current[key]?.click()}
                      title={hasImage ? '更换图片' : '上传图片'}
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

                  <input
                    ref={(element) => {
                      refInputs.current[key] = element
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      void changeReference(key, event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                </div>
              )
            })}
          </div>
        </div>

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
