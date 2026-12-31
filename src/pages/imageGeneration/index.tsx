import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  FullscreenPreview,
  GenerationComposer,
  GenerationModeMenu,
  GenerationStyles,
  GenerationTimeline,
  ImageSettingsDialog,
  ReferencePickerDialog,
  type GenerationMode,
  type SettingsTab,
} from './components'
import { useImageGeneration } from './components/useImageGeneration'
import { useVideoGeneration } from './components/video/useVideoGeneration'
import VideoComposer from './components/video/VideoComposer'
import VideoTimeline from './components/video/VideoTimeline'
import { RequireLogin } from '@/components/AuthGuard'
import { LoginRequiredState } from '@/components/ui/empty-state'

/**
 * 统一的生成页面：图片生成与视频生成共用同一路由，通过 ?mode=video 区分，
 * 模式切换与模型切换都在页内完成，两个模式的输入状态各自保留。
 */
function GenerationPageContent() {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: GenerationMode =
    searchParams.get('mode') === 'video' ? 'video' : 'image'
  const image = useImageGeneration(mode === 'image')
  const video = useVideoGeneration(mode === 'video')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('model')

  const openSettings = (tab: SettingsTab = 'model') => {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }

  const changeMode = (next: GenerationMode) => {
    if (next === mode) return
    if (next === 'video') {
      setSearchParams({ mode: 'video' }, { replace: true })
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  const activeRound = video.rounds[video.rounds.length - 1]
  const videoStatus = video.generating
    ? activeRound?.progress
      ? `后台生成中 · ${activeRound.progress}%`
      : '任务已提交，正在等待生成'
    : video.rounds.length > 0
      ? '视频已生成，可播放、全屏或下载'
      : '视频生成工作台'

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-(--dlg-bg) font-sans text-(--dlg-text)">
      {/* 左上角：当前模型标识 + 可折叠的功能/模型选择菜单 */}
      <div className="mx-auto flex h-16 w-full max-w-[820px] shrink-0 items-center gap-3 px-6">
        <GenerationModeMenu
          mode={mode}
          onModeChange={changeMode}
          image={image}
          video={video}
        />
        {mode === 'video' && (
          <div className="ml-auto min-w-0 truncate text-[12px] text-(--dlg-text-muted)">
            {videoStatus}
          </div>
        )}
      </div>

      {mode === 'image' ? (
        <>
          <GenerationTimeline generation={image} />
          <GenerationComposer generation={image} onOpenSettings={openSettings} />
        </>
      ) : (
        <>
          <VideoTimeline generation={video} />
          <VideoComposer generation={video} />
        </>
      )}

      <ImageSettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        generation={image}
        onClose={() => setSettingsOpen(false)}
      />

      <ReferencePickerDialog
        open={image.refPickerKey !== null}
        initialType={image.refPickerKey ?? 'face'}
        picking={image.refPicking}
        onClose={image.closeReferencePicker}
        onPickLibrary={(key, asset) => void image.pickReferenceFromLibrary(key, asset)}
        onPickLocal={(key, file) => void image.pickReferenceLocal(key, file)}
      />

      {/* 视频素材库（浏览器回退；桌面端走独立选择器窗口，共用同一份素材库） */}
      <ReferencePickerDialog
        open={video.refPickerOpen}
        initialType="face"
        picking={video.refPicking}
        onClose={video.closeReferencePicker}
        onPickLibrary={(_, asset) => void video.pickReferenceFromLibrary(asset)}
        onPickLocal={(_, file) => void video.pickReferenceLocal(file)}
      />

      {image.previewOpen && image.current && (
        <FullscreenPreview
          image={image.current}
          onDownload={() => void image.downloadImage(image.current!)}
          onEdit={() => {
            image.editImage(image.current!)
            image.setPreviewOpen(false)
          }}
          onClose={() => image.setPreviewOpen(false)}
        />
      )}

      <GenerationStyles />

      {/* 清空历史等破坏性操作使用应用内确认弹窗，替代浏览器原生 confirm */}
      {image.confirmDialog.dialog}
      {video.confirmDialog.dialog}
    </div>
  )
}

/**
 * 页面层登录守卫：未登录保留生成页框架（顶栏图片/视频模式切换），
 * 内容区统一未登录卡片；生成组件不挂载，不请求模型/历史/素材库，
 * 也不显示假的生成记录。登录后原样渲染图片/视频生成页。
 */
export default function GenerationPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: GenerationMode =
    searchParams.get('mode') === 'video' ? 'video' : 'image'
  return (
    <RequireLogin
      fallback={
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-(--dlg-bg) font-sans text-(--dlg-text)">
      <div className="mx-auto flex h-16 w-full max-w-[820px] shrink-0 items-center gap-3 px-6">
        <div
          role="tablist"
          aria-label="生成模式"
          className="inline-flex items-center gap-1 rounded-xl border border-(--color-border)/70 bg-(--color-surface-muted)/60 p-1"
        >
          {(
            [
              { key: 'image', label: '图片生成' },
              { key: 'video', label: '视频生成' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={mode === item.key}
              onClick={() =>
                item.key === 'video'
                  ? setSearchParams({ mode: 'video' }, { replace: true })
                  : setSearchParams({}, { replace: true })
              }
              className={
                'inline-flex h-8 cursor-pointer items-center rounded-lg px-3.5 text-[12.5px] whitespace-nowrap transition-colors ' +
                (mode === item.key
                  ? 'bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                  : 'text-(--color-text-secondary) hover:text-(--color-text-primary)')
              }
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[820px] items-center justify-center px-6 py-10">
          <LoginRequiredState />
        </div>
      </main>
    </div>
      }
    >
      <GenerationPageContent />
    </RequireLogin>
  )
}
