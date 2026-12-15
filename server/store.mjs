// Tiny JSON persistence: one file per key in DATA_DIR, written atomically.
import fs from 'node:fs'
import path from 'node:path'
import { CONFIG } from './config.mjs'

fs.mkdirSync(CONFIG.dataDir, { recursive: true })
const file = (k) => path.join(CONFIG.dataDir, `${k}.json`)

export function load(key, fallback) {
  try { return JSON.parse(fs.readFileSync(file(key), 'utf8')) } catch { return fallback }
}
export function save(key, value) {
  const f = file(key), tmp = f + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(value))
  fs.renameSync(tmp, f)
}

// debounced saver for hot state
const pending = new Map()
export function saveSoon(key, getter, ms = 5000) {
  if (pending.has(key)) return
  pending.set(key, setTimeout(() => { pending.delete(key); try { save(key, getter()) } catch (e) { console.error('save', key, e.message) } }, ms))
}
