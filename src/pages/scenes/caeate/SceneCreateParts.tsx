import type { ReactNode } from "react";

export function SectionTitle({ title }: { title: string }) {
  return (
    <h2 className="mb-3 text-sm font-semibold text-(--color-text-primary)">
      {title}
    </h2>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <label className="block text-xs font-medium text-(--color-text-secondary)">
      {children}
    </label>
  );
}

export function Input({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="mt-2 w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) outline-none focus:border-(--color-accent)"
    />
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] leading-relaxed text-(--color-text-secondary)">
      {children}
    </p>
  );
}

export function BackgroundDecor() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_20%_0%,color-mix(in_srgb,var(--color-accent)_7%,transparent),transparent_42%)]"
    />
  );
}

export function FloatingTestButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-6 right-6 rounded-full bg-(--color-accent) px-4 py-2 text-xs font-medium text-white shadow-lg"
    >
      {children}
    </button>
  );
}

export function TestPanel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-(--color-border) bg-(--color-bg-primary) p-4 text-sm text-(--color-text-secondary)">
      {children}
    </div>
  );
}
