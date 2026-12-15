// Robinhood Chain access: providers with retry and fail-over, Multicall3, ABIs.
import dns from 'node:dns'
import { JsonRpcProvider, Contract, Interface } from 'ethers'
import { CONFIG, ADDR } from './config.mjs'

dns.setDefaultResultOrder('ipv4first') // some networks hang on IPv6 to the public RPC

const providers = CONFIG.rpcUrls.map((url) => ({ url, p: new JsonRpcProvider(url, CONFIG.chainId, { staticNetwork: true, batchMaxCount: 20 }), coolUntil: 0, fails: 0 }))
export const health = { recentFailures: 0, block: 0, errors: {} }

export function provider() {
  const now = Date.now()
  return (providers.find((x) => x.coolUntil < now) || providers[0]).p
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function rpc(fn, tries = 4) {
  let last
  for (let i = 0; i < tries; i++) {
    const now = Date.now()
    const entry = providers.find((x) => x.coolUntil < now) || providers[i % providers.length]
    try {
      const out = await fn(entry.p)
      entry.fails = 0
      return out
    } catch (e) {
      last = e
      // a revert is an answer, not an outage
      if (e?.code === 'CALL_EXCEPTION') throw e
      entry.fails++
      health.recentFailures++
      if (entry.fails >= 3) entry.coolUntil = Date.now() + 30_000
      await sleep(400 * (i + 1))
    }
  }
  throw last
}
setInterval(() => { health.recentFailures = Math.max(0, health.recentFailures - 1) }, 60_000).unref()

export function rpcHealth() {
  const now = Date.now()
  return { urls: providers.length, coolingMs: Math.max(0, ...providers.map((x) => x.coolUntil - now)), recentFailures: health.recentFailures }
}

export const ERC20 = new Interface([
  'function balanceOf(address) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function name() view returns (string)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function transfer(address,uint256) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
])
export const PONS_FACTORY = new Interface([
  'event TokenLaunched(address indexed token, address indexed curve, address indexed deployer, address pairToken, uint256 launchConfigId, uint256 graduationThreshold)',
])
export const PONS_CURVE = new Interface([
  'function buy(uint256 quoteIn, uint256 minTokensOut, address recipient) payable returns (uint256 tokensOut)',
  'function sell(uint256 tokensIn, uint256 minQuoteOut, address recipient) returns (uint256 quoteOut)',
  'function getReserves() view returns (uint256 quoteReserve, uint256 tokenReserve)',
  'function graduated() view returns (bool)',
  'function feeBps() view returns (uint256)',
  'function creatorTaxBps() view returns (uint256)',
  'function isNativeQuote() view returns (bool)',
  'function token() view returns (address)',
  'event CurveBuy(address indexed buyer, address indexed recipient, uint256 quoteIn, uint256 tokensOut, uint256 fee, uint256 tax)',
  'event CurveSell(address indexed seller, address indexed recipient, uint256 tokensIn, uint256 quoteOut, uint256 fee, uint256 tax)',
])
export const QUOTER = new Interface([
  'function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)',
  'function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)',
])
export const ROUTER = new Interface([
  'function exactInput((bytes path,address recipient,uint256 amountIn,uint256 amountOutMinimum)) payable returns (uint256 amountOut)',
  'function unwrapWETH9(uint256 amountMinimum, address recipient) payable',
  'function multicall(uint256 deadline, bytes[] data) payable returns (bytes[])',
])
const MULTI = new Interface([
  'function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])',
  'function getEthBalance(address) view returns (uint256)',
])

export const TOPIC = {
  launched: PONS_FACTORY.getEvent('TokenLaunched').topicHash,
  buy: PONS_CURVE.getEvent('CurveBuy').topicHash,
  sell: PONS_CURVE.getEvent('CurveSell').topicHash,
}

/** calls: [{ target, iface, fn, args }] -> decoded results (null when a call failed). */
export async function multicall(calls, chunk = 300) {
  const out = []
  for (let i = 0; i < calls.length; i += chunk) {
    const part = calls.slice(i, i + chunk)
    const data = MULTI.encodeFunctionData('aggregate3', [part.map((c) => ({ target: c.target, allowFailure: true, callData: (c.iface || MULTI).encodeFunctionData(c.fn, c.args || []) }))])
    const raw = await rpc((p) => p.call({ to: ADDR.multicall, data }))
    const [res] = MULTI.decodeFunctionResult('aggregate3', raw)
    res.forEach((r, k) => {
      const c = part[k]
      if (!r.success || r.returnData === '0x') return out.push(null)
      try { const d = (c.iface || MULTI).decodeFunctionResult(c.fn, r.returnData); out.push(d.length === 1 ? d[0] : d) } catch { out.push(null) }
    })
  }
  return out
}
export const ethBalanceCall = (addr) => ({ target: ADDR.multicall, iface: MULTI, fn: 'getEthBalance', args: [addr] })

/** eth_call that the quoter answers by reverting internally; ethers' staticCall handles it. */
export async function staticCall(to, iface, fn, args) {
  const data = iface.encodeFunctionData(fn, args)
  const raw = await rpc((p) => p.call({ to, data }))
  return iface.decodeFunctionResult(fn, raw)
}

export const blockNumber = async () => { const b = await rpc((p) => p.getBlockNumber()); health.block = b; return b }
export const contract = (addr, iface) => new Contract(addr, iface, provider())
