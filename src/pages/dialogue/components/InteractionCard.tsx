import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'

import type { ToolRecord } from '../types'
import {
  answerInteraction,
  buildRequestForTool,
  parseInteractionResult,
  useInteractionState,
  type InteractionOption,
  type InteractionRequest,
  type InteractionResult,
} from '@/services/interaction-tools'

const RISK_META = {
  low: {
    label: '低风险',
    className: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600',
  },
  medium: {
    label: '中风险',
    className: 'border-amber-500/20 bg-amber-500/10 text-amber-600',
  },
  high: {
    label: '高风险',
    className: 'border-red-500/20 bg-red-500/10 text-red-600',
  },
} as const

function ResultCard({
  request,
  result,
}: {
  request: InteractionRequest
  result: InteractionResult
}) {
  const approved = result.kind === 'approval' && result.approved === true
  const rejected = result.kind === 'approval' && result.approved !== true
  const decision =
    result.label ||
    result.customText ||
    result.optionId ||
    (approved ? '已批准' : rejected ? '已拒绝' : '已完成')

  if (result.cancelled) {
    return (
      <div className="w-full max-w-[560px]">
        <div className="flex items-center gap-1.5 px-1 text-[11px] text-(--dlg-text-muted)">
          <X className="size-3.5" />
          <span className="font-medium text-(--dlg-text)">{request.title}</span>
          <span>· {result.reason || '已取消'}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full max-w-[560px]">
      <div className="flex items-center gap-2 px-1 text-[11px] text-(--dlg-text-muted)">
        {approved ? (
          <Check className="size-3.5 text-emerald-600" />
        ) : rejected ? (
          <X className="size-3.5 text-red-500" />
        ) : (
          <Check className="size-3.5 text-(--dlg-accent-text)" />
        )}
        <span className="font-medium text-(--dlg-text)">
          {request.title}
        </span>
        <span>
          {approved ? '已批准' : rejected ? '已拒绝' : `已选择：${decision}`}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2 rounded-lg bg-(--dlg-surface)/40 px-3 py-2 text-[12px] text-(--dlg-text)">
        <span className="size-1.5 rounded-full bg-(--dlg-accent-text)" />
        <span className="min-w-0 flex-1 truncate">{decision}</span>
        <span className="text-[10px] text-(--dlg-text-faint)">已记录</span>
      </div>
    </div>
  )
}

export default function InteractionCard({ tool }: { tool: ToolRecord }) {
  const live = useInteractionState(tool.id)
  const [customText, setCustomText] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const fallbackRequest = useMemo(
    () =>
      buildRequestForTool({
        tool_call_id: tool.id,
        name: tool.name,
        arguments: tool.args,
      }),
    [tool.args, tool.id, tool.name],
  )
  const fallbackResult = useMemo(
    () => (tool.status === 'done' ? parseInteractionResult(tool.result) : null),
    [tool.result, tool.status],
  )

  const request = live?.request ?? fallbackRequest
  const result = live?.result ?? fallbackResult
  const pending = Boolean(live && !live.result)

  const choose = (option: InteractionOption) => {
    if (!request) return
    answerInteraction(request.toolCallId, {
      ok: true,
      kind: request.kind,
      optionId: option.id,
      label: option.label,
      ...(request.kind === 'approval'
        ? { approved: option.id !== 'deny' }
        : {}),
    })
  }

  const submitCustom = () => {
    if (!request) return
    const text = customText.trim()
    if (!text) return
    answerInteraction(request.toolCallId, {
      ok: true,
      kind: 'choice',
      label: text,
      customText: text,
    })
  }

  useEffect(() => {
    setCustomText('')
    setCustomOpen(false)
    setActiveIndex(0)
  }, [request?.toolCallId])

  useEffect(() => {
    if (customOpen) inputRef.current?.focus()
  }, [customOpen])

  useEffect(() => {
    if (!request || !pending) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (
        event.key !== 'Escape' &&
        target?.tagName === 'BUTTON' &&
        target.closest('[data-interaction-card]')
      ) {
        return
      }

      const optionCount = request.options.length
      const total = optionCount + (request.allowCustom ? 1 : 0)
      if (event.key >= '1' && event.key <= '9') {
        const index = Number(event.key) - 1
        if (index < optionCount) {
          event.preventDefault()
          choose(request.options[index])
        } else if (request.allowCustom && index === optionCount) {
          event.preventDefault()
          setActiveIndex(index)
          setCustomOpen(true)
        }
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((index) => (index + 1) % total)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((index) => (index - 1 + total) % total)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        if (activeIndex < optionCount) choose(request.options[activeIndex])
        else if (request.allowCustom) setCustomOpen(true)
        return
      }
      if (event.key === 'Escape') {
        if (request.kind === 'approval') {
          event.preventDefault()
          const deny =
            request.options.find(
              (option) => option.id === 'deny' || option.tone === 'danger',
            ) ?? request.options[optionCount - 1]
          if (deny) choose(deny)
        } else if (customOpen) {
          event.preventDefault()
          setCustomOpen(false)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIndex, customOpen, pending, request])

  if (!request) return null
  if (result) return <ResultCard request={request} result={result} />
  // 工具调用刚到达、执行器还没创建交互请求时先不闪一张不可点的卡片
  if (!live) return null

  const risk = request.risk ? RISK_META[request.risk] : null
  const Icon = request.kind === 'approval' ? ShieldCheck : Sparkles
  const optionCount = request.options.length

  return (
    <div className="w-full max-w-[560px]" data-interaction-card>
      <div className="mb-1.5 flex items-center gap-2 px-1 text-[10px] uppercase tracking-[0.18em] text-(--dlg-text-faint)">
        <span className="h-px w-5 bg-(--dlg-accent-text)/50" />
        <Icon className="size-3.5 text-(--dlg-accent-text)" />
        <span>{request.kind === 'approval' ? '需要你确认' : '需要你决定'}</span>
        {risk && (
          <span
            className={`ml-auto inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] tracking-normal ${risk.className}`}
          >
            {request.risk === 'high' && <AlertTriangle className="size-2.5" />}
            {risk.label}
          </span>
        )}
      </div>

      <div className="px-1">
        <div className="text-[13px] font-medium text-(--dlg-text)">
          {request.title}
        </div>
        {(request.summary || request.question) && (
          <p className="mt-1 text-[12px] leading-relaxed text-(--dlg-text-muted)">
            {request.summary || request.question}
            {request.summary &&
            request.question &&
            request.question !== request.summary
              ? ` ${request.question}`
              : ''}
          </p>
        )}
      </div>

      {request.fields.length > 0 && (
        <div className="mt-2 space-y-2 rounded-lg bg-(--dlg-surface)/40 px-3 py-2">
          {request.fields.map((field) => (
            <div key={`${field.label}-${field.value.slice(0, 24)}`}>
              <div className="text-[10px] font-medium uppercase tracking-wide text-(--dlg-text-faint)">
                {field.label}
              </div>
              {field.long ? (
                <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans text-[12px] leading-relaxed text-(--dlg-text)">
                  {field.value}
                </pre>
              ) : (
                <div className="mt-0.5 break-words text-[12px] leading-relaxed text-(--dlg-text)">
                  {field.value}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 overflow-hidden rounded-xl bg-(--dlg-surface)/40">
        <div className="divide-y divide-(--dlg-border-soft)">
          {request.options.map((option, index) => {
            const active = activeIndex === index
            const danger = option.tone === 'danger'
            const primary = option.tone === 'primary'
            return (
              <button
                key={option.id}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option)}
                className={`group flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors focus-visible:outline-none ${
                  active ? 'bg-(--dlg-hover)' : 'hover:bg-(--dlg-hover)/70'
                }`}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md border text-[10px] tabular-nums ${
                    active
                      ? 'border-(--dlg-accent-text)/40 bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)'
                      : 'border-(--dlg-border) text-(--dlg-text-faint)'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`text-[12px] font-medium ${
                        danger
                          ? 'text-red-500'
                          : primary
                            ? 'text-(--dlg-accent-text)'
                            : 'text-(--dlg-text)'
                      }`}
                    >
                      {option.label}
                    </span>
                    {option.recommended && (
                      <span className="rounded-full bg-(--dlg-accent-text)/10 px-1.5 py-0.5 text-[9px] font-medium text-(--dlg-accent-text)">
                        推荐
                      </span>
                    )}
                  </span>
                  {option.description && (
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-(--dlg-text-muted)">
                      {option.description}
                    </span>
                  )}
                </span>
                {danger ? (
                  <X className="size-3.5 shrink-0 text-red-500/60" />
                ) : (
                  <ChevronRight className="size-3.5 shrink-0 text-(--dlg-text-faint) transition-transform group-hover:translate-x-0.5" />
                )}
              </button>
            )
          })}

          {request.allowCustom && (
            <div>
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(optionCount)}
                onClick={() => {
                  setActiveIndex(optionCount)
                  setCustomOpen((open) => !open)
                }}
                className={`group flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors ${
                  activeIndex === optionCount
                    ? 'bg-(--dlg-hover)'
                    : 'hover:bg-(--dlg-hover)/70'
                }`}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md border text-[10px] tabular-nums ${
                    activeIndex === optionCount
                      ? 'border-(--dlg-accent-text)/40 bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)'
                      : 'border-(--dlg-border) text-(--dlg-text-faint)'
                  }`}
                >
                  {optionCount + 1}
                </span>
                <span className="min-w-0 flex-1 text-[12px] text-(--dlg-text)">
                  其他（自己输入）
                </span>
                <ChevronRight
                  className={`size-3.5 shrink-0 text-(--dlg-text-faint) transition-transform ${
                    customOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {customOpen && (
                <form
                  className="px-3 pb-2.5 pl-[42px]"
                  onSubmit={(event) => {
                    event.preventDefault()
                    submitCustom()
                  }}
                >
                  <div className="flex items-center gap-2">
                    <input
                      ref={inputRef}
                      value={customText}
                      onChange={(event) => setCustomText(event.target.value)}
                      placeholder={request.customPlaceholder}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-(--dlg-border) bg-(--dlg-bg) px-2.5 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) focus:border-(--dlg-accent-text)"
                    />
                    <button
                      type="submit"
                      disabled={!customText.trim()}
                      className="h-8 shrink-0 rounded-lg border border-(--dlg-border) px-2.5 text-[12px] text-(--dlg-text) transition-colors hover:border-(--dlg-accent-text)/50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      继续
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[10px] text-(--dlg-text-faint)">
        <span className="inline-flex items-center gap-1">
          <Loader2 className="size-3 animate-spin" />
          等待你的选择
        </span>
        <span className="truncate">
          ↑↓ 选择 · Enter 确认
          {request.kind === 'approval' ? ' · Esc 取消' : ''}
        </span>
      </div>
    </div>
  )
}
