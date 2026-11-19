import { createContext, useCallback, useContext, useEffect, useState } from 'react'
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

const STORAGE_KEY = 'theme-mode'
/** 兼容旧版本只存了 light / dark 的键 */
const LEGACY_KEY = 'theme'

interface ThemeContextValue {
  /** 用户选择的模式（含跟随系统） */
  mode: ThemeMode
  /** 实际生效的外观，现有页面用它做亮暗判断 */
  theme: ResolvedTheme
  setMode: (mode: ThemeMode) => void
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
  toggleTheme: () => {},
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode)
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark)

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

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    // 原生控件（滚动条、表单、select 弹层）也跟着走，避免暗色界面里冒出白块
    root.style.colorScheme = theme
    root.dataset.themeMode = mode
  }, [theme, mode])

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
  }, [])

  const toggleTheme = useCallback(() => {
    setModeState((prev) => {
      const current: ResolvedTheme =
        prev === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : prev
      return current === 'light' ? 'dark' : 'light'
    })
  }, [])

  return (
    <ThemeContext.Provider value={{ mode, theme, setMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
