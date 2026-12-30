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
const wmat = (key, c, o, tex) => matCacheW[key] || (matCacheW[key] = new T.MeshLambertMaterial(Object.assign({ color: c, map: tex || null, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -(1 + o * 0.5), polygonOffsetUnits: -(1 + o * 0.5) })));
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
function buildTile(t) {
  const D = t.data, grp = new T.Group(); t.group = grp; t.cols = []; t.segs = []; t.nodes = []; t.ways = []; t.cars = [];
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
      for (let q = 0, tries = 0; q < cnt && tries < cnt * 4; tries++) { const x = x0 + (x1 - x0) * rand(), z = z0 + (z1 - z0) * rand(); let ins = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > z) !== (pts[j].y > z) && x < (pts[j].x - pts[i].x) * (z - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x) ins = !ins; if (ins) { treeSpots.push([x, z, t]); q++; } }
    }
  }
  for (const k in byKind) {
    const m = new T.Mesh(geoFrom(byKind[k]), wmat('a' + k, new T.Color(AREA_COL[k]).multiplyScalar(0.8), AREA_ORD[k] || 1));
    m.position.y = 0.02 + (AREA_ORD[k] || 1) * 0.004; m.renderOrder = AREA_ORD[k] || 1; m.receiveShadow = true; m.frustumCulled = false; grp.add(m);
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
    if (!A.pos.length) continue; const m = new T.Mesh(geoFrom(A), mat2); m.renderOrder = ord; m.receiveShadow = true; m.frustumCulled = false; grp.add(m);
  }
  // raylar & dereler
  for (const l of D.l) {
    const k = l[0], P = l.slice(1); if (k >= 10 && k < 20) continue;
    if (k === 20) pushRibbon(WATER, P, 5, 0.03, 8); else if (k === 0) { pushRibbon(RAIL, P, 3.6, 0.09, 8); }
  }
  if (WATER.pos.length) { const m = new T.Mesh(geoFrom(WATER), wmat('wtr', 0x4f93b8, 8)); m.renderOrder = 8; m.frustumCulled = false; grp.add(m); }
  if (RAIL.pos.length) { const m = new T.Mesh(geoFrom(RAIL), wmat('rail', 0x6b665c, 17)); m.renderOrder = 17; m.frustumCulled = false; grp.add(m); }
  // binalar
  const B = newA(); let nb = 0;
  for (const b of D.b) {
    const h = Math.max(3, b[0]), cat = b[1]; let P = b.slice(2); const n0 = P.length / 2; if (n0 < 4) continue;
    let ring = P.slice(0, (n0 - 1) * 2); if (polyArea(ring) < 0) { const r2 = []; for (let i = ring.length / 2 - 1; i >= 0; i--) r2.push(ring[i * 2], ring[i * 2 + 1]); ring = r2; }
    const n = ring.length / 2; if (n < 3) continue;
    const pal = BPAL[cat] || BPAL[0], hv = hash2(ring[0], ring[1]); const col = new T.Color(pal[Math.floor(hv * pal.length) % pal.length]);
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
    if (!FACADE_MAT) FACADE_MAT = new T.MeshLambertMaterial({ map: facade, vertexColors: true });
    const m = new T.Mesh(geoFrom(B), FACADE_MAT); m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  scene.add(grp); t.state = 'built';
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
