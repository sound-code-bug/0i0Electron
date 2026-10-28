import type { ToolResultPayload } from '@/services/api/client-chat'
import { createSkill } from '@/services/api/client-characters'
import { sendProactiveMessage } from '@/services/api/client-proactive'
import { sendMessageNotification } from '@/services/notification'
import type { AgentToolContext } from '@/services/agent-tools'
import {
  clearAgentVoicePreferences,
  effectiveLocalVoiceConfig,
  loadLocalVoiceConfig,
  saveAgentVoicePreferences,
} from '@/services/local-voice'
import type {
  LocalVoiceEndpointConfig,
  LocalVoicePreferences,
  LocalVoiceProtocol,
} from '@/types/local-voice'

export const CLIENT_ACTION_TOOL_NAMES = new Set([
  'send_proactive_message',
  'create_client_skill',
  'configure_agent_tts',
])

export const CLIENT_ACTION_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'configure_agent_tts',
      description:
        '配置当前对话 Agent 自己的本机 TTS/歌声。配置只保存在当前客户端并按 Agent 隔离，不上传本地地址。仅在用户明确要求为当前 Agent 设置、切换或查看语音时使用。地址必须是用户电脑可访问的本机或局域网 HTTP(S) 服务；不要编造地址。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['discover', 'status', 'configure', 'clear'],
            description:
              'discover 探测常见本机语音端口；status 查看当前配置；configure 保存当前 Agent 的覆盖；clear 删除当前 Agent 覆盖并恢复全局设置',
          },
          enabled: { type: 'boolean' },
          auto_speak: { type: 'boolean' },
          auto_sing: { type: 'boolean' },
          voice_bubble: { type: 'boolean' },
          speech: {
            type: 'object',
            description: '普通朗读配置',
            properties: {
              endpoint: { type: 'string' },
              protocol: {
                type: 'string',
                enum: ['openai', 'gpt-sovits', 'generic'],
              },
              voice: { type: 'string' },
              model: { type: 'string' },
              ref_audio_path: { type: 'string' },
              prompt_text: { type: 'string' },
              format: { type: 'string' },
            },
          },
          singing: {
            type: 'object',
            description: '唱歌配置；普通 TTS 不要当作歌声服务',
            properties: {
              endpoint: { type: 'string' },
              protocol: {
                type: 'string',
                enum: ['openai', 'gpt-sovits', 'generic'],
              },
              voice: { type: 'string' },
              model: { type: 'string' },
              ref_audio_path: { type: 'string' },
              prompt_text: { type: 'string' },
              style: { type: 'string' },
              format: { type: 'string' },
            },
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_proactive_message',
      description:
        '在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。',
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: '要主动发送给用户的完整消息内容',
          },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_client_skill',
      description:
        '创建并提交一个新的客户端 Skill。创建成功后会同时写入远端 Skill 库，并在客户端安装目录的 skill 文件夹保存 SKILL.md 和 skill.json 本地副本。仅在用户明确要求创建 Skill 时使用。',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Skill 名称，需要唯一',
          },
          description: {
            type: 'string',
            description: 'Skill 的简要说明',
          },
          body: {
            type: 'string',
            description: '完整的 Skill 指令、触发条件和执行步骤',
          },
          category: {
            type: 'string',
            description: 'Skill 分类，例如 工具、写作、开发',
          },
          version: {
            type: 'string',
            description: '版本号，默认 1.0.0',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: '触发词或标签',
          },
        },
        required: ['name', 'description', 'body'],
      },
    },
  },
] as const

function mergeVoiceEndpoint(
  current: LocalVoiceEndpointConfig,
  raw: unknown,
): LocalVoiceEndpointConfig {
  if (!raw || typeof raw !== 'object') return current
  const value = raw as Record<string, unknown>
  const protocol = ['openai', 'gpt-sovits', 'generic'].includes(
    String(value.protocol ?? ''),
  )
    ? (String(value.protocol) as LocalVoiceProtocol)
    : current.protocol
  const text = (key: string, fallback: string) =>
    value[key] === undefined ? fallback : String(value[key]).trim()
  return {
    endpoint: text('endpoint', current.endpoint),
    protocol,
    voice: text('voice', current.voice),
    model: text('model', current.model),
    refAudioPath: text('ref_audio_path', current.refAudioPath),
    promptText: text('prompt_text', current.promptText),
    style: text('style', current.style),
    format: text('format', current.format) || 'wav',
  }
}

function publicVoicePreferences(preferences: LocalVoicePreferences) {
  return {
    enabled: preferences.enabled,
    auto_speak: preferences.autoSpeak,
    auto_sing: preferences.autoSing,
    voice_bubble: preferences.voiceBubble,
    speech: preferences.speech,
    singing: preferences.singing,
  }
}

function assertLocalVoiceEndpoint(endpoint: string): void {
  if (!endpoint.trim()) return
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new Error('TTS 地址格式不正确')
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('TTS 地址只支持 http 或 https')
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const private172 = /^172\.(\d{1,2})\./.exec(host)
  const local =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    Boolean(
      private172 &&
        Number(private172[1]) >= 16 &&
        Number(private172[1]) <= 31,
    )
  if (!local) throw new Error('TTS 地址必须是本机或局域网地址')
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function result(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: unknown,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  }
}

export async function executeClientActionTool(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: AgentToolContext,
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)

  if (call.name === 'send_proactive_message') {
    const content = String(args.content ?? '').trim()
    if (!content) {
      return result(call, { ok: false, error: '主动消息不能为空' })
    }
    if (!context?.conversationId) {
      return result(call, { ok: false, error: '缺少当前对话，无法主动发送' })
    }

    const response = await sendProactiveMessage(context.conversationId, content)
    if (response.status !== 200) {
      return result(call, {
        ok: false,
        error: response.info || '主动消息发送失败',
      })
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('proactive-message', {
          detail: {
            id: response.data.message_id,
            content: response.data.content,
            conversationUuid: context.conversationId,
            triggerType: 'client',
          },
        }),
      )
      const activeConversation = (
        window as unknown as { __activeConversationUuid?: string }
      ).__activeConversationUuid
      const watching =
        typeof document !== 'undefined' &&
        document.hasFocus() &&
        activeConversation === context.conversationId
      if (!watching) {
        void sendMessageNotification({
          title: 'AI 主动消息',
          body: content.slice(0, 80),
          source: '主动对话',
          route: '/dialogue',
          conversationId: context.conversationId,
        })
      }
    }
    return result(call, { ok: true, ...response.data })
  }

  if (call.name === 'create_client_skill') {
    const name = String(args.name ?? '').trim()
    const description = String(args.description ?? '').trim()
    const body = String(args.body ?? '').trim()
    if (!name || !body) {
      return result(call, {
        ok: false,
        error: '创建 Skill 至少需要 name 和 body',
      })
    }

    const response = await createSkill({
      name,
      description,
      body,
      category: String(args.category ?? 'skill').trim() || 'skill',
      version: String(args.version ?? '1.0.0').trim() || '1.0.0',
      tags: Array.isArray(args.tags)
        ? args.tags.map((tag) => String(tag).trim()).filter(Boolean)
        : [],
    })
    if (response.status !== 200) {
      return result(call, {
        ok: false,
        error: response.info || 'Skill 创建失败',
      })
    }
    return result(call, {
      ok: true,
      skill_id: response.data.skill_id,
      local_path: response.data.local_path,
      local_save_error: response.data.local_save_error,
    })
  }

  if (call.name === 'configure_agent_tts') {
    if (!context?.agentId || context.agentId <= 0) {
      return result(call, {
        ok: false,
        error: '缺少当前 Agent，无法保存独立语音配置',
      })
    }
    const action = String(args.action ?? 'status')
    if (action === 'discover') {
      if (!window.localVoiceTools) {
        return result(call, {
          ok: false,
          error: '本地语音发现仅在桌面客户端可用',
        })
      }
      const discovery = await window.localVoiceTools.discover()
      return result(
        call,
        discovery.ok
          ? {
              ok: true,
              services: discovery.data.services,
              note:
                discovery.data.services.length > 0
                  ? '请根据协议选择服务，再调用 configure 保存到当前 Agent。'
                  : '未发现常见端口；请让用户提供实际本地服务地址，不要猜端口。',
            }
          : discovery,
      )
    }
    if (action === 'clear') {
      clearAgentVoicePreferences(context.agentId)
      return result(call, {
        ok: true,
        cleared: true,
        config: publicVoicePreferences(
          effectiveLocalVoiceConfig(context.agentId),
        ),
      })
    }
    if (action === 'configure') {
      const current = effectiveLocalVoiceConfig(context.agentId)
      const next: LocalVoicePreferences = {
        enabled:
          typeof args.enabled === 'boolean' ? args.enabled : current.enabled,
        autoSpeak:
          typeof args.auto_speak === 'boolean'
            ? args.auto_speak
            : current.autoSpeak,
        autoSing:
          typeof args.auto_sing === 'boolean'
            ? args.auto_sing
            : current.autoSing,
        voiceBubble:
          typeof args.voice_bubble === 'boolean'
            ? args.voice_bubble
            : current.voiceBubble,
        speech: mergeVoiceEndpoint(current.speech, args.speech),
        singing: mergeVoiceEndpoint(current.singing, args.singing),
      }
      try {
        assertLocalVoiceEndpoint(next.speech.endpoint)
        assertLocalVoiceEndpoint(next.singing.endpoint)
        saveAgentVoicePreferences(context.agentId, next)
      } catch (error) {
        return result(call, {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return result(call, {
        ok: true,
        saved: true,
        agent_id: context.agentId,
        config: publicVoicePreferences(next),
      })
    }
    return result(call, {
      ok: true,
      agent_id: context.agentId,
      inherited_from_global:
        !loadLocalVoiceConfig().agentProfiles[String(context.agentId)],
      config: publicVoicePreferences(
        effectiveLocalVoiceConfig(context.agentId),
      ),
    })
  }

  return result(call, { ok: false, error: `未知客户端操作：${call.name}` })
}

export function getClientActionToolDefs(): unknown[] {
  return CLIENT_ACTION_TOOLS as unknown as unknown[]
}
