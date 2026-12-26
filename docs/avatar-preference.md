# 专属头像覆盖（换头像不改服务器默认头像）

## 设计

与音色档案同构，两层数据：

- **角色默认头像**：`agents.avatar`，服务器配置，所有人默认看到它，换头像永不改写它。
- **用户专属覆盖**：`chat_user_settings.settings.avatar_preferences.{agent_id}`
  = `{ path, source: upload|generated|custom, updated_at }`，
  只影响该用户看到的头像；删键即恢复默认。存在服务器用户设置里，跨设备同步。

显示优先级统一：**专属覆盖 > 服务器默认**。会话列表、消息气泡、右侧角色卡
共用同一份生效头像（`agentAvatarUrl`），专属变化时广播
`agent-avatar-preference-changed` 事件即时刷新三处。

## 接口（chat.auth）

- `GET /client/avatar/preference?agent_id=` 查询生效/默认/专属头像
- `POST /client/avatar/preference` `{agent_id, path, source}` 保存专属覆盖
  （path 只接受本站附件图片路径 `attach/...`，拒绝外链与目录穿越）
- `DELETE /client/avatar/preference` 或 `POST /client/avatar/preference/reset`
  `{agent_id}` 恢复服务器默认头像

会话列表新增字段（兼容旧字段）：`agent_icon` 返回生效头像，
另有 `agent_avatar_default` / `agent_avatar_override` / `effective_avatar`；
历史消息的 `agent.icon` 同样为生效头像，并带 `avatar_override` / `default_avatar`。

## 工具（大模型决策）

`set_agent_avatar` 在 `media` 能力组内，非常驻、首轮不下发
（2026-12-26 先生纠正）。后端能力索引常驻系统提示词，前端
`list_capabilities` / `load_capability` 工具描述与 media 组摘要写清
本组工具与触发场景；模型先 `load_capability(key="media")` 展开，
下一轮实际调用 `set_agent_avatar`（或 generate_image/generate_selfie/
generate_video）。没展开前不得以「没有这个功能」拒绝，展开后不得
只展开不调用。是否调用由大模型在 agent 循环中决定，后端不做硬编码
意图判断。参数：

- `action=set|reset`
- `image_path`：已有图片的 `attach/...` 路径（用户上传图/已生成图）
- `description`：没给图时想要的样子，系统走现有 `generate_image`
  链路生成方形头像图后保存为专属覆盖

提示词规则：用户要求换头像必须调用工具，不得以人设拒绝；
完成后以角色口吻问满意度。手动入口在右侧角色卡：
「换专属头像」（上传）/「恢复默认头像」。

## 验证步骤

1. 重启本地后端（`php artisan serve --host=127.0.0.1 --port=8002`）
   与前端（`pnpm dev`），跑 `php artisan test`、`pnpm typecheck`。
2. 对话说「给你换个头像」：预期模型先 `load_capability(key="media")`，
   下一轮 tools 含 `set_agent_avatar`（tool_ids 或内联 schema），再实际
   调用它；生成/保存后列表、气泡、角色卡头像同时变化；日志
   `storage/logs/laravel.log` 的 `model tool calls` 应依次出现
   load_capability(media) 与 `set_agent_avatar`。若直接拒绝或只展开
   不调用，看日志首轮 tools 与能力索引是否下发，不恢复硬编码/常驻。
3. 角色卡手动上传一张图：三处头像即时更新。
4. 说「恢复默认头像」或点角色卡按钮：三处回到服务器默认头像。
5. 确认服务器默认未变：后台/数据库看 `agents.avatar` 仍是原值；
   或换另一个账号看同一角色，仍是默认头像。

## 限制

- 群聊成员头像仍用服务器默认（专属覆盖只作用于单聊角色展示）。
- 生成头像走现有图片生成计费；专属覆盖本身不额外收费。
- 线上打包版需部署后端新代码后才有接口与工具。
