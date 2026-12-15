// EXPOSA end-to-end check against a running engine:  E2E_URL=http://127.0.0.1:5443 E2E_PW=... node scripts/e2e.mjs
// Read-only on chain: nothing is signed or sent. Token flows use an existing Pons token (TEST_CA) on a throwaway data dir.
const BASE = (process.env.E2E_URL || 'http://127.0.0.1:5443').replace(/\/$/, '')
const PW = process.env.E2E_PW || 'test'
const TEST_CA = process.env.TEST_CA || '0x0A232614Fae63F364edec7E2a4Dff1D88B220C48'
const TEST_DEV = process.env.TEST_DEV || '0xdbbe7bfd373ac1ea53e3a2db7cfbb2b13ff29bbe'
const TEST_BURN_TX = process.env.TEST_BURN_TX || '0x16f0fd6b7fc813e7207f3e43a65e6b8f43fd0eff96e3e6d8302087e6cf7c08cb'
const ip = () => '10.0.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250)
let pass = 0, fail = 0; const fails = []
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ✓', name, extra) } else { fail++; fails.push(name); console.log('  ✗', name, extra) } }
async function req(method, path, { body, session, headers = {}, raw } = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'x-real-ip': headers['x-real-ip'] || ip(), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(session ? { 'x-studio-session': session } : {}), ...headers }, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(60_000) })
  const ct = r.headers.get('content-type') || ''
  const data = ct.includes('json') ? await r.json().catch(() => null) : ct.startsWith('image') ? Buffer.from(await r.arrayBuffer()) : await r.text()
  return { status: r.status, ct, data, headers: r.headers }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('EXPOSA e2e →', BASE)
console.log('\n[site + app shell]')
{ const r = await req('GET', '/'); ok('home page', r.status === 200 && /EXPOSA/.test(r.data)) }
{ const r = await req('GET', '/manifest.webmanifest'); ok('manifest type', r.status === 200 && /manifest\+json/.test(r.ct), r.ct) }
{ const sw = (await req('GET', '/sw.js')).data; const shell = [...(sw.match(/const SHELL = \[([^\]]*)\]/)?.[1] || '').matchAll(/'([^']*)'/g)].map((m) => m[1])
  const bad = []; for (const u of shell) { const r = await req('GET', u); if (r.status !== 200) bad.push(u + ' ' + r.status) }
  ok('every app-shell file is served (install would fail otherwise)', bad.length === 0, bad.join(', ') || shell.length + ' files') }
{ const r = await req('GET', '/studio'); ok('studio page', r.status === 200 && /Studio/.test(r.data)) }
{ const r = await req('GET', '/assets/qr.json'); ok('install QR points at the live domain', r.status === 200 && /exposa\.xyz/.test(r.data.url || ''), r.data?.url) }

console.log('\n[live data]')
{ const r = await req('GET', '/api/health'); ok('health', r.status === 200 && r.data.ok, 'block ' + r.data?.block + ' · feed ' + (r.data?.feedAt ? Math.round((Date.now() - r.data.feedAt) / 1000) + 's ago' : 'never')) }
let st = (await req('GET', '/api/state')).data
ok('state has feed, scans, token, site', st && st.feed && st.scans && st.token && st.site)
{ let f = (await req('GET', '/api/feed')).data; for (let i = 0; i < 6 && !f.recent?.length; i++) { await sleep(5000); f = (await req('GET', '/api/feed')).data }
  ok('live feed sees first-time signers', f.recent?.length > 0 && f.txs24h > 0, `${f.revealed24h} keys · ${f.txs24h} txs`) }

console.log('\n[scanner]')
const scans0 = st.scans.wallets
const cases = [
  ['EVM exposed (vitalik.eth)', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', (v) => v.status === 'exposed' && v.totalUsd > 0 && v.chains.length === 4],
  ['EVM contract (Pons router)', '0x65050A9b7E5075A2bA5cED7b1b64EE66262c40Dc', (v) => v.status === 'contract'],
  ['EVM never signed', '0x' + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, '0')).join(''), (v) => v.status === 'hidden'],
  ['lowercase address accepted', '0xd8da6bf26964af9d7eed9e03e53415d37aa96045', (v) => v.status === 'exposed'],
  ['BTC spent P2WSH (whale)', 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97', (v) => v.type === 'btc' && v.status === 'exposed' && v.totalUsd > 1e6],
  ['BTC never spent P2PKH (genesis)', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', (v) => v.type === 'btc' && v.status === 'hidden'],
  ['BTC Taproot', 'bc1pxwww0ct9ue7e8tdnlmug5m2tamfn7q06sahstg39ys4c9f3340qqxrdu9k', (v) => v.type === 'btc' && /exposed/.test(v.status)],
]
for (const [name, a, check] of cases) { const r = await req('GET', '/api/scan?address=' + a); ok(name, r.status === 200 && check(r.data), r.status === 200 ? `${r.data.label} $${r.data.totalUsd}` : r.data?.error) }
for (const bad of ['hello', '0x123', '0xZZ8dA6BF26964aF9D7eEd9e03E53415D37aA96045', '']) { const r = await req('GET', '/api/scan?address=' + encodeURIComponent(bad)); ok(`bad input "${bad}" → 400 with a message`, r.status === 400 && r.data?.error) }
{ st = (await req('GET', '/api/state')).data; ok('scan counter counts unique wallets', st.scans.wallets > scans0, `${scans0} → ${st.scans.wallets}`) }
{ const one = ip(); let last; for (let i = 0; i < 22; i++) last = await req('GET', '/api/scan?address=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', { headers: { 'x-real-ip': one } }); ok('rate limit per visitor (20/min)', last.status === 429) }
{ const r = await req('GET', '/api/scan?address=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'); ok('other visitors unaffected by one visitor\'s limit', r.status === 200) }

console.log('\n[share cards]')
{ const r = await req('GET', '/api/card/x/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045.png'); ok('EVM card png', r.status === 200 && /image\/png/.test(r.ct) && r.data.length > 20000, r.data.length + ' bytes') }
{ const r = await req('GET', '/api/card/x/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa.png'); ok('BTC card png', r.status === 200 && /image\/png/.test(r.ct)) }
{ const r = await req('GET', '/x/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'); ok('share page has og:image + redirect', r.status === 200 && /og:image/.test(r.data) && /\?scan=/.test(r.data)) }
{ const r = await req('GET', '/x/notanaddressatallxxxxxxxxxxxxx'); ok('share page rejects junk', r.status === 404 || r.status === 400, String(r.status)) }
{ const r = await req('GET', '/%E0%A4%A'); ok('broken %-escape → 400, engine stays up', r.status === 400 || r.status === 404, String(r.status)) }
{ const r = await req('GET', '/api/health'); ok('engine still alive after junk requests', r.status === 200) }

console.log('\n[errors]')
{ const r = await req('GET', '/api/nope'); ok('unknown api → 404', r.status === 404) }
{ const r = await req('POST', '/api/studio/login', { raw: '{bad json', headers: { 'content-type': 'application/json' } }); ok('bad JSON → 400', r.status === 400, String(r.status)) }
{ const r = await req('POST', '/api/buy/quote', { body: { usd: 5, from: TEST_DEV } }); ok('buy before launch → clear message', r.status >= 400 && r.data?.error, r.data?.error) }

if (process.env.E2E_PUBLIC_ONLY) { console.log(`\n${pass} passed, ${fail} failed (public checks only)${fail ? ': ' + fails.join(' | ') : ''}`); process.exit(fail ? 1 : 0) }
console.log('\n[studio]')
{ const r = await req('POST', '/api/studio/login', { body: { password: 'wrong' } }); ok('wrong password → 401', r.status === 401) }
{ const r = await req('GET', '/api/studio/state'); ok('studio needs a session', r.status === 401) }
const login = await req('POST', '/api/studio/login', { body: { password: PW } }); const S = login.data?.session
ok('login', login.status === 200 && S)
{ const r = await req('GET', '/api/studio/state', { session: S }); ok('studio state', r.status === 200 && 'tokenAddress' in r.data && r.data.feed) }
{ const r = await req('POST', '/api/studio/settings', { session: S, body: { tokenAddress: '0x1234' } }); ok('bad CA refused', r.status === 400, r.data?.error) }
{ const r = await req('POST', '/api/studio/settings', { session: S, body: { launchAt: 'not a date' } }); ok('bad launch time refused', r.status === 400) }
const when = new Date(Date.now() + 3 * 3600_000).toISOString()
{ const r = await req('POST', '/api/studio/settings', { session: S, body: { launchAt: when } }); ok('launch countdown saved', r.status === 200 && r.data.launchAt > Date.now()) }
{ const s2 = (await req('GET', '/api/state')).data; ok('site sees the countdown', s2.site.launchAt > Date.now()) }
{ const r = await req('POST', '/api/studio/settings', { session: S, body: { tokenAddress: TEST_CA } }); ok('CA saved', r.status === 200 && String(r.data.tokenAddress).toLowerCase() === TEST_CA.toLowerCase(), r.data?.error || '') }
{ const s2 = (await req('GET', '/api/state')).data; ok('site shows the CA + buy link', s2.token.live && s2.token.ca && /ponsfamily/.test(s2.token.buy), s2.token.buy); ok('curve status read', s2.token.curve && 'graduated' in s2.token.curve, JSON.stringify(s2.token.curve)) }
{ const r = await req('POST', '/api/buy/quote', { body: { usd: 5, from: TEST_DEV } }); ok('buy quote builds a Pons buy for the visitor', r.status === 200 && /^0x65050a9b/i.test(r.data.to) && r.data.data?.startsWith('0x4d819a2a') && BigInt(r.data.value) > 0n && Number(r.data.tokens) > 0 && Number(r.data.minTokens) < Number(r.data.tokens), r.status === 200 ? `${Number(r.data.tokens).toFixed(0)} tokens for ${r.data.eth} ETH` : r.data?.error) }
{ const r = await req('POST', '/api/buy/quote', { body: { usd: 5, from: 'nope' } }); ok('buy quote needs a wallet', r.status === 400) }
{ const r = await req('GET', '/api/studio/market', { session: S }); ok('studio market', r.status === 200 && r.data && (r.data.priceUsd > 0 || r.data.graduated), r.status === 200 ? `price $${r.data.priceUsd}` : r.data?.error) }
{ const r = await req('POST', '/api/studio/buyback/quote', { session: S, body: { usd: 5, from: TEST_DEV } }); ok('buyback quote sends the tokens to the dead address', r.status === 200 && /^0x65050a9b/i.test(r.data.to) && r.data.data.toLowerCase().includes('000000000000000000000000000000000000000000000000000000000000dead'), r.status === 200 ? 'ok' : r.data?.error) }
{ const r = await req('POST', '/api/studio/burn-check', { session: S, body: { from: TEST_DEV, amount: '1000000000000000000' } }); ok('burn pre-check runs on the server', r.status === 200 && 'ok' in r.data, JSON.stringify(r.data).slice(0, 120)) }
{ const r = await req('POST', '/api/studio/burn', { session: S, body: { tx: TEST_BURN_TX } }); ok('real burn tx verified + listed', r.status === 200 && Number(r.data.burned) > 0, r.status === 200 ? `${Number(r.data.burned).toFixed(0)} burned` : r.data?.error) }
{ const r = await req('POST', '/api/studio/burn', { session: S, body: { tx: TEST_BURN_TX } }); ok('same burn not listed twice', r.status >= 400 || r.data.duplicate === true, r.data?.error || JSON.stringify(r.data).slice(0, 80)) }
{ const r = await req('POST', '/api/studio/burn', { session: S, body: { tx: '0x' + '1'.repeat(64) } }); ok('fake burn tx refused', r.status >= 400, r.data?.error) }
{ const r = await req('POST', '/api/studio/buyback/record', { session: S, body: { tx: TEST_BURN_TX } }); ok('non-buyback tx refused as buyback', r.status >= 400, r.data?.error) }
{ const t = (await req('GET', '/api/token')).data; ok('burn shows on the public token block', t.burns?.length >= 1 && Number(t.totals?.burned) > 0, `${t.burns?.length} burns`) }
{ const r = await req('POST', '/api/studio/log', { session: S, body: { step: 'e2e', error: 'test entry' } }); ok('panel error log', r.status === 200) }
{ const r = await req('POST', '/api/studio/settings', { session: S, body: { tokenAddress: '', launchAt: '' } }); ok('CA + countdown cleared', r.status === 200 && !r.data.tokenAddress && !r.data.launchAt) }
{ const s2 = (await req('GET', '/api/state')).data; ok('site back to "coming soon"', !s2.token.live && !s2.site.launchAt) }
{ const t = (await req('GET', '/api/token')).data; ok('old token burns hidden after the CA is cleared', !(t.burns || []).length, `${(t.burns || []).length} burns`) }
await req('POST', '/api/studio/logout', { session: S })
{ const r = await req('GET', '/api/studio/state', { session: S }); ok('logout ends the session', r.status === 401) }

console.log(`\n${pass} passed, ${fail} failed${fail ? ': ' + fails.join(' | ') : ''}`)
process.exitCode = fail ? 1 : 0
