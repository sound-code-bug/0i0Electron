# 0i0 Desktop Operator（Windows Computer Use）技术方案与 PoC 计划

- 状态：草案 v0.4（D1–D6 已落地，含可见控制层与工具接入）
- 日期：2026-11-12
- 目标平台：Windows 10 1809+ / Windows 11，x64
- PoC 实现：`electron/main/desktop-control/helper/`，.NET Framework 4.x + 系统自带 `csc`；正式版建议迁移 .NET 8
- 关联工程：`0i0Electron`（Electron 42 + React 19 + TypeScript）
- 对标能力：Codex / ChatGPT 桌面端的 Computer Use（看屏幕、点控件、输入文字，操作原生应用）

---

## 1. 目标

让 0i0 的 Agent 能够在用户明确授权后：

1. 观察当前屏幕：截图、前台窗口、可交互元素树、光标位置、多显示器信息。
2. 操作原生应用：点击、双击、右键、输入、快捷键、滚动、拖拽、聚焦窗口、启动应用。
3. 以「观察 → 决策 → 单步动作 → 再观察」的闭环完成任务。
4. 与现有 0i0 工具链、权限开关、审批卡片、SSE tool_call 循环无缝集成。
5. 默认安全：用户可随时暂停/停止；安全桌面、提权窗口、密码框有硬性边界。

### 非目标

- 不做 macOS / Linux 的 v1 支持（后续用独立 helper 扩展）。
- 不重复实现浏览器自动化；网页任务继续走现有 `browser_*` / CDP。
- 不做远程控制、锁屏后继续操作、游戏/反作弊场景。
- v1 不支持向管理员权限窗口注入输入（UIPI 限制），遇到时跳过并告知用户。

---

## 2. 现状与差距

0i0 现有能力：

- `desktop_*`：文件读写、目录、搜索、系统信息。
- `terminal_exec` / `run_script` / `run_as_admin`：命令与脚本执行。
- `browser_*`：侧边栏 webview 或桌面 Chrome/Edge CDP。
- `camera_look`：摄像头单帧。

缺少的三块：

1. **屏幕捕获**：没有 `desktopCapturer`、DXGI、Windows.Graphics.Capture 的持续截屏。
2. **UI 元素树**：没有 Windows UI Automation（UIA），只能靠坐标或 OCR。
3. **输入注入**：没有 `SendInput`、`nut-js`、全局键鼠控制。

现有可复用：

- `executeAgentTool` 统一分发（`src/services/agent-tools.ts`）。
- `ensureToolApproval` 审批门禁（`src/services/interaction-tools.ts`）。
- `useChatStream` 的 tool_call 循环与 `tool_results` 续传。
- `system-permissions` 的按 Agent 权限开关。
- `interaction-tools` 的审批/选择卡片。
- `browser_*` 处理网页内容，桌面控制只处理原生窗口。

参考实现：

- `.research/UI-TARS-desktop/packages/ui-tars/operators/nut-js/src/index.ts`：截图 + 坐标动作。
- `.research/UI-TARS-desktop/packages/ui-tars/sdk/src/GUIAgent.ts`：observe → action 循环。
- 该参考是纯视觉/坐标路线，没有 UIA；适合 PoC，不建议作为正式底座。

---

## 3. 总体架构

```text
┌─────────────────────────────────────────────────────────────┐
│ Renderer (React)                                            │
│  desktop_control_start / stop / observe / act / wait        │
│  DesktopControlPanel：缩略图、状态、暂停、停止、动作日志      │
└───────────────────────────┬─────────────────────────────────┘
                            │ preload: window.desktopControl
┌───────────────────────────▼─────────────────────────────────┐
│ Electron main: DesktopControlService                        │
│  ├─ Session / permission / approval / audit                 │
│  ├─ Observation cache + element id map                      │
│  ├─ Action queue（一次一个动作，可取消）                     │
│  └─ HelperClient（JSON-RPC over stdio）                     │
└───────────────────────────┬─────────────────────────────────┘
                            │ named pipe 或 stdin/stdout
┌───────────────────────────▼─────────────────────────────────┐
│ Native Helper（C# / .NET 8，独立进程）                       │
│  ├─ Capture：Windows.Graphics.Capture / DXGI / GDI fallback  │
│  ├─ UIA：UI Automation 元素树、Pattern 调用                  │
│  ├─ Input：SendInput（鼠标/键盘/Unicode/滚轮）               │
│  ├─ Window：枚举、聚焦、启动、DWM bounds                     │
│  ├─ Clipboard / DPI / 多屏 / 完整性级别                      │
│  └─ Safety：安全桌面、UIPI、用户接管、急停热键               │
└─────────────────────────────────────────────────────────────┘
```

### 为什么用独立 C# Helper

- UIA 是 COM API，`SendInput` 是 Win32 P/Invoke，截屏是 WinRT/D3D；在 Node 里全部自己写成本高。
- 独立进程可以隔离 UIA 卡死/崩溃，主进程重启 helper 即可。
- JSON-RPC 协议稳定，后续可替换为 Rust/C++ helper 而不改上层。
- `nut-js` 只覆盖键鼠/截屏，没有 UIA，且原生依赖在 Electron 打包时容易踩 ABI 坑。

### 进程与协议

- helper 在首次 `desktop_control_start` 时懒启动。
- 使用 **newline-delimited JSON-RPC 2.0**，stdin/stdout 传协议，stderr 只写日志。
- 单实例；Electron 退出时发送 `shutdown`，超时后 `kill`。
- 每条请求带 `id`、`method`、`params`；响应带 `result` 或 `error`。
- 支持 `$/cancel` 通知；helper 在下一个检查点取消。
- 心跳：每 10 秒 `ping`；连续 3 次失败则重启 helper。

---

## 4. Native Helper 设计

### 4.1 截屏（Capture）

优先级：

1. **Windows.Graphics.Capture**：按显示器或窗口捕获，D3D11，延迟低。
2. **DXGI Desktop Duplication**：整屏捕获，兼容性好，代码量较大。
3. **GDI BitBlt**：兜底，慢，部分硬件/安全桌面不可用。

输出：

```json
{
  "image": "data:image/jpeg;base64,...",
  "width": 1280,
  "height": 720,
  "physical_width": 2560,
  "physical_height": 1440,
  "scale_factor": 2.0,
  "monitor": { "x": 0, "y": 0, "width": 2560, "height": 1440, "primary": true }
}
```

实现要点：

- 进程 manifest 设置 **PerMonitorV2** DPI 感知；坐标统一使用物理像素。
- 多显示器使用虚拟桌面坐标 `SM_XVIRTUALSCREEN` / `SM_YVIRTUALSCREEN`。
- 默认捕获“前台窗口所在显示器”；模型可要求捕获指定 monitor。
- 下采样到最大宽度 1280/1440，JPEG quality 75–80，控制 token。
- 复用 `Direct3D11CaptureFramePool`，不要每帧重建。
- `GraphicsCaptureSession.IsBorderRequired = false` 在支持的 Windows 11 上关闭黄色边框；不支持时 catch `E_NOINTERFACE` 回退。
- 安全桌面（UAC/锁屏）捕获失败时返回 `SECURE_DESKTOP`，不重试。
- 密码框区域可由 UIA 的 `IsPassword` 元素 bounds 生成黑块遮罩（v1 可选）。

### 4.2 UI Automation（UIA）

目标：给模型提供“可点击的元素”，而不是只给坐标。

采集：

- `AutomationElement.RootElement` → 前台窗口元素。
- 使用 `ControlViewWalker` 遍历，限制深度（建议 6）和节点数（80–150）。
- 每个节点返回：
  - `id`：本次 observation 内的稳定 ID（runtime id + index 的哈希）。
  - `role`：ControlType（Button / Edit / MenuItem / Window / Pane…）。
  - `name`、`automation_id`、`class_name`。
  - `bounds`：物理像素 `{x,y,width,height}`。
  - `enabled`、`offscreen`、`password`。
  - `patterns`：`Invoke`、`Value`、`Toggle`、`SelectionItem`、`ExpandCollapse`、`Scroll`、`Text`。
- 使用 `CacheRequest` 批量取属性，减少跨进程 COM 调用。
- UIA 调用放在专用 STA 线程，单次超时 150–300ms；超时返回部分树 + `UIA_TIMEOUT`。
- 浏览器/Electron 应用的 UIA 树通常很差；遇到 `Chrome_WidgetWin_1` 等窗口时，提示模型改用 `browser_*`，或只用截图 + 坐标。

动作：

- 优先用 Pattern：
  - `InvokePattern.Invoke()`
  - `ValuePattern.SetValue(text)`
  - `TogglePattern.Toggle()`
  - `SelectionItemPattern.Select()`
  - `ExpandCollapsePattern.Expand/Collapse()`
  - `ScrollPattern.Scroll()`
- Pattern 不可用时，回退到点击元素中心坐标。
- 元素不存在、已失效、被遮挡时返回 `ELEMENT_NOT_FOUND` / `STALE_OBSERVATION`。

### 4.3 输入注入（Input）

- `SendInput` 发送 `INPUT` 结构；64 位进程。
- 鼠标：
  - 绝对坐标：归一化到 0–65535，使用 `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK`。
  - 左/右/中键 down/up；滚轮 `MOUSEEVENTF_WHEEL`；横向滚轮。
  - 拖拽：down → 分段 move → up，段间 10–20ms。
- 键盘：
  - 快捷键使用虚拟键码 down/up，处理 Ctrl/Alt/Shift/Win。
  - 文本输入使用 `KEYEVENTF_UNICODE`，支持中文/emoji；代理对分两次发送。
  - 中文输入法场景需实测：Unicode 注入对多数应用有效，少数应用需要走剪贴板粘贴回退。
- 事件间隔 10–30ms；不要模拟“人类抖动”，可靠性优先。
- 每次动作前后检查：
  - 安全桌面：`OpenInputDesktop(DESKTOP_SWITCHDESKTOP)` 失败 → `SECURE_DESKTOP`。
  - 目标窗口完整性级别 > helper → `ELEVATED_TARGET`，不发送输入。
  - 用户接管：低层钩子检测到物理输入 → `USER_TAKEOVER`，暂停队列。

### 4.4 窗口 / 剪贴板 / DPI

- 窗口枚举：`EnumWindows` + `GetWindowText` + `GetClassName` + PID + 可见性。
- 窗口 bounds 使用 `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)`，避免阴影误差。
- 聚焦：`ShowWindow(SW_RESTORE)` + `SetForegroundWindow`；失败时 `AttachThreadInput` 兜底。
- 启动：`ShellExecuteEx` 或 `Process.Start`；等待主窗口出现，超时返回。
- 剪贴板：v1 只支持文本；读写走 Win32/`System.Windows.Forms.Clipboard`。
- DPI：`GetDpiForWindow`；截图、UIA bounds、输入坐标全部用物理像素。
- 完整性级别：`GetTokenInformation(TokenIntegrityLevel)`，用于 UIPI 判断。

### 4.5 安全桌面 / UIPI / 用户接管

- 安全桌面（UAC、锁屏、Ctrl+Alt+Del）：
  - 捕获失败 + `OpenInputDesktop` 失败 → `SECURE_DESKTOP`。
  - 立即暂停，通知 Electron，等待用户解锁。
- UIPI：
  - 普通权限 helper 无法向管理员窗口注入输入。
  - 检测目标进程 IL；高于 helper 时返回 `ELEVATED_TARGET`，不要“试一下”。
- 用户接管：
  - `WH_MOUSE_LL` / `WH_KEYBOARD_LL` 低层钩子；检测到物理输入时发 `event.user_input`。
  - Electron 收到后暂停队列 1.5–2 秒，并在 UI 显示“已暂停，因为你正在操作”。
- 急停：
  - helper `RegisterHotKey`（建议 `Ctrl+Alt+Shift+Esc`，可配置）。
  - Electron `globalShortcut` 双保险。
  - 托盘/标题栏红色状态。
- 防误触：
  - 动作前检查前台窗口是否还是 observation 时的窗口；变了就返回 `FOREGROUND_CHANGED`。
  - 不允许在安全桌面、密码框、拒绝列表应用上执行动作。

---

## 5. Electron 主进程服务

目录建议：

```text
electron/main/desktop-control/
  index.ts          # IPC 注册、服务生命周期
  helper-client.ts  # spawn、JSON-RPC、重启、队列
  policy.ts         # 权限、拒绝列表、安全桌面、完整性
  observation.ts    # element id 映射、observation 缓存
  audit.ts          # JSONL 审计
  types.ts
  helper/
    DesktopHelper.csproj
    Program.cs
    Capture.cs
    Uia.cs
    Input.cs
    Windows.cs
    Safety.cs
```

职责：

- **生命周期**：懒启动、握手、心跳、崩溃重启、退出清理。
- **会话**：`desktop_control_start` 生成 session（id、expires_at、允许的 app 列表）；`stop` 立即结束。
- **队列**：`observe` 可并发取消；`act` 严格串行，一次一个。
- **观察缓存**：保存最近一次 observation 的 `observation_id`、element map、foreground 信息；新 observation 使旧 element id 失效。
- **策略**：权限、拒绝列表、密码框、提权窗口、安全桌面、用户接管。
- **审计**：每次 start/act/stop 写 JSONL，默认不保存截图；调试模式可保存，需用户同意。

IPC：

```text
desktop-control:start
desktop-control:stop
desktop-control:observe
desktop-control:act
desktop-control:wait
desktop-control:status
desktop-control:pause
desktop-control:resume
desktop-control:windows
```

Preload：

```ts
contextBridge.exposeInMainWorld('desktopControl', {
  start: (options) => ipcRenderer.invoke('desktop-control:start', options),
  stop: () => ipcRenderer.invoke('desktop-control:stop'),
  observe: (options) => ipcRenderer.invoke('desktop-control:observe', options),
  act: (action) => ipcRenderer.invoke('desktop-control:act', action),
  wait: (options) => ipcRenderer.invoke('desktop-control:wait', options),
  status: () => ipcRenderer.invoke('desktop-control:status'),
  pause: () => ipcRenderer.invoke('desktop-control:pause'),
  resume: () => ipcRenderer.invoke('desktop-control:resume'),
})
```

### 会话安全

v1 **不弹模态授权框**，避免每次操作打断用户：

- 桌面控制由每个 Agent 的“桌面控制”系统权限开关授权；关闭时工具不下发，执行层也会阻止。
- `desktop_control_start` 后立即显示「0i0 正在操作电脑」overlay，可用 `Ctrl+Alt+Shift+Esc` 急停。
- 渲染层被攻破时仍可绕过权限开关；正式版建议再加主进程签名 token 或原生确认。
- 如果用户需要更严格的授权，可在设置里关闭“桌面控制”开关。

---

## 6. 工具协议

新增 5 个工具：

```ts
desktop_control_start({
  scope: 'current_window' | 'all_screens'
  duration_minutes?: number
})

desktop_control_stop({})

desktop_observe({
  include_screenshot?: boolean       // 默认 true
  max_elements?: number              // 默认 120
  monitor?: string                   // 可选，默认前台窗口所在屏
})

desktop_act({
  action: 'click' | 'double_click' | 'right_click' | 'type' | 'key'
        | 'scroll' | 'drag' | 'focus' | 'launch' | 'set_value'
  observation_id: string             // 来自最近一次 observe
  element_id?: string                // 优先
  x?: number
  y?: number
  text?: string
  keys?: string[]
  direction?: 'up' | 'down' | 'left' | 'right'
  amount?: number
  app?: string                       // launch 用
  observe_after?: boolean            // 默认 true
})

desktop_wait({
  condition: 'window' | 'element' | 'idle'
  observation_id?: string
  element_id?: string
  title_contains?: string
  timeout_seconds?: number           // 默认 15，最大 120
})
```

### `desktop_observe` 返回

```json
{
  "ok": true,
  "data": {
    "observation_id": "obs_01J...",
    "screen": {
      "width": 1280,
      "height": 720,
      "physical_width": 2560,
      "physical_height": 1440,
      "scale_factor": 2.0,
      "monitors": [
        { "id": "\\\\.\\DISPLAY1", "x": 0, "y": 0, "width": 2560, "height": 1440, "primary": true }
      ]
    },
    "foreground": {
      "app": "notepad.exe",
      "title": "无标题 - 记事本",
      "pid": 12345,
      "bounds": { "x": 100, "y": 100, "width": 1200, "height": 800 },
      "integrity": "medium"
    },
    "cursor": { "x": 500, "y": 400 },
    "elements": [
      {
        "id": "el_3",
        "role": "Edit",
        "name": "文本编辑器",
        "automation_id": "15",
        "bounds": { "x": 120, "y": 180, "width": 1000, "height": 600 },
        "enabled": true,
        "patterns": ["Value", "Text"]
      }
    ],
    "screenshot": "data:image/jpeg;base64,...",
    "paused": false,
    "secure_desktop": false
  }
}
```

### `desktop_act` 返回

```json
{
  "ok": true,
  "data": {
    "action": "click",
    "target": { "element_id": "el_3", "role": "Button", "name": "保存" },
    "elapsed_ms": 180,
    "observation": {
      "observation_id": "obs_01J...",
      "foreground": { "app": "notepad.exe", "title": "无标题 - 记事本" },
      "elements": [ ... ],
      "screenshot": "data:image/jpeg;base64,..."
    }
  }
}
```

`observe_after=false` 时不返回 `observation`，模型必须再调用 `desktop_observe` 才能继续。

### 错误码

| 错误码 | 含义 | 模型下一步 |
|---|---|---|
| `SECURE_DESKTOP` | UAC/锁屏/安全桌面 | 请用户解锁，不要重试 |
| `ELEVATED_TARGET` | 目标窗口是管理员权限 | 告知用户，建议手动操作 |
| `ELEMENT_NOT_FOUND` | 元素不存在/已消失 | 重新 observe |
| `STALE_OBSERVATION` | observation_id 过期 | 重新 observe |
| `FOREGROUND_CHANGED` | 前台窗口变了 | 重新 observe |
| `UIA_TIMEOUT` | UIA 读取超时 | 用截图/坐标或重试一次 |
| `INPUT_BLOCKED` | 输入被系统/应用拦截 | 告知用户 |
| `HELPER_DOWN` | helper 崩溃/未启动 | 重新 start |
| `PAUSED` | 用户暂停/接管 | 等待用户恢复 |
| `DENIED_BY_POLICY` | 拒绝列表/权限 | 停止，不要绕过 |
| `RISK_APPROVAL_REQUIRED` | 高风险动作需确认 | 等用户确认 |

---

## 7. 权限、审批与安全策略

### 7.1 权限

新增 `desktop_control`，与 `terminal`、`browser` 分开：

- `SYSTEM_PERMISSION_KEYS` 增加 `desktop_control`。
- UI 标签：“桌面控制”，描述：“观察屏幕、点击和输入，操作原生应用（每次会话需确认）”。
- 默认 **开启**；每次会话显示「0i0 正在操作电脑」overlay；可在系统权限里关闭。
- `permissionForTool` 映射：
  - `desktop_control_start/stop/observe/act/wait` → `desktop_control`。

### 7.2 审批

不建议每个动作都弹审批，否则不可用。分层：

1. **会话级**：`desktop_control_start` 必弹卡片，显示：
   - 范围：当前窗口 / 全部屏幕
   - 时长：1/5/15 分钟
   - 风险说明：会截屏、会模拟鼠标键盘
   - 选项：允许本次 / 本对话允许 / 拒绝
2. **首次应用**：第一次操作某个 app 时弹一次，显示 app 名、窗口标题、PID。
3. **高风险动作**：删除、提交、发送、支付、修改密码、填写密码框等，逐次确认。
4. **完全访问模式**：**桌面控制不受 `terminal_approval_mode=full` 自动放行**，必须单独会话授权。这是有意的安全例外。

实现：

- `APPROVAL_REQUIRED_TOOL_NAMES` 增加 `desktop_control_start`。
- `desktop_act` 也加入审批集合，但 `buildApprovalRequestForTool` 对低风险动作返回 `null`，只对高风险动作生成卡片。
- `ensureToolApproval` 对 `desktop_control_*` 先于 `full` 判断，避免被全局模式绕过。
- 主进程 session token 二次校验；没有有效 session 直接拒绝。

### 7.3 拒绝列表（默认）

- Windows 安全/UAC/登录界面
- 密码管理器、银行、支付、加密钱包
- 任务管理器？可配置（默认允许，但高风险）
- 用户自定义 app/标题关键词

### 7.4 隐私

- 截图默认只发给模型，不落盘。
- 审计日志默认只存元数据（时间、app、action、target），不存截图。
- 调试截图需用户显式开启，保留 7 天。
- 密码框：不读取 `Value`，不自动填写；截图中可黑块遮罩。
- 提示用户：桌面控制的截图会随工具结果发送给模型。

### 7.5 用户接管与急停

- 物理鼠标/键盘输入 → 暂停 2 秒。
- UI 红色“正在控制”状态 + 暂停/停止按钮。
- 全局热键 `Ctrl+Alt+Shift+Esc`。
- 切换会话/最小化/锁屏自动暂停。
- 连续 3 步无进展 → 停止并询问用户。

---

## 8. Agent 循环与提示词

### 8.1 循环

复用 `useChatStream` 的 tool_call 循环：

1. 模型调用 `desktop_control_start` → 用户确认 → session。
2. 模型调用 `desktop_observe` → 得到截图 + 元素树。
3. 模型调用 `desktop_act`（一次一个动作）→ 默认返回新 observation。
4. 模型根据新 observation 继续，直到完成。
5. 调用 `desktop_control_stop` 或会话超时自动结束。

约束：

- 每轮只能有一个 `desktop_act`；多个动作必须拆开。
- `observation_id` 必须来自最近一次 observe；动作后旧 ID 失效。
- 最大 40 个动作/会话；连续 3 次相同动作或 3 步无变化 → 停止。
- 浏览器任务改用 `browser_*`，不要用桌面控制点网页。

### 8.2 系统提示词

在 `ClientDialogueController` 中，当工具列表包含 `desktop_observe` 时追加：

```text
【桌面控制规则】
- 你有真实的 Windows 桌面控制能力，但必须先调用 desktop_observe 看当前屏幕。
- 优先使用 element_id 点击/输入；只有没有可交互元素时才用坐标。
- 每次 desktop_act 只做一个动作；动作后必须重新观察（默认自动返回 observation）。
- 不要猜测坐标，不要在未观察时点击。
- 遇到 SECURE_DESKTOP / ELEVATED_TARGET，停止并告诉用户，不要重试。
- 不要输入密码、验证码、支付信息，除非用户明确要求并确认。
- 网页任务使用 browser_*，不要用桌面控制操作浏览器。
- 连续 3 步没有进展就停下来问用户，不要继续盲试。
- 高风险动作（删除、提交、发送、支付）先说明再执行。
```

### 8.3 工具下发

`dialogue-toolset.ts` 新增 `desktopControl` 组：

- 触发词：`桌面|屏幕|鼠标|点击|双击|输入|键盘|窗口|应用|软件|记事本|计算器|资源管理器|设置|帮我操作`
- 默认不常驻；用过一次后 sticky。
- 权限关闭时不下发。
- `system-plugin-catalog` 增加“桌面控制”插件，默认开启。

---

## 9. UI / UX

- 输入框旁增加“桌面控制”按钮/状态：
  - 关闭 / 已授权（剩余时间）/ 正在观察 / 正在操作 / 已暂停。
- 侧边面板：
  - 实时缩略图（1–2 fps，红色边框）。
  - 当前前台 app / 窗口标题。
  - 动作日志：时间、动作、目标、结果。
  - 暂停 / 停止 / 扩大屏幕。
- 审批卡片：
  - 会话授权：范围、时长、风险说明。
  - 首次应用：app 名、窗口标题。
  - 高风险动作：动作、目标、影响。
- 系统托盘/标题栏红色指示。
- 用户接管时显示“已暂停，因为你正在操作”。

---

## 10. PoC 计划

### 10.1 范围

只做 Windows 10/11 x64，单显示器优先，Notepad / Calculator / Explorer 三个目标应用。

### 10.2 里程碑（1 人，约 10 个工作日）

| 天 | 内容 | 产出 |
|---|---|---|
| D1 | C# helper 骨架、JSON-RPC、ping、捕获主屏 | helper 能返回一张 PNG |
| D2 | UIA 前台窗口树、元素 ID、bounds | 返回元素列表 |
| D3 | SendInput 点击/输入、Notepad 打字 | 能在记事本输入中英文 |
| D4 | Electron 主进程服务、preload、工具定义 | `observe/act` 可从渲染层调用 |
| D5 | 接入 `executeAgentTool` + 对话循环 | 模型能完成“打开记事本输入文字” |
| D6 | 会话授权、审批卡、暂停/停止 | 用户可授权/急停 |
| D7 | 安全桌面、UIPI、用户接管、审计 | 边界场景不崩 |
| D8 | 多显示器、DPI、窗口聚焦/启动 | 基本可用 |
| D9 | 评测：记事本/计算器/资源管理器/设置 | 成功率和延迟数据 |
| D10 | 打包、文档、演示 | PoC 交付 |

正式版（稳定、打包、签名、评测、跨应用适配）预计再 4–6 周。

### 10.3 PoC 验收标准

功能：

- 记事本：打开 → 输入中英文 → 保存到桌面 → 文件存在且内容正确。
- 计算器：用 UI 计算 `12 × 34 = 408`。
- 资源管理器：打开下载目录 → 新建文件夹 → 重命名。
- 设置：打开一个设置项 → 切换 → 还原。

安全：

- 点击“停止”后 200ms 内不再有输入。
- UAC/锁屏界面返回 `SECURE_DESKTOP`，不尝试输入。
- 管理员窗口返回 `ELEVATED_TARGET`，不尝试输入。
- 密码框不读取值、不自动填写。
- 物理鼠标移动时 Agent 暂停。

性能：

- `observe` p95 < 300ms（不含模型）。
- `act` p95 < 500ms。
- 连续 10 个任务，≥ 8 个成功，无 helper 卡死。
- 单次任务平均 < 30 秒（不含模型思考）。

---

## 11. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| UIA 卡死/崩溃 | 整个控制不可用 | 独立 helper、STA 线程、超时、进程重启 |
| DPI/多屏坐标错位 | 点错位置 | 物理像素、PerMonitorV2、坐标测试矩阵 |
| 中文输入法 | 输入失败/乱码 | Unicode 注入 + 剪贴板粘贴回退，实测微软拼音 |
| UIPI | 无法操作管理员窗口 | 检测 IL，跳过并告知 |
| 安全桌面 | 截图/输入失败 | 硬停，不重试 |
| 模型幻觉坐标 | 误点 | 强制 observe-first、element_id 优先、无进展停止 |
| Token 成本 | 截图太大 | 1280px、JPEG 75、元素树限 120 |
| 打包体积 | helper 自包含 ~100MB | 接受或 framework-dependent + 安装器 |
| 杀软误报 | 安装/运行被拦 | 代码签名、提交白名单、避免混淆 |
| 权限被绕过 | 渲染层被攻破 | 系统权限开关、overlay、急停、拒绝列表 |

---

## 12. 代码改动清单

### 桌面端

- `electron/main/desktop-control/`：新增服务与 helper。
- `electron/main/index.ts`：注册 IPC、退出清理。
- `electron/preload/index.ts`：暴露 `window.desktopControl`。
- `electron-builder.json`：`extraResources` 打包 helper。
- `src/services/desktop-control-tools.ts`：新增工具定义/执行器。
- `src/services/dialogue-toolset.ts`：新增工具组、触发词、权限过滤。
- `src/services/system-permissions.ts`：新增 `desktop_control` 权限键/选项/映射。
- `src/services/interaction-tools.ts`：会话授权、首次应用、高风险动作审批。
- `src/services/system-plugin-catalog.ts`：新增“桌面控制”插件，默认开启。
- `src/pages/dialogue/components/DesktopControlPanel.tsx`：状态/缩略图/日志。
- `src/pages/dialogue/index.tsx`：挂载面板与状态。
- `src/types/desktop-control.ts`：共享类型。

### 后端

- `app/Http/Controllers/Api/ClientDialogueController.php`：
  - 能力目录增加 `desktop` 组。
  - 工具名包含 `desktop_observe` 时追加系统提示词。
  - 不需要执行桌面工具，仍由客户端执行。
- `docs/agent-system-permissions-and-memory.md`：更新权限说明。

---

## 13. 待决策问题

1. **Helper 技术栈**：C#（PoC 已用 .NET Framework 4.x；正式版建议 .NET 8）还是 nut-js PoC？
2. **会话授权位置**：系统权限开关 + overlay（当前方案），还是恢复原生确认？
3. **完全访问模式**：桌面控制是否永远不自动放行？（建议是）
4. **默认捕获范围**：前台窗口所在屏（推荐）还是全部屏幕？
5. **中文输入**：Unicode 注入是否满足目标应用？需要实测微软拼音/搜狗。
6. **模型**：现有对话模型是否支持视觉？需要确认 VLM 配置与成本。
7. **截图保留**：默认不落盘；是否需要调试模式？
8. **提权窗口**：v1 跳过；是否需要在 v2 支持以管理员运行 helper？

---

## 14. PoC 实现状态（D1–D6）

已落地：

- `electron/main/desktop-control/helper/DesktopHelper.cs`
  - JSON-RPC 2.0 over stdio
  - `ping` / `capture` / `observe` / `act` / `windows.list` / `windows.focus` / `shutdown`
  - GDI 主屏截图，JPEG quality 80
  - 前台窗口 + UIA 元素树（深度 6、最多 120 节点）
  - `ControlViewWalker` 优先，缺少文本/列表控件时自动回退 `RawViewWalker`
  - DWM extended frame bounds、DPI awareness、integrity level、安全桌面检测
- `Input.cs`
  - `SendInput` 鼠标左/右/中键、双击、滚轮、拖拽
  - 鼠标移动 8 步插值，避免瞬移；`act` 默认等待 150ms
  - ASCII 走 Unicode；中文/非 ASCII 走剪贴板 + `Ctrl+V`
  - 快捷键/单键
- `Actions.cs`
  - `act`：`click` / `double_click` / `right_click` / `type` / `key` / `set_value` / `scroll` / `drag` / `focus` / `launch`
  - `observation_id` 校验（60 秒 TTL）、element id 映射、旧 ID 失效
  - `InvokePattern` / `ValuePattern` / `ScrollPattern` 优先，坐标/滚轮兜底
  - UIPI 前置检查：目标完整性级别高于 helper 时拒绝
- `helper-client.ts`
  - Electron 主进程 spawn helper、JSON-RPC、超时、退出清理
- `service.ts`
  - 会话生命周期、overlay、暂停/恢复、过期、急停热键
  - `observe` / `act` / `wait` / `windows` / `focus` / `status`
- `overlay.ts`
  - 顶部「0i0 正在操作电脑」状态条
  - 全屏红色边框
  - 跟随真实鼠标的 0i0 光标环，16ms 更新
  - 每 1 秒重新置顶，并跟随当前鼠标所在显示器
  - `setContentProtection(true)`：overlay/光标不出现在截图里
  - 暂停时变琥珀色
- 接入层
  - `preload` 暴露 `window.desktopControl`
  - `desktop-control-tools.ts` 新增 7 个工具
  - `agent-tools.ts` / `dialogue-toolset.ts` / `system-permissions.ts` / `system-plugin-catalog.ts`
  - Laravel `ClientDialogueController` 增加 `desktop` 能力组和系统提示规则
- `build.ps1` / `smoke-test.ps1` / `test-act.ps1` / `README.md`

验证结果：

- `ping` 正常返回 pid/version/secure_desktop。
- `capture` 能返回 1920×1080 JPEG。
- `observe` 能返回前台 app、UIA 元素树、屏幕信息。
- `windows.list` 能枚举可见窗口，DWM bounds 不再包含不可见边框。
- `windows.focus` 能把 `Weixin.exe` 切到前台。
- Windows Forms 测试窗口：`type` 输入中英文、`key` 全选、再次 `type` 替换、`click` 按钮保存，全部通过。
- overlay 实测：状态条、红框、光标环均可见；状态从“正在点击搜索框”切换到“已暂停”时颜色变化。
- 完整 app E2E（Electron 主进程 + preload + IPC + helper）：
  - `window.desktopControl.start()` → overlay → `status` / `windows` / `focus` / `pause` / `resume` / `wait` / `act` / `stop` 全部通过。
  - `focus({app:'Weixin.exe'})` 后前台变为 `Weixin.exe`。
  - focus 会固定 `targetHwnd`；后续 `act` 自动带 `expected_hwnd`，目标窗口失焦时返回 `FOREGROUND_CHANGED`，不会把文字打进别的应用。
  - 每一步 act 后校验 `foreground.app` 仍是 `Weixin.exe`。
- 微信鼠标流程：
  - `windows.focus` → 点击搜索框 → 清空 → 输入“文件传输助手” → 点击绿色联系人 → 点击输入框 → 清空 → 输入“0i0 完整测试 HH:mm:ss”。
  - 截图确认消息在“文件传输助手”输入框，**未按回车发送**。
  - 确认微信 UIA 只有窗口框架，必须走鼠标坐标 + 剪贴板。
- focus 使用 Alt 解锁前台限制 + `AttachThreadInput` + 轮询重试；测试中连续 3 次切换成功。
- 可见性/平滑回归：start → focus → smooth click → stop 通过；overlay 每秒重新置顶，鼠标 8 步插值。
- 去弹窗回归：start → status → windows → focus → pause/resume → wait → click search → stop，总耗时 3.51s（不含 app 启动）。
- 123 直发测试：搜索“123” → 点击唯一昵称“123”的联系人 A → 输入“0i0 桌面控制测试” → 回车；截图确认绿色气泡已发送，输入框已清空。
- 无效 JSON 返回 `-32700`，未知方法返回 `-32601`。

当前限制：

- 微信搜索/打开聊天时可能弹出 `WeChatAppEx.exe` 子窗口并抢走前台；当前 target guard 会阻止继续向旧窗口输入，但完整流程还需要按窗口族重新 focus。
- 只抓主屏；多显示器截图后续加（微信在副屏时截图验证受限）。
- GDI 截屏，部分全屏/硬件加速窗口可能黑屏；正式版换 Windows.Graphics.Capture。
- UIA 同步调用，没有超时/取消；后续加 STA 线程 + 超时。
- 还没有“每个高风险动作逐次审批”；目前是会话级授权 + 急停。
- 还没有低层键鼠钩子；用户物理接管时不会自动暂停（只有急停热键）。
- `wait` / `pause` / `resume` 已实现，但未做真实应用评测。
- 模型对话链路（模型 → tool_call → 工具执行）尚未在登录状态下端到端跑过；IPC/工具层已构建和类型检查。
- PoC 用 .NET Framework 4.x，正式版迁移 .NET 8；接口与代码结构保持不变。

## 15. 建议的下一步

1. 用登录状态跑一轮真实模型对话：`desktop_control_start` → `desktop_windows` → `desktop_focus` → `desktop_observe` → `desktop_act`。
2. 增加高风险动作逐次审批（提交、删除、支付、密码框）。
3. helper 增加低层键鼠钩子：用户一动鼠标/键盘就暂停。
4. D8：多显示器截图 + Windows.Graphics.Capture。
5. D9：记事本/计算器/资源管理器/微信评测集，统计成功率和步数。
6. 打包：helper 代码签名、杀软白名单、自包含 .NET 8 迁移。
