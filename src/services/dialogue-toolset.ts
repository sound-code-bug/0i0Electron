import { BROWSER_TOOLS, isBrowserAvailable } from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import { INTERACTION_TOOLS } from '@/services/interaction-tools'
import { getTerminalToolDefs } from '@/services/terminal-tools'
import { getWechatGatewayToolDefs } from '@/services/wechat-tools'
import { getVoiceToolDefs } from '@/services/voice-tools'
import {
  getAgentSystemPermissions,
  permissionForTool,
} from '@/services/system-permissions'

/**
 * 对话始终提供完整的本地工具能力。
 * Skill 可在运行中创建或自动匹配，因此不能再按首条消息猜测工具组，
 * 否则新 Skill 所需的工具要到下一轮甚至下一次对话才可能出现。
 */
export function getDialogueToolDefs(agentId?: number): unknown[] {
  const tools = [
    ...(isBrowserAvailable()
      ? (BROWSER_TOOLS as unknown as unknown[])
      : []),
    ...(getDesktopToolDefs() as unknown as unknown[]),
    ...(getTerminalToolDefs() as unknown as unknown[]),
    ...(getWechatGatewayToolDefs() as unknown as unknown[]),
    ...(getClientActionToolDefs() as unknown as unknown[]),
    ...(getVoiceToolDefs() as unknown as unknown[]),
    ...(INTERACTION_TOOLS as unknown as unknown[]),
  ]
  if (!agentId) return tools
  const permissions = getAgentSystemPermissions(agentId)
  return tools.filter((tool) => {
    const name =
      tool && typeof tool === 'object'
        ? String(
            (tool as {
              function?: { name?: unknown }
            }).function?.name ?? '',
          )
        : ''
    const permission = permissionForTool(name)
    return !permission || permissions[permission]
  })
}
