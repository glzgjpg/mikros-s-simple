using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

// Long-lived capture worker compiled by csc.exe. It keeps GDI+ initialized
// between screenshots while avoiding the memory cost of a PowerShell runtime.
internal static class DshQuickScreenshotCapture
{
    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetProcessDPIAware();

    private static Rectangle GetCaptureBounds(string scope)
    {
        if (scope == "all")
        {
            Rectangle virtualBounds = SystemInformation.VirtualScreen;
            if (virtualBounds.Width > 0 && virtualBounds.Height > 0) return virtualBounds;
            return Screen.PrimaryScreen.Bounds;
        }

        Rectangle bounds = Screen.PrimaryScreen.Bounds;
        IntPtr handle = GetForegroundWindow();
        if (handle != IntPtr.Zero)
        {
            RECT rect;
            if (GetWindowRect(handle, out rect))
            {
                int width = rect.Right - rect.Left;
                int height = rect.Bottom - rect.Top;
                if (width > 0 && height > 0)
                {
                    bounds = Screen.FromRectangle(new Rectangle(rect.Left, rect.Top, width, height)).Bounds;
                }
            }
        }
        return bounds;
    }

    private static string Capture(string scope, string token)
    {
        string output = Path.Combine(Path.GetTempPath(), "dsh-quick-screenshot-" + token + ".png");
        try
        {
            Rectangle bounds = GetCaptureBounds(scope);

            // Screenshots have no transparency. 24bpp uses a quarter less image
            // memory than a 32bpp ARGB bitmap, which matters on large displays.
            using (Bitmap bitmap = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format24bppRgb))
            using (Graphics graphics = Graphics.FromImage(bitmap))
            {
                graphics.CopyFromScreen(bounds.X, bounds.Y, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);
                bitmap.Save(output, ImageFormat.Png);
            }

            long length = new FileInfo(output).Length;
            return "OK\t" + token + "\t" + length.ToString() + "\t" + output;
        }
        catch
        {
            try { File.Delete(output); } catch { }
            throw;
        }
    }

    private static string CleanMessage(string message)
    {
        return (string.IsNullOrEmpty(message) ? "screen capture failed" : message)
            .Replace('\r', ' ')
            .Replace('\n', ' ');
    }

    private static int Main()
    {
        try { SetProcessDPIAware(); } catch { }

        StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        output.AutoFlush = true;
        StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        output.WriteLine("READY");

        while (true)
        {
            string line = input.ReadLine();
            if (line == null || line == "EXIT") break;
            if (line.Trim().Length == 0) continue;

            string[] parts = line.Split(new char[] { '\t' }, 3);
            string token = parts.Length >= 3 ? parts[2] : "";
            try
            {
                if (parts.Length < 3 || parts[0] != "CAPTURE") throw new Exception("bad capture request");
                output.WriteLine(Capture(parts[1], token));
            }
            catch (Exception error)
            {
                output.WriteLine("ERR\t" + token + "\t" + CleanMessage(error.Message));
            }

            // Release the screenshot's managed buffers between requests.
            GC.Collect();
        }
        return 0;
    }
}
