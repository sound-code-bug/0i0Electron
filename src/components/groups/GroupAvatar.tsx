import { useState, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'
import { attachUrl } from '@/utils/attach'
import {
  buildGroupAvatarCells,
  isAvatarImageSource,
  resolveGroupAvatarLayout,
  type GroupAvatarPerson,
} from './group-avatar-layout'

export interface GroupAvatarMember {
  agent_id?: number | string
  id?: number | string
  name?: string
  icon?: string
  avatar?: string
  avatarUrl?: string
}

interface GroupAvatarProps {
  members?: GroupAvatarMember[]
  /** 边长（px） */
  size?: number
  /** 是否把当前用户算进群成员拼图（默认算入） */
  includeUser?: boolean
  className?: string
}

const FALLBACK_COLORS = [
  '#5B8DEF',
  '#C24173',
  '#0F9F8F',
  '#D97706',
  '#7C6EE6',
  '#2F855A',
]

function colorForName(name: string): string {
  let hash = 0
  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]
}

/**
 * 群头像：成员头像拼图。
 * 3 人（2 模型 + 当前用户）排成三角形；4 人 2×2；5–6 人 3×2；
 * 超过 6 人保留用户并用 +N 汇总。
 */
export default function GroupAvatar({
  members = [],
  size = 40,
  includeUser = true,
  className,
}: GroupAvatarProps) {
  const userInfo = useAuthStore((state) => state.userInfo)

  const people: GroupAvatarPerson[] = members.map((member, index) => ({
    key: `member-${String(member.agent_id ?? member.id ?? index)}`,
    name: (member.name ?? '').trim(),
    icon: (member.icon ?? member.avatarUrl ?? member.avatar ?? '').trim(),
  }))

  if (includeUser) {
    const userName = (userInfo?.user_nickname || userInfo?.username || '').trim()
    const userIcon = (userInfo?.avatar || userInfo?.user_pic || '').trim()
    people.push({
      key: 'current-user',
      name: userName || '我',
      icon: userIcon,
      initial: (userInfo?.profile_avatar_text ?? '').trim() || undefined,
      isUser: true,
    })
  }

  const cells = members.length > 0 ? buildGroupAvatarCells(people) : []
  const layout = resolveGroupAvatarLayout(cells.length)

  if (cells.length === 0) {
    return (
      <span
        className={cn(
          'grid shrink-0 place-items-center overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary) text-[11px] font-semibold text-(--color-text-secondary)',
          className,
        )}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        群
      </span>
    )
  }

  const gridStyle: CSSProperties =
    layout === 'single'
      ? {
          gridTemplateColumns: 'minmax(0, 1fr)',
          gridTemplateRows: 'minmax(0, 1fr)',
        }
      : layout === 'pair'
        ? {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gridTemplateRows: 'minmax(0, 1fr)',
          }
        : layout === 'triangle' || layout === 'grid-2x2'
          ? {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
            }
          : {
              gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
            }

  const cellStyle = (index: number): CSSProperties => {
    if (layout === 'triangle' && index === 2) {
      return {
        gridColumn: '1 / -1',
        justifySelf: 'center',
        width: 'calc((100% - 1px) / 2)',
      }
    }
    if (layout === 'grid-3x2') {
      if (cells.length === 5) {
        const columns = [1, 3, 5, 2, 4]
        return {
          gridColumn: `${columns[index]} / span 2`,
          gridRow: index < 3 ? 1 : 2,
        }
      }
      return {
        gridColumn: `${(index % 3) * 2 + 1} / span 2`,
        gridRow: index < 3 ? 1 : 2,
      }
    }
    return {}
  }

  const cellFontSize = Math.max(
    7,
    Math.round(
      size *
        (layout === 'single'
          ? 0.36
          : layout === 'pair' || layout === 'triangle'
            ? 0.27
            : 0.22),
    ),
  )

  return (
    <span
      className={cn(
        'relative inline-block shrink-0 overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary) align-middle',
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="grid h-full w-full gap-px p-px" style={gridStyle}>
        {cells.map((cell, index) => {
          if (cell.overflow) {
            return (
              <span
                key={cell.key}
                className="flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-[2px] bg-(--color-bg-secondary) font-semibold text-(--color-text-secondary)"
                style={{
                  ...cellStyle(index),
                  fontSize: Math.max(8, Math.round(size * 0.2)),
                }}
              >
                +{cell.overflow}
              </span>
            )
          }

          const imageSource = isAvatarImageSource(cell.icon) ? cell.icon : ''
          const text = imageSource
            ? cell.initial
            : Array.from(cell.icon)[0] || cell.initial
          const color = cell.isUser
            ? 'var(--color-accent)'
            : colorForName(cell.name)

          return (
            <span
              key={cell.key}
              className="flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-[2px]"
              style={{
                ...cellStyle(index),
                background: `color-mix(in srgb, ${color} 24%, var(--color-bg-secondary))`,
                color,
              }}
            >
              {imageSource ? (
                <GroupAvatarImage src={attachUrl(imageSource)} fallback={text} />
              ) : (
                <span
                  className="font-semibold leading-none"
                  style={{ fontSize: cellFontSize }}
                >
                  {text}
                </span>
              )}
            </span>
          )
        })}
      </span>
    </span>
  )
}


/** 群头像单格图片：加载失败回退首字，地址变化后自动重试。 */
function GroupAvatarImage({ src, fallback }: { src: string; fallback?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (failedSrc === src) {
    return <span className="font-semibold leading-none">{fallback}</span>
  }
  return (
    <img
      src={src}
      alt=""
      className="size-full object-cover"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  )
}
