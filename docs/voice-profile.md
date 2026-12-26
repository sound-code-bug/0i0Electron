# 音色档案（供应商无关的通用资产）

原则：音色不能绑死某个服务商。`voice_id` 是各家私有的，换供应商就失效，
所以专属音色存成一份与供应商解耦的**档案**，各家的 voice_id 只是档案里
`providers` 映射表的一项。

## 档案结构

存 `chat_user_settings.settings.voice_preferences.{agent_id}`（零迁移，
旧版单 voice_id 数据读取时自动升级为档案）。恢复默认 = 删除该键。

```jsonc
{
  "version": 2,
  "description": "22岁左右的女生，声音嗲一点，带点俏皮，语速偏慢", // 核心资产
  "params": { "gender": "female", "age_group": "20s", "speed": 0.9,
              "pitch": 0, "style_tags": ["younger", "sweeter", "playful", "slower"] },
  "descriptors": ["younger", "sweeter", "playful", "slower"],
  "style": "声音年轻有活力；甜美柔软，带一点撒娇感；语速放慢",
  "speed": 0.9,
  "source": "design",            // preset / design / clone
  "reference_audio": "voice-profiles/{user_id}/{agent_id}/reference.mp3",
  "providers": {                 // 各供应商落地结果，互不影响
    "minimax":    { "voice_id": "...", "model_id": 12, "model": "speech-02-turbo",
                    "method": "design", "status": "active", "created_at": "..." },
    "volcengine": { "voice_id": "...", "method": "clone", "status": "active" },
    "deepseek":   { "voice_id": "...", "method": "preset", "status": "stale" }
  },
  "voice_model_id": 12, "voice_id": "...", "voice_name": "...", // 兼容旧前端
  "updated_at": "..."
}
```

`reference_audio` 在 `storage/app/voice-profiles/` 下，是设计/试听时留存的
样本音频；它是跨供应商落地的钥匙（克隆的输入）。

## 合成路由与落地策略

语音消息 / 试听 / 经典通话走 `synthesize` 时，先选定语音模型，再由
`VoicePreferenceService::resolveForModel()` 按该模型所属供应商解析：

1. `providers[provider_key]` 为 `active` → 直接用该 voice_id；
2. 缺失或 `stale`（调过音色）→ 落地，顺序：
   a. 有参考音频且供应商支持克隆（火山、MiniMax）→ 用参考音频克隆；
   b. MiniMax → 用 `description` 音色设计，并把试听留作参考音频；
   c. 其它供应商 → 按描述词映射到其预置音色库最接近者；
3. 落地结果回填 `providers`；落地失败不阻断合成，回退预置映射，
   映射状态记 `failed` 并保留错误，下次合成重试真落地。

对话里调音色（`adjust_voice`）时：更新 description/params，旧映射全部
标记 `stale`，当前供应商先预置映射保证试听有声音；若后台配置了 MiniMax，
同时用新描述设计音色并更新参考音频。

## 实时通话限制

实时链路（Grok/Seed）通常没有克隆/设计落地接口：档案里任一映射的
voice_id 若在实时音色库内就直接用，否则把 description/风格/语速以指令
注入。也就是说实时通话的音色是“感觉接近”，不保证与语音消息同一声线；
要完全一致需实时供应商开放克隆音色接入。

## MiniMax 接入（需先生配置）

后台模型目录新增一条 `type=tts` 模型：

- provider：`MiniMax`
- request_url：`https://api.minimax.cn`（国内站；国际站 `https://api.minimax.io`，
  密钥与站点必须对应）
- request_auth：MiniMax 开放平台 API Key
- model_identifier：`speech-02-turbo`（快/省）或 `speech-02-hd`（质量）
- audio_voice：预置音色 id 逗号分隔（可选，预置映射回退用）

可选环境变量：`MINIMAX_VOICE_BASE_URL`、`MINIMAX_VOICE_MODEL`。
未配置时 MiniMax 适配不可用但不报错，调音色仍走预置映射。

## 成本说明

- MiniMax 音色设计：9.9 元/音色，在该音色首次用于合成时扣费；
  试听文本另按 2 元/万字符。设计音色需在 168 小时内首次合成激活，
  本实现调整后前端立即试听合成，满足激活条件。
- MiniMax 快速复刻：9.9 元/音色，同样首次合成扣费。
- 合成：speech-02-turbo 2 元/万字符，speech-02-hd 3.5 元/万字符。
- 每个供应商落地一次付一次克隆/设计费；同一档案在同一供应商只落地一次，
  之后复用映射。调音色会让旧映射 stale，下次合成重新落地，可能再次付费，
  建议后续把落地费用转成积分向用户收取（本轮未接计费）。

## 验证

```powershell
# H:\0i0\0i0Laravel
php artisan route:list
php artisan test
# H:\0i0\0i0Electron
pnpm typecheck
```

## 故障排查：角色拒绝换音色（2026-12-26 实测）

现象：用户说“换一个音色，少女的感觉”，角色以人设拒绝、没调工具。
根因组合：① 系统提示词只有 speak_text 规则、没有 adjust_voice 必须调用
规则，人设压过了工具描述；② 决策模型可能把换音色判成闲聊；
③ dev 默认连线上后端（vite 代理回退 `https://0i0.com.cn:8099/Api`），
本地新代码未部署时线上旧后端会裁掉 adjust_voice、且没有
`/client/voice/preference/*` 接口。已修：控制器工具层提示词新增
【调整音色·必须调用工具】、决策 criteria 明确换音色选 task、
前后端快速路径词表加入音色/声音/语音等词。

生效前提（二选一）：把 0i0Laravel 部署到服务器（8088/8099）并清缓存；
或 dev 切本地后端——`0i0Electron/.env.development` 设置
`VITE_API_PROXY_TARGET=http://127.0.0.1:8002/api/v1`，本地起
`php artisan serve --port=8002`，并重启 `pnpm dev`（改 vite 配置/
env 后必须重启，热更新不生效；头像 attach 代理同理）。
注意本地后端用本地数据库，线上账号 token 可能不通用。

手动：① 对话说“声音嗲一点，语速慢点”应播放试听；
② 后台把角色语音模型切到另一家供应商，再发语音消息，应自动落地并有声音；
③ 说“恢复默认音色”应切回角色默认。

## 大模型决策原则（2026-12-26）

- 不使用硬编码意图识别：已删除 VoiceAdjustIntent 确定性执行、DialogueFastPath 与前端 fast-chat 词表、casual_fast/voice_call_fast 快捷标记、explicitVoiceRequest 关键词门控。是否调音色、调成什么感觉，全部由大模型在 agent 循环中决策；后端只执行工具、校验参数、计费与日志，前端只执行工具并播放试听。
- 工具非常驻（2026-12-26 先生纠正）：`speak_text` / `adjust_voice` 留在 `voice` 能力组内，首轮不下发。后端能力索引常驻系统提示词，前端 `list_capabilities` / `load_capability` 工具描述与能力组摘要写清 voice 组工具与触发场景；模型先 `load_capability(key="voice")` 展开，下一轮实际调用 `speak_text`（发语音/朗读）或 `adjust_voice`（换声音/年轻一点/嗲一点/语速/恢复默认）。没展开前不得以「没有这个功能」拒绝，展开后不得只展开不调用。
- 决策模型未使用；对话统一走完整链路，不按关键词/执行模式裁剪工具。
- 提示词与工具描述是给大模型的指令，不属于硬编码决策。
- 复测：重启本地后端（`php artisan serve --host=127.0.0.1 --port=8002`）与前端（`pnpm dev`），对角色说「你能不能换一个音色，符合你现在身份的声音 少女的感觉」。预期链路：首轮 tools 只有元工具（list_capabilities/load_capability/load_skill/finish_turn 等），模型先 `load_capability(key="voice")`，下一轮 tools 含 `speak_text`/`adjust_voice`（tool_ids 或内联 schema），再实际调用 `adjust_voice` 并播放试听。日志查看：`0i0Laravel/storage/logs/laravel.log` 中 `model tool calls` 应依次出现 load_capability(voice) 与 adjust_voice；若首轮后直接拒绝或只展开不调用，说明模型未按能力索引/目录描述执行，下一步考虑换工具调用能力更强的模型或调整提示词/工具描述，不恢复硬编码、不改常驻。

## 故障排查：load_capability 后下一轮只剩 finish_turn（2026-12-26）

症状：模型已调用 `load_capability(key="voice")`，下一轮 timing 的
`model_tool_names` 只剩 `["finish_turn"]`，展开的 speak_text/adjust_voice
没进下一轮。

根因：后端 `TurnClosingService::shouldForceClose` 此前「有工具结果就
强制收尾」，把展开续轮裁成只剩 finish_turn。已改为只有客户端显式
`client_context.force_final=true`（轮次上限安全阀）才强制收尾；普通
工具续轮保留完整工具集。前端轮次上限时带 force_final，普通续轮带
tool_round。

日志预期：`model tool calls` 含 load_capability 且
`load_capability_keys=["voice"]` → 下一轮 `model_tool_names` 含
speak_text/adjust_voice → `model tool calls` 含 adjust_voice → 试听播放。
plugin_tools 缺登记警告：adjust_voice/set_agent_avatar 已代码登记，
迁移未跑也不刷警告、不影响展开。

## 回合守卫（finish_turn 自检强制执行）

模型模仿历史拒绝、不调用 `load_capability` 直接收尾时，通用回合守卫兜底
（非硬编码意图判断，决策仍归大模型）：

- 首轮支持 `tool_choice` 的供应商设 `required`，模型必须在元工具中选择
  （`load_capability` / `load_skill` / `finish_turn` 等）；DeepSeek 降级
  `auto`、Qwen 省略该字段，靠自检守卫。日志 `tool_choice mode` 记录模式。
- `finish_turn` 的 `self_check.has_actionable_request=true` 且本回合未调用
  任何业务工具（只 `load_capability` 不算完成）时，后端不接受收尾，
  自动续轮并注入系统提醒：先 `load_capability` 加载对应组并实际调用，
  不得直接拒绝。最多续 2 次防死循环，日志
  `finish_turn guard: actionable request without business tool` 记录触发。
- 自检判定标准：用户要求改变平台状态或产生真实产物即 actionable
  （调音色、换头像、发语音、出图、记事等），语气像闲聊、历史拒绝过
  都不影响判定；纯聊天才填 false。`self_check` 记入日志便于排查谎报。
- 历史中角色声称做不到/拒绝平台功能的台词视为已过期，不作为能力依据
  （注入层通用声明，不删数据、不关键词扫描）。

复测日志预期：`load_capability`（keys=["voice"]）→ 下一轮
`model_tool_names` 含 `adjust_voice` → `model tool calls` 含
`adjust_voice` → 试听播放；或先出现 guard 触发日志，续轮后完成上述链条。
建议新开会话与旧会话各测一次，旧会话验证历史污染是否被压住。

## 故障排查：load_capability 成功但下一轮没有展开工具（2026-12-26）

症状：日志 `model tool calls` 含 `load_capability` 且 keys=["voice"]，
但下一轮 `tool_ids` 与首轮相同、`inline_tools=0`，
`model_tool_names` 只有元工具 + finish_turn，模型无 adjust_voice 可调。

根因：展开状态靠「当前工具集里有没有组内工具」反推，且 compose 时
再按 availableTools 二次过滤；available 池与展开结果不一致时整组被丢。

修复：`finalizeAgentToolRound` 从 load_capability 成功结果提取
expandedCapabilityKeys，单聊/群聊跨轮显式累积并传入 compose；
已展开组工具不再按 allowedTools 二次过滤（load 时已做权限过滤）。
前端控制台日志 `[dialogue-tools] capability expanded` 与
`[dialogue-tools] round tools` 可看展开组与每轮工具名；
后端 `client chat tool payload` 日志新增 inline_tool_names。

验证：load voice → 下一轮 model_tool_names 含 speak_text/adjust_voice
→ model tool calls 含 adjust_voice → 试听。media 组同理含 set_agent_avatar。

## 语音条与表情（2026-12-26）

调音色/发语音成功后只自动播放一次、界面不留语音条的根因：
`VoiceReply` 组件只挂在 `item.voiceReply` 标记上，而该标记从未被置
true；`speak_text` / `adjust_voice` 工具结果也不带可渲染的音频信息。

修复：工具结果新增 `voice_bar{kind: voice|preview, text,
duration_seconds, expression}`，随工具记录落库；`Message.tsx` 从工具
记录派生语音条渲染（旧历史按工具参数兜底：speak_text 的 text、
adjust_voice 的 preview_text 或默认试听句），刷新/重进会话仍在，
可点击重播（按当前专属音色重新合成），只显示播放图标与时长，
不带右侧进度横线、不标注「试听」。去重：同一回合 adjust_voice
试听与随后的 speak_text 只显示一条语音条（由 speak_text 承载），
纯调音色无 speak_text 时保留试听条保证可重播；相同文本只留一条。

表情：此前只有角色级 emotion 字段、没有逐条消息表情链路。
现由模型决定：`finish_turn` / `speak_text` / `adjust_voice` 新增可选
`expression` 参数（emoji 或简短表情词），前端在角色名旁渲染；
不做关键词情绪判断。

## 感情层：回复与语音带情绪（2026-12-26，后端）

背景：调音色链路已通，但回复汇报腔、语音平读、表情只是标记。
先生要求少女感、嗲一点、亲昵有感情，语音和回复都加。后端改动：

- 回复感情：`ClientDialogueController::buildSystemPrompt` 注入
  【感情表达】指引（语气词、停顿、亲昵称呼、动作神态、情绪起伏、
  撒娇/委屈/开心与上下文匹配、禁汇报腔、不写死台词、人设优先——
  高冷人设不强行撒娇），语音通话契约同步；
  `ProgressiveToolExposure` 能力索引 voice 行与示例同步要求。
- 语音感情参数：`speak_text` / `adjust_voice` 新增模型决定的
  `emotion`（开心/撒娇/委屈/温柔/兴奋/平静/俏皮/害羞等，允许
  自由短词）+ `intensity`（0~1）。工具描述、能力索引、控制器
  工具层提示一致要求：发语音必带情绪、回复带感情、
  emotion / expression / 回复语气三处一致。迁移
  `2026_12_26_110000_add_emotion_to_voice_tools` 把参数合并进
  tools 表（幂等）；前端工具定义需同步透传 emotion/intensity 到
  `/client/voice/synthesize` 与 `/client/voice/preference/adjust`。
- TTS 透传（`VoiceEmotion` 便携翻译，情绪只认模型显式参数，
  已删除 MiniMax 从 style 关键词猜情绪的旧逻辑）：
  MiniMax 映射 `voice_setting.emotion` 枚举并按强度微调
  speed/pitch/vol；火山/OpenAI 兼容用 instructions 演绎指令 +
  语速微调近似；DeepSeek/Grok 无情绪参数，只记日志、靠台词
  语气词与停顿承载。自由短词映射不到枚举不硬凑，进指令文本。
- 便携档案：`default_emotion` / `default_emotion_intensity`
  存入音色档案（顶层 + params），调音色时由模型给出；之后发语音
  没带情绪时用它兜底，实时通话指令也带默认情绪风格。
  试听默认句改为带感情口语，不用汇报式句子。
- 日志：`voice_synthesize_emotion`、`voice_tts_emotion`
  （含 provider_emotion）、`voice_preference_adjusted` 记录
  emotion/intensity；TTS 缓存键 v2 含 emotion/intensity，
  同句不同情绪不串缓存。

复测预期：重启后端并跑迁移后，对话回复带语气词/停顿/亲昵称呼、
无汇报腔；调音色试听带撒娇/俏皮等情绪演绎；发语音时日志
`model tool calls` 中 speak_text 参数含 emotion/intensity，
`voice_tts_emotion` 的 provider_emotion 与之对应（如撒娇→happy），
expression 与回复语气一致。

## 语音缓存契约（前后端统一，2026-12-26 对齐）

前端 `src/services/voice-speech.ts` 与后端 0i0Laravel
`ClientVoiceController` / `ClientVoiceProfileController` /
`VoiceAudioCache` 共用同一契约，两边文档（本文与后端 `docs/voice-tts-cache.md`）保持一致。

请求（`POST client/voice/synthesize`，试听入口同样接受，均可选）：

- `cache_key`：前端键 `tts:v1:{agent_id}:{版本段}:{摘要}`（版本段
  URL 编码），或后端此前回传的 sha256 键。新合成时前端不知道实际
  档案版本，版本段为 `current`，后端解析实际版本后规范化回传
  （`current` → 实际版本），前端以回传值为准落语音条记录。
- `voice_profile_version`：旧条的档案版本（字符串/数字都收）。
  专属档案为 `profile_revision` 的字符串形式，复刻为
  `clone-{profile_id}-{updated_at 时间戳}`，角色默认音色为 `"0"`。
- `audio_path`：只有路径没有 URL 时带上；`audio_url` 仅作其缺失时
  的兜底来源（后端取路径段）。
- 重播命中：带 `audio_path` / 已规范化 `cache_key`（前端别名键或
  后端 sha256 键）时，后端先按文件命中同一音频直接返回
  `cache_hit=true`——不选模型、不触发音色落地、不查余额、不计费，
  带旧版本也不因当前档案已更新而重新合成。别名映射存
  `storage/app/voice-cache-meta/client-{sha256(前端键)}.json`，
  合成落盘与缓存命中时都记。`force_regenerate=true` 跳过重播命中。
- 旧文件已不存在（删除/从未落盘）且带旧版本时无法复现旧音色：
  按当前音色重新合成，回传实际版本与规范化到实际版本的
  `cache_key`，前端据此更新记录。

响应 JSON（`response_format=json` 的 `data`）：

```json
{
  "audio_url": "/attach/voice/7/9/<server_cache_key>.mp3",
  "audio_path": "attach/voice/7/9/<server_cache_key>.mp3",
  "duration": 7.02,
  "duration_seconds": 7.02,
  "text": "清理后的朗读文本",
  "emotion": "撒娇",
  "intensity": 0.8,
  "voice_profile_version": "3",
  "cache_key": "tts:v1:9:3:<摘要>",
  "server_cache_key": "<sha256>",
  "cache_hit": true,
  "points_charged": 0,
  "format": "mp3",
  "mime_type": "audio/mpeg",
  "agent_id": 9
}
```

- `duration_seconds` 与旧名 `duration` 同值（秒，解析不到为 `null`），
  前端两者都认；`voice_profile_version` 统一为字符串。
- `cache_key`：请求带前端键时回传规范化前端键，后端 sha256 键另放
  `server_cache_key`；请求没带前端键时 `cache_key` 即后端键。
- 重播命中旧文件时 `voice_profile_version` 回传文件当时版本，
  不冒充当前版本。

响应头（默认音频字节响应，两套同义并存，前端都认）：

| 前端约定名 | 后端旧名 | 值 |
| --- | --- | --- |
| `X-Audio-Url` | `X-TTS-Audio-Url` | 相对 URL |
| `X-Audio-Path` | `X-TTS-Audio-Path` | 便携相对路径 |
| `X-Duration-Seconds` | `X-TTS-Duration` | 秒（解析不到不发） |
| `X-Voice-Profile-Version` | `X-TTS-Voice-Profile-Version` | 字符串版本 |
| `X-Cache-Key` | `X-TTS-Cache-Key` | 同 JSON `cache_key` |
| `X-Cache-Hit` | `X-TTS-Cache-Hit` / `X-TTS-Cache` | `1`/`0`；后者 `hit`/`miss` |

另有 `X-TTS-Server-Cache-Key`、`X-TTS-Emotion`（URL 编码）、
`X-TTS-Intensity`、`X-TTS-Points-Charged`、`X-TTS-Voice` 等。
跨域时以上头必须在 `config/cors.php` 的 `exposed_headers`
（即 `Access-Control-Expose-Headers`）中暴露，否则浏览器/Electron
渲染层读不到；已全部列入，新增响应头时同步补。
