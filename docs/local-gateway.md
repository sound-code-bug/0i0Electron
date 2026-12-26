# 本地网关架构（本地程序 → 本地后端 → 线上服务器）

## 架构

```
0i0 Studio (Electron dev, Vite 5173)
   │  /Api/*  ──► http://127.0.0.1:8002/api/*   （本地 Laravel）
   │  /attach/* ─► http://127.0.0.1:8002/attach/*（本地 public/attach，缺失回退线上 8088）
   ▼
本地 Laravel (127.0.0.1:8002)  ── OnlineGatewayProxy 中间件
   ├─ 本地处理：对话 chat(SSE)、调音色 adjust_voice/voice preference、记忆、语音、技能/工具等本地新逻辑
   └─ 转发线上：登录/注册/刷新 token、充值、版本检查、验证码等以线上为准的接口
        ▼
线上服务器 https://0i0.com.cn:8099/Api/*（附件 https://0i0.com.cn:8088/attach/*）
```

打包版不受影响：仍直连线上。本地改的代码（调音色、提示词、记忆接口等）
在本地后端立即生效，不用等部署；测稳后再部署同一套代码到线上。

## 启动顺序

1. 本地后端（`H:\0i0\0i0Laravel`）：
   ```powershell
   php artisan serve --host=127.0.0.1 --port=8002
   ```
2. 前端（`H:\0i0\0i0Electron`）：
   ```powershell
   pnpm dev
   ```
   改过 `vite.config.ts` 或 `.env.development` 后必须重启 `pnpm dev`，热更新不生效。

## 配置项

前端（`0i0Electron/.env.development`，不配则用本地默认）：
- `VITE_API_PROXY_TARGET`：默认 `http://127.0.0.1:8002/api`。
  切回线上直连：`https://0i0.com.cn:8099/Api`。
- `VITE_ATTACH_PROXY_TARGET`：默认 `http://127.0.0.1:8002`（本地附件，缺失由本地后端回退线上）。
  切回线上附件：`https://0i0.com.cn:8088`。

后端（`0i0Laravel/.env`，只写开关与地址，不写密钥到代码）：
- `ONLINE_GATEWAY_ENABLED`：本地开发默认开（APP_ENV=local），线上默认关。
  部署到线上时保持关闭或不设，避免线上转发自己。
- `ONLINE_GATEWAY_BASE_URL`：默认 `https://0i0.com.cn:8099`。
- `ONLINE_GATEWAY_ATTACH_BASE_URL`：默认 `https://0i0.com.cn:8088`。
- `ONLINE_GATEWAY_TIMEOUT` / `ONLINE_GATEWAY_CONNECT_TIMEOUT`：秒。

转发白名单在 `config/services.php` 的 `online_gateway.online_prefixes`，
按需增删；不在白名单的接口一律本地处理。

## 哪些走本地、哪些走线上

走线上（白名单）：`v1/client/login`、`register`、`token/refresh`、
`v1/client/recharge`、`v1/app/version`、验证码 `v1/get_uid`、
`v1/captchaImage`、`v1/cacheImg`、`v1/client/captchaImage`。
账号与充值以线上为准，本地不伪造积分、不存明文密钥，鉴权头原样透传。

走本地：对话、调音色、记忆、语音合成/通话、图片/视频生成、技能与工具、
会话与角色数据等。对话 SSE 在本地生成，不经网关，无流式透传问题；
白名单里的流式响应由中间件流式透传。

注意：积分扣减与余额以线上为权威来源，由本地后端经网关保证与线上
一致，前端不做本地/线上区分。模型调用走现有模型供应商配置，
不在本地伪造。

## 积分余额显示（前端）

- 余额就是余额，不区分本地/线上：后端保证积分与线上一致（线上为权威
  来源），前端不做本地/线上区分标注。
- 余额权威来源是后端 `GET /client/user/points`；对话页横幅、充值页、
  个人中心、侧边栏「剩余积分」都读这个接口，不读 `userInfo.points`
  快照。历史消息气泡上的「剩余 N 积分」是那条回复扣费当刻的快照，
  之后 TTS/工具扣费不回写它，不能拿它判断当前余额。
- 对话页在每轮对话/工具扣费结束、收到 `points-updated` 广播、窗口聚焦/
  恢复可见时重拉余额，并有 20 秒兜底轮询；充值成功会广播
  `points-updated`。「积分已用完」只在后端返回真实余额不足时出现，
  充值/刷新后自动清除；横幅里的「查看余额」会先真拉一次余额，恢复了
  就留在对话页。
- 线上不可达 / 计费服务不可用时，前端显示「积分服务暂时不可用，请稍后
  重试」，余额处显示 `--`，不显示旧快照兜底。

## 鉴权说明

登录转发线上，token 由线上签发；本地接口用同一套 JWT 校验
（`AuthenticateChatUser` + `LegacyJwt`），因此本地 `.env` 的 JWT/APP 密钥
必须与线上一致，且本地库里要有该用户行，否则本地接口会 401
（「token 无效」或「用户不存在」）。处理办法：把本地 `.env` 密钥改成与线上
一致（只改本地文件，不要把密钥写进代码或文档），并同步一份用户数据到本地库。

## 部署到线上时

同一套代码部署即可：线上 `APP_ENV` 不是 local，网关默认关闭；
确认线上 `.env` 没有 `ONLINE_GATEWAY_ENABLED=true`。前端打包版直连线上，
与本地网关无关。

## 故障排查

- 页面接口全 502/连不上：本地 Laravel 没起或不在 8002，先起后端再重启 `pnpm dev`。
- 登录成功但对话 401：本地 JWT 密钥与线上不一致，或本地库没有该用户，见上。
- 头像破图：确认 `/attach` 代理指向本地 8002 且本地后端在跑；
  本地没有的附件会自动回退线上 8088，仍 404 说明线上也没有该文件，需同步附件。
- 调音色复测：重启后端与 `pnpm dev` 后，对角色说
  「你能不能换一个音色，符合你现在身份的声音 少女的感觉」，
  预期：模型调用 `adjust_voice`、播放试听、角色以人设口吻问满意吗，
  不再直接拒绝。再说「恢复默认音色」应切回默认。
- 想确认请求走了哪边：看响应头 `X-0i0-Local-Gateway: online` 表示转发线上，
  没有该头表示本地处理。
