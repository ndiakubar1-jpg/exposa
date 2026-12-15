// Cinematic hero: fanned 3D result cards that rotate like a carousel (real scans), side dots, pointer tilt,
// a "going public now" row from the live feed, and the live badge. Talks only to /api on this origin.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (id) => document.getElementById(id)
  const stage = $('stage')
  const cards = stage ? [...stage.querySelectorAll('.pcard')] : [], dots = [...document.querySelectorAll('#hdots i')]
  const big$ = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + Math.round(n)
  const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : Math.round(s / 3600) + 'h ago' }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  // ---------- carousel: l / c / r ----------
  let center = 1, timer = 0
  const POS = ['l', 'c', 'r']
  function place() {
    cards.forEach((c, i) => { const p = (i - center + 1 + 3) % 3; c.classList.remove('l', 'c', 'r'); c.classList.add(POS[p]) })
    dots.forEach((d, i) => d.classList.toggle('on', i === center))
  }
  const next = () => { center = (center + 1) % cards.length; place() }
  const restart = () => { clearInterval(timer); if (!REDUCED) timer = setInterval(() => { if (!document.hidden && !hover) next() }, 4500) }
  let hover = false
  if (stage) place()
  if (stage) setTimeout(() => cards.forEach((c) => c.classList.add('ready')), 1800)
  if (stage) restart()
  if (stage) stage.addEventListener('pointerenter', () => (hover = true)); if (stage) stage.addEventListener('pointerleave', () => { hover = false; cards.forEach((c) => { c.querySelector('.pin').style.removeProperty('--tx'); c.querySelector('.pin').style.removeProperty('--ty') }) })
  // pointer tilt on the centre card
  if (!REDUCED && stage) stage.addEventListener('pointermove', (e) => {
    const c = stage.querySelector('.pcard.c'); if (!c) return
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
    const pin = c.querySelector('.pin'); pin.style.setProperty('--tx', (-y * 14).toFixed(1) + 'deg'); pin.style.setProperty('--ty', (x * 16).toFixed(1) + 'deg')
  })
  // click: side card comes to the centre; centre card runs the real scan below
  cards.forEach((c, i) => c.addEventListener('click', () => {
    if (!c.classList.contains('c')) { center = i; place(); restart(); return }
    const inp = $('scanIn'); if (!inp) return
    inp.value = c.dataset.addr; $('scan').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' })
    setTimeout(() => $('scanForm').requestSubmit(), REDUCED ? 0 : 500)
  }))

  // ---------- real results on the cards ----------
  cards.forEach((c, i) => setTimeout(async () => {
    try {
      const r = await fetch('/api/scan?address=' + encodeURIComponent(c.dataset.addr)); const v = await r.json(); if (!r.ok) throw 0
      c.dataset.status = v.status
      c.querySelector('[data-k=usd]').textContent = v.status === 'exposed' ? big$(v.atRiskUsd) + ' exposed' : big$(v.totalUsd) + ' hidden'
      c.querySelector('[data-k=label]').textContent = v.label
      // bar: how loud the exposure is (txs/spends, log scale), full for exposed whales
      const k = v.status === 'hidden' ? 0.08 : Math.min(1, Math.log10(1 + (v.txs || 1)) / 3.8)
      c.querySelector('.pbar i').style.setProperty('--w', Math.max(8, Math.round(k * 100)) + '%')
    } catch { c.querySelector('[data-k=label]').textContent = 'tap to scan' }
  }, 600 + i * 900))

  // ---------- "going public now": the newest first signers ----------
  const SC = ['field', 'waves', 'grid', 'rings']
  async function feed() {
    try {
      const f = await (await fetch('/api/feed')).json()
      $('hbRev') && ($('hbRev').textContent = Number(f.revealed24h).toLocaleString('en-US'))
      const row = $('cwRow'); if (!row || !f.recent?.length) return
      const top = f.recent.slice(0, 4)
      if (row.dataset.sig === top.map((r) => r.tx).join()) { row.querySelectorAll('small').forEach((s, i) => (s.textContent = ago(top[i].t))); return }
      row.dataset.sig = top.map((r) => r.tx).join()
      row.innerHTML = top.map((r, i) => `<a class="cwt" href="https://explorer.mainnet.chain.robinhood.com/tx/${esc(r.tx)}" target="_blank" rel="noopener" title="First signature: public key revealed"><canvas data-s="${SC[i]}" aria-hidden="true"></canvas><i class="cs"></i><small>${ago(r.t)}</small><b>${esc(r.who)}</b><span class="cb"><i style="--w:${Math.max(12, 100 - Math.min(90, (Date.now() - r.t) / 6000))}%"></i></span></a>`).join('')
      window.__paintPanels?.()
    } catch {}
  }
  feed(); setInterval(() => { if (!document.hidden) feed() }, 15000)
})()
