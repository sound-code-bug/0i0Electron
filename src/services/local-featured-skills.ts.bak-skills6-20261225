import type { Skill } from "@/services/skill-catalog"

/**
 * 本地精选技能：不依赖服务端目录，安装时直接写入本地 skills 目录，
 * AI 通过本地技能注册表真正加载。ID 使用 8000 段避免与服务端冲突。
 */
export interface LocalFeaturedSkill extends Skill {
  /** SKILL.md 正文，安装时写入本地目录 */
  body: string
  whenToUse: string
}

export const LOCAL_FEATURED_SKILLS: LocalFeaturedSkill[] = [
  {
    id: 8101,
    name: "meeting-insights",
    display_name: "会议洞察分析",
    call_name: "meeting-insights",
    description: "从会议记录里提炼决策、待办、风险与责任人。",
    remark: "把零散纪要变成能直接跟进的行动清单。",
    icon: "/icons/skills/meeting.svg",
    category: "text",
    version: "1.0.0",
    source: "featured",
    tags: ["会议", "纪要", "待办", "决策"],
    installed_count: 0,
    rating: 5,
    whenToUse: "会议结束后整理纪要，或从长记录里找结论和待办",
    body: `# 会议洞察分析

## 目标
把会议记录整理成可执行的结构化结论。

## 步骤
1. 通读记录，标出所有决策、待办、风险和未决问题。
2. 每条待办补全：事项、责任人、截止时间、验收标准；缺失的标注「待确认」，不要编造。
3. 区分「已决定」和「讨论中」，避免把建议写成结论。
4. 单独列出争议点与需要跟进的风险。

## 输出
分四块：关键决策 / 行动清单 / 风险与阻塞 / 待确认问题。行动清单用表格，其余用短条目。

## 边界
不臆测责任人和日期；涉及人事、财务、法务的结论提醒用户复核。`,
  },
  {
    id: 8102,
    name: "file-organizer",
    display_name: "文件整理助手",
    call_name: "file-organizer",
    description: "按类型、日期与 project 规则归类杂乱的文件夹。",
    remark: "给下载目录和桌面做一次不删文件的清爽整理。",
    icon: "/icons/skills/feat-file.svg",
    category: "system",
    version: "1.0.0",
    source: "featured",
    tags: ["文件", "整理", "归档"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想整理下载目录、桌面或某个杂乱文件夹",
    body: `# 文件整理助手

## 目标
在不丢失文件的前提下，提出并执行一套归类方案。

## 步骤
1. 先列出目录结构和文件类型分布，不急着移动。
2. 按「类型 / 日期 / 项目」三种维度设计目录，优先沿用用户已有命名习惯。
3. 所有移动、重命名操作前先向用户展示计划并获得确认。
4. 遇到同名文件不覆盖，追加序号或移到冲突目录。

## 输出
整理方案 + 移动清单 + 需要用户确认的冲突项。

## 边界
绝不擅自删除文件；不碰系统目录和隐藏配置；路径不确定时先问。`,
  },
  {
    id: 8103,
    name: "content-research-writer",
    display_name: "内容调研写作",
    call_name: "content-research-writer",
    description: "围绕一个主题做资料检索并写出有引用的成稿。",
    remark: "从选题、提纲到初稿一次完成，关键事实都标来源。",
    icon: "/icons/skills/feat-writing.svg",
    category: "writing",
    version: "1.0.0",
    source: "featured",
    tags: ["写作", "调研", "引用"],
    installed_count: 0,
    rating: 5,
    whenToUse: "要写一篇有资料支撑的文章、报告或公众号内容",
    body: `# 内容调研写作

## 目标
产出一篇结构清晰、事实可核查的成稿。

## 步骤
1. 明确读者、目的和篇幅，先给出提纲让用户确认方向。
2. 围绕每个分论点检索资料，记录来源链接或出处。
3. 写初稿时把关键事实与来源对应，无法核实的标注「待核实」。
4. 结尾给出延伸阅读与仍需确认的问题。

## 输出
提纲 + 成稿 + 来源清单。

## 边界
不编造引用和数据；不把推测写成事实；敏感 topic 提醒用户复核。`,
  },
  {
    id: 8104,
    name: "internal-comms",
    display_name: "内部沟通写作",
    call_name: "internal-comms",
    description: "把复杂事项写成清楚、得体的团队内部沟通。",
    remark: "通知、复盘、请求支持，都能写得专业又不生硬。",
    icon: "/icons/skills/feat-comms.svg",
    category: "writing",
    version: "1.0.0",
    source: "featured",
    tags: ["沟通", "邮件", "通知", "复盘"],
    installed_count: 0,
    rating: 5,
    whenToUse: "要写团队通知、项目复盘、跨部门请求或状态同步",
    body: `# 内部沟通写作

## 目标
让信息在组织内被准确理解并推动下一步行动。

## 步骤
1. 先确定受众、语气和要对方做什么。
2. 结论前置，背景放后面；一份沟通只保留一个主要诉求。
3. 用短段落和要点，避免堆砌术语和长句。
4. 结尾明确下一步、责任人和时间。

## 输出
可直接发送的文本，附一句「核心诉求」摘要。

## 边界
不替用户做承诺；涉及绩效、人事、财务的表述保持中性并提醒复核。`,
  },
  {
    id: 8105,
    name: "invoice-organizer",
    display_name: "发票整理助手",
    call_name: "invoice-organizer",
    description: "从票据里提取金额、日期与抬头，整理成报销台账。",
    remark: "把一堆发票照片变成一张能对账的表格。",
    icon: "/icons/skills/feat-invoice.svg",
    category: "data",
    version: "1.0.0",
    source: "featured",
    tags: ["发票", "报销", "台账", "表格"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户要整理发票、报销单或费用凭证",
    body: `# 发票整理助手

## 目标
把票据信息结构化，生成可核对的报销台账。

## 步骤
1. 逐张识别：日期、金额、抬头、税号、类型、事由。
2. 字段看不清的标「待核实」，不要猜测金额或抬头。
3. 按日期排序，检查重复票据并单独列出。
4. 汇总总金额与分类小计。

## 输出
表格台账 + 汇总金额 + 待核实与重复项清单。

## 边界
不伪造票据信息；涉及税务和合规的判断提醒用户找专业人员复核。`,
  },
  {
    id: 8106,
    name: "raffle-winner-picker",
    display_name: "抽奖选择器",
    call_name: "raffle-winner-picker",
    description: "从名单里公平随机地抽取获奖者，支持去重和权重。",
    remark: "年会、群活动抽奖用的小工具，过程可复现。",
    icon: "/icons/skills/feat-raffle.svg",
    category: "efficiency",
    version: "1.0.0",
    source: "featured",
    tags: ["抽奖", "随机", "活动", "有趣"],
    installed_count: 0,
    rating: 5,
    whenToUse: "要从名单中随机抽取中奖者或分组",
    body: `# 抽奖选择器

## 目标
公开、公平、可复现地产生随机结果。

## 步骤
1. 确认候选名单、中奖名额和是否允许重复中奖。
2. 说明随机方法（例如给名单编号后用随机数生成器），让用户能看到过程。
3. 逐个抽取并即时公布，已中奖者在允许重复为否时移出候选池。
4. 记录抽取时间、随机种子或方法，便于复盘。

## 输出
中奖名单 + 抽取过程记录。

## 边界
不暗中操纵结果；结果有争议时重新抽取并说明规则。`,
  },
  {
    id: 8107,
    name: "domain-name-brainstormer",
    display_name: "域名创意生成",
    call_name: "domain-name-brainstormer",
    description: "围绕品牌含义想出一批好记、可注册的域名候选。",
    remark: "起名卡壳时来一波脑暴，顺便附上含义解释。",
    icon: "/icons/skills/feat-domain.svg",
    category: "design",
    version: "1.0.0",
    source: "featured",
    tags: ["起名", "域名", "脑暴", "有趣"],
    installed_count: 0,
    rating: 5,
    whenToUse: "要给项目、产品或活动想域名或名字",
    body: `# 域名创意生成

## 目标
产出一批简短、好记、贴合品牌含义的域名候选。

## 步骤
1. 明确品牌关键词、目标受众和想要的调性。
2. 从缩写、谐音、合成词、意象词几个方向各想一批。
3. 每个候选附一句含义和适用场景。
4. 标注需要去查询注册状态，不声称域名一定可注册。

## 输出
候选清单（按推荐度排序）+ 含义说明 + 查询建议。

## 边界
不保证域名可注册；不故意使用他人商标。`,
  },
  {
    id: 8108,
    name: "theme-factory",
    display_name: "主题配色工厂",
    call_name: "theme-factory",
    description: "为页面或小工具快速生成一套协调的主题配色。",
    remark: "给个关键词就产出一套能直接用的设计 token。",
    icon: "/icons/skills/feat-theme.svg",
    category: "design",
    version: "1.0.0",
    source: "featured",
    tags: ["配色", "主题", "设计", "有趣"],
    installed_count: 0,
    rating: 5,
    whenToUse: "要给界面、PPT 或小工具配一套主题色",
    body: `# 主题配色工厂

## 目标
根据关键词生成一套可落地、对比度达标的配色方案。

## 步骤
1. 确认关键词、使用场景和明暗模式需求。
2. 给出主色、强调色、中性色与语义色，说明各自用途。
3. 检查正文与背景的对比度，保证可读性。
4. 输出可直接使用的 CSS 变量。

## 输出
配色方案 + 使用说明 + CSS 变量片段。

## 边界
不只堆砌好看的颜色，要考虑可访问性和实际场景。`,
  },
  {
    id: 8109,
    name: "daily-quote",
    display_name: "每日一言",
    call_name: "daily-quote",
    description: "每天给一句应景的短句，附一点轻松解读。",
    remark: "打开客户端就能收到一点小惊喜，纯图一乐。",
    icon: "/icons/skills/feat-quote.svg",
    category: "content",
    version: "1.0.0",
    source: "featured",
    tags: ["每日", "短句", "治愈", "有趣"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想要一句每日激励、治愈或有趣的短句",
    body: `# 每日一言

## 目标
用一句短句给用户一点轻松的情绪价值。

## 步骤
1. 根据当天氛围或用户当前话题挑一句贴合的短句。
2. 用一两句话解释为什么选它，保持轻松不鸡汤。
3. 可以附一个很小的话题延展，让对话继续。

## 输出
短句 + 简短解读。

## 边界
不编造名人名言出处；不确定来源时只说「一句话」而不署名。`,
  },
  {
    id: 8110,
    name: "decision-coin-flip",
    display_name: "选择困难终结器",
    call_name: "decision-coin-flip",
    description: "把纠结的选择拆成维度对比，再给出一个带理由的建议。",
    remark: "选择困难症专用，帮你把「随便」变成有依据的决定。",
    icon: "/icons/skills/feat-decision.svg",
    category: "reasoning",
    version: "1.0.0",
    source: "featured",
    tags: ["决策", "纠结", "对比", "有趣"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户在两个或多个选项之间反复纠结",
    body: `# 选择困难终结器

## 目标
把模糊的纠结变成清晰对比，并给出一个可执行建议。

## 步骤
1. 列出所有选项和用户真正在意的判断维度。
2. 逐项对比，标出每个选项的明显优势和代价。
3. 给出倾向性建议并说明前提，同时告诉用户什么情况下该改选另一个。
4. 如果差异真的很小，用抛硬币式随机并明确告诉用户结果只是打破僵局。

## 输出
对比表 + 建议 + 改变建议的条件。

## 边界
重大决策（健康、法律、财务）只做分析，替用户保留最终判断。`,
  },
]

export function isLocalFeaturedSkill(id: number): boolean {
  return LOCAL_FEATURED_SKILLS.some((skill) => skill.id === id)
}

export function findLocalFeaturedSkill(id: number): LocalFeaturedSkill | undefined {
  return LOCAL_FEATURED_SKILLS.find((skill) => skill.id === id)
}
