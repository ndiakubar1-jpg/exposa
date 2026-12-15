// EXPOSA app install: the animated QR (8 valid frames of the same link, one per mask pattern, so every frame scans),
// the browser's install prompt, the visitor's own system highlighted, and the service worker.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (id) => document.getElementById(id)
  const toast = (m) => { const t = $('toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 3200) }

  // ---------- service worker (makes the app installable and the page open offline) ----------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(location.hostname))) {
    addEventListener('load', () => navigator.serviceWorker?.register('/sw.js').catch(() => {}))
  }

  // ---------- which system is this ----------
  const ua = navigator.userAgent, plat = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase()
  const os = /iphone|ipad|ipod/i.test(ua) ? 'ios' : /android/i.test(ua) ? 'android' : plat.includes('mac') ? 'mac' : plat.includes('win') ? 'win' : plat.includes('linux') ? 'linux' : ''
  const safari = /safari/i.test(ua) && !/chrome|chromium|crios|edg|fxios|firefox/i.test(ua)
  document.querySelectorAll(`[data-os="${os}"]`).forEach((el) => el.classList.add('me'))
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone

  // ---------- install buttons ----------
  let deferred = null
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e })
  addEventListener('appinstalled', () => { deferred = null; toast('EXPOSA is installed. Find it in your apps.'); mark('Installed ✓') })
  const btns = [...document.querySelectorAll('[data-install]')]
  const mark = (t) => btns.forEach((b) => { b.textContent = t; b.disabled = t.startsWith('Installed') })
  if (standalone) mark('Installed ✓')
  const guide = () => {
    const tips = {
      ios: 'On iPhone: tap Share, then Add to Home Screen.',
      android: 'On Android: open the ⋮ menu, then Install app.',
      mac: safari ? 'In Safari: File → Add to Dock…' : 'Use the install icon at the right of the address bar.',
      win: 'Use the install icon at the right of the address bar.',
      linux: 'Open ⋮ → Cast, save and share → Install page as app.',
    }
    toast(tips[os] || 'Open this page in Chrome, Edge or Safari to install it.')
    const card = document.querySelector(`.guides [data-os="${os}"]`) || $('open')
    card?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' })
  }
  btns.forEach((b) => b.addEventListener('click', async () => {
    if (standalone) return
    if (deferred) { deferred.prompt(); const r = await deferred.userChoice.catch(() => null); if (r?.outcome !== 'accepted') toast('No problem. The install button stays here.'); deferred = null; return }
    guide()
  }))
  $('cmdsBtn')?.addEventListener('click', () => { const c = $('cmds'); c.hidden = !c.hidden; $('cmdsBtn').textContent = c.hidden ? 'Commands' : 'Hide' })

  // arriving from the QR on a phone: point at the install step
  if (new URLSearchParams(location.search).get('app') === '1' && !standalone && (os === 'ios' || os === 'android')) {
    setTimeout(() => { $('install')?.scrollIntoView({ block: 'start' }); toast(os === 'ios' ? 'Tap Share, then Add to Home Screen to install EXPOSA.' : 'Tap ⋮, then Install app to install EXPOSA.') }, 900)
  }

  // ---------- the animated QR ----------
  const cv = $('qrCv'); if (!cv) return
  const x = cv.getContext('2d')
  fetch('/assets/qr.json').then((r) => r.json()).then(({ size, frames }) => {
    const Q = 4, N = size + Q * 2; cv.width = cv.height = N
    const decoded = frames.map((hex) => [...hex].flatMap((c) => { const v = parseInt(c, 16); return [(v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1] }))
    let f = 0
    const draw = () => {
      x.fillStyle = '#5bc236'; x.fillRect(0, 0, N, N); x.fillStyle = '#120d0a'
      const bits = decoded[f]
      for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) if (bits[i * size + j]) x.fillRect(j + Q, i + Q, 1, 1)
      $('qrFrame').textContent = `frame ${f + 1} / ${frames.length}`
    }
    draw()
    if (!REDUCED) { let seen = false; new IntersectionObserver((e) => { seen = e[0].isIntersecting }).observe(cv); setInterval(() => { if (seen && !document.hidden) { f = (f + 1) % frames.length; draw() } }, 260) }
  }).catch(() => {})
})()
