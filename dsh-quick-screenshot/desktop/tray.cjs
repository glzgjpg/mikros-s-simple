'use strict'

/**
 * Desktop main-process companion for the quick-screenshot bundle.
 *
 * The stock tray menu is hard-coded to Open and Quit. This module adds one
 * entry to that exact menu without owning a second tray icon, and registers a
 * system-wide capture hotkey. The actual screenshot and attachment still come
 * from the installed Client plugin.
 */

const { app, BrowserWindow, globalShortcut, Menu } = require('electron')

const bridgeName = '__dshQuickScreenshot'
const logPrefix = '[quick-screenshot]'
const globalHotkey = 'CommandOrControl+Alt+Shift+Q'
let running = false

function appWindow() {
  return BrowserWindow.getAllWindows().find((window) => {
    if (window.isDestroyed()) return false
    return window.webContents.getURL().startsWith('dsh-app://app/')
  })
}

async function runQuickScreenshot() {
  if (running) return
  running = true
  let timer
  try {
    // Let the native menu and tray flyout close before taking the screenshot.
    await new Promise(resolve => setTimeout(resolve, 70))
    const target = appWindow()
    if (target === undefined) return
    const bridgeCall = `(async () => {
      const api = globalThis.${bridgeName};
      if (api === undefined || api === null || typeof api.captureFromTray !== "function") return false;
      try { await api.captureFromTray(); } catch (error) { console.error("${logPrefix} tray capture failed", error); }
      return true;
    })()`
    const timeout = new Promise((resolve) => {
      // The Host gives up and restarts its worker at 8 s. Keep this fallback
      // longer so a failed capture never raises DSH while the screen is still
      // being read for a screenshot.
      timer = setTimeout(() => resolve('timeout'), 10_000)
    })
    try {
      await Promise.race([target.webContents.executeJavaScript(bridgeCall, true), timeout])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      if (!target.isDestroyed()) {
        if (target.isMinimized()) target.restore()
        target.show()
        target.focus()
      }
    }
  } catch (error) {
    console.warn(`${logPrefix} tray capture failed`, error)
  } finally {
    running = false
  }
}

function install() {
  if (globalThis.__dshQuickScreenshotTrayInstalled === true) return
  const original = Menu.buildFromTemplate
  if (typeof original !== 'function') {
    console.warn(`${logPrefix} tray menu builder unavailable`)
    return
  }

  const patched = function buildQuickScreenshotMenu(template) {
    if (Array.isArray(template)
      && template.length === 3
      && template[0] !== null && typeof template[0] === 'object'
      && template[2] !== null && typeof template[2] === 'object'
      && template[1] !== null && typeof template[1] === 'object'
      && template[1].type === 'separator'
      && typeof template[0].label === 'string'
      && typeof template[2].label === 'string'
      && template[0].label.includes('DeepSeek Harness')
      && template[2].label.includes('DeepSeek Harness')) {
      const label = template[0].label.startsWith('打开')
        ? '截屏并添加到对话'
        : 'Take screenshot and add to chat'
      template = [
        template[0],
        { label, click: () => { void runQuickScreenshot() } },
        ...template.slice(1),
      ]
    }
    return original.call(this, template)
  }

  try {
    Menu.buildFromTemplate = patched
  } catch (error) {
    console.warn(`${logPrefix} tray menu hook assignment failed`, error)
  }
  if (Menu.buildFromTemplate !== patched) {
    try {
      Object.defineProperty(Menu, 'buildFromTemplate', {
        configurable: true,
        enumerable: false,
        writable: true,
        value: patched,
      })
    } catch (error) {
      console.warn(`${logPrefix} tray menu hook definition failed`, error)
    }
  }
  if (Menu.buildFromTemplate !== patched) {
    console.warn(`${logPrefix} tray menu item was not installed`)
    return
  }
  globalThis.__dshQuickScreenshotTrayInstalled = true
}

function installGlobalHotkey() {
  if (globalThis.__dshQuickScreenshotHotkeyInstalled === true) return
  globalThis.__dshQuickScreenshotHotkeyInstalled = true
  app.whenReady().then(() => {
    const registered = globalShortcut.register(globalHotkey, () => { void runQuickScreenshot() })
    if (!registered) {
      console.warn(`${logPrefix} global hotkey could not be registered: ${globalHotkey}`)
    }
  }).catch((error) => {
    console.warn(`${logPrefix} global hotkey setup failed`, error)
  })
  app.on('will-quit', () => { globalShortcut.unregister(globalHotkey) })
}

installGlobalHotkey()
install()
