/**
 * 渐进式能力目录（progressive disclosure），对齐 Hermes 的 tool_search 三件套。
 *
 * 解决的问题：过去每一轮都把「基础工具 + 已选能力组」的完整 schema 一次性交给模型，
 * 几十个工具、每个几百字描述，既烧 token 又让模型在长清单里挑错。
 *
 * 现在只有三件事：
 *   Level 0  <available_skills>  —— 技能 id + 一句话，进整段会话的 system prompt（不占工具位）
 *   Level 1  load_capability     —— 首轮唯一完整下发的本地工具（外加后端下发的
 *                                  finish_turn）；它的描述里带全部工具的索引
 *                                  （名称 + 一句话 + 所属 key），常驻工具也不例外
 *   Level 2  load_capability(key)—— 选中某组后只返回 {ok,key,tools:[工具名]}，
 *                                  完整 schema 由本地按 key 接回下一轮请求（不内嵌进结果）；
 *                                  list_capabilities 在 directory 组、load_skill
 *                                  在 skills 组，interaction_* / proactive /
 *                                  web / weather 是各自的细粒度小组
 *   Level 3  load_skill          —— 读取某个技能的完整 SKILL.md 正文（先展开 skills 组）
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
  normalizeCapabilityKey,
} from '@/services/capability-groups'
import { SKILL_AUTHORING_GUIDELINES } from '@/services/skill-distill'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

export const LIST_CAPABILITIES_TOOL_NAME = 'list_capabilities'
export const LOAD_CAPABILITY_TOOL_NAME = 'load_capability'
export const LOAD_SKILL_TOOL_NAME = 'load_skill'

/**
 * 统一 canonical key（与后端 ProgressiveToolExposure::RESIDENT_CAPABILITY_GROUPS、
 * 小程序 chat-tools.uts 三处一致，细粒度、模型按索引一句话选组）：
 *   directory = list_capabilities（只查目录）
 *   skills    = load_skill + run_skill_script / create_client_skill /
 *               manage_client_skill（读技能正文与技能脚本/管理同组）
 *   interaction_ask / interaction_approval / interaction_progress /
 *   proactive = 选择 / 审批 / 进度 / 主动消息，各自单工具组
 *   web / weather / api / desktop_peek / self_tools / task_plan 同后端。
 * directory 与 load_skill 的定义在本模块（进 capability-groups 会循环
 * 导入），由 expandedCapabilityToolDefs 统一解析；skills 的其余工具在
 * capability-groups。旧 key meta / interaction 只作别名兼容，展开成
 * 多个 canonical key（见 normalizeLoadableCapabilityKeys），索引与目录
 * 里不再教模型用旧 key。
 */
export const DIRECTORY_CAPABILITY_KEY = 'directory'
/** @deprecated 旧别名：meta = directory + skills，仅兼容历史调用/模型旧习惯。 */
export const META_CAPABILITY_KEY = 'meta'
/** 后端定义/注册表补齐的组：本机无 schema，load 后由后端下一轮注入。 */
const BACKEND_ONLY_GROUPS: Record<string, string[]> = {
  desktop_peek: ['desktop_peek'],
  self_tools: ['create_client_tool'],
  task_plan: ['create_task_plan'],
}

export const PROGRESSIVE_TOOL_NAMES = [
  LIST_CAPABILITIES_TOOL_NAME,
  LOAD_CAPABILITY_TOOL_NAME,
  LOAD_SKILL_TOOL_NAME,
] as const

/** 能力组一句话说明（模型据此决定要不要展开）。 */
const CAPABILITY_SUMMARIES: Record<string, string> = {
  desktop: '直接操作本机鼠标键盘、截屏观察屏幕、控制窗口焦点；camera_look 调用摄像头看用户/当前环境',
  files: '读写本机文件、搜索目录、列出磁盘',
  system: '系统信息、进程、环境',
  terminal: '在本机或服务器执行命令与脚本',
  wechat_gateway: '读取并发送微信消息',
  memory:
    '本地记忆：remember_memory（记住用户要求记住的事、遗忘/删除记忆）、读写记忆笔记与 Agent 学习记录；'
    + '用户要求记住/别忘了/忘掉/查以前记过的事，先 load_capability(key="memory") 再调用',
  schedule: '创建和管理定时任务：create_scheduled_task / list_scheduled_tasks / resolve_scheduled_task',
  skills: '读取技能正文（load_skill）、运行技能目录内的脚本（run_skill_script）、创建/修改/删除自己沉淀的技能（create_client_skill / manage_client_skill）',
  api: '调用 0i0 服务端提供的接口',
  personal: '角色人格（SOUL）、拜访与生活记录',
  media:
    '图片/视频/头像：set_agent_avatar（换头像/恢复默认头像）、generate_image（生成图片）、'
    + 'generate_selfie（角色自拍/发自己的照片）、generate_video（生成视频）、查看素材库（衣柜服装/发型/动作）；'
    + '用户要求换头像/出图/自拍/生成视频，先 load_capability(key="media") 再调用',
  browser:
    '打开网页、读取页面、点击与填表；browser_snapshot 可同时截取侧边浏览器当前画面；只查公开网页内容用 web 组（web_search / web_fetch），不要为读一篇文章开浏览器',
  web: '联网搜索（web_search）与读取公开网页正文（web_fetch），不打开浏览器',
  weather: '查询城市实时天气与未来三天预报（weather_now）',
  interaction_ask: '让用户在多个方案中选择（ask_user_choice）',
  interaction_approval: '执行有副作用的操作前请求用户审批（request_user_approval）',
  interaction_progress: '发送阶段进度消息（send_progress_message）',
  proactive: '主动给用户发一条消息（send_proactive_message）',
  directory: '能力目录（list_capabilities），索引拿不准时查',
  desktop_peek: '只读看一眼前台窗口与截图（desktop_peek，会话授权后可用）',
  self_tools: '缺现成工具时自建专用工具（create_client_tool）',
  task_plan: '为复杂多步任务建计划并分步推进（create_task_plan）',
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
  web: '联网查询',
  weather: '天气',
  interaction_ask: '向用户提问选择',
  interaction_approval: '请求用户审批',
  interaction_progress: '阶段进度播报',
  proactive: '主动消息',
  directory: '能力目录查询',
  desktop_peek: '只读屏幕感知',
  self_tools: '自建工具',
  task_plan: '任务计划',
  voice: '语音与音色',
}

/**
 * 首轮完整下发的只有 load_capability（外加后端下发的 finish_turn，
 * 见 buildProgressiveTools 的透传）。原常驻的 interaction_*、web_search /
 * web_fetch、weather_now 与元工具 list_capabilities / load_skill 全部
 * 改为索引条目：名称 + 一句话写在 load_capability 的描述里，模型选中
 * 后 load_capability(key) 展开，完整 schema 下一轮才注入；展开状态
 * 不跨用户回合。前端不做关键词意图判断、不替模型选组；模型靠索引
 * 就知道该取哪个 key，不允许因为「当前没看到工具」就拒绝用户。
 */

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

/** 目录里应该出现的能力组（含 directory/web/weather/interaction_*），已展开的标 loaded。 */
export function capabilityOptions(
  currentTools: unknown[],
  availableTools: unknown[] = currentTools,
): CapabilityOption[] {
  const loaded = loadedToolNames(currentTools)
  const available = loadedToolNames(availableTools)
  const options: CapabilityOption[] = []
  for (const key of Object.keys(CAPABILITY_TOOL_GROUPS)) {
    const names = capabilityToolNames([key])
    // skills 组的 load_skill 定义在本模块，不在 capability-groups 里。
    if (key === 'skills') names.push(LOAD_SKILL_TOOL_NAME)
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
  // directory 组与后端补齐组不在 CAPABILITY_TOOL_GROUPS 里，单独补进
  // 目录：可用池里有对应工具才列，避免凭空宣告。
  const extraGroups: Array<[string, string[]]> = [
    [DIRECTORY_CAPABILITY_KEY, [LIST_CAPABILITIES_TOOL_NAME]],
    ...Object.entries(BACKEND_ONLY_GROUPS),
  ]
  for (const [key, names] of extraGroups) {
    const usable = names.filter((name) => available.has(name))
    if (usable.length === 0) continue
    options.push({
      key,
      label: CAPABILITY_LABELS[key] ?? key,
      summary: CAPABILITY_SUMMARIES[key] ?? '',
      tools: usable,
      loaded: usable.every((name) => loaded.has(name)),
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
      + '工作流：索引里拿不准该展开哪组时，先 list_capabilities 看目录，'
      + '再 load_capability(key) 展开对应组，下一轮实际调用组内工具；没展开前不得以「没有这个功能/做不到」拒绝。'
      + '常用 key：directory=list_capabilities 目录；skills=load_skill 读技能正文+技能脚本/管理；interaction_ask=ask_user_choice 选择；interaction_approval=request_user_approval 审批；interaction_progress=send_progress_message 进度；proactive=send_proactive_message 主动消息；voice=speak_text 发语音/朗读 + adjust_voice 换声音/调音色（年轻一点/嗲一点/语速/恢复默认，发语音必带 emotion+intensity 感情、expression 与之一致、不要平读）；'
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
      '展开一个能力组，该组工具的完整参数会在下一轮工具列表里出现；展开后下一轮必须实际调用组内工具完成用户要求，'
      + '不要只展开不调用、也不要展开后改口拒绝。首轮只有本工具与 finish_turn（收尾交付，直接用）是完整定义，'
      + '其余工具都在下面的索引里（名称：一句话，所属 key），需要哪个先 load 对应 key，下一轮再调用；'
      + '当前没看到某个工具的完整参数，只说明它还没展开，不代表没有这个能力，不得以「没有这个功能/做不到」拒绝。'
      + '索引：directory 组 = list_capabilities 列能力目录；skills 组 = load_skill 读技能正文、运行/创建/管理技能；'
      + 'interaction_ask 组 = ask_user_choice 让用户在方案中选择；interaction_approval 组 = request_user_approval 执行前请求审批；interaction_progress 组 = send_progress_message 发阶段进度；proactive 组 = send_proactive_message 主动发消息；'
      + 'web 组 = web_search 联网搜索最新信息、web_fetch 读取公开网页正文；weather 组 = weather_now 查城市天气与预报；api 组 = call_api 查/改应用内数据；desktop_peek 组 = 只读看前台窗口与截图；self_tools 组 = create_client_tool 自建工具；task_plan 组 = create_task_plan 建任务计划；'
      + 'voice 组 = speak_text 发语音/朗读、adjust_voice 换声音/调音色（年轻一点/嗲一点/语速/恢复默认，发语音必带 emotion+intensity，expression 与 emotion 一致，带感情演绎不要平读）；'
      + 'media 组 = set_agent_avatar 换头像、generate_image/generate_selfie 出图、generate_video 生成视频、素材库；'
      + 'memory 组 = remember_memory 记住/忘掉、记忆笔记与学习记录；其余组还有 desktop/files/system/terminal/browser/schedule/skills/api/personal/wechat_gateway，'
      + '拿不准时先展开 directory 组用 list_capabilities 看目录。',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: '能力组 key，例如 directory（目录）/ skills（技能正文/脚本）/ interaction_ask（选择）/ interaction_approval（审批）/ interaction_progress（进度）/ proactive（主动消息）/ web（搜索/读网页）/ weather（天气）/ api / voice（语音/音色）/ media（头像/图片/视频）/ memory（记住/遗忘）/ files / browser / desktop',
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
 * 旧 key 别名 -> canonical key 列表（与后端 KEY_ALIASES、小程序同口径）。
 * meta / interaction 原来各含多个工具，拆细后一个旧 key 展开成多组，
 * 历史会话与模型旧习惯传旧 key 仍能拿到全部工具，不丢功能。
 */
const CAPABILITY_KEY_ALIAS_EXPANSIONS: Record<string, string[]> = {
  meta: [DIRECTORY_CAPABILITY_KEY, 'skills'],
  catalog: [DIRECTORY_CAPABILITY_KEY],
  list_capabilities: [DIRECTORY_CAPABILITY_KEY],
  load_skill: ['skills'],
  interaction: [
    'interaction_ask',
    'interaction_approval',
    'interaction_progress',
    'proactive',
  ],
  ask_user_choice: ['interaction_ask'],
  request_user_approval: ['interaction_approval'],
  send_progress_message: ['interaction_progress'],
  send_proactive_message: ['proactive'],
  proactive_message: ['proactive'],
  call_api: ['api'],
  create_client_tool: ['self_tools'],
  create_task_plan: ['task_plan'],
}

/** 把模型传的 key 归一化成 canonical key 列表（旧别名展开成多组）。 */
export function normalizeLoadableCapabilityKeys(raw: unknown): string[] {
  const key = String(raw ?? '').trim().toLowerCase()
  if (!key) return []
  const expanded = CAPABILITY_KEY_ALIAS_EXPANSIONS[key]
  if (expanded) return [...expanded]
  if (key === DIRECTORY_CAPABILITY_KEY || BACKEND_ONLY_GROUPS[key]) return [key]
  return [normalizeCapabilityKey(key)]
}

/**
 * 单 key 归一化（兼容旧调用）：多组别名原样返回 meta/interaction，
 * 由 expandedCapabilityToolDefs / buildProgressiveTools 再展开；
 * 其余返回唯一 canonical key。
 */
export function normalizeLoadableCapabilityKey(raw: unknown): string {
  const key = String(raw ?? '').trim().toLowerCase()
  if (key === META_CAPABILITY_KEY || key === 'interaction') return key
  return normalizeLoadableCapabilityKeys(key)[0] ?? ''
}

/** 本机可展开的全部 canonical key，用于目录与错误提示。 */
export function loadableCapabilityKeys(): string[] {
  return [
    ...localCapabilityKeys(),
    DIRECTORY_CAPABILITY_KEY,
    ...Object.keys(BACKEND_ONLY_GROUPS),
  ]
}

/** canonical key 是否本机/后端可展开（directory/skills/后端补齐组含在内）。 */
export function isLoadableCapabilityKey(key: string): boolean {
  return (
    key === DIRECTORY_CAPABILITY_KEY ||
    Boolean(BACKEND_ONLY_GROUPS[key]) ||
    hasCapabilityGroup(key)
  )
}

/**
 * 按已展开 key 取完整 schema：directory 的 list_capabilities 与
 * skills 的 load_skill 取本模块定义，其余组取 capability-groups 真源；
 * desktop_peek/self_tools/task_plan 本机无定义，由后端注册表下一轮
 * 补齐（这里只回工具名，见 expandedCapabilityToolNames）。
 * buildProgressiveTools 与 appendLoadedCapabilityTools 共用这一处解析。
 */
export function expandedCapabilityToolDefs(keys: string[]): unknown[] {
  const canonical = Array.from(
    new Set(keys.flatMap((key) => normalizeLoadableCapabilityKeys(key))),
  )
  const defs: unknown[] = []
  const seen = new Set<string>()
  const push = (tool: unknown) => {
    const name = toolNameOf(tool)
    if (!name || seen.has(name)) return
    seen.add(name)
    defs.push(tool)
  }
  if (canonical.includes(DIRECTORY_CAPABILITY_KEY)) push(LIST_CAPABILITIES_TOOL)
  if (canonical.includes('skills')) push(LOAD_SKILL_TOOL)
  for (const tool of capabilityToolDefs(
    canonical.filter(
      (key) => key !== DIRECTORY_CAPABILITY_KEY && !BACKEND_ONLY_GROUPS[key],
    ),
  )) {
    push(tool)
  }
  return defs
}

/** 已展开 key 对应的工具名（load_capability 结果只回名字，不内嵌 schema）。 */
export function expandedCapabilityToolNames(keys: string[]): string[] {
  const names = expandedCapabilityToolDefs(keys).map(toolNameOf).filter(Boolean)
  const canonical = keys.flatMap((key) => normalizeLoadableCapabilityKeys(key))
  for (const key of canonical) {
    for (const name of BACKEND_ONLY_GROUPS[key] ?? []) {
      if (!names.includes(name)) names.push(name)
    }
  }
  return names
}

/**
 * finish_turn 的完整定义由后端下发（参数含后端自检字段，前端不复制
 * 一份 schema 免得漂移）。它与 load_capability 是首轮仅有的完整定义：
 * 可用池里有就透传，没有也不凭空造——后端会在请求侧补上。
 */
const FINISH_TURN_TOOL_NAME = 'finish_turn'

/**
 * 组装本轮要下发的工具列表。
 *
 * - 首轮（无展开）：只有 load_capability + finish_turn（池里有时）完整定义，
 *   其余工具只以索引条目出现在 load_capability 描述里
 * - 已选中/已展开组的工具真实 schema 在场（interaction_* / web / weather /
 *   directory / skills 与业务组同口径，展开不跨用户回合，由调用方清零）
 * - 返回里不带任何未展开工具的 schema —— 这正是渐进式的意义
 */
export function buildProgressiveTools(options: {
  selectedCapabilityKeys: string[]
  /**
   * 本用户回合内模型已经 load_capability 过的组（extractLoadedCapabilityKeys
   * 为权威来源）。跨用户回合必须清零：新一轮用户发言从空集合开始，
   * 模型需要哪组再自己 load，不把上一回合展开的 schema 一直带下去。
   */
  expandedCapabilityKeys: string[]
  /** 会话策略：只要 load_capability（+finish_turn 透传），不要选中组。 */
  metaOnly?: boolean
  /** 本轮上层已经下发的工具，用于透传 finish_turn。 */
  availableTools?: unknown[]
  /** 本机权限允许的完整工具集；选中组时只能从这里恢复 schema。 */
  allowedTools?: unknown[]
}): unknown[] {
  const selected = options.metaOnly ? [] : options.selectedCapabilityKeys
  const expanded = options.expandedCapabilityKeys
  for (const key of [...selected, ...expanded]) {
    if (expandedCapabilityToolNames([key]).length === 0) {
      throw new Error(`progressive-catalog: 未知能力组 ${key}，本机没有对应工具`)
    }
  }
  const available = options.availableTools ?? []
  const finishTurn = available.filter(
    (tool) => toolNameOf(tool) === FINISH_TURN_TOOL_NAME,
  )
  const allowedNames = options.allowedTools
    ? loadedToolNames(options.allowedTools)
    : null
  // 已展开组的工具不再按 allowedTools 二次过滤：load_capability 执行时
  // 已经做过可用性判断，展开成功即代表本机允许执行。再过滤一次会在
  // available 池与展开结果不一致时把整组丢掉（实测 voice 组展开后
  // 下一轮只剩元工具）。未展开的选中组仍按 allowedTools 过滤。
  const expandedKeys = new Set(
    expanded.flatMap((key) => normalizeLoadableCapabilityKeys(key)),
  )
  const otherKeys = selected.filter(
    (key) =>
      !normalizeLoadableCapabilityKeys(key).every((k) => expandedKeys.has(k)),
  )
  const defs = [
    ...expandedCapabilityToolDefs(expanded),
    ...expandedCapabilityToolDefs(otherKeys).filter(
      (tool) => !allowedNames || allowedNames.has(toolNameOf(tool)),
    ),
  ]
  const seen = new Set<string>()
  const merged: unknown[] = []
  for (const tool of [LOAD_CAPABILITY_TOOL, ...finishTurn, ...defs]) {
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
  availableTools?: unknown[],
): Promise<ToolResultPayload | null> {
  // availableTools 显式传入时是权限/开关过滤后的可用池（联网关闭时
  // 不含 web/weather 工具）；未传时退回本轮工具集，只用于目录标注，
  // 不据此拒绝展开（首轮工具集里本来就只有 load_capability）。
  const available = availableTools ?? currentTools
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
    const options = capabilityOptions(currentTools, available).filter((option) =>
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
    const canonicalKeys = normalizeLoadableCapabilityKeys(key)
    // 结果 key：单组回 canonical，旧别名 meta/interaction 原样回，
    // 前端展开状态与后端过滤都按别名表再展开成多组，不丢工具。
    const canonicalKey =
      canonicalKeys.length === 1 ? canonicalKeys[0] : key.toLowerCase()
    if (
      canonicalKeys.length === 0 ||
      canonicalKeys.some((k) => !isLoadableCapabilityKey(k))
    ) {
      return finish({
        ok: false,
        error: `未知能力组：${key || '(空)'}`,
        capabilities: loadableCapabilityKeys(),
      })
    }
    // web / weather 的可用性以可用池为准：联网查询关闭时池里没有
    // web_search / web_fetch / weather_now，明确拒绝展开，而不是
    // 把本地 schema 凭空复活。availableTools 未传（旧调用方）时
    // 不做此判断，展开按本地组定义走，执行时再由既有链路拦截。
    if (
      canonicalKeys.some((k) => k === 'web' || k === 'weather') &&
      availableTools !== undefined
    ) {
      const pool = loadedToolNames(availableTools)
      const wanted = expandedCapabilityToolNames(canonicalKeys)
      if (!wanted.some((name) => pool.has(name))) {
        return finish({
          ok: false,
          error: `能力组 ${key} 当前不可用（联网查询未开启或本机权限未放行），不要再尝试展开；如实告诉用户这一步现在做不到。`,
          capabilities: loadableCapabilityKeys(),
        })
      }
    }
    // 展开不等于授权执行：真正的权限门禁在 agent-tools 执行分发处。
    // 实测 availableTools 池会因角色权限存储与工具目录不一致而缺
    // voice/media 工具，这里再按 available 过滤会把整组滤空、返回
    // ok:false，展开状态随之被丢弃，模型陷入 list/load 循环却永远
    // 拿不到工具。因此展开按本地组定义取全部工具，执行时再按权限
    // 拦截并给出明确拒绝结果。
    //
    // 结果只回 {ok, key, tools:[工具名]}，不再内嵌整组 schema：
    // schema 本来就会由本地按 key 接回下一轮请求（appendLoadedCapabilityTools
    // / buildProgressiveTools 从 expandedCapabilityToolDefs 取），内嵌一份进
    // 工具结果等于同一组参数在上下文里出现两遍，之后每轮还跟着历史走。
    const names = expandedCapabilityToolNames(canonicalKeys)
    if (names.length === 0) {
      const availableKeys = capabilityOptions(currentTools, available)
        .map((option) => option.key)
      return finish({
        ok: false,
        error: `能力组 ${key} 在当前本机权限内没有可执行工具`,
        capabilities: availableKeys,
      })
    }
    return finish({
      ok: true,
      key: canonicalKey,
      tools: names,
      // SKILL 写作规范只在展开 skills 组时注入一次：它已从
      // create/manage_client_skill 的 description 里移出（过去两份
      // 内嵌、每轮重复），模型调用前一轮在这里看到即可。
      ...(canonicalKeys.includes('skills')
        ? { skill_authoring_guidelines: SKILL_AUTHORING_GUIDELINES }
        : {}),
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
    '以下是用户在本机安装的技能。只有当前请求明确匹配某一项时，才先 load_capability(key="skills") 展开 load_skill，再用它读取完整正文，然后严格按正文执行；不要凭名字猜能力。',
    ...rows,
    '</available_skills>',
  ].join('\n')
}
