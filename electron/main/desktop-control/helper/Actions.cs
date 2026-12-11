using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using Microsoft.Win32;

namespace DesktopHelper
{
    internal static partial class Program
    {
        private sealed class ObservationState
        {
            public string Id;
            public IntPtr Foreground;
            public DateTime CreatedAt;
            public Dictionary<string, AutomationElement> Elements;
        }

        private static ObservationState _observation;

        private static Dictionary<string, object> Act(
            Dictionary<string, object> parameters)
        {
            string action = GetString(parameters, "action", "")
                .Trim()
                .ToLowerInvariant()
                .Replace("-", "_");

            if (action.Length == 0)
            {
                throw new RpcException(-32602, "action is required");
            }

            if (IsSecureDesktop())
            {
                throw new RpcException(
                    -32030,
                    "SECURE_DESKTOP: the secure desktop is active; ask the user to unlock first");
            }

            if (action != "launch")
            {
                ValidateObservation(parameters);
                EnsureForegroundTargetAllowed();

                string expectedHwnd = GetString(parameters, "expected_hwnd", null);
                if (!string.IsNullOrEmpty(expectedHwnd))
                {
                    long parsed = ParseWindowHandle(expectedHwnd);
                    if (parsed != 0 && GetForegroundWindow() != new IntPtr(parsed))
                    {
                        throw new RpcException(
                            -32011,
                            "FOREGROUND_CHANGED: the foreground window is no longer "
                            + "the focused target; observe/focus again");
                    }
                }
            }

            var target = new Dictionary<string, object>();
            DateTime startedAt = DateTime.UtcNow;

            switch (action)
            {
                case "click":
                case "double_click":
                case "right_click":
                    DoClick(action, parameters, target);
                    break;
                case "type":
                    DoType(parameters, target);
                    break;
                case "key":
                    DoKey(parameters, target);
                    break;
                case "set_value":
                    DoSetValue(parameters, target);
                    break;
                case "scroll":
                    DoScroll(parameters, target);
                    break;
                case "drag":
                    DoDrag(parameters, target);
                    break;
                case "focus":
                    DoFocus(parameters, target);
                    break;
                case "launch":
                    DoLaunch(parameters, target);
                    break;
                default:
                    throw new RpcException(
                        -32602,
                        "Unsupported action: " + action);
            }

            // 动作后默认只等很短时间。点击/输入/按键走 SendInput，本身就即时生效；
            // 长等待（150ms+）是为了等 UI 稳定后截图，但现在动作后默认不截图，
            // 不需要这段。需要等界面加载时用 desktop_wait，或显式传 wait_ms。
            int waitMs = GetInt(parameters, "wait_ms", 40);
            if (waitMs < 0)
            {
                waitMs = 0;
            }
            if (waitMs > 5000)
            {
                waitMs = 5000;
            }
            if (waitMs > 0)
            {
                Thread.Sleep(waitMs);
            }

            bool observeAfter = GetBool(parameters, "observe_after", true);
            var data = new Dictionary<string, object>
            {
                { "action", action },
                { "target", target },
                {
                    "elapsed_ms",
                    (int)(DateTime.UtcNow - startedAt).TotalMilliseconds
                }
            };

            if (observeAfter)
            {
                // 动作后默认只刷新元素树，不截图。
                // 截图（全屏捕获 + base64 编码 + 回传 + 模型读图）是操作慢的主因；
                // 模型按 element_id 定位只需要元素树。要看画面时显式调用
                // desktop_observe(include_screenshot=true)，或传 include_screenshot=true。
                var observeParameters = new Dictionary<string, object>
                {
                    { "include_screenshot", GetBool(parameters, "include_screenshot", false) },
                    { "max_elements", 120 },
                    { "max_depth", 6 },
                    { "raw_walker", GetBool(parameters, "raw_walker", false) }
                };

                Dictionary<string, object> observation = Observe(observeParameters);
                var observationData = observation["data"] as Dictionary<string, object>;
                if (observationData != null
                    && observationData["foreground"] == null
                    && !Convert.ToBoolean(observationData["secure_desktop"]))
                {
                    // A search popup or window transition can leave
                    // GetForegroundWindow empty for a moment. Retry once so
                    // the next act gets a usable observation id. No screenshot
                    // needed here either: element tree is enough to get an id.
                    Thread.Sleep(120);
                    observation = Observe(observeParameters);
                }

                data["observation"] = observation["data"];
            }
            else
            {
                // Element ids belong to one observation. A mutation without a
                // fresh observation must not be followed by a stale click.
                _observation = null;
            }

            return new Dictionary<string, object>
            {
                { "ok", true },
                { "data", data }
            };
        }

        private static void ValidateObservation(
            Dictionary<string, object> parameters)
        {
            string observationId = GetString(
                parameters,
                "observation_id",
                null);

            if (_observation == null
                || string.IsNullOrEmpty(observationId)
                || _observation.Id != observationId)
            {
                throw new RpcException(
                    -32010,
                    "STALE_OBSERVATION: call desktop_observe first");
            }

            if ((DateTime.UtcNow - _observation.CreatedAt).TotalSeconds > 60)
            {
                _observation = null;
                throw new RpcException(
                    -32010,
                    "STALE_OBSERVATION: observation is older than 60 seconds");
            }

            if (GetForegroundWindow() != _observation.Foreground)
            {
                throw new RpcException(
                    -32011,
                    "FOREGROUND_CHANGED: the foreground window changed; observe again");
            }
        }

        private static void EnsureForegroundTargetAllowed()
        {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero)
            {
                return;
            }

            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);

            string targetIntegrity = GetIntegrityLevel((int)pid);
            string currentIntegrity = GetIntegrityLevel(
                Process.GetCurrentProcess().Id);

            if (IntegrityRank(targetIntegrity) > IntegrityRank(currentIntegrity))
            {
                throw new RpcException(
                    -32020,
                    "ELEVATED_TARGET: the foreground window is elevated; "
                    + "input injection is blocked by UIPI");
            }
        }

        private static int IntegrityRank(string level)
        {
            switch (level)
            {
                case "untrusted":
                    return 0;
                case "low":
                    return 1;
                case "medium":
                    return 2;
                case "high":
                    return 3;
                case "system":
                    return 4;
                case "protected":
                    return 5;
                default:
                    return 0;
            }
        }

        private static void DoClick(
            string action,
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);

            Point point;
            if (element != null)
            {
                point = GetElementCenter(element);
                target["element_id"] = elementId;
            }
            else
            {
                point = GetRequiredPoint(parameters, "x", "y");
            }

            string button = action == "right_click" ? "right" : "left";
            int count = action == "double_click" ? 2 : 1;
            // 模型自己的点击也走系统鼠标事件，先抑制轮询上报，避免重复烟花
            // （模型点击的烟花由 Electron 侧 pulseForAction 负责）。
            SuppressClickEvents(900);
            ClickAt(point.X, point.Y, button, count);

            target["method"] = "SendInput";
            target["x"] = point.X;
            target["y"] = point.Y;
            target["button"] = button;
            target["count"] = count;
        }

        private static void DoType(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string text = GetString(parameters, "text", "");
            if (text.Length == 0)
            {
                throw new RpcException(-32602, "text is required");
            }

            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);
            if (element != null)
            {
                // Move the real cursor first so the user can see which control
                // receives focus before text is inserted.
                MoveMouseToElement(element);
                FocusElement(element);
                target["element_id"] = elementId;
            }

            TypeText(text);
            target["method"] = NeedsClipboard(text)
                ? "Clipboard.Paste"
                : "SendInput.Unicode";
            target["length"] = text.Length;
        }

        private static void DoKey(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string[] keys = GetStringArray(parameters, "keys");
            SendKeys(keys);
            target["method"] = "SendInput.Keyboard";
            target["keys"] = string.Join("+", keys);
        }

        private static void DoSetValue(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);
            if (element == null)
            {
                throw new RpcException(
                    -32602,
                    "element_id is required for set_value");
            }

            string text = GetString(parameters, "text", "");
            target["element_id"] = elementId;
            target["length"] = text.Length;
            MoveMouseToElement(element);

            try
            {
                object pattern;
                if (element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
                {
                    ((ValuePattern)pattern).SetValue(text);
                    target["method"] = "ValuePattern";
                    return;
                }
            }
            catch (Exception ex)
            {
                Log("ValuePattern failed: " + ex.Message);
            }

            FocusElement(element);
            SendKeys(new[] { "ctrl", "a" });
            TypeText(text);
            target["method"] = NeedsClipboard(text)
                ? "Clipboard.Paste"
                : "SendInput.Unicode";
        }

        private static void DoScroll(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string direction = GetString(parameters, "direction", "down")
                .Trim()
                .ToLowerInvariant();
            int amount = GetInt(parameters, "amount", 3);
            if (amount < 1)
            {
                amount = 1;
            }
            if (amount > 20)
            {
                amount = 20;
            }

            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);

            if (element != null)
            {
                target["element_id"] = elementId;
                try
                {
                    object pattern;
                    if (element.TryGetCurrentPattern(ScrollPattern.Pattern, out pattern))
                    {
                        MoveMouseToElement(element);
                        var scroll = (ScrollPattern)pattern;
                        ScrollAmount horizontal = ScrollAmount.NoAmount;
                        ScrollAmount vertical = ScrollAmount.NoAmount;

                        if (direction == "up")
                        {
                            vertical = ScrollAmount.SmallDecrement;
                        }
                        else if (direction == "down")
                        {
                            vertical = ScrollAmount.SmallIncrement;
                        }
                        else if (direction == "left")
                        {
                            horizontal = ScrollAmount.SmallDecrement;
                        }
                        else if (direction == "right")
                        {
                            horizontal = ScrollAmount.SmallIncrement;
                        }
                        else
                        {
                            throw new RpcException(
                                -32602,
                                "Unsupported scroll direction: " + direction);
                        }

                        for (int index = 0; index < amount; index += 1)
                        {
                            scroll.Scroll(horizontal, vertical);
                            Thread.Sleep(50);
                        }

                        target["method"] = "ScrollPattern";
                        target["direction"] = direction;
                        target["amount"] = amount;
                        return;
                    }
                }
                catch (RpcException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    Log("ScrollPattern failed: " + ex.Message);
                }
            }

            Point point;
            if (element != null)
            {
                point = GetElementCenter(element);
            }
            else
            {
                Point? explicitPoint = GetOptionalPoint(parameters, "x", "y");
                if (explicitPoint.HasValue)
                {
                    point = explicitPoint.Value;
                }
                else
                {
                    Rectangle bounds = GetPrimaryBounds();
                    point = new Point(
                        bounds.Left + bounds.Width / 2,
                        bounds.Top + bounds.Height / 2);
                }
            }

            ScrollAt(point.X, point.Y, direction, amount);
            target["method"] = "SendInput.Wheel";
            target["x"] = point.X;
            target["y"] = point.Y;
            target["direction"] = direction;
            target["amount"] = amount;
        }

        private static void DoDrag(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);

            Point start;
            if (element != null)
            {
                start = GetElementCenter(element);
                target["element_id"] = elementId;
            }
            else
            {
                start = GetRequiredPoint(parameters, "x", "y");
            }

            Point? end = GetOptionalPoint(parameters, "to_x", "to_y");
            if (!end.HasValue)
            {
                end = GetOptionalPoint(parameters, "end_x", "end_y");
            }
            if (!end.HasValue)
            {
                throw new RpcException(
                    -32602,
                    "drag requires to_x/to_y or end_x/end_y");
            }

            DragMouse(start.X, start.Y, end.Value.X, end.Value.Y);
            target["method"] = "SendInput.Drag";
            target["from_x"] = start.X;
            target["from_y"] = start.Y;
            target["to_x"] = end.Value.X;
            target["to_y"] = end.Value.Y;
        }

        private static void DoFocus(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string elementId;
            AutomationElement element = GetElement(parameters, out elementId);
            if (element == null)
            {
                throw new RpcException(
                    -32602,
                    "element_id is required for focus");
            }

            MoveMouseToElement(element);
            FocusElement(element);
            target["method"] = "SetFocus";
            target["element_id"] = elementId;
        }

        /**
         * 让 AI 的合成光标“走过去点开”：把真实指针平滑移动到窗口标题栏中点，
         * 再点一下标题栏（只会聚焦窗口，不会触发窗口内的按钮）。
         * 用户自己的系统光标在会话期间被 ShowCursor(false) 隐藏，
         * 但 overlay 的合成猫爪会跟随 GetCursorPos 一路画过去，于是看得见这次移动。
         */
        private static void MoveCursorToWindowAndClick(IntPtr hWnd)
        {
            RECT rect;
            GetWindowBounds(hWnd, out rect);
            if (rect.Right <= rect.Left || rect.Bottom <= rect.Top)
            {
                return;
            }

            int x = rect.Left + (rect.Right - rect.Left) / 2;
            // 标题栏安全区：顶部往下 14px，避开左上角图标与右上角窗口按钮。
            int y = rect.Top + 14;

            // 慢一点，确保合成光标在屏幕上走出一段可见轨迹。
            MoveMouseSmooth(x, y, 26, 16);
            Thread.Sleep(40);
            SendInputs(new[] { MouseInput(MOUSEEVENTF_LEFTDOWN, 0, 0, 0) });
            Thread.Sleep(20);
            SendInputs(new[] { MouseInput(MOUSEEVENTF_LEFTUP, 0, 0, 0) });

            POINT landed;
            if (GetCursorPos(out landed))
            {
                Log("cursor walked to window titlebar: "
                    + landed.X + "," + landed.Y
                    + " (target " + x + "," + y + ")");
            }
        }

        private static void DoLaunch(
            Dictionary<string, object> parameters,
            Dictionary<string, object> target)
        {
            string app = GetString(parameters, "app", null);
            if (string.IsNullOrEmpty(app))
            {
                throw new RpcException(-32602, "app is required for launch");
            }

            app = app.Trim().Trim('"');

            // Prefer an already-open window. This avoids starting a second
            // WeChat/Quark process when the app is merely minimized.
            IntPtr existing = FindLaunchWindow(app);
            if (existing != IntPtr.Zero)
            {
                ForceForegroundWindow(existing);
                // 让合成光标平滑走到窗口标题栏并点一下，用户看得见“走过去”的过程。
                MoveCursorToWindowAndClick(existing);
                target["method"] = "FocusExisting";
                target["requested"] = app;
                target["app"] = app;
                target["window"] = BuildWindowInfo(existing);
                return;
            }

            string method;
            string resolved = ResolveLaunchTarget(app, out method);
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = resolved,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                throw new RpcException(
                    -32050,
                    "LAUNCH_FAILED: cannot start "
                    + app
                    + " ("
                    + ex.Message
                    + ")");
            }

            // ShellExecute can return before the real app window exists. Do
            // not report success until the requested app is visibly running.
            IntPtr launched = IntPtr.Zero;
            for (int attempt = 0; attempt < 32; attempt += 1)
            {
                Thread.Sleep(250);
                launched = FindLaunchWindow(app);
                if (launched != IntPtr.Zero)
                {
                    break;
                }
            }
            if (launched == IntPtr.Zero)
            {
                throw new RpcException(
                    -32051,
                    "LAUNCH_FAILED: no visible window appeared for " + app);
            }

            ForceForegroundWindow(launched);
            // 新窗口出现后同样让合成光标走过去点一下标题栏，形成可见的“点开”动作。
            MoveCursorToWindowAndClick(launched);
            target["method"] = method;
            target["requested"] = app;
            target["app"] = app;
            target["resolved"] = resolved;
            target["window"] = BuildWindowInfo(launched);
        }

        private static string ResolveLaunchTarget(
            string app,
            out string method)
        {
            string expanded = Environment.ExpandEnvironmentVariables(app);
            if (File.Exists(expanded))
            {
                method = "Executable";
                return expanded;
            }

            string shortcut = FindInstalledShortcut(app);
            if (!string.IsNullOrEmpty(shortcut))
            {
                method = shortcut.EndsWith(
                    ".lnk",
                    StringComparison.OrdinalIgnoreCase)
                    ? "StartMenuShortcut"
                    : "InstalledApplication";
                return shortcut;
            }

            method = "ShellExecute";
            return app;
        }

        private static string FindInstalledShortcut(string app)
        {
            string normalized = NormalizeAppName(app);
            string[] aliases = GetLaunchAliases(normalized);
            string best = "";
            int bestScore = int.MaxValue;

            RegistryKey[] roots = new RegistryKey[]
            {
                Registry.CurrentUser,
                Registry.LocalMachine
            };
            string[] appPathKeys = new string[]
            {
                @"Software\Microsoft\Windows\CurrentVersion\App Paths",
                @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths"
            };
            foreach (RegistryKey root in roots)
            {
                foreach (string keyPath in appPathKeys)
                {
                    try
                    {
                        using (RegistryKey parent = root.OpenSubKey(keyPath))
                        {
                            if (parent == null) continue;
                            foreach (string subkeyName in parent.GetSubKeyNames())
                            {
                                int score = LaunchNameScore(
                                    NormalizeAppName(subkeyName),
                                    normalized,
                                    aliases);
                                if (score >= bestScore) continue;
                                using (RegistryKey entry = parent.OpenSubKey(subkeyName))
                                {
                                    string candidate = entry == null
                                        ? ""
                                        : Convert.ToString(entry.GetValue(""));
                                    if (!File.Exists(candidate)) continue;
                                    best = candidate;
                                    bestScore = score;
                                }
                            }
                        }
                    }
                    catch
                    {
                        // Registry access can be denied for some hives.
                    }
                }
            }

            string[] uninstallKeys = new string[]
            {
                @"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
            };
            foreach (RegistryKey root in roots)
            {
                foreach (string keyPath in uninstallKeys)
                {
                    try
                    {
                        using (RegistryKey parent = root.OpenSubKey(keyPath))
                        {
                            if (parent == null) continue;
                            foreach (string subkeyName in parent.GetSubKeyNames())
                            {
                                using (RegistryKey entry = parent.OpenSubKey(subkeyName))
                                {
                                    if (entry == null) continue;
                                    string displayName = Convert.ToString(
                                        entry.GetValue("DisplayName")).Trim();
                                    int score = LaunchNameScore(
                                        NormalizeAppName(displayName),
                                        normalized,
                                        aliases);
                                    if (score >= bestScore) continue;

                                    string candidate = ExtractExecutablePath(
                                        Convert.ToString(entry.GetValue("DisplayIcon")));
                                    if (string.IsNullOrEmpty(candidate))
                                    {
                                        string installLocation = Convert.ToString(
                                            entry.GetValue("InstallLocation")).Trim().Trim('"');
                                        if (Directory.Exists(installLocation))
                                        {
                                            candidate = FindExecutableInDirectory(
                                                installLocation,
                                                normalized,
                                                aliases);
                                        }
                                    }
                                    if (!File.Exists(candidate)) continue;
                                    best = candidate;
                                    bestScore = score;
                                }
                            }
                        }
                    }
                    catch
                    {
                        // Ignore malformed or inaccessible uninstall entries.
                    }
                }
            }

            string[] shortcutRoots = new string[]
            {
                Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.StartMenu),
                    "Programs"),
                Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu),
                    "Programs"),
                // 大量应用只把快捷方式放在桌面，开始菜单里没有。
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                Environment.GetFolderPath(
                    Environment.SpecialFolder.CommonDesktopDirectory)
            };
            foreach (string root in shortcutRoots)
            {
                if (!Directory.Exists(root)) continue;
                try
                {
                    foreach (string file in Directory.GetFiles(
                        root,
                        "*.lnk",
                        SearchOption.AllDirectories))
                    {
                        int score = LaunchNameScore(
                            NormalizeAppName(Path.GetFileNameWithoutExtension(file)),
                            normalized,
                            aliases);
                        if (score >= bestScore) continue;
                        best = file;
                        bestScore = score;
                    }
                }
                catch
                {
                    // A protected Start Menu folder should not block others.
                }
            }

            return best;
        }

        private static string ExtractExecutablePath(string displayIcon)
        {
            string value = (displayIcon ?? "").Trim();
            if (value.Length == 0) return "";
            if (value.StartsWith("\""))
            {
                int closing = value.IndexOf('"', 1);
                return closing > 1
                    ? Environment.ExpandEnvironmentVariables(value.Substring(1, closing - 1))
                    : "";
            }
            int comma = value.LastIndexOf(',');
            if (comma > 2 &&
                (value.EndsWith(",0") ||
                 value.EndsWith(",1") ||
                 value.EndsWith(",-1")))
            {
                value = value.Substring(0, comma);
            }
            return Environment.ExpandEnvironmentVariables(value.Trim());
        }

        private static string FindExecutableInDirectory(
            string directory,
            string normalized,
            string[] aliases)
        {
            string[] preferred = GetPreferredExecutables(normalized);
            foreach (string executableName in preferred)
            {
                string candidate = Path.Combine(directory, executableName);
                if (File.Exists(candidate)) return candidate;
            }

            try
            {
                foreach (string file in Directory.GetFiles(
                    directory,
                    "*.exe",
                    SearchOption.TopDirectoryOnly))
                {
                    if (LaunchNameScore(
                        NormalizeAppName(Path.GetFileNameWithoutExtension(file)),
                        normalized,
                        aliases) < int.MaxValue)
                    {
                        return file;
                    }
                }
            }
            catch
            {
                // Directory may be readable only by an elevated process.
            }
            return "";
        }

        private static IntPtr FindLaunchWindow(string app)
        {
            if (app.IndexOf("://", StringComparison.Ordinal) >= 0)
            {
                return IntPtr.Zero;
            }

            string queryText = app;
            try
            {
                if (File.Exists(app) ||
                    app.IndexOf(Path.DirectorySeparatorChar) >= 0 ||
                    app.IndexOf(Path.AltDirectorySeparatorChar) >= 0)
                {
                    queryText = Path.GetFileNameWithoutExtension(app);
                }
            }
            catch
            {
                queryText = app;
            }

            string normalized = NormalizeAppName(queryText);
            string[] aliases = GetLaunchAliases(normalized);
            IntPtr titleMatch = IntPtr.Zero;

            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                if (!IsWindowVisible(hWnd)) return true;

                int length = GetWindowTextLength(hWnd);
                if (length <= 0) return true;

                var title = new StringBuilder(length + 1);
                GetWindowText(hWnd, title, title.Capacity);

                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                string processName = "";
                try
                {
                    processName = Process.GetProcessById((int)pid).ProcessName;
                }
                catch
                {
                    processName = "";
                }

                int processScore = ExactLaunchNameScore(
                    NormalizeAppName(processName),
                    normalized,
                    aliases);
                if (processScore < int.MaxValue)
                {
                    titleMatch = hWnd;
                    return false;
                }

                // 标题匹配只信非浏览器窗口：浏览器标签的标题可以包含任何
                // 应用名（GitHub 仓库页、官网、文档），把「打开了关于该应用
                // 的网页」当成「应用已运行」，launch 就永远不会真正启动它。
                if (titleMatch == IntPtr.Zero &&
                    !IsBrowserProcessName(processName) &&
                    title.ToString().IndexOf(
                        queryText,
                        StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    titleMatch = hWnd;
                }
                return true;
            }, IntPtr.Zero);

            return titleMatch;
        }

        private static bool IsBrowserProcessName(string processName)
        {
            string normalized = NormalizeAppName(processName);
            if (normalized.Length == 0) return false;
            switch (normalized)
            {
                case "msedge":
                case "chrome":
                case "chromium":
                case "firefox":
                case "opera":
                case "brave":
                case "vivaldi":
                case "iexplore":
                case "quarkbrowser":
                case "quark":
                case "qqbrowser":
                case "360chrome":
                case "2345explorer":
                case "maxthon":
                case "yandex":
                case "whale":
                    return true;
                default:
                    return false;
            }
        }

        private static int ExactLaunchNameScore(
            string candidate,
            string normalized,
            string[] aliases)
        {
            if (candidate.Length == 0) return int.MaxValue;
            if (candidate == normalized) return 0;
            foreach (string alias in aliases)
            {
                if (alias.Length > 0 && candidate == alias) return 1;
            }
            return int.MaxValue;
        }

        private static int LaunchNameScore(
            string candidate,
            string normalized,
            string[] aliases)
        {
            if (candidate.Length == 0) return int.MaxValue;
            if (candidate == normalized) return 0;
            foreach (string alias in aliases)
            {
                if (alias.Length == 0) continue;
                if (candidate == alias) return 1;
                if (candidate.StartsWith(alias, StringComparison.Ordinal))
                    return 2;
                if (candidate.IndexOf(alias, StringComparison.Ordinal) >= 0)
                    return 3;
            }
            return int.MaxValue;
        }

        private static string NormalizeAppName(string value)
        {
            string normalized = (value ?? "").Trim().ToLowerInvariant();
            if (normalized.EndsWith(".exe"))
            {
                normalized = normalized.Substring(0, normalized.Length - 4);
            }
            return Regex.Replace(normalized, @"[\s._\-]+", "");
        }

        private static string[] GetLaunchAliases(string normalized)
        {
            if (normalized == "微信" ||
                normalized == "wechat" ||
                normalized == "weixin")
            {
                return new string[] { "微信", "wechat", "weixin" };
            }
            if (normalized == "夸克" ||
                normalized == "夸克浏览器" ||
                normalized == "quark" ||
                normalized == "quarkbrowser")
            {
                return new string[] { "夸克", "夸克浏览器", "quark", "quarkbrowser" };
            }
            if (normalized == "浏览器" || normalized == "browser")
            {
                return new string[] { "浏览器", "browser" };
            }
            if (normalized == "记事本" || normalized == "notepad")
            {
                return new string[] { "记事本", "notepad" };
            }
            if (normalized == "计算器" || normalized == "calculator" ||
                normalized == "calc")
            {
                return new string[] { "计算器", "calculator", "calc" };
            }
            if (normalized == "资源管理器" || normalized == "explorer")
            {
                return new string[] { "资源管理器", "explorer" };
            }
            return new string[] { normalized };
        }

        private static string[] GetPreferredExecutables(string normalized)
        {
            if (normalized == "微信" ||
                normalized == "wechat" ||
                normalized == "weixin")
            {
                return new string[] { "Weixin.exe", "WeChat.exe" };
            }
            if (normalized == "夸克" ||
                normalized == "夸克浏览器" ||
                normalized == "quark" ||
                normalized == "quarkbrowser")
            {
                return new string[] { "quark.exe", "QuarkBrowser.exe" };
            }
            if (normalized == "记事本" || normalized == "notepad")
            {
                return new string[] { "notepad.exe" };
            }
            if (normalized == "计算器" || normalized == "calculator" ||
                normalized == "calc")
            {
                return new string[] { "calc.exe", "Calculator.exe" };
            }
            if (normalized == "资源管理器" || normalized == "explorer")
            {
                return new string[] { "explorer.exe" };
            }
            return new string[] { normalized + ".exe" };
        }

        private static long ParseWindowHandle(string text)
        {
            long parsed;
            if (text.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
            {
                long.TryParse(
                    text.Substring(2),
                    System.Globalization.NumberStyles.HexNumber,
                    System.Globalization.CultureInfo.InvariantCulture,
                    out parsed);
            }
            else
            {
                long.TryParse(text, out parsed);
            }

            return parsed;
        }

        private static AutomationElement GetElement(
            Dictionary<string, object> parameters,
            out string elementId)
        {
            elementId = GetString(parameters, "element_id", null);
            if (string.IsNullOrEmpty(elementId))
            {
                return null;
            }

            if (_observation == null || _observation.Elements == null)
            {
                throw new RpcException(
                    -32010,
                    "STALE_OBSERVATION: call desktop_observe first");
            }

            AutomationElement element;
            if (!_observation.Elements.TryGetValue(elementId, out element))
            {
                throw new RpcException(
                    -32012,
                    "ELEMENT_NOT_FOUND: " + elementId);
            }

            return element;
        }

        private static Point GetElementCenter(AutomationElement element)
        {
            System.Windows.Rect rect = element.Current.BoundingRectangle;
            if (rect.IsEmpty || rect.Width <= 0 || rect.Height <= 0)
            {
                throw new RpcException(
                    -32013,
                    "ELEMENT_NOT_FOUND: element has no usable bounds");
            }

            return new Point(
                (int)Math.Round(rect.X + rect.Width / 2.0),
                (int)Math.Round(rect.Y + rect.Height / 2.0));
        }

        /**
         * UI Automation can invoke a control without moving the physical cursor.
         * Move the cursor first so every element-based action is visible to the
         * user and the operated target can be followed on screen.
         */
        private static void MoveMouseToElement(AutomationElement element)
        {
            if (element == null)
            {
                return;
            }
            Point point = GetElementCenter(element);
            MoveMouseSmooth(point.X, point.Y, 14, 10);
            Thread.Sleep(35);
        }

        private static Point GetRequiredPoint(
            Dictionary<string, object> parameters,
            string xKey,
            string yKey)
        {
            Point? point = GetOptionalPoint(parameters, xKey, yKey);
            if (!point.HasValue)
            {
                throw new RpcException(
                    -32602,
                    xKey + "/" + yKey + " are required");
            }

            return point.Value;
        }

        private static Point? GetOptionalPoint(
            Dictionary<string, object> parameters,
            string xKey,
            string yKey)
        {
            object x = GetValue(parameters, xKey);
            object y = GetValue(parameters, yKey);
            if (x == null || y == null)
            {
                return null;
            }

            try
            {
                return new Point(
                    Convert.ToInt32(x),
                    Convert.ToInt32(y));
            }
            catch
            {
                return null;
            }
        }

        private static string[] GetStringArray(
            Dictionary<string, object> parameters,
            string key)
        {
            object value = GetValue(parameters, key);
            var result = new List<string>();

            if (value is string)
            {
                string[] split = ((string)value).Split(
                    new[] { '+', ',' },
                    StringSplitOptions.RemoveEmptyEntries);
                foreach (string item in split)
                {
                    string trimmed = item.Trim();
                    if (trimmed.Length > 0)
                    {
                        result.Add(trimmed);
                    }
                }
            }
            else if (value is ArrayList)
            {
                foreach (object item in (ArrayList)value)
                {
                    if (item != null)
                    {
                        string text = Convert.ToString(item);
                        if (!string.IsNullOrEmpty(text))
                        {
                            result.Add(text);
                        }
                    }
                }
            }
            else if (value is object[])
            {
                foreach (object item in (object[])value)
                {
                    if (item != null)
                    {
                        string text = Convert.ToString(item);
                        if (!string.IsNullOrEmpty(text))
                        {
                            result.Add(text);
                        }
                    }
                }
            }

            return result.ToArray();
        }

        private static bool TryInvoke(AutomationElement element)
        {
            try
            {
                object pattern;
                if (element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
                {
                    ((InvokePattern)pattern).Invoke();
                    return true;
                }
            }
            catch (Exception ex)
            {
                Log("InvokePattern failed: " + ex.Message);
            }

            return false;
        }

        private static void FocusElement(AutomationElement element)
        {
            try
            {
                element.SetFocus();
            }
            catch (Exception ex)
            {
                Log("SetFocus failed: " + ex.Message);
            }

            try
            {
                // Bring the top-level window back to the foreground. Focusing
                // the child HWND directly can make GetForegroundWindow return
                // the child, which collapses the next UIA observation.
                if (_observation != null && _observation.Foreground != IntPtr.Zero)
                {
                    SetForegroundWindow(_observation.Foreground);
                }
            }
            catch (Exception ex)
            {
                Log("SetForegroundWindow failed: " + ex.Message);
            }

            Thread.Sleep(80);
        }
    }
}
