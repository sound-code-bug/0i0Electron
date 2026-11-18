import { Check, Coins, MessageSquareText, ShieldCheck } from 'lucide-react'
import {
  durationText,
  roundsText,
  unitPriceText,
  type OrderSummary,
  type PayMethodId,
  type RechargeTab,
} from '../data'
import type { PaymentMethodOption } from './PayMethodPicker'
import PayMethodPicker from './PayMethodPicker'

/**
 * 结算栏。
 *
 * 版式：lg 断点上整栏用 min-h 撑满可视高度，内部 flex 竖排，
 * 中间留一段 flex-1 的弹性区，把「保障 + 支付按钮 + 协议」压到卡片底部。
 * 这样左侧套餐列表再长，右侧的支付入口始终落在同一处，不用来回找按钮。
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
  onRecharge: () => void
}) {
  const hasAmount = order.amount > 0
  const unit = unitPriceText(order.amount, order.points)
  const rounds = roundsText(order.points)
  const duration = durationText(order.points)
  const bonus = order.bonus ?? 0
  const label = order.label ?? (tab === 'vip' && vipName ? vipName : '')
  const balanceAfter = balance + order.points

  return (
    <section className="flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 lg:min-h-[calc(100vh_-_5rem)]">
      {/* 余额 */}
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] text-(--color-text-secondary)">当前积分</span>
        <Coins className="size-3.5 text-(--color-accent)" />
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        {balanceLoading ? (
          <span className="h-6 w-20 animate-pulse rounded-md bg-(--color-border)/50" />
        ) : (
          <>
            <span className="text-[20px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
              {balance.toLocaleString()}
            </span>
            <span className="text-[11px] text-(--color-text-secondary)">积分</span>
          </>
        )}
      </div>
      {hasAmount && !balanceLoading && (
        <p className="m-0 mt-1 text-[10.5px] text-(--color-text-secondary)">
          充值后 <span className="tabular-nums text-(--color-text-primary)">{balanceAfter.toLocaleString()}</span> 积分
        </p>
      )}

      <div className="my-3 h-px bg-(--color-border)" />

      {/* 订单明细：商品 / 到账 / 赠送 / 单价，付款前逐项可核对 */}
      <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60 px-3 py-2.5">
        <div className="flex items-center justify-between gap-3 text-[11.5px]">
          <span className="min-w-0 truncate font-medium text-(--color-text-primary)">
            {label || '未选择商品'}
          </span>
          <span className="shrink-0 text-[10.5px] text-(--color-text-secondary)">×1</span>
        </div>

        <dl className="m-0 mt-2 flex flex-col gap-1.5 text-[11px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-(--color-text-secondary)">到账积分</dt>
            <dd className="m-0 tabular-nums text-(--color-text-primary)">
              {order.points > 0 ? order.points.toLocaleString() : '—'}
            </dd>
          </div>
          {bonus > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-(--color-text-secondary)">其中赠送</dt>
              <dd className="m-0 tabular-nums text-(--color-accent)">
                +{bonus.toLocaleString()}
              </dd>
            </div>
          )}
          {hasAmount && unit && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-(--color-text-secondary)">单价</dt>
              <dd className="m-0 tabular-nums text-(--color-text-secondary)">{unit}/积分</dd>
            </div>
          )}
        </dl>
      </div>

      {/* 应付 */}
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <span className="text-[11.5px] text-(--color-text-secondary)">应付金额</span>
        <span
          className={`text-[26px] font-semibold leading-none tabular-nums ${
            hasAmount ? 'text-(--color-text-primary)' : 'text-(--color-text-muted)'
          }`}
        >
          ¥{hasAmount ? order.amount : '—'}
        </span>
      </div>
      {hasAmount && (rounds || duration) && (
        <p className="m-0 mt-1.5 text-right text-[10.5px] text-(--color-text-secondary)">
          {rounds}对话{duration ? ` · ${duration}畅玩` : ''}
        </p>
      )}

      <div className="my-3 h-px bg-(--color-border)" />

      <div className="mb-2 text-[11.5px] text-(--color-text-secondary)">支付方式</div>
      <PayMethodPicker
        methods={methods}
        selected={selectedMethod}
        onSelect={onSelectMethod}
      />

      {/* 弹性区：把支付块压到底部，同时放「积分能用在哪儿 / 每轮花多少」 */}
      <div className="mt-3 flex-1">
      </div>

      {/* 底部固定块：保障 + 支付按钮 + 协议 */}
      <div className="mt-4">
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {['支付成功后积分即时到账', '每笔充值可在「充值记录」中追溯'].map((item) => (
            <li
              key={item}
              className="flex items-start gap-1.5 text-[10.5px] leading-4 text-(--color-text-secondary)"
            >
              <Check className="mt-[3px] size-3 shrink-0 text-(--color-accent)" />
              {item}
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onRecharge}
          disabled={loading || disabled}
          className="mt-3 flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--color-accent) text-[13px] font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck className="size-4" />
          {loading ? '正在下单…' : hasAmount ? `支付 ¥${order.amount}` : '请选择套餐'}
        </button>

        <p className="m-0 mt-2 text-[10px] leading-4 text-(--color-text-secondary)">
          {tab === 'vip'
            ? '开通即到账积分，到期未用完的部分转存 50% 至永久余额。'
            : '充值即代表同意《积分充值服务协议》，虚拟积分不支持退款。'}
        </p>
      </div>
    </section>
  )
}
