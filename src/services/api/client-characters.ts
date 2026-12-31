/**
 * 客户端角色（专家 / 技能）API。
 *
 * 对应后端路由（公开浏览接口 skipAuth 未登录可看；其余需 customerAuth token）：
 * - GET /client/agents           专家/角色列表
 * - GET /client/agents/{id}      专家/角色详情
 * - GET /client/agents/contacts  聊过的角色（联系人，清空会话后仍保留）
 * - GET /client/agents/featured  精选角色（随机）
 * - GET /client/agents/top       热度排名
 * - GET /client/skill            技能列表
 * - POST /client/agents          提交智能体（创建并进入审核）
 *
 * 响应格式约定：{ status, info, data }，其中 status === 200 表示成功。
 * 列表接口 data 包裹为 { data: [...] }，详情接口 data 为对象。
 * 注意：该格式无 code 字段，请求层按非标准响应原样透出，不进入业务错误分支。
 */
import { del, get, post, put, upload } from '@/utils/request'
import {
  deleteLocalSkill,
  refreshLocalSkillRegistry,
  saveLocalSkill,
} from '@/services/local-skills'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

/** 后端统一响应包装（status=200 成功） */
export interface ApiResp<T> {
  status: number
  info: string
  data: T
}

/** 图片上传响应（status 非 code，拦截器不解包） */
export interface UploadImageResult {
  status: number
  info: string
  data: {
    src: {
      photo_src: string
    }
  }
}

/** 专家/角色 */
export interface Agent {
  id: number
  name: string
  category_name?: string
  description?: string
  narration?: string
  avatar?: string
  cover?: string
  image?: string
  text_model?: string
  is_default?: number
  business_keywords?: string
  opening_lines?: string[]
  participant_agent_ids?: number[]
  usage_count?: number
  /** 累计对话会话数（热度排名依据，删除聊天记录不回退） */
  chat_count?: number
  /** 后端累计热度字段（agents/top 返回） */
  total_chats?: number
  /** 分类：1=角色，2=剧情 */
  category?: number
  /** 性别：male / female / other，空字符串表示未设置 */
  gender?: string
  /** 文本风格标签（后端 formatAgent 从 agents.tags 返回，如 ["古风","治愈"]） */
  tags?: string[]
}

/** 专家/角色详情（agents/{id} 返回） */
export interface AgentDetail {
  name: string
  /** 分类：1=角色，2=剧情 */
  category?: number
  category_name?: string
  description?: string
  /** 性别：male / female / other，空字符串表示未设置 */
  gender?: string
  narration?: string
  opening_lines?: string[]
  /** 角色头像（剧情通常为空） */
  avatar?: string
  /** 内容封面（角色和剧情均可能有） */
  cover?: string
  /** 列表/详情展示图：角色优先头像，剧情优先封面 */
  image?: string
  /** 人设（取自 prompt 设定，为空时用固定默认文案） */
  soul?: string
  /** 真实身份 */
  Identity?: string
  /** 性格描述 */
  Personality?: string
  /** 累计对话数 */
  chats: number
  likes: number
  rating: number
  /** 类型标识（dialogue / character / skill 等） */
  character?: string
  /** 内容分类标签 */
  tags?: string[]
  /** 剧情参与角色的 ID 列表 */
  participant_agent_ids?: number[]
  /** 剧情参与角色完整信息 */
  participants?: Array<{
    id: number
    name: string
    avatar: string
    description: string
  }>
}

/** 客户端扩展：Tool 与 Skill 对外可见，Plugin 不会出现在此接口。 */
export interface Skill {
  id: number
  extension_key?: string
  extension_type?: 'skill' | 'tool'
  name: string
  display_name?: string
  call_name?: string
  icon?: string
  image?: string
  when_to_use?: string
  description?: string
  owner?: string
  points?: number
  /** 技能分类 */
  category?: string
  /** 技能说明 */
  remark?: string
  source?: string
  installed_count?: number
  rating?: number
  tags?: string[]
  version?: string
  created_at?: string
  owned?: boolean
  publish_status?: string
}

/** 专家/角色列表（data 内层包裹 { data: [...] }）
 * 参数：category(1=角色 2=剧情) / group(大类，如"修仙玄幻") / tag(文本风格标签) / keyword / page / pageSize
 */
export function getAgents(
  params?: Record<string, unknown>,
): Promise<ApiResp<{ data: Agent[]; total?: number }>> {
  // 公开接口：未登录可看，skipAuth 避免被登录失效锁存短路
  return get('/client/agents', params, { repeatable: true, skipAuth: true })
}

const ALL_AGENTS_PAGE_SIZE = 100

/**
 * 拉取某个筛选条件下的全部角色。
 * 后端 /client/agents 默认每页 20 条、单页最多 100 条，弹窗/选择器必须翻完所有页，
 * 否则只能拿到第一页，搜索也会漏掉后面的角色。
 */
export async function getAllAgents(
  params?: Record<string, unknown>,
): Promise<Agent[]> {
  const all: Agent[] = []
  const seen = new Set<number>()
  let page = 1
  let fetched = 0

  while (true) {
    const response = await getAgents({
      ...params,
      page,
      pageSize: ALL_AGENTS_PAGE_SIZE,
    })
    const rows = response.data?.data ?? []
    let added = 0
    for (const row of rows) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      all.push(row)
      added += 1
    }
    fetched += rows.length

    const total =
      typeof response.data?.total === 'number'
        ? response.data.total
        : undefined
    if (rows.length === 0 || added === 0) break
    if (total !== undefined) {
      if (fetched >= total) break
    } else if (rows.length < ALL_AGENTS_PAGE_SIZE) {
      break
    }
    page += 1
  }

  return all
}

/**
 * 当前用户聊过的角色（联系人）。
 * 联系人单独持久化：清空聊天记录或删除会话后仍然保留。
 */
export function getContactAgents(): Promise<
  ApiResp<{ data: Agent[]; total?: number }>
> {
  return get('/client/agents/contacts', undefined, { repeatable: true })
}

/** 角色/剧情/技能统计（GET /client/agents/stats，供页面顶部 tabs 栏计数）
 * - roleplay：启用角色数（category=1）
 * - story：启用剧情数（category=2）
 * - skills：启用技能数
 * - categories：按大类 group_name 聚合的分类计数（如 [{name:"修仙玄幻", count:9}]）
 */
export interface AgentStats {
  total: number
  roleplay: number
  story: number
  skills: number
  categories: { name: string; count: number }[]
}

/** 拉取角色/剧情/技能统计（GET /client/agents/stats） */
export function getAgentStats(): Promise<ApiResp<AgentStats>> {
  return get('/client/agents/stats', undefined, { repeatable: true, skipAuth: true })
}

/** 当前可用角色分类及数量 */
export interface AgentCategory {
  name: string
  count: number
}

export function getAgentCategories(): Promise<
  ApiResp<{ data: AgentCategory[]; total: number }>
> {
  return get('/client/agents/categories', undefined, { repeatable: true, skipAuth: true })
}

/** 我创建的 Agent（agents/mine 返回） */
export interface MyAgent {
  id: number
  name: string
  category_name?: string
  description?: string
  /** 性别：male / female / other，空字符串表示未设置 */
  gender?: string
  avatar?: string
  cover?: string
  /** 分类：1=角色，2=剧情 */
  category?: number
  identity?: string
  personality?: string
  /** 角色立场：我看重什么 / 我看不惯什么 / 我不会让步的 */
  stance_profile?: string
  /** 剧情设定（剧情类 Agent 的世界观/背景） */
  story_setting?: string
  /** 用户设定（剧情类 Agent 中用户扮演的角色） */
  user_setting?: string
  narration?: string
  participant_agent_ids?: number[]
  /** 参与角色的简要信息（剧情类） */
  participant_agents?: Array<{ id: number; name: string; avatar?: string }>
  opening_lines?: string[]
  system_prompt?: string
  temperature?: number
  max_tokens?: number
  enable_memory?: boolean
  knowledge_base?: string[]
  risk_enabled?: boolean
  sensitive_words?: string
  sensitive_action?: 'block' | 'replace' | 'review'
  enable_rate_limit?: boolean
  rate_limit_per_minute?: number
  blocked_reply?: string
  boundary?: string
  text_model?: string
  image_model?: string
  status?: number
  tags?: string[]
  audit_status?: number
  audit_reason?: string | null
  created_at?: string
  updated_at?: string
}

/** 我创建的 Agent 列表（data 内层包裹 { data: [...] }）
 * 参数：category(1=角色 2=剧情 3=技能) / audit_status(1=已发布 0=审核中 -1=审核失败) / page / pageSize
 */
export function getMyAgents(
  params?: Record<string, unknown>,
): Promise<ApiResp<{ data: MyAgent[]; total?: number }>> {
  return get('/client/agents/mine', params, { repeatable: true })
}

/** 我创建的 Agent 详情（包含待审核内容） */
export function getMyAgentDetail(
  id: number | string,
): Promise<ApiResp<MyAgent>> {
  return get(`/client/agents/mine/${id}`, undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
}

/** 被驳回的创作重新提交审核 */
export function submitMyCreatedAgent(
  id: number | string,
): Promise<ApiResp<MyAgent>> {
  return post(`/client/agents/${id}/submit`)
}

/** 取消审核，退回未提交状态 */
export function cancelMyCreatedAgent(
  id: number | string,
): Promise<ApiResp<MyAgent>> {
  return post(`/client/agents/${id}/cancel-submit`)
}

/** 专家/角色详情 */
export function getAgentDetail(id: number | string): Promise<ApiResp<AgentDetail>> {
  return get(`/client/agents/${id}`, undefined, { repeatable: true, skipAuth: true })
}

/** 串门：往她那边投一句带自己名字的留言（会落进她的对话框） */
export function leaveVisit(
  agentId: number | string,
  content: string,
): Promise<
  ApiResp<{
    id: number
    conversation_id: number
    conversation_uuid: string
    message_id: number
    from_label: string
    content: string
    created_at: string
  }>
> {
  return post(`/client/agents/${agentId}/visits`, { content })
}

/** 她那边收到的串门留言 */
export function getVisits(
  agentId: number | string,
): Promise<ApiResp<{ items: Array<{ id: number; from_label: string; content: string; delivered: boolean; created_at: string }> }>> {
  return get(`/client/agents/${agentId}/visits`, undefined, { repeatable: true })
}

/** 串门之后才能看的完整档案 */
export function getAgentDossier(
  agentId: number | string,
): Promise<ApiResp<Record<string, unknown>>> {
  return get(`/client/agents/${agentId}/dossier`, undefined, { repeatable: true })
}

/** 精选角色（随机，data 内层包裹 { data: [...] }） */
export function getFeaturedAgents(): Promise<ApiResp<{ data: Agent[] }>> {
  return get('/client/agents/featured', undefined, { repeatable: true, skipAuth: true })
}

/** 热度排名（data 内层包裹 { data: [...] }） */
export function getTopAgents(): Promise<ApiResp<{ data: Agent[] }>> {
  return get('/client/agents/top', undefined, { repeatable: true, skipAuth: true })
}

/** 后台标记的首页通用助手（0i0） */
export function getHomeAssistant(): Promise<ApiResp<Agent>> {
  return get('/client/agents/home-assistant', undefined, { repeatable: true, skipAuth: true })
}

/** 技能列表（data 内层包裹 { data: [...] }） */
export function getSkills(params?: Record<string, unknown>): Promise<ApiResp<{ data: Skill[] }>> {
  return get('/client/skills', params, { repeatable: true, skipAuth: true })
}

/** 扩展目录：同时返回工具与技能。 */
export function getExtensions(
  params?: Record<string, unknown>,
): Promise<ApiResp<{ data: Skill[] }>> {
  return get('/client/extensions', params, { repeatable: true, skipAuth: true })
}

/** 客户端可用的系统插件清单（key / 名称 / 工具名），用于同步本地插件副本 */
export function getClientSystemPlugins(): Promise<
  ApiResp<{ data: { description: string; key: string; label: string; tools: string[] }[] }>
> {
  return get('/client/plugins', undefined, { repeatable: true })
}
export function getExtensionCategories(): Promise<ApiResp<string[]>> {
  return get('/client/extensions/categories', undefined, { repeatable: true, skipAuth: true })
}

export function getMyCreatedExtensions(): Promise<ApiResp<{ data: Skill[] }>> {
  return get('/client/extensions/mine', undefined, { repeatable: true })
}

export interface RuntimeToolDefinition {
  id: number
  name: string
  display_name: string
  description: string
  parameters: Record<string, unknown>
  execution_config: {
    method?: string
    api_url?: string
    http_method?: string
    headers?: Record<string, unknown>
    request_parameters?: Record<string, unknown>
    auth_type?: string
    /** local_script：在用户本机执行的脚本工具 */
    runtime?: string
    code?: string
  }
  execution_control?: {
    timeout_seconds?: number
    max_retries?: number
    requires_approval?: boolean
  }
}

/** 同步客户端提炼的 SOUL.md 到服务端托管（聊天时服务端自取，请求不再传全文） */
export function syncAgentSoul(
  agentId: number,
  content: string,
): Promise<ApiResp<{ agent_id: number; length: number; synced_at: string }>> {
  return put(`/client/agents/${agentId}/soul`, { content })
}

export function getRuntimeToolDefinitions(): Promise<
  ApiResp<{ data: RuntimeToolDefinition[] }>
> {
  return get('/client/extensions/runtime-tools', undefined, {
    repeatable: true,
  })
}

export interface InstalledClientTool {
  tool_id: number
  is_enabled: boolean
  created_at?: string
  /** 展示名（后端 installed 接口返回 display_name 或 name） */
  name?: string
  icon?: string
}

export function getInstalledClientTools(): Promise<
  ApiResp<{ data: InstalledClientTool[] }>
> {
  return get('/client/extensions/tools/installed', undefined, {
    repeatable: true,
  })
}

export function installClientTool(
  toolId: number,
): Promise<ApiResp<InstalledClientTool>> {
  return post('/client/extensions/tools/install', { tool_id: toolId })
}

export function uninstallClientTool(
  toolId: number,
): Promise<ApiResp<InstalledClientTool>> {
  return post('/client/extensions/tools/uninstall', { tool_id: toolId })
}

export interface ClientToolCreatePayload {
  name: string
  display_name: string
  icon?: string
  description: string
  category: string
  input_parameters: Array<{
    id: string
    name: string
    type: string
    description: string
    required: boolean
  }>
  output_config: Record<string, unknown>
  execution_config: {
    /** http_api：调用外部接口；local_script：在用户本机执行脚本 */
    method: 'http_api' | 'local_script'
    api_url?: string
    http_method?: string
    headers?: Record<string, unknown>
    request_parameters?: Record<string, unknown>
    auth_type?: string
    runtime?: string
    code?: string
  }
  permissions?: Record<string, boolean>
  execution_control: {
    timeout_seconds: number
    max_retries: number
  }
  error_handling?: Record<string, unknown>
  /** 模型自建：创建即启用，只对创建者可见，不进全局能力目录 */
  self_built?: boolean
}

export function createClientTool(
  data: ClientToolCreatePayload,
): Promise<ApiResp<Record<string, unknown>>> {
  return post('/client/extensions/tools', data)
}

/** 删除自己创建的扩展工具（同名覆盖修复用） */
export function deleteClientTool(id: number): Promise<ApiResp<unknown>> {
  return del(`/client/extensions/tools/${id}`)
}

/** 技能分类列表（去重，data 为字符串数组） */
export function getSkillCategories(): Promise<ApiResp<string[]>> {
  return get('/client/skills/categories', undefined, { repeatable: true, skipAuth: true })
}

/** 我安装的技能（与用户绑定，skills/mine 返回） */
export interface InstalledSkill {
  skill_id: number
  name: string
  category?: string
  /** 技能说明 */
  remark?: string
  description?: string
  avatar?: string
  icon?: string
  installed_at?: string
  installed_count?: number
  owner?: string
  rating?: number
  source?: string
  tags?: string[]
  version?: string
  /** 是否启用 */
  is_enabled: boolean
  /** 安装/启用后本地 SKILL.md 路径 */
  local_path?: string
  /** 远端安装成功但本地目录写入失败的原因 */
  local_save_error?: string
}

export interface InstalledSkillPackage extends InstalledSkill {
  display_name?: string
  call_name?: string
  body: string
  when_to_use?: string
  required_tools?: string[]
  allowed_tools?: string[]
  scripts?: Array<{
    path: string
    content: string
    runtime?: 'node' | 'python' | 'powershell' | 'shell'
  }>
}

/** 我创建的技能（算作个人作品，不等同于已安装技能） */
export interface CreatedSkill {
  skill_id: number
  name: string
  display_name?: string
  call_name?: string
  /** scripts/ 下的可执行脚本，创建/更新时写进本地技能目录 */
  scripts?: Array<{ path: string; content: string; runtime?: string }>
  created_by_agent_id?: number | null
  /** 来源：agent = Agent 自行创建，user = 用户创建 */
  origin?: 'user' | 'agent'
  /** 是否需要后台审核（Agent 创建免审核） */
  needs_audit?: boolean
  /** 审核驳回原因 */
  audit_reason?: string
  /** 是否允许点击「上传」提交审核（草稿 / 已驳回） */
  can_submit?: boolean
  category?: string
  remark?: string
  description?: string
  when_to_use?: string
  icon?: string
  body?: string
  allowed_tools?: string[]
  required_tools?: string[]
  owner?: string
  source?: string
  version?: string
  tags?: string[]
  installed_count?: number
  audit_status?: number
  created_at?: string
  updated_at?: string
  /** 客户端安装目录下 SKILL.md 的绝对路径 */
  local_path?: string
  /** 远端创建成功但本地副本写入失败时的原因 */
  local_save_error?: string
  /** 私人 Skill 是否已在创建者的技能库中启用 */
  is_enabled?: boolean
}

/** 我喜欢的内容 */
export interface FavoriteAgent {
  id: number
  name: string
  description: string
  image: string
  avatar: string
  cover: string
  category: number
  category_name: string
  tags: string[]
}

/** 我安装的技能列表 */
export function getMySkills(): Promise<ApiResp<{ data: InstalledSkill[] }>> {
  return get('/client/skills/mine', undefined, { repeatable: true })
}

/** 我创建的技能列表 */
export function getMyCreatedSkills(
  params?: Record<string, unknown>,
): Promise<ApiResp<{ data: CreatedSkill[]; total?: number }>> {
  return get('/client/skills/created', params, { repeatable: true })
}

/** 我创建的技能详情（包含待审核内容） */
export function getMyCreatedSkillDetail(  id: number | string,
): Promise<ApiResp<CreatedSkill>> {
  return get(`/client/skills/created/${id}`, undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
}

/** 我喜欢 */
export function getFavoriteAgents(): Promise<
  ApiResp<{ data: FavoriteAgent[]; ids: number[] }>
> {
  return get('/client/agents/favorites', undefined, { repeatable: true })
}

export function favoriteAgent(
  id: number | string,
): Promise<ApiResp<{ is_favorited: boolean }>> {
  return post(`/client/agents/${id}/favorite`)
}

export function unfavoriteAgent(
  id: number | string,
): Promise<ApiResp<{ is_favorited: boolean }>> {
  return del(`/client/agents/${id}/favorite`, { skipErrorToast: true })
}

/** 后端工具定义项（Function Calling schema + 分组/标签元数据） */
export interface AgentToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
  _group: string
  _label: string
}

/** 拉取后端可用的工具定义列表（GET /client/agent-tools） */
export function getAgentTools(): Promise<ApiResp<{ tools: AgentToolDef[] }>> {
  return get('/client/agent-tools', undefined, { repeatable: true })
}

/** 获取已安装技能的正文与脚本，用于桌面端补建本地目录 */
export function getInstalledSkillPackage(
  skillId: number,
): Promise<ApiResp<InstalledSkillPackage>> {
  return get(`/client/skills/${skillId}/package`, undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
}

function runtimeFromPath(path: string): 'node' | 'python' | 'powershell' | 'shell' {
  const value = path.toLowerCase()
  if (value.endsWith('.py')) return 'python'
  if (value.endsWith('.ps1')) return 'powershell'
  if (/\.(sh|bat|cmd)$/.test(value)) return 'shell'
  return 'node'
}

function localPayloadFromPackage(pkg: InstalledSkillPackage) {
  return {
    skillId: pkg.skill_id,
    name: pkg.name || pkg.call_name || String(pkg.skill_id),
    description: pkg.description || pkg.remark,
    whenToUse: pkg.when_to_use,
    category: pkg.category,
    version: pkg.version,
    body: pkg.body || pkg.description || pkg.remark,
    allowedTools: pkg.allowed_tools,
    tags: pkg.tags,
    source: pkg.source || 'custom',
    resources: (pkg.scripts ?? []).map((script) => ({
      path: script.path,
      content: script.content,
    })),
    entrypoints: (pkg.scripts ?? []).map((script) => ({
      path: script.path,
      runtime: script.runtime || runtimeFromPath(script.path),
    })),
  }
}

async function saveInstalledSkill(
  pkg: InstalledSkillPackage,
): Promise<{ path?: string; error?: string }> {
  const result = await saveLocalSkill(localPayloadFromPackage(pkg))
  if (result.path) await refreshLocalSkillRegistry()
  return result
}

/** 安装技能：创建服务器绑定，并立即写入桌面端 skill/ 目录 */
export async function installSkill(
  skillId: number,
): Promise<ApiResp<InstalledSkill>> {
  const response = await post<ApiResp<InstalledSkillPackage>>(
    '/client/skills/install',
    { skill_id: skillId },
  )
  if (response.status !== 200 || !response.data?.skill_id) return response

  const local = await saveInstalledSkill(response.data)
  return {
    ...response,
    data: {
      ...response.data,
      ...(local.path ? { local_path: local.path } : {}),
      ...(local.error ? { local_save_error: local.error } : {}),
    },
  }
}

/** 开关已安装技能；启用时补建本地目录，停用时移除本地副本 */
export async function toggleSkill(
  skillId: number,
  enabled: boolean,
): Promise<ApiResp<InstalledSkill>> {
  const response = await put<ApiResp<InstalledSkill>>('/client/skills/toggle', {
    skill_id: skillId,
    enabled: enabled ? 1 : 0,
  })
  if (response.status !== 200 || !response.data?.skill_id) return response

  if (!enabled) {
    const localError = await deleteLocalSkill(skillId)
    if (!localError) await refreshLocalSkillRegistry()
    return {
      ...response,
      data: {
        ...response.data,
        ...(localError ? { local_save_error: localError } : {}),
      },
    }
  }

  const packageResponse = await getInstalledSkillPackage(skillId)
  const local =
    packageResponse.status === 200 && packageResponse.data
      ? await saveInstalledSkill(packageResponse.data)
      : { error: packageResponse.info || '读取技能包失败' }
  return {
    ...response,
    data: {
      ...response.data,
      ...(local.path ? { local_path: local.path } : {}),
      ...(local.error ? { local_save_error: local.error } : {}),
    },
  }
}

/**
 * 登录后和历史版本安装过的技能补建本地目录。
 * 已停用的技能会同时清掉本地副本，避免注册表仍把停用技能纳入路由。
 */
export async function syncInstalledSkillsToLocal(force = false): Promise<{
  synced: number
  removed: number
  errors: string[]
}> {
  const userUid = getActiveSkillUserUid()
  if (!userUid) {
    return { synced: 0, removed: 0, errors: ['当前用户 UID 尚未就绪'] }
  }
  const syncKey = `0i0:installed-skill-sync:${userUid}`
  if (
    !force &&
    typeof sessionStorage !== 'undefined' &&
    sessionStorage.getItem(syncKey) === 'done'
  ) {
    return { synced: 0, removed: 0, errors: [] }
  }

  const response = await getMySkills()
  const installed = response.data?.data ?? []
  let synced = 0
  let removed = 0
  const errors: string[] = []

  for (const skill of installed) {
    if (!skill.is_enabled) {
      const localError = await deleteLocalSkill(skill.skill_id)
      if (!localError) await refreshLocalSkillRegistry()
      if (localError) errors.push(`${skill.name}: ${localError}`)
      else removed += 1
      continue
    }

    const packageResponse = await getInstalledSkillPackage(skill.skill_id)
    if (packageResponse.status !== 200 || !packageResponse.data) {
      errors.push(`${skill.name}: ${packageResponse.info || '读取技能包失败'}`)
      continue
    }
    const local = await saveInstalledSkill(packageResponse.data)
    if (local.error) errors.push(`${skill.name}: ${local.error}`)
    else synced += 1
  }

  await refreshLocalSkillRegistry()
  if (typeof sessionStorage !== 'undefined' && errors.length === 0) {
    sessionStorage.setItem(syncKey, 'done')
  }
  return { synced, removed, errors }
}

/**
 * 提交智能体（角色/剧情，创建并进入审核）
 * POST /client/agents
 */
export function createAgent(data: {
  name: string
  description?: string
  when_to_use?: string
  icon?: string
  category?: number
  identity?: string
  personality?: string
  stance_profile?: string
  story_setting?: string
  user_setting?: string
  narration?: string
  participant_agent_ids?: number[]
  /** 参与角色的简要信息（剧情类） */
  participant_agents?: Array<{ id: number; name: string; avatar?: string }>
  opening_lines?: string[]
  prompt?: string
  temperature?: number
  max_tokens?: number
  enable_memory?: boolean
  knowledge_base?: string[]
  risk_enabled?: boolean
  sensitive_words?: string
  sensitive_action?: 'block' | 'replace' | 'review'
  enable_rate_limit?: boolean
  rate_limit_per_minute?: number
  blocked_reply?: string
  boundary?: string
  text_model?: string
}): Promise<ApiResp<{ id: number }>> {
  return post('/client/agents/submit', data)
}

/**
 * 修改我创建的 Agent（修改后重新进入审核）
 * PUT /client/agents/{id}
 */
export function updateMyAgent(
  id: number | string,
  data: {
    name: string
    category_name?: string
    description?: string
    avatar?: string
    icon?: string
    category?: number
    identity?: string
    personality?: string
    stance_profile?: string
    story_setting?: string
    user_setting?: string
    narration?: string
    participant_agent_ids?: number[]
    opening_lines?: string[]
    prompt?: string
    temperature?: number
    max_tokens?: number
    enable_memory?: boolean
    knowledge_base?: string[]
    risk_enabled?: boolean
    sensitive_words?: string
    sensitive_action?: 'block' | 'replace' | 'review'
    enable_rate_limit?: boolean
    rate_limit_per_minute?: number
    blocked_reply?: string
    boundary?: string
    text_model?: string
  },
): Promise<ApiResp<{ id: number }>> {
  return put(`/client/agents/${id}`, data)
}

/**
 * 删除我创建的 Agent
 * DELETE /client/agents/{id}
 */
export function deleteMyAgent(id: number | string): Promise<ApiResp<null>> {
  // 调用方自行 toast 错误，关闭全局 toast，避免重复提示
  return del(`/client/agents/${id}`, { skipErrorToast: true })
}

/**
 * AI 生成 / 优化角色设定（身份/性格/提示词）
 * POST /client/agents/optimize-prompt
 * target: all=按需求生成全部 / identity | personality | prompt=优化单项
 */
export function optimizeAgentPromptApi(data: {
  requirement: string
  /** 单项优化时的现有内容 */
  content?: string
  target?: 'all' | 'identity' | 'personality' | 'prompt'
  text_model_id?: number
}): Promise<ApiResp<{ identity: string; personality: string; prompt: string }>> {
  // 组件内自行展示错误，关闭全局 toast，避免重复提示
  return post('/client/agents/optimize-prompt', data, { skipErrorToast: true })
}

/** 对话式创建：单轮消息 */
export interface ComposeMessage {
  role: 'user' | 'assistant'
  content: string
}

/** 对话式创建：AI 收集到的字段草稿（按分类返回对应字段） */
export interface ComposeDraft {
  /** 1=角色 2=剧情 */
  category: number
  name: string
  description: string
  /** 角色：身份设定 */
  identity?: string
  /** 角色：性格设定 */
  personality?: string
  /** 剧情：世界观/背景/主线 */
  story_setting?: string
  /** 剧情：用户扮演的角色 */
  user_setting?: string
  prompt: string
}

/** 对话式创建：接口返回 */
export interface ComposeResult {
  /** 字段是否已收集完整（true 时 draft 可直接提交） */
  done: boolean
  /** AI 对用户说的话（追问下一个问题 / 告知已完成） */
  reply: string
  draft: ComposeDraft
  /** 仍缺少的字段名 */
  missing: string[]
}

/**
 * 对话式创建 Agent：多轮自然语言问答逐步收集设定
 * POST /client/agents/compose
 *
 * 首轮只传 category + message（关键词即可，如「一个毒舌但心软的女医生」），
 * 后续把上一轮的 messages 与 draft 一起回传，实现增量补全。
 */
export function composeAgentApi(data: {
  /** 1=角色 2=剧情 */
  category: number
  /** 用户本轮的回答/补充 */
  message: string
  /** 已有对话记录（前端持有） */
  messages?: ComposeMessage[]
  /** 上一轮返回的草稿 */
  draft?: Partial<ComposeDraft>
}): Promise<ApiResp<ComposeResult>> {
  return post('/client/agents/compose', data, { skipErrorToast: true })
}

export interface TestAgentConfigPayload {
  type: 'role' | 'plot'
  name: string
  identity?: string
  personality?: string
  story_setting?: string
  user_setting?: string
  prompt?: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
}

export interface TestAgentConfigResult {
  reply: string
}

/** 用当前表单草稿调用真实模型测试，不创建 Agent、不写入会话。 */
export function testAgentConfig(
  data: TestAgentConfigPayload,
): Promise<ApiResp<TestAgentConfigResult>> {
  return post('/client/agents/test-chat', data, { skipErrorToast: true })
}

/**
 * 提交技能（创建并进入审核）
 * POST /client/skills
 */
export function createSkill(data: {
  name: string
  display_name?: string
  call_name?: string
  agent_id?: number
  conversation_id?: string
  description?: string
  when_to_use?: string
  icon?: string
  category?: string
  version?: string
  body?: string
  allowed_tools?: string[]
  required_tools?: string[]
  points?: number
  tags?: string[]
}): Promise<ApiResp<CreatedSkill>> {
  return post<ApiResp<CreatedSkill>>('/client/skills', data).then(async (response) => {
    if (response.status !== 200 || !response.data?.skill_id) return response

    const local = await saveLocalSkill({
      skillId: response.data.skill_id,
      createdByAgentId:
        response.data.created_by_agent_id ?? data.agent_id,
      name: response.data.name || data.name,
      description: response.data.description || data.description,
      whenToUse: response.data.when_to_use || data.when_to_use,
      category: response.data.category || data.category,
      version: response.data.version || data.version,
      body: response.data.body || data.body,
      allowedTools:
        response.data.required_tools ||
        response.data.allowed_tools ||
        data.required_tools ||
        data.allowed_tools,
      tags: response.data.tags || data.tags,
      source: response.data.source || 'custom',
      // 技能脚本：写进本地 skills 目录，run_skill_script 才能执行
      resources: (response.data.scripts ?? []).map((script) => ({
        path: script.path,
        content: script.content,
      })),
    })
    return {
      ...response,
      data: {
        ...response.data,
        local_path: local.path,
        local_save_error: local.error,
      },
    }
  })
}

/** 修改我创建的技能，修改后重新进入审核 */
export function updateMyCreatedSkill(
  id: number | string,
  data: {
    name?: string
    display_name?: string
    call_name?: string
    description?: string
    when_to_use?: string
    icon?: string
    category?: string
    version?: string
    body?: string
    allowed_tools?: string[]
    required_tools?: string[]
    tags?: string[]
  },
): Promise<ApiResp<CreatedSkill>> {
  return put<ApiResp<CreatedSkill>>(`/client/skills/${id}`, data).then(
    async (response) => {
      if (response.status !== 200 || !response.data?.skill_id) return response

      const local = await saveLocalSkill({
        skillId: response.data.skill_id,
        createdByAgentId: response.data.created_by_agent_id ?? undefined,
        name: response.data.name || data.name || '',
        description: response.data.description || data.description,
        whenToUse: response.data.when_to_use || data.when_to_use,
        category: response.data.category || data.category,
        version: response.data.version || data.version,
        body: response.data.body || data.body,
        allowedTools:
          response.data.required_tools ||
          response.data.allowed_tools ||
          data.required_tools ||
          data.allowed_tools,
        tags: response.data.tags || data.tags,
        source: response.data.source || 'custom',
        resources: (response.data.scripts ?? []).map((script) => ({
          path: script.path,
          content: script.content,
        })),
      })
      return {
        ...response,
        data: {
          ...response.data,
          local_path: local.path,
          local_save_error: local.error,
        },
      }
    },
  )
}

export interface DeleteCreatedSkillResult {
  deleted: boolean
  local_delete_error?: string
}

/** 用户主动上传 Skill：上传后才进入审核流程 */
export function submitMyCreatedSkill(
  id: number | string,
): Promise<ApiResp<CreatedSkill>> {
  return post<ApiResp<CreatedSkill>>(`/client/skills/${id}/submit`)
}

/** 取消 Skill 审核，退回未上传状态 */
export function cancelMyCreatedSkill(
  id: number | string,
): Promise<ApiResp<CreatedSkill>> {
  return post<ApiResp<CreatedSkill>>(`/client/skills/${id}/cancel-submit`)
}

/** 删除我创建的技能，同时移除安装目录中的本地副本。 */
export async function deleteMyCreatedSkill(
  id: number | string,
): Promise<ApiResp<DeleteCreatedSkillResult>> {
  const response = await del<ApiResp<boolean>>(`/client/skills/${id}`)
  const deleted = response.status === 200 && response.data === true
  if (!deleted) {
    return {
      ...response,
      data: { deleted: false },
    }
  }

  const localError = await deleteLocalSkill(Number(id))
  return {
    ...response,
    data: {
      deleted: true,
      ...(localError ? { local_delete_error: localError } : {}),
    },
  }
}

/**
 * 图片上传（无需登录，公共接口）
 * POST /upLoadImage → 代理到 /api/v1/upLoadImage
 * @returns data.src 为上传后的相对路径
 */
export function uploadImage(photo: File | Blob): Promise<UploadImageResult> {
  return upload('/upLoadImage', photo, { fieldName: 'photo' })
}
