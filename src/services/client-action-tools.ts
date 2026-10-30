import type { ToolResultPayload } from '@/services/api/client-chat'
import { createSkill } from '@/services/api/client-characters'
import {
  sendProgressMessage,
  sendProactiveMessage,
} from '@/services/api/client-proactive'
import { sendMessageNotification } from '@/services/notification'
import type { AgentToolContext } from '@/services/agent-tools'
import { captureCameraFrame } from '@/services/camera-tools'
import {
  captureCameraSessionFrame,
  getCameraSessionSnapshot,
} from '@/services/camera-session'

export const CLIENT_ACTION_TOOL_NAMES = new Set([
  'send_proactive_message',
  'send_progress_message',
  'create_client_skill',
  'write_local_memory',
  'camera_look',
])

export const CLIENT_ACTION_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'camera_look',
      description:
        '在当前桌面客户端调用前置摄像头并抓取一帧画面，让模型看到用户或当前环境。仅在用户明确要求“看看我”“打开摄像头”或同意让你查看画面时调用。调用前会弹出确认；不会录像，抓取一帧后立即关闭摄像头。',
      parameters: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            description: '简短说明为什么需要查看摄像头画面',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_local_memory',
      description:
        '把值得长期记住的信息写成一条「本地记忆」：以 Markdown 存进本机的 Obsidian 记忆库，按当前角色归档。只在用户明确要求记住某件事、或信息明显具有长期陪伴价值时使用。不要记录密码、密钥、身份证号、银行卡等敏感信息。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '一句话标题，不超过 30 字，会作为笔记标题',
          },
          content: {
            type: 'string',
            description: '记忆正文：写清事实、时间和必要的上下文',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: '分类标签，例如 偏好、关系、事件、约定',
          },
          importance: {
            type: 'number',
            description: '记忆重要度 1–5：1–2 普通、3 一般、4 重要、5 核心',
          },
          relatedTo: {
            type: 'array',
            items: { type: 'string' },
            description:
              '可选的关联记忆标题；会写成 Basic Memory 的 `- related_to [[标题]]`',
          },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_progress_message',
      description:
        '在执行需要多步工具调用的长任务时，向当前用户立即发送一条简短进度，然后继续思考和执行。适合“我先检查页面”“找到音色了，正在测试”“命令失败，换一种方式”等阶段反馈。每条 1-2 句，不冒充最终答案，不频繁刷屏。',
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: '给用户看的简短进度，最多 300 字，不要包含内部推理全文',
          },
        },
        required: ['content'],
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
        '当任务缺少可复用的工作流、现有已安装 Skill 明显不匹配，但能够借助现有工具完成时，自主创建一份私人 Skill 并立即按它执行。不要为一次性小任务或已有同功能的 Skill 重复创建。创建前会要求用户确认；成功后会在当前用户技能库中启用，并把 SKILL.md 和 skill.json 保存到客户端安装目录下的 skill 文件夹。只有需要公开分享时才进入审核流程。',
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
          allowed_tools: {
            type: 'array',
            items: { type: 'string' },
            description:
              '执行该 Skill 所需的本地工具名称，例如 terminal_exec、desktop_read_file、browser_search、send_proactive_message',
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

  if (call.name === 'camera_look') {
    try {
      const frame =
        getCameraSessionSnapshot().status === 'active'
          ? await captureCameraSessionFrame({ force: true })
          : await captureCameraFrame()
      if (!frame) {
        return result(call, {
          ok: false,
          error: '摄像头视觉会话不可用',
        })
      }
      return {
        ...result(call, {
          ok: true,
          image_attached: true,
          width: frame.width,
          height: frame.height,
          note: '摄像头画面已附加到当前模型请求。请直接描述你看到的内容，不要说需要等待下一条消息。',
        }),
        clientImages: [frame.imageDataUrl],
      }
    } catch (error) {
      return result(call, {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : '摄像头画面获取失败',
      })
    }
  }

  if (call.name === 'write_local_memory') {
    const title = String(args.title ?? '').trim()
    const content = String(args.content ?? '').trim()
    if (!title || !content) {
      return result(call, { ok: false, error: '标题和正文都不能为空' })
    }
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api) {
      return result(call, { ok: false, error: '本地记忆仅在桌面客户端可用' })
    }
    const tags = Array.isArray(args.tags)
      ? args.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : []
    const relatedTo = Array.isArray(args.relatedTo)
      ? args.relatedTo.map((target) => String(target).trim()).filter(Boolean)
      : []
    const importance = Math.min(
      5,
      Math.max(1, Math.round(Number(args.importance) || 3)),
    )
    const saved = await api.save({
      title,
      content,
      tags,
      importance,
      relatedTo,
      agentId: context?.agentId ?? null,
      agentName: context?.agentName ?? '',
    })
    if (!saved.ok) {
      return result(call, { ok: false, error: saved.error })
    }
    return result(call, {
      ok: true,
      title: saved.data.title,
      path: saved.data.filePath,
      tags: saved.data.tags,
      importance: saved.data.importance,
      relations: saved.data.relations,
    })
  }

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

  if (call.name === 'send_progress_message') {
    const content = String(args.content ?? '').trim()
    if (!content) {
      return result(call, { ok: false, error: '进度消息不能为空' })
    }
    if (!context?.conversationId) {
      return result(call, { ok: false, error: '缺少当前对话，无法发送进度' })
    }

    const response = await sendProgressMessage(
      context.conversationId,
      content.slice(0, 1000),
    )
    if (response.status !== 200) {
      return result(call, {
        ok: false,
        error: response.info || '进度消息发送失败',
      })
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('proactive-message', {
          detail: {
            id: response.data.message_id,
            content: response.data.content,
            conversationUuid: context.conversationId,
            triggerType: 'progress',
          },
        }),
      )
    }
    return result(call, {
      ok: true,
      ...response.data,
      note: '进度已发送给用户，请继续当前任务。',
    })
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
      allowed_tools: Array.isArray(args.allowed_tools)
        ? args.allowed_tools
            .map((name) => String(name).trim())
            .filter(Boolean)
        : [],
      agent_id: context?.agentId,
      conversation_id: context?.conversationId,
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
    const instructions = response.data.body || body
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('skills-changed', {
          detail: {
            action: 'created',
            skillId: response.data.skill_id,
            enabled: response.data.is_enabled !== false,
          },
        }),
      )
    }
    return result(call, {
      ok: true,
      skill_id: response.data.skill_id,
      local_path: response.data.local_path,
      local_save_error: response.data.local_save_error,
      enabled: response.data.is_enabled !== false,
      instructions,
      allowed_tools: response.data.allowed_tools || [],
      next_step:
        '私人 Skill 已创建并启用。继续当前任务时直接按 instructions 执行；涉及文件、终端、网络或外部 API 时仍遵守对应工具的审批与权限边界。',
    })
  }

  return result(call, { ok: false, error: `未知客户端操作：${call.name}` })
}

export function getClientActionToolDefs(): unknown[] {
  return CLIENT_ACTION_TOOLS as unknown as unknown[]
}
