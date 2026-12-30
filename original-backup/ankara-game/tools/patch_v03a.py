p='/home/claude/ankara-game/src/game.js'
s=open(p,encoding='utf-8').read()
def rep(o,n,c=1):
    global s
    assert s.count(o)==c,(s.count(o),o[:70]); s=s.replace(o,n)

# ---------- renderer, ışık, gölge, gökyüzü ----------
rep("renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));",
    "renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));\nrenderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;")
rep("""scene.add(new T.HemisphereLight(0xe6efff, 0x8b8674, 0.8));
const sun = new T.DirectionalLight(0xfff0d2, 0.5);
sun.position.set(300, 500, 200);
scene.add(sun);""",
"""scene.add(new T.HemisphereLight(0xdfeaff, 0x8b8674, 0.62));
const sun = new T.DirectionalLight(0xfff0d2, 0.78);
sun.position.set(300, 500, 200); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
{ const c = sun.shadow.camera; c.left = -190; c.right = 190; c.top = 190; c.bottom = -190; c.near = 50; c.far = 1500; }
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.35;
scene.add(sun); scene.add(sun.target);
const SUNDIR = new T.Vector3(300, 500, 200).normalize();
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new T.Color(0x3f78c0) }, mid: { value: new T.Color(0x9cc0e4) }, hor: { value: new T.Color(SKY) }, sunDir: { value: SUNDIR } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.18, 0.85, h)); float s = max(dot(normalize(vP), sunDir), 0.0); c += vec3(1.0, 0.85, 0.55) * pow(s, 90.0) * 0.9 + vec3(1.0, 0.9, 0.7) * pow(s, 7.0) * 0.14; gl_FragColor = vec4(c, 1.0); }'
});
const skyDome = new T.Mesh(new T.SphereGeometry(2400, 32, 16), skyMat); skyDome.renderOrder = -10; skyDome.frustumCulled = false; scene.add(skyDome);
const clouds = new T.Group(); scene.add(clouds);
{ const ct = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
  for (let i = 0; i < 26; i++) { const sp = new T.Sprite(new T.SpriteMaterial({ map: ct, fog: false, transparent: true, opacity: 0.55 + rand() * 0.3, depthWrite: false }));
    const a = rand() * TAU, d = 700 + rand() * 1500; sp.position.set(Math.cos(a) * d, 420 + rand() * 260, Math.sin(a) * d); const k = 380 + rand() * 520; sp.scale.set(k, k * 0.42, 1); sp.renderOrder = -5; clouds.add(sp); } }
function flatMat(c, k) { return new T.MeshLambertMaterial({ color: new T.Color(c).multiplyScalar(k || 0.85), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); }""")
rep("function setEra(on) { G.era = on; canvas.classList.toggle('era', on);", "function setEra(on) { G.era = on; skyMat.uniforms.hor.value.set(on ? 0xd8c8a4 : SKY); canvas.classList.toggle('era', on);")

# ---------- yollar: Lambert + gölge ----------
rep("g.fillStyle = '#3b3b3f'; g.fillRect(0, 0, w, h);\n    for (let i = 0; i < 400", "g.fillStyle = '#34353a'; g.fillRect(0, 0, w, h);\n    for (let i = 0; i < 400")
rep("new T.MeshBasicMaterial({ color: 0xaaa89c, depthWrite: false })", "new T.MeshLambertMaterial({ color: 0x8c8a80, depthWrite: false })")
rep("new T.MeshBasicMaterial({ map: t, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })", "new T.MeshLambertMaterial({ map: t, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })")
rep("sw.rotation.x = -Math.PI / 2; sw.position.y = 0.08; sw.renderOrder = 1;", "sw.rotation.x = -Math.PI / 2; sw.position.y = 0.08; sw.renderOrder = 1; sw.receiveShadow = true;")
rep("rd.rotation.x = -Math.PI / 2; rd.position.y = 0.12; rd.renderOrder = 10 + i;", "rd.rotation.x = -Math.PI / 2; rd.position.y = 0.12; rd.renderOrder = 10 + i; rd.receiveShadow = true;")
rep("const asph = new T.MeshBasicMaterial({ color: 0x3b3b3f, depthWrite: false,", "const asph = new T.MeshLambertMaterial({ color: 0x34353a, depthWrite: false,")
rep("p.rotation.x = -Math.PI / 2; p.position.set(I.x, 0.13, I.z); p.renderOrder = 300; scene.add(p);", "p.rotation.x = -Math.PI / 2; p.position.set(I.x, 0.13, I.z); p.renderOrder = 300; p.receiveShadow = true; scene.add(p);")
rep("m.rotation.x = -Math.PI / 2; m.position.set(q.x, 0.03, q.z); m.renderOrder = 1 + i; scene.add(m);", "m.rotation.x = -Math.PI / 2; m.position.set(q.x, 0.03, q.z); m.renderOrder = 1 + i; m.receiveShadow = true; scene.add(m);")
rep("inner.rotation.x = -Math.PI / 2; inner.position.set((RX0 + RX1) / 2, 0, (RZ0 + RZ1) / 2); scene.add(inner);", "inner.rotation.x = -Math.PI / 2; inner.position.set((RX0 + RX1) / 2, 0, (RZ0 + RZ1) / 2); inner.receiveShadow = true; scene.add(inner);")
rep("const m = new T.Mesh(new T.PlaneGeometry(p.w, p.d), new T.MeshBasicMaterial({ color: p.color, depthWrite: false }));\n  m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.1, p.z); m.renderOrder = 5; scene.add(m);",
    "const m = new T.Mesh(new T.PlaneGeometry(p.w, p.d), flatMat(p.color));\n  m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.1, p.z); m.renderOrder = 5; m.receiveShadow = true; scene.add(m);")
rep("const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color, depthWrite: false }));\n  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.1, z); m.renderOrder = 5; scene.add(m);",
    "const m = new T.Mesh(new T.PlaneGeometry(w, d), flatMat(color));\n  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.1, z); m.renderOrder = 5; m.receiveShadow = true; scene.add(m);")

# ---------- binalar: doku, parça (chunk), AO gradyanı, çatı detayı ----------
a=s.index("const facade = canvasTex(64, 64"); b=s.index("const ZT = {")
newb=r'''const facade = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d6d3ca'; g.fillRect(0, h - 12, w, 12); g.fillStyle = '#9a9a96'; g.fillRect(0, h - 12, w, 2);
  g.fillStyle = '#c9ccd0'; g.fillRect(26, 16, 76, 70);
  const gr = g.createLinearGradient(0, 20, 0, 82); gr.addColorStop(0, '#9db6cf'); gr.addColorStop(0.5, '#4e6882'); gr.addColorStop(1, '#33475c');
  g.fillStyle = gr; g.fillRect(30, 20, 68, 62);
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(30, 20); g.lineTo(66, 20); g.lineTo(30, 58); g.fill();
  g.fillStyle = '#c9ccd0'; g.fillRect(63, 20, 2, 62); g.fillRect(30, 50, 68, 2);
  g.fillStyle = '#b4b2a8'; g.fillRect(22, 86, 84, 5);
}, true);
const bChunks = new Map();
function chunkArr(x, z) { const k = Math.floor(x / 450) * 1000 + Math.floor(z / 450); let a = bChunks.get(k); if (!a) { a = { pos: [], nor: [], uv: [], col: [], idx: [] }; bChunks.set(k, a); } return a; }
function addBuilding(x0, x1, z0, z1, h, color, y0) {
  y0 = y0 || 0;
  const A = chunkArr((x0 + x1) / 2, (z0 + z1) / 2);
  const c = new T.Color(color), W = x1 - x0, D = z1 - z0;
  const faces = [
    [[x0, y0, z1], [x1, y0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], W],
    [[x1, y0, z0], [x0, y0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], W],
    [[x1, y0, z1], [x1, y0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], D],
    [[x0, y0, z0], [x0, y0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], D],
  ];
  for (const f of faces) {
    const base = A.pos.length / 3;
    for (let i = 0; i < 4; i++) { const k = i < 2 ? (y0 ? 0.9 : 0.68) : 1; A.pos.push(...f[i]); A.nor.push(...f[4]); A.col.push(c.r * k, c.g * k, c.b * k); }
    const u = Math.max(1, Math.round(f[5] / 4)), v = Math.max(1, Math.round((h - y0) / 3.5));
    A.uv.push(0, 0, u, 0, u, v, 0, v);
    A.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const base = A.pos.length / 3, rc = c.clone().multiplyScalar(0.8);
  for (const pt of [[x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0]]) { A.pos.push(...pt); A.nor.push(0, 1, 0); A.col.push(rc.r, rc.g, rc.b); A.uv.push(0.02, 0.02); }
  A.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  if (!y0) colBox(x0, x1, z0, z1);
}
'''
s=s[:a]+newb+s[b:]
a=s.index("  const g = new T.BufferGeometry();\n  g.setAttribute('position', new T.Float32BufferAttribute(bArr.pos, 3));")
e="vertexColors: true })));"; b=s.index(e,a)+len(e)
s=s[:a]+r'''  const fm = new T.MeshLambertMaterial({ map: facade, vertexColors: true });
  for (const A of bChunks.values()) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(A.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(A.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(A.uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(A.col, 3));
    g.setIndex(A.idx); g.computeBoundingSphere();
    const m = new T.Mesh(g, fm); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }'''+s[b:]
rep("    addBuilding(x0, x1, z0, z1, h, pick(p.pal));\n",
    "    addBuilding(x0, x1, z0, z1, h, pick(p.pal));\n    if (h > 12 && rand() < 0.65) { const rx = x + rr(-w * 0.15, w * 0.15), rz = z + rr(-d * 0.15, d * 0.15); addBuilding(rx - 2.6, rx + 2.6, rz - 2.2, rz + 2.2, h + 2.6, 0xb9b4a8, h); }\n")

# ---------- araçlar ----------
a=s.index("function makeVehicleModel(type, color) {"); b=s.index("const vehicles = [];")
newv=r'''const pmCache = {};
const phong = (c, sh, sp) => { const k = c + '_' + sh + '_' + sp; return pmCache[k] || (pmCache[k] = new T.MeshPhongMaterial({ color: c, shininess: sh === undefined ? 60 : sh, specular: sp === undefined ? 0x444444 : sp })); };
const GLASS = new T.MeshPhongMaterial({ color: 0x1b2733, shininess: 120, specular: 0x99aabb });
const CHROME = phong(0xb8bcc2, 90, 0xffffff), TIRE = phong(0x151515, 8, 0x111111), HUB = phong(0xc9ccd0, 80, 0xffffff);
const LIGHTON = new T.MeshBasicMaterial({ color: 0xfff6c8 }), TAILM = new T.MeshBasicMaterial({ color: 0xd01818 }), SIGN = new T.MeshBasicMaterial({ color: 0xfff2a8 });
function MB() {
  const parts = new Map();
  const api = {
    add(geo, m, x, y, z, rx, ry, rz) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(1, 1, 1)));
      let a = parts.get(m); if (!a) { a = []; parts.set(m, a); } a.push(g);
    },
    box(w, h, d, m, x, y, z) { api.add(new T.BoxGeometry(w, h, d), m, x, y + h / 2, z); },
    wheel(r, wd, x, y, z) { api.add(new T.CylinderGeometry(r, r, wd, 14), TIRE, x, y, z, 0, 0, Math.PI / 2); api.add(new T.CylinderGeometry(r * 0.55, r * 0.55, wd + 0.04, 10), HUB, x, y, z, 0, 0, Math.PI / 2); },
    frus(wb, wt, h, lb, lt, zs, m, x, y, z) {
      const P = [[-wb / 2, 0, -lb / 2], [wb / 2, 0, -lb / 2], [wb / 2, 0, lb / 2], [-wb / 2, 0, lb / 2], [-wt / 2, h, -lt / 2 + zs], [wt / 2, h, -lt / 2 + zs], [wt / 2, h, lt / 2 + zs], [-wt / 2, h, lt / 2 + zs]];
      const pos = []; for (const q of [[4, 5, 1, 0], [3, 2, 6, 7], [2, 1, 5, 6], [0, 3, 7, 4], [7, 6, 5, 4]]) { const [a, b, c, d] = q.map(i => P[i]); pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); api.add(g, m, x, y, z);
    },
    build() {
      const grp = new T.Group();
      for (const [m, gs] of parts) {
        let n = 0; for (const g of gs) n += g.attributes.position.count;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
        for (const g of gs) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
        const G2 = new T.BufferGeometry(); G2.setAttribute('position', new T.BufferAttribute(pos, 3)); G2.setAttribute('normal', new T.BufferAttribute(nor, 3));
        const me = new T.Mesh(G2, m); me.castShadow = true; grp.add(me);
      }
      return grp;
    },
  };
  return api;
}
function makeVehicleModel(type, color) {
  const d = VT[type], b = MB(), L = d.len, W = d.wid;
  if (type === 'sedan' || type === 'taxi') {
    const body = phong(type === 'taxi' ? 0xf2c200 : color, 70, 0x555555);
    b.box(W, 0.5, L * 0.97, body, 0, 0.3, 0);
    b.box(W * 0.94, 0.16, L * 0.5, body, 0, 0.78, L * 0.22);                        // kaput
    b.frus(W * 0.9, W * 0.8, 0.6, L * 0.5, L * 0.32, -0.1, GLASS, 0, 0.8, -0.35);   // kabin camları
    b.box(W * 0.78, 0.07, L * 0.3, body, 0, 1.38, -0.46);                           // tavan
    b.box(W * 0.98, 0.16, 0.16, CHROME, 0, 0.3, L / 2); b.box(W * 0.98, 0.16, 0.16, CHROME, 0, 0.3, -L / 2);
    for (const sx of [-1, 1]) { b.box(0.4, 0.14, 0.06, LIGHTON, sx * W * 0.34, 0.6, L / 2 + 0.01); b.box(0.4, 0.14, 0.06, TAILM, sx * W * 0.34, 0.6, -L / 2 - 0.01); }
    if (type === 'taxi') { b.box(0.8, 0.2, 0.3, SIGN, 0, 1.45, -0.46); b.box(W * 0.98, 0.06, L * 0.2, phong(0x111111), 0, 0.5, 0); }
  } else if (type === 'dolmus') {
    const body = phong(0xf2f2ee, 60, 0x444444);
    b.box(W, 1.35, L, body, 0, 0.45, 0);
    b.box(W + 0.02, 0.45, L * 0.82, GLASS, 0, 1.15, -0.3);
    b.frus(W * 0.98, W * 0.9, 0.5, 0.9, 0.5, 0, GLASS, 0, 1.0, L / 2 - 0.5);
    b.box(W + 0.03, 0.14, L, phong(0xe0b500), 0, 0.8, 0);
    b.box(W * 0.9, 0.08, L * 0.9, body, 0, 1.8, 0);
    for (const sx of [-1, 1]) { b.box(0.4, 0.16, 0.06, LIGHTON, sx * W * 0.34, 0.65, L / 2 + 0.01); b.box(0.4, 0.16, 0.06, TAILM, sx * W * 0.34, 0.65, -L / 2 - 0.01); }
    b.box(W * 0.98, 0.16, 0.16, CHROME, 0, 0.35, L / 2);
  } else {
    b.box(W, 2.3, L, phong(0xf4f4f2, 50, 0x333333), 0, 0.5, 0);
    b.box(W + 0.04, 0.7, L - 0.3, phong(0x1f4fa8, 50, 0x333333), 0, 0.5, 0);
    b.box(W + 0.05, 0.95, L - 1.4, GLASS, 0, 1.55, -0.2);
    b.box(W * 0.8, 0.45, L * 0.3, phong(0xcfd2d6), 0, 2.8, -1);
    b.box(1.6, 0.35, 0.08, SIGN, 0, 2.55, L / 2 + 0.02);
    b.frus(W * 0.98, W * 0.94, 1.0, 0.8, 0.5, 0, GLASS, 0, 1.55, L / 2 - 0.3);
    for (const sx of [-1, 1]) { b.box(0.5, 0.2, 0.07, LIGHTON, sx * W * 0.38, 0.75, L / 2 + 0.02); b.box(0.5, 0.2, 0.07, TAILM, sx * W * 0.38, 0.75, -L / 2 - 0.02); }
    b.box(W * 1.0, 0.2, 0.2, CHROME, 0, 0.4, L / 2);
  }
  const wr = type === 'bus' ? 0.5 : 0.37, wz = type === 'bus' ? [L * 0.33, -L * 0.33, -L * 0.15] : [L * 0.32, -L * 0.32];
  for (const sx of [-1, 1]) for (const z of wz) b.wheel(wr, 0.26, sx * (W / 2 - 0.08), wr, z);
  return b.build();
}
'''
s=s[:a]+newv+s[b:]

# ---------- insan modeli (eklemli) ----------
a=s.index("function makePerson(shirt, pants, skin, hair, robot) {"); b=s.index("/* ================= KARAKTERLER & GÖREVLER")
newp=r'''function makePerson(shirt, pants, skin, hair, robot) {
  const g = new T.Group(); g.userData.legs = []; g.userData.arms = [];
  const P = (geo, m, parent, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const limb = (parent, x, y, z, list) => { const q = new T.Group(); q.position.set(x, y, z); parent.add(q); list.push(q); return q; };
  if (robot) {
    const metal = phong(0xb9c4d0, 90, 0xffffff), dark = phong(0x5d6b7a, 50, 0x666666), glow = new T.MeshBasicMaterial({ color: 0x40c4ff });
    for (const sx of [-0.18, 0.18]) { const l = limb(g, sx, 0.85, 0, g.userData.legs); P(new T.BoxGeometry(0.24, 0.8, 0.28), dark, l, 0, -0.4, 0); P(new T.BoxGeometry(0.28, 0.1, 0.4), metal, l, 0, -0.8, 0.05); }
    P(new T.BoxGeometry(0.8, 0.85, 0.5), metal, g, 0, 1.25, 0);
    const clockTex = canvasTex(128, 128, (c) => {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 64, 58, 0, TAU); c.fill();
      c.strokeStyle = '#1565c0'; c.lineWidth = 6; c.stroke(); c.strokeStyle = '#222'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 24); c.stroke(); c.beginPath(); c.moveTo(64, 64); c.lineTo(92, 74); c.stroke();
    });
    P(new T.CircleGeometry(0.28, 20), new T.MeshBasicMaterial({ map: clockTex }), g, 0, 1.3, 0.26);
    P(new T.BoxGeometry(0.7, 0.55, 0.5), phong(0xd7dee6, 90, 0xffffff), g, 0, 1.95, 0);
    P(new T.BoxGeometry(0.5, 0.12, 0.05), glow, g, 0, 2.0, 0.26);
    P(new T.CylinderGeometry(0.03, 0.03, 0.35, 6), dark, g, 0, 2.4, 0);
    P(new T.SphereGeometry(0.08, 8, 6), new T.MeshBasicMaterial({ color: 0xff5252 }), g, 0, 2.62, 0);
    for (const sx of [-1, 1]) { const a = limb(g, sx * 0.52, 1.6, 0, g.userData.arms); P(new T.BoxGeometry(0.16, 0.7, 0.16), dark, a, 0, -0.35, 0); P(new T.SphereGeometry(0.1, 8, 6), metal, a, 0, -0.74, 0); }
    g.userData.robot = true;
  } else {
    const skinM = phong(skin, 20, 0x222222), shirtM = phong(shirt, 18, 0x111111), pantsM = phong(pants, 18, 0x111111), shoe = phong(0x222222, 30, 0x222222);
    for (const sx of [-0.14, 0.14]) { const l = limb(g, sx, 0.88, 0, g.userData.legs); P(new T.BoxGeometry(0.2, 0.78, 0.24), pantsM, l, 0, -0.4, 0); P(new T.BoxGeometry(0.22, 0.1, 0.34), shoe, l, 0, -0.83, 0.05); }
    P(new T.BoxGeometry(0.46, 0.2, 0.28), pantsM, g, 0, 0.94, 0);
    P(new T.BoxGeometry(0.5, 0.6, 0.3), shirtM, g, 0, 1.24, 0);
    for (const sx of [-1, 1]) { const a = limb(g, sx * 0.34, 1.5, 0, g.userData.arms); P(new T.BoxGeometry(0.14, 0.55, 0.16), shirtM, a, 0, -0.27, 0); P(new T.BoxGeometry(0.12, 0.12, 0.13), skinM, a, 0, -0.6, 0); }
    P(new T.CylinderGeometry(0.07, 0.07, 0.1, 8), skinM, g, 0, 1.56, 0);
    P(new T.SphereGeometry(0.17, 12, 10), skinM, g, 0, 1.72, 0);
    P(new T.SphereGeometry(0.185, 12, 8, 0, TAU, 0, Math.PI * 0.55), phong(hair, 12, 0x111111), g, 0, 1.74, -0.005);
  }
  return g;
}
'''
s=s[:a]+newp+s[b:]

# ---------- ağaç gölgesi, sokak aydınlatması, yaya geçidi ----------
rep("  scene.add(crown); scene.add(trunk);\n}", r'''  crown.castShadow = true; trunk.castShadow = true;
  scene.add(crown); scene.add(trunk);
}
function buildStreetFurniture() {
  const lamps = [];
  for (const r of ROADS) {
    if (r.w < 20 || r.kind === 'ring') continue;
    const off = r.w / 2 + 2.2, step = 60;
    for (let t = r.smin + 30; t < r.smax - 20; t += step) {
      const side = ((t / step) | 0) % 2 ? 1 : -1;
      const x = r.horiz ? t : r.x0 + side * off, z = r.horiz ? r.z0 + side * off : t;
      const o = roadAt(x, z, 1.5); if (o && o !== r) continue;
      let blocked = false; for (const q of RESERVED) if (x > q[0] && x < q[1] && z > q[2] && z < q[3]) { blocked = true; break; }
      if (!blocked) lamps.push([x, z, r.horiz ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
    }
  }
  const n = lamps.length;
  const pole = new T.InstancedMesh(new T.CylinderGeometry(0.1, 0.16, 7.5, 6), phong(0x4a4d52, 30, 0x222222), n);
  const arm = new T.InstancedMesh(new T.BoxGeometry(2.2, 0.12, 0.12), phong(0x4a4d52, 30, 0x222222), n);
  const head = new T.InstancedMesh(new T.BoxGeometry(0.9, 0.18, 0.4), new T.MeshBasicMaterial({ color: 0xfff2c0 }), n);
  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(1, 1, 1);
  lamps.forEach((l, i) => {
    q.setFromEuler(e.set(0, l[2], 0));
    m.compose(new T.Vector3(l[0], 3.75, l[1]), q, sc); pole.setMatrixAt(i, m);
    const dx = Math.sin(l[2]) * 1.0, dz = Math.cos(l[2]) * 1.0;
    m.compose(new T.Vector3(l[0] + Math.cos(l[2]) * 1.0, 7.5, l[1] - Math.sin(l[2]) * 1.0), q, sc); arm.setMatrixAt(i, m);
    m.compose(new T.Vector3(l[0] + Math.cos(l[2]) * 1.9, 7.4, l[1] - Math.sin(l[2]) * 1.9), q, sc); head.setMatrixAt(i, m);
  });
  pole.castShadow = true; scene.add(pole); scene.add(arm); scene.add(head);
  // yaya geçitleri (iki ana caddenin kesişimlerinde)
  const zs = [];
  for (const I of INTERS) {
    if (I.h.w < 22 || I.v.w < 22 || I.h.kind === 'ring' || I.v.kind === 'ring') continue;
    for (const dir of [-1, 1]) {
      const zx = I.x + dir * (I.v.w / 2 + 3.5);               // yatay yola dik geçit (x sabit): şeritler z boyunca
      for (let k = -I.h.w / 2 + 1.2; k < I.h.w / 2 - 0.6; k += 1.7) zs.push([zx, I.z + k, 0]);
      const zz = I.z + dir * (I.h.w / 2 + 3.5);
      for (let k = -I.v.w / 2 + 1.2; k < I.v.w / 2 - 0.6; k += 1.7) zs.push([I.x + k, zz, 1]);
    }
  }
  const cw = new T.InstancedMesh(new T.BoxGeometry(0.9, 0.06, 3.6), new T.MeshLambertMaterial({ color: 0xe8e8e2 }), zs.length), cw2 = new T.Matrix4();
  zs.forEach((z, i) => { q.setFromEuler(e.set(0, z[2] ? Math.PI / 2 : 0, 0)); cw2.compose(new T.Vector3(z[0], 0.16, z[1]), q, sc); cw.setMatrixAt(i, cw2); });
  cw.receiveShadow = true; scene.add(cw);
}''')
rep("buildLandmarks();\nbuildLandmarks2();\nbuildCity();\nbuildTrees();", "buildLandmarks();\nbuildLandmarks2();\nbuildCity();\nbuildTrees();\nbuildStreetFurniture();")

# ---------- gölge/güneş/gökyüzü takibi ----------
rep("  renderer.render(scene, camera);\n}\n", r'''  const fx = G.state === 'menu' ? 0 : player.x, fz = G.state === 'menu' ? -60 : player.z;
  sun.target.position.set(fx, 0, fz); sun.position.set(fx + 300, 500, fz + 200); sun.target.updateMatrixWorld();
  skyDome.position.copy(camera.position); clouds.position.set(camera.position.x, 0, camera.position.z);
  renderer.render(scene, camera);
}
''')
# landmark vb. Lambert yapılara gölge
rep("buildHUDDUMMY", "", 0) if False else None
rep("$('loading').classList.add('hidden');", r'''scene.traverse((o) => {
  if (o.isMesh && !o.isInstancedMesh && o.material && o.material.isMeshLambertMaterial && o.geometry && o.geometry.type !== 'PlaneGeometry' && o.geometry.type !== 'CircleGeometry' && !o.castShadow) { o.castShadow = true; o.receiveShadow = true; }
});
$('loading').classList.add('hidden');''')
open(p,'w',encoding='utf-8').write(s)
print('ok')
