import type { ToolResultPayload } from '@/services/api/client-chat'
import { recordDesktopObservation } from '@/services/desktop-control-tools'
import { touchDesktopSession } from '@/services/desktop-session-keepalive'
import {
  canSendPrivateImages,
  redactInlineImagesInPayload,
} from '@/services/private-image-policy'
import type { DesktopControlSessionInfo } from '@/types/desktop-control'

/**
 * 「操作电脑」入口：开启一次可见的桌面控制会话，并返回当前屏幕快照。
 *
 * 早先这里是「截图 → 后端视觉模型规划 → 本机执行」的闭环，但服务端的
 * computer use 接口已经整体下线（/client/computer/* 全部 404），所以
 * 模型每次调用都拿不到下一步动作，表现为「说要操作电脑，鼠标却一动不动」。
 *
 * 现在改成客户端闭环：开启会话 + 返回观察结果，由主模型自己用
 * desktop_act 一步一个动作往前推，每次动作后都能看到新截图。
 * 这样鼠标真的会移动，点击也会在落点画光环，且不再依赖已下线的接口。
 */
export const COMPUTER_USE_TOOL = {
  type: 'function',
  function: {
    name: 'computer_use',
    description:
      '开启一次「操作电脑」会话：屏幕出现红框和「0i0 正在操作电脑」状态条，返回当前窗口截图与可交互元素。' +
      '会话开启后必须用 desktop_act 一步一步执行（点击 / 输入 / 滚动 / 拖拽），每次动作都会返回新的截图和 observation_id。' +
      '用户说「你来操作我的电脑」「帮我点开某个软件」「帮我在这台电脑上做某事」时使用；只调用一次，不要重复开启。',
    parameters: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          description: '要完成的完整目标，例如“打开微信，给文件传输助手发一条消息”',
        },
        duration_minutes: {
          type: 'number',
          description: '本次授权时长（分钟），默认 10，最长 60',
        },
        include_screenshot: {
          type: 'boolean',
          description: '是否在结果里返回当前屏幕截图，默认 true',
        },
      },
      required: ['goal'],
    },
  },
} as const

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function result(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: Record<string, unknown>,
  image?: string,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    // 截图只允许以 clientImages 形式进入本轮请求；正文必须保持纯文本，
    // 否则会被服务端写进 agent_messages.tools 永久留存。
    content: JSON.stringify(redactInlineImagesInPayload(payload)),
    ...(image ? { clientImages: [image] } : {}),
  }
}

export async function executeComputerUseTool(
  call: { tool_call_id: string; name: string; arguments: string },
  _context?: {
    conversationId?: string
    agentId?: number
    signal?: AbortSignal
  },
): Promise<ToolResultPayload> {
  const desktop =
    typeof window !== 'undefined' ? window.desktopControl : undefined
  if (!desktop) {
    return result(call, {
      ok: false,
      error: '电脑操作仅在桌面客户端可用：当前环境没有桌面控制桥接',
    })
  }

  const args = parseArgs(call.arguments)
  const goal = String(args.goal ?? '').trim()
  if (!goal) {
    return result(call, {
      ok: false,
      error: '缺少 goal：请说明要在这台电脑上完成什么',
    })
  }
  const durationMinutes = Math.min(
    60,
    Math.max(1, Math.trunc(Number(args.duration_minutes) || 10)),
  )
  // 私有画面默认不出本机：连采集都不做，模型只看 UI 元素树。
  const includeScreenshot =
    args.include_screenshot !== false && canSendPrivateImages()

  let session: DesktopControlSessionInfo | undefined
  let openedSession = false

  try {
    const status = (await desktop.status()) as {
      ok?: boolean
      error?: string
      data?: DesktopControlSessionInfo
    }
    session = status?.data

    if (!session?.active) {
      const started = (await desktop.start({
        duration_minutes: durationMinutes,
        note: goal.slice(0, 40),
      })) as {
        ok?: boolean
        error?: string
        canceled?: boolean
        data?: DesktopControlSessionInfo
      }
      if (!started?.ok || !started.data?.active) {
        return result(call, {
          ok: false,
          canceled: started?.canceled === true,
          error:
            started?.error ||
            '无法开启桌面控制会话（未获得授权或 helper 未就绪）',
          hint:
            'helper 不存在时先在 electron/main/desktop-control/helper 运行 build.ps1；' +
            '权限被关掉时在设置里开启「桌面控制」。',
        })
      }
      session = started.data
      openedSession = true
    }
    // 会话已经可用：开始空闲计时。任务结束后没人 stop 时由看门狗收尾。
    touchDesktopSession()

    const observation = (await desktop.observe({
      include_screenshot: includeScreenshot,
      max_elements: 120,
      max_depth: 6,
    })) as {
      ok?: boolean
      error?: string
      data?: Record<string, unknown>
    }
    if (!observation?.ok) {
      return result(call, {
        ok: false,
        session,
        error: observation?.error || '观察屏幕失败',
      })
    }

    const data = observation.data ?? {}
    recordDesktopObservation(observation)
    const elements = Array.isArray(data.elements)
      ? data.elements.slice(0, 80)
      : []
    const secureDesktop = data.secure_desktop === true

    return result(
      call,
      {
        ok: true,
        session,
        opened_session: openedSession,
        goal,
        secure_desktop: secureDesktop,
        observation_id: typeof data.observation_id === 'string'
          ? data.observation_id
          : '',
        foreground: data.foreground ?? null,
        elements,
        instruction: secureDesktop
          ? '当前是锁屏/安全桌面，无法注入输入。请让用户先解锁屏幕，再继续。'
          : '会话已开启：系统光标会真实移动，点击落点会显示光环。' +
            '接下来每次只做一个动作：desktop_act（带上 observation_id，缺了就先用 desktop_observe）。' +
            '每次调用 desktop_act / desktop_focus 都必须填 intent：一句中文说明这一步要做什么' +
            '（例如“点击开始菜单”“在搜索框输入记事本”），用户会在桌面顶部状态条实时看到「第 N 步」。' +
            (includeScreenshot
              ? '动作结果会返回新的 observation_id 和截图，再决定下一步。'
              : '用户关闭了「允许模型查看本机画面」：截图不会发给你，请只看 elements 里的控件名称与类型定位目标，再决定下一步。') +
            '不要重复调用 computer_use；目标完成后调用 desktop_control_stop 收起红框和状态条。',
      },
      includeScreenshot && typeof data.image === 'string'
        ? data.image
        : undefined,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return result(call, { ok: false, session, error: message })
  }
}
