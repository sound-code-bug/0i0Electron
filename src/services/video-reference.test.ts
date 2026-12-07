import { describe, expect, it } from 'vitest'
import { selectVideoReferenceSource } from './video-reference'

describe('selectVideoReferenceSource', () => {
  it('uses an explicit first frame before every fallback', () => {
    expect(
      selectVideoReferenceSource({
        firstFrame: 'attach/ai-generated/first.png',
        currentUserImage: '[image omitted]',
        cachedUserImage: '[image omitted]',
        useCharacterImage: true,
        agentAvatar: 'attach/avatar.png',
      }),
    ).toBe('first_frame')
  })

  it('uses a current-turn upload before the character avatar', () => {
    expect(
      selectVideoReferenceSource({
        currentUserImage: '[image omitted]',
        cachedUserImage: '[image omitted]',
        useCharacterImage: true,
        agentAvatar: 'attach/avatar.png',
      }),
    ).toBe('current_user_image')
  })

  it('uses the avatar before an old cached screenshot', () => {
    expect(
      selectVideoReferenceSource({
        cachedUserImage: '[image omitted]',
        useCharacterImage: true,
        agentAvatar: 'attach/avatar.png',
      }),
    ).toBe('character_image')
  })

  it('falls back to a cached user image only when no character image is requested', () => {
    expect(
      selectVideoReferenceSource({
        cachedUserImage: '[image omitted]',
        useCharacterImage: false,
      }),
    ).toBe('cached_user_image')
  })
})
