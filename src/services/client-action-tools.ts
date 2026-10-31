import type { ToolResultPayload } from '@/services/api/client-chat'
import { createSkill } from '@/services/api/client-characters'
import {
  sendProgressMessage,
  sendProactiveMessage,
} from '@/services/api/client-proactive'
import {
  createScheduledTask,
  listScheduledTasks,
  resolveScheduledTask,
} from '@/services/api/client-scheduled-tasks'
import { saveAgentLearning } from '@/services/api/client-agent-learning'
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
  'read_local_memory',
  'save_agent_learning',
  'camera_look',
  'create_scheduled_task',
  'list_scheduled_tasks',
  'resolve_scheduled_task',
])

export const CLIENT_ACTION_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'save_agent_learning',
      description:
        '把已经阅读、核实或实践得到的知识保存到 Agent 私有学习库。完成资料研究、踩坑排查、任务复盘或学会一套新流程后调用；保存后会进入后续对话的长期知识上下文。已有记录需要修正、补充或升级时填写 memory_id，服务端会保留旧版本历史，避免重复新增。只保存可复用结论和来源，不要保存密码、密钥、隐私数据或未核实的猜测。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '学习主题，不超过 160 字',
          },
          summary: {
            type: 'string',
            description: '可直接复用的结论摘要，不超过 2000 字',
          },
          details: {
            type: 'string',
            description: '关键步骤、注意事项、踩坑经验或任务复盘',
          },
          category: {
            type: 'string',
            enum: ['research', 'task', 'knowledge', 'skill', 'experience'],
            description: '学习内容类型',
          },
          sources: {
            type: 'array',
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                url: { type: 'string' },
              },
              required: ['url'],
            },
            description: '实际阅读过的网页或文档来源',
          },
          tags: {
            type: 'array',
            maxItems: 12,
            items: { type: 'string' },
            description: '用于后续检索的主题标签',
          },
          importance: {
            type: 'integer',
            minimum: 1,
            maximum: 5,
            description: '重要度，默认 4',
          },
          memory_id: {
            type: 'integer',
            description:
              '已有学习记录的编号。需要修正、补充或升级已有知识时填写；新增学习时留空',
          },
          revision_reason: {
            type: 'string',
            description:
              '本次升级、修正或补充的理由，例如“新资料推翻了旧结论”',
          },
        },
        required: ['title', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_scheduled_task',
      description:
        '创建由后台定时执行的 Agent 任务。用户要求定期查资料、生成报告、监控变化、提醒或长期自动化时使用。若用户没有说明执行频率，必须先调用 ask_user_choice 询问，不要自行猜测。创建前会要求用户确认完整任务和执行计划。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '简短任务名称，不超过 60 字',
          },
          instruction: {
            type: 'string',
            description:
              '每次执行时要完成的完整任务、判断标准、输出格式和禁止事项',
          },
          schedule_type: {
            type: 'string',
            enum: ['once', 'daily', 'weekly', 'interval'],
            description:
              'once=一次；daily=每天；weekly=每周；interval=固定间隔',
          },
          schedule: {
            type: 'object',
            properties: {
              delivery_mode: {
                type: 'string',
                enum: ['message', 'report'],
                description:
                  'message=调度器到点把模型输出直接保存为会话消息，不生成报告，也不需要模型调用发送工具；report=执行研究/学习并生成任务报告。用户要求 X 分钟后主动说一句、发消息或提醒时必须使用 message',
              },
              once_at: {
                type: 'string',
                description: '单次任务的 ISO 8601 时间，包含时区',
              },
              first_run_at: {
                type: 'string',
                description: '固定间隔任务的可选首次执行时间',
              },
              time: {
                type: 'string',
                description: 'daily/weekly 的执行时间，格式 HH:MM',
              },
              weekdays: {
                type: 'array',
                items: { type: 'integer', minimum: 1, maximum: 7 },
                description: 'weekly 的执行星期，1=周一，7=周日',
              },
              interval_minutes: {
                type: 'integer',
                minimum: 15,
                maximum: 10080,
                description: 'interval 任务的执行间隔分钟数',
              },
            },
            required: ['delivery_mode'],
          },
          timezone: {
            type: 'string',
            description: 'IANA 时区，默认 Asia/Shanghai',
          },
          research_query: {
            type: 'string',
            description:
              '需要联网检索时使用的明确搜索词；不需要联网时留空',
          },
          confirmation_required: {
            type: 'boolean',
            description:
              '报告中是否列出需要用户确认的具体决定。周期任务不会因此停止，仍会按计划继续学习；单次任务会在生成结果后等待确认。涉及方案变更或后续行动时默认 true',
          },
        },
        required: [
          'title',
          'instruction',
          'schedule_type',
          'schedule',
        ],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_scheduled_tasks',
      description:
        '列出当前对话关联的定时任务，包括状态、下次执行时间和最近结果。用户询问任务状态、或需要确认/取消任务但未提供 ID 时使用。',
      parameters: {
        type: 'object',
        properties: {
          include_finished: {
            type: 'boolean',
            description: '是否包含已完成、已取消和失败的任务',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'resolve_scheduled_task',
      description:
        '确认、暂停或取消一个定时任务。只有用户明确表达相应意图时使用；确认会恢复周期执行或结束一次任务。',
      parameters: {
        type: 'object',
        properties: {
          task_id: {
            type: 'integer',
            description: '定时任务 ID',
          },
          action: {
            type: 'string',
            enum: ['confirm', 'pause', 'resume', 'cancel'],
            description:
              'confirm=确认，pause=暂停，resume=恢复，cancel=取消',
          },
        },
        required: ['task_id', 'action'],
      },
    },
  },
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
        '把值得长期记住的信息写成一条「本地记忆」：以 Markdown 存进本机的 Obsidian 记忆库，按当前角色归档，并自动更新根目录的索引.md。同一角色下使用相同标题会升级原笔记而不是重复创建。只在用户明确要求记住某件事、或信息明显具有长期陪伴价值时使用。不要记录密码、密钥、身份证号、银行卡等敏感信息。',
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
      name: 'read_local_memory',
      description:
        '按标题读取一篇本地记忆正文。对话上下文只包含记忆索引和最近三条正文；当索引里出现当前问题需要的旧笔记时调用。title 必须使用索引中“笔记标题”的原文，不要猜测文件路径。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '索引中的笔记标题原文',
          },
        },
        required: ['title'],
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

  if (call.name === 'create_scheduled_task') {
    if (!context?.conversationId) {
      return result(call, {
        ok: false,
        error: '缺少当前对话，无法创建定时任务',
      })
    }
    const title = String(args.title ?? '').trim()
    const instruction = String(args.instruction ?? '').trim()
    const scheduleType = String(args.schedule_type ?? '').trim()
    if (!title || !instruction) {
      return result(call, {
        ok: false,
        error: '任务名称和执行说明不能为空',
      })
    }
    if (!['once', 'daily', 'weekly', 'interval'].includes(scheduleType)) {
      return result(call, { ok: false, error: '定时任务类型无效' })
    }
    const schedule =
      args.schedule && typeof args.schedule === 'object'
        ? (args.schedule as Record<string, unknown>)
        : {}
    const response = await createScheduledTask({
      conversation_id: context.conversationId,
      title,
      instruction,
      schedule_type: scheduleType as
        | 'once'
        | 'daily'
        | 'weekly'
        | 'interval',
      schedule: {
        delivery_mode:
          schedule.delivery_mode === 'message' ||
          schedule.delivery_mode === 'report'
            ? schedule.delivery_mode
            : undefined,
        once_at:
          typeof schedule.once_at === 'string'
            ? schedule.once_at
            : undefined,
        first_run_at:
          typeof schedule.first_run_at === 'string'
            ? schedule.first_run_at
            : undefined,
        time:
          typeof schedule.time === 'string' ? schedule.time : undefined,
        weekdays: Array.isArray(schedule.weekdays)
          ? schedule.weekdays.map(Number).filter(Number.isFinite)
          : undefined,
        interval_minutes: Number.isFinite(Number(schedule.interval_minutes))
          ? Number(schedule.interval_minutes)
          : undefined,
      },
      timezone:
        typeof args.timezone === 'string' ? args.timezone : undefined,
      research_query:
        typeof args.research_query === 'string'
          ? args.research_query
          : undefined,
      confirmation_required:
        typeof args.confirmation_required === 'boolean'
          ? args.confirmation_required
          : true,
    })
    if (response.status === 200 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('scheduled-tasks-changed', {
          detail: { action: 'created', taskId: response.data.id },
        }),
      )
    }
    return result(
      call,
      response.status === 200
        ? { ok: true, task: response.data }
        : { ok: false, error: response.info || '定时任务创建失败' },
    )
  }

  if (call.name === 'list_scheduled_tasks') {
    const response = await listScheduledTasks(context?.conversationId)
    if (response.status !== 200) {
      return result(call, {
        ok: false,
        error: response.info || '读取定时任务失败',
      })
    }
    const includeFinished = args.include_finished === true
    const tasks = (response.data?.data ?? []).filter((task) =>
      includeFinished
        ? true
        : !['completed', 'cancelled', 'failed'].includes(task.status),
    )
    return result(call, { ok: true, tasks })
  }

  if (call.name === 'resolve_scheduled_task') {
    const taskId = Math.trunc(Number(args.task_id))
    const action = String(args.action ?? '').trim()
    if (
      !Number.isFinite(taskId) ||
      taskId <= 0 ||
      !['confirm', 'pause', 'resume', 'cancel'].includes(action)
    ) {
      return result(call, {
        ok: false,
        error: '定时任务 ID 或操作无效',
      })
    }
    const response = await resolveScheduledTask(
      taskId,
      action as 'confirm' | 'pause' | 'resume' | 'cancel',
    )
    if (response.status === 200 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('scheduled-tasks-changed', {
          detail: { action, taskId },
        }),
      )
    }
    return result(
      call,
      response.status === 200
        ? { ok: true, task: response.data }
        : { ok: false, error: response.info || '定时任务操作失败' },
    )
  }

  if (call.name === 'save_agent_learning') {
    if (!context?.conversationId) {
      return result(call, {
        ok: false,
        error: '缺少当前对话，无法保存 Agent 学习记录',
      })
    }
    const title = String(args.title ?? '').trim()
    const summary = String(args.summary ?? '').trim()
    if (!title || !summary) {
      return result(call, {
        ok: false,
        error: '学习主题和结论摘要不能为空',
      })
    }

    const category = String(args.category ?? 'knowledge').trim()
    const response = await saveAgentLearning({
      conversation_id: context.conversationId,
      title,
      summary,
      details:
        typeof args.details === 'string' ? args.details.trim() : undefined,
      category: [
        'research',
        'task',
        'knowledge',
        'skill',
        'experience',
      ].includes(category)
        ? (category as
            | 'research'
            | 'task'
            | 'knowledge'
            | 'skill'
            | 'experience')
        : 'knowledge',
      sources: Array.isArray(args.sources)
        ? args.sources
            .map((source) => {
              if (typeof source === 'string') return source.trim()
              if (!source || typeof source !== 'object') return ''
              const row = source as Record<string, unknown>
              return {
                title: String(row.title ?? '').trim() || undefined,
                url: String(row.url ?? '').trim(),
              }
            })
            .filter((source) =>
              typeof source === 'string'
                ? Boolean(source)
                : Boolean(source.url),
            )
        : [],
      tags: Array.isArray(args.tags)
        ? args.tags.map((tag) => String(tag).trim()).filter(Boolean)
        : [],
      importance: Math.min(
        5,
        Math.max(1, Math.round(Number(args.importance) || 4)),
      ),
      ...(Number(args.memory_id) > 0
        ? { memory_id: Math.trunc(Number(args.memory_id)) }
        : {}),
      revision_reason:
        typeof args.revision_reason === 'string'
          ? args.revision_reason.trim().slice(0, 200)
          : undefined,
    })

    return result(
      call,
      response.status === 200
        ? {
            ok: true,
            memory_id: response.data.memory.id,
            title: response.data.memory.title,
            revision: response.data.memory.revision,
            next_step:
              '学习内容已保存并写入版本历史，会参与后续相关对话。继续当前任务即可。',
          }
        : {
            ok: false,
            error: response.info || 'Agent 学习记录保存失败',
          },
    )
  }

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
    const notes = await api.list().catch(() => null)
    const existing =
      notes?.ok && context?.agentId
        ? notes.data.find(
            (note) =>
              note.agentId === context.agentId &&
              note.title.trim() === title,
          )
        : undefined
    const saved = await api.save({
      title,
      content,
      tags,
      importance,
      relatedTo,
      agentId: context?.agentId ?? null,
      agentName: context?.agentName ?? '',
      localId: existing?.id,
      memoryKey: existing?.memoryKey,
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
      indexed: true,
      updated: Boolean(existing),
    })
  }

  if (call.name === 'read_local_memory') {
    const title = String(args.title ?? '').trim()
    if (!title) {
      return result(call, { ok: false, error: '请提供索引中的笔记标题' })
    }
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api) {
      return result(call, { ok: false, error: '本地记忆仅在桌面客户端可用' })
    }
    const saved = await api.readByTitle(title)
    if (!saved.ok) {
      return result(call, { ok: false, error: saved.error })
    }
    if (!saved.data) {
      return result(call, { ok: false, error: `没有找到标题为“${title}”的记忆` })
    }
    return result(call, {
      ok: true,
      title: saved.data.title,
      content: saved.data.content,
      tags: saved.data.tags,
      path: saved.data.filePath,
      updatedAt: saved.data.updatedAt,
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
            triggerType: 'agent',
            mood: response.data.mood,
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
          title: `AI 主动消息${response.data.mood ? ` · ${response.data.mood}` : ''}`,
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
