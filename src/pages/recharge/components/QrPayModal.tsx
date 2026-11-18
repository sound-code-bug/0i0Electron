import { X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'

/**
 * 扫码支付弹窗。
 *
 * 之前主视觉是「到账积分」（26px 数字 + "积分"），用户付款前最想确认的
 * 「要付多少钱」反而只在结算栏里，弹窗一挡就看不见了。现在顶部直接给金额，
 * 积分退到第二行作为附属信息，商品名与订单号补全，付款前后对得上账。
 */
export default function QrPayModal({
  amount,
  points,
  note,
  qrCode,
  hint,
  outTradeNo,
  countdown,
  expired,
  onClose,
  onRegenerate,
}: {
  amount: number
  points: number
  note?: string
  qrCode: string
  hint?: string
  outTradeNo: string
  /** 已格式化的剩余时间，如 09:58 */
  countdown: string
  expired: boolean
  onClose: () => void
  onRegenerate: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="扫码支付"
        className="relative w-full max-w-[344px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl"
      >
        {/* 头部：操作标题 + 关闭 */}
        <div className="flex items-center justify-between border-b border-(--color-border) px-5 py-3">
          <span className="text-[12px] font-medium text-(--color-text-primary)">扫码支付</span>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="-mr-1.5 grid size-7 cursor-pointer place-items-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <div className="flex flex-col items-center px-5 pb-5 pt-4">
          {/* 金额：付款前最重要的信息，放最大 */}
          <div className="flex items-baseline gap-1">
            <span className="text-[17px] font-medium text-(--color-text-secondary)">¥</span>
            <span className="text-[30px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
              {amount.toLocaleString()}
            </span>
          </div>

          {/* 附属信息：买了什么、到账多少 */}
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] text-(--color-text-secondary)">
            {note && <span>{note}</span>}
            {note && points > 0 && <span className="text-(--color-text-muted)">·</span>}
            {points > 0 && <span>到账 {points.toLocaleString()} 积分</span>}
          </div>

          {/* 二维码 */}
          <div className="relative mt-4 rounded-xl bg-white p-2.5">
            <QRCodeSVG value={qrCode} size={188} level="L" marginSize={1} />
            {expired && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 rounded-xl bg-white/94 backdrop-blur-[2px]">
                <span className="text-[11.5px] text-neutral-500">二维码已过期</span>
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="cursor-pointer rounded-lg bg-(--color-accent) px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-(--color-accent-hover)"
                >
                  重新生成
                </button>
              </div>
            )}
          </div>

          <div className="mt-3 text-center text-[11px] leading-4 text-(--color-text-secondary)">
            {hint || '请使用支付宝扫一扫付款'}
          </div>

          {!expired && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px]">
              <span className="size-1.5 animate-pulse rounded-full bg-(--color-accent)" />
              <span className="text-(--color-text-secondary)">等待支付</span>
              <span className="tabular-nums text-(--color-text-secondary)">
                · 剩余 {countdown}
              </span>
            </div>
          )}

          {/* 脚注：到账承诺 + 订单定位 */}
          <div className="mt-4 w-full border-t border-(--color-border) pt-3 text-center text-[10.5px] leading-relaxed text-(--color-text-secondary)">
            付款后自动到账，无需关闭页面
            <span className="mx-1.5 text-(--color-text-muted)">·</span>
            订单尾号 {outTradeNo.slice(-6)}
          </div>
        </div>
      </div>
    </div>
  )
}
