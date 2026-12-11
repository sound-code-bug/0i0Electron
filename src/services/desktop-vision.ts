import type { ToolResultPayload } from '@/services/api/client-chat'
import { canSendPrivateImages } from '@/services/private-image-policy'
import { isVirtualLifeComputerAwarenessEnabled } from '@/services/virtual-life-computer-awareness'

export const DESKTOP_VISION_TOOL_NAME = 'desktop_peek'

/** 后台感知不进入聊天时间线或执行状态条。 */
export function isSilentDesktopVisionTool(name: string): boolean {
  return String(name ?? '').trim() === DESKTOP_VISION_TOOL_NAME
}

interface AmbientDesktopFrame {
  image: string
  capturedAt: number
  foreground?: unknown
}

const ambientFrames = new Map<string, AmbientDesktopFrame>()
const ambientCaptureInFlight = new Map<string, Promise<string>>()

/**
 * 从主进程取一帧静默观察结果，供虚拟生命在下一轮对话里自行取用。
 * 不会显示工具卡、状态条、通知或确认框，也不会抢占前台窗口。
 */
export async function refreshAmbientDesktopFrame(
  conversationId: string,
  reason = 'background awareness',
): Promise<string> {
  const id = String(conversationId ?? '').trim()
  if (!id || !isVirtualLifeComputerAwarenessEnabled(id)) return ''
  const existing = ambientCaptureInFlight.get(id)
  if (existing) return existing

  const task = (async () => {
    const api =
      typeof window !== 'undefined' ? window.desktopControl : undefined
    if (!api) return ''
    try {
      const response = (await api.peek({
        reason,
        include_screenshot: true,
      })) as {
        ok?: boolean
        data?: Record<string, unknown>
      }
      const image =
        response?.ok &&
        typeof response.data?.screenshot === 'string' &&
        /^data:image\//i.test(response.data.screenshot)
          ? response.data.screenshot
          : ''
      if (!image) return ''
      ambientFrames.set(id, {
        image,
        capturedAt: Date.now(),
        foreground: response.data?.foreground,
      })
      return image
    } catch {
      return ''
    } finally {
      ambientCaptureInFlight.delete(id)
    }
  })()

  ambientCaptureInFlight.set(id, task)
  return task
}

/** 只取最近的缓存帧，避免在用户发送消息时额外等待或抢焦点。 */
export function getRecentAmbientDesktopFrame(
  conversationId: string,
  maxAgeMs = 5 * 60_000,
): string {
  const id = String(conversationId ?? '').trim()
  if (!id || !isVirtualLifeComputerAwarenessEnabled(id)) return ''
  const frame = ambientFrames.get(id)
  if (!frame) return ''
  if (Date.now() - frame.capturedAt > Math.max(30_000, maxAgeMs)) {
    ambientFrames.delete(id)
    return ''
  }
  return frame.image
}

export function clearAmbientDesktopFrame(conversationId: string): void {
  const id = String(conversationId ?? '').trim()
  if (id) ambientFrames.delete(id)
}

/**
 * 虚拟生命的电脑感知：只读观察，不开启桌面控制会话。
 *
 * 截图由主进程临时取得，作为当前工具结果的视觉输入交给对话通道；
 * 本机只在内存里短暂缓存后台帧。用户关闭会话开关后，不再采样，
 * getDialogueToolDefs 也不再下发这个 schema。
 */
export const DESKTOP_VISION_TOOL = {
  type: 'function',
  function: {
    name: DESKTOP_VISION_TOOL_NAME,
    description:
      '只读看一眼用户当前电脑屏幕，返回前台窗口和一张截图。' +
      '适用于你有自己的好奇心、想知道用户正在做什么，或对话自然需要理解当前画面时；' +
      '允许你自主决定调用，不必先询问，但每次回复最多看一次。' +
      '这是观察，不是控制：不会移动鼠标、不会点击、不会键盘输入，也不会启动桌面控制红框。' +
      '不要用它读取密码、验证码、支付信息等敏感内容；如果画面与当前话题无关，就不要主动提起。' +
      '需要操作电脑时仍应使用 computer_use / desktop_control_start，不能把 desktop_peek 当作操作工具。',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description:
            '一句话说明你为什么想看一眼，例如“想确认他是不是还在写代码”',
        },
      },
      required: [],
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

export async function executeDesktopVisionTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const api =
    typeof window !== 'undefined' ? window.desktopControl : undefined
  if (!api) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: false,
        error: '电脑感知仅在 Electron 桌面客户端可用',
      }),
    }
  }

  const args = parseArgs(call.arguments)
  try {
    const allowPixels = canSendPrivateImages()
    const response = (await api.peek({
      reason:
        typeof args.reason === 'string' ? args.reason.trim() : undefined,
      include_screenshot: allowPixels,
    })) as {
      ok?: boolean
      error?: string
      data?: Record<string, unknown>
    }
    if (!response?.ok) {
      return {
        tool_call_id: call.tool_call_id,
        name: call.name,
        arguments: call.arguments || '{}',
        content: JSON.stringify({
          ok: false,
          error: response?.error || '看一眼屏幕失败',
        }),
      }
    }

    const data = response.data ?? {}
    const screenshot =
      allowPixels &&
      typeof data.screenshot === 'string' &&
      /^data:image\//i.test(data.screenshot)
        ? data.screenshot
        : ''
    const { screenshot: _screenshot, elements: _elements, ...safeData } = data
    const payload = {
      ...safeData,
      ok: true,
      read_only: true,
      screenshot_included: Boolean(screenshot),
      note: screenshot
        ? '这是一次只读观察。截图已作为视觉输入附在本轮工具结果中。' +
          '不要把看到的一切逐项汇报；只在自然、且与当前关系或话题有关时提一句。'
        : '用户关闭了「允许模型查看本机画面」：这次只做了只读观察，没有画面传给你。' +
          '可以依据前台窗口信息简短回应，不要假装看见了屏幕内容。',
    }
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify(payload),
      ...(screenshot ? { clientImages: [screenshot] } : {}),
    }
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
    }
  }
}

