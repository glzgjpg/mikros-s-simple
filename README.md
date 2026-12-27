# 快捷截屏到对话（DSH Desktop）

把截图快速放进 DeepSeek Harness 当前对话输入框的插件，适用于 Windows 桌面版。

安装包下载与版本更新见 [Releases](https://github.com/glzgjpg/mikros-s-simple/releases)。

## 四种触发方式

| 方式 | 什么时候可用 | 截取范围 |
| --- | --- | --- |
| 输入框「截屏」按钮 | DSH 窗口处于活动状态 | DSH 所在显示器（包含 DSH 窗口本身） |
| `Ctrl+Shift+S` | DSH 窗口处于活动状态 | 同上 |
| `Ctrl+Alt+Shift+Q` | 任意应用中，只要 DSH 仍在运行（包括最小化到通知区域） | 整个虚拟桌面 |
| 右键通知区域的 DeepSeek Harness 图标 →「截屏并添加到对话」 | 任意应用中，只要 DSH 仍在运行 | 整个虚拟桌面 |

全局快捷键和托盘入口会先截屏，再把 DSH 切回前台显示选区。

## 使用步骤

1. 用上面的任一方式触发截图。
2. 在弹出的选区面板中拖动鼠标框选区域；如果不需要框选，直接点「添加整张截图」或按 `Enter`，即可添加整张图片。
3. 图片会进入当前对话的「待发送附件」栏。你可以继续输入文字，确认后再发送；插件**不会自动发送**。
4. 不需要时，可在附件栏中移除该图片。按 `Esc` 可取消选区面板。

自定义框选需要鼠标、触控笔或触摸操作；键盘可以直接完成整张截图的添加和发送流程。

## 安装

### 1. 安装插件

从 [Releases](https://github.com/glzgjpg/mikros-s-simple/releases) 下载最新的 `dsh-quick-screenshot-*.tgz` 并解压，或者使用仓库里的 `dsh-quick-screenshot/` 目录。

在 DSH Desktop 的「插件」页面添加本地插件，选择解压出的 `package` 目录或仓库中的 `dsh-quick-screenshot/` 目录。

### 2. 启用托盘菜单和全局快捷键

输入框按钮和 `Ctrl+Shift+S` 在装好插件后即可使用。要使用 Harness 托盘右键菜单和全局快捷键，还需要进入插件目录（仓库中是 `dsh-quick-screenshot\`，release 压缩包解压后是 `package\`）并运行：

```powershell
node .\desktop\apply-main-hook.mjs
```

然后退出并重新打开 DSH。运行此脚本需要本机有 Node.js。

> 如果 DSH 不在默认安装位置，可用 `--archive` 指定 `resources\app.asar` 的路径。

## 注意事项

- 仅支持 Windows 桌面版，适用 DSH 0.4.x（当前验证版本为 `0.4.0-alpha.2`）。
- 托盘菜单和全局快捷键依赖桌面主进程钩子；如果只安装插件、不运行上面的脚本，这两个入口不会出现。
- `Ctrl+Shift+S` 只在 DSH 窗口处于活动状态时有效。系统级全局快捷键固定为 `Ctrl+Alt+Shift+Q`，没有占用 Illustrator 等软件的保存类快捷键。
- 托盘菜单和全局快捷键依赖 DSH 主进程，完全退出 DSH 后不可用。
- 截图进程按需启动：首次截屏用系统自带的 .NET Framework 编译器在本机缓存一个 C# 截图助手（约 0.6 秒），连续截屏约 45–60 ms。助手占用约 16 MB 私有内存（工作集 18–26 MB）；连续 60 秒不截屏会自动退出，空闲时不占内存，之后首次截屏约 0.14 秒。
- 如果系统找不到或禁止运行 `csc.exe`，会自动回退到 PowerShell 截图助手；仍可正常使用，但内存占用较高。
- 桌面脚本会修改已安装 DSH 的 `resources\app.asar` 主进程文件。**DSH 更新后需要重新运行脚本**；`--revert` 可以移除托盘菜单和全局快捷键相关的钩子。如果 DSH 启动异常，在插件目录运行：

  ```powershell
  node .\desktop\apply-main-hook.mjs --revert
  ```

- 如果想更换全局快捷键，修改 `dsh-quick-screenshot/desktop/tray.cjs` 中的 `globalHotkey`，再重新运行安装脚本并重启 DSH。

## 卸载

在 DSH 的插件管理中停用或移除「快捷截屏到对话」，并在插件目录运行上文的 `--revert` 命令，然后重启 DSH。

## 更多

更详细的实现、性能说明和维护说明见 [dsh-quick-screenshot/README.md](dsh-quick-screenshot/README.md)。
