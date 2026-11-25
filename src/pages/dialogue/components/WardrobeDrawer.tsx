import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ImageOff, Loader2, Search, X } from 'lucide-react'
import {
  getClientImageReferenceCounts,
  getClientImageReferences,
  type ClientImageReferenceAsset,
  type ClientImageReferenceType,
} from '@/services/api/client-image-reference'
import { attachUrl } from '@/utils/attach'
import { wardrobeTypeLabel } from '@/components/composer/attachments'

interface Props {
  open: boolean
  onClose: () => void
  /** 选中一张素材：由调用方转成附件插进输入框 */
  onPick: (asset: ClientImageReferenceAsset) => void
  /** 已经从素材库选进输入框的项目（按维度一张） */
  selected: Array<{ type: string; preview: string; name: string; assetId?: number }>
  /** 从已选里移除某个维度 */
  onRemove: (type: string) => void
}

/** 维度顺序：对话里最常用的是服装/动作/场景 */
const TYPE_TABS: { key: ClientImageReferenceType; label: string }[] = [
  { key: 'garment', label: '服装' },
  { key: 'action', label: '动作' },
  { key: 'scene', label: '场景' },
  { key: 'hair', label: '发型' },
  { key: 'expression', label: '表情' },
  { key: 'props', label: '道具' },
  { key: 'lighting', label: '光影' },
  { key: 'furniture', label: '家具' },
  { key: 'face', label: '面部' },
  { key: 'character', label: '人物' },
  { key: 'body', label: '身材' },
]

/**
 * 首屏渲染多少张、每次再追加多少。
 *
 * 单维度可达数千张，一次性铺开会让滚动严重卡顿；但固定截断又会让用户
 * 以为「素材库只有这么多」。这里分批渲染：滚到底部附近自动补一页，
 * 直到当前维度全部出完。
 */
const PAGE_SIZE = 40

/**
 * 输入框里的素材库抽屉：从右侧滑出，不打断对话。
 *
 * 上面一排 tags 切维度，下面两列素材网格；点一张就作为图片附件插进输入框，
 * 每个维度只保留一张（再点同维度会替换）。
 */
export default function WardrobeDrawer({
  open,
  onClose,
  onPick,
  selected,
  onRemove,
}: Props) {
  const [activeType, setActiveType] = useState<ClientImageReferenceType>('garment')
  const [items, setItems] = useState<ClientImageReferenceAsset[]>([])
  const [counts, setCounts] = useState<
    Partial<Record<ClientImageReferenceType, number>>
  >({})
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [keyword, setKeyword] = useState('')
  useEffect(() => {
    if (!open) return
    setKeyword('')
  }, [open])

  /*
   * 勾选状态完全由父组件的 selected 推导。
   * 之前抽屉自己记一份 pickedByType，发送消息后附件被清空，
   * 抽屉里的绿勾却留着，看起来像「还会再发一次」。
   */
  const pickedAssetIds = useMemo(
    () => new Set(selected.map((item) => item.assetId).filter((id): id is number => typeof id === 'number')),
    [selected],
  )

  // 各维度数量
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void getClientImageReferenceCounts()
      .then((response) => {
        if (!cancelled && response.status === 200 && response.data) {
          setCounts(response.data)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open])

  // 按维度拉素材
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setFailed(false)
    setItems([])
    void getClientImageReferences(activeType)
      .then((response) => {
        if (cancelled) return
        if (response.status === 200) setItems(response.data ?? [])
        else setFailed(true)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, activeType])

  // Esc 关闭
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  /*
   * 这个组件挂在输入区里面，而输入区外层是 relative + z-30 的底部条。
   * 直接 absolute 只会贴住那一条高度。要长成和右侧角色面板一样的面板，
   * 必须挂到对话根容器 .dialogue-root 上，所以走 portal。
   */
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHost(document.querySelector<HTMLElement>('.dialogue-root'))
  }, [])

  /*
   * 分批渲染：matched 是当前维度（可按关键词过滤）的全部素材，
   * visible 只渲染前 visibleCount 张，滚动到底部再补一页。
   */
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  const matched = useMemo(() => {
    const needle = keyword.trim().toLowerCase()
    if (!needle) return items
    return items.filter(
      (item) =>
        String(item.title ?? '').toLowerCase().includes(needle) ||
        String(item.prompt ?? '').toLowerCase().includes(needle),
    )
  }, [items, keyword])

  const visible = useMemo(
    () => matched.slice(0, visibleCount),
    [matched, visibleCount],
  )
  const hasMore = visible.length < matched.length

  /*
   * 换维度、改关键词：回到首屏。
   * 不跟随 open 重置——面板关闭时不卸载，保留滚动位置，
   * 重新打开若把条数打回首屏，滚动位置会被 clamp 到底部再往上补，能看到一次跳动。
   */
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [activeType, keyword])

  /*
   * 滚动加载：底部哨兵进入可视区（提前 300px）就追加一页。
   * root 必须是内容滚动容器——面板是 portal 出来的独立滚动区，
   * 用视口当 root 会在面板打开但未滚动时一路自动加载到底。
   */
  useEffect(() => {
    if (!open || !hasMore) return
    const root = scrollRef.current
    const target = sentinelRef.current
    if (!root || !target) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((current) => current + PAGE_SIZE)
        }
      },
      { root, rootMargin: '300px 0px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [open, hasMore, visibleCount])

  /** 点选素材：交给父组件插附件，勾选状态由 selected 回推 */
  const handlePick = (asset: ClientImageReferenceAsset) => {
    onPick(asset)
  }

  /** 托盘移除：父组件删掉附件后，网格上的勾选会跟着消失 */
  const handleRemove = (type: string) => {
    onRemove(type)
  }

  /*
   * 和右侧「关系、记忆与功能配置」面板保持同一套外壳：
   * 内嵌在对话框右侧（absolute，不是 fixed + 遮罩），同宽、同底色、同投影、
   * 同样的 500ms 滑入。关闭时留在 DOM 里只做位移，再次打开不会重新挂载，
   * 选中状态和滚动位置都还在。
   */
  if (!host) return null

  return createPortal(
    <aside
      role="dialog"
      aria-modal="false"
      aria-label="素材库"
      aria-hidden={!open}
      className={`dialogue-panel absolute inset-y-0 right-0 z-50 flex w-[var(--dlg-right-w)] max-w-[92vw] flex-col overflow-hidden border-l border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        open
          ? 'visible translate-x-0 opacity-100'
          : 'invisible translate-x-full opacity-0'
      }`}
    >
      {/* 头部：与角色面板一致的小标题 + 说明 + 关闭按钮 */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-(--dlg-border-soft) px-4 py-3">
        <div className="min-w-0">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-(--dlg-text-faint)">
            素材
          </p>
          <p className="mt-0.5 truncate text-[11.5px] text-(--dlg-text-muted)">
            参考图 · 服装 / 动作 / 场景
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭素材库"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <X className="size-3.5" strokeWidth={1.8} />
        </button>
      </div>

      {/* tags 标签切换 */}
      <div className="shrink-0 border-b border-(--dlg-border-soft) px-3 py-2">
        <div className="scrollbar-none flex items-center gap-1 overflow-x-auto">
          {TYPE_TABS.map((tab) => {
            const active = activeType === tab.key
            const count = counts[tab.key] ?? 0
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveType(tab.key)}
                className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] transition-colors ${
                  active
                    ? 'bg-(--color-accent)/15 font-medium text-(--color-accent-text)'
                    : 'text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)'
                }`}
              >
                {tab.label}
                {count > 0 && (
                  <span className="tabular-nums opacity-60">{count}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* 搜索 */}
      <div className="shrink-0 px-3 py-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-(--dlg-text-muted)" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索素材名称"
            className="h-8 w-full rounded-lg border border-(--dlg-border) bg-(--dlg-bg) pr-2.5 pl-8 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-muted) focus:border-(--color-accent)/50"
          />
        </label>
      </div>

      {/* 内容：一行两个。滚动条用 dialogue-scroll，和左侧对话历史列表同款
          （6px 细条、透明轨道、悬停加亮） */}
      <div
        ref={scrollRef}
        className="dialogue-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {loading ? (
          <div className="flex h-40 items-center justify-center text-(--dlg-text-muted)">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : failed ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1.5 text-[12px] text-(--dlg-text-muted)">
            <ImageOff className="size-5" />
            素材库加载失败
          </div>
        ) : visible.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1.5 text-[12px] text-(--dlg-text-muted)">
            <ImageOff className="size-5" />
            {keyword.trim() ? '没有匹配的素材' : '这个维度暂无素材'}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {visible.map((asset) => {
                const isSelected = pickedAssetIds.has(asset.id)
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => handlePick(asset)}
                    title={asset.title || '素材'}
                    className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-xl border bg-(--dlg-bg) transition-colors ${
                      isSelected
                        ? 'border-(--color-accent) ring-2 ring-(--color-accent)/30'
                        : 'border-(--dlg-border) hover:border-(--color-accent)/50'
                    }`}
                  >
                    <img
                      src={attachUrl(asset.thumb || asset.image)}
                      alt={asset.title || '素材'}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-left text-[10px] text-white/90">
                      {asset.title || '未命名'}
                    </span>
                    {isSelected && (
                      <span className="absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-(--color-accent) text-(--color-accent-fg) shadow">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            {/* 滚动加载哨兵：进入视口前 300px 就补下一页 */}
            {hasMore ? (
              <div
                ref={sentinelRef}
                className="flex items-center justify-center gap-1.5 py-4 text-[10.5px] text-(--dlg-text-muted)"
              >
                <Loader2 className="size-3 animate-spin" />
                正在加载更多…
              </div>
            ) : (
              matched.length > PAGE_SIZE && (
                <p className="py-3 text-center text-[10.5px] text-(--dlg-text-faint)">
                  共 {matched.length} 张，已全部加载
                </p>
              )
            )}
          </>
        )}
      </div>

      {/* 底部已选托盘 */}
      <div className="shrink-0 border-t border-(--dlg-border-soft) bg-(--dlg-panel) px-3 py-2.5">
        {selected.length === 0 ? (
          <p className="text-[11px] text-(--dlg-text-muted)">
            点素材选择，每个维度一张，选中的会显示在这里
          </p>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="shrink-0 text-[11px] font-medium text-(--dlg-text-secondary)">
              已选 {selected.length} 项
            </span>
            <div className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto">
              {selected.map((item) => (
                <div
                  key={item.type}
                  className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-(--dlg-border) bg-(--dlg-bg)"
                >
                  <img
                    src={item.preview}
                    alt={item.name}
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[9px] text-white/90">
                    {wardrobeTypeLabel(item.type)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.type)}
                    aria-label={`移除 ${item.name}`}
                    title="移除"
                    className="absolute right-0.5 top-0.5 grid size-4 cursor-pointer place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-red-500"
                  >
                    <X className="size-2.5" strokeWidth={2.5} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>,
    host,
  )
}
