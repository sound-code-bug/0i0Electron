# 登录页功能说明文档

## 一、功能概览

登录页位于 `/login`，保留**全局顶部菜单栏**但不显示应用侧边栏，提供完整的认证能力：

| 模块 | 说明 |
| --- | --- |
| 账号密码登录 | 手机号 / 邮箱 / 用户名 + 密码（支持明文/密文切换）、登录按钮、忘记密码入口 |
| 账号注册 | 手机号 / 邮箱 + 短信 / 邮箱验证码 + 密码强度校验，验证码自动识别发送渠道 |
| 首次资料完善 | 注册成功后弹窗填写自定义昵称、选择性别，支持跳过 |
| 忘记密码 | 验证账号 → 验证码 → 重置新密码 |
| 第三方登录 | 微信、Google，符合 OAuth 2.0 授权码模式规范；未配置凭证时自动降级为「模拟授权」演示模式 |
| 防刷机制 | 验证码发送 60s 冷却 + 登录连续失败 5 次锁定 15 分钟 |
| 响应式布局 | 桌面端左右分栏，移动端 / 平板单列自适应 |

## 二、目录结构

```
src/pages/login/
├── index.tsx                    # 页面入口：模式切换、布局、Toast、OAuth 弹窗
├── data.ts                      # OAuth 平台配置、应用凭证、品牌文案
├── README.md                    # 本文档
└── components/
    ├── types.ts                 # FormMode / FormCallbacks 共享类型
    ├── Field.tsx                # 通用输入框（图标/错误提示/右侧插槽）+ 密码可见性切换
    ├── LoginForm.tsx            # 登录表单（含演示账号快捷填充）
    ├── RegisterForm.tsx         # 注册表单（验证码 + 强度条）
    ├── ProfileSetupDialog.tsx   # 注册后的首次资料完善弹窗
    ├── ForgotForm.tsx           # 忘记密码表单
    ├── ThirdPartyLogin.tsx      # 微信 / Google 第三方登录入口
    ├── OAuthDialog.tsx          # OAuth 授权确认 + 账号绑定弹窗
    └── useCountdown.ts          # 验证码发送倒计时 hook

src/services/auth.ts             # 纯逻辑层（可单测）：校验 / 强度 / 脱敏 / 验证码 / 限流 / OAuth 绑定
src/components/GoogleIcon.tsx    # Google「G」品牌图标
```

## 三、使用说明

### 1. 登录

- 支持**手机号**（`1[3-9]` 开头 11 位）、**邮箱**、**用户名**（3-20 位字母数字下划线）三种账号格式。
- 点击「填入演示账号」可快速体验：账号 `13800000000`，密码 `Story@1234`。
- 密码框右侧眼睛图标可切换明文 / 密文显示。
- 登录成功自动写入 `localStorage: auth:session` 并跳转首页。

### 2. 注册

- 输入手机号或邮箱后，系统自动识别短信 / 邮件渠道。
- 点击「获取验证码」→ 60s 冷却倒计时（防刷）。
- **演示模式**下验证码直接显示在成功提示中（如「演示验证码：123456」），便于走通全流程；真实环境由服务端短信 / 邮件下发。
- 密码需通过强度校验（≥8 位 + 大小写 + 数字 + 特殊字符，弱于「良好」会拦截并提示）。
- 注册成功后展示资料完善弹窗，可填写自定义昵称并选择性别；点击「跳过」可直接进入工作区。

### 3. 第三方登录（OAuth 2.0）

- 采用标准**授权码模式**：授权跳转 → 用户确认 → 回调携带 `code + state` → 服务端换 `access_token` → 获取用户信息 → 账号绑定。
- 前端已内置微信（`open.weixin.qq.com/connect/qrconnect`）与 Google（`accounts.google.com/o/oauth2/v2/auth`）的授权端点构造与 `state` 防 CSRF 机制。
- **Google 登录**：已接入 Google Identity Services，点击后打开 Google 官方窗口完成身份验证；前端把 ID Token 提交到后端 `POST /api/v1/client/login/google`，由后端校验身份、绑定或创建账号并签发平台 Token。Client ID 可通过 `VITE_GOOGLE_CLIENT_ID` 覆盖。
- **Google 来源配置**：开发环境固定使用 `http://127.0.0.1:5173`。需在 Google Cloud Console 的 OAuth 2.0 客户端中，将该地址加入「已授权的 JavaScript 来源」；如果通过其他地址访问，则把浏览器地址栏中的完整 `scheme://host:port` 原样加入。
- **演示模式**：未配置凭证的平台会在本地模拟授权，完整跑通「授权 → 用户信息 → 绑定（绑定已有账号 / 创建新账号）→ 登录」。
- **接入其他真实平台**：在 `src/pages/login/data.ts` 的 `OAUTH_CREDENTIALS` 填入对应平台的 `clientId` 与 `redirectUri`，并在服务端实现 code 换 token 与用户信息接口（`src/services/auth.ts` 中 `simulateOAuthAuthorize` / `bindOAuthAccount` 为对接点）。

### 4. 安全设计

| 要求 | 实现 |
| --- | --- |
| 密码脱敏 | 输入框密文显示；提示文案中手机号 `138****8000`、邮箱 `zha***@example.com` 脱敏 |
| 传输加密 | 演示环境走本地模拟；真实部署由服务端强制 HTTPS/TLS 加密传输 |
| 密码存储 | 本地演示仅存 `hashSecret` 摘要；真实项目应在服务端使用 bcrypt / argon2 |
| 验证码防刷 | 60s 冷却、5 分钟有效期、连续输错 5 次作废 |
| 登录防暴力破解 | 连续失败 5 次锁定 15 分钟，锁定期间拒绝一切登录尝试 |
| CSRF 防护 | OAuth 授权携带随机 `state` 并校验回调 |

## 四、测试

```bash
# 单元测试（校验 / 强度 / 脱敏 / 验证码防刷 / 登录限流 / 注册 / 重置 / OAuth 绑定 / 网络异常）
pnpm exec vitest run test/auth.test.ts

# 端到端测试（登录页渲染 / 校验错误 / 密码切换 / 演示账号登录 / 注册 / 锁定）
pnpm test:e2e
```

e2e 覆盖场景：登录页全屏渲染、空表单校验错误、密码显示切换、错误密码提示、演示账号登录跳转、注册全流程（发码 → 填码 → 注册）、连续输错 5 次锁定。

## 五、路由集成

`src/App.tsx` 判断 `pathname === '/login'` 时只隐藏 `MainLayout` 中的侧边栏，顶部菜单栏仍全局常驻；其余页面保持侧边栏布局不变。
