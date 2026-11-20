import { useEffect } from 'react'
import { getClientToken } from '@/services/api'
import {
  listScheduledTasks,
  runScheduledTaskNow,
} from '@/services/api/client-scheduled-tasks'

/** 多窗口 / 多次 tick 时避免重复触发同一个任务。 */
const runningTaskIds = new Set<number>()
const POLL_INTERVAL_MS = 20_000

/**
 * Laravel cron 的客户端兜底。
 *
 * 主程序常驻托盘且关闭了后台节流，所以即使服务器没有配置 schedule:run，
 * 客户端也会扫描到期任务并通过现有 run-now 接口执行；服务端仍用任务锁防重。
 */
export default function ScheduledTaskPump() {
  useEffect(() => {
    let disposed = false
    let polling = false

    const tick = async () => {
      if (disposed || polling || !getClientToken()) return
      polling = true
      try {
        const response = await listScheduledTasks()
        if (disposed || response.status !== 200) return
        const now = Date.now()
        const dueTasks = (response.data?.data ?? []).filter((task) => {
          if (task.status !== 'active' || !task.next_run_at) return false
          if (runningTaskIds.has(task.id)) return false
          const dueAt = Date.parse(task.next_run_at)
          return Number.isFinite(dueAt) && dueAt <= now
        })

        for (const task of dueTasks) {
          if (disposed) return
          runningTaskIds.add(task.id)
          try {
            const runResponse = await runScheduledTaskNow(task.id)
            if (runResponse.status !== 200) {
              console.warn(
                '[scheduled-task-pump] run skipped',
                task.id,
                runResponse.info,
              )
            }
            if (!disposed) {
              window.dispatchEvent(
                new CustomEvent('scheduled-tasks-changed', {
                  detail: { taskId: task.id },
                }),
              )
            }
          } catch (error) {
            console.warn(
              '[scheduled-task-pump] run failed',
              task.id,
              error,
            )
          } finally {
            runningTaskIds.delete(task.id)
          }
        }
      } catch (error) {
        // 网络异常时下个周期自动重试，不打断主界面。
        console.warn('[scheduled-task-pump] poll failed', error)
      } finally {
        polling = false
      }
    }

    void tick()
    const timer = window.setInterval(() => void tick(), POLL_INTERVAL_MS)
    const onFocus = () => void tick()
    window.addEventListener('focus', onFocus)
    return () => {
      disposed = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  return null
}
