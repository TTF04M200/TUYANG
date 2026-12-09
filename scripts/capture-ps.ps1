param(
  [string]$OutPath = "test-artifacts\ps-ui.png"
)

$ErrorActionPreference = "Stop"

$photoshopProcesses = @(Get-Process -Name "Photoshop" -ErrorAction SilentlyContinue)
if ($photoshopProcesses.Count -eq 0) {
  @{ ok = $false; reason = "Photoshop.exe is not running" } | ConvertTo-Json -Compress
  exit 1
}

try {
  Add-Type -AssemblyName System.Drawing

  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class PsWin32 {
  [StructLayout(LayoutKind.Sequential)]
  private struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  public sealed class WindowInfo {
    public IntPtr Handle { get; private set; }
    public int Left { get; private set; }
    public int Top { get; private set; }
    public int Width { get; private set; }
    public int Height { get; private set; }

    internal WindowInfo(IntPtr handle, int left, int top, int width, int height) {
      Handle = handle;
      Left = left;
      Top = top;
      Width = width;
      Height = height;
    }
  }

  private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hwnd);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hwnd);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowTextLength(IntPtr hwnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int maxCount);

  [DllImport("user32.dll")]
  public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);

  public static WindowInfo GetMainWindow(IntPtr hwnd, int processId) {
    uint ownerProcessId;
    if (hwnd == IntPtr.Zero ||
        GetWindowThreadProcessId(hwnd, out ownerProcessId) == 0 ||
        ownerProcessId != (uint)processId ||
        !IsWindowVisible(hwnd) ||
        IsIconic(hwnd)) {
      return null;
    }

    return ReadWindowBounds(hwnd, 200);
  }

  public static WindowInfo FindLargestWindow(
      int[] processIds, out bool allVisibleWindowsMinimized) {
    var photoshopPids = new HashSet<uint>();
    foreach (int processId in processIds) {
      photoshopPids.Add((uint)processId);
    }

    bool sawMinimizedWindow = false;
    bool sawNonMinimizedWindow = false;
    WindowInfo largestWindow = null;
    long largestArea = 0;

    EnumWindows(delegate(IntPtr hwnd, IntPtr lParam) {
      uint ownerProcessId;
      if (GetWindowThreadProcessId(hwnd, out ownerProcessId) == 0 ||
          !photoshopPids.Contains(ownerProcessId) ||
          !IsWindowVisible(hwnd)) {
        return true;
      }

      if (IsIconic(hwnd)) {
        sawMinimizedWindow = true;
        return true;
      }

      sawNonMinimizedWindow = true;
      WindowInfo window = ReadWindowBounds(hwnd, 200);
      if (window != null) {
        long area = (long)window.Width * window.Height;
        if (area > largestArea) {
          largestWindow = window;
          largestArea = area;
        }
      }

      return true;
    }, IntPtr.Zero);

    allVisibleWindowsMinimized = sawMinimizedWindow && !sawNonMinimizedWindow;
    return largestWindow;
  }

  public static string ReadWindowTitle(IntPtr hwnd) {
    var title = new StringBuilder(GetWindowTextLength(hwnd) + 1);
    GetWindowText(hwnd, title, title.Capacity);
    return title.ToString();
  }

  private static WindowInfo ReadWindowBounds(IntPtr hwnd, int minimumSize) {
    RECT rect;
    if (!GetWindowRect(hwnd, out rect)) {
      return null;
    }

    int width = rect.Right - rect.Left;
    int height = rect.Bottom - rect.Top;
    if (width < minimumSize || height < minimumSize) {
      return null;
    }

    return new WindowInfo(hwnd, rect.Left, rect.Top, width, height);
  }
}
'@

  [int[]]$photoshopPids = @($photoshopProcesses | ForEach-Object { $_.Id })
  $window = $null

  foreach ($process in $photoshopProcesses) {
    $window = [PsWin32]::GetMainWindow($process.MainWindowHandle, $process.Id)
    if ($null -ne $window) {
      break
    }
  }

  if ($null -eq $window) {
    $allVisibleWindowsMinimized = $false
    $window = [PsWin32]::FindLargestWindow($photoshopPids, [ref]$allVisibleWindowsMinimized)

    if ($null -eq $window) {
      if ($allVisibleWindowsMinimized) {
        $reason = "All visible Photoshop.exe top-level windows are minimized"
      } else {
        $reason = "No visible, non-minimized Photoshop.exe window of at least 200x200 pixels was found"
      }

      @{ ok = $false; reason = $reason } | ConvertTo-Json -Compress
      exit 1
    }
  }

  $hwnd = $window.Handle
  $windowTitle = [PsWin32]::ReadWindowTitle($hwnd)
  $fullPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutPath)
  $directory = [System.IO.Path]::GetDirectoryName($fullPath)
  if ($directory) {
    [void][System.IO.Directory]::CreateDirectory($directory)
  }

  $bitmap = [System.Drawing.Bitmap]::new($window.Width, $window.Height)
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
      $hdc = $graphics.GetHdc()
      try {
        $printed = [PsWin32]::PrintWindow($hwnd, $hdc, 2)
      } finally {
        $graphics.ReleaseHdc($hdc)
      }

      if (-not $printed) {
        $size = [System.Drawing.Size]::new($window.Width, $window.Height)
        $graphics.CopyFromScreen(
          $window.Left,
          $window.Top,
          0,
          0,
          $size,
          [System.Drawing.CopyPixelOperation]::SourceCopy
        )
      }
    } finally {
      $graphics.Dispose()
    }

    $bitmap.Save($fullPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bitmap.Dispose()
  }

  [ordered]@{
    ok = $true
    path = $fullPath
    width = $window.Width
    height = $window.Height
    windowTitle = $windowTitle
  } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; reason = $_.Exception.Message } | ConvertTo-Json -Compress
  exit 1
}
