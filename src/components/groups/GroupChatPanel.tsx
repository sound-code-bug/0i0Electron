import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { animate, stagger } from 'animejs'
import { ArrowDown, ArrowUp, AtSign, Bot, ChevronLeft, Coins, Image, Pencil, Sparkles, Square, X } from 'lucide-react'
import { ScrollArea } from '@/layout'
import GroupAvatar from '@/components/groups/GroupAvatar'
import { Switch } from '@/components/ui/switch'
import {
  deleteGroup,
  getGroupMessages,
  pollGroupMessages,
  renameGroup,
  storeGroupImage,
  streamGroupChat,
  toggleGroupProactive,
  type GroupConversation,
  type GroupMessage,
} from '@/services/api/client-groups'
import { ackBatchProactive } from '@/services/api/client-proactive'
import { getMySkills, type Skill } from '@/services/api/client-characters'
import {
  generateClientImage,
  parseSSEStream,
  type SSEPayload,
  type ToolResultPayload,
} from '@/services/api/client-chat'
import {
  describeToolCall,
  executeAgentTool,
} from '@/services/agent-tools'
import { getDialogueToolDefs } from '@/services/dialogue-toolset'
import { finishComputerUseTask } from '@/services/computer-use-recorder'
import {
  agentSoulKey,
  loadAgentMemory,
} from '@/services/agent-memory'
import { loadLocalMemoryContext } from '@/services/local-memory-context'
import { loadIdentityContext } from '@/services/skill-runtime'
import InteractionCard from '@/pages/dialogue/components/InteractionCard'
import type { ToolRecord } from '@/pages/dialogue/types'
import DialogueComposer from '@/pages/dialogue/components/DialogueComposer'
import Message from '@/pages/dialogue/components/Message'
import type { DialogueMessage } from '@/pages/dialogue/data'
import { useChatScroll } from '@/pages/dialogue/hooks/useChatScroll'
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
import Editor from '@/components/editor/Editor'
import { useAuthStore } from '@/stores/authStore'
import { shouldReduceMotion } from '@/utils/motion'

interface FunctionChip {
  key: string
  label: string
  active: boolean
  onClick: () => void
}

function FunctionChips({
  chips,
  disabled = false,
}: {
  chips: FunctionChip[]
  disabled?: boolean
}) {
  return (
    <ul className="flex flex-nowrap items-center gap-2 overflow-x-auto">
      {chips.map(({ key, label, active, onClick }) => (
        <li
          key={key}
          onClick={() => {
            if (!disabled) onClick()
          }}
          className={`shrink-0 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors select-none ${
            disabled ? 'pointer-events-none opacity-50' : ''
          } ${
            active
              ? 'border-(--color-accent)/35 bg-(--color-accent)/10 text-(--color-accent)'
              : 'border-(--color-border) text-(--color-text-secondary)'
          }`}
        >
          {label}
        </li>
      ))}
    </ul>
  )
}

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
  const [group, setGroup] = useState<GroupConversation | null>(null)
  const [messages, setMessages] = useState<GroupMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [atAgentId, setAtAgentId] = useState<number | null>(null)
  const [mentionOpen, setMentionOpen] = useState(false)
  /** @ 按钮 + 下拉容器 ref，用于点击外部关闭 */
  const mentionRef = useRef<HTMLDivElement | null>(null)
  /** 编辑器清空信号（发送成功后自增，触发 Editor 清空） */
  const [clearSignal, setClearSignal] = useState(0)
  /** @ 成员文本插入信号（选择成员后自增，触发 Editor 在光标处插入） */
  const [mentionSignal, setMentionSignal] = useState<{ n: number; text: string } | undefined>(undefined)
  const [points, setPoints] = useState<{ consumed: number; remaining: number | null } | null>(null)
  /** 功能开关（与角色对话一致：流式对话/分段回复/自动滚动） */
  const [groupOptions, setGroupOptions] = useState({
    streamMode: true,
    segmentedMode: true,
    autoScroll: true,
  })
  /** 生成图片模式：输入描述后回车直接生成图片 */
  const [imageGenMode, setImageGenMode] = useState(false)
  /** 主动消息开关 */
  const [proactiveEnabled, setProactiveEnabled] = useState(false)
  /** 技能 */
  const [allSkills, setAllSkills] = useState<Skill[]>([])
  const [skillIds, setSkillIds] = useState<number[]>([])
  const [skillsOpen, setSkillsOpen] = useState(false)
  /** 当前群聊回合的工具过程，与单聊共用同一执行器。 */
  const [toolCards, setToolCards] = useState<ToolRecord[]>([])
  const [interactionTool, setInteractionTool] = useState<ToolRecord | null>(null)
  /** 已确认生成图片的邀请消息 id */
  const [generatedInviteIds, setGeneratedInviteIds] = useState<Set<number>>(new Set())
  /** 正在生成图片的邀请消息 id */
  const [generatingInviteId, setGeneratingInviteId] = useState<number | null>(null)
  const {
    viewportRef,
    showScrollToBottom,
    scrollToBottom,
    followIfNeeded,
    resetToBottom,
  } = useChatScroll<HTMLDivElement>()
  const messageListRef = useRef<HTMLDivElement>(null)
  const animatedMessageCountRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  /** 当前登录用户（发送者头像/昵称，群聊内用自己的头像展示） */
  const authUserInfo = useAuthStore((s) => s.userInfo)
  const userAvatar = authUserInfo?.avatar || authUserInfo?.user_pic || ''
  const userName = authUserInfo?.user_nickname || '我'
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

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getGroupMessages(uuid)
      if (res.status === 200 && res.data) {
        setGroup(res.data.group)
        setProactiveEnabled(res.data.group.proactive_enabled === 1)
        setMessages(Array.isArray(res.data.messages) ? res.data.messages : [])
      }
    } catch {
      // 静默
    } finally {
      setLoading(false)
    }
    // 进入群聊：标记已读（更新 last_read_message_id），先本地乐观清零，再异步通知后端
    onConversationRead?.(uuid)
    void ackBatchProactive(uuid)
      .then((res) => {
        if (res.status === 200) {
          onConversationsChanged?.()
        } else {
          console.warn('[GroupChatPanel] ackBatchProactive non-200:', res)
        }
      })
      .catch((err) => {
        console.warn('[GroupChatPanel] ackBatchProactive failed:', err)
      })
  }, [uuid, onConversationsChanged, onConversationRead])

  useEffect(() => {
    void load()
  }, [load])

  // 加载可选技能列表：只列「已安装且已启用」的技能（与角色对话一致，未安装的不可选）
  useEffect(() => {
    void getMySkills()
      .then((res) =>
        setAllSkills(
          (res.data?.data ?? [])
            .filter((s) => s.is_enabled)
            .map((s) => ({
              id: s.skill_id,
              name: s.name,
              category: s.category,
              remark: s.remark,
            })) as Skill[],
        ),
      )
      .catch(() => { })
  }, [])

  // 点击 @ 容器外部时关闭成员下拉列表
  useEffect(() => {
    if (!mentionOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (mentionRef.current && !mentionRef.current.contains(e.target as Node)) {
        setMentionOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [mentionOpen])

  // 自动滚动只在用户原本位于底部时跟随。用户上滑阅读历史后，
  // 新消息和图片加载都不能把视口强行拉回底部。
  useEffect(() => {
    if (!groupOptions.autoScroll) return
    let rafId = 0
    cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(() => followIfNeeded())
    return () => cancelAnimationFrame(rafId)
  }, [messages, loading, groupOptions.autoScroll, followIfNeeded])

  useEffect(() => {
    animatedMessageCountRef.current = 0
    resetToBottom()
  }, [resetToBottom, uuid])

  useEffect(() => {
    const list = messageListRef.current
    if (!list) return
    const nodes = Array.from(list.querySelectorAll<HTMLElement>('[data-group-message]'))
    const fresh = nodes.slice(animatedMessageCountRef.current)
    animatedMessageCountRef.current = nodes.length
    if (!fresh.length || shouldReduceMotion()) return
    animate(fresh, {
      opacity: [0, 1],
      translateY: [8, 0],
      duration: 320,
      delay: stagger(35),
      ease: 'out(3)',
    })
  }, [messages.length])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  // 主动消息轮询：每 60s 拉取一次，成员长时间无互动时会主动发言
  useEffect(() => {
    const timer = setInterval(() => {
      // 未登录时跳过，避免无效请求（退出登录后停留在本页不继续轮询）
      if (!getClientToken()) return
      void pollGroupMessages(uuid)
        .then((res) => {
          const raw = res.data?.messages
          const incoming = Array.isArray(raw) ? raw : []
          if (incoming.length === 0) return
          setMessages((prev) => {
            const ids = new Set(prev.map((m) => m.id))
            const fresh = incoming.filter((m) => !ids.has(m.id))
            return fresh.length ? [...prev, ...fresh] : prev
          })
        })
        .catch(() => { })
    }, 60000)
    return () => clearInterval(timer)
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

  const atMember = group?.members.find((m) => m.agent_id === atAgentId)

  /** 生成图片模式：输入描述直接生成图片（用户主动生成，无参考图/无脸部要求） */
  const handleImageSend = async (text: string) => {
    setSending(true)
    setInput('')
    setClearSignal((n) => n + 1)
    try {
      const res = await generateClientImage({
        prompt: text,
        source: 'conversation',
      })
      if (res.status !== 200 || !res.data?.image_url) {
        throw new Error(res.info || '图片生成失败')
      }
      let imgId = -Date.now()
      try {
        const saved = await storeGroupImage(uuid, { image_url: res.data.image_url, speaker_agent_id: 0 })
        if (saved.data?.id) imgId = saved.data.id
      } catch (e: any) {
        console.warn('[group-image] 图片落库失败', e)
      }
      const imgMsg: GroupMessage = {
        id: imgId,
        role: 'user',
        speaker_agent_id: null,
        speaker_name: '我',
        speaker_icon: '',
        content: res.data.image_url,
        is_image: true,
        ts: Date.now(),
      }
      setMessages((prev) => [...prev, imgMsg])
      message.success('图片生成成功')
    } catch (e: any) {
      message.error(e?.message || '图片生成失败')
    } finally {
      setSending(false)
      setImageGenMode(false)
      setAtAgentId(null)
    }
  }

  /**
   * 一个群聊回合可能包含多次模型/工具往返。每次工具结果都回到发起调用的
   * 同一成员，并复用单聊的 executeAgentTool，因此桌面操作、浏览器、终端、
   * 技能脚本、审批、摄像头和图片工具在群聊里拥有同样的实际执行能力。
   */
  const runGroupTurn = async (input: {
    message: string
    atAgentId?: number
    toolResults?: ToolResultPayload[]
    assistantReasoningContent?: string
    images?: string[]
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
    round?: number
    signal: AbortSignal
  }): Promise<void> => {
    const round = input.round ?? 0
    let reasoning = ''
    let streamError = ''
    let responderAgentId = input.atAgentId ?? 0
    const pendingCalls: Array<{
      tool_call_id: string
      name: string
      arguments: string
    }> = []

    const { stream } = await streamGroupChat(
      uuid,
      input.message,
      input.atAgentId,
      skillIds,
      input.signal,
      {
        stream: groupOptions.streamMode,
        splitReply: groupOptions.segmentedMode,
        toolResults: input.toolResults,
        assistantReasoningContent:
          input.assistantReasoningContent,
        images: input.images,
        fileIds: input.fileIds,
        localFiles: input.localFiles,
        clientContext: input.clientContext,
        tools: getDialogueToolDefs(responderAgentId || undefined),
        clientSoul: input.clientSoul,
        clientMemoryContext: input.clientMemoryContext,
        identityContext: input.identityContext,
        virtualLifeEnabled: input.virtualLifeEnabled,
      },
    )

    await parseSSEStream(
      stream,
      (event, payload: SSEPayload) => {
        if (event === 'start') {
          responderAgentId =
            Number(payload.speaker_agent_id ?? responderAgentId) || 0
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
            setMessages((prev) =>
              prev.some((item) => item.id === msg.id)
                ? prev
                : [...prev, msg],
            )
          }
          return
        }
        if (event === 'reasoning') {
          reasoning += String(payload.content ?? '')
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
          setPoints({
            consumed: Number(payload.points_consumed ?? 0),
            remaining:
              typeof payload.remaining_points === 'number'
                ? payload.remaining_points
                : null,
          })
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
    if (pendingCalls.length === 0) {
      if (toolCards.length > 0) {
        finishComputerUseTask(uuid, 'done')
      }
      return
    }
    if (round >= 8) {
      const exhausted = pendingCalls.map((call) => ({
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments,
        content: JSON.stringify({
          ok: false,
          error: '工具调用轮次已达上限，请基于已有结果给出最终答复。',
        }),
      }))
      await runGroupTurn({
        ...input,
        message: '',
        atAgentId: responderAgentId,
        toolResults: exhausted,
        assistantReasoningContent: reasoning,
        round: round + 1,
      })
      return
    }

    const results: ToolResultPayload[] = []
    const toolImages: string[] = []
    for (const call of pendingCalls) {
      let result: ToolResultPayload
      const running: ToolRecord = {
        id: call.tool_call_id,
        name: call.name,
        args: call.arguments,
        label: describeToolCall(call.name, call.arguments),
        status: 'running',
      }
      setInteractionTool(running)
      try {
        result = await executeAgentTool(call, {
          conversationId: uuid,
          agentId: responderAgentId || undefined,
          agentName: group?.members.find(
            (member) =>
              member.agent_id === responderAgentId,
          )?.name,
          agentAvatar: group?.members.find(
            (member) =>
              member.agent_id === responderAgentId,
          )?.icon,
          signal: input.signal,
          supportsInteraction: true,
        })
      } catch (error) {
        result = {
          tool_call_id: call.tool_call_id,
          name: call.name,
          arguments: call.arguments,
          content: JSON.stringify({
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : String(error),
          }),
        }
      } finally {
        setInteractionTool(null)
      }
      results.push(result)
      if (result.clientImages?.length) {
        toolImages.push(...result.clientImages)
      }
      let ok = true
      try {
        const parsed = JSON.parse(result.content) as {
          ok?: boolean
        }
        ok = parsed.ok !== false
      } catch {
        ok = true
      }
      setToolCards((prev) =>
        prev.map((item) =>
          item.id === call.tool_call_id
            ? {
                ...item,
                status: ok ? 'done' : 'error',
                result: result.content,
              }
            : item,
        ),
      )
    }

    await runGroupTurn({
      ...input,
      message: '',
      atAgentId: responderAgentId,
      toolResults: results,
      assistantReasoningContent: reasoning,
      images: toolImages.length
        ? [...(input.images ?? []), ...toolImages]
        : input.images,
      round: round + 1,
    })
  }

  const handleSend = async (
    textArg?: string,
    attachments: ComposerAttachment[] = [],
  ) => {
    const text = (textArg ?? input).trim()
    if ((!text && attachments.length === 0) || sending) return
    if (imageGenMode) {
      await handleImageSend(text)
      return
    }
    const userMsg: GroupMessage = {
      id: -Date.now(),
      role: 'user',
      speaker_agent_id: null,
      speaker_name: '我',
      speaker_icon: '',
      content: text || '[附件]',
    }
    // 用户主动发送消息时回到最新位置；单纯收到新消息时不打断上滑阅读。
    scrollToBottom()
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setClearSignal((n) => n + 1)
    setSending(true)
    setPoints(null)
    setToolCards([])
    setInteractionTool(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const targetAgentId =
        atAgentId ??
        group?.next_agent_id ??
        group?.members[0]?.agent_id
      const targetMember = group?.members.find(
        (member) => member.agent_id === targetAgentId,
      )
      const [attachmentImages, fileIds, localFiles] = await Promise.all([
        resolveAttachmentImages(
          attachments.filter((item) => item.isImage),
        ).catch(() => []),
        Promise.resolve(collectAttachmentFileIds(attachments)),
        Promise.resolve(collectAttachmentLocalFiles(attachments)),
      ])
      const [clientMemoryContext, identityContext, soul] =
        await Promise.all([
          loadLocalMemoryContext(text).catch(() => ''),
          loadIdentityContext().catch(() => ''),
          targetAgentId
            ? loadAgentMemory(
                agentSoulKey(targetAgentId, targetMember?.name),
              ).catch(() => null)
            : Promise.resolve(null),
        ])
      await runGroupTurn({
        message: text,
        atAgentId: targetAgentId,
        clientSoul:
          soul?.content
            ?.replace(/<!--[\s\S]*?-->/g, '')
            .trim() || undefined,
        clientMemoryContext:
          clientMemoryContext || undefined,
        identityContext: identityContext || undefined,
        images: attachmentImages,
        fileIds,
        localFiles,
        // 群聊成员始终拥有连续情绪和关系；主动消息开关只控制是否主动开口。
        virtualLifeEnabled: true,
        signal: controller.signal,
      })
      if (group?.members.length) {
        const currentIndex = Math.max(
          0,
          group.members.findIndex(
            (member) => member.agent_id === targetAgentId,
          ),
        )
        const nextMember =
          group.members[(currentIndex + 1) % group.members.length]
        setGroup((current) =>
          current
            ? { ...current, next_agent_id: nextMember.agent_id }
            : current,
        )
      }
    } catch (e: any) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        message.error(e?.message || '发送失败')
      }
    } finally {
      setSending(false)
      setAtAgentId(null)
    }
  }

  const handleDelete = async () => {
    try {
      await deleteGroup(uuid)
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

  const toggleSkill = (id: number) => {
    setSkillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  /** 按换行拆分为多个气泡 */
  const splitLines = (text: string) =>
    text
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)

  /** 群聊正文里的 Markdown 图片直接显示为图片，不把本地/远程路径当文本露出来。 */
  const splitGroupImages = (text: string) => {
    const images: string[] = []
    const cleaned = text.replace(
      /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      (_match, url: string) => {
        if (url) images.push(url)
        return '\n'
      },
    )
    return { images, text: cleaned }
  }

  const toDialogueMessage = (
    message: GroupMessage,
    includeTools = false,
  ): DialogueMessage => {
    if (message.role === 'user') {
      return {
        id: message.id,
        role: 'user',
        text: message.content,
        timestamp: message.ts,
        ...(message.is_image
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

  const renderNarrator = (m: GroupMessage) => {
    const segments = groupOptions.segmentedMode ? splitLines(m.content) : [m.content]
    return (
      <div key={m.id} data-group-message className="flex flex-col items-center gap-1.5">
        {segments.map((seg, i) => (
          <div
            key={i}
            className="flex max-w-[85%] items-center gap-1.5 rounded-lg bg-purple-500/10 px-3 py-1.5 text-[11px] leading-relaxed text-purple-500"
          >
            {i === 0 && <Sparkles className="size-3 shrink-0" />}
            <span>{seg}</span>
          </div>
        ))}
      </div>
    )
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

  const renderSpeaker = (m: GroupMessage) => {
    const media = splitGroupImages(m.content)
    const segments = groupOptions.segmentedMode
      ? splitLines(media.text)
      : [media.text.trim()].filter(Boolean)
    return (
      <div key={m.id} data-group-message className="flex w-full items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-(--dlg-border) bg-(--color-accent)/15 text-[13px] font-medium text-(--color-accent)">
          {m.speaker_icon ? (
            <img src={attachUrl(m.speaker_icon)} alt={m.speaker_name} className="size-full object-cover" />
          ) : (
            <span>{m.speaker_name.slice(0, 1)}</span>
          )}
        </div>
        <div className="min-w-0">
          <p className="mb-1 text-[11.5px] font-medium text-(--dlg-text)">
            {m.speaker_name}
          </p>
          {m.is_image ? (
            <img
              src={attachUrl(m.content)}
              alt="群聊图片"
              onLoad={() => followIfNeeded()}
              className="max-w-[85%] rounded-2xl border border-(--dlg-border)"
            />
          ) : (
            <div className="flex flex-col gap-1.5">
              {media.images.map((url, index) => (
                <img
                  key={`${url}-${index}`}
                  src={attachUrl(url)}
                  alt={m.speaker_name}
                  onLoad={() => followIfNeeded()}
                  className="max-w-[85%] rounded-2xl border border-(--dlg-border)"
                />
              ))}
              {segments.map((seg, i) => (
                <div
                  key={i}
                  className="markdown-body w-fit max-w-[85%] rounded-2xl border border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) px-4 py-2.5 text-[15px] font-light leading-[1.85] whitespace-pre-wrap text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)]"
                >
                  {seg}
                </div>
              ))}
            </div>
          )}
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-(--dlg-text-muted)">
            <Coins className="size-3" strokeWidth={1.8} />
            <span>本次消耗 {m.points_consumed ?? 0} 积分</span>
          </div>
        </div>
      </div>
    )
  }

  /** 功能标签开关（与角色对话一致） */
  const functionChips: FunctionChip[] = useMemo(
    () => [
      {
        key: 'stream',
        label: '流式对话',
        active: groupOptions.streamMode,
        onClick: () =>
          setGroupOptions((p) => {
            const nextStream = !p.streamMode
            return { ...p, streamMode: nextStream }
          }),
      },
      {
        key: 'segmented',
        label: '分段回复',
        active: groupOptions.segmentedMode,
        onClick: () => setGroupOptions((p) => ({ ...p, segmentedMode: !p.segmentedMode })),
      },
      {
        key: 'autoScroll',
        label: '自动滚动',
        active: groupOptions.autoScroll,
        onClick: () => setGroupOptions((p) => ({ ...p, autoScroll: !p.autoScroll })),
      },
    ],
    [groupOptions],
  )

  /** 输入区底部工具栏（与角色对话一致：已选技能标签 + Enter 提示 + 发送/停止按钮） */
  const tools = useCallback(() => {
    const selectedSkills = allSkills.filter((s) => skillIds.includes(s.id))
    return (
      <div>
        {selectedSkills.length > 0 && (
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto px-3 pt-2 min-h-8">
            {selectedSkills.map((s, i) => (
              <span
                key={`${s.id}-${i}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-500"
              >
                <Sparkles className="size-3" />
                {s.name}
                <X
                  className="size-3 shrink-0 cursor-pointer opacity-60 hover:opacity-100"
                  onClick={() => toggleSkill(s.id)}
                />
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            {/* @ 成员按钮 + 成员下拉列表 */}
            <div ref={mentionRef} className="relative">
              <button
                type="button"
                onClick={() => setMentionOpen((v) => !v)}
                title="@ 某个成员"
                className={`flex size-6 cursor-pointer items-center justify-center rounded-md transition-colors ${mentionOpen
                    ? 'bg-(--color-border) text-(--color-accent)'
                    : 'text-(--color-text-secondary) hover:bg-(--color-border) hover:text-(--color-accent)'
                  }`}
              >
                <AtSign className="size-3.5" />
              </button>
              {mentionOpen && group && (
                <div className="absolute bottom-full left-0 z-10 mb-1 max-h-52 w-44 overflow-y-auto rounded-lg border border-(--color-border) bg-(--color-bg-primary) py-1 shadow-lg">
                  {group.members.map((m) => (
                    <button
                      key={m.agent_id}
                      type="button"
                      onClick={() => {
                        setAtAgentId(m.agent_id)
                        setMentionSignal((s) => ({ n: (s?.n ?? 0) + 1, text: `@${m.name} ` }))
                        setMentionOpen(false)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-xs text-(--color-text-primary) hover:bg-(--color-sidebar-hover)"
                    >
                      {m.icon && <img src={attachUrl(m.icon)} className="size-4 rounded-full" alt="" />}
                      <span className="truncate">{m.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="text-[11px] text-(--color-text-secondary)">Enter 发送，Shift + Enter 换行</span>
          </div>
          <button
            className="flex size-7 items-center justify-center rounded-full bg-(--color-accent) text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
            disabled={!sending && !input.trim()}
            onClick={sending ? stopSending : () => void handleSend()}
            title={sending ? '停止生成' : '发送'}
          >
            {sending ? <Square className="size-3 fill-current" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
      </div>
    )
  }, [input, sending, stopSending, handleSend, allSkills, skillIds, toggleSkill, group, mentionOpen, setAtAgentId, setMentionSignal])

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

      {/* 消息列表 */}
      <ScrollArea className="min-h-0 flex-1" viewportRef={viewportRef}>
        <div className="py-4">
          {messages.length === 0 ? (
            <p className="py-10 text-center text-xs text-(--color-text-secondary)">
              {group && group.members.length === 0
                ? '群聊暂无可用成员，请重新创建群聊'
                : '群聊已创建，发一句话开始吧'}
            </p>
          ) : (
            <div ref={messageListRef} className="mx-auto w-full max-w-[780px] space-y-6 px-6">
              {messages.map((message) => {
                if (message.role === 'invite') {
                  return renderInvite(message)
                }
                if (message.role === 'narrator') {
                  return renderNarrator(message)
                }
                return (
                  <div key={message.id} data-group-message>
                    <Message
                      item={toDialogueMessage(
                        message,
                        message.id === lastAssistantMessageId,
                      )}
                      isLatest={false}
                      agentId={message.speaker_agent_id ?? undefined}
                      streamMode={groupOptions.streamMode}
                    />
                  </div>
                )
              })}
              {toolCards.length > 0 && showStandaloneTools ? (
                <div className="ml-10 flex max-w-[78%] flex-col gap-2">
                  {toolCards.map((tool) => (
                    <div
                      key={tool.id}
                      data-group-message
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
              ) : null}
            </div>
          )}
        </div>
      </ScrollArea>
      {showScrollToBottom ? (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          className="absolute bottom-28 right-6 z-20 grid size-9 place-items-center rounded-full border border-(--dlg-border) bg-(--dlg-surface) text-(--dlg-text-secondary) shadow-lg backdrop-blur-md transition hover:text-(--dlg-text)"
          title="回到最新消息"
          aria-label="回到最新消息"
        >
          <ArrowDown className="size-4" />
        </button>
      ) : null}

      {/* 输入区（无可用成员时不显示） */}
      {group && group.members.length === 0 ? null : (
        <div className="hidden">
          {/* 工具行：与角色对话一致（流式/分段/自动滚动 + 技能 + 生成图片 + 主动） */}
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between pt-2 px-4">
            <div
              className="min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden"
              style={{ scrollbarWidth: 'none' as any }}
            >
                <div className="flex w-max items-center gap-2">
                  <FunctionChips chips={functionChips} disabled={sending} />

                {/* 技能选择（随对话注入） */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setSkillsOpen((v) => !v)}
                    title={skillsOpen ? '关闭技能选择' : '选择技能（随对话注入）'}
                    className={`flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] leading-none transition-colors disabled:opacity-50
                      ${skillIds.length > 0
                        ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                        : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:text-(--color-accent)'
                      }`}
                  >
                    <Sparkles className="size-3.5" />
                    {skillIds.length > 0 ? `技能 ${skillIds.length}` : '技能'}
                  </button>
                  {skillsOpen && (
                    <div className="absolute right-0 z-10 mt-1 w-56 overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-primary) py-1 shadow-lg">
                      <p className="px-3 py-1 text-[10px] text-(--color-text-secondary)">
                        技能（发言时 AI 会遵守）
                      </p>
                      {allSkills.length === 0 && (
                        <p className="px-3 py-1.5 text-[11px] text-(--color-text-secondary)">
                          还没有已启用的工具，请先到「工具」页安装
                        </p>
                      )}
                      {allSkills.map((s) => {
                        const active = skillIds.includes(s.id)
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleSkill(s.id)}
                            className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors ${active
                                ? 'bg-(--color-accent)/10 text-(--color-accent)'
                                : 'text-(--color-text-primary) hover:bg-(--color-sidebar-hover)'
                              }`}
                          >
                            <span className="truncate flex-1">{s.name}</span>
                            {active && <span>✓</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* 生成图片按钮：切换选中状态，输入描述后回车才发送"生成图片"指令 */}
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setImageGenMode((v) => !v)}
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
              {/* 主动对话开关（与角色对话一致） */}
              <label className="flex cursor-pointer items-center gap-1.5" title="开启后成员会主动发起对话">
                <Bot
                  className={`size-3.5 ${proactiveEnabled ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'}`}
                />
                <span
                  className={`text-[11px] leading-none ${proactiveEnabled ? 'text-(--color-text-primary)' : 'text-(--color-text-secondary)'
                    }`}
                >
                  主动
                </span>
                <Switch
                  checked={proactiveEnabled}
                  onCheckedChange={(v) => void handleToggleProactive(v)}
                  disabled={sending}
                  className="scale-75 origin-right"
                />
              </label>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-2xl shrink-0 px-4 py-3">
            {atMember && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] text-(--color-accent)">
                <AtSign className="size-3" />
                <span>{atMember.name}</span>
                <button
                  type="button"
                  onClick={() => setAtAgentId(null)}
                  className="ml-1 cursor-pointer text-(--color-text-secondary) hover:text-red-400"
                >
                  ✕
                </button>
              </div>
            )}
            <Editor
              placeholder={imageGenMode ? '输入图片描述，回车生成图片…' : '对全体成员说…'}
              onChange={setInput}
              tools={tools()}
              clearSignal={clearSignal}
              insertSignal={mentionSignal}
              onEnter={() => void handleSend()}
            />
            {points && (
              <p className="mt-1 px-3 text-[11px] text-(--color-text-secondary)">
                本轮回合消耗 {points.consumed} 积分
                {typeof points.remaining === 'number' ? ` · 剩余 ${points.remaining}` : ''}
              </p>
            )}
          </div>
        </div>
      )}
      {group && group.members.length > 0 ? (
        <DialogueComposer
          isGroup
          isStory={false}
          responderName={
            atMember?.name ??
            group.members.find(
              (member) =>
                member.agent_id === group.next_agent_id,
            )?.name
          }
          showHints={showHints}
          sending={sending}
          waitingForInteraction={Boolean(interactionTool)}
          onShowHintsChange={setShowHints}
          onSend={(text, attachments) =>
            void handleSend(text, attachments)
          }
          onStop={stopSending}
          proactiveEnabled={proactiveEnabled}
          onToggleProactive={(enabled) =>
            void handleToggleProactive(enabled)
          }
          cameraSessionActive={cameraSession.status === 'active'}
          terminalApprovalMode={terminalApprovalMode}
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
      ) : null}
    </div>
  )
}
