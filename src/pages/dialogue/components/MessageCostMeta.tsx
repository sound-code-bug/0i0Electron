import { memo, useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";

/** 格式化耗时：毫秒起步，超过 1 秒转秒 */
function formatElapsed(ms: number): string {
  // 后端没落 elapsed_ms（工具轮、旧会话、异常收尾）时会传进来 undefined，
  // 直接 toFixed 会渲染成「耗时 NaNs」。这里统一挡掉非有限数值。
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * 气泡下方的「耗时 + 积分」一行。
 *
 * 拆成独立组件的原因：计时器每 100ms 触发一次 setState，若放在 Message 里，
 * 流式期间每次都会重跑整条消息的 Markdown 解析，消息一多主线程就满。
 * 这里高频更新只影响这一行文字。
 *
 * 两套数字：
 * - 生成中：耗时在跑，积分是实时估算值（`livePoints`，来自 start 下发的计费参数
 *   加上已输出字数的累加），前面带「约」，因为网关此时还没返回真实 usage；
 * - 结束后：卸掉估算值，换成后端 done 里的真实扣费（`pointsConsumed`）。
 */
const MessageCostMeta = memo(function MessageCostMeta({
  streaming,
  active,
  timestamp,
  turnStartedAt,
  livePoints,
  pointsConsumed,
  remainingPoints,
  elapsedMs: settledElapsedMs,
}: {
  streaming?: boolean;
  /**
   * 本回合仍在进行（含工具执行期间）。
   *
   * 工具轮里这条消息本身不在流式输出，但整个回合没有结束：用户的等待还在继续。
   * 只按 streaming 计时，秒表会在每次调工具时定格，看起来像卡死。
   */
  active?: boolean;
  timestamp?: number;
  /** 本回合点发送的时刻；同一回合的多轮消息共用同一根秒表 */
  turnStartedAt?: number;
  /** 生成中的实时估算积分 */
  livePoints?: number;
  /** 真实扣费（done 事件 points_consumed） */
  pointsConsumed?: number;
  /** 扣费后余额 */
  remainingPoints?: number;
  /** 本轮耗时。生成中用本地秒表；结束后优先留用户从点发送开始的等待。 */
  elapsedMs?: number;
}) {
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const startRef = useRef(0);

  // 回合起点优先：工具轮消息没有自己的 timestamp 时也能接上同一根秒表
  const startedAt = turnStartedAt || timestamp;
  const ticking = streaming === true || active === true;

  useEffect(() => {
    if (ticking) {
      if (!startRef.current) startRef.current = startedAt || Date.now();
      const tick = () => setElapsedMs(Date.now() - startRef.current);
      tick();
      const timer = setInterval(tick, 100);
      return () => clearInterval(timer);
    }
    // 流式结束：定格最终耗时（仅一次，避免后续重渲染持续累加）
    if (startRef.current) {
      setElapsedMs(Date.now() - startRef.current);
      startRef.current = 0;
    }
  }, [ticking, startedAt]);

  /*
   * 优先用本地计时（从点发送开始的真实等待），结束后在原实例上定格，
   * 这样数字只会往上走，不会在 done 到达瞬间往回掉。
   * 只有组件重新挂载（刷新页面、切换会话）后本地值才丢，
   * 那时退回后端 metadata 里的 total_ms —— 也就是日志里的口径。
   */
  const shownElapsedMs = elapsedMs ?? settledElapsedMs;
  // 只有有限数值才渲染「耗时」；undefined / NaN / Infinity 一律视为没有数据。
  const hasValidElapsed =
    typeof shownElapsedMs === "number" && Number.isFinite(shownElapsedMs);

  const showLive = streaming === true && typeof livePoints === "number" && livePoints > 0;
  /*
   * 0 积分也是有效结果：后台把模型单价配成 0 时，扣费确实成功但金额为 0。
   * 过去只有 >0 才渲染，用户只会看到耗时，误以为计费链路坏了。
   */
  const showCharged =
    !showLive &&
    typeof pointsConsumed === "number" &&
    Number.isFinite(pointsConsumed) &&
    pointsConsumed >= 0;
  const showRemaining =
    !showLive && typeof remainingPoints === "number" && remainingPoints >= 0;

  if (!hasValidElapsed && !showLive && !showCharged && !showRemaining) {
    return null;
  }

  /*
   * 本回合还在跑时不占位。
   *
   * 等待期间「现在在做什么 + 已经等了多久」由时间线末尾的状态区统一承载，
   * 这里再挂一行「进行中 15.8s」等于同一件事说两遍；两处秒表还各自跳字，
   * 读起来像两个进度条。收尾后这一行才出现，作为本轮的结算（耗时 + 扣费）。
   */
  if (ticking) return null;

  return (
    <div className="flex w-full items-center gap-2.5 overflow-x-auto whitespace-nowrap px-1 leading-5">
      {hasValidElapsed && (
        <span className="flex items-center gap-1 text-[11px] tabular-nums text-(--dlg-text-muted)">
          <Timer className="size-3" />
          耗时 {formatElapsed(shownElapsedMs)}
        </span>
      )}
      {showLive && (
        <span
          className="flex items-center gap-1 text-[11px] tabular-nums text-(--dlg-text-muted)"
          title="按已生成的内容和当前模型单价实时估算，结束后以实际扣费为准"
        >
          约 {livePoints} 积分
        </span>
      )}
      {(showCharged || showRemaining) && (
        <span
          className="text-[11px] tabular-nums text-(--dlg-text-muted)"
          title="按本次实际 token 结算，包含提示词、记忆和这条回复。上下文缓存命中时，同样短的一句话也会便宜很多。"
        >
          {showCharged && pointsConsumed !== undefined
            ? `消耗 ${pointsConsumed.toFixed(2)} 积分`
            : ""}
          {showCharged && showRemaining ? " · " : ""}
          {showRemaining && remainingPoints !== undefined
            ? `剩余 ${remainingPoints.toFixed(2)} 积分`
            : ""}
        </span>
      )}
    </div>
  );
});

export default MessageCostMeta;
