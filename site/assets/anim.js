// The Vantyx motion set, for EXPOSA: hero intro (words rise out of a blur), card UIs on one 7-second loop,
// auto-advancing tabs with progress + sliding highlight + blur swap + glass parallax, staggered reveals,
// a share card that cycles real scan results, and counting numbers. The outro's "tear the sky" lives in dither.js.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (id) => document.getElementById(id)
  const LOOP = 7

  // ---------- hero intro ----------
  let wi = 0
  document.querySelectorAll('.hero h1 .l1, .hero h1 .l2, .hero h1 .l3').forEach((ln) => { ln.innerHTML = ln.textContent.split(' ').map((w) => `<span class="w" style="--i:${wi++}">${w}</span>`).join(' ') })
  requestAnimationFrame(() => requestAnimationFrame(() => $('top')?.classList.remove('intro')))

  // ---------- card UIs on a shared 7 s loop ----------
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)
  const lerpPath = (keys, t) => {
    if (t <= keys[0][0]) return keys[0]
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const a = keys[i - 1], b = keys[i], k = ease((t - a[0]) / (b[0] - a[0])); return [t, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k] }
    return keys[keys.length - 1]
  }
  const TEXT = '0x4522…415f'
  const typed = $('typed'), saBtn = $('saBtn'), cur = $('cur1'), arRows = [...document.querySelectorAll('.row.ar')], mapRows = [...document.querySelectorAll('#mapRows .row')]
  const card1 = cur?.parentElement
  // cursor path in % of the card's visual box: [t, x%, y%, opacity]
  const P1 = [[0, 78, 86, 0], [0.3, 78, 86, 1], [1.6, 74, 60, 1], [2.3, 72.5, 41.5, 1], [3.0, 72.5, 41.5, 1], [3.6, 82, 70, 1], [6.2, 86, 84, 1], [6.6, 86, 84, 0], [7, 78, 86, 0]]
  // live counters: animate from the old number to the new one when the value changes
  const counters = new Map()
  function countTo(el, to) {
    const from = counters.get(el) ?? 0; counters.set(el, to)
    if (REDUCED || from === to) { el.textContent = to.toLocaleString('en-US'); return }
    const t0 = performance.now(), dur = from === 0 ? 1400 : 700
    const step = (n) => { const k = Math.min(1, (n - t0) / dur), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); el.textContent = v.toLocaleString('en-US'); if (k < 1) requestAnimationFrame(step) }
    requestAnimationFrame(step)
  }
  // watch the numbers app.js writes and count up to them
  for (const id of ['lRev', 'lTx', 'sRev', 'sTx', 'sScans']) {
    const el = $(id); if (!el) continue
    new MutationObserver(() => {
      const raw = el.textContent.replace(/,/g, ''); if (!/^\d+$/.test(raw)) return
      const n = Number(raw); if (counters.get(el) === n) return
      el.dataset.busy || (el.dataset.busy = '1', countTo(el, n), setTimeout(() => delete el.dataset.busy, 50))
    }).observe(el, { childList: true, characterData: true, subtree: true })
  }

  let onScreen = true
  if (card1) new IntersectionObserver((e) => { onScreen = e[0].isIntersecting }, { rootMargin: '100px' }).observe(card1.closest('.c3'))
  function cards() {
    requestAnimationFrame(cards)
    if (!onScreen || document.hidden) return
    const t = (performance.now() / 1000) % LOOP
    const n = Math.round(Math.min(1, Math.max(0, (t - 0.2) / 1.4)) * TEXT.length)
    if (typed && typed.textContent.length !== n) typed.textContent = TEXT.slice(0, n)
    saBtn?.classList.toggle('hot', t > 2.75 && t < 3.25)
    arRows.forEach((r, i) => { r.classList.toggle('off', t < 3.3 + i * 0.35); r.classList.toggle('hot', t > 3.3 + i * 0.35 && t < 3.9 + i * 0.35) })
    if (cur && card1) { const k = lerpPath(P1, t), w = card1.clientWidth, h = card1.clientHeight; cur.style.transform = `translate(${(k[1] / 100) * w}px,${(k[2] / 100) * h}px)`; cur.style.opacity = k[3].toFixed(2) }
    mapRows.forEach((r, i) => r.classList.toggle('off', t < 0.4 + i * 0.45 || t > 6.5))
  }
  if (REDUCED) { if (typed) typed.textContent = TEXT; if (cur) cur.style.opacity = 0 } else requestAnimationFrame(cards)

  // ---------- tabs: auto-advance, progress, sliding slab, blur swap, glass parallax ----------
  const tabsEl = $('tabs'), slab = $('slab'), tabs = [...document.querySelectorAll('.tabs button')]
  if (tabsEl && tabs.length) {
    let active = 0, auto = true, paused = false, progT = 0, last = performance.now()
    const place = () => { const b = tabs[active]; slab.style.width = b.offsetWidth + 'px'; slab.style.transform = `translateX(${b.offsetLeft}px)` }
    const panelsL = tabs.map((b) => $(b.dataset.t)), panelsR = tabs.map((b) => document.querySelector(`.tabvis .ui[data-v="${b.dataset.t}"]`))
    function go(i, user) {
      if (user) auto = false
      if (i === active && !user) return
      const prev = active; active = i; progT = 0
      tabs.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', k === i); b.querySelector('.prog i').style.transform = 'scaleX(0)' })
      place()
      if (prev === i) return
      const outL = panelsL[prev], outR = panelsR[prev], inL = panelsL[i], inR = panelsR[i]
      outL?.classList.add('out'); outR?.classList.add('out')
      setTimeout(() => {
        outL && (outL.hidden = true, outL.classList.remove('out')); outR && (outR.hidden = true, outR.classList.remove('out'))
        inL && (inL.classList.add('out'), inL.hidden = false); inR && (inR.classList.add('out'), inR.hidden = false)
        requestAnimationFrame(() => requestAnimationFrame(() => { inL?.classList.remove('out'); inR?.classList.remove('out') }))
      }, REDUCED ? 0 : 380)
    }
    // take over the plain switcher from app.js
    tabs.forEach((b, i) => b.addEventListener('click', (e) => { e.stopImmediatePropagation(); go(i, true) }, true))
    tabsEl.addEventListener('mouseenter', () => (paused = true)); tabsEl.addEventListener('mouseleave', () => (paused = false))
    let tabsSeen = false
    new IntersectionObserver((e) => { tabsSeen = e[0].isIntersecting }).observe(tabsEl)
    requestAnimationFrame(place); addEventListener('resize', place); document.fonts?.ready.then(place)
    ;(function tick(ts) {
      const dt = (ts - last) / 1000; last = ts
      if (auto && !paused && tabsSeen && !REDUCED && !document.hidden) {
        progT += dt; const k = Math.min(1, progT / 4.2)
        tabs[active].querySelector('.prog i').style.transform = `scaleX(${k})`
        if (k >= 1) go((active + 1) % tabs.length)
      }
      requestAnimationFrame(tick)
    })(performance.now())
    const vis = $('tabvis'), glass = $('glass')
    if (vis && glass && !REDUCED) {
      vis.addEventListener('pointermove', (e) => { const r = vis.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; glass.style.transform = `translate(${x * 18}px,${y * 14}px) rotateX(${-y * 4}deg) rotateY(${x * 5}deg)` })
      vis.addEventListener('pointerleave', () => (glass.style.transform = ''))
    }
  }

  // ---------- share card: cycles real scan results, like Vantyx's animated QR frames ----------
  const img = $('cardImg')
  if (img) {
    const FR = [['0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'vitalik.eth'], ['bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97', 'a Bitcoin whale'], ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'the genesis address']]
    let f = 0, started = false
    const show = () => {
      const [a, who] = FR[f], next = new Image()
      next.onload = () => { img.classList.add('fade'); setTimeout(() => { img.src = next.src; img.classList.remove('fade'); $('cardFrame').textContent = `frame ${f + 1} / ${FR.length}`; $('cardWho').textContent = who }, 450) }
      next.src = `/api/card/x/${a}.png`
    }
    new IntersectionObserver((e) => { if (e[0].isIntersecting && !started) { started = true; if (!REDUCED) setInterval(() => { if (!document.hidden) { f = (f + 1) % FR.length; show() } }, 3200) } }).observe(img)
  }

  // ---------- staggered reveals inside groups (cards, platforms, checks, prices, steps) ----------
  document.querySelectorAll('.c3 > *, .plat > *, .chk > *, .price > *, .steps4 > *, .blist li, .olist li, .feats > div').forEach((el) => {
    const sibs = [...el.parentElement.children].filter((x) => x.tagName === el.tagName)
    el.classList.add('st'); el.style.transitionDelay = (sibs.indexOf(el) % 6) * 70 + 'ms'
  })

  // ---------- 3D tilt: cards lean towards the pointer, a glare follows it, the inner UI floats the other way ----------
  if (!REDUCED && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.vcard, .plat > div, .chk > div, .price > div, .qrwrap, .steps4, .tok3d').forEach((el) => {
      el.classList.add('tilt')
      let raf = 0, tx = 0, ty = 0
      const apply = () => { raf = 0; el.style.setProperty('--rx', (-ty * 9).toFixed(2) + 'deg'); el.style.setProperty('--ry', (tx * 11).toFixed(2) + 'deg'); el.style.setProperty('--gx', ((tx + 0.5) * 100).toFixed(1) + '%'); el.style.setProperty('--gy', ((ty + 0.5) * 100).toFixed(1) + '%'); el.style.setProperty('--px', (-tx * 14).toFixed(1) + 'px'); el.style.setProperty('--py', (-ty * 10).toFixed(1) + 'px') }
      el.addEventListener('pointerenter', () => { el.style.transitionDelay = '0ms'; el.classList.add('tilting') })
      el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; if (!raf) raf = requestAnimationFrame(apply) })
      el.addEventListener('pointerleave', () => { tx = ty = 0; apply(); el.classList.remove('tilting') })
    })
  }
})()
