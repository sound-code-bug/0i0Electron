/**
 * 微信风格时间分隔条：居中灰色小字，显示在长间隔（>5 分钟）消息之间。
 */
export default function TimeSeparator({ time }: { time: string }) {
  return (
    <div className="flex justify-center py-1.5">
      <span className="text-[11px] text-(--color-text-secondary)">{time}</span>
    </div>
  )
}
