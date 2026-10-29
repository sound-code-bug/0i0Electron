import { useEffect, useRef } from 'react'
import { Camera, Eye, Loader2, ScanLine, X } from 'lucide-react'

import {
  getCameraSessionStream,
  stopCameraSession,
  useCameraSession,
} from '@/services/camera-session'

export default function CameraSessionPanel() {
  const session = useCameraSession()
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const video = videoRef.current
    const stream = getCameraSessionStream()
    if (!video || !stream || session.status !== 'active') return
    video.srcObject = stream
    void video.play().catch(() => undefined)
    return () => {
      video.srcObject = null
    }
  }, [session.status])

  if (session.status !== 'active' && session.status !== 'starting') return null

  return (
    <section className="fixed bottom-5 right-5 z-[90] w-[286px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/95 text-(--color-text-primary) shadow-[0_22px_70px_rgba(0,0,0,.28)] backdrop-blur-xl">
      <header className="flex items-center justify-between border-b border-(--color-border) px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="relative grid size-7 place-items-center rounded-lg border border-(--color-accent)/20 bg-(--color-accent)/8 text-(--color-accent)">
            <Camera className="size-3.5" />
            <span className="absolute -right-0.5 -top-0.5 size-1.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,.8)]" />
          </span>
          <div>
            <p className="text-[11px] font-medium tracking-wide">视觉会话</p>
            <p className="text-[9px] text-(--color-text-secondary)">
              CONVERSATION VISION
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => stopCameraSession()}
          title="关闭摄像头"
          className="grid size-6 cursor-pointer place-items-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <X className="size-3.5" />
        </button>
      </header>

      <div className="relative aspect-video overflow-hidden border-b border-(--color-border) bg-black">
        {session.status === 'starting' ? (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-2 text-[10px] text-(--color-accent)">
              <Loader2 className="size-5 animate-spin" />
              正在建立视觉通道
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              muted
              playsInline
              className="size-full scale-x-[-1] object-cover opacity-85"
            />
            <div className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(var(--color-text-primary)_1px,transparent_1px),linear-gradient(90deg,var(--color-text-primary)_1px,transparent_1px)] [background-size:24px_24px]" />
            <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/15">
              <span className="absolute left-2 top-2 size-3 border-l border-t border-(--color-accent)/55" />
              <span className="absolute right-2 top-2 size-3 border-r border-t border-(--color-accent)/55" />
              <span className="absolute bottom-2 left-2 size-3 border-b border-l border-(--color-accent)/55" />
              <span className="absolute bottom-2 right-2 size-3 border-b border-r border-(--color-accent)/55" />
            </div>
            <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2 py-1 text-[9px] text-white backdrop-blur-md">
              <span className="size-1.5 animate-pulse rounded-full bg-red-500" />
              LIVE
            </div>
            <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-2 py-1 text-[9px] text-white/85 backdrop-blur-md">
              <ScanLine className="size-3 text-(--color-accent)" />
              仅在对话轮次按需抓帧
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 divide-x divide-(--color-border)">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Eye className="size-3.5 text-(--color-accent)" />
          <div>
            <p className="text-[10px] text-(--color-text-primary)">画面变化检测</p>
            <p className="mt-0.5 text-[9px] text-(--color-text-secondary)">
              未变化不发送
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 px-3 py-2.5">
          <span className="size-2 rounded-full bg-(--color-accent) shadow-[0_0_8px_var(--color-accent)]" />
          <div>
            <p className="text-[10px] text-(--color-text-primary)">摄像头运行中</p>
            <p className="mt-0.5 text-[9px] text-(--color-text-secondary)">
              抓帧后不录像
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
