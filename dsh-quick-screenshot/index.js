/**
 * Host half of the quick-screenshot bundle.
 *
 * A long-lived PowerShell helper initializes GDI+ once, then answers capture
 * requests from the browser half. The screenshot stays in memory until the
 * browser has cropped it and passed it through the normal attachment intake.
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const helperScript = fileURLToPath(new URL('./capture-helper.ps1', import.meta.url))
const captureRoute = '/api/quick-screenshot/capture'
const captureHeader = 'x-dsh-quick-screenshot'
const captureTimeoutMs = 8_000

/** Browser and Host halves of this bundle share the web server process. */
export const inject = ['webServer']

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', String(Buffer.byteLength(payload)))
  res.end(payload)
}

function sendEmpty(res, status, headers = {}) {
  res.statusCode = status
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  res.setHeader('cache-control', 'no-store')
  res.end()
}

function powershellPath() {
  return join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

/**
 * One persistent capture worker. Starting PowerShell and compiling the small
 * Win32 helper once removes that cost from every screenshot.
 */
function createCaptureHelper() {
  let child
  let ready
  let pending
  let stopped = false
  let stderrTail = ''
  let rejectReady

  const failPending = (error) => {
    if (pending === undefined) return
    const current = pending
    pending = undefined
    current.reject(error)
  }

  const start = () => {
    if (stopped || child !== undefined) return child
    const proc = spawn(
      powershellPath(),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helperScript],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    child = proc
    stderrTail = ''
    proc.stdin.on('error', () => {})
    proc.stdout.setEncoding('utf8')
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => { stderrTail = (stderrTail + chunk).slice(-4000) })

    let markReady
    let failReady
    ready = new Promise((resolve, reject) => {
      markReady = resolve
      failReady = reject
    })
    // Startup failures are reported through the next capture request; keep
    // the rejected promise from becoming an unhandled rejection before then.
    ready.catch(() => {})

    const lines = createInterface({ input: proc.stdout })
    lines.on('line', (line) => {
      if (child !== proc) return
      if (line === 'READY') {
        markReady()
        rejectReady = undefined
        return
      }
      const [kind, token, , ...detail] = line.split('\t')
      if (pending === undefined || token !== pending.token) return
      const current = pending
      pending = undefined
      if (kind === 'OK' && detail.length > 0) current.resolve(detail.join('\t'))
      else current.reject(new Error(detail.join('\t') || 'screen capture failed'))
    })

    const settleFailure = (error) => {
      if (child !== proc) return
      child = undefined
      ready = undefined
      rejectReady = undefined
      failReady(error)
      failPending(error)
    }
    rejectReady = failReady
    proc.on('error', settleFailure)
    proc.on('exit', (code, signal) => {
      const tail = stderrTail.trim().slice(-500)
      settleFailure(new Error(`capture helper exited (${signal ?? code})${tail === '' ? '' : `: ${tail}`}`))
    })
    return proc
  }

  const capture = async (scope) => {
    if (stopped) throw new Error('capture helper stopped')
    start()
    if (ready === undefined) throw new Error('capture helper unavailable')
    await ready
    const proc = child
    if (proc === undefined || proc.stdin.destroyed) throw new Error('capture helper unavailable')
    const token = randomUUID()
    const output = await new Promise((resolve, reject) => {
      pending = { token, resolve, reject }
      proc.stdin.write(`CAPTURE\t${scope}\t${token}\n`, 'utf8', (error) => {
        if (error !== null && error !== undefined && pending?.token === token) {
          pending = undefined
          reject(error)
        }
      })
    })
    try {
      return await readFile(output)
    } finally {
      await rm(output, { force: true }).catch(() => {})
    }
  }

  const ensure = () => { start() }

  const reset = (reason = 'capture helper restarted') => {
    const proc = child
    child = undefined
    ready = undefined
    failPending(new Error(reason))
    const reject = rejectReady
    rejectReady = undefined
    reject?.(new Error(reason))
    try { proc?.kill() } catch {}
  }

  const stop = () => {
    stopped = true
    reset('capture helper stopped')
  }

  return { capture, ensure, reset, stop }
}

/**
 * Register the authenticated capture route while this bundle is mounted.
 * @param ctx - Host plugin context.
 */
export function apply(ctx) {
  const helper = createCaptureHelper()
  let queue = Promise.resolve()

  ctx.effect(() => {
    // Warm the helper at plugin load so the first screenshot is fast too.
    helper.ensure()
    return () => { helper.stop() }
  }, 'quick-screenshot: capture helper')

  // Serialize requests so a tray capture and an in-app capture can never
  // receive each other's screenshot.
  const capture = (scope) => {
    const run = queue.then(async () => {
      let timer
      try {
        return await Promise.race([
          helper.capture(scope),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('screen capture timed out')), captureTimeoutMs)
          }),
        ])
      } catch (error) {
        if (error?.message === 'screen capture timed out') helper.reset()
        throw error
      } finally {
        clearTimeout(timer)
      }
    })
    queue = run.then(() => {}, () => {})
    return run
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: captureRoute,
    auth: 'required',
    handler: async (req, res, peer) => {
      if (peer?.principal.kind !== 'owner') {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      if (req.method !== 'POST') {
        sendEmpty(res, 405, { allow: 'POST' })
        return
      }
      // A custom request header keeps an unrelated cross-site form from
      // triggering captures. Desktop's application-origin proxy forwards it.
      if (req.headers[captureHeader] !== '1') {
        sendJson(res, 400, { error: 'bad-request' })
        return
      }
      if (process.platform !== 'win32') {
        sendJson(res, 501, { error: 'unsupported-platform' })
        return
      }
      try {
        const url = new URL(String(req.url), 'http://localhost')
        const scope = url.searchParams.get('all') === '1' ? 'all' : 'display'
        const png = await capture(scope)
        res.statusCode = 200
        res.setHeader('content-type', 'image/png')
        res.setHeader('cache-control', 'no-store')
        res.setHeader('content-length', String(png.length))
        res.end(png)
      } catch (error) {
        console.error('[quick-screenshot] capture failed', error)
        sendJson(res, 500, { error: 'capture-failed' })
      }
    },
  }), 'quick-screenshot: capture route')
}
