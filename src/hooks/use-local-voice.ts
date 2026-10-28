import { useEffect, useState } from 'react'
import {
  effectiveLocalVoiceConfig,
  loadLocalVoiceConfig,
  subscribeLocalVoiceConfig,
} from '@/services/local-voice'
import type { LocalVoiceConfig } from '@/types/local-voice'

/** 订阅本机语音配置；只影响显示层，不会同步到线上账户。 */
export function useLocalVoiceConfig(agentId?: number | null): LocalVoiceConfig {
  const resolve = () => effectiveLocalVoiceConfig(agentId, loadLocalVoiceConfig())
  const [config, setConfig] = useState(resolve)

  useEffect(
    () => {
      setConfig(effectiveLocalVoiceConfig(agentId, loadLocalVoiceConfig()))
      return subscribeLocalVoiceConfig(() =>
        setConfig(effectiveLocalVoiceConfig(agentId, loadLocalVoiceConfig())),
      )
    },
    [agentId],
  )

  return config
}
