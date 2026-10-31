import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Bot, Check, Image, Loader2, Paperclip, Sparkles, Square, X } from 'lucide-react'
import { ScrollArea } from '@/layout'
import Editor from '@/components/editor/Editor'
import { Switch } from '@/components/ui/switch'
import { useChatStream } from '@/pages/dialogue/hooks/useChatStream'
import { useAutoScroll } from '@/pages/dialogue/hooks/useAutoScroll'
import { formatTime, formatTimeSeparator } from '@/pages/dialogue/utils/format'
import MessageBubble from '@/pages/dialogue/components/MessageBubble'
import FunctionChips from '@/pages/dialogue/components/FunctionChips'
import TimeSeparator from '@/pages/dialogue/components/TimeSeparator'
import GroupChatPanel from '@/components/groups/GroupChatPanel'
import BrowserSidebar, { type BrowserControlApi } from '@/components/browser-sidebar'
import BrowserToggleButton from '@/components/local-tools/BrowserToggleButton'
import { ackBatchProactive } from '@/services/api/client-proactive'
import { normalizeBrowserUrl, registerBrowserCallbacks } from '@/services/browser-tools'
import { getMySkills, type Skill } from '@/services/api/client-characters'
import { attachUrl } from '@/utils/attach'

import { loadSelection, saveSelectionRaw, type AiSelection } from '@/services/ai-selection'
import { message } from '@/components/ui/message'
import { useProactiveMessages } from './hooks/useProactiveMessages'
import { useAgentMemory } from './hooks/useAgentMemory'
import { useHermesMemory } from './hooks/useHermesMemory'
import { tickTurn, distillSoul } from '@/services/soul-distill'
import { agentSoulKey } from '@/services/agent-memory'
import type { ChatOptions, FunctionChip, ToolRecord } from '@/pages/dialogue/types'
import { fetchHistoryPage, toViews } from './history'
import { createStreamReducer } from '@/pages/dialogue/utils/sse-reducer'
import { getBrowserState, saveBrowserState } from './browserState'
import { DEFAULT_OPTIONS, type ChatPanelProps } from './types'
import { getAgentInfo, type SSEPayload } from '@/services/api/client-chat'
import { useAuthStore } from '@/stores/authStore'
import { getClientToken } from '@/services/api'
import {
  syncClientReplyToWechat,
  WECHAT_STREAM_EVENT,
  WECHAT_STREAM_END,
} from '@/services/wechat-sync'
import {
  wechatStreamBufferConsume,
  wechatStreamBufferActive,
  wechatStreamBufferCleanup,
} from '@/services/wechat-sync'

/** 微信式时间分隔阈值：相邻消息间隔超过 5 分钟显示时间条 */
const TIME_SEPARATOR_MS = 5 * 60 * 1000
/** 单个附件发送给模型的内容上限 */
const MAX_ATTACHMENT_CHARS = 20_000
/** 一次发送所有附件内容的总上限 */
const MAX_TOTAL_ATTACHMENT_CHARS = 60_000

/** 上传/拖拽进来的待发送文件 */
interface ChatAttachment {
  id: string
  name: string
  path?: string
  size: number
  status: 'parsing' | 'ready' | 'error'
  content?: string
  error?: string
}

const TEXT_FILE_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'json', 'log', 'rtf', 'html', 'htm', 'xml',
])

function isTextFileName(name: string): boolean {
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : ''
  return TEXT_FILE_EXTENSIONS.has(ext)
}

/**
 * 通用对话面板（可跨页面复用）。
 *
 * 只需传入唯一会话 uuid，即可自动拉取该会话的历史对话、初始化流式对话流程。
 * 内置：对话历史展示（自动置底）、多行输入（Enter 发送 / Shift+Enter 换行）、
 * 思考模式开关（可折叠展示推理过程）、流式逐字渲染、本地工具（Function Calling）。
 *
 * 会话隔离：每个 ChatPanel 实例内部持有独立的流式状态与 uuid，互不污染。
 */
export default function ChatPanel({
  uuid,
  groupMode = false,
  title = 'AI 对话',
  className = 'h-full',
  initialOptions,
  avatarText,
  agentAvatar,
  agentId,
  toolbar,
  onConversationsChanged,
  onConversationRead,
  agentName,
  initialMessage,
  onTurnComplete,
  onConversationCreated,
  onGroupDeleted,
}: ChatPanelProps) {
  // 输入
  const [input, setInput] = useState('')
  const [clearSignal, setClearSignal] = useState(0)
  const [focusSignal, setFocusSignal] = useState(1)
  /** 图片生成模式：选中后输入描述，回车发送时才生成图片 */
  const [imageGenMode, setImageGenMode] = useState(false)
  /** 待发送的文件附件（拖拽 / 上传 / 路径解析统一进入这里） */
  const [attachments, setAttachments] = useState<ChatAttachment[]>([])
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragDepthRef = useRef(0)

  /** 添加一个文件并异步解析内容 */
  const addAttachment = useCallback(async (file: File) => {
    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const path = window.fileTools?.getPathForFile(file) ?? ''
    setAttachments((prev) => [
      ...prev,
      { id, name: file.name, path: path || undefined, size: file.size, status: 'parsing' },
    ])

    try {
      let content = ''
      if (path) {
        const res = await window.desktopTools?.tool('desktop_parse_document', { path })
        if (!res?.ok) throw new Error(res?.error ?? '文件解析失败')
        content = String((res.data as { content?: string } | undefined)?.content ?? '')
      } else if (isTextFileName(file.name)) {
        content = await file.text()
      } else {
        throw new Error('当前环境仅支持文本文件，请使用桌面客户端解析 PDF/Word/Excel')
      }
      if (!content.trim()) throw new Error('未能从文件中提取到文本内容')
      setAttachments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: 'ready', content } : a)),
      )
    } catch (err) {
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === id
            ? { ...a, status: 'error', error: err instanceof Error ? err.message : String(err) }
            : a,
        ),
      )
    }
  }, [])

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
  }, [])

  const handleFilesPicked = useCallback(
    (files: FileList | null) => {
      if (!files) return
      for (const file of Array.from(files)) {
        void addAttachment(file)
      }
    },
    [addAttachment],
  )

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    dragDepthRef.current -= 1
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0
      setDragging(false)
    }
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      dragDepthRef.current = 0
      setDragging(false)
      handleFilesPicked(e.dataTransfer.files)
    },
    [handleFilesPicked],
  )

  // 思考过程折叠状态
  const [expandedReasoning, setExpandedReasoning] = useState<Set<string>>(new Set())
  const toggleReasoning = useCallback((id: string) => {
    setExpandedReasoning((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // 功能开关（默认：思考模式开，其余关）
  const [options, setOptions] = useState<ChatOptions>({
    ...DEFAULT_OPTIONS,
    ...initialOptions,
  })

  // 智能体灵魂（SOUL.md）：加载角色人设快照（空时自动从 agent 详情初始化）
  const { agentMemoryRef } = useAgentMemory(agentName, agentId)

  // Hermes 记忆：自动提炼关键事实
  const hermes = useHermesMemory({ conversationUuid: uuid })

  // 合并 onSendComplete：Hermes 事实提炼 + 外部统计回调
  const handleSendComplete = useCallback(
    (userText: string, aiResponse: string) => {
      setFocusSignal((value) => value + 1)
      console.log('[Hermes] handleSendComplete 触发, 用户消息长度:', userText.length, 'AI回复长度:', aiResponse.length)
      // 记忆提炼放到下一帧空闲执行，避免回复完成后立刻抢占渲染主线程
      setTimeout(() => {
        void hermes.learn(userText, aiResponse)
      }, 0)
      // Soul 提炼：每 20 轮自动用模型提炼人设覆写 soul.md
      const soulKey = agentSoulKey(agentId, agentName)
      if (soulKey && tickTurn(soulKey)) {
        const conversation = `用户：${userText}\nAI：${aiResponse}`
        void distillSoul(soulKey, conversation, {
          agentId,
          conversationId: uuid,
        })
      }
      // 客户端触发的一轮对话：若当前会话绑定了微信用户，将 AI 回复回发到微信对话
      if (uuid) {
        void syncClientReplyToWechat(uuid, aiResponse)
      }
      onTurnComplete?.(userText, aiResponse)
    },
    [uuid, hermes, onTurnComplete, agentId, agentName],
  )

  // 切换 ConversationList 会复用 ChatPanel 实例，主动触发当前输入框聚焦。
  useEffect(() => {
    setFocusSignal((value) => value + 1)
  }, [uuid])

  // 选择配置（角色/剧情/工具，localStorage 持久化，随对话注入 agent_id/skill_ids）
  const [selection, setSelection] = useState<AiSelection>(() => loadSelection())

  // ── 角色信息（props 优先 → 接口兜底） ──
  const [resolvedAgentName, setResolvedAgentName] = useState(agentName ?? '')
  const [resolvedAgentAvatar, setResolvedAgentAvatar] = useState(agentAvatar ?? '')

  /**
   * 角色头像与名称：props 有值直接用，否则调接口兜底（页面刷新后 props 丢失场景）。
   * agentId 优先取外部传入，缺省回退到本地选择记录。
   * 同时将 agent-info 返回的 uuid 注入 chat 流（后续 chat 请求必须携带此 uuid）。
   */
  const [agentInfoReady, setAgentInfoReady] = useState(false)
  /** agent-info（/client/chat/agent-info）返回的真实会话 uuid：新会话由后端创建后回填 */
  const agentResolvedUuidRef = useRef('')
  const effectiveAgentId = agentId ?? selection.agentId
  useEffect(() => {
    // 群聊模式：不走 agent-info（群聊 uuid 在群表，agentInfo 查不到会 404），由 GroupChatPanel 自行加载
    if (groupMode) {
      setAgentInfoReady(true)
      return
    }
    // 会话切换时先重置，等待当前会话的 agent-info 加载完成
    agentResolvedUuidRef.current = ''
    if (agentName || agentAvatar) {
      setResolvedAgentName(agentName ?? '')
      setResolvedAgentAvatar(agentAvatar ?? '')
      agentResolvedUuidRef.current = uuid
      setAgentInfoReady(true)
      return
    }
    if (!uuid && !effectiveAgentId) {
      setAgentInfoReady(true)
      return
    }
    let cancelled = false
    getAgentInfo(uuid, effectiveAgentId)
      .then((res) => {
        if (cancelled) return
        setResolvedAgentName(res.data.agent_name)
        setResolvedAgentAvatar(res.data.agent_icon)
        // 将 agent-info 返回的 uuid 注入 chat 会话流，确保后续 chat 请求携带正确的 conversation_id
        if (res.data.uuid) {
          agentResolvedUuidRef.current = res.data.uuid
          chat.conversationIdRef.current = res.data.uuid
        }
        setAgentInfoReady(true)
      })
      .catch(() => {
        /* 静默失败，回退标题首字符头像；历史/未读确认仍按传入 uuid 兜底 */
        if (!cancelled) {
          agentResolvedUuidRef.current = uuid
          setAgentInfoReady(true)
        }
      })
    return () => { cancelled = true }
    // chat 引用稳定，无需加入 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uuid, effectiveAgentId, agentName, agentAvatar, groupMode])

  // ── 登录用户信息（从 store 读取，AuthGuard 已统一获取，避免重复请求） ──
  const authUserInfo = useAuthStore((s) => s.userInfo)
  const fetchUserInfo = useAuthStore((s) => s.fetchUserInfo)

  // 兜底：已登录且 store 中还没有用户信息时触发一次获取；未登录不请求
  useEffect(() => {
    if (!authUserInfo && getClientToken()) {
      void fetchUserInfo()
    }
  }, [authUserInfo, fetchUserInfo])

  const userAvatar = authUserInfo?.avatar || authUserInfo?.user_pic || ''
  const userName = authUserInfo?.user_nickname || '用户'

  const [slashOpen, setSlashOpen] = useState(false)
  const [slashTab, setSlashTab] = useState<'agents' | 'scenes' | 'skills'>('agents')
  const [slashSkillsOnly, setSlashSkillsOnly] = useState(false)
  const [slashSkills, setSlashSkills] = useState<Skill[]>([])

  /**
   * 懒加载技能候选列表：只列出「当前用户已安装且已启用」的技能。
   *
   * 说明：技能市场（/client/skills）是全量列表，对话里不应直接可选——
   * 用户必须先在「工具」页安装，安装并启用后才会出现在这里，避免选到未安装的技能。
   * 仅在菜单首次打开时请求，避免每个 ChatPanel 挂载即拉接口。
   */
  const slashLoadedRef = useRef(false)
  const slashMenuRef = useRef<HTMLDivElement>(null)
  const loadSlashData = useCallback(async () => {
    if (slashLoadedRef.current) return
    slashLoadedRef.current = true
    const sRes = await getMySkills().catch(() => null)
    const installed = sRes?.data?.data ?? []
    // InstalledSkill(skill_id/name/category/remark/is_enabled) → Skill 形态，供选择列表复用
    setSlashSkills(
      installed
        .filter((s) => s.is_enabled)
        .map((s) => ({
          id: s.skill_id,
          name: s.name,
          category: s.category,
          remark: s.remark,
        })) as Skill[],
    )
  }, [])

  // 输入以 / 开头时弹出选择菜单
  useEffect(() => {
    setSlashOpen(input.startsWith('/'))
    if (!input.startsWith('/')) setSlashSkillsOnly(false)
  }, [input])

  // 菜单打开时才加载候选列表
  useEffect(() => {
    if (slashOpen) void loadSlashData()
    else setSlashSkillsOnly(false)
  }, [slashOpen, loadSlashData])

  // 点击菜单外部关闭
  useEffect(() => {
    if (!slashOpen) return
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (slashMenuRef.current?.contains(target)) return
      if (target.closest('[data-slash-trigger]')) return
      setSlashOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [slashOpen])

  /** 切换工具（多选，注入 skill_ids） */
  const toggleSlashSkill = (skill: Skill) => {
    setSelection((prev) => {
      const active = prev.skillIds.includes(skill.id)
      const skillIds = active
        ? prev.skillIds.filter((id) => id !== skill.id)
        : [...prev.skillIds, skill.id]
      const skillNames = active
        ? prev.skillNames.filter((n) => n !== skill.name)
        : [...prev.skillNames, skill.name]
      return saveSelectionRaw({ ...prev, skillIds, skillNames })
    })
  }

  // 流式对话（uuid 固定绑定当前会话）
  const chat = useChatStream({
    options,
    onConversationsChanged,
    onSendComplete: handleSendComplete,
    skillIds: selection.skillIds,
    // 已有会话以会话自身绑定的角色为准；仅新会话回退到本地全局角色选择
    agentId: effectiveAgentId,
    agentName: resolvedAgentName || undefined,
    agentAvatar: resolvedAgentAvatar || undefined,
    conversationUuid: uuid,
    clientSoulRef: agentMemoryRef,
    // 新对话等场景下 agent-info 拿不到角色信息时，用 SSE start 事件下发的 agent 信息兜底
    onAgentInfo: (info) => {
      if (info.name) setResolvedAgentName(info.name)
      if (info.icon) setResolvedAgentAvatar(info.icon)
    },
  })

  // 主动消息（开关 + 轮询 + 全局事件接收）
  const proactive = useProactiveMessages({
    activeUuid: uuid,
    setMessages: chat.setMessages,
    onAcked: onConversationsChanged,
    onConversationRead,
  })

  // ── 微信实时流式显示（WechatMessageRouter 转发 /client/chat SSE 事件）──
  // 用户正打开该会话时，把微信触发的流式对话实时合成为气泡（逐字 / 工具条 /
  // 分段气泡），体验与 App 内普通对话一致；未打开该会话时不消费，结束后的
  // wechat-message 广播 + 历史接口负责落库展示。
  const wechatReducerRef = useRef(createStreamReducer())
  /** 最近一次微信实时流的用户消息文本（end 事件记录，用于跳过最终整段重复 append） */
  const wechatLiveUserRef = useRef('')
  const wechatPendingRef = useRef<Array<{ event: string; payload: SSEPayload }>>([])
  const wechatFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 60ms 节流落盘（与 App 内流式一致）：合并同一 message_index 的连续 chunk，降低渲染频率
  const flushWechatStream = useCallback(() => {
    if (wechatFlushTimerRef.current) {
      clearTimeout(wechatFlushTimerRef.current)
      wechatFlushTimerRef.current = null
    }
    const events = wechatPendingRef.current
    if (events.length === 0) return
    wechatPendingRef.current = []
    const reducer = wechatReducerRef.current
    const merged: Array<{ event: string; payload: SSEPayload }> = []
    for (const e of events) {
      const prev = merged[merged.length - 1]
      if (
        e.event === 'chunk' &&
        prev?.event === 'chunk' &&
        prev.payload.message_index === e.payload.message_index
      ) {
        prev.payload = {
          ...prev.payload,
          content: String(prev.payload.content ?? '') + String(e.payload.content ?? ''),
        }
        continue
      }
      merged.push({ event: e.event, payload: { ...e.payload } })
    }
    chat.setMessages((prev) =>
      merged.reduce((acc, e) => reducer.reduce(acc, e.event, e.payload), prev),
    )
  }, [chat.setMessages])

  // 会话切换：重置微信流式状态（reducer 闭包 / 已展示标记 / 未落盘队列）
  useEffect(() => {
    wechatReducerRef.current = createStreamReducer()
    wechatLiveUserRef.current = ''
    wechatPendingRef.current = []
    if (wechatFlushTimerRef.current) {
      clearTimeout(wechatFlushTimerRef.current)
      wechatFlushTimerRef.current = null
    }

    // 回放缓冲：会话切换前已有微信流式事件（竞态：stream 先于 ChatPanel 切换 uuid）
    if (uuid) {
      const buffered = wechatStreamBufferConsume(uuid)
      if (buffered) {
        const reducer = wechatReducerRef.current
        // 先追加用户消息气泡（若有）
        if (buffered.userContent) {
          const userId = `wechat-buf-${Date.now()}-user`
          chat.setMessages((prev) => {
            const existsByContent = prev.some(
              (m) => m.role === 'user' && m.content === buffered.userContent,
            )
            if (existsByContent) return prev
            return [
              ...prev,
              {
                id: userId,
                role: 'user' as const,
                content: buffered.userContent,
                time: '',
                timestamp: Date.now(),
              },
            ]
          })
        }
        // 回放所有缓冲的 SSE 事件（chunk / reasoning / tool_call 等）
        chat.setMessages((prev) =>
          buffered.events.reduce(
            (acc, e) => reducer.reduce(acc, e.event, e.payload as SSEPayload),
            prev,
          ),
        )
        // 流已结束：立即关闭流式状态
        if (buffered.ended) {
          chat.setMessages((prev) => reducer.endStreaming(prev))
          wechatLiveUserRef.current = buffered.userContent
          wechatStreamBufferCleanup(uuid)
        }
      }
    }
  }, [uuid])

  useEffect(() => {
    if (!uuid) return
    const onStream = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { conversationUuid?: string; event?: string; payload?: SSEPayload }
        | undefined
      if (!detail || !detail.event || detail.conversationUuid !== uuid) return
      if (detail.payload) {
        wechatPendingRef.current.push({ event: detail.event, payload: detail.payload })
        if (!wechatFlushTimerRef.current) {
          wechatFlushTimerRef.current = setTimeout(flushWechatStream, 60)
        }
      }
    }
    const onEnd = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { conversationUuid?: string; userContent?: string; error?: string }
        | undefined
      if (!detail || detail.conversationUuid !== uuid) return
      // 先落盘尚未触发的流式增量，再结束所有微信流式气泡
      if (wechatPendingRef.current.length) flushWechatStream()
      if (detail.userContent) wechatLiveUserRef.current = detail.userContent
      const reducer = wechatReducerRef.current
      chat.setMessages((prev) => reducer.endStreaming(prev))
    }
    window.addEventListener(WECHAT_STREAM_EVENT, onStream)
    window.addEventListener(WECHAT_STREAM_END, onEnd)

    // 追赶缓冲：回放与事件监听注册之间可能有新事件入缓冲（竞态间隙）
    const gap = wechatStreamBufferConsume(uuid)
    if (gap) {
      for (const e of gap.events) {
        wechatPendingRef.current.push({ event: e.event, payload: e.payload as SSEPayload })
      }
      if (wechatPendingRef.current.length && !wechatFlushTimerRef.current) {
        wechatFlushTimerRef.current = setTimeout(flushWechatStream, 60)
      }
      if (gap.ended) {
        if (wechatPendingRef.current.length) flushWechatStream()
        const reducer = wechatReducerRef.current
        chat.setMessages((prev) => reducer.endStreaming(prev))
        wechatLiveUserRef.current = gap.userContent
        wechatStreamBufferCleanup(uuid)
      }
    }

    return () => {
      window.removeEventListener(WECHAT_STREAM_EVENT, onStream)
      window.removeEventListener(WECHAT_STREAM_END, onEnd)
      if (wechatFlushTimerRef.current) {
        clearTimeout(wechatFlushTimerRef.current)
        wechatFlushTimerRef.current = null
      }
    }
  }, [uuid, chat.setMessages, flushWechatStream])

  // 微信同步消息：当前正在查看该会话时，实时追加微信发来的消息与 AI 回复
  // （消息已由 WechatMessageRouter 落库到后端，此处仅做前端实时展示）
  useEffect(() => {
    if (!uuid) return
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | {
            id?: string | number
            userContent?: string
            replyContent?: string
            conversationUuid?: string
          }
        | undefined
      if (!detail?.id) return
      if (detail.conversationUuid && detail.conversationUuid !== uuid) return

      const msgId = String(detail.id)
      chat.setMessages((prev) => {
        const next = [...prev]
        // 内容去重：历史接口可能已在 AI 回复落库后返回，同一轮消息会同时出现在
        // 历史与实时追加中（id 命名空间不同），此时按 角色+内容 判定避免重复展示。
        const existsByContent = (role: 'user' | 'assistant', content: string) =>
          prev.some((m) => m.role === role && m.content === content)
        // 幂等：用户消息与 AI 回复分开判断，允许同一轮先追加 user 再追加 reply
        if (
          detail.userContent &&
          !prev.some((m) => m.id === `${msgId}-user`) &&
          !existsByContent('user', detail.userContent)
        ) {
          next.push({
            id: `${msgId}-user`,
            role: 'user',
            content: detail.userContent,
            time: '',
            timestamp: Date.now(),
          })
        }
        // 若该轮微信回复已通过实时流逐字展示（stream-end 记录过 userContent），
        // 跳过最后的整段 append：分段气泡的每条 content 与完整回复都不相等，
        // 内容比对挡不住，需按"该轮已实时展示"判定。
        const liveShown =
          wechatLiveUserRef.current !== '' &&
          wechatLiveUserRef.current === detail.userContent
        if (
          detail.replyContent &&
          !liveShown &&
          !prev.some((m) => m.id === `${msgId}-reply`) &&
          !existsByContent('assistant', detail.replyContent)
        ) {
          next.push({
            id: `${msgId}-reply`,
            role: 'assistant',
            content: detail.replyContent,
            time: '',
            timestamp: Date.now(),
          })
        }
        return next
      })
    }
    window.addEventListener('wechat-message', handler)
    return () => window.removeEventListener('wechat-message', handler)
  }, [uuid, chat.setMessages])

  /** 前端打字机补帧完成后清除标记，避免历史/重渲染时再次播放 */
  const handleTypewriterDone = useCallback(
    (messageId: string) => {
      chat.setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, typewriter: false } : m)),
      )
    },
    [chat.setMessages],
  )

  /** 点击历史/实时消息里的“打开网页”工具条，重新在侧边栏打开对应链接 */
  const handleOpenToolLink = useCallback((tool: ToolRecord) => {
    if (tool.name !== 'open_webpage') return
    try {
      const args = JSON.parse(tool.args || '{}') as { url?: unknown }
      const raw = typeof args.url === 'string' ? args.url : ''
      const url = normalizeBrowserUrl(raw)
      if (url) {
        setBrowserUrl(url)
        setSidebarOpen(true)
      }
    } catch {
      /* 参数异常时忽略点击 */
    }
  }, [])

  // 侧边栏浏览器（open_webpage 工具）
  // 打开状态与当前 URL 按会话 uuid 缓存于内存：切换对话后可恢复，重启后回默认关闭
  const [sidebarOpen, setSidebarOpen] = useState(() => getBrowserState(uuid).open)
  // AI 使用浏览器工具时只后台挂载 webview，不自动展开侧边栏
  const [sidebarBackground, setSidebarBackground] = useState(false)
  const [browserUrl, setBrowserUrl] = useState(() => getBrowserState(uuid).url)
  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), [])
  /** 侧边栏 webview 控制接口（AI 浏览器操作工具：click/type/read/eval 等） */
  const browserControlRef = useRef<BrowserControlApi | null>(null)
  /** 上一次渲染时的会话 uuid，用于识别会话切换（切换对话时 ChatPanel 组件复用） */
  const prevUuidRef = useRef(uuid)

  // 会话切换：先把旧会话的侧边栏状态写回缓存，再恢复新会话缓存的状态
  useEffect(() => {
    if (prevUuidRef.current === uuid) {
      saveBrowserState(uuid, { open: sidebarOpen, url: browserUrl })
      return
    }
    saveBrowserState(prevUuidRef.current, { open: sidebarOpen, url: browserUrl })
    prevUuidRef.current = uuid
    const next = getBrowserState(uuid)
    setSidebarOpen(next.open)
    setBrowserUrl(next.url)
  }, [uuid, sidebarOpen, browserUrl])

  // 注入浏览器工具回调：AI 调用 open_webpage 时自动打开侧边栏 / 弹窗
  useEffect(() => {
    registerBrowserCallbacks({
      async sidebar(url: string) {
        // 不自动展开：后台挂载 webview 完成搜索/读取，用户需要时再手动打开侧边栏。
        setSidebarBackground(true)
        const startedAt = Date.now()
        while (!browserControlRef.current && Date.now() - startedAt < 15000) {
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        const control = browserControlRef.current
        if (!control) {
          throw new Error('侧边栏浏览器启动超时，请重试')
        }
        await control.open(url)
      },
      async popup(url: string) {
        const res = await window.browserView?.openPopup(url)
        if (!res?.ok) throw new Error(res?.error?.message ?? '打开弹出窗口失败')
      },
      // 浏览器操作工具（snapshot/click/type/read/eval）：侧边栏优先，弹窗走主进程 IPC
      async evalJs(script: string, options) {
        if (browserControlRef.current) {
          return browserControlRef.current.evalJs(script, options)
        }
        const res = await window.browserView?.evalJs?.(script)
        if (!res?.ok) throw new Error(res?.error?.message ?? '浏览器操作失败：请先打开网页')
        return res.data
      },
    })
    return () => registerBrowserCallbacks(null)
  }, [uuid])

  // 自动滚动
  const { viewportRef, setAutoScroll, scrollToBottom } = useAutoScroll([chat.messages])
  // autoScroll 开关同步到 useAutoScroll 内部状态
  useEffect(() => {
    setAutoScroll(options.autoScroll)
  }, [options.autoScroll, setAutoScroll])

  // ── 历史消息加载 ──
  // 初始为 true：挂载即有历史要加载，避免首帧闪现"暂无消息"
  const [historyLoading, setHistoryLoading] = useState(true)
  /** 当前列表之前是否还有更早消息 */
  const [historyHasMore, setHistoryHasMore] = useState(false)
  /** 正在向上加载更早历史 */
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false)
  const loadingMoreRef = useRef(false)
  /** 顶部哨兵：接近顶部时触发更早历史加载 */
  const historyTopSentinelRef = useRef<HTMLDivElement | null>(null)

  // 历史已加载标记（有消息时置 true，auto-send 检查此标记防止误触发）
  const historyLoadedRef = useRef(false)

  /**
   * onConversationCreated 会触发 URL 替换 → uuid 变化 → 本 effect 重跑。
   * 此时不应清空消息（流式消息正在展示），用 skipNextReloadRef 跳过本次重载。
   *
   * 设为 true → 下一次 effect 执行时跳过 clear + setHistoryMessages
   * effect 执行后立即重置为 false（不影响后续正常的会话切换）
   */
  const skipNextReloadRef = useRef(false)

  /**
   * 请求序号：每次 effect 执行递增，响应回来时比对。
   * 目的：防止 Strict Mode 双挂载 / 快速切换会话导致的过期响应污染状态
   */
  const historyRequestSeqRef = useRef(0)

  useEffect(() => {
    // 群聊模式：不加载单聊历史/未读（由 GroupChatPanel 自行加载群消息）
    if (groupMode) return
    // 绑定当前会话 uuid（后续 /chat 请求以此为 conversation_id）；
    // agent-info 已返回真实 uuid（新会话场景）时以其为准，避免被占位 uuid 覆盖
    chat.conversationIdRef.current = agentResolvedUuidRef.current || uuid
    chat.setError('')

    // URL 替换场景（onConversationCreated）→ 保留流式消息，跳过清空与历史覆盖
    const shouldReload = !skipNextReloadRef.current
    skipNextReloadRef.current = false // 仅生效一次，立即重置

    if (shouldReload) {
      chat.setHistoryMessages([]) // 清空上一会话残留
      setHistoryHasMore(false)
      setHistoryLoadingMore(false)
      loadingMoreRef.current = false
    }

    // client/chat（agent-info）加载完成后才拉历史 / 确认未读：
    // 新会话的真实 uuid 由后端 agent-info 创建并回填，提前调用会 404 或误操作
    if (!agentInfoReady) return () => {
      chat.stop()
    }

    const effectiveUuid = agentResolvedUuidRef.current || chat.conversationIdRef.current || uuid

    // 会话 uuid 尚未就绪（如新会话且 agent-info 未返回真实 uuid）：跳过历史/未读请求，
    // 避免发出 /client/conversations//messages 这类空 uuid 请求（404）
    if (!effectiveUuid) {
      setHistoryLoading(false)
      return () => {
        chat.stop()
      }
    }

    // 递增请求序号，下游用此序号判断响应是否过期
    const seq = ++historyRequestSeqRef.current
    setHistoryLoading(true)

    void fetchHistoryPage(effectiveUuid)
      .then((page) => {
        if (seq !== historyRequestSeqRef.current) return // 过期请求（Strict Mode 或快速切换）
        if (!shouldReload) return
        if (page.messages.length > 0) {
          // 有历史消息：标记已加载（阻止 auto-send），注入消息列表，滚动到底
          historyLoadedRef.current = true
          chat.setHistoryMessages(toViews(page.messages))
          setHistoryHasMore(page.hasMore)
        } else {
          setHistoryHasMore(false)
        }
        // page.messages 为空 = 新会话（404），不设置 historyLoadedRef，允许 auto-send 触发
      })
      .catch((err) => {
        if (seq !== historyRequestSeqRef.current) return
        if (!shouldReload) return
        const kind = (err as { kind?: string } | null)?.kind
        if (kind === 'duplicate' || kind === 'canceled') return
        chat.setHistoryMessages([])
        setHistoryHasMore(false)
      })
      .finally(() => {
        if (seq !== historyRequestSeqRef.current) return
        setHistoryLoading(false)
      })

    // 进入会话：微信式标记已读（更新 last_read_message_id）。
    // 先乐观清零本地未读数（即时 UI 反馈），再异步通知后端，失败不阻塞。
    onConversationRead?.(effectiveUuid)
    void ackBatchProactive(effectiveUuid)
      .then((res) => {
        if (res.status === 200) {
          onConversationsChanged?.()
        } else {
          console.warn('[ChatPanel] ackBatchProactive returned non-200:', res)
        }
      })
      .catch((err) => {
        console.warn('[ChatPanel] ackBatchProactive failed:', err)
      })

    return () => {
      chat.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uuid, initialMessage, agentInfoReady, groupMode])

  /** 向上滚动到顶部时加载更早一页历史 */
  const loadOlderHistory = useCallback(async () => {
    const el = viewportRef.current
    if (!el || historyLoadingMore || !historyHasMore || loadingMoreRef.current) return

    const effectiveUuid = agentResolvedUuidRef.current || chat.conversationIdRef.current || uuid
    const oldest = chat.messages[0]
    if (!effectiveUuid || !oldest) return

    loadingMoreRef.current = true
    setHistoryLoadingMore(true)
    setAutoScroll(false)

    const anchorTop = el.scrollTop
    const anchorHeight = el.scrollHeight

    try {
      const page = await fetchHistoryPage(effectiveUuid, Number(oldest.id), 20)
      if (page.messages.length === 0) {
        setHistoryHasMore(false)
        return
      }

      chat.setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id))
        const older = toViews(page.messages).filter((m) => !existingIds.has(m.id))
        return older.length > 0 ? [...older, ...prev] : prev
      })
      setHistoryHasMore(page.hasMore)

      // 保持滚动位置：追加到顶部后，把新增内容的高度补回去。
      requestAnimationFrame(() => {
        if (!el.isConnected) return
        el.scrollTop = anchorTop + (el.scrollHeight - anchorHeight)
      })
    } catch {
      // 加载失败保持现状，下次滚到顶部会再触发
    } finally {
      loadingMoreRef.current = false
      setHistoryLoadingMore(false)
    }
  }, [
    agentResolvedUuidRef,
    chat.conversationIdRef,
    chat.messages,
    chat.setMessages,
    historyHasMore,
    historyLoadingMore,
    setAutoScroll,
    uuid,
    viewportRef,
  ])

  // 顶部哨兵进入视口边缘时立即加载更早历史，接近顶部即触发，不需要滚到最顶端。
  useEffect(() => {
    const viewport = viewportRef.current
    const sentinel = historyTopSentinelRef.current
    if (!viewport || !sentinel || groupMode) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadOlderHistory()
        }
      },
      { root: viewport, rootMargin: '300px 0px 0px 0px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [groupMode, loadOlderHistory, viewportRef])

  // 靠近底部时恢复自动滚动。
  useEffect(() => {
    const el = viewportRef.current
    if (!el || groupMode) return

    const handleScroll = () => {
      if (el.scrollTop <= 300) {
        void loadOlderHistory()
      }
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 120
      setAutoScroll(nearBottom)
    }

    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => el.removeEventListener('scroll', handleScroll)
  }, [groupMode, loadOlderHistory, setAutoScroll, viewportRef])

  // 一轮对话结束（AI 回复完成）：用户正在查看该会话，立即标记已读，
  // 避免活动会话在列表里残留未读徽标（微信式：正在查看即已读）
  const wasReplyingRef = useRef(false)
  useEffect(() => {
    if (wasReplyingRef.current && !chat.isReplying) {
      const currentUuid = agentResolvedUuidRef.current || chat.conversationIdRef.current || uuid
      if (currentUuid) {
        onConversationRead?.(currentUuid)
        void ackBatchProactive(currentUuid)
          .then((res) => {
            if (res.status === 200) {
              onConversationsChanged?.()
            } else {
              console.warn('[ChatPanel] post-reply ackBatchProactive non-200:', res)
            }
          })
          .catch((err) => {
            console.warn('[ChatPanel] post-reply ackBatchProactive failed:', err)
          })
      }
    }
    wasReplyingRef.current = chat.isReplying
  }, [chat.isReplying, uuid, onConversationsChanged, onConversationRead])

  // 会话切换后：历史加载完成且渲染提交后再置底。
  // 单次 rAF 可能早于 React 提交执行（视口还是空/加载中），导致滚动停在顶部；
  // 图片等媒体加载后高度还会变化，因此再补一次滚动。
  useEffect(() => {
    if (historyLoading) return
    const timer = setTimeout(() => {
      scrollToBottom()
      requestAnimationFrame(scrollToBottom)
    }, 0)
    return () => clearTimeout(timer)
  }, [uuid, historyLoading, scrollToBottom])

  // ── 自动发送 initialMessage ──
  // 条件：有 initialMessage + 历史未加载到消息 + agent-info 已就绪 + 未发送过
  const initialSentRef = useRef(false)
  useEffect(() => {
    if (initialSentRef.current) return                                // 已发送过
    if (!initialMessage) return                                       // 无初始消息
    if (historyLoading) return                                       // 历史还在加载中
    if (!agentInfoReady) return                                      // 角色信息未就绪
    if (historyLoadedRef.current) return                             // 历史已有消息（现有会话，非新建）
    initialSentRef.current = true
    // 携带 agent-info 返回的 uuid，新对话无需等后端 start 事件返回 conversation_id
    requestAnimationFrame(() => {
      chat.send(initialMessage)
    })
  }, [initialMessage, historyLoading, uuid, chat, agentInfoReady])

  // ── 新建会话 URL 替换 ──
  // 后端返回真实 conversation_id 后，替换浏览器 URL（随机 uuid → 真实 uuid）
  const convCreatedRef = useRef(false)
  useEffect(() => {
    if (!initialMessage) return                                       // 非新建会话
    if (convCreatedRef.current) return                                // 已替换过
    if (!chat.messages.length) return                                // 尚无消息
    const backendId = chat.conversationIdRef.current
    if (backendId && backendId !== uuid) {
      convCreatedRef.current = true
      skipNextReloadRef.current = true                                // 标记：下次 effect 重跑跳过消息重载
      onConversationCreated?.(backendId)
    }
  }, [initialMessage, uuid, chat.messages, chat.conversationIdRef, onConversationCreated])

  /** 发送消息 */
  const handleSend = useCallback(() => {
    const text = input.trim()
    const readyAttachments = attachments.filter((a) => a.status === 'ready')
    if (chat.isReplying) return
    if (attachments.some((a) => a.status === 'parsing')) return
    if (!text && readyAttachments.length === 0) return

    const attachmentText = readyAttachments
      .map((a) => {
        const raw = a.content ?? ''
        const content =
          raw.length > MAX_ATTACHMENT_CHARS
            ? `${raw.slice(0, MAX_ATTACHMENT_CHARS)}\n...[文件内容过长，已截断]`
            : raw
        return `【文件：${a.name}】\n${content}`
      })
      .join('\n\n')
    const baseText = imageGenMode ? `生成图片：${text}` : text
    let payload = [baseText, attachmentText].filter(Boolean).join('\n\n')
    if (payload.length > MAX_TOTAL_ATTACHMENT_CHARS) {
      payload = `${payload.slice(0, MAX_TOTAL_ATTACHMENT_CHARS)}\n...[附件内容过长，已截断]`
    }

    // 图片生成模式下，把输入内容作为图片描述发送
    chat.send(payload, { uuid: chat.conversationIdRef.current || uuid })
    setClearSignal((n) => n + 1)
    setInput('')
    setImageGenMode(false)
    setAttachments([])
  }, [input, chat, uuid, imageGenMode, attachments])

  /** 切换图片生成模式（不直接发送，等待用户输入描述后回车） */
  const toggleImageGenMode = useCallback(() => {
    if (chat.isReplying) return
    setImageGenMode((v) => !v)
  }, [chat.isReplying])

  /** 回复版本切换（prev / next，纯本地状态操作） */
  const handleVersionChange = useCallback(
    (msgId: string, dir: 'prev' | 'next') => {
      chat.setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId || !m.versions || m.versions.length <= 1) return m
          const current = m.currentVersionIndex ?? m.versions.length - 1
          const next =
            dir === 'prev'
              ? Math.max(0, current - 1)
              : Math.min(m.versions.length - 1, current + 1)
          if (next === current) return m
          const version = m.versions[next]
          return {
            ...m,
            content: version.content,
            reasoning: version.reasoning,
            totalTokens: version.totalTokens,
            currentVersionIndex: next,
          }
        }),
      )
    },
    [chat.setMessages],
  )

  /** 功能标签开关 */
  const functionChips: FunctionChip[] = useMemo(
    () => [
      {
        key: 'stream', label: '流式对话', active: options.streamMode, onClick: () => setOptions((p) => {
          const nextStream = !p.streamMode
          return { ...p, streamMode: nextStream }
        })
      },
      { key: 'segmented', label: '分段回复', active: options.segmentedMode, onClick: () => setOptions((p) => ({ ...p, segmentedMode: !p.segmentedMode })) },
      { key: 'autoScroll', label: '自动滚动', active: options.autoScroll, onClick: () => setOptions((p) => ({ ...p, autoScroll: !p.autoScroll })) },
      {
        key: 'thinking',
        label: `思考:${options.thinkingMode === 'enabled' ? '开' : options.thinkingMode === 'disabled' ? '关' : '自动'}`,
        active: options.thinkingMode !== 'auto',
        onClick: () => setOptions((p) => ({
          ...p,
          thinkingMode: p.thinkingMode === 'auto' ? 'enabled' : p.thinkingMode === 'enabled' ? 'disabled' : 'auto',
        })),
      },
    ],
    [options],
  )

  /** 输入框底部工具栏 */
  const tools = useCallback(
    () => (
      <div>
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto px-3 pt-2 min-h-8">
          {selection.skillNames.length > 0 && (
            <div>
              {
                selection.skillNames.map((n, i) => (
                  <span
                    key={`${n}-${i}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-500"
                  >
                    <Sparkles className="size-3" />
                    {n}
                    <X
                      className="size-3 shrink-0 cursor-pointer opacity-60 hover:opacity-100"
                      onClick={() =>
                        setSelection((prev) => ({
                          ...prev,
                          skillIds: prev.skillIds.filter((_, idx) => idx !== i),
                          skillNames: prev.skillNames.filter((_, idx) => idx !== i),
                        }))
                      }
                    />
                  </span>
                ))
              }
            </div>
          )}
        </div>
        <div className="flex items-center justify-between px-3 py-2.5">
          <span className="text-[11px] text-(--color-text-secondary)">Enter 发送，Shift + Enter 换行</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title="上传 PDF / Word / Excel / 文本文件"
              disabled={chat.isReplying}
              onClick={() => fileInputRef.current?.click()}
              className="flex size-7 items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-border) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Paperclip className="size-3.5" />
            </button>
            <button
              className="flex size-7 items-center justify-center rounded-full bg-(--color-accent) text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
              disabled={
                chat.isReplying ||
                attachments.some((a) => a.status === 'parsing') ||
                (!input.trim() && !attachments.some((a) => a.status === 'ready'))
              }
              onClick={chat.isReplying ? chat.stop : handleSend}
              title={chat.isReplying ? '停止生成' : '发送'}
            >
              {chat.isReplying ? <Square className="size-3 fill-current" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    ),
    [input, chat.isReplying, chat.stop, handleSend, selection, attachments],
  )

  // 群聊模式：复用同一面板外壳与参数（title/className/toolbar 等），内部渲染群聊对话面板
  if (groupMode) {
    return (
      <div className="flex h-full min-h-0 w-full min-w-0">
        <div
          className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) ${className}`}
        >
          {toolbar ?? (
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--color-border) px-5">
              <h3 className="truncate text-sm font-semibold text-(--color-text-primary)">
                {title || '群聊'}
              </h3>
            </div>
          )}
          <GroupChatPanel uuid={uuid} onDeleted={onGroupDeleted} onConversationsChanged={onConversationsChanged} onConversationRead={onConversationRead} />
        </div>
      </div>
    )
  }

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) ${className}`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-black/25 text-sm font-medium text-white">
            松开鼠标上传文件
          </div>
        )}
        {/* 头部工具栏（插槽） */}
        {toolbar ?? (
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--color-border) px-5">
            <div className="flex items-center gap-2.5 min-w-0">
              {resolvedAgentAvatar ? (
                <img
                  src={attachUrl(resolvedAgentAvatar)}
                  alt={resolvedAgentName || title}
                  className="size-7 shrink-0 rounded-full object-cover"
                />
              ) : null}
              <h3 className="truncate text-sm font-semibold text-(--color-text-primary)">
                {resolvedAgentName || title}
              </h3>
            </div>
          </div>
        )}

        {/* 消息列表 */}
        <ScrollArea className="min-h-0 flex-1" viewportRef={viewportRef} showScrollbar>
          <div className="px-5 py-4">
            {historyLoading ? (
              <div className="flex justify-center py-10">
                <p className="text-xs text-(--color-text-secondary)">加载中…</p>
              </div>
            ) : chat.messages.length === 0 ? (
              <div className="flex justify-center py-10">
                <p className="text-xs text-(--color-text-secondary)">暂无消息，开始对话吧</p>
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
                <div ref={historyTopSentinelRef} className="h-px w-px shrink-0" aria-hidden />
                {historyLoadingMore && (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-(--color-text-secondary)">
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>加载更早…</span>
                  </div>
                )}
                {chat.messages.map((m, index) => {
                  // 微信式时间分隔：相邻消息间隔超过阈值时显示时间条（取后一条消息的时间）
                  const prev = chat.messages[index - 1]
                  const showSeparator =
                    typeof m.timestamp === 'number' &&
                    typeof prev?.timestamp === 'number' &&
                    m.timestamp - prev.timestamp > TIME_SEPARATOR_MS
                  return (
                    <Fragment key={m.id}>
                      {showSeparator && (
                        <TimeSeparator time={formatTimeSeparator(m.timestamp as number)} />
                      )}
                      <MessageBubble
                        message={m}
                        agentId={effectiveAgentId}
                        avatarText={avatarText ?? title.charAt(0)}
                        avatarUrl={resolvedAgentAvatar || undefined}
                        userAvatar={userAvatar || undefined}
                        userName={userName}
                        expandedReasoning={expandedReasoning}
                        onToggleReasoning={toggleReasoning}
                        onRegenerate={chat.regenerate}
                        onVersionChange={handleVersionChange}
                        onEditMessage={chat.editMessage}
                        onRetry={chat.retry}
                        onMediaLoad={scrollToBottom}
                        onTypewriterDone={handleTypewriterDone}
                        onOpenToolLink={handleOpenToolLink}
                      />
                    </Fragment>
                  )
                })}
              </div>
            )}
          </div>
        </ScrollArea>
        {/* 输入区 */}
        <div className="w-full">
          <div className='w-full border-t border-(--color-border)'>
            <div className='mx-auto flex w-full max-w-2xl items-center justify-between pt-2 px-4'>
              <div className="min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' as any }}>
                <div className="flex w-max items-center gap-2">
                  <FunctionChips chips={functionChips} disabled={chat.isReplying} />

                  {/* 技能选择（打开 / 菜单的工具分类） */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      data-slash-trigger
                      disabled={chat.isReplying}
                      onClick={() => {
                        if (slashOpen && slashSkillsOnly) {
                          setSlashOpen(false)
                        } else {
                          setSlashTab('skills')
                          setSlashSkillsOnly(true)
                          setSlashOpen(true)
                        }
                      }}
                      title={slashOpen && slashSkillsOnly ? '关闭技能选择' : '选择技能（随对话注入）'}
                      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] leading-none transition-colors disabled:opacity-50 cursor-pointer
                        ${selection.skillIds.length > 0
                          ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                          : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:text-(--color-accent)'
                        }`}
                    >
                      <Sparkles className="size-3.5" />
                      {selection.skillIds.length > 0 ? `技能 ${selection.skillIds.length}` : '技能'}
                    </button>
                  </div>
                  {/* 生成图片按钮：切换选中状态，输入描述后回车才发送"生成图片"指令 */}
                  <button
                    type="button"
                    disabled={chat.isReplying}
                    onClick={toggleImageGenMode}
                    title={imageGenMode ? '取消图片生成' : '选中后输入图片描述，回车生成图片'}
                    className={`flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] leading-none transition-colors disabled:opacity-50
                      ${imageGenMode
                        ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                        : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:text-(--color-accent)'
                      }`}
                  >
                    <Image className="size-3.5" />
                    生成图片
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* 主动对话开关（仅当前会话，与 my-app ChatToolbar 一致） */}
                <label className="flex cursor-pointer items-center gap-1.5" title="开启后角色会按心情择机主动联系你">
                  <Bot
                    className={`size-3.5 ${proactive.proactiveEnabled ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'
                      }`}
                  />
                  <span
                    className={`text-[11px] leading-none ${proactive.proactiveEnabled
                      ? 'text-(--color-text-primary)'
                      : 'text-(--color-text-secondary)'
                      }`}
                  >
                    主动
                  </span>
                  <Switch
                    checked={proactive.proactiveEnabled}
                    onCheckedChange={proactive.handleToggleProactive}
                    disabled={proactive.proactiveLoading}
                    className="scale-75 origin-right"
                  />
                </label>
                {/* 侧边栏浏览器开关（open_webpage 工具） */}
                <BrowserToggleButton sidebarOpen={sidebarOpen} onToggle={toggleSidebar} />
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-2xl shrink-0 px-4 py-3">
              {/* 待发送附件 */}
              {attachments.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {attachments.map((attachment) => (
                    <span
                      key={attachment.id}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-2 py-1 text-[11px] text-(--color-text-secondary)"
                    >
                      {attachment.status === 'parsing' ? (
                        <Loader2 className="size-3 shrink-0 animate-spin text-(--color-accent)" />
                      ) : attachment.status === 'ready' ? (
                        <Check className="size-3 shrink-0 text-(--color-accent)" />
                      ) : (
                        <X className="size-3 shrink-0 text-red-500" />
                      )}
                      <span className="max-w-48 truncate">{attachment.name}</span>
                      {attachment.status === 'ready' && (
                        <span className="shrink-0 opacity-60">
                          {(attachment.content?.length ?? 0).toLocaleString()} 字
                        </span>
                      )}
                      {attachment.status === 'error' && (
                        <span className="shrink-0 text-red-500" title={attachment.error}>
                          解析失败
                        </span>
                      )}
                      <button
                        type="button"
                        title="移除文件"
                        onClick={() => removeAttachment(attachment.id)}
                        className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-(--color-border) hover:text-(--color-text-primary)"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Slash 菜单：输入 / 弹出 角色/剧情/工具选择 */}
              {slashOpen && (
                <div ref={slashMenuRef} className="absolute bottom-full left-4 z-50 mb-2 w-80 overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-xl">
                  {/* 分类 tab（仅全量模式显示） */}
                  {!slashSkillsOnly && (
                    <div className="flex gap-1 border-b border-(--color-border) p-1.5">
                      {(
                        [
                          { key: 'agents', label: '角色' },
                          { key: 'scenes', label: '剧情' },
                          { key: 'skills', label: '工具' },
                        ] as const
                      ).map(({ key, label }) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSlashTab(key)}
                          className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-[11px] transition-colors ${slashTab === key
                            ? 'bg-(--color-accent)/10 font-medium text-(--color-accent)'
                            : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* 列表 */}
                  <div className="max-h-56 overflow-y-auto p-1.5">
                    {(slashSkillsOnly || slashTab === 'skills') &&
                      (slashSkills.length === 0 ? (
                        <p className="p-2 text-[11px] text-(--color-text-secondary)">还没有已启用的工具，请先到「工具」页安装</p>
                      ) : (
                        slashSkills.map((skill) => {
                          const active = selection.skillIds.includes(skill.id)
                          return (
                            <button
                              key={skill.id}
                              type="button"
                              onClick={() => toggleSlashSkill(skill)}
                              className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors mb-2
                                ${active
                                  ? 'bg-amber-500/10 text-amber-500'
                                  : 'text-(--color-text-primary) hover:bg-(--color-border)'
                                }`}
                            >
                              <span className="min-w-0 flex-1 truncate">{skill.name}</span>
                              {active && <Check className="size-3 shrink-0" />}
                            </button>
                          )
                        })
                      ))}
                  </div>
                </div>
              )}

              <Editor
                placeholder={imageGenMode ? '输入图片描述，回车生成图片…' : '输入消息…（输入 / 选择角色/剧情/工具）'}
                onChange={setInput}
                tools={tools()}
                clearSignal={clearSignal}
                focusSignal={focusSignal}
                onEnter={handleSend}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 文件上传选择器（隐藏） */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.md,.csv,.json,.log,.rtf,.html,.htm,.xml"
        className="hidden"
        onChange={(e) => {
          handleFilesPicked(e.target.files)
          e.target.value = ''
        }}
      />

      {/* 侧边栏浏览器（open_webpage 工具） */}
      <BrowserSidebar
        isOpen={sidebarOpen}
        backgroundMounted={sidebarBackground}
        onToggle={toggleSidebar}
        url={browserUrl}
        onUrlChange={setBrowserUrl}
        showPopupButton={!!window.browserView}
        onOpenPopup={() => {
          if (browserUrl) void window.browserView?.openPopup(browserUrl)
        }}
        onControlReady={(ctl) => {
          browserControlRef.current = ctl
        }}
      />
    </div>
  )
}
