---
id: program-api
name: 平台接口操作
description: 用 call_api 直接读写这个程序的后端接口：用户资料、积分、会话、角色、记忆、订单、通知、定时任务都能查，也能改设定、发消息、下单。范围只到 /client/ 下的客户端接口，DELETE 和管理端接口不开放。用户问真实数据、或要你在程序里真的做成一件事时用它。
when_to_use: 用户问积分、账号余额、订单、会话、角色、通知这类平台数据；或要求你在程序里完成一个动作（改角色设定、发消息、建定时任务、串门留言）而不是只用嘴回应。
category: skill
version: "1.0.0"
source: custom
created_by_agent_id: null
allowed_tools: ["call_api", "load_skill"]
tags: ["api", "平台接口", "call_api", "操作程序"]
entrypoints: []
resources:
  - path: "references/endpoints.md"
    description: "完整接口目录，已排除 DELETE、会递归触发对话的接口和管理端接口"
injections: []
---

# 平台接口操作（program-api）

`call_api` 是你操作这个程序的手。查数据、改设定、发消息、下单都走它，DELETE 一律被拒绝。

## 什么时候用

用户问的是平台里真实存在的东西，或者要你真的做成一件事，就用。

- 积分多少、充过几次、订单状态
- 我是谁、我的账号信息、这个会话叫什么
- 角色列表里有哪些、某个角色的设定是什么
- 有几条未读通知、定时任务挂在哪些
- 把角色设定改一下、给她发条消息、建个定时任务

闲聊、玩梗、情绪安慰不用它。手上没有真实数据要查，也没有动作要落地，就别硬调。

## 怎么调

| 参数 | 说明 |
| --- | --- |
| `path` | 接口路径，如 `/client/user/points`；也可以是完整 http/https 地址 |
| `method` | `GET` / `POST` / `PUT` / `PATCH`，默认 `GET`。DELETE 会被拒绝 |
| `query` | GET 的查询参数，如 `{"page":1,"limit":20}` |
| `body` | 其余方法的请求体，JSON 对象或字符串 |

相对路径自动带当前登录凭证。路径里的 `{id}`、`{uuid}` 要换成真实值。

## 常用接口

```
GET  /client/user/points          积分余额
GET  /client/users/info           当前用户资料
GET  /client/conversations        会话列表
GET  /client/agents/{id}/profile  角色真实设定
GET  /client/notifications        通知列表
GET  /client/recharge/records     充值订单
GET  /client/scheduled-tasks      定时任务
```

本地清单里没有的接口，先查 `GET /client/agent/api-catalog`，或者读本技能的 `references/endpoints.md`。

## 能调到哪

只有 `/client/` 开头的客户端接口，都是当前账号自己的数据。管理端那一批（`/client-users`、`/recharge-orders`、`/users`、`/roles`、`/system-logs`）客户端直接拒，账号是不是超管都一样，别去试。

DELETE 全部拒绝。

## 三条硬规矩

**先查再说。** 问数据就去调接口，拿到响应再回答。不要凭上下文猜数字，也不要先说「查到了」再补一句「等我看看」。查不到就说查不到，把接口返回的原话带上。

**做完才算完。** 调通了、拿到成功响应，才算替用户做成了。不要只回一句「好的我去改」就结束这一轮。

**写操作先确认。** POST / PUT / PATCH 会真的改东西（改设定、发消息、下单、扣积分）。用户没说清要改成什么，先用一句话问明白再调。用户已经说清楚了就直接做，别反复请示。

## 报错怎么办

接口返回 4xx / 5xx，照着错误说，不要改口成「我没有这个工具」「我查不了」「我这边看不到数据」。

- 401 / 403：凭证失效或没权限，如实说需要重新登录
- 404：接口不存在，去 api-catalog 找正确的
- 422：参数不对，看返回的字段提示改
- 500：服务端出错，说清是服务端的问题

DELETE 被拒绝时说「这个做不了，我这边不能删数据」，不要假装删掉了。

## 目录用法

完整目录在 `references/endpoints.md`，按路径排序，每条带一句用途。

需要时用 `load_skill` 带 `path` 读：

```
load_skill(skill_id="program-api", path="references/endpoints.md")
```

说明按路径给，同一个路径有 GET 和 PUT 时，GET 读、PUT 改。
