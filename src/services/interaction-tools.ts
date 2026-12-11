import { useSyncExternalStore } from 'react'

import type { ToolResultPayload } from '@/services/api/client-chat'
import { isConversationMaxPermission } from '@/services/conversation-max-permission'
import { reviewTerminalCommand } from '@/services/terminal-command-review'
import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'
import { sendMessageNotification } from '@/services/notification'
import { getActiveConversationUuid } from '@/utils/active-conversation'
import { isVirtualLifeComputerAwarenessEnabled } from '@/services/virtual-life-computer-awareness'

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
  /** Conversation that owns the suspended tool call. */
  conversationId?: string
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
  /** 由「完全访问 / 最大权限」自动批准，没有经过用户点击 */
  auto?: boolean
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
  'desktop_open_path',
  'desktop_read_file',
  'desktop_act',
  'desktop_focus',
  'desktop_control_start',
  'desktop_control_stop',
  'wechat_gateway_send',
  'terminal_exec',
  'run_script',
  'run_server_script',
  'run_skill_script',
  'run_as_admin',
  'computer_use',
  'browser_eval',
  'create_client_skill',
  'manage_client_skill',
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
/**
 * 通用确认卡：名单里登记了「需要审批」但没写专门卡片的工具，用它兜底。
 *
 * APPROVAL_REQUIRED_TOOL_NAMES 列了二十来个工具，buildApprovalRequestForTool
 * 实际只写了九张卡。其余（run_script、run_as_admin、run_server_script、
 * computer_use、browser_eval、desktop_act……）在手动模式下走到这里时
 * 拿到 null，直接放行——名单成了愿望清单。少写一个分支不该等于免审。
 */
function genericApprovalRequest(call: ToolCallLike): InteractionRequest {
  let preview = ''
  try {
    preview = JSON.stringify(parseArgs(call.arguments)).slice(0, 800)
  } catch {
    preview = String(call.arguments ?? '').slice(0, 800)
  }
  return {
    id: `approval-${call.tool_call_id}`,
    toolCallId: call.tool_call_id,
    toolName: call.name,
    kind: 'approval',
    title: `允许执行 ${call.name}？`,
    summary: '这个操作会在这台机器或服务器上产生实际效果，确认后立即执行。',
    fields: [{ label: '参数', value: preview || '（无参数）', long: true }],
    options: [
      { id: 'allow_once', label: '允许一次', tone: 'primary' },
      { id: 'allow_conversation', label: '本对话内都允许', tone: 'default' },
      { id: 'deny', label: '拒绝', tone: 'danger' },
    ],
    allowCustom: false,
    risk: 'high',
    createdAt: Date.now(),
  }
}

/**
 * 服务器脚本里的写操作检测。
 *
 * 卡片上光贴代码没用：一屏几十行 PHP，用户看不出哪一句在改数据。
 * 这里按运行时扫一遍常见的写路径，命中就在卡片顶部标出来。
 *
 * 扫不到不等于安全——DB::raw 拼出来的 SQL、动态方法名都能绕过去。
 * 它只负责把最显眼的那几类顶到明面上，让用户知道自己在批的是什么。
 */
function detectServerWrites(code: string, runtime: string): string[] {
  const text = String(code ?? '')
  if (text.trim() === '') return []
  const hits: string[] = []
  const add = (label: string, pattern: RegExp) => {
    if (pattern.test(text) && !hits.includes(label)) hits.push(label)
  }

  add('SQL 写入（INSERT/UPDATE/DELETE）', /\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i)
  add('DDL（DROP/TRUNCATE/ALTER）', /\b(?:DROP\s+TABLE|TRUNCATE\s+TABLE|ALTER\s+TABLE)\b/i)
  add(
    'Eloquent / 查询构造器写库',
    /->\s*(?:save|update|insert|insertOrIgnore|updateOrInsert|upsert|delete|forceDelete|truncate|create|firstOrCreate|updateOrCreate)\s*\(/i,
  )
  add(
    'DB 门面直接写库',
    /DB\s*::\s*(?:statement|update|insert|delete|unprepared|affectingStatement)\s*\(/i,
  )
  add('文件写入或删除', /\b(?:unlink|file_put_contents|fwrite|rmdir|mkdir|rename)\s*\(/i)
  add('Node 文件写入或删除', /fs(?:\.promises)?\s*\.\s*(?:writeFile|appendFile|unlink|rm|rmdir|rename|mkdir|writeFileSync)\s*\(/i)
  add('外部命令', /\b(?:child_process|execSync|spawnSync|shell_exec|passthru|proc_open|popen)\b/i)

  if (runtime === 'shell') {
    add('Shell 删除或移动', /(?:^|\n)\s*(?:rm|rmdir|mv|dd|chmod|chown)\s+/i)
    add('Shell 重定向写入', />>?\s*[^\s>|]+/)
  }

  return hits
}

export function buildApprovalRequestForTool(
  call: ToolCallLike,
): InteractionRequest | null {
  const args = parseArgs(call.arguments)
  const toolCallId = call.tool_call_id || `approval-${Date.now()}`

  if (call.name === 'run_server_script') {
    const runtime = asString(args.runtime) || 'php'
    const code = String(args.code ?? '')
    const preview = code.length > 1800 ? `${code.slice(0, 1800)}\n…（仅预览）` : code
    const writes = detectServerWrites(code, runtime)
    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '在服务器上执行脚本？',
      summary: writes.length
        ? `这段脚本会改动线上数据或文件：${writes.join('、')}。它跑在应用服务器上，不是你这台电脑。`
        : '这段脚本跑在应用服务器上（工作目录是项目根），不是你这台电脑。',
      fields: [
        { label: '运行时', value: runtime },
        {
          label: '写操作',
          value: writes.length ? `检测到：${writes.join('、')}` : '未检测到（可能是纯查询，也可能被动态拼装绕过）',
        },
        { label: '脚本预览', value: preview || '（空脚本）', long: true },
      ],
      options: [
        {
          id: 'allow_once',
          label: writes.length ? '确认执行（会改数据）' : '执行',
          tone: 'primary',
        },
        { id: 'deny', label: '取消', tone: 'danger' },
      ],
      allowCustom: false,
      risk: writes.length ? 'high' : 'medium',
      createdAt: Date.now(),
    }
  }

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

  if (call.name === 'manage_client_skill') {
    const action = asString(args.action).toLowerCase()
    const body = asString(args.body)
    const preview =
      body.length > 1200 ? `${body.slice(0, 1200)}\n…（仅预览）` : body

    if (action === 'delete') {
      return {
        id: `approval-${toolCallId}`,
        toolCallId,
        toolName: call.name,
        kind: 'approval',
        title: '删除 Skill',
        summary: '确认后会删除这个 Skill，本地安装目录里的副本也会一起删除。',
        fields: [
          { label: 'Skill ID', value: asString(args.skill_id) || '（未指定）' },
        ],
        options: [
          { id: 'allow_once', label: '删除 Skill', tone: 'danger' },
          { id: 'deny', label: '不删', tone: 'primary' },
        ],
        allowCustom: false,
        risk: 'high',
        createdAt: Date.now(),
      }
    }

    const changed = [
      asString(args.name) ? '名称' : '',
      asString(args.description) ? '说明' : '',
      body ? '正文' : '',
      Array.isArray(args.allowed_tools) ? '所需工具' : '',
      asString(args.category) ? '分类' : '',
      asString(args.version) ? '版本' : '',
      Array.isArray(args.tags) ? '标签' : '',
    ].filter(Boolean)

    return {
      id: `approval-${toolCallId}`,
      toolCallId,
      toolName: call.name,
      kind: 'approval',
      title: '修改 Skill',
      summary: '确认后会用新内容覆盖这个 Skill，本地副本同步更新。',
      fields: [
        { label: 'Skill ID', value: asString(args.skill_id) || '（未指定）' },
        { label: '改动项', value: changed.join('、') || '（无改动）' },
        { label: '新名称', value: asString(args.name) || '—' },
        { label: '新说明', value: asString(args.description) || '—' },
        { label: '正文预览', value: preview || '—', long: true },
      ],
      options: [
        { id: 'allow_once', label: '保存修改', tone: 'primary' },
        { id: 'deny', label: '取消', tone: 'danger' },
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

    if (request.kind === 'choice') {
      const focused = typeof document !== 'undefined' && document.hasFocus()
      const viewingSameConversation =
        focused &&
        Boolean(request.conversationId) &&
        getActiveConversationUuid() === request.conversationId
      if (!viewingSameConversation) {
        const optionSummary = request.options
          .map((option) => option.label)
          .join(' / ')
        void sendMessageNotification(
          {
            title: '模型需要你选择',
            body: [request.question || request.title, optionSummary]
              .filter(Boolean)
              .join('\n'),
            source: '等待你的决定',
            route: '/dialogue',
            conversationId: request.conversationId,
            interactionId: request.toolCallId,
          },
          {
            force: true,
            inAppOnly: focused,
            alsoInApp: !focused,
            persistent: true,
          },
        )
      }
    }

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
  if (typeof window !== 'undefined' && request.kind === 'choice') {
    window.dispatchEvent(
      new CustomEvent('interaction-notice-resolved', {
        detail: { toolCallId },
      }),
    )
  }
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

/** 把卡片选择序列化为后端可继续执行的 tool result。 */
export function serializeInteractionResult(
  request: InteractionRequest,
  result: InteractionResult,
): string {
  return JSON.stringify(toToolAnswer(request, result))
}

/** 执行 ask_user_choice / request_user_approval。 */
export async function executeInteractionTool(
  call: ToolCallLike,
  context?: ToolContext,
): Promise<ToolResultPayload> {
  if (
    call.name === 'request_user_approval' &&
    (getTerminalApprovalMode() === 'full' ||
      isConversationMaxPermission(context?.conversationId))
  ) {
    return toToolResult(call, {
      ok: true,
      type: 'approval',
      approved: true,
      decision: 'approve',
      // 自动批准不留审批卡：结果里带标记，前端据此直接隐藏卡片
      auto: true,
      reason: isConversationMaxPermission(context?.conversationId)
        ? '当前对话已授予最大权限，已自动授权'
        : '客户端处于最大权限模式，已自动授权',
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
  request.conversationId = context?.conversationId

  const result = await createInteraction(request, context?.signal)
  if (request.kind === 'approval' && result.approved && request.targetTool) {
    markConversationApproval(request.targetTool, context?.conversationId)
  }
  return toToolResult(call, toToolAnswer(request, result))
}

/**
 * 不论「手动 / 自动 / 最大权限」都必须人工确认的工具。
 *
 * run_server_script 跑在应用服务器上，工作目录就是项目根，php 运行时能直接用
 * DB::、config()、storage_path()。它动的不是用户这台机器，是线上数据。
 * 「最大权限」这一档的用意是「本机操作不再逐次弹窗」（见 terminal-approval-mode
 * 的选项说明），不该把服务端也一起放出去。一个提示注入就能让它改积分、删记录。
 */
const ALWAYS_CONFIRM_TOOL_NAMES = new Set(['run_server_script'])

/**
 * 敏感工具执行前的门禁。返回 null 表示允许继续执行；返回 ToolResultPayload
 * 表示用户拒绝，调用方必须停止执行并把结果回传给模型。
 */
export async function ensureToolApproval(
  call: ToolCallLike,
  context?: ToolContext,
): Promise<ToolResultPayload | null> {
  if (!isApprovalRequiredTool(call.name)) return null
  /*
   * 完全访问优先。
   *
   * 以前 full 模式的短路被写成 `if (!mustConfirm && ... === 'full')`，
   * 而「允许访问电脑」一开，mustConfirm 就恒为真，短路永远进不去，
   * 于是 full 模式下 desktop_control_start、desktop_act 这些仍然逐条弹卡
   * （会话里出现过 7 连弹，用户以为授权没生效）。
   *
   * 现在把「完全访问」提到最前面判断：它本身就是用户明确做过的会话级授权，
   * 不该再被下层开关否决。唯一的例外是 run_server_script——它跑在应用服务器上、
   * 能改线上数据，仍然必须逐次确认。
   */
  const fullPermission =
    getTerminalApprovalMode() === 'full' ||
    isConversationMaxPermission(context?.conversationId)
  if (fullPermission && !ALWAYS_CONFIRM_TOOL_NAMES.has(call.name)) {
    return null
  }

  const computerAccessEnabled = isVirtualLifeComputerAwarenessEnabled(
    context?.conversationId,
  )
  const terminalReview =
    call.name === 'terminal_exec'
      ? reviewTerminalCommand(asString(parseArgs(call.arguments).command))
      : null
  const terminalCanRunReadOnly =
    terminalReview?.safe === true
  const writeMustConfirm =
    computerAccessEnabled &&
    (call.name === 'desktop_write_file' ||
      (call.name === 'terminal_exec' && !terminalCanRunReadOnly))
  const mustConfirm =
    ALWAYS_CONFIRM_TOOL_NAMES.has(call.name) ||
    computerAccessEnabled &&
      call.name !== 'desktop_read_file' &&
      (call.name !== 'terminal_exec' || !terminalCanRunReadOnly)
  /*
   * 「允许访问电脑」已经是一次明确、会话级的总授权。
   * 读取文件与只读命令不再逐条打断；写入、删除和脚本仍然继续走审批。
   */
  if (!mustConfirm && computerAccessEnabled && call.name === 'desktop_read_file') {
    return null
  }
  if (!mustConfirm && isConversationApproved(call.name, context?.conversationId)) return null
  if (call.name === 'terminal_exec') {
    const mode = getTerminalApprovalMode()
    if (computerAccessEnabled && terminalReview?.safe) return null
    if (mode === 'auto' && terminalReview?.safe) return null
  }
  if (context?.supportsInteraction === false) {
    return toToolResult(call, {
      ok: false,
      error: '当前会话没有可用的审批界面，已阻止执行敏感操作。',
    })
  }

  const request = buildApprovalRequestForTool(call) ?? genericApprovalRequest(call)
  if (writeMustConfirm) {
    // 写入必须逐次确认，不提供“本对话内一直允许”的绕过选项。
    request.options = request.options.filter(
      (option) => option.id !== 'allow_conversation',
    )
  }
  request.conversationId = context?.conversationId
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
        auto: data.auto === true,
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
