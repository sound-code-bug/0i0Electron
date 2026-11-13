# 0i0 Desktop Helper (PoC)

Windows 桌面控制的 native helper。当前是 **D1–D3**（含窗口切换）：

- newline-delimited JSON-RPC 2.0 over stdio
- `ping`
- `capture`：主屏截图，JPEG base64
- `observe`：前台窗口 + UIA 元素树 + 可选截图
- `act`：`click` / `double_click` / `right_click` / `type` / `key` / `set_value` / `scroll` / `drag` / `focus` / `launch`
- `windows.list`：可见顶层窗口
- `windows.focus`：按 app/标题/句柄切换前台窗口
- `shutdown`

尚未实现：多显示器截图、UIA 超时/取消、会话授权/审计、Electron 接入。这些在后续阶段加入。

## 环境

- Windows 10/11 x64
- .NET Framework 4.x（Windows 自带）
- 不需要安装 .NET SDK；构建使用系统自带的 `csc.exe`

> 这是 PoC 的务实选择。正式版建议迁移到 .NET 8（`net8.0-windows` + WPF/WinForms），代码结构不变。
>
> Windows PowerShell 5.1 读取无 BOM 的 `.ps1` 会按系统 ANSI（本机 GB2312）解码；含中文的脚本请保存为 **UTF-8 with BOM**，否则中文字符串会变成乱码。

## 构建

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

输出：`bin\DesktopHelper.exe`

## 冒烟测试

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\smoke-test.ps1
```

会验证 `ping` / `observe` / `windows.list` / `shutdown`，只打印数量与 app 名，不保存截图。

### 输入闭环测试

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\test-act.ps1
```

启动一个 WinForms 测试窗口，执行 `observe → type → key(Ctrl+A) → type(替换) → click(Save)`，最后校验写入文件的中文内容。

### 微信测试（手动）

微信的 UIA 树只暴露窗口框架，没有搜索框/联系人/输入框，必须走**鼠标坐标 + 剪贴板**，不能依赖 `element_id`。

已验证流程（消息留在输入框，未发送）：

1. `windows.focus` 聚焦 `Weixin.exe`
2. 点击左上搜索框
3. `Ctrl+A` + `Backspace` 清空
4. 输入“文件传输助手”（中文走剪贴板）
5. 点击搜索结果里的绿色“文件传输助手”联系人
6. 点击底部输入框
7. 输入“0i0 桌面控制测试”
8. 不按回车

坐标随窗口大小/布局变化，所以不提供固定脚本；用 `observe` 的 `foreground.bounds` 换算，或先截图确认。

## 协议

每行一个 JSON-RPC 2.0 请求/响应。stdout 只输出协议 JSON；日志走 stderr。

### ping

```json
{"jsonrpc":"2.0","id":1,"method":"ping"}
```

```json
{"jsonrpc":"2.0","id":1,"result":{"ok":true,"pong":true,"pid":1234,"version":"0.4.0","os":"Microsoft Windows NT ...","arch":"x64","secure_desktop":false}}
```

### capture

```json
{"jsonrpc":"2.0","id":2,"method":"capture"}
```

返回 `result.data.image`（`data:image/jpeg;base64,...`）、`width`、`height`、`bytes`、`scale_factor`、`monitor`。

### observe

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "observe",
  "params": {
    "include_screenshot": true,
    "max_elements": 120,
    "max_depth": 6
  }
}
```

返回：

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "ok": true,
    "data": {
      "observation_id": "…",
      "screen": { "width": 1920, "height": 1080, "scale_factor": 1.0, "monitors": [] },
      "foreground": { "app": "notepad.exe", "title": "…", "pid": 1234, "bounds": {}, "integrity": "medium" },
      "elements": [
        {
          "id": "el_0",
          "role": "Window",
          "name": "…",
          "automation_id": "…",
          "class_name": "…",
          "bounds": { "x": 0, "y": 0, "width": 800, "height": 600 },
          "enabled": true,
          "offscreen": false,
          "password": false,
          "patterns": ["Window", "Text"]
        }
      ],
      "screenshot": "data:image/jpeg;base64,…",
      "secure_desktop": false,
      "paused": false
    }
  }
}
```

`element.id` 只在本次 `observation_id` 内有效；后续 `act` 必须携带同一个 `observation_id`。

### act

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "act",
  "params": {
    "observation_id": "obs…",
    "action": "type",
    "element_id": "el_3",
    "text": "hello",
    "wait_ms": 250,
    "observe_after": true
  }
}
```

支持的 `action`：

| action | 参数 | 说明 |
|---|---|---|
| `click` / `double_click` / `right_click` | `element_id` 或 `x`/`y` | 优先 `InvokePattern`，失败回退坐标点击 |
| `type` | `text`，可选 `element_id` | 先聚焦元素；ASCII 走 Unicode，中文/非 ASCII 走剪贴板粘贴 |
| `key` | `keys`，如 `["ctrl","s"]` | 快捷键/单键 |
| `set_value` | `element_id`、`text` | 优先 `ValuePattern`，回退全选+输入 |
| `scroll` | `direction`、`amount`，可选 `element_id` | 优先 `ScrollPattern`，回退滚轮 |
| `drag` | `x`/`y` 到 `to_x`/`to_y`，或元素中心到终点 | 鼠标拖拽 |
| `focus` | `element_id` | `SetFocus` + 顶层窗口前置 |
| `launch` | `app` | 按显示名、可执行文件名、快捷方式或路径启动应用；已有窗口优先聚焦，并等待可见窗口出现 |

返回：

```json
{
  "ok": true,
  "data": {
    "action": "type",
    "target": { "element_id": "el_3", "length": 5 },
    "elapsed_ms": 180,
    "observation": { "observation_id": "obs…", "elements": [], "screenshot": "data:image/jpeg;base64,…" }
  }
}
```

`observe_after` 默认 `true`；设为 `false` 后旧 observation 立即失效，下一次 `act` 前必须重新 `observe`。

错误码：`STALE_OBSERVATION`、`FOREGROUND_CHANGED`、`ELEMENT_NOT_FOUND`、`SECURE_DESKTOP`、`ELEVATED_TARGET`。

### windows.list

```json
{"jsonrpc":"2.0","id":4,"method":"windows.list"}
```

### windows.focus

把已打开的窗口切到前台，再 observe 目标应用：

```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "windows.focus",
  "params": { "app": "Weixin.exe" }
}
```

也支持 `title_contains`（标题包含）或 `hwnd`（`windows.list` 返回值）。
微信、浏览器等不在前台的应用必须先 focus；不要用键盘盲切。

### shutdown

```json
{"jsonrpc":"2.0","id":5,"method":"shutdown"}
```

## 当前实现细节

- 截屏：GDI `Graphics.CopyFromScreen`，主屏，JPEG quality 80。
- DPI：启动时尝试 `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`，失败回退 `SetProcessDPIAware`。
- UIA：`AutomationElement.FromHandle(GetForegroundWindow())` + `ControlViewWalker`；没有文本/列表控件时自动回退 `RawViewWalker`，最大深度 6、最多 120 个节点。
- 输入：`SendInput` 鼠标/键盘；ASCII 文本走 `KEYEVENTF_UNICODE`，中文/非 ASCII 走剪贴板 + `Ctrl+V`；快捷键走虚拟键码；点击优先 `InvokePattern`。
- 窗口 bounds：优先 `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)`，回退 `GetWindowRect`。
- 窗口切换：`EnumWindows` + `ShowWindow(SW_RESTORE)` + `AttachThreadInput` 强制前台。
- 完整性级别：读取目标进程 token 的 integrity SID，用于 UIPI 判断。
- 安全桌面：`OpenInputDesktop` 失败且无前台窗口时视为安全桌面。

## 已知限制

- `capture` 只抓主屏，多显示器后续加；微信当前在副屏时无法用截图验证。
- GDI 截屏在部分全屏游戏/硬件加速窗口上可能黑屏，正式版换 Windows.Graphics.Capture。
- UIA 调用是同步的，某些应用可能卡住；后续加 STA 线程 + 超时 + 取消。
- 微信/部分自绘应用 UIA 只暴露窗口框架，必须走键盘或坐标，不能依赖 `element_id`。
- helper 本身不含会话授权/审计；Electron 主进程负责授权、overlay、暂停/停止和审计。
- 中文输入依赖剪贴板；会短暂占用系统剪贴板，尽量恢复原文本，但图片剪贴板不保证恢复。

## 安全

- 截图包含用户屏幕内容，测试时不要保存/提交 `bin` 下的图片。
- `bin/`、`obj/`、`*.jpg` 已在 `.gitignore` 中忽略。
- 不要把 helper 暴露到网络；只通过 Electron 主进程的 stdio 调用。
