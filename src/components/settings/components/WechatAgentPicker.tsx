import { useEffect, useState } from 'react'
import { Bot, Loader2 } from 'lucide-react'
import { getAgents, type Agent } from '@/services/api/client-characters'
import { saveWechatSelection } from '@/services/wechat-selection'
import SettingRow from './SettingRow'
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
      icon={<Bot className="size-4" />}
      label="微信对话角色"
      desc="仅影响微信 ClawBot 创建的对话"
    >
      <div className="flex items-center gap-2">
        {loading && <Loader2 className="size-3 animate-spin text-(--color-text-secondary)" />}
        <select
          value={settings.wechatAgentId ?? ''}
          onChange={(event) => handleChange(event.target.value)}
          disabled={loading}
          className="max-w-48 cursor-pointer rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-2.5 py-1.5 text-xs text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent) disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">默认角色</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </div>
    </SettingRow>
  )
}
