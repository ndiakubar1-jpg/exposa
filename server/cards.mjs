// Share card for a scan (1200x630 PNG): /x/<address> shows it on X / Telegram. Vantyx palette, DM Mono + Inter.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import { exposure } from './exposure.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const MARK = 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'mark-ink.png')).toString('base64')
const FONTS = fs.readdirSync(path.join(here, 'fonts')).filter((f) => f.endsWith('.ttf')).map((f) => path.join(here, 'fonts', f))
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const usd = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 })
const COL = {}
// a 4x4 ordered-dither strip, the Vantyx look, drawn as SVG cells
const DITHER = (() => { const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; let o = ''; for (let y = 0; y < 28; y++) for (let x = 0; x < 150; x++) { const lum = (Math.sin(x * 0.11) + Math.sin(y * 0.4 + x * 0.05)) * 0.25 + 0.5 - y / 40; if (lum > B[(y % 4) * 4 + (x % 4)] / 16) o += `<rect x="${x * 8}" y="${406 + y * 8}" width="8" height="8"/>` } return o })()

export const cache = new Map()
export async function scanCard(addr) {
  const hit = cache.get(addr.toLowerCase())
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v
  const x = await exposure(addr)
  const big = x.status === 'exposed' ? usd(x.atRiskUsd) + ' exposed' : x.label
  const kindTxt = x.type === 'btc' ? 'bitcoin' : 'wallet'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#5bc236"/><g fill="#f3eadb" opacity="0.9">${DITHER}</g>
  <line x1="24" y1="0" x2="24" y2="630" stroke="#120d0a" stroke-opacity=".25"/><line x1="1176" y1="0" x2="1176" y2="630" stroke="#120d0a" stroke-opacity=".25"/>
  <image href="${MARK}" x="62" y="52" width="42" height="42"/><text x="112" y="84" font-family="Inter" font-weight="800" font-size="28" fill="#120d0a">EXPOSA</text>
  <text x="248" y="84" font-family="DM Mono" font-size="20" fill="#120d0a" opacity=".85">quantum exposure scan</text>
  <text x="64" y="160" font-family="DM Mono" font-size="26" fill="#120d0a" opacity=".9">${kindTxt} ${esc(addr.slice(0, 6) + '…' + addr.slice(-4))}</text>
  <text x="64" y="262" font-family="DM Mono" font-weight="500" font-size="84" fill="#120d0a">${esc(big)}</text>
  <text x="64" y="320" font-family="Inter" font-weight="500" font-size="28" fill="#120d0a">${esc(x.why.length > 70 ? x.why.slice(0, 69) + '…' : x.why)}</text>
  <rect x="64" y="540" width="420" height="52" fill="#120d0a"/><text x="86" y="574" font-family="DM Mono" font-size="22" fill="#f3eadb">scan yours · exposa</text>
  <text x="1136" y="574" text-anchor="end" font-family="DM Mono" font-size="20" fill="#120d0a">before Q-Day</text></svg>`
  const v = new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: 1200 } }).render().asPng()
  cache.set(addr.toLowerCase(), { at: Date.now(), v }); if (cache.size > 300) cache.delete(cache.keys().next().value)
  return v
}

export function sharePage(addr, origin) {
  const img = `${origin}/api/card/x/${addr}.png`, go = `${origin}/?scan=${addr}#scan`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Quantum exposure scan · EXPOSA</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="EXPOSA"><meta property="og:title" content="Is this wallet exposed to a quantum computer?">
<meta property="og:description" content="Scan any wallet free before Q-Day."><meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@exposaxyz"><meta name="twitter:image" content="${img}"><meta http-equiv="refresh" content="0;url=${esc(go)}"></head>
<body style="background:#5bc236;color:#120d0a;font-family:monospace"><p><a href="${esc(go)}" style="color:#120d0a">Continue to EXPOSA →</a></p></body></html>`
}
