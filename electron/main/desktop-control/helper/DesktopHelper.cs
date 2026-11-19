using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

namespace DesktopHelper
{
    internal static partial class Program
    {
        private const string Version = "0.4.0";

        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer
        {
            MaxJsonLength = int.MaxValue,
            RecursionLimit = 100
        };

        private static StreamReader _stdin;
        private static StreamWriter _stdout;

        // 仅在桌面控制会话期间隐藏用户自己的真实光标（Microsoft 鼠标箭头）。
        // AI 的合成猫爪光标由 overlay 单独绘制，不受影响，仍能看清落点。
        // ShowCursor 是引用计数：hide 一次就必须 show 一次，故用标志做幂等保护。
        private static bool _systemCursorHidden = false;

        [DllImport("user32.dll")]
        private static extern int ShowCursor(bool bShow);

        [STAThread]
        private static void Main(string[] args)
        {
            TryEnableDpiAwareness();

            AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
            {
                Log("unhandled: " + e.ExceptionObject);
            };

            _stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            _stdout = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false))
            {
                AutoFlush = true,
                NewLine = "\n"
            };

            Log("desktop-helper started pid=" + Process.GetCurrentProcess().Id);

            // 会话期间轮询用户自己的鼠标点击，推给 Electron 画烟花。
            StartClickPulse();

            string line;
            while ((line = _stdin.ReadLine()) != null)
            {
                if (line.Trim().Length == 0)
                {
                    continue;
                }

                Dictionary<string, object> request = null;
                try
                {
                    request = Json.Deserialize<Dictionary<string, object>>(line);
                }
                catch (Exception ex)
                {
                    WriteError(null, -32700, "Parse error: " + ex.Message);
                    continue;
                }

                if (request == null)
                {
                    WriteError(null, -32600, "Invalid Request");
                    continue;
                }

                object id = GetValue(request, "id");
                string method = GetString(request, "method", null);
                if (string.IsNullOrEmpty(method))
                {
                    WriteError(id, -32600, "Invalid Request: missing method");
                    continue;
                }

                Dictionary<string, object> parameters = GetDictionary(request, "params");
                try
                {
                    object result = Dispatch(method, parameters);
                    WriteResult(id, result);

                    if (method == "shutdown")
                    {
                        break;
                    }
                }
                catch (RpcException ex)
                {
                    WriteError(id, ex.Code, ex.Message);
                }
                catch (Exception ex)
                {
                    Log("handler " + method + " failed: " + ex);
                    WriteError(id, -32603, ex.Message);
                }
            }

            // 退出前停掉点击轮询线程。
            StopClickPulse();

            // 兜底：进程正常退出时一定恢复系统光标，绝不能把用户光标留在隐藏状态。
            // 即使是父进程发来的 shutdown 或 stdin 关闭，也会走到这里。
            RestoreSystemCursor();

            try
            {
                _stdout.Flush();
            }
            catch
            {
                // The parent may already be gone.
            }

            Log("desktop-helper exiting");
        }

        private static object Dispatch(string method, Dictionary<string, object> parameters)
        {
            switch (method)
            {
                case "ping":
                    return Ping();
                case "capture":
                    return Capture(parameters);
                case "observe":
                    return Observe(parameters);
                case "act":
                    return Act(parameters);
                case "windows.list":
                    return ListWindows();
                case "windows.focus":
                    return FocusWindow(parameters);
                case "set.cursor.hidden":
                    return SetSystemCursorHidden(
                        GetBool(parameters, "hidden", false));
                case "shutdown":
                    return new Dictionary<string, object> { { "ok", true } };
                default:
                    throw new RpcException(-32601, "Method not found: " + method);
            }
        }

        /**
         * 桌面控制会话期间隐藏/恢复用户自己的真实系统光标。
         *
         * helper 用 SendInput 移动的就是这个系统光标，原生箭头会露在 AI 合成
         * 光标底下；会话期间把它藏掉，用户只看到 AI 的合成光标，不再有两个箭头。
         * GetCursorPos 读取位置不受隐藏影响，合成光标照常跟随。
         *
         * ShowCursor 是引用计数且按线程累加，这里用 _systemCursorHidden 做幂等，
         * 保证 hide/show 严格配对，绝不会因重复调用导致计数失衡。
         */
        private static Dictionary<string, object> SetSystemCursorHidden(bool hidden)
        {
            try
            {
                if (hidden && !_systemCursorHidden)
                {
                    ShowCursor(false);
                    _systemCursorHidden = true;
                }
                else if (!hidden && _systemCursorHidden)
                {
                    ShowCursor(true);
                    _systemCursorHidden = false;
                }
                Log("system cursor hidden=" + _systemCursorHidden);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "hidden", _systemCursorHidden }
                };
            }
            catch (Exception ex)
            {
                Log("set.cursor.hidden failed: " + ex.Message);
                return new Dictionary<string, object>
                {
                    { "ok", false },
                    { "hidden", _systemCursorHidden },
                    { "error", ex.Message }
                };
            }
        }

        /** 退出兜底：只在确实隐藏过时恢复，避免误增引用计数。 */
        private static void RestoreSystemCursor()
        {
            if (!_systemCursorHidden) return;
            try
            {
                ShowCursor(true);
                _systemCursorHidden = false;
                Log("system cursor restored on exit");
            }
            catch (Exception ex)
            {
                Log("restore cursor on exit failed: " + ex.Message);
            }
        }

        private static Dictionary<string, object> Ping()
        {
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "pong", true },
                { "pid", Process.GetCurrentProcess().Id },
                { "version", Version },
                { "os", Environment.OSVersion.VersionString },
                { "arch", Environment.Is64BitProcess ? "x64" : "x86" },
                { "secure_desktop", IsSecureDesktop() }
            };
        }

        private static Dictionary<string, object> Capture(Dictionary<string, object> parameters)
        {
            Rectangle bounds = GetPrimaryBounds();
            Dictionary<string, object> capture = CaptureScreen(bounds);
            return new Dictionary<string, object>
            {
                { "ok", true },
                {
                    "data", new Dictionary<string, object>
                    {
                        { "image", capture["image"] },
                        { "x", capture["x"] },
                        { "y", capture["y"] },
                        { "width", capture["width"] },
                        { "height", capture["height"] },
                        { "bytes", capture["bytes"] },
                        { "bounds", RectToDictionary(bounds) },
                        { "scale_factor", GetDpiScale() },
                        { "monitor", GetPrimaryMonitor(bounds) }
                    }
                }
            };
        }

        private static Dictionary<string, object> Observe(Dictionary<string, object> parameters)
        {
            bool includeScreenshot = GetBool(parameters, "include_screenshot", true);
            bool rawWalker = GetBool(parameters, "raw_walker", false);
            int maxElements = GetInt(parameters, "max_elements", 120);
            if (maxElements < 1)
            {
                maxElements = 1;
            }
            if (maxElements > 300)
            {
                maxElements = 300;
            }

            int maxDepth = GetInt(parameters, "max_depth", 6);
            if (maxDepth < 0)
            {
                maxDepth = 0;
            }
            if (maxDepth > 10)
            {
                maxDepth = 10;
            }

            bool secureDesktop = IsSecureDesktop();
            IntPtr hwnd = GetForegroundWindow();
            string observationId = Guid.NewGuid().ToString("N");

            var data = new Dictionary<string, object>
            {
                { "observation_id", observationId },
                { "screen", GetScreenInfo() },
                { "foreground", GetForegroundInfo(hwnd) },
                { "secure_desktop", secureDesktop },
                { "walker", rawWalker ? "raw" : "control" },
                { "paused", false }
            };

            var elements = new List<Dictionary<string, object>>();
            var elementMap = new Dictionary<string, AutomationElement>();
            if (!secureDesktop && hwnd != IntPtr.Zero)
            {
                try
                {
                    AutomationElement root = AutomationElement.FromHandle(hwnd);
                    if (root != null)
                    {
                        TreeWalker walker = rawWalker
                            ? TreeWalker.RawViewWalker
                            : TreeWalker.ControlViewWalker;
                        Walk(root, 0, maxDepth, maxElements, elements, elementMap, walker);

                        if (!rawWalker && ShouldUseRawFallback(elements))
                        {
                            elements.Clear();
                            elementMap.Clear();
                            Walk(
                                root,
                                0,
                                maxDepth,
                                maxElements,
                                elements,
                                elementMap,
                                TreeWalker.RawViewWalker);
                            data["walker"] = "raw_fallback";
                        }
                    }
                }
                catch (Exception ex)
                {
                    data["uia_error"] = ex.Message;
                    Log("uia observe failed: " + ex.Message);
                }
            }
            data["elements"] = elements;

            if (!secureDesktop && hwnd != IntPtr.Zero)
            {
                _observation = new ObservationState
                {
                    Id = observationId,
                    Foreground = hwnd,
                    CreatedAt = DateTime.UtcNow,
                    Elements = elementMap
                };
            }
            else
            {
                _observation = null;
            }

            if (includeScreenshot && !secureDesktop)
            {
                try
                {
                    Rectangle captureBounds = GetCaptureBounds(hwnd);
                    Dictionary<string, object> capture = CaptureScreen(captureBounds);
                    data["screenshot"] = capture["image"];
                    data["screenshot_width"] = capture["width"];
                    data["screenshot_height"] = capture["height"];
                    data["screenshot_bounds"] = RectToDictionary(captureBounds);
                    data["coordinate_space"] = "absolute_screen";
                }
                catch (Exception ex)
                {
                    data["screenshot_error"] = ex.Message;
                    Log("capture in observe failed: " + ex.Message);
                }
            }

            return new Dictionary<string, object> { { "ok", true }, { "data", data } };
        }

        private static bool ShouldUseRawFallback(
            List<Dictionary<string, object>> elements)
        {
            if (elements == null || elements.Count == 0)
            {
                return true;
            }

            // ControlView often exposes only the window chrome for WinForms /
            // WPF windows. If there is no text/item control, retry with the raw
            // tree; the node limit still applies.
            foreach (Dictionary<string, object> element in elements)
            {
                string role = Convert.ToString(element["role"]);
                if (role == "Edit"
                    || role == "Document"
                    || role == "ListItem"
                    || role == "TreeItem"
                    || role == "DataItem"
                    || role == "CheckBox"
                    || role == "ComboBox"
                    || role == "Slider"
                    || role == "Spinner")
                {
                    return false;
                }
            }

            return elements.Count < 30;
        }

        private static Dictionary<string, object> ListWindows()
        {
            var windows = new List<Dictionary<string, object>>();

            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                if (!IsWindowVisible(hWnd))
                {
                    return true;
                }

                int length = GetWindowTextLength(hWnd);
                if (length <= 0)
                {
                    return true;
                }

                var title = new StringBuilder(length + 1);
                GetWindowText(hWnd, title, title.Capacity);

                var className = new StringBuilder(256);
                GetClassName(hWnd, className, className.Capacity);

                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);

                string app = "";
                try
                {
                    app = Process.GetProcessById((int)pid).ProcessName + ".exe";
                }
                catch
                {
                    app = "";
                }

                RECT rect;
                GetWindowBounds(hWnd, out rect);

                windows.Add(new Dictionary<string, object>
                {
                    { "hwnd", "0x" + hWnd.ToInt64().ToString("X") },
                    { "title", title.ToString() },
                    { "class_name", className.ToString() },
                    { "pid", (int)pid },
                    { "app", app },
                    { "bounds", RectToDictionary(rect) }
                });

                return windows.Count < 100;
            }, IntPtr.Zero);

            return new Dictionary<string, object>
            {
                { "ok", true },
                { "data", new Dictionary<string, object> { { "windows", windows } } }
            };
        }

        private static Dictionary<string, object> FocusWindow(
            Dictionary<string, object> parameters)
        {
            string titleContains = GetString(parameters, "title_contains", "").Trim();
            string app = GetString(parameters, "app", "").Trim();
            string hwndText = GetString(parameters, "hwnd", "").Trim();

            if (titleContains.Length == 0 && app.Length == 0 && hwndText.Length == 0)
            {
                throw new RpcException(
                    -32602,
                    "windows.focus requires hwnd, title_contains or app");
            }

            IntPtr target = IntPtr.Zero;
            if (hwndText.Length > 0)
            {
                long parsed;
                if (hwndText.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
                {
                    long.TryParse(
                        hwndText.Substring(2),
                        System.Globalization.NumberStyles.HexNumber,
                        System.Globalization.CultureInfo.InvariantCulture,
                        out parsed);
                }
                else
                {
                    long.TryParse(hwndText, out parsed);
                }
                if (parsed != 0)
                {
                    target = new IntPtr(parsed);
                    if (!IsWindow(target))
                    {
                        target = IntPtr.Zero;
                    }
                }
            }

            if (target == IntPtr.Zero)
            {
                string normalizedApp = NormalizeAppName(app);
                string[] appAliases = GetLaunchAliases(normalizedApp);

                EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
                {
                    if (!IsWindowVisible(hWnd))
                    {
                        return true;
                    }

                    int length = GetWindowTextLength(hWnd);
                    if (length <= 0)
                    {
                        return true;
                    }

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

                    bool titleMatches = titleContains.Length == 0
                        || title.ToString().IndexOf(
                            titleContains,
                            StringComparison.OrdinalIgnoreCase) >= 0;
                    bool appMatches = normalizedApp.Length == 0
                        || ExactLaunchNameScore(
                            NormalizeAppName(processName),
                            normalizedApp,
                            appAliases) < int.MaxValue;

                    if (titleMatches && appMatches)
                    {
                        target = hWnd;
                        return false;
                    }

                    return true;
                }, IntPtr.Zero);
            }

            if (target == IntPtr.Zero)
            {
                throw new RpcException(
                    -32040,
                    "WINDOW_NOT_FOUND: no visible window matched "
                    + (app.Length > 0 ? "app=" + app + " " : "")
                    + (titleContains.Length > 0 ? "title=" + titleContains : ""));
            }

            ForceForegroundWindow(target);
            for (int attempt = 0;
                 attempt < 6 && GetForegroundWindow() != target;
                 attempt += 1)
            {
                System.Threading.Thread.Sleep(80);
                ForceForegroundWindow(target);
            }

            if (GetForegroundWindow() != target)
            {
                throw new RpcException(
                    -32041,
                    "FOCUS_FAILED: the target window did not become foreground");
            }

            return new Dictionary<string, object>
            {
                { "ok", true },
                { "data", BuildWindowInfo(target) }
            };
        }

        private static Dictionary<string, object> BuildWindowInfo(IntPtr hWnd)
        {
            var title = new StringBuilder(1024);
            GetWindowText(hWnd, title, title.Capacity);

            var className = new StringBuilder(256);
            GetClassName(hWnd, className, className.Capacity);

            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);

            string app = "";
            try
            {
                app = Process.GetProcessById((int)pid).ProcessName + ".exe";
            }
            catch
            {
                app = "";
            }

            RECT rect;
            GetWindowBounds(hWnd, out rect);

            return new Dictionary<string, object>
            {
                { "hwnd", "0x" + hWnd.ToInt64().ToString("X") },
                { "title", title.ToString() },
                { "class_name", className.ToString() },
                { "pid", (int)pid },
                { "app", app },
                { "bounds", RectToDictionary(rect) },
                { "integrity", GetIntegrityLevel((int)pid) }
            };
        }

        private static void ForceForegroundWindow(IntPtr hWnd)
        {
            ShowWindow(hWnd, 9);

            // Windows blocks background processes from stealing focus. A
            // synthetic Alt press temporarily releases that restriction.
            keybd_event(0x12, 0, 0, UIntPtr.Zero);
            SetForegroundWindow(hWnd);
            BringWindowToTop(hWnd);
            SetWindowPos(
                hWnd,
                new IntPtr(-1),
                0,
                0,
                0,
                0,
                0x0002 | 0x0001 | 0x0040);
            SetWindowPos(
                hWnd,
                new IntPtr(-2),
                0,
                0,
                0,
                0,
                0x0002 | 0x0001 | 0x0040);
            keybd_event(0x12, 0, 0x0002, UIntPtr.Zero);

            IntPtr foreground = GetForegroundWindow();
            uint foregroundPid;
            uint foregroundThread = GetWindowThreadProcessId(
                foreground,
                out foregroundPid);
            uint currentThread = GetCurrentThreadId();

            if (foregroundThread != 0 && foregroundThread != currentThread)
            {
                AttachThreadInput(currentThread, foregroundThread, true);
            }

            SetForegroundWindow(hWnd);

            if (foregroundThread != 0 && foregroundThread != currentThread)
            {
                AttachThreadInput(currentThread, foregroundThread, false);
            }

            System.Threading.Thread.Sleep(100);
        }

        private static void Walk(
            AutomationElement element,
            int depth,
            int maxDepth,
            int maxElements,
            List<Dictionary<string, object>> output,
            Dictionary<string, AutomationElement> elementMap,
            TreeWalker walker)
        {
            if (element == null || output.Count >= maxElements)
            {
                return;
            }

            try
            {
                Dictionary<string, object> item = Describe(element, output.Count, elementMap);
                if (item != null)
                {
                    output.Add(item);
                }
            }
            catch (Exception ex)
            {
                Log("uia describe: " + ex.Message);
            }

            if (depth >= maxDepth || output.Count >= maxElements)
            {
                return;
            }

            AutomationElement child = null;
            try
            {
                child = walker.GetFirstChild(element);
            }
            catch (Exception ex)
            {
                Log("uia child: " + ex.Message);
                return;
            }

            while (child != null && output.Count < maxElements)
            {
                Walk(child, depth + 1, maxDepth, maxElements, output, elementMap, walker);
                try
                {
                    child = walker.GetNextSibling(child);
                }
                catch (Exception ex)
                {
                    Log("uia sibling: " + ex.Message);
                    break;
                }
            }
        }

        private static Dictionary<string, object> Describe(
            AutomationElement element,
            int index,
            Dictionary<string, AutomationElement> elementMap)
        {
            AutomationElement.AutomationElementInformation current = element.Current;

            string role = "Unknown";
            try
            {
                if (current.ControlType != null && current.ControlType.ProgrammaticName != null)
                {
                    role = current.ControlType.ProgrammaticName;
                    if (role.StartsWith("ControlType.", StringComparison.Ordinal))
                    {
                        role = role.Substring("ControlType.".Length);
                    }
                }
            }
            catch
            {
                // Keep the fallback role.
            }

            string name = "";
            try
            {
                name = current.Name ?? "";
            }
            catch
            {
                // Some providers throw for Name.
            }

            string automationId = "";
            try
            {
                automationId = current.AutomationId ?? "";
            }
            catch
            {
                // Ignore.
            }

            string className = "";
            try
            {
                className = current.ClassName ?? "";
            }
            catch
            {
                // Ignore.
            }

            bool enabled = false;
            try
            {
                enabled = current.IsEnabled;
            }
            catch
            {
                // Ignore.
            }

            bool offscreen = false;
            try
            {
                offscreen = current.IsOffscreen;
            }
            catch
            {
                // Ignore.
            }

            bool password = false;
            try
            {
                password = current.IsPassword;
            }
            catch
            {
                // Ignore.
            }

            System.Windows.Rect rect = System.Windows.Rect.Empty;
            try
            {
                rect = current.BoundingRectangle;
            }
            catch
            {
                // Ignore.
            }

            string elementId = "el_" + index;
            elementMap[elementId] = element;

            return new Dictionary<string, object>
            {
                { "id", elementId },
                { "role", role },
                { "name", name },
                { "automation_id", automationId },
                { "class_name", className },
                { "bounds", RectToDictionary(rect) },
                { "enabled", enabled },
                { "offscreen", offscreen },
                { "password", password },
                { "patterns", GetPatterns(element) }
            };
        }

        private static List<string> GetPatterns(AutomationElement element)
        {
            var patterns = new List<string>();
            AddPattern(element, InvokePattern.Pattern, "Invoke", patterns);
            AddPattern(element, ValuePattern.Pattern, "Value", patterns);
            AddPattern(element, TogglePattern.Pattern, "Toggle", patterns);
            AddPattern(element, SelectionItemPattern.Pattern, "SelectionItem", patterns);
            AddPattern(element, ExpandCollapsePattern.Pattern, "ExpandCollapse", patterns);
            AddPattern(element, ScrollPattern.Pattern, "Scroll", patterns);
            AddPattern(element, TextPattern.Pattern, "Text", patterns);
            AddPattern(element, WindowPattern.Pattern, "Window", patterns);
            return patterns;
        }

        private static void AddPattern(
            AutomationElement element,
            AutomationPattern pattern,
            string name,
            List<string> output)
        {
            try
            {
                object value;
                if (element.TryGetCurrentPattern(pattern, out value))
                {
                    output.Add(name);
                }
            }
            catch
            {
                // Pattern probing must never break observation.
            }
        }

        private static Dictionary<string, object> GetForegroundInfo(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero)
            {
                return null;
            }

            var title = new StringBuilder(1024);
            GetWindowText(hwnd, title, title.Capacity);

            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);

            string app = "";
            try
            {
                app = Process.GetProcessById((int)pid).ProcessName + ".exe";
            }
            catch
            {
                app = "";
            }

            RECT rect;
            GetWindowBounds(hwnd, out rect);

            return new Dictionary<string, object>
            {
                { "hwnd", "0x" + hwnd.ToInt64().ToString("X") },
                { "app", app },
                { "title", title.ToString() },
                { "pid", (int)pid },
                { "bounds", RectToDictionary(rect) },
                { "integrity", GetIntegrityLevel((int)pid) }
            };
        }

        private static Dictionary<string, object> GetScreenInfo()
        {
            Rectangle bounds = SystemInformation.VirtualScreen;
            var monitors = new List<Dictionary<string, object>>();
            foreach (Screen screen in Screen.AllScreens)
            {
                monitors.Add(GetMonitorInfo(screen));
            }

            return new Dictionary<string, object>
            {
                { "x", bounds.Left },
                { "y", bounds.Top },
                { "width", bounds.Width },
                { "height", bounds.Height },
                { "physical_width", bounds.Width },
                { "physical_height", bounds.Height },
                { "scale_factor", GetDpiScale() },
                { "monitors", monitors }
            };
        }

        private static Dictionary<string, object> GetMonitorInfo(Screen screen)
        {
            Rectangle bounds = screen.Bounds;
            return new Dictionary<string, object>
            {
                { "id", screen.DeviceName },
                { "x", bounds.Left },
                { "y", bounds.Top },
                { "width", bounds.Width },
                { "height", bounds.Height },
                { "primary", screen.Primary }
            };
        }

        private static Dictionary<string, object> GetPrimaryMonitor(Rectangle bounds)
        {
            return new Dictionary<string, object>
            {
                { "id", "primary" },
                { "x", bounds.Left },
                { "y", bounds.Top },
                { "width", bounds.Width },
                { "height", bounds.Height },
                { "primary", true }
            };
        }

        private static Rectangle GetPrimaryBounds()
        {
            try
            {
                Screen screen = Screen.PrimaryScreen;
                if (screen != null)
                {
                    return screen.Bounds;
                }
            }
            catch (Exception ex)
            {
                Log("primary screen: " + ex.Message);
            }

            return new Rectangle(0, 0, 1920, 1080);
        }

        private static Rectangle GetCaptureBounds(IntPtr hwnd)
        {
            if (hwnd != IntPtr.Zero)
            {
                try
                {
                    Screen screen = Screen.FromHandle(hwnd);
                    if (screen != null)
                    {
                        return screen.Bounds;
                    }
                }
                catch (Exception ex)
                {
                    Log("capture screen: " + ex.Message);
                }
            }

            return GetPrimaryBounds();
        }

        private static void GetWindowBounds(IntPtr hwnd, out RECT rect)
        {
            // DWM's extended frame bounds exclude the invisible resize border
            // that GetWindowRect includes for maximized windows.
            try
            {
                if (DwmGetWindowAttribute(
                        hwnd,
                        9,
                        out rect,
                        Marshal.SizeOf(typeof(RECT))) == 0)
                {
                    return;
                }
            }
            catch
            {
                // Fall back to the classic Win32 rectangle.
            }

            GetWindowRect(hwnd, out rect);
        }

        private static Dictionary<string, object> CaptureScreen(Rectangle bounds)
        {
            if (bounds.Width <= 0 || bounds.Height <= 0)
            {
                throw new InvalidOperationException("Invalid screen bounds: " + bounds);
            }

            using (var bitmap = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb))
            using (Graphics graphics = Graphics.FromImage(bitmap))
            using (var stream = new MemoryStream())
            {
                graphics.CopyFromScreen(
                    bounds.Left,
                    bounds.Top,
                    0,
                    0,
                    bounds.Size,
                    CopyPixelOperation.SourceCopy);

                ImageCodecInfo codec = GetEncoder(ImageFormat.Jpeg);
                if (codec == null)
                {
                    bitmap.Save(stream, ImageFormat.Jpeg);
                }
                else
                {
                    using (var encoderParameters = new EncoderParameters(1))
                    {
                        encoderParameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 80L);
                        bitmap.Save(stream, codec, encoderParameters);
                    }
                }

                byte[] bytes = stream.ToArray();
                return new Dictionary<string, object>
                {
                    { "image", "data:image/jpeg;base64," + Convert.ToBase64String(bytes) },
                    { "x", bounds.Left },
                    { "y", bounds.Top },
                    { "width", bounds.Width },
                    { "height", bounds.Height },
                    { "bytes", bytes.Length }
                };
            }
        }

        private static ImageCodecInfo GetEncoder(ImageFormat format)
        {
            ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
            foreach (ImageCodecInfo codec in codecs)
            {
                if (codec.FormatID == format.Guid)
                {
                    return codec;
                }
            }

            return null;
        }

        private static float GetDpiScale()
        {
            try
            {
                using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
                {
                    return graphics.DpiX / 96f;
                }
            }
            catch
            {
                return 1f;
            }
        }

        private static Dictionary<string, object> RectToDictionary(System.Windows.Rect rect)
        {
            if (rect.IsEmpty)
            {
                return new Dictionary<string, object>
                {
                    { "x", 0 },
                    { "y", 0 },
                    { "width", 0 },
                    { "height", 0 }
                };
            }

            return new Dictionary<string, object>
            {
                { "x", (int)Math.Round(rect.X) },
                { "y", (int)Math.Round(rect.Y) },
                { "width", (int)Math.Round(rect.Width) },
                { "height", (int)Math.Round(rect.Height) }
            };
        }

        private static Dictionary<string, object> RectToDictionary(RECT rect)
        {
            return new Dictionary<string, object>
            {
                { "x", rect.Left },
                { "y", rect.Top },
                { "width", rect.Right - rect.Left },
                { "height", rect.Bottom - rect.Top }
            };
        }

        private static Dictionary<string, object> RectToDictionary(Rectangle rect)
        {
            return new Dictionary<string, object>
            {
                { "x", rect.Left },
                { "y", rect.Top },
                { "width", rect.Width },
                { "height", rect.Height }
            };
        }

        private static bool IsSecureDesktop()
        {
            IntPtr desktop = OpenInputDesktop(0, false, 0x0100);
            if (desktop == IntPtr.Zero)
            {
                // OpenInputDesktop can fail for reasons other than a secure
                // desktop. Only treat it as secure when no foreground window
                // is visible either.
                return GetForegroundWindow() == IntPtr.Zero;
            }

            CloseDesktop(desktop);
            return false;
        }

        private static string GetIntegrityLevel(int pid)
        {
            IntPtr process = IntPtr.Zero;
            IntPtr token = IntPtr.Zero;
            IntPtr info = IntPtr.Zero;

            try
            {
                process = OpenProcess(0x1000, false, pid);
                if (process == IntPtr.Zero)
                {
                    return "unknown";
                }

                if (!OpenProcessToken(process, 0x0008, out token))
                {
                    return "unknown";
                }

                int length = 0;
                GetTokenInformation(token, 25, IntPtr.Zero, 0, out length);
                if (length <= 0)
                {
                    return "unknown";
                }

                info = Marshal.AllocHGlobal(length);
                if (!GetTokenInformation(token, 25, info, length, out length))
                {
                    return "unknown";
                }

                var label = (TOKEN_MANDATORY_LABEL)Marshal.PtrToStructure(
                    info,
                    typeof(TOKEN_MANDATORY_LABEL));

                IntPtr sid = label.Label.Sid;
                if (sid == IntPtr.Zero)
                {
                    return "unknown";
                }

                IntPtr countPointer = GetSidSubAuthorityCount(sid);
                if (countPointer == IntPtr.Zero)
                {
                    return "unknown";
                }

                byte count = Marshal.ReadByte(countPointer);
                if (count == 0)
                {
                    return "unknown";
                }

                IntPtr subAuthority = GetSidSubAuthority(sid, 0);
                if (subAuthority == IntPtr.Zero)
                {
                    return "unknown";
                }

                int rid = Marshal.ReadInt32(subAuthority);
                switch (rid)
                {
                    case 0x0000:
                        return "untrusted";
                    case 0x1000:
                        return "low";
                    case 0x2000:
                        return "medium";
                    case 0x3000:
                        return "high";
                    case 0x4000:
                        return "system";
                    case 0x5000:
                        return "protected";
                    default:
                        return "unknown";
                }
            }
            catch
            {
                return "unknown";
            }
            finally
            {
                if (info != IntPtr.Zero)
                {
                    Marshal.FreeHGlobal(info);
                }
                if (token != IntPtr.Zero)
                {
                    CloseHandle(token);
                }
                if (process != IntPtr.Zero)
                {
                    CloseHandle(process);
                }
            }
        }

        private static void TryEnableDpiAwareness()
        {
            try
            {
                if (SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    return;
                }
            }
            catch
            {
                // Older Windows versions do not export this API.
            }

            try
            {
                SetProcessDPIAware();
            }
            catch
            {
                // Best effort only.
            }
        }

        private static object GetValue(Dictionary<string, object> dictionary, string key)
        {
            object value;
            if (dictionary != null && dictionary.TryGetValue(key, out value))
            {
                return value;
            }

            return null;
        }

        private static string GetString(
            Dictionary<string, object> dictionary,
            string key,
            string fallback)
        {
            object value = GetValue(dictionary, key);
            if (value == null)
            {
                return fallback;
            }

            string text = Convert.ToString(value);
            return string.IsNullOrEmpty(text) ? fallback : text;
        }

        private static int GetInt(
            Dictionary<string, object> dictionary,
            string key,
            int fallback)
        {
            object value = GetValue(dictionary, key);
            if (value == null)
            {
                return fallback;
            }

            try
            {
                return Convert.ToInt32(value);
            }
            catch
            {
                return fallback;
            }
        }

        private static bool GetBool(
            Dictionary<string, object> dictionary,
            string key,
            bool fallback)
        {
            object value = GetValue(dictionary, key);
            if (value == null)
            {
                return fallback;
            }

            if (value is bool)
            {
                return (bool)value;
            }

            bool parsed;
            if (bool.TryParse(Convert.ToString(value), out parsed))
            {
                return parsed;
            }

            return fallback;
        }

        private static Dictionary<string, object> GetDictionary(
            Dictionary<string, object> dictionary,
            string key)
        {
            object value = GetValue(dictionary, key);
            var result = value as Dictionary<string, object>;
            return result ?? new Dictionary<string, object>();
        }

        private static void WriteResult(object id, object result)
        {
            var response = new Dictionary<string, object>
            {
                { "jsonrpc", "2.0" },
                { "id", id },
                { "result", result }
            };

            lock (_stdoutLock)
            {
                _stdout.WriteLine(Json.Serialize(response));
            }
        }

        private static void WriteError(object id, int code, string message)
        {
            var response = new Dictionary<string, object>
            {
                { "jsonrpc", "2.0" },
                { "id", id },
                {
                    "error", new Dictionary<string, object>
                    {
                        { "code", code },
                        { "message", message }
                    }
                }
            };

            lock (_stdoutLock)
            {
                _stdout.WriteLine(Json.Serialize(response));
            }
        }

        private static void Log(string message)
        {
            try
            {
                Console.Error.WriteLine(
                    DateTime.Now.ToString("HH:mm:ss.fff") + " " + message);
            }
            catch
            {
                // Logging must never break the protocol.
            }
        }

        private sealed class RpcException : Exception
        {
            public int Code { get; private set; }

            public RpcException(int code, string message)
                : base(message)
            {
                Code = code;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SID_AND_ATTRIBUTES
        {
            public IntPtr Sid;
            public uint Attributes;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct TOKEN_MANDATORY_LABEL
        {
            public SID_AND_ATTRIBUTES Label;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(
            IntPtr hWnd,
            IntPtr hWndInsertAfter,
            int x,
            int y,
            int width,
            int height,
            uint flags);

        [DllImport("user32.dll")]
        private static extern void keybd_event(
            byte virtualKey,
            byte scanCode,
            uint flags,
            UIntPtr extraInfo);

        [DllImport("user32.dll")]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(
            uint idAttach,
            uint idAttachTo,
            bool attach);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(
            IntPtr hWnd,
            StringBuilder text,
            int count);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(
            IntPtr hWnd,
            StringBuilder text,
            int count);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(
            IntPtr hWnd,
            out uint processId);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(
            IntPtr hwnd,
            int attribute,
            out RECT rect,
            int size);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(
            EnumWindowsProc callback,
            IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr OpenInputDesktop(
            uint flags,
            bool inherit,
            uint desiredAccess);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool CloseDesktop(IntPtr desktop);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(
            uint desiredAccess,
            bool inheritHandle,
            int processId);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool OpenProcessToken(
            IntPtr processHandle,
            uint desiredAccess,
            out IntPtr tokenHandle);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool GetTokenInformation(
            IntPtr tokenHandle,
            int tokenInformationClass,
            IntPtr tokenInformation,
            int tokenInformationLength,
            out int returnLength);

        [DllImport("advapi32.dll")]
        private static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);

        [DllImport("advapi32.dll")]
        private static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);
    }
}
