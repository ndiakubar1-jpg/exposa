// Live prices for ETH and the stock tokens, quoted from their Uniswap v3 USDG pools (QuoterV2).
// ask = USDG paid per unit when buying ~$100, bid = USDG received per unit when selling ~$100.
import { solidityPacked, parseUnits, formatUnits, Interface } from 'ethers'
import { ADDR, SAFE, SAFE_BY_SYM, CONFIG } from './config.mjs'
import { QUOTER, staticCall, rpc, blockNumber } from './chain.mjs'
import { load, saveSoon } from './store.mjs'

const FEES = [100, 500, 3000, 10000]
const ASSETS = [{ sym: 'ETH', token: ADDR.weth, decimals: 18 }, ...SAFE.filter((s) => s.sym !== 'USDG')]
export const ASSET = Object.fromEntries([...ASSETS, SAFE_BY_SYM.USDG].map((a) => [a.sym, a]))

export const prices = { USDG: { mid: 1, ask: 1, bid: 1 } }
export let pricesAt = 0
const fees = load('fees', {}) // sym -> best fee tier against USDG
const hist = load('price-hist', {}) // sym -> [[t, mid]]

const quoteSingle = async (tokenIn, tokenOut, amountIn, fee, blockTag) => {
  if (blockTag) {
    const data = QUOTER.encodeFunctionData('quoteExactInputSingle', [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0 }])
    const raw = await rpc((p) => p.call({ to: ADDR.quoter, data, blockTag }))
    return QUOTER.decodeFunctionResult('quoteExactInputSingle', raw)[0]
  }
  return (await staticCall(ADDR.quoter, QUOTER, 'quoteExactInputSingle', [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0 }]))[0]
}

async function bestFee(a) {
  let best = null, bestOut = 0n
  for (const fee of FEES) {
    try { const out = await quoteSingle(ADDR.usdg, a.token, parseUnits('100', 6), fee); if (out > bestOut) { bestOut = out; best = fee } } catch {}
  }
  return best
}

async function priceOf(a, blockTag) {
  const fee = fees[a.sym]
  const usdIn = parseUnits('100', 6)
  const got = await quoteSingle(ADDR.usdg, a.token, usdIn, fee, blockTag)
  const units = Number(formatUnits(got, a.decimals))
  const ask = 100 / units
  const sellAmt = parseUnits((100 / ask).toFixed(Math.min(12, a.decimals)), a.decimals)
  const back = await quoteSingle(a.token, ADDR.usdg, sellAmt, fee, blockTag)
  const bid = Number(formatUnits(back, 6)) / Number(formatUnits(sellAmt, a.decimals))
  return { ask, bid, mid: (ask + bid) / 2 }
}

export async function refreshPrices() {
  for (const a of ASSETS) {
    try {
      if (!fees[a.sym]) { fees[a.sym] = await bestFee(a); saveSoon('fees', () => fees) }
      if (!fees[a.sym]) continue
      prices[a.sym] = await priceOf(a)
      const h = (hist[a.sym] ||= [])
      const now = Date.now()
      if (!h.length || now - h[h.length - 1][0] > 55_000) h.push([now, prices[a.sym].mid])
      while (h.length && now - h[0][0] > 26 * 3600_000) h.shift()
    } catch (e) { console.error('price', a.sym, e.shortMessage || e.message) }
  }
  pricesAt = Date.now()
  saveSoon('price-hist', () => hist)
}

/** Seed a 24 h-old price from the pool's Swap logs (the public RPC keeps logs, not old state). */
const POOLS = new Interface(['function getPool(address,address,uint24) view returns (address)', 'event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)'])
export async function seedHistory() {
  try {
    const head = await blockNumber()
    const back = head - Math.round((24 * 3600_000) / CONFIG.blockMs)
    for (const a of ASSETS) {
      const h = (hist[a.sym] ||= [])
      if ((h.length && Date.now() - h[0][0] > 23 * 3600_000) || !fees[a.sym]) continue
      try {
        const pool = (await staticCall(ADDR.v3Factory, POOLS, 'getPool', [a.token, ADDR.usdg, fees[a.sym]]))[0]
        let logs = []
        for (const w of [3000, 20000, 60000]) { logs = await rpc((p) => p.getLogs({ address: pool, fromBlock: back - w, toBlock: back + w, topics: [POOLS.getEvent('Swap').topicHash] })); if (logs.length) break }
        if (!logs.length) continue
        const l = logs[Math.floor(logs.length / 2)]
        const sq = Number(POOLS.parseLog(l).args.sqrtPriceX96) / 2 ** 96
        const raw = sq * sq // token1 per token0, in base units
        const tokenIs0 = a.token.toLowerCase() < ADDR.usdg.toLowerCase()
        const px = tokenIs0 ? raw * 10 ** (a.decimals - 6) : (1 / raw) * 10 ** (a.decimals - 6)
        const t = Date.now() - ((head - l.blockNumber) * CONFIG.blockMs)
        if (px > 0 && Number.isFinite(px)) h.unshift([t, px])
      } catch (e) { console.error('seed', a.sym, e.shortMessage || e.message) }
    }
    saveSoon('price-hist', () => hist)
  } catch {}
}

/** % move over 24 h (null until there is a price from about a day ago). */
export function move24(sym) {
  const h = hist[sym], now = prices[sym]?.mid
  if (!h?.length || !now) return null
  const target = Date.now() - 24 * 3600_000
  let old = null
  for (const [t, m] of h) { if (t <= target + 30 * 60_000) old = m; else break }
  if (old == null) return null
  return ((now - old) / old) * 100
}

// ---------- routes for trades ----------
const leg = (sym) => ({ token: ASSET[sym].token, fee: fees[sym] })
/** Uniswap path between ETH / stock tokens / USDG, always through USDG. */
export function pathFor(from, to) {
  const toks = [], fs = []
  if (from !== 'USDG') { toks.push(leg(from).token); fs.push(leg(from).fee) }
  toks.push(ADDR.usdg)
  if (to !== 'USDG') { fs.push(leg(to).fee); toks.push(leg(to).token) }
  if (fs.some((f) => !f)) throw new Error(`no pool for ${from} → ${to}`)
  const types = [], vals = []
  toks.forEach((t, i) => { types.push('address'); vals.push(t); if (i < fs.length) { types.push('uint24'); vals.push(fs[i]) } })
  return solidityPacked(types, vals)
}
export const feeOf = (sym) => (sym === 'USDG' ? 0 : (fees[sym] || 3000) / 1e6)
