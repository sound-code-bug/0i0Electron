import { Sparkles, type LucideIcon } from 'lucide-react'

export type SkillType = '主动' | '被动' | '终极'

export interface Skill {
  id: number
  name: string
  type: SkillType
  desc: string
  level: number
  category?: string
  description?: string
  owner?: string
  remark?: string
  source?: string
  tags?: string[]
  version?: string
  installed_count?: number
  rating?: number
}

export interface SkillMeta {
  category: string
  creator: string
  installations: number
  installed: boolean
  official: boolean
  rating: number
  version: string
  Icon: LucideIcon
  tone: string
}

export const SKILL_TYPE_COLOR: Record<string, string> = {
  主动: 'bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-300',
  被动: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  终极: 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300',
}

export function getSkillMeta(skill: Skill): SkillMeta {
  const source = skill.source ?? 'custom'
  return {
    category: skill.category ?? '未分类',
    creator: skill.owner || '-',
    installations: skill.installed_count ?? 0,
    installed: false,
    official: source === 'builtin',
    rating: skill.rating ?? 0,
    version: skill.version ? `v${skill.version.replace(/^v/i, '')}` : '-',
    Icon: Sparkles,
    tone: 'bg-(--color-accent)/10 text-(--color-accent-text)',
  }
}

export function formatCount(value: number) {
  if (value >= 10000) return `${(value / 10000).toFixed(1)}万`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}
