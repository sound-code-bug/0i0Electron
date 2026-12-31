import { Suspense, useEffect, useRef } from 'react'
import { useRoutes, useLocation } from 'react-router-dom'
import { createTimeline, stagger } from 'animejs'
import { MainLayout, PageTransition } from '@/layout'
import AuthGuard from '@/components/AuthGuard'
import { RealtimeProvider } from '@/components/RealtimeProvider'
import { ToastProvider } from '@/components/ui/toast'
import Update from '@/components/update'
import { shouldReduceMotion } from '@/utils/motion'
import routes from '~react-pages'
import SettingsWindowPage from '@/components/settings/SettingsWindowPage'
import GraphPreview from './components/settings/components/GraphPreview'
import ReferencePickerWindowPage from '@/pages/imageGeneration/components/ReferencePickerWindowPage'
import VoiceCallWindowPage from '@/pages/dialogue/VoiceCallWindowPage'

/** 路由懒加载时的占位动画：四根品牌色竖条循环律动 */
function RouteLoading() {
  const barsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const bars = barsRef.current?.querySelectorAll('.route-loading-bar')
    if (!bars?.length || shouldReduceMotion()) return
    const timeline = createTimeline({ loop: true })
    timeline.add(bars, {
      scaleY: [0.3, 1, 0.3],
      opacity: [0.35, 1, 0.35],
      duration: 900,
      ease: 'inOutSine',
      delay: stagger(120),
    })
    return () => {
      timeline.pause()
    }
  }, [])

  return (
    <div
      role="status"
      aria-label="页面加载中"
      className="flex h-full min-h-64 w-full items-center justify-center"
    >
      <div ref={barsRef} className="flex h-6 items-end gap-1.5">
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className="route-loading-bar h-full w-1.5 origin-bottom rounded-full bg-(--color-accent)"
          />
        ))}
      </div>
    </div>
  )
}

function AppContent() {
  const element = useRoutes(routes)

  return (
    <Suspense fallback={<RouteLoading />}>
      <PageTransition>{element}</PageTransition>
    </Suspense>
  )
}

function App() {
  const location = useLocation()

  // 独立系统设置窗口：不套主布局/侧边栏/登录守卫/实时轮询，
  // 就是一个干净的、可拖到副屏的设置窗口。
  if (location.pathname === '/settings-window') {
    return <SettingsWindowPage />
  }

  if (location.pathname === '/graph-preview') {
    return <GraphPreview />
  }

  // 独立参考图选择窗口：同样不套主布局，是一个纯粹的素材选择器。
  if (location.pathname === '/reference-picker-window') {
    return <ReferencePickerWindowPage />
  }

  // 独立语音通话窗口：无主布局、无页面框架，专用于通话，可拖到副屏并置顶。
  // 需登录：未登录不挂载通话页，整窗只显示统一登录引导（此窗口无框架可保留）。
  if (location.pathname === '/voice-call-window') {
    return (
      <AuthGuard fullScreen>
        <VoiceCallWindowPage />
      </AuthGuard>
    )
  }

  // 登录页只隐藏侧边栏，顶部菜单栏等全局 UI 仍常驻显示
  const hideSidebar = location.pathname === '/login'

  return (
    <ToastProvider>
      <Update />
      <RealtimeProvider>
        <MainLayout hideSidebar={hideSidebar}>
          {hideSidebar ? (
            <AppContent />
          ) : (
            // 不做路由级整页拦截：页面照常挂载保留标题/框架/公开区，
            // 未登录只在各页面需登录内容区显示 LoginRequiredState
            // （页面内 RequireLogin 守卫，见 components/AuthGuard）。
            <AuthGuard>
              <AppContent />
            </AuthGuard>
          )}
        </MainLayout>
      </RealtimeProvider>
    </ToastProvider>
  )
}

export default App
