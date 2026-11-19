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

const ICONS: Record<MessageType, React.ReactNode> = {
  success: <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />,
  error: <XCircle className="size-4 shrink-0 text-red-400" />,
  warning: <AlertTriangle className="size-4 shrink-0 text-amber-400" />,
  info: <Info className="size-4 shrink-0 text-(--color-accent)" />,
}

const STYLES: Record<MessageType, string> = {
  success: 'border-emerald-500/20 bg-emerald-500/8',
  error: 'border-red-500/20 bg-red-500/8',
  warning: 'border-amber-500/20 bg-amber-500/8',
  info: 'border-(--color-accent)/20 bg-(--color-accent)/8',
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
          className={`pointer-events-auto flex animate-toast-in items-center gap-2 rounded-xl border px-3.5 py-2 text-sm shadow-lg backdrop-blur transition-all ${STYLES[item.options.type]}`}
        >
          {ICONS[item.options.type]}
          <span className="max-w-[min(480px,calc(100vw_-_7rem))] break-words text-(--color-text-primary)">
            {item.text}
          </span>
          {item.options.closable && (
            <button
              type="button"
              onClick={() => close(item.id)}
              className="ml-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-(--color-text-secondary) hover:text-(--color-text-primary)"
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
