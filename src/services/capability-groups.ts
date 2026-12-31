/**
 * 能力组 → 本机工具名的本地映射。
 *
 * 主模型调用 load_capability 后，需要把能力组 key 还原成当前权限允许的
 * 本机工具定义，再把 schema 接回下一轮请求。
 *
 * 这里刻意复用各组工具定义的构造函数而不是硬编码名字：
 * 以后某个能力组新增工具，扩展时自动带上，不会漏。
 */
import { BROWSER_TOOLS, WEB_TOOLS } from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getClientUiToolDefs } from '@/services/client-ui-tools'
import { COMPUTER_USE_TOOL } from '@/services/computer-use-tool'
import { getDesktopControlToolDefs } from '@/services/desktop-control-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import { getApiToolDefs } from '@/services/api-tool'
import { getImageToolDefs } from '@/services/image-tools'
import { getVideoToolDefs } from '@/services/video-tools'
import { INTERACTION_TOOLS } from '@/services/interaction-tools'
import { SKILL_SCRIPT_TOOL } from '@/services/skill-runtime'
import { getSoulToolDefs } from '@/services/soul-tools'
import { getTaskRunnerToolDefs } from '@/services/task-runner-tools'
import { getTerminalToolDefs } from '@/services/terminal-tools'
import { getVisitToolDefs } from '@/services/visit-tools'
import { getVoiceToolDefs } from '@/services/voice-tools'
import { getAvatarToolDefs } from '@/services/avatar-tools'
import { getWardrobeToolDefs } from '@/services/wardrobe-tools'
import { getWechatGatewayToolDefs } from '@/services/wechat-tools'

type ToolDefBuilder = () => unknown[]

/**
 * 与服务端 Plugin 注册表的 key 保持一致。
 *
 * 每组只带本组工具，不再用超集兜底：过去 memory/schedule/skills/media
 * 都整包带 client-action 的 12 个工具（约 10k 字符 schema），展开任一组
 * 就把定时任务、技能创建、摄像头等无关工具全塞进后续每一轮。
 * 现在 client-action 按工具名拆回各自的组（见下方各组注释），
 * 12 个工具一个不少、只是不再跨组陪跑；media 不再带 client-action。
 * files/system 仍共用桌面工具集（历史交叉，本次不动）。
 */
export const CAPABILITY_TOOL_GROUPS: Record<string, ToolDefBuilder[]> = {
  desktop: [
    () => getDesktopControlToolDefs(),
    () => [COMPUTER_USE_TOOL],
    // camera_look 是本机感知（看用户/环境），归桌面组，不再随 media 陪跑。
    () => getClientActionToolDefs(['camera_look']),
  ],
  files: [() => getDesktopToolDefs()],
  system: [() => getDesktopToolDefs()],
  terminal: [() => getTerminalToolDefs(), () => getTaskRunnerToolDefs()],
  wechat_gateway: [() => getWechatGatewayToolDefs()],
  memory: [
    () =>
      getClientActionToolDefs([
        'remember_memory',
        'write_local_memory',
        'read_local_memory',
        'save_agent_learning',
      ]),
  ],
  schedule: [
    () =>
      getClientActionToolDefs([
        'create_scheduled_task',
        'list_scheduled_tasks',
        'resolve_scheduled_task',
      ]),
  ],
  skills: [
    () => [SKILL_SCRIPT_TOOL],
    () =>
      getClientActionToolDefs(['create_client_skill', 'manage_client_skill']),
  ],
  api: [() => getApiToolDefs()],
  personal: [() => getSoulToolDefs(), () => getVisitToolDefs()],
  /*
   * media 必须带素材库：服务端 Plugin 的媒体组里登记了 browse_wardrobe
   * （「查看素材库（衣柜）里现成的服装、发型、动作…」），客户端这里漏了它，
   * 模型选完媒体能力后拿到的仍是空列表，只能嘴上说「我翻翻衣柜」而无法真的查。
   */
  // media 组（非常驻，模型 load_capability(key="media") 后展开）：
  // set_agent_avatar 换头像 + generate_image/generate_selfie 出图
  // + generate_video 生成视频 + 素材库。不再带 client-action 超集。
  media: [
    () => getImageToolDefs(),
    () => getVideoToolDefs(),
    () => getWardrobeToolDefs(),
    () => getAvatarToolDefs(),
  ],
  browser: [() => (BROWSER_TOOLS as unknown as unknown[]), () => getClientUiToolDefs()],
  // web / weather 原为常驻透传，现与其它组一样渐进披露：首轮只在
  // load_capability 的索引里出现名称+一句话，模型 load 后下一轮才带
  // 完整 schema。定义仍取 WEB_TOOLS 真源，不复制参数表；是否允许展开
  // 由 progressive-catalog 按 availableTools 池判断（联网开关关闭时
  // 池里没有这些工具，load 会被明确拒绝，不会凭空复活）。
  web: [
    () =>
      (WEB_TOOLS as unknown as unknown[]).filter((tool) =>
        ['web_search', 'web_fetch'].includes(toolNameOf(tool)),
      ),
  ],
  weather: [
    () =>
      (WEB_TOOLS as unknown as unknown[]).filter(
        (tool) => toolNameOf(tool) === 'weather_now',
      ),
  ],
  // 原 interaction 常驻组拆成细粒度 key（与后端 RESIDENT_CAPABILITY_GROUPS、
  // 小程序 chat-tools.uts 三处统一）：模型需要哪个只展开哪个，不再为发
  // 一条进度把选择/审批的大 schema 一起带上。旧 key interaction 仍作
  // 别名兼容（展开全部四组，见 progressive-catalog 的别名展开）。
  interaction_ask: [
    () =>
      (INTERACTION_TOOLS as unknown as unknown[]).filter(
        (tool) => toolNameOf(tool) === 'ask_user_choice',
      ),
  ],
  interaction_approval: [
    () =>
      (INTERACTION_TOOLS as unknown as unknown[]).filter(
        (tool) => toolNameOf(tool) === 'request_user_approval',
      ),
  ],
  interaction_progress: [
    () => getClientActionToolDefs(['send_progress_message']),
  ],
  proactive: [() => getClientActionToolDefs(['send_proactive_message'])],
  // voice 组（非常驻，模型 load_capability(key="voice") 后展开）：
  // speak_text 发语音/朗读 + adjust_voice 换声音/调音色/恢复默认。
  // 两者 schema 都要求 emotion+intensity（模型决定感情），expression 与之
  // 一致；定义真源在 voice-tools.ts，这里只做组映射，不复制参数表。
  voice: [() => getVoiceToolDefs()],
  // 界面操作不归属任何服务端能力组（随 browser 组展开），这里列出来便于阅读。
  ui: [() => getClientUiToolDefs()],
}

function toolNameOf(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '').trim() : ''
}

/**
 * 能力组 key 的别名。
 *
 * 模型是照服务端目录里的 key 传参的，但它有时会拿 Skill 名当 key
 * （实测传过 `image_generation` 想调「角色图片助手」），也偶尔按中文能力名
 * 意译。这些 key 在本地表里查不到，展开结果就是空数组 —— 模型挑了能力却
 * 什么也没拿到，只能停在「我翻翻衣柜」这种表态上。
 */
const CAPABILITY_KEY_ALIASES: Record<string, string> = {
  avatar: 'media',
  set_avatar: 'media',
  voice_adjust: 'voice',
  adjust_voice: 'voice',
  speak: 'voice',
  image_generation: 'media',
  image_generate: 'media',
  image_assistant: 'media',
  image_tools: 'media',
  video_generation: 'media',
  video_generate: 'media',
  video_tools: 'media',
  wardrobe: 'media',
  file: 'files',
  web_search: 'web',
  web_fetch: 'web',
  weather_now: 'weather',
  // 统一 key 的单工具别名（模型偶尔拿工具名当 key）：与后端
  // ProgressiveToolExposure::KEY_ALIASES、小程序 normalizeKeys 同口径。
  // meta / interaction 是多组别名，不在此表，由 progressive-catalog
  // 的 normalizeLoadableCapabilityKeys 展开成多个 canonical key。
  ask_user_choice: 'interaction_ask',
  request_user_approval: 'interaction_approval',
  send_progress_message: 'interaction_progress',
  send_proactive_message: 'proactive',
  proactive_message: 'proactive',
  call_api: 'api',
  load_skill: 'skills',
  shell: 'terminal',
  remember: 'memory',
}

/** 把模型传的 key（别名/变体）归一化成本地能力组 key。 */
export function normalizeCapabilityKey(raw: unknown): string {
  const key = String(raw ?? '').trim()
  if (!key) return ''
  const lowered = key.toLowerCase()
  // 多组旧别名不在单 key 归一化里硬选一组（interaction 模糊匹配会
  // 误落 interaction_ask）；原样返回，由 capabilityToolDefs/Names 与
  // progressive-catalog 按别名表展开成多组。
  if (lowered === 'meta' || lowered === 'interaction') return lowered
  // 精确组 key 优先于别名：web 现在是真实组（联网搜索/抓取），
  // 不再是 browser 的别名；模型传 web 就展开 web 组。
  if (CAPABILITY_TOOL_GROUPS[lowered]) return lowered
  const aliased = CAPABILITY_KEY_ALIASES[lowered]
  if (aliased) return aliased
  // 精确 key 和别名都没命中：尝试模糊匹配本地图谱的 key。
  // 模型偶尔会传 image_generation_tools、browser_tools 这类带后缀的变体；
  // 只要图谱 key 是它的子串（或反向），就当同一个能力组，避免空展开。
  const knownKeys = Object.keys(CAPABILITY_TOOL_GROUPS)
  const contains =
    lowered.length >= 4
      ? knownKeys.find(
          (known) => lowered.includes(known) || known.includes(lowered),
        )
      : undefined
  if (contains) return contains
  return key
}

/**
 * 把能力组 key 还原成本机可执行工具定义（完整 schema）。
 *
 * 与 capabilityToolNames 的区别：那个只给名字（用于日志/归属判断），
 * 这个给 OpenAI Function Calling 的完整对象。渐进式能力目录
 * （progressive-catalog）用它在模型 load_capability 后展开真实 schema。
 *
 * capability-groups 是工具 schema 的唯一真源：别处不要再复制一份工具表。
 */
const MULTI_KEY_ALIASES: Record<string, string[]> = {
  meta: ['directory', 'skills'],
  interaction: [
    'interaction_ask',
    'interaction_approval',
    'interaction_progress',
    'proactive',
  ],
}

function expandCapabilityKeys(capabilityKeys: string[]): string[] {
  return capabilityKeys.flatMap((raw) => {
    const key = normalizeCapabilityKey(raw)
    return MULTI_KEY_ALIASES[key] ?? (key ? [key] : [])
  })
}

export function capabilityToolDefs(capabilityKeys: string[]): unknown[] {
  const seen = new Set<string>()
  const out: unknown[] = []
  for (const key of expandCapabilityKeys(capabilityKeys)) {
    const builders = CAPABILITY_TOOL_GROUPS[key]
    if (!builders) continue
    for (const build of builders) {
      let defs: unknown[] = []
      try {
        defs = build()
      } catch {
        defs = []
      }
      for (const def of defs) {
        const name = toolNameOf(def)
        if (!name || seen.has(name)) continue
        seen.add(name)
        out.push(def)
      }
    }
  }
  return out
}

/**
 * 把能力组 key 还原成本机可执行工具名。
 *
 * @param capabilityKeys 模型通过 load_capability 展开的能力组 key
 */
export function capabilityToolNames(capabilityKeys: string[]): string[] {
  const names = new Set<string>()
  for (const key of expandCapabilityKeys(capabilityKeys)) {
    const builders = CAPABILITY_TOOL_GROUPS[key]
    if (!builders) continue
    for (const build of builders) {
      let defs: unknown[] = []
      try {
        defs = build()
      } catch {
        defs = []
      }
      for (const def of defs) {
        const name = toolNameOf(def)
        if (name) names.add(name)
      }
    }
  }
  return [...names]
}

/** 本机是否认识这个能力组（用于日志与调试）。 */
export function hasCapabilityGroup(key: string): boolean {
  // 先归一化别名（image_generation -> media 等），否则别名在前置校验
  // 就被挡死，永远到不了 capabilityToolDefs 的归一化逻辑。
  const normalized = normalizeCapabilityKey(key)
  if (MULTI_KEY_ALIASES[normalized]) return true
  return Boolean(CAPABILITY_TOOL_GROUPS[normalized])
}

/** 本机支持的能力组 key 清单。 */
export function localCapabilityKeys(): string[] {
  return Object.keys(CAPABILITY_TOOL_GROUPS)
}
