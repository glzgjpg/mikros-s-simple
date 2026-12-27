/**
 * Host half of the quick-screenshot bundle.
 *
 * A small compiled C# helper initializes GDI+ once, then answers capture
 * requests from the browser half. It is started on demand and exits after a
 * short idle period, so an unused plugin keeps no capture process in memory.
 * The screenshot stays in memory until the browser has cropped it and passed
 * it through the normal attachment intake.
 */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rename, rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const helperSource = fileURLToPath(new URL('./capture-helper.cs', import.meta.url))
const helperScript = fileURLToPath(new URL('./capture-helper.ps1', import.meta.url))
const captureRoute = '/api/quick-screenshot/capture'
const captureHeader = 'x-dsh-quick-screenshot'
const captureTimeoutMs = 8_000
const compileTimeoutMs = 5_000
const idleTimeoutMs = 60_000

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

function exists(path) {
  return access(path).then(() => true, () => false)
}

function runCompiler(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false
    let stderr = ''
    const proc = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000) })
    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error === undefined) resolve()
      else reject(error)
    }
    const timer = setTimeout(() => {
      try { proc.kill() } catch {}
      finish(new Error('capture helper compilation timed out'))
    }, timeoutMs)
    timer.unref?.()
    proc.on('error', (error) => { finish(error) })
    proc.on('exit', (code, signal) => {
      if (code === 0) {
        finish()
        return
      }
      const tail = stderr.trim().slice(-500)
      finish(new Error(`compiler exited (${signal ?? code})${tail === '' ? '' : `: ${tail}`}`))
    })
  })
}

async function compilerPath() {
  const root = process.env.SystemRoot || 'C:\\Windows'
  const frameworks = process.arch === 'ia32' ? ['Framework', 'Framework64'] : ['Framework64', 'Framework']
  for (const framework of frameworks) {
    const candidate = join(root, 'Microsoft.NET', framework, 'v4.0.30319', 'csc.exe')
    if (await exists(candidate)) return candidate
  }
  return undefined
}

async function compileNativeHelper(compiler, executable) {
  await mkdir(dirname(executable), { recursive: true })
  // Compile beside the final path so the rename is on the same volume. A
  // failed or interrupted compilation never leaves a half-written helper.
  const temporary = `${executable}.${process.pid}.${randomUUID()}.tmp.exe`
  try {
    await runCompiler(compiler, [
      '/nologo', '/optimize+', '/target:exe', `/out:${temporary}`,
      '/reference:System.dll', '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
      helperSource,
    ], compileTimeoutMs)
    try {
      await rename(temporary, executable)
    } catch (error) {
      // Another DSH window may have compiled the same source first.
      if (!(await exists(executable))) throw error
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

/**
 * Prefer a tiny .NET Framework executable using GDI+. It only needs csc.exe,
 * which ships with Windows/.NET Framework; PowerShell remains a fallback for
 * locked-down machines where the compiler is unavailable.
 */
async function resolveLaunchPlan() {
  try {
    const source = await readFile(helperSource)
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16)
    const cacheBase = process.env.LOCALAPPDATA || tmpdir()
    const executable = join(cacheBase, 'dsh-quick-screenshot', `capture-helper-${hash}.exe`)
    if (!(await exists(executable))) {
      const compiler = await compilerPath()
      if (compiler === undefined) throw new Error('csc.exe was not found')
      await compileNativeHelper(compiler, executable)
    }
    return { command: executable, args: [] }
  } catch (error) {
    console.warn('[quick-screenshot] native capture helper unavailable; using PowerShell fallback', error)
    return {
      command: powershellPath(),
      args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helperScript],
    }
  }
}

/**
 * One on-demand capture worker. The compiled helper stays warm for repeated
 * screenshots, then exits after a minute of inactivity.
 */
function createCaptureHelper() {
  let child
  let ready
  let pending
  let stopped = false
  let stderrTail = ''
  let rejectReady
  let launchPlan
  let idleTimer

  const clearIdle = () => {
    if (idleTimer === undefined) return
    clearTimeout(idleTimer)
    idleTimer = undefined
  }

  const failPending = (error) => {
    if (pending === undefined) return
    const current = pending
    pending = undefined
    current.reject(error)
  }

  const start = async () => {
    if (stopped || child !== undefined) return
    // Resolve only once per session; a helper restart reuses the same command.
    if (launchPlan === undefined) launchPlan = resolveLaunchPlan()
    const plan = await launchPlan
    if (stopped || child !== undefined) return
    const proc = spawn(plan.command, plan.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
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
      clearIdle()
      failReady(error)
      failPending(error)
    }
    rejectReady = failReady
    proc.on('error', settleFailure)
    proc.on('exit', (code, signal) => {
      const tail = stderrTail.trim().slice(-500)
      settleFailure(new Error(`capture helper exited (${signal ?? code})${tail === '' ? '' : `: ${tail}`}`))
    })
  }

  const scheduleIdle = () => {
    clearIdle()
    if (stopped || child === undefined) return
    idleTimer = setTimeout(() => {
      idleTimer = undefined
      if (pending !== undefined) return
      reset('capture helper idle timeout')
    }, idleTimeoutMs)
    idleTimer.unref?.()
  }

  const capture = async (scope) => {
    if (stopped) throw new Error('capture helper stopped')
    clearIdle()
    try {
      await start()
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
    } finally {
      scheduleIdle()
    }
  }

  const reset = (reason = 'capture helper restarted') => {
    clearIdle()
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

  return { capture, reset, stop }
}

/**
 * Register the authenticated capture route while this bundle is mounted.
 * @param ctx - Host plugin context.
 */
export function apply(ctx) {
  const helper = createCaptureHelper()
  let queue = Promise.resolve()

  ctx.effect(() => {
    // Do not start a worker while the plugin is merely loaded: the first
    // screenshot starts it on demand, and it exits again after being idle.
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
