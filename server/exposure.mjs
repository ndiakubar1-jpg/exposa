// Quantum exposure scan (engine ported from Frostkey's /api/scan, plus EXPOSA's dollar values).
// EVM: an EOA's public key is recoverable from any transaction it signed (nonce > 0) on ANY EVM chain; a large
// quantum computer running Shor's algorithm could then derive the private key. Never-signed = only a hash is public.
// Bitcoin: spending from an address (or any Taproot address) reveals the key.
// Read-only: public RPCs / block explorers. Nothing is signed, nothing is stored per address.
import { CONFIG } from './config.mjs'
import { prices } from './prices.mjs'

const CHAINS = [
  { key: 'robinhood', id: 4663, name: 'Robinhood Chain', rpc: CONFIG.rpcUrls[0], explorer: 'https://explorer.mainnet.chain.robinhood.com/address/', stables: [['USDG', '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168', 6]] },
  { key: 'ethereum', id: 1, name: 'Ethereum', rpc: process.env.RPC_ETH || 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io/address/', stables: [['USDC', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6], ['USDT', '0xdAC17F958D2ee523a2206206994597C13D831ec7', 6]] },
  { key: 'base', id: 8453, name: 'Base', rpc: process.env.RPC_BASE || 'https://base-rpc.publicnode.com', explorer: 'https://basescan.org/address/', stables: [['USDC', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 6]] },
  { key: 'arbitrum', id: 42161, name: 'Arbitrum', rpc: process.env.RPC_ARB || 'https://arbitrum-one-rpc.publicnode.com', explorer: 'https://arbiscan.io/address/', stables: [['USDC', '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', 6]] },
]
export const BTC_RE = /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/
export const EVM_RE = /^0x[0-9a-fA-F]{40}$/
const pad = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// one JSON-RPC batch, retried 3x (Frostkey retries every call; public RPCs drop requests now and then)
async function batch(rpc, calls) {
  let err
  for (let n = 0; n < 3; n++) {
    try {
      const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c[0], params: c[1] }))), signal: AbortSignal.timeout(8000) })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const j = await r.json(), out = []
      for (const x of Array.isArray(j) ? j : [j]) out[x.id] = x.error ? null : x.result
      if (out[0] == null) throw new Error('no answer')
      return out
    } catch (e) { err = e; await sleep(300 * (n + 1)) }
  }
  throw err
}

async function chainView(ch, address) {
  const base = { key: ch.key, name: ch.name, chainId: ch.id, explorer: ch.explorer + address }
  try {
    const r = await batch(ch.rpc, [['eth_getTransactionCount', [address, 'latest']], ['eth_getBalance', [address, 'latest']], ['eth_getCode', [address, 'latest']],
      ...ch.stables.map(([, t]) => ['eth_call', [{ to: t, data: '0x70a08231' + pad(address) }, 'latest']])])
    const nonce = Number(BigInt(r[0])), eth = Number(BigInt(r[1] || '0x0')) / 1e18, code = (r[2] || '0x').toLowerCase()
    const kind = code === '0x' ? 'eoa' : code.startsWith('0xef0100') ? 'eoa-7702' : 'contract'
    const stables = ch.stables.map(([sym, , dec], i) => ({ sym, amount: r[3 + i] && r[3 + i] !== '0x' ? Number(BigInt(r[3 + i])) / 10 ** dec : 0 })).filter((s) => s.amount >= 0.01)
    const ethUsd = prices.ETH ? eth * prices.ETH.mid : null
    const usd = (ethUsd || 0) + stables.reduce((a, s) => a + s.amount, 0)
    return { ...base, ok: true, nonce, kind, exposed: kind !== 'contract' && nonce > 0, contract: kind === 'contract', eth: +eth.toFixed(6), ethUsd: ethUsd == null ? null : +ethUsd.toFixed(2), stables, usd: +usd.toFixed(2) }
  } catch (e) { return { ...base, ok: false, error: 'did not answer right now' } }
}

async function evm(address) {
  const chains = await Promise.all(CHAINS.map((c) => chainView(c, address)))
  const read = chains.filter((c) => c.ok), down = chains.filter((c) => !c.ok)
  const signedOn = read.filter((c) => c.exposed).map((c) => c.name)
  const txs = read.reduce((a, c) => a + (c.contract ? 0 : c.nonce), 0)
  const totalUsd = +read.reduce((a, c) => a + c.usd, 0).toFixed(2)
  // Frostkey verdict order: exposed beats contract beats clean; a clean result needs every chain to answer
  const verdict = !read.length ? 'unknown' : signedOn.length ? 'exposed' : read.some((c) => c.contract) ? 'contract' : down.length ? 'unknown' : 'hidden'
  let status = verdict, label, why
  if (verdict === 'exposed' && totalUsd < 1) status = 'exposed-empty'
  if (status === 'exposed') { label = 'EXPOSED'; why = `public key revealed by ${txs.toLocaleString('en-US')} signed transaction${txs > 1 ? 's' : ''} on ${signedOn.join(', ')}` }
  else if (status === 'exposed-empty') { label = 'EXPOSED · EMPTY'; why = `public key revealed on ${signedOn.join(', ')}, but almost nothing is left in it` }
  else if (status === 'contract') { label = 'SMART WALLET'; why = 'a contract wallet: its safety depends on the keys of the signers behind it' }
  else if (status === 'hidden') { label = 'HIDDEN'; why = 'never signed a transaction: only a hash of the key is on chain' }
  else { label = 'NOT SURE'; why = 'some chains did not answer, so this is not a clean result yet' }
  const notes = []
  if (verdict === 'exposed') notes.push("This address has signed at least one transaction, so its ECDSA public key can be recovered from public chain data. A future quantum computer running Shor's algorithm could derive the private key from it.")
  if (verdict === 'hidden') notes.push('No outgoing transaction on the chains checked. The key can still be exposed by off-chain signatures (permits, logins, signed messages) or by activity on other chains.')
  if (verdict === 'contract') notes.push(`A contract on ${read.filter((c) => c.contract).map((c) => c.name).join(', ')}: no private key of its own. Scan the owners or signers that control it.`)
  if (read.some((c) => c.kind === 'eoa-7702')) notes.push('EIP-7702 delegation found: the account runs contract code, but its original ECDSA key can still sign for it.')
  if (down.length) notes.push(`${down.map((c) => c.name).join(', ')} did not answer. ${verdict === 'unknown' ? 'Scan again in a moment for a clean result.' : 'The verdict is already certain from the chains that answered.'}`)
  return { type: 'evm', address, verdict, status, label, why, notes, signedOn, txs, totalUsd, atRiskUsd: status === 'exposed' ? totalUsd : 0, chains, checked: read.length }
}

// Bitcoin (from Frostkey): blockstream, then mempool.space as a fallback
let btcPx = { at: 0, v: null }
async function btcUsd() {
  if (Date.now() - btcPx.at < 5 * 60_000) return btcPx.v
  const SRC = [['https://api.coinbase.com/v2/prices/BTC-USD/spot', (j) => j.data?.amount], ['https://api.kraken.com/0/public/Ticker?pair=XBTUSD', (j) => Object.values(j.result || {})[0]?.c?.[0]], ['https://mempool.space/api/v1/prices', (j) => j.USD]]
  for (const [u, pick] of SRC) {
    try { const v = Number(pick(await (await fetch(u, { signal: AbortSignal.timeout(6000) })).json())); if (v > 0) { btcPx = { at: Date.now(), v }; return v } } catch {}
  }
  btcPx = { at: Date.now() - 4 * 60_000, v: btcPx.v } // retry in a minute
  return btcPx.v
}
async function btc(address) {
  let data, source = ''
  for (const base of ['https://blockstream.info/api', 'https://mempool.space/api']) {
    try { const r = await fetch(`${base}/address/${address}`, { signal: AbortSignal.timeout(7000) }); if (r.ok) { data = await r.json(); source = new URL(base).host; break } } catch {}
  }
  const script = address.startsWith('bc1p') ? 'P2TR (Taproot)' : address.startsWith('bc1q') ? (address.length > 50 ? 'P2WSH' : 'P2WPKH') : address.startsWith('3') ? 'P2SH' : 'P2PKH'
  const chain = { key: 'bitcoin', name: 'Bitcoin', explorer: 'https://mempool.space/address/' + address }
  if (!data) return { type: 'btc', address, verdict: 'unknown', status: 'unknown', label: 'NOT SURE', why: 'Bitcoin data sources did not answer, try again in a moment', script, notes: ['Bitcoin data sources did not answer. Try again later.'], signedOn: [], txs: 0, totalUsd: 0, atRiskUsd: 0, chains: [{ ...chain, ok: false, error: 'did not answer right now' }], checked: 0 }
  const st = data.chain_stats, spent = st.spent_txo_count, sat = st.funded_txo_sum - st.spent_txo_sum
  const taproot = script.startsWith('P2TR'), exposed = taproot ? st.tx_count > 0 : spent > 0
  const px = await btcUsd(), usd = px ? +((sat / 1e8) * px).toFixed(2) : 0
  const notes = [taproot ? 'Taproot addresses put the public key on chain directly, so any coins received are exposed by design.'
    : exposed ? 'Coins have been spent from this address, which revealed its public key. Any balance still here is reachable by a quantum attacker.'
      : 'Nothing has been spent from this address, so only its hash is public. Spend from it once and the key becomes visible.']
  if (exposed && sat > 0) notes.push('This address still holds a balance while its key is exposed (address reuse). Move it to a fresh address.')
  const status = exposed ? (usd >= 1 ? 'exposed' : 'exposed-empty') : 'hidden'
  const why = exposed ? (taproot ? 'Taproot address: the public key is in the address itself' : `public key revealed by ${spent.toLocaleString('en-US')} spent output${spent > 1 ? 's' : ''}`) : 'nothing spent yet: only a hash of the key is public'
  return { type: 'btc', address, verdict: exposed ? 'exposed' : 'hidden', status, label: status === 'exposed' ? 'EXPOSED' : status === 'exposed-empty' ? 'EXPOSED · EMPTY' : 'HIDDEN', why, script, source, notes,
    signedOn: exposed ? ['Bitcoin'] : [], txs: st.tx_count, spentOutputs: spent, totalUsd: usd, atRiskUsd: status === 'exposed' ? usd : 0,
    chains: [{ ...chain, ok: true, nonce: spent, kind: script, exposed, btc: sat / 1e8, usd }], checked: 1 }
}

const cache = new Map()
export async function exposure(address) {
  const k = address.toLowerCase(), hit = cache.get(k)
  if (hit && Date.now() - hit.at < 60_000) return hit.v
  const v = { ...(EVM_RE.test(address) ? await evm(address) : await btc(address)), at: Date.now() }
  if (v.verdict !== 'unknown') { cache.set(k, { at: Date.now(), v }); if (cache.size > 2000) cache.delete(cache.keys().next().value) }
  return v
}
export const CHAIN_LIST = [...CHAINS.map(({ key, name }) => ({ key, name })), { key: 'bitcoin', name: 'Bitcoin' }]
