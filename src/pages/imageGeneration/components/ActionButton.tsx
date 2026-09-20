import type { ReactNode } from 'react'

interface Props {
  icon: ReactNode
  label: string
  onClick: () => void
}

export default function ActionButton({ icon, label, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-[11.5px] font-medium text-white backdrop-blur transition-all hover:scale-105 hover:bg-white/25 active:scale-95"
    >
      {icon}
      {label}
    </button>
  )
}
