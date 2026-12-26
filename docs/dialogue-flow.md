# 0i0 对话全流程梳理

> 梳理日期：2026-12-26。范围：`0i0Electron` 桌面端 + `0i0Laravel` 后端，普通单聊主链路；群聊、语音通话、微信共用其中大部分底层。

## 一句话总览

用户在桌面端输入 → 前端组装上下文、本地技能目录与渐进式工具集 → `POST /client/chat`（SSE）→ Laravel 做鉴权、意图与快速路径判断、记忆/知识/人设装配、模型与工具路由 → 模型流式输出，工具调用回客户端本地执行并续轮 → 前端用 SSE reducer 把事件落成消息气泡 → 后端落库、扣积分、写日志，异步做记忆沉淀与收尾。

## 1. 前端发送前（0i0Electron）

- 入口页面：`src/pages/dialogue/index.tsx`，输入框 `components/DialogueComposer.tsx`。
- 核心状态机：`src/pages/dialogue/hooks/useDialogueChat.ts`（约 200KB），负责发送、排队、重试、工具轮次、历史合并等，单聊与群聊共用底层在 `src/services/dialogue-agent-loop.ts`。
- 发送前组装：
  - 会话与角色：conversation uuid、agent、当前模型、附件图片/文件。
  - 本地技能目录（Level 0）：只上报技能 id + 一句话描述，完整 `SKILL.md` 由模型用 `load_skill` 按需读取；目录缓存 30 秒，注册表热更新主动失效。
  - 渐进式工具集：只下发元工具、常驻组和已展开能力组的真实 schema；模型需要其它能力时先 `load_capability` 展开，避免每轮把全部工具 schema 塞进输入 token。
  - 本地上下文：人设、记忆、客户端状态等由 `src/services/` 下的 persona / hermes-memory / client-context 等模块提供。
- API 层：`src/services/api/client-chat.ts`，`POST /client/chat` 为 SSE 流式对话；另有会话列表、历史消息、重新生成、编辑重发等接口。

## 2. 后端接收与预处理（0i0Laravel）

- 路由：`routes/api.php`（约 56KB 单文件），对话主入口对应 `app/Http/Controllers/Api/ClientDialogueController.php`。
- 该控制器约 18,922 行 / 948KB，是当前最大的单点风险：鉴权后处理、意图识别、快速路径、提示词装配、工具过滤、流式输出、落库收尾等大量逻辑集中在此。
- 预处理包括：
  - 身份与会话校验：customerAuth token、会话归属、角色、模型可用性与积分。
  - 意图与分流：`DialogueTurnGuard`、`DialogueFastPath`、`DialogueSearchRoute`、`DecisionModelService` 等判断本轮是闲聊秒回、搜索、图片理解、文件分析还是完整 Agent Loop。
  - 轻量轮工具裁剪：fast_chat 只保留搜索、抓网页、天气、选择器、进度、语音等极小工具集，降低首包延迟与输入 token。
  - 上下文装配：历史消息（工具轮压缩为摘要）、`AgentPersonaService` 人设、`AgentMemoryService` / Mem0 记忆、`KnowledgeBaseRetriever` 知识库、`Brain/*` 与 `VirtualLife/*` 的状态注入。
  - 工具与技能路由：`ProgressiveToolExposure`、`NativeSkillRouting` 决定本轮暴露哪些工具/技能；常驻工具包括能力目录、加载技能、用户选择/审批、进度消息、联网搜索、天气、应用内数据调用等。

## 3. 模型调用与流式输出

- 模型解析：`UserModelResolver` / `UserModelProvider` / `UpstreamModelCatalog` 处理用户自带 Key 与平台模型的解析、能力与计价。
- Provider 层：`app/Services/Ai/ModelProviders/Chat/*`（ChatGPT、DeepSeek、Qwen、Doubao 等），统一经 `ChatProviderFactory` / `ModelProviderManager` 创建，OpenAI Responses 流式由 `StreamsOpenAIResponses` 处理。
- 输出通道：SSE 事件流回前端，事件包括 start、chunk（可带 message_index 做分段气泡）、reasoning、tool_call、搜索来源、计费/余额、done、error 等。
- 表达层加工：`NaturalExpressionEngine`、`DialogueReplyStyle`、`ResponseDirector`、`ShortPromptBuilder` 等参与回复风格与分段。

## 4. 工具调用续轮（Agent Loop）

1. 模型在流中发出 tool_call，前端先把工具记录置为 running 并展示。
2. 工具在客户端本地执行（`src/services/agent-tools.ts` 及 browser / desktop / image / interaction 等工具模块），因为文件、桌面、浏览器、本地技能都在用户机器上。
3. 执行异常被统一转成标准工具结果，避免续轮停在 pending。
4. 一轮结束统一收口：补齐缺失结果、压缩工具结果正文、做整轮字符预算、把 `load_capability` 展开的新 schema 接回下一轮工具集。
5. 工具结果回传后端，模型继续生成，直到给出最终回复或达到轮次/预算上限。

## 5. 前端渲染与状态落点

- SSE 事件经 `src/pages/dialogue/utils/sse-reducer.ts` 纯函数归约成消息列表状态：分段回复自动拆气泡，工具状态 running/done/error，中断时把未完成工具标为 error。
- 展示组件：`MessageTimeline`、`Message`、`MessageBubble`、`Thinking`、`ToolDetail`、`WebSearchSources`、`MessageCostMeta` 等分别呈现正文、思考、工具、来源与费用。
- 历史与缓存：`useDialogueHistory`、`message-cache`、`conversation-list-cache` 负责历史拉取与本地缓存；实时推送走 `RealtimeProvider` 长连接（通知、主动消息等）。

## 6. 后端收尾与异步沉淀

- 落库：会话与消息写入 `AgentConversation` / `AgentMessage` 等模型，含 token、积分、耗时、工具记录、图片/视频元数据。
- 计费与日志：`PointsService` 扣积分，`LlmLogService` / ChatReplyLog 记录模型调用。
- 收尾服务：`ClientDialogueFinalizer`、`TurnClosingService` 做本轮收口；`FinalizeClientChat` Job 异步处理后续工作。
- 记忆与反思：`AgentMemoryService`、`ClientExtractFactsController`、`AgentReflectionService` 做事实抽取、记忆更新与反思；主动消息由 `ClientProactiveController` / `HeartbeatSchedule` 等调度。

## 当前主要风险（按优先级）

1. **后端对话控制器过大**：`ClientDialogueController.php` 约 18,922 行，改一处容易牵动全链路，测试与评审都困难。
2. **前端对话 Hook 过大**：`useDialogueChat.ts` 约 200KB，发送、流式、工具、历史、计费状态耦合在一起。
3. **路由单文件**：`routes/api.php` 约 56KB，接口分组与权限边界不直观。
4. **框架版本偏旧**：Laravel 8，PHP 约束 `^7.3|^8.0`，安全与依赖兼容风险随时间上升。
5. **备份/临时文件散落源码**：2026-12-26 盘点，Electron 有 38 个 `.bak-*` 文件，Laravel 有 3 个 `.bak-*` 与根目录 5 个 `tmp_*` 文件；`.gitignore` 尚未覆盖这类文件，有误提交风险。

## 建议改造顺序（先改改）

1. 先做低风险卫生：给两个仓库 `.gitignore` 增加 `*.bak*`、`tmp_*` 等规则；把现有备份文件移到仓库外归档或回收站（可恢复），不直接永久删除。
2. 给对话主链路补一张事件契约表：SSE 事件名、字段、前端处理、后端产生点，先冻结契约再拆代码。
3. 后端按职责拆控制器：预处理/分流、上下文装配、工具暴露、流式输出、收尾落库分别抽 Service，控制器只做编排；每拆一块跑现有 tests。
4. 前端按职责拆 Hook：发送队列、SSE 归约、工具轮次、历史合并、计费状态拆开，保留现有纯函数与单测。
5. 最后再评估 Laravel 升级路径（先升 PHP 与依赖兼容，再升框架大版本），不要与对话拆分同时进行。

## 架构原则：大模型决策（2026-12-26）

所有内容通过大模型 agent 循环决策：是否调用工具、调哪个工具、传什么参数，均由主模型决定。后端/前端只做工具执行、权限、计费、格式校验与日志。已删除关键词意图识别、fast path 词表、图片策略关键词层、视频意图拦截、桌面任务关键词状态机、只说不做 nudge、决策模型分类链的消费。保留安全风控、权限审批、计费、工具回执校验、轮次上限安全阀与渐进式能力目录（模型自主展开）。
