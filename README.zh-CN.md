# 0i0 Studio 桌面端使用说明

0i0 Studio 是一个基于 **Electron + React 19 + TypeScript + Vite + Tailwind CSS v4** 构建的 AI 智能体桌面工作台。它把对话、智能体（角色）、技能与工具扩展、定时任务、图片 / 视频生成、语音、记忆和本机桌面能力整合在同一个客户端里。

本文档面向使用者与开发者，说明如何安装、启动、使用各项功能，以及如何构建、发布和排查常见问题。

[English](README.md) | 简体中文

---

## 一、环境要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11 x64（桌面控制助手与 NSIS 安装包目前仅支持 Windows） |
| Node.js | `>= 20.19.0` 或 `>= 22.12.0` |
| 包管理器 | pnpm |
| 后端服务 | 开发环境默认使用本机后端 `http://127.0.0.1:8002`，也可切换到线上接口 |
| 构建桌面助手 | Windows 自带的 `.NET Framework 4.x` 与 `csc.exe`，无需额外安装 .NET SDK |

---

## 二、快速开始

```sh
# 1. 进入项目目录
cd 0i0Electron

# 2. 安装依赖
pnpm install

# 3. 启动开发环境
pnpm dev
```

`pnpm dev` 会依次完成：

1. 执行 `scripts/build-desktop-helper.mjs`，在 Windows 下用系统自带的 `csc.exe` 编译桌面控制助手 `DesktopHelper.exe`（非 Windows 平台自动跳过）。
2. 启动 Vite 开发服务器 `http://127.0.0.1:5173`（端口固定，不会自动换端口）。
3. 由 `vite-plugin-electron` 编译 `electron/main` 与 `electron/preload` 到 `dist-electron/`，并启动 Electron 窗口。

Vite 开发代理规则（见 `vite.config.ts`）：

| 路径 | 代理目标 | 说明 |
| --- | --- | --- |
| `/Api` | `VITE_API_PROXY_TARGET`（默认 `http://127.0.0.1:8002/api/v1`） | 去掉 `/Api` 前缀后转发，支持 WebSocket 与 SSE 流式响应 |
| `/attach` | `VITE_ATTACH_PROXY_TARGET`（默认 `http://127.0.0.1:8002`） | 头像、附件等同源加载 |
| `/ws` | `wss://0i0.com.cn:8092` | 实时消息通道 |

> 首次打开如果停留在登录页，可使用登录页的「填入演示账号」快速体验：账号 `13800000000`，密码 `Story@1234`。

### 仅浏览器预览（不启动 Electron）

```sh
pnpm exec vite --config vite.web.config.ts
```

浏览器预览服务运行在 `http://127.0.0.1:5174`。该模式下没有 Electron 主进程能力（设置以弹窗形式打开，桌面控制、微信绑定、本机文件读取等不可用），仅用于调试页面与样式。

---

## 三、环境变量

开发配置在 `.env.development`，生产配置在 `.env.production`。

### `.env.development`（默认连本机后端）

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/Api` | 前端请求的统一前缀 |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:8002/api/v1` | 开发代理的接口地址 |
| `VITE_ATTACH_BASE_URL` | `/` | 附件地址前缀，走同源 `/attach` |
| `VITE_ATTACH_PROXY_TARGET` | `http://127.0.0.1:8002` | 开发代理的附件地址 |
| `VITE_USE_MOCK` | `false` | 是否启用 Mock 数据 |
| `VITE_REQUEST_TIMEOUT` | `60000` | 请求超时（毫秒） |
| `VITE_UPDATE_API_BASE` | `/Api` | 更新检查接口前缀 |

需要临时连线上调试时，把 `VITE_API_PROXY_TARGET`、`VITE_ATTACH_BASE_URL`、`VITE_ATTACH_PROXY_TARGET` 三行改回文件末尾注释中的线上地址即可。

### `.env.production`

| 变量 | 说明 |
| --- | --- |
| `VITE_API_BASE_URL` | Web 端使用同源 `/Api` |
| `VITE_API_PROXY_TARGET` | Web 部署时 Nginx 内部代理目标 |
| `VITE_DESKTOP_API_BASE_URL` | 桌面端直连的独立后端入口 `https://0i0.com.cn:8088/Api` |
| `VITE_ATTACH_BASE_URL` | 桌面端附件地址 |
| `VITE_WS_URL` | 实时消息 WebSocket 地址 |
| `VITE_UPDATE_API_BASE` / `VITE_UPDATE_ATTACH_BASE` | 自动更新接口与附件地址 |

此外，Google 登录的 Client ID 可通过 `VITE_GOOGLE_CLIENT_ID` 覆盖（详见 `src/pages/login/README.md`）。

---

## 四、可用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 编译桌面控制助手并启动 Vite + Electron 开发环境 |
| `pnpm helper:build` | 只重新编译 Windows 桌面控制助手 `DesktopHelper.exe` |
| `pnpm build` | 构建渲染进程并打包桌面安装包 |
| `pnpm release:patch` | 递增修订号（patch）后构建并打包 |
| `pnpm release:minor` | 递增次版本号（minor）后构建并打包 |
| `pnpm release:major` | 递增主版本号（major）后构建并打包 |
| `pnpm version:show` | 只输出版本管理脚本解析到的版本号 |
| `pnpm preview` | 本地预览 `vite build` 产物 |
| `pnpm typecheck` | 对渲染进程与 Electron 配置文件分别执行 TypeScript 类型检查 |

运行测试（测试文件与源码同目录，命名 `*.test.ts`）：

```sh
pnpm exec vitest run
```

---

## 五、功能使用说明

### 1. 登录与账号

- 入口：`/login`。登录页保留顶部菜单栏，但不显示侧边栏。
- 支持手机号、邮箱、用户名 + 密码登录，密码可切换明文 / 密文显示。
- 支持注册（手机号 / 邮箱验证码，60 秒冷却）、忘记密码、微信 / Google 第三方登录。
- 演示账号：`13800000000` / `Story@1234`（登录页可一键填入）。
- 未登录访问业务页面会被 `AuthGuard` 拦截并引导到登录页；退出登录会清理本机的用户态数据（通知、消息缓存、置顶、权限、记忆等）。

### 2. 主界面与导航

左侧侧边栏分为三个板块（窄屏 ≤ 900px 时自动变为抽屉）：

| 板块 | 页面 |
| --- | --- |
| 工作区 | 对话工作台 `/`、会话中心 `/dialogue`、定时任务 `/scheduled-tasks` |
| 发现与创作 | 角色广场 `/characters/agents`、扩展中心 `/extensions`、我的创作 `/scenes`、图片生成 `/imageGeneration`、视频生成 `/videoGeneration` |
| 账户 | 我的音色 `/voice-profiles`、消息通知 `/notifications`、积分充值 `/recharge`、个人中心 `/personal` |

桌面端顶部还有全局菜单栏（文件 / 编辑 / 视图 / 工具 / 窗口 / 帮助），支持主题切换（明亮 / 黑暗 / 跟随主题）、缩放、全屏、开发者工具、检查更新等。

常用快捷键：

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+1` ~ `Ctrl+9` | 切换侧边栏第 1 ~ 9 个导航项 |
| `Ctrl+N` | 新建对话 |
| `Ctrl+,` | 打开设置 |
| `Ctrl+B` | 显示 / 收起侧边栏 |
| `Ctrl+Shift+B` | 显示 / 隐藏程序菜单 |
| `F11` | 全屏切换 |
| `F12` / `Ctrl+R` | 开发者工具 / 重新加载 |
| `F1` | 帮助与反馈 |
| `Ctrl+Shift+U` | 检查更新 |

### 3. 对话工作台与会话中心

- **对话工作台** `/`：新建或继续与智能体对话，支持附件上传、表情面板、模型切换、工具调用过程展示、思考过程、文件变更卡片、图片 / 视频消息、语音输入等。
- **会话中心** `/dialogue`：管理历史会话，支持搜索、置顶、分组、切换角色；可在侧边栏展开角色信息、浏览器标签页，并可弹出独立的语音通话窗口与电脑使用（Computer Use）流程。
- **定时任务** `/scheduled-tasks`：创建与管理周期或一次性任务，由客户端后台轮询执行并配合消息通知提醒。

### 4. 扩展中心（技能与工具）

扩展中心是管理智能体能力的主要入口，分为发现、已安装、创建三个页面。

#### 4.1 发现扩展 `/extensions`

- 页面采用「左侧分类 + 右侧内容」布局：左侧为「全部」及各分类及数量，右侧为搜索、类型切换、排序与卡片网格。
- 按类型切换 **技能 / 工具**：
  - **技能**：可复用的方法与指令，安装后写入本地技能目录，按需为智能体提供做事方法。
  - **工具**：可执行能力，安装后模型可直接调用。
- 支持关键词搜索、分类筛选、按默认 / 安装量等排序。
- 卡片展示图标、名称、简介、分类与安装量；可安装、启用、停用、查看详情。

#### 4.2 已安装扩展 `/extensions/installed`

- 顶部可按「全部 / 启用中 / 已停用」筛选，并展示各自数量。
- 技能支持启用、停用、卸载；工具扩展支持安装 / 卸载（停用）。
- 加载失败、状态更新失败、本地目录同步失败都会有明确文字提示，不会只靠颜色区分。
- 与列表同步：登录后客户端会自动把服务器上已启用的技能同步到本地目录；停用或卸载时同步移除本地副本。

#### 4.3 创建私有技能扩展 `/extensions/create`

用于创建或编辑自己的技能扩展，并提交审核：

- 基础信息：名称、调用名（小写字母 / 数字 / 连字符 / 下划线）、简介、图标、分类、版本号。
- 触发与说明：触发词最多 8 个、每个 ≤ 12 字；「何时使用」说明 ≤ 500 字。
- 指令正文：≤ 4000 字，页面提供包含「目标 / 什么时候用 / 执行步骤 / 输出要求 / 失败处理」的模板。
- 支持保存草稿（编辑已有扩展）与提交审核。

#### 4.4 本地技能目录

- 开发环境：项目根目录下的 `skill/uid-<UID>/<技能ID>-<名称>/SKILL.md`。
- 安装版：可执行文件同级的 `skill/` 目录。
- 技能按登录用户 UID 隔离；主进程文件监听技能目录变化并热更新注册表，账号切换后不会沿用上一个账号的技能。

### 5. 角色广场、创作与生成

- **角色广场** `/characters/agents`：浏览、搜索、创建智能体角色；当前角色可进入 `/characters/agent` 详情/编辑，角色技能在 `/characters/skill` 查看，剧情角色在 `/characters/story`。
- **我的创作** `/scenes`：管理创作场景与剧情 / 角色项目，支持创建（`/scenes/create`）和详情查看。
- **图片生成** `/imageGeneration`：提示词、风格选择、参考图选择（独立参考图选择窗口）、生成历史与全屏预览。
- **视频生成** `/videoGeneration`：选择模型与参考素材生成视频，支持预览与下载。
- **我的音色** `/voice-profiles`：管理语音通话 / 语音合成使用的音色配置。
- **记忆** `/memory`：以记忆核心、关系图谱（3D）与记忆星云视图查看和整理智能体记忆。

### 6. 通知、充值与个人中心

- **消息通知** `/notifications`（以及菜单栏铃铛弹窗）：查看未读通知、全部已读、点击跳转到对应会话或页面。
- **积分充值** `/recharge`：选择套餐、支付方式并扫码支付；充值记录在 `/recharge/records`。
- **个人中心** `/personal`：查看与编辑个人资料、头像、账号信息。

### 7. 系统设置

桌面端点击设置会打开独立的设置窗口 `/settings-window`，可拖到副屏、与主窗口并行使用；浏览器预览下回退为模态弹窗。设置共 5 项：

| 面板 | 主要功能 |
| --- | --- |
| 账户 | 个人资料、修改密码、第三方 / 微信绑定、隐私与安全 |
| 通用 | 主题、语言、字体大小、模型偏好、最大输出长度等 |
| 模型 | 管理内置供应商与自定义模型；为自建模型填写本机 API Key |
| 数据与记忆 | 记忆管理（云端 / 本地）、数据导出、本机数据与缓存 |
| 帮助与反馈 | 常见问题、反馈入口、版本与更新检查 |

### 8. 模型 API Key（本机加密）

- 客户端**不包含任何硬编码密钥**，接口地址来自环境变量，API Key 由用户在「设置 → 模型」中自行填写。
- Key 由 Electron 主进程使用 `safeStorage` 加密后写入 `<用户数据目录>/user-model-keys.enc`（Windows 下走 DPAPI，绑定当前系统用户）。
- 渲染进程只能拿到「是否已配置」与「前 3 位…后 4 位」的脱敏信息；真正请求模型时由主进程注入明文 Key，Key 不会上传到服务器。

### 9. 微信 Botclaw

- 通过菜单栏 / 侧边栏的二维码图标打开「微信 Botclaw」弹窗，微信扫码并确认后即可在微信里继续对话。
- 绑定成功后显示当前微信昵称与监听状态；支持「刷新二维码」「保存二维码」与「解绑微信」。
- 绑定凭据由主进程加密保存；服务端托管模式下关闭客户端也能继续对话。

### 10. 桌面增强能力（Electron 主进程）

主进程通过 preload 暴露白名单接口，提供以下本机能力：

- 本机文件搜索、文档读取（PDF / Word 等）、最近文件变更；
- 系统状态、已安装应用、运行中应用读取；
- 终端命令执行与审批、浏览器控制、剪贴板、通知、系统托盘；
- 桌面控制：通过 `DesktopHelper.exe` 完成截图、窗口观察、点击 / 输入 / 拖拽 / 启动应用等操作（源码与协议见 `electron/main/desktop-control/helper/README.md`）；
- 自动更新（`electron-updater`，界面见 `src/components/update`，更新说明见 `src/components/update/README.zh-CN.md`）。

---

## 六、本地数据与目录

| 位置 | 内容 |
| --- | --- |
| `%APPDATA%\0i0`（`app.getPath('userData')`） | 登录态、窗口设置、`user-model-keys.enc`（模型 Key）、`settings.enc`、消息缓存、微信绑定凭据等；首次启动会自动从旧目录 `electron-vite-react` / `0i0 Studio` 迁移 |
| `skill/`（开发在项目根目录，安装版在 exe 同级） | 本地技能目录，按 `uid-<UID>/<技能ID>-<名称>/SKILL.md` 组织 |
| `soul/` | 角色灵魂数据（`SOUL.enc` 加密存储） |
| `agent/`、`logs/` | 运行时数据与日志（开发时被 Vite 监听忽略） |
| 浏览器 `localStorage` | Web 端登录令牌等会话数据 |

> 这些本机数据与当前 Windows 系统用户绑定，换账号或换机器后加密文件无法解密。

---

## 七、项目结构

```tree
0i0Electron/
├── electron/
│   ├── main/                     Electron 主进程：窗口、IPC、本地存储、技能运行时、桌面控制等
│   │   └── desktop-control/      Windows 桌面控制（含 helper/ C# 源码与 DesktopHelper.exe）
│   └── preload/index.ts          预加载脚本，向渲染进程暴露受控 API（window.ipcRenderer 等）
├── src/
│   ├── pages/                    文件路由页面（vite-plugin-pages 自动生成路由）
│   ├── components/               通用组件（设置、UI、更新、浏览器、群聊等）
│   ├── layout/                   主布局、侧边栏、顶部菜单栏
│   ├── services/                 API 客户端、工具、技能、记忆、模型、语音等业务逻辑
│   ├── stores/                   Zustand 状态（登录、菜单、通知、模型等）
│   ├── utils/                    请求封装、Markdown、附件、剪贴板等工具
│   ├── contexts/                 主题等 React Context
│   ├── styles/ / theme.css       主题变量与页面样式
│   └── assets/                   内置图片与供应商图标
├── public/                       静态资源（含 digital-life 与技能图标）
├── scripts/                      桌面助手构建、安装包打包、版本管理、健康检查脚本
├── build/                        安装包图标与 NSIS 脚本
├── docs/                         设计文档（桌面控制、本地技能路由）
├── skill/ / soul/                本地技能与角色灵魂数据（开发环境）
├── vite.config.ts                桌面开发 / 构建配置（Vite + Electron 插件）
├── vite.web.config.ts            浏览器预览配置（端口 5174）
├── vite.e2e.config.ts            端到端测试构建配置
├── electron-builder.json         安装包配置（应用名 0i0 Studio，appId com.0i0.studio）
└── package.json
```

说明：

- `src/pages` 下的文件即路由，`components/`、`caeate/` 目录以及 `*.test.*` 不参与路由生成。
- `electron/` 下的源码由 `vite-plugin-electron` 编译到 `dist-electron/`（每次启动/构建会先清空该目录）。
- 单元测试与源码同目录存放（如 `electron/main/skill-registry.test.ts`、`src/stores/authStore.test.ts`），没有单独的 `test/` 目录。

---

## 八、构建与发布

```sh
# 普通构建（不修改版本号）
pnpm build

# 发布构建：自动递增版本号并打包
pnpm release:patch   # 1.2.6 -> 1.2.7
pnpm release:minor   # 1.2.6 -> 1.3.0
pnpm release:major   # 1.2.6 -> 2.0.0

# 只查看当前版本号
pnpm version:show
```

构建流程：`build-desktop-helper.mjs`（编译桌面助手）→ `vite build`（渲染进程）→ `scripts/build-desktop.mjs`（调用 electron-builder 打包并写入图标与版本资源）。

Windows 产物位于 `release/<版本号>/`：

- `win-unpacked/0i0 Studio.exe`：免安装可执行目录，`skill/` 目录已预留在 exe 同级；
- `0i0_<版本号>_Setup.exe`：NSIS 安装包，支持自定义安装目录；
- `latest.yml` 与 `.blockmap`：自动更新元数据。

打包脚本默认使用 `npmmirror` 的 electron-builder 二进制镜像；本地 Electron 发行版取自 `node_modules/electron/dist`。

---

## 九、安全说明

- `vite.config.ts` 中开启的是 `vite-plugin-electron` 的渲染进程适配能力，不等同于开启 `nodeIntegration`。渲染进程通过 `preload` 暴露的受控接口访问本机能力。
- 模型 API Key、角色 `SOUL.enc`、消息缓存、设置、微信 `bot_token` 等敏感数据使用 Electron `safeStorage` 加密落盘，不写入代码仓库，也不随请求上传。
- 仓库中**没有硬编码的 API Key 或第三方密钥**；`.env.*` 中只包含接口地址与代理配置。
- 桌面控制助手只由 Electron 主进程通过 stdio 调用，不监听网络端口；截图可能包含屏幕隐私内容，调试时不要保存或提交到仓库。
- 登录页的演示账号仅用于本地演示与联调，真实环境由服务端完成认证、验证码与风控。

---

## 十、常见问题

**启动时报 5173 端口被占用**

Vite 开发服务启用了 `strictPort`，请先关闭占用 `127.0.0.1:5173` 的进程后再启动。

**页面接口全部失败 / 一直加载**

检查本机后端 `http://127.0.0.1:8002` 是否已启动；或按 `.env.development` 末尾注释切到线上代理地址后重启 `pnpm dev`。

**桌面控制不可用**

确认 `electron/main/desktop-control/helper/bin/DesktopHelper.exe` 存在；缺失时在 Windows 下执行 `pnpm helper:build` 重新编译（构建过程使用系统 PowerShell 与 `csc.exe`）。

**设置窗口、语音通话、参考图选择窗口打不开**

这些是 Electron 独立窗口路由（`/settings-window`、`/voice-call-window`、`/reference-picker-window`）。浏览器预览模式下设置会回退为弹窗，语音通话、微信绑定、桌面控制等桌面能力不可用，请使用 `pnpm dev` 启动桌面端。

**本地技能目录被清空**

登录后客户端会自动把服务器上已启用的技能同步回 `skill/`；也可以在「扩展中心 → 已安装」中手动刷新或重新启停。

**模型调用提示没有可用 Key**

打开「设置 → 模型」，为对应供应商或自定义模型填写 API Key（本机加密保存）。

---

## 十一、相关文档

- 自动更新：[src/components/update/README.zh-CN.md](src/components/update/README.zh-CN.md)
- 登录页说明：[src/pages/login/README.md](src/pages/login/README.md)
- 本地技能路由：[docs/local-skill-routing.md](docs/local-skill-routing.md)
- 桌面控制设计：[docs/desktop-control-design.md](docs/desktop-control-design.md)
- 桌面控制助手协议：[electron/main/desktop-control/helper/README.md](electron/main/desktop-control/helper/README.md)
- 英文说明：[README.md](README.md)
