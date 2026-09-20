export function OrderRow({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-[12.5px]">
      <span className="text-(--color-text-secondary)">{label}</span>
      <span
        className={
          accent
            ? "font-medium text-emerald-400"
            : "text-(--color-text-primary)"
        }
      >
        {value}
      </span>
    </div>
  );
}