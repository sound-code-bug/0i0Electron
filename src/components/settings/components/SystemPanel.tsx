import { Bell, Check, Coffee, CornerDownLeft, Globe, Keyboard, Monitor, MonitorCog, Moon, Palette, Power, RefreshCw, Sun, Type, Wand2, X, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  THEME_ACCENT_OPTIONS,
  THEME_MODE_OPTIONS,
  useTheme,
  type AccentColorId,
} from '@/contexts/ThemeContext'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import SegmentedOptions from './SegmentedOptions'
import { FONT_SIZE_OPTIONS } from '../data'
import type {
  CloseBehavior,
  SendKey,
  SettingsPanelProps,
} from '../useSettings'
import {
  hasAppSettingsApi,
  readAppBehavior,
  readLoginItem,
  syncCloseBehavior,
  writeGlobalShortcut,
  writeKeepAwake,
  writeLaunchAtLogin,
  writeTrayState,
} from '@/services/system-settings'

/** 外观模式图标分段（图三）：明亮 / 黑暗 / 跟随系统 */
const THEME_ICONS = {
  light: <Sun className="size-3.5" aria-hidden="true" />,
  dark: <Moon className="size-3.5" aria-hidden="true" />,
  system: <Monitor className="size-3.5" aria-hidden="true" />,
} as const

const THEME_OPTIONS = THEME_MODE_OPTIONS.map(({ value, label }) => ({
  value,
  label: value === 'system' ? '跟随系统' : label,
  icon: THEME_ICONS[value],
}))

/** 关闭窗口行为三选 */
const CLOSE_BEHAVIOR_OPTIONS: { value: CloseBehavior; label: string }[] = [
  { value: 'ask', label: '每次询问' },
  { value: 'minimize', label: '最小化到托盘' },
  { value: 'quit', label: '直接退出' },
]

/** 发送键二选 */
const SEND_KEY_OPTIONS: { value: SendKey; label: string }[] = [
  { value: 'enter', label: 'Enter 发送' },
  { value: 'ctrl-enter', label: 'Ctrl+Enter 发送' },
]

/** 通用设置：外观 / 应用行为 / 快捷键 / 通知（声音在「语音」页，管理员模式在「电脑使用」页） */
export default function SystemPanel({ settings, update, notify }: SettingsPanelProps) {
  const { mode, theme, setMode, accent, setAccent } = useTheme()
  /** 开机自启是否受支持（开发态/非桌面端为 false，开关禁用并展示原因） */
  const [loginItem, setLoginItem] = useState<{
    supported: boolean
    reason?: string
  } | null>(null)
  /** 设置最新值（主进程状态回读时比对，避免 effect 依赖 settings 循环触发） */
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  /*
   * 开机自启以系统登录项为准：接口就绪时回读并校正本机偏好，
   * 同时拿到 supported/reason 决定开关是否禁用。
   * 托盘 / 关闭行为则以保存的偏好为准由 useSettings 推送主进程，
   * 这里不能回读主进程默认值覆盖用户保存的关闭状态。
   */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const login = await readLoginItem()
        if (!alive) return
        if (login) {
          setLoginItem({ supported: login.supported, reason: login.reason })
          if (login.openAtLogin !== settingsRef.current.launchAtLogin) {
            update({ launchAtLogin: login.openAtLogin })
          }
        }
        // 保持唤醒 / 全局快捷键以主进程真实状态校正开关
        //（快捷键被占用注册失败时，开关不能停在假开状态）。
        const behavior = await readAppBehavior().catch(() => null)
        if (!alive || !behavior) return
        const patch: Parameters<typeof update>[0] = {}
        if (behavior.keepAwake !== settingsRef.current.keepAwake) {
          patch.keepAwake = behavior.keepAwake
        }
        if (behavior.globalShortcut !== settingsRef.current.globalShortcut) {
          patch.globalShortcut = behavior.globalShortcut
        }
        if (Object.keys(patch).length > 0) update(patch)
      } catch {
        // 回读失败保留本机偏好
      }
    })()
    return () => {
      alive = false
    }
    // 只在挂载时回读一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * 机器相关开关的统一落点：先写本机偏好（不上云），再同步主进程；
   * 接口未就绪时如实提示只保存了偏好，接口报错时回滚开关。
   */
  const applyMachinePatch = async (
    patch: Parameters<typeof update>[0],
    sync: () => Promise<unknown>,
    label: string,
  ) => {
    const previous = settingsRef.current
    update(patch)
    try {
      const result = await sync()
      if (result === null) {
        notify(`${label}已保存在本机，桌面端接口就绪后生效`)
      }
    } catch {
      update({
        launchAtLogin: previous.launchAtLogin,
        showTrayIcon: previous.showTrayIcon,
        minimizeToTray: previous.minimizeToTray,
        closeBehavior: previous.closeBehavior,
        keepAwake: previous.keepAwake,
        globalShortcut: previous.globalShortcut,
      })
      notify(`${label}设置失败，已恢复原状态`, 'error')
    }
  }

  const handleCloseBehavior = (closeBehavior: CloseBehavior) => {
    // 关闭时收进托盘必须有托盘图标可点回来，否则窗口会「消失」找不回。
    const patch: Parameters<typeof update>[0] = { closeBehavior }
    if (closeBehavior === 'minimize' && !settings.showTrayIcon) {
      patch.showTrayIcon = true
      notify('已同时开启托盘图标，方便从托盘恢复窗口')
    }
    void applyMachinePatch(
      patch,
      async () => {
        const synced = await syncCloseBehavior(closeBehavior)
        if (patch.showTrayIcon) {
          await writeTrayState({ showTrayIcon: true })
        }
        return synced
      },
      '关闭窗口行为',
    )
  }

  const handleLaunchAtLogin = (launchAtLogin: boolean) => {
    void applyMachinePatch(
      { launchAtLogin },
      () => writeLaunchAtLogin(launchAtLogin),
      '开机运行',
    )
  }

  const handleKeepAwake = (keepAwake: boolean) => {
    void applyMachinePatch(
      { keepAwake },
      () => writeKeepAwake(keepAwake),
      '保持唤醒',
    )
  }

  const handleGlobalShortcut = (globalShortcut: boolean) => {
    void applyMachinePatch(
      { globalShortcut },
      () => writeGlobalShortcut(globalShortcut),
      '全局快捷键',
    )
  }

  /** 主题颜色：ThemeContext 立刻换 CSS 变量，设置项同步持久化/上云 */
  const handleAccent = (next: AccentColorId) => {
    setAccent(next)
    update({ accentColor: next })
  }

  const activeAccent =
    THEME_ACCENT_OPTIONS.find((option) => option.value === accent) ??
    THEME_ACCENT_OPTIONS[0]

  const handleShowTrayIcon = (showTrayIcon: boolean) => {
    const patch: Parameters<typeof update>[0] = { showTrayIcon }
    if (!showTrayIcon) {
      // 防呆：没有托盘图标时，「最小化到托盘 / 关闭最小化到托盘」都会让
      // 窗口无处可寻，一并关掉并如实告知。
      if (settings.minimizeToTray) patch.minimizeToTray = false
      if (settings.closeBehavior === 'minimize') patch.closeBehavior = 'ask'
      if (patch.minimizeToTray === false || patch.closeBehavior === 'ask') {
        notify('托盘图标关闭后无法从托盘恢复，已同时关闭最小化到托盘')
      }
    }
    void applyMachinePatch(
      patch,
      async () => {
        const tray = await writeTrayState({
          showTrayIcon,
          ...(patch.minimizeToTray === false
            ? { minimizeToTray: false }
            : {}),
        })
        if (patch.closeBehavior === 'ask') {
          await syncCloseBehavior('ask')
        }
        return tray
      },
      '托盘图标',
    )
  }

  const handleMinimizeToTray = (minimizeToTray: boolean) => {
    const patch: Parameters<typeof update>[0] = { minimizeToTray }
    if (minimizeToTray && !settings.showTrayIcon) {
      patch.showTrayIcon = true
      notify('已同时开启托盘图标，方便从托盘恢复窗口')
    }
    void applyMachinePatch(
      patch,
      () =>
        writeTrayState({
          minimizeToTray,
          ...(patch.showTrayIcon ? { showTrayIcon: true } : {}),
        }),
      '最小化到托盘',
    )
  }

  return (
    <SettingsPanel title="通用" desc="外观、应用行为、快捷键与通知，修改后立即生效">
      <>
        <SettingGroup title="外观">
          <SettingRow
            icon={
              mode === 'system' ? (
                <Monitor className="size-[18px]" />
              ) : theme === 'light' ? (
                <Sun className="size-[18px]" />
              ) : (
                <Moon className="size-[18px]" />
              )
            }
            label="模式"
            desc={
              mode === 'system'
                ? `跟随系统，当前为${theme === 'light' ? '明亮' : '黑暗'}`
                : theme === 'light'
                  ? '当前为明亮模式'
                  : '当前为黑暗模式'
            }
          >
            <SegmentedOptions
              value={mode}
              options={THEME_OPTIONS}
              onChange={(next) => setMode(next)}
            />
          </SettingRow>
          <SettingRow
            icon={<Palette className="size-[18px]" />}
            label="主题颜色"
            desc={`当前：${activeAccent.label} ${activeAccent.color}，菜单选中、开关与按钮一起跟随`}
          >
            <div
              className="flex items-center gap-2"
              role="radiogroup"
              aria-label="主题颜色"
            >
              {THEME_ACCENT_OPTIONS.map((option) => {
                const active = option.value === accent
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`${option.label} ${option.color}`}
                    title={`${option.label} ${option.color}`}
                    onClick={() => handleAccent(option.value)}
                    className={`settings-accent-dot ${active ? 'is-active' : ''}`}
                    style={{ backgroundColor: option.color }}
                  >
                    {active ? (
                      <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </SettingRow>
          <SettingRow icon={<Type className="size-[18px]" />} label="字体大小" desc="调整界面文字大小">
            <SegmentedOptions
              value={settings.fontSize}
              options={FONT_SIZE_OPTIONS}
              onChange={(fontSize) => update({ fontSize })}
            />
          </SettingRow>
          <SettingRow icon={<Wand2 className="size-[18px]" />} label="减弱动效" desc="关闭页面切换与弹窗动画">
            <Switch checked={settings.reduceMotion} onCheckedChange={(reduceMotion) => update({ reduceMotion })} />
          </SettingRow>
          <SettingRow
            icon={<Globe className="size-[18px]" />}
            label="语言"
            desc="当前版本界面为简体中文"
          >
            <span className="text-[13px] text-(--color-text-secondary)">简体中文</span>
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="应用行为">
          <SettingRow
            icon={<Power className="size-[18px]" />}
            label="开机运行"
            desc={
              loginItem && !loginItem.supported
                ? loginItem.reason || '当前环境不支持开机运行'
                : `登录系统后自动启动 0i0（本机设置，不同步云端${hasAppSettingsApi() ? '' : '；桌面端接口就绪后生效'}）`
            }
          >
            <Switch
              checked={settings.launchAtLogin}
              disabled={loginItem !== null && !loginItem.supported}
              onCheckedChange={handleLaunchAtLogin}
            />
          </SettingRow>
          <SettingRow
            icon={<Coffee className="size-[18px]" />}
            label="保持唤醒"
            desc="阻止系统息屏与休眠，长任务/通话时不中断（本机设置）"
          >
            <Switch
              checked={settings.keepAwake}
              onCheckedChange={handleKeepAwake}
            />
          </SettingRow>
          <SettingRow
            icon={<MonitorCog className="size-[18px]" />}
            label="显示托盘图标"
            desc="关闭后最小化到托盘会一并关闭，避免窗口无处可寻"
          >
            <Switch
              checked={settings.showTrayIcon}
              onCheckedChange={handleShowTrayIcon}
            />
          </SettingRow>
          <SettingRow
            icon={<MonitorCog className="size-[18px]" />}
            label="最小化到托盘"
            desc="点最小化时收进系统托盘，而不是任务栏"
          >
            <Switch
              checked={settings.minimizeToTray}
              onCheckedChange={handleMinimizeToTray}
            />
          </SettingRow>
          <SettingRow
            icon={<XCircle className="size-[18px]" />}
            label="关闭窗口行为"
            desc="点窗口关闭按钮时怎么做（本机设置，不同步云端）"
          >
            <SegmentedOptions
              value={settings.closeBehavior}
              options={CLOSE_BEHAVIOR_OPTIONS}
              onChange={handleCloseBehavior}
            />
          </SettingRow>
          <SettingRow
            icon={<RefreshCw className="size-[18px]" />}
            label="自动检查更新"
            desc="启动后及每小时自动检查；关闭后仍可在「帮助与反馈」手动检查"
          >
            <Switch
              checked={settings.autoCheckUpdate}
              onCheckedChange={(autoCheckUpdate) =>
                update({ autoCheckUpdate })
              }
            />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="快捷键">
          <SettingRow
            icon={<Keyboard className="size-[18px]" />}
            label="全局快捷键"
            desc="Ctrl+Shift+O 显示 / 隐藏主窗口，任意应用里都能按（本机设置）"
          >
            <Switch
              checked={settings.globalShortcut}
              onCheckedChange={handleGlobalShortcut}
            />
          </SettingRow>
          <SettingRow
            icon={<CornerDownLeft className="size-[18px]" />}
            label="发送键"
            desc={
              settings.sendKey === 'enter'
                ? 'Enter 发送，Shift+Enter 换行'
                : 'Ctrl+Enter 发送，Enter 换行'
            }
          >
            <SegmentedOptions
              value={settings.sendKey}
              options={SEND_KEY_OPTIONS}
              onChange={(sendKey) => update({ sendKey })}
            />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="通知">
          <SettingRow icon={<Bell className="size-[18px]" />} label="系统通知" desc="充值、积分变动等系统消息">
            <Switch checked={settings.notifications} onCheckedChange={(notifications) => update({ notifications })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-[18px]" />} label="剧情更新推送" desc="新剧情、角色发布提醒">
            <Switch checked={settings.storyPush} onCheckedChange={(storyPush) => update({ storyPush })} />
          </SettingRow>
          <SettingRow icon={<Bell className="size-[18px]" />} label="消息内容预览" desc="锁屏与通知栏显示消息内容">
            <Switch checked={settings.messagePreview} onCheckedChange={(messagePreview) => update({ messagePreview })} />
          </SettingRow>
        </SettingGroup>

      </>

    </SettingsPanel>
  )
}
