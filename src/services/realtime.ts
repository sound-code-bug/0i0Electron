import { getClientToken } from '@/services/api'

export interface RealtimeEvent<T = Record<string, unknown>> {
  channel: string
  data: T
  event: string
  type: string
}

type RealtimeListener = (event: RealtimeEvent) => void

function resolveWebSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined
  if (configured) return configured

  if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${protocol}//${window.location.host}/ws`
  }

  return 'ws://127.0.0.1:6001/ws'
}

class RealtimeClient {
  private listeners = new Set<RealtimeListener>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private retryCount = 0
  private socket: WebSocket | null = null
  private stopped = true

  connect(): void {
    const token = getClientToken()
    if (!token || typeof WebSocket === 'undefined') return

    this.stopped = false
    this.clearReconnect()

    if (
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return
    }

    const socket = new WebSocket(resolveWebSocketUrl())
    this.socket = socket

    socket.addEventListener('open', () => {
      this.retryCount = 0
      socket.send(
        JSON.stringify({
          type: 'auth',
          actor: 'client',
          token,
        }),
      )
    })

    socket.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse(String(event.data)) as RealtimeEvent
        if (payload?.type === 'authenticated') return
        for (const listener of this.listeners) {
          listener(payload)
        }
      } catch {
        // Ignore malformed realtime payloads.
      }
    })

    socket.addEventListener('close', () => {
      if (this.socket === socket) {
        this.socket = null
      }
      this.scheduleReconnect()
    })

    socket.addEventListener('error', () => {
      socket.close()
    })
  }

  disconnect(): void {
    this.stopped = true
    this.clearReconnect()
    this.socket?.close()
    this.socket = null
  }

  subscribe(listener: RealtimeListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || !getClientToken()) return
    this.retryCount += 1
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(this.retryCount, 5))
    this.reconnectTimer = setTimeout(() => this.connect(), delay)
  }

  private clearReconnect(): void {
    if (!this.reconnectTimer) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }
}

export const realtimeClient = new RealtimeClient()
