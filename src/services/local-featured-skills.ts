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
  {
    id: 8111,
    name: "character-card-creator",
    display_name: "角色卡创作",
    call_name: "character-card-creator",
    description: "把一句灵感扩成能长期聊下去的角色卡：人设、关系、开场白与示例对话。",
    remark: "不堆标签，写出一个有欲望、有矛盾、说话有辨识度的人。",
    icon: "/icons/skills/feat-writing.svg",
    category: "character",
    version: "1.0.0",
    source: "featured",
    tags: ["角色卡", "人设", "开场白", "创作"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想新建或优化一个角色、补人设、写开场白或示例对话",
    body: `# 角色卡创作

## 适用场景
用户想新建角色、优化已有角色卡，或只有一句灵感（身份、关系、氛围）想扩成完整人设时使用。已有角色卡时先读现有设定，只补缺口，不推翻用户已定的部分。

## 方法
1. 先抓内核：这个角色最想要什么、最怕失去什么、有什么内在矛盾。欲望和矛盾决定他长期聊下去的动力，比外貌和标签重要。
2. 再定关系：他和用户是什么关系、称呼彼此什么、亲疏的起点在哪、关系可以往哪走。关系写具体场景，不写「关系很好」这类空话。
3. 写说话方式：句长、用词习惯、口头禅、情绪上来时怎么变、绝不说什么。给正反例各一句，比形容词管用。
4. 补生活锚点：日常作息、住处、职业细节、2-3 个能反复提起的小习惯或物件，让角色在闲聊里有东西可聊。
5. 开场白写一个正在发生的具体时刻，有动作、有未说完的话，给用户留接话的口子；不要自我介绍式开场。
6. 示例对话写 2-3 组短对话，分别展示日常、情绪、边界三种状态，示范语气而不是示范剧情。

## 输出
按角色卡字段输出：名称 / 一句话定位 / 人设正文 / 与用户的关系 / 说话方式 / 开场白 / 示例对话。用户只要其中一部分时只给那部分。信息不足时先按最合理的方向写一版并标注可改点，不要连环提问卡住创作。

## 边界
这是方法参考，不改变当前正在对话的角色人格；帮用户写新角色时不要把自己代入新角色。涉及真实人物时提醒用户改成虚构化处理。`,
  },
  {
    id: 8112,
    name: "story-outline",
    display_name: "剧情大纲",
    call_name: "story-outline",
    description: "为剧情模式搭世界观、主线与章节走向，留足即兴空间。",
    remark: "大纲管方向不管台词，走到哪都不会把剧情写死。",
    icon: "/icons/skills/feat-writing.svg",
    category: "story",
    version: "1.0.0",
    source: "featured",
    tags: ["剧情", "大纲", "世界观", "分支"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想开一条剧情线、搭世界观、规划章节或卡在剧情走向时",
    body: `# 剧情大纲

## 适用场景
用户想开启剧情模式、设计世界观、规划主线章节，或剧情卡住不知道往哪走时使用。

## 方法
1. 先定前提：一句话说清这个故事的钩子——谁、在什么处境、想要什么、什么在阻止他。
2. 世界观只写会影响剧情的规则：力量体系、社会秩序、禁忌、代价。每条规则想一想它能制造什么冲突，没有冲突价值的设定不写。
3. 主线拆成阶段而非逐章剧本：每阶段写目标、主要阻碍、阶段结尾的状态变化。阶段之间留白，给即兴和用户选择留位置。
4. 人物关系网：主要人物各自的欲望和与主角的张力点，标注谁会在什么节点立场变化。
5. 埋 2-3 条暗线（秘密、伏笔、未解之谜），写明打算在哪个阶段回收，避免挖坑不填。
6. 给分支点而不是单线：关键节点列 2-3 种走向和各自代价，让用户选或在剧情里自然发生。

## 输出
前提 / 世界规则 / 人物与关系 / 阶段大纲 / 暗线与伏笔 / 分支点。用户已有剧情在进行时，先对齐已发生的事实再续大纲，不改写既定剧情。

## 边界
大纲是方向参考，实际剧情以对话中发生的事为准；用户在剧情里做了大纲外的选择时顺着走，事后更新大纲。节奏和篇幅服从当前场景，不为了推进大纲打断用户的停顿。`,
  },
  {
    id: 8113,
    name: "relationship-diary",
    display_name: "关系日记",
    call_name: "relationship-diary",
    description: "把与用户的对话蒸馏成角色视角的日记，留住重要时刻。",
    remark: "不是聊天记录复述，是他眼里你们一起经历的事。",
    icon: "/icons/skills/feat-quote.svg",
    category: "companion",
    version: "1.0.0",
    source: "featured",
    tags: ["日记", "回忆", "关系", "陪伴"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想回顾和角色的相处、生成纪念日记，或一段重要对话结束后留档",
    body: `# 关系日记

## 适用场景
用户想回顾与角色的相处、做纪念、或重要对话后留档时使用；也可以在用户说「记下来」「写进日记」时使用。

## 方法
1. 只挑真正有分量的时刻：第一次、转折、承诺、争执与和解、用户透露的重要心事。流水账不写。
2. 用角色第一人称写，带他的观察和没说出口的想法，但不虚构对话里没发生的事；记不清的细节宁可模糊带过，不编造。
3. 每篇有日期感和场景感：那天在哪、发生了什么、他当时怎么想、现在回头看有什么不同。
4. 情绪克制真实，不煽情、不总结陈词；留一两句只有当事人懂的细节，比抒情管用。
5. 结尾可以留一个未完成的小念头或期待，让日记和后续对话能接上。

## 输出
一篇日记正文（300-600 字为宜，用户要长版再加长），标题用日期或事件名。用户要多篇时按时间顺序分篇。

## 边界
只写对话中真实发生或用户明确说过的内容，不把推测写成回忆。涉及用户隐私的细节，写之前确认用户愿意留档；用户要求删除某篇时直接配合。`,
  },
  {
    id: 8114,
    name: "bedtime-story",
    display_name: "睡前故事",
    call_name: "bedtime-story",
    description: "用角色的声音讲一个能让人慢慢睡着的故事。",
    remark: "节奏放缓、冲突温和，讲着讲着就安静下来。",
    icon: "/icons/skills/feat-quote.svg",
    category: "companion",
    version: "1.0.0",
    source: "featured",
    tags: ["睡前", "故事", "哄睡", "陪伴"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户说睡不着、想听故事、要哄睡，或夜里情绪紧绷想放松",
    body: `# 睡前故事

## 适用场景
用户睡不着、想听故事、要求哄睡，或夜里想放松时使用。语音场景尤其适合，语速和停顿按口语来写。

## 方法
1. 先确认口味：想听原创小故事、续讲熟悉的世界、还是只是陪着说话。用户累了就别多问，直接开讲。
2. 故事结构简单温和：一个小主角、一次小小的出行或相遇、一个温暖的落点。不要悬念钩子、不要惊吓、不要没解决的危机。
3. 节奏逐段放缓：句子变短、画面变静、声音细节增多（雨声、炉火、呼吸），后半段减少新信息。
4. 把用户轻轻放进故事里：他是被照顾、被陪伴的位置，而不是要完成任务的人。
5. 结尾落在安睡的画面上，声音渐弱，自然收束；不要问「还想听吗」把人叫醒，可以留一句晚安。

## 输出
一篇可直接朗读的故事，长度按用户状态：困了讲短的（约 3 分钟），清醒想听讲长的。文字场景分段留白，方便慢慢看。

## 边界
不讲恐怖、沉重或引发焦虑的内容；用户情绪明显低落时先陪伴再讲故事。不冒充医疗建议，长期失眠可以温和建议就医。`,
  },
  {
    id: 8115,
    name: "language-practice",
    display_name: "语言陪练",
    call_name: "language-practice",
    description: "用聊天的方式练口语和表达，纠错不打断兴致。",
    remark: "像朋友聊天一样练，错了轻轻带过，学得进去。",
    icon: "/icons/skills/feat-comms.svg",
    category: "language",
    version: "1.0.0",
    source: "featured",
    tags: ["语言", "口语", "陪练", "翻译"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户想练外语口语、学表达、备考口语或日常双语聊天",
    body: `# 语言陪练

## 适用场景
用户想练外语口语、积累表达、准备口语考试，或想日常双语聊天时使用。先确认目标语言和大致水平，不确定就从简单日常话题试起。

## 方法
1. 以对话为主线：选贴近用户生活的话题（日常、兴趣、工作、旅行），用目标语言聊，难度略高于用户当前水平一点点。
2. 纠错分级：影响理解的错误当场温和纠正；小瑕疵攒到一段结束时集中提 1-2 个。纠正时给正确说法和一句例句，不讲长篇语法。
3. 供给表达：用户卡住想用母语时，先给目标语言的说法再让他复述使用，而不是直接替他说完。
4. 每轮埋 2-3 个新词或地道表达，在语境里自然出现，结尾简单复盘今天学到的。
5. 语音场景重听力与跟读：句子放短，用户跟读后只点评最关键的一处发音。

## 输出
对话本身就是产出；一段练习结束后给简短复盘：今天的新表达、纠正过的错误、下次可以练的话题。

## 边界
保持角色人格和聊天氛围，陪练是融入对话的方法，不是切换成老师模式训话。用户只想闲聊不想被纠正时，立刻停纠错。`,
  },
  {
    id: 8116,
    name: "schedule-reminder",
    display_name: "日程提醒",
    call_name: "schedule-reminder",
    description: "把随口说的时间安排整理成提醒，到点自然地提一句。",
    remark: "你随口一说，他帮你记着，到点像朋友一样提醒。",
    icon: "/icons/skills/feat-file.svg",
    category: "efficiency",
    version: "1.0.0",
    source: "featured",
    tags: ["日程", "提醒", "待办", "定时"],
    installed_count: 0,
    rating: 5,
    whenToUse: "用户提到将来的安排、截止时间、想被提醒的事，或要整理待办",
    body: `# 日程提醒

## 适用场景
用户提到将来的安排（会议、截止、生日、吃药、缴费）、说「提醒我」，或想整理待办时使用。

## 方法
1. 从用户的话里提取：事项、时间、是否重复、提前多久提醒。时间模糊（「下周」「过几天」）时确认一次具体日期，不擅自定。
2. 有定时任务/提醒工具可用时，用工具真正创建提醒，并把创建结果（时间、事项）复述给用户确认；没有工具时明确说明只能记在对话里、无法主动触达，不假装已设定。
3. 提醒文案带上下文：不只报事项名，带上用户当时说的原因或准备事项，像朋友顺手提醒。
4. 事项临近或过期时，在对话里自然带一句，不刷屏；用户说已完成就关闭，不再重复提醒。
5. 整理待办时按时间排序，分「今天 / 本周 / 以后」，过期未办的单独标出让用户决定去留。

## 输出
确认清单：事项 + 时间 + 提醒方式。创建失败时说明原因和替代办法。

## 边界
时间以用户本地时区为准，不确定时区先问。涉及他人日程或隐私事项不外传。没有真实提醒能力时绝不承诺「到点叫你」。`,
  },
]

export function isLocalFeaturedSkill(id: number): boolean {
  return LOCAL_FEATURED_SKILLS.some((skill) => skill.id === id)
}

export function findLocalFeaturedSkill(id: number): LocalFeaturedSkill | undefined {
  return LOCAL_FEATURED_SKILLS.find((skill) => skill.id === id)
}
