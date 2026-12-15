// Two-colour 4x4 ordered-dither scenes (the Vantyx look), drawn procedurally on a small canvas and scaled up pixelated.
// hero: a Bloch sphere with turning rings over a windy field; outro: the field alone. Pauses when off screen.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
  const A = [91, 194, 54], B = [243, 234, 219] // signal orange, cream
  const h2 = (x, y) => { let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }
  const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1); return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy }
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

  function scene(cv, opts) {
    const ctx = cv.getContext('2d', { alpha: false })
    let W = 0, H = 0, img, cell = 4, mx = -1, my = -1, visible = true, t0 = performance.now(), lastTear = 0
    const tears = [], INK = [18, 13, 10], STAR = [243, 234, 219]
    const resize = () => {
      const r = cv.getBoundingClientRect(); cell = r.width < 700 ? 3 : 4
      W = Math.max(40, Math.ceil(r.width / cell)); H = Math.max(40, Math.ceil(r.height / cell))
      cv.width = W; cv.height = H; img = ctx.createImageData(W, H)
    }
    const draw = (t) => {
      const d = img.data, sph = opts.sphere, asp = W / H
      const narrow = W * cell < 760, hz = narrow ? opts.horizonM : opts.horizon, cx = narrow ? 0.7 * W : 0.81 * W, cy = narrow ? 0.86 * H : 0.5 * H, R = narrow ? W * 0.2 : Math.min(H * 0.22, W * 0.15), rot = t * 0.25, tilt = 0.35
      const ox = Math.cos(t * 0.6), oz = Math.sin(t * 0.6) // the orbiting qubit
      const now = performance.now() / 1000
      while (tears.length && now - tears[0].born > tears[0].life) tears.shift()
      const tr = tears.map((q) => { const a = now - q.born, g = ss(0, 0.07 * q.life, a) * (1 - ss(0.5 * q.life, q.life, a)); return [q.x, q.y, q.r * g] })
      for (let y = 0; y < H; y++) {
        const v = y / H
        for (let x = 0; x < W; x++) {
          const u = x / W
          let L = ss(hz - 0.05, hz, v) * 0.22 // faint glow right at the horizon
          if (v > hz) { // the field: stalks bending in the wind, brighter towards the viewer
            const depth = (v - hz) / (1 - hz), sway = Math.sin(t * 0.9 + u * 6 + depth * 3) * 0.6
            const n = vn(u * (70 + depth * 40) + sway * (1 - depth) * 2, depth * 9 - t * 0.1) * 0.7 + vn(u * 180, depth * 30) * 0.3
            L = Math.max(L, 0.08 + depth * 0.7 * n + depth * 0.3)
          }
          if (sph) {
            const dx = (x - cx) / R, dy = (y - cy) / R, r2 = dx * dx + dy * dy
            if (r2 < 1) {
              const nz = Math.sqrt(1 - r2), dif = Math.max(0, -dx * 0.5 - dy * 0.6 + nz * 0.62)
              let s = 0.04 + dif * 0.5 + Math.pow(Math.max(0, dif), 18) * 0.5
              // rotate the surface point and draw latitude / longitude lines
              const yy = dy * Math.cos(tilt) - nz * Math.sin(tilt), zz = dy * Math.sin(tilt) + nz * Math.cos(tilt)
              const xr = dx * Math.cos(rot) + zz * Math.sin(rot), zr = -dx * Math.sin(rot) + zz * Math.cos(rot)
              const lat = Math.asin(Math.max(-1, Math.min(1, yy))), lon = Math.atan2(xr, zr)
              const la = Math.abs(((lat / Math.PI) * 8) % 1), lo = Math.abs(((lon / Math.PI) * 6) % 1)
              if (la < 0.07 || la > 0.93 || lo < 0.05 || lo > 0.95) s = Math.max(s, 0.7 + nz * 0.3)
              L = s
            } else if (r2 < 1.12) L = Math.max(L, (1.12 - r2) * 2.5) // halo
            // orbit ring (an ellipse) with the qubit on it
            const ex = dx, ey = (dy - ex * 0.18) / 0.28, er = Math.sqrt(ex * ex + ey * ey)
            if (Math.abs(er - 1.32) < 0.03 && (r2 > 1 || ey > 0)) L = Math.max(L, 0.85)
            const qx = ox * 1.32, qy = oz * 1.32 * 0.28 + qx * 0.18, qd = (dx - qx) ** 2 + (dy - qy) ** 2
            if (qd < 0.012 && (oz > 0 || r2 > 1)) L = 1
            else if (qd < 0.05) L = Math.max(L, 0.6)
          }
          if (mx >= 0) { const dd = ((x - mx) / W) ** 2 * asp * asp + ((y - my) / H) ** 2; if (dd < 0.03) L = Math.max(L, (1 - dd / 0.03) * 0.75 + L * 0.3) }
          let tf = 0
          for (let k = 0; k < tr.length; k++) { const dx = (x / W - tr[k][0]) * asp, dy = y / H - tr[k][1], dd = Math.sqrt(dx * dx + dy * dy); if (dd < tr[k][2]) tf = Math.max(tf, 1 - dd / tr[k][2]) }
          if (tf > 0) { // torn: a dark sky with stars, a bright frayed edge
            const edge = tf < 0.12 + vn(x * 0.7, y * 0.7) * 0.1
            const Ls = edge ? 1 : h2(x, y) > 0.985 ? 0.9 : 0.02, c2 = Ls > BAYER[(y & 3) * 4 + (x & 3)] ? (edge ? B : STAR) : INK, j = (y * W + x) * 4
            d[j] = c2[0]; d[j + 1] = c2[1]; d[j + 2] = c2[2]; d[j + 3] = 255; continue
          }
          const c = L > BAYER[(y & 3) * 4 + (x & 3)] ? B : A, i = (y * W + x) * 4
          d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
        }
      }
      ctx.putImageData(img, 0, 0)
    }
    let last = 0
    const loop = (now) => {
      requestAnimationFrame(loop)
      if (!visible || document.hidden || now - last < 40) return
      last = now; draw((now - t0) / 1000)
    }
    resize(); draw(0)
    addEventListener('resize', () => { resize(); draw((performance.now() - t0) / 1000) })
    if (REDUCED) return
    new IntersectionObserver((e) => { visible = e[0].isIntersecting }).observe(cv)
    cv.parentElement.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect(); mx = (e.clientX - r.left) / cell; my = (e.clientY - r.top) / cell
      if (opts.tear) { const n = performance.now(); if (n - lastTear > 90) { lastTear = n; tears.push({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r: 0.085 + Math.random() * 0.03, born: n / 1000, life: 4.2 }); if (tears.length > 14) tears.shift(); mx = my = -1 } }
    })
    if (opts.tear) cv.parentElement.addEventListener('click', (e) => { if (e.target.closest('a,button')) return; const r = cv.getBoundingClientRect(); tears.push({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r: 0.17, born: performance.now() / 1000, life: 4.2 }) })
    cv.parentElement.addEventListener('pointerleave', () => { mx = my = -1 })
    requestAnimationFrame(loop)
  }
  const hero = document.getElementById('heroCv'), out = document.getElementById('outCv')
  if (hero && !window.HERO3D) scene(hero, { horizon: 0.86, horizonM: 0.8, sphere: true })
  if (out) scene(out, { horizon: 0.55, horizonM: 0.62, sphere: false, tear: true })

  // panels: rendered once (and on resize), two colours: deep rust + signal orange
  const P0 = [227, 242, 218], P1 = [91, 194, 54]
  const SC = {
    field: (u, v) => v < 0.55 ? ss(0.35, 0.55, v) * 0.25 : 0.15 + ((v - 0.55) / 0.45) * 0.75 * (vn(u * 60, v * 14) * 0.7 + vn(u * 160, v * 40) * 0.3) + ((v - 0.55) / 0.45) * 0.2,
    grid: (u, v) => { const d = Math.max(0.02, v - 0.3), x = (u - 0.5) / d, z = 1 / d; const g = Math.min(Math.abs((x * 2) % 1), Math.abs((z * 0.8) % 1)); return v < 0.3 ? ss(0, 0.3, v) * 0.18 : (g < 0.06 ? 0.85 : 0.08 + d * 0.5) },
    rings: (u, v) => { const r = Math.hypot(u - 0.5, (v - 0.55) * 1.3); return 0.12 + 0.5 * Math.pow(Math.max(0, Math.sin(r * 38)), 6) * (1 - r) + Math.max(0, 0.35 - r) },
    waves: (u, v) => 0.22 + 0.3 * Math.sin(u * 14 + Math.sin(v * 6) * 2) * Math.sin(v * 9 - u * 3) + v * 0.25,
    sphere: (u, v, asp) => { const dx = (u - 0.62) * asp / 0.42, dy = (v - 0.45) / 0.42, r2 = dx * dx + dy * dy; if (r2 >= 1) return 0.06 + Math.max(0, 1.25 - r2) * 0.5 + (v > 0.8 ? (v - 0.8) * 2 * vn(u * 80, v * 20) : 0); const nz = Math.sqrt(1 - r2), la = Math.abs(((Math.asin(dy) / Math.PI) * 8) % 1), lo = Math.abs(((Math.atan2(dx, nz) / Math.PI) * 6) % 1); return la < 0.07 || la > 0.93 || lo < 0.05 || lo > 0.95 ? 0.8 : 0.08 + Math.max(0, -dx * 0.5 - dy * 0.6 + nz * 0.62) * 0.55 },
  }
  const panels = [...document.querySelectorAll('canvas[data-s]')]
  const paint = (cv) => {
    const r = cv.getBoundingClientRect(); if (!r.width) return
    const cell = 3, W = Math.ceil(r.width / cell), H = Math.ceil(r.height / cell), f = SC[cv.dataset.s] || SC.field
    cv.width = W; cv.height = H
    const ctx = cv.getContext('2d', { alpha: false }), img = ctx.createImageData(W, H), d = img.data, asp = W / H
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = f(x / W, y / H, asp) > BAYER[(y & 3) * 4 + (x & 3)] ? P1 : P0, i = (y * W + x) * 4
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
  }
  const pio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { paint(e.target); pio.unobserve(e.target) } }), { rootMargin: '400px' })
  panels.forEach((c) => pio.observe(c))
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => panels.forEach((c) => c.width > 1 && paint(c)), 200) })
  window.__paintPanels = () => document.querySelectorAll('canvas[data-s]').forEach(paint)
})()
