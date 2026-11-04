import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'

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
  low: { label: '低风险', className: 'text-emerald-600' },
  medium: { label: '中风险', className: 'text-amber-600' },
  high: { label: '高风险', className: 'text-red-500' },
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

  return (
    <div className="w-full max-w-[560px]">
      <div className="flex items-center gap-2 px-1 text-[11px] text-(--dlg-text-muted)">
        {approved ? (
          <Check className="size-3.5 text-emerald-600" />
        ) : rejected || result.cancelled ? (
          <X className="size-3.5 text-(--dlg-text-faint)" />
        ) : (
          <Check className="size-3.5 text-(--dlg-accent-text)" />
        )}
        <span className="font-medium text-(--dlg-text)">{request.title}</span>
        <span className="opacity-70">
          {result.cancelled
            ? result.reason || '已取消'
            : approved
              ? '已批准'
              : rejected
                ? '已拒绝'
                : decision}
        </span>
      </div>
    </div>
  )
}

/**
 * 交互卡片（审批 / 选择）。
 *
 * 极简版式：标题 + 风险字一行，说明两行内，详情是纯文字行，选项是无边框的扁平行。
 * 不放图标、不放底部提示条——保留的唯一"操作提示"是选项左边的键位数字。
 */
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
  const [expandedFields, setExpandedFields] = useState<Record<number, boolean>>({})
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
      ...(request.kind === 'approval' ? { approved: option.id !== 'deny' } : {}),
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
  if (!live) return null

  const risk = request.risk ? RISK_META[request.risk] : null
  const optionCount = request.options.length
  const description =
    request.summary && request.summary !== request.question
      ? request.question
        ? `${request.summary}\n${request.question}`
        : request.summary
      : request.question || ''

  return (
    <div
      className={`w-full max-w-[560px] rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-3 shadow-lg backdrop-blur-xl ${className}`}
      data-interaction-card
    >
      {/* 标题 + 风险 */}
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-(--dlg-text)">
          {request.title}
        </span>
        {risk && (
          <span className={`shrink-0 text-[10px] font-medium ${risk.className}`}>
            {risk.label}
          </span>
        )}
      </div>

      {description && (
        <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[12px] leading-[1.6] text-(--dlg-text-muted)">
          {description}
        </p>
      )}

      {/* 详情：纯文字行，不再套盒子 */}
      {request.fields.length > 0 && (
        <dl className="mt-2 space-y-1">
          {request.fields.map((field, fieldIndex) => {
            const collapsible =
              field.long && (field.value.length > 120 || field.value.includes('\n'))
            const expanded = expandedFields[fieldIndex] === true
            return (
              <div
                key={`${field.label}-${fieldIndex}`}
                className="flex gap-2 text-[12px] leading-[1.6]"
              >
                <dt className="shrink-0 text-(--dlg-text-faint)">{field.label}</dt>
                <dd className="min-w-0 flex-1 text-(--dlg-text-muted)">
                  {field.long ? (
                    <>
                      <pre
                        className={`whitespace-pre-wrap break-words font-sans ${
                          collapsible && !expanded
                            ? 'max-h-[3rem] overflow-hidden'
                            : 'max-h-64 overflow-auto'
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
                          className="mt-0.5 text-[11px] text-(--dlg-accent-text) hover:underline"
                        >
                          {expanded ? '收起' : '展开'}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="break-words">{field.value}</span>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      )}

      {/* 选项 */}
      <div className="mt-2 space-y-px">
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
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/30 ${
                active ? 'bg-(--dlg-accent-text)/10' : 'hover:bg-(--dlg-hover)'
              }`}
            >
              <span
                className={`size-4 shrink-0 text-center text-[10px] tabular-nums ${
                  active ? 'text-(--dlg-accent-text)' : 'text-(--dlg-text-faint)'
                }`}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <span
                className={`min-w-0 flex-1 truncate text-[13px] ${
                  danger
                    ? 'text-red-500'
                    : primary
                      ? 'font-medium text-(--dlg-accent-text)'
                      : 'text-(--dlg-text)'
                }`}
              >
                {option.label}
                {option.recommended && (
                  <span className="ml-1.5 text-[10px] text-(--dlg-accent-text)">
                    推荐
                  </span>
                )}
              </span>
              {option.description && (
                <span className="hidden shrink-0 text-[11px] text-(--dlg-text-faint) sm:block">
                  {option.description}
                </span>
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
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                activeIndex === optionCount
                  ? 'bg-(--dlg-accent-text)/10'
                  : 'hover:bg-(--dlg-hover)'
              }`}
            >
              <span
                className={`size-4 shrink-0 text-center text-[10px] tabular-nums ${
                  activeIndex === optionCount
                    ? 'text-(--dlg-accent-text)'
                    : 'text-(--dlg-text-faint)'
                }`}
                aria-hidden="true"
              >
                {optionCount + 1}
              </span>
              <span className="min-w-0 flex-1 text-[13px] text-(--dlg-text)">
                其他（自己输入）
              </span>
            </button>
            {customOpen && (
              <form
                className="px-2 pb-1 pl-8"
                onSubmit={(event) => {
                  event.preventDefault()
                  submitCustom()
                }}
              >
                <div className="flex items-center gap-1.5">
                  <input
                    ref={inputRef}
                    value={customText}
                    onChange={(event) => setCustomText(event.target.value)}
                    placeholder={request.customPlaceholder}
                    className="h-8 min-w-0 flex-1 rounded-md border border-(--dlg-border) bg-(--dlg-bg) px-2.5 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) focus:border-(--dlg-accent-text)"
                  />
                  <button
                    type="submit"
                    disabled={!customText.trim()}
                    className="h-8 shrink-0 rounded-md px-2 text-[12px] text-(--dlg-accent-text) transition-colors hover:bg-(--dlg-accent-text)/10 disabled:cursor-not-allowed disabled:opacity-40"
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
  )
}
