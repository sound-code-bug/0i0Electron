import { BrowserWindow, ipcMain, net } from 'electron'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

type SessionPayload = {
  url: string
  headers?: Record<string, string>
  session?: Record<string, unknown>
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
}

function sendEvent(payload: Record<string, unknown>): void {
  if (!socket || socket.readyState !== OPEN) return
  socket.send(JSON.stringify(payload))
}

function openSocket(url: string, headers: Record<string, string>): SocketLike {
  try {
    const WS = require('ws') as {
      new (
        url: string,
        options?: { headers?: Record<string, string> },
      ): {
        readyState: number
        send: (data: string) => void
        close: () => void
        on: (type: string, listener: (...args: unknown[]) => void) => void
      }
    }
    const client = new WS(url, { headers })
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
  if (type === 'error' || type === 'session.failed') {
    const error = payload.error
    const message =
      error && typeof error === 'object'
        ? String((error as { message?: string }).message ?? '实时语音失败')
        : String(payload.message ?? '实时语音失败')
    readyWait?.reject(new Error(message))
    readyWait = null
    emit({ type: 'error', message })
    return
  }
  if (type === 'session.created' || type === 'session.updated') {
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
    emit({ type: 'assistant-speaking', active: true })
    return
  }
  if (type === 'response.done' || type === 'response.canceled') {
    emit({ type: 'assistant-speaking', active: false })
    return
  }
  if (
    type === 'conversation.item.input_audio_transcription.delta' ||
    type === 'conversation.item.input_audio_transcription.completed'
  ) {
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
  if (type === 'response.output_text.delta' || type === 'response.output_text.done') {
    emit({
      type: 'assistant-transcript',
      text: String(payload.delta ?? payload.text ?? ''),
      final: type.endsWith('done'),
    })
    return
  }
  if (
    type === 'response.output_audio.delta' ||
    type === 'response.audio.delta'
  ) {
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
  if (payload.status !== 200 || !payload.data?.url) {
    throw new Error(payload.info || '无法创建实时通话')
  }
  return payload.data
}

export function registerVoiceRealtimeHandlers(): void {
  ipcMain.handle('voice-realtime:start', async (event, options: Record<string, unknown>) => {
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
      const session = await fetchSession(apiBase, token, conversationId, agentId)
      const headers = session.headers ?? {}
      socket = openSocket(session.url, headers)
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
      const create: Record<string, unknown> = {
        type: 'session.create',
        session: session.session ?? {},
      }
      if (session.speaker) {
        const current = (create.session as Record<string, unknown>) ?? {}
        current.speaker = session.speaker
        create.session = current
      }
      sendEvent(create)
      await new Promise<void>((resolve, reject) => {
        readyWait = { resolve, reject }
        setTimeout(() => {
          if (readyWait) {
            readyWait.reject(new Error('实时语音会话超时'))
            readyWait = null
          }
        }, 8000)
      })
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

  ipcMain.handle('voice-realtime:stop', async () => {
    sendEvent({ type: 'session.close' })
    closeSocket()
    ownerId = null
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:mute', async () => {
    sendEvent({ type: 'input_audio_mute.commit' })
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:unmute', async () => {
    sendEvent({ type: 'input_audio_unmute.commit' })
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:cancel', async () => {
    sendEvent({ type: 'response.cancel' })
    emit({ type: 'assistant-speaking', active: false })
    return { ok: true }
  })

  ipcMain.handle('voice-realtime:audio', async (event, pcmBase64: unknown) => {
    if (event.sender.id !== ownerId) return { ok: false }
    const audio = String(pcmBase64 ?? '')
    if (!audio) return { ok: false }
    sendEvent({ type: 'input_audio_buffer.append', audio })
    return { ok: true }
  })
}

export function disposeVoiceRealtime(): void {
  closeSocket()
  ownerId = null
}
