import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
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
import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'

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
  // 完全访问下审批必然被自动批准，不存在真正的等待态。
  // 结果回填前的那一瞬间也不该渲染确认卡，否则会误导用户以为卡住了。
  const autoApprovedMode =
    request?.kind === 'approval' && getTerminalApprovalMode() === 'full'
  const pending = Boolean(
    request && !result && !autoApprovedMode && (live ? !live.result : resumable),
  )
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
    // 完全访问 / 最大权限下由系统自动批准的审批，不该留下「已确认」的痕迹：
    // 用户没点过任何按钮，展示出来只会让人以为刚才卡在了等待确认。
    if (request.kind === 'approval' && result.auto) return null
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
  // 审批卡片只留「跳过 / 提交」两个动作：提交即执行建议的批准项，
  // 跳过等同于拒绝，不再罗列批准/拒绝选项。
  const isApproval = request.kind === 'approval'
  const approveOption = isApproval
    ? (request.options.find(
        (option) => option.id === 'approve' || option.tone === 'primary',
      ) ??
      request.options.find(
        (option) => option.id !== 'deny' && option.tone !== 'danger',
      ) ??
      request.options[0])
    : undefined
  const canSubmit = isApproval
    ? Boolean(approveOption)
    : customSelected
      ? Boolean(customText.trim())
      : Boolean(selectedOption)

  const submitSelection = () => {
    if (isApproval) {
      if (approveOption) choose(approveOption)
      return
    }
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
      className={`w-full min-w-0 max-w-[82%] overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-panel) ${className}`}
      data-interaction-card
    >
      <div className="flex items-center gap-2 px-4 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-(--dlg-text-faint)">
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
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <ChevronDown
            className={`size-3.5 transition-transform ${collapsed ? '-rotate-90' : ''}`}
            strokeWidth={1.8}
          />
        </button>
        <button
          type="button"
          aria-label="关闭"
          onClick={dismissInteraction}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <X className="size-4" strokeWidth={1.7} />
        </button>
      </div>

      {!collapsed && (
        <div className="px-4 pb-3.5 pt-1">
          <p className="whitespace-pre-wrap text-[15px] font-medium leading-[1.55] text-(--dlg-text)">
            {question}
          </p>
          {description && (
            <p className="mt-1.5 whitespace-pre-wrap text-[11.5px] leading-[1.65] text-(--dlg-text-muted)">
              {description}
            </p>
          )}

          {request.fields.length > 0 && (
            <dl className="mt-2.5 space-y-1">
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
                    <dt className="w-11 shrink-0 text-(--dlg-text-faint)">
                      {field.label}
                    </dt>
                    <dd className="min-w-0 flex-1 text-(--dlg-text-muted)">
                      {field.long ? (
                        <>
                          <pre
                            className={`whitespace-pre-wrap break-words font-sans ${collapsible && !expanded
                              ? 'max-h-12 overflow-hidden'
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
                              className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text)"
                            >
                              <ChevronDown
                                className={`size-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
                                strokeWidth={1.8}
                              />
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

          {!isApproval && (
          <div className="mt-2.5 space-y-0.5" role="listbox" aria-label="选项">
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
                  className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/30 ${selected
                    ? 'bg-(--dlg-hover)/70'
                    : 'hover:bg-(--dlg-hover)/40'
                    }`}
                >
                  <span
                    className={`mt-[5px] flex size-3 shrink-0 items-center justify-center rounded-full border transition-colors ${selected
                      ? danger
                        ? 'border-red-500'
                        : 'border-(--dlg-accent-text)'
                      : 'border-(--dlg-text-faint)/45'
                      }`}
                    aria-hidden="true"
                  >
                    {selected && (
                      <span
                        className={`size-1.5 rounded-full ${danger ? 'bg-red-500' : 'bg-(--dlg-accent-text)'}`}
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-[13px] leading-[1.6] text-(--dlg-text-muted)">
                    <span
                      className={`text-[13.5px] font-medium leading-[1.6] ${danger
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
          )}

          {supportsCustom && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                submitSelection()
              }}
            >
              <label className="mt-2 flex h-9 items-center gap-2 rounded-lg px-2 text-(--dlg-text-faint) transition-colors focus-within:bg-(--dlg-hover)/50">
                <SquarePen className="size-3.5 shrink-0" strokeWidth={1.6} />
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

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissInteraction}
              className="h-8 rounded-lg px-3 text-[12.5px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
            >
              跳过
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={submitSelection}
              className="h-8 rounded-lg bg-(--dlg-send-bg) px-4 text-[12.5px] font-medium text-(--dlg-send-fg) transition-opacity hover:opacity-90 disabled:opacity-35"
            >
              提交
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
