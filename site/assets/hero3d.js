// EXPOSA hero in real 3D (three.js r128), shown through a two-colour 4x4 ordered dither like Vantyx.
// Scene, in luminance only: a Bloch sphere (lat/long wireframe + shaded core + rim), two tilted orbit rings with qubits,
// a precessing state vector, a wavy particle field to the horizon, and "public keys" rising from the field into the sphere.
// The 3D frame renders into a small target; a dither pass maps it to signal orange / cream. Mouse = camera parallax,
// scroll = camera dolly. Falls back to the 2D canvas scene in dither.js when WebGL is missing.
;(() => {
  const cv = document.getElementById('heroCv')
  if (!cv || !window.THREE) return
  let gl = null
  try { gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }) } catch {}
  if (!gl) return
  window.HERO3D = true // dither.js skips its 2D hero

  const T = window.THREE, REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new T.WebGLRenderer({ canvas: cv, context: gl, antialias: false })
  renderer.setPixelRatio(1)
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 2, 0.1, 200)
  scene.fog = new T.Fog(0x000000, 18, 60)
  const W = (c) => new T.Color(c, c, c)

  // ---------- light ----------
  scene.add(new T.AmbientLight(0xffffff, 0.08))
  const key = new T.DirectionalLight(0xffffff, 1.05); key.position.set(-6, 7, 8); scene.add(key)
  const rim = new T.DirectionalLight(0xffffff, 0.55); rim.position.set(6, 2, -8); scene.add(rim)

  // ---------- the Bloch sphere ----------
  const bloch = new T.Group(); scene.add(bloch)
  const R = 2.4
  const core = new T.Mesh(new T.SphereGeometry(R * 0.985, 64, 48), new T.MeshLambertMaterial({ color: W(0.46) }))
  bloch.add(core)
  // fresnel rim: brightest at the silhouette
  const rimMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying vec3 vN;varying vec3 vV;void main(){float f=pow(1.-max(dot(vN,vV),0.),3.);gl_FragColor=vec4(vec3(f*1.1),1.);}',
  })
  bloch.add(new T.Mesh(new T.SphereGeometry(R * 1.04, 64, 48), rimMat))
  // latitude / longitude lines
  const lines = new T.Group(); bloch.add(lines)
  const lineMat = new T.LineBasicMaterial({ color: W(1) }), tubeMat = new T.MeshBasicMaterial({ color: W(0.95) })
  for (let i = 1; i < 8; i++) {
    const lat = -Math.PI / 2 + (i * Math.PI) / 8, r = Math.cos(lat) * R * 1.003, y = Math.sin(lat) * R * 1.003, pts = []
    for (let k = 0; k <= 96; k++) { const a = (k / 96) * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)) }
    lines.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 96, 0.03, 4, true), tubeMat))
  }
  for (let i = 0; i < 12; i++) {
    const lon = (i * Math.PI) / 12, pts = []
    for (let k = 0; k <= 96; k++) { const a = (k / 96) * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a) * Math.cos(lon) * R * 1.003, Math.sin(a) * R * 1.003, Math.cos(a) * Math.sin(lon) * R * 1.003)) }
    lines.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 96, 0.03, 4, true), tubeMat))
  }
  // axes |0> / |1>
  const axis = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, R * 2.9, 6), tubeMat); bloch.add(axis)
  // state vector: a shaft + a bright head that precesses
  const vec = new T.Group(); bloch.add(vec)
  const shaft = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, R, 8), new T.MeshBasicMaterial({ color: W(1) })); shaft.position.y = R / 2; vec.add(shaft)
  const head = new T.Mesh(new T.SphereGeometry(0.17, 20, 16), new T.MeshBasicMaterial({ color: W(1) })); head.position.y = R; vec.add(head)
  const halo = new T.Mesh(new T.SphereGeometry(0.42, 20, 16), new T.MeshBasicMaterial({ color: W(0.38), transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false })); head.add(halo)

  // ---------- orbit rings with qubits ----------
  const rings = []
  ;[[1.42, 1.22, 0.3, 0.55], [1.62, -0.42, 0.95, -0.38]].forEach(([rr, tx, tz, speed]) => {
    const g = new T.Group(); g.rotation.set(tx, 0, tz); scene.add(g)
    const ring = new T.Mesh(new T.TorusGeometry(R * rr, 0.035, 6, 160), new T.MeshBasicMaterial({ color: W(0.9) })); g.add(ring)
    const q = new T.Mesh(new T.SphereGeometry(0.14, 16, 12), new T.MeshBasicMaterial({ color: W(1) })); g.add(q)
    const trail = []; for (let k = 0; k < 10; k++) { const s = new T.Mesh(new T.SphereGeometry(0.1 - k * 0.008, 8, 6), new T.MeshBasicMaterial({ color: W(1 - k * 0.08), transparent: true, opacity: 1 - k * 0.09 })); g.add(s); trail.push(s) }
    rings.push({ g, q, trail, r: R * rr, speed })
  })

  // ---------- the field: a sheet of points waving to the horizon ----------
  const FX = 220, FZ = 120, fpos = new Float32Array(FX * FZ * 3)
  for (let z = 0; z < FZ; z++) for (let x = 0; x < FX; x++) { const i = (z * FX + x) * 3; fpos[i] = (x / FX - 0.5) * 70; fpos[i + 1] = 0; fpos[i + 2] = -z * 0.42 + 8 }
  const fgeo = new T.BufferGeometry(); fgeo.setAttribute('position', new T.BufferAttribute(fpos, 3))
  const fieldMat = new T.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uMouse: { value: new T.Vector2(9, 9) } },
    vertexShader: `uniform float uT;uniform vec2 uMouse;varying float vL;
      void main(){vec3 p=position;float w=sin(p.x*.35+uT*.9)*.35+sin(p.z*.5-uT*1.3+p.x*.1)*.45+sin((p.x+p.z)*.9+uT*2.)*.12;
      float d=length(p.xz-uMouse);w+=exp(-d*d*.08)*1.1*sin(d*1.6-uT*5.);p.y=w-4.3;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;float dist=-mv.z;
      gl_PointSize=clamp(60./dist,1.,6.);vL=clamp(.32+(w+.6)*.5,0.,1.)*clamp(1.4-dist/24.,0.,1.);}`,
    fragmentShader: 'varying float vL;void main(){gl_FragColor=vec4(vec3(vL),1.);}',
  })
  scene.add(new T.Points(fgeo, fieldMat))

  // ---------- public keys rising from the field into the sphere ----------
  const NK = 70, keys = []
  const keyGeo = new T.BoxGeometry(0.16, 0.16, 0.16), keyMat = new T.MeshBasicMaterial({ color: W(1) })
  const keyMesh = new T.InstancedMesh(keyGeo, keyMat, NK); scene.add(keyMesh)
  const dummy = new T.Object3D()
  const spawn = (k, t) => { const nw = innerWidth < 760; k.x = (nw ? -6 : 2) + Math.random() * (nw ? 14 : 16); k.z = -Math.random() * 22 + 4; k.t0 = t - Math.random() * 6; k.life = 5 + Math.random() * 4; k.spin = Math.random() * 6 }
  for (let i = 0; i < NK; i++) { const k = {}; spawn(k, 0); keys.push(k) }

  // ---------- dither pass ----------
  const rt = new T.WebGLRenderTarget(2, 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true })
  const post = new T.Scene(), postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const ditherMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: rt.texture }, uA: { value: new T.Color('#070906') }, uB: { value: new T.Color('#2f7d16') }, uRes: { value: new T.Vector2(2, 2) }, uMouse: { value: new T.Vector2(-9, -9) }, uT: { value: 0 }, uBox: { value: new T.Vector4(0, 0, 0, 0) } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tSrc;uniform vec3 uA,uB;uniform vec2 uRes,uMouse;uniform float uT;uniform vec4 uBox;varying vec2 vUv;
      float b2(vec2 a){a=floor(a);return fract(dot(a,vec2(.5,a.y*.75)));}
      float bayer(vec2 a){return b2(.5*a)*.25+b2(a);}
      void main(){vec2 px=floor(vUv*uRes);float L=texture2D(tSrc,vUv).r;
        vec2 d=(vUv-uMouse)*vec2(uRes.x/uRes.y,1.);L=max(L,(1.-smoothstep(0.,.16,length(d)))*.55*(.8+.2*sin(uT*3.)));
        float bx=smoothstep(uBox.x-.05,uBox.x,vUv.x)*(1.-smoothstep(uBox.z,uBox.z+.05,vUv.x))*smoothstep(uBox.y-.05,uBox.y,vUv.y)*(1.-smoothstep(uBox.w,uBox.w+.04,vUv.y));L*=1.-bx*.9;
        float th=bayer(px)+.5/16.;gl_FragColor=vec4(L>th?uB:uA,1.);}`,
  })
  post.add(new T.Mesh(new T.PlaneGeometry(2, 2), ditherMat))

  // ---------- layout, input ----------
  let lowW = 2, lowH = 2, narrow = false
  function size() {
    const r = cv.getBoundingClientRect(), cell = r.width < 700 ? 3 : 4
    lowW = Math.max(60, Math.ceil(r.width / cell)); lowH = Math.max(60, Math.ceil(r.height / cell)); narrow = r.width < 760
    renderer.setSize(lowW, lowH, false); rt.setSize(lowW, lowH)
    ditherMat.uniforms.uRes.value.set(lowW, lowH)
    cam.aspect = lowW / lowH; cam.updateProjectionMatrix()
    const kids = [...document.querySelectorAll('.hero h1 .w, .hero .sub, .hero .ctas > *, .hero .badges > *, .hero .hbottom > *')].filter((k) => k.getClientRects().length)
    if (kids.length) { // union of the heading, the paragraph and the buttons, in canvas uv (y up)
      const rs = kids.map((k) => k.getBoundingClientRect()), x0 = Math.min(...rs.map((q) => q.left)), x1 = Math.max(...rs.map((q) => q.right)), y0 = Math.min(...rs.map((q) => q.top)), y1 = Math.max(...rs.map((q) => q.bottom))
      ditherMat.uniforms.uBox.value.set((x0 - r.left) / r.width - 0.02, 1 - (y1 - r.top) / r.height - 0.025, (x1 - r.left) / r.width + 0.02, 1 - (y0 - r.top) / r.height + 0.02)
    }
    bloch.position.set(narrow ? 1.6 : 6.4, narrow ? -3.6 : 0.5, 0)
    bloch.scale.setScalar(narrow ? 0.62 : 0.86)
    rings.forEach((o) => { o.g.position.copy(bloch.position); o.g.scale.setScalar(narrow ? 0.62 : 0.86) })
  }
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, in: false }
  const hero = cv.parentElement
  hero.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect(); mouse.in = true
    mouse.tx = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.ty = ((e.clientY - r.top) / r.height) * 2 - 1
    ditherMat.uniforms.uMouse.value.set((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height)
  })
  hero.addEventListener('pointerleave', () => { mouse.in = false; mouse.tx = mouse.ty = 0; ditherMat.uniforms.uMouse.value.set(-9, -9); fieldMat.uniforms.uMouse.value.set(99, 99) })
  const ray = new T.Raycaster(), ground = new T.Plane(new T.Vector3(0, 1, 0), 4.3), hit = new T.Vector3()

  // ---------- frame ----------
  const t0 = performance.now()
  let visible = true, last = 0
  new IntersectionObserver((e) => { visible = e[0].isIntersecting }).observe(cv)
  function frame(now) {
    const t = (now - t0) / 1000
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06
    const sc = Math.min(1, scrollY / Math.max(1, innerHeight))
    cam.position.set(mouse.x * 1.6, 1.2 - mouse.y * 0.8 + sc * 2.2, 13.5 - sc * 3)
    cam.lookAt(narrow ? 0.6 : 2.2, -0.2 - sc * 0.6, 0)
    // sphere: slow turn, gentle bob, tilt towards the pointer
    bloch.rotation.set(0.28 + mouse.y * 0.12, t * 0.22 + mouse.x * 0.3, -0.18)
    bloch.position.y = (narrow ? -3.6 : 0.5) + Math.sin(t * 0.8) * 0.12
    // state vector precession (a qubit drifting around the Bloch sphere)
    vec.rotation.set(0, t * 0.9, 0.85 + Math.sin(t * 0.5) * 0.35)
    halo.scale.setScalar(1 + Math.sin(t * 4) * 0.15)
    rings.forEach((o, i) => {
      o.g.position.y = bloch.position.y
      o.g.rotation.y = t * 0.12 * (i ? -1 : 1)
      const a = t * o.speed * 2.2
      o.q.position.set(Math.cos(a) * o.r, Math.sin(a) * o.r, 0)
      o.trail.forEach((s, k) => { const b = a - (k + 1) * 0.06 * Math.sign(o.speed); s.position.set(Math.cos(b) * o.r, Math.sin(b) * o.r, 0) })
    })
    fieldMat.uniforms.uT.value = t
    if (mouse.in) { ray.setFromCamera({ x: mouse.x, y: -mouse.y }, cam); if (ray.ray.intersectPlane(ground, hit)) fieldMat.uniforms.uMouse.value.set(hit.x, hit.z) }
    // keys: rise from the field, curve into the sphere, vanish, respawn
    const target = bloch.position
    keys.forEach((k, i) => {
      let u = (t - k.t0) / k.life
      if (u > 1) { spawn(k, t); k.t0 = t; u = 0 }
      const e = u * u * (3 - 2 * u), sx = k.x, sz = k.z, sy = -4.1
      const x = sx + (target.x - sx) * e + Math.sin(u * 9 + i) * (1 - e) * 0.6
      const y = sy + (target.y - sy) * e + Math.sin(u * Math.PI) * 2.2
      const z = sz + (target.z - sz) * e
      const s = u > 0.92 ? (1 - u) / 0.08 : Math.min(1, u * 6)
      dummy.position.set(x, y, z); dummy.rotation.set(t * 2 + k.spin, t * 1.4 + k.spin, 0); dummy.scale.setScalar(Math.max(0.001, s))
      dummy.updateMatrix(); keyMesh.setMatrixAt(i, dummy.matrix)
    })
    keyMesh.instanceMatrix.needsUpdate = true
    ditherMat.uniforms.uT.value = t
    renderer.setRenderTarget(rt); renderer.render(scene, cam)
    renderer.setRenderTarget(null); renderer.render(post, postCam)
  }
  function loop(now) {
    requestAnimationFrame(loop)
    if (!visible || document.hidden || now - last < 33) return
    last = now; frame(now)
  }
  size(); frame(performance.now())
  addEventListener('load', () => { size(); frame(performance.now()) }); document.fonts?.ready.then(() => { size(); frame(performance.now()) })
  addEventListener('resize', () => { size(); frame(performance.now()) })
  if (!REDUCED) requestAnimationFrame(loop)
})()
