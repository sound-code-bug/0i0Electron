import React, { useRef, useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog } from '@base-ui/react/dialog'
import { BookOpen, ChevronLeft, ChevronRight, Flame, Heart, Mars, MessageCircle, Sparkles, Transgender, User, Venus, X } from 'lucide-react'
import type { Character, CharacterCategory } from './types'
import { getAgentDetail, leaveVisit } from '@/services/api/client-characters'
import { message } from '@/components/ui/message'
import { attachUrl } from '@/utils/attach'
import defaultCharacterImage from '@/assets/images/default-character.svg'

/** 类型徽章元信息 */
const CATEGORY_META: Record<CharacterCategory, { label: string; icon: React.ReactNode; chipClass: string }> = {
  dialogue: {
    label: '剧情演绎',
    icon: <BookOpen className="size-3.5" />,
    chipClass: 'bg-blue-500/70 text-white',
  },
  character: {
    label: '角色',
    icon: <User className="size-3.5" />,
    chipClass: 'bg-emerald-500/70 text-white',
  },
  skill: {
    label: '技能',
    icon: <Sparkles className="size-3.5" />,
    chipClass: 'bg-purple-500/70 text-white',
  },
}

/** 性别标签 + 图标：在简介下面用小徽章显示（兼容后端存的 male/female 和中文 男/女） */
const GENDER_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  male: { label: '男', icon: Mars },
  female: { label: '女', icon: Venus },
  other: { label: '其他', icon: Transgender },
  男: { label: '男', icon: Mars },
  女: { label: '女', icon: Venus },
  其他: { label: '其他', icon: Transgender },
}

const cn = (...classes: (string | boolean | undefined)[]) =>
  classes.filter(Boolean).join(' ')

const imageOverlayStyle = {
  background:
    'linear-gradient(to top, var(--character-modal-image-overlay-strong) 0%, var(--character-modal-image-overlay-soft) 45%, transparent 100%)',
}

/** 弹窗展示用图片列表：无图时用默认角色图兜底 */
const DEFAULT_IMAGES = [defaultCharacterImage]

function resolveImages(images: string[]): string[] {
  return images.length > 0 ? images : DEFAULT_IMAGES
}

interface CharacterDetailModalProps {
  open: boolean
  /** 当前选中角色 id（详情数据暂用占位，后续按 id 从接口拉取） */
  characterId: number | string | null
  /** 列表已有的详情占位，接口返回前可先行展示 */
  detail?: Character | null
  currentImageIndex: number
  onClose: () => void
  onPrevImage: (e: React.MouseEvent) => void
  onNextImage: (e: React.MouseEvent) => void
  onImageSelect: (index: number) => void
  onChat: () => void
  onPrimary?: () => void
  getTagStyle: (tag: string) => { bg: string; color: string }
  texts?: Record<string, string>
}

/** 圆形图标按钮 */
function CircleButton({
  onClick,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex size-10 cursor-pointer items-center justify-center rounded-full backdrop-blur-xl transition-opacity hover:opacity-85',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

// ---- 主组件 ----
const CharacterDetailModal: React.FC<CharacterDetailModalProps> = ({
  open,
  characterId,
  currentImageIndex,
  onClose,
  onPrevImage,
  onNextImage,
  onImageSelect,
  onChat,
  getTagStyle,
}) => {
  const navigate = useNavigate()
  const outerRef = useRef<HTMLDivElement>(null)
  const leftRef = useRef<HTMLDivElement>(null)
  const infoRef = useRef<HTMLDivElement>(null)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const latestScrollTopRef = useRef(0)
  const rafRef = useRef<number | null>(null)
  const collapseRangePxRef = useRef(200)
  const [isMobile, setIsMobile] = useState(false)

  // 顶栏（程序菜单）下沿：遮罩从这里开始，菜单不会被压暗、也能点
  const [topInset, setTopInset] = useState(0)

  useEffect(() => {
    const readTopInset = () => {
      const bar = document.querySelector('[role="menubar"]')
      setTopInset(bar instanceof HTMLElement ? Math.max(0, bar.getBoundingClientRect().bottom) : 0)
    }
    readTopInset()
    window.addEventListener('resize', readTopInset)
    return () => window.removeEventListener('resize', readTopInset)
  }, [open])

  // 检测是否移动端（< lg = 1024px）
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  useEffect(() => {
    if (!isMobile) return

    const updateRange = () => {
      collapseRangePxRef.current = Math.max(200, window.innerHeight * 0.45)
    }

    updateRange()
    window.addEventListener('resize', updateRange)
    return () => window.removeEventListener('resize', updateRange)
  }, [isMobile])

  /**
   * 移动端滚动折叠：
   * 用 clip-path 裁切底部区域，既不影响文档流，也不会压扁图片，
   * 从而切断 layout reflow 反馈循环，滚动更稳定。
   */
  const applyShrinkStyles = useCallback(
    (progress: number) => {
      if (!isMobile) return

      const clamped = Math.min(Math.max(progress, 0), 1)

      const bottomClip = clamped * 40
      const opacity = Math.max(1 - clamped * 1.6, 0)

      if (leftRef.current) {
        leftRef.current.style.clipPath = `inset(0 0 ${bottomClip}% 0)`
      }
      if (infoRef.current) infoRef.current.style.opacity = `${opacity}`
      if (thumbsRef.current) thumbsRef.current.style.opacity = `${opacity}`
    },
    [isMobile],
  )

  const resetShrinkStyles = useCallback(() => {
    if (leftRef.current) {
      leftRef.current.style.height = isMobile ? '65vh' : '88vh'
      leftRef.current.style.clipPath = 'inset(0 0 0 0)'
    }
    if (infoRef.current) infoRef.current.style.opacity = '1'
    if (thumbsRef.current) thumbsRef.current.style.opacity = '1'
  }, [isMobile])

  // 每次打开弹窗时重置滚动位置
  useEffect(() => {
    if (open) {
      outerRef.current?.scrollTo({ top: 0 })
      latestScrollTopRef.current = 0
      resetShrinkStyles()
    }
  }, [open, resetShrinkStyles])

  useEffect(() => {
    resetShrinkStyles()
    return () => {
      if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [resetShrinkStyles])

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!isMobile) return

    latestScrollTopRef.current = e.currentTarget.scrollTop
    if (rafRef.current != null) return

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null
      applyShrinkStyles(latestScrollTopRef.current / collapseRangePxRef.current)
    })
  }

  const [detail, setDetail] = useState<Character | null>(null)

  // 串门：只投一句带自己名字的留言，不冒充她说话
  const [visitOpen, setVisitOpen] = useState(false)
  const [visitText, setVisitText] = useState('')
  const [visitSending, setVisitSending] = useState(false)

  const handleSendVisit = async () => {
    const content = visitText.trim()
    if (!content || !characterId || visitSending) return
    setVisitSending(true)
    try {
      const res = await leaveVisit(characterId, content)
      if (res.status !== 200) {
        message.error(res.info || '没投递出去，稍后再试')
        return
      }
      setVisitText('')
      setVisitOpen(false)
      message.success('放进她的对话框了')
      // 串门 = 直接到她的对话框里说话：投完就跳过去
      onClose()
      navigate(`/dialogue?agent=${encodeURIComponent(String(characterId))}`)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '投递失败')
    } finally {
      setVisitSending(false)
    }
  }

  // 打开弹窗后按 id 拉取详情，替换占位数据
  useEffect(() => {
    if (!characterId || !open) {
      setDetail(null)
      return
    }
    let cancelled = false
    setDetail(null) // 回到加载中占位
    getAgentDetail(characterId)
      .then((res) => {
        if (cancelled || res.status !== 200) return
        const d = res.data
        // 后端 character 字段可能是 dialogue / skill 等值，白名单映射，未知值回退 character
        const category: CharacterCategory =
          d.category === 2 ? 'dialogue' : d.character === 'skill' ? 'skill' : 'character'
        setDetail({
          title: d.name,
          // 简介只能用真正的简介字段，不拿 soul / personality 兜底——那些是角色内部设定
          desc: d.description || '',
          images: d.cover || d.image ? [d.cover || d.image || ''] : [],
          tags: d.tags || [],
          category,
          stats: { chats: d.chats, likes: d.likes, rating: d.rating },
          gender: d.gender || '',
          narration: d.narration || '',
          openingLines: d.opening_lines || [],
          participants: d.participants || [],
        })
      })
      .catch(() => {
        // 拉取失败保留占位
      })
    return () => {
      cancelled = true
    }
  }, [characterId, open])

  // 详情未返回时，先用 id 构造占位数据展示（非 mock 角色内容）
  const currentCharacter: Character | null = characterId
    ? (detail ?? {
      title: `角色 #${characterId}`,
      desc: '角色详情加载中…',
      images: [],
      tags: [],
      category: 'character',
      stats: { chats: 0, likes: 0, rating: 0 },
    })
    : null

  // 未加载完时用占位
  if (!currentCharacter) return null

  /** 跳转首页并传递角色数据，首页自动预选该角色并填充输入框 */
  const handleStartConversation = async () => {
    if (!characterId) {
      return
    }
    onChat()
    const targetKey = currentCharacter.category === 'dialogue' ? 'agents' : 'agent'
    navigate(`/dialogue?${targetKey}=${encodeURIComponent(String(characterId))}`)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className="app-dialog-backdrop fixed inset-x-0 bottom-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity duration-300 data-starting-style:opacity-0 data-ending-style:opacity-0"
          style={{ top: topInset }}
        />

        {/* 居中层：弹窗在菜单下方到窗口底部的区域内居中 */}
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-50 grid place-items-center p-4"
          style={{ top: topInset }}
        >
        <Dialog.Popup
          className="pointer-events-auto relative z-50 w-[78vw] min-w-[min(90vw,760px)] max-w-300 overflow-hidden rounded-2xl outline-none transition-all duration-300 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0"
          style={{ backgroundColor: 'var(--character-modal-panel-bg)' }}
        >
          <Dialog.Close
            className="absolute right-4 top-4 z-20 flex size-8 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80"
            style={{ color: 'var(--character-modal-text-faint)' }}
          >
            <X className="size-4" />
          </Dialog.Close>

          {/*
           * 移动端：整体可滚动（overflow-y-auto），onScroll 挂在这里
           * 桌面端：overflow-hidden，右侧内部自己滚
           */}
          <div
            ref={outerRef}
            onScroll={handleScroll}
            className={cn(
              'flex max-h-[88vh] scrollbar-none',
              isMobile ? 'flex-col overflow-y-auto' : 'flex-row overflow-hidden',
            )}
            style={{
              WebkitOverflowScrolling: isMobile ? 'touch' : undefined,
              overscrollBehavior: isMobile ? 'contain' : undefined,
            }}
          >
            {/* ===== LEFT：图片区 ===== */}
            <div
              ref={leftRef}
              className={cn(
                'relative shrink-0 bg-(--character-modal-panel-bg)',
                isMobile ? 'sticky top-0 z-10 w-[calc(100%+1px)]' : 'w-[46%]',
              )}
              style={{
                height: isMobile ? '65vh' : '88vh',
                clipPath: 'inset(0 0 0 0)',
                willChange: isMobile ? 'clip-path' : undefined,
                transform: 'translateZ(0)',
                backfaceVisibility: 'hidden',
              }}
            >
              {/* 图片轮播 */}
              <div
                className="relative h-full w-full overflow-hidden"
                style={{
                  transform: 'translateZ(0)',
                  backfaceVisibility: 'hidden',
                  contain: 'paint',
                  isolation: 'isolate',
                }}
              >
                <div
                  className="flex h-full transition-transform duration-500 ease-out"
                  style={{
                    transform: `translate3d(-${currentImageIndex * 100}%, 0, 0)`,
                    willChange: 'transform',
                  }}
                >
                  {resolveImages(currentCharacter.images).map((image, idx) => (
                    <div key={idx} className="relative h-full min-w-full">
                      <img
                        src={attachUrl(image)}
                        alt=""
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          // 图片加载失败时回退默认角色图，避免破图
                          const el = e.currentTarget
                          if (el.src !== defaultCharacterImage) {
                            el.src = defaultCharacterImage
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>

                {/* 渐变遮罩 */}
                <div className="absolute inset-0" style={imageOverlayStyle} />

                {/* TOP CHIPS — 移动端给右上角的关闭按钮让出位置 */}
                <div className={cn('absolute top-5 flex items-center justify-between', isMobile ? 'right-14 left-5' : 'left-5 right-5')}>
                  <div
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1.5 text-xs font-medium backdrop-blur-md',
                      CATEGORY_META[currentCharacter.category].chipClass,
                    )}
                  >
                    {CATEGORY_META[currentCharacter.category].icon}
                    {CATEGORY_META[currentCharacter.category].label}
                  </div>
                  <CircleButton
                    style={{
                      backgroundColor: 'var(--character-modal-chip-bg)',
                      borderColor: 'var(--character-modal-chip-border)',
                      color: 'var(--character-modal-favorite)',
                      borderWidth: 1,
                      borderStyle: 'solid',
                    }}
                  >
                    <Heart className="size-4" />
                  </CircleButton>
                </div>

                {/* BOTTOM INFO — 随缩小淡出 */}
                <div
                  ref={infoRef}
                  className="absolute bottom-0 left-0 right-0 max-w-[calc(100%-150px)] p-7"
                  style={{ opacity: 1, willChange: 'opacity', transform: 'translateZ(0)' }}
                >
                  <div className="mb-3 flex items-center gap-2">
                    <div className="size-2.5 rounded-full bg-(--character-modal-online) animate-pulse" />
                    <span className="text-white">Online</span>
                  </div>

                  <h1 className="text-4xl font-black tracking-tight text-white line-clamp-3">
                    {currentCharacter.title}
                  </h1>

                  <p className="mt-4 line-clamp-3 max-w-180 text-xs leading-5 text-white">
                    {currentCharacter.desc}
                  </p>

                  <div className="mt-7 flex gap-8">
                    {[
                      { val: currentCharacter.stats.chats, label: 'Chats' },
                      { val: currentCharacter.stats.likes, label: 'Likes' },
                      { val: currentCharacter.stats.rating, label: 'Rating' },
                    ].map(({ val, label }) => (
                      <div key={label}>
                        <div className="text-2xl font-bold text-white">{val}</div>
                        <div className="text-xs text-white">{label}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* PREV / NEXT */}
                {resolveImages(currentCharacter.images).length > 1 && (
                  <>
                    <CircleButton
                      onClick={onPrevImage}
                      className="absolute left-5 top-1/2 -translate-y-1/2"
                      style={{
                        backgroundColor: 'var(--character-modal-chip-bg)',
                        borderColor: 'var(--character-modal-chip-border)',
                        color: 'var(--character-modal-text-strong)',
                      }}
                    >
                      <ChevronLeft className="size-5" />
                    </CircleButton>
                    <CircleButton
                      onClick={onNextImage}
                      className="absolute right-5 top-1/2 -translate-y-1/2"
                      style={{
                        backgroundColor: 'var(--character-modal-chip-bg)',
                        borderColor: 'var(--character-modal-chip-border)',
                        color: 'var(--character-modal-text-strong)',
                      }}
                    >
                      <ChevronRight className="size-5" />
                    </CircleButton>
                  </>
                )}
              </div>

              {/* 缩略图 — 随缩小淡出 */}
              <div
                className="absolute bottom-5 right-5 flex flex-col gap-3"
                style={{ opacity: 1, willChange: 'opacity', transform: 'translateZ(0)' }}
                ref={thumbsRef}
              >
                {resolveImages(currentCharacter.images).map((image, idx) => (
                  <button
                    key={idx}
                    onClick={() => onImageSelect(idx)}
                    className={cn(
                      'size-15.5 cursor-pointer overflow-hidden rounded-2xl border transition-all duration-300',
                      idx === currentImageIndex
                        ? 'scale-105 border-(--character-modal-text-strong)'
                        : 'border-(--character-modal-chip-border) opacity-60 hover:opacity-100',
                    )}
                  >
                    <img
                      src={attachUrl(image)}
                      alt=""
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        const el = e.currentTarget
                        if (el.src !== defaultCharacterImage) {
                          el.src = defaultCharacterImage
                        }
                      }}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* ===== RIGHT：详情区 ===== */}
            <div
              className={cn(
                'flex-1 bg-(--character-modal-panel-bg) px-8 py-12 lg:px-12',
                !isMobile && 'overflow-y-auto scrollbar-none',
              )}
            >
              <div className="mx-auto max-w-180">
                {/* TAGS */}
                <div className="mb-10 flex flex-wrap gap-2">
                  {currentCharacter.tags.map((tag) => {
                    const { bg, color } = getTagStyle(tag)
                    return (
                      <span
                        key={tag}
                        className="rounded-full px-4 py-2 text-xs font-medium"
                        style={{ backgroundColor: bg, color, border: `1px solid ${color}20` }}
                      >
                        #{tag}
                      </span>
                    )
                  })}
                </div>

                {/* INTRO */}
                <section className="mb-14">
                  <div className="mb-5 flex items-center gap-2">
                    <Flame className="size-4 text-(--color-accent)" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-(--character-modal-text-faint)">
                      Introduction
                    </span>
                  </div>
                  <div className="mb-6 flex items-center gap-2.5">
                    <h2 className="text-[34px] font-black leading-[1.15] tracking-tight text-(--character-modal-text-strong) line-clamp-3">
                      {currentCharacter.title}
                    </h2>
                    {currentCharacter.gender && GENDER_META[currentCharacter.gender] && (
                      <span
                        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-(--character-modal-divider) text-(--character-modal-text-muted)"
                        title={GENDER_META[currentCharacter.gender].label}
                      >
                        {React.createElement(GENDER_META[currentCharacter.gender].icon, { className: 'size-3.5' })}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] leading-5 text-(--character-modal-text-soft) line-clamp-3">
                    {currentCharacter.desc}
                  </p>
                </section>

                {/* 角色信息：公开数据，用四张小卡撑起右侧 */}
                <section className="mb-14">
                  <div className="mb-4 flex items-center gap-2">
                    <User className="size-4 text-(--color-accent)" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-(--character-modal-text-faint)">
                      角色信息
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        icon: <BookOpen className="size-4" />,
                        label: '类型',
                        value: CATEGORY_META[currentCharacter.category].label,
                      },
                      {
                        icon: currentCharacter.gender && GENDER_META[currentCharacter.gender]
                          ? React.createElement(GENDER_META[currentCharacter.gender].icon, { className: 'size-4' })
                          : <User className="size-4" />,
                        label: '性别',
                        value: currentCharacter.gender && GENDER_META[currentCharacter.gender]
                          ? GENDER_META[currentCharacter.gender].label
                          : '未设置',
                      },
                      {
                        icon: <Sparkles className="size-4" />,
                        label: '标签',
                        value: `${currentCharacter.tags.length} 个`,
                      },
                      {
                        icon: <MessageCircle className="size-4" />,
                        label: '对话数',
                        value: String(currentCharacter.stats.chats ?? 0),
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center gap-3 rounded-xl border border-(--character-modal-divider) bg-(--character-modal-chip-bg) px-4 py-3.5"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--color-accent) text-(--color-accent-fg)">
                          {item.icon}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[10px] text-(--character-modal-text-faint)">{item.label}</span>
                          <span className="block truncate text-[13px] font-semibold text-(--character-modal-text-strong)">{item.value}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {(currentCharacter.participants?.length ?? 0) > 0 && (
                  <section className="mb-14">
                    <div className="mb-3 text-[11px] uppercase tracking-[0.18em] text-(--character-modal-text-faint)">
                      固定主角
                    </div>
                    <div className="space-y-2">
                      {currentCharacter.participants?.map((participant) => (
                        <div
                          key={participant.id}
                          className="flex items-center gap-3 rounded-xl border border-(--character-modal-divider) bg-(--character-modal-chip-bg) p-3"
                        >
                          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--character-modal-panel-bg) text-xs">
                            {participant.avatar ? (
                              <img
                                src={attachUrl(participant.avatar)}
                                alt={participant.name}
                                className="size-full object-cover"
                              />
                            ) : (
                              participant.name.slice(0, 1)
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[12px] text-(--character-modal-text-strong)">
                              {participant.name}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-(--character-modal-text-muted)">
                              {participant.description || '暂无描述'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* FOOTER */}
                {visitOpen && (
                  <div className="mb-4 rounded-xl border border-(--character-modal-divider) p-3">
                    <div className="mb-2 text-[11px] uppercase tracking-[0.18em] text-(--character-modal-text-faint)">
                      串门 · 在她的对话框里说句话
                    </div>
                    <textarea
                      value={visitText}
                      onChange={(event) => setVisitText(event.target.value.slice(0, 200))}
                      placeholder="说一句话，会以你的名义发进她的对话框"
                      rows={2}
                      className="w-full resize-none rounded-lg bg-transparent text-[13px] leading-5 outline-none placeholder:text-(--character-modal-text-faint)"
                      style={{ color: 'var(--character-modal-text-muted)' }}
                    />
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[11px] text-(--character-modal-text-faint)">
                        {visitText.length}/200
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setVisitOpen(false)
                            setVisitText('')
                          }}
                          className="cursor-pointer p-0 text-xs text-(--character-modal-text-faint) transition-opacity hover:opacity-80"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSendVisit()}
                          disabled={!visitText.trim() || visitSending}
                          className="cursor-pointer rounded-md bg-(--color-accent) px-3 py-1 text-xs font-medium text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {visitSending ? '投递中…' : '投递'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-10">
                  <button
                    type="button"
                    onClick={onClose}
                    className="cursor-pointer p-0 text-sm transition-opacity hover:opacity-80"
                    style={{ color: 'var(--character-modal-text-faint)' }}
                  >
                    Close
                  </button>
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setVisitOpen((open) => !open)}
                      className="cursor-pointer p-0 text-sm transition-opacity hover:opacity-80"
                      style={{ color: 'var(--character-modal-text-muted)' }}
                    >
                      串门
                    </button>
                    <button
                      type="button"
                      onClick={handleStartConversation}
                      className="cursor-pointer p-0 text-sm text-(--color-accent) transition-opacity hover:opacity-80"
                    >
                      Start Conversation
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export default CharacterDetailModal

