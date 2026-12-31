import { ShieldCheck } from 'lucide-react'
import type { OrderSummary, PayMethodId, RechargeTab } from '../data'
import type { PaymentMethodOption } from './PayMethodPicker'
import PayMethodPicker from './PayMethodPicker'

/**
 * 吸底结算条。
 *
 * 参考主流客户端收银台的布局：一行内横向排齐「已选商品 → 支付方式 → 应付金额 → 主按钮」，
 * 随页面滚动常驻底部，不再用 300px 侧栏 + 100vh 空占位（那会让中段出现大片空白、
 * 支付按钮还容易被推出视口）。保障与协议收成底部一行小字。
 */
export default function CheckoutPanel({
  balance,
  balanceLoading = false,
  tab,
  vipName,
  order,
  methods,
  selectedMethod,
  onSelectMethod,
  loading,
  disabled,
  guest = false,
  onRecharge,
}: {
  balance: number
  balanceLoading?: boolean
  tab: RechargeTab
  vipName?: string
  order: OrderSummary
  methods: PaymentMethodOption[]
  selectedMethod: PayMethodId
  onSelectMethod: (id: PayMethodId) => void
  loading: boolean
  disabled: boolean
  /** 未登录：套餐可看，主按钮改为登录引导，点击由父组件跳登录页 */
  guest?: boolean
  onRecharge: () => void
}) {
  const hasAmount = order.amount > 0
  const bonus = order.bonus ?? 0
  const label = order.label ?? (tab === 'vip' && vipName ? vipName : '')

  return (
    <section className="rounded-2xl border border-(--color-border) bg-[color-mix(in_srgb,var(--color-bg-secondary)_94%,transparent)] px-4 py-3.5 shadow-[0_16px_44px_-20px_rgba(15,23,42,0.45)] backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {/* 已选商品：付款前逐项可核对 */}
        <div className="min-w-[190px] flex-1">
          <div className="truncate text-[13px] font-semibold text-(--color-text-primary)">
            {label || '未选择商品'}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-(--color-text-secondary)">
            {hasAmount ? (
              <>
                <span>
                  到账{' '}
                  <span className="font-medium tabular-nums text-(--color-text-primary)">
                    {order.points.toLocaleString()}
                  </span>{' '}
                  积分
                </span>
                {bonus > 0 && (
                  <span className="font-medium tabular-nums text-(--color-accent)">
                    含赠送 +{bonus.toLocaleString()}
                  </span>
                )}
                {!balanceLoading && (
                  <span>
                    充值后共{' '}
                    <span className="font-medium tabular-nums text-(--color-text-primary)">
                      {(balance + order.points).toLocaleString()}
                    </span>
                  </span>
                )}
              </>
            ) : (
              <span>请先在上方选择充值档位</span>
            )}
          </div>
        </div>

        {/* 支付方式：与订单、金额同排，按钮不再被压成 300px 栏内的小控件 */}
        <div className="w-[252px] shrink-0">
          <div className="mb-1.5 text-[10.5px] text-(--color-text-secondary)">支付方式</div>
          <PayMethodPicker
            methods={methods}
            selected={selectedMethod}
            onSelect={onSelectMethod}
          />
        </div>

        {/* 应付金额 */}
        <div className="shrink-0 text-right">
          <div className="text-[10.5px] text-(--color-text-secondary)">应付金额</div>
          <div
            className={`mt-0.5 text-[24px] font-semibold leading-none tabular-nums ${
              hasAmount ? 'text-(--color-text-primary)' : 'text-(--color-text-muted)'
            }`}
          >
            ¥{hasAmount ? order.amount : '—'}
          </div>
        </div>

        {/* 主行动按钮 */}
        <button
          type="button"
          onClick={onRecharge}
          disabled={loading || disabled}
          className="flex h-11 min-w-[150px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-(--color-accent) px-6 text-[13px] font-medium text-white shadow-[0_8px_22px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)] transition-colors hover:bg-(--color-accent-hover) disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck className="size-4" />
          {guest ? '登录后充值' : loading ? '正在下单…' : hasAmount ? `支付 ¥${order.amount}` : '请选择套餐'}
        </button>
      </div>

      {/* 保障 + 协议：一行小字，紧贴 CTA，不再占独立区块 */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-(--color-border) pt-2.5 text-[10px] leading-4 text-(--color-text-secondary)">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3 shrink-0 text-(--color-accent)" />
          支付成功即时到账 · 每笔充值可在「充值记录」中追溯
        </span>
        <span>
          {tab === 'vip'
            ? '开通即到账积分，到期未用完的部分转存 50% 至永久余额。'
            : '充值即代表同意《积分充值服务协议》，虚拟积分不支持退款。'}
        </span>
      </div>
    </section>
  )
}
