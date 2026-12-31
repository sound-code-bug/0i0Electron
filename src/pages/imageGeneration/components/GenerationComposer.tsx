import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  Crop,
  Images,
  Layers,
  Loader2,
  PencilLine,
  Plus,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { REF_TYPES, STYLES } from './constants'
import ParamsPopover from './ParamsPopover'
import type { SettingsTab } from './ImageSettingsDialog'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  generation: ImageGenerationController
  /** 打开设置弹窗并定位到对应分组 */
  onOpenSettings: (tab: SettingsTab) => void
}

const MAX_PROMPT_LENGTH = 500
const MAX_REFS = 6

/** 卸载前保留退出动画时长，与 GenerationStyles 中的 params-pop-out 对齐 */
const MENU_EXIT_DURATION = 150

function QuickTab({
  icon: Icon,
  active = false,
  onClick,
  children,
}: {
  icon: LucideIcon
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors ${
        active
          ? 'border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)'
          : 'border-(--dlg-border) bg-(--dlg-panel-solid) text-(--dlg-text-mid) hover:border-(--color-accent)/40 hover:text-(--dlg-text)'
      }`}
    >
      <Icon className="size-3.5" strokeWidth={1.8} />
      {children}
    </button>
  )
}

function ParamChip({
  icon: Icon,
  title,
  disabled = false,
  onClick,
  children,
}: {
  icon?: LucideIcon
  title?: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11.5px] text-(--dlg-text-mid) transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
    >
      {Icon && <Icon className="size-3.5 shrink-0" strokeWidth={1.8} />}
      {children}
    </button>
  )
}

/**
 * 对话式底部输入区：左侧「+ 参考内容」卡片 + 中间提示词输入 + 底部参数条与发送键，
 * 版式对齐参考稿；所有参数点击后打开与「设置」一致的设置弹窗对应分组。
 */
export default function GenerationComposer({ generation, onOpenSettings }: Props) {
  const {
    prompt,
    setPrompt,
    ratio,
    quality,
    style,
    count,
    tiers,
    totalPrice,
    availablePoints,
    imageModels,
    imageModelId,
    setImageModelId,
    selectedImageModel,
    generating,
    editSource,
    removeEditSource,
    refs,
    removeReference,
    openReferencePicker,
    generate,
  } = generation
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [paramsOpen, setParamsOpen] = useState(false)
  const paramsRef = useRef<HTMLDivElement>(null)
  const [modelOpen, setModelOpen] = useState(false)
  const [modelRender, setModelRender] = useState(false)
  const modelRef = useRef<HTMLDivElement>(null)

  // 模型菜单保留收起动画，关闭后再卸载
  useEffect(() => {
    if (modelOpen) {
      setModelRender(true)
      return
    }
    const timer = window.setTimeout(() => setModelRender(false), MENU_EXIT_DURATION)
    return () => window.clearTimeout(timer)
  }, [modelOpen])

  // 点击或触屏点按外部 / 按 Esc 时收起模型菜单
  useEffect(() => {
    if (!modelOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!modelRef.current?.contains(event.target as Node)) {
        setModelOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModelOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [modelOpen])

  // 点击或触屏点按面板外部 / 按 Esc 时收起参数浮层（pointerdown 同时覆盖鼠标与触屏）
  useEffect(() => {
    if (!paramsOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!paramsRef.current?.contains(event.target as Node)) {
        setParamsOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setParamsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [paramsOpen])

  const selectedRefs = REF_TYPES.flatMap(({ key, label }) => {
    const slot = refs[key]
    return slot.url ? [{ key, label, slot }] : []
  })
  const referenceCount = selectedRefs.length + (editSource ? 1 : 0)
  const styleLabel = STYLES.find((item) => item.value === style)?.label ?? '无'
  const modelLabel =
    selectedImageModel?.model.name ||
    selectedImageModel?.model.identifier ||
    '图像模型'
  const canSend = prompt.trim().length > 0 && !generating

  // 输入框随内容自动增高，超过上限后内部滚动
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 160
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [prompt])

  const submit = () => {
    if (!canSend) return
    void generate()
  }

  return (
    <div className="shrink-0 pb-6 pt-2">
      <div className="mx-auto w-full max-w-[820px] px-6">
        {/* 快捷入口行：样式对齐参考稿的库标签行 */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <QuickTab
            icon={SlidersHorizontal}
            onClick={() => onOpenSettings('model')}
          >
            生成设置
          </QuickTab>
          <QuickTab
            icon={Images}
            active={referenceCount > 0}
            onClick={() => onOpenSettings('refs')}
          >
            参考内容
            {referenceCount > 0 && (
              <span className="tabular-nums">{referenceCount}</span>
            )}
          </QuickTab>
          <QuickTab icon={Layers} onClick={() => openReferencePicker('face')}>
            素材库
          </QuickTab>
        </div>

        <div
          className={`relative rounded-[20px] border bg-(--dlg-panel-solid) shadow-[0_18px_44px_-32px_rgba(0,0,0,0.45)] transition-colors ${
            generating
              ? 'border-(--color-accent)/40'
              : 'border-(--dlg-border) focus-within:border-(--color-accent)/40'
          }`}
        >
          {/* 修改模式：携带的原图底图 */}
          {editSource && (
            <div className="flex items-center gap-2.5 px-3 pt-3">
              <div className="size-12 shrink-0 overflow-hidden rounded-lg border border-(--dlg-border)">
                <img
                  src={editSource.url}
                  alt="正在修改的图片"
                  className="size-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[12px] font-medium text-(--dlg-text)">
                  <PencilLine className="size-3.5 text-(--color-accent)" />
                  图片修改模式
                </p>
                <p className="mt-0.5 truncate text-[11px] text-(--dlg-text-muted)">
                  将在原图基础上按提示词修改
                </p>
              </div>
              <button
                type="button"
                onClick={removeEditSource}
                title="退出修改模式"
                className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* 已选参考图缩略图 */}
          {selectedRefs.length > 0 && (
            <div className="flex flex-wrap gap-2 px-3 pt-3">
              {selectedRefs.map(({ key, label, slot }) => (
                <div
                  key={key}
                  className="group relative size-12 overflow-hidden rounded-lg border border-(--dlg-border)"
                  title={slot.name || label}
                >
                  <img
                    src={slot.url}
                    alt={label}
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 text-[9px] leading-3.5 text-white">
                    {label}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeReference(key)}
                    title="移除参考图"
                    className="absolute right-0.5 top-0.5 grid size-4 cursor-pointer place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <X className="size-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 输入行：左侧参考内容卡片 + 中间 textarea */}
          <div className="flex items-start gap-3 p-3">
            <button
              type="button"
              onClick={() => onOpenSettings('refs')}
              disabled={generating}
              title="添加参考内容"
              className="flex size-[76px] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-(--dlg-border-strong) bg-(--dlg-surface) text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="size-4" />
              <span className="text-[10.5px]">参考内容</span>
              {referenceCount > 0 && (
                <span className="text-[10px] tabular-nums text-(--color-accent-text)">
                  {referenceCount}/{MAX_REFS}
                </span>
              )}
            </button>

            <textarea
              ref={textareaRef}
              value={prompt}
              disabled={generating}
              onChange={(event) =>
                setPrompt(event.target.value.slice(0, MAX_PROMPT_LENGTH))
              }
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  (event.metaKey || event.ctrlKey)
                ) {
                  event.preventDefault()
                  submit()
                }
              }}
              rows={2}
              placeholder="描述你想生成的画面，例如：黄昏海边奔跑的白猫，电影感光影，浅景深…"
              aria-label="图片生成提示词"
              className="min-h-[76px] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[14px] leading-relaxed text-(--dlg-text) outline-none [scrollbar-width:none] placeholder:text-(--dlg-text-faint) [&::-webkit-scrollbar]:hidden disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          {/* 底部工具条：内联参数 chips + 花费 + 发送 */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-0.5">
              <ParamChip
                icon={Sparkles}
                title="参考内容与生成模式"
                onClick={() => onOpenSettings('refs')}
              >
                {referenceCount > 0 ? '参考生成' : '文生图'}
                <ChevronDown className="size-3 opacity-60" />
              </ParamChip>
              {/* 比例 / 分辨率 / 数量：点击展开参数浮层，再次点击或点外部/Esc 收起 */}
              <div ref={paramsRef} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => setParamsOpen((prev) => !prev)}
                  aria-expanded={paramsOpen}
                  aria-haspopup="dialog"
                  title="调整画面比例、分辨率与数量"
                  className="inline-flex h-7 cursor-pointer touch-manipulation items-center gap-0.5 rounded-lg px-0.5 text-[11.5px] text-(--dlg-text-mid) transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
                >
                  {paramsOpen ? (
                    <>
                      <SlidersHorizontal className="size-3.5 shrink-0" strokeWidth={1.8} />
                      <span className="px-1">参数</span>
                      <ChevronDown className="size-3 rotate-180 opacity-60" />
                    </>
                  ) : (
                    <>
                      <span className="inline-flex h-7 items-center gap-1 rounded-lg px-2">
                        <Crop className="size-3.5 shrink-0" strokeWidth={1.8} />
                        {ratio}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-2">
                        {quality.toUpperCase()}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-2">
                        {count} 张
                      </span>
                    </>
                  )}
                </button>
                <ParamsPopover
                  open={paramsOpen}
                  generation={generation}
                  onClose={() => setParamsOpen(false)}
                />
              </div>
              {styleLabel !== '无' && (
                <ParamChip
                  title="风格"
                  onClick={() => onOpenSettings('canvas')}
                >
                  {styleLabel}
                </ParamChip>
              )}
              {/* 图像模型：点击向上弹出模型列表 */}
              <div ref={modelRef} className="relative inline-flex">
                <ParamChip
                  title="图像模型"
                  disabled={generating}
                  onClick={() => setModelOpen((prev) => !prev)}
                >
                  <span className="max-w-[160px] truncate">{modelLabel}</span>
                  <ChevronDown
                    className={`size-3 opacity-60 transition-transform duration-200 ${
                      modelOpen ? 'rotate-180' : ''
                    }`}
                  />
                </ParamChip>

                {modelRender && (
                  <div
                    role="menu"
                    aria-label="选择图像模型"
                    onClick={(event) => event.stopPropagation()}
                    className={`absolute bottom-[calc(100%+8px)] left-0 z-40 max-h-[min(60vh,340px)] w-[260px] origin-bottom-left overflow-y-auto rounded-2xl border border-(--dlg-border) bg-(--dlg-panel-solid) p-1.5 text-(--dlg-text) shadow-[0_16px_44px_-12px_rgba(0,0,0,0.4)] ${
                      modelOpen
                        ? 'animate-[params-pop-in_160ms_cubic-bezier(0.16,1,0.3,1)_both]'
                        : 'pointer-events-none animate-[params-pop-out_150ms_ease-in_both]'
                    }`}
                  >
                    <div className="px-2 pb-1 pt-1 text-[10.5px] font-medium text-(--dlg-text-muted)">
                      选择图像模型
                    </div>
                    {imageModels.length === 0 ? (
                      <div className="px-2 py-1.5 text-[11px] text-(--dlg-text-muted)">
                        正在读取模型…
                      </div>
                    ) : (
                      imageModels.map((item) => {
                        const selected =
                          item.model.identifier ===
                          (selectedImageModel?.model.identifier ?? imageModelId)
                        const available = item.tiers.filter((tier) => tier.available)
                        const units = available
                          .map((tier) => tier.unit)
                          .filter((unit) => unit > 0)
                        const minUnit = units.length ? Math.min(...units) : 0
                        const description = [
                          item.model.provider,
                          available.map((tier) => tier.label).join('/') ||
                            item.min_tier.toUpperCase(),
                          minUnit > 0 ? `${minUnit} 积分起` : '免费',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                        return (
                          <button
                            key={item.model.identifier}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => {
                              setImageModelId(item.model.identifier)
                              setModelOpen(false)
                            }}
                            className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left outline-none transition-colors ${
                              selected
                                ? 'bg-(--color-accent)/8'
                                : 'hover:bg-(--dlg-hover)'
                            }`}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span
                                  className={`truncate text-[12px] ${
                                    selected
                                      ? 'font-semibold text-(--dlg-text)'
                                      : 'font-medium text-(--dlg-text-mid)'
                                  }`}
                                >
                                  {item.model.name || item.model.identifier}
                                </span>
                                <span className="shrink-0 truncate rounded-[4px] bg-(--dlg-surface) px-1 py-px font-mono text-[9.5px] text-(--dlg-text-muted)">
                                  {item.model.identifier}
                                </span>
                              </span>
                              {description && (
                                <span className="mt-0.5 block truncate text-[10.5px] text-(--dlg-text-muted)">
                                  {description}
                                </span>
                              )}
                            </span>
                            {selected && (
                              <Check className="size-4 shrink-0 text-(--color-accent-text)" />
                            )}
                          </button>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[11.5px] text-(--dlg-text-muted)">
                {tiers.length === 0 ? (
                  '价格加载中…'
                ) : totalPrice > 0 ? (
                  <>
                    花费
                    <b
                      className={`mx-1 tabular-nums ${
                        totalPrice > availablePoints
                          ? 'text-red-500 dark:text-red-400'
                          : 'text-(--dlg-text)'
                      }`}
                    >
                      {totalPrice}
                    </b>
                    积分
                  </>
                ) : (
                  '免费'
                )}
              </span>
              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                title={generating ? '正在生成…' : '发送生成'}
                aria-label="发送生成"
                className={`grid size-9 shrink-0 place-items-center rounded-full transition-all outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
                  canSend
                    ? 'cursor-pointer bg-(--dlg-send-bg) text-(--dlg-send-fg) hover:opacity-90 active:scale-95'
                    : 'cursor-not-allowed bg-(--dlg-surface-strong) text-(--dlg-text-faint)'
                }`}
              >
                {generating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowUp className="size-4" strokeWidth={2.2} />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[10.5px] text-(--dlg-text-faint)">
          <span>
            {generating
              ? '正在生成，请稍候…'
              : 'Ctrl / ⌘ + Enter 快速发送，参数可在设置中调整'}
          </span>
          <span className="shrink-0 tabular-nums">
            {prompt.length}/{MAX_PROMPT_LENGTH}
          </span>
        </div>
      </div>
    </div>
  )
}
