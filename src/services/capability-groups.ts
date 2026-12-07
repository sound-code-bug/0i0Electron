/**
 * 能力组 → 本机工具名的本地映射。
 *
 * 预路由把「这一轮要哪几组能力」交给服务端决策，但服务端只回工具名，
 * 而模型中途自己调用 select_capability 时，只会得到 capability_keys。
 * 这时客户端必须能把 key 还原成自己确实拥有的工具，否则就会出现
 * 「选择器说批了，但下一轮请求里还是没有那批工具」的断链。
 *
 * 这里刻意复用各组工具定义的构造函数而不是硬编码名字：
 * 以后某个能力组新增工具，扩展时自动带上，不会漏。
 */
import { BROWSER_TOOLS } from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getClientUiToolDefs } from '@/services/client-ui-tools'
import { COMPUTER_USE_TOOL } from '@/services/computer-use-tool'
import { getDesktopControlToolDefs } from '@/services/desktop-control-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import { getApiToolDefs } from '@/services/api-tool'
import { getImageToolDefs } from '@/services/image-tools'
import { getVideoToolDefs } from '@/services/video-tools'
import { INTERACTION_TOOLS } from '@/services/interaction-tools'
import { LOCAL_SKILL_TOOL } from '@/services/local-skill-router'
import { SKILL_SCRIPT_TOOL } from '@/services/skill-runtime'
import { getSoulToolDefs } from '@/services/soul-tools'
import { getTaskRunnerToolDefs } from '@/services/task-runner-tools'
import { getTerminalToolDefs } from '@/services/terminal-tools'
import { getVisitToolDefs } from '@/services/visit-tools'
import { getVoiceToolDefs } from '@/services/voice-tools'
import { getWardrobeToolDefs } from '@/services/wardrobe-tools'
import { getWechatGatewayToolDefs } from '@/services/wechat-tools'

type ToolDefBuilder = () => unknown[]

/**
 * 与服务端 Plugin 注册表的 key 保持一致。
 *
 * 允许「一个 key 对应一组超集」：能力组之间本来就有交叉
 * （例如 files 组里也带了系统信息），多发一个同名工具不会有害，
 * 缺工具才是致命问题。
 */
export const CAPABILITY_TOOL_GROUPS: Record<string, ToolDefBuilder[]> = {
  desktop: [
    () => getDesktopControlToolDefs(),
    () => [COMPUTER_USE_TOOL],
  ],
  files: [() => getDesktopToolDefs()],
  system: [() => getDesktopToolDefs()],
  terminal: [() => getTerminalToolDefs(), () => getTaskRunnerToolDefs()],
  wechat_gateway: [() => getWechatGatewayToolDefs()],
  memory: [() => getClientActionToolDefs()],
  schedule: [() => getClientActionToolDefs()],
  skills: [
    () => [SKILL_SCRIPT_TOOL, LOCAL_SKILL_TOOL],
    () => getClientActionToolDefs(),
  ],
  api: [() => getApiToolDefs()],
  personal: [() => getSoulToolDefs(), () => getVisitToolDefs()],
  /*
   * media 必须带素材库：服务端 Plugin 的媒体组里登记了 browse_wardrobe
   * （「查看素材库（衣柜）里现成的服装、发型、动作…」），客户端这里漏了它，
   * 模型选完媒体能力后拿到的仍是空列表，只能嘴上说「我翻翻衣柜」而无法真的查。
   */
  media: [
    () => getImageToolDefs(),
    () => getVideoToolDefs(),
    () => getWardrobeToolDefs(),
    () => getClientActionToolDefs(),
  ],
  browser: [() => (BROWSER_TOOLS as unknown as unknown[]), () => getClientUiToolDefs()],
  interaction: [() => (INTERACTION_TOOLS as unknown as unknown[])],
  voice: [() => getVoiceToolDefs()],
  // 界面操作不归属任何服务端能力组，但常驻保留，这里列出来便于阅读。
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
  image_generation: 'media',
  image_generate: 'media',
  image_assistant: 'media',
  image_tools: 'media',
  video_generation: 'media',
  video_generate: 'media',
  video_tools: 'media',
  wardrobe: 'media',
  file: 'files',
  web: 'browser',
  shell: 'terminal',
  remember: 'memory',
}

function normalizeCapabilityKey(raw: unknown): string {
  const key = String(raw ?? '').trim()
  if (!key) return ''
  const lowered = key.toLowerCase()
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
export function capabilityToolDefs(capabilityKeys: string[]): unknown[] {
  const seen = new Set<string>()
  const out: unknown[] = []
  for (const raw of capabilityKeys) {
    const key = normalizeCapabilityKey(raw)
    if (!key) continue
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
 * @param capabilityKeys 模型通过 select_capability 选中的能力组 key
 */
export function capabilityToolNames(capabilityKeys: string[]): string[] {
  const names = new Set<string>()
  for (const raw of capabilityKeys) {
    const key = normalizeCapabilityKey(raw)
    if (!key) continue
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
  return Boolean(CAPABILITY_TOOL_GROUPS[String(key ?? '').trim()])
}

/** 本机支持的能力组 key 清单。 */
export function localCapabilityKeys(): string[] {
  return Object.keys(CAPABILITY_TOOL_GROUPS)
}
