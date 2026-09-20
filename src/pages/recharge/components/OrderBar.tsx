import { Coins } from 'lucide-react'
import type { OrderSummary, RechargeTab } from '../data'

/** 底部确认栏：订单摘要 + 充值按钮 + 协议说明 */
export default function OrderBar({
  tab,
  vipName,
  order,
  loading,
  disabled,
  onRecharge,
}: {
  tab: RechargeTab
  vipName?: string
  order: OrderSummary
  loading: boolean
  disabled: boolean
  onRecharge: () => void
}) {
  return (
    <div className="sticky bottom-0 z-10 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary)/90 p-4 backdrop-blur-md transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-1.5 text-sm text-(--color-text-secondary)">
          {tab === 'vip' && vipName && <span className="text-xs">{vipName}</span>}
          应付
          <span className="text-xl font-semibold text-(--color-text-primary)">
            ¥{order.amount > 0 ? order.amount : '--'}
          </span>
          <span className="text-xs">
            到账 <span className="font-semibold text-(--color-accent)">{order.points.toLocaleString()}</span> 积分
          </span>
          {order.note && <span className="text-[11px] text-(--color-text-secondary)">({order.note})</span>}
        </div>
        <button
          type="button"
          onClick={onRecharge}
          disabled={loading || disabled}
          className="flex cursor-pointer items-center gap-2 rounded-lg bg-(--color-accent) px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Coins className="size-4" />
          {loading
            ? '充值中…'
            : tab === 'vip'
              ? `开通${vipName ?? ''} ¥${order.amount}`
              : `立即充值 ¥${order.amount}`}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-(--color-text-secondary)">
        {tab === 'vip'
          ? '会员套餐购买即视为开通对应时长的 VIP 服务，自动续费可在个人中心随时关闭，虚拟积分不支持退款。'
          : '充值即代表同意《积分充值服务协议》，支付由第三方安全托管，虚拟积分不支持退款。'}
      </p>
    </div>
  )
}
