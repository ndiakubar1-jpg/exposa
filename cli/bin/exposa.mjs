#!/usr/bin/env node
// exposa: quantum exposure scan for any EVM or Bitcoin address, from your terminal.
// Read-only. It asks the EXPOSA API (https://exposa.xyz) and prints the answer. No keys, no signatures, no dependencies.
const API = (process.env.EXPOSA_API || 'https://exposa.xyz').replace(/\/$/, '')
const WHALE = 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97'
const args = process.argv.slice(2), json = args.includes('--json'), cmd = args.find((a) => !a.startsWith('-'))
const tty = process.stdout.isTTY && !process.env.NO_COLOR
const c = (n, s) => (tty ? `\x1b[${n}m${s}\x1b[0m` : s)
const orange = (s) => c('38;2;255;122;61', s), mint = (s) => c('38;2;143;227;176', s), dim = (s) => c('2', s), bold = (s) => c('1', s)
const usd = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 })
const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : Math.round(s / 3600) + 'h ago' }

async function get(path) {
  const r = await fetch(API + path, { headers: { 'user-agent': 'exposa-cli' }, signal: AbortSignal.timeout(30_000) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`)
  return j
}

function help() {
  console.log(`${bold('exposa')} ${dim('· is this wallet exposed to a quantum computer?')}

  npx exposa-cli <address>          scan an EVM (0x…) or Bitcoin (1…, 3…, bc1…) address
  npx exposa-cli <address> --json   the raw result, for scripts
  npx exposa-cli feed               first-time signers on Robinhood Chain, live
  npx exposa-cli whale              the largest exposed address we checked

  ${dim('Read-only. Nothing to sign, nothing to connect. Data: public RPCs via ' + API)}`)
}

async function scan(addr) {
  const v = await get('/api/scan?address=' + encodeURIComponent(addr))
  if (json) return console.log(JSON.stringify(v, null, 2))
  const col = v.status === 'exposed' ? orange : v.status === 'hidden' ? mint : (s) => s
  console.log()
  console.log('  ' + col(bold(v.label)) + (v.status === 'exposed' ? '  ' + orange(bold(usd(v.atRiskUsd))) + dim(' behind a public key') : ''))
  console.log('  ' + v.why)
  console.log('  ' + dim(v.address) + '\n')
  for (const ch of v.chains) {
    const state = !ch.ok ? dim(ch.error) : v.type === 'btc' ? (ch.exposed ? orange(ch.kind + ' · key public') : mint(ch.kind + ' · nothing spent')) : ch.contract ? 'contract' : ch.nonce > 0 ? orange(`signed ${ch.nonce.toLocaleString('en-US')}×`) : mint('never signed')
    console.log('  ' + ch.name.padEnd(17) + state.padEnd(tty ? 40 : 28) + (ch.ok ? usd(ch.usd || 0).padStart(12) : ''))
  }
  if (v.notes?.length) { console.log(); for (const n of v.notes) console.log('  ' + dim('· ' + n)) }
  const todo = v.status === 'exposed' ? ['Make a fresh wallet, seed on paper', "Move long-term funds there, don't sign with it", 'Keep this one for daily trades']
    : v.status === 'hidden' ? ["Keep it that way: don't sign with it", 'Use another wallet for trading', 'Rescan if it ever sends']
      : v.status === 'contract' ? ['Find the signers on the explorer', 'Scan each one with exposa', 'Rotate the exposed ones'] : ['Scan again in a moment']
  console.log('\n  ' + bold('What to do'))
  todo.forEach((t, i) => console.log(`  ${i + 1}. ${t}`))
  console.log('\n  ' + dim('Share: ' + API + '/x/' + v.address) + '\n')
}

async function feed() {
  const f = await get('/api/feed')
  if (json) return console.log(JSON.stringify(f, null, 2))
  console.log(`\n  ${bold('Keys going public on Robinhood Chain')}  ${dim(`${f.revealed24h.toLocaleString('en-US')} first signatures · ${f.txs24h.toLocaleString('en-US')} txs in 24 h`)}\n`)
  for (const r of f.recent) console.log('  ' + dim(ago(r.t).padEnd(9)) + r.who.padEnd(16) + dim('https://explorer.mainnet.chain.robinhood.com/tx/' + r.tx))
  console.log()
}

;(async () => {
  try {
    if (!cmd || cmd === 'help' || args.includes('-h') || args.includes('--help')) return help()
    if (cmd === 'feed') return await feed()
    if (cmd === 'whale') return await scan(WHALE)
    if (/^0x[0-9a-fA-F]{40}$/.test(cmd) || /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(cmd)) return await scan(cmd)
    console.error(orange('Not an address: ') + cmd + '\n'); help(); process.exitCode = 1
  } catch (e) { console.error(orange('exposa: ') + (e.name === 'TimeoutError' ? 'the API took too long, try again' : e.message)); process.exitCode = 1 }
})()
