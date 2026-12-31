import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'

/** 用户选择的主题模式：明亮 / 黑暗 / 跟随系统 */
export type ThemeMode = 'light' | 'dark' | 'system'
/** 实际生效的外观 */
export type ResolvedTheme = 'light' | 'dark'

/** 三档选项，设置面板与菜单共用一份，避免文案和顺序漂移 */
export const THEME_MODE_OPTIONS: { value: ThemeMode; label: string; description: string }[] = [
  { value: 'light', label: '明亮', description: '始终使用浅色界面' },
  { value: 'dark', label: '黑暗', description: '始终使用深色界面' },
  { value: 'system', label: '跟随主题', description: '跟随系统的浅色 / 深色设置自动切换' },
]


/** 主题颜色预设 id（与设置项 accentColor 共用同一套取值，旧值 default/violet/rose/amber/cyan 保留） */
export type AccentColorId =
  | 'default'
  | 'blue'
  | 'violet'
  | 'rose'
  | 'orange'
  | 'red'
  | 'amber'
  | 'cyan'

/** 通用页「主题颜色」一排圆点：默认品牌绿 #24c67e，其余为可选主题色 */
export const THEME_ACCENT_OPTIONS: {
  value: AccentColorId
  label: string
  color: string
}[] = [
  { value: 'default', label: '品牌绿', color: '#24c67e' },
  { value: 'blue', label: '蓝色', color: '#2f7cf6' },
  { value: 'violet', label: '紫色', color: '#8b5cf6' },
  { value: 'rose', label: '粉色', color: '#ec4899' },
  { value: 'orange', label: '橙色', color: '#f97316' },
  { value: 'red', label: '红色', color: '#ef4444' },
  { value: 'amber', label: '黄色', color: '#eab308' },
  { value: 'cyan', label: '青色', color: '#06b6d4' },
]

export function isAccentColorId(value: unknown): value is AccentColorId {
  return THEME_ACCENT_OPTIONS.some((option) => option.value === value)
}

const ACCENT_STORAGE_KEY = 'theme-accent'
/** 设置导入 / 恢复默认 / 云端合并后，useSettings 用这个事件通知本模块换色 */
export const THEME_ACCENT_EVENT = '0i0:theme-accent'

type Rgb = [number, number, number]

function hexToRgb(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function rgbToHex([r, g, b]: Rgb): string {
  const part = (value: number) =>
    Math.round(Math.max(0, Math.min(255, value)))
      .toString(16)
      .padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

function mixRgb(from: Rgb, to: Rgb, ratio: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * ratio,
    from[1] + (to[1] - from[1]) * ratio,
    from[2] + (to[2] - from[2]) * ratio,
  ]
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const scaled = value / 255
    return scaled <= 0.03928
      ? scaled / 12.92
      : Math.pow((scaled + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const first = relativeLuminance(a)
  const second = relativeLuminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

/** 向黑混合到与白底对比度达标为止（浅色模式的强调文字 / 实心按钮底） */
function darkenUntil(base: Rgb, target: number): Rgb {
  let result = base
  for (let ratio = 0; ratio <= 0.85 && contrastRatio(result, WHITE) < target; ratio += 0.05) {
    result = mixRgb(base, BLACK, ratio)
  }
  return result
}

/** 向白混合到与深灰卡对比度达标为止（深色模式的强调文字） */
function lightenUntil(base: Rgb, background: Rgb, target: number): Rgb {
  let result = base
  for (let ratio = 0; ratio <= 0.9 && contrastRatio(result, background) < target; ratio += 0.05) {
    result = mixRgb(base, WHITE, ratio)
  }
  return result
}

/**
 * 把选定的主题色写进 CSS 变量（theme.css 只提供默认绿的静态值，
 * 这里以内联变量覆盖，菜单选中 / 开关 / 按钮 / 气泡等所有走变量的
 * 表面一起跟随）。派生色按明暗分别算：浅色压暗保文字对比度，
 * 深色提亮保深灰底可读，实心按钮底配字按亮度选白字或近黑字。
 */
export function applyAccentToDocument(
  accent: AccentColorId,
  theme: ResolvedTheme,
): void {
  if (typeof document === 'undefined') return
  const preset =
    THEME_ACCENT_OPTIONS.find((option) => option.value === accent) ??
    THEME_ACCENT_OPTIONS[0]
  const base = hexToRgb(preset.color)
  const root = document.documentElement
  const set = (name: string, value: string) =>
    root.style.setProperty(name, value)
  const rgba = (alpha: number) =>
    `rgba(${base[0]}, ${base[1]}, ${base[2]}, ${alpha})`

  set('--color-accent', preset.color)
  if (theme === 'light') {
    const text = darkenUntil(base, 5.5)
    const strong = darkenUntil(base, 4.8)
    set('--color-accent-text', rgbToHex(text))
    set('--color-accent-strong', rgbToHex(strong))
    set('--color-accent-hover', rgbToHex(mixRgb(strong, BLACK, 0.12)))
    set('--color-accent-fg', '#ffffff')
    set('--color-sidebar-active', rgbToHex(mixRgb(base, WHITE, 0.86)))
    set('--color-sidebar-active-text', rgbToHex(text))
    set('--color-sidebar-active-bg', rgba(0.16))
    set('--theme-text', rgbToHex(text))
    set('--dlg-bubble-user-bg', rgbToHex(strong))
    set('--dlg-bubble-user-fg', '#ffffff')
    set('--dlg-send-bg', rgbToHex(strong))
    set('--dlg-send-fg', '#ffffff')
    set(
      '--dlg-send-shadow',
      `0 1px 2px ${rgba(0.24)}, 0 8px 20px -10px ${rgba(0.5)}`,
    )
    set(
      '--dlg-bubble-user-shadow',
      `0 1px 2px ${rgba(0.2)}, 0 8px 20px -12px ${rgba(0.45)}`,
    )
  } else {
    const card = hexToRgb('#262626')
    const text = lightenUntil(base, card, 5.5)
    // 亮色（绿/黄/青/橙）保持鲜亮底 + 近黑字；偏暗色（蓝/紫/红/粉）
    // 压暗到白字达标，避免蓝底黑字发脏。
    const bright = relativeLuminance(base) >= 0.28
    const strong = bright ? base : darkenUntil(base, 4.5)
    const strongFg = bright ? '#07130b' : '#ffffff'
    set('--color-accent-text', rgbToHex(text))
    set('--color-accent-strong', rgbToHex(strong))
    set('--color-accent-hover', rgbToHex(mixRgb(base, WHITE, 0.22)))
    set('--color-accent-fg', strongFg)
    set('--color-sidebar-active', rgbToHex(mixRgb(base, hexToRgb('#171717'), 0.82)))
    set('--color-sidebar-active-text', rgbToHex(text))
    set('--color-sidebar-active-bg', rgba(0.13))
    set('--theme-text', rgbToHex(text))
    set('--dlg-bubble-user-bg', rgbToHex(mixRgb(base, BLACK, 0.38)))
    set('--dlg-bubble-user-fg', '#ffffff')
    set('--dlg-send-bg', preset.color)
    set('--dlg-send-fg', bright ? '#06170d' : '#ffffff')
    set(
      '--dlg-send-shadow',
      `0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 20px -10px ${rgba(0.35)}`,
    )
    set(
      '--dlg-bubble-user-shadow',
      `0 1px 2px rgba(0, 0, 0, 0.32), 0 8px 20px -14px ${rgba(0.4)}`,
    )
  }
  root.dataset.themeAccent = preset.value
}

/**
 * 设置层（导入 / 恢复默认 / 云端合并）同步主题色入口：
 * 写本机存储、立刻换色，并通知 ThemeProvider 更新状态（圆点选中态）。
 */
export function syncAccentFromSettings(accent: AccentColorId): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, accent)
  } catch {
    /* 忽略写入失败 */
  }
  applyAccentToDocument(
    accent,
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  )
  window.dispatchEvent(
    new CustomEvent<AccentColorId>(THEME_ACCENT_EVENT, { detail: accent }),
  )
}

function readInitialAccent(): AccentColorId {
  if (typeof window === 'undefined') return 'default'
  try {
    const hashQuery = window.location.hash.split('?')[1] ?? ''
    const requested = new URLSearchParams(hashQuery).get('themeAccent')
    if (isAccentColorId(requested)) return requested
    const stored = localStorage.getItem(ACCENT_STORAGE_KEY)
    if (isAccentColorId(stored)) return stored
    // 设置镜像里也有 accentColor（云端同步的那份），本机键缺失时以它为准。
    const mirror = localStorage.getItem('app-settings')
    if (mirror) {
      const parsed = JSON.parse(mirror) as { accentColor?: unknown }
      if (isAccentColorId(parsed.accentColor)) return parsed.accentColor
    }
  } catch {
    /* 存储不可用时退回品牌绿 */
  }
  return 'default'
}

const STORAGE_KEY = 'theme-mode'
/** 兼容旧版本只存了 light / dark 的键 */
const LEGACY_KEY = 'theme'

// 独立设置窗口与主窗口各有一份 ThemeProvider；设置窗口切主题时通过
// settings-window:changed 广播 { __themeMode }，其它窗口实时跟进。
// 模块级绑定一次，避免 StrictMode / 多实例重复订阅。
type ThemeSubscriber = (mode: ThemeMode) => void
const themeSubscribers = new Set<ThemeSubscriber>()
type AccentSubscriber = (accent: AccentColorId) => void
const accentSubscribers = new Set<AccentSubscriber>()
let themeIpcBound = false

function bindThemeWindowIpc(): void {
  if (themeIpcBound || typeof window === 'undefined' || !window.ipcRenderer) return
  themeIpcBound = true
  window.ipcRenderer.on('settings-window:changed', (_event: unknown, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return
    if ('__themeMode' in payload) {
      const next = (payload as { __themeMode?: unknown }).__themeMode
      if (next === 'light' || next === 'dark' || next === 'system') {
        for (const subscriber of themeSubscribers) subscriber(next)
      }
    }
    if ('__themeAccent' in payload) {
      const next = (payload as { __themeAccent?: unknown }).__themeAccent
      if (isAccentColorId(next)) {
        for (const subscriber of accentSubscribers) subscriber(next)
      }
    }
  })
}

function broadcastThemeMode(mode: ThemeMode): void {
  void window.settingsWindow?.broadcastChange({ __themeMode: mode }).catch(() => {})
}

function broadcastThemeAccent(accent: AccentColorId): void {
  void window.settingsWindow
    ?.broadcastChange({ __themeAccent: accent })
    .catch(() => {})
}

interface ThemeContextValue {
  /** 用户选择的模式（含跟随系统） */
  mode: ThemeMode
  /** 实际生效的外观，现有页面用它做亮暗判断 */
  theme: ResolvedTheme
  setMode: (mode: ThemeMode) => void
  /** 当前主题颜色预设（默认品牌绿） */
  accent: AccentColorId
  setAccent: (accent: AccentColorId) => void
  /** 明亮 / 黑暗之间切换；处于跟随系统时，切到当前外观的反面并固定下来 */
  toggleTheme: () => void
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function readInitialMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  try {
    // 独立设置窗口由主窗口打开时会在 hash 中带上当前模式。
    // 优先使用它，避免新窗口因自身 localStorage 尚未初始化而先显示成浅色。
    const hashQuery = window.location.hash.split('?')[1] ?? ''
    const requested = new URLSearchParams(hashQuery).get('themeMode')
    if (requested === 'light' || requested === 'dark' || requested === 'system') {
      return requested
    }
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy === 'light' || legacy === 'dark') return legacy
  } catch {
    /* 隐私模式下 localStorage 可能不可用，退回跟随系统 */
  }
  return 'system'
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  theme: 'light',
  setMode: () => {},
  accent: 'default',
  setAccent: () => {},
  toggleTheme: () => {},
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode)
  const [accent, setAccentState] = useState<AccentColorId>(readInitialAccent)
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark)

  // 接收其它窗口（独立设置窗口）的主题切换
  useEffect(() => {
    bindThemeWindowIpc()
    const subscriber: ThemeSubscriber = (next) => setModeState(next)
    themeSubscribers.add(subscriber)
    const accentSubscriber: AccentSubscriber = (next) => setAccentState(next)
    accentSubscribers.add(accentSubscriber)
    return () => {
      themeSubscribers.delete(subscriber)
      accentSubscribers.delete(accentSubscriber)
    }
  }, [])

  // 独立 BrowserWindow 共用同源 localStorage。storage 事件不依赖 preload，
  // 能保证设置窗口切换主题时主窗口同步更新，IPC 广播则作为第二通道。
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        if (
          event.newValue === 'light' ||
          event.newValue === 'dark' ||
          event.newValue === 'system'
        ) {
          setModeState(event.newValue)
        }
      }
      if (event.key === ACCENT_STORAGE_KEY && isAccentColorId(event.newValue)) {
        setAccentState(event.newValue)
      }
    }
    const onAccentEvent = (event: Event) => {
      const next = (event as CustomEvent<AccentColorId>).detail
      if (isAccentColorId(next)) setAccentState(next)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(THEME_ACCENT_EVENT, onAccentEvent)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(THEME_ACCENT_EVENT, onAccentEvent)
    }
  }, [])

  // 跟随系统时，系统外观变化要实时同步，而不是下次启动才生效
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const theme: ResolvedTheme =
    mode === 'system' ? (systemDark ? 'dark' : 'light') : mode

  // layout effect：首帧绘制前就落好明暗与主题色，避免先闪一帧默认绿/浅色
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    // 原生控件（滚动条、表单、select 弹层）也跟着走，避免暗色界面里冒出白块
    root.style.colorScheme = theme
    root.dataset.themeMode = mode
    applyAccentToDocument(accent, theme)
  }, [theme, mode, accent])

  useEffect(() => {
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, accent)
    } catch {
      /* 忽略写入失败 */
    }
  }, [accent])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, mode)
      // 旧键同步写入，兼容仍在读 'theme' 的旧逻辑
      localStorage.setItem(LEGACY_KEY, theme)
    } catch {
      /* 忽略写入失败 */
    }
  }, [mode, theme])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    broadcastThemeMode(next)
  }, [])

  const setAccent = useCallback((next: AccentColorId) => {
    setAccentState(next)
    broadcastThemeAccent(next)
  }, [])

  const toggleTheme = useCallback(() => {
    setModeState((prev) => {
      const current: ResolvedTheme =
        prev === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : prev
      const next: ThemeMode = current === 'light' ? 'dark' : 'light'
      broadcastThemeMode(next)
      return next
    })
  }, [])

  return (
    <ThemeContext.Provider value={{ mode, theme, setMode, accent, setAccent, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
