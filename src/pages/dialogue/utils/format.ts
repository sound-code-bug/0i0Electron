/**
 * 对话页通用格式化工具。
 */

/**
 * 时间格式化：按与当前时间差显示「HH:mm / 昨天 HH:mm / 周X HH:mm / M/D HH:mm」。
 * 兼容后端返回的「YYYY-MM-DD HH:mm:ss」格式。
 */
export function formatTime(raw: string): string {
  if (!raw) return ''
  try {
    const d = new Date(raw.replace(' ', 'T') + (raw.includes('+') || raw.includes('Z') ? '' : '+08:00'))
    // 非法日期（Invalid Date）直接返回原值，避免输出 NaN
    if (Number.isNaN(d.getTime())) return raw
    const now = new Date()
    // 按自然日计算：昨天 23:50 到今天 00:10 只差 20 分钟，用毫秒差除以一天
    // 会被判成「今天」，列表里昨天的时间就会伪装成今天，和排序读起来冲突。
    const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
    const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    // 负数表示未来时间（时钟偏差），同样按「今天」展示
    if (diffDays <= 0) return time
    if (diffDays === 1) return `昨天 ${time}`
    if (diffDays < 7) return `${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]} ${time}`
    return `${d.getMonth() + 1}/${d.getDate()} ${time}`
  } catch {
    return raw
  }
}

/** 当前时刻的 HH:mm 字符串（用于本地即时消息时间戳） */
export function nowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

/** 消息气泡下方显示的精确定时（HH:mm:ss，24 小时制） */
export function formatTimeSeconds(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return ''
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 解析时间（毫秒时间戳 / ISO 字符串 / 后端 YYYY-MM-DD HH:mm:ss）→ 毫秒数；无法解析返回 undefined。
 */
export function parseTime(raw: string | number | null | undefined): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined
  try {
    const d = new Date(raw.replace(' ', 'T') + (raw.includes('+') || raw.includes('Z') ? '' : '+08:00'))
    return Number.isNaN(d.getTime()) ? undefined : d.getTime()
  } catch {
    return undefined
  }
}

/**
 * 微信风格时间分隔条格式：
 * 今天 → HH:mm；昨天 → 昨天 HH:mm；前天 → 前天 HH:mm；
 * 同年更早 → M月d日 HH:mm；跨年 → yyyy年M月d日 HH:mm。
 */
export function formatTimeSeparator(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
  if (dayDiff === 0) return time
  if (dayDiff === 1) return `昨天 ${time}`
  if (dayDiff === 2) return `前天 ${time}`
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}

/** 微信式消息时间条：首条显示，之后仅在消息间隔超过 5 分钟时显示。 */
export const MESSAGE_TIME_SEPARATOR_GAP_MS = 5 * 60 * 1000

export function shouldShowMessageTimeSeparator(
  previousTimestamp?: number,
  currentTimestamp?: number,
): boolean {
  if (
    !currentTimestamp ||
    !Number.isFinite(currentTimestamp) ||
    currentTimestamp <= 0
  ) {
    return false
  }
  if (
    !previousTimestamp ||
    !Number.isFinite(previousTimestamp) ||
    previousTimestamp <= 0
  ) {
    return true
  }
  return currentTimestamp - previousTimestamp >= MESSAGE_TIME_SEPARATOR_GAP_MS
}
