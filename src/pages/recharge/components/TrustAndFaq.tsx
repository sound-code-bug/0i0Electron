import { useState } from 'react'
import { ChevronDown, History, ShieldCheck, Zap } from 'lucide-react'

const GUARANTEES = [
  { icon: Zap, title: '即时到账', desc: '支付成功后积分立即入账' },
  { icon: ShieldCheck, title: '按量计费', desc: '用多少扣多少，不订阅也照聊' },
  { icon: History, title: '全程可查', desc: '每笔充值与消耗都有记录' },
]

const FAQS = [
  {
    q: '积分是怎么扣的？',
    a: '按模型实际消耗的 token 扣减，输入和输出都计入，同一次请求里命中缓存的输入部分只按一折计算。不同模型单价不同，具体以「模型配置」中的价格为准。',
  },
  {
    q: '充值的积分会过期吗？',
    a: '单独购买的积分永久有效。会员套餐附带的积分与会员期同步，到期时未用完的部分会有一半转入永久余额，不会被直接清掉。',
  },
  {
    q: '三档会员有什么区别？',
    a: '每月可用积分总量相同，区别只在锁定时长与单价：一次买得越久，每积分越便宜。功能上没有任何差别，不存在高档位才能用的模型。',
  },
  {
    q: '支付成功但积分没到账怎么办？',
    a: '扫码支付完成后通常 3 秒内自动入账，页面会自动刷新余额。若 5 分钟后仍未到账，可到「充值记录」中查看订单状态，或把订单号发给客服核对。',
  },
  {
    q: '可以退款吗？',
    a: '积分属于虚拟商品，充值成功后不支持退款。建议先用最小档位体验，确认计费方式符合预期后再购买更长周期的套餐。',
  },
]

/**
 * 充值页底部：保障说明 + 常见问题。
 *
 * 页面原来只有套餐与结算栏，用户对「怎么扣、会不会过期、付了没到账怎么办」
 * 全无答案，只能去问客服。这里补上三段保障和五条折叠问答，默认收起，
 * 不占用套餐区的视觉空间。
 */
export default function TrustAndFaq() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {GUARANTEES.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="flex items-start gap-3 rounded-2xl border border-(--color-border)/60 bg-(--color-bg-secondary) px-4 py-4"
          >
            <Icon className="mt-[1px] size-4 shrink-0 text-(--color-accent)" />
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium text-(--color-text-primary)">{title}</div>
              <div className="mt-0.5 text-[10.5px] leading-4 text-(--color-text-secondary)">
                {desc}
              </div>
            </div>
          </div>
        ))}
      </div>

      <section>
        <h2 className="m-0 mb-3 px-1 text-[14px] font-semibold text-(--color-text-primary)">常见问题</h2>
        <div className="divide-y divide-(--color-border)/70 overflow-hidden rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary)">
          {FAQS.map((item, index) => {
            const open = openIndex === index
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(open ? null : index)}
                  aria-expanded={open}
                  className="flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-(--color-surface-muted)/70"
                >
                  <span className="min-w-0 flex-1 text-[11.5px] text-(--color-text-primary)">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 text-(--color-text-secondary) transition-transform duration-150 ${
                      open ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {open && (
                  <p className="animate-page-enter m-0 px-5 pb-4 pr-10 text-[10.5px] leading-[1.7] text-(--color-text-secondary)">
                    {item.a}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
