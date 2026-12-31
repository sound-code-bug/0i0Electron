import { Check, LoaderCircle, Mic, Phone, Play, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import type { SettingsPanelProps } from '../useSettings'
import {
  getClientVoiceOptions,
  previewClientVoice,
  type VoiceOptionGroup,
} from '@/services/api/client-voice'

/** 语音页：通话默认值 + 朗读音色/语速 + 普通语音回复 + 消息提示音（原通用页声音组迁入） */
export default function VoicePanel({ settings, update, notify }: SettingsPanelProps) {
  const [voicePickerOpen, setVoicePickerOpen] = useState(false)
  const [voiceGroups, setVoiceGroups] = useState<VoiceOptionGroup[]>([])
  const [voiceLoading, setVoiceLoading] = useState(false)
  const [previewingVoice, setPreviewingVoice] = useState('')
  const previewAudioRef = useRef<HTMLAudioElement | null>(null)
  const previewUrlRef = useRef('')

  useEffect(
    () => () => {
      previewAudioRef.current?.pause()
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  const openVoicePicker = async () => {
    setVoicePickerOpen(true)
    if (voiceGroups.length > 0) return
    setVoiceLoading(true)
    try {
      const result = await getClientVoiceOptions()
      if (result.status !== 200) throw new Error(result.info || '音色加载失败')
      const groups = result.data || []
      setVoiceGroups(groups)

      const activeModel = groups.find(
        (group) => group.id === settings.voiceCall.voiceModelId,
      )
      if (
        settings.voiceCall.voice &&
        (!activeModel || !activeModel.voices.includes(settings.voiceCall.voice))
      ) {
        update({
          voiceCall: {
            ...settings.voiceCall,
            voice: '',
            voiceModelId: null,
          },
        })
        notify('原音色已失效，已恢复为角色默认音色', 'error')
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : '音色加载失败', 'error')
    } finally {
      setVoiceLoading(false)
    }
  }

  const selectVoice = (modelId: number, voice: string) => {
    update({
      voiceCall: {
        ...settings.voiceCall,
        voice,
        voiceModelId: modelId,
      },
    })
    setVoicePickerOpen(false)
  }

  const useRoleDefaultVoice = () => {
    update({
      voiceCall: {
        ...settings.voiceCall,
        voice: '',
        voiceModelId: null,
      },
    })
    setVoicePickerOpen(false)
  }

  const previewVoice = async (modelId: number, voice: string) => {
    const key = `${modelId}:${voice}`
    setPreviewingVoice(key)
    try {
      const url = await previewClientVoice({
        modelId,
        voice,
        speed: settings.voiceCall.speed,
      })
      previewAudioRef.current?.pause()
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = url
      const audio = previewAudioRef.current ?? new Audio()
      previewAudioRef.current = audio
      audio.src = url
      audio.onended = () => setPreviewingVoice('')
      await audio.play()
    } catch (error) {
      setPreviewingVoice('')
      notify(error instanceof Error ? error.message : '试听失败', 'error')
    }
  }

  const selectedVoiceName = settings.voiceCall.voice || ''
  const selectedVoiceGroup = voiceGroups.find(
    (group) => group.id === settings.voiceCall.voiceModelId,
  )


  return (
    <SettingsPanel title="语音" desc="通话、朗读音色与语速、消息提示音，修改后立即生效">
      <>
        {/*
         * 声音：通话默认值 + 普通语音回复 + 消息提示音。
         *
         * 通话设置只决定「接通那一刻」的初值，通话中的临时开关不会回写；
         * 音色 / 语速默认只用于通话，打开「应用到普通语音回复」后，
         * 对话里的新语音条也用同一套（已合成的旧条不变）。
         * 消息提示音与通知共用同一个 sound 开关，只在这里出现一次。
         */}
        <SettingGroup title="声音">
          <SettingRow
            icon={<Mic className="size-[18px]" />}
            label="接通后自动打开麦克风"
            desc="关闭时接起来先只听，需要手动开麦"
          >
            <Switch
              checked={settings.voiceCall.autoMicrophone}
              onCheckedChange={(autoMicrophone) =>
                update({
                  voiceCall: { ...settings.voiceCall, autoMicrophone },
                })
              }
            />
          </SettingRow>
          <SettingRow
            icon={<Phone className="size-[18px]" />}
            label="接通后自动打开扬声器"
            desc="关闭时只显示字幕，不播放角色声音"
          >
            <Switch
              checked={settings.voiceCall.autoSpeaker}
              onCheckedChange={(autoSpeaker) =>
                update({
                  voiceCall: { ...settings.voiceCall, autoSpeaker },
                })
              }
            />
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-[18px]" />}
            label="朗读音色"
            desc={
              selectedVoiceName
                ? `当前：${selectedVoiceGroup?.name || '语音模型'} · ${selectedVoiceName}`
                : '跟随角色配置的默认音色'
            }
          >
            <button
              type="button"
              onClick={() => void openVoicePicker()}
              className="settings-btn-text max-w-44 truncate"
            >
              {selectedVoiceName || '选择音色'}
            </button>
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-[18px]" />}
            label="语音语速"
            desc={`基础 ${settings.voiceCall.speed.toFixed(1)} 倍；实时通话中模型可按情绪微调`}
          >
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={settings.voiceCall.speed}
              onChange={(event) =>
                update({
                  voiceCall: {
                    ...settings.voiceCall,
                    speed: Number(event.target.value),
                  },
                })
              }
              className="h-6 w-40 accent-(--color-accent)"
            />
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-[18px]" />}
            label="应用到普通语音回复"
            desc="对话里的新语音条也用上面的音色与语速；已合成的旧语音条不变"
          >
            <Switch
              checked={settings.voiceCall.applyToVoiceReply}
              onCheckedChange={(applyToVoiceReply) =>
                update({
                  voiceCall: { ...settings.voiceCall, applyToVoiceReply },
                })
              }
            />
          </SettingRow>
          <SettingRow
            icon={<Volume2 className="size-[18px]" />}
            label="消息提示音"
            desc="收到新消息时播放提示音（与系统通知共用此开关）"
          >
            <Switch
              checked={settings.sound}
              onCheckedChange={(sound) => update({ sound })}
            />
          </SettingRow>
        </SettingGroup>

      </>

      {voicePickerOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="选择语音音色"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setVoicePickerOpen(false)
          }}
        >
          <div className="flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-(--settings-hairline) bg-(--settings-surface) shadow-2xl">
            <div className="flex items-center justify-between border-b border-(--settings-hairline) px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-(--color-text-primary)">
                  选择朗读音色
                </h3>
                <p className="mt-1 text-xs text-(--color-text-secondary)">
                  聊天模型与这里的语音模型互不影响。音色只对所属语音模型有效，不能跨模型混用。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setVoicePickerOpen(false)}
                className="grid size-8 place-items-center rounded-lg text-(--color-text-secondary) hover:bg-(--settings-hover) hover:text-(--color-text-primary)"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {voiceLoading ? (
                <div className="flex items-center justify-center py-16 text-xs text-(--color-text-secondary)">
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                  正在加载音色
                </div>
              ) : voiceGroups.length === 0 ? (
                <div className="py-16 text-center text-xs text-(--color-text-secondary)">
                  后台暂未配置可用音色
                </div>
              ) : (
                <div className="space-y-6">
                  <button
                    type="button"
                    onClick={useRoleDefaultVoice}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                      !settings.voiceCall.voiceModelId && !settings.voiceCall.voice
                        ? 'border-(--color-accent)/50 bg-(--color-accent)/8'
                        : 'border-(--settings-hairline) bg-(--settings-muted-surface) hover:bg-(--settings-hover)'
                    }`}
                  >
                    <span>
                      <span className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-primary)">
                        {!settings.voiceCall.voiceModelId &&
                          !settings.voiceCall.voice && (
                            <Check className="size-3.5 text-(--color-accent)" />
                          )}
                        跟随角色默认
                      </span>
                      <span className="mt-1 block text-[10px] text-(--color-text-secondary)">
                        由后台角色配置决定使用哪个语音模型和音色
                      </span>
                    </span>
                  </button>
                  {voiceGroups.map((group) => (
                    <section key={group.id}>
                      <div className="mb-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="truncate text-xs font-semibold text-(--color-text-primary)">
                            {group.name}
                          </h4>
                          <p className="mt-0.5 truncate text-[10px] text-(--color-text-secondary)">
                            {group.provider} · {group.voices.length} 个音色
                          </p>
                        </div>
                        {group.is_default && (
                          <span className="shrink-0 rounded-full bg-(--color-accent)/10 px-2 py-1 text-[10px] text-(--color-accent)">
                            默认模型
                          </span>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {group.voices.map((voice) => {
                          const selected =
                            settings.voiceCall.voiceModelId === group.id &&
                            settings.voiceCall.voice === voice
                          const previewKey = `${group.id}:${voice}`
                          return (
                            <div
                              key={voice}
                              className={`flex min-w-0 items-center rounded-xl border px-3 py-2.5 transition-colors ${
                                selected
                                  ? 'border-(--color-accent)/50 bg-(--color-accent)/8'
                                  : 'border-(--settings-hairline) bg-(--settings-muted-surface)'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => selectVoice(group.id, voice)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <span className="flex items-center gap-1.5 truncate text-xs font-medium text-(--color-text-primary)">
                                  {selected && <Check className="size-3.5 shrink-0 text-(--color-accent)" />}
                                  <span className="truncate">{voice}</span>
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-label={`试听 ${voice}`}
                                onClick={() => void previewVoice(group.id, voice)}
                                disabled={previewingVoice === previewKey}
                                className="ml-2 grid size-7 shrink-0 place-items-center rounded-lg text-(--color-text-secondary) hover:bg-(--settings-hover) hover:text-(--color-text-primary) disabled:opacity-50"
                              >
                                {previewingVoice === previewKey ? (
                                  <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                  <Play className="size-3.5" />
                                )}
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </SettingsPanel>
  )
}
