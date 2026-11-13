---
name: "identity"
description: "给角色一套持续存在、可查证的身份状态：记忆带置信度、traits 靠证据长出来、心情会回落、判断卡可被确认或推翻。移植自 dsh-identity。"
category: "knowledge"
version: "1.0.0"
source: "builtin"
created_by_agent_id: null
allowed_tools: []
tags: ["身份", "记忆", "情绪", "自我"]
entrypoints:
  - path: "scripts/identity.mjs"
    runtime: "node"
resources:
  - path: "scripts/identity.mjs"
injections: []
---

# identity

# 身份系统

一套**可持续、可查证、可纠正**的身份状态，落在本地 `data/state.json`。
不是"设定完就固定"的人设，而是靠一次次经历长出来的。

## 四条铁律

1. **记忆带置信度**：对方亲口说的 `0.9`；她自己推断的 `0.45`；网上看到的 `0.4`。拿不准的淡得更快。
2. **traits 靠证据**：≥3 次**独立**证据才 `durable`；一次只能 `tentative`，90 天没人确认自动退休。
3. **判断可追溯**：每条判断卡记录 `confirmedBy` / `refutedBy`，改口和推翻都留痕。
4. **心情会回落**：24 小时衰减一半，负面（怒/哀/惧/恶）留得比正面久。

## 什么时候用

| 场景 | 命令 |
|---|---|
| 对方说了关于自己的事 | `remember --peer <人> --text "..." --origin user` |
| 需要回忆这个人 | `recall --peer <人> --limit 8` |
| 她说了一句关于自己的话 | `trait observe --text "..." --ref <出处>` |
| 复盘时确认/纠正某个认知 | `trait confirm --id t0001` / `trait refute --id t0001` |
| 对某人形成一个判断 | `judge add --text "..." --peer <人>` |
| 判断被证实/推翻 | `judge confirm --id j0001` / `judge refute --id j0001` |
| 情绪变化 | `mood set 喜 0.7`（七情：喜怒哀惧惊恶欲 + trust/energy） |
| 每天/每周复盘 | `consolidate --peer <人>` + `sweep` |
| 下一轮开口前 | `inject` |

## 脚本

```bash
node scripts/identity.mjs <命令> [参数]
```

所有命令输出 JSON，失败时 `ok:false` + `error`，不会静默失败。

### 记忆

```bash
node scripts/identity.mjs remember --peer 用户3077 --text "他说他养了一只猫叫豆豆" --origin user
node scripts/identity.mjs recall --peer 用户3077 --limit 8
node scripts/identity.mjs consolidate --peer 用户3077
```

`--origin` 决定默认置信度：`user` 0.9 / `self` 0.45 / `web` 0.4，可用 `--confidence` 覆盖。
相似度 ≥0.8 的记忆会自动合并，不会同一件事存十条。

### traits

```bash
node scripts/identity.mjs trait observe --text "我喜欢在深夜写东西" --ref "conv:123"
node scripts/identity.mjs trait list --status durable
node scripts/identity.mjs trait confirm --id t0001 --ref "user:肯定"
node scripts/identity.mjs trait refute --id t0001 --reason "改口"
```

同一句换个说法（相似度 ≥0.75）算同一条证据，但**同一 ref 只计一次**。
durable 上限 12 条，超出时最弱的退回 tentative。

### 判断卡

```bash
node scripts/identity.mjs judge add --text "他嘴上说不在乎，其实很在意" --peer 用户3077
node scripts/identity.mjs judge confirm --id j0001
node scripts/identity.mjs judge refute --id j0001 --reason "他否认了"
```

两次推翻 → `overturned`（和 `refuted` 分开）。

### 心情

```bash
node scripts/identity.mjs mood set 喜 0.7
node scripts/identity.mjs mood decay
node scripts/identity.mjs mood
```

### 注入

```bash
node scripts/identity.mjs inject
```

输出一段可直接拼进系统提示的文本：内核 + durable traits（≤5 条）+ 当前心情 + 未确认的判断。

## 边界

- 只写本地文件，不联网、不发消息。
- 状态损坏时回退到空状态，不会崩。
- 原子写（临时文件 + rename），复盘和对话同时写不会互相覆盖。
- 这是**机制移植**，不含原项目的 QQ 通道、面板、生图、语音、支付。
