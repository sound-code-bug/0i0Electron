using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class TestWindow
{
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(
        IntPtr hWnd,
        out uint processId);

    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(
        uint idAttach,
        uint idAttachTo,
        bool attach);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    private static void ForceForeground(Form form)
    {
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

        SetForegroundWindow(form.Handle);

        if (foregroundThread != 0 && foregroundThread != currentThread)
        {
            AttachThreadInput(currentThread, foregroundThread, false);
        }

        form.BringToFront();
        form.Activate();
    }

    [STAThread]
    private static void Main(string[] args)
    {
        string outputPath = args.Length > 0
            ? args[0]
            : Path.Combine(Path.GetTempPath(), "0i0-act-test.txt");

        Application.EnableVisualStyles();

        var form = new Form();
        form.Text = "0i0 Input Test";
        form.StartPosition = FormStartPosition.CenterScreen;
        form.TopMost = true;
        form.Width = 540;
        form.Height = 260;

        var input = new TextBox();
        input.Name = "inputBox";
        input.AccessibleName = "0i0 Test Input";
        input.Left = 20;
        input.Top = 20;
        input.Width = 480;

        var save = new Button();
        save.Name = "saveButton";
        save.Text = "Save";
        save.Left = 20;
        save.Top = 70;
        save.Width = 100;
        save.Click += delegate
        {
            File.WriteAllText(outputPath, input.Text);
            form.Close();
        };

        form.Controls.Add(input);
        form.Controls.Add(save);
        form.Shown += delegate
        {
            ForceForeground(form);
            input.Focus();

            int attempts = 0;
            var timer = new Timer();
            timer.Interval = 300;
            timer.Tick += delegate
            {
                attempts += 1;
                ForceForeground(form);
                if (attempts >= 10)
                {
                    timer.Stop();
                    timer.Dispose();
                }
            };
            timer.Start();
        };

        Application.Run(form);
    }
}
