import { useEffect, useState } from 'react'
import { Bot, Loader2 } from 'lucide-react'
import { getAgents, type Agent } from '@/services/api/client-characters'
import { saveWechatSelection } from '@/services/wechat-selection'
import SettingRow from './SettingRow'
import SettingSelect from './SettingSelect'
import type { AppSettings } from '../useSettings'

interface WechatAgentPickerProps {
  settings: AppSettings
  update: (patch: Partial<AppSettings>) => void
  notify: (message: string, type?: 'success' | 'error') => void
}

/** 微信 ClawBot 对话角色选择。 */
export default function WechatAgentPicker({
  settings,
  update,
  notify,
}: WechatAgentPickerProps) {
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    getAgents({ category: 1, pageSize: 100 })
      .then((res) => {
        if (!cancelled) setAgents(res.data?.data ?? [])
      })
      .catch(() => {
        if (!cancelled) setAgents([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleChange = (value: string) => {
    const nextId = value ? Number(value) : null
    const agent = agents.find((item) => item.id === nextId)
    update({
      wechatAgentId: nextId,
      wechatAgentName: agent?.name ?? '',
    })
    saveWechatSelection({
      agentId: nextId ?? undefined,
      agentName: agent?.name,
    })
    notify(agent ? `微信对话角色已切换为「${agent.name}」` : '微信对话将使用默认角色')
  }

  return (
    <SettingRow
      icon={<Bot className="size-[18px]" />}
      label="微信对话角色"
      desc="仅影响微信 ClawBot 创建的对话"
    >
      <div className="flex items-center gap-2">
        {loading && <Loader2 className="size-3 animate-spin text-(--color-text-secondary)" />}
        <SettingSelect
          value={settings.wechatAgentId == null ? '' : String(settings.wechatAgentId)}
          disabled={loading}
          onChange={handleChange}
          className="max-w-48"
          options={[
            { value: '', label: '默认角色' },
            ...agents.map((agent) => ({
              value: String(agent.id),
              label: agent.name,
            })),
          ]}
        />
      </div>
    </SettingRow>
  )
}
