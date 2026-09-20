import { Coins, Gift } from "lucide-react";
import type { RechargePackage } from "../data";

export function PackageCard({
  pkg,
  selected,
  onSelect,
}: {
  pkg: RechargePackage;
  selected: boolean;
  onSelect: () => void;
}) {
  const total = pkg.coins + pkg.bonus;
  const perCoin = (pkg.price / total).toFixed(3);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 active:scale-[0.98] ${
        selected
          ? "border-(--color-accent) bg-(--color-accent)/8 shadow-[0_0_0_3px_var(--color-accent-10)]"
          : "border-(--color-border) bg-(--color-bg-secondary)/30 hover:border-(--color-accent)/40 hover:bg-(--color-bg-secondary)/60"
      }`}
    >
      {pkg.tag && (
        <span
          className={`absolute right-3 top-3 rounded-md px-2 py-0.5 text-[10px] font-medium ${
            pkg.popular
              ? "bg-(--color-accent) text-white"
              : "bg-(--color-surface-muted) text-(--color-text-secondary)"
          }`}
        >
          {pkg.tag}
        </span>
      )}

      <div className="flex items-baseline gap-1.5">
        <Coins
          className={`size-4 ${
            selected ? "text-(--color-accent)" : "text-amber-400"
          }`}
        />
        <span className="font-mono text-[22px] font-bold tabular-nums">
          {pkg.coins.toLocaleString()}
        </span>
        <span className="text-[12px] text-(--color-text-secondary)">点</span>
      </div>

      {pkg.bonus > 0 ? (
        <div className="mt-1 flex items-center gap-1 text-[11.5px] text-emerald-400">
          <Gift className="size-3" />
          赠 {pkg.bonus} 点
        </div>
      ) : (
        <div className="mt-1 text-[11.5px] text-transparent">无赠送</div>
      )}

      <div className="mt-3 flex items-baseline gap-1">
        <span className="text-[11px] text-(--color-text-secondary)">¥</span>
        <span className="font-mono text-[18px] font-bold tabular-nums">
          {pkg.price}
        </span>
      </div>
      <div className="mt-0.5 text-[10px] text-(--color-text-secondary)/70">
        ¥{perCoin}/点
      </div>
    </button>
  );
}