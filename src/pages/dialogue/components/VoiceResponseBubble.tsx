import { Loader2, MessageSquareText, Music2, Volume2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { message } from '@/components/ui/message'
import { Button } from '@/components/ui/button'
import { playLocalVoice } from '@/services/local-voice'
import type { LocalVoiceMode } from '@/types/local-voice'

/** 微信式语音回复：默认只有一条音频气泡，文字按需展开。 */
export default function VoiceResponseBubble({
  text,
  mode = 'speech',
  agentId,
  transcript,
}: {
  text: string
  mode?: LocalVoiceMode
  agentId?: number
  transcript: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const singing = mode === 'singing'

  const play = async () => {
    if (busy || !text.trim()) return
    setBusy(true)
    try {
      await playLocalVoice(text, mode, undefined, agentId)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '语音播放失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-full flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          onClick={() => void play()}
          disabled={busy}
          aria-label={singing ? '播放演唱语音' : '播放语音'}
          className="group flex min-h-10 max-w-[290px] cursor-pointer items-center gap-2 rounded-2xl rounded-tl-sm border border-(--dlg-border,var(--color-border)) bg-(--dlg-surface-strong,var(--color-bg-primary)) px-3.5 py-2 text-left transition-colors hover:border-(--color-accent)/45 disabled:cursor-wait"
          style={{
            width: `${Math.min(290, 150 + Math.min(120, text.length * 2.5))}px`,
          }}
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-(--color-accent)/12 text-(--color-accent)">
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : singing ? (
              <Music2 className="size-4" />
            ) : (
              <Volume2 className="size-4" />
            )}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-medium text-(--dlg-text,var(--color-text-primary))">
              {singing ? '演唱' : '语音'}
            </span>
            <span className="mt-0.5 flex h-2.5 items-center gap-[2px]" aria-hidden="true">
              {Array.from({ length: 13 }).map((_, index) => (
                <span
                  key={index}
                  className={`w-[2px] rounded-full bg-(--color-accent)/60 ${
                    busy ? 'animate-pulse' : ''
                  }`}
                  style={{
                    height: `${4 + ((index * 7 + text.length) % 8)}px`,
                    animationDelay: `${index * 45}ms`,
                  }}
                />
              ))}
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-(--dlg-text-muted,var(--color-text-secondary))">
            {busy ? '播放中' : '点击播放'}
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setTranscriptOpen((value) => !value)}
          className="text-[11px] text-(--dlg-text-muted,var(--color-text-secondary))"
        >
          <MessageSquareText className="size-3.5" />
          {transcriptOpen ? '收起文字' : '转文字'}
        </Button>
      </div>
      {transcriptOpen && (
        <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-(--dlg-border,var(--color-border)) bg-(--dlg-surface-strong,var(--color-bg-primary)) px-4 py-2.5 text-sm leading-relaxed text-(--dlg-text,var(--color-text-primary))">
          {transcript}
        </div>
      )}
    </div>
  )
}
