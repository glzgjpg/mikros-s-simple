# Quick screenshot for DSH

Adds four ways to start a capture:

- The **Screenshot** button in the message composer.
- **Ctrl+Shift+S** while the DSH desktop window is active. The binding is editable
  in DSH's shortcut settings.
- **Ctrl+Alt+Shift+Q** system-wide while DSH is running, even when another app is
  active.
- Right-click the **DeepSeek Harness** icon in the taskbar notification area and
  choose **截屏并添加到对话** (Chinese UI) or **Take screenshot and add to chat**.

The button and shortcut capture the display holding the DSH window, so DSH's
own window appears in that preview and can be cropped out. The global hotkey
and tray entry are for when another app is active: both capture the whole
virtual desktop first, then bring DSH forward with the picker. The global
hotkey exists only while DSH is running, including when it is minimized to the
notification area.

A selection dialog opens after the capture. Drag over the preview to choose a
region, or add the whole capture without dragging. The resulting PNG is added
to the current conversation's attachment tray as an unsent draft, keeping any
text already in the composer. Escape cancels; Enter adds the selection (or the
whole image). Nothing is sent automatically.

## Speed and memory

The Host no longer keeps PowerShell alive. On first use it compiles a small
C#/GDI+ helper with the .NET Framework compiler bundled with Windows, then
reuses that process for repeated captures. On this machine:

- First capture, including compilation: about 0.63 s.
- Subsequent captures: about 45–60 ms.
- Helper working set: 18–26 MB (private memory about 16 MB).
- After 60 seconds without a capture, the helper exits. The plugin then owns
  no capture process; the next capture starts it again in about 0.14 s.

If the compiler is missing or blocked, the Host falls back to the earlier
PowerShell worker, which still works but uses more memory. The tray path also
waits about 70 ms for the native menu to close before it captures; the global
hotkey starts its capture immediately.

## Desktop tray integration

DSH 0.4.0-alpha.2 builds the Harness tray menu inline in its Desktop main bundle
and exposes no tray-menu extension point. The `desktop/tray.cjs` companion adds
one item to that same menu without creating a second tray icon. It calls the
installed Client plugin through a small page bridge, waits for the screenshot
to be taken, then raises DSH so the picker is visible. The same companion
registers **Ctrl+Alt+Shift+Q** with Electron's global shortcut API. This chord
is separate from common Save/Save As combinations so it does not take those
keys away from other apps.

[`desktop/apply-main-hook.mjs`](desktop/apply-main-hook.mjs) installs the required
top-level hook into the installed `resources/app.asar` and copies `tray.cjs`
next to it in `resources/app.asar.unpacked/`. The script keeps the archive size,
offsets, and all other files intact and updates the changed file's ASAR
integrity record. It is idempotent; pass `--revert` to remove the hook.

The installer can run while DSH is open; its change takes effect at the next
DSH launch. The hook is already applied on this machine. **Restart DSH once** to
load the tray menu item and global hotkey. If a DSH update replaces `app.asar`, or
`desktop/tray.cjs` is updated, run the script again from the plugin directory:

```powershell
node desktop/apply-main-hook.mjs
```

After running `--revert` and restarting DSH, the tray menu returns to its
original two items. Removing only the plugin leaves the tray item in place; run
`--revert` too. If DSH fails to start after applying the hook, run the same
script with `--revert` from a terminal, or reinstall DSH; the script changes
only one top-level statement (kept the same byte length as the comment it
replaces) in `lib/main.js`.

## Requirements and limits

- Windows Desktop only. The Host captures through GDI+ and, on first use,
  compiles `capture-helper.cs` with the .NET Framework 4.x `csc.exe` bundled
  with Windows. If that compiler is unavailable, it falls back to Windows
  PowerShell. No extra package or screen-sharing permission is needed.
- The shortcut only runs while the DSH desktop window is active. It is not an
  operating-system-wide global hotkey. Use **Ctrl+Alt+Shift+Q** or the tray
  entry for that; both require DSH to be running in the background.
- For the button and shortcut, the picker uses the display where the foreground
  window is located; other windows on that display may be visible. The tray
  entry captures every display on the virtual desktop.
- The tray entry brings DSH to the foreground after the capture so the picker is
  visible.
- A global shortcut can only be claimed by one owner. If another program
  already owns Ctrl+Alt+Shift+Q, DSH logs a warning and keeps the tray entry and
  in-app shortcut working. To choose another chord, change `globalHotkey` in
  `desktop/tray.cjs`, rerun the installer, and restart DSH.
- Choosing a custom region needs a mouse, pen, or touch pointer. The button,
  whole-image add, cancel flow, and message composer remain keyboard accessible.
- The plugin does not save screenshots to its own files. Adding one creates a
  normal DSH image draft, which follows DSH's native upload, staging, and
  retention rules; removing it from the attachment tray only ends that draft.
  During capture the helper briefly writes a PNG under `%TEMP%` and deletes it
  immediately after reading it into memory.

## Disable

Turn off **Quick screenshot** in DSH's plugin manager, or remove the bundle. The
independently installed tray entry can be removed separately with
`node desktop/apply-main-hook.mjs --revert`.
