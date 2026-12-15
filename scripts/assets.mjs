// Renders the brand images (Signal Orange palette): token logo, favicon, touch icon, X banner, link preview.
// Run from exposa/server:  cp ../scripts/assets.mjs _a.mjs && node _a.mjs && rm _a.mjs  (needs server/node_modules)
import fs from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const BG = '#ff5a1f', DOT = '#f3eadb', INK = '#120d0a'
const FONTS = fs.readdirSync('fonts').map((f) => 'fonts/' + f)
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
// dithered Bloch sphere with an orbit ring and a qubit, drawn as square cells
function mark(size, cells) {
  const c = size / cells; let o = ''
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const dx = ((x + 0.5) / cells) * 2 - 1, dy = ((y + 0.5) / cells) * 2 - 1, r2 = dx * dx + dy * dy
    let L = 0
    if (r2 < 0.62) {
      const R = Math.sqrt(0.62), nx = dx / R, ny = dy / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
      L = 0.06 + Math.max(0, -nx * 0.5 - ny * 0.6 + nz * 0.62) * 0.55
      const la = Math.abs(((Math.asin(ny) / Math.PI) * 6) % 1), lo = Math.abs(((Math.atan2(nx, nz) / Math.PI) * 4) % 1)
      if (la < 0.1 || la > 0.9 || lo < 0.09 || lo > 0.91) L = 1
    }
    const ey = (dy - dx * 0.2) / 0.3, er = Math.sqrt(dx * dx + ey * ey)
    if (Math.abs(er - 0.95) < 0.07 && (r2 > 0.62 || ey > 0)) L = 1
    if ((dx - 0.66) ** 2 + (dy + 0.06) ** 2 < 0.012) L = 1
    if (L > (B[(y % 4) * 4 + (x % 4)] + 0.5) / 16) o += `<rect x="${(x * c).toFixed(2)}" y="${(y * c).toFixed(2)}" width="${(c + 0.4).toFixed(2)}" height="${(c + 0.4).toFixed(2)}"/>`
  }
  return o
}
const png = (svg, w) => new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false }, fitTo: { mode: 'width', value: w } }).render().asPng()
const icon = (s, cells) => { const k = s * 0.84, p = (s - k) / 2; return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${BG}"/><g fill="${DOT}" transform="translate(${p},${p})">${mark(k, cells)}</g></svg>` }
const A = '../site/assets/'
fs.writeFileSync(A + 'token-logo.png', png(icon(512, 56), 512))
fs.writeFileSync(A + 'apple-touch-icon.png', png(icon(180, 32), 180))
fs.writeFileSync(A + 'favicon-64.png', png(icon(64, 20), 64))
fs.writeFileSync(A + 'banner.png', png(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500" shape-rendering="crispEdges"><rect width="1500" height="500" fill="${BG}"/><g fill="${DOT}" transform="translate(1040,40)">${mark(420, 70)}</g>
<text x="80" y="250" font-family="DM Mono" font-size="64" fill="${INK}">Scan before Q-Day.</text><text x="82" y="310" font-family="Inter" font-weight="500" font-size="26" fill="${INK}">Quantum exposure scanner for any EVM or Bitcoin wallet</text></svg>`, 1500))
fs.writeFileSync(A + 'og.png', png(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" shape-rendering="crispEdges"><rect width="1200" height="630" fill="${BG}"/><g fill="${DOT}" transform="translate(700,90)">${mark(450, 72)}</g>
<text x="64" y="90" font-family="Inter" font-weight="800" font-size="30" fill="${INK}">EXPOSA</text>
<text x="64" y="250" font-family="DM Mono" font-size="62" fill="${INK}">Your key is</text><text x="64" y="325" font-family="DM Mono" font-size="62" fill="${INK}">public.</text><text x="64" y="400" font-family="DM Mono" font-size="62" fill="${INK}">Q-Day isn't. Yet.</text>
<rect x="64" y="500" width="360" height="56" fill="${INK}"/><text x="88" y="536" font-family="DM Mono" font-size="22" fill="${DOT}">scan any wallet free</text></svg>`, 1200))
for (const f of ['token-logo.png', 'banner.png']) fs.copyFileSync(A + f, '../profile/' + f)
console.log('assets rendered')
