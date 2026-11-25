import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ImageOff, Images, Loader2, Minus, Plus, X, Check } from 'lucide-react'
import {
  getClientImageReferenceCounts,
  getClientImageReferences,
  type ClientImageReferenceAsset,
} from '@/services/api/client-image-reference'
import { message } from '@/components/ui/message'
import { attachUrl } from '@/utils/attach'
import { cn } from '@/lib/utils'
import { REF_TYPES } from './constants'
import { fileToDataUrl, imageUrlToDataUrl } from './utils'
import type { RefKey } from './types'

/** 侧边导航分组：与设置窗口的分组方式保持一致 */
const REF_GROUPS: { label: string; group: 'person' | 'world' }[] = [
  { label: '人物', group: 'person' },
  { label: '环境', group: 'world' },
]

function readInitialType(search: string): RefKey {
  const type = new URLSearchParams(search).get('type')
  return REF_TYPES.some((item) => item.key === type) ? (type as RefKey) : 'face'
}

/**
 * 独立「选择参考图」窗口的页面（由主进程加载 #/reference-picker-window?type=xxx）。
 *
 * 不套 MainLayout / AuthGuard：就是一个纯粹的素材选择器窗口，
 * 可拖到副屏与文生图面板并排。选中后把 data URL 通过 IPC 发回主窗口，
 * 自身不保存、不上传任何东西。
 */
export default function ReferencePickerWindowPage() {
  const location = useLocation()
  const [activeType, setActiveType] = useState<RefKey>(() => readInitialType(location.search))
  const [maximized, setMaximized] = useState(false)
  const [items, setItems] = useState<ClientImageReferenceAsset[]>([])
  /** 各维度可用数量（侧栏显示），一次拉取后不再变化 */
  const [counts, setCounts] = useState<Partial<Record<RefKey, number>>>({})
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  /** 正在把图片转成 data URL：数字 = 素材 id，'local' = 本地文件 */
  const [busyId, setBusyId] = useState<number | 'local' | null>(null)
  /**
   * 每个维度已经选中的那一张（维度 → 素材 id 与标题）。
   * 多选模式下窗口不关，用它把「选过的」标出来；同维度再选会替换。
   */
  const [selectedByType, setSelectedByType] = useState<
    Partial<Record<RefKey, { id: number; name: string; preview: string }>>
  >({})
  const fileRef = useRef<HTMLInputElement>(null)

  // 窗口最大化 / 全屏时收平外框留白与圆角（与主窗口同一套变量）。
  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc) return
    const handler = (_event: unknown, next: unknown) => {
      const value = Boolean(next)
      setMaximized(value)
      document.documentElement.classList.toggle('window-maximized', value)
    }
    ipc.on('window:maximized', handler)
    return () => {
      ipc.off('window:maximized', handler)
    }
  }, [])

  // 窗口已存在时，主进程用事件把新维度推过来（再从别的槽位点一次）。
  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc) return
    const handler = (_event: unknown, next: unknown) => {
      if (typeof next === 'string' && REF_TYPES.some((item) => item.key === next)) {
        setActiveType(next as RefKey)
      }
    }
    ipc.on('reference-picker-window:initial-type', handler)
    return () => {
      ipc.off('reference-picker-window:initial-type', handler)
    }
  }, [])

  // 各维度数量：只请求一次，侧栏导航项右侧显示
  useEffect(() => {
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
  }, [])

  // 按维度拉取素材；切维度时取消上一轮结果，避免慢请求覆盖新数据
  useEffect(() => {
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
  }, [activeType])

  const close = () => {
    // 两条路径兜底：window.close() 最直接，专用 IPC 覆盖非脚本创建的窗口。
    window.close()
    void window.referencePickerWindow?.close().catch(() => {
      void window.windowActions?.control('close')
    })
  }

  // Esc 关闭窗口
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      window.close()
      void window.referencePickerWindow?.close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const minimize = () => {
    void window.windowActions?.control('minimize')
  }

  /** 把选中结果发回主窗口；主进程转发成功后会自动关闭本窗口。 */
  const sendSelection = async (type: RefKey, dataUrl: string, name?: string) => {
    const api = window.referencePickerWindow
    if (!api) {
      message.error('当前环境不支持独立窗口选图')
      return
    }
    const result = await api.select({ type, dataUrl, name })
    if (!result?.ok) message.error('选择结果发送失败，请重试')
  }

  const pickLocal = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件')
      return
    }
    const type = activeType
    setBusyId('local')
    try {
      const dataUrl = await fileToDataUrl(file)
      await sendSelection(type, dataUrl, file.name)
      setSelectedByType((current) => ({
        ...current,
        [type]: {
          id: -1,
          name: file.name || '本地图片',
          preview: dataUrl,
        },
      }))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '读取图片失败')
    } finally {
      setBusyId(null)
    }
  }

  const pickLibrary = async (item: ClientImageReferenceAsset) => {
    const type = activeType
    setBusyId(item.id)
    try {
      const dataUrl = await imageUrlToDataUrl(attachUrl(item.image))
      await sendSelection(type, dataUrl, item.title || undefined)
      // 同维度只保留一张：记录这次的选择，卡片上打勾
      setSelectedByType((current) => ({
        ...current,
        [type]: {
          id: item.id,
          name: item.title || '素材',
          preview: attachUrl(item.thumb || item.image),
        },
      }))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '素材图片加载失败')
    } finally {
      setBusyId(null)
    }
  }

  const activeMeta = REF_TYPES.find((item) => item.key === activeType) ?? REF_TYPES[0]
  const activeLabel = (activeMeta.label ?? '参考图').replace('参考', '')
  const picking = busyId !== null
  const selectedCount = Object.keys(selectedByType).length

  /** 从底部托盘移除某个维度：同时通知主窗口删掉对应附件 */
  const removeSelected = (type: RefKey) => {
    setSelectedByType((current) => {
      const next = { ...current }
      delete next[type]
      return next
    })
    void window.referencePickerWindow?.remove(type)
  }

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

  return (
    <div
      className={cn(
        'settings-window app-window flex h-screen w-screen flex-col overflow-hidden rounded-(--app-window-radius) border border-(--app-window-border)',
        maximized && 'app-window-maximized',
      )}
    >
      {/* 自绘顶栏：可拖动区 + 窗口控制按钮 */}
      <div className="settings-titlebar [-webkit-app-region:drag] relative z-30 flex h-10 shrink-0 items-center justify-between pl-4 pr-2">
        <span className="text-[12px] font-medium text-(--color-text-secondary)">素材库</span>
        <div className="[-webkit-app-region:no-drag] flex items-center gap-0.5">
          <button
            type="button"
            title="最小化"
            onClick={minimize}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            title="关闭"
            onClick={close}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition hover:bg-red-500 hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 左侧维度导航：与设置窗口的侧栏一致 */}
        <aside className="hidden w-[204px] shrink-0 flex-col border-r border-(--color-border)/60 md:flex">
          <div className="flex shrink-0 items-center gap-2.5 px-5 pb-4 pt-4">
            <span className="settings-title-mark">
              <Images className="size-3.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold tracking-tight text-(--color-text-primary)">
                素材库
              </div>
              <div className="mt-0.5 truncate text-[10.5px] text-(--color-text-muted)">
                或添加本地图片
              </div>
            </div>
          </div>
          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-4">{renderNav()}</div>
        </aside>

        {/* 右侧内容区 */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-4">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-(--color-text-primary)">
                {activeLabel}
                <span className="ml-1.5 text-[10.5px] font-normal text-(--color-text-secondary)">
                  每个维度只能选一张，再点会替换
                </span>
              </h3>
              <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
                {activeMeta.hint}
              </p>
            </div>
            {selectedCount > 0 && (
              <span className="shrink-0 rounded-full bg-(--color-accent)/12 px-2.5 py-1 text-[11px] font-medium text-(--color-accent-text)">
                已选 {selectedCount} 项
              </span>
            )}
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
            <div className="grid grid-cols-5 gap-2.5">
              {/* 添加卡：打开系统文件选择器，只填入当前维度，不入库 */}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={picking}
                className="settings-feature-card group flex aspect-[3/4] flex-col items-center justify-center gap-1.5 border border-dashed border-(--color-border) text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-current">
                  {busyId === 'local' ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                </span>
                <span className="text-[11px]">选择图片</span>
              </button>

              {items.map((item) => {
                const busy = busyId === item.id
                // 每个维度只高亮当前选中的那一张；再点别的会替换掉它
                const selected = selectedByType[activeType]?.id === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void pickLibrary(item)}
                    disabled={picking}
                    title={item.title || '参考图'}
                    className={`group relative aspect-[3/4] overflow-hidden rounded-[14px] border bg-(--color-surface-muted) transition-colors hover:border-(--color-accent)/60 disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? 'border-(--color-accent) ring-2 ring-(--color-accent)/35'
                        : 'border-(--color-border)'
                    }`}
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
                    {selected && (
                      <span className="absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-(--color-accent) text-(--color-accent-fg) shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
                        <Check className="size-3" strokeWidth={3} />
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

          {/* 底部「已选」托盘：窗口下方显示每个维度选中的那一张 */}
          <div className="shrink-0 border-t border-(--color-border)/60 bg-(--color-bg-secondary)/60 px-6 py-2.5">
            {selectedCount === 0 ? (
              <p className="text-[11px] text-(--color-text-muted)">
                点素材卡片选择，每个维度一张，选中的素材会显示在这里
              </p>
            ) : (
              <div className="flex items-center gap-3">
                <span className="shrink-0 text-[11px] font-medium text-(--color-text-secondary)">
                  已选 {selectedCount} 项
                </span>
                <div className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto">
                  {(
                    Object.entries(selectedByType) as Array<
                      [RefKey, { id: number; name: string; preview: string }]
                    >
                  ).map(([type, selected]) => (
                    <div
                      key={type}
                      className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-(--color-border) bg-(--color-surface-muted)"
                    >
                      <img
                        src={selected.preview}
                        alt={selected.name}
                        className="size-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[9px] text-white/90">
                        {REF_TYPES.find((option) => option.key === type)?.label?.replace('参考', '') ?? type}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSelected(type)}
                        aria-label={`移除 ${selected.name}`}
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
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void pickLocal(file)
          }}
        />
      </div>
    </div>
  )
}
