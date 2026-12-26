#!/usr/bin/env node
/**
 * Add (or remove) the Desktop main-process hook that loads the tray companion.
 *
 * DSH 0.4.0-alpha.2 builds the tray menu inline in its main bundle and exposes
 * no extension point for it. The hook replaces one JSDoc comment immediately
 * before a top-level function with a same-length, top-level require. The
 * archive header, offsets and file sizes stay unchanged; the one changed file's
 * ASAR integrity record is updated in place.
 *
 * Usage:
 *   node apply-main-hook.mjs             # patch the installed desktop app
 *   node apply-main-hook.mjs --revert    # remove the hook
 *   node apply-main-hook.mjs --archive <app.asar>
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const defaultArchive = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness', 'resources', 'app.asar')
  : ''
const archive = option('--archive') ?? defaultArchive
const extensionSource = fileURLToPath(new URL('./tray.cjs', import.meta.url))
const revert = flag('--revert')

if (archive === '' || !fs.existsSync(archive)) {
  throw new Error(`app.asar not found: ${archive || '(pass --archive <path>)'}`)
}

const HOOK = 'try { __require(join(process.resourcesPath, "app.asar.unpacked", "quick-screenshot-tray.cjs")); } catch (error) { console.warn("quick screenshot tray extension unavailable", error); }'
const ANCHOR = `/**
* Resolve one platform-safe export filename. Explicit suffix wins; compatible suffixes survive.
* A known conflicting suffix is replaced from MIME; unknown MIME never rejects a supplied name.
* @param request - caller name, declared content type, and optional explicit suffix.
* @returns cleaned filename, with MIME-derived suffix only when needed.
*/`

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function readHeader(fd) {
  const prefix = Buffer.alloc(8)
  if (fs.readSync(fd, prefix, 0, 8, 0) !== 8) throw new Error('app.asar is too short')
  const headerSize = prefix.readUInt32LE(4)
  if (headerSize <= 0 || headerSize > 128 * 1024 * 1024) throw new Error(`unexpected ASAR header size: ${headerSize}`)
  const header = Buffer.alloc(headerSize)
  if (fs.readSync(fd, header, 0, headerSize, 8) !== headerSize) throw new Error('app.asar header is truncated')
  const jsonLength = header.readInt32LE(4)
  if (jsonLength <= 0 || jsonLength > headerSize - 8) throw new Error('app.asar header string length is invalid')
  return {
    headerSize,
    header,
    headerJson: JSON.parse(header.subarray(8, 8 + jsonLength).toString('utf8')),
  }
}

function integrityFor(buffer, blockSize) {
  const blocks = []
  for (let offset = 0; offset < buffer.length; offset += blockSize) {
    blocks.push(crypto.createHash('sha256').update(buffer.subarray(offset, Math.min(offset + blockSize, buffer.length))).digest('hex'))
  }
  if (blocks.length === 0) blocks.push(crypto.createHash('sha256').update(buffer).digest('hex'))
  return { hash: crypto.createHash('sha256').update(buffer).digest('hex'), blocks }
}

function replaceDigests(fd, headerInfo, entry, newContent) {
  const integrity = entry.integrity
  if (integrity === undefined) return
  const next = integrityFor(newContent, integrity.blockSize)
  const replacements = new Map()
  replacements.set(integrity.hash, next.hash)
  integrity.blocks.forEach((oldDigest, index) => {
    if (next.blocks[index] === undefined) throw new Error('integrity block count changed')
    replacements.set(oldDigest, next.blocks[index])
  })
  let wrote = 0
  for (const [oldDigest, newDigest] of replacements) {
    if (oldDigest === newDigest) continue
    const needle = Buffer.from(oldDigest, 'utf8')
    const positions = []
    let at = headerInfo.header.indexOf(needle)
    while (at !== -1) {
      positions.push(at)
      at = headerInfo.header.indexOf(needle, at + needle.length)
    }
    if (positions.length > 2) throw new Error(`unexpected old digest occurrence count: ${positions.length}`)
    for (const position of positions) {
      fs.writeSync(fd, Buffer.from(newDigest, 'utf8'), 0, newDigest.length, 8 + position)
      wrote++
    }
  }
  return wrote
}

const fd = fs.openSync(archive, 'r+')
try {
  const headerInfo = readHeader(fd)
  const entry = headerInfo.headerJson?.files?.lib?.files?.['main.js']
  if (entry === undefined || typeof entry.size !== 'number' || typeof entry.offset !== 'string') {
    throw new Error('lib/main.js was not found in app.asar; this DSH layout is unsupported')
  }
  const fileOffset = 8 + headerInfo.headerSize + Number.parseInt(entry.offset, 10)
  const original = Buffer.alloc(entry.size)
  if (fs.readSync(fd, original, 0, original.length, fileOffset) !== original.length) {
    throw new Error('lib/main.js is truncated')
  }
  const text = original.toString('utf8')
  let nextContent = original
  let action

  if (revert) {
    const pattern = new RegExp(`${escapeRegExp(HOOK)} +`)
    const match = pattern.exec(text)
    if (match !== null) {
      if (match[0].length !== Buffer.byteLength(ANCHOR)) {
        throw new Error('cannot safely revert: hook padding does not match the original comment')
      }
      nextContent = Buffer.from(text.replace(pattern, ANCHOR), 'utf8')
      action = 'reverted'
    } else if (text.includes(ANCHOR)) {
      action = 'already-reverted'
    } else {
      throw new Error('no quick-screenshot hook or matching anchor was found')
    }
  } else {
    if (text.includes(HOOK)) {
      action = 'already-applied'
    } else if (text.includes(ANCHOR)) {
      if (Buffer.byteLength(ANCHOR) < Buffer.byteLength(HOOK)) {
        throw new Error('quick-screenshot hook does not fit in the anchor comment')
      }
      const packed = HOOK + ' '.repeat(Buffer.byteLength(ANCHOR) - Buffer.byteLength(HOOK))
      nextContent = Buffer.from(text.replace(ANCHOR, packed), 'utf8')
      action = 'applied'
    } else {
      throw new Error('matching DSH anchor comment was not found; this desktop build needs a new hook location')
    }
  }

  if (nextContent.length !== original.length) throw new Error('patch would change lib/main.js length')
  if (action === 'applied' || action === 'reverted') {
    fs.writeSync(fd, nextContent, 0, nextContent.length, fileOffset)
    replaceDigests(fd, headerInfo, entry, nextContent)
  }

  const verifyHeader = readHeader(fd)
  const verifyEntry = verifyHeader.headerJson.files.lib.files['main.js']
  const verifyContent = Buffer.alloc(verifyEntry.size)
  fs.readSync(fd, verifyContent, 0, verifyContent.length, 8 + verifyHeader.headerSize + Number.parseInt(verifyEntry.offset, 10))
  if (verifyEntry.integrity !== undefined) {
    const actual = crypto.createHash('sha256').update(verifyContent).digest('hex')
    if (actual !== verifyEntry.integrity.hash) throw new Error('post-write ASAR integrity check failed')
  }
  if (revert) {
    if (!verifyContent.toString('utf8').includes(ANCHOR)) throw new Error('post-write reverting check failed')
  } else if (!verifyContent.toString('utf8').includes(HOOK)) {
    throw new Error('post-write install check failed')
  }
  console.log(`${action}: ${archive}`)
} finally {
  fs.closeSync(fd)
}

const extensionTarget = path.join(path.dirname(archive), 'app.asar.unpacked', 'quick-screenshot-tray.cjs')
if (!revert) {
  fs.mkdirSync(path.dirname(extensionTarget), { recursive: true })
  fs.copyFileSync(extensionSource, extensionTarget)
  console.log(`copied tray companion: ${extensionTarget}`)
}
