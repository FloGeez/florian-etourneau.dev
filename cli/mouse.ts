/* Lets the terminal hear the mouse on Windows. Node puts the console in raw mode without ENABLE_VIRTUAL_TERMINAL_INPUT,
 * and in that mode the console drops the mouse; with it, Windows Terminal sends the mouse as the escape sequences tui
 * reads. So, once the app has the keys, a short-lived PowerShell adds that flag to the console's input mode. */
import { spawn } from "node:child_process"

const SCRIPT = `Add-Type -Name C -Namespace Fe -MemberDefinition '[DllImport("kernel32.dll")] public static extern System.IntPtr GetStdHandle(int h); [DllImport("kernel32.dll")] public static extern bool GetConsoleMode(System.IntPtr h, out uint m); [DllImport("kernel32.dll")] public static extern bool SetConsoleMode(System.IntPtr h, uint m);'; $h = [Fe.C]::GetStdHandle(-10); $m = 0; if ([Fe.C]::GetConsoleMode($h, [ref]$m)) { [void][Fe.C]::SetConsoleMode($h, $m -bor 0x200) }`

/** Call it after runApp: the console is in raw mode by then. Elsewhere than on Windows, there is nothing to do. */
export function hearMouse() {
  if (process.platform !== "win32") return
  spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SCRIPT], { stdio: ["inherit", "ignore", "ignore"], windowsHide: true })
}
