import { Music2, Play, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  SelectItem,
  SelectPopup,
  SelectRoot,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  localVoiceAvailable,
  loadLocalVoiceConfig,
  playLocalVoice,
  saveLocalVoiceConfig,
  subscribeLocalVoiceConfig,
} from '@/services/local-voice'
import type {
  LocalVoiceConfig,
  LocalVoiceEndpointConfig,
  LocalVoiceMode,
} from '@/types/local-voice'
import type { SettingsPanelProps } from '../useSettings'

const PROTOCOLS: Array<{
  value: LocalVoiceEndpointConfig['protocol']
  label: string
}> = [
  { value: 'openai', label: 'OpenAI Audio' },
  { value: 'gpt-sovits', label: 'GPT-SoVITS' },
  { value: 'generic', label: '通用 JSON' },
]

function Field({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) {
  return (
    <Label className="flex flex-col items-start gap-1.5 text-[11px] text-(--color-text-secondary)">
      {label}
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className="h-9 bg-(--color-bg-secondary) px-3 text-xs"
      />
    </Label>
  )
}

function ProtocolSelect({
  value,
  onChange,
}: {
  value: LocalVoiceEndpointConfig['protocol']
  onChange: (value: LocalVoiceEndpointConfig['protocol']) => void
}) {
  return (
    <SelectRoot
      value={value}
      onValueChange={(next) =>
        onChange(next as LocalVoiceEndpointConfig['protocol'])}
    >
      <SelectTrigger className="h-9 w-full rounded-lg bg-(--color-bg-secondary) px-3 text-xs">
        <SelectValue>
          {PROTOCOLS.find((item) => item.value === value)?.label ?? value}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {PROTOCOLS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </SelectRoot>
  )
}

export default function VoicePanel({ notify }: SettingsPanelProps) {
  const [config, setConfig] = useState<LocalVoiceConfig>(loadLocalVoiceConfig)
  const [testing, setTesting] = useState<LocalVoiceMode | ''>('')

  useEffect(
    () => subscribeLocalVoiceConfig(() => setConfig(loadLocalVoiceConfig())),
    [],
  )

  const updateConfig = (
    updater: (current: LocalVoiceConfig) => LocalVoiceConfig,
  ) => {
    setConfig((current) => saveLocalVoiceConfig(updater(current)))
  }

  const updateEndpoint = (
    mode: LocalVoiceMode,
    patch: Partial<LocalVoiceEndpointConfig>,
  ) => {
    updateConfig((current) => ({
      ...current,
      [mode]: { ...current[mode], ...patch },
    }))
  }

  const test = async (mode: LocalVoiceMode) => {
    if (testing) return
    setTesting(mode)
    try {
      await playLocalVoice(
        mode === 'singing'
          ? '月亮轻轻落在窗前，我把这一句唱给你听。'
          : '本地语音连接成功，我会用这个声音回复你。',
        mode,
        config,
      )
      notify(mode === 'singing' ? '唱歌服务已开始播放' : '朗读服务已开始播放')
    } catch (error) {
      notify(error instanceof Error ? error.message : '本地语音测试失败', 'error')
    } finally {
      setTesting('')
    }
  }

  return (
    <SettingsPanel
      icon={<Volume2 className="size-5" />}
      title="本地语音"
      desc="连接本机 TTS 与歌声合成服务，地址和音频只在本机处理"
    >
      <div className="flex flex-col gap-5">
        {!localVoiceAvailable() && (
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
            当前是网页预览环境。本地语音服务只能在 0i0 桌面客户端中调用。
          </div>
        )}

        <SettingGroup title="语音回复">
          <SettingRow icon={<Volume2 className="size-4" />} label="启用本地语音" desc="允许客户端调用本机语音服务">
            <Switch
              checked={config.enabled}
              onCheckedChange={(enabled) =>
                updateConfig((current) => ({ ...current, enabled }))}
            />
          </SettingRow>
          <SettingRow icon={<Play className="size-4" />} label="自动朗读回复" desc="AI 文字回复完成后自动播放">
            <Switch
              checked={config.autoSpeak}
              onCheckedChange={(autoSpeak) =>
                updateConfig((current) => ({ ...current, autoSpeak }))}
            />
          </SettingRow>
          <SettingRow icon={<Volume2 className="size-4" />} label="微信式语音气泡" desc="默认显示一条语音气泡，点“转文字”展开回复">
            <Switch
              checked={config.voiceBubble}
              onCheckedChange={(voiceBubble) =>
                updateConfig((current) => ({ ...current, voiceBubble }))}
            />
          </SettingRow>
          <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="语音服务地址"
                value={config.speech.endpoint}
                placeholder="http://127.0.0.1:9880"
                onChange={(endpoint) => updateEndpoint('speech', { endpoint })}
              />
            </div>
            <Label className="flex flex-col items-start gap-1.5 text-[11px] text-(--color-text-secondary)">
              接口协议
              <ProtocolSelect
                value={config.speech.protocol}
                onChange={(protocol) => updateEndpoint('speech', { protocol })}
              />
            </Label>
            <Field
              label="音色 ID"
              value={config.speech.voice}
              placeholder="alloy / 服务中的音色 ID"
              onChange={(voice) => updateEndpoint('speech', { voice })}
            />
            <Field
              label="模型（可选）"
              value={config.speech.model}
              placeholder="tts-1"
              onChange={(model) => updateEndpoint('speech', { model })}
            />
            <Field
              label="音频格式"
              value={config.speech.format}
              placeholder="wav"
              onChange={(format) => updateEndpoint('speech', { format })}
            />
            {config.speech.protocol === 'gpt-sovits' && (
              <>
                <div className="sm:col-span-2">
                  <Field
                    label="本机参考音频路径"
                    value={config.speech.refAudioPath}
                    placeholder="C:\voices\reference.wav"
                    onChange={(refAudioPath) =>
                      updateEndpoint('speech', { refAudioPath })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Field
                    label="参考音频文本（可选）"
                    value={config.speech.promptText}
                    placeholder="参考音频里说的内容"
                    onChange={(promptText) =>
                      updateEndpoint('speech', { promptText })}
                  />
                </div>
              </>
            )}
            <div className="sm:col-span-2">
              <Button
                type="button"
                disabled={!localVoiceAvailable() || Boolean(testing)}
                onClick={() => void test('speech')}
                size="sm"
                className="bg-(--color-accent) text-white hover:opacity-90"
              >
                <Play className="size-3.5" />
                {testing === 'speech' ? '正在生成…' : '测试朗读'}
              </Button>
            </div>
          </div>
        </SettingGroup>

        <SettingGroup title="唱歌">
          <SettingRow icon={<Music2 className="size-4" />} label="按意图自动演唱" desc="用户明确要求唱歌且已配置歌声服务时启用">
            <Switch
              checked={config.autoSing}
              onCheckedChange={(autoSing) =>
                updateConfig((current) => ({ ...current, autoSing }))}
            />
          </SettingRow>
          <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="歌声合成服务地址"
                value={config.singing.endpoint}
                placeholder="http://127.0.0.1:9000/sing"
                onChange={(endpoint) => updateEndpoint('singing', { endpoint })}
              />
            </div>
            <Label className="flex flex-col items-start gap-1.5 text-[11px] text-(--color-text-secondary)">
              接口协议
              <ProtocolSelect
                value={config.singing.protocol}
                onChange={(protocol) => updateEndpoint('singing', { protocol })}
              />
            </Label>
            <Field
              label="歌手 / 音色 ID"
              value={config.singing.voice}
              placeholder="本机歌声模型中的 singer ID"
              onChange={(voice) => updateEndpoint('singing', { voice })}
            />
            <Field
              label="歌声风格"
              value={config.singing.style}
              placeholder="pop / ballad"
              onChange={(style) => updateEndpoint('singing', { style })}
            />
            <Field
              label="音频格式"
              value={config.singing.format}
              placeholder="wav"
              onChange={(format) => updateEndpoint('singing', { format })}
            />
            <div className="sm:col-span-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!localVoiceAvailable() || Boolean(testing)}
                onClick={() => void test('singing')}
              >
                <Music2 className="size-3.5" />
                {testing === 'singing' ? '正在合成…' : '测试演唱'}
              </Button>
            </div>
          </div>
        </SettingGroup>

        <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-3 text-[11px] leading-relaxed text-(--color-text-secondary)">
          {Object.keys(config.agentProfiles).length > 0 && (
            <p className="mb-2 font-medium text-(--color-text-primary)">
              已有 {Object.keys(config.agentProfiles).length} 个 Agent
              保存了独立语音配置，会优先于这里的全局设置。
            </p>
          )}
          <p className="font-medium text-(--color-text-primary)">唱歌不是普通 TTS</p>
          <p className="mt-1">
            歌声需要本机安装歌声合成引擎并通过 HTTP 接口提供旋律与歌手音色。通用协议会发送
            <code className="mx-1 rounded bg-(--color-sidebar-hover) px-1">
              text、lyrics、voice、style、mode=singing
            </code>
            ，服务可以返回音频流，或返回包含
            <code className="mx-1 rounded bg-(--color-sidebar-hover) px-1">audio_url/audio_base64</code>
            的 JSON。
          </p>
          <p className="mt-1">
            GPT-SoVITS 会要求参考音频；不想提供自己的声音时，请使用服务自带的音色，或连接不要求参考音频的歌声模型。
          </p>
        </div>
      </div>
    </SettingsPanel>
  )
}
