import { describe, expect, it } from 'vitest'
import { mergePersonaWithLifeSnapshot } from './useDialoguePersona'
import type { DialoguePersonaState } from '@/services/api/client-chat'

const persona: DialoguePersonaState = {
  version: 62,
  stage: '初识',
  familiarity: 0,
  trust: 0,
  mood: '平静',
  scene: '初次见面',
  traits: [],
  communication_style: [],
  recent_reflection: '',
  conversation_summary: '',
  turns_reflected: 0,
}

describe('mergePersonaWithLifeSnapshot', () => {
  it('does not mix virtual-life stage with relationship metrics', () => {
    const result = mergePersonaWithLifeSnapshot(persona, {
      stage: '熟识',
      mood: '开心',
      scene: '正在写作',
    })
    expect(result.stage).toBe('初识')
    expect(result.familiarity).toBe(0)
    expect(result.trust).toBe(0)
    expect(result.mood).toBe('开心')
    expect(result.scene).toBe('正在写作')
  })
})
