/**
 * 经验沉淀成技能（Skill Distillation）。
 *
 * 参考开源 Hermes Agent 的 /learn 机制：复杂任务完成后，把可复用的步骤
 * 沉淀为符合 HARDLINE 规范的 SKILL.md，写入本地技能目录并进入路由闭环。
 *
 * 0i0 的路径已有大半：create_client_skill 工具链（服务端创建 + 本地落盘 +
 * 热更新扫描）和 local-skill-routing 的前置路由。这里补三块：
 * 1. SKILL_AUTHORING_GUIDELINES — 写 SKILL.md 的硬性规范（模型看得到）；
 * 2. shouldDistillSkill — 判断本轮是否值得沉淀（门禁，避免每轮都问）；
 * 3. distillExperienceToSkill — 端到端封装，调 createSkill 完成创建+落盘。
 */

/**
 * SKILL.md 写作规范（HARDLINE，借鉴 Hermes 的 skill-authoring standards）。
 *
 * 使用方式：追加到 create_client_skill 的工具描述或 system prompt，
 * 模型在调用工具时按此规范组织 body。
 */
export const SKILL_AUTHORING_GUIDELINES = [
  '写 SKILL.md（body 参数）时严格遵守以下规范：',
  '',
  '## frontmatter 字段（工具会自动生成，body 只写正文）',
  '- description 必须是一句话、不超过 60 字、以句号结尾。写能力而不是实现。',
  '  不用「强大」「全面」「无缝」「先进」「稳健」等营销词，不要重复技能名。',
  '  第一句必须是「动作 + 对象」结构（例如「搜索并读取本地文件的内容」），',
  '  不要写「一个……的工具」。路由按语义匹配描述，动作导向的描述召回率最高。',
  '  这个字段会被截到 60 字放进 system prompt 的技能索引，超出的部分永远不会被路由到。',
  '',
  '## 正文结构（按顺序，没有内容的章节省略）',
  '1. "# 中文标题" + 2-3 句简介：做什么、不做什么、关键依赖。',
  '2. "## 何时使用"：具体触发短语列表（用户说什么时该用这个技能）。',
  '3. "## 前置条件"：需要的环境变量、安装步骤、凭据。',
  '4. "## 如何执行"：标准调用方式，引用具体工具名。',
  '5. "## 快速参考"：命令/端点/参数清单，不要叙述。',
  '6. "## 操作步骤"：带精确命令的编号步骤。',
  '7. "## 已知陷阱"：常见错误、限流、看起来坏了但其实没坏的情况。',
  '8. "## 验证"：一条能证明技能生效的命令或检查。',
  '',
  '## 质量底线',
  '- 命令、URL、函数签名、配置键必须来自实际使用中验证过的原文，不要凭空编造。',
  '- 简单技能约 100 行以内，复杂技能约 200 行以内。不要把源文档整段贴进来。',
  '- 引用工具时用工具名（如 terminal_exec、browser_search），不要写底层 shell 命令。',
  '- 不要写只是指向其他技能的路由/索引技能。',
  '- 不保存密码、密钥、隐私数据。技能会被同步，不要写环境相关的身份信息。',
  '',
  '## 维护（改了流程之后）',
  '- 步骤变了、踩到新坑、命令失效：用 manage_client_skill 的 action=update 覆盖同一个技能，不要另建一个同名的。',
  '- 技能已经没用、被并进别的技能、或留着会误导：用 manage_client_skill 的 action=delete 删掉。',
  '- 同一件事只留一个技能。发现自己建了重复的，先挑一个改好，再删掉其余的。',
].join('\n')

/** 触发沉淀判断的输入 */
export interface SkillDistillSignals {
  /** 本轮（一次用户提问）经历的本地工具调用轮数 */
  toolRounds: number
  /** 本轮调用过的工具名列表（去重） */
  toolNames: string[]
  /** 最终 AI 回复长度 */
  replyLength: number
  /** 用户原文（判断是否为一次性闲聊） */
  userText: string
}

const MIN_TOOL_ROUNDS = 2
const MIN_REPLY_LENGTH = 200
/** 闲聊长度上限：用户输入很短且无明显任务意图时不沉淀 */
const CHAT_LENGTH_LIMIT = 60

/**
 * 门禁：本轮对话是否值得沉淀为技能。
 *
 * 条件（全部满足才返回 true）：
 * - 本轮至少经历 2 次工具续轮（说明任务有步骤，不是一问一答）；
 * - 至少调用了 2 种不同工具（说明流程可抽象，不是单纯重复同一动作）；
 * - 回复足够长（内容有密度）；
 * - 用户输入不是一句闲聊。
 *
 * 现阶段只是给 UI/日志一个判断依据；真正的创建由模型通过
 * create_client_skill 发起（它会触发审批），这里不做主动 LLM 调用。
 */
export function shouldDistillSkill(signals: SkillDistillSignals): boolean {
  if (signals.toolRounds < MIN_TOOL_ROUNDS) return false
  if (new Set(signals.toolNames).size < 2) return false
  if (signals.replyLength < MIN_REPLY_LENGTH) return false
  if (signals.userText.trim().length <= CHAT_LENGTH_LIMIT) return false
  return true
}

/**
 * 端到端沉淀（给未来 UI / 定时触发用）。
 *
 * 调 /client/skills 创建 + saveLocalSkill 写入本地 + refreshLocalSkillRegistry
 * 热更新（全部在 createSkill 内完成）。不走 create_client_skill 的审批，
 * 只用于用户主动触发的场景；Agent 自主创建必须走 create_client_skill（带审批）。
 */
export async function distillExperienceToSkill(payload: {
  name: string
  description: string
  body: string
  allowedTools?: string[]
  category?: string
  tags?: string[]
  agentId?: number
  conversationId?: string
}): Promise<{ ok: boolean; skillId?: number; localPath?: string; error?: string }> {
  const { createSkill } = await import('@/services/api/client-characters')
  const response = await createSkill({
    name: payload.name,
    description: payload.description,
    body: payload.body,
    allowed_tools: payload.allowedTools ?? [],
    agent_id: payload.agentId,
    conversation_id: payload.conversationId,
    category: payload.category ?? 'skill',
    tags: payload.tags ?? [],
  })
  if (response.status !== 200 || !response.data?.skill_id) {
    return { ok: false, error: response.info || '技能创建失败' }
  }
  return {
    ok: true,
    skillId: response.data.skill_id,
    localPath: response.data.local_path,
  }
}
