import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ImageOff, Images, Loader2, Plus, X } from 'lucide-react'

import { message } from '@/components/ui/message'
import { attachUrl } from '@/utils/attach'
import { readMyMaterials, uploadMyMaterial, type MyMaterial } from './myMaterials'

interface Props {
  open: boolean
  /** 正在把选中的素材转成 dataURL，禁止重复点击 */
  picking: boolean
  onClose: () => void
  onPick: (material: MyMaterial) => void
}

/**
 * 「我的素材」弹窗：展示用户已上传的素材，可继续上传新图片；
 * 点击任意一张即作为视频参考内容使用。
 */
export default function MyMaterialsDialog({ open, picking, onClose, onPick }: Props) {
  const [items, setItems] = useState<MyMaterial[]>([])
  const [uploading, setUploading] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 每次打开都重新读取本机记录，并清掉上一次的选中态
  useEffect(() => {
    if (!open) return
    setItems(readMyMaterials())
    setSelectedId(null)
  }, [open])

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

  const handleFile = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件')
      return
    }
    setUploading(true)
    try {
      const material = await uploadMyMaterial(file)
      setItems((current) => [material, ...current])
      message.success('上传成功')
    } catch (error) {
      message.error(error instanceof Error ? error.message : '上传失败')
    } finally {
      setUploading(false)
    }
  }

  const busy = uploading || picking

  // 挂到 body，避免被页面进场动画残留的 transform 当成 fixed 包含块
  return createPortal(
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="我的素材"
        onClick={(event) => event.stopPropagation()}
        className="settings-shell animate-page-enter flex h-[min(640px,88vh)] w-full max-w-[860px] flex-col overflow-hidden rounded-[22px] border border-(--color-border) shadow-[0_32px_90px_-32px_rgba(0,0,0,0.6)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="settings-title-mark">
              <Images className="size-3.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-(--color-text-primary)">
                我的素材
                <span className="ml-1.5 text-[10.5px] font-normal text-(--color-text-secondary)">
                  上传后保存在这里，点击即可选用
                </span>
              </h3>
            </div>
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

        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-1">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {/* 上传卡：打开系统文件选择器，上传到服务器后记入我的素材 */}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="settings-feature-card group flex aspect-[3/4] flex-col items-center justify-center gap-1.5 border border-dashed border-(--color-border) text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent-text) disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-current">
                {uploading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
              </span>
              <span className="text-[11px]">{uploading ? '上传中…' : '上传图片'}</span>
            </button>

            {items.map((item) => {
              const itemBusy = picking && selectedId === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id)
                    onPick(item)
                  }}
                  disabled={busy}
                  title={item.name || '我的素材'}
                  className="group relative aspect-[3/4] overflow-hidden rounded-[14px] border border-(--color-border) bg-(--color-surface-muted) transition-colors hover:border-(--color-accent)/60 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <img
                    src={attachUrl(item.path || item.url)}
                    alt={item.name || '我的素材'}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {itemBusy && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <Loader2 className="size-5 animate-spin text-white" />
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-left text-[10px] text-white/90">
                    {item.name || '未命名'}
                  </span>
                </button>
              )
            })}
          </div>

          {items.length === 0 && !uploading && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-[12px] text-(--color-text-secondary)">
              <ImageOff className="size-6 opacity-60" />
              还没有上传过素材，点击「上传图片」添加
            </div>
          )}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void handleFile(file)
          }}
        />
      </div>
    </div>,
    document.body,
  )
}
