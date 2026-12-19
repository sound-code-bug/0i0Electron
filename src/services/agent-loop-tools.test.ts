import { afterEach, describe, expect, it, vi } from 'vitest'

import { appendLoadedCapabilityTools, toolNameOf } from './agent-loop-tools'
import { setActiveSkillUserUid } from './local-skill-identity'
import { getDialogueToolDefs } from './dialogue-toolset'
import {
  buildProgressiveTools,
  capabilityOptions,
  executeProgressiveTool,
} from './progressive-catalog'

describe('appendLoadedCapabilityTools', () => {
  it('adds schemas returned by load_capability for the next round', () => {
    const tools = [
      {
        type: 'function',
        function: { name: 'list_capabilities', parameters: {} },
      },
    ]
    const result = appendLoadedCapabilityTools(tools, [
      {
        tool_call_id: 'call_1',
        name: 'load_capability',
        arguments: '{"key":"files"}',
        content: JSON.stringify({
          ok: true,
          tools: [
            {
              type: 'function',
              function: {
                name: 'desktop_read_file',
                description: '读取文件',
                parameters: { type: 'object', properties: {} },
              },
            },
          ],
        }),
      },
    ])

    expect(result.map(toolNameOf)).toEqual([
      'list_capabilities',
      'desktop_read_file',
    ])
  })

  it('ignores failed or duplicate capability results', () => {
    const existing = {
      type: 'function',
      function: { name: 'desktop_read_file', parameters: {} },
    }
    const result = appendLoadedCapabilityTools([existing], [
      {
        tool_call_id: 'call_1',
        name: 'load_capability',
        arguments: '{}',
        content: JSON.stringify({ ok: false, tools: [existing] }),
      },
      {
        tool_call_id: 'call_2',
        name: 'load_capability',
        arguments: '{}',
        content: JSON.stringify({ ok: true, tools: [existing] }),
      },
    ])

    expect(result).toHaveLength(1)
  })
})

describe('load_skill in the agent loop', () => {
  afterEach(() => {
    setActiveSkillUserUid('')
    Reflect.deleteProperty(globalThis, 'window')
  })

  it('loads the selected SKILL.md through the current user registry', async () => {
    const loadRegistrySkill = vi.fn(async () => ({
      ok: true,
      data: {
        id: 'frontend-development',
        name: 'frontend-development',
        desc: '前端开发',
        kind: 'skill',
        path: 'H:/skills/frontend-development/SKILL.md',
        directory: 'H:/skills/frontend-development',
        status: 'available',
        updatedAt: 1,
        content: '# 前端开发技能\n\n先读取项目结构。',
        body: '先读取项目结构。',
        resources: [],
      },
    }))
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { skillTools: { loadRegistrySkill } },
    })
    setActiveSkillUserUid('uid-1001')

    const result = await executeProgressiveTool(
      {
        tool_call_id: 'call_skill',
        name: 'load_skill',
        arguments: JSON.stringify({ skill_id: 'frontend-development' }),
      },
      [],
    )
    const payload = JSON.parse(result?.content ?? '{}') as {
      ok?: boolean
      content?: string
    }

    expect(loadRegistrySkill).toHaveBeenCalledWith(
      'frontend-development',
      'uid-1001',
    )
    expect(payload.ok).toBe(true)
    expect(payload.content).toContain('先读取项目结构')
  })
})

describe('progressive capability loading', () => {
  const executableTool = {
    type: 'function',
    function: {
      name: 'run_skill_script',
      description: '运行技能脚本',
      parameters: { type: 'object', properties: {} },
    },
  }

  it('only lists capability groups that have tools allowed by the client', () => {
    const options = capabilityOptions([], [executableTool])

    expect(options.map((option) => option.key)).toContain('skills')
    expect(options.map((option) => option.key)).not.toContain('terminal')
  })

  it('filters expanded schemas by the client permission-filtered toolset', async () => {
    const result = await executeProgressiveTool(
      {
        tool_call_id: 'call_1',
        name: 'load_capability',
        arguments: '{"key":"skills"}',
      },
      [],
      [executableTool],
    )
    const payload = JSON.parse(result?.content ?? '{}') as {
      ok?: boolean
      tools?: unknown[]
    }

    expect(payload.ok).toBe(true)
    expect(payload.tools?.map(toolNameOf)).toEqual(['run_skill_script'])
  })

  it('keeps a partially allowed expanded group in the next round', () => {
    const tools = buildProgressiveTools({
      selectedCapabilityKeys: [],
      expandedCapabilityKeys: ['skills'],
      availableTools: [],
      allowedTools: [executableTool],
    })

    expect(tools.map(toolNameOf)).toContain('run_skill_script')
    expect(tools.map(toolNameOf)).toContain('load_capability')
  })

  it('starts with discovery tools instead of every available schema', () => {
    const tools = buildProgressiveTools({
      selectedCapabilityKeys: [],
      expandedCapabilityKeys: [],
      availableTools: [executableTool],
      allowedTools: [executableTool],
    })

    expect(tools.map(toolNameOf)).not.toContain('run_skill_script')
    expect(tools.map(toolNameOf)).toContain('list_capabilities')
    expect(tools.map(toolNameOf)).toContain('load_capability')
  })

  it('registers the Agent Loop discovery tools without the legacy selector', () => {
    const names = getDialogueToolDefs().map(toolNameOf)

    expect(names).toContain('list_capabilities')
    expect(names).toContain('load_capability')
    expect(names).toContain('load_skill')
    expect(names).not.toContain('select_capability')
  })
})
