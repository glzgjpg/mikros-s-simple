window.__ModuleLoader__.load({
  id: 'dsh-quick-screenshot',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const {
      useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
    } = React

    const NS = 'quickScreenshot'
    const SHORTCUT_ID = 'quick-screenshot.capture'
    const CAPTURE_PATH = '/api/quick-screenshot/capture'
    const CAPTURE_HEADER = 'x-dsh-quick-screenshot'
    const MIN_SELECTION = 8

    const zh = {
      'button.label': '截屏',
      'button.capturing': '截屏中…',
      'button.tooltip': '截屏并添加到对话',
      'error.capture': '截屏失败，请重试',
      'error.attach': '截图未能添加到当前对话，请重试',
      'error.busy': '对话正在发送消息，请稍后再添加截图',
      'error.busyLost': '对话正在发送消息，这张截图未能添加；请等待完成后重新截屏',
      'error.platform': '快捷截屏目前仅支持 Windows 桌面版',
      'error.imageLoad': '无法预览截图，请重试',
      'shortcut.label': '截屏并添加到对话',
      'shortcut.busy': '当前正在截屏或添加截图',
      'shortcut.unavailable': '当前没有可用的对话输入框',
      'overlay.title': '截取屏幕区域',
      'overlay.subtitle': '拖动选择区域；直接添加会保留整张截图',
      'overlay.selection': '已选择 {width} × {height} 像素',
      'overlay.cancel': '取消',
      'overlay.addFull': '添加整张截图',
      'overlay.addSelection': '添加选区',
      'overlay.adding': '正在添加…',
      'overlay.loading': '正在准备截图…',
      'overlay.failedHint': '请取消后重试',
      'overlay.footerHint': 'Enter 添加 · Esc 取消',
      'overlay.imageAlt': '刚捕获的屏幕截图',
    }
    const en = {
      'button.label': 'Screenshot',
      'button.capturing': 'Capturing…',
      'button.tooltip': 'Take a screenshot and add it to this conversation',
      'error.capture': 'Could not take the screenshot. Please try again.',
      'error.attach': 'Could not add the screenshot to this conversation. Please try again.',
      'error.busy': 'A message is being sent. Add the screenshot when it finishes.',
      'error.busyLost': 'A message is being sent, so this screenshot was not added. Take it again when the message finishes.',
      'error.platform': 'Quick screenshot is available on Windows Desktop only.',
      'error.imageLoad': 'Could not preview the screenshot. Please try again.',
      'shortcut.label': 'Take a screenshot and add it to the conversation',
      'shortcut.busy': 'A screenshot is already being captured or added',
      'shortcut.unavailable': 'No conversation input is available',
      'overlay.title': 'Take a screenshot',
      'overlay.subtitle': 'Drag to choose an area; add without dragging for the whole screenshot',
      'overlay.selection': '{width} × {height} px selected',
      'overlay.cancel': 'Cancel',
      'overlay.addFull': 'Add whole screenshot',
      'overlay.addSelection': 'Add selection',
      'overlay.adding': 'Adding…',
      'overlay.loading': 'Preparing screenshot…',
      'overlay.failedHint': 'Cancel and try again',
      'overlay.footerHint': 'Enter to add · Esc to cancel',
      'overlay.imageAlt': 'The screen capture just taken',
    }

    const CSS = `
.dqs-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  min-width: 82px;
  padding: 0 9px;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) {
  .dqs-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.dqs-button:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-interactive-bg-hover)); }
.dqs-button:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); }
.dqs-button:disabled { color: var(--dsw-alias-label-secondary); opacity: 0.55; cursor: default; }
.dqs-button__icon { flex: none; display: inline-flex; }
.dqs-button__label { white-space: nowrap; }
@container (max-width: 540px) {
  .dqs-button { width: 28px; min-width: 28px; padding: 0; }
  .dqs-button__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
}
.dqs-spinner { animation: dqs-spin 0.9s linear infinite; transform-origin: 50% 50%; }
@keyframes dqs-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dqs-spinner { animation: none; } }

.dqs-tooltip {
  position: fixed;
  z-index: 1100;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(360px, calc(100vw - 16px));
  padding: 6px 8px 6px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-raised, var(--dsw-elevation-prominent, 0 4px 14px rgba(0, 0, 0, 0.16)));
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  pointer-events: none;
  white-space: nowrap;
}
.dqs-tooltip__label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dqs-tooltip__keys { display: inline-flex; align-items: center; gap: 3px; flex: none; }
.dqs-tooltip__plus { color: var(--dsw-alias-label-secondary); }
.dqs-kbd {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 10px;
  line-height: 16px;
}

.dqs-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  align-items: stretch;
  justify-content: center;
  padding: calc(20px + var(--dsh-frame-chrome-top, 0px)) 24px 20px;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.55));
  backdrop-filter: var(--dsw-mask-blur, blur(2px));
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.dqs-panel {
  box-sizing: border-box;
  width: min(1800px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-prominent, 0 18px 48px rgba(0, 0, 0, 0.24));
  outline: none;
}
.dqs-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 56px;
  padding: 8px 20px;
  box-sizing: border-box;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.dqs-heading { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.dqs-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 22px; }
.dqs-subtitle { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dqs-close {
  flex: none;
  width: 32px;
  height: 32px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-md, 8px);
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
@media (hover: hover) { .dqs-close:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.dqs-close:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); }
.dqs-close:disabled { opacity: 0.4; cursor: default; }
.dqs-stage {
  flex: 1 1 auto;
  min-height: 0;
  padding: 16px 20px;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-base);
}
.dqs-stage__area {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dqs-image {
  position: relative;
  flex: none;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  box-shadow: var(--dsw-elevation-raised, var(--dsw-elevation-prominent, 0 2px 10px rgba(0, 0, 0, 0.16)));
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}
.dqs-image img {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}
.dqs-selection {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid var(--dsw-alias-brand-primary);
  border-radius: 2px;
  box-shadow: 0 0 0 9999px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.48));
  pointer-events: none;
}
.dqs-stage__message {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  pointer-events: none;
}
.dqs-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 56px;
  padding: 10px 20px;
  box-sizing: border-box;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
}
.dqs-footer__hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dqs-footer__actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.dqs-btn {
  box-sizing: border-box;
  height: 32px;
  padding: 0 14px;
  border: none;
  border-radius: var(--dsw-radius-md, 8px);
  outline: none;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  cursor: pointer;
}
.dqs-btn:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); }
.dqs-btn:disabled { opacity: 0.45; cursor: default; }
.dqs-btn--ghost {
  background: transparent;
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
}
@media (hover: hover) { .dqs-btn--ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.dqs-btn--primary {
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
@media (hover: hover) { .dqs-btn--primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary)); } }
.dqs-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; }
@media (max-width: 640px) {
  .dqs-overlay { padding: calc(8px + var(--dsh-frame-chrome-top, 0px)) 8px 8px; }
  .dqs-header, .dqs-stage, .dqs-footer { padding-left: 12px; padding-right: 12px; }
  .dqs-footer__hint { display: none; }
}
`

    function CaptureIcon({ size = 16, spinning = false }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        'aria-hidden': true,
        className: spinning ? 'dqs-spinner' : undefined,
      }
      if (spinning) {
        return h('svg', common,
          h('path', { d: 'M10 2.5a7.5 7.5 0 1 0 7.5 7.5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
          h('path', { d: 'M10 2.5a7.5 7.5 0 0 1 5.3 2.2', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', opacity: 0.35 }),
        )
      }
      return h('svg', common,
        h('path', { d: 'M7 3H4.6A1.6 1.6 0 0 0 3 4.6V7M13 3h2.4A1.6 1.6 0 0 1 17 4.6V7M17 13v2.4a1.6 1.6 0 0 1-1.6 1.6H13M7 17H4.6A1.6 1.6 0 0 1 3 15.4V13', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
        h('circle', { cx: 10, cy: 10, r: 3.2, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('circle', { cx: 10, cy: 10, r: 1.1, fill: 'currentColor' }),
      )
    }

    function CloseIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'm3.5 3.5 9 9m0-9-9 9', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          if (Object.is(next, value)) return
          value = next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function canEdit(phase) {
      return phase === 'plain' || phase === 'claimed'
    }

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value))
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function screenshotName() {
      const d = new Date()
      return `screenshot-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}.png`
    }

    function cropImage(imageUrl, layout, natural, selection) {
      return new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => {
          try {
            const sx = clamp(Math.round(selection.x / layout.width * natural.width), 0, natural.width - 1)
            const sy = clamp(Math.round(selection.y / layout.height * natural.height), 0, natural.height - 1)
            const sw = clamp(Math.round(selection.width / layout.width * natural.width), 1, natural.width - sx)
            const sh = clamp(Math.round(selection.height / layout.height * natural.height), 1, natural.height - sy)
            const canvas = document.createElement('canvas')
            canvas.width = sw
            canvas.height = sh
            const context = canvas.getContext('2d')
            if (context === null) throw new Error('2D canvas is unavailable')
            context.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh)
            canvas.toBlob(blob => {
              if (blob === null) reject(new Error('PNG encoding failed'))
              else resolve(blob)
            }, 'image/png')
          } catch (error) {
            reject(error)
          }
        }
        image.onerror = () => { reject(new Error('screenshot preview failed to load')) }
        image.src = imageUrl
      })
    }

    function TooltipBubble({ anchorRef, open, label, keys, Portal, id }) {
      const [anchor, setAnchor] = useState(null)
      const bubbleRef = useRef(null)
      const keysSignature = keys.join('\u001e')

      useEffect(() => {
        if (!open) {
          setAnchor(null)
          return undefined
        }
        const timer = setTimeout(() => {
          const rect = anchorRef.current?.getBoundingClientRect()
          if (rect !== undefined) {
            setAnchor({
              left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
              width: rect.width, height: rect.height,
            })
          }
        }, 280)
        return () => { clearTimeout(timer) }
      }, [open, anchorRef])

      useLayoutEffect(() => {
        const bubble = bubbleRef.current
        if (anchor === null || bubble === null) return
        const gap = 8
        const margin = 8
        const width = bubble.offsetWidth
        const height = bubble.offsetHeight
        const left = clamp(anchor.left + anchor.width / 2 - width / 2, margin, window.innerWidth - width - margin)
        let top = anchor.top - gap - height
        if (top < margin) top = Math.min(anchor.bottom + gap, window.innerHeight - height - margin)
        bubble.style.left = `${left}px`
        bubble.style.top = `${top}px`
        bubble.style.visibility = 'visible'
      }, [anchor, label, keysSignature])

      if (!open || anchor === null || Portal === undefined) return null
      return h(Portal, null,
        h('span', {
          ref: bubbleRef,
          id,
          role: 'tooltip',
          className: 'dqs-tooltip',
          style: { visibility: 'hidden' },
        },
        h('span', { className: 'dqs-tooltip__label' }, label),
        keys.length === 0 ? null : h('span', { className: 'dqs-tooltip__keys' },
          keys.map((key, index) => key === '+'
            ? h('span', { key: `${index}-plus`, className: 'dqs-tooltip__plus', 'aria-hidden': true }, '+')
            : h('kbd', { key: `${index}-${key}`, className: 'dqs-kbd' }, key)),
        ),
        ),
      )
    }

    function ScreenshotButton({
      sessionId, t, useInput, useAccess, useDocumentPortal, useQuickScreenshot, useQuickScreenshotShortcut, startCapture,
    }) {
      const capturePhase = useQuickScreenshot(snapshot => snapshot.phase)
      const inputPhase = useInput(state => state.phase)
      const denied = useAccess('session/prompt') === false
      const captureBusy = capturePhase !== 'idle'
      const inputBusy = !canEdit(inputPhase)
      const disabled = captureBusy || inputBusy
      const shortcutSerialized = useQuickScreenshotShortcut((catalog) => {
        const row = catalog.find(entry => entry.id === SHORTCUT_ID)
        return row === undefined ? '' : `${row.aria ?? ''}\u001f${row.keys.join('\u001e')}`
      })
      const shortcutSeparator = shortcutSerialized.indexOf('\u001f')
      const shortcutAria = shortcutSeparator < 0 ? '' : shortcutSerialized.slice(0, shortcutSeparator)
      const keysPart = shortcutSeparator < 0 ? '' : shortcutSerialized.slice(shortcutSeparator + 1)
      const keys = keysPart === '' ? [] : keysPart.split('\u001e')
      const [hover, setHover] = useState(false)
      const [focus, setFocus] = useState(false)
      const anchorRef = useRef(null)
      const tipId = useId()
      const Portal = useDocumentPortal()
      const label = captureBusy ? t('button.capturing') : t('button.label')
      const tooltipLabel = captureBusy
        ? t('button.capturing')
        : inputBusy ? t('error.busy') : t('button.tooltip')
      const tooltipOpen = (hover || focus) && !disabled

      const onClick = useCallback(() => {
        setHover(false)
        setFocus(false)
        // Let a previously open tooltip leave the frame before the capture starts.
        requestAnimationFrame(() => { startCapture(sessionId) })
      }, [startCapture, sessionId])

      if (denied) return h(React.Fragment, null, h('style', null, CSS))

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('button', {
          ref: anchorRef,
          type: 'button',
          className: 'dqs-button',
          disabled,
          'aria-label': shortcutAria === '' ? tooltipLabel : `${tooltipLabel} (${shortcutAria})`,
          'aria-keyshortcuts': shortcutAria === '' ? undefined : shortcutAria,
          'aria-busy': captureBusy || undefined,
          'aria-describedby': tooltipOpen ? tipId : undefined,
          title: disabled ? tooltipLabel : undefined,
          onPointerEnter: () => { setHover(true) },
          onPointerLeave: () => { setHover(false) },
          onFocus: () => { setFocus(true) },
          onBlur: () => { setFocus(false) },
          onPointerDown: () => { setHover(false) },
          onClick,
        },
        h('span', { className: 'dqs-button__icon' }, h(CaptureIcon, { size: 16, spinning: captureBusy })),
        h('span', { className: 'dqs-button__label' }, label),
        ),
        h(TooltipBubble, {
          anchorRef,
          open: tooltipOpen,
          label: tooltipLabel,
          keys: disabled ? [] : keys,
          Portal,
          id: tipId,
        }),
      )
    }

    function CaptureDialog({ state, t, cancelCapture, attachCapture }) {
      const [natural, setNatural] = useState(null)
      const [layout, setLayout] = useState(null)
      const [selection, setSelection] = useState(null)
      const [submitting, setSubmitting] = useState(false)
      const [loadFailed, setLoadFailed] = useState(false)
      const [localError, setLocalError] = useState(null)
      const panelRef = useRef(null)
      const stageRef = useRef(null)
      const confirmRef = useRef(null)
      const cancelRef = useRef(null)
      const dragRef = useRef(null)
      const selectionRef = useRef(null)
      const layoutRef = useRef(null)
      const naturalRef = useRef(null)
      const submittingRef = useRef(false)
      const readyRef = useRef(false)
      selectionRef.current = selection
      layoutRef.current = layout
      naturalRef.current = natural
      submittingRef.current = submitting
      const ready = natural !== null && layout !== null && !loadFailed
      readyRef.current = ready

      useEffect(() => {
        panelRef.current?.focus()
      }, [])

      useLayoutEffect(() => {
        if (natural === null) return undefined
        const stage = stageRef.current
        if (stage === null) return undefined
        let frame = 0
        const compute = () => {
          const rect = stage.getBoundingClientRect()
          const scale = Math.min(
            Math.max(1, rect.width) / natural.width,
            Math.max(1, rect.height) / natural.height,
            1,
          )
          const next = {
            width: Math.max(1, Math.floor(natural.width * scale)),
            height: Math.max(1, Math.floor(natural.height * scale)),
          }
          setLayout(previous => previous !== null && previous.width === next.width && previous.height === next.height ? previous : next)
        }
        const schedule = () => {
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(compute)
        }
        schedule()
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
        observer?.observe(stage)
        window.addEventListener('resize', schedule)
        return () => {
          cancelAnimationFrame(frame)
          observer?.disconnect()
          window.removeEventListener('resize', schedule)
        }
      }, [natural])

      useEffect(() => {
        setSelection(null)
        dragRef.current = null
      }, [layout])

      useEffect(() => {
        if (submitting) return
        if (ready) confirmRef.current?.focus()
        else if (loadFailed) cancelRef.current?.focus()
      }, [loadFailed, ready, submitting])

      const cancel = useCallback(() => {
        if (submittingRef.current) return
        cancelCapture()
      }, [cancelCapture])

      const confirm = useCallback(async () => {
        if (submittingRef.current || !readyRef.current) return
        const currentLayout = layoutRef.current
        const currentNatural = naturalRef.current
        if (currentLayout === null || currentNatural === null) return
        const currentSelection = selectionRef.current
        setSubmitting(true)
        setLocalError(null)
        try {
          let blob = state.blob
          if (currentSelection !== null
            && currentSelection.width >= MIN_SELECTION
            && currentSelection.height >= MIN_SELECTION) {
            blob = await cropImage(state.imageUrl, currentLayout, currentNatural, currentSelection)
          }
          await attachCapture(blob)
        } catch (error) {
          console.error('[quick-screenshot] picking the screenshot failed', error)
          setSubmitting(false)
          setLocalError(t('error.attach'))
        }
      }, [attachCapture, state, t])

      useEffect(() => {
        const onKeyDown = (event) => {
          const current = submittingRef.current
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (!current) cancel()
            return
          }
          if (event.key === 'Enter') {
            const target = event.target
            const onButton = target instanceof HTMLElement && target.closest('button') !== null
            if (!onButton) {
              event.preventDefault()
              event.stopPropagation()
              if (!current) void confirm()
            }
            return
          }
          if (event.key === 'Tab') {
            const buttons = [...(panelRef.current?.querySelectorAll('button:not(:disabled)') ?? [])]
            if (buttons.length === 0) {
              event.preventDefault()
              return
            }
            const first = buttons[0]
            const last = buttons[buttons.length - 1]
            const active = document.activeElement
            const inside = panelRef.current?.contains(active) === true
            if (event.shiftKey) {
              if (!inside || active === first) {
                event.preventDefault()
                last.focus()
              }
            } else if (!inside || active === last) {
              event.preventDefault()
              first.focus()
            }
            return
          }
          event.stopPropagation()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => { window.removeEventListener('keydown', onKeyDown, true) }
      }, [cancel, confirm])

      const onPointerDown = (event) => {
        if (submitting || event.button !== 0 || layout === null) return
        event.preventDefault()
        setLocalError(null)
        const rect = event.currentTarget.getBoundingClientRect()
        const x = clamp(event.clientX - rect.left, 0, layout.width)
        const y = clamp(event.clientY - rect.top, 0, layout.height)
        dragRef.current = { pointerId: event.pointerId, startX: x, startY: y }
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch {}
        setSelection({ x, y, width: 0, height: 0 })
      }

      const onPointerMove = (event) => {
        const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId || layout === null) return
        const rect = event.currentTarget.getBoundingClientRect()
        const x = clamp(event.clientX - rect.left, 0, layout.width)
        const y = clamp(event.clientY - rect.top, 0, layout.height)
        setSelection({
          x: Math.min(drag.startX, x),
          y: Math.min(drag.startY, y),
          width: Math.abs(x - drag.startX),
          height: Math.abs(y - drag.startY),
        })
      }

      const finishPointer = (event) => {
        const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        dragRef.current = null
        try { event.currentTarget.releasePointerCapture(event.pointerId) } catch {}
        setSelection(previous => previous !== null
          && previous.width >= MIN_SELECTION
          && previous.height >= MIN_SELECTION
          ? previous
          : null)
      }

      const hasSelection = selection !== null
        && selection.width >= MIN_SELECTION
        && selection.height >= MIN_SELECTION
      const selectedWidth = hasSelection && natural !== null && layout !== null
        ? Math.max(1, Math.round(selection.width / layout.width * natural.width))
        : 0
      const selectedHeight = hasSelection && natural !== null && layout !== null
        ? Math.max(1, Math.round(selection.height / layout.height * natural.height))
        : 0
      const addLabel = submitting
        ? t('overlay.adding')
        : hasSelection ? t('overlay.addSelection') : t('overlay.addFull')
      const subtitle = hasSelection
        ? t('overlay.selection', { width: selectedWidth, height: selectedHeight })
        : t('overlay.subtitle')

      return h('div', { className: 'dqs-overlay' },
        h('div', {
          ref: panelRef,
          className: 'dqs-panel',
          role: 'dialog',
          'aria-modal': 'true',
          tabIndex: -1,
          'aria-labelledby': 'dqs-dialog-title',
          'aria-describedby': 'dqs-dialog-subtitle',
        },
        h('header', { className: 'dqs-header' },
          h('div', { className: 'dqs-heading' },
            h('h2', { id: 'dqs-dialog-title', className: 'dqs-title' }, t('overlay.title')),
            h('div', { id: 'dqs-dialog-subtitle', className: 'dqs-subtitle', 'aria-live': 'polite' }, subtitle),
          ),
          h('button', {
            type: 'button',
            className: 'dqs-close',
            'aria-label': t('overlay.cancel'),
            disabled: submitting,
            onClick: cancel,
          }, h(CloseIcon)),
        ),
        h('div', { className: 'dqs-stage' },
          h('div', { ref: stageRef, className: 'dqs-stage__area' },
            h('div', {
              className: 'dqs-image',
              style: layout === null
                ? { width: 1, height: 1, visibility: 'hidden' }
                : { width: layout.width, height: layout.height },
              onPointerDown,
              onPointerMove,
              onPointerUp: finishPointer,
              onPointerCancel: finishPointer,
            },
            h('img', {
              src: state.imageUrl,
              alt: t('overlay.imageAlt'),
              draggable: false,
              onLoad: (event) => {
                setNatural({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              },
              onError: () => { setLoadFailed(true) },
            }),
            hasSelection
              ? h('div', {
                className: 'dqs-selection',
                style: {
                  left: selection.x,
                  top: selection.y,
                  width: selection.width,
                  height: selection.height,
                },
              })
              : null,
            ),
            loadFailed
              ? h('div', { className: 'dqs-stage__message', role: 'alert' }, t('error.imageLoad'))
              : natural === null ? h('div', { className: 'dqs-stage__message' }, t('overlay.loading')) : null,
          ),
        ),
        h('footer', { className: 'dqs-footer' },
          h('span', {
            className: localError !== null || loadFailed ? 'dqs-error' : 'dqs-footer__hint',
            ...(localError !== null ? { role: 'alert' } : {}),
          }, localError ?? (loadFailed
            ? t('overlay.failedHint')
            : !ready ? t('overlay.loading') : t('overlay.footerHint'))),
          h('div', { className: 'dqs-footer__actions' },
            h('button', {
              ref: cancelRef,
              type: 'button',
              className: 'dqs-btn dqs-btn--ghost',
              disabled: submitting,
              onClick: cancel,
            }, t('overlay.cancel')),
            h('button', {
              ref: confirmRef,
              type: 'button',
              className: 'dqs-btn dqs-btn--primary',
              disabled: submitting || !ready,
              'aria-busy': submitting || !ready || undefined,
              onClick: () => { void confirm() },
            }, addLabel),
          ),
        ),
        ),
      )
    }

    function ScreenshotOverlay({ t, useDocumentPortal, useQuickScreenshot, cancelCapture, attachCapture }) {
      const state = useQuickScreenshot(snapshot => snapshot)
      const Portal = useDocumentPortal()
      return h(React.Fragment, null,
        h('style', null, CSS),
        state.phase === 'selecting' && state.imageUrl !== undefined && state.blob !== undefined && Portal !== undefined
          ? h(Portal, null,
            h(CaptureDialog, {
              key: state.id,
              state,
              t,
              cancelCapture,
              attachCapture,
            }),
          )
          : null,
      )
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      const state = createStore({
        phase: 'idle',
        id: 0,
        sessionId: undefined,
        imageUrl: undefined,
        blob: undefined,
        returnFocus: undefined,
      })
      let currentUrl
      let controller
      let sequence = 0

      ctx.effect(() => ctx.locale.register(NS, {
        zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en,
      }), 'quick-screenshot: locale dictionaries')

      // Host capture uses Windows PowerShell and System.Drawing. Keep the
      // command and button out of unsupported runtimes instead of failing on use.
      if (ctx.shortcuts.runtime !== 'desktop' || ctx.shortcuts.platform !== 'windows') return

      const notify = (sessionId, text) => {
        const binding = ctx.sessions.binding(sessionId)
        if (binding === undefined) return
        try {
          ctx.conversation.input.for(binding.ctx).notify('error', text)
        } catch (error) {
          console.error('[quick-screenshot] composer notice failed', error)
        }
      }

      const mainTarget = () => {
        const rows = ctx.sessions.list.getSnapshot().byId
        const current = Object.values(rows).find(row => (row.retainedBy.mainView ?? 0) > 0)
        if (current === undefined) return undefined
        const binding = ctx.sessions.binding(current.id)
        if (binding === undefined) return undefined
        return { sessionId: current.id, input: ctx.conversation.input.for(binding.ctx) }
      }

      const releaseOverlay = () => {
        controller?.abort()
        controller = undefined
        if (currentUrl !== undefined) {
          URL.revokeObjectURL(currentUrl)
          currentUrl = undefined
        }
      }

      const close = () => {
        const opener = state.getSnapshot().returnFocus
        releaseOverlay()
        state.set({
          phase: 'idle', id: state.getSnapshot().id, sessionId: undefined,
          imageUrl: undefined, blob: undefined, returnFocus: undefined,
        })
        if (opener instanceof HTMLElement && opener.isConnected) {
          setTimeout(() => { opener.focus() }, 0)
        }
      }

      ctx.effect(() => () => {
        releaseOverlay()
        // Unmounting frees subscribers through the slot renderer; no store write
        // is meaningful after the plugin context has been disposed.
      }, 'quick-screenshot: release capture')

      const startCapture = async (sessionId, options = {}) => {
        if (state.getSnapshot().phase !== 'idle') return false
        const binding = ctx.sessions.binding(sessionId)
        if (binding === undefined) return false
        const input = ctx.conversation.input.for(binding.ctx)
        if (!canEdit(input.state.getSnapshot().phase)) {
          notify(sessionId, t('error.busy'))
          return false
        }
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const id = ++sequence
        state.set({ phase: 'capturing', id, sessionId, imageUrl: undefined, blob: undefined, returnFocus: opener })
        const request = new AbortController()
        controller = request
        try {
          // A tray-triggered capture starts while DSH is still behind the
          // user's app, so it keeps the whole virtual desktop for the picker.
          const captureUrl = options.allDisplays === true ? `${CAPTURE_PATH}?all=1` : CAPTURE_PATH
          const response = await fetch(captureUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json', [CAPTURE_HEADER]: '1' },
            body: '{}',
            credentials: 'same-origin',
            signal: request.signal,
          })
          if (!response.ok) {
            if (response.status === 501) throw new Error('unsupported-platform')
            throw new Error(`capture request failed: ${response.status}`)
          }
          const blob = await response.blob()
          if (!blob.type.startsWith('image/')) throw new Error('capture response was not an image')
          if (request.signal.aborted || controller !== request) return false
          const imageUrl = URL.createObjectURL(blob)
          currentUrl = imageUrl
          controller = undefined
          state.set({ phase: 'selecting', id, sessionId, imageUrl, blob, returnFocus: opener })
          return true
        } catch (error) {
          if (request.signal.aborted || error?.name === 'AbortError') return false
          if (controller === request) controller = undefined
          console.error('[quick-screenshot] capture failed', error)
          if (!request.signal.aborted) {
            state.set({
              phase: 'idle', id, sessionId: undefined,
              imageUrl: undefined, blob: undefined, returnFocus: undefined,
            })
            notify(sessionId, error?.message === 'unsupported-platform' ? t('error.platform') : t('error.capture'))
            // Disabling the trigger can move focus to the body before the
            // picker opens. Put it back after the error restores idle controls.
            if (opener?.isConnected) setTimeout(() => { opener.focus() }, 0)
          }
          return false
        }
      }

      const attachCapture = async (blob) => {
        const snapshot = state.getSnapshot()
        const sessionId = snapshot.sessionId
        if (sessionId === undefined) {
          close()
          return
        }
        if (!(blob instanceof Blob) || blob.size === 0) {
          notify(sessionId, t('error.attach'))
          close()
          return
        }
        const binding = ctx.sessions.binding(sessionId)
        if (binding === undefined) {
          close()
          return
        }
        const input = ctx.conversation.input.for(binding.ctx)
        if (!canEdit(input.state.getSnapshot().phase)) {
          notify(sessionId, t('error.busyLost'))
          close()
          return
        }
        const file = new File([blob], screenshotName(), { type: 'image/png' })
        let drafts
        try {
          const ordinary = binding.session.getSnapshot().subagent === null
          drafts = ctx.conversation.createDrafts(sessionId, [file], ordinary)
          const accepted = input.addAttachments(drafts.map(draft => draft.id))
          if (!accepted) {
            ctx.conversation.releaseDraftAttachments(drafts)
            notify(sessionId, t('error.busyLost'))
            close()
            return
          }
        } catch (error) {
          if (drafts !== undefined) {
            try { ctx.conversation.releaseDraftAttachments(drafts) } catch {}
          }
          console.error('[quick-screenshot] adding the attachment failed', error)
          notify(sessionId, t('error.attach'))
          close()
          return
        }
        close()
        setTimeout(() => {
          try { input.focus() } catch {}
        }, 0)
      }

      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'quick-screenshot',
        order: 20,
        locale: NS,
        inject: () => ({
          hooks: {
            quickScreenshot: state,
            quickScreenshotShortcut: ctx.shortcuts.catalog,
          },
          startCapture,
        }),
      }, ScreenshotButton))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'quick-screenshot',
        order: 100,
        locale: NS,
        inject: () => ({
          hooks: { quickScreenshot: state },
          cancelCapture: close,
          attachCapture,
        }),
      }, ScreenshotOverlay))

      ctx.effect(() => ctx.shortcuts.register({
        id: SHORTCUT_ID,
        label: () => t('shortcut.label'),
        aliases: ['screenshot', 'capture', 'screen capture', '截屏', '截图'],
        defaults: {
          'desktop:windows': { code: 'KeyS', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: (context) => {
          if (context.modal !== null) return { status: 'blocked', reason: t('shortcut.busy') }
          if (state.getSnapshot().phase !== 'idle') return { status: 'blocked', reason: t('shortcut.busy') }
          const target = mainTarget()
          if (target === undefined) return { status: 'blocked', reason: t('shortcut.unavailable') }
          if (!canEdit(target.input.state.getSnapshot().phase)) return { status: 'blocked', reason: t('error.busy') }
          return {
            status: 'handled',
            run: () => { void startCapture(target.sessionId) },
          }
        },
      }), 'quick-screenshot: shortcut')

      // The desktop shell's tray extension awaits this bridge before bringing
      // DSH forward, so the screenshot still shows the app the user was using.
      const trayBridge = {
        captureFromTray: async () => {
          if (state.getSnapshot().phase !== 'idle') return true
          const target = mainTarget()
          if (target === undefined) return true
          await startCapture(target.sessionId, { allDisplays: true })
          return true
        },
      }
      ctx.effect(() => {
        window.__dshQuickScreenshot = trayBridge
        return () => {
          if (window.__dshQuickScreenshot === trayBridge) delete window.__dshQuickScreenshot
        }
      }, 'quick-screenshot: tray bridge')
    }

    return {
      inject: ['slots', 'locale', 'shortcuts', 'conversation', 'sessions'],
      apply,
    }
  },
})
