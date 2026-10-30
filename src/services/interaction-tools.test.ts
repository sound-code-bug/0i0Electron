import { beforeEach, describe, expect, it } from 'vitest'

import {
  answerInteraction,
  buildApprovalRequestForTool,
  buildInteractionRequest,
  createInteraction,
  ensureToolApproval,
  executeInteractionTool,
  getInteractionSnapshot,
  isApprovalRequiredTool,
  parseInteractionResult,
  resetInteractionStore,
} from './interaction-tools'
import { setTerminalApprovalMode } from './terminal-approval-mode'

beforeEach(() => {
  resetInteractionStore()
  setTerminalApprovalMode('auto')
})

describe('interaction tools', () => {
  it('parses a choice request', () => {
    const request = buildInteractionRequest({
      tool_call_id: 'call-choice',
      name: 'ask_user_choice',
      arguments: JSON.stringify({
        title: '保存位置',
        question: '这条提示词保存到哪里？',
        options: [
          { id: 'personal', label: '个人提示词库' },
          { id: 'team', label: '团队提示词库', description: '团队可见' },
        ],
        allow_custom: true,
      }),
    })

    expect(request).toMatchObject({
      kind: 'choice',
      title: '保存位置',
      toolCallId: 'call-choice',
      allowCustom: true,
    })
    expect(request?.options).toHaveLength(2)
  })

  it('resolves a pending choice and records the answer', async () => {
    const request = buildInteractionRequest({
      tool_call_id: 'call-pending',
      name: 'ask_user_choice',
      arguments: JSON.stringify({
        question: '选哪个？',
        options: [
          { id: 'a', label: '方案 A' },
          { id: 'b', label: '方案 B' },
        ],
      }),
    })
    expect(request).not.toBeNull()

    const promise = createInteraction(request!)
    expect(getInteractionSnapshot().pending['call-pending']).toBeTruthy()

    answerInteraction('call-pending', {
      ok: true,
      kind: 'choice',
      optionId: 'b',
      label: '方案 B',
    })

    await expect(promise).resolves.toMatchObject({
      optionId: 'b',
      label: '方案 B',
    })
    expect(getInteractionSnapshot().pending['call-pending']).toBeUndefined()
    expect(
      getInteractionSnapshot().resolved['call-pending']?.result.optionId,
    ).toBe('b')
  })

  it('returns the selected option as a tool result for the next round', async () => {
    const pending = executeInteractionTool(
      {
        tool_call_id: 'call-choice-result',
        name: 'ask_user_choice',
        arguments: JSON.stringify({
          question: '选哪个？',
          options: [
            { id: 'a', label: '方案 A' },
            { id: 'b', label: '方案 B' },
          ],
        }),
      },
      { supportsInteraction: true },
    )

    answerInteraction('call-choice-result', {
      ok: true,
      kind: 'choice',
      optionId: 'b',
      label: '方案 B',
    })

    const result = await pending
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      type: 'choice',
      selected_option_id: 'b',
      selected_label: '方案 B',
    })
  })

  it('blocks a terminal command when the user rejects it', async () => {
    const call = {
      tool_call_id: 'call-terminal',
      name: 'terminal_exec',
      arguments: JSON.stringify({ command: 'npm test', cwd: 'H:\\0i0' }),
    }
    expect(isApprovalRequiredTool(call.name)).toBe(true)

    const pending = ensureToolApproval(call, { conversationId: 'conv-1' })
    expect(
      buildApprovalRequestForTool(call)?.fields.map((field) => field.label),
    ).toContain('命令')

    answerInteraction('call-terminal', {
      ok: true,
      kind: 'approval',
      optionId: 'deny',
      approved: false,
    })

    const denied = await pending
    expect(denied?.content).toContain('"denied":true')
  })

  it('supports manual, automatic and full terminal access modes', async () => {
    const safeCall = {
      tool_call_id: 'call-safe-mode',
      name: 'terminal_exec',
      arguments: JSON.stringify({ command: 'Get-Process' }),
    }

    await expect(ensureToolApproval(safeCall)).resolves.toBeNull()

    setTerminalApprovalMode('manual')
    const manual = ensureToolApproval(safeCall, { conversationId: 'manual' })
    expect(getInteractionSnapshot().pending[safeCall.tool_call_id]).toBeTruthy()
    answerInteraction(safeCall.tool_call_id, {
      ok: true,
      kind: 'approval',
      optionId: 'deny',
      approved: false,
    })
    expect((await manual)?.content).toContain('"denied":true')

    setTerminalApprovalMode('full')
    await expect(
      ensureToolApproval({
        tool_call_id: 'call-full-mode',
        name: 'terminal_exec',
        arguments: JSON.stringify({ command: 'Remove-Item test.txt' }),
      }),
    ).resolves.toBeNull()
  })

  it('blocks sensitive tools when the current surface has no approval UI', async () => {
    const blocked = await ensureToolApproval(
      {
        tool_call_id: 'call-no-ui',
        name: 'desktop_write_file',
        arguments: JSON.stringify({ path: 'test.txt', content: 'hello' }),
      },
      { supportsInteraction: false },
    )
    expect(blocked?.content).toContain('没有可用的审批界面')
  })

  it('parses approval and choice results for history rendering', () => {
    expect(
      parseInteractionResult(
        JSON.stringify({ ok: true, type: 'approval', approved: true }),
      ),
    ).toMatchObject({ kind: 'approval', approved: true })
    expect(
      parseInteractionResult(
        JSON.stringify({
          ok: true,
          type: 'choice',
          selected_option_id: 'team',
          selected_label: '团队提示词库',
        }),
      ),
    ).toMatchObject({ kind: 'choice', optionId: 'team' })
  })

  it('shows that recurring task confirmation does not stop learning', () => {
    const request = buildApprovalRequestForTool({
      tool_call_id: 'call-scheduled-learning',
      name: 'create_scheduled_task',
      arguments: JSON.stringify({
        title: '持续学习',
        instruction: '每小时检索案例并更新升级方案',
        schedule_type: 'interval',
        schedule: { interval_minutes: 60 },
        confirmation_required: true,
      }),
    })

    expect(
      request?.fields.find((field) => field.label === '结果处理')?.value,
    ).toBe('列出待确认建议，后台继续学习')
  })
})
