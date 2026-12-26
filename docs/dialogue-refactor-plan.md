# 对话核心改造计划

> 2026-12-26 盘点并推进。原则：先冻结 SSE 事件契约，再小步抽取，每步可回滚、可跑现有测试；不同时做 Laravel 大版本升级。

## 已完成（2026-12-26）

- 两个仓库 `.gitignore` 增加 `*.bak`、`*.bak-*`、`*.orig`、`tmp_*`、`*.tmp` 等规则。
- Electron 37 个源码 `.bak-*`、Laravel 3 个 `.bak-*` 与 5 个根目录 `tmp_*` 已移入 Windows 回收站（可恢复，未永久删除）。`soul/**/SOUL.enc.bak` 属用户数据备份，保留未动。
- 删除 `0i0Laravel/routes/api.php` 末尾遗留的临时路由 `tmp-adult-covers`（注释写明用完删除；该路由会拉起本机进程，不应留在正式路由表）。
- **路由拆分完成**：`routes/api.php` 只剩 require 入口（18 行），拆为
  `routes/api/public.php`、`routes/api/client.php`、`routes/api/admin.php`。
  机械校验：拆分前后 `Route::` 行顺序与集合一致（416 处，仅多 2 个 `v1` 分组包裹），
  注册顺序、中间件、命名不变。仍需在 PC 上跑 `php artisan route:list` 做最终对比。
- **后端第一批抽取完成**：新增 `app/Services/Ai/Dialogue/DialogueLanguageService.php`
  （语言识别/锁定纯逻辑）与 `DialogueTextService.php`（工具结果压缩、token 估算、UTF-8 清洗），
  控制器保留委托包装、调用点不变；`ClientDialogueController.php` 18,922 → 18,514 行。
- **前端第一批抽取完成**：新增 `src/pages/dialogue/utils/reference-images.ts`
  （参考图缓存/历史参考图）与 `utils/desktop-task.ts`（桌面任务意图/状态、历史合并），
  Hook 内 re-export 原导出名；`useDialogueChat.ts` 4,621 → 4,305 行。
- **Laravel 升级盘点完成**：见 `0i0Laravel/docs/laravel-11-upgrade.md`
  （当前锁定版本、目标版本、结构改动点、执行顺序与验收标准）。
  未直接改 `composer.json/lock`，避免无验证状态让线上装不上。

## 盘点数据

### 后端 `ClientDialogueController.php`

- 原 18,922 行、222 个方法；第一批抽取后 18,514 行。
- `chat()` 单方法约 7,201 行（约第 999–8,199 行），是拆分第一目标。
- 次大方法：`buildSystemPrompt` 约 584 行、`analyzeChatWithDecisionModel` 约 291 行、`guardGroupFabricatedFileClaim` 约 254 行、`lifeActivity` 约 219 行。

### 前端 `useDialogueChat.ts`

- 原 4,621 行；第一批抽取后 4,305 行，核心 Hook 仍占绝大部分。
- 已有可复用纯函数层：`sse-reducer.ts`、`tool-loop.ts`、`dialogue-agent-loop.ts`，拆分应沿用这一方向。

### 路由 `routes/api.php`

- 原约 695 行、416 处 `Route::`；已拆为 public/client/admin 三个文件，入口只做 require。

## 剩余改造

### 阶段 1：冻结契约（不改行为）

- 列 SSE 事件表：事件名、字段、后端产生点、前端 reducer 处理、落库字段。
- 给 `chat()` 主路径补特征测试：闲聊秒回、搜索轮、工具续轮、图片轮、群聊轮各一条，断言事件序列与落库结果。

### 阶段 2：后端拆 `chat()`

按顺序抽取为独立 Service，控制器只编排，每抽一块跑 tests：

1. 请求预处理与分流（鉴权后校验、意图、fast path、搜索路由）。
2. 上下文装配（历史压缩、人设、记忆、知识库、Brain/VirtualLife 注入）。
3. 工具/技能暴露（常驻白名单、轻量轮裁剪、渐进式展开）。
4. 流式输出（SSE 事件发送、分段回复、计费事件）。
5. 收尾（落库、扣积分、日志、Finalize Job 派发）。

目标：控制器降到 2,000 行以内，`chat()` 降到 300 行以内。
（第一批纯逻辑抽取已完成，见上；主流程拆分需配合特征测试逐步推进。）

### 阶段 3：前端拆 `useDialogueChat`

1. 发送队列与重试。
2. 工具轮次执行与续轮（复用 `dialogue-agent-loop.ts`）。
3. 历史合并与缓存。（历史合并已随 desktop-task 抽出）
4. 计费/余额状态。

目标：Hook 只保留状态编排，纯逻辑全部进 utils/services 并带单测；每步跑 `pnpm typecheck` 与现有 vitest。
（第一批参考图/桌面任务抽取已完成，见上。）

### 阶段 4：路由拆分（已完成，待 route:list 对比）

- 已按 `api/public.php`、`api/client.php`、`api/admin.php` 拆分并机械校验顺序一致。
- 待在 PC 上跑 `php artisan route:list` 与拆分前输出做最终对比。

### 阶段 5：Laravel 升级（盘点已完成，待执行）

- 线上 PHP 已确认是 8.2（2026-12-26），满足 Laravel 11（PHP ≥8.2）。
- 详细清单见 `0i0Laravel/docs/laravel-11-upgrade.md`；8 → 9 → 10 → 11 逐级升，
  每级跑全量 tests；不与对话拆分同批上线。

## 验证清单（每阶段）

- 后端：`php artisan test` 相关用例、`php artisan route:list` 对比。
- 前端：`pnpm typecheck`、vitest、桌面端手动发一轮闲聊 + 一轮工具调用。
- 回滚：每阶段一个独立提交，出问题只回滚该提交。
