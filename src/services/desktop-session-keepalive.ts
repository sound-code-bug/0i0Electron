import type { DesktopControlApi } from '@/types/desktop-control'

/**
 * 桌面控制会话的空闲回收（computer_use 的自动收尾）。
 *
 * `computer_use` 和 `desktop_control_start` 打开的是一个有授权时长的会话：
 * 之后模型一步一个动作（desktop_act）往前推，正常情况下最后一次动作由
 * `desktop_control_stop` 显式关闭。但真实情况经常是任务在做完最后一步后
 * 直接给出答复，没人调用 stop，于是「0i0 正在操作电脑」的 overlay、
 * helper 进程和真实的光标控制权会一直挂到授权时间耗尽。
 *
 * 这里记录「最后一次真正用到桌面能力」的时间：
 * - 每次桌面工具执行成功都续期；
 * - 空闲超过 IDLE_STOP_MS 就主动 stop，避免会话泄漏；
 * - 用户显式 stop / 会话已失效时，看门狗直接退出。
 */
const IDLE_STOP_MS = 120_000
const TICK_MS = 15_000

let lastActivityAt = 0
let tickTimer: ReturnType<typeof setInterval> | null = null
let stopping = false

function getApi(): DesktopControlApi | undefined {
  return typeof window !== 'undefined' ? window.desktopControl : undefined
}

function clearTimer(): void {
  if (tickTimer !== null) {
    clearInterval(tickTimer)
    tickTimer = null
  }
}

/** 有桌面工具真正执行过：续期，并确保看门狗在跑。 */
export function touchDesktopSession(): void {
  lastActivityAt = Date.now()
  if (tickTimer !== null) return
  tickTimer = setInterval(() => {
    void stopIfIdle()
  }, TICK_MS)
}

/** 会话已被显式 stop 或确认不活跃：停掉看门狗。 */
export function clearDesktopSessionWatchdog(): void {
  lastActivityAt = 0
  clearTimer()
}

/**
 * 任务结束后没人 stop 的兜底。
 *
 * 先确认会话仍然 active 再停，避免把用户自己开的新会话停掉；stop 失败
 * 也不重试——授权到期后主进程会自行清理。
 */
async function stopIfIdle(): Promise<void> {
  const api = getApi()
  if (!api) {
    clearTimer()
    return
  }
  if (stopping || !lastActivityAt) return
  if (Date.now() - lastActivityAt < IDLE_STOP_MS) return

  stopping = true
  try {
    const status = await api.status()
    if (!status?.data?.active) {
      clearDesktopSessionWatchdog()
      return
    }
    await api.stop()
    clearDesktopSessionWatchdog()
  } catch {
    // 主进程可能已经因为授权到期把会话收掉了；下一 tick 会重新判定。
  } finally {
    stopping = false
  }
}
