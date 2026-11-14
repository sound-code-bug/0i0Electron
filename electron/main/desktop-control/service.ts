import { globalShortcut } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

import type {
  DesktopControlSessionInfo,
  DesktopControlStartOptions,
} from '../../../src/types/desktop-control'
import { HelperClient } from './helper-client'
import { DesktopControlOverlay } from './overlay'

interface DesktopSession {
  id: string
  startedAt: number
  expiresAt: number
  paused: boolean
  app?: string
  title?: string
  /** Explicitly focused window; act refuses to type into a different window. */
  targetHwnd?: string
}

interface HelperResult<T = unknown> {
  ok: true
  data: T
}

const STOP_SHORTCUT = 'Control+Alt+Shift+Esc'
const DEFAULT_DURATION_MINUTES = 5
const MAX_DURATION_MINUTES = 60

function clampDuration(value: unknown): number {
  const number = Math.trunc(Number(value) || DEFAULT_DURATION_MINUTES)
  return Math.min(MAX_DURATION_MINUTES, Math.max(1, number))
}

function resolveHelperPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'desktop-control', 'DesktopHelper.exe')
  }
  const root = process.env.APP_ROOT || process.cwd()
  return path.join(
    root,
    'electron',
    'main',
    'desktop-control',
    'helper',
    'bin',
    'DesktopHelper.exe',
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 桌面控制会话：
 * - 首次 start 弹原生确认（不会静默操作电脑）
 * - 会话期间显示「0i0 正在操作电脑」、红框、光标环
 * - 所有 helper 请求串行经过这里，失败会回传结构化错误
 */
export class DesktopControlService {
  private helper: HelperClient | null = null
  private session: DesktopSession | null = null
  private expiryTimer: NodeJS.Timeout | null = null
  private hotkeyRegistered = false
  private stopping = false
  private readonly overlay = new DesktopControlOverlay()

  async start(
    options: DesktopControlStartOptions = {},
  ): Promise<{ ok: boolean; error?: string; canceled?: boolean; data?: unknown }> {
    if (this.session) {
      // A repeated start must not silently reuse a session whose overlay was
      // closed or lost after a display/process change. Restore the visible
      // safety indicator whenever the model asks for desktop control.
      this.overlay.show({
        app: options.note?.trim() || this.session.app || '桌面',
        title: this.session.title,
        text: this.session.paused ? '桌面控制已暂停' : '继续操作电脑',
        paused: this.session.paused,
      })
      this.registerStopHotkey()
      return { ok: true, data: this.statusData() }
    }

    const durationMinutes = clampDuration(options.duration_minutes)

    const helperPath = resolveHelperPath()
    if (!existsSync(helperPath)) {
      return {
        ok: false,
        error:
          `桌面 helper 不存在：${helperPath}。` +
          '请在 electron/main/desktop-control/helper 目录运行 build.ps1。',
      }
    }

    const helper = new HelperClient(helperPath, (reason) => {
      if (this.session && !this.stopping) {
        this.overlay.update({ text: `helper 已退出：${reason}` })
        void this.stop('helper-exited')
      }
    })

    try {
      await helper.start()
      await helper.request('ping', {}, 5_000)
    } catch (error) {
      await helper.dispose().catch(() => {})
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }

    const now = Date.now()
    this.helper = helper
    this.session = {
      id: Math.random().toString(36).slice(2),
      startedAt: now,
      expiresAt: now + durationMinutes * 60_000,
      paused: false,
    }

    this.overlay.show({
      app: options.note?.trim() || '桌面',
      text: '等待第一步操作',
      paused: false,
    })
    this.registerStopHotkey()
    this.expiryTimer = setTimeout(() => {
      void this.stop('expired')
    }, durationMinutes * 60_000)

    return { ok: true, data: this.statusData() }
  }

  async stop(reason = 'manual'): Promise<{ ok: boolean; data?: unknown }> {
    if (this.stopping) return { ok: true, data: { active: false } }
    this.stopping = true
    try {
      if (this.expiryTimer) {
        clearTimeout(this.expiryTimer)
        this.expiryTimer = null
      }
      this.unregisterStopHotkey()
      this.overlay.hide()

      const helper = this.helper
      this.helper = null
      this.session = null
      if (helper) {
        await helper.dispose().catch(() => {})
      }
      console.log('[desktop-control] stopped', reason)
      return { ok: true, data: { active: false } }
    } finally {
      this.stopping = false
    }
  }

  async observe(
    options: Record<string, unknown> = {},
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      const result = await this.requireHelper().request(
        'observe',
        options,
        15_000,
      )
      this.applyObservation(result)
      return { ok: true, data: (result as HelperResult).data }
    } catch (error) {
      return this.failure(error)
    }
  }

  async act(
    options: Record<string, unknown> = {},
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      if (this.session?.paused) {
        return { ok: false, error: 'PAUSED: 桌面控制已暂停，请先恢复' }
      }
      const action = String(options.action ?? '')
      const request = { ...options }
      if (
        action !== 'launch' &&
        this.session?.targetHwnd &&
        !request.expected_hwnd
      ) {
        request.expected_hwnd = this.session.targetHwnd
      }
      const helper = this.requireHelper()
      let result: unknown
      try {
        result = await helper.request('act', request, 30_000)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (
          action === 'launch' ||
          !this.session?.targetHwnd ||
          !message.includes('FOREGROUND_CHANGED')
        ) {
          throw error
        }

        // 模型观察与真正点击之间可能被通知窗口或用户操作抢走前台。
        // 对同一个已授权目标重新聚焦并生成新观察，然后只重试一次。
        await helper.request(
          'focus',
          {
            hwnd: this.session.targetHwnd,
            include_screenshot: false,
          },
          10_000,
        )
        const observation = (await helper.request(
          'observe',
          {
            include_screenshot: false,
            max_elements: 120,
          },
          15_000,
        )) as HelperResult<{ observation_id?: string }>
        const observationId = String(observation.data?.observation_id ?? '')
        if (observationId) request.observation_id = observationId
        result = await helper.request('act', request, 30_000)
      }
      this.applyAct(options, result)
      return { ok: true, data: (result as HelperResult).data }
    } catch (error) {
      return this.failure(error)
    }
  }

  async wait(
    options: Record<string, unknown> = {},
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      const condition = String(options.condition ?? 'delay')
      const titleContains = String(options.title_contains ?? '').trim()
      const timeoutSeconds = Math.min(
        120,
        Math.max(1, Math.trunc(Number(options.timeout_seconds) || 2)),
      )

      if (condition === 'window') {
        const deadline = Date.now() + timeoutSeconds * 1000
        let satisfied = false
        while (Date.now() < deadline) {
          const windows = (await this.requireHelper().request(
            'windows.list',
            {},
            5_000,
          )) as HelperResult<{ windows?: Array<{ title?: string }> }>
          const list = windows?.data?.windows ?? []
          if (
            list.some((item) =>
              String(item.title ?? '').includes(titleContains),
            )
          ) {
            satisfied = true
            break
          }
          await sleep(300)
        }
        const observation = await this.observe({
          include_screenshot: true,
          max_elements: 120,
          max_depth: 6,
        })
        return {
          ok: true,
          data: { condition, satisfied, observation: observation.data },
        }
      }

      await sleep(condition === 'idle' ? 500 : timeoutSeconds * 1000)
      const observation = await this.observe({
        include_screenshot: true,
        max_elements: 120,
        max_depth: 6,
      })
      return {
        ok: true,
        data: { condition, satisfied: true, observation: observation.data },
      }
    } catch (error) {
      return this.failure(error)
    }
  }

  async windows(): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      const result = await this.requireHelper().request(
        'windows.list',
        {},
        5_000,
      )
      return { ok: true, data: (result as HelperResult).data }
    } catch (error) {
      return this.failure(error)
    }
  }

  async focus(
    options: Record<string, unknown> = {},
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      const result = (await this.requireHelper().request(
        'windows.focus',
        options,
        8_000,
      )) as HelperResult<{
        app?: string
        title?: string
        hwnd?: string
      }>
      if (this.session && result?.data?.hwnd) {
        // Pin the explicitly focused window. If the user or another app
        // takes focus away, act fails instead of typing into the wrong app.
        this.session.targetHwnd = result.data.hwnd
      }
      this.overlay.update({
        app: result?.data?.app,
        title: result?.data?.title,
        text: '已切换到目标窗口',
        paused: this.session?.paused,
      })
      const observation = await this.observe({
        include_screenshot: options.include_screenshot !== false,
        max_elements: 120,
        max_depth: 6,
      })
      return {
        ok: true,
        data: {
          window: result.data,
          observation: observation.data,
        },
      }
    } catch (error) {
      return this.failure(error)
    }
  }

  status(): { ok: boolean; data: DesktopControlSessionInfo } {
    return {
      ok: true,
      data: this.session
        ? this.statusData()
        : { active: false, paused: false },
    }
  }

  pause(): { ok: boolean; error?: string; data?: unknown } {
    if (!this.session) {
      return { ok: false, error: 'DESKTOP_CONTROL_NOT_ACTIVE' }
    }
    this.session.paused = true
    this.overlay.setPaused(true)
    return { ok: true, data: this.statusData() }
  }

  resume(): { ok: boolean; error?: string; data?: unknown } {
    if (!this.session) {
      return { ok: false, error: 'DESKTOP_CONTROL_NOT_ACTIVE' }
    }
    this.session.paused = false
    this.overlay.setPaused(false)
    return { ok: true, data: this.statusData() }
  }

  dispose(): void {
    this.overlay.hide()
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer)
      this.expiryTimer = null
    }
    this.unregisterStopHotkey()
    const helper = this.helper
    this.helper = null
    this.session = null
    if (helper) {
      void helper.dispose().catch(() => {})
    }
  }

  private ensureSession(): void {
    if (!this.session) {
      throw new Error(
        'DESKTOP_CONTROL_NOT_ACTIVE: 先调用 desktop_control_start 获取用户授权',
      )
    }
    if (Date.now() > this.session.expiresAt) {
      throw new Error('DESKTOP_CONTROL_EXPIRED: 本次桌面控制授权已过期')
    }
  }

  private requireHelper(): HelperClient {
    if (!this.helper) {
      throw new Error('DESKTOP_HELPER_DOWN: 桌面 helper 未启动')
    }
    return this.helper
  }

  private statusData(): DesktopControlSessionInfo {
    const session = this.session
    if (!session) return { active: false, paused: false }
    return {
      active: true,
      session_id: session.id,
      started_at: session.startedAt,
      expires_at: session.expiresAt,
      paused: session.paused,
      app: session.app,
      title: session.title,
    }
  }

  private applyObservation(result: unknown): void {
    const data = (result as { data?: Record<string, unknown> })?.data
    const foreground = data?.foreground as
      | { app?: string; title?: string }
      | undefined
    if (!this.session) return
    if (foreground?.app) this.session.app = foreground.app
    if (foreground?.title) this.session.title = foreground.title
    this.overlay.update({
      app: foreground?.app,
      title: foreground?.title,
      text: '正在观察屏幕',
      paused: this.session.paused,
    })
  }

  private applyAct(
    params: Record<string, unknown>,
    result: unknown,
  ): void {
    const action = String(params.action ?? '')
    if (action === 'launch' && this.session) {
      this.session.targetHwnd = undefined
    }
    const labels: Record<string, string> = {
      click: '点击',
      double_click: '双击',
      right_click: '右键点击',
      type: '输入文字',
      key: '按键',
      set_value: '填写内容',
      scroll: '滚动',
      drag: '拖拽',
      focus: '切换窗口',
      launch: '启动应用',
    }
    const observation = (result as {
      data?: { observation?: Record<string, unknown> }
    })?.data?.observation
    const target = (result as {
      data?: { target?: Record<string, unknown> }
    })?.data?.target
    const targetParts: string[] = []
    if (action === "launch" && typeof target?.app === "string") {
      targetParts.push(target.app)
    } else if (
      typeof target?.x === "number" &&
      typeof target?.y === "number"
    ) {
      targetParts.push(`目标 (${target.x}, ${target.y})`)
    } else if (typeof target?.element_id === "string") {
      targetParts.push(`目标 ${target.element_id}`)
    }
    if (
      (action === "type" || action === "set_value") &&
      typeof params.text === "string"
    ) {
      targetParts.push(`${Array.from(params.text).length} 字`)
    }
    if (observation) this.applyObservation({ data: observation })
    this.overlay.update({
      text: [labels[action] ?? "正在操作", ...targetParts].join(" · "),
      app: this.session?.app,
      title: this.session?.title,
      paused: this.session?.paused,
    })
  }

  private failure(error: unknown): {
    ok: false
    error: string
  } {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  private registerStopHotkey(): void {
    if (this.hotkeyRegistered) return
    this.hotkeyRegistered = globalShortcut.register(STOP_SHORTCUT, () => {
      void this.stop('hotkey')
    })
    if (!this.hotkeyRegistered) {
      console.warn(`[desktop-control] failed to register ${STOP_SHORTCUT}`)
    }
  }

  private unregisterStopHotkey(): void {
    if (!this.hotkeyRegistered) return
    globalShortcut.unregister(STOP_SHORTCUT)
    this.hotkeyRegistered = false
  }
}
