import { BrowserWindow, ipcMain, net } from 'electron'
import { createRequire } from 'node:module'
import { ProxyAgent } from 'proxy-agent'
import { denyUntrustedSender } from './ipc-trust'

/**
 * 语音 IPC 发送方校验：通话界面跑在独立语音通话窗口（VoiceCallWindowPage），
 * 主窗口也可能启停，故放行已登记的主窗口与语音通话窗口的主框架；
 * webview / 子框架 / 外部页面一律拒绝。
 */
function denyUntrustedVoiceSender(
  event: Electron.IpcMainInvokeEvent,
  channel: string,
): { ok: false; error: string } | null {
  return denyUntrustedSender(event, channel, {
    roles: ['main', 'voice-call'],
  })
}

const require = createRequire(import.meta.url)

type SessionPayload = {
  protocol?: string
  protocols?: string[]
  proxy_url?: string | null
  url: string
  headers?: Record<string, string>
  session?: Record<string, unknown>
  extension?: Record<string, unknown>
  speaker?: string
}

type SocketLike = {
  readyState: number
  send: (data: string) => void
  close: () => void
  addEventListener: (type: string, listener: (event: { data?: unknown }) => void) => void
}

const OPEN = 1

let socket: SocketLike | null = null
let ownerId: number | null = null
let sampleRate = 24000
let readyWait: { resolve: () => void; reject: (error: Error) => void } | null = null
let sessionCreatedWait: (() => void) | null = null
let realtimeProtocol = 'volc-realtime'
let inputMuted = false
let suppressAudioUntilNextResponse = false

const SPEECH_SPEED_TOOL = 'set_realtime_speech_speed'

function emit(event: Record<string, unknown>): void {
  if (ownerId === null) return
  const window = BrowserWindow.getAllWindows().find(
    (item) => item.webContents.id === ownerId && !item.isDestroyed(),
  )
  window?.webContents.send('voice-realtime:event', event)
}

function closeSocket(): void {
  if (!socket) return
  try {
    socket.close()
  } catch {
    // ignore
  }
  socket = null
  inputMuted = false
  suppressAudioUntilNextResponse = false
  sessionCreatedWait = null
}

function sendEvent(payload: Record<string, unknown>): void {
  if (!socket || socket.readyState !== OPEN) return
  socket.send(JSON.stringify(payload))
}

function handleFunctionCall(payload: Record<string, unknown>): void {
  const nestedItems = Array.isArray(payload.items) ? payload.items : []
  const calls =
    nestedItems.length > 0
      ? nestedItems
      : payload.name
        ? [payload]
        : []
  const outputs: Record<string, unknown>[] = []

  for (const rawCall of calls) {
    if (!rawCall || typeof rawCall !== 'object') continue
    const call = rawCall as Record<string, unknown>
    const callId = String(call.call_id ?? '').trim()
    const name = String(call.name ?? '').trim()
    if (!callId || !name) continue

    let result: Record<string, unknown>
    if (name === SPEECH_SPEED_TOOL) {
      let args: Record<string, unknown> = {}
      try {
        const rawArgs = call.arguments
        args =
          typeof rawArgs === 'string'
            ? (JSON.parse(rawArgs) as Record<string, unknown>)
            : ((rawArgs as Record<string, unknown>) ?? {})
      } catch {
        args = {}
      }
      const requested = Number(args.rate)
      if (Number.isFinite(requested)) {
        const speed = Math.round(Math.min(1.25, Math.max(0.8, requested)) * 100) / 100
        emit({ type: 'playback-speed', speed })
        result = { ok: true, rate: speed }
      } else {
        result = { ok: false, error: 'rate 必须是 0.8 到 1.25 的数字' }
      }
    } else {
      emit({
        type: 'client-tool-call',
        callId,
        name,
        arguments: String(call.arguments ?? '{}'),
      })
      continue
    }

    outputs.push({
      type: 'message',
      role: 'tool',
      call_id: callId,
      content: [{ type: 'input_text', text: JSON.stringify(result) }],
    })
  }

  if (outputs.length > 0) {
    sendEvent({ type: 'conversation.item.create', items: outputs })
  }
}

function openSocket(
  url: string,
  headers: Record<string, string>,
  protocols: string[],
  proxyUrl?: string | null,
): SocketLike {
  try {
    const WS = require('ws') as {
      new (
        url: string,
        protocols?: string[],
        options?: { headers?: Record<string, string>; agent?: ProxyAgent },
      ): {
        readyState: number
        send: (data: string) => void
        close: () => void
        on: (type: string, listener: (...args: unknown[]) => void) => void
      }
      new (
        url: string,
        options?: { headers?: Record<string, string>; agent?: ProxyAgent },
      ): {
        readyState: number
        send: (data: string) => void
        close: () => void
        on: (type: string, listener: (...args: unknown[]) => void) => void
      }
    }
    const options = {
      headers,
      ...(proxyUrl
        ? { agent: new ProxyAgent({ getProxyForUrl: () => proxyUrl }) }
        : {}),
    }
    const client = protocols.length
      ? new WS(url, protocols, options)
      : new WS(url, options)
    return {
      get readyState() {
        return client.readyState
      },
      send: (data) => client.send(data),
      close: () => client.close(),
      addEventListener: (type, listener) => {
        client.on(type, (...args: unknown[]) => {
          if (type === 'message') {
            const raw = args[0]
            const data = Buffer.isBuffer(raw)
              ? raw.toString('utf8')
              : String(raw ?? '')
            listener({ data })
            return
          }
          listener({})
        })
      },
    }
  } catch {
    // fall through to runtime WebSocket
  }
  const Ctor = globalThis.WebSocket as unknown as {
    new (
      url: string,
      protocols?: string | string[] | { headers?: Record<string, string> },
    ): SocketLike
  }
  try {
    return new Ctor(url, { headers })
  } catch {
    return new Ctor(url)
  }
}

function handleMessage(raw: unknown): void {
  const text = typeof raw === 'string' ? raw : String(raw ?? '')
  if (!text) return
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(text) as Record<string, unknown>
  } catch {
    return
  }
  const type = String(payload.type ?? '')
  if (type === 'ping') {
    sendEvent({ type: 'pong' })
    return
  }
  if (type === 'error' || type === 'session.failed') {
    const error = payload.error
    const message =
      error && typeof error === 'object'
        ? String((error as { message?: string }).message ?? '实时语音失败')
        : String(error ?? payload.message ?? '实时语音失败')
    readyWait?.reject(new Error(message))
    readyWait = null
    emit({ type: 'error', message })
    return
  }
  if (type === 'session.created') {
    if (realtimeProtocol === 'xai-realtime') {
      sessionCreatedWait?.()
      sessionCreatedWait = null
      return
    }
    readyWait?.resolve()
    readyWait = null
    emit({ type: 'ready' })
    return
  }
  if (type === 'session.updated') {
    readyWait?.resolve()
    readyWait = null
    emit({ type: 'ready' })
    return
  }
  if (type === 'session.closed') {
    emit({ type: 'closed' })
    return
  }
  if (type === 'response.created') {
    suppressAudioUntilNextResponse = false
    emit({ type: 'assistant-speaking', active: true })
    return
  }
  if (type === 'response.canceled') {
    suppressAudioUntilNextResponse = false
    emit({ type: 'assistant-speaking', active: false })
    emit({ type: 'interrupted' })
    return
  }
  if (type === 'response.done') {
    suppressAudioUntilNextResponse = false
    emit({ type: 'assistant-speaking', active: false })
    return
  }
  if (type === 'response.function_call_arguments.done') {
    handleFunctionCall(payload)
    return
  }
  if (
    type === 'conversation.item.input_audio_transcription.started' ||
    type === 'conversation.item.input_audio_transcription.updated' ||
    type === 'conversation.item.input_audio_transcription.delta' ||
    type === 'conversation.item.input_audio_transcription.completed'
  ) {
    if (type.endsWith('.started')) {
      /*
       * Seed 开始识别用户新一句话时，上一轮可能还有未播完的音频。
       * 官方协议要求在这里清空旧播放队列，否则后续回复会排在旧音频后面。
       */
      suppressAudioUntilNextResponse = false
      emit({ type: 'turn-started' })
      emit({ type: 'assistant-speaking', active: false })
      emit({ type: 'interrupted' })
    }
    const transcript = String(
      payload.transcript ??
        payload.delta ??
        (payload.item as { content?: string } | undefined)?.content ??
        '',
    )
    emit({
      type: 'user-transcript',
      text: transcript,
      final: type.endsWith('completed'),
    })
    return
  }
  if (type === 'conversation.item.input_audio_transcription.failed') {
    const error = payload.error
    const message =
      error && typeof error === 'object'
        ? String((error as { message?: string }).message ?? '语音识别失败')
        : String(error ?? payload.message ?? '语音识别失败')
    emit({ type: 'error', message })
    return
  }
  if (
    type === 'response.output_audio_transcript.delta' ||
    type === 'response.output_audio_transcript.done' ||
    type === 'response.output_text.delta' ||
    type === 'response.output_text.done'
  ) {
    emit({
      type: 'assistant-transcript',
      text: String(payload.delta ?? payload.transcript ?? payload.text ?? ''),
      final: type.endsWith('done'),
    })
    return
  }
  if (
    type === 'response.output_audio.delta' ||
    type === 'response.audio.delta'
  ) {
    if (suppressAudioUntilNextResponse) return
    const pcm = String(payload.delta ?? payload.audio ?? '')
    if (pcm) emit({ type: 'audio', pcm, sampleRate })
  }
}

async function fetchSession(
  apiBase: string,
  token: string,
  conversationId: string,
  agentId?: number,
): Promise<SessionPayload> {
  const response = await net.fetch(`${apiBase.replace(/\/+$/, '')}/client/voice/realtime/session`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      conversation_uuid: conversationId,
      agent_id: agentId,
    }),
  })
  const payload = (await response.json()) as {
    status?: number
    info?: string
    data?: SessionPayload
  }
  if (payload.status === 200 && payload.data?.protocol === 'classic') {
    return payload.data
  }
  if (payload.status !== 200 || !payload.data?.url) {
    throw new Error(payload.info || '无法创建实时通话')
  }
  return payload.data
}

function resolveMainApiBase(apiBase: string, rendererUrl: string): string {
  const value = apiBase.trim()
  if (/^https?:\/\//i.test(value)) {
    // 主机白名单：带登录 token 的请求只允许发往配置的 API 主机/localhost，
    // 防止渲染层传入任意 apiBase 把 token 发往第三方。
    const host = new URL(value).hostname.toLowerCase()
    const allowed = new Set(['localhost', '127.0.0.1', '0i0.com.cn',
      ...(process.env.OIO_API_HOST ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)])
    if (!allowed.has(host)) throw new Error('apiBase 主机不在白名单')
    return value.replace(/\/+$/, '')
  }
  try {
    return new URL(value, rendererUrl).toString().replace(/\/+$/, '')
  } catch {
    return value.replace(/\/+$/, '')
  }
}

export function registerVoiceRealtimeHandlers(): void {
  ipcMain.handle('voice-realtime:start', async (event, options: Record<string, unknown>) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:start')
    if (denied) return denied
    const apiBase = String(options.apiBase ?? '')
    const token = String(options.token ?? '')
    const conversationId = String(options.conversationId ?? '')
    const agentId = Number(options.agentId ?? 0) || undefined
    if (!apiBase || !token || !conversationId) {
      return { ok: false, error: '缺少登录信息' }
    }

    closeSocket()
    ownerId = event.sender.id

    try {
      const requestApiBase = resolveMainApiBase(
        apiBase,
        event.sender.getURL(),
      )
      const session = await fetchSession(
        requestApiBase,
        token,
        conversationId,
        agentId,
      )
      if (session.protocol === 'classic') {
        closeSocket()
        ownerId = null
        return { ok: false, fallback: true }
      }
      realtimeProtocol = session.protocol || 'volc-realtime'
      inputMuted = false
      suppressAudioUntilNextResponse = false
      const headers = session.headers ?? {}
      socket = openSocket(
        session.url,
        headers,
        session.protocols ?? [],
        session.proxy_url,
      )
      const created =
        realtimeProtocol === 'xai-realtime'
          ? new Promise<void>((resolve) => {
              sessionCreatedWait = resolve
            })
          : null
      socket.addEventListener('message', (event) => handleMessage(event.data))
      socket.addEventListener('error', () => {
        readyWait?.reject(new Error('实时语音连接失败'))
        readyWait = null
        emit({ type: 'error', message: '实时语音连接失败' })
      })
      socket.addEventListener('close', () => {
        readyWait?.reject(new Error('实时语音连接已断开'))
        readyWait = null
        socket = null
        emit({ type: 'closed' })
      })
      await new Promise<void>((resolve, reject) => {
        const fail = () => reject(new Error('实时语音连接失败'))
        if (socket && socket.readyState === OPEN) {
          resolve()
          return
        }
        socket?.addEventListener('open', () => resolve())
        socket?.addEventListener('error', fail)
      })
      if (created) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('实时语音会话创建超时')),
            8000,
          )
          void created.then(() => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
      const create: Record<string, unknown> = {
        type:
          realtimeProtocol === 'xai-realtime'
            ? 'session.update'
            : 'session.create',
        session: session.session ?? {},
      }
      const clientTools = Array.isArray(options.tools) ? options.tools : []
      if (clientTools.length > 0) {
        const currentSession =
          (create.session as Record<string, unknown>) ?? {}
        const backendTools = Array.isArray(currentSession.tools)
          ? currentSession.tools
          : []
        const names = new Set(
          backendTools.map((tool) =>
            tool && typeof tool === 'object'
              ? String((tool as { name?: unknown }).name ?? '')
              : '',
          ),
        )
        currentSession.tools = [
          ...backendTools,
          ...clientTools.filter((tool) => {
            if (!tool || typeof tool !== 'object') return false
            const name = String((tool as { name?: unknown }).name ?? '')
            if (!name || names.has(name)) return false
            names.add(name)
            return true
          }),
        ]
        create.session = currentSession
      }
      if (session.speaker) {
        const current = (create.session as Record<string, unknown>) ?? {}
        current.speaker = session.speaker
        create.session = current
      }
      if (session.extension) {
        create.extension = session.extension
      }
      const acknowledged = new Promise<void>((resolve, reject) => {
        readyWait = { resolve, reject }
        setTimeout(() => {
          if (readyWait) {
            readyWait.reject(new Error('实时语音会话超时'))
            readyWait = null
          }
        }, 8000)
      })
      sendEvent(create)
      await acknowledged
      return { ok: true }
    } catch (error) {
      closeSocket()
      ownerId = null
      return {
        ok: false,
        error: error instanceof Error ? error.message : '无法开始实时通话',
      }
    }
  })

  ipcMain.handle('voice-realtime:stop', async (event) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:stop')
    if (denied) return denied
    if (realtimeProtocol !== 'xai-realtime') {
      sendEvent({ type: 'session.close' })
    }
    closeSocket()
    ownerId = null
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:mute', async (event) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:mute')
    if (denied) return denied
    inputMuted = true
    if (realtimeProtocol === 'xai-realtime') {
      sendEvent({ type: 'input_audio_buffer.clear' })
    } else {
      sendEvent({ type: 'input_audio_mute.commit' })
    }
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:unmute', async (event) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:unmute')
    if (denied) return denied
    inputMuted = false
    if (realtimeProtocol !== 'xai-realtime') {
      sendEvent({ type: 'input_audio_unmute.commit' })
    }
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:cancel', async (event) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:cancel')
    if (denied) return denied
    if (realtimeProtocol === 'seed-realtime') {
      suppressAudioUntilNextResponse = true
    } else {
      sendEvent({ type: 'response.cancel' })
    }
    emit({ type: 'assistant-speaking', active: false })
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:audio', async (event, pcmBase64: unknown) => {
    const denied = denyUntrustedVoiceSender(event, 'voice-realtime:audio')
    if (denied) return denied
    if (event.sender.id !== ownerId) return { ok: false }
    if (inputMuted) return { ok: true }
    const audio = String(pcmBase64 ?? '')
    if (!audio) return { ok: false }
    sendEvent({ type: 'input_audio_buffer.append', audio })
    return { ok: true }
  })

  ipcMain.handle(
    'voice-realtime:tool-result',
    async (
      event,
      payload: { call_id?: unknown; content?: unknown } | undefined,
    ) => {
      const denied = denyUntrustedVoiceSender(
        event,
        'voice-realtime:tool-result',
      )
      if (denied) return denied
      if (event.sender.id !== ownerId) return { ok: false }
      const callId = String(payload?.call_id ?? '').trim()
      if (!callId) return { ok: false }
      sendEvent({
        type: 'conversation.item.create',
        items: [{
          type: 'message',
          role: 'tool',
          call_id: callId,
          content: [{
            type: 'input_text',
            text: String(payload?.content ?? ''),
          }],
        }],
      })
      return { ok: true }
    },
  )
}

export function disposeVoiceRealtime(): void {
  closeSocket()
  ownerId = null
  realtimeProtocol = 'volc-realtime'
  suppressAudioUntilNextResponse = false
}
