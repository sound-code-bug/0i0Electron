/**
 * 渐进式能力目录（progressive disclosure），对齐 Hermes 的 tool_search 三件套。
 *
 * 解决的问题：过去每一轮都把「基础工具 + 已选能力组」的完整 schema 一次性交给模型，
 * 几十个工具、每个几百字描述，既烧 token 又让模型在长清单里挑错。
 *
 * 现在只有三件事：
 *   Level 0  <available_skills>  —— 技能 id + 一句话，进整段会话的 system prompt（不占工具位）
 *   Level 1  list_capabilities   —— 能力组目录，只给 key + 名称 + 一句话
 *   Level 2  load_capability     —— 选中某组后返回该组工具的完整 schema，模型下一轮才看得到
 *   Level 3  load_skill          —— 读取某个技能的完整 SKILL.md 正文
 *
 * 关键约束：本模块只做「目录与展开」，不执行任何工具、不读写磁盘。
 * 真正的执行仍在 agent-tools / capability-groups 里，按名字查表。
 */
import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  CAPABILITY_TOOL_GROUPS,
  capabilityToolDefs,
  capabilityToolNames,
  hasCapabilityGroup,
  localCapabilityKeys,
} from '@/services/capability-groups'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

export const LIST_CAPABILITIES_TOOL_NAME = 'list_capabilities'
export const LOAD_CAPABILITY_TOOL_NAME = 'load_capability'
export const LOAD_SKILL_TOOL_NAME = 'load_skill'

export const PROGRESSIVE_TOOL_NAMES = [
  LIST_CAPABILITIES_TOOL_NAME,
  LOAD_CAPABILITY_TOOL_NAME,
  LOAD_SKILL_TOOL_NAME,
] as const

/** 能力组一句话说明（模型据此决定要不要展开）。 */
const CAPABILITY_SUMMARIES: Record<string, string> = {
  desktop: '直接操作本机鼠标键盘、截屏观察屏幕、控制窗口焦点',
  files: '读写本机文件、搜索目录、列出磁盘',
  system: '系统信息、进程、环境',
  terminal: '在本机或服务器执行命令与脚本',
  wechat_gateway: '读取并发送微信消息',
  memory:
    '本地记忆：remember_memory（记住用户要求记住的事、遗忘/删除记忆）、读写记忆笔记与 Agent 学习记录；'
    + '用户要求记住/别忘了/忘掉/查以前记过的事，先 load_capability(key="memory") 再调用',
  schedule: '创建和管理定时任务',
  skills: '运行技能目录内的脚本、加载本地技能',
  api: '调用 0i0 服务端提供的接口',
  personal: '角色人格（SOUL）、拜访与生活记录',
  media:
    '图片/视频/头像：set_agent_avatar（换头像/恢复默认头像）、generate_image（生成图片）、'
    + 'generate_selfie（角色自拍/发自己的照片）、generate_video（生成视频）、查看素材库（衣柜服装/发型/动作）；'
    + '用户要求换头像/出图/自拍/生成视频，先 load_capability(key="media") 再调用',
  browser:
    '打开网页、读取页面、点击与填表；browser_snapshot 可同时截取侧边浏览器当前画面；web_search / web_fetch 已常驻，可直接用',
  interaction: '向用户请求确认或选择（审批门禁）',
  voice:
    '语音与音色：speak_text（用角色声音发语音/朗读）、adjust_voice（换声音/换音色：年轻一点、少女感、嗲一点、'
    + '语速快慢、恢复默认音色）；用户要求说话/发语音/朗读/调音色，先 load_capability(key="voice") 再调用。'
    + '发语音/试听必须带感情：emotion+intensity 必传（由你按情境决定，如开心/撒娇/委屈/温柔/兴奋/平静），expression 与 emotion 一致，文本带感情演绎不要平读；少女/亲昵人设嗲一点、亲昵一点',
}

const CAPABILITY_LABELS: Record<string, string> = {
  desktop: '桌面控制',
  files: '文件读写',
  system: '系统信息',
  terminal: '命令与脚本',
  wechat_gateway: '微信网关',
  memory: '本地记忆',
  schedule: '定时任务',
  skills: '技能脚本',
  api: '服务端接口',
  personal: '人格与生活',
  media: '图片、视频、头像与素材',
  browser: '浏览器',
  interaction: '用户交互',
  voice: '语音与音色',
}

/**
 * 会话开始就要摆在桌面上的工具：只有 interaction（向用户确认/选择）。
 * speak_text / adjust_voice / set_agent_avatar 等业务工具非常驻，
 * 分别留在 voice / media 能力组内，由大模型按能力索引与目录描述
 * 自己 load_capability 取用；前端不做关键词意图判断、不替模型选组。
 * 首轮模型靠 LIST/LOAD 工具描述与能力索引就知道该取哪个 key，
 * 不需要先猜、也不允许因为「当前没看到工具」就拒绝用户。
 */
const ALWAYS_ON_CAPABILITIES = new Set(['interaction'])

interface ToolDefLike {
  type?: string
  function?: { name?: string; description?: string }
}

interface CapabilityOption {
  key: string
  label: string
  summary: string
  tools: string[]
  loaded: boolean
}

function toolNameOf(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '').trim() : ''
}

/** 本轮请求里已经带上的工具名集合。 */
export function loadedToolNames(tools: unknown[]): Set<string> {
  const names = new Set<string>()
  for (const tool of tools || []) {
    const name = toolNameOf(tool)
    if (name) names.add(name)
  }
  return names
}

/** 目录里应该出现的能力组：去掉已常驻/已展开的。 */
export function capabilityOptions(
  currentTools: unknown[],
  availableTools: unknown[] = currentTools,
): CapabilityOption[] {
  const loaded = loadedToolNames(currentTools)
  const available = loadedToolNames(availableTools)
  const options: CapabilityOption[] = []
  for (const key of Object.keys(CAPABILITY_TOOL_GROUPS)) {
    const names = capabilityToolNames([key])
    const usable = names.filter((name) => available.has(name))
    if (usable.length === 0) continue
    const isLoaded = usable.every((name) => loaded.has(name))
    options.push({
      key,
      label: CAPABILITY_LABELS[key] ?? key,
      summary: CAPABILITY_SUMMARIES[key] ?? '',
      tools: Array.from(new Set(usable)),
      loaded: isLoaded,
    })
  }
  return options
}

export const LIST_CAPABILITIES_TOOL = {
  type: 'function',
  function: {
    name: LIST_CAPABILITIES_TOOL_NAME,
    description:
      '列出本机还有哪些能力组及每组包含的工具与触发场景（只返回目录，不含参数）。'
      + '工作流：当前工具里没有能完成用户要求的工具时，先 list_capabilities 看目录，'
      + '再 load_capability(key) 展开对应组，下一轮实际调用组内工具；没展开前不得以「没有这个功能/做不到」拒绝。'
      + '常用 key：voice=speak_text 发语音/朗读 + adjust_voice 换声音/调音色（年轻一点/嗲一点/语速/恢复默认，发语音必带 emotion+intensity 感情、expression 与之一致、不要平读）；'
      + 'media=set_agent_avatar 换头像 + generate_image/generate_selfie 出图 + generate_video 生成视频 + 素材库；'
      + 'memory=remember_memory 记住/遗忘 + 记忆笔记；其余还有 files/desktop/browser/terminal/schedule 等。'
      + '已经知道 key 时可跳过本工具，直接 load_capability。',
    parameters: {
      type: 'object',
      properties: {
        keyword: {
          type: 'string',
          description: '可选：按关键词过滤能力组，例如「语音」「头像」「文件」「浏览器」；不确定就不要传，拿全目录',
        },
      },
      required: [],
    },
  },
} as const

export const LOAD_CAPABILITY_TOOL = {
  type: 'function',
  function: {
    name: LOAD_CAPABILITY_TOOL_NAME,
    description:
      '展开一个能力组，拿到该组工具的完整参数；展开后下一轮必须实际调用组内工具完成用户要求，'
      + '不要只展开不调用、也不要展开后改口拒绝。key 取自能力索引或 list_capabilities 的返回，例如：'
      + '用户要你说话/发语音/朗读/换声音/调音色（年轻一点/嗲一点/语速/恢复默认）→ key="voice"，下一轮调用 speak_text 或 adjust_voice（必带 emotion+intensity，expression 与 emotion 一致，带感情演绎不要平读）；'
      + '用户要换头像/出图/自拍/生成视频/看素材库 → key="media"，下一轮调用 set_agent_avatar / generate_image / generate_selfie / generate_video；'
      + '用户要记住/忘掉/查记忆 → key="memory"，下一轮调用 remember_memory 等记忆工具。'
      + '当前没看到某个业务工具，只说明它还没展开，不代表没有这个能力。',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: '能力组 key，例如 voice（语音/音色）/ media（头像/图片/视频）/ memory（记住/遗忘）/ files / browser / desktop',
        },
      },
      required: ['key'],
    },
  },
} as const

const singleSkillId = /^[^,，、;；|\u0000-\u001f\u007f]+$/

function isSkillId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 &&
    value === value.trim() && singleSkillId.test(value)
}

export const LOAD_SKILL_TOOL = {
  type: 'function',
  function: {
    name: LOAD_SKILL_TOOL_NAME,
    description:
      '当前请求明确匹配技能时，读取当前用户已启用的技能正文 SKILL.md 或其子文档。'
      + '每次只传一个 skill_id；匹配多个技能时分别发起多个原生 load_skill 调用，可在同轮提交。'
      + '不要传数组、拼接 ID 或使用插件 ID。加载只提供操作指引，不执行任务或授予权限；'
      + '按成功返回的指引操作，需要未展开的工具时先调用 load_capability，下一轮调用获准的业务工具并核对结果。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        skill_id: {
          type: 'string',
          minLength: 1,
          maxLength: 160,
          pattern: singleSkillId.source,
          description: '技能目录中 kind 为 skill 的单个完整 id',
        },
        path: {
          type: 'string',
          description:
            '可选：技能目录内的相对路径，例如 references/forms.md。不传则读取 SKILL.md 正文。',
          minLength: 1,
        },
      },
      required: ['skill_id'],
    },
  },
} as const

/**
 * 这两项是真正的后台联网工具，不属于任何本地能力组。
 * 它们是否出现由上层工具集决定（例如「联网查询」开关关闭时会被剔除），
 * 这里只做透传，避免渐进式收口时把现有工具凭空加回来。
 */
const PASSTHROUGH_TOOL_NAMES = new Set([
  'web_search',
  'web_fetch',
  // 天气同样不属于任何本地能力组：城市参数由模型判断，工具本身只是取值。
  'weather_now',
])

/**
 * 组装本轮要下发的工具列表。
 *
 * - 常驻组（interaction）始终在场
 * - 已选中/已展开组的工具真实 schema 在场
 * - 三个元工具始终在场，负责「还有什么、展开哪组、读哪个技能」
 * - 上层已经下发的联网工具按实际存在情况透传
 *
 * 返回里不带任何未展开工具的 schema —— 这正是渐进式的意义。
 */
export function buildProgressiveTools(options: {
  selectedCapabilityKeys: string[]
  /** 历史轮次里模型已经 load_capability 过的组，调用方负责跨轮保持。 */
  expandedCapabilityKeys: string[]
  /** 会话策略：只要元工具 + 常驻组，不要任何完整能力组。 */
  metaOnly?: boolean
  /** 本轮上层已经下发的工具，用于透传 web_search / web_fetch。 */
  availableTools?: unknown[]
  /** 本机权限允许的完整工具集；展开组时只能从这里恢复 schema。 */
  allowedTools?: unknown[]
}): unknown[] {
  const keywords = (options.metaOnly ? [] : options.selectedCapabilityKeys)
    .concat(options.expandedCapabilityKeys)
  const keys = new Set<string>(keywords.concat(Array.from(ALWAYS_ON_CAPABILITIES)))
  for (const key of keywords) {
    const names = capabilityToolNames([key])
    if (names.length === 0) {
      throw new Error(`progressive-catalog: 未知能力组 ${key}，本机没有对应工具`)
    }
  }
  const available = options.availableTools ?? []
  const passthrough = available.filter((tool) =>
    PASSTHROUGH_TOOL_NAMES.has(toolNameOf(tool)),
  )
  const allowedNames = options.allowedTools
    ? loadedToolNames(options.allowedTools)
    : null
  // 已展开组的工具不再按 allowedTools 二次过滤：load_capability 执行时
  // 已经用 availableTools 做过权限过滤，展开成功即代表本机允许执行。
  // 再过滤一次会在 available 池与展开结果不一致时把整组丢掉
  // （实测 voice 组展开后下一轮只剩元工具）。未展开的常驻/选中组
  // 仍按 allowedTools 过滤，权限口径不变。
  const expandedDefs = capabilityToolDefs(options.expandedCapabilityKeys)
  const otherKeys = [...keys].filter(
    (key) => !options.expandedCapabilityKeys.includes(key),
  )
  const defs = [
    ...expandedDefs,
    ...capabilityToolDefs(otherKeys).filter(
      (tool) => !allowedNames || allowedNames.has(toolNameOf(tool)),
    ),
    ...passthrough,
  ]
  const meta = [LIST_CAPABILITIES_TOOL, LOAD_CAPABILITY_TOOL, LOAD_SKILL_TOOL]
  const seen = new Set<string>()
  const merged: unknown[] = []
  for (const tool of [...defs, ...meta]) {
    const name = toolNameOf(tool)
    if (!name || seen.has(name)) continue
    seen.add(name)
    merged.push(tool)
  }
  return merged
}

function done(payload: Record<string, unknown>): ToolResultPayload {
  return {
    tool_call_id: '',
    name: '',
    arguments: '{}',
    content: JSON.stringify(payload),
  }
}

/**
 * 执行三个元工具。返回 null 表示「不是元工具」，调用方继续走既有执行链。
 */
export async function executeProgressiveTool(
  call: { tool_call_id: string; name: string; arguments: string },
  currentTools: unknown[],
  availableTools: unknown[] = currentTools,
): Promise<ToolResultPayload | null> {
  if (
    call.name !== LIST_CAPABILITIES_TOOL_NAME &&
    call.name !== LOAD_CAPABILITY_TOOL_NAME &&
    call.name !== LOAD_SKILL_TOOL_NAME
  ) {
    return null
  }
  const finish = (payload: Record<string, unknown>): ToolResultPayload => ({
    ...done(payload),
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
  })

  let args: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(call.arguments || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>
    }
  } catch {
    return finish({ ok: false, error: '工具参数不是合法 JSON' })
  }

  if (call.name === LIST_CAPABILITIES_TOOL_NAME) {
    const keyword = String(args.keyword ?? '').trim()
    const options = capabilityOptions(currentTools, availableTools).filter((option) =>
      keyword
        ? option.label.includes(keyword) ||
          option.summary.includes(keyword) ||
          option.key.includes(keyword)
        : true,
    )
    return finish({
      ok: true,
      capabilities: options,
      note: '已展开的组会标 loaded: true。要使用某组的工具，先 load_capability(key) 展开，下一轮实际调用组内工具；没展开前不得拒绝用户的要求。',
    })
  }

  if (call.name === LOAD_CAPABILITY_TOOL_NAME) {
    const key = String(args.key ?? '').trim()
    if (!key || !hasCapabilityGroup(key)) {
      return finish({
        ok: false,
        error: `未知能力组：${key || '(空)'}`,
        capabilities: localCapabilityKeys(),
      })
    }
    // 展开只负责把 schema 交给模型，不等于授权执行：真正的权限门禁在
    // agent-tools 执行分发处。实测 availableTools 池会因角色权限存储
    // 与工具目录不一致而缺 voice/media 工具，这里再按 available 过滤
    // 会把整组滤空、返回 ok:false，展开状态随之被丢弃，模型陷入
    // list/load 循环却永远拿不到工具。因此展开返回组内全部 schema，
    // 执行时再按权限拦截并给出明确拒绝结果。
    const defs = capabilityToolDefs([key])
    if (defs.length === 0) {
      const availableKeys = capabilityOptions(currentTools, availableTools)
        .map((option) => option.key)
      return finish({
        ok: false,
        error: `能力组 ${key} 在当前本机权限内没有可执行工具`,
        capabilities: availableKeys,
      })
    }
    return finish({
      ok: true,
      key,
      label: CAPABILITY_LABELS[key] ?? key,
      note: '本组工具已展开，下一轮工具列表里会出现它们；下一轮必须实际调用其中能完成用户要求的工具，不要只展开不调用。',
      tools: defs,
    })
  }

  // LOAD_SKILL_TOOL_NAME
  const skillId = args.skill_id
  if (
    Object.keys(args).some((key) => key !== 'skill_id' && key !== 'path') ||
    !isSkillId(skillId)
  ) {
    return finish({ ok: false, error: '每次只能传一个有效的字符串 skill_id 和可选的 path' })
  }
  const relative = args.path
  if (relative !== undefined && (
    typeof relative !== 'string' || !relative || relative !== relative.trim() ||
    /[:\u0000-\u001f\u007f]/.test(relative) ||
    relative.split(/[\\/]/).some((part) => !part || /[. ]$/.test(part))
  )) {
    return finish({ ok: false, error: 'path 必须是技能目录内的非空相对路径' })
  }
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  const userUid = getActiveSkillUserUid()
  if (!api?.getRegistry || !api.loadRegistrySkill || !userUid) {
    return finish({ ok: false, error: '本地技能注册表仅在桌面客户端可用' })
  }
  try {
    // 轮次目录可缓存，实际读取正文和子文档前必须重新核对归属与可用性。
    const registry = await api.getRegistry(userUid)
    if (!registry.ok || registry.data?.ownerUid !== userUid || getActiveSkillUserUid() !== userUid) {
      return finish({ ok: false, error: '无法确认当前用户的技能注册表' })
    }
    const entry = registry.data.entries.find((item) => item.id === skillId)
    if (
      entry?.kind !== 'skill' || entry.status !== 'available' ||
      ('enabled' in entry && entry.enabled !== true)
    ) {
      return finish({ ok: false, error: '该 skill_id 不是当前用户可用的技能' })
    }
    if (relative) {
      if (!api.readSkillResource) {
        return finish({ ok: false, error: '当前客户端不支持读取技能子文件' })
      }
      const result = await api.readSkillResource(skillId, relative, userUid)
      if (getActiveSkillUserUid() !== userUid) return finish({ ok: false, error: '当前用户已切换' })
      if (!result.ok || typeof result.data?.content !== 'string' || result.data.path !== relative.replace(/\\/g, '/')) {
        return finish({ ok: false, error: result.error || '读取技能文件失败' })
      }
      return finish({ ok: true, id: skillId, path: result.data.path, content: result.data.content, truncated: result.data.truncated })
    }
    const result = await api.loadRegistrySkill(skillId, userUid)
    if (getActiveSkillUserUid() !== userUid) return finish({ ok: false, error: '当前用户已切换' })
    const skill = result.data
    if (
      !result.ok || skill?.id !== skillId || skill.kind !== 'skill' ||
      skill.status !== 'available' || ('enabled' in skill && skill.enabled !== true) ||
      typeof skill.content !== 'string' || !skill.content.trim()
    ) {
      return finish({ ok: false, error: result.error || '读取技能失败' })
    }
    return finish({
      ok: true,
      id: skill.id,
      name: skill.name,
      description: skill.desc,
      path: skill.path,
      directory: skill.directory,
      resources: skill.resources,
      content: skill.content,
    })
  } catch (error) {
    return finish({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

export interface LocalSkillCandidate {
  id: string
  name: string
  description: string
  kind: 'skill' | 'plugin'
}

/**
 * 把本地注册表整理成发给后端模型的封闭候选集。
 *
 * 客户端只负责报告“本机有什么”，不判断本轮该用哪一个；是否加载正文、
 * 选择哪个插件能力组，统一交给后端模型根据名称和描述判断。
 */
export function buildAvailableSkillCandidates(
  entries: Array<{
    id: string
    name: string
    desc?: string
    kind?: string
    status?: string
    enabled?: boolean
  }>,
  descLimit = 1000,
): LocalSkillCandidate[] {
  const seen = new Set<string>()
  const candidates: LocalSkillCandidate[] = []
  for (const entry of entries || []) {
    const id = entry?.id
    const name = String(entry?.name ?? '').trim().slice(0, 200)
    if (
      !isSkillId(id) ||
      !name ||
      ('enabled' in entry && entry.enabled !== true) ||
      (entry.kind !== 'skill' && entry.kind !== 'plugin') ||
      entry.status !== 'available' ||
      seen.has(id)
    ) {
      continue
    }
    seen.add(id)
    const description = String(entry.desc ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, descLimit)
    candidates.push({
      id,
      name,
      description,
      kind: entry.kind === 'plugin' ? 'plugin' : 'skill',
    })
    if (candidates.length >= 100) break
  }
  return candidates
}

/**
 * 把技能注册表写成 <available_skills> 块，进 system prompt。
 *
 * 与工具目录不同，这一块每轮都要带：它的体量只有 id + 一句话，
 * 却是模型「知道自己会什么」的全部依据。返回空串表示没有可用技能。
 */
export function buildAvailableSkillsBlock(
  entries: Array<{ id: string; name: string; desc?: string; kind?: string; status?: string }>,
  descLimit = 120,
): string {
  const rows = buildAvailableSkillCandidates(entries, descLimit).map((entry) => {
    const label = entry.kind === 'plugin' ? '插件' : '技能'
    return `- ${entry.id} [${label}]: ${entry.name}`
      + (entry.description ? ` — ${entry.description}` : '')
  })
  if (rows.length === 0) return ''
  return [
    '<available_skills>',
    '以下是用户在本机安装的技能。只有当前请求明确匹配某一项时，才用 load_skill 读取它的完整正文，然后严格按正文执行；不要凭名字猜能力。',
    ...rows,
    '</available_skills>',
  ].join('\n')
}
