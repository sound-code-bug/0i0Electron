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
  // Choice cards always support free-form input. approval cards keep their
  // explicit approve/deny options and do not gain a custom text field.
  const supportsCustom =
    request?.kind === 'choice' || request?.allowCustom === true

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

  const cancelChoice = () => {
    if (!request) return
    answerInteraction(request.toolCallId, {
      ok: false,
      kind: request.kind,
      cancelled: true,
      reason: '用户取消了选择',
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
      const total = optionCount + (supportsCustom ? 1 : 0)
      if (event.key >= '1' && event.key <= '9') {
        const index = Number(event.key) - 1
        if (index < optionCount) {
          event.preventDefault()
          choose(request.options[index])
        } else if (supportsCustom && index === optionCount) {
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
        else if (supportsCustom) setCustomOpen(true)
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
        } else {
          event.preventDefault()
          cancelChoice()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIndex, customOpen, pending, request, supportsCustom])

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
      className={`w-full max-w-[460px] rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-4 shadow-lg backdrop-blur-xl ${className}`}
      data-interaction-card
    >
      {/* 标题 + 风险 */}
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-(--dlg-text)">
          {request.title}
        </span>
        {risk && (
          <span className={`shrink-0 text-[10px] font-medium ${risk.className}`}>
            {risk.label}
          </span>
        )}
      </div>

      {description && (
        <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap text-[12px] leading-[1.65] text-(--dlg-text-muted)">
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
      <div className="mt-3 space-y-1">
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
              className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/30 ${
                active ? 'bg-(--dlg-accent-text)/10' : 'hover:bg-(--dlg-hover)'
              }`}
            >
              <span
                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] tabular-nums ${
                  active
                    ? 'border-(--dlg-accent-text)/40 bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)'
                    : 'border-(--dlg-border) text-(--dlg-text-faint)'
                }`}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-[13px] leading-[1.45] ${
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
                  <span className="mt-0.5 block text-[11px] leading-[1.5] text-(--dlg-text-faint)">
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          )
        })}

        {supportsCustom && (
          <div>
            <button
              type="button"
              onMouseEnter={() => setActiveIndex(optionCount)}
              onClick={() => {
                setActiveIndex(optionCount)
                setCustomOpen((open) => !open)
              }}
              className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                activeIndex === optionCount
                  ? 'bg-(--dlg-accent-text)/10'
                  : 'hover:bg-(--dlg-hover)'
              }`}
            >
              <span
                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] tabular-nums ${
                  activeIndex === optionCount
                    ? 'border-(--dlg-accent-text)/40 bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)'
                    : 'border-(--dlg-border) text-(--dlg-text-faint)'
                }`}
                aria-hidden="true"
              >
                {optionCount + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-[1.45] text-(--dlg-text)">
                  自己输入
                </span>
                <span className="mt-0.5 block text-[11px] leading-[1.5] text-(--dlg-text-faint)">
                  直接告诉我想让你做什么
                </span>
              </span>
            </button>
            {customOpen && (
              <form
                className="mb-1 ml-8 mr-2.5 mt-1"
                onSubmit={(event) => {
                  event.preventDefault()
                  submitCustom()
                }}
              >
                <div className="flex overflow-hidden rounded-lg border border-(--dlg-border) bg-(--dlg-bg) focus-within:border-(--dlg-accent-text)">
                  <input
                    ref={inputRef}
                    value={customText}
                    onChange={(event) => setCustomText(event.target.value)}
                    placeholder={request.customPlaceholder}
                    className="h-9 min-w-0 flex-1 bg-transparent px-3 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint)"
                  />
                  <button
                    type="submit"
                    disabled={!customText.trim()}
                    className="h-9 shrink-0 border-l border-(--dlg-border) px-3 text-[12px] font-medium text-(--dlg-accent-text) transition-colors hover:bg-(--dlg-accent-text)/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    继续
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
      {request.kind === 'choice' && (
        <div className="mt-3 flex justify-end border-t border-(--dlg-border) pt-2.5">
          <button
            type="button"
            onClick={cancelChoice}
            className="rounded-md px-3 py-1.5 text-[12px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-red-500"
          >
            取消
          </button>
        </div>
      )}
    </div>
  )
}
