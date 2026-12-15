// EXPOSA site: scanner, live key-reveal feed, token block, launch countdown. Talks only to /api on this origin.
;(() => {
  const $ = (id) => document.getElementById(id)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d })
  const usd = (n) => '$' + fmt(n, n >= 100 ? 0 : 2)
  const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : Math.round(s / 3600) + 'h ago' }
  const EXP = 'https://robinhoodchain.blockscout.com'
  const toast = (m) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2400) }
  const api = async (p, o) => { const r = await fetch(p, o); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.'); return j }

  // ticker
  const T = ['Shor\'s algorithm', 'secp256k1', 'Q-Day', 'ML-DSA-65', 'FIPS 204', 'read-only', 'Robinhood Chain', 'Ethereum · Base · Arbitrum', 'hash ≠ key']
  if ($('tickRow')) $('tickRow').innerHTML = [...T, ...T].map((x) => `<span>${esc(x)}</span>`).join('')

  // reveal on scroll
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.12 })
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el))

  // ---------- scan ----------
  let current = null
  function render(v) {
    current = v
    const share = `${location.origin}/x/${v.address}`
    const big = v.status === 'exposed' ? usd(v.atRiskUsd) : v.label
    const sub = v.status === 'exposed' ? 'behind a public key' : v.status === 'hidden' ? 'key never revealed' : v.status === 'contract' ? 'no key of its own' : v.status === 'unknown' ? 'not a clean result' : 'key revealed, wallet nearly empty'
    const rows = v.chains.map((c) => c.ok
      ? `<tr><td><a href="${esc(c.explorer)}" target="_blank" rel="noopener">${esc(c.name)} ↗</a></td><td class="${c.contract ? '' : c.exposed ? 'st-y' : 'st-n'}">${v.type === 'btc' ? (c.exposed ? esc(c.kind) + ' · key public' : esc(c.kind) + ' · nothing spent') : c.contract ? 'contract' : c.nonce > 0 ? 'signed ' + fmt(c.nonce) + '×' + (c.kind === 'eoa-7702' ? ' · 7702' : '') : 'never signed'}</td><td class="r">${usd(c.usd)}</td></tr>`
      : `<tr><td>${esc(c.name)}</td><td colspan="2" style="color:var(--mute)">${esc(c.error)}</td></tr>`).join('')
    const steps = v.status === 'exposed'
      ? '<ol><li>Make a fresh wallet and keep its seed on paper.</li><li>Move long-term funds there. Don\'t sign with it.</li><li>Keep this one for daily trades only.</li></ol>'
      : v.status === 'hidden' ? '<ol><li>Keep it that way: a wallet that never signs keeps its key hidden.</li><li>Use a separate wallet for trading.</li><li>Rescan if it ever sends a transaction.</li></ol>'
        : v.status === 'contract' ? '<ol><li>Scan the signer addresses of this wallet.</li><li>Move signers that are exposed to fresh keys.</li></ol>'
          : '<ol><li>Don\'t send new savings here.</li><li>Use a fresh, never-signed wallet for long-term funds.</li></ol>'
    $('result').innerHTML = `<div class="rtop"><div><span class="pill ${v.status}">${esc(v.label)}</span><div class="verdict ${v.status}">${esc(big)}</div><p class="why">${esc(sub)} · ${esc(v.why)}</p></div>
      <div><div class="lbl">Wallet</div><div class="mono" style="word-break:break-all;font-size:14px">${esc(v.address)}</div><div class="lbl" style="margin-top:18px">${v.type === 'btc' ? 'Transactions' : 'Signed transactions'}</div><div class="big">${fmt(v.txs)}</div></div></div>${v.notes?.length ? `<div class="notes">${v.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
      <table class="chains"><thead><tr><th>Chain</th><th>Key</th><th class="r">Value</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="ract"><div><div class="lbl">What to do</div>${steps}</div><div class="btns"><a class="btn l" id="shareX" target="_blank" rel="noopener">Share result on X</a><button class="btn o" id="copyLink">Copy result link</button><button class="btn o" id="scanAnother">Scan another wallet</button></div></div>`
    $('result').classList.add('on')
    const txt = v.status === 'exposed' ? `My wallet has ${usd(v.atRiskUsd)} sitting behind a public key. Q-Day isn't here yet, but I checked.\n\nScan yours before it is:` : v.status === 'hidden' ? 'My wallet\'s key is still HIDDEN from quantum computers. Is yours?\n\nFree scan:' : 'Ran a quantum exposure scan on my wallet. Check yours:'
    $('shareX').href = 'https://x.com/intent/tweet?text=' + encodeURIComponent(txt) + '&url=' + encodeURIComponent(share) + '&via=exposaxyz'
    $('copyLink').onclick = () => navigator.clipboard?.writeText(share).then(() => toast('Link copied'), () => toast(share))
    $('scanAnother').onclick = () => { $('scanIn').value = ''; $('scanIn').focus() }
  }
  async function scan(addr) {
    addr = String(addr || '').trim()
    $('scanErr').textContent = ''
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr) && !/^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(addr)) { $('scanErr').textContent = 'Paste an EVM address (0x…) or a Bitcoin address (1…, 3… or bc1…).'; return }
    const b = $('scanBtn'); b.disabled = true; b.textContent = 'Scanning…'
    try { render(await api('/api/scan?address=' + encodeURIComponent(addr))); history.replaceState(null, '', '?scan=' + addr + '#scan'); refresh() } catch (e) { $('scanErr').textContent = e.message } finally { b.disabled = false; b.textContent = 'Scan' }
  }
  $('scanForm').addEventListener('submit', (e) => { e.preventDefault(); scan($('scanIn').value) })
  $('tryV').onclick = () => { $('scanIn').value = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'; scan($('scanIn').value) }
  $('tryW').onclick = () => { $('scanIn').value = 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97'; scan($('scanIn').value) }
  $('useMine').onclick = async () => {
    if (!window.ethereum) { $('scanErr').textContent = 'No wallet in this browser. Paste the address instead.'; return }
    try { const [a] = await window.ethereum.request({ method: 'eth_requestAccounts' }); if (a) { $('scanIn').value = a; scan(a) } } catch { $('scanErr').textContent = 'The wallet did not share an address. Paste it instead.' }
  }
  const q = new URLSearchParams(location.search).get('scan')
  if (q) { $('scanIn').value = q; scan(q); setTimeout(() => $('scan').scrollIntoView(), 50) }

  // ---------- live feed ----------
  let seen = new Set(), first = true
  function feed(f, scans) {
    $('sRev').textContent = fmt(f.revealed24h); $('sTx').textContent = fmt(f.txs24h)
    $('sScans').textContent = fmt(scans.wallets); $('sPct').textContent = scans.exposedPct == null ? '–' : scans.exposedPct + '%'
    $('lRev').textContent = fmt(f.revealed24h); $('lTx').textContent = fmt(f.txs24h); $('lLast').textContent = f.recent[0] ? ago(f.recent[0].t) : '–'
    $('feedNote').textContent = f.coveredHours < 23.5 ? `Each row: a wallet signing its very first transaction. Counting for ${f.coveredHours < 1 ? 'under an hour' : Math.floor(f.coveredHours) + ' h'}; the 24 h totals fill up through the day.` : 'Each row: a wallet signing its very first transaction.'
    if (!f.recent.length) { $('feed').innerHTML = '<div class="row"><span class="m">waiting</span><span>No first-time signers in the newest blocks yet.</span></div>'; return }
    $('feed').innerHTML = f.recent.slice(0, 9).map((r) => `<div class="row${!first && !seen.has(r.tx) ? ' new' : ''}"><span class="m">${ago(r.t)}</span><span>${esc(r.who)}</span><a href="${EXP}/tx/${esc(r.tx)}" target="_blank" rel="noopener">tx ↗</a></div>`).join('')
    seen = new Set(f.recent.map((r) => r.tx)); first = false
  }

  // ---------- token ----------
  let token = null
  const short = (a) => a.slice(0, 6) + '…' + a.slice(-4)
  const buy = () => token?.ca && window.openBuySheet?.({ symbol: 'EXPOSA', ca: token.ca, ponsUrl: token.buy, graduated: !!token.curve?.graduated, quoteUrl: '/api/buy/quote', quoteBody: (u, from) => ({ usd: u, from }), image: location.origin + '/assets/token-logo.png', accent: '#7ad94f' })
  const copyCa = () => navigator.clipboard?.writeText(token.ca).then(() => toast('CA copied'), () => toast(token.ca))
  function tok(t) {
    token = t
    if (t.live && t.ca) {
      $('caShort').textContent = short(t.ca); $('caCopy').hidden = $('navBuy').hidden = $('caCopy2').hidden = false
      $('caFull').textContent = t.ca; $('tokBuy').disabled = false; $('tokPons').href = t.buy
    }
    const c = t.curve
    $('tCurve').textContent = !t.live ? 'at launch' : c?.graduated ? 'graduated' : 'live on the curve'
    $('tBurn').textContent = !t.live ? 'at launch' : Number(t.totals?.burned) > 0 ? fmt(t.totals.burned) + ' EXPOSA' : 'not yet'
    $('tDead').textContent = t.deadBalance ? fmt(t.deadBalance) + ' EXPOSA' : '–'
  }
  $('navBuy').onclick = $('tokBuy').onclick = $('priceBuy').onclick = buy
  $('caCopy').onclick = $('caCopy2').onclick = copyCa

  // ---------- launch countdown ----------
  let launchAt = 0
  function bar() {
    const b = $('launchBar'), left = launchAt - Date.now()
    if (!launchAt || left <= 0 || token?.live) { b.classList.remove('on'); return }
    const h = Math.floor(left / 3600_000), m = Math.floor((left % 3600_000) / 60_000), s = Math.floor((left % 60_000) / 1000)
    const when = new Date(launchAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'
    b.innerHTML = `$EXPOSA launches on Pons in <b>${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s</b> · ${esc(when)} · CA only on this page`
    b.classList.add('on')
  }
  setInterval(bar, 1000)

  async function refresh() {
    try { const s = await api('/api/state'); feed(s.feed, s.scans); tok(s.token); launchAt = s.site?.launchAt || 0; bar() } catch {}
  }
  refresh(); setInterval(() => { if (!document.hidden) refresh() }, 12_000)

  // ---------- tabs (left copy + right panel switch together) ----------
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b) })
    document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.id !== b.dataset.t })
    document.querySelectorAll('.tabvis .ui').forEach((u) => { u.hidden = u.dataset.v !== b.dataset.t })
  }))

  // ---------- share card preview + the live whale (only when scrolled near) ----------
  const WHALE = 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97'
  const big$ = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : usd(n)
  const lazy = (el, fn) => { if (!el) return; const o = new IntersectionObserver((es) => { if (es[0].isIntersecting) { o.disconnect(); fn() } }, { rootMargin: '300px' }); o.observe(el) }
  lazy($('whaleUsd'), async () => {
    try { const v = await api('/api/scan?address=' + WHALE); $('whaleUsd').textContent = big$(v.totalUsd); $('whaleWhy').textContent = v.why; $('whaleAt').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }
    catch { $('whaleUsd').textContent = 'scan it ↑'; $('whaleAt').textContent = 'source busy' }
  })
})()
