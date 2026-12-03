import { globalShortcut, screen } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

import type {
  DesktopControlSessionInfo,
  DesktopControlStartOptions,
} from '../../../src/types/desktop-control'
import { HelperClient } from './helper-client'
import { DesktopControlOverlay } from './overlay'
import type { DesktopOverlayStatus } from './overlay'

interface DesktopSession {
  id: string
  startedAt: number
  expiresAt: number
  paused: boolean
  app?: string
  title?: string
  /** 本次操作的总目标，来自 computer_use 的 goal。 */
  goal?: string
  /** 已经展示过的步骤数，用于顶部状态条「第 N 步」。 */
  step: number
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

function truncateText(value: string, limit = 42): string {
  const chars = Array.from(value)
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : value
}

/**
 * 顶部状态条要显示的「这一步要做什么」。
 *
 * 优先用模型在工具参数里填的 intent；没填时按动作和参数生成一句中文，
 * 保证即使模型忽略了这个字段，用户也能看懂当前在做什么。
 */
function describeStep(params: Record<string, unknown>): string {
  const intent = typeof params.intent === 'string' ? params.intent.trim() : ''
  if (intent) return truncateText(intent, 90)

  const action = String(params.action ?? '')
    .trim()
    .toLowerCase()
  const text = typeof params.text === 'string' ? params.text.trim() : ''
  const element = String(params.element_id ?? '').trim()
  const app = String(params.app ?? '').trim()
  const keys = Array.isArray(params.keys)
    ? params.keys.map((key) => String(key)).filter(Boolean)
    : []
  const direction = String(params.direction ?? '').trim()
  const directionLabel: Record<string, string> = {
    up: '向上',
    down: '向下',
    left: '向左',
    right: '向右',
  }

  switch (action) {
    case 'click':
      return element ? `点击「${element}」` : '点击屏幕上的目标位置'
    case 'double_click':
      return element ? `双击「${element}」` : '双击屏幕上的目标位置'
    case 'right_click':
      return element ? `右键点击「${element}」` : '右键点击目标位置'
    case 'type':
      return text ? `输入「${truncateText(text)}」` : '输入文字'
    case 'set_value':
      return text ? `填写「${truncateText(text)}」` : '填写输入框'
    case 'key':
      return keys.length ? `按下 ${keys.join(' + ')}` : '按下按键'
    case 'scroll':
      return `${directionLabel[direction] ?? ''}滚动页面`.trim()
    case 'drag':
      return '拖拽元素到目标位置'
    case 'focus':
    case 'activate':
    case 'bring_to_front':
      return app ? `切换到「${app}」` : '切换到目标窗口'
    case 'launch':
      return app ? `打开应用「${app}」` : '打开应用'
    case 'open_path': {
      const filePath = String(params.path ?? '').trim()
      return filePath
        ? `打开文件「${truncateText(filePath.split(/[\\/]/).pop() ?? filePath)}」`
        : '打开文件'
    }
    default:
      return action ? `执行 ${action}` : '执行下一步操作'
  }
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
      const goal = options.note?.trim() || this.session.goal
      if (goal) this.session.goal = goal
      this.overlay.show({
        app: this.session.app,
        title: this.session.title,
        goal,
        stepNo: this.stepNoLabel(),
        step: this.session.paused
          ? '桌面控制已暂停'
          : goal
            ? `继续：${truncateText(goal, 60)}`
            : '继续操作电脑',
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

    const helper = new HelperClient(
      helperPath,
      (reason) => {
        if (this.session && !this.stopping) {
          this.overlay.update({ text: `helper 已退出：${reason}` })
          void this.stop('helper-exited')
        }
      },
      (method, params) => {
        // 用户自己点击屏幕时，helper 轮询上报，这里绽放烟花。
        // 模型自己的点击在 helper 端被抑制，由 pulseForAction 负责，不会重复。
        if (method !== 'click.event') return
        const x = Number(params.x)
        const y = Number(params.y)
        if (!Number.isFinite(x) || !Number.isFinite(y)) return
        const kind = params.button === 'right' ? 'right' : 'left'
        // helper 报的是物理像素，pulseClick 的 fromPhysical=true 会换算成 DIP。
        this.overlay.pulseClick(x, y, kind, true)
      },
    )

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
    const goal = options.note?.trim() || undefined
    this.helper = helper
    this.session = {
      id: Math.random().toString(36).slice(2),
      startedAt: now,
      expiresAt: now + durationMinutes * 60_000,
      paused: false,
      goal,
      step: 0,
    }

    this.overlay.show({
      goal,
      step: goal ? `准备开始：${truncateText(goal, 60)}` : '等待第一步操作',
      text: '等待第一步操作',
      paused: false,
    })
    this.registerStopHotkey()
    this.expiryTimer = setTimeout(() => {
      void this.stop('expired')
    }, durationMinutes * 60_000)

    // 用户要求保留系统原生光标，不再隐藏；合成猫爪光标也已停用。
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

  /**
   * 只读看一眼当前屏幕。
   *
   * 与 observe 不同，这里不会创建控制会话、不会显示红框或状态条，也不会
   * 更新 action observation。没有现成 helper 时临时启动一个，取完截图立刻
   * 退出；如果已有桌面控制会话，则复用 helper 但保持静默。
   */
  async peek(
    options: Record<string, unknown> = {},
  ): Promise<{
    ok: boolean
    error?: string
    data?: unknown
  }> {
    let temporaryHelper: HelperClient | null = null
    try {
      const helperPath = resolveHelperPath()
      if (!existsSync(helperPath)) {
        return {
          ok: false,
          error:
            `桌面 helper 不存在：${helperPath}。` +
            '请在 electron/main/desktop-control/helper 目录运行 build.ps1。',
        }
      }

      let helper = this.helper
      if (!helper?.isRunning()) {
        temporaryHelper = new HelperClient(helperPath)
        await temporaryHelper.start()
        await temporaryHelper.request('ping', {}, 5_000)
        helper = temporaryHelper
      } else {
        await helper.request('ping', {}, 5_000)
      }

      const includeScreenshot = options.include_screenshot !== false
      const observation = await helper.request(
        'observe',
        {
          include_screenshot: includeScreenshot,
          // 电脑感知只需要画面与前台窗口，不把可交互元素树交给模型。
          max_elements: 1,
          max_depth: 0,
        },
        15_000,
      )
      const data = (observation as HelperResult<Record<string, unknown>>)
        ?.data
      return {
        ok: true,
        data: {
          ...(data && typeof data === 'object' ? data : {}),
          read_only: true,
          peeked_at: new Date().toISOString(),
          reason:
            typeof options.reason === 'string'
              ? options.reason.trim().slice(0, 160)
              : '',
        },
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    } finally {
      if (temporaryHelper) {
        await temporaryHelper.dispose().catch(() => undefined)
      }
    }
  }

  async observe(
    options: Record<string, unknown> = {},
    quiet = false,
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      this.ensureSession()
      const startedAt = Date.now()
      /*
       * 每次观察都要走一遍 UIA 树，元素越多、层越深越慢，而模型点击时
       * 通常只需要屏幕上可见的那几十个控件。这里给一个更小的默认值，
       * 需要更多时由调用方显式传 max_elements / max_depth 覆盖。
       */
      const payload = {
        max_elements: 64,
        max_depth: 5,
        ...options,
      }
      const result = await this.requireHelper().request(
        'observe',
        payload,
        15_000,
      )
      this.applyObservation(result, quiet)
      console.log(`[desktop-perf] observe ${Date.now() - startedAt}ms`)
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
      const actionStartedAt = Date.now()
      if (this.session?.paused) {
        return { ok: false, error: 'PAUSED: 桌面控制已暂停，请先恢复' }
      }
      const action = String(options.action ?? '')
      const request = { ...options }
      // intent 只给顶部状态条用，helper 不需要也不认识这个字段。
      delete request.intent
      // 先把这一步要做什么显示出来，再真正动手。
      this.announceStep(options)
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
          'windows.focus',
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
      console.log(`[desktop-perf] act ${Date.now() - actionStartedAt}ms`)
      return { ok: true, data: (result as HelperResult).data }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.overlay.update({
        stepNo: this.stepNoLabel(),
        step: `这一步没成功：${truncateText(message, 70)}`,
        paused: this.session?.paused,
      })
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
      this.announceStep({ ...options, action: 'focus' })
      this.overlay.update({
        app: result?.data?.app,
        title: result?.data?.title,
        text: '已切换到目标窗口',
        paused: this.session?.paused,
      })
      const observation = await this.observe(
        {
          include_screenshot: options.include_screenshot !== false,
          max_elements: 120,
          max_depth: 6,
        },
        true,
      )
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

  /** quiet=true 时只更新前台窗口信息，不覆盖「这一步要做什么」。 */
  private applyObservation(result: unknown, quiet = false): void {
    const data = (result as { data?: Record<string, unknown> })?.data
    const foreground = data?.foreground as
      | { app?: string; title?: string }
      | undefined
    if (!this.session) return
    if (foreground?.app) this.session.app = foreground.app
    if (foreground?.title) this.session.title = foreground.title
    const patch: DesktopOverlayStatus = {
      app: foreground?.app,
      title: foreground?.title,
      paused: this.session.paused,
    }
    if (!quiet) {
      patch.step = '正在观察屏幕'
      patch.text = '正在观察屏幕'
      patch.goal = this.session.goal
      patch.stepNo = this.stepNoLabel()
    }
    this.overlay.update(patch)
  }

  private stepNoLabel(): string | undefined {
    return this.session && this.session.step > 0
      ? `第 ${this.session.step} 步`
      : undefined
  }

  private announceStep(params: Record<string, unknown>): void {
    if (!this.session) return
    this.session.step += 1
    this.overlay.update({
      app: this.session.app,
      title: this.session.title,
      goal: this.session.goal,
      stepNo: this.stepNoLabel(),
      step: describeStep(params),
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
    if (observation) this.applyObservation({ data: observation }, true)
    this.pulseForAction(action, target)
    this.overlay.update({
      goal: this.session?.goal,
      stepNo: this.stepNoLabel(),
      step: `已完成：${describeStep(params)}`,
      text: [labels[action] ?? '正在操作', ...targetParts].join(' · '),
      app: this.session?.app,
      title: this.session?.title,
      paused: this.session?.paused,
    })
  }

  /**
   * 鼠标动作要有可见反馈。
   *
   * 真实指针由 helper 用 SendInput 平滑移动，这里只补点击落点的光环：
   * - click / double_click / right_click：画在 helper 回报的落点
   * - drag：起点和终点各画一次
   * - type / set_value：键盘动作没有落点，画在系统当前光标位置
   *   （helper 会先把光标移到元素中心，所以位置就是正在输入的地方）
   *
   * helper 回报的是物理像素，覆盖层用的是 DIP，必须先换算，
   * 否则在 125%/150% 缩放下光环会画到屏幕外（表现为「点了没反应」）。
   */
  private pulseForAction(
    action: string,
    target?: Record<string, unknown>,
  ): void {
    const numberAt = (key: string): number | null =>
      typeof target?.[key] === "number" && Number.isFinite(target[key])
        ? (target[key] as number)
        : null

    if (action === "click" || action === "double_click" || action === "right_click") {
      const x = numberAt("x")
      const y = numberAt("y")
      if (x !== null && y !== null) {
        this.overlay.pulseClick(
          x,
          y,
          action === "double_click"
            ? "double"
            : action === "right_click"
              ? "right"
              : "left",
          true,
        )
        return
      }
      const point = screen.getCursorScreenPoint()
      this.overlay.pulseClick(point.x, point.y, "left")
      return
    }

    if (action === "drag") {
      const fromX = numberAt("from_x")
      const fromY = numberAt("from_y")
      const toX = numberAt("to_x")
      const toY = numberAt("to_y")
      if (fromX !== null && fromY !== null) {
        this.overlay.pulseClick(fromX, fromY, "left", true)
      }
      if (toX !== null && toY !== null) {
        this.overlay.pulseClick(toX, toY, "left", true)
      }
      return
    }

    if (action === "type" || action === "set_value" || action === "scroll") {
      const point = screen.getCursorScreenPoint()
      this.overlay.pulseClick(point.x, point.y, "left")
    }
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
