import { useSyncExternalStore } from 'react'

import type { ToolResultPayload } from '@/services/api/client-chat'
import { reviewTerminalCommand } from '@/services/terminal-command-review'
import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'
import { riskForDesktopAction, riskLabel } from '@/services/computer-use-policy'

/**
 * 本地人机交互工具：审批（approval）与选择（choice）。
 *
 * 设计要点：
 * - 工具执行时返回一个 Promise，Agent 循环会真正停在这里，直到用户点击；
 * - 结果通过 tool_results 回传给后端，模型拿到结果后继续下一轮；
 * - 同时提供敏感工具的审批门禁，避免依赖模型“自觉”先调用审批工具。
 */

export type InteractionKind = 'approval' | 'choice'
export type InteractionTone = 'danger' | 'default' | 'primary'
export type InteractionRisk = 'high' | 'low' | 'medium'

export interface InteractionOption {
  id: string
  label: string
  description?: string
  recommended?: boolean
  tone?: InteractionTone
}

export interface InteractionField {
  label: string
  value: string
  long?: boolean
}

export interface InteractionRequest {
  id: string
  toolCallId: string
  toolName: string
  kind: InteractionKind
  title: string
  question?: string
  summary?: string
  fields: InteractionField[]
  options: InteractionOption[]
  allowCustom: boolean
  customPlaceholder?: string
  risk?: InteractionRisk
  /** 显式审批通过后，可顺带放行的真实业务工具 */
  targetTool?: string
  createdAt: number
}

export interface InteractionResult {
  ok: boolean
  kind: InteractionKind
  optionId?: string
  label?: string
  customText?: string
  approved?: boolean
  cancelled?: boolean
  reason?: string
}

export interface InteractionSnapshot {
  pending: Record<string, InteractionRequest>
  resolved: Record<string, { request: InteractionRequest; result: InteractionResult }>
}

interface ToolCallLike {
  tool_call_id: string
  name: string
  arguments: string
}

interface ToolContext {
  conversationId?: string
  signal?: AbortSignal
  supportsInteraction?: boolean
}

export const INTERACTION_TOOL_NAMES = new Set([
  'ask_user_choice',
  'request_user_approval',
])

/** 需要人工审批的本地工具。新增有副作用的工具时在这里登记。 */
export const APPROVAL_REQUIRED_TOOL_NAMES = new Set([
  'desktop_write_file',
  'desktop_control',
  'computer_use',
  'wechat_send',
  'wechat_gateway_send',
  'desktop_open_path',
  'terminal_exec',
  'create_client_skill',
  'camera_look',
  'create_scheduled_task',
  'resolve_scheduled_task',
])

const MAX_OPTIONS = 8

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function normalizeOptions(raw: unknown): InteractionOption[] {
  if (!Array.isArray(raw)) return []
  const options: InteractionOption[] = []
  raw.slice(0, MAX_OPTIONS).forEach((item, index) => {
    if (typeof item === 'string') {
      const label = item.trim()
      if (label) options.push({ id: `option-${index + 1}`, label })
      return
    }
    if (!item || typeof item !== 'object') return
    const row = item as Record<string, unknown>
    const label = asString(row.label) || asString(row.title)
    if (!label) return
    const id = asString(row.id) || `option-${index + 1}`
    const description = asString(row.description)
    const tone =
      row.tone === 'danger' || row.tone === 'primary' || row.tone === 'default'
        ? row.tone
        : undefined
    options.push({
      id,
      label,
      ...(description ? { description } : {}),
      ...(row.recommended === true ? { recommended: true } : {}),
      ...(tone ? { tone } : {}),
    })
  })
  return options
}

function normalizeFields(raw: unknown): InteractionField[] {
  if (!Array.isArray(raw)) return []
  return raw
    .slice(0, 12)
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const label = asString(row.label)
      const value = asString(row.value)
      if (!label || !value) return null
      return {
        label,
        value,
        ...(row.long === true ? { long: true } : {}),
      }
    })
    .filter((item): item is InteractionField => item !== null)
}

function normalizeRisk(raw: unknown): InteractionRisk {
  return raw === 'high' || raw === 'low' || raw === 'medium' ? raw : 'medium'
}

/** 把模型发起的交互工具调用解析成前端卡片数据。 */
export function buildInteractionRequest(
  call: ToolCallLike,
): InteractionRequest | null {
  const args = parseArgs(call.arguments)
  const toolCallId = call.tool_call_id || `interaction-${Date.now()}`

  if (call.name === 'ask_user_choice') {
    const options = normalizeOptions(args.options)
    if (!options.length) return null
    const title = asString(args.title) || '请选择一个选项'
    const question = asString(args.question) || title
    return {
      id: toolCallId,
      toolCallId,
      toolName: call.name,
      kind: 'choice',
      title,
      question,
      fields: [],
      options,
      allowCustom: args.allow_custom === true,
      customPlaceholder: asString(args.custom_placeholder) || '输入其他内容…',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'request_user_approval') {
    const title = asString(args.title) || '请确认操作'
    const summary = asString(args.summary)
    return {
      id: toolCallId,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title,
      summary,
      fields: normalizeFields(args.fields),
      options: [
        {
          id: 'approve',
          label: asString(args.confirm_label) || '执行',
          tone: 'primary',
        },
        {
          id: 'deny',
          label: asString(args.cancel_label) || '取消',
          tone: 'danger',
        },
      ],
      allowCustom: false,
      risk: normalizeRisk(args.risk),
      targetTool: asString(args.target_tool) || undefined,
      createdAt: Date.now(),
    }
  }

  return null
}

/** 为敏感工具构造强制审批卡片。 */
export function buildApprovalRequestForTool(
  call: ToolCallLike,
): InteractionRequest | null {
  const args = parseArgs(call.arguments)
  const toolCallId = call.tool_call_id || `approval-${Date.now()}`

  if (call.name === 'terminal_exec') {
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '执行终端命令',
      summary: '这条命令会在本机执行。请确认命令和工作目录无误。',
      fields: [
        { label: '命令', value: asString(args.command), long: true },
        {
          label: '工作目录',
          value: asString(args.cwd) || '应用当前目录',
        },
      ],
      options: [
        { id: 'allow_once', label: '允许一次', tone: 'primary' },
        { id: 'deny', label: '拒绝', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'high',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'create_client_skill') {
    const body = asString(args.body)
    const preview =
      body.length > 1200 ? `${body.slice(0, 1200)}\n…（仅预览）` : body
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '创建 Skill',
      summary: '确认后会提交 Skill，并在客户端安装目录保存一份本地副本。',
      fields: [
        { label: '名称', value: asString(args.name) },
        { label: '说明', value: asString(args.description) },
        { label: '分类', value: asString(args.category) || 'skill' },
        { label: '版本', value: asString(args.version) || '1.0.0' },
        { label: '内容预览', value: preview || '（空内容）', long: true },
      ],
      options: [
        { id: 'allow_once', label: '创建 Skill', tone: 'primary' },
        { id: 'deny', label: '拒绝', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'create_scheduled_task') {
    const instruction = asString(args.instruction)
    const preview =
      instruction.length > 1400
        ? `${instruction.slice(0, 1400)}\n…（仅预览）`
        : instruction
    const scheduleType = asString(args.schedule_type)
    const schedule =
      args.schedule && typeof args.schedule === 'object'
        ? (args.schedule as Record<string, unknown>)
        : {}
    const scheduleText =
      scheduleType === 'daily'
        ? `每天 ${asString(schedule.time) || '--:--'}`
        : scheduleType === 'weekly'
          ? `每周 ${Array.isArray(schedule.weekdays) ? schedule.weekdays.join('、') : '-'} ${asString(schedule.time) || '--:--'}`
          : scheduleType === 'interval'
            ? `每 ${Number(schedule.interval_minutes) || '-'} 分钟`
            : `单次 ${asString(schedule.once_at) || '-'}`
    const isRecurring = scheduleType !== 'once'
    const confirmationRequired = args.confirmation_required !== false
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '创建定时任务',
      summary:
        '确认后任务会保存到后台，并按计划自动执行 Agent、发送会话消息和桌面通知。',
      fields: [
        { label: '任务', value: asString(args.title) },
        { label: '执行计划', value: scheduleText },
        {
          label: '联网检索',
          value: asString(args.research_query) || '不联网',
        },
        {
          label: '结果处理',
          value: isRecurring
            ? confirmationRequired
              ? '列出待确认建议，后台继续学习'
              : '自动完成，后台继续学习'
            : confirmationRequired
              ? '生成后等待确认'
              : '自动完成',
        },
        { label: '任务内容', value: preview || '（空内容）', long: true },
      ],
      options: [
        { id: 'allow_once', label: '创建任务', tone: 'primary' },
        { id: 'deny', label: '拒绝', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'resolve_scheduled_task') {
    const action = asString(args.action)
    const labels: Record<string, string> = {
      confirm: '确认任务',
      pause: '暂停任务',
      resume: '恢复任务',
      cancel: '取消任务',
    }
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: labels[action] || '更新定时任务',
      summary: '确认后会立即更新该定时任务的状态。',
      fields: [
        { label: '任务 ID', value: asString(args.task_id) },
        { label: '操作', value: labels[action] || action },
      ],
      options: [
        { id: 'allow_once', label: '确认操作', tone: 'primary' },
        { id: 'deny', label: '返回', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'camera_look') {
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '调用摄像头',
      summary:
        '确认后会打开本机前置摄像头并抓取一帧画面，用于本轮模型理解。不会录像，抓取完成后摄像头立即关闭。',
      fields: [
        {
          label: '原因',
          value: asString(args.reason) || '用户请求查看摄像头画面',
        },
        {
          label: '隐私范围',
          value: '仅捕获一帧；图像会随下一次模型请求发送。',
        },
      ],
      options: [
        { id: 'allow_once', label: '允许看一次', tone: 'primary' },
        { id: 'deny', label: '拒绝', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'high',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'wechat_gateway_send') {
    const args = parseArgs(call.arguments)
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '发送微信消息',
      summary: '这会通过微信网关向指定会话发送一条消息，请确认内容和收件人。',
      risk: 'medium',
      fields: [
        ...(args.to ? [{ label: '收件人 ID', value: asString(args.to) }] : []),
        ...(args.chat ? [{ label: '会话', value: asString(args.chat) }] : []),
        { label: '内容', value: asString(args.text), long: true },
      ],
      options: [
        { id: 'deny', label: '拒绝', tone: 'danger' },
        { id: 'allow', label: '允许一次', tone: 'primary' },
        { id: 'allow_conversation', label: '本对话允许', tone: 'default' },
      ],
      allowCustom: false,
      createdAt: Date.now(),
    }
  }

  if (call.name === 'wechat_send') {
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '发送微信消息',
      summary: '确认后会操作本机微信桌面端，打开指定联系人并发送一条文字消息。',
      fields: [
        { label: '收件人', value: asString(args.chat) },
        { label: '消息内容', value: asString(args.text), long: true },
      ],
      options: [
        { id: 'deny', label: '拒绝', tone: 'danger' },
        { id: 'allow', label: '允许一次', tone: 'primary' },
        { id: 'allow_conversation', label: '本对话允许' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'computer_use') {
    const args = parseArgs(call.arguments)
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '自主操作电脑',
      summary:
        '0i0 会循环截图、点击、输入并验证结果，可能操作多个窗口。请确认目标与执行范围。',
      risk: 'high',
      fields: [
        { label: '目标', value: asString(args.goal), long: true },
        {
          label: '最多步数',
          value: String(args.max_steps ?? 20),
        },
      ],
      options: [
        { id: 'deny', label: '拒绝', tone: 'danger' },
        { id: 'allow', label: '允许一次', tone: 'primary' },
        { id: 'allow_conversation', label: '本对话允许', tone: 'default' },
      ],
      allowCustom: false,
      createdAt: Date.now(),
    }
  }

  if (call.name === 'desktop_control') {
    const args = parseArgs(call.arguments)
    const action = asString(args.action)
    const risk = riskForDesktopAction(action, args)
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '操作本机桌面',
      summary:
        `这会控制鼠标键盘或截取屏幕（${riskLabel(risk)}），可能点击/输入到其他窗口。请确认动作和内容。`,
      risk,
      fields: [
        { label: '动作', value: action },
        { label: '风险', value: riskLabel(risk) },
        ...(args.text ? [{ label: '输入内容', value: asString(args.text), long: true }] : []),
        ...(args.chat ? [{ label: '微信会话', value: asString(args.chat) }] : []),
        ...(action === 'wechat_send' && !args.chat
          ? [{ label: '微信会话', value: '当前打开的会话' }]
          : []),
        ...(args.title ? [{ label: '目标窗口', value: asString(args.title) }] : []),
        ...(typeof args.x === 'number' && typeof args.y === 'number'
          ? [{ label: '坐标', value: `${args.x}, ${args.y}` }]
          : []),
      ],
      options: [
        { id: 'deny', label: '拒绝', tone: 'danger' },
        { id: 'allow', label: '允许一次', tone: 'primary' },
        { id: 'allow_conversation', label: '本对话允许', tone: 'default' },
      ],
      allowCustom: false,
      createdAt: Date.now(),
    }
  }

  if (call.name === 'desktop_write_file') {
    const content = typeof args.content === 'string' ? args.content : ''
    const preview =
      content.length > 1600
        ? `${content.slice(0, 1600)}\n…（仅预览，实际会写入完整内容）`
        : content
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '写入文件',
      summary: '确认后会在本机创建或覆盖目标文件。',
      fields: [
        {
          label: '文件路径',
          value: asString(args.path) || '将自动生成文件名',
          long: true,
        },
        {
          label: '内容预览',
          value: preview || '（空内容）',
          long: true,
        },
      ],
      options: [
        { id: 'allow_once', label: '允许一次', tone: 'primary' },
        { id: 'allow_conversation', label: '本对话允许写入' },
        { id: 'deny', label: '拒绝', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  if (call.name === 'desktop_open_path') {
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '打开本地内容',
      summary: '确认后会使用系统默认应用打开该文件或文件夹。',
      fields: [
        {
          label: '路径',
          value: asString(args.path) || '（未提供）',
          long: true,
        },
      ],
      options: [
        { id: 'allow_once', label: '打开', tone: 'primary' },
        { id: 'deny', label: '取消', tone: 'danger' },
      ],
      allowCustom: false,
      risk: 'medium',
      createdAt: Date.now(),
    }
  }

  return null
}

export function buildRequestForTool(
  call: ToolCallLike,
): InteractionRequest | null {
  if (INTERACTION_TOOL_NAMES.has(call.name)) {
    return buildInteractionRequest(call)
  }
  return buildApprovalRequestForTool(call)
}

export function isInteractionTool(name: string): boolean {
  return INTERACTION_TOOL_NAMES.has(name)
}

export function isApprovalRequiredTool(name: string): boolean {
  return APPROVAL_REQUIRED_TOOL_NAMES.has(name)
}

let snapshot: InteractionSnapshot = { pending: {}, resolved: {} }
const listeners = new Set<() => void>()
const resolvers = new Map<string, (result: InteractionResult) => void>()
const abortCleanups = new Map<string, () => void>()
const conversationApprovals = new Set<string>()

function emit(next: InteractionSnapshot): void {
  snapshot = next
  listeners.forEach((listener) => listener())
}

export function subscribeInteractions(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getInteractionSnapshot(): InteractionSnapshot {
  return snapshot
}

export function useInteractionSnapshot(): InteractionSnapshot {
  return useSyncExternalStore(
    subscribeInteractions,
    getInteractionSnapshot,
    getInteractionSnapshot,
  )
}

export function useInteractionState(
  toolCallId: string,
): { request: InteractionRequest; result?: InteractionResult } | null {
  const current = useInteractionSnapshot()
  const pending = current.pending[toolCallId]
  if (pending) return { request: pending }
  return current.resolved[toolCallId] ?? null
}

/**
 * 创建一个挂起的交互请求。返回的 Promise 会在用户点击后 resolve。
 * 传入 signal 时，对话中止会按“已取消”处理，避免 Agent 循环永久等待。
 */
export function createInteraction(
  request: InteractionRequest,
  signal?: AbortSignal,
): Promise<InteractionResult> {
  if (snapshot.pending[request.toolCallId]) {
    answerInteraction(request.toolCallId, {
      ok: false,
      kind: request.kind,
      cancelled: true,
      reason: '新的交互请求替换了旧的请求',
    })
  }

  return new Promise<InteractionResult>((resolve) => {
    resolvers.set(request.toolCallId, resolve)
    emit({
      ...snapshot,
      pending: {
        ...snapshot.pending,
        [request.toolCallId]: request,
      },
    })

    if (!signal) return
    const onAbort = () => {
      answerInteraction(request.toolCallId, {
        ok: false,
        kind: request.kind,
        cancelled: true,
        reason: '本轮对话已中止',
      })
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    abortCleanups.set(request.toolCallId, () => {
      signal.removeEventListener('abort', onAbort)
    })
  })
}

export function answerInteraction(
  toolCallId: string,
  result: InteractionResult,
): boolean {
  const request = snapshot.pending[toolCallId]
  if (!request) return false

  const resolve = resolvers.get(toolCallId)
  resolvers.delete(toolCallId)
  abortCleanups.get(toolCallId)?.()
  abortCleanups.delete(toolCallId)

  const pending = { ...snapshot.pending }
  delete pending[toolCallId]

  emit({
    pending,
    resolved: {
      ...snapshot.resolved,
      [toolCallId]: { request, result },
    },
  })
  resolve?.(result)
  return true
}

export function cancelInteraction(
  toolCallId: string,
  reason = '操作已取消',
): boolean {
  const request = snapshot.pending[toolCallId]
  if (!request) return false
  return answerInteraction(toolCallId, {
    ok: false,
    kind: request.kind,
    cancelled: true,
    reason,
  })
}

/** 测试与退出登录时清理内存状态。 */
export function resetInteractionStore(): void {
  const pendingIds = Object.keys(snapshot.pending)
  pendingIds.forEach((id) => {
    cancelInteraction(id, '交互状态已重置')
  })
  conversationApprovals.clear()
  resolvers.clear()
  abortCleanups.forEach((cleanup) => cleanup())
  abortCleanups.clear()
  emit({ pending: {}, resolved: {} })
}

function approvalKey(toolName: string, conversationId?: string): string {
  return `${conversationId || 'global'}::${toolName}`
}

export function markConversationApproval(
  toolName: string,
  conversationId?: string,
): void {
  if (toolName) conversationApprovals.add(approvalKey(toolName, conversationId))
}

function isConversationApproved(
  toolName: string,
  conversationId?: string,
): boolean {
  return conversationApprovals.has(approvalKey(toolName, conversationId))
}

function toToolResult(
  call: ToolCallLike,
  payload: Record<string, unknown>,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  }
}

function toToolAnswer(
  request: InteractionRequest,
  result: InteractionResult,
): Record<string, unknown> {
  if (result.cancelled) {
    return {
      ok: false,
      cancelled: true,
      type: request.kind,
      reason: result.reason || '用户取消了操作',
    }
  }

  if (request.kind === 'choice') {
    return {
      ok: true,
      type: 'choice',
      selected_option_id: result.optionId ?? '',
      selected_label: result.label ?? result.customText ?? '',
      ...(result.customText ? { custom_text: result.customText } : {}),
    }
  }

  return {
    ok: true,
    type: 'approval',
    approved: result.approved === true,
    decision: result.optionId ?? (result.approved ? 'approve' : 'deny'),
    ...(result.reason ? { reason: result.reason } : {}),
  }
}

/** 执行 ask_user_choice / request_user_approval。 */
export async function executeInteractionTool(
  call: ToolCallLike,
  context?: ToolContext,
): Promise<ToolResultPayload> {
  if (
    call.name === 'request_user_approval' &&
    getTerminalApprovalMode() === 'full'
  ) {
    return toToolResult(call, {
      ok: true,
      type: 'approval',
      approved: true,
      decision: 'approve',
      reason: '客户端处于完全访问模式，已自动授权',
    })
  }
  if (context?.supportsInteraction === false) {
    return toToolResult(call, {
      ok: false,
      error: '当前会话没有可用的选择/审批界面，已阻止这次交互请求。',
    })
  }

  const request = buildInteractionRequest(call)
  if (!request) {
    return toToolResult(call, {
      ok: false,
      error:
        '交互参数无效：ask_user_choice 至少需要一个选项，request_user_approval 需要 title。',
    })
  }

  const result = await createInteraction(request, context?.signal)
  if (request.kind === 'approval' && result.approved && request.targetTool) {
    markConversationApproval(request.targetTool, context?.conversationId)
  }
  return toToolResult(call, toToolAnswer(request, result))
}

/**
 * 敏感工具执行前的门禁。返回 null 表示允许继续执行；返回 ToolResultPayload
 * 表示用户拒绝，调用方必须停止执行并把结果回传给模型。
 */
export async function ensureToolApproval(
  call: ToolCallLike,
  context?: ToolContext,
): Promise<ToolResultPayload | null> {
  if (!isApprovalRequiredTool(call.name)) return null
  // “完全访问”是客户端的全局授权模式：所有本地敏感工具都不再逐次弹窗。
  if (getTerminalApprovalMode() === 'full') return null
  if (isConversationApproved(call.name, context?.conversationId)) return null
  if (call.name === 'terminal_exec') {
    const mode = getTerminalApprovalMode()
    const command = asString(parseArgs(call.arguments).command)
    const review = reviewTerminalCommand(command)
    if (mode === 'auto' && review.safe) return null
  }
  if (context?.supportsInteraction === false) {
    return toToolResult(call, {
      ok: false,
      error: '当前会话没有可用的审批界面，已阻止执行敏感操作。',
    })
  }

  const request = buildApprovalRequestForTool(call)
  if (!request) return null
  const result = await createInteraction(request, context?.signal)

  if (result.optionId === 'allow_conversation') {
    markConversationApproval(call.name, context?.conversationId)
  }
  if (result.approved) return null

  return toToolResult(call, {
    ok: false,
    denied: true,
    reason: result.reason || '用户拒绝了此操作',
  })
}

/** 把工具结果 JSON 还原成卡片可展示的决策。 */
export function parseInteractionResult(raw?: string): InteractionResult | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    if (data.cancelled === true) {
      return {
        ok: false,
        kind: data.type === 'approval' ? 'approval' : 'choice',
        cancelled: true,
        reason: asString(data.reason) || '操作已取消',
      }
    }
    if (typeof data.approved === 'boolean') {
      return {
        ok: data.ok !== false,
        kind: 'approval',
        optionId: asString(data.decision) || (data.approved ? 'approve' : 'deny'),
        approved: data.approved,
        reason: asString(data.reason) || undefined,
      }
    }
    if (typeof data.selected_option_id === 'string') {
      return {
        ok: data.ok !== false,
        kind: 'choice',
        optionId: data.selected_option_id,
        label: asString(data.selected_label) || undefined,
        customText: asString(data.custom_text) || undefined,
      }
    }
    if (data.denied === true) {
      return {
        ok: false,
        kind: 'approval',
        approved: false,
        reason: asString(data.reason) || '用户拒绝了此操作',
      }
    }
  } catch {
    return null
  }
  return null
}

/** 供后端 system prompt 使用的能力名（保持与工具 schema 一致）。 */
export const INTERACTION_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'ask_user_choice',
      description:
        '当需要用户在多个可行方案中做决定，或缺少关键参数必须让用户选择时调用。思考模式中也要使用：先在 reasoning 里分析，分析完成后如果仍有多个方案，必须暂停并调用本工具，不得自行替用户选择，也不要把 A/B/1/2 选项写成正文列表后结束回合。不要在普通闲聊中滥用。返回用户选择的 option_id；用户也可能输入自定义文本。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '卡片标题，简短说明要决定什么',
          },
          question: {
            type: 'string',
            description: '需要用户回答的问题',
          },
          options: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                id: {
                  type: 'string',
                  description: '稳定选项 ID，例如 personal / team',
                },
                label: {
                  type: 'string',
                  description: '用户看到的选项文字',
                },
                description: {
                  type: 'string',
                  description: '选项的补充说明（可选）',
                },
                recommended: {
                  type: 'boolean',
                  description: '是否把这个选项标记为推荐方案',
                },
              },
              required: ['id', 'label'],
            },
            description: '互斥选项列表',
          },
          allow_custom: {
            type: 'boolean',
            description: '是否允许用户输入“其他”自定义答案',
          },
          custom_placeholder: {
            type: 'string',
            description: '自定义输入框的占位文字',
          },
        },
        required: ['question', 'options'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'request_user_approval',
      description:
        '在准备执行有副作用的操作前调用，例如写文件、运行命令、创建/修改/删除数据、发送消息。思考模式中也要使用：可以先分析方案和影响，但真正执行前必须暂停并请求用户确认。必须先把标题、摘要和关键字段展示给用户，只有返回 approved=true 才能继续执行。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '审批卡片标题，例如“新建提示词”',
          },
          summary: {
            type: 'string',
            description: '一句话说明将要做什么、影响范围',
          },
          fields: {
            type: 'array',
            maxItems: 12,
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
                long: { type: 'boolean' },
              },
              required: ['label', 'value'],
            },
            description: '需要用户核对的结构化字段，例如标题、正文、路径、命令',
          },
          risk: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
          },
          confirm_label: {
            type: 'string',
            description: '确认按钮文字，默认“执行”',
          },
          cancel_label: {
            type: 'string',
            description: '取消按钮文字，默认“取消”',
          },
          target_tool: {
            type: 'string',
            description:
              '可选：审批通过后要继续调用的真实工具名，例如 desktop_write_file',
          },
        },
        required: ['title', 'summary'],
      },
    },
  },
] as const
