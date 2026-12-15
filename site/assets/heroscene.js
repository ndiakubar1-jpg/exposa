// EXPOSA hero, the Vantyx way: the whole storm scene (WebGL sky with moon, clouds, lightning and a gothic city,
// then a cloaked figure holding the EXPOSA orb, then rising embers) is composited on one small canvas and shown
// through a 4x4 ordered dither in three tones (ink / signal orange / cream), scaled up pixelated.
// Pointer: parallax by depth + a glow around the cursor (like Vantyx). Lightning strikes at random. Pauses off screen.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const hero = document.getElementById('top'), out = document.getElementById('heroDither')
  if (!hero || !out) return
  const octx = out.getContext('2d', { alpha: false })

  // ---------------- sky shader (offscreen) ----------------
  const sky = document.createElement('canvas')
  const gl = sky.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  const FS = `precision highp float;
  uniform vec2 uRes,uMouse,uMoon;uniform float uT,uFlash,uMoonR;uniform vec3 uBolt;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
  float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
  float tower(float x,float sc,float base,float seed){float i=floor(x*sc),f=fract(x*sc),r=h(vec2(i,seed));float ht=base+r*.13;
    if(r>.58){float w=abs(f-.5)*2.;ht+=(1.-w)*(1.-w)*.16*(r-.5)*2.;}else if(r<.32){ht+=step(.5,fract(f*5.))*.012;}
    if(h(vec2(i,seed+3.))<.12)ht=base*.55;return ht;}
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes;float asp=uRes.x/uRes.y;vec2 p=vec2(uv.x*asp,uv.y);vec2 par=uMouse;
    float L=.015+.1*pow(uv.y,2.);
    vec2 mc=vec2(uMoon.x*asp,uMoon.y)+par*.012;float md=length(p-mc),mr=uMoonR;
    float moon=smoothstep(mr,mr-.006,md);float cr=fbm((p-mc)*1.8/mr)*.6+fbm((p-mc)*5.5/mr)*.3;
    float moonL=(.62+cr*.45)*(.85+.15*smoothstep(mr,0.,md));
    L+=exp(-max(md-mr,0.)*7.)*(.42+uFlash*.35);
    vec2 q=p*1.5+vec2(uT*.018,uT*.004)+par*.02;
    float c=fbm(q+fbm(q*1.6+vec2(uT*.03,0.))),c2=fbm(q*2.4-vec2(uT*.04,0.));
    float cl=smoothstep(.35,.82,c);
    float cloudL=.04+smoothstep(.4,.9,c2)*(exp(-md*1.25)*.95+.08)+uFlash*.4+smoothstep(.3,1.,uv.x)*.06;
    L=mix(L,moonL,moon*(1.-cl*.7));
    L=mix(L,cloudL,cl*(.6+.35*uv.y));
    if(uBolt.z>0.){float y=uv.y,bx=uBolt.x+(fbm(vec2(y*5.,uBolt.y))-.5)*.2+(n(vec2(y*40.,uBolt.y))-.5)*.018;float d=abs(uv.x-bx)*asp;
      L+=smoothstep(.4,.46,y)*(smoothstep(.006,0.,d)*1.8+exp(-d*40.)*.5)*uBolt.z;
      float bx2=bx+(fbm(vec2(y*7.,uBolt.y+4.))-.3)*.16*(1.-y);float d2=abs(uv.x-bx2)*asp;L+=smoothstep(.5,.62,y)*smoothstep(.75,.6,y)*smoothstep(.004,0.,d2)*uBolt.z;}
    L+=uFlash*.12;
    float x1=p.x+par.x*.03,x2=p.x+par.x*.07;
    float far=tower(x1,9.,.2,1.);float farIn=smoothstep(far,far-.002,uv.y);
    float rimT=smoothstep(far-.008,far,uv.y)*exp(-abs(p.x-mc.x)*1.4)*.8;
    L=mix(L,.1+uFlash*.2+rimT,farIn);
    float near=tower(x2+3.,5.,.1,7.);float nr=smoothstep(near,near-.002,uv.y);
    vec2 wg=vec2(x2*120.,uv.y*140.);float win=step(.93,h(floor(wg)))*step(.35,fract(wg.x))*step(.35,fract(wg.y))*step(uv.y,near-.015);
    L=mix(L,.015+win*(.55+.35*sin(uT*2.+h(floor(wg))*30.)),nr);
    float fog=smoothstep(.42,0.,uv.y)*fbm(vec2(p.x*2.5+uT*.06,uv.y*3.-uT*.02));
    L=mix(L,.16,fog*.5);
    gl_FragColor=vec4(vec3(clamp(L,0.,1.)),1.);}`
  let prog = null, U = {}
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
    try {
      prog = gl.createProgram()
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
      for (const k of ['uRes', 'uMouse', 'uMoon', 'uMoonR', 'uT', 'uFlash', 'uBolt']) U[k] = gl.getUniformLocation(prog, k)
    } catch (e) { prog = null; console.warn('sky shader', e.message) }
  }

  // ---------------- the cloaked figure (drawn on the small canvas) ----------------
  const PATH = (t) => {
    const s = Math.sin(t * 0.9), s2 = Math.sin(t * 1.3 + 1.2), b = Math.sin(t * 0.6) * 2
    const r1 = 396 + s * 16, r2 = 372 + s2 * 10, l1 = 4 - s2 * 16, l2 = 30 - s * 8
    let hem = ''; const N = 11
    for (let i = 1; i < N; i++) { const k = i / N, x = r1 + (l1 - r1) * k + Math.sin(t * 1.7 + i) * 5, y = 900 - (i % 2 ? 26 + Math.sin(t * 2.1 + i * 1.3) * 10 : 0); hem += ` L${x.toFixed(1)},${y.toFixed(1)}` }
    return `M214,${18 + b} C238,${44 + b} 263,74 271,114 C277,152 264,180 252,194 C303,206 339,232 348,282 C358,342 353,420 349,482 C ${353 + s * 4},560 ${r2},680 ${r1},900${hem} L${l1},900 C${l2},700 ${50 + s2 * 4},560 56,482 C50,420 46,342 56,282 C66,232 100,206 149,194 C137,180 124,152 128,112 C134,70 176,40 214,${18 + b} Z`
  }
  const FOLDS = [['M150,262 C138,440 118,640 92,880', 0, 10], ['M210,250 C214,450 206,660 196,880', 0, 8], ['M272,268 C288,460 302,660 330,880', 0, 9],
    ['M66,284 C86,238 118,212 150,200', 0.85, 4], ['M60,300 C56,380 58,440 62,480', 0.55, 3], ['M140,110 C150,70 176,44 206,28', 0.8, 3], ['M206,30 C200,90 200,150 204,196', 0.35, 2]].map(([d, l, w]) => [new Path2D(d), l, w])
  const mark = new Image(); mark.src = '/assets/mark-cream.png'
  const grain = document.createElement('canvas'); grain.width = grain.height = 128
  { const g = grain.getContext('2d'), id = g.createImageData(128, 128)
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const v = (Math.sin(x * 0.9 + Math.sin(y * 0.21) * 3) * 0.5 + 0.5) * 0.6 + Math.random() * 0.4, i = (y * 128 + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = v * 70 }
    g.putImageData(id, 0, 0) }
  // the arm holding the orb, and a loose cloak tail blowing in the wind (viewBox units)
  const ARM = (t) => { const s = Math.sin(t * 0.9) * 3; return `M318,250 C352,272 366,330 368,392 C370,430 372,458 376,478 C380,500 370,516 352,512 C338,508 332,492 334,470 C330,420 318,360 300,300 Z` }
  const TAIL = (t) => { const a = Math.sin(t * 1.4), b = Math.sin(t * 2.1 + 1); return `M70,520 C40,600 ${-10 + a * 18},680 ${-40 + a * 30},760 C${-58 + b * 20},800 ${-70 + a * 26},850 ${-60 + a * 30},880 C${-20 + b * 12},850 10,800 30,760 C50,700 62,620 92,540 Z` }

  // ---------------- embers ----------------
  const P = []
  const spawnE = (p, init) => { p.x = Math.random(); p.y = init ? Math.random() : 1.05; p.v = 0.0012 + Math.random() * 0.004; p.r = 0.6 + Math.random() * 1.4; p.ph = Math.random() * 6.28 }

  // ---------------- layout / input ----------------
  let W = 0, H = 0, cell = 3, img = null, ctx = null
  const comp = document.createElement('canvas')
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 }
  function size() {
    const r = hero.getBoundingClientRect()
    cell = r.width < 760 ? 3 : 3
    W = Math.max(80, Math.ceil(r.width / cell)); H = Math.max(80, Math.ceil(r.height / cell))
    out.width = comp.width = sky.width = W; out.height = comp.height = sky.height = H
    ctx = comp.getContext('2d', { willReadFrequently: true }); img = octx.createImageData(W, H)
    if (gl && prog) gl.viewport(0, 0, W, H)
    P.length = 0; for (let i = 0; i < (r.width < 760 ? 40 : 80); i++) { const p = {}; spawnE(p, true); P.push(p) }
  }
  hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); mouse.tx = (e.clientX - r.left) / r.width * 2 - 1; mouse.ty = (e.clientY - r.top) / r.height * 2 - 1; mouse.px = (e.clientX - r.left) / cell; mouse.py = (e.clientY - r.top) / cell })
  hero.addEventListener('pointerleave', () => { mouse.tx = mouse.ty = 0; mouse.px = mouse.py = -1 })

  // ---------------- lightning ----------------
  let flash = 0, bolt = [0.6, 0, 0], nextBolt = performance.now() + 2200
  const strike = (now, fx) => { bolt = [Math.min(0.97, Math.max(0.45, fx + (Math.random() < 0.5 ? -0.16 : 0.2))), Math.random() * 100, 1]; flash = 1; nextBolt = now + 4200 + Math.random() * 6000 }

  // ---------------- dither ----------------
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
  const C0 = [8, 12, 6], C1 = [91, 194, 54], C2 = [243, 234, 219]

  const t0 = performance.now(); let visible = true, last = 0, intro = 0
  new IntersectionObserver((e) => { visible = e[0].isIntersecting }).observe(hero)
  function frame(now) {
    const t = (now - t0) / 1000, narrow = W * cell < 760
    intro = Math.min(1, intro + 0.02)
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05
    // figure placement (viewBox 400x900): right side on desktop, centred behind the copy on phones
    const fh = H * (narrow ? 0.62 : 0.92), sc = fh / 900, fw = 400 * sc
    const fx0 = (narrow ? W * 0.5 - fw / 2 : W - fw - W * 0.07) - mouse.x * 7, fy0 = H - fh + (1 - easeOut(intro)) * H * 0.08 - mouse.y * 3
    const moonUv = [(fx0 + fw * 0.53) / W, 1 - (fy0 + fh * 0.12) / H], moonR = fh * 0.2 / H
    if (!REDUCED && now > nextBolt) strike(now, (fx0 + fw / 2) / W)
    flash *= 0.9; bolt[2] *= 0.86; if (bolt[2] < 0.02) bolt[2] = 0
    const fl = flash * (0.6 + 0.4 * Math.sin(now / 18))
    // 1) sky
    if (gl && prog) {
      gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uMouse, mouse.x, -mouse.y); gl.uniform2f(U.uMoon, moonUv[0], moonUv[1]); gl.uniform1f(U.uMoonR, moonR * (H / H))
      gl.uniform1f(U.uT, t); gl.uniform1f(U.uFlash, fl); gl.uniform3f(U.uBolt, bolt[0], bolt[1], bolt[2]); gl.drawArrays(gl.TRIANGLES, 0, 3)
      ctx.drawImage(sky, 0, 0)
    } else { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#333'); g.addColorStop(1, '#080808'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H) }
    // 2) figure: lit by the moon from behind (rim that bleeds inward) and by the orb from the front-right
    ctx.save(); ctx.setTransform(sc, 0, 0, sc, fx0, fy0)
    const tt = REDUCED ? 0 : t, body = new Path2D(PATH(tt)), arm = new Path2D(ARM(tt)), tail = new Path2D(TAIL(tt))
    const pulse = 1 + Math.sin(t * 2) * 0.12, A = easeOut(intro)
    ctx.globalAlpha = A
    // halo of moonlight behind the silhouette
    ctx.shadowColor = `rgba(255,255,255,${0.5 + fl * 0.45})`; ctx.shadowBlur = (16 + fl * 30) * sc * 3
    ctx.fillStyle = '#0b0b0b'; ctx.fill(tail); ctx.fill(body); ctx.shadowBlur = 0
    // inside the cloak
    ctx.save(); ctx.clip(body)
    let g = ctx.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, '#2a2a2a'); g.addColorStop(0.35, '#1c1c1c'); g.addColorStop(1, '#0a0a0a')
    ctx.fillStyle = g; ctx.fillRect(-60, 0, 520, 900)
    // warm light from the orb across the right side
    g = ctx.createRadialGradient(360, 492, 10, 360, 492, 420 * pulse); g.addColorStop(0, `rgba(255,255,255,${0.62 + fl * 0.2})`); g.addColorStop(0.35, 'rgba(255,255,255,.28)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(-60, 0, 520, 900)
    // moonlight bleeding in from the top-left edge
    g = ctx.createLinearGradient(40, 60, 240, 380); g.addColorStop(0, `rgba(255,255,255,${0.5 + fl * 0.4})`); g.addColorStop(0.5, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(-60, 0, 520, 900)
    // the hood opening: a deep shadow with a lit lip
    ctx.fillStyle = 'rgba(0,0,0,.85)'; ctx.beginPath(); ctx.ellipse(214, 132, 46, 70, 0.06, 0, 6.283); ctx.fill()
    ctx.strokeStyle = `rgba(255,255,255,${0.45 + fl * 0.4})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(214, 132, 50, 74, 0.06, 3.5, 6.0); ctx.stroke()
    // folds: a lit side and a shadow side, swaying with the cloak
    const sway = Math.sin(tt * 0.9)
    ctx.translate(sway * 6, 0); ctx.transform(1, 0, sway * 0.028, 1, 0, 0)
    for (const [x0, x1, w] of [[150, 92, 26], [210, 196, 22], [272, 330, 26], [112, 40, 18], [312, 380, 16]]) {
      const lg = ctx.createLinearGradient(x0 - w, 0, x0 + w, 0); lg.addColorStop(0, 'rgba(255,255,255,.22)'); lg.addColorStop(0.45, 'rgba(255,255,255,.04)'); lg.addColorStop(0.55, 'rgba(0,0,0,.55)'); lg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.strokeStyle = lg; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, 250); ctx.bezierCurveTo(x0 - 6, 450, (x0 + x1) / 2, 660, x1, 900); ctx.stroke()
    }
    ctx.setTransform(sc, 0, 0, sc, fx0, fy0)
    // fabric grain
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.globalAlpha = A * 0.55; ctx.fillRect(-60, 0, 520, 900); ctx.globalAlpha = A; ctx.globalCompositeOperation = 'source-over'
    ctx.restore()
    // the loose tail: dark with a bright windward edge
    ctx.save(); ctx.clip(tail); g = ctx.createLinearGradient(-60, 520, 90, 880); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,.04)'); ctx.fillStyle = g; ctx.fillRect(-120, 500, 260, 420); ctx.restore()
    ctx.strokeStyle = `rgba(255,255,255,${0.6 + fl * 0.3})`; ctx.lineWidth = 2.5; ctx.stroke(tail)
    // rim line around the whole figure
    ctx.strokeStyle = `rgba(255,255,255,${0.78 + fl * 0.22})`; ctx.lineWidth = 3.4; ctx.stroke(body)
    // arm + hand, lit hard by the orb
    ctx.save(); ctx.clip(arm)
    g = ctx.createRadialGradient(360, 492, 0, 360, 492, 260); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.4, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(40,40,40,1)')
    ctx.fillStyle = g; ctx.fillRect(280, 230, 120, 300); ctx.restore()
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.stroke(arm)
    // the orb
    const og = ctx.createRadialGradient(360, 492, 0, 360, 492, 92 * pulse); og.addColorStop(0, 'rgba(255,255,255,1)'); og.addColorStop(0.22, 'rgba(255,255,255,.85)'); og.addColorStop(0.55, 'rgba(255,255,255,.3)'); og.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(360, 492, 92 * pulse, 0, 6.283); ctx.fill()
    // orb sparks orbiting
    for (let k = 0; k < 6; k++) { const an = t * (1.2 + k * 0.15) + k, rr = 40 + (k % 3) * 14; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(360 + Math.cos(an) * rr, 492 + Math.sin(an) * rr * 0.6, 3.2, 0, 6.283); ctx.fill() }
    ctx.restore()
    // 3) embers
    ctx.globalCompositeOperation = 'lighter'
    for (const p of P) {
      p.y -= p.v * (1 + fl * 2); p.x += Math.sin(t * 0.8 + p.ph) * 0.0006 + 0.0004 + mouse.x * 0.0005
      if (p.y < -0.05 || p.x > 1.05) spawnE(p, false)
      const a = (0.45 + 0.55 * Math.abs(Math.sin(t * 3 + p.ph))) * Math.min(1, (1 - p.y) * 3)
      ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.r, 0, 6.283); ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
    // 4) ordered dither in three tones, with a glow around the pointer
    const src = ctx.getImageData(0, 0, W, H).data, d = img.data, asp = W / H
    const gx = mouse.px, gy = mouse.py, gr = W * 0.11
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4
        let L = (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255
        if (gx >= 0) { const dx = x - gx, dy = y - gy, dd = Math.sqrt(dx * dx + dy * dy); if (dd < gr) L = Math.max(L, (1 - dd / gr) * 0.6 + L * 0.4) }
        L = Math.min(1, Math.pow(L, 1.25) * (narrow ? 1.05 : 1.3))
        const th = BAY[(y & 3) * 4 + (x & 3)]
        let c
        if (L < 0.55) c = L / 0.55 > th ? C1 : C0
        else c = (L - 0.55) / 0.45 > th ? C2 : C1
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
      }
    }
    octx.putImageData(img, 0, 0)
    // the mark on the orb stays crisp: drawn after the dither
    if (mark.complete && mark.naturalWidth) { const ms = 34 * sc * (1 + Math.sin(t * 2) * 0.12); octx.globalAlpha = easeOut(intro); octx.drawImage(mark, fx0 + 360 * sc - ms / 2, fy0 + 492 * sc - ms / 2, ms, ms); octx.globalAlpha = 1 }
  }
  function easeOut(k) { return 1 - Math.pow(1 - k, 3) }
  function loop(now) { requestAnimationFrame(loop); if (!visible || document.hidden || now - last < 40) return; last = now; frame(now) }
  size(); frame(performance.now())
  addEventListener('resize', () => { size(); frame(performance.now()) })
  if (!REDUCED) requestAnimationFrame(loop); else { intro = 1; frame(performance.now()) }
})()
