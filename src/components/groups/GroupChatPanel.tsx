import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Pencil, Sparkles } from 'lucide-react'
import GroupAvatar from '@/components/groups/GroupAvatar'
import {
  deleteGroup,
  getGroupMessages,
  pollGroupMessages,
  relayGroupTurn,
  renameGroup,
  storeGroupImage,
  streamGroupChat,
  toggleGroupProactive,
  type GroupConversation,
  type GroupMessage,
} from '@/services/api/client-groups'
import { ackBatchProactive } from '@/services/api/client-proactive'
import {
  clearCachedGroupMessages,
  loadCachedGroupMessages,
  saveCachedGroupMessages,
} from '@/services/message-cache'
import {
  generateClientImage,
  parseSSEStream,
  type SSEPayload,
  type ToolResultPayload,
} from '@/services/api/client-chat'
import { describeToolCall } from '@/services/agent-tools'
import {
  buildAgentRoundTools,
  buildAgentToolContext,
  buildSkillCatalogForRound,
  composeProgressiveToolset,
  executeAgentToolCall,
  finalizeAgentToolRound,
  toolResultFailed,
} from '@/services/dialogue-agent-loop'
import { canSendPrivateImages } from '@/services/private-image-policy'
import { getDialogueToolDefs } from '@/services/dialogue-toolset'
import { toToolIdsPayloadAsync } from '@/services/tool-id-map'
import { getClientRuntimeContext } from '@/services/client-context'
import { isExecutionFirstMode } from '@/services/execution-first-mode'
import type { LocalSkillCandidate } from '@/services/progressive-catalog'
import { finishComputerUseTask } from '@/services/computer-use-recorder'
import { loadLocalMemoryContext } from '@/services/local-memory-context'
import { loadIdentityContext } from '@/services/skill-runtime'
import { collectWorkspaceMap } from '@/services/workspace-map'
import { buildChatUserModels } from '@/stores/modelStore'
import InteractionCard from '@/pages/dialogue/components/InteractionCard'
import type { ProcessStage, ToolRecord } from '@/pages/dialogue/types'
import DialogueComposer from '@/pages/dialogue/components/DialogueComposer'
import MessageTimeline from '@/pages/dialogue/components/MessageTimeline'
import { useDialogueCharactersContext } from '@/pages/dialogue/contexts/DialogueCharactersContext'
import type {
  DialogueCharacter,
  DialogueCharacterId,
  DialogueMessage,
} from '@/pages/dialogue/data'
import {
  applyStageEvent,
  createPreviewStages,
  stagesFromStart,
} from '@/pages/dialogue/utils/process-stage'
import {
  collectAttachmentFileIds,
  collectAttachmentLocalFiles,
  resolveAttachmentImages,
  type ComposerAttachment,
} from '@/components/composer/attachments'
import {
  startCameraSession,
  stopCameraSession,
  useCameraSession,
} from '@/services/camera-session'
import {
  setTerminalApprovalMode,
  useTerminalApprovalMode,
} from '@/services/terminal-approval-mode'
import { getClientToken } from '@/services/api'
import { attachUrl } from '@/utils/attach'
import { prepareIconReference } from '@/utils/image-reference'
import { message } from '@/components/ui/message'
import { Button } from '@/components/ui/button'

interface GroupChatPanelProps {
  uuid: string
  /** 独立页已使用统一页头时，可隐藏面板内的群信息栏。 */
  showHeader?: boolean
  /** 独立页模式才显示返回按钮 */
  onBack?: () => void
  /** 删除群聊成功后回调（用于列表页刷新/跳转） */
  onDeleted?: () => void
  /** 标记已读成功后回调（用于列表页刷新清除未读） */
  onConversationsChanged?: () => void
  /** 当前会话被标记为已读时的本地回调（传入 uuid，用于乐观更新未读数） */
  onConversationRead?: (uuid: string) => void
}

/** 每页历史条数，与单聊 / 剧情保持一致 */
const GROUP_HISTORY_PAGE_SIZE = 20

/** 群聊工具续轮安全阀：与单聊一致，足够长任务跑完，又能防止无限循环。 */
const MAX_GROUP_TOOL_ROUNDS = 200

/** 群聊历史分页状态，语义对齐 useDialogueHistory 的 ConversationHistoryState */
interface GroupHistoryState {
  loaded: boolean
  loadingOlder: boolean
  hasMore: boolean
  nextBeforeId: number | null
  /** 最后一次从接口拉取的时间（本地缓存的新鲜度依据） */
  fetchedAt: number
}

const EMPTY_GROUP_HISTORY: GroupHistoryState = {
  loaded: false,
  loadingOlder: false,
  hasMore: false,
  nextBeforeId: null,
  fetchedAt: 0,
}

/**
 * 流式正文草稿：一轮请求里正在生成、但还没落库的那段文字。
 * 落库后由后端 `agent_msg` 带真实 id / 积分替换，草稿只做展示。
 */
interface GroupStreamDraft {
  agentId: number
  name: string
  icon: string
  content: string
  startedAt: number
}

/**
 * 轮询回来的消息与服务端 ID 合并。
 * 本地乐观用户消息使用负数临时 ID；当服务端落库版本到达时，
 * 用相同正文的临时消息原位替换，避免同一条输入显示两遍。
 */
function mergeIncomingGroupMessages(
  current: GroupMessage[],
  incoming: GroupMessage[],
): GroupMessage[] {
  const merged = [...current]
  for (const message of incoming) {
    if (merged.some((item) => item.id === message.id)) continue

    if (message.role === 'user') {
      const optimisticIndex = merged.findIndex(
        (item) =>
          item.role === 'user' &&
          item.id < 0 &&
          item.content.trim() === message.content.trim(),
      )
      if (optimisticIndex >= 0) {
        merged[optimisticIndex] = message
        continue
      }
    }

    merged.push(message)
  }
  return merged
}

/**
 * 群聊对话面板：可在对话页右侧内嵌使用，也可独立页使用。
 * 功能：SSE 流式发言、成员发言人气泡、旁白、@ 成员、重命名、删除、积分显示。
 */
export default function GroupChatPanel({
  uuid,
  showHeader = true,
  onBack,
  onDeleted,
  onConversationsChanged,
  onConversationRead,
}: GroupChatPanelProps) {
  // 角色资料（名称 / 颜色 / 头像）已经由外层 DialogueCharactersProvider
  // 按当前群成员加载好；等待占位和流式气泡复用同一份，名字颜色、头像才和
  // 消息气泡、以及单聊等待态保持一致，不再写死灰色。
  const dialogueCharacters = useDialogueCharactersContext()
  const [group, setGroup] = useState<GroupConversation | null>(null)
  const [messages, setMessages] = useState<GroupMessage[]>([])
  const [loading, setLoading] = useState(true)
  /** 历史分页状态：与单聊/剧情同一套语义（首屏一页 + 上滑补页 + 本地缓存） */
  const [history, setHistory] = useState<GroupHistoryState>(EMPTY_GROUP_HISTORY)
  const historyRef = useRef<GroupHistoryState>(EMPTY_GROUP_HISTORY)
  /** 最新已落库消息 ID，轮询只取它之后的新消息。 */
  const serverMessageIdRef = useRef(0)
  /** 并发保护：上滑连续触发时只放行一次补页 */
  const loadingOlderRef = useRef(false)
  /**
   * 生成过程状态：与角色对话共用同一个 Thinking 面板
   * （正在理解你的消息 → 整理上下文 → 组织回复 → 工具执行）。
   * 群聊此前传 thinking={null}，等待期只有空气泡，看不到任何进度。
   */
  const [thinking, setThinking] = useState<DialogueCharacterId | null>(null)
  const [thinkingStages, setThinkingStages] = useState<ProcessStage[]>([])
  const [thinkingStartedAt, setThinkingStartedAt] = useState<number | null>(null)
  const [thinkingReasoning, setThinkingReasoning] = useState('')
  /**
   * 流式正文草稿：与角色对话一致，边收 chunk 边渲染气泡。
   * 群聊此前由后端用 `!$isGroupConversation` 拦掉了 chunk，只能等整段 agent_msg，
   * 所以回复是「一次性弹出」。草稿只负责展示，agent_msg 到达后由真实消息替换。
   */
  const [streamDraft, setStreamDraft] = useState<GroupStreamDraft | null>(null)
  const [sending, setSending] = useState(false)
  /** 功能开关（与角色对话一致：流式对话/分段回复/自动滚动） */
  const groupOptions = {
    streamMode: true,
    segmentedMode: true,
    autoScroll: true,
  }
  /** 主动消息开关 */
  const [proactiveEnabled, setProactiveEnabled] = useState(false)
  /** 当前群聊回合的工具过程，与单聊共用同一执行器。 */
  const [toolCards, setToolCards] = useState<ToolRecord[]>([])
  const [interactionTool, setInteractionTool] = useState<ToolRecord | null>(null)
  /** 已确认生成图片的邀请消息 id */
  const [generatedInviteIds, setGeneratedInviteIds] = useState<Set<number>>(new Set())
  /** 正在生成图片的邀请消息 id */
  const [generatingInviteId, setGeneratingInviteId] = useState<number | null>(null)
  // 滚动统一交给 MessageTimeline 内部的 useChatScroll：
  // 自增 followSignal 只用于「用户主动发送后强制回到最新」。
  const [followSignal, setFollowSignal] = useState(0)
  const abortRef = useRef<AbortController | null>(null)
  const cameraSession = useCameraSession()
  const terminalApprovalMode = useTerminalApprovalMode()
  const [showHints, setShowHints] = useState(true)
  const lastAssistantMessageId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === 'assistant') {
        return messages[index].id
      }
    }
    return null
  }, [messages])
  const showStandaloneTools = useMemo(() => {
    let lastUserIndex = -1
    let lastAssistantIndex = -1
    messages.forEach((message, index) => {
      if (message.role === 'user') lastUserIndex = index
      if (message.role === 'assistant') lastAssistantIndex = index
    })
    return lastAssistantIndex < lastUserIndex
  }, [messages])

  const patchHistory = useCallback((patch: Partial<GroupHistoryState>) => {
    historyRef.current = { ...historyRef.current, ...patch }
    setHistory(historyRef.current)
  }, [])

  const callbacksRef = useRef({
    onConversationRead,
    onConversationsChanged,
  })
  const activeUuidRef = useRef(uuid)
  const loadRequestRef = useRef<{
    loadingUuid: string | null
    loadedUuid: string | null
  }>({ loadingUuid: null, loadedUuid: null })

  useEffect(() => {
    callbacksRef.current = {
      onConversationRead,
      onConversationsChanged,
    }
  }, [onConversationRead, onConversationsChanged])

  useEffect(() => {
    activeUuidRef.current = uuid
  }, [uuid])

  const load = useCallback(async () => {
    // StrictMode 会重复执行挂载 effect；同一个会话只允许首屏加载一次。
    if (
      loadRequestRef.current.loadingUuid === uuid ||
      loadRequestRef.current.loadedUuid === uuid
    ) {
      return
    }
    loadRequestRef.current.loadingUuid = uuid
    const isCurrentRequest = () => activeUuidRef.current === uuid
    setLoading(true)
    patchHistory({ ...EMPTY_GROUP_HISTORY })

    // 与单聊/剧情一致：先用本地加密缓存出首屏，再请求接口静默校正。
    const cached = await loadCachedGroupMessages<GroupMessage>(uuid)
    if (!isCurrentRequest()) return
    if (cached && cached.messages.length > 0) {
      setMessages(cached.messages)
      patchHistory({
        loaded: true,
        hasMore: cached.hasMore,
        nextBeforeId: cached.nextBeforeId,
        fetchedAt: cached.fetchedAt,
      })
    }

    try {
      const res = await getGroupMessages(uuid, {
        limit: GROUP_HISTORY_PAGE_SIZE,
      })
      if (!isCurrentRequest()) return
      if (res.status === 200 && res.data) {
        setGroup(res.data.group)
        setProactiveEnabled(res.data.group.proactive_enabled === 1)
        setMessages(Array.isArray(res.data.messages) ? res.data.messages : [])
        patchHistory({
          loaded: true,
          hasMore: Boolean(res.data.has_more),
          nextBeforeId: res.data.next_before_id ?? null,
          fetchedAt: Date.now(),
        })
        loadRequestRef.current.loadedUuid = uuid
      }
    } catch {
      // 静默
    } finally {
      if (loadRequestRef.current.loadingUuid === uuid) {
        loadRequestRef.current.loadingUuid = null
      }
      if (isCurrentRequest()) setLoading(false)
    }
    // 进入群聊：标记已读（更新 last_read_message_id），先本地乐观清零，再异步通知后端
    callbacksRef.current.onConversationRead?.(uuid)
    void ackBatchProactive(uuid)
      .then((res) => {
        if (res.status === 200 && Number(res.data?.acked_count ?? 0) > 0) {
          callbacksRef.current.onConversationsChanged?.()
        } else {
          if (res.status !== 200) {
            console.warn('[GroupChatPanel] ackBatchProactive non-200:', res)
          }
        }
      })
      .catch((err) => {
        console.warn('[GroupChatPanel] ackBatchProactive failed:', err)
      })
  }, [uuid, patchHistory])

  /** 上滑到顶时补一页更早的消息（MessageTimeline 内部负责锚定滚动位置） */
  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    const state = historyRef.current
    if (loadingOlderRef.current) return false
    if (!state.hasMore || state.nextBeforeId === null) return false
    const beforeId = state.nextBeforeId
    loadingOlderRef.current = true
    patchHistory({ loadingOlder: true })
    try {
      const res = await getGroupMessages(uuid, {
        limit: GROUP_HISTORY_PAGE_SIZE,
        before_id: beforeId,
      })
      const older = Array.isArray(res.data?.messages) ? res.data.messages : []
      if (older.length === 0) {
        patchHistory({ loadingOlder: false, hasMore: false, nextBeforeId: null })
        return false
      }
      setMessages((prev) => {
        const ids = new Set(prev.map((item) => item.id))
        const fresh = older.filter((item) => !ids.has(item.id))
        return fresh.length > 0 ? [...fresh, ...prev] : prev
      })
      patchHistory({
        loadingOlder: false,
        hasMore: Boolean(res.data?.has_more),
        nextBeforeId: res.data?.next_before_id ?? null,
      })
      return older.length > 0
    } catch {
      patchHistory({ loadingOlder: false })
      return false
    } finally {
      loadingOlderRef.current = false
    }
  }, [uuid, patchHistory])

  /** 消息变化后防抖落盘，下次进入群聊先读缓存 */
  useEffect(() => {
    if (!uuid || messages.length === 0) return
    const timer = window.setTimeout(() => {
      void saveCachedGroupMessages<GroupMessage>(uuid, {
        messages,
        fetchedAt: historyRef.current.fetchedAt || Date.now(),
        hasMore: historyRef.current.hasMore,
        nextBeforeId: historyRef.current.nextBeforeId,
      })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [uuid, messages])

  useEffect(() => {
    for (const message of messages) {
      if (message.id > serverMessageIdRef.current) {
        serverMessageIdRef.current = message.id
      }
    }
  }, [messages])

  useEffect(() => {
    void load()
  }, [load])

  // 自动跟随、贴底与切换会话时的重置都由 MessageTimeline 负责，
  // 这里不再维护第二套滚动状态，避免两个容器互相抢视口。

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  // 主动消息轮询：每 60s 拉取一次，成员长时间无互动时会主动发言
  useEffect(() => {
    const timer = setInterval(() => {
      // 未登录时跳过，避免无效请求（退出登录后停留在本页不继续轮询）
      if (!getClientToken()) return
      void pollGroupMessages(uuid, serverMessageIdRef.current)
        .then((res) => {
          const raw = res.data?.messages
          const incoming = Array.isArray(raw) ? raw : []
          if (incoming.length === 0) return
          setMessages((prev) =>
            mergeIncomingGroupMessages(prev, incoming),
          )
        })
        .catch(() => { })
    }, 60000)
    return () => clearInterval(timer)
  }, [uuid])

  // 主动消息广播：当前群聊立即拉取新消息，避免等 60 秒轮询。
  useEffect(() => {
    const handleProactive = (event: Event) => {
      const detail = (
        event as CustomEvent<{ conversationUuid?: string }>
      ).detail
      if (!detail || detail.conversationUuid !== uuid) return
      void pollGroupMessages(uuid, serverMessageIdRef.current)
        .then((res) => {
          const raw = res.data?.messages
          const incoming = Array.isArray(raw) ? raw : []
          if (incoming.length === 0) return
          setMessages((prev) =>
            mergeIncomingGroupMessages(prev, incoming),
          )
        })
        .catch(() => {})
    }
    window.addEventListener('proactive-message', handleProactive)
    return () => window.removeEventListener('proactive-message', handleProactive)
  }, [uuid])

  /** 邀请生成图片：确认后基于上下文 + 发起成员头像（保脸）生成 */
  const handleInviteConfirm = async (msg: GroupMessage) => {
    if (generatingInviteId !== null) return
    setGeneratingInviteId(msg.id)
    try {
      const member = group?.members.find((m) => m.agent_id === msg.speaker_agent_id)
      let refImage: string | undefined
      if (member?.icon) {
        try {
          refImage = await prepareIconReference(attachUrl(member.icon))
        } catch {
          // 参考图失败不传
        }
      }
      const context = messages
        .slice(-10)
        .map((m) => `${m.speaker_name || '成员'}：${(m.content || '').slice(0, 120)}`)
        .join('\n')
      const prompt = [
        msg.content,
        '画面中的人物可以更换服装、发型、配饰和动作，但面部必须与参考图中的人物完全一致：脸型、五官、性别不得修改；整体比例自然，禁止拉伸变形。',
        '生成的场景必须与对话上下文一致，不得出现矛盾场景。',
        context ? `对话上下文：\n${context}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
      const res = await generateClientImage({
        prompt,
        source: 'conversation',
        ...(refImage ? { images: [refImage] } : {}),
        ...(msg.speaker_agent_id ? { agentId: msg.speaker_agent_id } : {}),
      })
      if (res.status !== 200 || !res.data?.image_url) {
        throw new Error(res.info || '图片生成失败')
      }
      let imgId = -Date.now()
      try {
        const saved = await storeGroupImage(uuid, {
          image_url: res.data.image_url,
          speaker_agent_id: msg.speaker_agent_id ?? 0,
        })
        if (saved.data?.id) imgId = saved.data.id
      } catch (e: any) {
        console.warn('[group-invite] 图片落库失败', e)
      }
      const imgMsg: GroupMessage = {
        id: imgId,
        role: 'assistant',
        speaker_agent_id: msg.speaker_agent_id,
        speaker_name: msg.speaker_name,
        speaker_icon: msg.speaker_icon,
        content: res.data.image_url,
        is_image: true,
        ts: Date.now(),
      }
      setMessages((prev) => [...prev, imgMsg])
      setGeneratedInviteIds((prev) => new Set(prev).add(msg.id))
      message.success('图片生成成功')
    } catch (e: any) {
      message.error(e?.message || '图片生成失败')
    } finally {
      setGeneratingInviteId(null)
    }
  }

  /**
   * 一个群聊回合可能包含多次模型/工具往返。每次工具结果都回到发起调用的
   * 同一成员，并复用单聊的共享 Agent 循环（技能目录、渐进式工具集、
   * executeAgentToolCall 与工具轮收口），因此桌面操作、浏览器、终端、
   * 技能脚本、审批、摄像头和图片工具在群聊里拥有同样的实际执行能力。
   */
  const runGroupTurn = async (input: {
    message: string
    atAgentId?: number
    toolResults?: ToolResultPayload[]
    toolsForRequest?: unknown[]
    localSkills?: LocalSkillCandidate[]
    skillAutoMatch?: boolean
    userText?: string
    hadToolActivity?: boolean
    assistantReasoningContent?: string
    images?: string[]
    privateImages?: string[]
    fileIds?: number[]
    localFiles?: Array<{
      name: string
      path: string
      size: number
      extension: string
    }>
    clientContext?: Record<string, unknown>
    clientSoul?: string
    clientMemoryContext?: string
    identityContext?: string
    virtualLifeEnabled?: boolean
    groupRelay?: boolean
    relayDepth?: number
    allowRelay?: boolean
    relayFallback?: boolean
    silentStreak?: number
    round?: number
    signal: AbortSignal
  }): Promise<void> => {
    const round = input.round ?? 0
    const userText = input.userText ?? input.message
    let reasoning = ''
    let streamError = ''
    let assistantProduced = false
    let groupSilent = false
    let sawToolActivity = false
    let responderAgentId = input.atAgentId ?? 0
    const pendingCalls: Array<{
      tool_call_id: string
      name: string
      arguments: string
    }> = []

    // 与角色对话一致：请求发出的瞬间就铺占位计划，而不是等首包。
    // 群聊首发言人由服务端决策模型自由选择：在 start 事件给出真实
    // speaker_agent_id 之前不猜成员，等待行先不出现，否则头像和名字
    // 会先显示一个人、首包到了又换成另一个人；start 一到直接用真正
    // 发言的成员显示。工具续轮 / 接话已经指定了发言人，可以立刻铺上。
    if (input.atAgentId) setThinking(String(input.atAgentId))
    if (round === 0) {
      setThinkingStages(createPreviewStages())
      setThinkingStartedAt(Date.now())
    }
    setThinkingReasoning('')

    /*
     * 群里每个成员可能各用各的自建模型。服务端按本轮发言人取对应那一份，
     * 客户端猜不到谁发言，所以整份成员清单都带上；没有自建模型时为空。
     */
    const userModelsPayload = await buildChatUserModels(uuid)
    const forceFinalRound = Boolean(input.groupRelay) || round >= MAX_GROUP_TOOL_ROUNDS
    const executionFirst = isExecutionFirstMode(uuid)
    /*
     * 与角色对话共用同一套 Agent 循环：先拿本机权限允许的完整工具集，
     * 再按渐进式目录收口成「元工具 + 已展开能力组」，并通过 tool_ids
     * 映射给服务端。群聊此前直接整包下发 schema，既没有技能目录，也
     * 没有 load_capability 的下一轮 schema 回填。
     */
    const requestTools = getDialogueToolDefs(
      responderAgentId || input.atAgentId || undefined,
      uuid,
      { executionFirst },
    )
    let toolsForRequest =
      input.toolsForRequest ?? composeProgressiveToolset([], 0, requestTools)
    if (!forceFinalRound) {
      toolsForRequest = buildAgentRoundTools(
        toolsForRequest,
        requestTools,
        round,
      )
    }
    const roundToolIdsPayload = forceFinalRound
      ? { toolIds: [] as number[], fallbackDefs: [] as unknown[] }
      : await toToolIdsPayloadAsync(toolsForRequest)
    const groupClientContext: Record<string, unknown> = {
      ...getClientRuntimeContext(
        responderAgentId || input.atAgentId || undefined,
        Boolean(proactiveEnabled),
        uuid,
      ),
      ...(input.clientContext ?? {}),
      ...(round > 0 ? { tool_round: round } : {}),
      /*
       * 群聊此前漏传了这个标记：服务端收到 tool_results 后立刻把工具集裁成
       * 只有 finish_turn，模型读完一次文件失败后就再也不能调用搜索或列目录。
       * 普通续轮带上 force_final，服务端保留完整工具集；到安全阀上限再撤掉
       * 标记并停止下发工具，让模型用 finish_turn 正常收尾。
       */
      ...(round > 0 &&
      (input.toolResults?.length ?? 0) > 0 &&
      !forceFinalRound
        ? { force_final: true }
        : {}),
    }
    if (forceFinalRound) delete groupClientContext.force_final

    const { stream } = await streamGroupChat(
      uuid,
      input.message,
      input.atAgentId,
      [],
      input.signal,
      {
        stream: groupOptions.streamMode,
        splitReply: groupOptions.segmentedMode,
        userModels: userModelsPayload.length > 0 ? userModelsPayload : undefined,
        toolResults: input.toolResults,
        assistantReasoningContent:
          input.assistantReasoningContent,
        images: input.images,
        privateImages: input.privateImages,
        fileIds: input.fileIds,
        localFiles: input.localFiles,
        clientContext:
          Object.keys(groupClientContext).length > 0
            ? groupClientContext
            : undefined,
        tools:
          forceFinalRound || toolsForRequest.length === 0
            ? undefined
            : roundToolIdsPayload.fallbackDefs.length > 0
              ? roundToolIdsPayload.fallbackDefs
              : undefined,
        toolIds:
          !forceFinalRound && roundToolIdsPayload.toolIds.length > 0
            ? roundToolIdsPayload.toolIds
            : undefined,
        localSkills:
          !input.groupRelay && input.localSkills && input.localSkills.length > 0
            ? input.localSkills
            : undefined,
        skillAutoMatch: input.groupRelay ? undefined : input.skillAutoMatch,
        toolContinuation: round > 0,
        clientSoul: input.clientSoul,
        clientMemoryContext: input.clientMemoryContext,
        identityContext: input.identityContext,
        virtualLifeEnabled: input.virtualLifeEnabled,
        groupRelay: input.groupRelay,
      },
    )

    await parseSSEStream(
      stream,
      (event, payload: SSEPayload) => {
        if (event === 'start') {
          responderAgentId =
            Number(payload.speaker_agent_id ?? responderAgentId) || 0
          if (responderAgentId) setThinking(String(responderAgentId))
          // 每一轮都是一次新请求：上一轮的部分正文不跨轮保留，
          // 否则工具轮的草稿会和最终落库内容叠在一起。
          setStreamDraft(null)
          // 首包带回准备阶段的耗时，替换「正在理解你的消息…」占位行
          setThinkingStages((current) =>
            stagesFromStart(payload, Date.now(), round, current),
          )
          return
        }
        if (event === 'chunk') {
          const delta = String(payload.content ?? '')
          if (!delta) return
          setStreamDraft((current) => {
            if (current && current.agentId === responderAgentId) {
              return { ...current, content: current.content + delta }
            }
            const member = group?.members.find(
              (item) => item.agent_id === responderAgentId,
            )
            return {
              agentId: responderAgentId,
              name: member?.name ?? '成员',
              icon: member?.icon ?? '',
              content: delta,
              startedAt: Date.now(),
            }
          })
          return
        }
        if (event === 'stage') {
          setThinkingStages((current) => {
            const stageSpeakerId = Number(payload.speaker_agent_id ?? 0);
            const scoped =
              stageSpeakerId > 0 &&
              !current.some(
                (stage) => Number(stage.speakerAgentId ?? 0) === stageSpeakerId,
              )
                ? createPreviewStages()
                : current;
            return applyStageEvent(scoped, payload);
          })
          return
        }
        if (event === 'reset_draft') {
          setStreamDraft(null)
          return
        }
        if (event === 'agent_msg') {
          const msg: GroupMessage = {
            id: Number(payload.id ?? Date.now()),
            role:
              (payload.role as GroupMessage['role']) ?? 'assistant',
            speaker_agent_id: payload.speaker_agent_id
              ? Number(payload.speaker_agent_id)
              : responderAgentId || null,
            speaker_name: String(
              payload.speaker_name ??
                group?.members.find(
                  (member) =>
                    member.agent_id === responderAgentId,
                )?.name ??
                '成员',
            ),
            speaker_icon: String(
              payload.speaker_icon ??
                group?.members.find(
                  (member) =>
                    member.agent_id === responderAgentId,
                )?.icon ??
                '',
            ),
            model_name: String(payload.model_name ?? ''),
            content: String(payload.content ?? ''),
            points_consumed: Number(
              payload.points_consumed ?? 0,
            ),
            ts: Date.now(),
          }
          if (msg.content.trim()) {
            assistantProduced = true
            // 正文开始到达，过程面板让位给气泡（与角色对话一致）
            setThinking(null)
            // 真实消息（带服务端 id 与积分）落地，草稿退场
            setStreamDraft(null)
            setMessages((prev) =>
              mergeIncomingGroupMessages(prev, [msg]),
            )
          }
          return
        }
        if (event === 'reasoning') {
          reasoning += String(payload.content ?? '')
          setThinkingReasoning(reasoning)
          return
        }
        if (event === 'tool_call') {
          const call = {
            tool_call_id: String(payload.tool_call_id ?? ''),
            name: String(payload.name ?? ''),
            arguments: String(payload.arguments ?? '{}'),
          }
          if (
            call.tool_call_id &&
            !pendingCalls.some(
              (item) =>
                item.tool_call_id === call.tool_call_id,
            )
          ) {
            sawToolActivity = true
            pendingCalls.push(call)
            const record: ToolRecord = {
              id: call.tool_call_id,
              name: call.name,
              args: call.arguments,
              label: describeToolCall(
                call.name,
                call.arguments,
              ),
              status: 'running',
              startedAt: Date.now(),
            }
            setToolCards((prev) =>
              prev.some((item) => item.id === record.id)
                ? prev
                : [...prev, record],
            )
          }
          return
        }
        if (event === 'done') {
          groupSilent = payload.group_silent === true
          return
        }
        if (event === 'error') {
          streamError = String(
            payload.message ?? '群聊生成失败',
          )
        }
      },
      () => {},
      input.signal,
    )

    if (streamError) throw new Error(streamError)
    if (input.signal.aborted) return
    if (forceFinalRound && pendingCalls.length) return
    if (pendingCalls.length === 0) {
      if (sawToolActivity || input.hadToolActivity || toolCards.length > 0) {
        finishComputerUseTask(uuid, 'done')
      }
      if (
        (input.allowRelay ?? true) &&
        responderAgentId > 0 &&
        (
          (assistantProduced && !groupSilent) ||
          (groupSilent && input.relayFallback === true)
        ) &&
        !(
          groupSilent &&
          (input.silentStreak ?? 0) + 1 >=
            Math.max(1, group?.members.length ?? 1)
        )
      ) {
        try {
          const relayRes = await relayGroupTurn(
            uuid,
            responderAgentId,
            input.relayDepth ?? 0,
            input.signal,
          )
          if (
            input.signal.aborted ||
            relayRes.status !== 200 ||
            !relayRes.data
          ) {
            return
          }
          const nextAgentId =
            Number(relayRes.data.next_agent_id ?? 0) || 0
          if (nextAgentId <= 0) return
          const nextDepth = (input.relayDepth ?? 0) + 1
          setThinking(String(nextAgentId))
          setStreamDraft(null)
          setToolCards([])
          setThinkingReasoning('')
          await runGroupTurn({
            ...input,
            message: '',
            atAgentId: nextAgentId,
            toolResults: undefined,
            toolsForRequest: undefined,
            hadToolActivity: false,
            assistantReasoningContent: undefined,
            images: undefined,
            privateImages: undefined,
            fileIds: undefined,
            localFiles: undefined,
            clientSoul: undefined,
            groupRelay: true,
            relayDepth: nextDepth,
            allowRelay: true,
            relayFallback:
              relayRes.data.next_speaker?.source === 'rotation',
            silentStreak: groupSilent
              ? (input.silentStreak ?? 0) + 1
              : 0,
            round: 0,
            signal: input.signal,
          })
        } catch (error) {
          if (
            input.signal.aborted ||
            (error instanceof DOMException && error.name === 'AbortError')
          ) {
            return
          }
          console.warn('[group-relay] 接话决策失败', error)
        }
      }
      return
    }

    const results: ToolResultPayload[] = []
    const toolImages: string[] = []
    const responderMember = group?.members.find(
      (member) => member.agent_id === responderAgentId,
    )
    for (const call of pendingCalls) {
      if (input.signal.aborted) return
      let result: ToolResultPayload
      const running: ToolRecord = {
        id: call.tool_call_id,
        name: call.name,
        args: call.arguments,
        label: describeToolCall(call.name, call.arguments),
        status: 'running',
        startedAt: Date.now(),
      }
      setInteractionTool(running)
      try {
        result = await executeAgentToolCall(call, buildAgentToolContext({
          conversationId: uuid,
          exposedTools: toolsForRequest,
          availableTools: requestTools,
          agentId: responderAgentId || undefined,
          agentName: responderMember?.name,
          agentAvatar: responderMember?.icon,
          isGroup: true,
          userText,
          userImages: input.images,
          currentUserImages: input.images,
          executionMode: 'tool_round',
          signal: input.signal,
          supportsInteraction: true,
        }))
      } finally {
        setInteractionTool(null)
      }
      results.push(result)
      if (result.clientImages?.length) {
        toolImages.push(...result.clientImages)
      }
      const ok = !toolResultFailed(result.content)
      setToolCards((prev) =>
        prev.map((item) =>
          item.id === call.tool_call_id
            ? {
                ...item,
                status: ok ? 'done' : 'error',
                result: result.content,
                durationMs: item.startedAt
                  ? Date.now() - item.startedAt
                  : undefined,
              }
            : item,
        ),
      )
    }

    if (input.signal.aborted) return
    const finalizedRound = finalizeAgentToolRound({
      pendingCalls,
      results,
      toolsForRequest,
    })
    await runGroupTurn({
      ...input,
      message: '',
      userText,
      atAgentId: responderAgentId,
      toolResults: finalizedRound.toolResults,
      toolsForRequest: finalizedRound.toolsForRequest,
      hadToolActivity: true,
      assistantReasoningContent: reasoning,
      images: input.images,
      // 群聊走的也是同一条 chat 入口：工具画面必须走私有通道，
      // 否则会被服务端当成普通图片落盘。
      privateImages: toolImages.length
        ? canSendPrivateImages()
          ? toolImages
          : undefined
        : undefined,
      groupRelay: false,
      relayDepth: input.relayDepth ?? 0,
      allowRelay: input.allowRelay ?? true,
      round: round + 1,
    })
  }

  const handleSend = async (
    textArg: string,
    attachments: ComposerAttachment[] = [],
  ) => {
    const text = textArg.trim()
    if ((!text && attachments.length === 0) || sending) return
    const userMsg: GroupMessage = {
      id: -Date.now(),
      role: 'user',
      speaker_agent_id: null,
      speaker_name: '我',
      speaker_icon: '',
      content: text || '[附件]',
      ts: Date.now(),
    }
    // 用户主动发送消息时回到最新位置；单纯收到新消息时不打断上滑阅读。
    setFollowSignal((n) => n + 1)
    setMessages((prev) => [...prev, userMsg])
    setSending(true)
    setToolCards([])
    setInteractionTool(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const [attachmentImages, fileIds, localFiles] = await Promise.all([
        resolveAttachmentImages(
          attachments.filter((item) => item.isImage),
        ).catch(() => []),
        Promise.resolve(collectAttachmentFileIds(attachments)),
        Promise.resolve(collectAttachmentLocalFiles(attachments)),
      ])
      const [clientMemoryContext, identityContext, workspaceMap, skillOptions] = await Promise.all([
        loadLocalMemoryContext(text).catch(() => ''),
        loadIdentityContext().catch(() => ''),
        collectWorkspaceMap().catch(() => undefined),
        buildSkillCatalogForRound(),
      ])
      await runGroupTurn({
        message: text,
        userText: text,
        ...skillOptions,
        clientMemoryContext:
          clientMemoryContext || undefined,
        identityContext: identityContext || undefined,
        clientContext: workspaceMap?.text
          ? { workspace_map: workspaceMap.text }
          : undefined,
        images: attachmentImages,
        fileIds,
        localFiles,
        // 群聊成员始终拥有连续情绪和关系；主动消息开关只控制是否主动开口。
        virtualLifeEnabled: true,
        groupRelay: false,
        relayDepth: 0,
        allowRelay: true,
        signal: controller.signal,
      })
    } catch (e: any) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        message.error(e?.message || '发送失败')
      }
    } finally {
      setSending(false)
      // 本轮结束（成功/失败/中断）一律收起过程面板
      setThinking(null)
      setThinkingStages([])
      setThinkingStartedAt(null)
      setThinkingReasoning('')
      // 没有 agent_msg 的异常结束（中断/报错）不能让草稿留在时间线上
      setStreamDraft(null)
    }
  }

  const handleDelete = async () => {
    try {
      await deleteGroup(uuid)
      void clearCachedGroupMessages(uuid)
      message.success('群聊已删除')
      onDeleted?.()
    } catch {
      message.error('删除失败')
    }
  }

  const handleRename = async () => {
    if (!group) return
    const next = window.prompt('请输入新的群名称', group.name)
    if (next === null) return
    const name = next.trim()
    if (!name) {
      message.warning('群名称不能为空')
      return
    }
    try {
      const res = await renameGroup(group.uuid, name)
      if (res.status === 200 && res.data) {
        setGroup(res.data)
        message.success('群名称已修改')
      } else {
        message.error(res.info || '修改失败')
      }
    } catch (e: any) {
      message.error(e?.message || '修改失败')
    }
  }

  const handleToggleProactive = async (v: boolean) => {
    setProactiveEnabled(v)
    try {
      const res = await toggleGroupProactive(uuid, v)
      if (res.data) setProactiveEnabled(res.data.proactive_enabled === 1)
      message.success(v ? '已开启群聊主动消息' : '已关闭群聊主动消息')
    } catch (e: any) {
      setProactiveEnabled(!v)
      message.error(e?.message || '操作失败')
    }
  }

  /** 停止当前生成 */
  const stopSending = useCallback(() => {
    abortRef.current?.abort()
    setSending(false)
  }, [])

  const toDialogueMessage = (
    message: GroupMessage,
    includeTools = false,
  ): DialogueMessage => {
    if (message.role === 'user') {
      const userImages = Array.isArray(message.images)
        ? message.images.filter((url) => typeof url === 'string' && url !== '')
        : []
      return {
        id: message.id,
        role: 'user',
        text: message.content,
        timestamp: message.ts,
        // 用户发的图走 metadata.images（私有路径），由 Message 里的
        // UserAttachmentImage 带登录态解析；旧数据没有 images 时保持原样。
        ...(userImages.length > 0
          ? {
              attachments: userImages.map((url, index) => ({
                name: `图片${index + 1}`,
                url,
                isImage: true,
              })),
            }
          : message.is_image
            ? {
                attachments: [
                  {
                    name: '图片',
                    url: message.content,
                    isImage: true,
                  },
                ],
              }
            : {}),
      }
    }

    return {
      id: message.id,
      role: 'ai',
      charId: `group-${message.speaker_agent_id ?? message.speaker_name}`,
      speakerName: message.speaker_name,
      speakerAvatarUrl: message.speaker_icon || undefined,
      agentId: message.speaker_agent_id ?? undefined,
      timestamp: message.ts,
      lines: [message.content],
      imageUrl: message.is_image ? message.content : undefined,
      pointsConsumed: message.points_consumed ?? 0,
      tools: includeTools && toolCards.length > 0
        ? toolCards
        : undefined,
    }
  }

  const renderInvite = (m: GroupMessage) => {
    const done = generatedInviteIds.has(m.id)
    return (
      <div key={m.id} data-group-message className="flex justify-center">
        <div className="flex w-full max-w-[85%] items-center justify-between gap-3 rounded-lg border border-dashed border-purple-500/40 bg-purple-500/5 px-3 py-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-purple-500">
            <Sparkles className="size-3 shrink-0" />
            <span className="truncate">
              「{m.speaker_name}」想为你生成图片：{m.content}
            </span>
          </div>
          {generatingInviteId === m.id ? (
            <span className="shrink-0 text-[11px] text-(--color-text-secondary)">生成中…</span>
          ) : done ? (
            <span className="shrink-0 text-[11px] text-(--color-text-secondary)">已生成</span>
          ) : (
            <button
              type="button"
              onClick={() => void handleInviteConfirm(m)}
              className="shrink-0 cursor-pointer rounded-md bg-purple-500 px-2 py-0.5 text-[11px] text-white hover:opacity-90"
            >
              确认生成
            </button>
          )}
        </div>
      </div>
    )
  }

  /**
   * 群聊消息统一翻译成 DialogueMessage，交给与角色/剧情共用的 MessageTimeline。
   * 头像、说话人、积分由 Message 依据 speakerName / speakerAvatarUrl 渲染，
   * 这里只处理群聊特有的 narrator 与 invite 两种角色。
   */
  /** 过程面板里的说话人：取本轮成员的头像与昵称，与角色对话一致 */
  const thinkingCharacter = useMemo<DialogueCharacter | undefined>(() => {
    if (!thinking) return undefined
    const member = group?.members.find(
      (item) => String(item.agent_id) === thinking,
    )
    if (!member) return undefined
    // 用角色资料里的颜色/头像，名字颜色和头像与消息气泡（按 speakerName
    // 解析到同一份角色）一致；拿不到时才退回灰色和成员图标。
    const known = dialogueCharacters.byName[member.name]
    return {
      id: `group-${thinking}`,
      name: member.name,
      avatar: (member.name || '成').slice(0, 1),
      color: known?.color || '#64748B',
      tagline: '',
      status: '',
      emotion: '',
      avatarUrl: known?.avatarUrl || member.icon || undefined,
    }
  }, [thinking, group, dialogueCharacters.byName])

  const timelineMessages = useMemo<DialogueMessage[]>(() => {
    const result: DialogueMessage[] = []
    for (const message of messages) {
      if (message.role === 'narrator') {
        result.push({
          id: message.id,
          key: `group-narration:${message.id}`,
          role: 'narration',
          text: message.content,
          timestamp: message.ts,
        })
        continue
      }

      if (message.role === 'invite') {
        // 空正文占位，真正的邀请卡由 renderGroupOverride 渲染。
        result.push({
          id: message.id,
          key: `group-invite:${message.id}`,
          role: 'ai',
          charId: `group-invite-${message.id}`,
          speakerName: message.speaker_name,
          timestamp: message.ts,
          lines: [],
        })
        continue
      }

      result.push(
        toDialogueMessage(message, message.id === lastAssistantMessageId),
      )
    }

    // 正在流式生成、还没落库的那一条：用稳定 key 保证逐字更新时不重挂载。
    if (streamDraft && streamDraft.content.trim()) {
      result.push({
        id: -1,
        key: 'group-streaming',
        role: 'ai',
        charId: `group-${streamDraft.agentId}`,
        speakerName: streamDraft.name,
        speakerAvatarUrl: streamDraft.icon || undefined,
        agentId: streamDraft.agentId || undefined,
        timestamp: streamDraft.startedAt,
        lines: [streamDraft.content],
        streaming: true,
      })
    }
    return result
  }, [messages, lastAssistantMessageId, toolCards, streamDraft])

  /** 邀请卡不是标准气泡，走 MessageTimeline 的自定义渲染口子。 */
  const renderGroupOverride = (item: DialogueMessage) => {
    if (item.role !== 'ai' || !item.key?.startsWith('group-invite:')) {
      return null
    }
    const source = messages.find((message) => message.id === item.id)
    return source ? renderInvite(source) : null
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* 群头部 */}
      {showHeader ? (
        <div className="flex shrink-0 items-center gap-3 border-b border-(--color-border) px-4 py-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex cursor-pointer items-center text-(--color-text-secondary) hover:text-(--color-text-primary)"
            >
              <ChevronLeft className="size-4" />
            </button>
          )}
          {group ? (
            <>
              <GroupAvatar members={group.members} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-(--color-text-primary)">{group.name}</span>
                  <span className="shrink-0 rounded bg-(--color-accent)/10 px-1.5 py-0.5 text-[10px] text-(--color-accent)">
                    角色群聊
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-(--color-text-secondary)">
                  成员：{group.members.map((m) => m.name).join('、')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="secondary" size="sm" className="cursor-pointer" onClick={handleRename}>
                  <Pencil className="size-3" />
                  重命名
                </Button>
                <Button variant="secondary" size="sm" className="cursor-pointer" onClick={handleDelete}>
                  删除群聊
                </Button>
              </div>
            </>
          ) : (
            <span className="text-sm text-(--color-text-secondary)">{loading ? '加载中…' : '群聊不存在'}</span>
          )}
        </div>
      ) : null}

      {/* 消息列表：与角色对话、剧情对话共用同一个 MessageTimeline */}
      <div className="relative min-h-0 flex-1">
        <MessageTimeline
          messages={timelineMessages}
          conversationId={uuid}
          thinking={thinking}
          // 发送后立刻给「思考中」反馈：首发言人未确定时 thinking 为空，
          // 等待行只显示状态、不带头像/名字；start 带回真实 speaker 后再补上
          // 正确成员的身份。这样不会误以为没响应，也不会先显示错的人。
          sending={sending}
          thinkingStages={thinkingStages}
          thinkingStartedAt={thinkingStartedAt}
          thinkingReasoning={thinkingReasoning}
          thinkingTools={toolCards}
          roleplayCharacter={thinkingCharacter}
          characterOverrideScope="message"
          streamMode={groupOptions.streamMode}
          followSignal={followSignal}
          historyLoading={loading}
          historyHasMore={history.hasMore}
          historyLoadingOlder={history.loadingOlder}
          onLoadOlder={loadOlderMessages}
          renderOverride={renderGroupOverride}
          emptyState={
            messages.length === 0 && !loading ? (
              <p className="py-10 text-center text-xs text-(--color-text-secondary)">
                {group && group.members.length === 0
                  ? '群聊暂无可用成员，请重新创建群聊'
                  : '群聊已创建，发一句话开始吧'}
              </p>
            ) : undefined
          }
          footer={
            toolCards.length > 0 &&
            showStandaloneTools &&
            (!sending || interactionTool !== null) ? (
              <div className="ml-10 flex max-w-[78%] flex-col gap-2">
                {toolCards.map((tool) => (
                  <div
                    key={tool.id}
                    className="rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-xs text-(--color-text-secondary)"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`size-1.5 rounded-full ${
                          tool.status === 'running'
                            ? 'animate-pulse bg-amber-500'
                            : tool.status === 'done'
                              ? 'bg-emerald-500'
                              : 'bg-red-500'
                        }`}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {tool.label ||
                          describeToolCall(tool.name, tool.args)}
                      </span>
                    </div>
                    {interactionTool?.id === tool.id ? (
                      <InteractionCard
                        tool={interactionTool}
                        className="mt-2"
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null
          }
        />
      </div>

      {/* 输入区外层与角色单聊完全一致：这里只负责 z-30 常驻、不随消息区压缩。
          宽度与左右留白交给 DialogueComposer 自己处理：compact 模式贴边铺满
          （只有 px-3），展开模式自带 max-w-[780px] px-6。不要在这里再套一层
          px-6/max-w，否则群聊输入框会比单聊窄一圈。 */}
      <div className="relative z-30 w-full shrink-0">
        <DialogueComposer
          isGroup
          isStory={false}
          showHints={showHints}
          disabled={!loading && (!group || group.members.length === 0)}
          submitDisabled={loading}
          disabledHint={
            loading
              ? '群聊加载中…'
              : '群聊不存在或暂无可用成员'
          }
          sending={sending}
          waitingForInteraction={Boolean(interactionTool)}
          onShowHintsChange={setShowHints}
          onSend={(text, attachments) =>
            void handleSend(text, attachments)
          }
          onStop={stopSending}
          proactiveEnabled={proactiveEnabled}
          onToggleProactive={(enabled) => {
            if (!group) return
            void handleToggleProactive(enabled)
          }}
          cameraSessionActive={cameraSession.status === 'active'}
          terminalApprovalMode={terminalApprovalMode}
          conversationId={uuid}
          onToggleCameraSession={() => {
            if (
              cameraSession.status === 'active' ||
              cameraSession.status === 'starting'
            ) {
              stopCameraSession()
              return
            }
            void startCameraSession().catch((error) => {
              message.error(
                error instanceof Error
                  ? error.message
                  : '摄像头开启失败',
              )
            })
          }}
          onTerminalApprovalModeChange={(mode) =>
            setTerminalApprovalMode(mode)
          }
        />
      </div>
    </div>
  )
}
