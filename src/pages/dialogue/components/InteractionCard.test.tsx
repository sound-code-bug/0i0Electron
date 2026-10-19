import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import InteractionCard from './InteractionCard'
import {
  buildInteractionRequest,
  createInteraction,
  resetInteractionStore,
} from '@/services/interaction-tools'

afterEach(() => {
  resetInteractionStore()
})

describe('InteractionCard', () => {
  it('renders a pending choice with its options', () => {
    const args = JSON.stringify({
      title: '保存位置',
      question: '这条提示词保存到哪里？',
      options: [
        { id: 'personal', label: '个人提示词库' },
        { id: 'team', label: '团队提示词库', description: '团队可见' },
      ],
    })
    const request = buildInteractionRequest({
      tool_call_id: 'call-card',
      name: 'ask_user_choice',
      arguments: args,
    })
    expect(request).not.toBeNull()
    void createInteraction(request!)

    const html = renderToStaticMarkup(
      <InteractionCard
        tool={{
          id: 'call-card',
          name: 'ask_user_choice',
          args,
          status: 'running',
        }}
      />,
    )

    expect(html).toContain('保存位置')
    expect(html).toContain('个人提示词库')
    expect(html).toContain('团队可见')
  })
})
