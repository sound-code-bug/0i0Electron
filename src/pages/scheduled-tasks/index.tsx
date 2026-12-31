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
import { cn } from '@/lib/utils'
import { RequireLogin } from '@/components/AuthGuard'
import { LoginRequiredState } from '@/components/ui/empty-state'

type TaskFilter = 'all' | 'active' | 'waiting' | 'paused' | 'failed'

const STATUS_META: Record<
  ScheduledTaskStatus,
  { label: string; className: string; dotClassName: string }
> = {
  active: {
    label: '运行中',
    className: 'bg-emerald-500/10 text-emerald-500',
    dotClassName: 'bg-emerald-500',
  },
  running: {
    label: '执行中',
    className: 'bg-sky-500/10 text-sky-500',
    dotClassName: 'animate-pulse bg-sky-500',
  },
  awaiting_confirmation: {
    label: '等待确认',
    className: 'bg-amber-500/10 text-amber-500',
    dotClassName: 'bg-amber-500',
  },
  paused: {
    label: '已关闭',
    className: 'bg-(--color-surface-muted) text-(--color-text-secondary)',
    dotClassName: 'bg-(--color-text-muted)',
  },
  completed: {
    label: '已完成',
    className: 'bg-emerald-500/10 text-emerald-500',
    dotClassName: 'bg-emerald-500',
  },
  cancelled: {
    label: '已取消',
    className: 'bg-(--color-surface-muted) text-(--color-text-secondary)',
    dotClassName: 'bg-(--color-text-muted)',
  },
  failed: {
    label: '执行失败',
    className: 'bg-red-500/10 text-red-500',
    dotClassName: 'bg-red-500',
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

function isFinishedTask(task: ScheduledTask): boolean {
  return task.status === 'completed' || task.status === 'cancelled'
}

function ScheduledTasksPageContent() {
  const { settings, update, syncError } = useSettings()
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [filter, setFilter] = useState<TaskFilter>('all')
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
      setError(reason instanceof Error ? reason.message : '读取定时任务失败')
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

  // 已执行的单次任务、已取消任务不再占用列表和统计位置。
  const retainedTasks = useMemo(
    () => tasks.filter((task) => !isFinishedTask(task)),
    [tasks],
  )

  const counts = useMemo(
    () => ({
      all: retainedTasks.length,
      active: retainedTasks.filter(
        (task) => task.status === 'active' || task.status === 'running',
      ).length,
      waiting: retainedTasks.filter(
        (task) => task.status === 'awaiting_confirmation',
      ).length,
      paused: retainedTasks.filter((task) => task.status === 'paused').length,
      failed: retainedTasks.filter((task) => task.status === 'failed').length,
    }),
    [retainedTasks],
  )

  const visibleTasks = useMemo(() => {
    if (filter === 'all') return retainedTasks
    if (filter === 'active') {
      return retainedTasks.filter(
        (task) => task.status === 'active' || task.status === 'running',
      )
    }
    return retainedTasks.filter((task) => task.status === filter)
  }, [filter, retainedTasks])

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
      message.error(reason instanceof Error ? reason.message : '操作失败')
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
      message.error(reason instanceof Error ? reason.message : '删除失败')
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

  const filters: { key: TaskFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'active', label: '运行中', count: counts.active },
    { key: 'waiting', label: '等待确认', count: counts.waiting },
    { key: 'paused', label: '已关闭', count: counts.paused },
    ...(counts.failed > 0
      ? [{ key: 'failed' as const, label: '异常', count: counts.failed }]
      : []),
  ]

  return (
    <AppPageShell
      title="定时任务"
      description="管理 Agent 的定时研究与主动提醒"
      icon={CalendarClock}
    >
      <div className="workspace-canvas">
        <section className="mb-4 rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-5">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--color-accent)/10 text-(--color-accent-text)">
                <Brain className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold text-(--color-text-primary)">
                  后台学习
                </h2>
                <p className="mt-1 text-[11.5px] leading-5 text-(--color-text-secondary)">
                  {settings.backgroundLearningEnabled
                    ? '任务会按计划自动运行，完成后从待办列表中移除'
                    : '自动学习已暂停；你明确安排的主动消息仍会按时发送'}
                </p>
              </div>
            </div>
            <label className="flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl bg-(--color-surface-muted) px-3 py-2">
              <span className="text-[11.5px] text-(--color-text-secondary)">
                {settings.backgroundLearningEnabled ? '已开启' : '已关闭'}
              </span>
              <Switch
                aria-label="后台学习"
                checked={settings.backgroundLearningEnabled}
                onCheckedChange={(backgroundLearningEnabled) =>
                  update({ backgroundLearningEnabled })
                }
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-(--color-border) pt-4">
            {filters.slice(1).map((item) => (
              <span
                key={item.key}
                className="inline-flex items-center gap-2 rounded-full bg-(--color-surface-muted) px-3 py-1.5 text-[11px] text-(--color-text-secondary)"
              >
                {item.label}
                <strong className="text-[12px] font-semibold tabular-nums text-(--color-text-primary)">
                  {item.count}
                </strong>
              </span>
            ))}
            <span className="ml-auto text-[10.5px] text-(--color-text-muted)">
              已完成任务自动隐藏
            </span>
          </div>
        </section>

        {syncError ? (
          <p className="mb-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-600">
            {syncError}
          </p>
        ) : null}

        <section className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-(--color-border) px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {filters.map((item) => {
                const active = filter === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] transition-colors',
                      active
                        ? 'bg-(--color-sidebar-active-bg) font-medium text-(--color-accent-text)'
                        : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)',
                    )}
                  >
                    {item.label}
                    <span className="text-[10.5px] tabular-nums opacity-65">
                      {item.count}
                    </span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              title="刷新任务列表"
              onClick={() => void loadTasks()}
              disabled={loading}
              className="grid size-8 cursor-pointer place-items-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) disabled:cursor-wait disabled:opacity-50"
            >
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            </button>
          </header>

          {loading && retainedTasks.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-4 py-16 text-xs text-(--color-text-secondary)">
              <LoaderCircle className="size-4 animate-spin" />
              正在读取定时任务…
            </div>
          ) : error ? (
            <div className="flex flex-col items-center px-4 py-14 text-center">
              <TriangleAlert className="size-5 text-amber-500" />
              <p className="mt-2 text-xs text-red-500">{error}</p>
              <button
                type="button"
                onClick={() => void loadTasks()}
                className="mt-3 cursor-pointer rounded-lg border border-(--color-border) px-3 py-1.5 text-[11px] text-(--color-text-secondary) hover:text-(--color-text-primary)"
              >
                重试
              </button>
            </div>
          ) : retainedTasks.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-16 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-(--color-surface-muted) text-(--color-text-secondary)">
                <CalendarClock className="size-5" />
              </span>
              <p className="mt-3 text-[13px] font-medium text-(--color-text-primary)">
                当前没有待处理任务
              </p>
              <p className="mt-1 max-w-[320px] text-[11px] leading-5 text-(--color-text-secondary)">
                在对话里告诉 Agent「每天早上 9 点帮我整理科技新闻」，它会创建并执行任务。
              </p>
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="px-4 py-14 text-center text-[11.5px] text-(--color-text-secondary)">
              当前筛选下没有任务
            </div>
          ) : (
            <div className="divide-y divide-(--color-border)">
              {visibleTasks.map((task) => {
                const status = STATUS_META[task.status]
                const busy = busyId === task.id
                return (
                  <article
                    key={task.id}
                    className="grid gap-4 px-5 py-4 transition-colors hover:bg-(--color-sidebar-hover)/25 xl:grid-cols-[minmax(0,1fr)_250px] xl:items-start"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            status.dotClassName,
                          )}
                        />
                        <h3 className="min-w-0 truncate text-[14px] font-medium text-(--color-text-primary)">
                          {task.title}
                        </h3>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-medium',
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-(--color-text-secondary)">
                        <span className="inline-flex items-center gap-1 rounded-md bg-(--color-surface-muted) px-2 py-1">
                          <Clock3 className="size-3" />
                          {scheduleText(task)}
                        </span>
                        <span className="rounded-md bg-(--color-surface-muted) px-2 py-1">
                          已执行 {task.run_count} 次
                        </span>
                      </div>

                      <p className="mt-3 line-clamp-2 whitespace-pre-wrap break-words text-[11.5px] leading-5 text-(--color-text-secondary)">
                        {task.instruction}
                      </p>

                      {task.last_error ? (
                        <p className="mt-2 line-clamp-2 rounded-lg bg-red-500/7 px-2.5 py-1.5 text-[10.5px] leading-4 text-red-500">
                          {task.last_error}
                        </p>
                      ) : null}

                      {task.last_result ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[10.5px] font-medium text-(--color-accent-text)">
                            查看最近结果
                          </summary>
                          <div className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-(--color-surface-muted) px-3 py-2 text-[11px] leading-5 text-(--color-text-secondary)">
                            {task.last_result}
                          </div>
                        </details>
                      ) : null}
                    </div>

                    <div className="flex min-w-0 flex-col gap-3 xl:items-end">
                      <div className="grid w-full grid-cols-2 gap-2 xl:max-w-[250px]">
                        <div className="rounded-xl bg-(--color-surface-muted) px-3 py-2">
                          <div className="text-[9.5px] text-(--color-text-muted)">
                            下次执行
                          </div>
                          <div className="mt-0.5 truncate text-[11px] font-medium tabular-nums text-(--color-text-primary)">
                            {formatDateTime(task.next_run_at, task.timezone)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-(--color-surface-muted) px-3 py-2">
                          <div className="text-[9.5px] text-(--color-text-muted)">
                            上次执行
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
                            {formatDateTime(task.last_run_at, task.timezone)}
                          </div>
                        </div>
                      </div>

                      <div className="flex w-full flex-wrap items-center justify-end gap-2 xl:max-w-[250px]">
                        {task.status === 'awaiting_confirmation' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeStatus(task, 'confirm')}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-3 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-50"
                          >
                            {busy ? (
                              <LoaderCircle className="size-3.5 animate-spin" />
                            ) : (
                              <Check className="size-3.5" />
                            )}
                            确认执行
                          </button>
                        ) : task.status === 'paused' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeStatus(task, 'resume')}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) px-3 text-[11px] text-(--color-text-primary) transition-colors hover:bg-(--color-surface-muted) disabled:cursor-wait disabled:opacity-50"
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
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-3 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-50"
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
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) px-3 text-[11px] text-(--color-text-primary) transition-colors hover:bg-(--color-surface-muted) disabled:cursor-wait disabled:opacity-50"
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
                          className="grid size-8 cursor-pointer place-items-center rounded-lg text-(--color-text-muted) transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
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

/**
 * 页面层登录守卫：未登录保留 AppPageShell 标题框架（定时任务），
 * 内容区统一未登录卡片；任务组件不挂载，不请求任务列表，
 * 不显示 0 计数筛选。登录后原样渲染。
 */
export default function ScheduledTasksPage() {
  return (
    <RequireLogin
      fallback={
    <AppPageShell
      header
      title="定时任务"
      description="管理 Agent 的定时研究与主动提醒"
      icon={CalendarClock}
    >
      <div className="workspace-canvas">
        <LoginRequiredState />
      </div>
    </AppPageShell>
      }
    >
      <ScheduledTasksPageContent />
    </RequireLogin>
  )
}
