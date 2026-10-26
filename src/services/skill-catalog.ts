export interface Skill {
  id: number
  name: string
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

export function formatCount(value: number) {
  if (value >= 10000) return `${(value / 10000).toFixed(1)}万`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}
