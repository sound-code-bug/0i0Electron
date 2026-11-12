import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Clock,
  Loader2,
  Monitor,
  RefreshCw,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import {
  getComputerTask,
  getComputerTasks,
  updateComputerTask,
  type ComputerAction,
  type ComputerTask,
  type ComputerTaskStatus,
} from '@/services/api/computer-use'
import {
  cancelComputerTask,
  pauseComputerTask,
  resumeComputerTask,
} from '@/services/computer-use-control'

const STATUS_LABEL: Record<ComputerTaskStatus, string> = {
  running: '执行中',
  paused: '已暂停',
  done: '已完成',
  failed: '失败',
  cancelled: '已取消',
}

const STATUS_STYLE: Record<ComputerTaskStatus, string> = {
  running: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  paused: 'bg-slate-500/12 text-slate-500',
  done: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  failed: 'bg-red-500/12 text-red-500',
  cancelled: 'bg-slate-500/12 text-slate-500',
}

function formatTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 16)
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ComputerUsePage() {
  const navigate = useNavigate()
  const [tasks, setTasks] = useState<ComputerTask[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<ComputerTask | null>(null)
  const [actions, setActions] = useState<ComputerAction[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [controlBusy, setControlBusy] = useState(false)
  const [testResults, setTestResults] = useState<
    Array<{ name: string; ok: boolean; detail: string }>
  >([])
  const [testing, setTesting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await getComputerTasks()
      setTasks(response.data?.data ?? [])
    } catch {
      setTasks([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openTask = async (task: ComputerTask) => {
    setSelected(task)
    setActions([])
    setDetailLoading(true)
    try {
      const response = await getComputerTask(task.id)
      if (response.status === 200 && response.data) {
        setSelected(response.data)
        setActions(response.data.actions ?? [])
      }
    } catch {
      // 详情失败保留列表信息
    } finally {
      setDetailLoading(false)
    }
  }

  const runSelfTest = async () => {
    const desktop = typeof window !== 'undefined' ? window.desktopTools : undefined
    if (!desktop || testing) return
    setTesting(true)
    const results: Array<{ name: string; ok: boolean; detail: string }> = []
    const run = async (name: string, args: Record<string, unknown>, check: (data: any) => string) => {
      try {
        const result = (await desktop.tool('desktop_control', args)) as {
          ok?: boolean
          error?: string
          data?: Record<string, unknown>
        }
        if (result?.ok === false) {
          results.push({ name, ok: false, detail: String(result.error ?? '失败') })
          return
        }
        results.push({ name, ok: true, detail: check(result?.data ?? {}) })
      } catch (error) {
        results.push({
          name,
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        })
      }
    }

    const original = (await desktop
      .tool('desktop_control', { action: 'clipboard_read' })
      .catch(() => null)) as { data?: { text?: string } } | null

    await run('屏幕截图', { action: 'screenshot' }, (data) =>
      data?.image ? '已获取截图' : '没有返回图片',
    )
    await run('Windows OCR', { action: 'ocr' }, (data) =>
      typeof data?.text === 'string'
        ? data.text.trim()
          ? `识别到 ${String(data.text).trim().length} 个字符`
          : '可运行，但当前屏幕没有识别到文字'
        : '没有返回文本',
    )
    await run('窗口枚举', { action: 'list_windows' }, (data) =>
      Array.isArray(data?.windows) ? `找到 ${data.windows.length} 个窗口` : '没有窗口列表',
    )
    await run('剪贴板', { action: 'clipboard_write', text: '0i0-selftest' }, () => '写入成功')
    await run('剪贴板读取', { action: 'clipboard_read' }, (data) =>
      data?.text === '0i0-selftest' ? '读回一致' : '读回内容不一致',
    )
    // 尽量恢复原剪贴板内容
    if (typeof original?.data?.text === 'string') {
      void desktop
        .tool('desktop_control', {
          action: 'clipboard_write',
          text: original.data.text,
        })
        .catch(() => undefined)
    }

    setTestResults(results)
    setTesting(false)
  }

  const controlTask = async (action: 'pause' | 'resume' | 'cancel') => {
    if (!selected || controlBusy) return
    setControlBusy(true)
    try {
      if (action === 'pause') {
        pauseComputerTask(selected.id)
        await updateComputerTask(selected.id, { status: 'paused' })
        setSelected({ ...selected, status: 'paused' })
      } else if (action === 'resume') {
        resumeComputerTask(selected.id)
        await updateComputerTask(selected.id, { status: 'running' })
        setSelected({ ...selected, status: 'running' })
      } else {
        cancelComputerTask(selected.id)
        await updateComputerTask(selected.id, { status: 'cancelled' })
        setSelected({ ...selected, status: 'cancelled' })
      }
      void load()
    } finally {
      setControlBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-(--color-bg-primary) text-(--color-text-primary)">
      <header className="flex shrink-0 items-start gap-3 border-b border-(--color-border) px-5 py-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          title="返回"
          className="mt-0.5 flex size-8 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold">电脑操作</h1>
            <span className="rounded-full bg-(--color-accent)/12 px-2 py-0.5 text-[10px] text-(--color-accent)">
              Computer Use
            </span>
          </div>
          <p className="mt-1 text-[12px] text-(--color-text-secondary)">
            0i0 在这台电脑上执行过的任务、步骤和结果。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runSelfTest()}
          disabled={testing}
          className="flex items-center gap-1.5 rounded-lg border border-(--color-border) px-2.5 py-1.5 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:opacity-50"
        >
          {testing ? <Loader2 className="size-3.5 animate-spin" /> : <Monitor className="size-3.5" />}
          环境自检
        </button>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-(--color-border) px-2.5 py-1.5 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </button>
      </header>

      {testResults.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-(--color-border) bg-(--color-bg-secondary)/40 px-5 py-2">
          {testResults.map((result) => (
            <span
              key={result.name}
              title={result.detail}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                result.ok
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-red-500/12 text-red-500'
              }`}
            >
              {result.ok ? <Check className="size-3" /> : <X className="size-3" />}
              {result.name}：{result.detail}
            </span>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-[340px] shrink-0 overflow-y-auto border-r border-(--color-border) p-3">
          {loading ? (
            <div className="flex items-center gap-2 py-10 text-[12px] text-(--color-text-secondary)">
              <Loader2 className="size-4 animate-spin" />
              读取任务…
            </div>
          ) : tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-(--color-border) px-4 py-12 text-center text-[12px] leading-relaxed text-(--color-text-secondary)">
              还没有电脑操作任务。
              <br />
              在对话里让 0i0 操作电脑后，这里会记录每一步。
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => void openTask(task)}
                  className={`flex cursor-pointer flex-col rounded-xl border p-3 text-left transition-colors ${
                    selected?.id === task.id
                      ? 'border-(--color-accent)/50 bg-(--color-accent)/8'
                      : 'border-(--color-border) bg-(--color-bg-secondary)/60 hover:border-(--color-accent)/30'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] ${STATUS_STYLE[task.status]}`}
                    >
                      {STATUS_LABEL[task.status]}
                    </span>
                    <span className="ml-auto text-[10px] tabular-nums text-(--color-text-secondary)">
                      {task.current_step}/{task.max_steps} 步
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed">
                    {task.goal}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-(--color-text-secondary)">
                    <Clock className="size-3" />
                    {formatTime(task.created_at)}
                    <span className="ml-auto">{task.actions_count} 个动作</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {!selected ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-(--color-text-secondary)">
              <Monitor className="size-8 opacity-40" />
              选择左侧任务查看执行步骤
            </div>
          ) : (
            <div className="mx-auto max-w-[760px]">
              <div className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60 p-4">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] ${STATUS_STYLE[selected.status]}`}
                  >
                    {STATUS_LABEL[selected.status]}
                  </span>
                  <span className="text-[11px] text-(--color-text-secondary)">
                    {formatTime(selected.started_at)} → {formatTime(selected.finished_at)}
                  </span>
                </div>
                <h2 className="mt-2 text-[14px] font-medium leading-relaxed">
                  {selected.goal}
                </h2>
                {(selected.status === 'running' || selected.status === 'paused') && (
                  <div className="mt-2 flex items-center gap-1.5">
                    {selected.status === 'running' ? (
                      <button
                        type="button"
                        disabled={controlBusy}
                        onClick={() => void controlTask('pause')}
                        className="rounded-lg border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary) hover:text-(--color-text-primary) disabled:opacity-50"
                      >
                        暂停
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={controlBusy}
                        onClick={() => void controlTask('resume')}
                        className="rounded-lg border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary) hover:text-(--color-text-primary) disabled:opacity-50"
                      >
                        继续
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={controlBusy}
                      onClick={() => void controlTask('cancel')}
                      className="rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                    >
                      终止
                    </button>
                  </div>
                )}
                {selected.summary && (
                  <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-(--color-text-secondary)">
                    {selected.summary}
                  </p>
                )}
                {selected.error && (
                  <p className="mt-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-500">
                    {selected.error}
                  </p>
                )}
              </div>

              <div className="mt-4">
                <h3 className="mb-2 text-[12px] font-semibold">
                  执行步骤 · {actions.length}
                </h3>
                {detailLoading ? (
                  <div className="flex items-center gap-2 py-6 text-[12px] text-(--color-text-secondary)">
                    <Loader2 className="size-4 animate-spin" />
                    读取步骤…
                  </div>
                ) : actions.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-(--color-border) py-8 text-center text-[11px] text-(--color-text-secondary)">
                    暂无动作记录
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {actions.map((action) => (
                      <li
                        key={action.id}
                        className="flex items-start gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/50 px-3 py-2.5"
                      >
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-(--color-bg-primary) text-[10px] tabular-nums text-(--color-text-secondary)">
                          {action.step}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] font-medium">
                              {action.action}
                            </span>
                            {action.status === 'error' ? (
                              <X className="size-3 text-red-500" />
                            ) : (
                              <Check className="size-3 text-emerald-500" />
                            )}
                            <span className="ml-auto text-[10px] text-(--color-text-secondary)">
                              {formatTime(action.created_at)}
                            </span>
                          </div>
                          {action.result_summary && (
                            <p className="mt-1 line-clamp-2 text-[11px] text-(--color-text-secondary)">
                              {action.result_summary}
                            </p>
                          )}
                          {action.arguments && (
                            <pre className="mt-1 max-h-24 overflow-hidden whitespace-pre-wrap break-all rounded-md bg-(--color-bg-primary)/60 p-1.5 text-[9px] text-(--color-text-secondary)">
                              {JSON.stringify(action.arguments)}
                            </pre>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
