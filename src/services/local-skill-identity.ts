let activeSkillUserUid = ''

export function normalizeSkillUserUid(value: unknown): string {
  const uid = String(value ?? '').trim().normalize('NFKC')
  return /^[a-zA-Z0-9_-]{1,100}$/.test(uid) ? uid : ''
}

export function setActiveSkillUserUid(value: unknown): string {
  activeSkillUserUid = normalizeSkillUserUid(value)
  return activeSkillUserUid
}

export function getActiveSkillUserUid(): string {
  return activeSkillUserUid
}
