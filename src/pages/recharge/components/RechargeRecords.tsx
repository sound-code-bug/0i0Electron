import { Wallet } from 'lucide-react'
import { STATUS_META, type RechargeRecord } from '../data'

/** 充值记录表 */
export default function RechargeRecords({
  records,
  loading = false,
}: {
  records: RechargeRecord[]
  loading?: boolean
}) {
  return (
    <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4 transition-colors">
      <div className="mb-4 flex items-center gap-1.5 text-xs font-medium text-(--color-text-secondary)">
        <Wallet className="size-3.5 text-(--color-accent)" />
        充值记录
      </div>
      {loading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="h-4 w-24 animate-pulse rounded bg-(--color-border)/40" />
                <div className="mt-1 h-3 w-16 animate-pulse rounded bg-(--color-border)/40" />
              </div>
              <div className="h-4 w-12 animate-pulse rounded bg-(--color-border)/40" />
              <div className="h-5 w-10 animate-pulse rounded-full bg-(--color-border)/40" />
            </div>
          ))}
        </div>
      ) : records.length > 0 ? (
        <div className="flex flex-col divide-y divide-(--color-border)">
          {records.map((record) => (
            <div key={record.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-(--color-text-primary)">{record.method}</div>
                <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">{record.time}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-medium text-(--color-text-primary)">¥{record.amount}</div>
                <div className="text-[11px] text-(--color-text-secondary)">到账 {record.points} 积分</div>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${STATUS_META[record.status].className}`}>
                {STATUS_META[record.status].label}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-10 text-center text-xs text-(--color-text-secondary)">暂无充值记录</div>
      )}
    </div>
  )
}
