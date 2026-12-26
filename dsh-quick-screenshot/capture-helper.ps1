$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class DshQuickScreenshotNative {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetProcessDPIAware();
}
'@

# Physical pixels keep mixed-DPI desktops aligned with the captured image.
[void][DshQuickScreenshotNative]::SetProcessDPIAware()
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

function Get-CaptureBounds([string]$Scope) {
    if ($Scope -eq 'all') {
        $virtual = [System.Windows.Forms.SystemInformation]::VirtualScreen
        if ($virtual.Width -gt 0 -and $virtual.Height -gt 0) { return $virtual }
        return [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    }

    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $handle = [DshQuickScreenshotNative]::GetForegroundWindow()
    if ($handle -ne [IntPtr]::Zero) {
        $rect = New-Object DshQuickScreenshotNative+RECT
        if ([DshQuickScreenshotNative]::GetWindowRect($handle, [ref]$rect)) {
            $width = $rect.Right - $rect.Left
            $height = $rect.Bottom - $rect.Top
            if ($width -gt 0 -and $height -gt 0) {
                $windowBounds = New-Object System.Drawing.Rectangle($rect.Left, $rect.Top, $width, $height)
                $bounds = [System.Windows.Forms.Screen]::FromRectangle($windowBounds).Bounds
            }
        }
    }
    return $bounds
}

# One long-lived worker avoids a PowerShell/Add-Type startup on every capture.
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ($line -eq 'EXIT') { break }
    if ($line.Trim().Length -eq 0) { continue }

    $parts = $line -split "`t", 3
    $token = if ($parts.Length -ge 3) { $parts[2] } else { '' }
    try {
        if ($parts.Length -lt 3 -or $parts[0] -ne 'CAPTURE') { throw 'bad capture request' }
        $scope = $parts[1]
        $output = Join-Path ([System.IO.Path]::GetTempPath()) "dsh-quick-screenshot-$token.png"
        $bounds = Get-CaptureBounds $scope
        $bitmap = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($bounds.X, $bounds.Y, 0, 0, $bounds.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
            $bitmap.Save($output, [System.Drawing.Imaging.ImageFormat]::Png)
        }
        finally {
            $graphics.Dispose()
            $bitmap.Dispose()
        }
        $length = (Get-Item -LiteralPath $output).Length
        [Console]::Out.WriteLine("OK`t$token`t$length`t$output")
    }
    catch {
        $message = ($_.Exception.Message -replace "`r|`n", ' ')
        [Console]::Out.WriteLine("ERR`t$token`t$message")
    }
    [Console]::Out.Flush()
}
