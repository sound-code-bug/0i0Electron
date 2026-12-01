import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import { Mic, MicOff, PhoneOff, Volume2, VolumeX, Minus, X, Grip, Pin, PinOff } from "lucide-react"

import { attachUrl } from "@/utils/attach"
import { cn } from "@/lib/utils"
import {
  getConversationMessages,
  streamChat,
  type ToolResultPayload,
} from "@/services/api/client-chat"
import { getAgentDetail } from "@/services/api/client-characters"
import { executeAgentTool, describeToolCall } from "@/services/agent-tools"
import { getDialogueToolDefs } from "@/services/dialogue-toolset"
import { getClientRuntimeContext } from "@/services/client-context"
import {
  buildRoutedTools,
  takeRoutedCapabilityKeys,
  takeRoutedSkillIds,
} from "@/services/capability-router"
import { toToolIdsPayload } from "@/services/tool-id-map"
import { parseSSEStream } from "@/services/api"
import {
  playSpeechUrl,
  type SpeechPlayback,
} from "@/services/voice-call"
import {
  startBackendListening,
  type BackendListening,
} from "@/services/voice-asr"
import { useVoiceCallDefaults } from "@/components/settings/useSettings"
import VoiceWave from "@/pages/dialogue/components/VoiceWave"
import { splitForSpeech, synthesizeSpeech } from "@/services/voice-speech"
import { isObviousFastChat } from "@/services/fast-chat"

/**
 * 独立语音通话窗口（主进程加载 #/voice-call-window）。
 *
 * 为什么单独开窗而不是主窗口里的浮层：通话本身是「一边说话一边干别的」，
 * 用户经常切到浏览器查资料、看别的会话。做成独立 BrowserWindow 后可以拖到
 * 副屏、置顶显示，主窗口最小化也不影响这通电话。
 *
 * 这一页自己持有全部通话状态（识别、合成、播放），主进程只负责开窗/关窗，
 * 避免把媒体状态拆到两个进程里。挂断时通过 IPC 通知主窗口收尾。
 */

const MAX_CAPTIONS = 40

interface Caption {
  id: string
  role: "user" | "assistant"
  text: string
}

interface CallTarget {
  conversationId: string
  agentName: string
  avatarUrl: string
  /**
   * 角色 id。
   *
   * 打开窗口时主进程把它拼进了 query（`agent=`），但之前没读，
   * 于是通话窗既拿不到开场白，也无法按角色做工具权限过滤——
   * 而工具权限恰恰是按 agentId 存的，读不到就等于全量放开或全量禁用。
   */
  agentId: string
}

/** 秒数 → mm:ss；超过一小时才显示 h:mm:ss。 */
function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const pad = (value: number) => String(value).padStart(2, "0")
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`
}

function readTarget(search: string): CallTarget {
  const params = new URLSearchParams(search)
  return {
    conversationId: params.get("conversation") ?? "",
    agentName: params.get("name") ?? "",
    avatarUrl: params.get("avatar") ?? "",
    agentId: params.get("agent") ?? "",
  }
}

export default function VoiceCallWindowPage() {
  const location = useLocation()
  const [target, setTarget] = useState<CallTarget>(() =>
    readTarget(location.search),
  )
  const [microphoneOn, setMicrophoneOn] = useState(true)
  const [speakerOn, setSpeakerOn] = useState(true)
  const [speaking, setSpeaking] = useState(false)
  const [pinned, setPinned] = useState(true)
  /** 最近一次语音合成失败的原因，展示给用户而不是静默吞掉。 */
  const [speechError, setSpeechError] = useState("")
  const [connecting, setConnecting] = useState(false)
  /** 已把话发给模型、还没拿到回复：状态行显示「正在想…」。 */
  const [waitingReply, setWaitingReply] = useState(false)
  /**
   * 当前这一路麦克风流。
   *
   * 由录音层创建并回传，波形直接复用它。两处各自 getUserMedia 会在
   * Windows 上抢设备，导致波形和识别都拿到静音。
   */
  const [micStream, setMicStream] = useState<MediaStream | null>(null)
  const [interimText, setInterimText] = useState("")
  /**
   * 工具执行中的状态提示（「查看目录：H:\0i0」这类）。
   *
   * 不能复用 interimText：那个字段渲染时会带上「我」前缀，
   * 表示「用户正在说的话」。把工具状态塞进去，界面上就成了
   * 「我 查看目录：H:\0i0」，看起来像用户自己念了一句命令。
   * 这里单独一份状态，只挂在状态行上，不进字幕区。
   */
  const [toolStatus, setToolStatus] = useState("")
  /** ASR 正在把已切好的一段转成文字；这一状态需要立刻反馈给用户。 */
  const [recognizing, setRecognizing] = useState(false)
  const [captions, setCaptions] = useState<Caption[]>([])
  const [captionsExpanded, setCaptionsExpanded] = useState(false)
  const [ended, setEnded] = useState(false)

  /*
   * 通话时长。
   *
   * 计时基准放在 ref 里而不是 state：每次重渲染都重新取 now() 会让秒数
   * 抖动，而且 state 更新本身也会触发重渲染，容易滚雪球。这里只在 1s
   * 定时器里把「已过去的秒数」写进 state，显示用。
   * 挂断后把最终秒数冻结，继续显示「通话时长 03:12」而不是归零。
   */
  const callStartedAtRef = useRef<number>(Date.now())
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [endedAtSeconds, setEndedAtSeconds] = useState<number | null>(null)

  const defaults = useVoiceCallDefaults()
  const listeningRef = useRef<BackendListening | null>(null)
  const playbackRef = useRef<SpeechPlayback | null>(null)
  /** TTS 播放串行队列：边生成边播时，新句子必须排在旧句子后面。 */
  const speakQueueRef = useRef<Promise<void>>(Promise.resolve())
  const busyRef = useRef(false)
  const micOnRef = useRef(true)
  const speakerOnRef = useRef(true)
  const endedRef = useRef(false)
  /**
   * 当前是否正在播放角色语音。
   *
   * startListening 的回调只在挂载时创建一次，闭包里读 state 会永远是
   * 初始值 false。用 ref 才能让 onFinal 拿到「此刻」的真实状态。
   */
  const speakingRef = useRef(false)
  speakingRef.current = speaking
  /** 当前进行到第几轮问答：旧一轮返回时用它判断是否已被新输入取代。 */
  const turnSeqRef = useRef(0)
  const captionSeq = useRef(0)
  const speechOptionsRef = useRef({ voice: "", speed: 1 })
  speechOptionsRef.current = {
    voice: defaults.voice,
    speed: defaults.speed,
  }
  const captionListRef = useRef<HTMLDivElement>(null)

  const displayName = target.agentName || "角色"
  const avatar = target.avatarUrl ? attachUrl(target.avatarUrl) : ""

  const pushCaption = useCallback((role: Caption["role"], text: string) => {
    const value = text.trim()
    if (!value) return
    captionSeq.current += 1
    const id = `vc-${captionSeq.current}`
    setCaptions((current) => {
      const next = [...current, { id, role, text: value }]
      return next.length > MAX_CAPTIONS ? next.slice(-MAX_CAPTIONS) : next
    })
  }, [])

  const stopPlayback = useCallback(() => {
    playbackRef.current?.stop()
    playbackRef.current = null
    setSpeaking(false)
  }, [])

  /** 合成并逐句播放；中途挂断立即停止。 */
  const speak = useCallback(async (text: string) => {
    if (!speakerOnRef.current) return
    const chunks = splitForSpeech(text)
    if (chunks.length === 0) return
    setSpeechError("")
    setSpeaking(true)
    let failed = 0

    /*
     * 流水线合成：播第一句的同时先把后面几句合成好。
     *
     * 之前是一句一句串行——合成、播完、再合成下一句，每句都要等一次
     * 完整网络往返。长回复五六句时，光是等合成就能拖出十秒以上，
     * 用户听到的是「说一句、静默两秒、再说一句」。
     *
     * 现在把合成提前并发发起，播放仍然严格按顺序：音频按句排列，
     * 前一句放完立刻就能播下一句，中间没有等待空档。
     * 并发数限制在 3，避免一次把整段回复全推给 TTS 服务触发限流。
     */
    const CONCURRENCY = 3
    const pending: Array<Promise<string | null>> = []
    const startSynthesis = (index: number): Promise<string | null> => {
      const chunk = chunks[index]
      if (!chunk) return Promise.resolve(null)
      return synthesizeSpeech(chunk, {
        voice: speechOptionsRef.current.voice || undefined,
        speed: speechOptionsRef.current.speed,
      }).catch(() => null)
    }

    // 预取前 N 句；之后每消费一句补一句，保持窗口一直有半成品待播。
    for (let i = 0; i < Math.min(CONCURRENCY, chunks.length); i += 1) {
      pending.push(startSynthesis(i))
    }

    /** 已经走完「取 URL → 播放 → 释放」的最后一个索引，用于收尾时跳过。 */
    let consumedUpTo = -1
    for (let index = 0; index < chunks.length; index += 1) {
      if (endedRef.current || !speakerOnRef.current) break
      const url = await pending[index]
      // 消费掉就补下一句，让合成始终跑在播放前面。
      const nextIndex = index + CONCURRENCY
      if (nextIndex < chunks.length) {
        pending.push(startSynthesis(nextIndex))
      }
      if (!url) {
        failed += 1
        continue
      }
      if (endedRef.current || !speakerOnRef.current) {
        URL.revokeObjectURL(url)
        break
      }
      try {
        const playback = playSpeechUrl(url)
        playbackRef.current = playback
        await playback.done
        playbackRef.current = null
      } finally {
        URL.revokeObjectURL(url)
        consumedUpTo = index
      }
    }

    /*
     * 释放没来得及播的预取音频。
     *
     * 只处理 index 之后的项：已经播过的那几句在循环里已经 revoke 过，
     * 再释放一次会让浏览器抛「无效 URL」，虽然无害但会刷日志。
     */
    for (let i = Math.min(pending.length, chunks.length); i-- > 0; ) {
      if (i <= consumedUpTo) continue
      void pending[i]
        .then((url) => {
          if (url) URL.revokeObjectURL(url)
        })
        .catch(() => {})
    }
    setSpeaking(false)
    if (failed > 0 && failed === chunks.length) {
      setSpeechError((prev) => prev || "语音合成全部失败，请检查后台 TTS 配置")
    }
  }, [])

  /** 把一句台词排进播放队列；上一句播完才开始下一句。 */
  const queueSpeech = useCallback(
    (text: string): Promise<void> => {
      const next = speakQueueRef.current.then(() => speak(text))
      speakQueueRef.current = next.catch(() => undefined)
      return next
    },
    [speak],
  )

  /**
   * 把一句话发给模型，并把这一轮里的工具调用真正执行掉。
   *
   * 历史包袱：以前通话窗是「纯语音」形态——不传工具定义，还专门让后端
   * 叮嘱模型「需要动手就说回窗口发我一句」。用户听到的因此永远是推脱：
   * 「桌面上那个文件是吧，你回窗口发我一句我就去看」。通话和打字本来就是
   * 同一个助理，能力不该因为换了个界面就消失。
   *
   * 现在通话窗自己走完整的工具循环：下发工具集 → 收到 tool_call →
   * 用和对话页同一个执行器跑 → 把结果回传 → 继续下一轮，直到模型给出
   * 可以直接朗读的正文。工具执行期间用一句轻提示占用状态行，
   * 不必等工具跑完再让用户干等着不知道发生了什么。
   */
  const askModel = useCallback(
    async (
      text: string,
      onSentence?: (line: string) => void | Promise<void>,
    ): Promise<boolean> => {
      const conversationId = target.conversationId
      if (!conversationId) return false

      /*
       * 历史快照改为懒加载：原来每轮开头都先等一次 /messages 网络往返，
       * 只为在「流式完全没吐正文」的罕见情况下找兜底回复。
       * 现在流式每句都直接播放，正常轮次根本用不到它——省掉这一段
       * 串行等待，直接体现在「说完 → 开口」的延迟上。
       */
      let knownIds: Set<number> | null = null

      /*
       * 工具集与对话页同一份来源，权限过滤也在里面做完了。
       * 语音窗同样运行在 Electron 渲染进程里，preload 已经把
       * desktopTools / desktopControl 暴露给了所有窗口，
       * 所以这些工具在这里是真能执行的，不是摆设。
       */
      const agentIdNum = Number(target.agentId) || undefined
      /*
       * 和对话页一样先跑一次能力预路由。
       *
       * 不做这一步，模型每句都要在全量工具里挑，prompt 长、首字慢；
       * 更麻烦的是服务端拿不到「这轮大概需要哪组能力」的判断，
       * 只能再从工具集反推，容易多绕一轮 select_capability。
       * 通话本来就靠「接得快」，这一两百毫秒值得花。
       */
      const routedTools = await buildRoutedTools(
        conversationId,
        getDialogueToolDefs(agentIdNum, conversationId),
        text,
        false,
      )
      const tools = routedTools
      /*
       * 只传工具 id 而不是完整 schema：一套工具定义两万多字符，
       * 每轮都塞进请求体既慢又把上下文挤满。服务端按注册表还原，
       * 和对话页保持同一种传法。
       */
      const toolIdsPayload = toToolIdsPayload(tools)
      const routedSkillIds = takeRoutedSkillIds(conversationId)
      const routedCapabilityKeys = takeRoutedCapabilityKeys(conversationId)
      let toolResults: ToolResultPayload[] = []
      /*
       * 工具轮上限：通话强调「快进快出」，但读文件、跑条命令这类任务
       * 三步以内基本能收尾。给到 12 轮，既不会把人聊着聊着打断，
       * 也不会因为模型反复试错把一通电话拖成十几分钟。
       */
      const MAX_TOOL_ROUNDS = 12
      /*
       * 边生成边播：流式正文每凑够一个完整句子就立刻交给调用方念出来。
       *
       * 之前是等整段回复全部生成完（done 事件）才一次性开始 TTS，
       * 用户要盯着「正在接通…」十几秒才听到第一句话——那是整段生成
       * 时间加上首句 TTS 时间叠出来的。通话里第一句话最重要：它告诉
       * 用户「我听到了，正在想」，所以必须按句提前出口。
       *
       * emitChain 把句子串行化：SSE 解析不能被 TTS 的 await 卡住，
       * 但播放必须按顺序（否则后一句会插到前一句前面）。
       */
      let streamedSentUpTo = 0
      let deliveredAny = false
      let emitChain: Promise<void> = Promise.resolve()
      const sentenceBoundary = /[。！？!?；;\n]/
      const emitReadySentences = (text: string) => {
        for (let i = streamedSentUpTo; i < text.length; i += 1) {
          if (!sentenceBoundary.test(text[i] ?? "")) continue
          const sentence = text.slice(streamedSentUpTo, i + 1).trim()
          streamedSentUpTo = i + 1
          if (!sentence || !onSentence) continue
          deliveredAny = true
          emitChain = emitChain
            .then(() => onSentence(sentence))
            .catch(() => undefined)
        }
      }
      /*
       * 工具续轮要把上一轮的思考内容一起回传，否则支持 reasoning 的模型
       * 每次续轮都像失忆——主对话页也是这么做的。首轮没有上一轮，留空即可。
       */
      let toolRoundReasoning = ""
      /*
       * 最后一轮工具执行完必须再做一次纯收尾请求。
       *
       * 主对话页在到达轮次上限时会保留工具结果、但不再下发工具定义，
       * 逼模型用自然语言交代当前进展。通话窗如果直接退出循环，用户听到
       * 的就是「查看目录」之后一片安静——看起来像电话断线，而不是任务
       * 到了安全阀。这里补一次同样的收尾请求。
       */
      let needsFinalSummary = false

      /*
       * 多跑一轮是为了给 MAX_TOOL_ROUNDS 之后的纯收尾请求留位置；
       * 这一轮 forceFinal 会去掉工具定义，只让模型用自然语言交代进展。
       */
      for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round += 1) {
        if (endedRef.current) break
        const forceFinal = needsFinalSummary
        needsFinalSummary = false
        const pendingTools: Array<{
          tool_call_id: string
          name: string
          arguments: string
        }> = []
        let streamed = ""
        // 每个工具轮都是一份新的 streamed，句子游标必须跟着归零。
        streamedSentUpTo = 0

        const { stream } = await streamChat(
          {
            conversationUuid: conversationId,
            // 续轮不再重复发用户原文：服务端据 tool_results 判断这是同一轮的继续。
            message: round === 0 ? text : "",
            stream: true,
            splitReply: true,
            // 注册表里认得的走 tool_ids；不认识的自建工具带上完整 schema 兜底。
            tools:
              forceFinal || toolIdsPayload.fallbackDefs.length === 0
                ? undefined
                : toolIdsPayload.fallbackDefs,
            toolIds:
              forceFinal || toolIdsPayload.toolIds.length === 0
                ? undefined
                : toolIdsPayload.toolIds,
            toolResults: toolResults.length ? toolResults : undefined,
            assistantReasoningContent: toolRoundReasoning || undefined,
            agentId: agentIdNum,
            // 预路由的结论要显式带给服务端：避免它再从 tools 反推一遍，
            // 也避免「客户端裁一次、服务端再裁一次」把工具裁空。
            prefetchedCapabilityKeys:
              round === 0 && routedCapabilityKeys.length
                ? routedCapabilityKeys
                : undefined,
            skillIds: round === 0 && routedSkillIds.length ? routedSkillIds : undefined,
            /*
             * 复用对话页那套完整运行时上下文（平台、时区、各项能力开关）。
             * 只额外叠两个字段：
             * - voice_call：后端据此收敛回复长度、跳过重决策，但不再据此禁用工具；
             * - tool_round：让模型知道自己已经在同一轮里跑了几次工具，
             *   避免它把「刚开局」当成事实，侦察两步就收尾。
             *
             * 能力开关（desktop_tools / terminal / filesystem_read …）是必须的：
             * 后端会拿它和客户端实际上报的工具交叉校验，
             * 缺了就会被判成「没有执行能力」，从而又回到只能推脱的老路。
             */
            clientContext: {
              ...getClientRuntimeContext(
                agentIdNum,
                false,
                conversationId,
                false,
              ),
              voice_call: true,
              /*
               * 明显的寒暄短句（你好/在吗/嗯/谢谢…）走快速通道：后端跳过
               * 决策模型与记忆召回（合计约 2 秒固定开销）。只认确定性规则，
               * 任何任务关键词都不走，避免为了快漏掉工具执行。
               */
              voice_call_fast:
                round === 0 && !forceFinal && isObviousFastChat(text),
              // 收尾轮不能再说「继续动手」，否则模型只会输出被剔除的调用标记。
              ...(forceFinal || round === 0 ? {} : { tool_round: round }),
            },
            // 续轮必须显式声明，服务端据此跳过决策/风控并把模式钉死在 task，
            // 否则模型会被当成新一句话重新判成闲聊，工具链就此断掉。
            toolContinuation: round > 0,
          },
          undefined,
        )

        await parseSSEStream(stream, (event, payload) => {
          if (event === "chunk") {
            const content = String(payload.content ?? "")
            if (content) {
              streamed += content
              // 每收到一块就试试有没有凑够一句，够了立刻排队播放。
              emitReadySentences(streamed)
            }
            return
          }
          if (event === "reasoning") {
            toolRoundReasoning += String(payload.content ?? "")
            return
          }
          if (event === "tool_call") {
            pendingTools.push({
              tool_call_id: String(payload.tool_call_id ?? ""),
              name: String(payload.name ?? ""),
              arguments: String(payload.arguments ?? "{}"),
            })
            return
          }
          if (event === "done") {
            // done 里带完整正文时以它为准，弥补弱网下可能丢失的尾包。
            const reply = typeof payload.reply === "string" ? payload.reply : ""
            if (reply.length > streamed.length) {
              streamed = reply
              // 完整正文可能补出 chunk 阶段没收到的句子，立刻补播。
              emitReadySentences(streamed)
            }
          }
        }, () => {}, undefined)

        /*
         * 本轮正文已经在 chunk 阶段按句流式播放了，这里只处理尾部
         * 没有标点结尾的残句（done 帧可能带来比 streamed 更长的正文）。
         */
        const tail = streamed.slice(streamedSentUpTo).trim()
        if (tail) {
          streamedSentUpTo = streamed.length
          if (onSentence) {
            deliveredAny = true
            emitChain = emitChain
              .then(() => onSentence(tail))
              .catch(() => undefined)
          }
        }

        // 本轮没有工具调用：说完就是收尾。
        if (pendingTools.length === 0) break

        /*
         * 有工具调用就必须执行完再续轮，否则服务端会留着一条永远
         * pending 的工具轮，下一通电话的上下文也会跟着坏掉。
         */
        const results: ToolResultPayload[] = []
        for (const call of pendingTools) {
          if (endedRef.current) break
          // 状态行给用户一个「正在做事」的即时反馈，避免以为卡住了。
          setToolStatus(describeToolCall(call.name, call.arguments) || "正在执行…")
          try {
            results.push(
              await executeAgentTool(call, {
                conversationId,
                agentId: agentIdNum,
                agentName: target.agentName,
                agentAvatar: target.avatarUrl,
                userText: text,
                /*
                 * 通话里没有逐项确认的卡片可用：电话中弹一个审批框，
                 * 用户既看不见也不方便点。
                 *
                 * 这里显式声明「无交互面」。完全访问 / 最大权限模式下，
                 * 审批类工具会自动放行；未授权时则返回一条结构化失败，
                 * 让模型用口语告诉用户「这个操作得你在窗口里点一下同意」，
                 * 而不是让界面卡在一张没人看得到的审批卡上。
                 */
                supportsInteraction: false,
              }),
            )
          } catch (error) {
            results.push({
              tool_call_id: call.tool_call_id,
              name: call.name,
              arguments: call.arguments,
              content: JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              }),
            })
          }
        }
        setToolStatus("")
        toolResults = results
        // 思考内容属于本轮自己；续轮只回放刚收尾的这一段，不把前面几轮累加。
        toolRoundReasoning = ""

        // 到达安全阀：下一轮转成不带工具的收尾请求，把当前进展说成一句话。
        if (round === MAX_TOOL_ROUNDS) needsFinalSummary = true
      }

      // 等排队的句子全部播完，再结束这一轮。
      await emitChain

      if (deliveredAny) return true

      /*
       * 兜底：接口没直接吐出正文时，从历史里找比发送前更新的 AI 消息。
       * 工具轮之后模型可能把答复写进了下一轮，而流式正文为空。
       */
      const after = await getConversationMessages(conversationId, { limit: 20 })
      if (!knownIds) {
        // 理论上这里不会发生（流至少吐过 chunk），真没有快照时把本轮全部
        // assistant 消息视为新消息，取最后一条兜底。
        knownIds = new Set()
      }
      const fresh = (after.data?.messages ?? []).filter(
        (item) => !knownIds.has(item.id) && item.role === "assistant",
      )
      const latest = fresh[fresh.length - 1]
      const fallback = latest?.content?.trim()
      if (fallback && onSentence) {
        await onSentence(fallback)
        return true
      }
      return false
    },
    [target.conversationId, target.agentId, target.agentName, target.avatarUrl],
  )

  const resumeListening = useCallback(() => {
    if (endedRef.current || !micOnRef.current) return
    listeningRef.current?.resume()
  }, [])

  const pauseListening = useCallback(() => {
    listeningRef.current?.pause()
    setInterimText("")
    setRecognizing(false)
  }, [])

  const runTurn = useCallback(
    async (text: string) => {
      /*
       * 上一轮还没返回时又听到一句：不能直接丢掉。
       *
       * 之前这里 `if (busyRef.current) return`，用户在模型思考期间补一句
       * 「不对，我是说……」，那句话就永远消失了——表现就是「说了没反应」。
       * 现在允许打断：旧一轮的结果回来时用 turnSeq 判断是否已过期。
       */
      busyRef.current = true
      const turnId = ++turnSeqRef.current
      pushCaption("user", text)
      pauseListening()
      stopPlayback()
      setConnecting(true)
      setWaitingReply(true)
      try {
        /*
         * askModel 现在边生成边播：每凑够一句完整的话就通过回调念出来，
         * 不再等整段回复生成完。回调里第一句落地就把「正在接通…」
         * 换成正常的说话状态，用户不再对着状态行干等十几秒。
         */
        const spoke = await askModel(text, async (line) => {
          if (turnId !== turnSeqRef.current || endedRef.current) return
          // 第一句已经出口，状态行从「接通中」切到说话/在听，别再挂着旧状态。
          setConnecting(false)
          pushCaption("assistant", line)
          await queueSpeech(line)
        })
        setConnecting(false)
        // 这一轮已经被更新的输入取代：丢弃旧回复，避免答非所问。
        if (turnId !== turnSeqRef.current) return
        if (endedRef.current || !spoke) return
        listeningRef.current?.pause()
      } catch (error) {
        if (turnId !== turnSeqRef.current) return
        setConnecting(false)
        // 模型调用失败必须显示原因，否则用户只会看到「没有回答」。
        setSpeechError(
          error instanceof Error ? error.message : "模型没有返回内容",
        )
      } finally {
        if (turnId === turnSeqRef.current) setWaitingReply(false)
        // 只有最新一轮才有资格释放忙碌标记，否则旧轮结束会把新轮"放行"掉。
        if (turnId === turnSeqRef.current) {
          busyRef.current = false
          resumeListening()
        }
      }
    },
    [askModel, pauseListening, pushCaption, queueSpeech, resumeListening, stopPlayback],
  )

  const startListening = useCallback(() => {
    if (listeningRef.current) return
    const instance = startBackendListening({
      onFinal: (text) => {
        if (endedRef.current) return
        /*
         * 模型正在说话时用户插话：打断它。
         *
         * 分支里不能返回 null，否则这句话就丢了——用户明明说了，
         * 界面上却没有一个字。这里打断播放后仍然把话交给模型，
         * 由它在新一轮里回应用户的插话。
         */
        if (speakingRef.current) {
          stopPlayback()
          listeningRef.current?.pause()
        }
        // 正在等模型回复时，用户又说了一句：同样要处理，不能静默吞掉。
        void runTurn(text)
      },
      // 后端 ASR 不返回逐字中间结果：只显示「正在识别…」，避免写假字。
      onLevel: (level) => {
        /*
         * 把当前音量回显在字幕区：说「没识别到」时，这一行能立刻区分
         * 「麦克风根本没收到声音」和「收到了但没切出句子」。
         * 只有明显有声时才提示，安静时不刷字。
         */
        setInterimText(level > 0.02 ? "正在听…" : "")
      },
      onRecognizing: (active) => {
        /*
         * 静音切段后到文字返回之间通常有一两秒。原先这里没有任何状态，
         * 用户看到的最后一行还是「正在听…」，就会以为识别卡住了。
         * 切段时立即切成「正在识别…」，返回后再交还给音量提示。
         */
        setRecognizing(active)
        if (active) setInterimText("正在识别…")
      },
      onError: (reason) => {
        micOnRef.current = false
        setMicrophoneOn(false)
        listeningRef.current?.stop()
        listeningRef.current = null
        /*
         * 流已经不可用了：清掉引用，波形随之退回静止状态。
         * 注意不要把旧 stream 留着——音轨已停止的流挂给 analyser
         * 会一直读出全零，界面看起来像「在听但其实没数据」。
         */
        setMicStream(null)
        setSpeechError(reason || "麦克风不可用")
      },
      // 录音层拿到流后回传，波形复用它而不是再开一路。
      onStream: (stream) => setMicStream(stream),
    })
    listeningRef.current = instance
  }, [runTurn, speaking, stopPlayback])

  /**
   * 接通后由角色主动开口。
   *
   * 用途有两个：一是通话体验本身——微信语音接起来对方先「喂」一声，
   * 比默默等你说更自然；二是给出一条不依赖麦克风的验证路径，
   * 麦克风或识别有问题时，至少能确认「模型说话 → 合成 → 播放」这段是通的。
   *
   * 台词取角色的开场白（opening_lines / narration），纯本地朗读，
   * 不往对话历史里塞一条假用户消息。
   */
  const greetOnConnect = useCallback(async () => {
    if (endedRef.current || !speakerOnRef.current) return
    let line = ""
    try {
      const agentId = Number(new URLSearchParams(location.search).get("agent") ?? 0)
      if (agentId > 0) {
        const detail = await getAgentDetail(agentId)
        /*
         * 只用开场白，不拿旁白凑数。
         *
         * 开场白是角色「说出口」的第一句，念出来自然；旁白是第三人称描写
         * （「趴在聊天框边上，尾巴晃了一下」），直接朗读会像有人在读小说，
         * 而不是接电话的人在说话。没有开场白就走下面的兜底问候。
         */
        const opening = (detail?.data?.opening_lines ?? [])
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
        line = opening[0] ?? ""
      }
    } catch {
      // 拿不到角色设定不影响通话，下面用兜底问候。
    }
    if (!line) line = "喂，能听到吗？"
    if (endedRef.current) return
    pushCaption("assistant", line)
    // 开场白要用角色声音读出来，而不是只显示字幕。
    await speak(line)
  }, [location.search, pushCaption, speak])

  const hangUp = useCallback(() => {
    endedRef.current = true
    setEnded(true)
    // 冻结时长：挂断后继续显示这通电话打了多久，不是归零。
    setEndedAtSeconds(
      Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000)),
    )
    setSpeaking(false)
    setConnecting(false)
    setInterimText("")
    setToolStatus("")
    setRecognizing(false)
    listeningRef.current?.stop()
    listeningRef.current = null
    stopPlayback()
    void window.voiceCallWindow?.hangup()
  }, [stopPlayback])

  // 首次进入：按设置页默认值起手，并开始收音。
  useEffect(() => {
    /*
     * 计时从这里开始，而不是模块加载时。
     *
     * 组件挂载前还有窗口创建、IPC 往返等耗时，那些不该算进通话时长。
     */
    callStartedAtRef.current = Date.now()
    setElapsedSeconds(0)
    setEndedAtSeconds(null)
    const timer = window.setInterval(() => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000)),
      )
    }, 1000)

    /*
     * 语音识别现在走后端 DeepSeek ASR，不再依赖浏览器的 Web Speech，
     * 所以「识别是否可用」只取决于麦克风权限，接通时按设置开麦即可。
     */
    const startMic = defaults.autoMicrophone
    const startSpeaker = defaults.autoSpeaker
    micOnRef.current = startMic
    speakerOnRef.current = startSpeaker
    setMicrophoneOn(startMic)
    setSpeakerOn(startSpeaker)
    if (startMic) startListening()
    /*
     * 稍等一下再开口：窗口刚显示时首帧还在布局，立刻 play() 容易被
     * 浏览器判定「没有用户手势」而拒绝。300ms 既避开这个时机，
     * 也不至于让用户觉得接通后是死寂。
     */
    const greetTimer = window.setTimeout(() => {
      void greetOnConnect()
    }, 300)
    // 顶栏置顶按钮和窗口实际状态对齐；窗口刚建好时主进程已按置顶打开。
    void window.voiceCallWindow
      ?.getAlwaysOnTop()
      .then((value) => setPinned(value))
      .catch(() => {})
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(greetTimer)
    }
    // 只在挂载时执行一次：之后由按钮控制。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 主窗口要求切换会话（已开着窗口时再次发起通话）。
  useEffect(() => {
    return window.voiceCallWindow?.onSwitch((next) => {
      setTarget({
        conversationId: next.conversationId ?? "",
        agentName: next.agentName ?? "",
        avatarUrl: next.avatarUrl ?? "",
        agentId: next.agentId ? String(next.agentId) : "",
      })
      setCaptions([])
      /*
       * 换了会话就是另一通电话：计时归零、清掉上一通残留的结束态与报错，
       * 否则会出现「刚拨通十分钟」这种明显不对的时长。
       */
      callStartedAtRef.current = Date.now()
      setElapsedSeconds(0)
      setEndedAtSeconds(null)
      setEnded(false)
      endedRef.current = false
      setSpeechError("")
    })
  }, [])

  useEffect(() => {
    const node = captionListRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [captions, interimText, captionsExpanded])

  // 卸载时释放麦克风与播放，别让系统麦克风指示灯常亮。
  useEffect(() => {
    return () => {
      endedRef.current = true
      listeningRef.current?.stop()
      listeningRef.current = null
      playbackRef.current?.stop()
    }
  }, [])

  const statusText = useMemo(() => {
    if (ended) return "通话已结束"
    if (connecting) return "正在接通…"
    /*
     * 工具执行优先于「正在想」：这一步模型已经决定动手了，
     * 用户最需要看到的是「它在翻文件/跑命令」，而不是一个笼统的思考态。
     */
    if (toolStatus) return toolStatus
    if (waitingReply) return "正在想…"
    if (speaking) return "正在说话…"
    if (recognizing) return "正在识别…"
    return microphoneOn ? "在听你说" : "麦克风已关闭"
  }, [connecting, ended, microphoneOn, recognizing, speaking, toolStatus, waitingReply])

  const toggleMicrophone = () => {
    const next = !micOnRef.current
    micOnRef.current = next
    setMicrophoneOn(next)
    void window.voiceCallWindow?.syncState({
      microphoneOn: next,
      speakerOn: speakerOnRef.current,
    })
    if (!next) {
      listeningRef.current?.pause()
      setInterimText("")
      setRecognizing(false)
      return
    }
    /*
     * 重新开麦时不能只 resume。
     *
     * 上一次失败（权限被拒、设备被占用）会把 listeningRef 置空，
     * 此时 resumeListening 什么也不做，用户点开麦克风却永远没反应。
     * 这里先判断实例还在不在：在就 resume，不在就重建一条。
     */
    if (!listeningRef.current) {
      setSpeechError("")
      startListening()
      return
    }
    if (!busyRef.current && !speaking) resumeListening()
  }

  const toggleSpeaker = () => {
    const next = !speakerOnRef.current
    speakerOnRef.current = next
    setSpeakerOn(next)
    void window.voiceCallWindow?.syncState({
      microphoneOn: micOnRef.current,
      speakerOn: next,
    })
    if (!next) stopPlayback()
  }

  return (
    <div
      /*
       * 仿微信通话：头像放大铺底并模糊，主内容叠在上面。
       * h-full w-full 撑满父级，避免再叠一层 100vh 产生滚动条。
       */
      className="app-window relative isolate flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#26282a] text-white shadow-[0_18px_50px_-16px_rgba(0,0,0,0.9)]"
    >
      {avatar && (
        <>
          <img
            src={avatar}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-20 h-full w-full scale-125 object-cover opacity-45 blur-3xl"
          />
          <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-black/45 via-black/55 to-black/70" />
        </>
      )}

      <div className="flex items-center justify-between px-3 pt-2.5">
        <button
          type="button"
          onClick={() => {
            const next = !pinned
            setPinned(next)
            void window.voiceCallWindow
              ?.setAlwaysOnTop(next)
              .catch(() => setPinned(!next))
          }}
          title={pinned ? "取消固定在最顶部" : "固定在最顶部"}
          aria-label={pinned ? "取消固定在最顶部" : "固定在最顶部"}
          aria-pressed={pinned}
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className={cn(
            "flex size-8 items-center justify-center rounded-lg transition-colors",
            pinned
              ? "text-(--color-accent) hover:bg-white/10"
              : "text-white/62 hover:bg-white/10 hover:text-white",
          )}
        >
          {pinned ? <Pin className="size-4" /> : <PinOff className="size-4" />}
        </button>
        <button
          type="button"
          onClick={() => void window.voiceCallWindow?.minimize()}
          title="最小化"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="flex size-8 items-center justify-center rounded-lg text-white/62 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void window.voiceCallWindow?.closeSelf()}
          title="关闭"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="flex size-8 items-center justify-center rounded-lg text-white/62 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      <div
        className="flex flex-1 flex-col items-center px-6"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        {/* 上半段空白：把头像压到屏幕中上部，和微信通话卡一致 */}
        <div className="flex-[3]" aria-hidden="true" />
        {/*
         * 头像区域按微信语音通话卡排布：方形圆角头像居中，
         * 上下留大量空白，视觉焦点全在头像和名字上。
         * 说话时的呼吸光晕保持在头像正后方，不额外撑大版式。
         */}
        {/*
         * 用 flex 权重而不是固定 mt 来定位头像：
         * 窗口拉伸时，上方空白与下方操作区按比例分配，
         * 头像始终落在视觉中心偏上的位置，不会因为高度变化而顶到顶栏。
         */}
        <div className="relative">
          {speaking && (
            <span className="absolute -inset-4 animate-pulse rounded-[34px] bg-white/12 blur-2xl" />
          )}
          {avatar ? (
            <img
              src={avatar}
              alt={displayName}
              className="relative size-[148px] rounded-[18px] object-cover shadow-[0_18px_44px_-20px_rgba(0,0,0,0.95)]"
            />
          ) : (
            <span className="relative flex size-[148px] items-center justify-center rounded-[18px] bg-white/12 text-4xl font-medium text-white/90">
              {displayName.slice(0, 1)}
            </span>
          )}
        </div>
        <p className="mt-7 max-w-[90%] truncate text-[19px] font-normal text-white">
          {displayName}
        </p>
        {/*
         * 名字下方只留一行状态，模仿微信「等待对方接受邀请」那种克制排版。
         * 通话时长并进这一行末尾，用更淡的颜色，不做成独立信息块。
         */}
        <p className="mt-2 flex items-center gap-1.5 text-[13.5px] text-white/60">
          <span>{statusText}</span>
          <span className="text-white/25">·</span>
          <span
            className="tabular-nums tracking-tight text-white/50"
            title={ended ? "本次通话时长" : "通话中，正在计时"}
          >
            {formatCallDuration(endedAtSeconds ?? elapsedSeconds)}
          </span>
        </p>
        {speechError && (
          <p className="mt-2 max-w-[240px] text-center text-[11px] leading-relaxed text-red-300/90">
            {speechError}
          </p>
        )}

        {/* 波形收成一条细线，保留真实收音反馈但不抢微信式通话卡的视觉 */}
        <div className="mt-5 flex h-5 w-[110px] shrink-0 items-center justify-center opacity-70">
          <VoiceWave
            active={microphoneOn && !ended}
            speaking={speaking}
            stream={micStream}
          />
        </div>

        {(captions.length > 0 || interimText) && (
          <div
            className="mt-6 w-full max-w-[260px]"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            <button
              type="button"
              onClick={() => setCaptionsExpanded((value) => !value)}
              className="flex w-full items-center justify-center gap-1.5 text-[10.5px] text-white/40 transition-colors hover:text-white/70"
            >
              <span>{captionsExpanded ? "收起字幕" : "查看字幕"}</span>
              <span className="text-white/25">·</span>
              <span className="tabular-nums">{captions.length || 1} 条</span>
            </button>
            {captionsExpanded ? (
              <div
                ref={captionListRef}
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                className="mt-2 max-h-[104px] space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-black/25 px-2.5 py-2 backdrop-blur-sm [&::-webkit-scrollbar]:hidden"
              >
                {captions.map((item) => (
                  <p
                    key={item.id}
                    className={cn(
                      "text-[11px] leading-relaxed",
                      item.role === "user" ? "text-white/85" : "text-white/60",
                    )}
                  >
                    <span className="mr-1 text-white/30">
                      {item.role === "user" ? "我" : displayName}
                    </span>
                    {item.text}
                  </p>
                ))}
                {interimText && (
                  <p className="text-[11px] leading-relaxed text-white/45">
                    <span className="mr-1 text-white/25">我</span>
                    {interimText}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 line-clamp-2 text-center text-[11px] leading-relaxed text-white/60">
                {interimText || captions[captions.length - 1]?.text}
              </p>
            )}
          </div>
        )}

        {/* 下半段空白：字幕区与底部按钮之间留出呼吸感 */}
        <div className="flex-[2]" aria-hidden="true" />
      </div>

      <div
        className="flex items-start justify-around px-6 pb-8 pt-2"
        style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
      >
        <button
          type="button"
          onClick={toggleMicrophone}
          className="flex w-20 flex-col items-center gap-2.5"
        >
          <span
            className={cn(
              "flex size-16 items-center justify-center rounded-full shadow-[0_8px_22px_-10px_rgba(0,0,0,0.85)] transition-colors",
              microphoneOn
                ? "bg-white text-[#1f2124] hover:bg-white/90"
                : "bg-white/20 text-white/80 hover:bg-white/28",
            )}
          >
            {microphoneOn ? <Mic className="size-6" /> : <MicOff className="size-6" />}
          </span>
          <span className="text-[12px] text-white/90">
            {microphoneOn ? "麦克风已开" : "麦克风已关"}
          </span>
        </button>

        <button
          type="button"
          onClick={hangUp}
          disabled={ended}
          className="flex w-20 flex-col items-center gap-2.5 disabled:opacity-60"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-[#f4544e] text-white shadow-[0_8px_22px_-8px_rgba(244,84,78,0.9)] transition-colors hover:bg-[#e34943]">
            <PhoneOff className="size-6" />
          </span>
          <span className="text-[12px] text-white/90">取消</span>
        </button>

        <button
          type="button"
          onClick={toggleSpeaker}
          className="flex w-20 flex-col items-center gap-2.5"
        >
          <span
            className={cn(
              "flex size-16 items-center justify-center rounded-full shadow-[0_8px_22px_-10px_rgba(0,0,0,0.85)] transition-colors",
              speakerOn
                ? "bg-white text-[#1f2124] hover:bg-white/90"
                : "bg-white/20 text-white/80 hover:bg-white/28",
            )}
          >
            {speakerOn ? <Volume2 className="size-6" /> : <VolumeX className="size-6" />}
          </span>
          <span className="text-[12px] text-white/90">
            {speakerOn ? "扬声器已开" : "扬声器已关"}
          </span>
        </button>
      </div>
    </div>
  )
}
