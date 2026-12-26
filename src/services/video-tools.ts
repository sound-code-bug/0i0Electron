import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  createClientVideoTask,
  getClientVideoTask,
  type VideoGenerateRequest,
  type VideoTask,
} from '@/services/api/client-video'
import { urlToDataUrl } from '@/utils/image-reference'
import { attachUrl } from '@/utils/attach'
import { selectVideoReferenceSource } from '@/services/video-reference'

export const VIDEO_TOOL_NAMES = new Set(['generate_video'])

export const VIDEO_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'generate_video',
      description:
        '生成短视频。用户要视频，而不是图片时调用。'
        + '必须先分拆主体、连续动作、场景、镜头、服装、道具、表情、光线和声音，不能只写一句泛化提示词。'
        + '5 秒视频只安排一个主动作和一个轻微表情变化，不要同时安排拿手机、撩头发、转身、走动等多个动作。'
        + '用户只给了很模糊的一句话、且关键动作或主体无法从上下文确定时，先用一句话问清最重要的缺失信息，不要猜着生成。'
        + '用户已经说清楚的细节必须逐项保留，不得自行改写年龄、性别、人数、服装、地点或动作顺序。'
        + '生成会持续几十秒到数分钟，工具会等待任务完成并返回视频地址。'
        + '用户明确要求视频时必须真正调用本工具；在拿到工具结果前，不得声称任务已提交、正在排队或正在生成。'
        + '生成成功后不要把视频地址编造成图片语法，只如实说明视频已生成。',
      parameters: {
        type: 'object',
        properties: {
          subject: {
            type: 'string',
            description:
              '主体身份与外观：人数、年龄感、脸型五官、发型发色、瞳色、体型、肤色。角色本人视频需与头像一致。',
          },
          action: {
            type: 'string',
            description:
              '按时间顺序描述整段连续动作，包含起始姿势、一个关键动作和结束姿态。5 秒内最多一个主动作加一个微表情，避免手同时拿道具、摸头发或遮脸。',
          },
          scene: {
            type: 'string',
            description:
              '具体地点、时间、天气、前景/中景/背景布局，以及必须出现或禁止出现的陈设。',
          },
          camera: {
            type: 'string',
            description:
              '景别、机位、视角、焦段、运镜速度与方向。默认固定平视中景；不要同时要求推拉摇移多个运镜。',
          },
          wardrobe: {
            type: 'string',
            description:
              '完整服装与配饰：颜色、材质、版型、层次、鞋帽首饰。用户指定时逐项保留。',
          },
          props: {
            type: 'string',
            description:
              '关键道具的数量、颜色、材质、大小和持握方式，没有则留空。首帧没有手机或道具时，不要凭空增加。',
          },
          expression: {
            type: 'string',
            description: '面部表情、情绪变化幅度、视线与口型状态。',
          },
          lighting: {
            type: 'string',
            description: '主光方向、色温、明暗对比、阴影和镜头氛围；整段保持一致。',
          },
          style: {
            type: 'string',
            description:
              '写实摄影、电影感、动漫、3D 等画面风格；用户没指定时按原话和参考图判断。',
          },
          audio: {
            type: 'string',
            description: '环境声、对白或音乐要求；模型不支持声音时留空。',
          },
          negative_prompt: {
            type: 'string',
            description:
              '必须避免的内容，例如换脸、换衣、手指畸形、镜头穿模、场景跳变、动作不连续。',
          },
          duration: {
            type: 'number',
            enum: [5, 10],
            description: '视频时长，默认 5 秒。',
          },
          aspect_ratio: {
            type: 'string',
            enum: ['16:9', '9:16', '1:1'],
            description:
              '仅纯文生视频使用，默认 16:9；短视频自拍优先 9:16。传入 first_frame 时不要设置，输出比例自动跟随首帧图片。',
          },
          resolution: {
            type: 'string',
            enum: ['480p', '720p', '1080p'],
            description: '输出分辨率，默认 720p。',
          },
          use_character_image: {
            type: 'boolean',
            description:
              '生成角色本人视频且用户没有指定其他首帧时设为 true。角色头像优先于历史缓存截图；本轮用户新附图仍优先于头像。',
          },
          first_frame: {
            type: 'string',
            description:
              '可选的首帧参考图，支持 data URL 或公网图片 URL。用户发来参考图并要求照着生成时填入；此时输出比例跟随首帧图片，不要另传 aspect_ratio。',
          },
          model: {
            type: 'string',
            description: '可选，用户明确指定后台已配置的视频模型时传入。',
          },
        },
        required: ['subject', 'action', 'scene'],
      },
    },
  },
] as const

export function getVideoToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return VIDEO_TOOLS as unknown as unknown[]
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

function text(args: Record<string, unknown>, key: string): string {
  return String(args[key] ?? '').trim()
}

/**
 * 用户原话兜底。
 *
 * 视频参数是分字段填的，主模型容易只填主体、动作、场景三样，把用户提到的
 * 服装、道具、光线和口播内容丢掉。原话随请求带上，由后端拼进【核心内容】，
 * 填得再简也不会漏掉用户说过的东西。
 */
function userQuoteBlock(userText: unknown): string {
  let value = String(userText ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  // 语气词和寒暄不是视频内容
  value = value
    .replace(/^(?:哈+|嗯+|呃+|哦+|啊+|对了|谢谢|好的|行|ok|OK)[，,。！!～~\s]*/u, '')
    .trim()
  if (value === '') return ''
  // 「再来一个视频」这类口令没有画面信息
  if (value.length < 4) return ''
  if (/^(?:再来(?:一个|一条)?|再发(?:一个|一条)?|生成(?:一个|一条)?|拍(?:一个|一条)?|来个)[^，。]{0,4}(?:视频|短片)?[。！!？?～~\s]*$/u.test(value)) {
    return ''
  }
  // 关键细节常在句尾，长原话保留首尾
  if (value.length > 600) {
    value = `${value.slice(0, 400)}……${value.slice(-160)}`
  }

  return (
    `【用户原话】${value}\n`
    + '原话里提到的每一项（人物、服装、道具、动作顺序、台词或环境声）都要体现出来；'
    + '以「不要/别」开头的部分是禁止内容。'
  )
}

async function resolveReferenceImage(
  args: Record<string, unknown>,
  context?: {
    currentUserImages?: string[]
    userImages?: string[]
    agentAvatar?: string
  },
): Promise<string> {
  const firstFrame = text(args, 'first_frame')
  const currentUserImage = String(context?.currentUserImages?.[0] ?? '').trim()
  const cachedUserImage = String(context?.userImages?.[0] ?? '').trim()
  const source = selectVideoReferenceSource({
    firstFrame,
    currentUserImage,
    cachedUserImage,
    useCharacterImage: args.use_character_image === true,
    agentAvatar: context?.agentAvatar,
  })
  const raw =
    source === 'first_frame'
      ? firstFrame
      : source === 'current_user_image'
        ? currentUserImage
        : source === 'character_image'
          ? String(context?.agentAvatar ?? '').trim()
          : source === 'cached_user_image'
            ? cachedUserImage
            : ''
  if (!raw) return ''
  if (/^(?:data:|https?:\/\/)/i.test(raw)) return raw

  const resolved = await urlToDataUrl(attachUrl(raw))
  // urlToDataUrl 成功返回 data:image/...，失败抛错；旧判断写反了，
  // 相对路径参考图（角色头像/历史图）读成功反而报错。
  if (!resolved.startsWith('data:image/')) {
    throw new Error('首帧参考图没有读取到有效图片数据')
  }
  return resolved
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('视频生成已取消'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new Error('视频生成已取消'))
      },
      { once: true },
    )
  })
}

export async function executeVideoTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: {
    conversationId?: string
    agentId?: number
    agentAvatar?: string
    /** 本轮用户原文：随请求带去兜底，避免分字段填漏用户提过的细节 */
    userText?: string
    currentUserImages?: string[]
    userImages?: string[]
    signal?: AbortSignal
  },
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const subject = text(args, 'subject')
  const action = text(args, 'action')
  const scene = text(args, 'scene')
  if (subject.length < 2 || action.length < 4 || scene.length < 3) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: false,
        error:
          '视频细节不足：subject、action、scene 都必填。请先补齐主体、连续动作和具体场景，避免生成内容与预想不一致。',
      }),
    }
  }

  let referenceImage = ''
  try {
    referenceImage = await resolveReferenceImage(args, context)
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: false,
        error:
          error instanceof Error
            ? `首帧参考图处理失败：${error.message}`
            : '首帧参考图处理失败',
      }),
    }
  }
  if (args.use_character_image === true && !referenceImage) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: false,
        error:
          '需要保持角色本人身份，但角色头像参考图准备失败。不要降级成纯文生视频，请先修复头像或让用户提供首帧参考图。',
      }),
    }
  }

  const request: VideoGenerateRequest = {
    prompt: userQuoteBlock(context?.userText) || undefined,
    subject,
    action,
    scene,
    camera: text(args, 'camera') || undefined,
    wardrobe: text(args, 'wardrobe') || undefined,
    props: text(args, 'props') || undefined,
    expression: text(args, 'expression') || undefined,
    lighting: text(args, 'lighting') || undefined,
    style: text(args, 'style') || undefined,
    audio: text(args, 'audio') || undefined,
    negative_prompt: text(args, 'negative_prompt') || undefined,
    duration: Number(args.duration) === 10 ? 10 : 5,
    // Seedance 首帧模式下由图片决定输出比例，额外传 aspect_ratio 会 400。
    aspect_ratio: referenceImage
      ? undefined
      : args.aspect_ratio === '9:16' || args.aspect_ratio === '1:1'
        ? args.aspect_ratio
        : '16:9',
    resolution:
      args.resolution === '480p' || args.resolution === '1080p'
        ? args.resolution
        : '720p',
    reference_image: referenceImage,
    model: text(args, 'model') || undefined,
    agentId: context?.agentId,
    uuid: context?.conversationId,
    source: 'conversation',
  }

  let createdTaskId = ''
  try {
    const created = await createClientVideoTask(request)
    if (created.status !== 200 || !created.data?.task_id) {
      throw new Error(created.info || '视频任务创建失败')
    }

    createdTaskId = String(created.data.task_id)
    const deadline = Date.now() + 8 * 60_000
    let task: VideoTask = created.data
    let pollFailures = 0
    while (
      task.status === 'queued' ||
      task.status === 'running'
    ) {
      if (Date.now() >= deadline) {
        throw new Error('视频生成超时，任务可能仍在上游处理，请稍后重试查询')
      }
      await wait(4_000, context?.signal)
      // 单次轮询失败（网络抖动/上游瞬时错误）不终止工具：任务还在
      // 上游跑，放弃轮询会诱发模型重新生成、重复扣费。连续失败 3 次才放弃。
      try {
        const current = await getClientVideoTask(task.task_id)
        if (current.status !== 200 || !current.data) {
          throw new Error(current.info || '视频任务查询失败')
        }
        task = current.data
        pollFailures = 0
      } catch (pollError) {
        pollFailures += 1
        if (pollFailures >= 3) throw pollError
      }
    }

    if (task.status !== 'succeeded' || !task.video_url) {
      throw new Error(task.error || '视频生成失败')
    }

    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: true,
        task_id: task.task_id,
        status: task.status,
        video_url: task.video_url,
        cover_url: task.cover_url,
        duration: task.duration,
        aspect_ratio: task.aspect_ratio,
        resolution: task.resolution,
        points_consumed: task.points_consumed,
        remaining_points: task.remaining_points,
        message:
          '视频已生成并保存。不要把视频地址当图片链接，也不要声称生成了多个版本。',
      }),
    }
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        // 已建任务时把 task_id 带回：任务可能仍在上游处理并最终扣费，
        // 模型不得因为超时/取消就重新调用 generate_video。
        ...(createdTaskId
          ? {
              task_id: createdTaskId,
              status: 'running',
              hint: '该视频任务已创建且可能仍在处理，不要重新生成；请告诉用户稍后在会话中查看结果。',
            }
          : {}),
      }),
    }
  }
}
