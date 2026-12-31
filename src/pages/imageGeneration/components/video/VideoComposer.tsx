import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  Clock,
  Crop,
  Frame,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Scissors,
  SlidersHorizontal,
  Timer,
  UserCheck,
  X,
} from 'lucide-react'

import { message } from '@/components/ui/message'
import MyMaterialsDialog from './MyMaterialsDialog'
import type { MyMaterial } from './myMaterials'
import VideoParamsPopover from './VideoParamsPopover'
import type { VideoGenerationController } from './useVideoGeneration'

interface Props {
  generation: VideoGenerationController
}

const MAX_PROMPT_LENGTH = 2000
const LIBRARY_TABS = ['素材库', '我的素材'] as const

type VideoMode = 'reference' | 'edit' | 'extend' | 'frames' | 'ip'

const VIDEO_MODES: Array<{
  value: VideoMode
  label: string
  icon: typeof ImagePlus
}> = [
  { value: 'reference', label: '参考生成', icon: ImagePlus },
  { value: 'edit', label: '视频编辑', icon: Scissors },
  { value: 'extend', label: '视频延长', icon: Timer },
  { value: 'frames', label: '首尾帧', icon: Frame },
  { value: 'ip', label: '版权IP生成', icon: UserCheck },
]

/** 卸载前保留退出动画时长，与 GenerationStyles 中的 params-pop-out 对齐 */
const MODE_EXIT_DURATION = 150

/**
 * 视频模式输入区：标签行 + 参考内容虚线卡 + @ 引用占位输入框 + 底部参数条，
 * 版式对齐图二；参数点击后展开图三样式的参数面板。
 */
export default function VideoComposer({ generation }: Props) {
  const {
    prompt,
    setPrompt,
    duration,
    durationMode,
    ratio,
    resolution,
    format,
    soundOn,
    count,
    reference,
    chooseReference,
    chooseReferenceFromUrl,
    openReferencePicker,
    removeReference,
    generating,
    estimatedPoints,
    availablePoints,
    options,
    generate,
  } = generation

  const fileRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const paramsRef = useRef<HTMLDivElement>(null)
  const modeRef = useRef<HTMLDivElement>(null)
  const [paramsOpen, setParamsOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [mode, setMode] = useState<VideoMode>('reference')
  const [modeOpen, setModeOpen] = useState(false)
  const [modeRender, setModeRender] = useState(false)
  const [myMaterialsOpen, setMyMaterialsOpen] = useState(false)
  const [materialPicking, setMaterialPicking] = useState(false)

  const currentMode = VIDEO_MODES.find((item) => item.value === mode) ?? VIDEO_MODES[0]
  const ModeIcon = currentMode.icon

  // 模式菜单保留收起动画，关闭后再卸载
  useEffect(() => {
    if (modeOpen) {
      setModeRender(true)
      return
    }
    const timer = window.setTimeout(() => setModeRender(false), MODE_EXIT_DURATION)
    return () => window.clearTimeout(timer)
  }, [modeOpen])

  // 点击或触屏点按外部 / 按 Esc 时收起模式菜单
  useEffect(() => {
    if (!modeOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!modeRef.current?.contains(event.target as Node)) {
        setModeOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModeOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [modeOpen])

  // 点击或触屏点按面板外部 / 按 Esc 时收起参数浮层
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

  // 输入框随内容自动增高，展开态使用更大的高度上限
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = expanded ? 240 : 120
    const minHeight = expanded ? 120 : 52
    textarea.style.height = `${Math.min(
      Math.max(textarea.scrollHeight, minHeight),
      maxHeight,
    )}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [prompt, expanded])

  // 带参考图时画幅跟随参考图，接口会忽略比例参数，这里同步展示真实取值
  const ratioLabel = reference
    ? '跟随参考图'
    : ratio === 'auto'
      ? '智能'
      : ratio
  const durationLabel =
    durationMode === 'auto' ? '智能时长' : `${duration}秒`
  const insufficient =
    Boolean(options) && estimatedPoints > availablePoints
  const canSend = prompt.trim().length > 0 && !generating

  const submit = () => {
    if (!canSend) return
    void generate()
  }

  const pickReference = () => {
    if (generating) return
    fileRef.current?.click()
  }

  const pickMyMaterial = async (material: MyMaterial) => {
    if (materialPicking) return
    setMaterialPicking(true)
    try {
      const ok = await chooseReferenceFromUrl(material.url || material.path, material.name)
      if (ok) setMyMaterialsOpen(false)
    } finally {
      setMaterialPicking(false)
    }
  }

  return (
    <div className="shrink-0 pb-6 pt-2">
      <div className="mx-auto w-full max-w-[820px] px-6">
        {/* 顶部标签行：素材库（与图片共用同一份素材）/ 我的素材（可上传） */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {LIBRARY_TABS.map((label) => (
            <button
              key={label}
              type="button"
              disabled={generating}
              onClick={() => {
                if (generating) return
                if (label === '素材库') {
                  openReferencePicker()
                } else {
                  setMyMaterialsOpen(true)
                }
              }}
              className="inline-flex cursor-pointer items-center rounded-lg border border-(--dlg-border) bg-(--dlg-panel-solid) px-2.5 py-1 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:border-(--color-accent)/40 hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>

        <MyMaterialsDialog
          open={myMaterialsOpen}
          picking={materialPicking}
          onClose={() => setMyMaterialsOpen(false)}
          onPick={(material) => void pickMyMaterial(material)}
        />

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void chooseReference(event.target.files?.[0])
            event.currentTarget.value = ''
          }}
        />

        <div
          className={`relative rounded-[20px] border bg-(--dlg-panel-solid) shadow-[0_18px_44px_-32px_rgba(0,0,0,0.45)] transition-colors ${
            generating
              ? 'border-(--color-accent)/40'
              : 'border-(--dlg-border) focus-within:border-(--color-accent)/40'
          }`}
        >
          {/* 输入行：左侧参考内容卡片 + 中间 textarea + 右上角展开图标 */}
          <div className="flex items-start gap-3 p-3 pb-2">
            {reference ? (
              <div className="group relative size-[76px] shrink-0 overflow-hidden rounded-xl border border-(--dlg-border)">
                <img
                  src={reference.url}
                  alt={reference.name}
                  className="size-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 text-[9px] leading-3.5 text-white">
                  参考内容
                </span>
                <button
                  type="button"
                  onClick={removeReference}
                  title="移除参考内容"
                  aria-label="移除参考内容"
                  className="absolute right-1 top-1 grid size-4 cursor-pointer place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                >
                  <X className="size-2.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={pickReference}
                disabled={generating}
                title="添加参考内容"
                className="flex size-[76px] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-(--dlg-border-strong) bg-(--dlg-surface) text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="size-4" />
                <span className="text-[10.5px]">参考内容</span>
              </button>
            )}

            <div className="relative min-w-0 flex-1">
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
                placeholder="使用@可快速引用上传的文件，如：参考@视频1中的动作，生成@图片2和@图片3中的角色打斗的视频。"
                aria-label="视频生成提示词"
                className="block w-full resize-none bg-transparent py-1.5 pr-8 text-[14px] leading-relaxed text-(--dlg-text) outline-none [scrollbar-width:none] placeholder:text-(--dlg-text-faint) [&::-webkit-scrollbar]:hidden disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                title={expanded ? '收起输入框' : '展开输入框'}
                aria-label={expanded ? '收起输入框' : '展开输入框'}
                aria-pressed={expanded}
                className="absolute right-0 top-1 grid size-7 cursor-pointer place-items-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                {expanded ? (
                  <Minimize2 className="size-3.5" strokeWidth={1.8} />
                ) : (
                  <Maximize2 className="size-3.5" strokeWidth={1.8} />
                )}
              </button>
            </div>
          </div>

          {/* 底部工具条：参考生成 + 参数 chips + 样片速览 + 花费 + 发送 */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-0.5">
              {/* 选择模式：参考生成 / 视频编辑 / 视频延长 / 首尾帧 / 版权IP生成 */}
              <div ref={modeRef} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => setModeOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={modeOpen}
                  title="选择生成模式"
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11.5px] text-(--dlg-text-mid) transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
                >
                  <ModeIcon className="size-3.5 shrink-0" strokeWidth={1.8} />
                  {currentMode.label}
                  <ChevronDown
                    className={`size-3 opacity-60 transition-transform duration-200 ${
                      modeOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {modeRender && (
                  <div
                    role="menu"
                    aria-label="选择模式"
                    onClick={(event) => event.stopPropagation()}
                    className={`absolute bottom-[calc(100%+8px)] left-0 z-40 w-[196px] origin-bottom-left rounded-2xl border border-(--dlg-border) bg-(--dlg-panel-solid) p-1.5 text-(--dlg-text) shadow-[0_16px_44px_-12px_rgba(0,0,0,0.4)] ${
                      modeOpen
                        ? 'animate-[params-pop-in_160ms_cubic-bezier(0.16,1,0.3,1)_both]'
                        : 'pointer-events-none animate-[params-pop-out_150ms_ease-in_both]'
                    }`}
                  >
                    <div className="px-2 pb-1 pt-1 text-[10.5px] font-medium text-(--dlg-text-muted)">
                      选择模式
                    </div>
                    {VIDEO_MODES.map((item) => {
                      const selected = mode === item.value
                      return (
                        <button
                          key={item.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            setMode(item.value)
                            setModeOpen(false)
                          }}
                          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[12.5px] outline-none transition-colors ${
                            selected
                              ? 'bg-(--color-accent)/8 font-medium text-(--dlg-text)'
                              : 'text-(--dlg-text-mid) hover:bg-(--dlg-hover) hover:text-(--dlg-text)'
                          }`}
                        >
                          <item.icon
                            className={`size-4 shrink-0 ${
                              selected
                                ? 'text-(--color-accent-text)'
                                : 'text-(--dlg-text-muted)'
                            }`}
                            strokeWidth={1.8}
                          />
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {selected && (
                            <Check className="size-4 shrink-0 text-(--color-accent-text)" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* 比例 / 分辨率 / 格式 / 时长 / 声音 / 数量：点击展开参数浮层 */}
              <div ref={paramsRef} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => setParamsOpen((prev) => !prev)}
                  aria-expanded={paramsOpen}
                  aria-haspopup="dialog"
                  title="调整视频比例、分辨率、格式、时长、声音与数量"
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
                      <span className="inline-flex h-7 items-center gap-1 rounded-lg px-1.5">
                        <Crop className="size-3.5 shrink-0" strokeWidth={1.8} />
                        {ratioLabel}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-1.5">
                        {resolution.toUpperCase()}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-1.5">
                        {format.toUpperCase()}
                      </span>
                      <span className="inline-flex h-7 items-center gap-1 rounded-lg px-1.5">
                        <Clock className="size-3.5 shrink-0" strokeWidth={1.8} />
                        {durationLabel}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-1.5">
                        {soundOn ? '有声' : '无声'}
                      </span>
                      <span className="inline-flex h-7 items-center rounded-lg px-1.5">
                        {count}条视频
                      </span>
                    </>
                  )}
                </button>
                <VideoParamsPopover
                  open={paramsOpen}
                  generation={generation}
                  onClose={() => setParamsOpen(false)}
                />
              </div>

              <button
                type="button"
                onClick={() => message.info('样片速览功能即将上线')}
                className="inline-flex h-7 cursor-pointer items-center rounded-lg px-2 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                样片速览
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[11.5px] text-(--dlg-text-muted)">
                {options ? (
                  <>
                    花费
                    <b
                      className={`mx-1 tabular-nums ${
                        insufficient
                          ? 'text-red-500 dark:text-red-400'
                          : 'text-(--dlg-text)'
                      }`}
                    >
                      {estimatedPoints}
                    </b>
                    积分
                  </>
                ) : (
                  '价格加载中…'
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

        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 px-1 text-[10.5px] text-(--dlg-text-faint)">
          <span>试用体验内容均由人工智能模型生成，不代表平台立场</span>
          {['免责声明', '测试协议', '隐私政策'].map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => message.info(`${label}：内容仅供体验参考`)}
              className="cursor-pointer text-(--dlg-text-muted) transition-colors hover:text-(--dlg-text) hover:underline"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
