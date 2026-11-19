import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SquarePen,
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
  low: { label: '低风险', className: 'text-emerald-600' },
  medium: { label: '中风险', className: 'text-amber-600' },
  high: { label: '高风险', className: 'text-red-500' },
} as const

const FALLBACK_CHOICE_PREFIX = '0i0:fallback-choice:'

function fallbackChoiceKey(toolId: string): string {
  return toolId ? `${FALLBACK_CHOICE_PREFIX}${toolId}` : ''
}

function wasFallbackChoiceSubmitted(toolId: string): boolean {
  const key = fallbackChoiceKey(toolId)
  if (!key) return false
  try {
    return window.sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function rememberFallbackChoice(toolId: string): void {
  const key = fallbackChoiceKey(toolId)
  if (!key) return
  try {
    window.sessionStorage.setItem(key, '1')
  } catch {
    // Storage can be unavailable in restricted renderer contexts.
  }
}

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
  onResolvePersisted,
  onFallbackSelect,
}: {
  tool: ToolRecord
  className?: string
  /** 历史记录仍可恢复时，用原 tool_call_id 继续执行。 */
  onResolvePersisted?: (tool: ToolRecord, result: InteractionResult) => void
  /** 旧记录已失效时，把选择作为新消息发送。 */
  onFallbackSelect?: (text: string) => void
}) {
  const live = useInteractionState(tool.id)
  const [customText, setCustomText] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [expandedFields, setExpandedFields] = useState<Record<number, boolean>>({})
  const [persistedResult, setPersistedResult] = useState<InteractionResult | null>(
    null,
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
  const result = live?.result ?? fallbackResult ?? persistedResult
  const resumable = Boolean(!live && !fallbackResult && tool.status === 'running')
  const pending = Boolean(request && !result && (live ? !live.result : resumable))
  const expiredChoice = Boolean(
    request?.kind === 'choice' &&
    !live &&
    !fallbackResult &&
    tool.status !== 'running',
  )
  // Choice cards always support free-form input. approval cards keep their
  // explicit approve/deny options and do not gain a custom text field.
  const supportsCustom =
    request?.kind === 'choice' || request?.allowCustom === true

  const resolvePersisted = (
    value: InteractionResult,
    fallbackText: string,
  ) => {
    setPersistedResult(value)
    if (resumable) {
      onResolvePersisted?.(tool, value)
      return
    }
    if (expiredChoice) {
      rememberFallbackChoice(tool.id)
      onFallbackSelect?.(fallbackText)
    }
  }

  const choose = (option: InteractionOption) => {
    if (!request) return
    const value: InteractionResult = {
      ok: true,
      kind: request.kind,
      optionId: option.id,
      label: option.label,
      ...(request.kind === 'approval' ? { approved: option.id !== 'deny' } : {}),
    }
    if (live) answerInteraction(request.toolCallId, value)
    else resolvePersisted(value, `我选择：${option.label}`)
  }

  const submitCustom = () => {
    if (!request) return
    const text = customText.trim()
    if (!text) return
    const value: InteractionResult = {
      ok: true,
      kind: 'choice',
      label: text,
      customText: text,
    }
    if (live) answerInteraction(request.toolCallId, value)
    else resolvePersisted(value, text)
  }

  const cancelChoice = () => {
    if (!request) return
    const value: InteractionResult = {
      ok: false,
      kind: request.kind,
      cancelled: true,
      reason: '用户取消了选择',
    }
    if (live) answerInteraction(request.toolCallId, value)
    else resolvePersisted(value, '取消刚才的选择')
  }

  useEffect(() => {
    setCustomText('')
    const recommendedIndex = request?.options.findIndex(
      (option) => option.recommended,
    )
    const initialIndex =
      recommendedIndex !== undefined && recommendedIndex >= 0
        ? recommendedIndex
        : -1
    setActiveIndex(initialIndex)
    setSelectedIndex(
      recommendedIndex !== undefined && recommendedIndex >= 0
        ? recommendedIndex
        : null,
    )
    setCollapsed(false)
    setExpandedFields({})
    setPersistedResult(null)
  }, [request?.toolCallId, tool.id])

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
          setActiveIndex(index)
          setSelectedIndex(index)
        } else if (supportsCustom && index === optionCount) {
          event.preventDefault()
          setActiveIndex(index)
          setSelectedIndex(index)
          inputRef.current?.focus()
        }
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((index) => (index < total - 1 ? index + 1 : 0))
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((index) => (index > 0 ? index - 1 : total - 1))
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        if (activeIndex >= 0 && activeIndex < optionCount) {
          setSelectedIndex(activeIndex)
        } else if (activeIndex === optionCount && supportsCustom) {
          setSelectedIndex(optionCount)
          inputRef.current?.focus()
        } else if (optionCount > 0) {
          setActiveIndex(0)
          setSelectedIndex(0)
        }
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
        } else {
          event.preventDefault()
          cancelChoice()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIndex, pending, request, supportsCustom])

  if (!request) return null
  // A choice is a one-shot action: once answered, the prompt should disappear.
  // Approvals keep a compact result row so the decision history stays visible.
  if (result) {
    return request.kind === 'choice' ? null : (
      <ResultCard request={request} result={result} />
    )
  }
  if (
    expiredChoice &&
    wasFallbackChoiceSubmitted(tool.id)
  ) {
    return null
  }
  if (!live && request.kind !== 'choice' && tool.status !== 'running') return null

  const risk = request.risk ? RISK_META[request.risk] : null
  const optionCount = request.options.length
  const question = request.question || request.title
  const description =
    request.summary && request.summary !== question ? request.summary : ''
  const countLabels = ['零', '一', '两', '三', '四', '五', '六', '七', '八']
  const cardLabel =
    request.kind === 'choice'
      ? `${countLabels[optionCount] ?? optionCount}个选项`
      : '等待你确认'
  const selectedOption =
    selectedIndex !== null && selectedIndex < optionCount
      ? request.options[selectedIndex]
      : null
  const customSelected = supportsCustom && selectedIndex === optionCount
  const canSubmit = customSelected
    ? Boolean(customText.trim())
    : Boolean(selectedOption)

  const submitSelection = () => {
    if (customSelected) {
      submitCustom()
      return
    }
    if (selectedOption) choose(selectedOption)
  }

  const dismissInteraction = () => {
    if (request.kind !== 'approval') {
      cancelChoice()
      return
    }
    const deny =
      request.options.find(
        (option) => option.id === 'deny' || option.tone === 'danger',
      ) ?? request.options[optionCount - 1]
    if (deny) choose(deny)
  }

  return (
    <div
      className={`w-full min-w-0 max-w-[82%] overflow-hidden rounded-[18px] border border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-xl py-1 ${className}`}
      data-interaction-card
    >
      <div className="flex items-center gap-2 px-5">
        <span className="min-w-0 flex-1 truncate text-[12px] text-(--dlg-text-faint)">
          {cardLabel}
        </span>
        {risk && (
          <span className={`shrink-0 text-[10px] font-medium ${risk.className}`}>
            {risk.label}
          </span>
        )}
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={collapsed ? '展开交互卡片' : '收起交互卡片'}
          onClick={() => setCollapsed((value) => !value)}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <ChevronDown
            className={`size-4 transition-transform ${collapsed ? '-rotate-90' : ''}`}
            strokeWidth={1.8}
          />
        </button>
        <button
          type="button"
          aria-label="关闭"
          onClick={dismissInteraction}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <X className="size-[18px]" strokeWidth={1.7} />
        </button>
      </div>

      {!collapsed && (
        <div className="px-5 pb-4 pt-1">
          <p className="whitespace-pre-wrap text-[16px] font-medium leading-[1.55] text-(--dlg-text)">
            {question}
          </p>
          {description && (
            <p className="mt-2 whitespace-pre-wrap text-[12px] leading-[1.65] text-(--dlg-text-muted)">
              {description}
            </p>
          )}

          {request.fields.length > 0 && (
            <dl className="mt-3 space-y-1">
              {request.fields.map((field, fieldIndex) => {
                const collapsible =
                  field.long &&
                  (field.value.length > 120 || field.value.includes('\n'))
                const expanded = expandedFields[fieldIndex] === true
                return (
                  <div
                    key={`${field.label}-${fieldIndex}`}
                    className="flex gap-2 text-[11.5px] leading-[1.6]"
                  >
                    <dt className="shrink-0 text-(--dlg-text-faint)">
                      {field.label}
                    </dt>
                    <dd className="min-w-0 flex-1 text-(--dlg-text-muted)">
                      {field.long ? (
                        <>
                          <pre
                            className={`whitespace-pre-wrap break-words font-sans ${collapsible && !expanded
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

          <div className="mt-3 space-y-0.5" role="listbox" aria-label="选项">
            {request.options.map((option, index) => {
              const selected = selectedIndex === index
              const danger = option.tone === 'danger'
              const primary = option.tone === 'primary'
              return (
                <button
                  // 模型可能给出重复或缺失的 option.id，加上下标兜底保证 key 唯一
                  key={`${option.id}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => {
                    setActiveIndex(index)
                    setSelectedIndex(index)
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/30 ${selected
                    ? 'bg-(--dlg-hover)'
                    : 'hover:bg-(--dlg-hover)/60'
                    }`}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center text-[13px] tabular-nums ${selected
                      ? 'text-(--dlg-text)'
                      : 'text-(--dlg-text-faint)'
                      }`}
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 pt-px text-[13px] leading-[1.6] text-(--dlg-text-muted)">
                    <span
                      className={`text-[14px] font-medium leading-[1.6] ${danger
                        ? 'text-red-500'
                        : primary
                          ? 'text-(--dlg-accent-text)'
                          : 'text-(--dlg-text)'
                        }`}
                    >
                      {option.label}
                    </span>
                    {option.recommended && (
                      <span className="ml-1.5 text-[11px] font-medium text-(--dlg-accent-text)">
                        推荐
                      </span>
                    )}
                    {option.description && (
                      <span className="ml-2 text-(--dlg-text-muted)">
                        {option.description}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>

          {supportsCustom && (
            <form
              className="mt-3"
              onSubmit={(event) => {
                event.preventDefault()
                submitSelection()
              }}
            >
              <label className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-(--dlg-text-faint) transition-colors focus-within:bg-(--dlg-hover)/60">
                <SquarePen className="size-4 shrink-0" strokeWidth={1.6} />
                <span className="sr-only">输入你的答案</span>
                <input
                  ref={inputRef}
                  value={customText}
                  onFocus={() => {
                    setActiveIndex(optionCount)
                    setSelectedIndex(optionCount)
                  }}
                  onChange={(event) => {
                    setActiveIndex(optionCount)
                    setSelectedIndex(optionCount)
                    setCustomText(event.target.value)
                  }}
                  placeholder={request.customPlaceholder || '输入你的答案'}
                  className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-(--dlg-text) outline-none"
                />
              </label>
            </form>
          )}

          {expiredChoice && (
            <p className="mt-3 text-[10.5px] text-(--dlg-text-faint)">
              这次等待已结束，选择后会作为新消息继续。
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 text-(--dlg-text-faint)">
              {/* <button
                type="button"
                disabled
                aria-label="上一页"
                className="flex size-8 items-center justify-center rounded-lg disabled:opacity-35"
              >
                <ChevronLeft className="size-4" strokeWidth={1.6} />
              </button>
              <span className="min-w-8 text-center text-[12px] tabular-nums">
                1/1
              </span>
              <button
                type="button"
                disabled
                aria-label="下一页"
                className="flex size-8 items-center justify-center rounded-lg disabled:opacity-35"
              >
                <ChevronRight className="size-4" strokeWidth={1.6} />
              </button> */}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={dismissInteraction}
                className="h-9 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-4 text-[13px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) cursor-pointer"
              >
                跳过
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={submitSelection}
                className="h-9 rounded-lg bg-(--dlg-text) px-4 text-[13px] font-medium text-(--dlg-panel) transition-opacity hover:opacity-90 disabled:opacity-35 cursor-pointer"
              >
                提交
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
