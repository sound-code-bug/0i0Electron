import { afterEach, describe, expect, it, vi } from 'vitest'

import { appendLoadedCapabilityTools, toolNameOf } from './agent-loop-tools'
import { setActiveSkillUserUid } from './local-skill-identity'
import {
  buildAgentRoundTools,
  buildSkillCatalogForRound,
  clearSkillCatalogCache,
  executeAgentToolCall,
  extractLoadedCapabilityKeys,
  finalizeAgentToolRound,
} from './dialogue-agent-loop'
import { capabilityToolNames } from './capability-groups'
import { CLIENT_ACTION_TOOLS } from './client-action-tools'
import { getAgentSystemPermissions, setAgentSystemPermission } from './system-permissions'
import { getDialogueToolDefs } from './dialogue-toolset'
import {
  buildProgressiveTools,
  capabilityOptions,
  executeProgressiveTool,
} from './progressive-catalog'
import { toToolIdsPayload } from './tool-id-map'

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

  it('resolves name-only load results from local defs by key', () => {
    const result = appendLoadedCapabilityTools([], [
      {
        tool_call_id: 'call_memory',
        name: 'load_capability',
        arguments: '{"key":"memory"}',
        content: JSON.stringify({
          ok: true,
          key: 'memory',
          tools: ['remember_memory'],
        }),
      },
    ])
    const names = result.map(toolNameOf)
    expect(names).toContain('remember_memory')
    expect(names).toContain('save_agent_learning')
    // memory 组只带记忆工具，不再陪跑定时任务/技能/摄像头
    expect(names).not.toContain('create_scheduled_task')
    expect(names).not.toContain('create_client_skill')
    expect(names).not.toContain('camera_look')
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
      value: { skillTools: {
        loadRegistrySkill,
        getRegistry: async () => ({ ok: true, data: {
          ownerUid: 'uid-1001',
          entries: [{ id: 'frontend-development', kind: 'skill', status: 'available' }],
        } }),
      } },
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

describe('native skill calls across agent rounds', () => {
  const uid = 'uid-1001'
  const agentId = 98765
  const originalRead = getAgentSystemPermissions(agentId).filesystem_read
  const read = 'desktop_read_file'
  const allowed = [{ type: 'function', function: { name: read } }]
  const call = (id: string, name: string, args: unknown) => ({
    tool_call_id: id, name, arguments: JSON.stringify(args),
  })
  const skill = (id: string, path?: string) => call(`load-${id}`, 'load_skill', { skill_id: id, path })
  const expand = call('expand', 'load_capability', { key: 'files' })
  const business = call('read', read, { path: 'report.txt' })

  function setup(mode: 'manual' | 'full' = 'manual') {
    const entries = ['inspect', 'summarize'].map((id) => ({ id, name: id, kind: 'skill', status: 'available' }))
    const snapshot = { ownerUid: uid, entries, config: { routing: {} } }
    const getRegistry = vi.fn(async () => ({ ok: true, data: snapshot }))
    const loadRegistrySkill = vi.fn(async (id: string) => ({
      ok: true, data: { id, kind: 'skill', status: 'available', content: `instructions: ${id}` },
    }))
    const readSkillResource = vi.fn(async () => ({ ok: true, data: { path: 'refs/notes.md', content: 'reference' } }))
    const tool = vi.fn(async () => ({ ok: true, content: 'report contents' }))
    vi.stubGlobal('window', {
      localStorage: { getItem: (key: string) => key === 'terminal-approval-mode' ? mode : null },
      skillTools: { getRegistry, loadRegistrySkill, readSkillResource },
      desktopTools: { tool },
    })
    setActiveSkillUserUid(uid)
    return { snapshot, getRegistry, loadRegistrySkill, readSkillResource, tool }
  }

  afterEach(() => {
    setActiveSkillUserUid('')
    clearSkillCatalogCache()
    setAgentSystemPermission(agentId, 'filesystem_read', originalRead)
    vi.unstubAllGlobals()
  })

  async function round(pendingCalls: ReturnType<typeof call>[], toolsForRequest: unknown[], availableTools = allowed) {
    const context = { agentId, exposedTools: toolsForRequest, availableTools }
    const results = await Promise.all(pendingCalls.map((item) => executeAgentToolCall(item, context)))
    return finalizeAgentToolRound({ pendingCalls, results, toolsForRequest })
  }

  it('loads two skills independently, expands only permitted schemas and returns the business result', async () => {
    const { getRegistry, tool } = setup('full')
    const initial = buildAgentRoundTools([], allowed, 1)
    const first = await round([skill('inspect'), skill('summarize')], initial)
    expect(getRegistry).toHaveBeenCalledTimes(2)
    expect(getRegistry).toHaveBeenCalledWith(uid)
    expect(first.toolResults.map((r) => [r.tool_call_id, JSON.parse(r.content).content])).toEqual([
      ['load-inspect', 'instructions: inspect'], ['load-summarize', 'instructions: summarize'],
    ])
    const secondTools = buildAgentRoundTools(first.toolsForRequest, allowed, 2)
    expect(secondTools.map(toolNameOf)).not.toContain(read)
    const second = await round([expand], secondTools)
    // load 结果只回工具名，不内嵌 schema
    const loadPayload = JSON.parse(second.toolResults[0].content)
    expect(loadPayload.key).toBe('files')
    expect(loadPayload.tools).toContain(read)
    expect(loadPayload.tools.every((tool: unknown) => typeof tool === 'string')).toBe(true)
    expect(second.expandedCapabilityKeys).toEqual(['files'])
    const thirdTools = buildAgentRoundTools(
      second.toolsForRequest,
      allowed,
      3,
      second.expandedCapabilityKeys,
    )
    expect(thirdTools.map(toolNameOf)).toContain(read)
    expect(tool).not.toHaveBeenCalled()
    const third = await round([business], thirdTools)
    expect(tool).toHaveBeenCalledWith(read, { path: 'report.txt' })
    expect(third.toolResults[0]).toMatchObject(business)
    expect(JSON.parse(third.toolResults[0].content)).toMatchObject({ ok: true, content: 'report contents' })
  })

  it('cannot grant a missing capability or bypass denied execution by loading a skill', async () => {
    const { tool } = setup()
    setAgentSystemPermission(agentId, 'filesystem_read', false)
    const result = await round([skill('inspect'), expand, business], buildAgentRoundTools([], [], 1), [])
    expect(result.toolResults.map((r) => JSON.parse(r.content).ok)).toEqual([true, false, false])
    expect(JSON.parse(result.toolResults[2].content).denied).toBe(true)
    expect(result.toolsForRequest.map(toolNameOf)).not.toContain(read)
    expect(tool).not.toHaveBeenCalled()
  })

  it('preserves both call IDs and the successful instructions when one read throws', async () => {
    const { loadRegistrySkill } = setup()
    loadRegistrySkill.mockRejectedValueOnce(new Error('read failed'))
    const result = await round([skill('inspect'), skill('summarize')], [])
    expect(result.toolResults.map((r) => [r.tool_call_id, JSON.parse(r.content).ok])).toEqual([
      ['load-inspect', false], ['load-summarize', true],
    ])
    expect(result.toolResults[0].content).toContain('read failed')
    expect(result.toolResults[1].content).toContain('instructions: summarize')
  })

  it.each([
    '{', 'null', '[]', '{}', '{"skill_id":1}', '{"skill_id":" "}', '{"skill_id":["inspect"]}',
    '{"skill_id":"inspect,summarize"}', '{"skill_id":"inspect、summarize"}',
    JSON.stringify({ skill_id: 'x'.repeat(161) }), '{"skill_id":" inspect"}',
    '{"skill_id":"inspect","path":"refs/./notes.md"}', '{"skill_id":"inspect","path":"/notes.md"}',
    JSON.stringify({ skill_id: 'inspect', path: 'refs\\..\\notes.md' }),
    '{"skill_id":"inspect","skill_ids":[]}', '{"skill_id":"inspect","path":null}',
    '{"skill_id":"inspect","path":[]}', '{"skill_id":"inspect","path":""}',
    '{"skill_id":"inspect","path":"../notes.md"}', '{"skill_id":"inspect","path":"C:/notes.md"}',
  ])('rejects malformed arguments before IPC: %s', async (args) => {
    const { getRegistry } = setup()
    const result = await executeAgentToolCall({ ...skill('inspect'), arguments: args })
    expect(JSON.parse(result.content).ok).toBe(false)
    expect(getRegistry).not.toHaveBeenCalled()
  })

  it.each([
    ['plugin', { kind: 'plugin' }], ['unavailable', { status: 'unavailable' }],
    ['disabled', { enabled: false }], ['unknown', { id: 'other' }],
  ] as const)('rejects %s for both SKILL.md and resources', async (_, changes) => {
    const { snapshot, loadRegistrySkill, readSkillResource } = setup()
    Object.assign(snapshot.entries[0], changes)
    for (const path of [undefined, 'refs/notes.md']) {
      const result = await executeAgentToolCall(skill('inspect', path))
      expect(JSON.parse(result.content).ok).toBe(false)
    }
    expect(loadRegistrySkill).not.toHaveBeenCalled()
    expect(readSkillResource).not.toHaveBeenCalled()
  })

  it('keeps the catalog cached but checks live availability before loading', async () => {
    const { snapshot, getRegistry, loadRegistrySkill } = setup()
    Object.assign(snapshot.entries[1], { enabled: false })
    const first = await buildSkillCatalogForRound()
    expect(first).toEqual({
      localSkills: [{ id: 'inspect', name: 'inspect', description: '', kind: 'skill' }],
    })
    expect(await buildSkillCatalogForRound()).toEqual(first)
    snapshot.entries[0].status = 'unavailable'
    expect(JSON.parse((await executeAgentToolCall(skill('inspect'))).content).ok).toBe(false)
    expect(getRegistry).toHaveBeenCalledTimes(2)
    expect(loadRegistrySkill).not.toHaveBeenCalled()
  })

  it('does not cache or send another user’s catalog', async () => {
    const { snapshot } = setup()
    snapshot.ownerUid = 'other'
    expect(await buildSkillCatalogForRound()).toEqual({})
    snapshot.ownerUid = uid
    expect((await buildSkillCatalogForRound()).localSkills).toHaveLength(2)
  })

  it('rejects a mismatched skill or resource returned by IPC', async () => {
    const { loadRegistrySkill, readSkillResource } = setup()
    loadRegistrySkill.mockResolvedValueOnce({
      ok: true, data: { id: 'other', kind: 'skill', status: 'available', content: 'wrong' },
    })
    readSkillResource.mockResolvedValueOnce({ ok: true, data: { path: 'other.md', content: 'wrong' } })
    for (const path of [undefined, 'refs/notes.md']) {
      const result = await executeAgentToolCall(skill('inspect', path))
      expect(JSON.parse(result.content).ok).toBe(false)
      expect(result.content).not.toContain('wrong')
    }
  })

  it.each([undefined, 'refs/notes.md'])('discards a result if the user changes during the read: %s', async (path) => {
    const { loadRegistrySkill, readSkillResource } = setup()
    const read = path ? readSkillResource : loadRegistrySkill
    read.mockImplementationOnce(async () => {
      setActiveSkillUserUid('other')
      return { ok: true, data: { id: 'inspect', kind: 'skill', status: 'available', path: 'refs/notes.md', content: 'private' } }
    })
    const result = await executeAgentToolCall(skill('inspect', path))
    expect(JSON.parse(result.content).ok).toBe(false)
    expect(result.content).not.toContain('private')
  })

  it('rechecks ownership on each resource read', async () => {
    const { snapshot, readSkillResource } = setup()
    const resource = skill('inspect', 'refs/notes.md')
    expect(JSON.parse((await executeAgentToolCall(resource)).content).content).toBe('reference')
    snapshot.ownerUid = 'another-user'
    expect(JSON.parse((await executeAgentToolCall(resource)).content).ok).toBe(false)
    expect(readSkillResource).toHaveBeenCalledExactlyOnceWith('inspect', 'refs/notes.md', uid)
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

  it('load result carries tool names only, plus skill guidelines for skills', async () => {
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
      key?: string
      tools?: unknown[]
      skill_authoring_guidelines?: string
    }

    expect(payload.ok).toBe(true)
    expect(payload.key).toBe('skills')
    expect(payload.tools).toEqual([
      'run_skill_script',
      'create_client_skill',
      'manage_client_skill',
    ])
    expect(payload.skill_authoring_guidelines).toContain('SKILL.md')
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

  it('starts with only load_capability instead of every available schema', () => {
    const tools = buildProgressiveTools({
      selectedCapabilityKeys: [],
      expandedCapabilityKeys: [],
      availableTools: [executableTool],
      allowedTools: [executableTool],
    })

    // 首轮完整定义只有 load_capability（finish_turn 由后端下发/透传）；
    // list_capabilities / load_skill 在 meta 组索引里，展开后才出现。
    expect(tools.map(toolNameOf)).toEqual(['load_capability'])
  })

  // speak_text / adjust_voice / set_agent_avatar 非常驻：留在 voice / media
  // 能力组内，首轮不下发，由大模型自己 load_capability 取用（无硬编码意图判断）。
  const fakeTool = (name: string) => ({
    type: 'function',
    function: { name, description: name, parameters: { type: 'object', properties: {} } },
  })
  const availableTools = [
    'speak_text',
    'adjust_voice',
    'set_agent_avatar',
    'generate_image',
    'generate_video',
    'remember_memory',
  ].map(fakeTool)

  async function loadAndCompose(key: string) {
    vi.stubGlobal('window', {})
    vi.stubGlobal('Audio', function Audio() {})
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:test' })
    try {
      const initial = buildAgentRoundTools([], availableTools, 0)
      const result = await executeProgressiveTool(
        {
          tool_call_id: `call_load_${key}`,
          name: 'load_capability',
          arguments: JSON.stringify({ key }),
        },
        initial,
        availableTools,
      )
      const payload = JSON.parse(result?.content ?? '{}') as {
        ok?: boolean
        key?: string
        tools?: unknown[]
      }
      const next = buildAgentRoundTools(
        appendLoadedCapabilityTools(initial, result ? [result] : []),
        availableTools,
        1,
        result ? extractLoadedCapabilityKeys([result]) : [],
      )
      return { initial, payload, next }
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it('does not expose voice/avatar business tools in the first round', () => {
    const initial = buildAgentRoundTools([], availableTools, 0)
    const names = initial.map(toolNameOf)
    expect(names).toEqual(['load_capability'])
    expect(names).not.toContain('list_capabilities')
    expect(names).not.toContain('load_skill')
    expect(names).not.toContain('speak_text')
    expect(names).not.toContain('adjust_voice')
    expect(names).not.toContain('set_agent_avatar')
    expect(names).not.toContain('generate_image')
    expect(names).not.toContain('generate_video')
  })

  it('catalog summaries tell the model which key to load for voice/media/memory', () => {
    const options = capabilityOptions([], availableTools)
    const byKey = new Map(options.map((option) => [option.key, option]))
    expect(byKey.get('voice')?.summary).toContain('adjust_voice')
    expect(byKey.get('voice')?.summary).toContain('load_capability(key="voice")')
    expect(byKey.get('media')?.summary).toContain('set_agent_avatar')
    expect(byKey.get('media')?.summary).toContain('load_capability(key="media")')
    expect(byKey.get('memory')?.summary).toContain('remember_memory')
  })

  it('load_capability(voice) puts speak_text + adjust_voice into the next request', async () => {
    const { payload, next } = await loadAndCompose('voice')
    expect(payload.ok).toBe(true)
    expect(payload.tools).toEqual(
      expect.arrayContaining(['speak_text', 'adjust_voice']),
    )
    const names = next.map(toolNameOf)
    expect(names).toContain('speak_text')
    expect(names).toContain('adjust_voice')
    expect(names).not.toContain('set_agent_avatar')
    // 进请求的两条通道：已登记 id 的走 tool_ids（speak_text=94），
    // 未登记 id 的带内联 schema（adjust_voice）；服务端合并两者。
    const idsPayload = toToolIdsPayload(next)
    expect(idsPayload.toolIds).toContain(94)
    expect(idsPayload.fallbackDefs.map(toolNameOf)).toContain('adjust_voice')
  })

  it('keeps expanded voice tools even when available pool lacks them', async () => {
    // 回归：实测 load_capability(voice) 成功后，下一轮请求只剩元工具。
    // 展开状态必须显式跨轮传递，不能靠 availableTools 反推/二次过滤。
    const { payload, next } = await loadAndCompose('voice')
    const finalized = finalizeAgentToolRound({
      pendingCalls: [
        { tool_call_id: 'call_load_voice', name: 'load_capability', arguments: '{"key":"voice"}' },
      ],
      results: [
        {
          tool_call_id: 'call_load_voice',
          name: 'load_capability',
          arguments: '{"key":"voice"}',
          content: JSON.stringify({ ok: true, key: 'voice', tools: payload.tools }),
        },
      ],
      toolsForRequest: next,
    })
    expect(finalized.expandedCapabilityKeys).toEqual(['voice'])
    const rebuilt = buildAgentRoundTools(
      finalized.toolsForRequest,
      [],
      2,
      finalized.expandedCapabilityKeys,
    )
    const names = rebuilt.map(toolNameOf)
    expect(names).toContain('speak_text')
    expect(names).toContain('adjust_voice')
    const idsPayload = toToolIdsPayload(rebuilt)
    expect(idsPayload.toolIds).toContain(94)
    expect(idsPayload.fallbackDefs.map(toolNameOf)).toContain('adjust_voice')
  })

  it('load_capability(media) puts set_agent_avatar into the next request', async () => {
    const { payload, next } = await loadAndCompose('media')
    expect(payload.ok).toBe(true)
    expect(payload.tools).toContain('set_agent_avatar')
    // media 不再带 client-action 超集
    expect(payload.tools).not.toContain('remember_memory')
    expect(payload.tools).not.toContain('create_scheduled_task')
    expect(payload.tools).not.toContain('camera_look')
    const names = next.map(toolNameOf)
    expect(names).toContain('set_agent_avatar')
    expect(names).toContain('generate_image')
    expect(names).toContain('generate_video')
    expect(names).not.toContain('speak_text')
    expect(names).not.toContain('adjust_voice')
    const idsPayload = toToolIdsPayload(next)
    expect(idsPayload.toolIds).toEqual(expect.arrayContaining([105, 113]))
    expect(idsPayload.fallbackDefs.map(toolNameOf)).toContain('set_agent_avatar')
  })

  it('client-action tools are split across groups without loss', () => {
    const all = [
      'memory',
      'schedule',
      'skills',
      'desktop',
      'interaction',
      'media',
    ].flatMap((key) => capabilityToolNames([key]))
    for (const tool of CLIENT_ACTION_TOOLS) {
      expect(all).toContain(tool.function.name)
    }
    expect(capabilityToolNames(['memory'])).toEqual([
      'remember_memory',
      'write_local_memory',
      'read_local_memory',
      'save_agent_learning',
    ])
    expect(capabilityToolNames(['schedule'])).toEqual([
      'create_scheduled_task',
      'list_scheduled_tasks',
      'resolve_scheduled_task',
    ])
    expect(capabilityToolNames(['media'])).not.toContain('send_progress_message')
    // 写作规范不再内嵌进两个技能工具的 description
    for (const name of ['create_client_skill', 'manage_client_skill']) {
      const tool = CLIENT_ACTION_TOOLS.find(
        (item) => item.function.name === name,
      )
      expect(tool?.function.description).not.toContain('frontmatter')
      expect(tool?.function.description).toContain('load_capability')
    }
  })

  // 原常驻工具（interaction / web / weather / list+load_skill）同样渐进披露：
  // 首轮只有 load_capability + finish_turn 完整定义，其余是索引条目，
  // 模型 load 对应 key 后下一轮才带完整 schema。
  const residentPool = [
    'finish_turn',
    'list_capabilities',
    'load_skill',
    'ask_user_choice',
    'request_user_approval',
    'send_progress_message',
    'send_proactive_message',
    'web_search',
    'web_fetch',
    'weather_now',
  ].map(fakeTool)

  async function loadResident(key: string, pool = residentPool) {
    const initial = buildAgentRoundTools([], pool, 0)
    const result = await executeProgressiveTool(
      {
        tool_call_id: `call_load_${key}`,
        name: 'load_capability',
        arguments: JSON.stringify({ key }),
      },
      initial,
      pool,
    )
    const payload = JSON.parse(result?.content ?? '{}') as {
      ok?: boolean
      key?: string
      tools?: unknown[]
    }
    const next = buildAgentRoundTools(
      appendLoadedCapabilityTools(initial, result ? [result] : []),
      pool,
      1,
      result ? extractLoadedCapabilityKeys([result]) : [],
    )
    return { initial, payload, next }
  }

  it('first round keeps only load_capability + finish_turn full schemas', () => {
    const names = buildAgentRoundTools([], residentPool, 0).map(toolNameOf)
    expect(names).toEqual(['load_capability', 'finish_turn'])
  })

  it('load_capability(meta/interaction/web/weather) expands resident tools next round', async () => {
    const meta = await loadResident('meta')
    expect(meta.payload.ok).toBe(true)
    expect(meta.payload.tools).toEqual(['list_capabilities', 'load_skill'])
    expect(meta.next.map(toolNameOf)).toEqual(
      expect.arrayContaining(['load_capability', 'list_capabilities', 'load_skill']),
    )

    const interaction = await loadResident('interaction')
    expect(interaction.payload.ok).toBe(true)
    expect(interaction.next.map(toolNameOf)).toEqual(
      expect.arrayContaining([
        'ask_user_choice',
        'request_user_approval',
        'send_progress_message',
        'send_proactive_message',
      ]),
    )
    expect(interaction.next.map(toolNameOf)).not.toContain('web_search')

    const web = await loadResident('web')
    expect(web.payload.tools).toEqual(['web_search', 'web_fetch'])
    expect(web.next.map(toolNameOf)).toEqual(
      expect.arrayContaining(['web_search', 'web_fetch']),
    )
    expect(web.next.map(toolNameOf)).not.toContain('weather_now')

    const weather = await loadResident('weather')
    expect(weather.payload.tools).toEqual(['weather_now'])
    expect(weather.next.map(toolNameOf)).toContain('weather_now')
    expect(weather.next.map(toolNameOf)).not.toContain('web_search')
  })

  it('refuses to expand web/weather when the available pool lacks them', async () => {
    // 联网查询关闭时可用池不含 web/weather 工具，load 必须明确拒绝，
    // 不能把本地 schema 凭空复活。
    const poolWithoutWeb = residentPool.filter(
      (tool) => !['web_search', 'web_fetch', 'weather_now'].includes(toolNameOf(tool)),
    )
    for (const key of ['web', 'weather']) {
      const { payload, next } = await loadResident(key, poolWithoutWeb)
      expect(payload.ok).toBe(false)
      expect(next.map(toolNameOf)).not.toContain('web_search')
      expect(next.map(toolNameOf)).not.toContain('weather_now')
    }
  })

  it('catalog options include meta/web/weather/interaction index entries', () => {
    const options = capabilityOptions([], residentPool)
    const byKey = new Map(options.map((option) => [option.key, option]))
    expect(byKey.get('meta')?.tools).toEqual(['list_capabilities', 'load_skill'])
    expect(byKey.get('web')?.tools).toEqual(['web_search', 'web_fetch'])
    expect(byKey.get('weather')?.tools).toEqual(['weather_now'])
    expect(byKey.get('interaction')?.tools).toEqual(
      expect.arrayContaining(['ask_user_choice', 'send_progress_message']),
    )
  })

  it('finish_turn still delivers speech when backend adds self-check params', async () => {
    // 自检参数名以服务端为准；前端只取 speech/tone 交付台词，
    // 其余参数不展示、不影响上屏（此处用示例字段验证兼容性）。
    const result = await executeAgentToolCall({
      tool_call_id: 'call_finish',
      name: 'finish_turn',
      arguments: JSON.stringify({
        speech: '好的，先生，已经换好啦',
        actionable: true,
        tools_used: ['adjust_voice'],
        no_tool_reason: '',
      }),
    })
    const payload = JSON.parse(result.content) as {
      ok?: boolean
      delivered?: boolean
      speech?: string
    }
    expect(payload.ok).toBe(true)
    expect(payload.delivered).toBe(true)
    expect(payload.speech).toBe('好的，先生，已经换好啦')
  })

  it('registers the Agent Loop discovery tools without the legacy selector', () => {
    const names = getDialogueToolDefs().map(toolNameOf)

    expect(names).toContain('list_capabilities')
    expect(names).toContain('load_capability')
    expect(names).toContain('load_skill')
    expect(names).not.toContain('select_capability')
  })
})
