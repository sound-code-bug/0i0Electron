import type { ReactNode } from "react";

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-(--color-text-secondary)">
      {children}
    </h2>
  );
}