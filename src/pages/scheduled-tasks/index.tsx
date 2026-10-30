import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Brain,
  CalendarClock,
  Check,
  Clock3,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from 'lucide-react'

import { AppPageShell } from '@/layout'
import { message } from '@/components/ui/message'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/ui/use-confirm'
import { useSettings } from '@/components/settings/useSettings'
import {
  deleteScheduledTask,
  listScheduledTasks,
  resolveScheduledTask,
  runScheduledTaskNow,
  type ScheduledTask,
  type ScheduledTaskStatus,
} from '@/services/api/client-scheduled-tasks'

const STATUS_META: Record<
  ScheduledTaskStatus,
  { label: string; className: string }
> = {
  active: {
    label: '运行中',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500',
  },
  running: {
    label: '执行中',
    className: 'border-sky-500/30 bg-sky-500/10 text-sky-500',
  },
  awaiting_confirmation: {
    label: '等待确认',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-500',
  },
  paused: {
    label: '已关闭',
    className: 'border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)',
  },
  completed: {
    label: '已完成',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500',
  },
  cancelled: {
    label: '已取消',
    className: 'border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)',
  },
  failed: {
    label: '执行失败',
    className: 'border-red-500/30 bg-red-500/10 text-red-500',
  },
}

const WEEKDAY_NAMES = ['一', '二', '三', '四', '五', '六', '日']

function scheduleText(task: ScheduledTask): string {
  if (task.schedule_type === 'once') {
    return task.schedule.once_at
      ? `单次 · ${formatDateTime(task.schedule.once_at, task.timezone)}`
      : '单次任务'
  }
  if (task.schedule_type === 'daily') {
    return `每天 ${task.schedule.time || '--:--'}`
  }
  if (task.schedule_type === 'weekly') {
    const days = (task.schedule.weekdays ?? [])
      .map((day) => WEEKDAY_NAMES[day - 1])
      .filter(Boolean)
      .join('、')
    return `每周${days ? ` ${days}` : ''} ${task.schedule.time || '--:--'}`
  }
  const minutes = Number(task.schedule.interval_minutes) || 0
  if (minutes >= 1440 && minutes % 1440 === 0) {
    return `每 ${minutes / 1440} 天`
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `每 ${minutes / 60} 小时`
  }
  return `每 ${minutes || '-'} 分钟`
}

function formatDateTime(
  value: string | null | undefined,
  timezone?: string,
): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: timezone || 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date)
  } catch {
    return date.toLocaleString('zh-CN')
  }
}

export default function ScheduledTasksPage() {
  const { settings, update, syncError } = useSettings()
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const { confirm, dialog } = useConfirm()

  const loadTasks = useCallback(async () => {
    setError('')
    try {
      const response = await listScheduledTasks()
      if (response.status !== 200) {
        throw new Error(response.info || '读取定时任务失败')
      }
      setTasks(response.data?.data ?? [])
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '读取定时任务失败',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  useEffect(() => {
    const refresh = () => void loadTasks()
    window.addEventListener('scheduled-tasks-changed', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('scheduled-tasks-changed', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [loadTasks])

  const counts = useMemo(() => {
    return {
      active: tasks.filter((task) => task.status === 'active').length,
      waiting: tasks.filter(
        (task) => task.status === 'awaiting_confirmation',
      ).length,
      paused: tasks.filter((task) => task.status === 'paused').length,
    }
  }, [tasks])

  const changeStatus = async (
    task: ScheduledTask,
    action: 'confirm' | 'pause' | 'resume',
  ) => {
    setBusyId(task.id)
    try {
      const response = await resolveScheduledTask(task.id, action)
      if (response.status !== 200) {
        throw new Error(response.info || '操作失败')
      }
      message.success(
        action === 'pause'
          ? '任务已关闭'
          : action === 'resume'
            ? '任务已重新开启'
            : '任务已确认',
      )
      await loadTasks()
    } catch (reason) {
      message.error(
        reason instanceof Error ? reason.message : '操作失败',
      )
    } finally {
      setBusyId(null)
    }
  }

  const removeTask = async (task: ScheduledTask) => {
    const approved = await confirm({
      title: '删除定时任务',
      description: `确定永久删除“${task.title}”吗？历史执行结果仍会保留在会话中。`,
      status: 'error',
      confirmText: '删除',
    })
    if (!approved) return

    setBusyId(task.id)
    try {
      const response = await deleteScheduledTask(task.id)
      if (response.status !== 200) {
        throw new Error(response.info || '删除失败')
      }
      message.success('任务已删除')
      await loadTasks()
    } catch (reason) {
      message.error(
        reason instanceof Error ? reason.message : '删除失败',
      )
    } finally {
      setBusyId(null)
    }
  }

  const runNow = async (task: ScheduledTask) => {
    setBusyId(task.id)
    try {
      const response = await runScheduledTaskNow(task.id)
      if (response.status !== 200) {
        throw new Error(response.info || '立即执行失败')
      }
      message.success('任务已执行')
      await loadTasks()
    } catch (reason) {
      message.error(
        reason instanceof Error ? reason.message : '立即执行失败',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AppPageShell
      title="定时任务"
      description="管理 Agent 的定时研究与主动提醒"
      icon={CalendarClock}
    >
      <div className="workspace-canvas">
        <section className="mb-4 flex items-center justify-between gap-4 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-(--color-surface-muted) text-(--color-text-secondary)">
              <Brain className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-(--color-text-primary)">
                后台学习
              </h2>
              <p className="mt-0.5 text-[10.5px] leading-4 text-(--color-text-secondary)">
                {settings.backgroundLearningEnabled
                  ? '定时学习会按计划自动运行'
                  : '任务仍保留，但不会自动调用模型；立即执行仍会消耗 Token'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10.5px] text-(--color-text-secondary)">
              {settings.backgroundLearningEnabled ? '已开启' : '已关闭'}
            </span>
            <Switch
              aria-label="后台学习"
              checked={settings.backgroundLearningEnabled}
              onCheckedChange={(backgroundLearningEnabled) =>
                update({ backgroundLearningEnabled })
              }
            />
          </div>
        </section>

        {syncError ? (
          <p className="mb-3 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[10.5px] text-amber-600">
            {syncError}
          </p>
        ) : null}

        <div className="mb-4 grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-4 py-3">
            <div className="text-[10px] text-(--color-text-secondary)">
              运行中
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-(--color-text-primary)">
              {counts.active}
            </div>
          </div>
          <div className="rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-4 py-3">
            <div className="text-[10px] text-(--color-text-secondary)">
              等待确认
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-amber-500">
              {counts.waiting}
            </div>
          </div>
          <div className="rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-4 py-3">
            <div className="text-[10px] text-(--color-text-secondary)">
              已关闭
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-(--color-text-secondary)">
              {counts.paused}
            </div>
          </div>
        </div>

        <section className="overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary)">
          <header className="flex items-center justify-between border-b border-(--color-border) px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-(--color-text-primary)">
                全部任务
              </h2>
              <p className="mt-0.5 text-[10.5px] text-(--color-text-secondary)">
                关闭任务只暂停执行，删除会永久移除任务配置
              </p>
            </div>
            <button
              type="button"
              title="刷新任务列表"
              onClick={() => void loadTasks()}
              disabled={loading}
              className="grid size-8 cursor-pointer place-items-center rounded-md border border-(--color-border) text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:cursor-wait disabled:opacity-50"
            >
              <RefreshCw className={loading ? 'size-3.5 animate-spin' : 'size-3.5'} />
            </button>
          </header>

          {loading && tasks.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-4 py-14 text-xs text-(--color-text-secondary)">
              <LoaderCircle className="size-4 animate-spin" />
              正在读取定时任务…
            </div>
          ) : error ? (
            <div className="flex flex-col items-center px-4 py-12 text-center">
              <TriangleAlert className="size-5 text-amber-500" />
              <p className="mt-2 text-xs text-red-500">{error}</p>
              <button
                type="button"
                onClick={() => void loadTasks()}
                className="mt-3 rounded-md border border-(--color-border) px-3 py-1.5 text-[11px] text-(--color-text-secondary)"
              >
                重试
              </button>
            </div>
          ) : tasks.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <CalendarClock className="mx-auto size-6 text-(--color-text-secondary)" />
              <p className="mt-2 text-sm font-medium text-(--color-text-primary)">
                还没有定时任务
              </p>
              <p className="mt-1 text-[11px] text-(--color-text-secondary)">
                在对话中告诉 Agent 你希望定时做什么
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-2">
              {tasks.map((task) => {
                const status = STATUS_META[task.status]
                const busy = busyId === task.id
                return (
                  <article
                    key={task.id}
                    className="flex min-w-0 flex-col rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-(--color-text-primary)">
                          {task.title}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-(--color-text-secondary)">
                          <span className="inline-flex items-center gap-1">
                            <Clock3 className="size-3" />
                            {scheduleText(task)}
                          </span>
                          <span>已执行 {task.run_count} 次</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${status.className}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    <p className="mt-3 line-clamp-3 whitespace-pre-wrap break-words text-[11px] leading-5 text-(--color-text-secondary)">
                      {task.instruction}
                    </p>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
                      <div className="rounded-md bg-(--color-surface-muted) px-2.5 py-2">
                        <div className="text-(--color-text-secondary)">下次运行</div>
                        <div className="mt-0.5 truncate text-(--color-text-primary)">
                          {formatDateTime(task.next_run_at, task.timezone)}
                        </div>
                      </div>
                      <div className="rounded-md bg-(--color-surface-muted) px-2.5 py-2">
                        <div className="text-(--color-text-secondary)">上次运行</div>
                        <div className="mt-0.5 truncate text-(--color-text-primary)">
                          {formatDateTime(task.last_run_at, task.timezone)}
                        </div>
                      </div>
                    </div>

                    {task.last_error ? (
                      <p className="mt-3 rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-2 text-[10.5px] leading-4 text-red-500">
                        {task.last_error}
                      </p>
                    ) : null}

                    {task.last_result ? (
                      <details className="mt-3 rounded-md border border-(--color-border) px-2.5 py-2">
                        <summary className="cursor-pointer text-[10.5px] font-medium text-(--color-text-secondary)">
                          最近结果
                        </summary>
                        <div className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-(--color-text-secondary)">
                          {task.last_result}
                        </div>
                      </details>
                    ) : null}

                    <footer className="mt-auto flex items-center justify-end gap-2 pt-4">
                      {task.status === 'awaiting_confirmation' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void changeStatus(task, 'confirm')}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-(--color-accent) px-3 text-[10.5px] font-medium text-white disabled:cursor-wait disabled:opacity-50"
                        >
                          {busy ? (
                            <LoaderCircle className="size-3.5 animate-spin" />
                          ) : (
                            <Check className="size-3.5" />
                          )}
                          确认
                        </button>
                      ) : task.status === 'paused' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void changeStatus(task, 'resume')}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-(--color-border) px-3 text-[10.5px] text-(--color-text-primary) disabled:cursor-wait disabled:opacity-50"
                        >
                          <Play className="size-3.5" />
                          开启
                        </button>
                      ) : task.status === 'active' ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runNow(task)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-(--color-accent) px-3 text-[10.5px] font-medium text-white disabled:cursor-wait disabled:opacity-50"
                          >
                            {busy ? (
                              <LoaderCircle className="size-3.5 animate-spin" />
                            ) : (
                              <Play className="size-3.5" />
                            )}
                            立即执行
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeStatus(task, 'pause')}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-(--color-border) px-3 text-[10.5px] text-(--color-text-primary) disabled:cursor-wait disabled:opacity-50"
                          >
                            <Pause className="size-3.5" />
                            关闭
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        title="删除任务"
                        disabled={busy || task.status === 'running'}
                        onClick={() => void removeTask(task)}
                        className="grid size-8 cursor-pointer place-items-center rounded-md border border-red-500/20 text-red-500 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </footer>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
      {dialog}
    </AppPageShell>
  )
}
