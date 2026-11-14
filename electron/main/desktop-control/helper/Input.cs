using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace DesktopHelper
{
    internal static partial class Program
    {
        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;

        private const uint MOUSEEVENTF_MOVE = 0x0001;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        private const uint MOUSEEVENTF_WHEEL = 0x0800;
        private const uint MOUSEEVENTF_HWHEEL = 0x1000;
        private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
        private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;

        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;

        private const ushort VK_RETURN = 0x0D;
        private const ushort VK_TAB = 0x09;

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct INPUTUNION
        {
            [FieldOffset(0)]
            public MOUSEINPUT mi;

            [FieldOffset(0)]
            public KEYBDINPUT ki;

            [FieldOffset(0)]
            public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public INPUTUNION u;
        }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(
            uint numberOfInputs,
            INPUT[] inputs,
            int inputSize);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT point);

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        private static void MoveMouseAbsolute(int x, int y)
        {
            Rectangle virtualScreen = SystemInformation.VirtualScreen;
            int width = Math.Max(1, virtualScreen.Width - 1);
            int height = Math.Max(1, virtualScreen.Height - 1);

            int normalizedX = (int)Math.Round(
                (x - virtualScreen.Left) * 65535.0 / width);
            int normalizedY = (int)Math.Round(
                (y - virtualScreen.Top) * 65535.0 / height);

            normalizedX = Math.Max(0, Math.Min(65535, normalizedX));
            normalizedY = Math.Max(0, Math.Min(65535, normalizedY));

            SendInputs(new[]
            {
                MouseInput(
                    MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                    normalizedX,
                    normalizedY,
                    0)
            });
        }

        private static void MoveMouseSmooth(
            int x,
            int y,
            int steps = 8,
            int delayMs = 8)
        {
            POINT start;
            if (!GetCursorPos(out start))
            {
                MoveMouseAbsolute(x, y);
                return;
            }

            if (start.X == x && start.Y == y)
            {
                return;
            }

            for (int index = 1; index <= steps; index += 1)
            {
                int nextX = start.X + (x - start.X) * index / steps;
                int nextY = start.Y + (y - start.Y) * index / steps;
                MoveMouseAbsolute(nextX, nextY);
                Thread.Sleep(delayMs);
            }
        }

        private static void ClickAt(
            int x,
            int y,
            string button,
            int count)
        {
            // Element clicks must visibly travel across the desktop. This is
            // intentionally slower than the old instant UIA InvokePattern path.
            MoveMouseSmooth(x, y, 16, 12);
            Thread.Sleep(25);

            uint downFlag;
            uint upFlag;
            GetMouseButtonFlags(button, out downFlag, out upFlag);

            for (int index = 0; index < count; index += 1)
            {
                SendInputs(new[] { MouseInput(downFlag, 0, 0, 0) });
                Thread.Sleep(15);
                SendInputs(new[] { MouseInput(upFlag, 0, 0, 0) });
                if (index < count - 1)
                {
                    Thread.Sleep(60);
                }
            }
        }

        private static void GetMouseButtonFlags(
            string button,
            out uint downFlag,
            out uint upFlag)
        {
            string normalized = (button ?? "left").Trim().ToLowerInvariant();
            switch (normalized)
            {
                case "right":
                    downFlag = MOUSEEVENTF_RIGHTDOWN;
                    upFlag = MOUSEEVENTF_RIGHTUP;
                    return;
                case "middle":
                    downFlag = MOUSEEVENTF_MIDDLEDOWN;
                    upFlag = MOUSEEVENTF_MIDDLEUP;
                    return;
                default:
                    downFlag = MOUSEEVENTF_LEFTDOWN;
                    upFlag = MOUSEEVENTF_LEFTUP;
                    return;
            }
        }

        private static void ScrollAt(
            int x,
            int y,
            string direction,
            int amount)
        {
            if (x >= 0 && y >= 0)
            {
                MoveMouseSmooth(x, y, 6, 8);
                Thread.Sleep(10);
            }

            string normalized = (direction ?? "down").Trim().ToLowerInvariant();
            if (normalized == "up")
            {
                SendMouseWheel(MOUSEEVENTF_WHEEL, 120 * amount);
            }
            else if (normalized == "down")
            {
                SendMouseWheel(MOUSEEVENTF_WHEEL, -120 * amount);
            }
            else if (normalized == "left")
            {
                SendMouseWheel(MOUSEEVENTF_HWHEEL, -120 * amount);
            }
            else if (normalized == "right")
            {
                SendMouseWheel(MOUSEEVENTF_HWHEEL, 120 * amount);
            }
        }

        private static void SendMouseWheel(uint flag, int delta)
        {
            SendInputs(new[]
            {
                MouseInput(flag, 0, 0, unchecked((uint)delta))
            });
        }

        private static void DragMouse(
            int startX,
            int startY,
            int endX,
            int endY)
        {
            MoveMouseSmooth(startX, startY, 6, 8);
            Thread.Sleep(30);
            SendInputs(new[] { MouseInput(MOUSEEVENTF_LEFTDOWN, 0, 0, 0) });
            Thread.Sleep(50);

            const int steps = 12;
            for (int index = 1; index <= steps; index += 1)
            {
                int x = startX + (endX - startX) * index / steps;
                int y = startY + (endY - startY) * index / steps;
                MoveMouseAbsolute(x, y);
                Thread.Sleep(15);
            }

            SendInputs(new[] { MouseInput(MOUSEEVENTF_LEFTUP, 0, 0, 0) });
        }

        private static void TypeText(string text)
        {
            if (NeedsClipboard(text))
            {
                try
                {
                    PasteText(text);
                    return;
                }
                catch (Exception ex)
                {
                    // Windows clipboard can remain locked by another process.
                    // Unicode SendInput is a reliable fallback for standard
                    // edit controls such as Notepad and browser text fields.
                    Log("clipboard paste failed, falling back to Unicode SendInput: " + ex.Message);
                }
            }

            TypeUnicodeDirect(text);
        }

        private static void TypeUnicodeDirect(string text)
        {
            foreach (char character in text)
            {
                if (character == '\r')
                {
                    continue;
                }

                if (character == '\n')
                {
                    PressVirtualKey(VK_RETURN);
                    continue;
                }

                if (character == '\t')
                {
                    PressVirtualKey(VK_TAB);
                    continue;
                }

                ushort scan = character;
                SendInputs(new[]
                {
                    KeyboardInput(0, scan, KEYEVENTF_UNICODE),
                    KeyboardInput(0, scan, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)
                });
                Thread.Sleep(2);
            }
        }

        private static bool NeedsClipboard(string text)
        {
            foreach (char character in text)
            {
                if (character > 0x7F)
                {
                    return true;
                }
            }

            return false;
        }

        /// <summary>
        /// Qt/WeChat and some IME-backed controls do not accept Unicode
        /// SendInput reliably. Put the text on the clipboard and paste it
        /// instead, restoring the previous text clipboard when possible.
        /// </summary>
        private static void PasteText(string text)
        {
            string previous = null;
            bool hadText = false;

            try
            {
                if (Clipboard.ContainsText())
                {
                    previous = Clipboard.GetText();
                    hadText = previous != null;
                }
            }
            catch
            {
                // Clipboard may be locked by another process.
            }

            SetClipboardText(text);
            Thread.Sleep(80);
            SendKeys(new[] { "ctrl", "v" });
            Thread.Sleep(400);

            if (hadText && previous != null && previous != text)
            {
                try
                {
                    SetClipboardText(previous);
                }
                catch
                {
                    // Restoring the clipboard is best effort.
                }
            }
        }

        private static void SetClipboardText(string text)
        {
            Exception last = null;
            try
            {
                // SetDataObject has built-in OpenClipboard retries and is more
                // reliable than SetText when WeChat/other apps briefly hold it.
                Clipboard.SetDataObject(text, true, 20, 100);
                return;
            }
            catch (Exception ex)
            {
                last = ex;
            }

            for (int attempt = 0; attempt < 10; attempt += 1)
            {
                try
                {
                    Clipboard.SetText(text);
                    return;
                }
                catch (Exception ex)
                {
                    last = ex;
                    Thread.Sleep(100);
                }
            }

            throw new InvalidOperationException(
                "Could not write to the clipboard: "
                + (last == null ? "unknown" : last.Message));
        }

        private static void PressVirtualKey(ushort virtualKey)
        {
            SendInputs(new[]
            {
                KeyboardInput(virtualKey, 0, 0),
                KeyboardInput(virtualKey, 0, KEYEVENTF_KEYUP)
            });
            Thread.Sleep(5);
        }

        private static void SendKeys(string[] keys)
        {
            if (keys == null || keys.Length == 0)
            {
                throw new RpcException(-32602, "keys is required");
            }

            var parts = new List<string>();
            foreach (string raw in keys)
            {
                if (string.IsNullOrEmpty(raw))
                {
                    continue;
                }

                string[] split = raw.Split(
                    new[] { '+' },
                    StringSplitOptions.RemoveEmptyEntries);
                foreach (string part in split)
                {
                    string trimmed = part.Trim();
                    if (trimmed.Length > 0)
                    {
                        parts.Add(trimmed);
                    }
                }
            }

            if (parts.Count == 0)
            {
                throw new RpcException(-32602, "keys is required");
            }

            var modifiers = new List<ushort>();
            var normalKeys = new List<ushort>();

            foreach (string part in parts)
            {
                string name = part.ToLowerInvariant().Replace(" ", "");
                ushort modifier;
                if (TryGetModifier(name, out modifier))
                {
                    modifiers.Add(modifier);
                }
                else
                {
                    normalKeys.Add(VirtualKeyFromName(name));
                }
            }

            if (normalKeys.Count == 0)
            {
                throw new RpcException(-32602, "keys must include a non-modifier key");
            }

            foreach (ushort modifier in modifiers)
            {
                SendInputs(new[] { KeyboardInput(modifier, 0, 0) });
                Thread.Sleep(5);
            }

            foreach (ushort key in normalKeys)
            {
                SendInputs(new[]
                {
                    KeyboardInput(key, 0, 0),
                    KeyboardInput(key, 0, KEYEVENTF_KEYUP)
                });
                Thread.Sleep(10);
            }

            for (int index = modifiers.Count - 1; index >= 0; index -= 1)
            {
                SendInputs(new[]
                {
                    KeyboardInput(modifiers[index], 0, KEYEVENTF_KEYUP)
                });
                Thread.Sleep(5);
            }
        }

        private static bool TryGetModifier(string name, out ushort virtualKey)
        {
            switch (name)
            {
                case "ctrl":
                case "control":
                    virtualKey = 0x11;
                    return true;
                case "shift":
                    virtualKey = 0x10;
                    return true;
                case "alt":
                case "menu":
                    virtualKey = 0x12;
                    return true;
                case "win":
                case "meta":
                case "cmd":
                case "command":
                    virtualKey = 0x5B;
                    return true;
                default:
                    virtualKey = 0;
                    return false;
            }
        }

        private static ushort VirtualKeyFromName(string name)
        {
            if (name.Length == 1)
            {
                char character = name[0];
                if (character >= 'a' && character <= 'z')
                {
                    return (ushort)char.ToUpperInvariant(character);
                }
                if (character >= '0' && character <= '9')
                {
                    return (ushort)character;
                }

                switch (character)
                {
                    case ',':
                        return 0xBC;
                    case '.':
                        return 0xBE;
                    case '/':
                        return 0xBF;
                    case ';':
                        return 0xBA;
                    case '\'':
                        return 0xDE;
                    case '[':
                        return 0xDB;
                    case ']':
                        return 0xDD;
                    case '\\':
                        return 0xDC;
                    case '-':
                        return 0xBD;
                    case '=':
                        return 0xBB;
                    case '`':
                        return 0xC0;
                }
            }

            switch (name)
            {
                case "enter":
                case "return":
                    return VK_RETURN;
                case "tab":
                    return VK_TAB;
                case "esc":
                case "escape":
                    return 0x1B;
                case "space":
                    return 0x20;
                case "backspace":
                case "back":
                    return 0x08;
                case "delete":
                case "del":
                    return 0x2E;
                case "insert":
                case "ins":
                    return 0x2D;
                case "home":
                    return 0x24;
                case "end":
                    return 0x23;
                case "pageup":
                case "pgup":
                    return 0x21;
                case "pagedown":
                case "pgdn":
                    return 0x22;
                case "up":
                case "arrowup":
                    return 0x26;
                case "down":
                case "arrowdown":
                    return 0x28;
                case "left":
                case "arrowleft":
                    return 0x25;
                case "right":
                case "arrowright":
                    return 0x27;
                case "capslock":
                    return 0x14;
                case "numlock":
                    return 0x90;
                case "scrolllock":
                    return 0x91;
                case "printscreen":
                    return 0x2C;
                case "pause":
                    return 0x13;
                case "apps":
                case "menu":
                    return 0x5D;
                case "lwin":
                    return 0x5B;
                case "rwin":
                    return 0x5C;
                case "plus":
                case "add":
                    return 0x6B;
                case "minus":
                case "subtract":
                    return 0x6D;
                case "multiply":
                case "asterisk":
                    return 0x6A;
                case "divide":
                    return 0x6F;
                case "decimal":
                    return 0x6E;
                case "equal":
                case "equals":
                    return 0xBB;
                case "numpad0":
                    return 0x60;
                case "numpad1":
                    return 0x61;
                case "numpad2":
                    return 0x62;
                case "numpad3":
                    return 0x63;
                case "numpad4":
                    return 0x64;
                case "numpad5":
                    return 0x65;
                case "numpad6":
                    return 0x66;
                case "numpad7":
                    return 0x67;
                case "numpad8":
                    return 0x68;
                case "numpad9":
                    return 0x69;
                case "numpadadd":
                    return 0x6B;
                case "numpadsubtract":
                    return 0x6D;
                case "numpadmultiply":
                    return 0x6A;
                case "numpaddivide":
                    return 0x6F;
                case "numpaddecimal":
                    return 0x6E;
            }

            if (name.Length >= 2 && name[0] == 'f')
            {
                int number;
                if (int.TryParse(name.Substring(1), out number)
                    && number >= 1
                    && number <= 24)
                {
                    return (ushort)(0x70 + number - 1);
                }
            }

            throw new RpcException(-32602, "Unsupported key: " + name);
        }

        private static INPUT MouseInput(uint flags, int dx, int dy, uint data)
        {
            var input = new INPUT();
            input.type = INPUT_MOUSE;
            input.u.mi.dx = dx;
            input.u.mi.dy = dy;
            input.u.mi.mouseData = data;
            input.u.mi.dwFlags = flags;
            input.u.mi.time = 0;
            input.u.mi.dwExtraInfo = IntPtr.Zero;
            return input;
        }

        private static INPUT KeyboardInput(
            ushort virtualKey,
            ushort scanCode,
            uint flags)
        {
            var input = new INPUT();
            input.type = INPUT_KEYBOARD;
            input.u.ki.wVk = virtualKey;
            input.u.ki.wScan = scanCode;
            input.u.ki.dwFlags = flags;
            input.u.ki.time = 0;
            input.u.ki.dwExtraInfo = IntPtr.Zero;
            return input;
        }

        private static void SendInputs(INPUT[] inputs)
        {
            if (inputs == null || inputs.Length == 0)
            {
                return;
            }

            uint sent = SendInput(
                (uint)inputs.Length,
                inputs,
                Marshal.SizeOf(typeof(INPUT)));

            if (sent != inputs.Length)
            {
                int error = Marshal.GetLastWin32Error();
                throw new InvalidOperationException(
                    "SendInput failed: sent " + sent + "/" + inputs.Length
                    + ", win32=" + error);
            }
        }
    }
}
