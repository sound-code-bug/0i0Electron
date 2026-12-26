# 对话链路审计与修复记录（2026-12-26）

范围：skill/API 工具、图片/视频生成、上下文、语音消息/通话、记忆。
原则：证据确凿且可机械验证的直接修；涉及计费冻结、幂等、队列等结构性改造的列入未修并说明。

## 对话调音色（新功能）

模型：角色默认音色为基线（`agents.voice_model_id/voice_id`），用户不满意时在对话里
表达感觉（更年轻/嗲一点/俏皮/语速慢…），模型调用 `adjust_voice` 工具：
后端 `VoicePreferenceService` 在当前语音模型音色库中按描述映射选音色，
叠加语速与风格指令，保存为用户-角色专属音色
（`chat_user_settings.settings.voice_preferences.{agent_id}`），
前端随即用新音色合成并播放试听。满意即生效：后续语音消息、试听、
经典通话走 `synthesize` 时专属音色优先；实时通话在音色库兼容时换音色、
风格/语速以指令注入。不满意继续调（在专属基础上叠加），
说「恢复默认音色」走 `adjust_voice action=reset` 删除专属覆盖。

接口：`GET /client/voice/preference`、`POST /client/voice/preference/adjust`、
`POST /client/voice/preference/reset`。

说明：现有 TTS 是「选音色 ID + 语速 + 风格指令」，没有在原音色上参数化
合成新音色的接口（克隆需样本音频，走已有 ChatUserVoiceProfile）。
因此「合成音色」落地为音色库映射 + 参数叠加；要真合成需接克隆样本流程。

## 已修复

- 视频首帧参考图判断反转（相对路径必失败）→ 校验 data:image。
- 视频轮询单次失败终止工具 → 重试 3 次；超时/取消结果带 task_id 防重复生成。
- 视频后端轮询瞬时异常永久判死 → 保持 running 记录错误；并发轮询扣费原子占位防重复扣。
- 图片接口无用户放行免费出图 → 401；扣费张数去重且不超过请求张数。
- 客户端本地记忆 hash 缓存键无用户绑定可跨用户读取/投毒 → 键加 user:agent 前缀。
- 跨会话记忆 unique('id') 未查 id 只剩一条 → 查询带 id 并过滤工具/系统消息。
- Mem0 远端与本地镜像重复注入 → 按 mem0_id 去重；远端内容截断 1200 字。
- speak_text 不带 agent_id，角色音色/专属音色不生效 → 前端透传 agent_id。
- 专属音色被全局复刻默认音色覆盖 → synthesize 中专属优先。

## 未修（结构性，需单独排期）

- 图片/视频积分真冻结与结算/释放、服务端推进视频任务、tool_call_id 幂等键：
  涉及计费与任务状态机，需配合线上数据与测试推进，不能盲改。
- 上下文 token 预算闸门、工具续轮记忆复用、system prompt 去重：
  需特征测试覆盖后分步做。
- 其余审计项见最终报告。

## 追加修复（skill/API、语音、记忆审计后）

- DialogueTextService 缺类闭合括号（上一轮抽取遗留，可能 parse error）已补；
  load_skill/load_capability 长文本豁免工具名写错已改。
- 本地技能上限前端 100 / 后端 50 不一致整轮 422 → 后端放宽到 100。
- call_api 路径未解码/未规范化可绕过白名单 → 解码+dot-segment 规范化，
  拒绝反斜杠/编码斜杠；请求头白名单；query 全方法透传；无 status 不再假成功。
- capability 别名被前置校验挡死 → hasCapabilityGroup 先归一化。
- 语音 options 返回 voice_entries（id/name/gender）；preview 校验音色在目录内。
- 记忆：remember_memory 写入/遗忘端点不存在（必然 404）→ 补 store/forget
  路由与方法，同 predicate 旧值失效，forget 同步删 Mem0 与关联边；
  单删同步清关联边。
- Hermes 云端恢复读 json.facts 而非 data.facts 永远拉不到 → 已修；
  切账号竞态下旧 uid 快照不再用新 token 上传。

## 未修（结构性，见最终报告）

- 工具结果守卫静默丢弃/文本回收 id 脱节/别名 name_mismatch：需前后端
  pending 登记协议统一，单独排期。
- 语音：输入框 Web Speech 在 Electron 必然失败应接后端 ASR；经典通话
  双重变速；Seed 实时 Key 下发主进程；实时通话计费。均需联调验证。
- 记忆：Mem0 镜像过滤、学习闸门、召回排序、删除统一清理、Hermes
  快照合并墓碑等，需数据层改造与回归测试。
