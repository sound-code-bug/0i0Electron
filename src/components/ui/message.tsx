/**
 * 全局 Message 提示组件。
 *
 * 设计参考 Element UI Message：
 * - 支持 success / error / warning / info 四种类型
 * - 支持自定义 duration（0 表示不自动关闭）、position（top / center / bottom）
 * - 通过 message() 函数全局调用，无需 React 上下文
 */
import { createRoot } from 'react-dom/client'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { setErrorNotifier } from '@/utils/request'

type MessageType = 'success' | 'error' | 'warning' | 'info'
type MessagePosition = 'top' | 'center' | 'bottom'

interface MessageOptions {
  type?: MessageType
  /** 显示时长（ms），默认 3000，设为 0 不自动关闭 */
  duration?: number
  /** 弹出位置，默认 top */
  position?: MessagePosition
  /** 是否可手动关闭，默认 true */
  closable?: boolean
}

interface MessageInstance {
  id: string
  text: string
  options: Required<Omit<MessageOptions, 'position'>> & { position: MessagePosition }
}

/**
 * 每种提示的配色。
 *
 * 以前是 8% 透明度的同色底，在浅色主题下几乎看不出颜色，也分不清成功和失败。
 * 现在改成：不透明卡片 + 左侧 3px 色条 + 同色图标块，颜色明确且不刺眼。
 */
const TONES: Record<
  MessageType,
  { icon: React.ReactNode; bar: string; badge: string; ring: string }
> = {
  success: {
    icon: <CheckCircle2 className="size-3.5" strokeWidth={2.2} />,
    bar: 'bg-emerald-500',
    badge: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    ring: 'border-emerald-500/25',
  },
  error: {
    icon: <XCircle className="size-3.5" strokeWidth={2.2} />,
    bar: 'bg-red-500',
    badge: 'bg-red-500/12 text-red-600 dark:text-red-400',
    ring: 'border-red-500/25',
  },
  warning: {
    icon: <AlertTriangle className="size-3.5" strokeWidth={2.2} />,
    bar: 'bg-amber-500',
    badge: 'bg-amber-500/14 text-amber-600 dark:text-amber-400',
    ring: 'border-amber-500/25',
  },
  info: {
    icon: <Info className="size-3.5" strokeWidth={2.2} />,
    bar: 'bg-(--color-accent)',
    badge: 'bg-(--color-accent)/12 text-(--color-accent)',
    ring: 'border-(--color-accent)/25',
  },
}

const POSITION_CLASS: Record<MessagePosition, string> = {
  // 顶部提示要落在对话内容上，不能压住页头。垂直位置要算两层：
  //   自定义标题栏 h-9（36px）+ 对话页页头 h-14（56px）= 92px，
  //   所以 6.5rem（104px）正好在页头下沿再留 12px。
  // 只写 72px 时仍会压在页头（头像、名字那一行）上。
  top: 'top-[6.5rem]',
  center: 'top-1/2 -translate-y-1/2',
  bottom: 'bottom-6',
}

/** 消息列表状态 */
let instances: MessageInstance[] = []
let root: ReturnType<typeof createRoot> | null = null
let container: HTMLDivElement | null = null
let position: MessagePosition = 'top'

function ensureContainer(pos: MessagePosition) {
  if (!container) {
    container = document.createElement('div')
    container.id = 'global-message'
    document.body.appendChild(container)
    root = createRoot(container)
  }
  // 位置在每次 render 时通过 POSITION_CLASS 应用到容器上，
  // 因此切换位置无需重建容器，只需更新当前位置。
  position = pos
}

function render() {
  if (!root || !container) return
  root.render(
    <div
      // w-max 不能省：fixed + left-1/2 + 无 width 时，宽度是 shrink-to-fit，
      // 可用的只有「视口右半边」，短提示也会被压成两行（“她睡着了，醒来后 /
      // 会回复你”就是这么来的）。给一个 max-w 兜住超长文案即可。
      className={`pointer-events-none fixed left-1/2 z-[9999] flex w-max max-w-[calc(100vw_-_2rem)] -translate-x-1/2 flex-col items-center gap-2 ${POSITION_CLASS[position]}`}
    >
      {instances.map((item) => (
        <div
          key={item.id}
          className={`pointer-events-auto flex animate-toast-in items-center gap-2.5 overflow-hidden rounded-xl border bg-(--color-bg-secondary) py-2 pl-0 pr-3 text-sm shadow-[0_16px_38px_-18px_rgba(0,0,0,0.45)] transition-all ${TONES[item.options.type].ring}`}
        >
          {/* 左侧色条：一眼分辨类型，比整块淡色底更克制 */}
          <span className={`h-9 w-[3px] shrink-0 ${TONES[item.options.type].bar}`} />
          <span
            className={`flex size-6 shrink-0 items-center justify-center rounded-full ${TONES[item.options.type].badge}`}
            aria-hidden="true"
          >
            {TONES[item.options.type].icon}
          </span>
          <span className="max-w-[min(480px,calc(100vw_-_7rem))] break-words text-(--color-text-primary)">
            {item.text}
          </span>
          {item.options.closable && (
            <button
              type="button"
              onClick={() => close(item.id)}
              className="ml-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}
    </div>,
  )
}

function close(id: string) {
  instances = instances.filter((i) => i.id !== id)
  if (instances.length === 0) {
    root?.unmount()
    container?.remove()
    container = null
    root = null
  } else {
    render()
  }
}

let idCounter = 0

/**
 * 全局消息提示。
 *
 * @example
 * message('操作成功')
 * message('操作失败', 'error')
 * message('请注意', { type: 'warning', duration: 5000 })
 */
export function message(
  text: string,
  typeOrOptions?: MessageType | MessageOptions,
): void {
  const options: Required<Omit<MessageOptions, 'position'>> & { position: MessagePosition } = {
    type: 'info',
    duration: 3000,
    position: 'top',
    closable: true,
  }

  if (typeof typeOrOptions === 'string') {
    options.type = typeOrOptions
  } else if (typeOrOptions) {
    Object.assign(options, typeOrOptions)
  }

  ensureContainer(options.position)

  const id = `msg-${++idCounter}-${Date.now()}`
  instances = [...instances, { id, text, options }]
  render()

  if (options.duration > 0) {
    setTimeout(() => close(id), options.duration)
  }
}

/** 便捷方法 */
message.success = (text: string, opts?: Omit<MessageOptions, 'type'>) =>
  message(text, { ...opts, type: 'success' })
message.error = (text: string, opts?: Omit<MessageOptions, 'type'>) =>
  message(text, { ...opts, type: 'error' })
message.warning = (text: string, opts?: Omit<MessageOptions, 'type'>) =>
  message(text, { ...opts, type: 'warning' })
message.info = (text: string, opts?: Omit<MessageOptions, 'type'>) =>
  message(text, { ...opts, type: 'info' })

/** 模块加载时自动注册为全局请求错误提示器 */
setErrorNotifier((msg: string) => {
  message.error(msg)
})
