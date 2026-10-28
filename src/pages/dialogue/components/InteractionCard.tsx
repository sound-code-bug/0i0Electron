import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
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

export default function InteractionCard({
  tool,
  className = '',
}: {
  tool: ToolRecord
  className?: string
}) {
  const live = useInteractionState(tool.id)
  const [customText, setCustomText] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [expandedFields, setExpandedFields] = useState<Record<number, boolean>>(
    {},
  )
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
    () =>
      tool.status !== 'running' && tool.result
        ? parseInteractionResult(tool.result)
        : null,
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
    setExpandedFields({})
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
    <div
      className={`w-full rounded-xl border border-(--dlg-border) bg-(--dlg-surface) p-4 shadow-sm ${className}`}
      data-interaction-card
    >
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-(--dlg-text-muted)">
              {request.kind === 'approval' ? '请确认' : '请选择'}
            </span>
            {risk && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${risk.className}`}
              >
                {request.risk === 'high' && <AlertTriangle className="size-2.5" />}
                {risk.label}
              </span>
            )}
          </div>
          <div className="mt-1 text-[14px] font-medium leading-5 text-(--dlg-text)">
            {request.title}
          </div>
          {request.summary && request.summary !== request.question && (
            <p className="mt-1.5 text-[12px] leading-5 text-(--dlg-text-muted)">
              {request.summary}
            </p>
          )}
          {request.question && request.question !== request.summary && (
            <p className="mt-1.5 whitespace-pre-wrap text-[12px] leading-5 text-(--dlg-text-muted)">
              {request.question}
            </p>
          )}
        </div>
      </div>

      {request.fields.length > 0 && (
        <div className="mt-3 divide-y divide-(--dlg-border-soft) rounded-lg border border-(--dlg-border-soft) bg-(--dlg-bg)/40 px-3">
          {request.fields.map((field, fieldIndex) => {
            const collapsible =
              field.long && (field.value.length > 120 || field.value.includes('\n'))
            const expanded = expandedFields[fieldIndex] === true
            return (
            <div key={`${field.label}-${fieldIndex}`} className="py-2">
              <div className="text-[10px] font-medium text-(--dlg-text-faint)">
                {field.label}
              </div>
              {field.long ? (
                <div>
                  <pre
                    className={`mt-1 whitespace-pre-wrap break-words font-sans text-[12px] leading-5 text-(--dlg-text) ${
                      collapsible && !expanded
                        ? 'max-h-[4.5rem] overflow-hidden'
                        : 'max-h-80 overflow-auto'
                    }`}
                  >
                    {field.value}
                  </pre>
                  {collapsible && (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedFields((current) => ({
                          ...current,
                          [fieldIndex]: !expanded,
                        }))
                      }
                      className="mt-1 text-[11px] font-medium text-(--dlg-accent-text) hover:underline"
                    >
                      {expanded ? '收起' : '展开完整内容'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-1 break-words text-[12px] leading-5 text-(--dlg-text)">
                  {field.value}
                </div>
              )}
            </div>
            )
          })}
        </div>
      )}

      <div className="mt-3 space-y-2">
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
                className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/30 ${
                  active
                    ? 'border-(--dlg-accent-text)/50 bg-(--dlg-accent-text)/5'
                    : 'border-(--dlg-border) bg-(--dlg-bg)/30 hover:border-(--dlg-accent-text)/30 hover:bg-(--dlg-hover)'
                }`}
              >
                <span
                  className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                    active
                      ? 'border-(--dlg-accent-text) text-(--dlg-accent-text)'
                      : 'border-(--dlg-text-faint)'
                  }`}
                >
                  {active && (
                    <span className="size-2 rounded-full bg-(--dlg-accent-text)" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[13px] font-medium ${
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
                      <span className="rounded-full bg-(--dlg-accent-text)/10 px-2 py-0.5 text-[10px] font-medium text-(--dlg-accent-text)">
                        推荐
                      </span>
                    )}
                  </span>
                  {option.description && (
                    <span className="mt-1 block text-[11px] leading-5 text-(--dlg-text-muted)">
                      {option.description}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 text-[10px] text-(--dlg-text-faint)">
                  {index + 1}
                </span>
              </button>
            )
          })}

          {request.allowCustom && (
            <div className="rounded-lg border border-(--dlg-border) bg-(--dlg-bg)/30">
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(optionCount)}
                onClick={() => {
                  setActiveIndex(optionCount)
                  setCustomOpen((open) => !open)
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  activeIndex === optionCount
                    ? 'bg-(--dlg-accent-text)/5'
                    : 'hover:bg-(--dlg-hover)'
                }`}
              >
                <span
                  className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${
                    activeIndex === optionCount
                      ? 'border-(--dlg-accent-text)'
                      : 'border-(--dlg-text-faint)'
                  }`}
                >
                  {activeIndex === optionCount && (
                    <span className="size-2 rounded-full bg-(--dlg-accent-text)" />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-[13px] text-(--dlg-text)">
                  其他（自己输入）
                </span>
                <span className="text-[10px] text-(--dlg-text-faint)">
                  {optionCount + 1}
                </span>
              </button>
              {customOpen && (
                <form
                  className="border-t border-(--dlg-border-soft) px-3 py-2.5"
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
                      className="h-9 min-w-0 flex-1 rounded-md border border-(--dlg-border) bg-(--dlg-bg) px-3 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) focus:border-(--dlg-accent-text)"
                    />
                    <button
                      type="submit"
                      disabled={!customText.trim()}
                      className="h-9 shrink-0 rounded-md bg-(--dlg-accent-text) px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      继续
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-(--dlg-border-soft) pt-2.5 text-[10px] text-(--dlg-text-faint)">
        <span className="inline-flex items-center gap-1">
          <Loader2 className="size-3 animate-spin" />
          等待你的选择
        </span>
        <span>
          数字键或 ↑↓ 选择 · Enter 确认
          {request.kind === 'approval' ? ' · Esc 取消' : ''}
        </span>
      </div>
    </div>
  )
}
