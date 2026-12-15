// EXPOSA engine: quantum exposure scans for any EVM wallet, a live feed of wallets revealing their public key
// on Robinhood Chain, share cards, the $EXPOSA token (buy from the site) and the owner Studio.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { isAddress, getAddress } from 'ethers'
import { CONFIG, ADDR } from './config.mjs'
import { health, rpc } from './chain.mjs'
import { prices, refreshPrices } from './prices.mjs'
import { tokenPublic, setCa, ca, verifyBurn } from './token.mjs'
import { tokenMarket, buybackQuote, recordBuybackTx, curveStatus } from './studiotools.mjs'
import { exposure, CHAIN_LIST, BTC_RE, EVM_RE } from './exposure.mjs'
import { pollReveals, feedPublic, feedState } from './reveals.mjs'
import { scanCard, sharePage } from './cards.mjs'
import { load, save, saveSoon } from './store.mjs'

const SITE = load('site', { launchAt: 0 })
const ORIGIN = `https://${CONFIG.domain}`
const EVENTS = path.join(CONFIG.dataDir, 'events.log')
export function logEvent(kind, data = {}) {
  try {
    fs.appendFileSync(EVENTS, JSON.stringify({ t: new Date().toISOString(), kind, ...data }) + '\n')
    if (fs.statSync(EVENTS).size > 20 * 1024 * 1024) fs.renameSync(EVENTS, EVENTS + '.1')
  } catch {}
}

// scan totals for the site (counts only; a wallet is remembered as a salted hash so it is counted once)
const ST = load('scans', { scans: 0, wallets: 0, exposed: 0, hidden: 0, atRiskUsd: 0, seen: {} })
const SALT = process.env.SCAN_SALT || 'shor'
function countScan(v) {
  ST.scans++
  const h = createHash('sha256').update(SALT + (v.type === 'btc' ? v.address : v.address.toLowerCase())).digest('hex').slice(0, 16)
  if (!ST.seen[h]) {
    ST.seen[h] = 1; ST.wallets++
    if (v.status === 'exposed' || v.status === 'exposed-empty') ST.exposed++
    if (v.status === 'hidden') ST.hidden++
    ST.atRiskUsd += v.atRiskUsd || 0
    const keys = Object.keys(ST.seen); if (keys.length > 60_000) for (const k of keys.slice(0, 10_000)) delete ST.seen[k]
  }
  saveSoon('scans', () => ST, 10_000)
}
const scanStatsPublic = () => ({ scans: ST.scans, wallets: ST.wallets, exposedPct: ST.wallets ? Math.round((ST.exposed / ST.wallets) * 100) : null, atRiskUsd: Math.round(ST.atRiskUsd) })

const every = (ms, fn) => { const run = () => fn().catch(() => {}); setInterval(run, ms).unref?.(); return run }
const safely = (name, fn) => async () => { try { await fn() } catch (e) { health.errors[name] = { at: Date.now(), msg: e.shortMessage || e.message }; logEvent('loop-error', { loop: name, error: String(e.shortMessage || e.message).slice(0, 300) }) } }
every(CONFIG.pricesEveryMs, safely('prices', refreshPrices))
every(8_000, safely('reveals', async () => { await pollReveals(); if (feedState.head) health.block = feedState.head }))
;(async () => { await safely('prices', refreshPrices)(); await safely('reveals', pollReveals)(); console.log('first pass done') })()

async function statePublic() {
  return { now: Date.now(), ethUsd: prices.ETH?.mid ?? null, chains: CHAIN_LIST, feed: feedPublic(), scans: scanStatsPublic(), token: { ...(await tokenPublic()), curve: await curveStatus() }, site: { launchAt: SITE.launchAt || 0 } }
}

const SEC = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY' }
const json = (res, code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...headers }); res.end(JSON.stringify(body)) }
async function body(req) {
  let s = ''
  for await (const c of req) { s += c; if (s.length > 16_000) throw Object.assign(new Error('Too large.'), { status: 413 }) }
  try { return s ? JSON.parse(s) : {} } catch { throw Object.assign(new Error('Bad JSON.'), { status: 400 }) }
}
const ipOf = (req) => String(req.headers['x-real-ip'] || req.socket.remoteAddress || '')
const hits = new Map()
function limit(req, key, max, perMs) {
  const k = key + ipOf(req), now = Date.now()
  const h = (hits.get(k) || []).filter((t) => now - t < perMs)
  if (h.length >= max) throw Object.assign(new Error('Slow down a little.'), { status: 429 })
  h.push(now); hits.set(k, h)
}
setInterval(() => hits.clear(), 3600_000).unref()

// studio (owner): password from STUDIO_PASSWORD, 12 h sessions kept in memory
const studioSessions = new Map()
function studioOk(req) {
  const s = req.headers['x-studio-session']
  const exp = s && studioSessions.get(s)
  if (!exp || exp < Date.now()) throw Object.assign(new Error('Your Studio session ended. Log in again.'), { status: 401 })
}
const pwOk = (p) => { const a = Buffer.from(String(p || '')), b = Buffer.from(CONFIG.studioPassword); return CONFIG.studioPassword && a.length === b.length && timingSafeEqual(a, b) }

// dev-burn pre-check against the chain RPC (never through the wallet: some wallets fail eth_call,
// which once stopped a good burn before it was ever sent)
async function burnCheck({ from, amount }) {
  const token = ca()
  if (!token) throw Object.assign(new Error('Post the CA first.'), { status: 400 })
  if (!isAddress(String(from || '')) || !/^\d{1,78}$/.test(String(amount || ''))) throw Object.assign(new Error('Bad request.'), { status: 400 })
  const pad = (h) => h.replace(/^0x/, '').padStart(64, '0')
  const data = '0xa9059cbb' + pad(ADDR.dead) + pad(BigInt(amount).toString(16))
  try {
    const [bal, eth] = await Promise.all([
      rpc((p) => p.call({ to: token, data: '0x70a08231' + pad(from) })),
      rpc((p) => p.getBalance(from)),
    ])
    const held = BigInt(bal), wei = BigInt(eth)
    if (BigInt(amount) > held) return { ok: false, reason: 'balance', held: held.toString() }
    if (wei === 0n) return { ok: false, reason: 'gas' }
    try { await rpc((p) => p.call({ from, to: token, data })) } catch (e) { return { ok: false, reason: 'revert', detail: String(e.shortMessage || e.message).slice(0, 160) } }
    return { ok: true, held: held.toString(), eth: wei.toString() }
  } catch { return { ok: null, reason: 'network' } }
}

const routes = {
  'GET /api/state': async () => statePublic(),
  'GET /api/feed': async () => feedPublic(),
  'GET /api/token': async () => tokenPublic(),
  'GET /api/health': async () => ({ ok: true, block: health.block, feedAt: feedState.at, feedError: feedState.error, errors: health.errors }),
  'GET /api/scan': async (req, url) => {
    limit(req, 'scan', 20, 60_000)
    const a = String(url.searchParams.get('address') || '').trim()
    const addr = EVM_RE.test(a) ? getAddress(a.toLowerCase()) : BTC_RE.test(a) ? a : null
    if (!addr) throw Object.assign(new Error('Paste an EVM address (0x…, 40 hex characters) or a Bitcoin address (1…, 3… or bc1…).'), { status: 400 })
    const v = await exposure(addr)
    if (v.verdict !== 'unknown') countScan(v)
    return v
  },
  'POST /api/buy/quote': async (req) => { limit(req, 'buy', 30, 60_000); const b = await body(req); if (!isAddress(String(b.from || ''))) throw Object.assign(new Error('Connect your wallet first.'), { status: 400 }); try { return await buybackQuote({ usd: b.usd, from: b.from, to: getAddress(String(b.from).toLowerCase()), slipBps: b.slipBps }) } catch (e) { if (e.graduated) e.message = 'GRADUATED: ' + e.message; throw e } },

  'POST /api/studio/login': async (req) => {
    limit(req, 'studio', 8, 10 * 60_000)
    const b = await body(req)
    if (!pwOk(b.password)) throw Object.assign(new Error('Wrong password.'), { status: 401 })
    const s = randomBytes(24).toString('hex'); studioSessions.set(s, Date.now() + 12 * 3600_000)
    return { session: s }
  },
  'POST /api/studio/logout': async (req) => { studioSessions.delete(req.headers['x-studio-session']); return { ok: true } },
  'GET /api/studio/state': async (req) => { studioOk(req); return { launchAt: SITE.launchAt || 0, tokenAddress: ca(), token: await tokenPublic(), feed: feedPublic(), scans: scanStatsPublic(), health: { block: health.block, errors: health.errors } } },
  'POST /api/studio/settings': async (req) => {
    studioOk(req); const b = await body(req)
    if ('tokenAddress' in b) setCa(b.tokenAddress)
    if ('launchAt' in b) { const t = b.launchAt ? new Date(b.launchAt).getTime() : 0; if (b.launchAt && !(t > 0)) throw Object.assign(new Error('That is not a date and time.'), { status: 400 }); SITE.launchAt = t; save('site', SITE) }
    return { tokenAddress: ca(), launchAt: SITE.launchAt || 0 }
  },
  'GET /api/studio/market': async (req) => { studioOk(req); return tokenMarket() },
  'POST /api/studio/buyback/quote': async (req) => { studioOk(req); return buybackQuote(await body(req)) },
  'POST /api/studio/buyback/record': async (req) => { studioOk(req); const b = await body(req); return { ok: true, ...(await recordBuybackTx(b.tx)) } },
  'POST /api/studio/burn': async (req) => { studioOk(req); const b = await body(req); return { ok: true, ...(await verifyBurn(b.tx, b.note)) } },
  'POST /api/studio/burn-check': async (req) => { studioOk(req); return burnCheck(await body(req)) },
  'POST /api/studio/log': async (req) => { studioOk(req); const b = await body(req); logEvent('studio-panel', { step: String(b.step || '').slice(0, 40), error: String(b.error || '').slice(0, 400), wallet: String(b.wallet || '').slice(0, 60), ua: String(req.headers['user-agent'] || '').slice(0, 120) }); return { ok: true } },
}

const TYPES = { '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' }
function serveStatic(req, res, url) {
  let p; try { p = decodeURIComponent(url.pathname) } catch { res.writeHead(400); return res.end() }
  if (p === '/') p = '/index.html'
  else if (p === '/studio' || p === '/studio/') p = '/studio/index.html'
  const f = path.join(CONFIG.staticDir, path.normalize(p).replace(/^(\.\.[/\\])+/, ''))
  if (!f.startsWith(CONFIG.staticDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found') }
  const type = TYPES[path.extname(f)] || 'application/octet-stream'
  const headers = { 'content-type': type, ...SEC, 'cache-control': /\.(png|jpg|webp|woff2|mp4)$/.test(f) ? 'public, max-age=86400' : p.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache' }
  if (/^(text|application\/(json|xml))|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'Accept-Encoding' })
    return fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res)
  }
  res.writeHead(200, headers)
  fs.createReadStream(f).pipe(res)
}

const server = http.createServer((req, res) => { handle(req, res).catch((e) => {
  logEvent('handler-crash', { path: String(req.url).slice(0, 200), error: String(e.stack || e).slice(0, 600) })
  try { if (!res.headersSent) json(res, 500, { error: 'Something went wrong.' }); else res.end() } catch {}
}) })
async function handle(req, res) {
  let url; try { url = new URL(req.url, 'http://x') } catch { return json(res, 400, { error: 'Bad request.' }) }
  const norm = (a) => (EVM_RE.test(a) ? getAddress(a.toLowerCase()) : BTC_RE.test(a) ? a : null)
  const share = url.pathname.match(/^\/x\/([0-9a-zA-Z]{26,74})$/)
  const card = url.pathname.match(/^\/api\/card\/x\/([0-9a-zA-Z]{26,74})\.png$/)
  if (share && req.method === 'GET') {
    const a = norm(share[1])
    if (!a) { res.writeHead(404, { 'content-type': 'text/plain', ...SEC }); return res.end('not found') }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', ...SEC }); return res.end(sharePage(a, ORIGIN))
  }
  if (card && req.method === 'GET') {
    try {
      limit(req, 'card', 40, 60_000)
      if (!norm(card[1])) throw Object.assign(new Error('Bad address.'), { status: 400 })
      const buf = await scanCard(norm(card[1]))
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=600', ...SEC }); return res.end(buf)
    } catch (e) { logEvent('card-error', { path: url.pathname, error: String(e.message || e).slice(0, 200) }); return json(res, e.status || 500, { error: 'Card failed.' }) }
  }
  const fn = routes[`${req.method} ${url.pathname}`]
  if (!fn) {
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Not found.' })
    if (CONFIG.staticDir && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(req, res, url)
    res.writeHead(404); return res.end()
  }
  try { json(res, 200, await fn(req, url, res)) }
  catch (e) {
    if (!e.status) logEvent('server-error', { path: url.pathname, error: String(e.stack || e).slice(0, 600) })
    json(res, e.status || 500, { error: e.status ? e.message : (e.shortMessage || e.message || 'Something went wrong.') })
  }
}
process.on('unhandledRejection', (e) => logEvent('unhandled', { error: String(e?.stack || e).slice(0, 600) }))
process.on('uncaughtException', (e) => logEvent('uncaught', { error: String(e?.stack || e).slice(0, 600) }))
server.listen(CONFIG.port, CONFIG.host, () => console.log(`EXPOSA engine on http://${CONFIG.host}:${CONFIG.port}${CONFIG.staticDir ? ' (serving site)' : ''}`))
