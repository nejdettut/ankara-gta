/* ANKARA — Açık Dünya • Prototip v0.1 (Kızılay–Ulus dikey dilimi)
   Stilize harita: gerçek sokak/cadde adları ve simge yapılar, yaklaşık konumlarla. */
(function () {
'use strict';
const T = THREE;
const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rand = mulberry32(2026);
const rr = (a, b) => a + (b - a) * rand();
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

try { boot(); } catch (e) {
  const d = document.createElement('pre');
  d.style.cssText = 'position:fixed;inset:0;background:#200;color:#faa;padding:20px;z-index:99;white-space:pre-wrap';
  d.textContent = 'Oyun başlatılamadı:\n' + (e && e.stack || e);
  document.body.appendChild(d);
  throw e;
}

function boot() {

/* ================= SAHNE ================= */
const canvas = $('c');
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
let composer = null, bloomPass = null, finalPass = null; const GFX = { q: 2, hdr: false };
const scene = new T.Scene();
const SKY = 0xcfdbe6;
scene.background = new T.Color(SKY);
scene.fog = new T.Fog(SKY, 260, 1150);
const camera = new T.PerspectiveCamera(62, 1, 1, 2600);
const hemi = new T.HemisphereLight(0xdfeaff, 0x8b8674, 0.62); scene.add(hemi);
const sun = new T.DirectionalLight(0xfff0d2, 0.78);
sun.position.set(300, 500, 200); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
{ const c = sun.shadow.camera; c.left = -190; c.right = 190; c.top = 190; c.bottom = -190; c.near = 50; c.far = 1500; }
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.35;
scene.add(sun); scene.add(sun.target);
const SUNDIR = new T.Vector3(300, 500, 200).normalize();
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new T.Color(0x3f78c0) }, mid: { value: new T.Color(0x9cc0e4) }, hor: { value: new T.Color(SKY) }, sunDir: { value: SUNDIR }, moonDir: { value: new T.Vector3(0, -1, 0) }, night: { value: 0 }, cover: { value: 0 }, sunCol: { value: new T.Color(0xffd9a0) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 sunCol; uniform float night; uniform float cover; varying vec3 vP;
  float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
  void main(){ vec3 d = normalize(vP); float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.18, 0.85, h));
    float s = max(dot(d, sunDir), 0.0); float vis = 1.0 - cover * 0.9;
    c += sunCol * (pow(s, 90.0) * 0.9 + pow(s, 7.0) * 0.16 * (1.0 - night)) * vis;
    c += sunCol * smoothstep(0.9992, 0.9998, s) * 3.0 * vis;
    if (night > 0.02 && d.y > -0.02) {
      vec3 g = floor(d * 190.0); float r = h3(g); float tw = step(0.9965, r) * (0.55 + 0.45 * h3(g + 3.0));
      c += vec3(0.85, 0.9, 1.0) * tw * night * (1.0 - cover) * smoothstep(0.0, 0.18, d.y);
      float m = dot(d, moonDir); c += vec3(0.8, 0.88, 1.0) * smoothstep(0.99935, 0.9996, m) * 2.2 * night * (1.0 - cover * 0.8);
      c += vec3(0.35, 0.45, 0.7) * pow(max(m, 0.0), 40.0) * 0.35 * night * (1.0 - cover);
    }
    gl_FragColor = vec4(c, 1.0); }`
});
const skyDome = new T.Mesh(new T.SphereGeometry(2400, 32, 16), skyMat); skyDome.renderOrder = -10; skyDome.frustumCulled = false; scene.add(skyDome);
const clouds = new T.Group(); scene.add(clouds); const cloudMats = [];
{ const ct = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
  for (let i = 0; i < 26; i++) { const sp = new T.Sprite(new T.SpriteMaterial({ map: ct, fog: false, transparent: true, opacity: 0.55 + rand() * 0.3, depthWrite: false }));
    const a = rand() * TAU, d = 700 + rand() * 1500; sp.position.set(Math.cos(a) * d, 420 + rand() * 260, Math.sin(a) * d); const k = 380 + rand() * 520; sp.scale.set(k, k * 0.42, 1); sp.renderOrder = -5; clouds.add(sp); cloudMats.push(sp.material); sp.material.userData.o = sp.material.opacity; } }
function flatMat(c, k) { return new T.MeshLambertMaterial({ color: new T.Color(c).multiplyScalar(k || 0.85), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); }

const matCache = {};
const mat = (c) => matCache[c] || (matCache[c] = new T.MeshLambertMaterial({ color: c }));
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new T.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
function bx(parent, w, h, d, color, x, y, z) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y + h / 2, z); parent.add(m); return m;
}
function cyl(parent, rt, rb, h, color, x, y, z, seg) {
  const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 14), mat(color));
  m.position.set(x, y + h / 2, z); parent.add(m); return m;
}
function label(text, x, y, z, scale, color) {
  const tex = canvasTex(512, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'bold 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, w / 2, h / 2);
    g.fillStyle = color || '#fff'; g.fillText(text, w / 2, h / 2);
  });
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true }));
  s.position.set(x, y, z); s.scale.set(scale, scale * 96 / 512, 1); s.renderOrder = 500;
  scene.add(s); return s;
}

/* ================= GERÇEK DÜNYA (OpenStreetMap) ================= */
const LAT0 = 39.9208, LON0 = 32.8541, KZ = 110574.0, KX = 111320.0 * Math.cos(LAT0 * Math.PI / 180);
const LL = (lat, lon) => ({ x: (lon - LON0) * KX, z: (LAT0 - lat) * KZ });
const RX0 = -20000, RX1 = 17000, RZ0 = -7000, RZ1 = 6000;
const TILE = 1000, TILE_URL = 'data/tiles/';
const ROADS = [], INTERS = [], ZONES = [];
const RESERVED = [], LAKES = [], PARKS = [], treeSpots = [], extraB = [];
const reserveRect = () => {};
let TILEIDX = {}, OVERVIEW = null;

/* ---- çarpışma ---- */
const CELL = 80, CO = 400; const grid = new Map(); let stampN = 0;
const LM_COLL = []; let inCity = false;
const cellKey = (i, j) => (i + CO) * 4096 + (j + CO);
function addCollider(c, tile) {
  let x0, x1, z0, z1;
  if (c.t === 0 || c.t === 2) { x0 = c.x0; x1 = c.x1; z0 = c.z0; z1 = c.z1; } else { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
  const keys = [];
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
    const k = cellKey(i, j); let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(c); keys.push(k);
  }
  if (tile) tile.cols.push([c, keys]); else LM_COLL.push(c);
}
function removeColliders(tile) {
  for (const [c, keys] of tile.cols) for (const k of keys) { const a = grid.get(k); if (!a) continue; const ix = a.indexOf(c); if (ix >= 0) a.splice(ix, 1); if (!a.length) grid.delete(k); }
  tile.cols = [];
}
const colBox = (x0, x1, z0, z1, h) => addCollider({ t: 0, x0, x1, z0, z1, h: h || 60 });
const colCirc = (x, z, r, h) => addCollider({ t: 1, x, z, r, h: h || 60 });
function queryColl(x, z, rad) {
  const out = []; stampN++;
  for (let i = Math.floor((x - rad) / CELL); i <= Math.floor((x + rad) / CELL); i++) for (let j = Math.floor((z - rad) / CELL); j <= Math.floor((z + rad) / CELL); j++) {
    const a = grid.get(cellKey(i, j)); if (!a) continue;
    for (const c of a) if (c._s !== stampN) { c._s = stampN; out.push(c); }
  }
  return out;
}
function pushOut(p, r) {
  let hit = false;
  for (const c of queryColl(p.x, p.z, r + 1)) {
    if (c.t === 0) {
      const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 < 1e-6) {
          const l = p.x - c.x0, rt = c.x1 - p.x, tp = p.z - c.z0, bt = c.z1 - p.z, m = Math.min(l, rt, tp, bt);
          if (m === l) p.x = c.x0 - r; else if (m === rt) p.x = c.x1 + r; else if (m === tp) p.z = c.z0 - r; else p.z = c.z1 + r;
        } else { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        hit = true;
      }
    } else if (c.t === 1) {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), mr = r + c.r;
      if (d < mr) { if (d < 1e-6) p.x += mr; else { p.x = c.x + dx / d * mr; p.z = c.z + dz / d * mr; } hit = true; }
    } else {
      if (p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
      const P = c.pts, n = P.length / 2; let inside = false, bd = 1e18, qx = 0, qz = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = P[j * 2], az = P[j * 2 + 1], bx = P[i * 2], bz = P[i * 2 + 1];
        if ((az > p.z) !== (bz > p.z) && p.x < (bx - ax) * (p.z - az) / (bz - az) + ax) inside = !inside;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((p.x - ax) * dx + (p.z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + dx * t, ez = az + dz * t, d2 = (p.x - ex) ** 2 + (p.z - ez) ** 2; if (d2 < bd) { bd = d2; qx = ex; qz = ez; }
      }
      const d = Math.sqrt(bd);
      if (inside) { const dx = qx - p.x, dz = qz - p.z, l = Math.hypot(dx, dz) || 1; p.x = qx + dx / l * r; p.z = qz + dz / l * r; hit = true; }
      else if (d < r) { const l = d || 1; p.x = qx + (p.x - qx) / l * r; p.z = qz + (p.z - qz) / l * r; hit = true; }
    }
  }
  return hit;
}

/* ---- yol indeksi ---- */
const SEGCELL = 60, segGrid = new Map(); let DRIVE = [], WALK = [];
const NIDX = new Map();
const sk = (i, j) => (i + 600) * 8192 + (j + 600);
function addWay(tile, w) {
  tile.ways.push(w);
  const P = w.pts, n = P.length / 2;
  w.cum = new Float32Array(n); let L = 0;
  for (let i = 1; i < n; i++) { L += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]); w.cum[i] = L; }
  w.len = L;
  if (w.c <= 9) for (let i = 0; i < n - 1; i++) {
    const seg = { w, i, ax: P[i * 2], az: P[i * 2 + 1], bx: P[i * 2 + 2], bz: P[i * 2 + 3] };
    const x0 = Math.min(seg.ax, seg.bx) - w.w, x1 = Math.max(seg.ax, seg.bx) + w.w, z0 = Math.min(seg.az, seg.bz) - w.w, z1 = Math.max(seg.az, seg.bz) + w.w;
    for (let a = Math.floor(x0 / SEGCELL); a <= Math.floor(x1 / SEGCELL); a++) for (let b = Math.floor(z0 / SEGCELL); b <= Math.floor(z1 / SEGCELL); b++) {
      const k = sk(a, b); let arr = segGrid.get(k); if (!arr) { arr = []; segGrid.set(k, arr); } arr.push(seg); tile.segs.push([k, seg]);
    }
  }
  if (w.drive) for (let i = 0; i < n; i++) { const k = P[i * 2] + ',' + P[i * 2 + 1]; let a = NIDX.get(k); if (!a) { a = []; NIDX.set(k, a); } a.push({ w, i }); tile.nodes.push(k); }
}
function removeWays(tile) {
  for (const [k, seg] of tile.segs) { const a = segGrid.get(k); if (!a) continue; const ix = a.indexOf(seg); if (ix >= 0) a.splice(ix, 1); if (!a.length) segGrid.delete(k); }
  for (const k of tile.nodes) { const a = NIDX.get(k); if (!a) continue; const f = a.filter(e => e.w.tile !== tile); if (f.length) NIDX.set(k, f); else NIDX.delete(k); }
  tile.segs = []; tile.nodes = []; tile.ways = [];
}
function rebuildLists() {
  DRIVE = []; WALK = [];
  for (const t of tiles.values()) if (t.state === 'built') for (const w of t.ways) { if (w.drive && w.len > 15) DRIVE.push(w); if (w.c >= 3 && w.c <= 10 && w.len > 12) WALK.push(w); }
}
function nearestSeg(x, z, rad, maxClass) {
  let best = null, bd = 1e18;
  for (let a = Math.floor((x - rad) / SEGCELL); a <= Math.floor((x + rad) / SEGCELL); a++) for (let b = Math.floor((z - rad) / SEGCELL); b <= Math.floor((z + rad) / SEGCELL); b++) {
    const arr = segGrid.get(sk(a, b)); if (!arr) continue;
    for (const s of arr) {
      if (maxClass && s.w.c > maxClass) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz; let t = l2 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = s.ax + dx * t, pz = s.az + dz * t, d = Math.hypot(x - px, z - pz) - s.w.w / 2 - (s.w.c >= 10 ? 0 : 0);
      const score = d - (s.w.c <= 5 ? 0.5 : 0);
      if (score < bd) { bd = score; best = { seg: s, w: s.w, px, pz, t, d }; }
    }
  }
  return best && best.d <= rad ? best : null;
}
function roadAt(x, z, margin) { const q = nearestSeg(x, z, (margin || 0) + 0.01, 9); return q ? q.w : null; }
function wayPoint(w, s, dir, lat, out) {
  const P = w.pts, n = w.cum.length; s = clamp(s, 0, w.len);
  let i = 0, lo = 0, hi = n - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (w.cum[m] <= s) lo = m; else hi = m; } i = lo;
  const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3], sl = w.cum[i + 1] - w.cum[i] || 1, t = (s - w.cum[i]) / sl;
  let dx = (bx - ax) / sl * dir, dz = (bz - az) / sl * dir;
  out.x = ax + (bx - ax) * t + (-dz) * lat; out.z = az + (bz - az) * t + dx * lat; out.h = Math.atan2(dx, dz); out.i = i; return out;
}

/* ---- parça (tile) yükleme ---- */
const tiles = new Map(); const buildQ = [];
const AREA_COL = { 1: 0x4f93b8, 2: 0x6f9b52, 3: 0x5f8a4a, 4: 0x9b9893, 5: 0xaaa497, 6: 0xb2ab97, 7: 0xc4b87e, 8: 0xb4ae9c, 9: 0x8f9296 };
const AREA_ORD = { 7: 1, 6: 2, 5: 3, 4: 3, 8: 4, 3: 5, 2: 6, 9: 6, 1: 7 };
const matCacheW = {};
const WET = [];
const wmat = (key, c, o, tex) => { if (matCacheW[key]) return matCacheW[key]; const m = new T.MeshPhongMaterial({ color: c, map: tex || null, specular: 0x000000, shininess: 55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -(1 + o * 0.5), polygonOffsetUnits: -(1 + o * 0.5) }); m.userData.base = new T.Color(c); WET.push(m); return (matCacheW[key] = m); };
function mkRoadTex(lanes) {
  return canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#3b3c41'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(' + (i % 2 ? '255,255,255' : '0,0,0') + ',.05)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#d6d6cf'; g.fillRect(2, 0, 2, h); g.fillRect(w - 4, 0, 2, h);
    g.fillStyle = '#e6df9a';
    if (lanes) { g.fillRect(w / 2 - 3, 0, 2, h); g.fillRect(w / 2 + 1, 0, 2, h); g.fillStyle = '#cfcfc8'; for (const f of [0.25, 0.75]) g.fillRect(w * f - 1, 0, 2, h * 0.5); }
    else g.fillRect(w / 2 - 1, 0, 2, h * 0.5);
  }, true);
}
let ROADTEX2 = null, ROADTEX4 = null;
function pushRibbon(A, P, w, y, vs) {
  const n = P.length / 2; if (n < 2) return;
  const base = A.pos.length / 3; let L = 0;
  for (let i = 0; i < n; i++) {
    let dx, dz;
    const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1);
    const d1x = P[i * 2] - P[pi * 2], d1z = P[i * 2 + 1] - P[pi * 2 + 1], d2x = P[ni * 2] - P[i * 2], d2z = P[ni * 2 + 1] - P[i * 2 + 1];
    const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
    dx = d1x / l1 + d2x / l2; dz = d1z / l1 + d2z / l2; const dl = Math.hypot(dx, dz);
    if (dl < 0.2) { dx = d2x / l2 || d1x / l1; dz = d2z / l2 || d1z / l1; } else { dx /= dl; dz /= dl; }
    let nx = -dz, nz = dx;
    const cosh = Math.max(0.55, (d1x / l1) * dx + (d1z / l1) * dz || 1), mit = (w / 2) / cosh;
    if (i > 0) L += l1;
    A.pos.push(P[i * 2] + nx * mit, y, P[i * 2 + 1] + nz * mit, P[i * 2] - nx * mit, y, P[i * 2 + 1] - nz * mit);
    A.nor.push(0, 1, 0, 0, 1, 0); A.uv.push(0, L / vs, 1, L / vs);
  }
  for (let i = 0; i < n - 1; i++) { const a = base + i * 2; A.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
}
const newA = () => ({ pos: [], nor: [], uv: [], col: [], idx: [] });
function geoFrom(A) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(A.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(A.nor, 3));
  if (A.uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(A.uv, 2));
  if (A.col.length) g.setAttribute('color', new T.Float32BufferAttribute(A.col, 3));
  g.setIndex(A.idx); g.computeBoundingSphere(); return g;
}
function polyArea(P) { let a = 0; const n = P.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) a += P[j * 2] * P[i * 2 + 1] - P[i * 2] * P[j * 2 + 1]; return a / 2; }
function hash2(x, z) { let h = Math.imul(Math.floor(x * 10) | 0, 374761393) + Math.imul(Math.floor(z * 10) | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const BPAL = {
  0: [0xe6dcc6, 0xd9cdb4, 0xcfc6b4, 0xe2d2b6, 0xd8d3c8], 1: [0xaeb4ba, 0x9da4ab, 0xc7cbd0, 0x8f9aa6], 2: [0xdad6cc, 0xcfd6da, 0xe6dcc6, 0xc9ced3],
  3: [0xe2c9a8, 0xd9b99b, 0xe6d3b3], 4: [0xeceeee, 0xe2e6ea], 5: [0xe9e2d0, 0xe2dbc8], 6: [0xe0c9a6, 0xd6b894, 0xe6d6b8, 0xc9a98b, 0xd8c9a8],
  7: [0xe6dcc6, 0xd9cdb4, 0xcfc6b4, 0xe2d2b6, 0xd8d3c8, 0xcfd6da, 0xe4cfae],
};
let FACADE_MAT = null;
const STYLE_OLD = [0xd8b99a, 0xc9a27e, 0xbfa58a, 0xd1c0a8, 0xb5a291], STYLE_UP = [0xf1ece2, 0xe8e4dc, 0xdfe6ea, 0xf0e4cf, 0xe9dfd0], STYLE_PL = [0xf0d5c8, 0xf2e5b8, 0xd5e3ec, 0xe9d3e0, 0xd4e5d0];
const STYLE_OF = { 'Ulus': STYLE_OLD, 'Altındağ': STYLE_OLD, 'Mamak': STYLE_OLD, 'Kayaş': STYLE_OLD, 'Cebeci': STYLE_OLD, 'Anıttepe': STYLE_OLD, 'Etlik': STYLE_OLD,
  'Çankaya': STYLE_UP, 'Kavaklıdere': STYLE_UP, 'Dikmen': STYLE_UP, 'ODTÜ': STYLE_UP, 'Bilkent': STYLE_UP, 'Çayyolu': STYLE_UP, 'Bahçelievler': STYLE_UP,
  'Yenimahalle': STYLE_PL, 'Demetevler': STYLE_PL, 'Batıkent': STYLE_PL, 'Keçiören': STYLE_PL, 'Etimesgut': STYLE_PL, 'Pursaklar': STYLE_PL, 'İvedik': STYLE_PL, 'OSTİM': STYLE_PL };
function styleAt(x, z) { let b = null, bd = 1e18; for (const d of DISTR) { const q = (d.x - x) ** 2 + (d.z - z) ** 2; if (q < bd) { bd = q; b = d; } } return STYLE_OF[b.n] || null; }
function buildTile(t) {
  const D = t.data, grp = new T.Group(); t.group = grp; t.cols = []; t.segs = []; t.nodes = []; t.ways = []; t.cars = []; t.trees = [];
  if (!ROADTEX2) { ROADTEX2 = mkRoadTex(false); ROADTEX4 = mkRoadTex(true); }
  // alanlar
  const byKind = {};
  const areas = D.a.slice().sort((a, b) => Math.abs(polyArea(b.slice(1))) - Math.abs(polyArea(a.slice(1))));
  for (const a of areas) {
    const k = a[0], P = a.slice(1), n = P.length / 2; if (n < 4) continue;
    const pts = []; for (let i = 0; i < n - 1; i++) pts.push(new T.Vector2(P[i * 2], P[i * 2 + 1]));
    let tri; try { tri = T.ShapeUtils.triangulateShape(pts, []); } catch (e) { continue; }
    const A = byKind[k] || (byKind[k] = newA()); const base = A.pos.length / 3;
    for (const v of pts) { A.pos.push(v.x, 0, v.y); A.nor.push(0, 1, 0); }
    for (const f of tri) A.idx.push(base + f[0], base + f[2], base + f[1]);
    if (k === 2 || k === 3) {
      const xs = pts.map(p => p.x), zs = pts.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      const area = Math.abs(polyArea(P)), cnt = Math.min(160, Math.floor(area / (k === 2 ? 380 : 700)));
      for (let q = 0, tries = 0; q < cnt && tries < cnt * 4; tries++) { const x = x0 + (x1 - x0) * rand(), z = z0 + (z1 - z0) * rand(); let ins = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > z) !== (pts[j].y > z) && x < (pts[j].x - pts[i].x) * (z - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x) ins = !ins; if (ins) { t.trees.push([x, z]); q++; } }
    }
  }
  for (const k in byKind) {
    const m = new T.Mesh(geoFrom(byKind[k]), wmat('a' + k, new T.Color(AREA_COL[k]).multiplyScalar(0.8), AREA_ORD[k] || 1));
    m.position.y = 0.02 + (AREA_ORD[k] || 1) * 0.004; m.renderOrder = AREA_ORD[k] || 1; m.receiveShadow = true; grp.add(m);
  }
  // yollar
  const RS = newA(), R2 = newA(), R4 = newA(), RP = newA(), RF = newA(), RAIL = newA(), WATER = newA();
  for (const r of D.r) {
    const c = r[0], w = r[1], fl = r[2], P = r.slice(5); if (P.length < 4 || (fl & 4)) continue;
    const way = { n: r[4], c, w, fl, pts: P, kind: c <= 2 ? 'ring' : c <= 5 ? 'arterial' : 'street', drive: c <= 8 && c !== 10, oneway: !!(fl & 1), tile: t };
    addWay(t, way);
    const lay = (r[3] || 0) * 0.03;
    if (c >= 10) pushRibbon(RF, P, Math.max(1.6, w), 0.07 + lay, 8);
    else {
      if (c >= 3 && c <= 8 || c === 9) pushRibbon(RS, P, w + (c <= 5 ? 6 : 4), 0.05, 8);
      pushRibbon(w >= 13 ? R4 : w >= 5 ? R2 : RP, P, w, 0.1 + lay + (10 - c) * 0.0005, 16);
    }
  }
  for (const [A, mat2, ord, y] of [[RS, wmat('side', 0x9c998f, 12), 12, 0.02], [RF, wmat('foot', 0xa39f93, 13), 13, 0.02], [RP, wmat('plain', 0x45464b, 14), 14, 0.02], [R2, wmat('r2', 0xffffff, 15, ROADTEX2), 15, 0.02], [R4, wmat('r4', 0xffffff, 16, ROADTEX4), 16, 0.02]]) {
    if (!A.pos.length) continue; const m = new T.Mesh(geoFrom(A), mat2); m.renderOrder = ord; m.receiveShadow = true; grp.add(m);
  }
  // raylar & dereler
  for (const l of D.l) {
    const k = l[0], P = l.slice(1); if (k >= 10 && k < 20) continue;
    if (k === 20) pushRibbon(WATER, P, 5, 0.03, 8); else if (k === 0) { pushRibbon(RAIL, P, 3.6, 0.09, 8); }
  }
  if (WATER.pos.length) { const m = new T.Mesh(geoFrom(WATER), wmat('wtr', 0x4f93b8, 8)); m.renderOrder = 8; grp.add(m); }
  if (RAIL.pos.length) { const m = new T.Mesh(geoFrom(RAIL), wmat('rail', 0x6b665c, 17)); m.renderOrder = 17; grp.add(m); }
  // binalar
  const B = newA(); let nb = 0; const RSG = [];
  for (const w of t.ways) if (w.c <= 8 && !(w.fl & 6)) for (let i = 0; i < w.pts.length - 2; i += 2) RSG.push(w.pts[i], w.pts[i + 1], w.pts[i + 2], w.pts[i + 3]);
  const inPoly = (x, z, R) => { let ins = false; const n = R.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) if ((R[i * 2 + 1] > z) !== (R[j * 2 + 1] > z) && x < (R[j * 2] - R[i * 2]) * (z - R[i * 2 + 1]) / (R[j * 2 + 1] - R[i * 2 + 1]) + R[i * 2]) ins = !ins; return ins; };
  for (const b of D.b) {
    const h = Math.max(3, b[0]), cat = b[1]; let P = b.slice(2); const n0 = P.length / 2; if (n0 < 4) continue;
    { let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (let i = 0; i < n0; i++) { bx0 = Math.min(bx0, P[i * 2]); bx1 = Math.max(bx1, P[i * 2]); bz0 = Math.min(bz0, P[i * 2 + 1]); bz1 = Math.max(bz1, P[i * 2 + 1]); }
      let span = false;
      for (let k = 0; k < RSG.length && !span; k += 4) {
        const ax = RSG[k], az = RSG[k + 1], cx = RSG[k + 2], cz = RSG[k + 3];
        if (Math.max(ax, cx) < bx0 || Math.min(ax, cx) > bx1 || Math.max(az, cz) < bz0 || Math.min(az, cz) > bz1) continue;
        for (const f of [0.25, 0.5, 0.75]) if (inPoly(ax + (cx - ax) * f, az + (cz - az) * f, P)) { span = true; break; }
      }
      if (span) continue;
      const bcx = (bx0 + bx1) / 2, bcz = (bz0 + bz1) / 2; let sup = false;
      for (const q of SUPPRESS) { if (q.r ? (bcx - q.x) ** 2 + (bcz - q.z) ** 2 < q.r * q.r : (bcx > q.x0 && bcx < q.x1 && bcz > q.z0 && bcz < q.z1)) { sup = true; break; } }
      if (sup) continue; }
    let ring = P.slice(0, (n0 - 1) * 2); if (polyArea(ring) < 0) { const r2 = []; for (let i = ring.length / 2 - 1; i >= 0; i--) r2.push(ring[i * 2], ring[i * 2 + 1]); ring = r2; }
    const n = ring.length / 2; if (n < 3) continue;
    let pal = BPAL[cat] || BPAL[0]; const hv = hash2(ring[0], ring[1]);
    if (cat === 0 || cat === 6 || cat === 7) { const st = styleAt(ring[0], ring[1]); if (st) pal = st; } const col = new T.Color(pal[Math.floor(hv * pal.length) % pal.length]);
    let xmin = 1e9, xmax = -1e9, zmin = 1e9, zmax = -1e9;
    for (let i = 0; i < n; i++) { xmin = Math.min(xmin, ring[i * 2]); xmax = Math.max(xmax, ring[i * 2]); zmin = Math.min(zmin, ring[i * 2 + 1]); zmax = Math.max(zmax, ring[i * 2 + 1]); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = ring[i * 2], az = ring[i * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1], el = Math.hypot(bx - ax, bz - az); if (el < 0.05) continue;
      const nx = (bz - az) / el, nz = -(bx - ax) / el, base = B.pos.length / 3;
      B.pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, h, az);
      for (let q = 0; q < 4; q++) { B.nor.push(nx, 0, nz); const k = q < 2 ? 0.72 : 1; B.col.push(col.r * k, col.g * k, col.b * k); }
      const u = Math.max(1, Math.round(el / 4)), v = Math.max(1, Math.round(h / 3.4)); B.uv.push(0, 0, u, 0, u, v, 0, v);
      B.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    const pts = []; for (let i = 0; i < n; i++) pts.push(new T.Vector2(ring[i * 2], ring[i * 2 + 1]));
    let tri = null; try { tri = T.ShapeUtils.triangulateShape(pts, []); } catch (e) { }
    if (tri) { const base = B.pos.length / 3, rc = col.clone().multiplyScalar(0.82); for (const v of pts) { B.pos.push(v.x, h, v.y); B.nor.push(0, 1, 0); B.col.push(rc.r, rc.g, rc.b); B.uv.push(0.02, 0.02); } for (const f of tri) B.idx.push(base + f[0], base + f[1], base + f[2]); }
    addCollider({ t: 2, pts: ring, x0: xmin, x1: xmax, z0: zmin, z1: zmax, h }, t); nb++;
  }
  if (B.pos.length) {
    if (!FACADE_MAT) FACADE_MAT = mkFacadeMat();
    const m = new T.Mesh(geoFrom(B), FACADE_MAT); m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  scene.add(grp); t.state = 'built'; addTileDeco(t);
}
function unloadTile(t) {
  if (t.group) { scene.remove(t.group); t.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  removeColliders(t); removeWays(t);
  for (const v of t.cars || []) { if (v === player.veh || v.owner || v.ai) continue; const i = vehicles.indexOf(v); if (i >= 0) { vehicles.splice(i, 1); scene.remove(v.model); } }
  t.group = null; t.data = null; t.state = 'gone'; tiles.delete(t.key);
}
async function loadTile(i, j) {
  const key = i + ',' + j; if (tiles.has(key) || !TILEIDX[key]) return null;
  const t = { i, j, key, state: 'loading', cols: [], segs: [], nodes: [], ways: [], cars: [] }; tiles.set(key, t);
  try { const r = await fetch(TILE_URL + 't_' + i + '_' + j + '.json'); t.data = await r.json(); } catch (e) { tiles.delete(key); return null; }
  if (t.state === 'loading') { t.state = 'ready'; buildQ.push(t); } return t;
}
function buildPending(max) {
  let n = 0;
  while (buildQ.length && n < max) { const t = buildQ.shift(); if (t.state !== 'ready') continue; buildTile(t); parkCars(t); n++; }
  if (n) rebuildLists();
}
function wantTiles(x, z, rad) {
  const ci = Math.floor(x / TILE), cj = Math.floor(z / TILE); const ps = [];
  for (let i = ci - rad; i <= ci + rad; i++) for (let j = cj - rad; j <= cj + rad; j++) ps.push(loadTile(i, j));
  return ps;
}
async function primeTiles(x, z, rad) { await Promise.all(wantTiles(x, z, rad === undefined ? 1 : rad)); buildPending(99); }
let tileT = 0;
function updateTiles(dt, x, z) {
  tileT -= dt; if (tileT > 0) { buildPending(1); return; } tileT = 0.4;
  wantTiles(x, z, 1);
  const ci = Math.floor(x / TILE), cj = Math.floor(z / TILE);
  for (const t of Array.from(tiles.values())) if (Math.abs(t.i - ci) > 2 || Math.abs(t.j - cj) > 2) { if (t.state === 'built') { unloadTile(t); rebuildLists(); } else if (t.state === 'ready') { t.state = 'gone'; tiles.delete(t.key); } }
  buildPending(1);
}
function parkCars(t) {
  const ws = t.ways.filter(w => w.c >= 5 && w.c <= 8 && w.len > 40);
  const n = Math.min(14, ws.length); if (!n) return;
  for (let k = 0; k < n; k++) {
    const w = pick(ws), s = rr(10, w.len - 10), side = rand() < 0.5 ? 1 : -1, o = {};
    wayPoint(w, s, 1, side * (w.w / 2 - 1.3), o);
    if (nearestSeg(o.x, o.z, 0.01, 3) && false) continue;
    const v = spawnVehicle(pick(['sedan', 'sedan', 'sedan', 'taxi', 'dolmus']), o.x, o.z, o.h + (side > 0 ? 0 : 0), {}); v.tile = t; t.cars.push(v);
  }
}

const facade = canvasTex(128, 128, (g, w, h) => {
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
  if (!y0) colBox(x0, x1, z0, z1, h);
}
function buildCity(){}

/* ================= SİMGE YAPILAR ================= */
const LANDMARK_DOTS = [];
const RAIL = { x0: -1, x1: 1, zs: [0, 0] }, STATIONS = [], ZGROUND = {};
let ferris = null, train = null;
function landmark(name, x, z, labelY, scale, color) {
  LANDMARK_DOTS.push({ name, x, z, color: color || '#ffd54a' });
  label(name, x, labelY, z, scale || 70);
}

function buildLandmarks() {
  // Kocatepe Camii
  { const g = new T.Group(); g.position.set(330, 0, 120);
    bx(g, 56, 10, 56, 0xe9e2d0, 0, 0, 0);
    const dome = new T.Mesh(new T.SphereGeometry(17, 24, 12, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); dome.position.y = 10; g.add(dome);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const hd = new T.Mesh(new T.SphereGeometry(8, 14, 8, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); hd.position.set(sx * 22, 10, sz * 22); g.add(hd);
      cyl(g, 1.5, 1.8, 62, 0xf3efe4, sx * 34, 0, sz * 34, 12);
      cyl(g, 2.6, 2.6, 1, 0xd9d3c3, sx * 34, 40, sz * 34, 12);
      const tip = new T.Mesh(new T.ConeGeometry(2, 9, 12), mat(0x8a8d92)); tip.position.set(sx * 34, 66, sz * 34); g.add(tip);
      colCirc(330 + sx * 34, 120 + sz * 34, 2.6);
    }
    scene.add(g); colBox(302, 358, 92, 148); reserveRect(290, 370, 80, 160);
    landmark('Kocatepe Camii', 330, 120, 90, 80); }

  // Güvenpark – Güvenlik Anıtı
  { const g = new T.Group(); g.position.set(90, 0, -120);
    bx(g, 7, 4, 7, 0xd8d0bd, 0, 0, 0); cyl(g, 1.2, 1.5, 15, 0xcfc6b0, 0, 4, 0, 10);
    const f = new T.Mesh(new T.SphereGeometry(1.4, 8, 6), mat(0x8a6d3b)); f.position.y = 20.5; g.add(f);
    scene.add(g); colCirc(90, -120, 4.5);
    landmark('Güvenpark', 90, -120, 34, 60, '#8ee08e'); }

  // Kızılay metro girişi + tabela
  { const g = new T.Group(); g.position.set(32, 0, 26); bx(g, 7, 3.4, 9, 0x8c2f3a, 0, 0, 0); scene.add(g); colBox(28.5, 35.5, 21.5, 30.5);
    landmark('Kızılay', 0, 0, 40, 90, '#ff8a80'); label('M  Metro', 32, 6, 26, 24, '#ff8a80'); }

  // Ulus – Zafer Anıtı (atlı Atatürk heykeli)
  { const g = new T.Group(); g.position.set(70, 0, -1055);
    bx(g, 5, 4.5, 9, 0xd8d0bd, 0, 0, 0);
    bx(g, 1.6, 2.3, 5.2, 0x8a6d3b, 0, 4.5, 0); bx(g, 1, 1.8, 1.2, 0x8a6d3b, 0, 6.8, -0.5);
    bx(g, 0.5, 0.5, 0.5, 0x8a6d3b, 0, 8.6, -0.5);
    const h = bx(g, 1, 1.4, 1.2, 0x8a6d3b, 0, 4.6, 2.6); h.rotation.x = -0.5;
    scene.add(g); colCirc(70, -1055, 5.5);
    landmark('Ulus Meydanı', 70, -1055, 30, 80, '#ffd54a'); }

  // Ankara Kalesi
  { const g = new T.Group(); g.position.set(420, 0, -1250);
    const hill = new T.Mesh(new T.CylinderGeometry(78, 90, 5, 28), mat(0x9b8f6f)); hill.position.y = 2.5; g.add(hill);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU;
      const w = bx(g, 36, 15, 4, 0xb9a98a, Math.cos(a) * 74, 5, Math.sin(a) * 74); w.rotation.y = -a + Math.PI / 2; }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2;
      cyl(g, 7, 8, 24, 0xa89a7c, Math.cos(a) * 76, 5, Math.sin(a) * 76, 12);
      const cap = new T.Mesh(new T.ConeGeometry(8, 7, 12), mat(0x7a5b43)); cap.position.set(Math.cos(a) * 76, 32.5, Math.sin(a) * 76); g.add(cap); }
    bx(g, 34, 26, 34, 0xb09f80, 0, 5, 0);
    scene.add(g); colCirc(420, -1250, 86); reserveRect(330, 510, -1340, -1160);
    landmark('Ankara Kalesi', 420, -1250, 60, 90, '#ffd54a'); }

  // Anıtkabir
  { const g = new T.Group(); g.position.set(-1250, 0, -250);
    bx(g, 150, 0.4, 190, 0xe3dcc8, 0, 0, 0);
    bx(g, 46, 16, 60, 0xe9e1cb, 0, 0.4, 0);
    bx(g, 50, 3, 64, 0xdad2bc, 0, 16.4, 0);
    for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) cyl(g, 1.1, 1.1, 16, 0xf1ead6, sx * 24, 0.4, -27 + i * 9, 10);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bx(g, 12, 26, 12, 0xe3dcc8, sx * 62, 0.4, sz * 82);
      const cap = new T.Mesh(new T.ConeGeometry(9, 8, 4), mat(0xb4a98f)); cap.position.set(sx * 62, 30.4, sz * 82); cap.rotation.y = Math.PI / 4; g.add(cap);
      colBox(-1250 + sx * 62 - 6, -1250 + sx * 62 + 6, -250 + sz * 82 - 6, -250 + sz * 82 + 6);
    }
    for (let i = 0; i < 12; i++) for (const sz of [-1, 1]) bx(g, 3, 1.6, 4, 0xcfc4a8, 62 + i * 4.6, 0.4, sz * 8);
    scene.add(g); colBox(-1274, -1226, -280, -220); reserveRect(-1340, -1100, -360, -140);
    landmark('Anıtkabir', -1250, -250, 55, 90, '#ff8a80'); }

  // Atakule
  { const g = new T.Group(); g.position.set(-340, 0, 1020);
    cyl(g, 4, 5.4, 92, 0xd9d4ca, 0, 0, 0, 16);
    cyl(g, 16, 14, 9, 0xbfd6e0, 0, 90, 0, 20);
    cyl(g, 9, 9, 8, 0xdad6cc, 0, 99, 0, 16);
    const sp = new T.Mesh(new T.ConeGeometry(1.4, 22, 8), mat(0xaaaaaa)); sp.position.y = 118; g.add(sp);
    scene.add(g); colCirc(-340, 1020, 6, 125); reserveRect(-370, -310, 990, 1050);
    landmark('Atakule', -340, 1020, 140, 70, '#ffd54a'); }

  // TBMM
  { const g = new T.Group(); g.position.set(-450, 0, 800);
    bx(g, 96, 16, 26, 0xe8e4d8, 0, 0, 0); bx(g, 40, 8, 30, 0xf0ece0, 0, 0, 0);
    const dome = new T.Mesh(new T.SphereGeometry(11, 20, 10, 0, TAU, 0, Math.PI / 2), mat(0x93a8a0)); dome.position.y = 16; g.add(dome);
    for (let i = 0; i < 8; i++) cyl(g, 0.9, 0.9, 12, 0xffffff, -18 + i * 5.2, 0, 15, 8);
    scene.add(g); colBox(-498, -402, 787, 813); reserveRect(-510, -390, 770, 830);
    landmark('TBMM', -450, 800, 40, 60, '#ffd54a'); }

  // Kuğulu Park
  { const pond = new T.Mesh(new T.CircleGeometry(17, 28), new T.MeshBasicMaterial({ color: 0x4f93b8, depthWrite: false }));
    pond.rotation.x = -Math.PI / 2; pond.position.set(170, 0.15, 620); pond.renderOrder = 6; scene.add(pond);
    for (let i = 0; i < 5; i++) { const s = new T.Mesh(new T.SphereGeometry(0.7, 8, 6), mat(0xffffff)); s.scale.set(1, 0.8, 1.5); s.position.set(170 + rr(-9, 9), 0.5, 620 + rr(-9, 9)); scene.add(s); }
    landmark('Kuğulu Park', 170, 620, 24, 60, '#8ee08e'); }

  // Gençlik Parkı + dönme dolap
  { const pond = new T.Mesh(new T.CircleGeometry(20, 28), new T.MeshBasicMaterial({ color: 0x4f93b8, depthWrite: false }));
    pond.rotation.x = -Math.PI / 2; pond.position.set(-370, 0.15, -800); pond.renderOrder = 6; scene.add(pond);
    const g = new T.Group(); g.position.set(-285, 0, -775);
    ferris = new T.Group(); ferris.position.y = 19; g.add(ferris);
    const rim = new T.Mesh(new T.TorusGeometry(16, 0.5, 6, 32), mat(0xe05b5b)); ferris.add(rim);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU;
      const sp = new T.Mesh(new T.BoxGeometry(32, 0.25, 0.25), mat(0xcccccc)); sp.rotation.z = a; ferris.add(sp);
      const cab = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), mat(i % 2 ? 0xffd54a : 0x4aa3ff)); cab.position.set(Math.cos(a) * 16, Math.sin(a) * 16, 0); ferris.add(cab); }
    bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, -1.5); bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, 1.5);
    scene.add(g); colBox(-288, -282, -778, -772);
    landmark('Gençlik Parkı', -330, -800, 42, 70, '#8ee08e'); }

  // Ankara Garı + tren
  { const g = new T.Group(); g.position.set(-600, 0, -650);
    bx(g, 100, 14, 22, 0xd2bf9c, 0, 0, 0); bx(g, 9, 32, 9, 0xc9b58f, -54, 0, 0);
    bx(g, 104, 1.4, 28, 0x7a6a55, 0, 14, 0);
    const clk = new T.Mesh(new T.CircleGeometry(3, 20), mat(0xffffff)); clk.position.set(-54, 26, 4.6); g.add(clk);
    scene.add(g); colBox(-650, -550, -661, -639); reserveRect(-800, -495, -670, -605);

    landmark('Ankara Garı', -600, -650, 45, 70, '#ffd54a'); }

  // Hacettepe Sıhhiye
  { const bl = [[-330,-300,-490,-455,26],[-290,-245,-490,-450,34],[-235,-195,-490,-460,22],[-330,-295,-420,-385,30],[-280,-215,-430,-390,24],[-205,-180,-420,-385,20]];
    for (const b of bl) extraB.push({ x0: b[0], x1: b[1], z0: b[2], z1: b[3], h: b[4], color: 0xf1efe9 });
    extraB.push({ x0: -280, x1: -245, z0: -485, z1: -470, h: 38, color: 0xdfe8f2 });
    reserveRect(-345, -170, -500, -375);
    landmark('Hacettepe Sıhhiye', -260, -440, 52, 80, '#82b1ff'); }

  // Işıklar caddesi, Maltepe, Tandoğan etiketleri
  label('Tandoğan', -900, 30, -100, 70, '#cfd8dc'); label('Maltepe', -640, 30, -140, 60, '#cfd8dc');
  label('Çevre Yolu', RX0 + 40, 20, 0, 90, '#ffcc80'); label('Çevre Yolu', RX1 - 40, 20, 0, 90, '#ffcc80');
}

/* ================= YENİ İLÇELER: YAPILAR ================= */
function greenArea(x, z, w, d, color, nTrees) {
  const m = new T.Mesh(new T.PlaneGeometry(w, d), flatMat(color));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.1, z); m.renderOrder = 5; m.receiveShadow = true; scene.add(m);
  reserveRect(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  PARKS.push({ x, z, w, d, color });
  for (let i = 0, k = 0; i < nTrees && k < nTrees * 4; k++) {
    const tx = x + rr(-w / 2 + 4, w / 2 - 4), tz = z + rr(-d / 2 + 4, d / 2 - 4);
    if (roadAt(tx, tz, 3)) continue; treeSpots.push([tx, tz]); i++;
  }
}
function campus(name, x, z, w, d) {
  greenArea(x, z, w, d, 0x7aa45e, Math.round(w * d / 1400));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (rand() < 0.2) continue;
    const bw = w / 3 * rr(0.4, 0.62), bd = d / 3 * rr(0.4, 0.62);
    const cx = x - w / 2 + (i + 0.5) * w / 3, cz = z - d / 2 + (j + 0.5) * d / 3;
    extraB.push({ x0: cx - bw / 2, x1: cx + bw / 2, z0: cz - bd / 2, z1: cz + bd / 2, h: rr(8, 20), color: 0xe6e0d0 });
  }
  landmark(name, x, z, 55, 100, '#82b1ff');
}
function lake(name, x, z, w, d, round) {
  const m = new T.Mesh(round ? new T.CircleGeometry(w / 2, 40) : new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color: 0x4f93b8, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.15, z); m.renderOrder = 6;
  if (round) m.scale.set(1, d / w, 1);
  scene.add(m); LAKES.push({ x, z, w, d, round });
  if (round) colCirc(x, z, w / 2 - 6, 0.3); else colBox(x - w / 2 + 6, x + w / 2 - 6, z - d / 2 + 6, z + d / 2 - 6, 0.3);
  reserveRect(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  landmark(name, x, z, 35, 110, '#80d8ff');
}
function mosque(name, x, z, s) {
  const g = new T.Group(); g.position.set(x, 0, z);
  bx(g, 32 * s, 8, 32 * s, 0xe9e2d0, 0, 0, 0);
  const dome = new T.Mesh(new T.SphereGeometry(11 * s, 20, 10, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); dome.position.y = 8; g.add(dome);
  for (const sx of [-1, 1]) { cyl(g, 1.1, 1.4, 38 * s, 0xf3efe4, sx * 19 * s, 0, 19 * s, 10); const tip = new T.Mesh(new T.ConeGeometry(1.6, 6, 10), mat(0x8a8d92)); tip.position.set(sx * 19 * s, 38 * s + 3, 19 * s); g.add(tip); }
  scene.add(g); colBox(x - 16 * s, x + 16 * s, z - 16 * s, z + 16 * s); reserveRect(x - 22 * s, x + 22 * s, z - 22 * s, z + 24 * s);
  landmark(name, x, z, 60, 70, '#ffd54a');
}
function buildLandmarks2() {
  // Altındağ / Ulus
  mosque('Hacı Bayram Camii', 300, -1215, 0.9);
  campus('Ankara Üniversitesi', 420, -800, 100, 80);
  campus('Gazi Üniversitesi', -800, -260, 90, 70);
  // Atatürk Orman Çiftliği
  greenArea(-1000, -1100, 500, 300, 0x6a964e, 70); landmark('Atatürk Orman Çiftliği', -1000, -1100, 40, 100, '#8ee08e');
  // Çankaya güneyi: üniversiteler ve göller
  campus('ODTÜ', -1500, 1750, 340, 300);
  campus('Bilkent', -2100, 1700, 320, 300);
  lake('Eymir Gölü', -1450, 2120, 300, 300, true);
  lake('Mogan Gölü', -200, 2700, 900, 220, false);
  // Etlik Şehir Hastanesi
  for (const b of [[-480, -390, -2060, -2000, 28], [-400, -320, -2020, -1940, 36], [-480, -440, -2000, -1940, 22]]) extraB.push({ x0: b[0], x1: b[1], z0: b[2], z1: b[3], h: b[4], color: 0xf1efe9 });
  reserveRect(-500, -300, -2070, -1930); landmark('Etlik Şehir Hastanesi', -400, -2000, 60, 100, '#82b1ff');
  // Esenboğa Havalimanı
  { const tex = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#2f3237'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e8e0';
      for (let x = 90; x < w - 90; x += 56) g.fillRect(x, h / 2 - 2, 30, 4);
      for (let i = 0; i < 8; i++) { g.fillRect(14, 8 + i * 6, 56, 3); g.fillRect(w - 70, 8 + i * 6, 56, 3); }
    });
    const rw = new T.Mesh(new T.PlaneGeometry(1300, 60), new T.MeshBasicMaterial({ map: tex, depthWrite: false }));
    rw.rotation.x = -Math.PI / 2; rw.position.set(1750, 0.11, -2750); rw.renderOrder = 7; scene.add(rw);
    const ap = new T.Mesh(new T.PlaneGeometry(420, 80), new T.MeshBasicMaterial({ color: 0x55585e, depthWrite: false }));
    ap.rotation.x = -Math.PI / 2; ap.position.set(1800, 0.11, -2610); ap.renderOrder = 7; scene.add(ap);
    const g = new T.Group(); g.position.set(1800, 0, -2540);
    bx(g, 150, 14, 50, 0xdfe6ec, 0, 0, 0); bx(g, 154, 2, 54, 0x6e7a86, 0, 14, 0); bx(g, 148, 6, 1, 0x4a6580, 0, 5, 25.2);
    cyl(g, 3, 4, 46, 0xd9dde2, 100, 0, -20, 12); cyl(g, 8, 6, 8, 0x4a6580, 100, 46, -20, 12);
    scene.add(g); colBox(1725, 1875, -2565, -2515); colCirc(1900, -2560, 6);
    reserveRect(1050, 2450, -2800, -2480);
    landmark('Esenboğa Havalimanı', 1800, -2540, 90, 130, '#82b1ff'); }
  // İlçe tabelaları
  for (const m of MAIN) label(m[0], m[1], 120, m[2], 320, '#ffffff');
  label('OSTİM Sanayi', -2000, 70, -1050, 200, '#cfd8dc'); label('İvedik OSB', -1300, 70, -2150, 200, '#cfd8dc'); label('Sincan OSB', -4150, 70, -1150, 200, '#cfd8dc');
  label('Eryaman', -2750, 60, -250, 150, '#cfd8dc'); label('Batıkent', -1950, 60, -1300, 150, '#cfd8dc');
}

/* ================= RAY HATTI ================= */
function buildRail() {
  reserveRect(RAIL.x0, RAIL.x1, -636, -604);
  const len = RAIL.x1 - RAIL.x0, cx = (RAIL.x0 + RAIL.x1) / 2;
  const bal = new T.Mesh(new T.PlaneGeometry(len, 16), new T.MeshLambertMaterial({ color: 0x77736a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  bal.rotation.x = -Math.PI / 2; bal.position.set(cx, 0.09, -620); bal.renderOrder = 3; bal.receiveShadow = true; scene.add(bal);
  const railM = phong(0x9a9a9a, 70, 0xffffff);
  for (const z of RAIL.zs) for (const dz of [-0.72, 0.72]) { const r = new T.Mesh(new T.BoxGeometry(len, 0.18, 0.12), railM); r.position.set(cx, 0.3, z + dz); scene.add(r); }
  const n = Math.floor(len / 1.5), sl = new T.InstancedMesh(new T.BoxGeometry(0.4, 0.14, 2.8), phong(0x5a4636, 8, 0x111111), n * 2), m = new T.Matrix4();
  let k = 0; for (const z of RAIL.zs) for (let i = 0; i < n; i++) { m.makeTranslation(RAIL.x0 + i * 1.5, 0.2, z); sl.setMatrixAt(k++, m); }
  scene.add(sl);
  for (const st of STATIONS) {
    for (const sz of [-631, -609]) {
      const g = new T.Group(); g.position.set(st.x, 0, sz);
      bx(g, 80, 1.1, 4.2, 0xb8b4a8, 0, 0, 0); bx(g, 70, 0.3, 5.4, 0x3e6a99, 0, 5, 0);
      for (let i = -3; i <= 3; i++) bx(g, 0.3, 4, 0.3, 0x55595e, i * 11, 1.1, 0);
      scene.add(g);
    }
    if (st.n !== 'Ankara Garı') { label(st.n, st.x, 24, -620, 100, '#a5d6ff'); LANDMARK_DOTS.push({ name: st.n, x: st.x, z: -620, color: '#a5d6ff' }); }
  }
}

/* ================= AĞAÇLAR ================= */
function buildTrees() {
  for (const r of ROADS) {
    if (r.kind === 'ring' || r.w < 18) continue;
    const off = r.w / 2 + 3.5;
    for (let s = r.smin + 20; s < r.smax - 20; s += 24) for (const side of [-1, 1]) {
      const x = r.horiz ? s : r.x0 + side * off, z = r.horiz ? r.z0 + side * off : s;
      if (roadAt(x, z, 2) && roadAt(x, z, 2) !== r) continue;
      if (rand() < 0.35) continue;
      treeSpots.push([x, z]);
    }
  }
  const n = treeSpots.length;
  const crown = new T.InstancedMesh(new T.IcosahedronGeometry(3.2, 0), new T.MeshLambertMaterial({ color: 0xffffff }), n);
  const trunk = new T.InstancedMesh(new T.CylinderGeometry(0.35, 0.45, 4, 6), mat(0x6b4f32), n);
  const m = new T.Matrix4(), col = new T.Color();
  treeSpots.forEach((p, i) => {
    const s = rr(0.8, 1.35);
    m.makeScale(s, s, s).setPosition(p[0], 5.2 * s, p[1]); crown.setMatrixAt(i, m);
    col.setHSL(rr(0.22, 0.3), rr(0.35, 0.5), rr(0.28, 0.4)); crown.setColorAt(i, col);
    m.makeScale(s, s, s).setPosition(p[0], 2 * s, p[1]); trunk.setMatrixAt(i, m);
  });
  crown.castShadow = true; trunk.castShadow = true;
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
  const head = new T.InstancedMesh(new T.BoxGeometry(0.9, 0.18, 0.4), LAMPM, n);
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
}

/* ================= ARAÇLAR ================= */
const VT = {
  sedan:  { len: 4.4, wid: 1.9, max: 42, acc: 16, wb: 2.7, circ: [-1.2, 1.2], cr: 1.1, cam: 9,  name: 'Otomobil' },
  taxi:   { len: 4.5, wid: 1.9, max: 38, acc: 15, wb: 2.7, circ: [-1.2, 1.2], cr: 1.1, cam: 9,  name: 'Taksi' },
  dolmus: { len: 5.6, wid: 2.1, max: 30, acc: 10, wb: 3.4, circ: [-1.7, 0, 1.7], cr: 1.2, cam: 11, name: 'Dolmuş' },
  bus:    { len: 11.5, wid: 2.5, max: 24, acc: 7,  wb: 6.2, circ: [-4, 0, 4], cr: 1.35, cam: 16, name: 'EGO Otobüsü' },
};
VT.plane = { len: 36, wid: 34, max: 100, acc: 14, wb: 12, circ: [-8, 0, 8], cr: 3, cam: 42, name: 'Uçak', fly: true };
VT.heli = { len: 12, wid: 3, max: 45, acc: 10, wb: 6, circ: [0], cr: 2.6, cam: 26, name: 'Helikopter', fly: true };
VT.train = { len: 95, wid: 3.2, max: 46, acc: 6, wb: 40, circ: [], cr: 1, cam: 30, name: 'Banliyö Treni' };
const CAR_COLORS = [0xd8d8d8, 0x2b2f36, 0x9c2b2b, 0x2d4a7a, 0x8a8f96, 0xe8e8e8, 0x3a5a40, 0xb08a3c, 0x5a3b5e];
const pmCache = {};
const phong = (c, sh, sp) => { const k = c + '_' + sh + '_' + sp; return pmCache[k] || (pmCache[k] = new T.MeshPhongMaterial({ color: c, shininess: sh === undefined ? 60 : sh, specular: sp === undefined ? 0x444444 : sp })); };
const GLASS = new T.MeshPhongMaterial({ color: 0x1b2733, shininess: 120, specular: 0x99aabb });
const CHROME = phong(0xb8bcc2, 90, 0xffffff), TIRE = phong(0x151515, 8, 0x111111), HUB = phong(0xc9ccd0, 80, 0xffffff);
const LAMPM = new T.MeshBasicMaterial({ color: 0xfff2c0 });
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
function makePlaneModel() {
  const b = MB(), white = phong(0xf4f6f8, 70, 0x666666), blue = phong(0x1d4e89, 60, 0x555555), gray = phong(0x9aa3ad, 50, 0x444444);
  b.add(new T.CylinderGeometry(1.9, 1.9, 24, 18), white, 0, 2.7, 0, Math.PI / 2, 0, 0);
  b.add(new T.ConeGeometry(1.9, 5, 18), white, 0, 2.7, 14.5, Math.PI / 2, 0, 0);
  b.add(new T.ConeGeometry(1.9, 8, 18), white, 0, 3.1, -16, -Math.PI / 2, 0, 0);
  b.box(34, 0.35, 5, gray, 0, 2.3, 0.5); b.box(11, 0.25, 2.8, gray, 0, 3.5, -17); b.box(0.35, 6, 4.5, blue, 0, 4.2, -16.5);
  b.box(3.86, 0.35, 18, GLASS, 0, 3.2, -0.5); b.box(2.4, 0.9, 2.6, GLASS, 0, 3.9, 13); b.box(3.9, 0.5, 24, blue, 0, 1.9, 0);
  for (const sx of [-1, 1]) b.add(new T.CylinderGeometry(0.9, 0.9, 3.4, 12), gray, sx * 8, 1.7, 2.2, Math.PI / 2, 0, 0);
  for (const [x, z] of [[0, 13], [-3.2, 0], [3.2, 0]]) { b.box(0.2, 0.6, 0.2, gray, x, 0.5, z); b.add(new T.CylinderGeometry(0.55, 0.55, 0.3, 10), TIRE, x, 0.55, z, 0, 0, Math.PI / 2); }
  return b.build();
}
function makeHeliModel() {
  const b = MB(), body = phong(0xd32f2f, 80, 0x666666), white = phong(0xf2f2f2, 60, 0x555555), dark = phong(0x2b2d31, 30, 0x222222);
  const cab = new T.SphereGeometry(1, 18, 12); cab.scale(1.35, 1.25, 2.3); b.add(cab, body, 0, 1.9, 0.3, 0, 0, 0);
  const gl = new T.SphereGeometry(1, 18, 12); gl.scale(1.22, 0.95, 1.2); b.add(gl, GLASS, 0, 2.0, 1.7, 0, 0, 0);
  b.box(0.45, 0.5, 7, body, 0, 1.7, -4.8); b.box(0.18, 1.8, 1.2, white, 0, 1.9, -8.2); b.box(2.4, 0.15, 0.7, white, 0, 2.2, -7.6);
  for (const sx of [-1, 1]) { b.add(new T.CylinderGeometry(0.07, 0.07, 4.6, 8), dark, sx * 1.3, 0.35, 0.3, Math.PI / 2, 0, 0); b.box(0.1, 0.9, 0.1, dark, sx * 1.2, 0.35, 1.2); b.box(0.1, 0.9, 0.1, dark, sx * 1.2, 0.35, -0.7); }
  b.box(0.25, 0.7, 0.25, dark, 0, 3.4, 0.1);
  const grp = b.build(), rotor = new T.Group(); rotor.position.set(0, 4.15, 0.1);
  for (const a of [0, Math.PI / 2]) { const bl = new T.Mesh(new T.BoxGeometry(11, 0.06, 0.4), dark); bl.rotation.y = a; bl.castShadow = true; rotor.add(bl); }
  grp.add(rotor); grp.userData.rotor = rotor; return grp;
}
function makeTrainModel() {
  const b = MB(), W = 3.2, cl = 18.4, gap = 0.6, body = phong(0xe9eef2, 60, 0x555555), blue = phong(0x1d4e89, 60, 0x555555), dark = phong(0x2a2c30, 20, 0x222222), roofM = phong(0xcfd6dc);
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * (cl + gap);
    b.box(W, 3.2, cl, body, 0, 0.8, z); b.box(W + 0.04, 0.5, cl, blue, 0, 1.3, z); b.box(W + 0.05, 0.85, cl - 1.2, GLASS, 0, 2.15, z);
    b.box(W * 0.8, 0.35, cl, roofM, 0, 4.0, z); b.box(W, 0.6, cl, dark, 0, 0.35, z);
    for (const bz of [-cl * 0.32, cl * 0.32]) for (const sx of [-1, 1]) b.add(new T.CylinderGeometry(0.46, 0.46, 0.2, 10), TIRE, sx * 0.8, 0.5, z + bz, 0, 0, Math.PI / 2);
  }
  for (const sg of [-1, 1]) { const zf = sg * (2 * (cl + gap) + cl / 2); b.box(W * 0.94, 1.3, 0.2, GLASS, 0, 1.6, zf + sg * 0.1); b.box(0.5, 0.25, 0.1, LIGHTON, -0.9, 1.0, zf + sg * 0.2); b.box(0.5, 0.25, 0.1, LIGHTON, 0.9, 1.0, zf + sg * 0.2); }
  return b.build();
}
function makeVehicleModel(type, color) {
  if (type === 'train') return makeTrainModel();
  if (type === 'plane') return makePlaneModel();
  if (type === 'heli') return makeHeliModel();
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
  const vg = b.build(); const bm = new T.Mesh(BEAM_G, BEAMM); bm.scale.set(W * 0.9, 1, type === 'bus' ? 1.3 : 1); bm.position.set(0, 0.14, L / 2 + 4.6); bm.renderOrder = 36; vg.add(bm); return vg;
}
const vehicles = [];
function spawnVehicle(type, x, z, h, opts) {
  opts = opts || {};
  const v = { type, d: VT[type], x, z, h, speed: 0, steer: 0, ai: null, owner: opts.owner || null, model: makeVehicleModel(type, opts.color || pick(CAR_COLORS)) };
  v.model.position.set(x, 0, z); v.model.rotation.y = h; scene.add(v.model); vehicles.push(v); return v;
}
function vehPush(v) {
  let hit = false;
  for (const o of v.d.circ) {
    const p = { x: v.x + Math.sin(v.h) * o, z: v.z + Math.cos(v.h) * o };
    const ox = p.x, oz = p.z;
    if (pushOut(p, v.d.cr)) { v.x += p.x - ox; v.z += p.z - oz; hit = true; }
  }
  return hit;
}
function vehVsVeh(v) {
  let hit = false;
  for (const o of vehicles) {
    if (o === v) continue;
    const dx = o.x - v.x, dz = o.z - v.z;
    if (dx * dx + dz * dz > 120) continue;
    for (const a of v.d.circ) for (const b of o.d.circ) {
      const ax = v.x + Math.sin(v.h) * a, az = v.z + Math.cos(v.h) * a;
      const bx2 = o.x + Math.sin(o.h) * b, bz = o.z + Math.cos(o.h) * b;
      const ddx = ax - bx2, ddz = az - bz, d = Math.hypot(ddx, ddz), mr = v.d.cr + o.d.cr;
      if (d < mr && d > 1e-4) { const k = (mr - d); v.x += ddx / d * k * 0.6; v.z += ddz / d * k * 0.6; hit = true; }
    }
  }
  return hit;
}

/* ---- trafik yapay zekâsı ---- */
const _wp = {};
function aiPlace(v) {
  const a = v.ai, off = a.w.oneway ? a.lane : Math.min(a.w.w * 0.25, 3.4);
  wayPoint(a.w, a.s, a.dir, off, _wp); return _wp;
}
function aiAttach(v, w, s, dir) {
  v.ai = { w, s, prev: s, dir: w.oneway ? 1 : dir, k: rr(0.8, 1.1), lane: rr(1, Math.max(1.2, w.w * 0.3)) };
  const p = aiPlace(v); v.x = p.x; v.z = p.z; v.h = p.h;
}
let relocBudget = 0;
function relocateAI(v) {
  if (relocBudget <= 0 || !DRIVE.length) return; relocBudget--;
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  for (let k = 0; k < 18; k++) {
    const w = pick(DRIVE); if (w.c > 6 && rand() < 0.6) continue;
    const s = rr(0, w.len), dir = rand() < 0.5 ? 1 : -1;
    aiAttach(v, w, s, dir);
    const d = Math.hypot(v.x - px, v.z - pz);
    if (d > 120 && d < 650) { v.speed = 6; return; }
  }
  v.ai.w = null; v.x = 1e7;
}
function aiTurn(a, k) {
  const cand = NIDX.get(a.w.pts[k * 2] + ',' + a.w.pts[k * 2 + 1]); if (!cand) return false;
  const opts = cand.filter(e => e.w !== a.w && e.w.drive);
  if (!opts.length) return false;
  const e = pick(opts), n = e.w.pts.length / 2;
  let dir = e.i === 0 ? 1 : e.i === n - 1 ? -1 : (rand() < 0.5 ? 1 : -1);
  if (e.w.oneway) { if (e.i === n - 1) return false; dir = 1; }
  a.w = e.w; a.s = e.w.cum[e.i]; a.prev = a.s; a.dir = dir; a.s += dir * 0.3; a.lane = rr(1, Math.max(1.2, e.w.w * 0.3)); return true;
}
function updateAI(v, dt) {
  const a = v.ai; if (!a.w) return;
  const fx = Math.sin(v.h), fz = Math.cos(v.h);
  let block = false;
  for (const o of vehicles) {
    if (o === v) continue;
    const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 900) continue; const d = dx * fx + dz * fz;
    if (d > 0 && d < 8 + v.speed * 0.9) { if (Math.abs(dx * fz - dz * fx) < 2.6) { block = true; break; } }
  }
  if (!block && player.onFoot) {
    const dx = player.x - v.x, dz = player.z - v.z, d = dx * fx + dz * fz;
    if (d > 0 && d < 8 && Math.abs(dx * fz - dz * fx) < 2.5) block = true;
  }
  const w = a.w, tgt = (w.kind === 'ring' ? 24 : w.kind === 'arterial' ? 15 : 9) * a.k;
  v.speed += clamp((block ? 0 : tgt) - v.speed, -22 * dt, 5 * dt);
  a.prev = a.s; a.s += a.dir * Math.max(v.speed, 0) * dt;
  const P = w.cum;
  for (let k = 1; k < P.length - 1; k++) {
    const c = P[k];
    if (a.dir > 0 ? (a.prev < c && a.s >= c) : (a.prev > c && a.s <= c)) { if (rand() < 0.3 && aiTurn(a, k)) break; }
  }
  const W = a.w;
  if (a.s > W.len || a.s < 0) {
    const endK = a.s > W.len ? W.cum.length - 1 : 0;
    if (!aiTurn(a, endK)) { if (W.oneway) { v.ai.w = null; v.x = 1e7; return; } a.s = clamp(a.s, 0, W.len); a.dir *= -1; }
  }
  const p = aiPlace(v), k = Math.min(1, 6 * dt);
  if (Math.hypot(p.x - v.x, p.z - v.z) > 30) { v.x = p.x; v.z = p.z; v.h = p.h; return; }
  v.x += (p.x - v.x) * k; v.z += (p.z - v.z) * k; v.h += angDiff(v.h, p.h) * Math.min(1, 5 * dt);
}

/* ================= İNSANLAR ================= */
function makePerson(shirt, pants, skin, hair, robot) {
  const g = new T.Group(); g.rotation.order = 'YXZ'; g.userData.legs = []; g.userData.arms = [];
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
/* ================= KARAKTERLER & GÖREVLER ================= */
const P = {
  kizilay:   { x: 0, z: 0, n: 'Kızılay Meydanı' },
  guvenpark: { x: 30, z: -110, n: 'Güvenpark', fact: 'Güvenpark’taki Güvenlik Anıtı 1935’te dikildi; Kızılay’ın buluşma noktası.' },
  kugulu:    { x: 522, z: 2103, n: 'Kuğulu Park' },
  tunali:    { x: 693, z: 1066, n: 'Tunalı Hilmi Caddesi' },
  genclik:   { x: -455, z: -1727, n: 'Gençlik Parkı', fact: 'Gençlik Parkı 1943’te açıldı.' },
  hacettepe: { x: 1100, z: -1080, n: 'Hacettepe Sıhhiye Kampüsü' },
  ulus:      { x: -48, z: -2225, n: 'Ulus Meydanı', fact: 'Ulus’taki Zafer Anıtı 1927’de dikildi.' },
  kale:      { x: 888, z: -2234, vx: 945, vz: -2234, n: 'Ankara Kalesi' },
  gar:       { x: -1266, z: -1912, n: 'Ankara Garı' },
  anit:      { x: -1440, z: -500, vx: -1465, vz: -500, n: 'Anıtkabir', fact: 'Anıtkabir 1953’te tamamlandı.' },
  atakule:   { x: 148, z: 3826, n: 'Atakule', fact: 'Atakule 125 metre yüksekliğinde.' },
  tbmm:      { x: -265, z: 994, vx: -261, vz: 976, n: 'TBMM' },
  kocatepe:  { x: 480, z: 420, vx: 450, vz: 420, n: 'Kocatepe Camii', fact: 'Kocatepe Camii 1987’de tamamlandı.' },
  durakUlus: { x: 12, z: -2156, n: 'Ulus durağı' },
  durakSih:  { x: 88, z: -640, n: 'Sıhhiye durağı' },
  durakKiz:  { x: 9, z: 37, n: 'Kızılay durağı' },
  durakKav:  { x: 67, z: 1019, n: 'Kavaklıdere durağı' },
  durakCan:  { x: 417, z: 1983, n: 'Çankaya durağı' },
};
function S(key, text, o) { const p = P[key]; return Object.assign({ x: p.vx !== undefined ? p.vx : p.x, z: p.vz !== undefined ? p.vz : p.z, name: p.n, fact: p.fact, text, need: 'any', r: 14, wait: 0 }, o || {}); }

const CHARS = [
  { id: 'deniz', name: 'Deniz', age: 18, icon: '🎒', col: 0x3b82f6, role: 'Üniversite sınavına hazırlanan lise mezunu', spawn: { x: -22, z: -480 }, ride: null,
    missions: [
      { title: 'Sınav Haftası', reward: 120, steps: [
        S('kizilay', 'Kızılay’daki kitapçıdan deneme kitabını al', { wait: 2.5, say: 'Kitabı aldın: “Bol şans, abi!”' }),
        S('guvenpark', 'Güvenpark’ta arkadaşlarla simit‑çay molası ver', { wait: 4, say: 'Ankara simidi şart.' }),
        S('kugulu', 'Kuğulu Park’ta çalış (7 dakikan var)', { wait: 3, limit: 420 })] },
      { title: 'Konser Heyecanı', reward: 150, steps: [
        S('kizilay', 'Kızılay’da arkadaşını bul', { wait: 2 }), S('genclik', 'Gençlik Parkı’nda konser alanına git', { wait: 3 }), S('ulus', 'Ulus’ta gece yürüyüşüyle bitir', { wait: 2 })] }] },
  { id: 'zeynep', name: 'Zeynep', age: 18, icon: '📚', col: 0xec4899, role: 'Hacettepe’de üniversite birinci sınıf', spawn: { x: -262, z: -312 }, ride: null,
    missions: [
      { title: 'Kampüste İlk Hafta', reward: 130, steps: [
        S('hacettepe', 'Hacettepe kampüsüne git, derse yetiş', { wait: 3, say: 'Yoklama alındı!' }),
        S('genclik', 'Gençlik Parkı’nda arkadaşlarla buluş', { wait: 3 }),
        S('kale', 'Ankara Kalesi’nde gün batımı fotoğrafı çek', { wait: 4, say: 'Harika bir kare!' })] },
      { title: 'Kütüphane & Kahve', reward: 150, steps: [
        S('kizilay', 'Kızılay’da kütüphaneye uğra', { wait: 3 }), S('tunali', 'Tunalı’da kahve içmeye git', { wait: 3 })] }] },
  { id: 'burak', name: 'Burak', age: 25, icon: '🚕', col: 0xf59e0b, role: 'Ankara taksicisi', spawn: { x: 6, z: -130 }, ride: 'taxi',
    missions: [
      { title: 'İlk Müşteri', reward: 200, steps: [
        S('kizilay', 'Kızılay’da yolcuyu al', { need: 'taxi', wait: 2, say: 'Yolcu bindi: “Ankara Garı’na, acelem var!”' }),
        S('gar', 'Yolcuyu Ankara Garı’nda indir (4 dk)', { need: 'taxi', wait: 2, limit: 240, say: 'Ücret ödendi, bahşiş bile var.' })] },
      { title: 'Akşam Mesaisi', reward: 260, steps: [
        S('tunali', 'Tunalı’dan yolcu al', { need: 'taxi', wait: 2 }), S('atakule', 'Atakule’de indir', { need: 'taxi', wait: 2, limit: 200 }),
        S('kocatepe', 'Kocatepe’den yeni yolcu al', { need: 'taxi', wait: 2 }), S('kizilay', 'Kızılay’da indir', { need: 'taxi', wait: 2, limit: 180 })] }] },
  { id: 'selin', name: 'Selin', age: 26, icon: '📦', col: 0xf97316, role: 'Kurye', spawn: { x: 175, z: 548 }, ride: 'sedan',
    missions: [
      { title: 'Acil Evrak', reward: 220, steps: [
        S('tunali', 'Tunalı’daki ofisten paketi al', { need: 'veh', wait: 2 }),
        S('tbmm', 'Paketi TBMM önündeki müşteriye ulaştır (3 dk)', { need: 'veh', wait: 2, limit: 180 }),
        S('atakule', 'Atakule’deki son teslimata git', { need: 'veh', wait: 2, limit: 150 })] },
      { title: 'Çiçek Siparişi', reward: 180, steps: [
        S('kizilay', 'Kızılay’da çiçekçiden siparişi al', { need: 'veh', wait: 2 }), S('kocatepe', 'Kocatepe’ye teslim et', { need: 'veh', wait: 2, limit: 120 })] }] },
  { id: 'murat', name: 'Murat', age: 39, icon: '🚌', col: 0x2563eb, role: 'EGO otobüs şoförü', spawn: { x: 22, z: -1000 }, ride: 'bus',
    missions: [
      { title: 'Güney Hattı', reward: 300, steps: [
        S('durakUlus', 'Ulus durağında yolcu al', { need: 'bus', wait: 3, r: 16 }), S('durakSih', 'Sıhhiye durağında dur', { need: 'bus', wait: 3, r: 16 }),
        S('durakKiz', 'Kızılay durağında dur', { need: 'bus', wait: 3, r: 16 }), S('durakKav', 'Kavaklıdere durağında dur', { need: 'bus', wait: 3, r: 16 }),
        S('durakCan', 'Çankaya’da son durak', { need: 'bus', wait: 3, r: 16 })] },
      { title: 'Kuzey Hattı', reward: 300, steps: [
        S('durakCan', 'Çankaya durağında yolcu al', { need: 'bus', wait: 3, r: 16 }), S('durakKiz', 'Kızılay durağında dur', { need: 'bus', wait: 3, r: 16 }),
        S('durakSih', 'Sıhhiye durağında dur', { need: 'bus', wait: 3, r: 16 }), S('durakUlus', 'Ulus’ta son durak', { need: 'bus', wait: 3, r: 16 })] }] },
  { id: 'ayse', name: 'Ayşe', age: 38, icon: '📐', col: 0x14b8a6, role: 'Restorasyon mimarı', spawn: { x: -300, z: -335 }, ride: 'sedan',
    missions: [
      { title: 'Restorasyon Denetimi', reward: 260, steps: [
        S('kale', 'Ankara Kalesi’ndeki şantiyeyi denetle', { need: 'veh', wait: 3, say: 'Duvar ölçümleri tamam.' }),
        S('ulus', 'Ulus’ta belediyeyle toplantıya katıl', { need: 'any', wait: 3 }),
        S('gar', 'Ankara Garı’nda tarihi cepheyi incele', { need: 'any', wait: 3 })] },
      { title: 'Anıtkabir Ziyareti', reward: 300, steps: [
        S('anit', 'Anıtkabir’e saygı ziyaretine git', { wait: 5, r: 16, say: 'Sessizlik ve saygıyla.' })] }] },
  { id: 'hasan', name: 'Hasan', age: 57, icon: '🚐', col: 0x65a30d, role: 'Dolmuş şoförü', spawn: { x: 8, z: 150 }, ride: 'dolmus',
    missions: [
      { title: 'Çankaya Dolmuşu', reward: 240, steps: [
        S('kizilay', 'Kızılay’dan yolcuları al', { need: 'dolmus', wait: 3, say: '“Müsait yer var, buyur abla!”' }),
        S('durakKav', 'Kavaklıdere’de yolcu indir', { need: 'dolmus', wait: 2, r: 16, say: '“İnecek var!”' }),
        S('atakule', 'Çankaya’da (Atakule) son durak', { need: 'dolmus', wait: 2, say: '“Ver kardeş paraları!”' })] },
      { title: 'Dönüş Seferi', reward: 240, steps: [
        S('atakule', 'Atakule’den yolcu al', { need: 'dolmus', wait: 3 }), S('kocatepe', 'Kocatepe’de indir', { need: 'dolmus', wait: 2 })] }] },
  { id: 'fatma', name: 'Fatma', age: 58, icon: '🧺', col: 0xa855f7, role: 'Emekli öğretmen', spawn: { x: 55, z: -1000 }, ride: null,
    missions: [
      { title: 'Pazar Günü', reward: 140, steps: [
        S('ulus', 'Ulus Meydanı’nda yürüyüşe başla', { wait: 3 }), S('kocatepe', 'Kocatepe Camii’nde namaz vaktine yetiş', { wait: 3 }),
        S('kizilay', 'Kızılay’da torunun için hediye bak', { wait: 3, say: 'Torunun bayılacak.' })] },
      { title: 'Misafir Karşılama', reward: 160, steps: [
        S('gar', 'Ankara Garı’nda gelen misafiri karşıla', { wait: 3 }), S('genclik', 'Gençlik Parkı’nda birlikte çay iç', { wait: 4 })] }] },
  { id: 'robot', name: 'Zaman Robotu', age: 0, icon: '⏳', col: 0x22d3ee, role: 'Maskot — zamanda yolculuk eden robot', robot: true, spawn: { x: 70, z: -985 }, ride: null,
    missions: [
      { title: 'Zaman Yolculuğu', reward: 400, steps: [
        S('ulus', 'Ulus’taki zaman kapısına gir', { wait: 2, fx: 'era1923', say: '13 Ekim 1923: Ankara başkent oluyor!' }),
        S('kale', 'Kale’de 1923 Ankara’sını izle', { wait: 3 }), S('gar', 'Gar’a git', { wait: 3 }),
        S('anit', 'Anıtkabir’de zamanı ayarla', { wait: 3, r: 16 }),
        S('kizilay', 'Kızılay’da bugüne dön', { wait: 3, fx: 'era2026', say: 'Yıl 2026. Saat sorunsuz!' })] },
      { title: 'Saat Bozuldu', reward: 350, steps: [
        S('kizilay', 'Kızılay’da saat parçasını bul', { wait: 1.5, limit: 70 }), S('guvenpark', 'Güvenpark’ta ikinci parça', { wait: 1.5, limit: 70 }),
        S('kocatepe', 'Kocatepe’de üçüncü parça', { wait: 1.5, limit: 70 }), S('kugulu', 'Kuğulu Park’ta saati tamamla', { wait: 1.5, limit: 90 })] }] },
];

Object.assign(P, {
  garRay: { x: -1266, z: -1912, n: 'Ankara Garı (peron)' }, behicRay: { x: -7484, z: -1162, n: 'Behiçbey İstasyonu' }, etimesgutRay: { x: -14479, z: -2564, n: 'Etimesgut İstasyonu' },
  havalimani: { x: -10200, z: -1740, n: 'Etimesgut Havalimanı' }, apron: { x: -10360, z: -1625, n: 'Havalimanı apronu' }, pist: { x: -10200, z: -1560, n: 'Havalimanı pisti' },
  helipad: { x: -455, z: -1728, n: 'Gençlik Parkı helikopter pisti' }, atakuleKon: { x: 130, z: 3770, n: 'Atakule önü' }, kizilayHava: { x: 0, z: 0, n: 'Kızılay (havada)' },
});
Object.assign(P, { kizilayMetro: { x: -2.4, z: 11.9, n: 'Kızılay Metro İstasyonu' }, soguRay: { x: -3927.6, z: 1117.3, n: 'Söğütözü Metro' }, koruRay: { x: -12399, z: 1711, n: 'Koru Metro' } });
CHARS.find(c => c.id === 'hasan').missions.push({ title: 'Son Sefer: Metro', reward: 450, steps: [
  S('kizilayMetro', 'Kızılay metro girişine in (E), peronda metroya bin', { need: 'train', wait: 0.5, r: 40 }),
  S('soguRay', 'Metroyu Söğütözü’nde durdur', { need: 'train', wait: 2, r: 45, limit: 420 }),
  S('koruRay', 'Metroyu Koru’ya götür ve durdur', { need: 'train', wait: 2, r: 45, limit: 600 })] });
CHARS.find(c => c.id === 'murat').missions.push({ title: 'Hattı Kaçır', reward: 420, steps: [
  S('garRay', 'Ankara Garı’ndaki banliyö trenine bin (E)', { need: 'train', wait: 0.5, r: 70 }),
  S('behicRay', 'Treni Behiçbey İstasyonu’nda durdur', { need: 'train', wait: 2, r: 40, limit: 420 }),
  S('etimesgutRay', 'Treni Etimesgut İstasyonu’na götür ve durdur', { need: 'train', wait: 2, r: 40, limit: 420 })] });
CHARS.find(c => c.id === 'burak').missions.push({ title: 'Havalimanı Transferi', reward: 380, steps: [
  S('kizilay', 'Kızılay’da yolcuyu al', { need: 'taxi', wait: 2 }),
  S('havalimani', 'Yolcuyu Etimesgut Havalimanı’nda indir', { need: 'taxi', wait: 2, r: 40, limit: 600 })] });
CHARS.find(c => c.id === 'robot').missions.push({ title: 'Gökyüzü Zaman Turu', reward: 600, steps: [
  S('apron', 'Havalimanındaki uçağa bin (E)', { need: 'plane', wait: 0.5, r: 80 }),
  S('kizilayHava', 'Kızılay üzerinde 90 m yüksekliğe çık', { need: 'plane', alt: 90, r: 450, wait: 1 }),
  S('pist', 'Havalimanı pistine geri dön ve in', { need: 'plane', wait: 2, r: 120, ground: true })] });
CHARS.find(c => c.id === 'selin').missions.push({ title: 'Helikopterle Teslimat', reward: 500, steps: [
  S('helipad', 'Gençlik Parkı’ndaki helikoptere bin (E)', { need: 'heli', wait: 0.5, r: 30 }),
  S('atakuleKon', 'Paketi Atakule önüne indir: helikopterle kon', { need: 'heli', wait: 2, r: 45, ground: true, limit: 300 })] });

/* ================= OYUN DURUMU ================= */
const SPAWNS = { deniz: P.kizilay, zeynep: { x: 1050, z: -1040 }, burak: P.kizilay, selin: { x: 640, z: 1040 }, murat: P.durakUlus, ayse: { x: -1400, z: -470 }, hasan: P.kizilay, fatma: { x: -40, z: -2200 }, robot: { x: -60, z: -2190 } };
for (const c of CHARS) { const q = SPAWNS[c.id]; if (q) c.spawn = { x: q.x + 6, z: q.z + 6 }; }
const player = { x: 0, z: 0, h: 0, y: 0, onFoot: true, veh: null, model: null, stride: 0, ch: null, vx: 0, vz: 0, hp: 100, jy: 0, jv: 0, atk: null, punchHand: 0, hurtT: 0 };
const G = { state: 'menu', money: 0, mi: 0, si: 0, wait: 0, stepT: 0, toasts: [], era: false, time: 0, heat: 0, heatIdle: 0, dead: false, deadT: 0, lastStars: 0, copT: 0, sirenT: 0 };
const keys = {};
const cam = { yaw: 0, pitch: 0.42, dist: 7 };

/* ================= YAYA TRAFİĞİ ================= */
const peds = [];
function walkPoint(cx, cz, rmin, rmax) {
  if (!WALK.length) return null;
  for (let k = 0; k < 30; k++) {
    const w = pick(WALK), s = rr(0, w.len), o = {}, side = rand() < 0.5 ? 1 : -1;
    wayPoint(w, s, 1, w.c >= 10 ? 0 : side * (w.w / 2 + 2.3), o);
    const d = Math.hypot(o.x - cx, o.z - cz); if (d < rmin || d > rmax) continue;
    const q = { x: o.x, z: o.z }; if (pushOut(q, 0.5)) continue;
    return { x: o.x, z: o.z, h: o.h + (rand() < 0.5 ? 0 : Math.PI), w };
  }
  return null;
}
function buildPeds() {
  const shirts = [0xc0392b, 0x2980b9, 0x27ae60, 0x8e44ad, 0xf39c12, 0x34495e, 0xecf0f1, 0xd35400];
  const skins = [0xf1c9a5, 0xe0ac82, 0xc68642, 0x8d5524];
  for (let i = 0; i < 140; i++) {
    const g = makePerson(pick(shirts), pick([0x2c3e50, 0x34495e, 0x1b1b1b, 0x5d6d7e]), pick(skins), pick([0x1b1b1b, 0x3b2a1a, 0x6b4a2b, 0x9aa0a6]));
    g.position.set(1e7, 0, 0); g.visible = false; scene.add(g);
    peds.push({ g, x: 1e7, z: 0, h: 0, sp: rr(1.1, 1.7), flee: 0, t: rand() * 10, road: null, hp: 100, state: 'walk', downT: 0 });
  }
}
function relocatePed(p) {
  if (pedBudget <= 0) return; pedBudget--;
  const q = walkPoint(player.x, player.z, 25, 300); if (!q) { p.x = 1e7; return; }
  p.x = q.x; p.z = q.z; p.road = q.w; p.flee = 0; p.hp = 100; p.state = 'walk'; p.g.rotation.x = 0; p.h = q.h; p.g.position.set(q.x, 0, q.z);
}
let pedBudget = 0;
function updatePeds(dt) {
  const pv = player.veh;
  for (const p of peds) {
    const dx = p.x - player.x, dz = p.z - player.z;
    const d2p = dx * dx + dz * dz;
    if (d2p > 450 * 450) { relocatePed(p); continue; }
    if (p.state === 'dead') { p.downT -= dt; p.g.visible = d2p < 300 * 300; if (p.downT < 0) relocatePed(p); continue; }
    const near = d2p < 300 * 300;
    p.g.visible = near;
    if (!near) continue;
    p.t += dt;
    if (pv && Math.abs(pv.speed) > 4) {
      const vx = p.x - pv.x, vz = p.z - pv.z, d2 = vx * vx + vz * vz;
      if (d2 < 100) { p.flee = 1.5; p.h = Math.atan2(vx, vz) + Math.PI / 2 * (vx * Math.cos(pv.h) - vz * Math.sin(pv.h) > 0 ? 1 : -1) * 0.5; }
    }
    let sp = p.sp;
    if (p.flee > 0) { p.flee -= dt; sp = 6.5; }
    else if (rand() < dt * 0.05) p.h += pick([Math.PI, Math.PI / 2, -Math.PI / 2]);
    const nx = p.x + Math.sin(p.h) * sp * dt, nz = p.z + Math.cos(p.h) * sp * dt;
    const q = { x: nx, z: nz };
    if (pushOut(q, 0.5)) p.h += Math.PI * 0.8;
    p.x = q.x; p.z = q.z;
    if (p.x < RX0 + 60 || p.x > RX1 - 60 || p.z < RZ0 + 60 || p.z > RZ1 - 60) p.h += Math.PI;
    p.g.position.set(p.x, 0, p.z); p.g.rotation.y = p.h;
    const sw = Math.sin(p.t * sp * 4) * 0.5, L = p.g.userData.legs;
    L[0].rotation.x = sw; L[1].rotation.x = -sw;
    { const A = p.g.userData.arms; A[0].rotation.x = -sw * 0.8; A[1].rotation.x = sw * 0.8; }
  }
}

/* ================= TRAFİK & PARK HALİNDEKİ ARAÇLAR ================= */
function buildTraffic() {
  for (let i = 0; i < 70; i++) {
    const t = rand();
    const type = t < 0.62 ? 'sedan' : t < 0.78 ? 'taxi' : t < 0.9 ? 'dolmus' : 'bus';
    const v = spawnVehicle(type, 1e7, 0, 0);
    v.ai = { w: null, s: 0, prev: 0, dir: 1, k: 1, lane: 1 };
  }
}

function spawnSpecials() {
  if (typeof spawnRealSpecials === 'function') spawnRealSpecials();
}

/* ================= GÖREV SİSTEMİ ================= */
const beacon = new T.Group();
(function () {
  const beam = new T.Mesh(new T.CylinderGeometry(1, 1, 70, 16, 1, true), new T.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.28, depthWrite: false, side: T.DoubleSide, fog: false }));
  beam.position.y = 35; beacon.add(beam);
  const ring = new T.Mesh(new T.RingGeometry(0.85, 1, 40), new T.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; beacon.add(ring);
  beacon.userData = { beam, ring }; beacon.visible = false; scene.add(beacon);
})();
const curMission = () => player.ch.missions[G.mi];
const curStep = () => curMission().steps[G.si];
function rideType() { return player.veh ? player.veh.type : 'foot'; }
function needOk(n) {
  const r = rideType();
  if (n === 'any') return true; if (n === 'veh') return r !== 'foot'; return r === n;
}
function applyStepStart() {
  const s = curStep(); G.wait = 0; G.stepT = 0;
  beacon.position.set(s.x, 0, s.z); beacon.scale.set(s.r * 0.95, 1, s.r * 0.95); beacon.visible = true;
  beacon.userData.beam.scale.set(1, 1, 1);
}
function setEra(on) { G.era = on; skyMat.uniforms.hor.value.set(on ? 0xd8c8a4 : SKY); canvas.classList.toggle('era', on); scene.fog.color.set(on ? 0xd8c8a4 : SKY); scene.background.set(on ? 0xd8c8a4 : SKY); }
function startMission(i) { G.mi = i; G.si = 0; applyStepStart(); toast('Görev: ' + curMission().title, 4000); }
function stepDone() {
  const s = curStep();
  if (s.fx === 'era1923') setEra(true); if (s.fx === 'era2026') setEra(false);
  if (s.say) toast(s.say, 4200);
  if (s.fact) toast('📖 Biliyor muydun? ' + s.fact, 6000);
  G.si++;
  if (G.si >= curMission().steps.length) {
    const m = curMission(); G.money += m.reward;
    toast('✅ Görev tamam: ' + m.title + '  +' + m.reward + ' ₺', 5000);
    const next = (G.mi + 1) % player.ch.missions.length;
    G.si = 0; G.mi = next; setTimeout(() => { if (G.state === 'play') startMission(next); }, 3500);
    beacon.visible = false;
  } else applyStepStart();
}
function updateMission(dt) {
  if (!beacon.visible) return;
  const s = curStep(); G.stepT += dt;
  beacon.userData.ring.scale.setScalar(1 + Math.sin(G.time * 4) * 0.04);
  if (s.limit && G.stepT > s.limit) { toast('⏱ Süre doldu! Görev baştan başlıyor.', 4000); startMission(G.mi); return; }
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  const d = Math.hypot(px - s.x, pz - s.z);
  const spd = player.veh ? Math.abs(player.veh.speed) : 0;
  const alt = player.veh && player.veh.fly ? player.veh.alt : 0;
  if (d < s.r && needOk(s.need) && (s.alt ? alt >= s.alt : (spd < 3 && (!s.ground || alt < 2)))) {
    G.wait += dt;
    if (G.wait >= s.wait) stepDone();
  } else G.wait = Math.max(0, G.wait - dt * 2);
}

/* ================= TOAST ================= */
function toast(text, ms) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms || 3000);
  setTimeout(() => el.remove(), (ms || 3000) + 500);
}

/* ================= RADYO (WebAudio) ================= */
const Radio = {
  ctx: null, st: 0, step: 0, nextT: 0, timer: null, names: ['Radyo kapalı', 'Ankara Oyun Havası FM', 'Pop FM'],
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.2; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate; this.nbuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.nbuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },
  set(n) {
    this.st = n; $('radio').textContent = '📻 ' + this.names[n];
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (!this.ctx || n === 0) return;
    this.step = 0; this.nextT = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.tick(), 50);
  },
  stop() { if (this.timer) { clearInterval(this.timer); this.timer = null; } },
  resumeIfNeeded() { if (this.st && !this.timer && this.ctx) { this.nextT = this.ctx.currentTime + 0.1; this.timer = setInterval(() => this.tick(), 50); } },
  tick() {
    const dur = this.st === 1 ? 0.15 : 0.125;
    while (this.nextT < this.ctx.currentTime + 0.25) { this.st === 1 ? this.oyun(this.step, this.nextT, dur) : this.pop(this.step, this.nextT, dur); this.nextT += dur; this.step++; }
  },
  tone(f, t, d, type, g, o) {
    const c = this.ctx, osc = c.createOscillator(), gn = c.createGain(); osc.type = type; osc.frequency.value = f;
    let node = osc;
    if (o && o.bp) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = o.bp; bp.Q.value = 2.5; osc.connect(bp); node = bp; }
    if (o && o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6; lg.gain.value = f * 0.012; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + d + 0.05); }
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(g, t + 0.015); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
    node.connect(gn); gn.connect(this.master); osc.start(t); osc.stop(t + d + 0.05);
  },
  noise(t, d, g, hp) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nbuf; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const gn = c.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(gn); gn.connect(this.master); s.start(t); s.stop(t + d + 0.02);
  },
  kick(t, g) {
    const c = this.ctx, o = c.createOscillator(), gn = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + 0.22);
  },
  // Özgün 9/8 karşılama ritminde, hicaz dizisinde "oyun havası"
  oyun(step, t, dur) {
    const hz = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33];
    const mel = [0,0,1,2, 2,3,2,1,0,  1,1,2,3, 4,4,3,2,1,  4,4,5,4, 3,3,2,1,2,  3,2,1,0, 1,0,0,-1,-1];
    const i = step % 9, bar = Math.floor(step / 9) % 4;
    if (i === 0 || i === 4) this.kick(t, 0.9); else if (i === 2 || i === 6 || i === 8) this.noise(t, 0.07, 0.35, 2500); else this.noise(t, 0.03, 0.1, 6000);
    if (i === 0) this.tone(146.83, t, dur * 8, 'triangle', 0.18);
    const n = mel[step % 36]; if (n >= 0) this.tone(hz[n], t, dur * 0.95, 'sawtooth', 0.12, { bp: 1400, vib: true });
  },
  pop(step, t, dur) {
    const i = step % 16, bar = Math.floor(step / 16) % 4, roots = [110, 87.31, 130.81, 98], root = roots[bar];
    if (i % 8 === 0) this.kick(t, 0.8); if (i === 4 || i === 12) this.noise(t, 0.1, 0.4, 1800); if (i % 2 === 0) this.noise(t, 0.03, 0.12, 7000);
    if (i % 4 === 0 || i === 6 || i === 14) this.tone(root, t, dur * 1.6, 'triangle', 0.22);
    const sc = [1, 1.2, 1.335, 1.5, 1.78, 2]; const pat = [0, 2, 3, 5, 3, 2, 4, 3, 0, 2, 3, 5, 4, 3, 2, 1];
    this.tone(root * 4 * sc[pat[i] % 6], t, dur * 0.8, 'square', 0.05);
  },
  horn() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(392, t, 0.35, 'square', 0.12); this.tone(494, t, 0.35, 'square', 0.1); },
  sfx(k, a) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (k === 'punch') { this.noise(t, 0.09, 0.55, 300); this.kick(t, 0.8); }
    else if (k === 'hurt') { this.tone(170, t, 0.22, 'sawtooth', 0.16); this.noise(t, 0.12, 0.35, 500); }
    else if (k === 'swing') this.noise(t, 0.12, 0.14, 3000);
    else if (k === 'siren') this.tone(a ? 740 : 960, t, 0.5, 'sine', 0.05);
    else if (k === 'thud') { this.kick(t, 1.0); this.noise(t, 0.2, 0.6, 200); }
  },
};

/* ================= DÖVÜŞ & ARANMA ================= */
const cops = [];
const stars = () => Math.min(5, Math.ceil(G.heat / 20));
function addHeat(n) { G.heat = Math.min(100, G.heat + n); G.heatIdle = 0; }
function hurtPlayer(n) { if (G.dead || n <= 0) return; player.hp -= n; player.hurtT = 0; Radio.sfx('hurt'); }
function animateFighter(m, sw, atk) {
  const L = m.userData.legs, A = m.userData.arms;
  L[0].rotation.x = sw; L[1].rotation.x = -sw; A[0].rotation.x = -sw * 0.8; A[1].rotation.x = sw * 0.8; A[0].rotation.z = 0; A[1].rotation.z = 0;
  if (atk) {
    const k = Math.sin(Math.PI * clamp(atk.t / atk.dur, 0, 1));
    if (atk.kind === 'punch') { A[atk.hand].rotation.x = -1.6 * k; A[atk.hand].rotation.z = (atk.hand ? 0.18 : -0.18) * k; A[1 - atk.hand].rotation.x = 0.6 * k; }
    else L[atk.hand].rotation.x = -1.5 * k;
  }
}
function startAttack(kind) {
  if (player.atk || G.dead || player.veh || G.state !== 'play') return;
  player.atk = { kind, t: 0, dur: kind === 'kick' ? 0.5 : 0.36, hit: false, hand: kind === 'kick' ? 1 : player.punchHand };
  if (kind === 'punch') player.punchHand = 1 - player.punchHand;
  Radio.init(); Radio.sfx('swing');
}
function jump() { if (G.dead || player.veh || player.jy > 0) return; player.jv = 8.5; player.jy = 0.01; }
function hurtPed(p, dmg, fx, fz) {
  p.hp -= dmg; p.flee = 4; p.h = Math.atan2(fx, fz) + rr(-0.6, 0.6); p.x += fx * 0.6; p.z += fz * 0.6;
  if (p.hp <= 0) {
    p.state = 'dead'; p.downT = 14; p.g.rotation.x = -Math.PI / 2; p.g.position.set(p.x, 0.18, p.z);
    const cash = Math.round(rr(20, 90)); G.money += cash; toast('💵 +' + cash + ' ₺', 1400); addHeat(18);
  } else addHeat(7);
}
function hurtCop(c, dmg, fx, fz) {
  c.hp -= dmg; c.stun = 0.5; c.x += fx * 0.7; c.z += fz * 0.7; addHeat(22);
  if (c.hp <= 0) { c.state = 'dead'; c.downT = 6; c.g.rotation.x = -Math.PI / 2; c.g.position.set(c.x, 0.18, c.z); addHeat(15); toast('Bir polisi indirdin!', 1800); }
}
function updateAttack(dt) {
  const a = player.atk; if (!a) return; a.t += dt;
  if (!a.hit && a.t > a.dur * 0.4) {
    a.hit = true;
    const fx = Math.sin(player.h), fz = Math.cos(player.h), rng = a.kind === 'kick' ? 2.3 : 1.9, dmg = a.kind === 'kick' ? 50 : 34;
    let hits = 0;
    for (const p of peds) { if (p.state === 'dead') continue; const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (d < rng && (dx * fx + dz * fz) / (d || 1) > 0.3) { hurtPed(p, dmg, fx, fz); hits++; } }
    for (const c of cops) { if (c.state === 'dead') continue; const dx = c.x - player.x, dz = c.z - player.z, d = Math.hypot(dx, dz); if (d < rng && (dx * fx + dz * fz) / (d || 1) > 0.3) { hurtCop(c, dmg, fx, fz); hits++; } }
    if (hits) Radio.sfx('punch');
    for (const p of peds) if (p.state !== 'dead' && Math.hypot(p.x - player.x, p.z - player.z) < 14) { p.flee = Math.max(p.flee, 3); if (p.flee < 4) p.h = Math.atan2(p.x - player.x, p.z - player.z); }
  }
  if (a.t >= a.dur) player.atk = null;
}
function runOver(v) {
  if (Math.abs(v.speed) < 5) return;
  const fx = Math.sin(v.h), fz = Math.cos(v.h), dmg = Math.abs(v.speed) > 10 ? 100 : 60, sg = Math.sign(v.speed);
  const inside = (o) => { const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 50) return false; return Math.abs(dx * fx + dz * fz) < v.d.len / 2 + 0.6 && Math.abs(dx * fz - dz * fx) < v.d.wid / 2 + 0.6; };
  let n = 0;
  for (const p of peds) if (p.state !== 'dead' && inside(p)) { hurtPed(p, dmg, fx * sg, fz * sg); n++; }
  for (const c of cops) if (c.state !== 'dead' && inside(c)) { hurtCop(c, dmg, fx * sg, fz * sg); n++; }
  if (n) Radio.sfx('thud');
}
function ejectDriver(v) {
  const g = makePerson(pick([0xc0392b, 0x2980b9, 0x27ae60, 0xd35400]), 0x2c3e50, 0xe0ac82, 0x1b1b1b); scene.add(g);
  const lx = Math.cos(v.h), lz = -Math.sin(v.h), x = v.x + lx * (v.d.wid / 2 + 1), z = v.z + lz * (v.d.wid / 2 + 1);
  g.position.set(x, 0, z);
  peds.push({ g, x, z, h: v.h + Math.PI / 2, sp: 1.4, flee: 6, t: 0, road: null, hp: 100, state: 'walk', downT: 0 });
  toast('😱 Sürücüyü araçtan attın!', 2500); addHeat(14); Radio.sfx('thud');
}
const COPSKIN = [0xf1c9a5, 0xe0ac82, 0xc68642];
function spawnCop() {
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  const q = walkPoint(px, pz, 45, 140); if (!q) return;
  const g = makePerson(0x1e3a8a, 0x111827, pick(COPSKIN), 0x111111); g.position.set(q.x, 0, q.z); scene.add(g);
  cops.push({ g, x: q.x, z: q.z, h: 0, hp: 100, state: 'chase', t: rand() * 5, atkT: 0, atk: null, downT: 0, stun: 0 });
}
function removeCop(i) { scene.remove(cops[i].g); cops.splice(i, 1); }
function clearCops() { while (cops.length) removeCop(cops.length - 1); }
function updateCops(dt) {
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z, st = stars();
  for (let i = cops.length - 1; i >= 0; i--) {
    const c = cops[i], dx = px - c.x, dz = pz - c.z, d = Math.hypot(dx, dz);
    if (c.state === 'dead') { c.downT -= dt; if (c.downT < 0) removeCop(i); continue; }
    if (d > 360 || (st === 0 && G.heatIdle > 6 && d > 30)) { removeCop(i); continue; }
    c.t += dt;
    let sp = 5.4 + st * 0.5; if (c.stun > 0) { c.stun -= dt; sp = 0; }
    if (d > 1.5) {
      c.h = Math.atan2(dx, dz);
      const q = { x: c.x + Math.sin(c.h) * sp * dt, z: c.z + Math.cos(c.h) * sp * dt }; pushOut(q, 0.5); c.x = q.x; c.z = q.z;
    } else if (!c.atk) { c.atkT -= dt; if (c.atkT <= 0 && !G.dead) { c.atk = { t: 0, dur: 0.4, hand: rand() < 0.5 ? 1 : 0, kind: 'punch', hit: false }; c.atkT = 0.9; } }
    if (c.atk) {
      c.atk.t += dt;
      if (!c.atk.hit && c.atk.t > 0.16) { c.atk.hit = true; if (d < 2.4 && !G.dead) hurtPlayer(player.veh ? 3 : 6 + st * 1.5); }
      if (c.atk.t >= c.atk.dur) c.atk = null;
    }
    animateFighter(c.g, d > 1.5 && sp > 0 ? Math.sin(c.t * sp * 4) * 0.6 : 0, c.atk);
    c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
  }
}
function resetCombat() {
  player.hp = 100; player.atk = null; player.jy = 0; player.jv = 0; player.hurtT = 99;
  G.heat = 0; G.heatIdle = 0; G.lastStars = 0; G.dead = false; G.copT = 0;
  clearCops(); const d = $('dead'); if (d) d.classList.add('hidden');
}
function die() {
  G.dead = true; G.deadT = 3.4; player.atk = null; if (player.veh) player.veh.speed = 0;
  $('dead').classList.remove('hidden'); Radio.sfx('thud');
}
function respawn() {
  if (player.veh) exitVehicle();
  const h = P.hacettepe; player.x = h.x; player.z = h.z; player.vx = player.vz = 0;
  const q = { x: player.x, z: player.z }; pushOut(q, 0.6); player.x = q.x; player.z = q.z;
  const fee = Math.min(G.money, 200); G.money -= fee;
  resetCombat(); toast('🏥 Hastanede ayıldın. Masraf: −' + fee + ' ₺', 4000);
  startMission(G.mi);
}
function updateCombat(dt) {
  if (G.dead) { G.deadT -= dt; if (G.deadT <= 0) respawn(); return; }
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  G.heatIdle += dt; player.hurtT += dt;
  if (player.hurtT > 8 && player.hp < 100) player.hp = Math.min(100, player.hp + 4 * dt);
  const near = cops.some(c => c.state !== 'dead' && Math.hypot(c.x - px, c.z - pz) < 22);
  if (G.heat > 0 && G.heatIdle > 8 && !near) G.heat = Math.max(0, G.heat - 3 * dt);
  const st = stars(), alive = cops.reduce((a, c) => a + (c.state !== 'dead' ? 1 : 0), 0);
  G.copT -= dt; if (alive < st * 2 && G.copT <= 0) { spawnCop(); G.copT = 1.8; }
  if (st !== G.lastStars) { if (st > G.lastStars) toast('🚨 Aranma seviyesi: ' + '★'.repeat(st), 2500); else if (st === 0) toast('✅ Polisten kurtuldun', 2500); G.lastStars = st; }
  if (st > 0) { G.sirenT -= dt; if (G.sirenT <= 0) { G.sirenT = 0.55; G.sirenAlt = !G.sirenAlt; Radio.sfx('siren', G.sirenAlt); } }
  updateAttack(dt); updateCops(dt);
  if (player.hp <= 0) die();
}

/* ================= GİRDİ ================= */
let dragging = false, lastX = 0, lastY = 0;
window.addEventListener('keydown', (e) => {
  if (G.state !== 'play' || G.dead) return;
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyE' && !e.repeat) interact();
  if (e.code === 'KeyR' && !e.repeat && player.veh) Radio.set((Radio.st + 1) % 3);
  if (e.code === 'KeyF') Radio.horn();
  if (e.code === 'Space' && !e.repeat) jump();
  if (e.code === 'KeyJ' && !e.repeat) startAttack('punch');
  if (e.code === 'KeyK' && !e.repeat) startAttack('kick');
  if (e.code === 'KeyH') $('help').classList.toggle('hidden');
  if (e.code === 'KeyM') toggleBig();
  if (e.code === 'KeyT' && !e.repeat) { ATM.tod = (ATM.tod + 3) % 24; toast('🕒 ' + fmtClock(), 1200); }
  if (e.code === 'KeyY' && !e.repeat) { ATM.rainT = ATM.rainT > 0.5 ? 0 : 1; ATM.auto = 240; toast(ATM.rainT ? '🌧 Yağmur başladı' : '☀ Yağmur dindi', 1400); }
  if (e.code === 'KeyG' && !e.repeat) { applyQuality((GFX.q + 2) % 3); toast('Grafik: ' + ['Düşük', 'Orta', 'Yüksek'][GFX.q], 1500); }
  if (e.code === 'Escape') { if (bigOpen) toggleBig(); else toMenu(); }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
let downX = 0, downY = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; downX = lastX; downY = lastY; });
window.addEventListener('pointerup', (e) => {
  if (dragging && G.state === 'play' && !bigOpen && !player.veh && Math.hypot(e.clientX - downX, e.clientY - downY) < 6) startAttack(e.button === 2 ? 'kick' : 'punch');
  dragging = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointermove', (e) => {
  if (!dragging || G.state !== 'play') return;
  cam.yaw -= (e.clientX - lastX) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - lastY) * 0.004, 0.12, 1.1);
  lastX = e.clientX; lastY = e.clientY;
});
function resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); if (composer) composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
window.addEventListener('resize', resize); resize();

/* ================= ETKİLEŞİM ================= */
function nearestVehicle(x, z, maxD) {
  let best = null, bd = maxD;
  for (const v of vehicles) { if (!!v.metro !== !!player.ug) continue; let d; if (v.rail) { const dx = x - v.x, dz = z - v.z, al = dx * Math.sin(v.h) + dz * Math.cos(v.h), la = dx * Math.cos(v.h) - dz * Math.sin(v.h); d = Math.hypot(Math.max(0, Math.abs(al) - v.d.len / 2), la) - 1.6; } else d = Math.hypot(v.x - x, v.z - z) - v.d.len * 0.3; if (d < bd) { bd = d; best = v; } }
  return best;
}
function interact() {
  if (player.veh) return exitVehicle();
  const v = nearestVehicle(player.x, player.z, 5);
  if (!v) { metroToggle(); return; }
  const stolen = v.owner !== player.ch.id;
  player.veh = v; player.onFoot = false; player.model.visible = false;
  const hadDriver = !!(v.ai || v.autoRail); v.speed = (v.ai || v.rail) ? v.speed : 0; v.ai = null; v.autoRail = null; if (hadDriver) ejectDriver(v);
  cam.dist = v.d.cam;
  if (v.fly || v.rail) {
    Radio.init(); Radio.set(0);
    toast(v.rail ? (hadDriver ? '🚆 Treni kaçırdın!' : '🚆 Trene bindin') + ' — W gaz • S fren • Space acil fren • istasyonda dur' : v.type === 'plane' ? '✈ W/S gaz • ↓ burun yukarı (150 km/h üstünde kalkış) • A/D yatış • yumuşak in' : '🚁 Space yüksel • C/Shift alçal • W/S ileri-geri • A/D dön', 6500);
    if (v.rail && hadDriver) addHeat(30);
    return;
  }
  if (stolen) {
    toast('🚨 Araç çalındı! Kornaya bas, gaza gel.', 3500);
    Radio.init(); Radio.set(1); toast('Radyoda oyun havası çalıyor: Ankara Oyun Havası FM 🎶', 4500);
  } else { Radio.init(); Radio.set(Radio.st || 2); }
}
function exitVehicle() {
  const v = player.veh; if (!v) return;
  if (v.fly && (v.alt > 1.5 || Math.abs(v.speed) > 8)) { toast('Havadayken veya hızlıyken inemezsin!', 1800); return; }
  if (v.rail && Math.abs(v.speed) > 3) { toast('Tren hareket halinde — önce dur', 1800); return; }
  const lx = Math.cos(v.h), lz = -Math.sin(v.h);
  player.x = v.x + lx * (v.d.wid / 2 + 1.1); player.z = v.z + lz * (v.d.wid / 2 + 1.1);
  const q = { x: player.x, z: player.z }; if (!player.ug) pushOut(q, 0.5); player.x = q.x; player.z = q.z;
  player.h = v.h; player.veh = null; player.onFoot = true; player.model.visible = true; v.speed = 0;
  Radio.stop();
}

/* ================= OYUNCU GÜNCELLEME ================= */
function updateOnFoot(dt) {
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), iy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  if (keys.ArrowLeft) cam.yaw += 1.8 * dt; if (keys.ArrowRight) cam.yaw -= 1.8 * dt;
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -fz, rz = fx;
  let mx = fx * iy + rx * ix, mz = fz * iy + rz * ix;
  const L = Math.hypot(mx, mz);
  const base = player.ch.robot ? 7 : 4.2, run = player.ch.robot ? 15 : 8.5;
  const sp = ((keys.ShiftLeft || keys.ShiftRight) ? run : base) * (player.atk ? 0.5 : 1);
  if (L > 0.01) {
    mx /= L; mz /= L;
    player.vx += (mx * sp - player.vx) * Math.min(1, 10 * dt); player.vz += (mz * sp - player.vz) * Math.min(1, 10 * dt);
    player.h += angDiff(player.h, Math.atan2(mx, mz)) * Math.min(1, 12 * dt);
  } else { player.vx *= Math.max(0, 1 - 12 * dt); player.vz *= Math.max(0, 1 - 12 * dt); }
  player.x += player.vx * dt; player.z += player.vz * dt;
  const q = { x: player.x, z: player.z }; if (player.ug) ugConstrain(q); else pushOut(q, 0.5); player.x = q.x; player.z = q.z;
  const spd = Math.hypot(player.vx, player.vz);
  player.stride += spd * dt * 2.4;
  const sw = Math.sin(player.stride) * Math.min(0.9, spd * 0.2), Lg = player.model.userData.legs;
  animateFighter(player.model, sw, player.atk);
  if (player.jy > 0) { player.jv -= 24 * dt; player.jy = Math.max(0, player.jy + player.jv * dt); if (player.jy === 0) player.jv = 0; }
  player.y = (player.ug ? -9 : 0) + (player.ch.robot ? 0.5 + Math.sin(G.time * 3) * 0.1 : 0) + player.jy;
  player.model.position.set(player.x, player.y, player.z); player.model.rotation.y = player.h;
}
function updateDriving(dt) {
  const v = player.veh, d = v.d;
  if (v.rail) { updateTrainPlayer(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }
  if (v.fly) { updateAircraft(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }
  const th = (keys.KeyW || keys.ArrowUp) ? 1 : 0, br = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
  const st = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
  if (th) v.speed += (v.speed < 0 ? 32 : d.acc * (1 - Math.max(0, v.speed) / d.max)) * dt;
  if (br) v.speed -= (v.speed > 0.5 ? 34 : d.acc * 0.6) * dt;
  if (!th && !br) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (3 + Math.abs(v.speed) * 0.15) * dt);
  if (keys.Space) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 24 * dt);
  v.speed = clamp(v.speed, -d.max * 0.3, d.max);
  v.steer += (st * 0.62 - v.steer) * Math.min(1, 7 * dt);
  const eff = v.steer / (1 + Math.abs(v.speed) * 0.045) * (keys.Space ? 1.5 : 1);
  v.h += v.speed / d.wb * Math.tan(eff) * dt;
  v.x += Math.sin(v.h) * v.speed * dt; v.z += Math.cos(v.h) * v.speed * dt;
  if (vehPush(v)) { if (Math.abs(v.speed) > 14) hurtPlayer((Math.abs(v.speed) - 14) * 1.1); v.speed *= 0.55; }
  if (vehVsVeh(v)) v.speed *= 0.8;
  runOver(v);
  player.x = v.x; player.z = v.z; player.h = v.h;
}
/* ================= v0.6: TREN, SİMGE YAPILAR, HAVALİMANI, AĞAÇ/LAMBA ================= */
const SUPPRESS = [];
let RAILR = null;
const _rp = {};
function railPos(R, s, o) {
  const n = R.cum.length; s = clamp(s, 0, R.len);
  let lo = 0, hi = n - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (R.cum[m] <= s) lo = m; else hi = m; }
  const ax = R.pts[lo * 2], az = R.pts[lo * 2 + 1], bx = R.pts[lo * 2 + 2], bz = R.pts[lo * 2 + 3], sl = R.cum[lo + 1] - R.cum[lo] || 1, t = (s - R.cum[lo]) / sl;
  o.x = ax + (bx - ax) * t; o.z = az + (bz - az) * t; o.tx = (bx - ax) / sl; o.tz = (bz - az) / sl; return o;
}
function railSet(v) { railPos(v.route, v.rs, _rp); v.x = _rp.x; v.z = _rp.z; v.h = Math.atan2(_rp.tx * v.rdir, _rp.tz * v.rdir); }
function prepRoute(R) {
  const pts = R.pts, n = pts.length / 2; R.cum = new Float32Array(n);
  for (let i = 1; i < n; i++) R.cum[i] = R.cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  R.len = R.cum[n - 1]; return R;
}
function setupRail(R) {
  prepRoute(R); RAILR = R;
  const o = {};
  for (const st of R.stations) {
    railPos(R, st.s, o); const yaw = Math.atan2(o.tx, o.tz);
    for (const side of [-1, 1]) {
      const g = new T.Group(); g.position.set(st.x, 0, st.z); g.rotation.y = yaw;
      bx(g, 4.2, 1.1, 80, 0xb8b4a8, side * 5.2, 0, 0); bx(g, 5.4, 0.3, 66, 0x3e6a99, side * 5.2, 5, 0);
      for (let i = -3; i <= 3; i++) bx(g, 0.3, 4, 0.3, 0x55595e, side * 5.2, 1.1, i * 10);
      scene.add(g);
    }
    label(st.n + ' İstasyonu', st.x, 26, st.z, 100, '#a5d6ff'); LANDMARK_DOTS.push({ name: st.n + ' İst.', x: st.x, z: st.z, color: '#a5d6ff' });
  }
  const ST = R.stations;
  const mk = (ti, dir, dwell) => {
    railPos(R, ST[ti].s, o); const v = spawnVehicle('train', o.x, o.z, 0); v.rail = true; v.route = R; v.rs = ST[ti].s; v.rdir = dir; v.autoRail = { ti, dir, dwell }; railSet(v); return v;
  };
  mk(2, 1, 900); mk(1, -1, 20); mk(3, -1, 40);
}
function trainRunOver(v) {
  if (v.metro) return;
  const half = v.d.len / 2, sh = Math.sin(v.h), ch = Math.cos(v.h);
  const loc = (x, z) => { const dx = x - v.x, dz = z - v.z; return [dx * sh + dz * ch, dx * ch - dz * sh]; };
  for (const p of peds) if (p.state !== 'dead') { const [a, l] = loc(p.x, p.z); if (Math.abs(a) < half && Math.abs(l) < 2.4) hurtPed(p, 100, Math.sign(l) || 1, 0); }
  for (const c of cops) if (c.state !== 'dead') { const [a, l] = loc(c.x, c.z); if (Math.abs(a) < half && Math.abs(l) < 2.4) hurtCop(c, 100, Math.sign(l) || 1, 0); }
  for (const o of vehicles) if (o !== v && !o.rail && !o.fly && o !== player.veh) {
    const [a, l] = loc(o.x, o.z); if (Math.abs(a) < half && Math.abs(l) < 3.4) { if (o.ai) relocateAI(o); else { o.x += ch * 12 * (Math.sign(l) || 1); o.z -= sh * 12 * (Math.sign(l) || 1); o.speed = 0; } Radio.sfx('thud'); }
  }
}
function updateTrainAuto(v, dt) {
  const a = v.autoRail, ST = v.route.stations;
  if (!a) { if (Math.abs(v.speed) > 0.05) { v.speed *= Math.max(0, 1 - 0.4 * dt); v.rs = clamp(v.rs + v.rdir * v.speed * dt, 0, v.route.len); railSet(v); } return; }
  if (a.dwell > 0) {
    a.dwell -= dt; v.speed = 0;
    if (a.dwell <= 0) { a.ti += a.dir; if (a.ti < 0 || a.ti >= ST.length) { a.dir = -a.dir; a.ti += 2 * a.dir; } v.rdir = a.dir; railSet(v); }
    return;
  }
  const tgt = ST[a.ti].s, rem = (tgt - v.rs) * a.dir, target = Math.min(24, Math.sqrt(2 * 3.2 * Math.max(rem - 1, 0)) + 0.8);
  v.speed += clamp(target - v.speed, -3.5 * dt, 2.2 * dt); v.rs += a.dir * v.speed * dt;
  if (rem < 0.8 && v.speed < 1.5) { v.rs = tgt; v.speed = 0; a.dwell = 12; }
  railSet(v);
  v.hitT = (v.hitT || 0) - dt;
  if (v.speed > 3 && !v.metro) {
    trainRunOver(v);
    if (!player.veh && !G.dead && v.hitT <= 0) { const dx = player.x - v.x, dz = player.z - v.z, al = dx * Math.sin(v.h) + dz * Math.cos(v.h), la = dx * Math.cos(v.h) - dz * Math.sin(v.h); if (Math.abs(al) < v.d.len / 2 + 1 && Math.abs(la) < 2.3) { v.hitT = 0.6; hurtPlayer(60); Radio.sfx('thud'); } }
  }
}
function updateTrainPlayer(v, dt) {
  const th = keys.KeyW || keys.ArrowUp, br = keys.KeyS || keys.ArrowDown, half = v.d.len / 2;
  if (th) v.speed += 6 * dt * (1 - Math.max(0, v.speed) / 48);
  if (br) v.speed -= (v.speed > 0.5 ? 14 : 4) * dt;
  if (!th && !br) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 0.8 * dt);
  if (keys.Space) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 30 * dt);
  v.speed = clamp(v.speed, -6, 46);
  v.rs += v.rdir * v.speed * dt;
  if (v.rs < half || v.rs > v.route.len - half) { v.rs = clamp(v.rs, half, v.route.len - half); if (v.speed) toast('Hat sonu!', 1500); v.speed = 0; }
  railSet(v);
  if (Math.abs(v.speed) > 3) trainRunOver(v);
}

/* ---- METRO (M2: Kızılay–Koru), yeraltı ---- */
let METRO = null; const ENTR = [];
function setUG(on) {
  player.ug = on; scene.background.set(on ? 0x0b0d12 : SKY); scene.fog.color.set(on ? 0x0b0d12 : SKY); scene.fog.near = on ? 15 : 260; scene.fog.far = on ? 170 : 1150;
  skyDome.visible = !on; clouds.visible = !on;
}
function metroToggle() {
  if (!METRO) return;
  if (!player.ug) {
    const e = ENTR.find(e => Math.hypot(e.x - player.x, e.z - player.z) < 9); if (!e) return;
    railPos(METRO, e.s, _rp); player.x = e.x - _rp.tz * 6.5; player.z = e.z + _rp.tx * 6.5; setUG(true); toast('🚇 ' + e.n + ' metro peronu — metroya binmek için yaklaş ve E', 3500);
  } else {
    let e = null, bd = 1e9; for (const q of ENTR) { const d = Math.hypot(q.x - player.x, q.z - player.z); if (d < bd) { bd = d; e = q; } }
    if (e && bd < 18) { const q = { x: e.x, z: e.z }; pushOut(q, 1); player.x = q.x; player.z = q.z; setUG(false); toast('Yüzeye çıktın', 1800); } else toast('Çıkış için istasyona git', 2000);
  }
}
function metroPrompt() {
  if (!METRO) return '';
  if (!player.ug) { const e = ENTR.find(e => Math.hypot(e.x - player.x, e.z - player.z) < 9); return e ? 'E  Metroya in — ' + e.n : ''; }
  for (const q of ENTR) if (Math.hypot(q.x - player.x, q.z - player.z) < 18) return 'E  Yüzeye çık — ' + q.n; return '';
}
function ugConstrain(q) {
  const P = METRO.pts; let bd = 1e18, bx0 = 0, bz0 = 0;
  for (let i = 0; i < P.length; i += 2) { const d = (P[i] - q.x) ** 2 + (P[i + 1] - q.z) ** 2; if (d < bd) { bd = d; bx0 = P[i]; bz0 = P[i + 1]; } }
  const d = Math.sqrt(bd); if (d > 8.5) { q.x = bx0 + (q.x - bx0) / d * 8.5; q.z = bz0 + (q.z - bz0) / d * 8.5; }
}
function setupMetro(R) {
  prepRoute(R); METRO = R; const P = R.pts, n = P.length / 2;
  const FL = newA(), CE = newA(), WL = newA();
  pushRibbon(FL, P, 12, -9, 8); pushRibbon(CE, P, 12, -3.2, 8);
  for (const side of [-1, 1]) {
    const base = WL.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1); let dx = P[ni * 2] - P[pi * 2], dz = P[ni * 2 + 1] - P[pi * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const x = P[i * 2] - dz * 6 * side, z = P[i * 2 + 1] + dx * 6 * side;
      WL.pos.push(x, -9, z, x, -3.2, z); WL.nor.push(-dz * -side, 0, dx * -side, -dz * -side, 0, dx * -side); WL.uv.push(0, 0, 0, 1);
    }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 2; WL.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  for (const [A, c] of [[FL, 0x4a4d53], [CE, 0x2d3035], [WL, 0x686d74]]) { const m = new T.Mesh(geoFrom(A), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.frustumCulled = false; scene.add(m); }
  // tavan lambaları
  const lampsN = Math.floor(R.len / 18), lam = new T.InstancedMesh(new T.BoxGeometry(0.5, 0.15, 2.4), new T.MeshBasicMaterial({ color: 0xfff4d0 }), lampsN * 2), mm = new T.Matrix4(), o = {};
  for (let i = 0, k = 0; i < lampsN; i++) { railPos(R, i * 18 + 6, o); for (const side of [-1, 1]) { const q = new T.Quaternion().setFromEuler(new T.Euler(0, Math.atan2(o.tx, o.tz), 0)); mm.compose(new T.Vector3(o.x - o.tz * 3.2 * side, -3.4, o.z + o.tx * 3.2 * side), q, new T.Vector3(1, 1, 1)); lam.setMatrixAt(k++, mm); } }
  lam.frustumCulled = false; scene.add(lam);
  for (const st of R.stations) {
    railPos(R, st.s, o); const yaw = Math.atan2(o.tx, o.tz);
    const g = new T.Group(); g.position.set(st.x, -9, st.z); g.rotation.y = yaw;
    for (const side of [-1, 1]) bx(g, 3.6, 1.1, 100, 0x8a8f96, side * 4.6, 0, 0);
    scene.add(g); label(st.n, st.x, -5, st.z, 14, '#ffffff');
    const e = new T.Group(); e.position.set(st.x, 0, st.z);
    const pad = new T.Mesh(new T.CircleGeometry(5, 24), new T.MeshBasicMaterial({ color: 0xd32f2f, depthWrite: false })); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.3; pad.renderOrder = 40; e.add(pad);
    bx(e, 0.3, 6, 0.3, 0x555a60, 0, 0, 0); bx(e, 2.4, 2.4, 0.4, 0xd32f2f, 0, 6, 0); scene.add(e);
    label('M  ' + st.n + ' Metro', st.x, 11, st.z, 60, '#ff8a80'); LANDMARK_DOTS.push({ name: 'M ' + st.n, x: st.x, z: st.z, color: '#ff8a80' });
    ENTR.push({ n: st.n, x: st.x, z: st.z, s: st.s });
  }
  const ST = R.stations, mk = (ti, dir, dwell) => { railPos(R, ST[ti].s, o); const v = spawnVehicle('train', o.x, o.z, 0); v.rail = true; v.metro = true; v.route = R; v.rs = ST[ti].s; v.rdir = dir; v.alt = -9; v.autoRail = { ti, dir, dwell }; railSet(v); return v; };
  mk(ST.length - 1, -1, 900); mk(0, 1, 30); mk(3, -1, 10);
}

/* ---- gerçek konumlarda simge yapılar ---- */
function suppress(x, z, r) { SUPPRESS.push({ x, z, r }); }
function suppressRect(x0, x1, z0, z1) { SUPPRESS.push({ x0, x1, z0, z1 }); }
function buildRealLandmarks() {
  // Kocatepe Camii
  { const X = P.kocatepe.x, Z = P.kocatepe.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 56, 10, 56, 0xe9e2d0, 0, 0, 0);
    const dome = new T.Mesh(new T.SphereGeometry(17, 24, 12, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); dome.position.y = 10; g.add(dome);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const hd = new T.Mesh(new T.SphereGeometry(8, 14, 8, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); hd.position.set(sx * 22, 10, sz * 22); g.add(hd);
      cyl(g, 1.5, 1.8, 62, 0xf3efe4, sx * 34, 0, sz * 34, 12); cyl(g, 2.6, 2.6, 1, 0xd9d3c3, sx * 34, 40, sz * 34, 12);
      const tip = new T.Mesh(new T.ConeGeometry(2, 9, 12), mat(0x8a8d92)); tip.position.set(sx * 34, 66, sz * 34); g.add(tip); colCirc(X + sx * 34, Z + sz * 34, 2.6);
    }
    scene.add(g); colBox(X - 28, X + 28, Z - 28, Z + 28); suppress(X, Z, 62); landmark('Kocatepe Camii', X, Z, 90, 80); }
  // Anıtkabir
  { const X = P.anit.x, Z = P.anit.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 150, 0.4, 190, 0xe3dcc8, 0, 0, 0); bx(g, 46, 16, 60, 0xe9e1cb, 0, 0.4, 0); bx(g, 50, 3, 64, 0xdad2bc, 0, 16.4, 0);
    for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) cyl(g, 1.1, 1.1, 16, 0xf1ead6, sx * 24, 0.4, -27 + i * 9, 10);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bx(g, 12, 26, 12, 0xe3dcc8, sx * 62, 0.4, sz * 82);
      const cap = new T.Mesh(new T.ConeGeometry(9, 8, 4), mat(0xb4a98f)); cap.position.set(sx * 62, 30.4, sz * 82); cap.rotation.y = Math.PI / 4; g.add(cap);
      colBox(X + sx * 62 - 6, X + sx * 62 + 6, Z + sz * 82 - 6, Z + sz * 82 + 6);
    }
    scene.add(g); colBox(X - 24, X + 24, Z - 30, Z + 30); suppress(X, Z, 120); landmark('Anıtkabir', X, Z, 55, 90, '#ff8a80'); }
  // Atakule
  { const X = P.atakule.x, Z = P.atakule.z, g = new T.Group(); g.position.set(X, 0, Z);
    cyl(g, 4, 5.4, 92, 0xd9d4ca, 0, 0, 0, 16); cyl(g, 16, 14, 9, 0xbfd6e0, 0, 90, 0, 20); cyl(g, 9, 9, 8, 0xdad6cc, 0, 99, 0, 16);
    const sp = new T.Mesh(new T.ConeGeometry(1.4, 22, 8), mat(0xaaaaaa)); sp.position.y = 118; g.add(sp);
    scene.add(g); colCirc(X, Z, 6, 125); suppress(X, Z, 14); landmark('Atakule', X, Z, 140, 70, '#ffd54a'); }
  // Ankara Kalesi
  { const X = P.kale.x, Z = P.kale.z, g = new T.Group(); g.position.set(X, 0, Z); g.scale.set(0.8, 0.8, 0.8);
    const hill = new T.Mesh(new T.CylinderGeometry(78, 90, 5, 28), mat(0x9b8f6f)); hill.position.y = 2.5; g.add(hill);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; const w = bx(g, 36, 15, 4, 0xb9a98a, Math.cos(a) * 74, 5, Math.sin(a) * 74); w.rotation.y = -a + Math.PI / 2; }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2; cyl(g, 7, 8, 24, 0xa89a7c, Math.cos(a) * 76, 5, Math.sin(a) * 76, 12);
      const cap = new T.Mesh(new T.ConeGeometry(8, 7, 12), mat(0x7a5b43)); cap.position.set(Math.cos(a) * 76, 32.5, Math.sin(a) * 76); g.add(cap); }
    bx(g, 34, 26, 34, 0xb09f80, 0, 5, 0);
    scene.add(g); colCirc(X, Z, 55, 25); suppress(X, Z, 72); landmark('Ankara Kalesi', X, Z, 60, 90, '#ffd54a'); }
  // Güvenlik Anıtı
  { const X = P.guvenpark.x, Z = P.guvenpark.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 7, 4, 7, 0xd8d0bd, 0, 0, 0); cyl(g, 1.2, 1.5, 15, 0xcfc6b0, 0, 4, 0, 10);
    const f = new T.Mesh(new T.SphereGeometry(1.4, 8, 6), mat(0x8a6d3b)); f.position.y = 20.5; g.add(f); scene.add(g); landmark('Güvenpark', X, Z, 34, 60, '#8ee08e'); }
  // Gençlik Parkı dönme dolabı
  { const X = P.genclik.x + 40, Z = P.genclik.z + 40, g = new T.Group(); g.position.set(X, 0, Z);
    ferris = new T.Group(); ferris.position.y = 19; g.add(ferris);
    ferris.add(new T.Mesh(new T.TorusGeometry(16, 0.5, 6, 32), mat(0xe05b5b)));
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const sp = new T.Mesh(new T.BoxGeometry(32, 0.25, 0.25), mat(0xcccccc)); sp.rotation.z = a; ferris.add(sp);
      const cab = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), mat(i % 2 ? 0xffd54a : 0x4aa3ff)); cab.position.set(Math.cos(a) * 16, Math.sin(a) * 16, 0); ferris.add(cab); }
    bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, -1.5); bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, 1.5); scene.add(g); colBox(X - 3, X + 3, Z - 3, Z + 3); }
  landmark('Gençlik Parkı', P.genclik.x, P.genclik.z, 42, 70, '#8ee08e');
  for (const k of ['ulus', 'kugulu', 'tunali', 'hacettepe', 'tbmm', 'gar']) landmark(P[k].n, P[k].x, P[k].z, 40, 70, '#ffd54a');
  for (const d of DISTR) label(d.n, d.x, 110, d.z, 300, '#ffffff');
  // Etimesgut (Güvercinlik) havalimanı
  { const cx = -10200, rz = -1560, az = -1625;
    const tex = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#2f3237'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e8e0';
      for (let x = 90; x < w - 90; x += 56) g.fillRect(x, h / 2 - 2, 30, 4);
      for (let i = 0; i < 8; i++) { g.fillRect(14, 8 + i * 6, 56, 3); g.fillRect(w - 70, 8 + i * 6, 56, 3); }
    });
    const rw = new T.Mesh(new T.PlaneGeometry(2200, 60), new T.MeshBasicMaterial({ map: tex, depthWrite: false }));
    rw.rotation.x = -Math.PI / 2; rw.position.set(cx, 0.12, rz); rw.renderOrder = 30; scene.add(rw);
    const ap = new T.Mesh(new T.PlaneGeometry(420, 80), new T.MeshBasicMaterial({ color: 0x55585e, depthWrite: false }));
    ap.rotation.x = -Math.PI / 2; ap.position.set(cx, 0.12, az); ap.renderOrder = 30; scene.add(ap);
    const g = new T.Group(); g.position.set(cx, 0, az - 70);
    bx(g, 150, 14, 50, 0xdfe6ec, 0, 0, 0); bx(g, 154, 2, 54, 0x6e7a86, 0, 14, 0); bx(g, 148, 6, 1, 0x4a6580, 0, 5, 25.2);
    cyl(g, 3, 4, 46, 0xd9dde2, 100, 0, -20, 12); cyl(g, 8, 6, 8, 0x4a6580, 100, 46, -20, 12);
    scene.add(g); colBox(cx - 75, cx + 75, az - 95, az - 45); colCirc(cx + 100, az - 90, 6);
    suppressRect(cx - 1150, cx + 1150, az - 105, rz + 60);
    landmark('Etimesgut Havalimanı', cx, az - 70, 90, 130, '#82b1ff');
    for (const x of [cx - 160, cx + 160]) setupFly(spawnVehicle('plane', x, az, Math.PI / 2));
    const tx2 = canvasTex(128, 128, (g2) => { g2.fillStyle = '#3d4147'; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = '#f4f4f0'; g2.lineWidth = 8; g2.strokeRect(10, 10, 108, 108); g2.lineWidth = 12; g2.beginPath(); g2.moveTo(40, 34); g2.lineTo(40, 94); g2.moveTo(88, 34); g2.lineTo(88, 94); g2.moveTo(40, 64); g2.lineTo(88, 64); g2.stroke(); });
    const hx = P.helipad.x, hz = P.helipad.z;
    const pad = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshBasicMaterial({ map: tx2, depthWrite: false }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(hx, 0.16, hz); pad.renderOrder = 31; scene.add(pad);
    setupFly(spawnVehicle('heli', hx, hz, 0)); label('Helikopter Pisti', hx, 40, hz, 70, '#82b1ff'); LANDMARK_DOTS.push({ name: 'Helikopter pisti', x: hx, z: hz, color: '#82b1ff' }); }
}
function spawnRealSpecials() { buildRealLandmarks(); }

/* ---- ağaç & lamba örnekleri ---- */
let TREE_G = null;
function addTileDeco(t) {
  if (!TREE_G) {
    TREE_G = { crown: new T.IcosahedronGeometry(3.2, 0), trunk: new T.CylinderGeometry(0.35, 0.45, 4, 6), cm: new T.MeshLambertMaterial({ color: 0xffffff }), tm: mat(0x6b4f32),
      pole: new T.CylinderGeometry(0.12, 0.16, 7, 6), head: new T.BoxGeometry(1.4, 0.25, 0.5), pm: mat(0x55595e), hm: LAMPM };
  }
  const spots = t.trees.slice(), lamps = [];
  for (const w of t.ways) {
    if (!w.drive || w.len < 30) continue;
    if (w.c >= 4 && w.c <= 7 && w.w >= 6) for (let s = rr(8, 30); s < w.len - 8; s += rr(22, 36)) for (const side of [-1, 1]) if (rand() < 0.5) { const o = {}; wayPoint(w, s, 1, side * (w.w / 2 + 3), o); spots.push([o.x, o.z]); }
    if (w.c >= 2 && w.c <= 5) for (let s = 10, k = 0; s < w.len - 8; s += 42, k++) { const side = k % 2 ? 1 : -1, o = {}; wayPoint(w, s, 1, side * (w.w / 2 + 2.6), o); lamps.push([o.x, o.z, o.h + (side > 0 ? Math.PI / 2 : -Math.PI / 2)]); }
  }
  const keep = [];
  for (const p of spots) { if (keep.length >= 700) break; const q = { x: p[0], z: p[1] }; if (!pushOut(q, 1.2)) keep.push(p); }
  const m = new T.Matrix4(), col = new T.Color();
  if (keep.length) {
    const crown = new T.InstancedMesh(TREE_G.crown, TREE_G.cm, keep.length), trunk = new T.InstancedMesh(TREE_G.trunk, TREE_G.tm, keep.length);
    keep.forEach((p, i) => { const s = rr(0.8, 1.35); m.makeScale(s, s, s).setPosition(p[0], 5.2 * s, p[1]); crown.setMatrixAt(i, m); col.setHSL(rr(0.22, 0.3), rr(0.35, 0.5), rr(0.28, 0.4)); crown.setColorAt(i, col); m.makeScale(s, s, s).setPosition(p[0], 2 * s, p[1]); trunk.setMatrixAt(i, m); });
    crown.castShadow = true; crown.frustumCulled = false; trunk.frustumCulled = false; t.group.add(crown, trunk);
  }
  if (lamps.length) {
    const pole = new T.InstancedMesh(TREE_G.pole, TREE_G.pm, lamps.length), head = new T.InstancedMesh(TREE_G.head, TREE_G.hm, lamps.length), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(1, 1, 1), ps = new T.Vector3();
    lamps.forEach((l, i) => { ps.set(l[0], 3.5, l[1]); m.compose(ps, q.identity(), sc); pole.setMatrixAt(i, m); e.set(0, l[2], 0); q.setFromEuler(e); ps.set(l[0], 7, l[1]); m.compose(ps, q, sc); head.setMatrixAt(i, m); });
    pole.frustumCulled = false; head.frustumCulled = false; t.group.add(pole, head);
    const pools = new T.InstancedMesh(POOL_G, POOLM, lamps.length); lamps.forEach((l, i) => { ps.set(l[0], 0.3, l[1]); m.compose(ps, q.identity(), sc); pools.setMatrixAt(i, m); }); pools.frustumCulled = false; pools.renderOrder = 35; t.group.add(pools);
  }
}

function airHit(x, z, r, alt) {
  for (const c of queryColl(x, z, r + 2)) {
    if ((c.h || 60) < alt - 0.5) continue;
    if (c.t === 0) { const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
    else if (Math.hypot(x - c.x, z - c.z) < r + c.r) return true;
  }
  return false;
}
function crashAircraft(v, why) {
  toast('💥 ' + why, 4000); Radio.sfx('thud'); addHeat(20); hurtPlayer(100);
  v.x = v.home.x; v.z = v.home.z; v.h = v.home.h; v.alt = 0; v.vy = 0; v.speed = 0; v.pitch = 0; v.roll = 0; v.up = false; v.thr = 0;
}
function setupFly(v) {
  v.fly = true; v.alt = 0; v.vy = 0; v.pitch = 0; v.roll = 0; v.thr = 0; v.up = false; v.home = { x: v.x, z: v.z, h: v.h };
  v.model.rotation.order = 'YXZ'; if (v.model.userData.rotor) v.rotor = v.model.userData.rotor;
}
function updateAircraft(v, dt) {
  const d = v.d, up = keys.ArrowUp ? 1 : 0, dn = keys.ArrowDown ? 1 : 0;
  const st = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
  if (v.type === 'plane') {
    if (keys.KeyW) v.thr = Math.min(1, v.thr + 0.6 * dt);
    if (keys.KeyS) v.thr = Math.max(0, v.thr - 0.6 * dt);
    const pin = dn - up;
    if (!v.up) {
      v.speed += clamp(v.thr * 90 - v.speed, -22 * dt, 16 * dt);
      if (keys.Space) v.speed -= Math.min(v.speed, 34 * dt);
      v.h += st * 0.3 * dt * clamp(v.speed / 15, 0, 1);
      v.pitch += (0 - v.pitch) * Math.min(1, 4 * dt); v.roll += (0 - v.roll) * Math.min(1, 4 * dt);
      if (pin > 0 && v.speed > 42) { v.up = true; v.alt = 0.4; v.vy = 3; v.pitch = 0.25; toast('✈ Kalkış!', 1500); }
    } else {
      v.speed += clamp(30 + v.thr * 72 - v.speed, -14 * dt, 10 * dt);
      v.pitch = clamp(v.pitch + pin * 0.8 * dt, -0.7, 0.6);
      if (!pin) v.pitch += (0 - v.pitch) * 0.35 * dt;
      const lift = clamp(v.speed / 36, 0, 1);
      v.vy = Math.sin(v.pitch) * v.speed * lift - (1 - lift) * 16;
      v.alt = Math.min(650, v.alt + v.vy * dt);
      v.h += st * 0.65 * dt; v.roll += ((-st * 0.55) - v.roll) * Math.min(1, 3 * dt);
    }
    const cp = Math.cos(v.pitch);
    v.x += Math.sin(v.h) * v.speed * cp * dt; v.z += Math.cos(v.h) * v.speed * cp * dt;
    if (v.up && v.alt <= 0) {
      v.alt = 0; v.up = false;
      if (v.vy < -7 || Math.abs(v.roll) > 0.35 || v.pitch > 0.3 || v.speed > 82) return crashAircraft(v, 'Sert iniş! Uçak parçalandı.');
      v.vy = 0; v.pitch = 0; toast('✈ Başarılı iniş', 1800);
    }
  } else {
    const asc = keys.Space ? 1 : 0, desc = (keys.KeyC || keys.ShiftLeft || keys.ShiftRight) ? 1 : 0;
    let vyT = (asc - desc) * 9; if (v.alt < 6) vyT = Math.max(vyT, -3.5);
    v.vy += (vyT - v.vy) * Math.min(1, 3 * dt);
    v.alt = Math.max(0, v.alt + v.vy * dt); if (v.alt === 0 && v.vy < 0) v.vy = 0;
    const fwd = ((keys.KeyW || keys.ArrowUp) ? 1 : 0) - ((keys.KeyS || keys.ArrowDown) ? 1 : 0);
    let spT = fwd > 0 ? 40 : fwd < 0 ? -12 : 0; if (v.alt < 0.3) spT *= 0.3;
    v.speed += clamp(spT - v.speed, -16 * dt, 12 * dt);
    v.h += st * 1.3 * dt * (v.alt > 0.3 ? 1 : 0.3);
    v.pitch = v.speed * 0.011; v.roll += ((-st * 0.25) - v.roll) * Math.min(1, 3 * dt);
    v.x += Math.sin(v.h) * v.speed * dt; v.z += Math.cos(v.h) * v.speed * dt;
    v.up = v.alt > 0.3;
  }
  v.x = clamp(v.x, RX0 + 20, RX1 - 20); v.z = clamp(v.z, RZ0 + 20, RZ1 - 20);
  if (v.alt > 0.8) { if (airHit(v.x, v.z, d.cr, v.alt)) crashAircraft(v, 'Bir yapıya çarptın!'); }
  else if (vehPush(v)) v.speed *= 0.6;
}
function updateWorldVehicles(dt) {
  relocBudget = 4; pedBudget = 8;
  for (const v of vehicles) {
    if (v.ai && (!v.ai.w || (v.x - player.x) ** 2 + (v.z - player.z) ** 2 > 800 * 800)) relocateAI(v);
    if (v.rail) { if (v !== player.veh) updateTrainAuto(v, dt); }
    else if (v.ai) updateAI(v, dt);
    else if (v !== player.veh && Math.abs(v.speed) > 0.1) { v.speed *= Math.max(0, 1 - 2 * dt); v.x += Math.sin(v.h) * v.speed * dt; v.z += Math.cos(v.h) * v.speed * dt; }
    const dx = v.x - player.x, dz = v.z - player.z, near = dx * dx + dz * dz < 650 * 650;
    v.model.visible = near;
    if (near || v.up) {
      v.model.visible = true; v.model.position.set(v.x, v.alt || 0, v.z); v.model.rotation.y = v.h;
      if (v.fly) { v.model.rotation.x = v.type === 'plane' ? -(v.pitch || 0) : (v.pitch || 0); v.model.rotation.z = v.roll || 0; if (v.rotor && v === player.veh) v.rotor.rotation.y += dt * 28; }
      else if (v === player.veh) v.model.rotation.z = -v.steer * v.speed * 0.0025;
    }
  }
}
function updateCamera(dt) {
  let tx, tz, ty, td;
  if (player.veh) {
    const v = player.veh; tx = v.x; tz = v.z; ty = (v.rail ? (v.metro ? 2.2 : 4) : 1.6) + (v.alt || 0); td = v.metro ? 17 : v.d.cam;
    if (!dragging) cam.yaw += angDiff(cam.yaw, v.h + (v.speed < -1 ? Math.PI : 0)) * (1 - Math.exp(-2.8 * dt));
  } else { tx = player.x; tz = player.z; ty = 1.5 + player.y; td = 7; }
  cam.dist += (td - cam.dist) * Math.min(1, 4 * dt);
  const hz = Math.cos(cam.pitch) * cam.dist, vt = Math.sin(cam.pitch) * cam.dist;
  camera.position.set(tx - Math.sin(cam.yaw) * hz, ty + vt, tz - Math.cos(cam.yaw) * hz);
  if (player.ug) camera.position.y = clamp(camera.position.y, -8.6, -4.4);
  camera.lookAt(tx, ty + 0.4, tz);
  const fov = 62 + (player.veh ? Math.min(14, Math.abs(player.veh.speed) * 0.35) : 0);
  if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, 4 * dt); camera.updateProjectionMatrix(); }
}

/* ================= HUD ================= */
const DISTR = [['Kızılay', 39.9208, 32.8541], ['Sıhhiye', 39.9265, 32.8545], ['Ulus', 39.9425, 32.8545], ['Altındağ', 39.9480, 32.8660], ['Cebeci', 39.9340, 32.8790],
  ['Mamak', 39.9269, 32.9140], ['Kayaş', 39.9345, 32.9470], ['Keçiören', 39.9990, 32.8640], ['Etlik', 39.9650, 32.8300], ['Yenimahalle', 39.9680, 32.8130], ['Demetevler', 39.9600, 32.8050],
  ['Batıkent', 39.9700, 32.7300], ['OSTİM', 39.9697, 32.7750], ['İvedik', 39.9980, 32.7600], ['Etimesgut', 39.9500, 32.6700], ['Pursaklar', 40.0350, 32.9000],
  ['Maltepe', 39.9290, 32.8330], ['Anıttepe', 39.9253, 32.8369], ['Bahçelievler', 39.9175, 32.8267], ['Kavaklıdere', 39.9068, 32.8605], ['Çankaya', 39.9000, 32.8580], ['Dikmen', 39.8900, 32.8350],
  ['Çayyolu', 39.8800, 32.6900], ['ODTÜ', 39.8920, 32.7780], ['Bilkent', 39.8680, 32.7490], ['Tandoğan', 39.9330, 32.8200], ['Beştepe', 39.9330, 32.7980], ['Kocatepe', 39.9170, 32.8620]].map(a => Object.assign(LL(a[1], a[2]), { n: a[0] }));

function districtAt(x, z) {
  const r = roadAt(x, z, 0); if (r && r.kind === 'ring') return 'Çevre Yolu';
  let b = DISTR[0], bd = 1e18; for (const d of DISTR) { const q = (d.x - x) ** 2 + (d.z - z) ** 2; if (q < bd) { bd = q; b = d; } }
  return b.n;
}
const mini = $('mini'), mctx = mini.getContext('2d');
function drawMini() {
  if (!mctx) return; const W = mini.width, H = mini.height, s = 0.26;
  mctx.clearRect(0, 0, W, H); mctx.save();
  mctx.beginPath(); mctx.arc(W / 2, H / 2, W / 2 - 2, 0, TAU); mctx.clip();
  mctx.fillStyle = '#2f3a33'; mctx.fillRect(0, 0, W, H);
  mctx.translate(W / 2, H / 2); mctx.rotate(cam.yaw + Math.PI); mctx.scale(s, s); mctx.translate(-player.x, -player.z);
  mctx.lineCap = 'round'; mctx.lineJoin = 'round';
  for (const t of tiles.values()) {
    if (t.state !== 'built' || Math.abs((t.i + 0.5) * TILE - player.x) > 900 || Math.abs((t.j + 0.5) * TILE - player.z) > 900) continue;
    for (const w of t.ways) {
      if (w.c > 8) continue; const P = w.pts;
      if (Math.abs(P[0] - player.x) > 520 && Math.abs(P[P.length - 2] - player.x) > 520 && Math.abs(P[(P.length >> 1) & ~1] - player.x) > 520) continue;
      mctx.strokeStyle = w.c <= 2 ? '#ffb74d' : w.c <= 5 ? '#f0f0f0' : '#a9adb3'; mctx.lineWidth = Math.max(3, w.w * (w.c <= 5 ? 1.15 : 1));
      mctx.beginPath(); mctx.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) mctx.lineTo(P[i], P[i + 1]); mctx.stroke();
    }
  }
  for (const l of LANDMARK_DOTS) { mctx.fillStyle = l.color; mctx.beginPath(); mctx.arc(l.x, l.z, 16, 0, TAU); mctx.fill(); }
  if (beacon.visible) { mctx.fillStyle = '#ffd54a'; mctx.strokeStyle = '#000'; mctx.lineWidth = 6; mctx.beginPath(); mctx.arc(beacon.position.x, beacon.position.z, 30, 0, TAU); mctx.fill(); mctx.stroke(); }
  mctx.restore();
  mctx.save(); mctx.translate(W / 2, H / 2);
  const h = player.veh ? player.veh.h : player.h; mctx.rotate(cam.yaw - h + Math.PI);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2; mctx.beginPath(); mctx.moveTo(0, -9); mctx.lineTo(6, 7); mctx.lineTo(-6, 7); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  // hedef yönü oku (harita dışındaysa)
  if (beacon.visible) {
    const dx = beacon.position.x - player.x, dz = beacon.position.z - player.z, dist = Math.hypot(dx, dz);
    if (dist * s > W / 2 - 8) {
      const a = Math.atan2(dx, dz); mctx.save(); mctx.translate(W / 2, H / 2); mctx.rotate(cam.yaw + Math.PI); mctx.rotate(-a + Math.PI);
      mctx.fillStyle = '#ffd54a'; mctx.beginPath(); mctx.moveTo(0, -(W / 2 - 4)); mctx.lineTo(7, -(W / 2 - 16)); mctx.lineTo(-7, -(W / 2 - 16)); mctx.closePath(); mctx.fill(); mctx.restore();
    }
  }
}
let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) { drawMini(); return; } hudT = 0.1;
  const x = player.veh ? player.veh.x : player.x, z = player.veh ? player.veh.z : player.z;
  const r = roadAt(x, z, 2);
  $('loc').textContent = districtAt(x, z) + (r && r.n ? ' • ' + r.n : '');
  $('money').textContent = G.money.toLocaleString('tr-TR') + ' ₺';
  $('hp').style.width = Math.max(0, player.hp) + '%'; { const st = stars(); $('stars').textContent = st ? '★'.repeat(st) + '☆'.repeat(5 - st) : ''; }
  $('speed').textContent = player.veh ? Math.round(Math.abs(player.veh.speed) * 3.6) + ' km/h' + (player.veh.fly ? '  ↑' + Math.round(player.veh.alt) + ' m' : '') : '';
  $('radio').style.display = player.veh ? '' : 'none';
  const m = curMission();
  $('mtitle').textContent = m.title + '  (' + (G.si + 1) + '/' + m.steps.length + ')';
  if (beacon.visible) {
    const s = curStep(), d = Math.round(Math.hypot(x - s.x, z - s.z));
    let t = s.text; if (!needOk(s.need)) t = '➡ ' + (s.need === 'taxi' ? 'Taksiye' : s.need === 'bus' ? 'Otobüse' : s.need === 'dolmus' ? 'Dolmuşa' : s.need === 'train' ? 'Trene' : s.need === 'plane' ? 'Uçağa' : s.need === 'heli' ? 'Helikoptere' : 'Bir araca') + ' bin (E)  — ' + s.text;
    $('mstep').textContent = t;
    $('mdist').textContent = s.name + ' • ' + d + ' m' + (s.limit ? '  ⏱ ' + Math.max(0, Math.ceil(s.limit - G.stepT)) + ' sn' : '');
    $('mbar').style.width = s.wait ? Math.min(100, G.wait / s.wait * 100) + '%' : '0%';
  } else { $('mstep').textContent = 'Görev tamamlandı! Yenisi geliyor…'; $('mdist').textContent = ''; $('mbar').style.width = '0%'; }
  const nv = !player.veh && nearestVehicle(player.x, player.z, 5);
  $('prompt').textContent = player.veh ? 'E  Araçtan in' : (nv ? 'E  ' + nv.d.name + ' bin' : metroPrompt());
  drawMini();
}

/* ================= BÜYÜK HARİTA ================= */
const bigEl = $('bigmap'), bm = $('bm'), bctx = bm.getContext('2d');
let bigOpen = false, bigT = 0, bmBase = null, bmSc = 1, bmOx = 0, bmOy = 0;
const bmx = (x) => bmOx + (x - RX0) * bmSc, bmz = (z) => bmOy + (z - RZ0) * bmSc;
const hex6 = (c) => '#' + c.toString(16).padStart(6, '0');
function bmLayout() {
  const W = Math.min(window.innerWidth - 24, 1500), H = window.innerHeight - 60;
  bm.width = W; bm.height = H; bmSc = Math.min(W / (RX1 - RX0), H / (RZ1 - RZ0));
  bmOx = (W - (RX1 - RX0) * bmSc) / 2; bmOy = (H - (RZ1 - RZ0) * bmSc) / 2; bmBase = null;
}
function bmBuild() {
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d');
  g.fillStyle = '#c9c2a0'; g.fillRect(0, 0, c.width, c.height);
  const O = OVERVIEW; if (O) {
    const col = { 1: '#4f93b8', 2: '#8cb272', 3: '#9fbd86', 9: '#b0b0b0' };
    for (const a of O.a) { g.fillStyle = col[a[0]] || '#999'; g.beginPath(); for (let i = 1; i < a.length; i += 2) { const x = bmx(a[i]), y = bmz(a[i + 1]); i === 1 ? g.moveTo(x, y) : g.lineTo(x, y); } g.fill(); }
    g.lineJoin = 'round';
    for (const cl of [5, 4, 3, 2, 1]) {
      g.strokeStyle = cl <= 2 ? '#ffb74d' : cl === 3 ? '#ffffff' : '#e9e6dc'; g.lineWidth = cl <= 2 ? 2 : cl === 3 ? 1.4 : 0.9;
      g.beginPath(); for (const r of O.r) { if (r[0] !== cl) continue; for (let i = 1; i < r.length; i += 2) { const x = bmx(r[i]), y = bmz(r[i + 1]); i === 1 ? g.moveTo(x, y) : g.lineTo(x, y); } } g.stroke();
    }
    g.strokeStyle = '#555'; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath();
    for (const l of O.l) { if (l[0] !== 0) continue; for (let i = 1; i < l.length; i += 2) { const x = bmx(l[i]), y = bmz(l[i + 1]); i === 1 ? g.moveTo(x, y) : g.lineTo(x, y); } } g.stroke(); g.setLineDash([]);
  }
  return c;
}
function drawBig() {
  if (!bmBase) bmBase = bmBuild();
  bctx.fillStyle = '#0b1016'; bctx.fillRect(0, 0, bm.width, bm.height); bctx.drawImage(bmBase, 0, 0);
  bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.lineJoin = 'round';
  for (const l of LANDMARK_DOTS) { bctx.fillStyle = l.color; bctx.beginPath(); bctx.arc(bmx(l.x), bmz(l.z), 2.6, 0, TAU); bctx.fill(); }
  bctx.font = '10px system-ui,sans-serif'; bctx.lineWidth = 3; bctx.strokeStyle = 'rgba(0,0,0,.7)'; bctx.fillStyle = '#fff6d6';
  for (const l of LANDMARK_DOTS) { bctx.strokeText(l.name, bmx(l.x), bmz(l.z) - 8); bctx.fillText(l.name, bmx(l.x), bmz(l.z) - 8); }
  bctx.font = 'bold 12px system-ui,sans-serif'; bctx.lineWidth = 4;
  for (const m of DISTR) { bctx.strokeText(m.n.toUpperCase(), bmx(m.x), bmz(m.z)); bctx.fillStyle = '#ffffff'; bctx.fillText(m.n.toUpperCase(), bmx(m.x), bmz(m.z)); }
  if (beacon.visible) { bctx.fillStyle = '#ffd54a'; bctx.strokeStyle = '#000'; bctx.lineWidth = 2; bctx.beginPath(); bctx.arc(bmx(beacon.position.x), bmz(beacon.position.z), 6, 0, TAU); bctx.fill(); bctx.stroke(); }
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z, h = player.veh ? player.veh.h : player.h;
  bctx.save(); bctx.translate(bmx(px), bmz(pz)); bctx.rotate(Math.PI - h);
  bctx.fillStyle = '#fff'; bctx.strokeStyle = '#000'; bctx.lineWidth = 2; bctx.beginPath(); bctx.moveTo(0, -10); bctx.lineTo(7, 8); bctx.lineTo(-7, 8); bctx.closePath(); bctx.fill(); bctx.stroke(); bctx.restore();
}
function toggleBig() {
  bigOpen = !bigOpen; bigEl.classList.toggle('hidden', !bigOpen);
  if (bigOpen) { bmLayout(); bigT = 0; drawBig(); }
}
bm.addEventListener('click', (e) => {
  const r = bm.getBoundingClientRect(), mx = (e.clientX - r.left) * bm.width / r.width, my = (e.clientY - r.top) * bm.height / r.height;
  const wx = RX0 + (mx - bmOx) / bmSc, wz = RZ0 + (my - bmOy) / bmSc;
  if (wx < RX0 || wx > RX1 || wz < RZ0 || wz > RZ1) return;
  const q = { x: wx, z: wz }; { const r = nearestSeg(wx, wz, 400, 8); if (r) { q.x = r.px; q.z = r.pz; } }
  if (player.veh) { player.veh.x = q.x; player.veh.z = q.z; player.veh.speed = 0; } else { player.x = q.x; player.z = q.z; }
  toast('📍 ' + districtAt(q.x, q.z) + ' bölgesine ışınlandın', 2500); toggleBig();
});

/* ================= MENÜ & BAŞLAT ================= */
function buildMenu() {
  const wrap = $('cards');
  CHARS.forEach((c, i) => {
    const el = document.createElement('button'); el.className = 'card';
    el.innerHTML = '<div class="ic" style="background:#' + c.col.toString(16).padStart(6, '0') + '">' + c.icon + '</div><div class="nm">' + c.name + '</div><div class="ag">' + (c.age ? c.age + ' yaş' : 'Maskot') + '</div><div class="rl">' + c.role + '</div><div class="ms">▶ ' + c.missions[0].title + '</div>';
    el.addEventListener('click', () => start(i)); wrap.appendChild(el);
  });
}
function sideOf(r, x, z) { const dx = r.seg.bx - r.seg.ax, dz = r.seg.bz - r.seg.az, l = Math.hypot(dx, dz) || 1; return ((x - r.px) * (-dz) + (z - r.pz) * dx) / l >= 0 ? 1 : -1; }
async function start(i) {
  const ch = CHARS[i]; player.ch = ch;
  $('loading').classList.remove('hidden'); $('loading').textContent = 'Ankara yükleniyor…'; await primeTiles(ch.spawn.x, ch.spawn.z, 1); $('loading').classList.add('hidden');
  Radio.init(); Radio.stop(); Radio.st = 0;
  if (player.model) scene.remove(player.model);
  const skin = [0xf1c9a5, 0xe0ac82, 0xc68642][i % 3];
  player.model = makePerson(ch.col, 0x2c3e50, skin, ch.age >= 55 ? 0xb8bcc2 : 0x2a1d12, !!ch.robot);
  if (ch.age >= 55 && !ch.robot) player.model.scale.set(1, 0.97, 1);
  scene.add(player.model);
  player.veh = null;
  for (let k = vehicles.length - 1; k >= 0; k--) if (vehicles[k].owner) { scene.remove(vehicles[k].model); vehicles.splice(k, 1); }
  player.onFoot = true; player.vx = player.vz = 0;
  { const r = nearestSeg(ch.spawn.x, ch.spawn.z, 200, 8); if (r) { const o = {}; wayPoint(r.w, r.w.cum[r.seg.i] + Math.hypot(r.px - r.seg.ax, r.pz - r.seg.az), 1, sideOf(r, ch.spawn.x, ch.spawn.z) * (r.w.w / 2 + 2.3), o); ch.spawn = { x: o.x, z: o.z }; } }
  player.x = ch.spawn.x; player.z = ch.spawn.z; player.h = 0; cam.yaw = Math.PI; cam.pitch = 0.42; cam.dist = 7;
  { const q = { x: player.x, z: player.z }; pushOut(q, 0.6); player.x = q.x; player.z = q.z; }
  if (ch.ride) {
    const r = nearestSeg(player.x, player.z, 30, 8);
    let vx = player.x + 6, vz = player.z, h = 0;
    if (r) { const o = {}; wayPoint(r.w, r.w.cum[r.seg.i] + Math.hypot(r.px - r.seg.ax, r.pz - r.seg.az), 1, sideOf(r, player.x, player.z) * (r.w.w / 2 - 1.6), o); vx = o.x; vz = o.z; h = o.h; }
    const v = spawnVehicle(ch.ride, vx, vz, h, { owner: ch.id, color: ch.ride === 'sedan' ? 0xf97316 : undefined });
  }
  G.money = 0; setEra(false); resetCombat(); $('toasts').innerHTML = '';
  G.state = 'play'; $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); $('help').classList.remove('hidden');
  setTimeout(() => $('help').classList.add('hidden'), 9000);
  startMission(0);
  toast('Merhaba ' + ch.name + '! ' + (ch.ride ? 'Aracına binmek için E’ye bas.' : 'Haritayı sol üstteki göreve göre izle.'), 5000);
}
function toMenu() {
  if (bigOpen) toggleBig();
  clearCops();
  G.state = 'menu'; $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); Radio.stop(); beacon.visible = false;
  if (player.veh) { player.veh.speed = 0; player.veh = null; }
  if (player.model) player.model.visible = false; setEra(false);
  for (const k in keys) keys[k] = false;
}

/* ================= ATMOSFER: gece-gündüz, yağmur, post-process ================= */
const radialTex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.max(0, Math.min(1, f(x / (w - 1), y / (h - 1)))), i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = v * 255; } g.putImageData(im, 0, 0); return new T.CanvasTexture(c); };
const POOL_G = new T.PlaneGeometry(15, 15).rotateX(-Math.PI / 2);
const POOLM = new T.MeshBasicMaterial({ map: radialTex(64, 64, (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2; return Math.pow(Math.max(0, 1 - d), 1.8) * 0.75; }), color: 0xffd08a, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, visible: false });
const BEAM_G = new T.PlaneGeometry(1, 11).rotateX(-Math.PI / 2);
const BEAMM = new T.MeshBasicMaterial({ map: radialTex(48, 96, (u, v) => { const half = 0.12 + v * 0.38, dx = Math.abs(u - 0.5); if (dx > half) return 0; return (1 - v) * (1 - Math.pow(dx / half, 2)) * 0.7; }), color: 0xfff1c8, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7, visible: false });
const GROUNDTEX = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#b9b08a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const a = Math.random(); g.fillStyle = a < 0.5 ? 'rgba(90,80,45,.10)' : 'rgba(255,245,200,.08)'; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 1 + Math.random() * 3); } }, true);
GROUNDTEX.repeat.set(2250, 2250);
const facadeEm = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd9a0'; g.fillRect(31, 21, 66, 60); g.fillStyle = '#000'; g.fillRect(63, 21, 2, 60); }, true);
let FACADE_UNI = { uNight: { value: 0 } };
function mkFacadeMat() {
  const m = new T.MeshLambertMaterial({ map: facade, vertexColors: true, emissive: 0xffffff, emissiveMap: facadeEm, emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = FACADE_UNI.uNight;
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWp; uniform float uNight;\nfloat h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      float gGlass = 0.0; float shopId = 0.0;
      if (vWp.y < 3.3) { float cx = floor((vWp.x + vWp.z) / 5.0); float hh = h3(vec3(cx, 7.0, floor(vWp.x * 0.1)));
        vec2 f = fract(vUv); gGlass = step(0.1, f.x) * step(f.x, 0.9) * step(0.08, f.y) * step(f.y, 0.7); shopId = hh;
        vec3 awn = hh < 0.33 ? vec3(0.62, 0.14, 0.12) : (hh < 0.66 ? vec3(0.12, 0.32, 0.5) : vec3(0.78, 0.6, 0.2));
        vec3 sh = mix(diffuseColor.rgb * 0.92, vec3(0.1, 0.14, 0.19), gGlass * 0.9);
        sh = mix(sh, awn, step(0.7, f.y) * step(f.y, 0.86) * 0.92); diffuseColor.rgb = sh; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 cell = vec3(floor((vWp.x + vWp.z) / 4.0), floor(vWp.y / 3.4), floor(vWp.x * 0.05 + vWp.z * 0.07));
        float lit = step(0.64, h3(cell)); vec3 wc = mix(vec3(1.0, 0.8, 0.5), vec3(0.8, 0.9, 1.0), step(0.78, h3(cell + 5.0)));
        totalEmissiveRadiance *= lit * wc;
        if (vWp.y < 3.3) totalEmissiveRadiance = emissive * gGlass * step(0.2, shopId) * vec3(1.0, 0.82, 0.55) * 0.85; }`);
  };
  return m;
}
const ATM = { tod: 10.2, rain: 0, rainT: 0, wet: 0, auto: 200, night: 0, L: new T.Vector3(0.3, 0.8, 0.2), sunV: new T.Vector3(), moonV: new T.Vector3() };
const fmtClock = () => { const h = Math.floor(ATM.tod), m = Math.floor((ATM.tod - h) * 60); return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; };
const CK = (a, b, t, o) => (o || new T.Color()).copy(a).lerp(b, t);
const C = (h) => new T.Color(h);
const PAL = { nTop: C(0x040814), nMid: C(0x0a1224), nHor: C(0x141a2c), dTop: C(0x3a72bd), dMid: C(0x9cc0e4), dHor: C(SKY), tw: C(0xf08a50), oTop: C(0x6a7480), oMid: C(0x88909a), oHor: C(0x9aa1a8), oN: C(0x0b0e14), sunD: C(0xfff0d2), sunT: C(0xff9450), moon: C(0xa7b6e6), hsD: C(0xdfeaff), hsN: C(0x36425e), hgD: C(0x8b8674), hgN: C(0x1a1a22) };
const _c1 = new T.Color(), _c2 = new T.Color(), _c3 = new T.Color(), _t1 = new T.Color(), _t2 = new T.Color(), _t3 = new T.Color();
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let clockEl = null, clockS = '';
function updateAtmos(dt) {
  ATM.tod = (ATM.tod + dt / 45) % 24;
  ATM.auto -= dt; if (ATM.auto <= 0) { ATM.auto = 120 + Math.random() * 200; ATM.rainT = (ATM.rainT === 0 && Math.random() < 0.3) ? 1 : 0; }
  ATM.rain += clamp(ATM.rainT - ATM.rain, -0.12 * dt, 0.12 * dt);
  ATM.wet += clamp(ATM.rain - ATM.wet, -0.015 * dt, 0.15 * dt);
  const r = ATM.rain, az = (ATM.tod - 6) / 12 * Math.PI, sy = Math.sin(az), sx = Math.cos(az) * 0.85, sz = 0.35 + 0.2 * Math.cos(az);
  ATM.sunV.set(sx, sy, sz).normalize(); ATM.moonV.set(-sx, -sy, -sz).normalize();
  const d = sstep(-0.1, 0.28, sy), tw = Math.exp(-Math.pow((sy - 0.02) / 0.2, 2)), night = 1 - d; ATM.night = night;
  // gökyüzü
  const top = CK(PAL.nTop, PAL.dTop, d, _c1), mid = CK(PAL.nMid, PAL.dMid, d, _c2), hor = CK(PAL.nHor, PAL.dHor, d, _c3);
  mid.lerp(PAL.tw, tw * 0.28 * (1 - r)); hor.lerp(PAL.tw, tw * 0.75 * (1 - r));
  const oc = r * 0.92, dk = 0.25 + 0.75 * d;
  top.lerp(_t1.copy(PAL.oTop).multiplyScalar(dk), oc); mid.lerp(_t2.copy(PAL.oMid).multiplyScalar(dk), oc); hor.lerp(_t3.copy(PAL.oHor).multiplyScalar(dk), oc);
  if (G.era) hor.lerp(PAL.dHor.clone().set(0xd8c8a4), 0.7);
  const U = skyMat.uniforms; U.top.value.copy(top); U.mid.value.copy(mid); U.hor.value.copy(hor);
  U.sunDir.value.copy(ATM.sunV); U.moonDir.value.copy(ATM.moonV); U.night.value = night; U.cover.value = r;
  U.sunCol.value.copy(PAL.sunD).lerp(PAL.sunT, clamp(tw * 1.1, 0, 1));
  // ışıklar
  const useSun = sy > -0.05; ATM.L.copy(useSun ? ATM.sunV : ATM.moonV); ATM.L.y = Math.max(ATM.L.y, 0.22); ATM.L.normalize();
  sun.color.copy(useSun ? U.sunCol.value : PAL.moon); sun.intensity = useSun ? 0.9 * d * (1 - 0.75 * r) + 0.05 : 0.3 * (1 - 0.5 * r);
  hemi.color.copy(PAL.hsN).lerp(PAL.hsD, d); hemi.groundColor.copy(PAL.hgN).lerp(PAL.hgD, d); hemi.intensity = 0.3 + 0.4 * d + 0.12 * r;
  // sis / arka plan
  if (!player.ug) {
    scene.fog.color.copy(hor); scene.background.copy(hor);
    scene.fog.near = 260 - 110 * night - 190 * r; scene.fog.far = 1150 - 380 * night - 560 * r;
  }
  for (const cm of cloudMats) { cm.color.copy(hor).lerp(_t1.set(0xffffff), 0.55 * d * (1 - r)).multiplyScalar(0.55 + 0.45 * d - 0.25 * r); cm.opacity = cm.userData.o * (0.6 + 0.4 * r) * (0.35 + 0.65 * d + 0.3 * r * night); }
  // gece detayları
  FACADE_UNI.uNight.value = night; if (FACADE_MAT) FACADE_MAT.emissiveIntensity = night * 0.95;
  const nOn = night > 0.12; POOLM.visible = nOn; BEAMM.visible = nOn; POOLM.opacity = clamp(night * 1.2, 0, 1); BEAMM.opacity = clamp(night * 1.3, 0, 1);
  LAMPM.color.set(0xfff2c0).multiplyScalar(0.55 + night * 2.6); LIGHTON.color.set(0xfff6c8).multiplyScalar(0.8 + night * 2.5);
  // ıslaklık
  const w = ATM.wet; for (const m of WET) { m.color.copy(m.userData.base).multiplyScalar(1 - 0.38 * w); m.specular.setScalar(0.42 * w); m.shininess = 25 + 50 * w; }
  if (FACADE_MAT) FACADE_MAT.color.setScalar(1 - 0.18 * w);
  // post-process parametreleri
  renderer.toneMappingExposure = 1.0;
  if (bloomPass) { bloomPass.strength = 0.1 + night * 0.28; bloomPass.threshold = 1.0; }
  if (finalPass) finalPass.uniforms.exposure.value = 1.15 - night * 0.4 - r * 0.05;
  // saat
  if (!clockEl) { clockEl = document.createElement('div'); clockEl.id = 'clock'; clockEl.className = 'panel'; clockEl.style.cssText = 'position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:5px 12px;font:600 14px system-ui;letter-spacing:.5px'; const h = $('hud'); if (h) h.appendChild(clockEl); }
  const cs = (r > 0.5 ? '🌧' : night > 0.5 ? '🌙' : tw > 0.5 ? '🌇' : '☀') + ' ' + fmtClock(); if (cs !== clockS) { clockS = cs; clockEl.textContent = cs; }
}
// yağmur
const RAIN_N = 3600;
const rainGeo = new T.BufferGeometry(); { const p = new Float32Array(RAIN_N * 2 * 3), e = new Float32Array(RAIN_N * 2); for (let i = 0; i < RAIN_N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); for (let k = 0; k < 2; k++) { p.set([x, y, z], (i * 2 + k) * 3); e[i * 2 + k] = k; } } rainGeo.setAttribute('position', new T.BufferAttribute(p, 3)); rainGeo.setAttribute('e', new T.BufferAttribute(e, 1)); }
const rainMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uT: { value: 0 }, uCam: { value: new T.Vector3() }, uA: { value: 0 }, uCol: { value: new T.Color(0xb8c6d8) } },
  vertexShader: `attribute float e; uniform float uT; uniform vec3 uCam; varying float vA;
  void main(){ vec3 S = vec3(70.0, 40.0, 70.0); vec3 p = position * S; p.y = mod(p.y - uT * 22.0, S.y); p.xz = mod(p.xz - uCam.xz + S.xz * 0.5, S.xz) - S.xz * 0.5 + uCam.xz; p.y += max(uCam.y - 14.0, 0.0);
    vec3 w = p + e * vec3(0.35, -1.5, 0.12); vA = (1.0 - e * 0.6); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
  fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, uA * vA * 0.55); }' });
const rainLines = new T.LineSegments(rainGeo, rainMat); rainLines.frustumCulled = false; rainLines.renderOrder = 50; rainLines.visible = false; scene.add(rainLines);
let rainSnd = null;
function updateRain(dt, fx, fz) {
  const r = ATM.rain; rainLines.visible = r > 0.02 && !player.ug;
  rainMat.uniforms.uT.value = G.time; rainMat.uniforms.uCam.value.copy(camera.position); rainMat.uniforms.uA.value = r;
  rainMat.uniforms.uCol.value.set(0xb8c6e0).multiplyScalar(0.55 + 0.45 * (1 - ATM.night));
  if (!rainSnd && Radio.ctx) { try { const ac = Radio.ctx, src = ac.createBufferSource(); src.buffer = Radio.nbuf; src.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.4; const gn = ac.createGain(); gn.gain.value = 0; src.connect(bp); bp.connect(gn); gn.connect(ac.destination); src.start(); rainSnd = gn; } catch (e) { rainSnd = false; } }
  if (rainSnd) rainSnd.gain.value = G.state === 'play' && !player.ug ? r * 0.05 : 0;
}
// post-process + kalite
const FINAL_SHADER = { uniforms: { tDiffuse: { value: null }, exposure: { value: 1.25 }, vig: { value: 0.55 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure; uniform float vig; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.1);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * vig; gl_FragColor = vec4(c, 1.0); }` };
function initComposer() {
  if (composer || GFX.hdr === null) return;
  try {
    if (!(renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float') && T.EffectComposer && T.UnrealBloomPass)) { GFX.hdr = null; return; }
    const w = window.innerWidth, h = window.innerHeight, pr = renderer.getPixelRatio();
    const rt = new T.WebGLMultisampleRenderTarget(w * pr, h * pr, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); rt.samples = 4;
    composer = new T.EffectComposer(renderer, rt); composer.addPass(new T.RenderPass(scene, camera));
    bloomPass = new T.UnrealBloomPass(new T.Vector2(w / 2, h / 2), 0.2, 0.5, 1.0); composer.addPass(bloomPass);
    finalPass = new T.ShaderPass(FINAL_SHADER); composer.addPass(finalPass); composer.setSize(w, h); GFX.hdr = true;
  } catch (e) { console.warn('composer', e); composer = null; GFX.hdr = null; }
}
function applyQuality(q) {
  GFX.q = q; try { localStorage.setItem('gt_q', q); } catch (e) { }
  renderer.setPixelRatio(q === 0 ? 1 : q === 1 ? 1.25 : Math.min(window.devicePixelRatio || 1, 1.5));
  sun.castShadow = q > 0; const ms = q === 2 ? 2048 : 1024; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (q === 2) initComposer();
  const use = q === 2 && composer; renderer.toneMapping = use ? T.NoToneMapping : T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0; scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
  resize();
}
function draw() { if (GFX.q === 2 && composer) composer.render(); else renderer.render(scene, camera); }
let _q0 = 2; try { const v = localStorage.getItem('gt_q'); if (v !== null) _q0 = +v; } catch (e) { }
applyQuality(_q0);

/* ================= ANA DÖNGÜ ================= */
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  step(dt);
}
function step(dt) {
  G.time += dt;
  if (ferris) { ferris.rotation.z += dt * 0.25; ferris.children.forEach(c => { if (c.geometry && c.geometry.type === 'BoxGeometry' && c.geometry.parameters.width === 2.2) c.rotation.z = -ferris.rotation.z; }); }
  if (train) { train.position.x = -760 + ((G.time * 14) % 260); }
  if (G.state === 'menu') {
    const a = G.time * 0.08;
    camera.position.set(Math.sin(a) * 330, 130, Math.cos(a) * 330); camera.lookAt(0, 10, 0);
    updateWorldVehicles(dt); updatePeds(dt);
    player.x = 0; player.z = 0;
  } else {
    if (!G.dead) { if (player.veh) updateDriving(dt); else updateOnFoot(dt); }
    updateWorldVehicles(dt); updatePeds(dt); updateMission(dt); updateCombat(dt); updateCamera(dt); updateHUD(dt);
    if (bigOpen) { bigT -= dt; if (bigT <= 0) { bigT = 0.2; drawBig(); } }
    Radio.resumeIfNeeded();
  }
  const fx = G.state === 'menu' ? 0 : player.x, fz = G.state === 'menu' ? 0 : player.z;
  updateTiles(dt, fx, fz);
  updateAtmos(dt); sun.target.position.set(fx, 0, fz); sun.position.set(fx + ATM.L.x * 520, ATM.L.y * 520, fz + ATM.L.z * 520); sun.target.updateMatrixWorld(); updateRain(dt, fx, fz);
  skyDome.position.copy(camera.position); clouds.position.set(camera.position.x, 0, camera.position.z);
  if (!window.__noRender) draw();
}

/* ================= KURULUM ================= */
(function () {
  const outer = new T.Mesh(new T.PlaneGeometry(90000, 90000), new T.MeshLambertMaterial({ color: 0xffffff, map: GROUNDTEX }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.04; outer.receiveShadow = true; scene.add(outer);
})();
buildTraffic();
spawnSpecials();
buildPeds();
buildMenu();
scene.traverse((o) => {
  if (false && o.isMesh && !o.isInstancedMesh && o.material && o.material.isMeshLambertMaterial && o.geometry && o.geometry.type !== 'PlaneGeometry' && o.geometry.type !== 'CircleGeometry' && !o.castShadow) { o.castShadow = true; o.receiveShadow = true; }
});
function checkOverlaps() {
  const out = [];
  for (const c of LM_COLL) {
    const b = c.t === 0 ? [c.x0, c.x1, c.z0, c.z1] : [c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r];
    for (const r of ROADS) { const q = r.rect; if (b[1] > q.x0 && b[0] < q.x1 && b[3] > q.z0 && b[2] < q.z1) out.push(r.name + ' @' + (b[0] | 0) + ',' + (b[2] | 0)); }
  }
  return out;
}
function tp(x, z) { if (player.veh) { player.veh.x = x; player.veh.z = z; } else { player.x = x; player.z = z; } }
window.__ankara = { pushOut, render: () => draw(), setTime: (h) => { ATM.tod = h; }, setRain: (v) => { ATM.rainT = v; ATM.auto = 1e9; }, setQ: (q) => applyQuality(q), ATM, gfx: () => ({ composer, bloomPass, finalPass }), skyMat, scene, tiles, nearestSeg, primeTiles, LL, cops, peds, startAttack, jump, addHeat, hurtPlayer, spawnCop, step, start, keys, player, G, vehicles, ROADS, ZONES, CHARS, checkOverlaps, tp, toggleBig, cam, renderer, THREEVER: T.REVISION };
(async function init() {
  try {
    const [ix, ov] = await Promise.all([fetch(TILE_URL + 'index.json').then(r => r.json()), fetch(TILE_URL + 'overview.json').then(r => r.json())]);
    TILEIDX = ix.tiles; OVERVIEW = ov; for (const n of ix.names) if (n[3] === 'b' || n[3] === 'a') { /* ad listesi ileride */ }
    try { setupRail(await fetch(TILE_URL + 'rail.json').then(r => r.json())); } catch (e) { console.warn('rail', e); }
    try { setupMetro(await fetch(TILE_URL + 'metro.json').then(r => r.json())); } catch (e) { console.warn('metro', e); }
    await primeTiles(0, 0, 1);
    $('loading').classList.add('hidden'); window.__ready = true;
  } catch (e) { $('loading').textContent = 'Harita verisi yüklenemedi (data/tiles klasörü ve bir web sunucusu gerekir): ' + e; }
})();
requestAnimationFrame(frame);

} // boot
})();
