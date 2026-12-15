// EXPOSA hero: "the world is watching". A giant eye in a turning cloud vortex, a low sun, a vast plain with rivers
// to the horizon, a grassy hill and a person sitting on it, seen from behind. WebGL builds the scene (luminance only),
// the person is drawn on top, and the frame goes through a 4x4 ordered dither in four tones (Vantyx style).
// The pupil follows the pointer and breathes; the vortex turns; the grass moves; a glow follows the cursor.
;(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const hero = document.getElementById('top'), out = document.getElementById('heroDither')
  if (!hero || !out) return
  const octx = out.getContext('2d', { alpha: false })
  const glc = document.createElement('canvas')
  const gl = glc.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  const FS = `precision highp float;
  uniform vec2 uRes,uEye,uLook,uMouse;uniform float uT,uER,uPupil,uHor;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
  float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes;float asp=uRes.x/uRes.y;vec2 p=vec2(uv.x*asp,uv.y);
    vec2 E=vec2(uEye.x*asp,uEye.y)+uMouse*.01;vec2 d=p-E;float r=length(d),a=atan(d.y,d.x);
    vec2 sun=vec2(.9*asp,.7);float sd=length(p-sun);
    float L;
    if(uv.y>uHor){
      // sky + vortex
      float sky=.07+.16*smoothstep(1.3,.0,sd)+.05*uv.y;
      float sw=a+uT*.08+1.15/(r+.09);
      vec2 vp=vec2(cos(sw),sin(sw))*r;
      float cl=fbm(vp*4.2+vec2(0.,uT*.02))*.65+fbm(vp*11.-uT*.03)*.35;
      float ring=smoothstep(uER*1.0,uER*1.22,r)*smoothstep(1.15,.3,r);
      float lit=.35+.65*clamp(dot(normalize(d+.0001),normalize(sun-E))*.5+.5,0.,1.);
      float wall=smoothstep(uER*2.4,uER*1.05,r);
      float cloudL=mix(.04,1.,smoothstep(.3,.78,cl))*lit*(.5+.5*wall)+wall*.12;
      L=mix(sky,cloudL,ring*smoothstep(.22,.55,cl+wall*.25));
      // sun glare + rays
      L+=exp(-sd*4.8)*.42+exp(-sd*16.)*.45;float ang=atan(p.y-sun.y,p.x-sun.x);L+=pow(max(0.,sin(ang*14.+uT*.2)),24.)*exp(-sd*2.2)*.12;
      // the eye
      if(r<uER){
        vec2 c=d-uLook*uER*.32;float rr=length(c),aa=atan(c.y,c.x);
        float fib=n(vec2(aa*38./3.1416,rr*20./uER))*.6+n(vec2(aa*90./3.1416,rr*50./uER))*.4;
        float iris=mix(.28,.82,fib)*smoothstep(uER*.98,uER*.55,rr)+smoothstep(uER*.8,uER,rr)*.06;
        float limbal=smoothstep(uER*.8,uER*.98,rr);iris=mix(iris,.06,limbal*.85);
        float pup=uER*uPupil;iris=mix(iris,.0,smoothstep(pup*1.04,pup*.96,rr));
        float spec=exp(-length(c-vec2(-.35,.4)*uER)/(uER*.08))*1.4;
        L=mix(L,iris+spec,smoothstep(uER,uER*.97,r));
      }
      L+=smoothstep(uER*1.25,uER,r)*smoothstep(uER*.97,uER,r)*.55; // bright rim where the clouds meet the eye
      L=mix(L,.55,smoothstep(uHor+.12,uHor,uv.y)*.55); // haze over the horizon
    } else {
      // the plain: fields in perspective, rivers, haze
      float depth=(uHor-uv.y)/uHor;float z=1./(depth+.04);
      vec2 g=vec2((p.x-asp*.5)*z*.9,z*1.2);
      float field=fbm(g*.9)*.55+fbm(g*3.)*.25;
      float riv=smoothstep(.05,.0,abs(fbm(g*.35+3.)-.5))*smoothstep(.0,.2,depth);
      L=.08+field*.4+riv*.75*(1.-depth*.4);
      L=mix(L,.58,exp(-depth*9.)*.75);
      L+=exp(-length(p-vec2(sun.x,uHor))*2.4)*.25*(1.-depth);
    }
    // the hill in front with moving grass
    float hx=uv.x;float hill=.11+.04*sin(hx*3.1+.6)+.02*sin(hx*7.3+1.4)+.1*smoothstep(.5,1.,hx);
    float blade=n(vec2(hx*uRes.x*.55+sin(uT*1.6+hx*9.)*3.,0.))*.04;
    if(uv.y<hill+blade){
      float gk=fbm(vec2(hx*60.+sin(uT*1.3+uv.y*20.)*.6,uv.y*90.));
      L=.08+gk*.22+smoothstep(hill-.05,hill+blade,uv.y)*.35*smoothstep(.3,1.,hx);
    }
    L*=1.-.55*pow(length((uv-vec2(.55,.55))*vec2(1.,1.2))*1.15,2.4);
    gl_FragColor=vec4(vec3(clamp(L,0.,1.)),1.);}`
  let prog = null, U = {}
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
    try {
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
      for (const k of ['uRes', 'uEye', 'uLook', 'uMouse', 'uT', 'uER', 'uPupil', 'uHor']) U[k] = gl.getUniformLocation(prog, k)
    } catch (e) { prog = null; console.warn('eye shader', e.message) }
  }

  // the person sitting on the hill, from behind (unit box 100x120, origin at the seat)
  const PERSON = new Path2D('M50,2 C38,2 31,11 31,23 C31,31 34,37 39,40 L41,46 C26,48 15,55 11,68 C7,82 6,100 3,120 L97,120 C95,100 93,82 89,68 C85,55 74,48 59,46 L61,40 C66,37 69,31 69,23 C69,11 62,2 50,2 Z')
  let W = 0, H = 0, cell = 3, img = null, ctx = null
  const comp = document.createElement('canvas')
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 }
  function size() {
    const r = hero.getBoundingClientRect(); cell = 3
    W = Math.max(80, Math.ceil(r.width / cell)); H = Math.max(80, Math.ceil(r.height / cell))
    out.width = comp.width = glc.width = W; out.height = comp.height = glc.height = H
    ctx = comp.getContext('2d', { willReadFrequently: true }); img = octx.createImageData(W, H)
    if (gl && prog) gl.viewport(0, 0, W, H)
  }
  hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); mouse.tx = (e.clientX - r.left) / r.width * 2 - 1; mouse.ty = (e.clientY - r.top) / r.height * 2 - 1; mouse.px = (e.clientX - r.left) / cell; mouse.py = (e.clientY - r.top) / cell })
  hero.addEventListener('pointerleave', () => { mouse.tx = mouse.ty = 0; mouse.px = mouse.py = -1 })

  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
  const TONES = [[255, 255, 255], [208, 236, 194], [91, 194, 54], [24, 64, 14]]
  const ss = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
  const hillY = (x) => 0.11 + 0.04 * Math.sin(x * 3.1 + 0.6) + 0.02 * Math.sin(x * 7.3 + 1.4) + 0.1 * ss(0.5, 1, x)

  const t0 = performance.now(); let visible = true, last = 0, intro = 0, look = [0, 0], idle = 0
  new IntersectionObserver((e) => { visible = e[0].isIntersecting }).observe(hero)
  function frame(now) {
    const t = (now - t0) / 1000, narrow = W * cell < 760
    intro = Math.min(1, intro + 0.015)
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06
    // the eye looks at the pointer, or wanders slowly when there is none
    const wantX = mouse.px >= 0 ? mouse.tx : Math.sin(t * 0.35) * 0.6, wantY = mouse.px >= 0 ? -mouse.ty : Math.sin(t * 0.23) * 0.35
    look[0] += (wantX - look[0]) * 0.08; look[1] += (wantY - look[1]) * 0.08
    const eye = narrow ? [0.5, 0.36] : [0.72, 0.6], er = narrow ? 0.08 : 0.14
    const pupil = 0.32 + Math.sin(t * 0.8) * 0.05 + (1 - intro) * 0.25
    if (gl && prog) {
      gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uEye, eye[0], eye[1]); gl.uniform2f(U.uLook, Math.max(-1, Math.min(1, look[0])), Math.max(-1, Math.min(1, look[1])))
      gl.uniform2f(U.uMouse, mouse.x, -mouse.y); gl.uniform1f(U.uT, REDUCED ? 0 : t); gl.uniform1f(U.uER, er); gl.uniform1f(U.uPupil, pupil); gl.uniform1f(U.uHor, narrow ? 0.2 : 0.4)
      gl.drawArrays(gl.TRIANGLES, 0, 3); ctx.drawImage(glc, 0, 0)
    } else { ctx.fillStyle = '#222'; ctx.fillRect(0, 0, W, H) }
    // the person on the hill, lit from the right by the low sun
    const px = narrow ? 0.78 : 0.72, sy = hillY(px), ph = H * (narrow ? 0.11 : 0.2), pw = ph * 100 / 120
    const x0 = px * W - pw / 2 + mouse.x * 4, y0 = H - sy * H - ph * 0.92
    ctx.save(); ctx.translate(x0, y0); ctx.scale(pw / 100, ph / 120)
    ctx.fillStyle = '#121212'; ctx.fill(PERSON)
    ctx.save(); ctx.clip(PERSON); const g = ctx.createLinearGradient(100, 0, 40, 0); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.4, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 100, 120)
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(48, 50, 3, 70); ctx.restore()
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(56, 2); ctx.bezierCurveTo(70, 6, 74, 20, 72, 30); ctx.moveTo(66, 46); ctx.bezierCurveTo(82, 52, 90, 62, 92, 78); ctx.stroke()
    ctx.restore()
    // dither in four tones, with a glow around the pointer
    const src = ctx.getImageData(0, 0, W, H).data, d = img.data, gx = mouse.px, gy = mouse.py, gr = W * 0.1, fade = 1 - Math.pow(1 - intro, 3)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      let L = (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255 * fade
      if (gx >= 0) { const dx = x - gx, dy = y - gy, dd = Math.sqrt(dx * dx + dy * dy); if (dd < gr) L = Math.max(L, (1 - dd / gr) * 0.55 + L * 0.45) }
      L = 1 - L // light theme: bright sky becomes paper
      const v = Math.min(0.999, Math.max(0, L)) * 3, k = Math.floor(v), c = (v - k) > BAY[(y & 3) * 4 + (x & 3)] ? TONES[k + 1] : TONES[k]
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
    }
    octx.putImageData(img, 0, 0)
  }
  function loop(now) { requestAnimationFrame(loop); if (!visible || document.hidden || now - last < 40) return; last = now; frame(now) }
  size(); frame(performance.now())
  addEventListener('resize', () => { size(); frame(performance.now()) })
  if (!REDUCED) requestAnimationFrame(loop); else { intro = 1; frame(performance.now()) }
})()
