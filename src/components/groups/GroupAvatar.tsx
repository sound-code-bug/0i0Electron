import type { GroupMember } from '@/services/api/client-groups'
import { attachUrl } from '@/utils/attach'

interface GroupAvatarProps {
  members: GroupMember[]
  /** 边长（px） */
  size?: number
}

/**
 * 群头像：成员头像网格拼图。
 * 2 个 = 2×1，3 个 = 1×3，4 个 = 2×2，5 个 = 3×2 网格。
 */
export default function GroupAvatar({ members, size = 40 }: GroupAvatarProps) {
  const count = Math.max(1, members.length)
  const cols = count <= 2 ? 2 : count === 3 ? 3 : count === 4 ? 2 : 3
  return (
    <div
      className="grid shrink-0 overflow-hidden rounded-md border border-(--color-border) bg-(--color-sidebar-hover)"
      style={{ width: size, height: size, gridTemplateColumns: `repeat(${cols}, 1fr)` }}
    >
      {members.slice(0, 5).map((m) => (
        <div
          key={m.agent_id}
          className="flex min-h-0 min-w-0 items-center justify-center overflow-hidden text-[10px] font-semibold text-(--color-accent)"
        >
          {m.icon ? (
            <img src={attachUrl(m.icon)} alt={m.name} className="size-full object-cover" />
          ) : (
            <span>{m.name.slice(0, 1) || '?'}</span>
          )}
        </div>
      ))}
    </div>
  )
}
