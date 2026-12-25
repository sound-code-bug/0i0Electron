import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  Check,
  ChevronDown,
  Clapperboard,
  ImagePlus,
} from 'lucide-react'

import type { ClientImageModelOptions } from '@/services/api/client-chat'
import type { VideoModelOptions } from '@/services/api/client-video'
import type { ImageGenerationController } from './useImageGeneration'
import type { VideoGenerationController } from './video/useVideoGeneration'

export type GenerationMode = 'image' | 'video'

interface Props {
  mode: GenerationMode
  onModeChange: (mode: GenerationMode) => void
  image: ImageGenerationController
  video: VideoGenerationController
}

type MenuOption =
  | { key: 'mode-image'; kind: 'mode'; mode: GenerationMode }
  | { key: string; kind: 'image-model'; identifier: string }
  | { key: 'mode-video'; kind: 'mode'; mode: GenerationMode }
  | { key: string; kind: 'video-model'; identifier: string }

/** 卸载前保留退出动画时长，与 GenerationStyles 中的 params-pop-out 对齐 */
const EXIT_DURATION = 150

function describeImageModel(item: ClientImageModelOptions): string {
  const available = item.tiers.filter((tier) => tier.available)
  const qualities =
    available.map((tier) => tier.label).join('/') ||
    item.min_tier.toUpperCase()
  const units = available.map((tier) => tier.unit).filter((unit) => unit > 0)
  const minUnit = units.length ? Math.min(...units) : 0
  return [
    item.model.provider,
    qualities,
    minUnit > 0 ? `${minUnit} 积分起` : '免费',
  ]
    .filter(Boolean)
    .join(' · ')
}

function describeVideoModel(item: VideoModelOptions): string {
  const durations = item.durations.slice().sort((a, b) => a - b)
  const durationText = durations.length
    ? `${durations[0]}-${durations[durations.length - 1]}s`
    : ''
  return [
    item.model.provider,
    durationText,
    item.points_per_second > 0
      ? `${item.points_per_second} 积分/秒`
      : '免费',
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * 页面左上角的模型标识与功能切换控件：
 * 收起时显示当前选中的模型；展开后展示「图片生成 / 视频生成」与对应模型列表。
 * 支持键盘方向键导航、Enter 选择、Esc 关闭与点击外部收起。
 */
export default function GenerationModeMenu({
  mode,
  onModeChange,
  image,
  video,
}: Props) {
  const [open, setOpen] = useState(false)
  const [render, setRender] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  // 手风琴面板展开状态；单面板展开时值为 { image: true, video: false } 之类
  const [expanded, setExpanded] = useState<Record<GenerationMode, boolean>>({
    image: mode === 'image',
    video: mode === 'video',
  })
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const {
    imageModels,
    imageModelId,
    selectedImageModel,
    setImageModelId,
  } = image
  const {
    videoModels,
    videoModelId,
    selectedVideoModel,
    setVideoModelId,
  } = video

  const modelLabel =
    mode === 'image'
      ? selectedImageModel?.model.name ||
        selectedImageModel?.model.identifier ||
        '图像模型'
      : selectedVideoModel?.model.name ||
        selectedVideoModel?.model.identifier ||
        videoModelId ||
        '视频模型'

  // 只把已展开面板里的模型纳入可导航选项
  const options = useMemo<MenuOption[]>(() => {
    const list: MenuOption[] = [{ key: 'mode-image', kind: 'mode', mode: 'image' }]
    if (expanded.image) {
      for (const item of imageModels) {
        list.push({
          key: `image-model:${item.model.identifier}`,
          kind: 'image-model',
          identifier: item.model.identifier,
        })
      }
    }
    list.push({ key: 'mode-video', kind: 'mode', mode: 'video' })
    if (expanded.video) {
      for (const item of videoModels) {
        list.push({
          key: `video-model:${item.model.identifier}`,
          kind: 'video-model',
          identifier: item.model.identifier,
        })
      }
    }
    return list
  }, [imageModels, videoModels, expanded])

  const indexByKey = useMemo(() => {
    const map = new Map<string, number>()
    options.forEach((item, index) => map.set(item.key, index))
    return map
  }, [options])

  // 手风琴切换：已展开则收起；否则只展开该面板（保持同一时间仅一个面板展开）
  const togglePanel = (target: GenerationMode) => {
    if (expanded[target]) {
      setExpanded((prev) => ({ ...prev, [target]: false }))
      return
    }
    setExpanded({ image: target === 'image', video: target === 'video' })
    if (target !== mode) onModeChange(target)
  }

  // 打开菜单时只展开当前模式对应的面板
  useEffect(() => {
    if (!open) return
    setExpanded({ image: mode === 'image', video: mode === 'video' })
    // 仅在菜单打开时重置，避免切换模式时重复收起
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const selectedImageIdentifier =
    selectedImageModel?.model.identifier ?? imageModelId
  const selectedVideoIdentifier =
    selectedVideoModel?.model.identifier ?? videoModelId

  const optionSignature = options.map((item) => item.key).join('|')

  // 展开时索引定位到当前选中的一项
  useEffect(() => {
    if (!open) return
    const index = options.findIndex((item) => {
      if (item.kind === 'mode') return item.mode === mode
      return mode === 'image'
        ? item.kind === 'image-model' && item.identifier === selectedImageIdentifier
        : item.kind === 'video-model' && item.identifier === selectedVideoIdentifier
    })
    setActiveIndex(index >= 0 ? index : 0)
    // optionSignature 变化代表模型列表更新，避免每次渲染重定位
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    optionSignature,
    mode,
    selectedImageIdentifier,
    selectedVideoIdentifier,
  ])

  // 控制卸载时机，保留收起动画
  useEffect(() => {
    if (open) {
      setRender(true)
      return
    }
    const timer = window.setTimeout(() => setRender(false), EXIT_DURATION)
    return () => window.clearTimeout(timer)
  }, [open])

  // 外部点击 / Esc 关闭
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // 展开后把焦点放到菜单以接收键盘事件
  useEffect(() => {
    if (open && render) {
      menuRef.current?.focus()
    }
  }, [open, render])

  const choose = (option: MenuOption) => {
    if (option.kind === 'mode') {
      togglePanel(option.mode)
    } else if (option.kind === 'image-model') {
      setImageModelId(option.identifier)
      onModeChange('image')
    } else {
      setVideoModelId(option.identifier)
      onModeChange('video')
    }
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const total = options.length
    if (!total) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % total)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev - 1 + total) % total)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(total - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) choose(option)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const activeOption = options[activeIndex]

  const itemBase =
    'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors outline-none'
  const itemActive = 'bg-(--dlg-hover)'

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="切换生成功能与模型"
        className="inline-flex h-9 max-w-[320px] cursor-pointer touch-manipulation items-center gap-2 rounded-xl border border-(--dlg-border) bg-(--dlg-panel-solid) px-2.5 text-left transition-colors outline-none hover:border-(--color-accent)/40 hover:bg-(--dlg-hover) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
      >
        <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-(--color-accent)/12 text-(--color-accent-text)">
          {mode === 'image' ? (
            <ImagePlus className="size-3.5" strokeWidth={1.9} />
          ) : (
            <Clapperboard className="size-3.5" strokeWidth={1.9} />
          )}
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[9.5px] text-(--dlg-text-muted)">
            {mode === 'image' ? '图片生成' : '视频生成'}
          </span>
          <span className="max-w-[220px] truncate text-[12px] font-semibold text-(--dlg-text)">
            {modelLabel}
          </span>
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-(--dlg-text-muted) transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {render && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="生成功能与模型选择"
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
          className={`absolute left-0 top-[calc(100%+8px)] z-50 max-h-[min(70vh,460px)] w-[min(330px,calc(100vw-48px))] origin-top-left overflow-y-auto rounded-2xl border border-(--dlg-border) bg-(--dlg-panel-solid) p-1.5 text-(--dlg-text) shadow-[0_18px_50px_-14px_rgba(0,0,0,0.45)] outline-none ${
            open
              ? 'animate-[params-pop-in_160ms_cubic-bezier(0.16,1,0.3,1)_both]'
              : 'pointer-events-none animate-[params-pop-out_150ms_ease-in_both]'
          }`}
        >
          {/* 图片生成：手风琴面板 */}
          {(() => {
            const index = indexByKey.get('mode-image') ?? -1
            const active = index >= 0 && activeIndex === index
            const selected = mode === 'image'
            const panelOpen = expanded.image
            return (
              <div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  aria-expanded={panelOpen}
                  aria-controls="generation-panel-image"
                  onMouseEnter={() => {
                    if (index >= 0) setActiveIndex(index)
                  }}
                  onClick={() => togglePanel('image')}
                  className={`${itemBase} ${active ? itemActive : ''}`}
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-(--color-accent)/12 text-(--color-accent-text)">
                    <ImagePlus className="size-3.5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium">图片生成</span>
                    <span className="mt-0.5 block text-[10.5px] text-(--dlg-text-muted)">
                      文生图 / 参考生成 / 图片修改
                    </span>
                  </span>
                  {selected && (
                    <Check className="size-3.5 shrink-0 text-(--color-accent-text)" />
                  )}
                  <ChevronDown
                    className={`size-3.5 shrink-0 text-(--dlg-text-muted) transition-transform duration-200 ease-out ${
                      panelOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div
                  id="generation-panel-image"
                  aria-hidden={!panelOpen}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    panelOpen
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="my-1 ml-[18px] border-l border-(--dlg-border-soft) pl-2">
                      <div className="px-2 pb-1 pt-0.5 text-[9.5px] font-medium uppercase tracking-[0.06em] text-(--dlg-text-faint)">
                        图片模型
                      </div>
                      {imageModels.length === 0 ? (
                        <div className="px-2 py-1.5 text-[11px] text-(--dlg-text-muted)">
                          正在读取模型…
                        </div>
                      ) : (
                        imageModels.map((item) => {
                          const key = `image-model:${item.model.identifier}`
                          const itemIndex = indexByKey.get(key) ?? -1
                          const isActive = itemIndex >= 0 && activeIndex === itemIndex
                          const itemSelected =
                            item.model.identifier === selectedImageIdentifier
                          const description = describeImageModel(item)
                          return (
                            <button
                              key={item.model.identifier}
                              type="button"
                              role="menuitemradio"
                              aria-checked={itemSelected}
                              tabIndex={-1}
                              onMouseEnter={() => {
                                if (itemIndex >= 0) setActiveIndex(itemIndex)
                              }}
                              onClick={() =>
                                choose({
                                  key,
                                  kind: 'image-model',
                                  identifier: item.model.identifier,
                                })
                              }
                              className={`${itemBase} ${isActive ? itemActive : ''} ${
                                itemSelected ? 'bg-(--color-accent)/8' : ''
                              }`}
                            >
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className={`truncate text-[12px] ${
                                      itemSelected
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
                              {itemSelected && (
                                <Check className="size-3.5 shrink-0 text-(--color-accent-text)" />
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })()}

          <div className="mx-1 my-1 h-px bg-(--dlg-border-soft)" />

          {/* 视频生成：手风琴面板 */}
          {(() => {
            const index = indexByKey.get('mode-video') ?? -1
            const active = index >= 0 && activeIndex === index
            const selected = mode === 'video'
            const panelOpen = expanded.video
            const videoLabel =
              selectedVideoModel?.model.name ||
              selectedVideoModel?.model.identifier ||
              videoModelId
            return (
              <div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  aria-expanded={panelOpen}
                  aria-controls="generation-panel-video"
                  onMouseEnter={() => {
                    if (index >= 0) setActiveIndex(index)
                  }}
                  onClick={() => togglePanel('video')}
                  className={`${itemBase} ${active ? itemActive : ''}`}
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-(--color-accent)/12 text-(--color-accent-text)">
                    <Clapperboard className="size-3.5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium">视频生成</span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-(--dlg-text-muted)">
                      {videoLabel ? `当前模型 · ${videoLabel}` : '文生视频 / 参考生成'}
                    </span>
                  </span>
                  {selected && (
                    <Check className="size-3.5 shrink-0 text-(--color-accent-text)" />
                  )}
                  <ChevronDown
                    className={`size-3.5 shrink-0 text-(--dlg-text-muted) transition-transform duration-200 ease-out ${
                      panelOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div
                  id="generation-panel-video"
                  aria-hidden={!panelOpen}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    panelOpen
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="my-1 ml-[18px] border-l border-(--dlg-border-soft) pl-2">
                      <div className="px-2 pb-1 pt-0.5 text-[9.5px] font-medium uppercase tracking-[0.06em] text-(--dlg-text-faint)">
                        视频模型
                      </div>
                      {videoModels.length === 0 ? (
                        <div className="px-2 py-1.5 text-[11px] text-(--dlg-text-muted)">
                          正在读取模型…
                        </div>
                      ) : (
                        videoModels.map((item) => {
                          const key = `video-model:${item.model.identifier}`
                          const itemIndex = indexByKey.get(key) ?? -1
                          const isActive = itemIndex >= 0 && activeIndex === itemIndex
                          const itemSelected =
                            item.model.identifier === selectedVideoIdentifier
                          const description = describeVideoModel(item)
                          return (
                            <button
                              key={item.model.identifier}
                              type="button"
                              role="menuitemradio"
                              aria-checked={itemSelected}
                              tabIndex={-1}
                              onMouseEnter={() => {
                                if (itemIndex >= 0) setActiveIndex(itemIndex)
                              }}
                              onClick={() =>
                                choose({
                                  key,
                                  kind: 'video-model',
                                  identifier: item.model.identifier,
                                })
                              }
                              className={`${itemBase} ${isActive ? itemActive : ''} ${
                                itemSelected ? 'bg-(--color-accent)/8' : ''
                              }`}
                            >
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className={`truncate text-[12px] ${
                                      itemSelected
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
                              {itemSelected && (
                                <Check className="size-3.5 shrink-0 text-(--color-accent-text)" />
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })()}

          {activeOption && (
            <span className="sr-only" aria-live="polite">
              {activeOption.kind === 'mode'
                ? activeOption.mode === 'image'
                  ? '图片生成'
                  : '视频生成'
                : activeOption.identifier}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
