// EXPOSA engine configuration. Every value can be overridden with an env var (or server/.env).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const envFile = path.join(here, '.env')
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
  }
}
const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k])
const num = (k, d) => Number(env(k, d))

export const CONFIG = {
  port: num('PORT', 5442),
  host: env('HOST', '127.0.0.1'),
  dataDir: path.resolve(here, env('DATA_DIR', './data')),
  staticDir: env('STATIC_DIR', '') ? path.resolve(process.cwd(), env('STATIC_DIR', '')) : '',
  domain: env('SITE_DOMAIN', 'exposa.xyz'),

  rpcUrls: env('RPC_URLS', 'https://rpc.mainnet.chain.robinhood.com').split(',').map((s) => s.trim()).filter(Boolean),
  chainId: 4663,
  explorer: env('EXPLORER', 'https://robinhoodchain.blockscout.com'),
  blockMs: 100, // Robinhood Chain makes a block about every 0.1 s

  // our token: set from /studio after launch
  tokenAddress: env('TOKEN_ADDRESS', ''),
  tokenSymbol: env('TOKEN_SYMBOL', 'EXPOSA'),
  studioPassword: env('STUDIO_PASSWORD', ''),

  // the note under the score; without a key a plain template note is written
  anthropicKey: env('ANTHROPIC_API_KEY', ''),
  noteModel: env('NOTE_MODEL', 'claude-haiku-5-5'),

  // loops
  pricesEveryMs: num('PRICES_EVERY_MS', 60_000),
  scanEveryMs: num('SCAN_EVERY_MS', 60_000),
  picksEveryMs: num('PICKS_EVERY_MS', 15 * 60_000),
  backfillHours: num('BACKFILL_HOURS', 24),

  dreamUsd: num('DREAM_USD', 100), // each NOVA pick gets this much paper money
}

// Robinhood Chain contracts (verified on chain: QuoterV2.factory() and SwapRouter02.factory() both
// return the Uniswap v3 factory below; Pons v2 from docs.ponsfamily.com/v2#contracts).
export const ADDR = {
  multicall: '0xcA11bde05977b3631167028862bE2a173976CA11',
  v3Factory: '0x1f7d7550B1b028f7571E69A784071F0205FD2EfA',
  quoter: '0x33e885ed0ec9bf04ecfb19341582aadcb4c8a9e7',
  router: '0xcaf681a66d020601342297493863e78c959e5cb2',
  weth: '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73',
  usdg: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',
  ponsFactory: '0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e',
  dead: '0x000000000000000000000000000000000000dEaD',
}

// Anchors: stock tokens, ETFs and USDG. All priced against USDG.
export const SAFE = [
  { sym: 'SPY', name: 'S&P 500 ETF', token: '0x117cc2133c37B721F49dE2A7a74833232B3B4C0C', decimals: 18 },
  { sym: 'QQQ', name: 'Nasdaq-100 ETF', token: '0xD5f3879160bc7c32ebb4dC785F8a4F505888de68', decimals: 18 },
  { sym: 'AAPL', name: 'Apple', token: '0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9', decimals: 18 },
  { sym: 'NVDA', name: 'NVIDIA', token: '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC', decimals: 18 },
  { sym: 'TSLA', name: 'Tesla', token: '0x322F0929c4625eD5bAd873c95208D54E1c003b2d', decimals: 18 },
  { sym: 'USDG', name: 'Global Dollar', token: ADDR.usdg, decimals: 6 },
]
export const SAFE_BY_SYM = Object.fromEntries(SAFE.map((s) => [s.sym, s]))

// Picks: Pons tokens from the last 24 h, older than 1 h, still on their curve, risk under 30, no high flag.
export const PICKS = { maxAgeH: 24, minAgeH: 1, maxRisk: 30, count: 5 }
export const GAS_RESERVE_ETH = 0.0006

// normalise every address to its checksum form
import { getAddress } from 'ethers'
for (const k of Object.keys(ADDR)) ADDR[k] = getAddress(ADDR[k].toLowerCase())
for (const s of SAFE) s.token = getAddress(s.token.toLowerCase())
