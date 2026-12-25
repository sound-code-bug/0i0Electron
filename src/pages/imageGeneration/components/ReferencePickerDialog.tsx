import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ImageOff, Images, Loader2, Plus, X } from 'lucide-react'
import {
  getClientImageReferenceCounts,
  getClientImageReferences,
  type ClientImageReferenceAsset,
} from '@/services/api/client-image-reference'
import { attachUrl } from '@/utils/attach'
import { REF_TYPES } from './constants'
import type { RefKey } from './types'

interface Props {
  open: boolean
  /** 触发弹窗时定位到的维度 */
  initialType: RefKey
  /** 素材转 dataURL 或读取本地图片中，禁止重复点击 */
  picking: boolean
  onClose: () => void
  onPickLibrary: (type: RefKey, asset: ClientImageReferenceAsset) => void
  onPickLocal: (type: RefKey, file: File) => void
}

/** 侧边导航分组：与设置窗口的分组方式保持一致 */
const REF_GROUPS: { label: string; group: 'person' | 'world' }[] = [
  { label: '人物', group: 'person' },
  { label: '环境', group: 'world' },
]

/**
 * 选择参考图弹窗：版式与「设置」窗口一致，左侧维度导航 + 右侧素材卡片。
 *
 * 第一张固定为「添加」卡，打开系统文件选择器选用户自己的图片，
 * 只填入当前维度，不上传到素材库；其余卡片来自后台素材库。
 */
export default function ReferencePickerDialog({
  open,
  initialType,
  picking,
  onClose,
  onPickLibrary,
  onPickLocal,
}: Props) {
  const [activeType, setActiveType] = useState<RefKey>(initialType)
  const [items, setItems] = useState<ClientImageReferenceAsset[]>([])
  /** 各维度可用数量（侧栏显示） */
  const [counts, setCounts] = useState<Partial<Record<RefKey, number>>>({})
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 每次打开都回到触发它的维度，并清掉上一次的选中态
  useEffect(() => {
    if (!open) return
    setActiveType(initialType)
    setSelectedId(null)
  }, [open, initialType])

  // 各维度数量：打开时请求一次，侧栏导航项右侧显示
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void getClientImageReferenceCounts()
      .then((response) => {
        if (!cancelled && response.status === 200 && response.data) {
          setCounts(response.data as Partial<Record<RefKey, number>>)
        }
      })
      .catch(() => {
        /* 数量只是辅助信息，取不到就不显示 */
      })
    return () => {
      cancelled = true
    }
  }, [open])

  // 按维度拉取素材；切维度时取消上一轮结果，避免慢请求覆盖新数据
  useEffect(() => {
    if (!open) return
    let cancelled = false

    setLoading(true)
    setFailed(false)
    setItems([])

    void getClientImageReferences(activeType)
      .then((response) => {
        if (cancelled) return
        if (response.status === 200) {
          setItems(response.data ?? [])
        } else {
          setFailed(true)
        }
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

  if (!open) return null

  const activeMeta = REF_TYPES.find((item) => item.key === activeType) ?? REF_TYPES[0]
  const activeLabel = (activeMeta.label ?? '参考图').replace('参考', '')

  const renderNav = () => (
    <nav className="flex flex-col gap-0.5 px-2.5">
      {REF_GROUPS.map(({ label, group }) => {
        const groupItems = REF_TYPES.filter((item) => item.group === group)
        if (groupItems.length === 0) return null
        return (
          <div key={group}>
            <div className="settings-section-label px-3 pb-1 pt-3 text-[10px] font-medium">
              {label}
            </div>
            {groupItems.map(({ key, label: itemLabel, icon: Icon }) => {
              const active = key === activeType
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveType(key)}
                  className={`settings-nav-item flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] ${
                    active ? 'is-active font-medium' : ''
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={1.8} />
                  <span className="min-w-0 flex-1 truncate">{itemLabel.replace('参考', '')}</span>
                  <span className="shrink-0 text-[10.5px] tabular-nums text-(--color-text-muted)">
                    {counts[key] ?? ''}
                  </span>
                </button>
              )
            })}
          </div>
        )
      })}
    </nav>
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
        aria-label="选择参考图"
        onClick={(event) => event.stopPropagation()}
        className="settings-shell animate-page-enter flex h-[min(640px,88vh)] w-full max-w-[960px] overflow-hidden rounded-[22px] border border-(--color-border) shadow-[0_32px_90px_-32px_rgba(0,0,0,0.6)]"
      >
        {/* 左侧维度导航：桌面固定栏，与设置窗口的侧栏一致 */}
        <aside className="hidden w-[204px] shrink-0 flex-col border-r border-(--color-border)/60 md:flex">
          <div className="flex shrink-0 items-center gap-2.5 px-5 pb-4 pt-6">
            <span className="settings-title-mark">
              <Images className="size-3.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold tracking-tight text-(--color-text-primary)">
                选择参考图
              </div>
              <div className="mt-0.5 truncate text-[10.5px] text-(--color-text-muted)">
                素材库或本地图片
              </div>
            </div>
          </div>
          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-4">{renderNav()}</div>
        </aside>

        {/* 右侧内容区 */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-5">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-(--color-text-primary)">
                {activeLabel}
                <span className="ml-1.5 text-[10.5px] font-normal text-(--color-text-secondary)">
                  选中后填入该维度，可在生成设置中调节强度
                </span>
              </h3>
              <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
                {activeMeta.hint}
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

          {/* 小屏：维度导航退化为横向滚动标签 */}
          <div className="flex shrink-0 gap-1.5 overflow-x-auto px-6 pb-2 md:hidden">
            {REF_TYPES.map(({ key, label, icon: Icon }) => {
              const active = key === activeType
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveType(key)}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${
                    active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)'
                      : 'border-(--color-border) text-(--color-text-secondary)'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {label.replace('参考', '')}
                  <span className="tabular-nums opacity-60">{counts[key] ?? ''}</span>
                </button>
              )
            })}
          </div>

          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-1">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {/* 添加卡：打开系统文件选择器，只填入当前槽位，不入库 */}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={picking}
                className="settings-feature-card group flex aspect-[3/4] flex-col items-center justify-center gap-1.5 border border-dashed border-(--color-border) text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-current">
                  <Plus className="size-4" />
                </span>
                <span className="text-[11px]">添加本地图片</span>
              </button>

              {items.map((item) => {
                const busy = picking && selectedId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id)
                      onPickLibrary(activeType, item)
                    }}
                    disabled={picking}
                    title={item.title || '参考图'}
                    className="group relative aspect-[3/4] overflow-hidden rounded-[14px] border border-(--color-border) bg-(--color-surface-muted) transition-colors hover:border-(--color-accent)/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <img
                      src={attachUrl(item.thumb || item.image)}
                      alt={item.title || '参考图'}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    {busy && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Loader2 className="size-5 animate-spin text-white" />
                      </span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-left text-[10px] text-white/90">
                      {item.title || '未命名'}
                    </span>
                  </button>
                )
              })}
            </div>

            {loading && (
              <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-(--color-text-secondary)">
                <Loader2 className="size-4 animate-spin" />
                素材加载中…
              </div>
            )}

            {!loading && failed && (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-[12px] text-(--color-text-secondary)">
                <ImageOff className="size-6 opacity-60" />
                素材加载失败，可先添加本地图片
              </div>
            )}

            {!loading && !failed && items.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-[12px] text-(--color-text-secondary)">
                <ImageOff className="size-6 opacity-60" />
                这个维度还没有素材，先添加本地图片试试
              </div>
            )}
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onPickLocal(activeType, file)
          }}
        />
      </div>
    </div>,
    document.body,
  )
}
