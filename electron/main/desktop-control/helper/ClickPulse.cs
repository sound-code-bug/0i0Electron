using System;
using System.Runtime.InteropServices;
using System.Threading;

namespace DesktopHelper
{
    /**
     * 用户自己点击屏幕时，也要在 overlay 上绽放烟花。
     *
     * overlay 是 click-through 透明层，拿不到系统级鼠标点击；这里用一个后台
     * 线程轮询 GetAsyncKeyState 的按下沿，识别真实点击后以无 id 的 JSON-RPC
     * 通知推给 Electron，由 service 调 overlay.pulseClick 画烟花。
     *
     * 模型自己通过 SendInput 发出的点击也会被轮询看到，为避免和
     * pulseForAction 画的烟花重复，DoClick 会设置一段抑制窗口，窗口内的
     * 点击沿直接丢弃。
     */
    internal static partial class Program
    {
        private const int VK_LBUTTON = 0x01;
        private const int VK_RBUTTON = 0x02;

        // 模型 SendInput 点击的抑制截止时间（UTC ms）。点击沿落在此时间前一律丢弃。
        private static long _suppressClickUntilUtcMs = 0;

        // stdout 由主线程写 RPC 响应、轮询线程写事件通知，必须串行化。
        private static readonly object _stdoutLock = new object();

        private static Thread _clickPulseThread;
        private static volatile bool _stopClickPulse = false;

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out PulsePoint point);

        [StructLayout(LayoutKind.Sequential)]
        private struct PulsePoint
        {
            public int X;
            public int Y;
        }

        /** 由 DoClick 调用：抑制接下来一段时间内的轮询点击上报。 */
        private static void SuppressClickEvents(int windowMs = 900)
        {
            Interlocked.Exchange(
                ref _suppressClickUntilUtcMs,
                DateTime.UtcNow.Ticks / TimeSpan.TicksPerMillisecond + windowMs);
        }

        private static void StartClickPulse()
        {
            if (_clickPulseThread != null) return;
            _stopClickPulse = false;
            _clickPulseThread = new Thread(ClickPulseLoop);
            _clickPulseThread.IsBackground = true;
            _clickPulseThread.Name = "click-pulse";
            _clickPulseThread.Start();
            Log("click pulse started");
        }

        private static void StopClickPulse()
        {
            _stopClickPulse = true;
            _clickPulseThread = null;
        }

        private static void ClickPulseLoop()
        {
            bool leftWasDown = KeyDown(VK_LBUTTON);
            bool rightWasDown = KeyDown(VK_RBUTTON);

            while (!_stopClickPulse)
            {
                try
                {
                    bool left = KeyDown(VK_LBUTTON);
                    bool right = KeyDown(VK_RBUTTON);

                    // 只在“没按下 -> 按下”的沿上报一次。
                    if (left && !leftWasDown)
                    {
                        EmitClickEvent("left");
                    }
                    if (right && !rightWasDown)
                    {
                        EmitClickEvent("right");
                    }

                    leftWasDown = left;
                    rightWasDown = right;
                }
                catch (Exception ex)
                {
                    Log("click pulse loop error: " + ex.Message);
                }
                Thread.Sleep(12);
            }
        }

        private static bool KeyDown(int vKey)
        {
            // 最高位为 1 表示当前按下。
            return (GetAsyncKeyState(vKey) & 0x8000) != 0;
        }

        private static void EmitClickEvent(string button)
        {
            long nowMs = DateTime.UtcNow.Ticks / TimeSpan.TicksPerMillisecond;
            long suppressUntil = Interlocked.Read(ref _suppressClickUntilUtcMs);
            if (nowMs < suppressUntil)
            {
                return; // 模型自己的点击，烟花已由 pulseForAction 画过。
            }

            PulsePoint point;
            if (!GetCursorPos(out point))
            {
                return;
            }

            string payload = "{\"jsonrpc\":\"2.0\",\"method\":\"click.event\","
                + "\"params\":{\"x\":" + point.X
                + ",\"y\":" + point.Y
                + ",\"button\":\"" + button + "\"}}";
            lock (_stdoutLock)
            {
                if (_stdout == null) return;
                try
                {
                    _stdout.WriteLine(payload);
                    _stdout.Flush();
                }
                catch
                {
                    // Parent gone; ignore.
                }
            }
        }
    }
}
