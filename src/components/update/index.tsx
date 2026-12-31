import type { ProgressInfo } from 'electron-updater'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
  XCircle,
} from 'lucide-react'
import { getRequestConfig, resolveApiBaseURL } from '@/utils/request'
import Modal from '@/components/update/modal'
import Progress from '@/components/update/progress'
import { message } from '@/components/ui/message'

/**
 * 客户端更新弹窗（全局挂载，App.tsx 引入）。
 *
 * - 启动后自动检查一次，之后每小时轮询一次（有弹窗/下载/安装中时跳过）；
 *   设置页「自动检查更新」关闭时不自动检查，手动检查不受影响。
 * - 后端标记 is_force=1 时进入强制更新：弹窗不可关闭、无“稍后”，
 *   自动下载并在完成后由主进程打开可见安装器、退出应用。
 * - 设置页“检查更新”通过 checkUpdateNow() 手动触发。
 */

type Phase =
  | 'idle'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'no-update'
  | 'error'

/** 自动检查间隔（毫秒） */
const AUTO_CHECK_INTERVAL = 60 * 60 * 1000
/** 检查失败后的重试间隔：联网恢复或后台修好版本后能尽快提示 */
const RETRY_CHECK_INTERVAL = 5 * 60 * 1000

/** 字节数转可读大小（用于下载进度里的「已下载 / 总量 · 速度」） */
function formatBytes(bytes?: number): string {
  const value = Number(bytes ?? 0)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`
}

/** 下载进度附加信息：『12.3 MB / 45.6 MB · 1.2 MB/s』 */
function progressMeta(progress?: Partial<ProgressInfo>): string {
  if (!progress) return ''
  const parts: string[] = []
  if (progress.total && progress.transferred) {
    parts.push(`${formatBytes(progress.transferred)} / ${formatBytes(progress.total)}`)
  } else if (progress.total) {
    parts.push(formatBytes(progress.total))
  }
  if (progress.bytesPerSecond) {
    parts.push(`${formatBytes(progress.bytesPerSecond)}/s`)
  }
  return parts.join(' · ')
}

interface UpdateEndpoints {
  apiBase: string
  attachBase: string
}

/** 网页/开发环境把 /Api 补成同源绝对地址，主进程的 net.fetch 才能请求。 */
function toAbsoluteUrl(base: string): string {
  if (/^https?:\/\//i.test(base)) return base
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)) {
    return `${window.location.origin}${base.startsWith('/') ? '' : '/'}${base}`
  }
  return base
}

/** 附件域名只需站点根地址：install_url 本身以 /attach/ 开头。 */
function normalizeAttachBase(value: string): string {
  return value.replace(/\/+$/, '').replace(/\/(?:api\/v1|api|Api)$/i, '')
}

/**
 * 解析更新接口端点。
 * - 优先使用 VITE_UPDATE_API_BASE（打包后由 resolveApiBaseURL 还原为正式域名），
 *   否则跟随接口 baseURL，保证“检查更新”与业务接口指向同一套后端。
 * - 开发/网页环境走同源 /Api，交给 vite 代理或 Nginx 转发。
 * - 不再回退到 localhost:8077：后台版本发布在正式服务器上时，
 *   本地客户端会永远查不到新版本，表现就是“后台上传了但客户端不提示更新”。
 */
function resolveUpdateEndpoints(): UpdateEndpoints {
  const configured = getRequestConfig().baseURL
  const updateApi = import.meta.env.VITE_UPDATE_API_BASE?.trim()
  const updateAttach = import.meta.env.VITE_UPDATE_ATTACH_BASE?.trim()
  const attachEnv = import.meta.env.VITE_ATTACH_BASE_URL?.trim()

  const apiBase = toAbsoluteUrl(resolveApiBaseURL(updateApi || configured))
  const attachBase = normalizeAttachBase(
    updateAttach ||
      attachEnv ||
      (/^https?:\/\//i.test(apiBase) ? new URL(apiBase).origin : ''),
  )

  return { apiBase, attachBase }
}

/** 手动触发检查的结果（供设置页做 toast 反馈） */
export interface UpdateCheckOutcome {
  update: boolean
  version: string
  newVersion?: string
  error?: string
}

/** 手动触发检查（设置页“检查更新”调用，返回结果用于交互反馈） */
let triggerCheck: ((manual: boolean) => Promise<UpdateCheckOutcome | null>) | null = null
export function checkUpdateNow(): Promise<UpdateCheckOutcome | null> {
  if (!triggerCheck) {
    message('更新模块尚未就绪，请稍后重试', 'warning')
    return Promise.resolve(null)
  }
  return triggerCheck(true)
}

/**
 * 自动检查更新开关（本机设置，不上云）。
 * 设置镜像在 localStorage 的 app-settings 里，这里同步读取；
 * 设置窗口改动经 settings-window:changed 广播实时更新。
 * 缺失 / 读不到时按默认开启处理，与 useSettings 默认值一致。
 */
function readAutoCheckUpdate(): boolean {
  try {
    const raw = localStorage.getItem('app-settings')
    if (!raw) return true
    const parsed = JSON.parse(raw) as { autoCheckUpdate?: unknown }
    return parsed.autoCheckUpdate !== false
  } catch {
    return true
  }
}

export default function Update() {
  const [phase, setPhaseState] = useState<Phase>('idle')
  const [info, setInfo] = useState<VersionInfo>()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<Partial<ProgressInfo>>()
  const [force, setForce] = useState(false)
  /** 左下角通知卡片中「更新说明」是否展开 */
  const [showLog, setShowLog] = useState(false)

  const phaseRef = useRef<Phase>('idle')
  /** 是否正在发起网络检查（用于防止并发，与 UI phase 解耦，避免加载态） */
  const inFlightRef = useRef(false)
  const infoRef = useRef<VersionInfo | undefined>(undefined)
  const filePathRef = useRef<string | undefined>(undefined)
  const endpointsRef = useRef<UpdateEndpoints>(resolveUpdateEndpoints())
  /** 已提示过的自动检查错误，避免每小时重复打扰 */
  const autoErrorRef = useRef('')
  /** 自动检查更新开关（手动检查不看它） */
  const [autoCheckEnabled, setAutoCheckEnabled] = useState(readAutoCheckUpdate)

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  const close = useCallback(() => {
    setPhase('idle')
    setInfo(undefined)
    infoRef.current = undefined
    filePathRef.current = undefined
    setError('')
    setForce(false)
    setShowLog(false)
  }, [setPhase])

  /** 下载完成后暂不打开安装器：保留更新包，退出或下次启动时再打开。 */
  const deferInstall = useCallback(() => {
    message('已保留安装包，退出应用时会打开安装程序', 'success')
    close()
  }, [close])

  const startDownload = useCallback(async () => {
    const cur = infoRef.current
    if (!cur?.install_url) {
      setError('版本缺少安装包下载地址')
      setPhase('error')
      return
    }
    const { attachBase } = endpointsRef.current
    const url = /^https?:\/\//i.test(cur.install_url)
      ? cur.install_url
      : `${attachBase.replace(/\/+$/, '')}${cur.install_url.startsWith('/') ? '' : '/'}${cur.install_url}`
    setPhase('downloading')
    setProgress({ percent: 0 })
    try {
      await window.ipcRenderer.invoke('update:start-download', {
        url,
        fileName: cur.file_name,
        autoLaunchInstaller: Boolean(cur.is_force),
        attachBase,
        version: cur.newVersion,
      })
    } catch {
      // 错误提示由主进程 update:error 事件统一驱动
    }
  }, [setPhase])

  const checkUpdate = useCallback(
    async (manual = false): Promise<UpdateCheckOutcome | null> => {
      if (!window.ipcRenderer) {
        if (manual) {
          message('当前为网页预览模式，请在桌面应用中检查更新', 'warning')
        }
        return { update: false, version: '', error: '当前为网页预览模式，请在桌面应用中检查更新' }
      }
      const current = phaseRef.current
      if (inFlightRef.current || current === 'downloading' || current === 'installing') {
        return null
      }
      if (current === 'available' || current === 'downloaded') {
        return null
      }
      inFlightRef.current = true
      setError('')
      try {
        const res = (await window.ipcRenderer.invoke(
          'update:check',
          endpointsRef.current,
        )) as VersionInfo
        if (res?.error) {
          if (manual) {
            setError(res.error)
            setPhase('error')
          } else {
            // 网络异常不打扰用户；服务端/版本数据异常需要让用户知道，
            // 否则表现就是“后台上传了新版本，客户端毫无反应”。
            console.warn('[update] 自动检查更新失败：', res.error)
            setPhase('idle')
            if (res.code !== 'network' && autoErrorRef.current !== res.error) {
              autoErrorRef.current = res.error
              message(res.error, 'warning')
            }
          }
          return { update: false, version: res?.version ?? '', error: res.error }
        }
        autoErrorRef.current = ''
        if (res?.installedVersion && res?.installedPath) {
          setPhase('installing')
          const launched = await window.ipcRenderer.invoke(
            'update:launch-installed',
          )
          if (launched) {
            return {
              update: false,
              version: res.version,
              newVersion: res.installedVersion,
            }
          }
        }
        if (!res?.update) {
          setInfo({ ...res, version: res?.version ?? '' })
          setPhase(manual ? 'no-update' : 'idle')
          return { update: false, version: res?.version ?? '', newVersion: res?.newVersion }
        }
        infoRef.current = res
        setInfo(res)
        setForce(Boolean(res.is_force))
        setPhase('available')
        void startDownload()
        return { update: true, version: res.version, newVersion: res.newVersion }
      } catch (e) {
        const messageText = e instanceof Error ? e.message : String(e)
        if (manual) {
          setError(messageText)
          setPhase('error')
        } else {
          console.warn('[update] 自动检查更新异常：', messageText)
          setPhase('idle')
        }
        return { update: false, version: '', error: messageText }
      } finally {
        inFlightRef.current = false
      }
    },
    [setPhase, startDownload],
  )

  const installNow = useCallback(() => {
    void window.ipcRenderer.invoke('update:install', {
      filePath: filePathRef.current,
    })
  }, [])

  const cancelDownload = useCallback(() => {
    void window.ipcRenderer.invoke('update:cancel-download')
    close()
  }, [close])

  // 主进程事件：下载进度 / 下载完成 / 错误
  useEffect(() => {
    if (!window.ipcRenderer) return
    const { on, off } = window.ipcRenderer

    const onProgress = (_event: Electron.IpcRendererEvent, arg: Partial<ProgressInfo>) => {
      setProgress(arg)
    }
    const onDownloaded = (
      _event: Electron.IpcRendererEvent,
      arg: { autoLaunchInstaller?: boolean; filePath: string },
    ) => {
      filePathRef.current = arg.filePath
      if (arg.autoLaunchInstaller) {
        // 强制更新：主进程已打开安装器并即将退出应用。
        setPhase('installing')
      } else {
        setPhase('downloaded')
      }
    }
    const onError = (_event: Electron.IpcRendererEvent, arg: { message?: string }) => {
      setError(arg?.message || '更新失败，请稍后重试')
      setPhase('error')
    }

    on('update:download-progress', onProgress)
    on('update:downloaded', onDownloaded)
    on('update:error', onError)
    return () => {
      off('update:download-progress', onProgress)
      off('update:downloaded', onDownloaded)
      off('update:error', onError)
    }
  }, [setPhase])

  // 手动触发始终注册：自动检查关掉时，设置页「检查更新」仍能用。
  useEffect(() => {
    triggerCheck = checkUpdate
    return () => {
      triggerCheck = null
    }
  }, [checkUpdate])

  // 跟随设置窗口的广播 / localStorage 镜像更新自动检查开关。
  useEffect(() => {
    const applyPayload = (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return
      if ('__themeMode' in payload || '__conversationsCleared' in payload) return
      const value = (payload as { autoCheckUpdate?: unknown }).autoCheckUpdate
      if (typeof value === 'boolean') setAutoCheckEnabled(value)
    }
    const listener = (_event: unknown, payload: unknown) => applyPayload(payload)
    window.ipcRenderer?.on('settings-window:changed', listener)
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'app-settings') {
        setAutoCheckEnabled(readAutoCheckUpdate())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.ipcRenderer?.off('settings-window:changed', listener)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // 启动自动检查；失败后 5 分钟重试，成功则每小时检查一次。
  // 开关关闭时不启动（含轮询），重新打开时立即检查一次再恢复轮询。
  useEffect(() => {
    if (!autoCheckEnabled) return
    let cancelled = false
    let timer: number | undefined

    const schedule = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (cancelled) return
        const outcome = await checkUpdate(false)
        if (cancelled) return
        schedule(outcome?.error ? RETRY_CHECK_INTERVAL : AUTO_CHECK_INTERVAL)
      }, delay)
    }

    void checkUpdate(false).then((outcome) => {
      if (cancelled) return
      schedule(outcome?.error ? RETRY_CHECK_INTERVAL : AUTO_CHECK_INTERVAL)
    })

    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [checkUpdate, autoCheckEnabled])

  const open = phase !== 'idle'

  /** 主按钮样式 */
  const primaryBtn =
    'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--color-accent) px-5 py-2 text-sm font-medium text-white transition hover:bg-(--color-accent-hover)'
  /** 次级按钮样式 */
  const ghostBtn =
    'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-5 py-2 text-sm font-medium text-(--color-text-primary) transition hover:bg-(--color-bg-primary)'

  // 非强制更新统一放在左下角：发现版本后自动下载，下载完成后再询问是否安装。
  if (
    !force &&
    info &&
    (phase === 'available' || phase === 'downloading' || phase === 'downloaded')
  ) {
    const title =
      phase === 'downloaded'
        ? '新版本已就绪'
        : phase === 'downloading'
          ? '正在下载新版本'
          : '有版本更新'

    return (
      <div className="fixed bottom-6 left-6 z-[100] w-[380px] max-w-[calc(100vw-2rem)] animate-card-in overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_20px_48px_-20px_rgba(0,0,0,0.45)]">
        {/* 标题栏 */}
        <div className="flex items-start gap-3 px-5 pt-4">
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-xl ${
              phase === 'downloaded'
                ? 'bg-emerald-500/12 text-emerald-500'
                : 'bg-(--color-accent)/12 text-(--color-accent-text)'
            }`}
          >
            {phase === 'downloaded' ? (
              <Check className="size-4" />
            ) : (
              <Download className="size-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium text-(--color-text-primary)">
              {title}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-(--color-text-secondary)">
              v{info.version} → v{info.newVersion}
            </p>
          </div>
          {phase === 'downloaded' ? null : (
            <button
              onClick={cancelDownload}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition hover:bg-(--color-bg-primary) hover:text-(--color-text-primary)"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {phase === 'downloading' ? (
          <div className="mt-4 px-5">
            <Progress percent={progress?.percent} showLabel={false} />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] tabular-nums text-(--color-text-secondary)">
              <span>{(progress?.percent ?? 0).toFixed(1)}%</span>
              <span className="truncate">{progressMeta(progress) || '准备中…'}</span>
            </div>
          </div>
        ) : null}

        {phase === 'downloaded' ? (
          <p className="mt-3 px-5 text-[12px] leading-5 text-(--color-text-secondary)">
            安装包已经下载完成，安装后应用会自动重启。
          </p>
        ) : null}

        {/* 更新说明（点击「更新说明」按钮展开） */}
        {showLog ? (
          <div className="mx-5 mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-xs leading-5 text-(--color-text-secondary)">
            {info.update_log || '暂无更新说明'}
          </div>
        ) : null}

        {/* 操作按钮 */}
        <div className="flex items-center gap-2.5 px-5 py-4">
          <button onClick={() => setShowLog((s) => !s)} className={ghostBtn}>
            {showLog ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            更新说明
          </button>
          {phase === 'downloaded' ? (
            <>
              <button onClick={deferInstall} className={ghostBtn}>
                稍后
              </button>
              <button onClick={installNow} className={primaryBtn}>
                安装
              </button>
            </>
          ) : (
            <button onClick={cancelDownload} className={ghostBtn}>
              取消下载
            </button>
          )}
        </div>
      </div>
    )
  }

  let footer: React.ReactNode
  if (phase === 'downloading' && !force) {
    footer = (
      <button onClick={cancelDownload} className={ghostBtn}>
        取消下载
      </button>
    )
  } else if (phase === 'downloaded') {
    footer = (
      <>
        <button onClick={deferInstall} className={ghostBtn}>
          稍后安装
        </button>
        <button onClick={installNow} className={primaryBtn}>
          <Download className="size-4" />
          立即安装
        </button>
      </>
    )
  } else if (phase === 'no-update') {
    footer = (
      <button onClick={close} className={primaryBtn}>
        知道了
      </button>
    )
  } else if (phase === 'error') {
    footer = force ? (
      <>
        <button onClick={() => void startDownload()} className={ghostBtn}>
          <RefreshCw className="size-4" />
          重试下载
        </button>
        <button onClick={() => void checkUpdate(false)} className={primaryBtn}>
          <RefreshCw className="size-4" />
          重新检查
        </button>
      </>
    ) : (
      <button onClick={close} className={primaryBtn}>
        关闭
      </button>
    )
  }

  return (
    <Modal
      open={open}
      closable={!force}
      onCancel={close}
      footer={footer}
      width={phase === 'downloading' ? 460 : 420}
    >
      {phase === 'available' && info && (
        <div>
          <div className="text-left">
            <div className="text-lg font-semibold text-(--color-text-primary)">
              发现新版本
            </div>
            <div className="mt-1 text-xs text-(--color-text-secondary)">
              当前 v{info.version} → 最新 v{info.newVersion}
            </div>
          </div>

          {force && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2.5 text-[11.5px] leading-5 text-amber-600 dark:text-amber-400">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              <span>本次为强制更新：更新完成前无法继续使用应用，安装完成后会自动重启。</span>
            </div>
          )}

          {info.update_log ? (
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-medium text-(--color-text-secondary)">
                更新说明
              </div>
              <div className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-xs leading-5 text-(--color-text-secondary)">
                {info.update_log}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {phase === 'downloading' && (
        <div className="text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-(--color-accent)/12 text-(--color-accent-text)">
            <Download className="size-5" />
          </span>
          <h3 className="mt-4 text-[15px] font-semibold text-(--color-text-primary)">
            {force ? '正在下载强制更新' : '正在下载更新'}
          </h3>
          {info && (
            <p className="mt-1 text-[11px] tabular-nums text-(--color-text-secondary)">
              v{info.version} → v{info.newVersion}
            </p>
          )}

          <div className="mt-5 rounded-xl border border-(--color-border) bg-(--color-bg-primary)/60 px-4 py-3.5 text-left">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[24px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
                {Math.min(100, Math.max(0, progress?.percent ?? 0)).toFixed(1)}%
              </span>
              <span className="min-w-0 truncate text-[10.5px] tabular-nums text-(--color-text-secondary)">
                {progressMeta(progress) || '准备中…'}
              </span>
            </div>
            <div className="mt-2.5">
              <Progress percent={progress?.percent} showLabel={false} />
            </div>
          </div>

          <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] leading-4 text-(--color-text-secondary)">
            <TriangleAlert className="size-3.5 shrink-0 text-amber-500" />
            {force
              ? '更新完成前无法继续使用，请保持应用开启'
              : '下载期间可以继续使用应用'}
          </p>
        </div>
      )}

      {phase === 'downloaded' && (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="flex items-center gap-2 text-base font-semibold text-(--color-text-primary)">
            <Check className="size-5 text-emerald-500" />
            下载完成
          </div>
          <p className="mt-1.5 text-sm text-(--color-text-secondary)">
            更新包已下载完成，是否立即安装？
          </p>
        </div>
      )}

      {phase === 'installing' && (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <LoaderCircle className="size-7 animate-spin text-(--color-accent)" />
          <div className="text-base font-semibold text-(--color-text-primary)">
            正在打开安装程序…
          </div>
          <p className="text-sm text-(--color-text-secondary)">
            应用即将退出，请按安装程序提示完成更新。
          </p>
        </div>
      )}

      {phase === 'no-update' && (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="flex items-center gap-2 text-base font-semibold text-(--color-text-primary)">
            <Check className="size-5 text-emerald-500" />
            已是最新版本
          </div>
          <p className="mt-1.5 text-sm text-(--color-text-secondary)">
            当前 v{info?.version ?? info?.newVersion ?? ''} 已是最新版本
          </p>
        </div>
      )}

      {phase === 'error' && (
        <div>
          <div className="flex items-center gap-2">
            <XCircle className="size-5 text-red-500" />
            <div className="text-base font-semibold text-(--color-text-primary)">
              {force ? '强制更新失败' : '更新失败'}
            </div>
          </div>
          <div className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-xs leading-5 text-red-500">
            {error}
          </div>
        </div>
      )}
    </Modal>
  )
}



