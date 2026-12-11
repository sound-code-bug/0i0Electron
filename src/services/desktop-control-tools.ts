import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  clearDesktopSessionWatchdog,
  touchDesktopSession,
} from '@/services/desktop-session-keepalive'
import {
  canSendPrivateImages,
  redactInlineImageData,
  redactInlineImagesInPayload,
} from '@/services/private-image-policy'
import type {
  DesktopControlActOptions,
  DesktopControlObserveOptions,
  DesktopControlStartOptions,
  DesktopControlWaitOptions,
} from '@/types/desktop-control'

/**
 * 桌面控制（Computer Use）工具集。
 *
 * 模型先调用 desktop_control_start 让用户授权；主进程会显示原生确认框和
 * 「0i0 正在操作电脑」overlay。之后模型通过 observe → act → observe 闭环
 * 操作原生应用。所有动作一次只做一步，element_id 优先，坐标兜底。
 */
export const DESKTOP_CONTROL_TOOL_NAMES = new Set([
  'desktop_control_start',
  'desktop_control_stop',
  'desktop_observe',
  'desktop_screenshot',
  'desktop_act',
  'desktop_wait',
  'desktop_windows',
  'desktop_focus',
])

export const DESKTOP_CONTROL_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'desktop_control_start',
      description:
        '开始一次桌面控制会话。开始后屏幕顶部会显示「0i0 正在操作电脑」，' +
        '按 Ctrl+Alt+Shift+Esc 可立即停止。调用前先用一句话告诉用户要操作哪个应用；' +
        '用户要求操作原生应用、点击桌面、移动鼠标或输入文字时使用；' +
        '用户已确认任务后，不能只说明计划或回复“准备好了”，必须继续 observe/act 直到真正完成；' +
        '任务推进期间不要提前 stop。' +
        '网页任务请优先使用 browser_* 工具。' +
        '边界：这个工具只用于操作用户的真实屏幕和原生应用窗口。' +
        '应用内部的数据（素材库/衣柜、会话记录、记忆、设置、积分等）都不在屏幕里，' +
        '不要用桌面控制去“翻素材库”“找聊天记录”或查看应用数据；那些必须用对应的应用内工具查询。',
      parameters: {
        type: 'object',
        properties: {
          duration_minutes: {
            type: 'integer',
            minimum: 1,
            maximum: 60,
            description: '本次授权时长（分钟），默认 5',
          },
          note: {
            type: 'string',
            description: '可选：本次要操作的应用或任务，显示在状态条上',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_control_stop',
      description:
        '结束桌面控制会话，隐藏「0i0 正在操作电脑」提示并停止 helper。' +
        '只有任务已经实际完成、明确失败，或用户要求停止时才调用；' +
        '不能因为已经制定计划、已经打开应用或还需要下一步操作就提前调用。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_windows',
      description:
        '列出当前可见的顶层窗口（app 进程名、title 窗口标题、hwnd、pid、bounds）。' +
        'title 通常是用户口中的应用名或文档名，用户说的中文名（如“微信”“记事本”）' +
        '优先拿它去匹配，匹配不到再按 app 进程名判断。' +
        '找到目标窗口后立刻用 desktop_focus(hwnd) 切过去并 observe，再 act；不要反复列窗口。' +
        '若窗口不存在，直接用 desktop_act(action=launch, app=应用名或路径) 打开，' +
        '文件用 desktop_open_path；连续两次列窗口都找不到就停下，把找到的窗口名如实告诉用户并请他确认。',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_focus',
      description:
        '把指定的已打开窗口切到前台，并返回新的 observation。' +
        '微信、浏览器等不在前台的应用，必须先 focus 再 observe/act；' +
        '不要用键盘盲打切换应用。' +
        '调用时建议填 intent，用一句中文说明这一步要做什么，用户会在顶部状态条看到。',
      parameters: {
        type: 'object',
        properties: {
          intent: {
            type: 'string',
            description:
              '这一步要做什么的一句话中文说明，会实时显示在桌面顶部状态条，例如“切到微信窗口”',
          },
          app: {
            type: 'string',
            description:
              '应用名，例如“微信” / Weixin.exe / WeChat.exe / notepad.exe；WeChat.exe 会匹配本机 Weixin.exe',
          },
          title_contains: {
            type: 'string',
            description: '窗口标题包含的文字，例如“文件传输助手”',
          },
          hwnd: {
            type: 'string',
            description: '可选：desktop_windows 返回的窗口句柄，例如 0x12345',
          },
          include_screenshot: {
            type: 'boolean',
            description: '切换后是否返回截图，默认 true',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_observe',
      description:
        '观察当前桌面：返回屏幕尺寸、前台窗口、UIA 可交互元素和可选截图。' +
        '做任何桌面操作前必须先调用本工具；每次 act 后默认会自动返回新的 observation。' +
        'element_id 只在本次 observation 内有效。' +
        '观察只是准备动作：拿到结果后应当紧接着用 desktop_act 执行一步（launch 打开任意应用或路径 / focus 切窗口 / click 点元素）。' +
        '桌面上的任何窗口、文件、按钮都可以操作；目标不在前台就先 desktop_focus，不存在就 action=launch 按名称或路径打开。' +
        '如果连续两次观察仍找不到可操作目标，不要继续观察——要么按名称/路径直接打开，' +
        '要么把「找不到哪个窗口或文件」如实告诉用户并请他确认。反复观察不动作会耗尽本轮工具预算。',
      parameters: {
        type: 'object',
        properties: {
          include_screenshot: {
            type: 'boolean',
            description: '是否包含屏幕截图，默认 true',
          },
          max_elements: {
            type: 'integer',
            minimum: 1,
            maximum: 200,
            description: '最多返回多少个 UIA 元素，默认 120',
          },
          max_depth: {
            type: 'integer',
            minimum: 1,
            maximum: 10,
            description: 'UIA 树最大深度，默认 6',
          },
          raw_walker: {
            type: 'boolean',
            description:
              '强制使用 RawViewWalker；微信等自绘应用可尝试，但通常仍只暴露窗口框架',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_screenshot',
      description:
        '只截一张图，不需要元素树。用于「看一下屏幕上现在什么样」「确认刚才那步生效了吗」这类场景。' +
        '指定 window_hwnd 时会先切到该窗口再截；不指定则截当前全屏。' +
        '需要可点击的 element_id 时改用 desktop_observe，它才会返回元素。',
      parameters: {
        type: 'object',
        properties: {
          window_hwnd: {
            type: 'string',
            description:
              '要截图的窗口句柄，从 desktop_windows 或 desktop_observe 拿；不传则截整个屏幕',
          },
          max_elements: {
            type: 'integer',
            minimum: 1,
            maximum: 200,
            description: '顺带返回的 UIA 元素上限，默认 120',
          },
          max_depth: {
            type: 'integer',
            minimum: 1,
            maximum: 10,
            description: 'UIA 树最大深度，默认 6',
          },
          raw_walker: {
            type: 'boolean',
            description: '强制使用 RawViewWalker；微信等自绘应用可尝试',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_act',
      description:
        '对最近一次 desktop_observe 的结果执行一个动作。一次只做一个动作；动作后默认只返回新的元素树（不含截图），够你按 element_id 继续下一步。' +
        '要快：熟悉界面直接按 element_id 连着做，不必每步都截图确认；只在需要看画面、元素树找不到目标、或核对视觉效果时，传 include_screenshot=true 或单独调用 desktop_observe(include_screenshot=true)。' +
        '每次调用都必须填 intent：用一句中文说明这一步要做什么（例如“点击开始菜单”），用户会在桌面顶部状态条实时看到。' +
        '优先传 element_id；没有可交互元素时才用 x/y 坐标。' +
        '打开或启动应用时使用 action=launch，app 传应用显示名、可执行文件名或路径；' +
        '已运行的微信、夸克等应用会优先聚焦现有窗口，成功结果会返回目标窗口 observation。' +
        '切换已打开窗口到前台时使用 action=focus（activate / bring_to_front 会作为兼容别名处理），并传 hwnd 或 app。' +
        '需要等界面加载完成时用 desktop_wait，别靠加大 wait_ms 反复试。' +
        '不要猜坐标；不要输入密码、验证码或支付信息，除非用户明确要求并确认。' +
        '没有收到成功的工具结果时，禁止声称已经打开、点击或输入。',
      parameters: {
        type: 'object',
        properties: {
          observation_id: {
            type: 'string',
            description: '最近一次 desktop_observe 返回的 observation_id',
          },
          intent: {
            type: 'string',
            description:
              '这一步要做什么的一句话中文说明，会实时显示在桌面顶部状态条，例如“点击左下角开始按钮”',
          },
          action: {
            type: 'string',
            enum: [
              'click',
              'double_click',
              'right_click',
              'type',
              'key',
              'set_value',
              'scroll',
              'drag',
              'focus',
              'activate',
              'bring_to_front',
              'launch',
              'open_path',
            ],
            description: '要执行的动作',
          },
          element_id: {
            type: 'string',
            description: '要操作的元素 ID，例如 el_3；优先于坐标',
          },
          x: {
            type: 'integer',
            description: '点击/拖拽起点的屏幕 X 坐标（物理像素）',
          },
          y: {
            type: 'integer',
            description: '点击/拖拽起点的屏幕 Y 坐标（物理像素）',
          },
          to_x: {
            type: 'integer',
            description: '拖拽终点的 X 坐标',
          },
          to_y: {
            type: 'integer',
            description: '拖拽终点的 Y 坐标',
          },
          end_x: {
            type: 'integer',
            description: '拖拽终点的 X 坐标（to_x 的别名）',
          },
          end_y: {
            type: 'integer',
            description: '拖拽终点的 Y 坐标（to_y 的别名）',
          },
          text: {
            type: 'string',
            description: 'type/set_value 要输入的文字',
          },
          keys: {
            type: 'array',
            items: { type: 'string' },
            description: 'key 动作的按键，例如 ["ctrl","s"] 或 ["enter"]',
          },
          direction: {
            type: 'string',
            enum: ['up', 'down', 'left', 'right'],
            description: 'scroll 方向',
          },
          amount: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'scroll 次数，默认 3',
          },
          app: {
            type: 'string',
            description:
              'launch 动作要打开的应用显示名、可执行文件名、快捷方式或路径，例如“微信”“夸克浏览器”',
          },
          path: {
            type: 'string',
            description:
              'open_path 动作要打开的文件绝对路径；也可以直接用 desktop_open_path',
          },
          wait_ms: {
            type: 'integer',
            minimum: 0,
            maximum: 5000,
            description: '动作后等待毫秒数，默认 40；一般不用改，等界面加载用 desktop_wait',
          },
          observe_after: {
            type: 'boolean',
            description: '动作后是否返回新 observation（元素树），默认 true；默认不含截图',
          },
          include_screenshot: {
            type: 'boolean',
            description: '动作后是否附带截图；默认 false。需要看画面或元素树定位不到时才设 true',
          },
          raw_walker: {
            type: 'boolean',
            description: '自动 observation 是否强制 RawViewWalker',
          },
        },
        required: ['observation_id', 'action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'desktop_wait',
      description:
        '等待桌面状态变化：delay 等待固定秒数，window 等待标题包含指定文字的窗口出现，idle 等待短暂空闲。' +
        '等待结束后会返回新的 observation。',
      parameters: {
        type: 'object',
        properties: {
          condition: {
            type: 'string',
            enum: ['delay', 'window', 'idle'],
            description: '等待条件，默认 delay',
          },
          title_contains: {
            type: 'string',
            description: 'condition=window 时，窗口标题需要包含的文字',
          },
          timeout_seconds: {
            type: 'integer',
            minimum: 1,
            maximum: 120,
            description: '超时秒数，默认 2',
          },
        },
        required: [],
      },
    },
  },
] as const

/** 仅在 Electron 桌面端且 preload 暴露了 desktopControl 时下发。 */
export function getDesktopControlToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.desktopControl) return []
  return DESKTOP_CONTROL_TOOLS as unknown as unknown[]
}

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

function toResult(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: unknown,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content:
      typeof payload === 'string'
        ? redactInlineImageData(payload)
        : JSON.stringify(redactInlineImagesInPayload(payload)),
  }
}

/**
 * helper 只接受最近一次 observe 返回的真实 observation_id。部分模型会
 * 把它简写成 obs_1 / obs_2，导致每次动作都报 STALE_OBSERVATION。
 * 渲染层记住真实 ID，并在模型传入占位符时自动纠正。
 */
let latestObservationId = ''

/**
 * 通用防卡死：连续「只看不动」（observe / screenshot / windows / wait）而不调用
 * act / focus / launch 时，工具结果里会注入越来越强的提示，逼模型下一步必须动手
 * 或停下来问用户。不针对任何具体应用，覆盖所有「反复观察耗尽工具预算」的场景。
 */
let passiveProbeStreak = 0
const PASSIVE_PROBE_LIMIT = 3

function markToolActivity(name: string): void {
  const passive =
    name === 'desktop_observe' ||
    name === 'desktop_screenshot' ||
    name === 'desktop_windows' ||
    name === 'desktop_wait'
  passiveProbeStreak = passive ? passiveProbeStreak + 1 : 0
}

function passiveProbeWarning(): string | null {
  if (passiveProbeStreak < PASSIVE_PROBE_LIMIT) return null
  return (
    `\n\n[操作提示] 你已经连续 ${passiveProbeStreak} 次观察/列窗口但没有执行任何操作。` +
    '请立刻停止观察，下一步必须三选一：' +
    '(1) 用 desktop_act 做一步实际操作（launch 按名称或路径打开任意应用/文件、focus 切窗口、click 点元素）；' +
    '(2) 若确实找不到目标，把已看到的窗口标题如实告诉用户并请他确认；' +
    '(3) 任务已完成则用一句话回复用户。' +
    '继续观察会耗尽本轮工具预算并导致任务失败。'
  )
}

function rememberObservationId(payload: unknown): void {
  if (!payload || typeof payload !== 'object') return
  const row = payload as {
    data?: {
      observation_id?: unknown
      observation?: { observation_id?: unknown }
    }
  }
  const id = String(
    row.data?.observation_id ??
      row.data?.observation?.observation_id ??
      '',
  ).trim()
  if (id) latestObservationId = id
}

function isPlaceholderObservationId(value: string): boolean {
  // helper 生成的是 32 位十六进制 ID；模型常见的 obs_1 / obs_latest /
  // 空字符串都视为占位符，统一替换成最近一次真实观察。
  return !value || !/^[a-f0-9]{32}$/i.test(value)
}

/**
 * 其它工具（例如 computer_use 开启会话时）也会产生 observation，
 * 这里让它们把真实 ID 交回来，避免下一次 desktop_act 撞 STALE_OBSERVATION。
 */
export function recordDesktopObservation(payload: unknown): void {
  rememberObservationId(payload)
}

function collectDesktopScreenshots(value: unknown, out: string[] = []): string[] {
  if (out.length >= 4 || !value || typeof value !== 'object') return out
  if (Array.isArray(value)) {
    for (const item of value) collectDesktopScreenshots(item, out)
    return out
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (
      (key === 'screenshot' || key === 'image') &&
      typeof item === 'string' &&
      /^data:image\//i.test(item)
    ) {
      if (!out.includes(item)) out.push(item)
      continue
    }
    if (item && typeof item === 'object') {
      collectDesktopScreenshots(item, out)
      if (out.length >= 4) break
    }
  }
  return out
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function executeDesktopControlTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const api = typeof window !== 'undefined' ? window.desktopControl : undefined
  if (!api) {
    return toResult(call, {
      ok: false,
      error: '桌面控制仅在 Electron 桌面客户端可用',
    })
  }

  const args = parseArgs(call.arguments)
  /*
   * 本机模式下不采集画面：既不进入模型请求，也不会在内存里多留一份
   * 桌面像素。模型仍然拿得到 observation 的 UI 元素树，足以定位控件。
   * 用户在设置里显式允许后，才按调用参数正常截图。
   */
  if (!canSendPrivateImages()) {
    args.include_screenshot = false
  }
  let result: unknown
  markToolActivity(call.name)

  try {
    switch (call.name) {
      case 'desktop_control_start':
        latestObservationId = ''
        passiveProbeStreak = 0
        result = await api.start({
          duration_minutes: Number(args.duration_minutes) || undefined,
          note: typeof args.note === 'string' ? args.note : undefined,
        } as DesktopControlStartOptions)
        break
      case 'desktop_control_stop':
        result = await api.stop()
        latestObservationId = ''
        break
      case 'desktop_observe':
        result = await api.observe(args as DesktopControlObserveOptions)
        rememberObservationId(result)
        break
      case 'desktop_screenshot': {
        const hwnd = String(args.window_hwnd ?? args.hwnd ?? '').trim()
        result = hwnd
          ? await api.focus({
              hwnd,
              include_screenshot: true,
            })
          : await api.observe({
              include_screenshot: true,
              max_elements:
                typeof args.max_elements === 'number'
                  ? args.max_elements
                  : 120,
              max_depth:
                typeof args.max_depth === 'number' ? args.max_depth : 6,
              raw_walker: args.raw_walker === true,
            })
        rememberObservationId(result)
        break
      }
      case 'desktop_act':
        {
          const requestedAction = String(args.action ?? '')
            .trim()
            .toLowerCase()
          if (
            typeof args.element_id !== 'string' &&
            (typeof args.target === 'string' ||
              typeof args.target === 'number')
          ) {
            args.element_id = String(args.target)
          }
          const windowFocusAction =
            requestedAction === 'focus' ||
            requestedAction === 'activate' ||
            requestedAction === 'bring_to_front' ||
            requestedAction === 'foreground'
          const hasWindowTarget =
            typeof args.hwnd === 'string' ||
            typeof args.app === 'string' ||
            typeof args.title_contains === 'string'
          if (
            windowFocusAction &&
            hasWindowTarget &&
            typeof args.element_id !== 'string'
          ) {
            result = await api.focus({
              intent:
                typeof args.intent === 'string' ? args.intent : undefined,
              app: typeof args.app === 'string' ? args.app : undefined,
              title_contains:
                typeof args.title_contains === 'string'
                  ? args.title_contains
                  : undefined,
              hwnd: typeof args.hwnd === 'string' ? args.hwnd : undefined,
              // 动作后默认不截图：元素树够模型继续定位，截图留到确实要看画面时。
              include_screenshot:
                typeof args.include_screenshot === 'boolean'
                  ? args.include_screenshot
                  : false,
            })
            rememberObservationId(result)
            break
          }
          if (
            requestedAction === 'activate' ||
            requestedAction === 'bring_to_front' ||
            requestedAction === 'foreground'
          ) {
            args.action = 'focus'
          }
        }
        // 兼容模型把“打开文件”误写成 desktop_act(action=open_path)。
        // 打开文件本来就有独立且更安全的 desktop_open_path。
        if (args.action === 'open_path' && typeof args.path === 'string') {
          const desktopApi =
            typeof window !== 'undefined' ? window.desktopTools : undefined
          const opened = desktopApi
            ? await desktopApi.tool('desktop_open_path', {
                path: args.path,
              })
            : { ok: false, error: '打开本地文件仅在 Electron 桌面客户端可用' }
          const openedOk =
            !opened ||
            typeof opened !== 'object' ||
            (opened as { ok?: unknown }).ok !== false
          if (openedOk) {
            const targetTitle = String(args.path)
              .split(/[\\/]/)
              .filter(Boolean)
              .pop() ?? ''
            let observed: unknown
            // ShellExecute 返回时目标窗口往往还没出现。最多等待约 6 秒，
            // 找到文件窗口后主动 focus 并返回该窗口的新观察；否则后续
            // act 很容易撞上 FOREGROUND_CHANGED。
            for (let attempt = 0; attempt < 15; attempt += 1) {
              await sleep(400)
              const listed = await api.windows()
              const visibleWindows =
                listed &&
                typeof listed === 'object' &&
                Array.isArray(
                  (listed as { data?: { windows?: unknown } }).data?.windows,
                )
                  ? (
                      listed as {
                        data: { windows: Array<{ title?: unknown }> }
                      }
                    ).data.windows
                  : []
              if (
                targetTitle &&
                visibleWindows.some((window) =>
                  String(window.title ?? '').includes(targetTitle),
                )
              ) {
                observed = await api.focus({
                  title_contains: targetTitle,
                  include_screenshot: true,
                })
                break
              }
            }
            if (!observed) {
              observed = await api.observe({
                include_screenshot: true,
                max_elements: 120,
              })
            }
            rememberObservationId(observed)
            const openedRow =
              opened && typeof opened === 'object'
                ? (opened as unknown as Record<string, unknown>)
                : { ok: true, data: opened }
            result = {
              ...openedRow,
              data: {
                ...(openedRow.data && typeof openedRow.data === 'object'
                  ? (openedRow.data as Record<string, unknown>)
                  : {}),
                observation:
                  observed && typeof observed === 'object'
                    ? (observed as { data?: unknown }).data
                    : undefined,
              },
            }
          } else {
            result = opened
          }
          break
        }
        if (args.action !== 'launch') {
          const requestedObservationId =
            typeof args.observation_id === 'string'
              ? args.observation_id.trim()
              : ''
          if (isPlaceholderObservationId(requestedObservationId)) {
            if (latestObservationId) {
              args.observation_id = latestObservationId
            } else {
              result = {
                ok: false,
                error:
                  '没有可用的 observation_id，请先调用 desktop_observe',
              }
              break
            }
          } else {
            args.observation_id = requestedObservationId
          }
        } else {
          // launch 不依赖现有 observation，启动成功后会返回新的观察结果。
          delete args.observation_id
        }
        result = await api.act(args as unknown as DesktopControlActOptions)
        rememberObservationId(result)
        break
      case 'desktop_wait':
        result = await api.wait(args as DesktopControlWaitOptions)
        rememberObservationId(result)
        break
      case 'desktop_windows':
        result = await api.windows()
        break
      case 'desktop_focus':
        result = await api.focus({
          app: typeof args.app === 'string' ? args.app : undefined,
          title_contains:
            typeof args.title_contains === 'string'
              ? args.title_contains
              : undefined,
          hwnd: typeof args.hwnd === 'string' ? args.hwnd : undefined,
          include_screenshot:
            typeof args.include_screenshot === 'boolean'
              ? args.include_screenshot
              : undefined,
        })
        rememberObservationId(result)
        break
      default:
        result = { ok: false, error: `不支持的桌面控制工具：${call.name}` }
        break
    }
  } catch (error) {
    result = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  const toolResult = toResult(call, result)
  // 反复只观察不动作时，把强制提示塞进工具结果，让模型在下一轮必须动手。
  const warning = passiveProbeWarning()
  if (warning && typeof toolResult.content === 'string') {
    toolResult.content += warning
  }
  // 成功用到桌面能力就续期；显式 stop 成功则彻底关掉看门狗。
  // 失败（例如 STALE_OBSERVATION）不算活动，避免会话被错误续命。
  const failed =
    !!result &&
    typeof result === 'object' &&
    (result as { ok?: unknown }).ok === false
  if (!failed) {
    if (call.name === 'desktop_control_stop') {
      clearDesktopSessionWatchdog()
    } else {
      touchDesktopSession()
    }
  }
  const screenshots = collectDesktopScreenshots(result)
  return screenshots.length ? { ...toolResult, clientImages: screenshots } : toolResult
}
