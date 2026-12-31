import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  createSkill,
  deleteMyCreatedSkill,
  updateMyCreatedSkill,
} from '@/services/api/client-characters'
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
import { createAgentMemory, forgetAgentMemory } from '@/services/api/client-settings'
import { sendMessageNotification } from '@/services/notification'
import type { AgentToolContext } from '@/services/agent-tools'
import { captureCameraFrame } from '@/services/camera-tools'
import { canSendPrivateImages } from '@/services/private-image-policy'
import {
  captureCameraSessionFrame,
  getCameraSessionSnapshot,
} from '@/services/camera-session'

export const CLIENT_ACTION_TOOL_NAMES = new Set([
  'send_proactive_message',
  'send_progress_message',
  'create_client_skill',
  'manage_client_skill',
  'remember_memory',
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
      name: 'remember_memory',
      description:
        '记住或忘掉关于用户的长期记忆（后端 agent_memories）。action=remember（默认）时写入一条事实；action=forget 时按关键词删掉之前记过的内容。'
        + '记住：用户说「记住……」「以后都……」或主动透露稳定的个人信息（居住地、工作单位、职位、生日、偏好、关系状态）时用。写入后会进入后续所有对话的记忆上下文，换设备也能看到，并自动覆盖同一属性的旧事实。'
        + '遗忘：用户说「忘掉…」「别记着这个了」「把这个删了」时，把 action 设为 forget，content 只填要忘掉的那件事的关键词（例如「居住地」「荥阳」「工作」），一次只处理一件事。'
        + '不要用它记录密码、密钥、身份证号等敏感信息。只是希望存成一份本地笔记时才用 write_local_memory。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['remember', 'forget'],
            description:
              '默认 remember。用户要求忘掉已经记过的事时填 forget，此时 content 当作关键词去匹配已记的内容。',
          },
          content: {
            type: 'string',
            description:
              'remember：一句话事实，写清是谁的什么信息，例如「用户在上海居住」；forget：要忘掉的关键词，例如「居住地」「荥阳」。',
          },
          subject: {
            type: 'string',
            description: '事实主体，默认「用户」；涉及第三人称时可写「用户的父亲」等。',
          },
          predicate: {
            type: 'string',
            description:
              '事实属性，只能从这个列表里选：居住地、工作单位、职位、学校、年龄、生日、姓名、感情状态、常用城市、手机号、语言、时区、健康状况、饮食偏好、作息、宠物、家庭成员、爱好、忌讳、其他。无法归入时填「其他」。action=forget 时可不填，只在明确知道属性时用来缩小范围。',
          },
          value: {
            type: 'string',
            description: '该属性的具体取值，例如「上海」「字节跳动」「程序员」；其他类填空字符串',
          },
          occurred_at: {
            type: 'string',
            description:
              '这件事发生或成立的时间，格式 YYYY-MM-DD；说的就是现在可留空。遇到「昨天」「上个月」请换算成绝对日期。',
          },
          importance: {
            type: 'number',
            description: '重要度 1–5，默认 4。',
          },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_local_memory',
      description:
        '把内容写成一份本机 Obsidian 记忆笔记（Markdown，存进本机记忆库并按角色归档）。仅在用户明确要求存到本地笔记、或需要一份可以自己编辑的文档时使用；普通的「记住这件事」应当调用 remember_memory 写入云端长期记忆。不要记录密码、密钥、身份证号、银行卡等敏感信息。',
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
        '在后台执行文件、终端、浏览器或多步工具任务时，向当前用户立即发送一条简短进度，然后继续思考和执行。适合“我看到了什么”“已经读到哪一步”“正在修改哪个文件”“命令失败，换一种方式”等阶段反馈。每条 1-2 句，不冒充最终答案，不频繁刷屏。',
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
        '当任务缺少可复用的工作流、现有已安装 Skill 明显不匹配，但能够借助现有工具完成时，自主创建一份私人 Skill 并立即按它执行。不要为一次性小任务或已有同功能的 Skill 重复创建。完成多步任务后若流程可复用，也应主动创建技能沉淀经验。创建前会要求用户确认；成功后会在当前用户技能库中启用，并把 SKILL.md 和 skill.json 保存到客户端安装目录下的 skill 文件夹。只有需要公开分享时才进入审核流程。'
        + '写 body 前按 load_capability(key="skills") 返回结果里注入的 SKILL 写作规范组织正文。',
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
  {
    type: 'function',
    function: {
      name: 'manage_client_skill',
      description:
        '修改或删除你自己创建过的 Skill。'
        + '发现某个 Skill 写错了、步骤变了、踩了新的坑，用 action=update 覆盖它，不要另建一个同名的；'
        + '某个 Skill 已经没用、合并进了别的 Skill、或者你判断继续留着会误导，用 action=delete 删掉，'
        + '本地安装目录里的副本会一起删除。'
        + '两种操作都会要求用户确认。只能改自己创建的 Skill，别人的技能会被服务端拒绝。'
        + '修改前先想清楚要改哪几条，不要整篇重写；改完照新正文执行。'
        + '改 body 时按 load_capability(key="skills") 返回结果里注入的 SKILL 写作规范组织正文。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['update', 'delete'],
            description: 'update 修改已有 Skill；delete 删除 Skill 并移除本地副本',
          },
          skill_id: {
            type: 'integer',
            description: '要修改或删除的 Skill ID，技能列表里能看到',
          },
          name: {
            type: 'string',
            description: '新的 Skill 名称；不改就留空',
          },
          description: {
            type: 'string',
            description: '新的简要说明；不改就留空',
          },
          body: {
            type: 'string',
            description: '新的完整 Skill 正文；不改就留空',
          },
          allowed_tools: {
            type: 'array',
            items: { type: 'string' },
            description: '新的所需本地工具名列表',
          },
          category: {
            type: 'string',
            description: '新的分类',
          },
          version: {
            type: 'string',
            description: '新的版本号',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: '新的触发词或标签',
          },
        },
        required: ['action', 'skill_id'],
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
    // 默认策略下画面不出本机：直接说明，不为了一次空调用去开摄像头。
    if (!canSendPrivateImages()) {
      return result(call, {
        ok: false,
        privacy_blocked: true,
        error:
          '用户关闭了「允许模型查看本机画面」，摄像头画面不会上传。' +
          '请如实告诉用户需要在设置里打开该开关后才能看画面。',
      })
    }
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

  if (call.name === 'remember_memory') {
    const agentId = Number(context?.agentId ?? 0)
    if (!agentId) {
      return result(call, {
        ok: false,
        error: '当前对话没有关联角色，无法写入长期记忆',
      })
    }
    const content = String(args.content ?? '').trim()
    if (!content) {
      return result(call, { ok: false, error: '记忆内容不能为空' })
    }

    /*
     * 遗忘走同一个工具：对话里模型没有记忆 id，只能按关键词定位。
     * 没匹配到就如实回 0 条，让它说「我没记过这个」，
     * 而不是顺着话头假装忘了——那会让人以为记忆不可靠。
     */
    if (String(args.action ?? '').trim().toLowerCase() === 'forget') {
      try {
        const removed = await forgetAgentMemory({
          agentId,
          keyword: content,
          predicate:
            typeof args.predicate === 'string' && args.predicate.trim()
              ? args.predicate.trim()
              : undefined,
          subject:
            typeof args.subject === 'string' && args.subject.trim()
              ? args.subject.trim()
              : undefined,
        })
        const count = Number(removed.data?.deleted ?? 0)
        if (count <= 0) {
          return result(call, {
            ok: true,
            deleted: 0,
            content: '没有找到匹配的记忆',
          })
        }
        return result(call, {
          ok: true,
          deleted: count,
          content: `已忘掉 ${count} 条：${(removed.data?.items ?? []).join('；')}`,
        })
      } catch (error) {
        return result(call, {
          ok: false,
          error: error instanceof Error ? error.message : '遗忘失败',
        })
      }
    }

    try {
      const saved = await createAgentMemory({
        agentId,
        content,
        subject: typeof args.subject === 'string' ? args.subject : undefined,
        predicate: typeof args.predicate === 'string' ? args.predicate : undefined,
        value: typeof args.value === 'string' ? args.value : undefined,
        occurredAt:
          typeof args.occurred_at === 'string' ? args.occurred_at : undefined,
        importance: Number(args.importance) || 4,
        conversationId: context?.conversationId,
      })
      if (saved.status !== 200) {
        return result(call, {
          ok: false,
          error: saved.info || '写入长期记忆失败',
        })
      }
      return result(call, {
        ok: true,
        content: saved.data?.content ?? content,
        predicate: saved.data?.predicate ?? '',
        value: saved.data?.value ?? '',
        scope: '云端长期记忆',
        note: '已写入角色长期记忆，后续对话会自动带上，同一属性的旧值已失效。',
      })
    } catch (error) {
      return result(call, {
        ok: false,
        error: error instanceof Error ? error.message : '写入长期记忆失败',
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
      // 本地笔记不进云端长期记忆，避免模型误以为用户已经「记住了」
      cloud: false,
      note: '这只是本机 Obsidian 笔记，未写入云端长期记忆。用户要求「记住」时应当改用 remember_memory。',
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

  if (call.name === 'manage_client_skill') {
    const action = String(args.action ?? '').trim().toLowerCase()
    const skillId = Number(args.skill_id ?? 0)
    if (action !== 'update' && action !== 'delete') {
      return result(call, { ok: false, error: 'action 只能是 update 或 delete' })
    }
    if (!Number.isFinite(skillId) || skillId <= 0) {
      return result(call, { ok: false, error: '需要有效的 skill_id' })
    }

    if (action === 'delete') {
      const response = await deleteMyCreatedSkill(skillId)
      if (!response.data?.deleted) {
        return result(call, {
          ok: false,
          error: response.info || '删除失败：只能删自己创建的 Skill',
        })
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('skills-changed', {
            detail: { action: 'deleted', skillId },
          }),
        )
      }
      return result(call, {
        ok: true,
        skill_id: skillId,
        deleted: true,
        local_delete_error: response.data.local_delete_error,
        next_step: 'Skill 已删除，本地副本也移除了。不要再按它执行。',
      })
    }

    const patch: Parameters<typeof updateMyCreatedSkill>[1] = {}
    const name = String(args.name ?? '').trim()
    if (name) patch.name = name
    const description = String(args.description ?? '').trim()
    if (description) patch.description = description
    const body = String(args.body ?? '').trim()
    if (body) patch.body = body
    const category = String(args.category ?? '').trim()
    if (category) patch.category = category
    const version = String(args.version ?? '').trim()
    if (version) patch.version = version
    if (Array.isArray(args.allowed_tools)) {
      patch.allowed_tools = args.allowed_tools
        .map((tool) => String(tool).trim())
        .filter(Boolean)
    }
    if (Array.isArray(args.tags)) {
      patch.tags = args.tags.map((tag) => String(tag).trim()).filter(Boolean)
    }
    if (Object.keys(patch).length === 0) {
      return result(call, {
        ok: false,
        error: '没有要修改的字段：至少给一项新的 name、description、body 等',
      })
    }

    const response = await updateMyCreatedSkill(skillId, patch)
    if (response.status !== 200) {
      return result(call, {
        ok: false,
        error: response.info || 'Skill 修改失败：只能改自己创建的 Skill',
      })
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('skills-changed', {
          detail: { action: 'updated', skillId: response.data?.skill_id ?? skillId },
        }),
      )
    }
    return result(call, {
      ok: true,
      skill_id: response.data?.skill_id ?? skillId,
      local_path: response.data?.local_path,
      local_save_error: response.data?.local_save_error,
      instructions: response.data?.body || body,
      changed: Object.keys(patch),
      next_step: 'Skill 已更新，本地副本同步了。继续时按新正文执行。',
    })
  }

  return result(call, { ok: false, error: `未知客户端操作：${call.name}` })
}

/**
 * 客户端动作工具定义。不传 names 返回全部 12 个（可用工具池/执行分发用）；
 * 传 names 只返回点名的子集，供 capability-groups 按组拆分，
 * 避免任一能力组展开时把整组 client-action 超集带进请求。
 * 写作规范 SKILL_AUTHORING_GUIDELINES 不再内嵌进 description：
 * 它由 load_capability(key="skills") 的结果注入一次（见 progressive-catalog），
 * 模型在调用 create/manage_client_skill 前一轮就能看到，不必每轮带两份。
 */
export function getClientActionToolDefs(
  names?: readonly string[],
): unknown[] {
  if (!names) return CLIENT_ACTION_TOOLS as unknown as unknown[]
  const byName = new Map(
    CLIENT_ACTION_TOOLS.map((tool) => [tool.function.name, tool]),
  )
  return names
    .map((name) => byName.get(name))
    .filter(Boolean) as unknown as unknown[]
}
