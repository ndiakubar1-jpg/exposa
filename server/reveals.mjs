// Live: wallets revealing their public key for the first time on Robinhood Chain (a transaction with nonce 0),
// plus every signing wallet. Reads new blocks every few seconds; keeps 24 h of per-minute counts.
import { CONFIG } from './config.mjs'
import { load, saveSoon } from './store.mjs'

const RPC = CONFIG.rpcUrls[0]
const S = load('reveals', { lastBlock: 0, minutes: {}, recent: [] }) // minutes: { minuteTs: [firstTimers, signers, txs] }
export const feedState = { error: null, at: 0 }

async function rpc(body) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  return r.json()
}

let busy = false
export async function pollReveals() {
  if (busy) return
  busy = true
  try {
    const head = parseInt((await rpc({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] })).result, 16)
    if (!S.lastBlock || head - S.lastBlock > 3000) S.lastBlock = head - 60 // after a long gap, restart near the head
    const to = Math.min(head, S.lastBlock + 400)
    for (let b = S.lastBlock + 1; b <= to; b += 40) {
      const nums = []; for (let n = b; n <= Math.min(to, b + 39); n++) nums.push(n)
      const res = await rpc(nums.map((n, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_getBlockByNumber', params: ['0x' + n.toString(16), true] })))
      for (const x of Array.isArray(res) ? res : []) {
        const blk = x.result; if (!blk) continue
        const t = parseInt(blk.timestamp, 16) * 1000, m = Math.floor(t / 60_000) * 60_000
        const row = (S.minutes[m] ||= [0, 0, 0]), signers = new Set()
        for (const tx of blk.transactions || []) {
          if (!tx.from || tx.type === '0x6a' || tx.type === '0x7e') continue // skip system / deposit transactions
          row[2]++; signers.add(tx.from)
          if (tx.nonce === '0x0') { row[0]++; S.recent.unshift({ from: tx.from, t, block: parseInt(blk.number, 16), tx: tx.hash }) }
        }
        row[1] += signers.size
      }
    }
    S.lastBlock = to; feedState.head = head
    S.recent.length = Math.min(S.recent.length, 30)
    const cut = Date.now() - 25 * 3600_000
    for (const k of Object.keys(S.minutes)) if (Number(k) < cut) delete S.minutes[k]
    feedState.error = null; feedState.at = Date.now()
    saveSoon('reveals', () => S, 10_000)
  } catch (e) { feedState.error = String(e.message || e) } finally { busy = false }
}

export function feedPublic() {
  const now = Date.now(), sum = (ms) => Object.entries(S.minutes).filter(([k]) => now - Number(k) < ms).reduce((a, [, v]) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0])
  const d = sum(24 * 3600_000), h = sum(3600_000)
  const hours = Object.keys(S.minutes).length ? Math.min(24, (now - Math.min(...Object.keys(S.minutes).map(Number))) / 3600_000) : 0
  return {
    revealed24h: d[0], txs24h: d[2], revealed1h: h[0], txs1h: h[2], coveredHours: +hours.toFixed(1),
    recent: S.recent.slice(0, 12).map((r) => ({ who: r.from.slice(0, 6) + '…' + r.from.slice(-4), t: r.t, tx: r.tx })),
  }
}
