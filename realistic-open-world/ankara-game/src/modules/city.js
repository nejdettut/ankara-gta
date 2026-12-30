/* ==========================================================================
   ANKARA GERÇEK HARİTA — Realistic 3D Open World
   Module: src/modules/city.js
   Target: Three.js r128 (classic script, exports on window.AnkaraModules.City)
   Provides:
     - buildTileRealistic(t, ctx)
     - addTileDecoRealistic(t, ctx)
     - unloadTileExtra(t)
     - updateTrafficLights(dt, time)
     - isRedLightAt(x, z, heading)
     - buildRealLandmarksRealistic(ctx)
     - updateLandmarks(dt, time)
     - getNearestGasStation(x, z, maxDist)
     - getNearestGarage(x, z, maxDist)
     - updateTileLOD(tiles, px, pz, quality)
     - setNight(night)
     - trafficLights, gasStations, garages, speedCameras, waterMeshes
   ========================================================================== */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const hash2 = (x, z) => {
    let h = Math.imul(Math.floor(x * 10) | 0, 374761393) + Math.imul(Math.floor(z * 10) | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const hashInt = (i, j) => {
    let h = Math.imul(i | 0, 73856093) ^ Math.imul(j | 0, 19349663);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0);
  };
  const normAngle = (a) => {
    a %= TAU;
    if (a > Math.PI) a -= TAU;
    if (a < -Math.PI) a += TAU;
    return a;
  };

  /* ---- Global Registries ---- */
  const trafficLights = [];
  const gasStations = [];
  const garages = [];
  const speedCameras = [];
  const waterMeshes = [];
  const bridges = [];
  const _loadedRoadTiles = [];
  let _roadAtFn = null;
  let _lastNight = 0;
  let _lastT = null;
  let _lastScene = null;
  const _windUniforms = {
    uTime: { value: 0.0 },
    uWind: { value: 0.35 }
  };
  const _fallingProps = [];
  const _leafBursts = [];
  let _leafBurstGeo = null;
  let _wildlifeAssets = null;
  const _wlTmp = { x: 0, z: 0 };
  const _pigeonFlockCd = [0, 0, 0];
  const landmarkAnim = {
    ferris: null,
    flags: [],
    beacons: [],
    fountains: [],
    radars: [],
    heliLights: [],
    garageRings: [],
    atakuleLights: [],
    birds: [],
    animals: [],
    groundPigeons: [],
    windParticles: null
  };

  // Pre-allocated RGB palette for Atakule skyline crown LED cycling (crimson -> gold -> cyan -> violet)
  const ATAKULE_PALETTE = [
    [1.00, 0.14, 0.26], // Ankara crimson
    [1.00, 0.78, 0.22], // Anatolian gold
    [0.16, 0.90, 1.00], // Skyline cyan
    [0.68, 0.34, 0.98]  // Night violet
  ];

  /* ---- Reusable Scratch Objects (Zero Per-Frame GC) ---- */
  let _sc = null;
  function getScratch(T) {
    if (!_sc || _sc.T !== T) {
      _sc = {
        T,
        m: new T.Matrix4(),
        m2: new T.Matrix4(),
        q: new T.Quaternion(),
        e: new T.Euler(),
        v: new T.Vector3(),
        s: new T.Vector3(1, 1, 1),
        c: new T.Color(),
        wp: {}
      };
    }
    return _sc;
  }

  /* ---- District Styles & Building Palettes ---- */
  const STYLE_OLD_NAMES = new Set(['Ulus', 'Altındağ', 'Mamak', 'Kayaş', 'Cebeci', 'Anıttepe', 'Etlik', 'Hacettepe']);
  const STYLE_UP_NAMES = new Set(['Çankaya', 'Kavaklıdere', 'Dikmen', 'ODTÜ', 'Bilkent', 'Çayyolu', 'Bahçelievler', 'Tandoğan', 'Kocatepe']);
  const STYLE_PLAZA_NAMES = new Set(['Yenimahalle', 'Demetevler', 'Batıkent', 'Keçiören', 'Etimesgut', 'Pursaklar', 'İvedik', 'OSTİM', 'Beştepe', 'Maltepe']);

  const STYLE_PAL = {
    old:   [0xd6b898, 0xc8a07c, 0xbca387, 0xcfbfa6, 0xb59f8d, 0xceb295],
    up:    [0xf0ebe1, 0xe7e2d9, 0xdde5ea, 0xefe3ce, 0xe8ddd0, 0xe2e6eb],
    plaza: [0xeed4c6, 0xf0e3b8, 0xd4e2ec, 0xe7d2df, 0xd3e4cf, 0xdde2e8]
  };
  const BPAL = {
    0: [0xe6dcc6, 0xd9cdb4, 0xcfc6b4, 0xe2d2b6, 0xd8d3c8],
    1: [0xadb4bc, 0x9aa2aa, 0xc4c9cf, 0x8e99a5, 0xb8bec4],
    2: [0xdad6cc, 0xcfd6dc, 0xe5dbc6, 0xc6cdd4, 0xbecad6],
    3: [0xe2c9a8, 0xd9b99b, 0xe6d3b3],
    4: [0xeceeee, 0xe0e5ea],
    5: [0xeae3d2, 0xe1dac6, 0xf0ebdf],
    6: [0xdfc8a6, 0xd4b592, 0xe6d5b7, 0xc9a98b, 0xd8c8a6],
    7: [0xe6dcc6, 0xd9cdb4, 0xcfc6b4, 0xe2d2b6, 0xd8d3c8, 0xcfd6da, 0xe4cfae]
  };

  function getDistrictInfo(DISTR, x, z) {
    if (!DISTR || !DISTR.length) return { name: 'Kızılay', style: 'up' };
    let best = DISTR[0], bd = 1e18;
    for (let i = 0; i < DISTR.length; i++) {
      const d = DISTR[i];
      const q = (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z);
      if (q < bd) { bd = q; best = d; }
    }
    const n = best.n || '';
    if (STYLE_OLD_NAMES.has(n)) return { name: n, style: 'old' };
    if (STYLE_PLAZA_NAMES.has(n)) return { name: n, style: 'plaza' };
    if (STYLE_UP_NAMES.has(n)) return { name: n, style: 'up' };
    return { name: n, style: 'up' };
  }

  /* ---- Polygon & Math Utilities ---- */
  function polyArea(P) {
    let a = 0;
    const n = P.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      a += P[j * 2] * P[i * 2 + 1] - P[i * 2] * P[j * 2 + 1];
    }
    return a * 0.5;
  }

  function inPoly(x, z, R) {
    let ins = false;
    const n = R.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = R[i * 2], zi = R[i * 2 + 1], xj = R[j * 2], zj = R[j * 2 + 1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi) {
        ins = !ins;
      }
    }
    return ins;
  }

  function inPolyV2(x, z, pts) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, zi = pts[i].y, xj = pts[j].x, zj = pts[j].y;
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi) {
        ins = !ins;
      }
    }
    return ins;
  }

  function distToSegSq(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 1e-8 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const ex = ax + dx * t - px, ez = az + dz * t - pz;
    return ex * ex + ez * ez;
  }

  function polyCentroid(ring) {
    const n = ring.length / 2;
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += ring[i * 2]; cz += ring[i * 2 + 1]; }
    return [cx / n, cz / n];
  }

  function ringBounds(ring) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i], z = ring[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    return { x0, x1, z0, z1, w: x1 - x0, d: z1 - z0 };
  }

  function triangulateSafe(T, pts) {
    if (pts.length < 3) return null;
    try { return T.ShapeUtils.triangulateShape(pts, []); } catch (e) { return null; }
  }

  /* ---- Geometry Accumulator ---- */
  function newA() {
    return { pos: [], nor: [], uv: [], col: [], idx: [] };
  }

  function geoFrom(T, A, forceNoCol) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(A.pos, 3));
    if (A.nor.length === A.pos.length) {
      g.setAttribute('normal', new T.Float32BufferAttribute(A.nor, 3));
    } else {
      g.computeVertexNormals();
    }
    if (A.uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(A.uv, 2));
    if (!forceNoCol && A.col.length === A.pos.length) {
      g.setAttribute('color', new T.Float32BufferAttribute(A.col, 3));
    }
    const vCount = A.pos.length / 3;
    if (vCount > 65535) {
      g.setIndex(new T.Uint32BufferAttribute(A.idx, 1));
    } else {
      g.setIndex(A.idx);
    }
    g.computeBoundingSphere();
    return g;
  }

  function pushTriUp(A, i0, i1, i2) {
    const p = A.pos;
    const x0 = p[i0 * 3], z0 = p[i0 * 3 + 2];
    const x1 = p[i1 * 3], z1 = p[i1 * 3 + 2];
    const x2 = p[i2 * 3], z2 = p[i2 * 3 + 2];
    // cross((x1-x0,0,z1-z0), (x2-x0,0,z2-z0)).y = (z1-z0)*(x2-x0) - (x1-x0)*(z2-z0)
    const cy = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
    if (cy >= 0) A.idx.push(i0, i1, i2);
    else A.idx.push(i0, i2, i1);
  }

  function pushQuad(A, x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, u0, v0, u1, v1, r0, g0, b0, r1, g1, b1, withCol) {
    const base = A.pos.length / 3;
    A.pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3);
    A.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    A.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    if (withCol) {
      A.col.push(r0, g0, b0, r0, g0, b0, r1, g1, b1, r1, g1, b1);
    }
    A.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function pushOrientedQuad(A, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, u0, v0, u1, v1, r, g, b, withCol) {
    const ax = p1x - p0x, ay = p1y - p0y, az = p1z - p0z;
    const bx = p2x - p0x, by = p2y - p0y, bz = p2z - p0z;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    pushQuad(A, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, nx, ny, nz, u0, v0, u1, v1, r, g, b, r, g, b, withCol);
  }

  function pushBoxToA(A, cx, cy, cz, sx, sy, sz, yaw, r, g, b, withCol, uvScale) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const cs = Math.cos(yaw || 0), sn = Math.sin(yaw || 0);
    const xf = (lx, ly, lz) => [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs];
    const p = [
      xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, -hy, hz), xf(-hx, -hy, hz),
      xf(-hx, hy, -hz),  xf(hx, hy, -hz),  xf(hx, hy, hz),  xf(-hx, hy, hz)
    ];
    const uvs = uvScale || 4;
    // +Z, -Z, +X, -X, +Y
    const faces = [
      [3, 2, 6, 7, sx / uvs, sy / uvs],
      [1, 0, 4, 5, sx / uvs, sy / uvs],
      [2, 1, 5, 6, sz / uvs, sy / uvs],
      [0, 3, 7, 4, sz / uvs, sy / uvs],
      [4, 7, 6, 5, sx / uvs, sz / uvs]
    ];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const a = p[f[0]], d = p[f[1]], c = p[f[2]], e = p[f[3]];
      const isTop = i === 4;
      const shade = isTop ? 1.0 : 0.9;
      pushOrientedQuad(A, a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2], e[0], e[1], e[2],
        0, 0, f[4], f[5], r * shade, g * shade, b * shade, withCol);
    }
  }

  function pushCylinderToA(A, cx, y0, cz, rTop, rBot, h, seg, r, g, b, withCol) {
    const base = A.pos.length / 3;
    const y1 = y0 + h;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      A.pos.push(cx + ca * rBot, y0, cz + sa * rBot);
      A.nor.push(ca, 0, sa);
      A.uv.push(i / seg, 0);
      if (withCol) A.col.push(r * 0.85, g * 0.85, b * 0.85);
      A.pos.push(cx + ca * rTop, y1, cz + sa * rTop);
      A.nor.push(ca, 0, sa);
      A.uv.push(i / seg, h / 4);
      if (withCol) A.col.push(r, g, b);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      A.idx.push(k, k + 3, k + 2, k, k + 1, k + 3);
    }
    // Cap top
    const cTop = A.pos.length / 3;
    A.pos.push(cx, y1, cz); A.nor.push(0, 1, 0); A.uv.push(0.5, 0.5);
    if (withCol) A.col.push(r, g, b);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      A.pos.push(cx + Math.cos(a) * rTop, y1, cz + Math.sin(a) * rTop);
      A.nor.push(0, 1, 0); A.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
      if (withCol) A.col.push(r, g, b);
    }
    for (let i = 0; i < seg; i++) {
      A.idx.push(cTop, cTop + 1 + i + 1, cTop + 1 + i);
    }
  }

  function pushDomeToA(A, cx, y0, cz, rad, segLon, segLat, r, g, b, withCol) {
    const base = A.pos.length / 3;
    for (let lat = 0; lat <= segLat; lat++) {
      const phi = (lat / segLat) * (Math.PI * 0.5);
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let lon = 0; lon <= segLon; lon++) {
        const th = (lon / segLon) * TAU;
        const ct = Math.cos(th), st = Math.sin(th);
        const nx = cp * ct, ny = sp, nz = cp * st;
        A.pos.push(cx + nx * rad, y0 + ny * rad, cz + nz * rad);
        A.nor.push(nx, ny, nz);
        A.uv.push(lon / segLon * 2, lat / segLat);
        if (withCol) {
          const k = 0.85 + 0.15 * sp;
          A.col.push(r * k, g * k, b * k);
        }
      }
    }
    const stride = segLon + 1;
    for (let lat = 0; lat < segLat; lat++) {
      for (let lon = 0; lon < segLon; lon++) {
        const a = base + lat * stride + lon;
        const c = a + stride;
        A.idx.push(a, c + 1, a + 1, a, c, c + 1);
      }
    }
  }

  function mergeGeometriesSimple(T, geos) {
    const A = newA();
    let offset = 0;
    for (let gi = 0; gi < geos.length; gi++) {
      const g = geos[gi];
      const pos = g.attributes.position;
      let nor = g.attributes.normal;
      if (!nor) { g.computeVertexNormals(); nor = g.attributes.normal; }
      const uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        A.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        A.nor.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        if (uv) A.uv.push(uv.getX(i), uv.getY(i));
        else A.uv.push(0, 0);
      }
      if (g.index) {
        const arr = g.index.array;
        for (let i = 0; i < arr.length; i++) A.idx.push(arr[i] + offset);
      } else {
        for (let i = 0; i < pos.count; i++) A.idx.push(offset + i);
      }
      offset += pos.count;
      g.dispose();
    }
    return geoFrom(T, A, true);
  }

  /* ---- Polyline Ribbon Utilities ---- */
  function resamplePolyline(P, maxSegLen) {
    if (!P || P.length < 4) return P;
    const step = maxSegLen || 14;
    const stepSq = step * step;
    let needsSplit = false;
    for (let i = 0; i < P.length - 2; i += 2) {
      const dx = P[i + 2] - P[i], dz = P[i + 3] - P[i + 1];
      if (dx * dx + dz * dz > stepSq) { needsSplit = true; break; }
    }
    if (!needsSplit) return P;
    const out = [P[0], P[1]];
    for (let i = 0; i < P.length - 2; i += 2) {
      const ax = P[i], az = P[i + 1], bx = P[i + 2], bz = P[i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len > step) {
        const segs = Math.ceil(len / step);
        for (let k = 1; k < segs; k++) {
          const f = k / segs;
          out.push(ax + (bx - ax) * f, az + (bz - az) * f);
        }
      }
      out.push(bx, bz);
    }
    return out;
  }

  function analyzePolyline(P) {
    const n = P.length / 2;
    const cum = new Float32Array(n);
    const nx = new Float32Array(n);
    const nz = new Float32Array(n);
    const mit = new Float32Array(n);
    let L = 0;
    for (let i = 0; i < n; i++) {
      const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1);
      const d1x = P[i * 2] - P[pi * 2], d1z = P[i * 2 + 1] - P[pi * 2 + 1];
      const d2x = P[ni * 2] - P[i * 2], d2z = P[ni * 2 + 1] - P[i * 2 + 1];
      const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
      let dx = d1x / l1 + d2x / l2, dz = d1z / l1 + d2z / l2;
      const dl = Math.hypot(dx, dz);
      if (dl < 0.2) { dx = d2x / l2 || d1x / l1; dz = d2z / l2 || d1z / l1; }
      else { dx /= dl; dz /= dl; }
      nx[i] = -dz; nz[i] = dx;
      const dot = (i > 0 ? (d1x / l1) : (d2x / l2)) * dx + (i > 0 ? (d1z / l1) : (d2z / l2)) * dz;
      mit[i] = 1.0 / Math.max(0.55, dot || 1);
      if (i > 0) L += l1;
      cum[i] = L;
    }
    return { n, cum, nx, nz, mit, len: L };
  }

  function pushRibbonY(A, P, info, halfW, yArrOrConst, vs, uScale, flipNormal) {
    const n = info.n;
    if (n < 2) return;
    const isArr = typeof yArrOrConst !== 'number';
    const base = A.pos.length / 3;
    const uMax = uScale || 1;
    for (let i = 0; i < n; i++) {
      const m = halfW * info.mit[i];
      const y = isArr ? yArrOrConst[i] : yArrOrConst;
      const px = P[i * 2], pz = P[i * 2 + 1];
      const ox = info.nx[i] * m, oz = info.nz[i] * m;
      A.pos.push(px + ox, y, pz + oz, px - ox, y, pz - oz);
      const ny = flipNormal ? -1 : 1;
      A.nor.push(0, ny, 0, 0, ny, 0);
      A.uv.push(0, info.cum[i] / vs, uMax, info.cum[i] / vs);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      if (!flipNormal) A.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else A.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  function pushOffsetRibbonY(A, P, info, off0, off1, yArrOrConst, vs, uScale) {
    const n = info.n;
    if (n < 2) return;
    const isArr = typeof yArrOrConst !== 'number';
    const base = A.pos.length / 3;
    const uMax = uScale || 1;
    const lo = Math.min(off0, off1);
    const hi = Math.max(off0, off1);
    for (let i = 0; i < n; i++) {
      const y = isArr ? yArrOrConst[i] : yArrOrConst;
      const px = P[i * 2], pz = P[i * 2 + 1];
      const mHi = hi * info.mit[i], mLo = lo * info.mit[i];
      A.pos.push(
        px + info.nx[i] * mHi, y, pz + info.nz[i] * mHi,
        px + info.nx[i] * mLo, y, pz + info.nz[i] * mLo
      );
      A.nor.push(0, 1, 0, 0, 1, 0);
      A.uv.push(0, info.cum[i] / vs, uMax, info.cum[i] / vs);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      A.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  // Emit an oriented decal quad from the 2x2 roadDecal atlas (facing +Y up, +V along fwd)
  function pushRoadDecalQuad(A, cx, cz, y, fwdX, fwdZ, width, length, qCol, qRow) {
    const fl = Math.hypot(fwdX, fwdZ) || 1;
    const fx = fwdX / fl, fz = fwdZ / fl;
    const rx = -fz, rz = fx; // right = forward x up
    const hW = width * 0.5, hL = length * 0.5;
    const u0 = qCol * 0.5 + 0.008;
    const u1 = (qCol + 1) * 0.5 - 0.008;
    const v0 = (1 - qRow) * 0.5 + 0.008;
    const v1 = (2 - qRow) * 0.5 - 0.008;
    const p0x = cx - fx * hL - rx * hW, p0z = cz - fz * hL - rz * hW;
    const p1x = cx - fx * hL + rx * hW, p1z = cz - fz * hL + rz * hW;
    const p2x = cx + fx * hL + rx * hW, p2z = cz + fz * hL + rz * hW;
    const p3x = cx + fx * hL - rx * hW, p3z = cz + fz * hL - rz * hW;
    pushQuad(A, p0x, y, p0z, p1x, y, p1z, p2x, y, p2z, p3x, y, p3z, 0, 1, 0, u0, v0, u1, v1, 1, 1, 1, 1, 1, 1, false);
  }

  function pushVerticalWallRibbon(A, P, info, latOffset, yBotArr, yTopArr, faceSign, vs) {
    const n = info.n;
    if (n < 2) return;
    const bArr = typeof yBotArr !== 'number';
    const tArr = typeof yTopArr !== 'number';
    const base = A.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const m = latOffset * info.mit[i];
      const px = P[i * 2] + info.nx[i] * m;
      const pz = P[i * 2 + 1] + info.nz[i] * m;
      const yb = bArr ? yBotArr[i] : yBotArr;
      const yt = tArr ? yTopArr[i] : yTopArr;
      A.pos.push(px, yb, pz, px, yt, pz);
      A.nor.push(info.nx[i] * faceSign, 0, info.nz[i] * faceSign, info.nx[i] * faceSign, 0, info.nz[i] * faceSign);
      A.uv.push(info.cum[i] / vs, 0, info.cum[i] / vs, Math.max(0.25, (yt - yb) / 0.5));
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      if (faceSign > 0) A.idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      else A.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  /* ---- Procedural Canvas Texture & Fallback PBR Material System ---- */
  let _TEX_CACHE = null;
  let _MAT_CACHE = null;
  let _FALLBACK_BLDG_MATS = [];

  function mkCanvasTex(T, w, h, draw, repeat, isSRGB, repX, repY) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const tex = new T.CanvasTexture(c);
    if (repeat) {
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      if (repX || repY) tex.repeat.set(repX || 1, repY || 1);
    }
    tex.anisotropy = 4;
    if (isSRGB && T.sRGBEncoding !== undefined) tex.encoding = T.sRGBEncoding;
    return tex;
  }

  function makeFallbackFacadeMat(T, style) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const ce = document.createElement('canvas');
    ce.width = 128; ce.height = 128;
    const ge = ce.getContext('2d');
    ge.fillStyle = '#000000'; ge.fillRect(0, 0, 128, 128);

    if (style === 'modern') {
      g.fillStyle = '#5e6d7e'; g.fillRect(0, 0, 128, 128);
      const gr = g.createLinearGradient(0, 0, 128, 128);
      gr.addColorStop(0, '#9db9d4'); gr.addColorStop(0.45, '#46617d'); gr.addColorStop(1, '#26384b');
      g.fillStyle = gr; g.fillRect(4, 6, 120, 112);
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(10, 6, 22, 112);
      g.fillStyle = '#b4c0cc'; g.fillRect(0, 0, 128, 7); g.fillRect(0, 118, 128, 10);
      g.fillRect(62, 6, 4, 112); g.fillRect(4, 58, 120, 3);
      ge.fillStyle = '#ffd99e'; ge.fillRect(6, 8, 54, 48); ge.fillRect(68, 62, 54, 52);
    } else if (style === 'commercial') {
      g.fillStyle = '#ebe8e1'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#cfc9be'; g.fillRect(0, 112, 128, 16);
      const gr = g.createLinearGradient(0, 18, 0, 96);
      gr.addColorStop(0, '#8baac9'); gr.addColorStop(0.5, '#425b76'); gr.addColorStop(1, '#2c3d52');
      g.fillStyle = gr; g.fillRect(12, 18, 104, 76);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath(); g.moveTo(12, 18); g.lineTo(54, 18); g.lineTo(12, 68); g.fill();
      g.fillStyle = '#d4d4d0'; g.fillRect(62, 18, 4, 76); g.fillRect(36, 18, 2, 76); g.fillRect(88, 18, 2, 76);
      ge.fillStyle = '#ffe2ad'; ge.fillRect(14, 20, 46, 72); ge.fillRect(68, 20, 46, 72);
    } else if (style === 'industrial') {
      g.fillStyle = '#cfd4d8'; g.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 128; x += 8) {
        g.fillStyle = x % 16 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
        g.fillRect(x, 0, 4, 128);
      }
      g.fillStyle = '#9aa1a8'; g.fillRect(0, 96, 128, 32);
      g.fillStyle = '#40505f'; g.fillRect(14, 24, 100, 22);
      g.fillStyle = '#b4bac0'; g.fillRect(48, 24, 3, 22); g.fillRect(82, 24, 3, 22);
      ge.fillStyle = '#fff0c8'; ge.fillRect(16, 26, 30, 18); ge.fillRect(52, 26, 28, 18);
    } else if (style === 'historic') {
      g.fillStyle = '#efe4d2'; g.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 16) {
        g.fillStyle = 'rgba(110,80,50,0.08)'; g.fillRect(0, y, 128, 1);
      }
      g.fillStyle = '#a07856'; g.fillRect(28, 18, 72, 76);
      g.fillStyle = '#324252'; g.fillRect(34, 24, 60, 64);
      g.fillStyle = '#efe4d2'; g.fillRect(62, 24, 4, 64); g.fillRect(34, 54, 60, 3);
      g.fillStyle = '#cbb293'; g.fillRect(24, 92, 80, 7); g.fillRect(0, 114, 128, 14);
      ge.fillStyle = '#ffca7a'; ge.fillRect(36, 26, 24, 26); ge.fillRect(68, 58, 24, 28);
    } else if (style === 'mosque') {
      g.fillStyle = '#f2ede0'; g.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 22) {
        g.fillStyle = 'rgba(100,90,70,0.12)'; g.fillRect(0, y, 128, 2);
      }
      g.fillStyle = '#3a4a5e';
      g.beginPath(); g.arc(64, 54, 22, Math.PI, 0); g.lineTo(86, 98); g.lineTo(42, 98); g.closePath(); g.fill();
      g.strokeStyle = '#d4c6ab'; g.lineWidth = 5; g.stroke();
      ge.fillStyle = '#ffd592';
      ge.beginPath(); ge.arc(64, 54, 18, Math.PI, 0); ge.lineTo(82, 94); ge.lineTo(46, 94); ge.closePath(); ge.fill();
    } else {
      // apartman
      g.fillStyle = '#f2eee6'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = i % 2 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.03)';
        g.fillRect((i * 37) % 128, (i * 53) % 128, 4, 3);
      }
      g.fillStyle = '#d5d0c6'; g.fillRect(0, 114, 128, 14);
      g.fillStyle = '#c4c8cc'; g.fillRect(24, 16, 80, 72);
      const gr = g.createLinearGradient(0, 20, 0, 84);
      gr.addColorStop(0, '#9db6cf'); gr.addColorStop(0.5, '#4b6680'); gr.addColorStop(1, '#2f4458');
      g.fillStyle = gr; g.fillRect(28, 20, 72, 64);
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.beginPath(); g.moveTo(28, 20); g.lineTo(66, 20); g.lineTo(28, 60); g.fill();
      g.fillStyle = '#d4d4ce'; g.fillRect(62, 20, 3, 64); g.fillRect(28, 52, 72, 3);
      ge.fillStyle = '#ffd894'; ge.fillRect(30, 22, 30, 28); ge.fillRect(66, 22, 32, 28);
    }

    const map = new T.CanvasTexture(c);
    map.wrapS = map.wrapT = T.RepeatWrapping; map.anisotropy = 4;
    if (T.sRGBEncoding !== undefined) map.encoding = T.sRGBEncoding;
    const emap = new T.CanvasTexture(ce);
    emap.wrapS = emap.wrapT = T.RepeatWrapping;
    if (T.sRGBEncoding !== undefined) emap.encoding = T.sRGBEncoding;

    const m = new T.MeshStandardMaterial({
      color: 0xffffff,
      map,
      vertexColors: true,
      roughness: style === 'modern' ? 0.28 : style === 'industrial' ? 0.62 : style === 'commercial' ? 0.42 : 0.78,
      metalness: style === 'modern' ? 0.58 : style === 'industrial' ? 0.35 : style === 'commercial' ? 0.22 : 0.05,
      emissive: new T.Color(0xffdfa6),
      emissiveMap: emap,
      emissiveIntensity: 0.05
    });
    m.userData.isFallback = true;
    m.userData.sharedMat = true;
    _FALLBACK_BLDG_MATS.push(m);
    return m;
  }

  function ensureFallbackTextures(T) {
    if (_TEX_CACHE) return _TEX_CACHE;
    const roadDraw = (lanes) => (g, w, h) => {
      g.fillStyle = '#36383e'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const a = (i * 19) % 2;
        g.fillStyle = a ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
        g.fillRect((i * 53) % w, (i * 97) % h, 2, 2);
      }
      // tire wear tracks
      g.fillStyle = 'rgba(18,20,24,0.18)';
      if (lanes) {
        for (const f of [0.16, 0.34, 0.66, 0.84]) g.fillRect(w * f - 4, 0, 8, h);
      } else {
        g.fillRect(w * 0.24 - 5, 0, 10, h); g.fillRect(w * 0.76 - 5, 0, 10, h);
      }
      g.fillStyle = '#dcdbd2'; g.fillRect(3, 0, 3, h); g.fillRect(w - 6, 0, 3, h);
      if (lanes) {
        g.fillStyle = '#e7d57f'; g.fillRect(w / 2 - 4, 0, 2.5, h); g.fillRect(w / 2 + 1.5, 0, 2.5, h);
        g.fillStyle = '#d4d4cc';
        for (const f of [0.25, 0.75]) g.fillRect(w * f - 1.5, 0, 3, h * 0.45);
      } else {
        g.fillStyle = '#ece6a8'; g.fillRect(w / 2 - 1.5, 0, 3, h * 0.46);
      }
    };

    const road2 = mkCanvasTex(T, 128, 256, roadDraw(false), true, true);
    const road4 = mkCanvasTex(T, 128, 256, roadDraw(true), true, true);
    const roadPlain = mkCanvasTex(T, 64, 64, (g, w, h) => {
      g.fillStyle = '#3d3f45'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
        g.fillRect((i * 29) % w, (i * 43) % h, 2, 2);
      }
    }, true, true);
    const roadDecal = mkCanvasTex(T, 256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      // (0,0) Manhole
      g.fillStyle = '#42464c'; g.beginPath(); g.arc(64, 64, 48, 0, TAU); g.fill();
      g.strokeStyle = '#24272c'; g.lineWidth = 4; g.stroke();
      // (1,0) Storm drain
      g.fillStyle = '#383c42'; g.fillRect(144, 16, 96, 96);
      g.fillStyle = '#111316';
      for (let y = 26; y < 104; y += 14) g.fillRect(154, y, 76, 7);
      // (0,1) Asphalt patch
      g.fillStyle = 'rgba(28,30,35,0.88)'; g.fillRect(14, 142, 100, 100);
      g.strokeStyle = 'rgba(12,13,16,0.92)'; g.lineWidth = 5; g.strokeRect(16, 144, 96, 96);
      // (1,1) Lane arrow
      g.fillStyle = '#e4e2d8';
      g.beginPath();
      g.moveTo(192, 140); g.lineTo(222, 186); g.lineTo(202, 186);
      g.lineTo(202, 242); g.lineTo(182, 242); g.lineTo(182, 186); g.lineTo(162, 186);
      g.closePath(); g.fill();
    }, false, true);
    const sidewalk = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#b9b4a8'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        for (let x = 0; x < w; x += 32) {
          const v = 175 + ((x * 7 + y * 13) % 18);
          g.fillStyle = `rgb(${v},${v - 4},${v - 13})`;
          g.fillRect(x + 1, y + 1, 30, 30);
        }
      }
      g.strokeStyle = 'rgba(70,66,58,0.35)'; g.lineWidth = 2;
      for (let i = 0; i <= 128; i += 32) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
      }
    }, true, true);
    const curb = mkCanvasTex(T, 128, 32, (g, w, h) => {
      g.fillStyle = '#9e9a90'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        g.fillStyle = (x / 32) % 2 ? '#aca89d' : '#969288';
        g.fillRect(x + 1, 0, 30, h);
        g.fillStyle = 'rgba(40,38,34,0.38)'; g.fillRect(x, 0, 1, h);
      }
    }, true, true);
    const roofTile = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#9f4e34'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        for (let x = 0; x < w; x += 16) {
          const off = (y / 16) % 2 ? 8 : 0;
          const j = ((x * 11 + y * 17) % 22) - 11;
          g.fillStyle = `rgb(${164 + j},${82 + Math.floor(j * 0.5)},${55 + Math.floor(j * 0.35)})`;
          g.fillRect((x + off) % w, y, 14, 14);
          g.fillStyle = 'rgba(40,12,4,0.28)';
          g.fillRect((x + off) % w, y + 13, 16, 2);
        }
      }
    }, true, true);
    const rail = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#6c665c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)';
        g.fillRect((i * 31) % w, (i * 59) % h, 3, 3);
      }
      g.fillStyle = '#4f3a29';
      for (let y = 8; y < h; y += 22) g.fillRect(10, y, w - 20, 8);
      g.fillStyle = '#b6bbc2';
      g.fillRect(28, 0, 5, h); g.fillRect(w - 33, 0, 5, h);
      g.fillStyle = '#646970';
      g.fillRect(27, 0, 2, h); g.fillRect(w - 34, 0, 2, h);
    }, true, true);
    const water = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#2d7298'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        g.fillStyle = 'rgba(130,200,235,0.14)';
        g.fillRect((y * 5) % w, y, 42, 3);
        g.fillStyle = 'rgba(20,55,80,0.18)';
        g.fillRect((y * 11 + 30) % w, y + 4, 34, 2);
      }
    }, true, true);
    const grass = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#5c8444'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        g.fillStyle = i % 3 === 0 ? 'rgba(140,185,95,0.16)' : 'rgba(35,62,25,0.14)';
        g.fillRect((i * 37) % w, (i * 71) % h, 4, 4);
      }
    }, true, true);
    const groundNoise = (base, dark, light) => mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) {
        g.fillStyle = i % 2 ? light : dark;
        g.fillRect((i * 23) % w, (i * 47) % h, 6, 4);
      }
    }, true, true);
    const billboard = mkCanvasTex(T, 256, 128, (g, w, h) => {
      // 4 distinct graphic ad quadrants
      const drawAd = (x, y, bg, ac, title, sub) => {
        g.fillStyle = bg; g.fillRect(x, y, 128, 64);
        g.fillStyle = ac; g.fillRect(x, y, 8, 64);
        g.fillStyle = '#fff'; g.font = 'bold 14px system-ui, sans-serif';
        g.textAlign = 'left'; g.fillText(title, x + 16, y + 28);
        g.fillStyle = 'rgba(255,255,255,0.82)'; g.font = '10px system-ui, sans-serif';
        g.fillText(sub, x + 16, y + 46);
      };
      drawAd(0, 0, '#103c68', '#f5c542', 'ANKARA METRO', 'Hızlı & Güvenli Ulaşım');
      drawAd(128, 0, '#7a1f24', '#ffd894', 'ANITKABİR', 'Tarih & Kültür Rotası');
      drawAd(0, 64, '#1b4f3a', '#8ce08e', 'BAŞKENT PARK', 'Yeşil Şehir Ankara');
      drawAd(128, 64, '#242938', '#4aa3ff', 'KIZILAY KAHVE', 'Sıcak Mola • 7/24');
    }, false, true);
    const travertine = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#e4dbc6'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        g.fillStyle = 'rgba(130,115,90,0.12)'; g.fillRect(0, y, w, 2);
        const off = (y / 32) % 2 ? 32 : 0;
        for (let x = off; x < w; x += 64) {
          g.fillStyle = 'rgba(130,115,90,0.12)'; g.fillRect(x, y, 2, 32);
        }
      }
      for (let i = 0; i < 250; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,250,235,0.12)' : 'rgba(120,105,82,0.08)';
        g.fillRect((i * 19) % w, (i * 41) % h, 14, 2);
      }
    }, true, true);
    const stoneWall = mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#9e8d72'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        const off = (y / 16) % 2 ? 12 : 0;
        for (let x = -12; x < w; x += 24) {
          const j = ((x * 7 + y * 13) & 31) - 16;
          g.fillStyle = `rgb(${155 + j},${138 + j},${112 + j})`;
          g.fillRect(x + off + 1, y + 1, 22, 14);
        }
      }
    }, true, true);

    _TEX_CACHE = {
      road2, road4, roadPlain, roadDecal, sidewalk, curb, roofTile, rail, water, grass,
      forest: groundNoise('#476b3b', 'rgba(20,40,18,0.16)', 'rgba(95,140,65,0.14)'),
      resGround: groundNoise('#a8a090', 'rgba(65,60,52,0.09)', 'rgba(220,212,195,0.08)'),
      comGround: groundNoise('#9c968d', 'rgba(55,52,48,0.1)', 'rgba(215,210,200,0.08)'),
      indGround: groundNoise('#8d9094', 'rgba(40,42,46,0.12)', 'rgba(180,185,190,0.09)'),
      farm: groundNoise('#bba86e', 'rgba(110,85,35,0.14)', 'rgba(220,205,130,0.12)'),
      aeroway: groundNoise('#777c82', 'rgba(30,32,36,0.12)', 'rgba(200,205,210,0.06)'),
      billboard, travertine, stoneWall
    };
    return _TEX_CACHE;
  }

  function resolveMats(T, gfx) {
    const ext = (gfx && gfx.materials) || {};
    if (!_MAT_CACHE) _MAT_CACHE = {};
    const tx = ensureFallbackTextures(T);

    const pickExt = (keys) => {
      for (let i = 0; i < keys.length; i++) {
        if (ext[keys[i]]) return ext[keys[i]];
      }
      return null;
    };

    const get = (cacheKey, extKeys, builder) => {
      const m = pickExt(extKeys);
      if (m) return m;
      if (!_MAT_CACHE[cacheKey]) {
        const created = builder();
        created.userData.isFallback = true;
        created.userData.sharedMat = true;
        _MAT_CACHE[cacheKey] = created;
      }
      return _MAT_CACHE[cacheKey];
    };

    return {
      // Areas
      water: get('water', ['water'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.water, roughness: 0.14, metalness: 0.35,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -0.4, polygonOffsetUnits: -1.0
      })),
      parkGrass: get('parkGrass', ['parkGrass', 'grass'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.grass, roughness: 0.92, metalness: 0.0,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      forest: get('forest', ['forest'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.forest, roughness: 0.94, metalness: 0.0,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      industrialGround: get('industrialGround', ['industrialGround'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.indGround, roughness: 0.88, metalness: 0.06,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      commercialGround: get('commercialGround', ['commercialGround'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.comGround, roughness: 0.85, metalness: 0.04,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      residentialGround: get('residentialGround', ['residentialGround'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.resGround, roughness: 0.9, metalness: 0.0,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      farmland: get('farmland', ['farmland'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.farm, roughness: 0.95, metalness: 0.0,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      aeroway: get('aeroway', ['aeroway'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.aeroway, roughness: 0.82, metalness: 0.04,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -0.5
      })),
      // Roads / Sidewalks / Bridges
      sidewalk: get('sidewalk', ['sidewalk'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.sidewalk, roughness: 0.86, metalness: 0.02,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.3, polygonOffsetUnits: -0.8
      })),
      curb: get('curb', ['curb'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.curb, roughness: 0.84, metalness: 0.02, depthWrite: true
      })),
      footpath: get('footpath', ['footpath', 'paver', 'sidewalk'], () => new T.MeshStandardMaterial({
        color: 0xd0cac0, map: tx.sidewalk, roughness: 0.86, metalness: 0.02,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.3, polygonOffsetUnits: -0.8
      })),
      road2: get('road2', ['road2', 'asphalt2'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.road2, roughness: 0.84, metalness: 0.05,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.7, polygonOffsetUnits: -1.6
      })),
      road4: get('road4', ['road4', 'asphalt4'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.road4, roughness: 0.82, metalness: 0.05,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.9, polygonOffsetUnits: -2.0
      })),
      roadPlain: get('roadPlain', ['roadPlain', 'asphalt'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.roadPlain, roughness: 0.86, metalness: 0.04,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1.2
      })),
      roadIntersection: get('roadIntersection', ['roadIntersection'], () => {
        const base = pickExt(['roadPlain', 'asphalt']);
        if (base && typeof base.clone === 'function') {
          const cl = base.clone();
          cl.depthWrite = true;
          cl.polygonOffset = true;
          cl.polygonOffsetFactor = -1.1;
          cl.polygonOffsetUnits = -2.4;
          return cl;
        }
        return new T.MeshStandardMaterial({
          color: 0xffffff, map: tx.roadPlain, roughness: 0.86, metalness: 0.04,
          depthWrite: true, polygonOffset: true, polygonOffsetFactor: -1.1, polygonOffsetUnits: -2.4
        });
      }),
      crosswalk: get('crosswalk', ['crosswalk', 'roadMarking'], () => new T.MeshStandardMaterial({
        color: 0xeeeee6, roughness: 0.72, metalness: 0.0,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.3, polygonOffsetUnits: -3.0
      })),
      median: get('median', ['median', 'curb', 'concrete'], () => new T.MeshStandardMaterial({
        color: 0xaead9f, roughness: 0.84, metalness: 0.02, depthWrite: true
      })),
      bridgeDeck: get('bridgeDeck', ['bridgeDeck', 'concrete'], () => new T.MeshStandardMaterial({
        color: 0xb2b0aa, roughness: 0.86, metalness: 0.04, depthWrite: true
      })),
      tactileYellow: get('tactileYellow', ['tactileYellow'], () => new T.MeshStandardMaterial({
        color: 0xe5b818, roughness: 0.78, metalness: 0.04,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -0.6, polygonOffsetUnits: -1.5
      })),
      roadDecal: get('roadDecal', ['roadDecal'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.roadDecal, roughness: 0.82, metalness: 0.14,
        transparent: true, alphaTest: 0.05, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -3.5
      })),
      rail: get('rail', ['rail', 'railTrack'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.rail, roughness: 0.72, metalness: 0.35,
        depthWrite: true, polygonOffset: true, polygonOffsetFactor: -1.0, polygonOffsetUnits: -2.2
      })),
      // Buildings (6 PBR buckets + RoofTile + Trim)
      modern: get('modern', ['modern', 'buildingModern'], () => makeFallbackFacadeMat(T, 'modern')),
      apartman: get('apartman', ['apartman', 'buildingApartman'], () => makeFallbackFacadeMat(T, 'apartman')),
      historic: get('historic', ['historic', 'buildingHistoric'], () => makeFallbackFacadeMat(T, 'historic')),
      commercial: get('commercial', ['commercial', 'buildingCommercial'], () => makeFallbackFacadeMat(T, 'commercial')),
      industrial: get('industrial', ['industrial', 'buildingIndustrial'], () => makeFallbackFacadeMat(T, 'industrial')),
      mosque: get('mosque', ['mosque', 'buildingMosque'], () => makeFallbackFacadeMat(T, 'mosque')),
      roofTile: get('roofTile', ['roofTile'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.roofTile, vertexColors: true, roughness: 0.82, metalness: 0.04
      })),
      trim: get('trim', ['roofConcrete', 'concrete'], () => new T.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: 0.84, metalness: 0.06
      })),
      travertine: get('travertine', ['travertine'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.travertine, roughness: 0.72, metalness: 0.04
      })),
      stoneWall: get('stoneWall', ['stoneWall', 'castleStone'], () => new T.MeshStandardMaterial({
        color: 0xffffff, map: tx.stoneWall, roughness: 0.9, metalness: 0.02
      }))
    };
  }

  /* ---- Architectural Building Helpers ---- */
  function estimateHeight(rawH, cat, area, style, hv) {
    let h = Math.max(3, rawH || 10);
    // Keep explicit heights unless generic OSM fallback default (3, 7, 9, 10, 12, 14, 18)
    const isGeneric = rawH <= 3.5 || Math.abs(rawH - 10) < 0.05;
    if (!isGeneric) return h;
    if (cat === 6) return 6.0 + hv * 4.2;
    if (cat === 5) return 12.0 + hv * 5.0;
    if (cat === 1) return 8.0 + hv * 6.5;
    if (area < 45) return 3.2 + hv * 1.4; // kiosk/shed/garage
    if (style === 'old') return 7.5 + hv * 7.5;
    if (style === 'up') {
      if (cat === 2) return area > 400 ? 18 + hv * 22 : 12 + hv * 12;
      return area > 260 ? 16 + hv * 18 : 11 + hv * 11;
    }
    // plaza / mixed Ankara suburban towers
    if (area > 450) return 18 + hv * 24;
    if (area > 180) return 12 + hv * 16;
    return 8 + hv * 8;
  }

  function pickBuildingBucket(cat, h, style, hv) {
    if (cat === 5) return 'mosque';
    if (cat === 1) return 'industrial';
    if (cat === 6) return 'historic';
    if (style === 'old' && h <= 15 && cat !== 2) return 'historic';
    if (cat === 3 && style === 'old') return 'historic';
    if (h >= 34) return 'modern';
    if ((cat === 2 || cat === 4) && h >= 22 && style !== 'old') return 'modern';
    if (cat === 2 || cat === 3 || cat === 4) return 'commercial';
    if (style === 'up' && h >= 20 && cat === 0 && hv > 0.62) return 'commercial';
    return 'apartman';
  }

  function pushPitchedRoof(A, ring, h, area, bnd, cx, cz, withCol, isExtVertexCol) {
    const n = ring.length / 2;
    const rh = clamp(Math.min(bnd.w, bnd.d) * 0.3, 1.5, 4.0);
    const over = 0.32;
    const cr = isExtVertexCol ? 0.96 : 0.96;
    const cg = isExtVertexCol ? 0.93 : 0.9;
    const cb = isExtVertexCol ? 0.90 : 0.87;

    // Slight outward offset eave vertices
    const ex = new Float32Array(n);
    const ez = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = ring[i * 2], z = ring[i * 2 + 1];
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
      ex[i] = x + (dx / l) * over;
      ez[i] = z + (dz / l) * over;
    }

    // Rectangular gabled/hipped ridge for clean 4-corner houses
    if (n === 4 && area > 0.72 * bnd.w * bnd.d) {
      const e0 = Math.hypot(ex[1] - ex[0], ez[1] - ez[0]);
      const e1 = Math.hypot(ex[2] - ex[1], ez[2] - ez[1]);
      let r0x, r0z, r1x, r1z;
      if (e0 >= e1) {
        const m0x = (ex[0] + ex[3]) * 0.5, m0z = (ez[0] + ez[3]) * 0.5;
        const m1x = (ex[1] + ex[2]) * 0.5, m1z = (ez[1] + ez[2]) * 0.5;
        const dx = m1x - m0x, dz = m1z - m0z, ins = 0.18;
        r0x = m0x + dx * ins; r0z = m0z + dz * ins;
        r1x = m1x - dx * ins; r1z = m1z - dz * ins;
        const tris = [
          [ex[0], h, ez[0], ex[1], h, ez[1], r1x, h + rh, r1z, r0x, h + rh, r0z],
          [ex[2], h, ez[2], ex[3], h, ez[3], r0x, h + rh, r0z, r1x, h + rh, r1z]
        ];
        for (let k = 0; k < 2; k++) {
          const q = tris[k];
          pushOrientedQuad(A, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11], 0, 0, Math.max(1, e0 / 3), Math.max(1, e1 / 3), cr, cg, cb, withCol);
        }
        const hips = [
          [ex[1], h, ez[1], ex[2], h, ez[2], r1x, h + rh, r1z],
          [ex[3], h, ez[3], ex[0], h, ez[0], r0x, h + rh, r0z]
        ];
        for (let k = 0; k < 2; k++) {
          const t = hips[k];
          const base = A.pos.length / 3;
          const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2];
          const bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
          let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          A.pos.push(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8]);
          A.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          A.uv.push(0, 0, Math.max(1, e1 / 3), 0, Math.max(0.5, e1 / 6), 1.5);
          if (withCol) A.col.push(cr * 0.9, cg * 0.9, cb * 0.9, cr * 0.9, cg * 0.9, cb * 0.9, cr, cg, cb);
          A.idx.push(base, base + 2, base + 1);
        }
        return;
      }
    }

    // Polygonal hipped pyramid roof
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = ex[i], az = ez[i], bx = ex[j], bz = ez[j];
      const el = Math.hypot(bx - ax, bz - az);
      if (el < 0.05) continue;
      const vx1 = bx - ax, vz1 = bz - az;
      const vx2 = cx - ax, vy2 = rh, vz2 = cz - az;
      let nx = -vz1 * vy2, ny = vz1 * vx2 - vx1 * vz2, nz = vx1 * vy2;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const base = A.pos.length / 3;
      A.pos.push(ax, h, az, bx, h, bz, cx, h + rh, cz);
      A.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      const u = Math.max(1, el / 3.0);
      A.uv.push(0, 0, u, 0, u * 0.5, Math.max(1, rh / 1.4));
      if (withCol) A.col.push(cr * 0.88, cg * 0.88, cb * 0.88, cr * 0.88, cg * 0.88, cb * 0.88, cr, cg, cb);
      A.idx.push(base, base + 2, base + 1);
    }
  }

  function pushFlatRoofAndParapet(T, trimA, ring, pts, h, roofR, roofG, roofB, parR, parG, parB, withTrimCol, detailedParapet) {
    const n = ring.length / 2;
    const tri = triangulateSafe(T, pts);
    const roofY = h >= 6 ? h - 0.14 : h;
    if (tri) {
      const base = trimA.pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        trimA.pos.push(pts[i].x, roofY, pts[i].y);
        trimA.nor.push(0, 1, 0);
        trimA.uv.push(pts[i].x / 10, pts[i].y / 10);
        if (withTrimCol) trimA.col.push(roofR, roofG, roofB);
      }
      for (let i = 0; i < tri.length; i++) {
        const f = tri[i];
        pushTriUp(trimA, base + f[0], base + f[1], base + f[2]);
      }
    }
    if (h < 6) return;

    const ph = 0.72;
    const pt = 0.32;
    const yt = h + ph;
    const yb = roofY;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = ring[i * 2], az = ring[i * 2 + 1];
      const bx = ring[j * 2], bz = ring[j * 2 + 1];
      const el = Math.hypot(bx - ax, bz - az);
      if (el < 0.25) continue;
      // Outward normal for CCW ring in XZ (polyArea > 0)
      const nx = (bz - az) / el, nz = -(bx - ax) / el;
      // Outer parapet face (faces outward along (nx, 0, nz))
      pushQuad(trimA, bx, h, bz, ax, h, az, ax, yt, az, bx, yt, bz,
        nx, 0, nz, 0, 0, el / 4, 0.25, parR * 0.9, parG * 0.9, parB * 0.9, parR, parG, parB, withTrimCol);
      // Top coping cap (faces +Y upward)
      const ax2 = ax - nx * pt, az2 = az - nz * pt;
      const bx2 = bx - nx * pt, bz2 = bz - nz * pt;
      pushQuad(trimA, ax, yt, az, ax2, yt, az2, bx2, yt, bz2, bx, yt, bz,
        0, 1, 0, 0, 0, el / 4, 0.15, parR * 1.04, parG * 1.04, parB * 1.04, parR * 1.04, parG * 1.04, parB * 1.04, withTrimCol);
      // Inner parapet wall (faces inward along (-nx, 0, -nz))
      if (detailedParapet) {
        pushQuad(trimA, ax2, yb, az2, bx2, yb, bz2, bx2, yt, bz2, ax2, yt, az2,
          -nx, 0, -nz, 0, 0, el / 4, 0.25, parR * 0.72, parG * 0.72, parB * 0.72, parR * 0.85, parG * 0.85, parB * 0.85, withTrimCol);
      }
    }
  }

  function pushLedgeBand(trimA, ring, y, depth, thick, r, g, b, withTrimCol) {
    const n = ring.length / 2;
    const yt = y + thick;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = ring[i * 2], az = ring[i * 2 + 1];
      const bx = ring[j * 2], bz = ring[j * 2 + 1];
      const el = Math.hypot(bx - ax, bz - az);
      if (el < 2.2) continue;
      const nx = (bz - az) / el, nz = -(bx - ax) / el;
      const ox = nx * depth, oz = nz * depth;
      // Front edge (faces outward along (nx, 0, nz))
      pushQuad(trimA, bx + ox, y, bz + oz, ax + ox, y, az + oz, ax + ox, yt, az + oz, bx + ox, yt, bz + oz,
        nx, 0, nz, 0, 0, el / 4, 0.12, r * 0.9, g * 0.9, b * 0.9, r, g, b, withTrimCol);
      // Top surface (faces +Y upward)
      pushQuad(trimA, ax, yt, az, bx, yt, bz, bx + ox, yt, bz + oz, ax + ox, yt, az + oz,
        0, 1, 0, 0, 0, 0.2, el / 4, r * 1.02, g * 1.02, b * 1.02, r * 1.02, g * 1.02, b * 1.02, withTrimCol);
      // Underside shadow lip (faces -Y downward)
      pushQuad(trimA, ax + ox, y, az + oz, bx + ox, y, bz + oz, bx, y, bz, ax, y, az,
        0, -1, 0, 0, 0, 0.2, el / 4, r * 0.65, g * 0.65, b * 0.65, r * 0.65, g * 0.65, b * 0.65, withTrimCol);
    }
  }

  /* ==========================================================================
     1. buildTileRealistic(t, ctx)
     ========================================================================== */
  function buildTileRealistic(t, ctx) {
    const T = ctx.T || window.THREE;
    const scene = ctx.scene;
    _lastT = T;
    _lastScene = scene;
    const gfx = ctx.gfx;
    const addWay = ctx.addWay;
    const addCollider = ctx.addCollider;
    const SUPPRESS = ctx.SUPPRESS || [];
    const DISTR = ctx.DISTR || [];
    const rand = ctx.rand || Math.random;
    const qualityCfg = ctx.qualityCfg || {};
    const buildingDetail = qualityCfg.buildingDetail !== undefined ? qualityCfg.buildingDetail : 2;
    const D = t.data;
    const grp = new T.Group();
    grp.name = 'tile_' + t.key;

    if (typeof ctx.roadAt === 'function') _roadAtFn = ctx.roadAt;
    t.group = grp;
    t.cols = [];
    t.segs = [];
    t.nodes = [];
    t.ways = [];
    t.cars = [];
    t.trees = [];
    t.benchSpots = [];
    t.trafficLights = [];
    t.gasStations = [];
    t.garages = [];
    t.speedCameras = [];
    t.waterMeshes = [];
    t.shadowMeshes = [];
    t.crosswalkApproaches = [];
    t._bridges = [];
    const initDetailGrp = new T.Group();
    initDetailGrp.name = 'tileDetail_' + t.key;
    grp.add(initDetailGrp);
    t.detailGroup = initDetailGrp;
    t._lodShadow = true;
    t.cx = typeof t.i === 'number' ? (t.i + 0.5) * 1000 : 0;
    t.cz = typeof t.j === 'number' ? (t.j + 0.5) * 1000 : 0;

    const M = resolveMats(T, gfx);
    const roofTrimUsesCol = !!M.trim.vertexColors;
    const roofTileUsesCol = !!M.roofTile.vertexColors;

    /* ---- A. Areas (D.a) — uses Web Worker t._precomp when available ---- */
    const AREA_MAP = {
      1: { mat: M.water, ord: 7, uvDiv: 24, isWater: true },
      2: { mat: M.parkGrass, ord: 6, uvDiv: 18 },
      3: { mat: M.forest, ord: 5, uvDiv: 24 },
      4: { mat: M.industrialGround, ord: 3, uvDiv: 20 },
      5: { mat: M.commercialGround, ord: 3, uvDiv: 20 },
      6: { mat: M.residentialGround, ord: 2, uvDiv: 22 },
      7: { mat: M.farmland, ord: 1, uvDiv: 32 },
      8: { mat: M.commercialGround, ord: 4, uvDiv: 22 },
      9: { mat: M.aeroway, ord: 6, uvDiv: 26 }
    };
    const byKind = {};
    if (t._precomp && Array.isArray(t._precomp.preAreas)) {
      const pa = t._precomp.preAreas;
      for (let ai = 0; ai < pa.length; ai++) {
        const item = pa[ai];
        const cfg = AREA_MAP[item.k] || AREA_MAP[6];
        const A = byKind[item.k] || (byKind[item.k] = newA());
        const base = A.pos.length / 3;
        const ring = item.ring;
        for (let i = 0; i < ring.length; i += 2) {
          A.pos.push(ring[i], 0, ring[i + 1]);
          A.nor.push(0, 1, 0);
          A.uv.push(ring[i] / cfg.uvDiv, ring[i + 1] / cfg.uvDiv);
        }
        const tri = item.tri;
        for (let i = 0; i < tri.length; i += 3) {
          pushTriUp(A, base + tri[i], base + tri[i + 1], base + tri[i + 2]);
        }
      }
      if (t._precomp.trees) t.trees.push.apply(t.trees, t._precomp.trees);
      if (t._precomp.benches) t.benchSpots.push.apply(t.benchSpots, t._precomp.benches);
    } else {
      const areas = (D.a || []).slice().sort((a, b) => Math.abs(polyArea(b.slice(1))) - Math.abs(polyArea(a.slice(1))));
      for (let ai = 0; ai < areas.length; ai++) {
        const a = areas[ai];
        const k = a[0], P = a.slice(1), n = P.length / 2;
        if (n < 4) continue;
        const pts = [];
        for (let i = 0; i < n - 1; i++) pts.push(new T.Vector2(P[i * 2], P[i * 2 + 1]));
        const tri = triangulateSafe(T, pts);
        if (!tri) continue;
        const cfg = AREA_MAP[k] || AREA_MAP[6];
        const A = byKind[k] || (byKind[k] = newA());
        const base = A.pos.length / 3;
        for (let i = 0; i < pts.length; i++) {
          A.pos.push(pts[i].x, 0, pts[i].y);
          A.nor.push(0, 1, 0);
          A.uv.push(pts[i].x / cfg.uvDiv, pts[i].y / cfg.uvDiv);
        }
        for (let i = 0; i < tri.length; i++) {
          const f = tri[i];
          pushTriUp(A, base + f[0], base + f[1], base + f[2]);
        }

        if (k === 2 || k === 3) {
          let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (let i = 0; i < pts.length; i++) {
            if (pts[i].x < x0) x0 = pts[i].x; if (pts[i].x > x1) x1 = pts[i].x;
            if (pts[i].y < z0) z0 = pts[i].y; if (pts[i].y > z1) z1 = pts[i].y;
          }
          const area = Math.abs(polyArea(P));
          const cnt = Math.min(180, Math.floor(area / (k === 2 ? 360 : 660)));
          for (let q = 0, tries = 0; q < cnt && tries < cnt * 4; tries++) {
            const x = x0 + (x1 - x0) * rand(), z = z0 + (z1 - z0) * rand();
            if (inPolyV2(x, z, pts)) { t.trees.push([x, z]); q++; }
          }
          if (k === 2 && area > 900) {
            const bCnt = Math.min(12, Math.floor(area / 1600));
            for (let q = 0, tries = 0; q < bCnt && tries < bCnt * 6; tries++) {
              const idx = Math.floor(rand() * pts.length);
              const p0 = pts[idx], p1 = pts[(idx + 1) % pts.length];
              const dx = p1.x - p0.x, dz = p1.y - p0.y, el = Math.hypot(dx, dz);
              if (el < 8) continue;
              const f = 0.2 + rand() * 0.6;
              const bx = p0.x + dx * f, bz = p0.y + dz * f;
              const nx = -dz / el, nz = dx / el;
              let ox = bx + nx * 2.2, oz = bz + nz * 2.2;
              if (!inPolyV2(ox, oz, pts)) { ox = bx - nx * 2.2; oz = bz - nz * 2.2; if (!inPolyV2(ox, oz, pts)) continue; }
              t.benchSpots.push([ox, oz, Math.atan2(dx, dz)]);
              q++;
            }
          }
        }
      }
    }
    for (const k in byKind) {
      const cfg = AREA_MAP[k] || AREA_MAP[6];
      const mesh = new T.Mesh(geoFrom(T, byKind[k], true), cfg.mat);
      mesh.position.y = 0.02 + cfg.ord * 0.005;
      mesh.renderOrder = -26 + cfg.ord;
      mesh.receiveShadow = !cfg.isWater;
      mesh.userData.sharedMat = true;
      grp.add(mesh);
      if (cfg.isWater) {
        t.waterMeshes.push(mesh);
        waterMeshes.push(mesh);
      }
    }

    /* ---- B. Roads, 3D Raised Sidewalks, Curbs, Bridges, Crosswalks, Intersections & Decals (D.r) ---- */
    const hasDEM = typeof window.groundHeight === 'function';
    const rawWays = [];
    const localNodeDeg = new Map();
    const nodeMaxW = new Map();
    const localNodeInfo = new Map();
    const localRoadGrid = new Map();
    const LCELL = 40;
    const lk = (ix, iz) => (ix + 2000) * 8192 + (iz + 2000);

    const registerNodeArm = (key, x, z, dx, dz, w, c, roadY, way) => {
      localNodeDeg.set(key, (localNodeDeg.get(key) || 0) + 1);
      if (w > (nodeMaxW.get(key) || 0)) nodeMaxW.set(key, w);
      let nd = localNodeInfo.get(key);
      if (!nd) {
        nd = { x, z, deg: 0, driveDeg: 0, maxW: 0, maxY: 0, arms: [] };
        localNodeInfo.set(key, nd);
      }
      nd.deg++;
      if (c <= 7) nd.driveDeg++;
      if (w > nd.maxW) nd.maxW = w;
      if (roadY > nd.maxY) nd.maxY = roadY;
      nd.arms.push({ w, c, dx, dz, way });
    };

    for (let ri = 0; ri < (D.r || []).length; ri++) {
      const r = D.r[ri];
      const c = r[0], w = r[1], fl = r[2], lay = r[3] || 0, rawP = r.slice(5);
      if (rawP.length < 4 || (fl & 4)) continue;
      const way = {
        n: r[4], c, w, fl, pts: rawP,
        kind: c <= 2 ? 'ring' : c <= 5 ? 'arterial' : 'street',
        drive: c <= 8 && c !== 10,
        oneway: !!(fl & 1),
        tile: t
      };
      addWay(t, way);
      const P = hasDEM ? resamplePolyline(rawP, 14) : rawP;
      const info = analyzePolyline(P);
      const isElevatedBridge = !!(fl & 2) && info.len > 28;
      const isShortBridge = !!(fl & 2) && info.len <= 28;
      if (isElevatedBridge) way.isBridge = true;
      rawWays.push({ way, c, w, fl, lay, P, rawP, info, isElevatedBridge, isShortBridge });

      if (c <= 8 && !isElevatedBridge) {
        const roadBaseY = 0.095 + lay * 0.03 + (10 - c) * 0.0018;
        const roadY = isShortBridge ? roadBaseY + 0.32 : roadBaseY;

        // Endpoint degree, max width & outgoing arm vectors for intersections, crosswalks & median openings
        const sDx = rawP[2] - rawP[0], sDz = rawP[3] - rawP[1];
        const sL = Math.hypot(sDx, sDz) || 1;
        const kStart = rawP[0] + ',' + rawP[1];
        registerNodeArm(kStart, rawP[0], rawP[1], sDx / sL, sDz / sL, w, c, roadY, way);

        const last = rawP.length - 2;
        const eDx = rawP[last - 2] - rawP[last], eDz = rawP[last - 1] - rawP[last + 1];
        const eL = Math.hypot(eDx, eDz) || 1;
        const kEnd = rawP[last] + ',' + rawP[last + 1];
        registerNodeArm(kEnd, rawP[last], rawP[last + 1], eDx / eL, eDz / eL, w, c, roadY, way);

        // Local road spatial hash for clean intersection sidewalk clipping & surfaceHeight road check
        const rawN = rawP.length / 2;
        for (let i = 0; i < rawN - 1; i++) {
          const ax = rawP[i * 2], az = rawP[i * 2 + 1], bx = rawP[i * 2 + 2], bz = rawP[i * 2 + 3];
          const rwHalf = w * 0.5;
          const hw = rwHalf + 0.65;
          const x0 = Math.floor((Math.min(ax, bx) - hw) / LCELL);
          const x1 = Math.floor((Math.max(ax, bx) + hw) / LCELL);
          const z0 = Math.floor((Math.min(az, bz) - hw) / LCELL);
          const z1 = Math.floor((Math.max(az, bz) + hw) / LCELL);
          const seg = { way, ax, az, bx, bz, hw, rwHalf };
          for (let ix = x0; ix <= x1; ix++) {
            for (let iz = z0; iz <= z1; iz++) {
              const key = lk(ix, iz);
              let arr = localRoadGrid.get(key);
              if (!arr) { arr = []; localRoadGrid.set(key, arr); }
              arr.push(seg);
            }
          }
        }
      }
    }
    t._roadGrid = localRoadGrid;
    if (_loadedRoadTiles.indexOf(t) < 0) _loadedRoadTiles.push(t);

    const isRealJunction = (nd) => {
      if (!nd || nd.driveDeg < 2) return false;
      if (nd.arms.length === 2) {
        const a0 = nd.arms[0], a1 = nd.arms[1];
        const dot = a0.dx * a1.dx + a0.dz * a1.dz;
        const sameBand = (a0.w >= 13) === (a1.w >= 13) && Math.abs(a0.w - a1.w) < 0.8;
        if (dot < -0.94 && sameBand) return false; // straight continuation split
      }
      return true;
    };

    const getCrossHalfW = (nd, selfWay, selfW) => {
      if (!nd) return selfW * 0.5;
      let otherMax = 0;
      for (let i = 0; i < nd.arms.length; i++) {
        const a = nd.arms[i];
        if (a.way !== selfWay && a.w > otherMax) otherMax = a.w;
      }
      return (otherMax > 0 ? otherMax : nd.maxW || selfW) * 0.5;
    };

    const insideOtherRoad = (px, pz, selfWay, extraMargin) => {
      const arr = localRoadGrid.get(lk(Math.floor(px / LCELL), Math.floor(pz / LCELL)));
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        if (s.way === selfWay) continue;
        const r = s.hw + (extraMargin || 0);
        if (distToSegSq(px, pz, s.ax, s.az, s.bx, s.bz) < r * r) return true;
      }
      return false;
    };

    const SW = newA(), CURB = newA(), TACTILE = newA(), R2 = newA(), R4 = newA(), RP = newA(), RF = newA();
    const INT = newA(), CW = newA(), DECALS = newA(), MED = newA(), BRIDGE = newA();
    const RAIL = newA(), WATER = newA();

    // Emit chamfered octagonal plain-asphalt intersection aprons (eliminates criss-crossing lane lines & z-fighting!)
    localNodeInfo.forEach((nd) => {
      if (!isRealJunction(nd)) return;
      // Pick widest driveable arm as primary orientation axis
      let primary = nd.arms[0];
      for (let i = 1; i < nd.arms.length; i++) {
        if (nd.arms[i].w > primary.w) primary = nd.arms[i];
      }
      const pdx = primary.dx, pdz = primary.dz;
      const pnx = -pdz, pnz = pdx;
      // Determine widest cross-street width (arms not collinear with primary)
      let crossW = 0;
      for (let i = 0; i < nd.arms.length; i++) {
        const a = nd.arms[i];
        if (a === primary) continue;
        const align = Math.abs(a.dx * pdx + a.dz * pdz);
        if (align < 0.85 && a.w > crossW) crossW = a.w;
      }
      if (crossW <= 0) crossW = nd.maxW * 0.85;

      let extL, extW;
      if (nd.arms.length === 2) {
        extL = nd.maxW * 0.5 + 0.65;
        extW = nd.maxW * 0.5 + 0.65;
      } else {
        extL = clamp(crossW * 0.5 + 1.35, nd.maxW * 0.42, crossW * 0.5 + 2.15);
        extW = nd.maxW * 0.5 + 0.55;
      }

      const ch = 0.58;
      const iy = nd.maxY + 0.012;
      const cx = nd.x, cz = nd.z;
      const localOct = [
        [ extL,       extW * ch],
        [ extL * ch,  extW],
        [-extL * ch,  extW],
        [-extL,       extW * ch],
        [-extL,      -extW * ch],
        [-extL * ch, -extW],
        [ extL * ch, -extW],
        [ extL,      -extW * ch]
      ];
      const cIdx = INT.pos.length / 3;
      INT.pos.push(cx, iy, cz);
      INT.nor.push(0, 1, 0);
      INT.uv.push(cx / 10.0, cz / 10.0);
      for (let k = 0; k < 8; k++) {
        const u = localOct[k][0], v = localOct[k][1];
        const vx = cx + pdx * u + pnx * v;
        const vz = cz + pdz * u + pnz * v;
        INT.pos.push(vx, iy, vz);
        INT.nor.push(0, 1, 0);
        INT.uv.push(vx / 10.0, vz / 10.0);
      }
      for (let k = 0; k < 8; k++) {
        pushTriUp(INT, cIdx, cIdx + 1 + k, cIdx + 1 + ((k + 1) % 8));
      }
    });

    for (let wi = 0; wi < rawWays.length; wi++) {
      const rw = rawWays[wi];
      const { way, c, w, lay, P, rawP, info, isElevatedBridge, isShortBridge } = rw;
      const roadBaseY = 0.095 + lay * 0.03 + (10 - c) * 0.0018;

      if (c >= 10) {
        pushRibbonY(RF, P, info, Math.max(0.85, w * 0.5), 0.075 + lay * 0.03, 6, 1, false);
        continue;
      }

      if (isElevatedBridge) {
        const bridgeH = 4.2 + Math.max(0, lay - 1) * 1.1;
        const rampLen = Math.min(24, info.len * 0.28);
        const yArr = new Float32Array(info.n);
        const yUnder = new Float32Array(info.n);
        for (let i = 0; i < info.n; i++) {
          const s = info.cum[i];
          const fromEnd = Math.min(s, info.len - s);
          const f = rampLen > 0.1 ? smoothstep(0, rampLen, fromEnd) : 1;
          yArr[i] = roadBaseY + bridgeH * f;
          yUnder[i] = Math.max(-0.05, yArr[i] - 0.65);
        }
        // Register exact world-Y bridge deck segments for City.getSurfaceHeight / window.surfaceHeight
        const bHw = w * 0.52;
        const gH = hasDEM ? window.groundHeight : null;
        for (let i = 0; i < info.n - 1; i++) {
          const bx0 = P[i * 2], bz0 = P[i * 2 + 1];
          const bx1 = P[i * 2 + 2], bz1 = P[i * 2 + 3];
          const by0 = yArr[i] + (gH ? gH(bx0, bz0) : 0);
          const by1 = yArr[i + 1] + (gH ? gH(bx1, bz1) : 0);
          const bSeg = {
            x0: bx0, z0: bz0, y0: by0,
            x1: bx1, z1: bz1, y1: by1,
            hw: bHw,
            minX: Math.min(bx0, bx1) - bHw,
            maxX: Math.max(bx0, bx1) + bHw,
            minZ: Math.min(bz0, bz1) - bHw,
            maxZ: Math.max(bz0, bz1) + bHw,
            tileKey: t.key
          };
          bridges.push(bSeg);
          t._bridges.push(bSeg);
        }
        const target = w >= 13 ? R4 : w >= 5 ? R2 : RP;
        pushRibbonY(target, P, info, w * 0.5, yArr, 16, 1, false);
        // Deck underside & side fascia walls
        pushRibbonY(BRIDGE, P, info, w * 0.5 + 0.35, yUnder, 8, 1, true);
        pushVerticalWallRibbon(BRIDGE, P, info, w * 0.5 + 0.35, yUnder, yArr, 1, 8);
        pushVerticalWallRibbon(BRIDGE, P, info, -(w * 0.5 + 0.35), yUnder, yArr, -1, 8);
        // Side jersey barrier parapets (outer wall, inner wall, top horizontal concrete cap & end-caps!)
        const yRail = new Float32Array(info.n);
        for (let i = 0; i < info.n; i++) yRail[i] = yArr[i] + 0.85;
        for (const side of [-1, 1]) {
          const off = side * (w * 0.5 + 0.18);
          const offOut = off + 0.16 * side;
          const offIn = off - 0.16 * side;
          pushVerticalWallRibbon(BRIDGE, P, info, offOut, yArr, yRail, side, 6);
          pushVerticalWallRibbon(BRIDGE, P, info, offIn, yArr, yRail, -side, 6);
          // Top horizontal concrete cap on elevated bridge jersey barrier
          pushOffsetRibbonY(BRIDGE, P, info, offIn, offOut, yRail, 6, 0.25);
          // Start & end barrier vertical caps
          for (const endEnd of [0, 1]) {
            const idxE = endEnd === 0 ? 0 : info.n - 1;
            const idxAdj = endEnd === 0 ? 1 : info.n - 2;
            const px = P[idxE * 2], pz = P[idxE * 2 + 1];
            const dEx = P[idxE * 2] - P[idxAdj * 2], dEz = P[idxE * 2 + 1] - P[idxAdj * 2 + 1];
            const dEl = Math.hypot(dEx, dEz) || 1;
            const enx = dEx / dEl, enz = dEz / dEl;
            const mA = offIn * info.mit[idxE], mB = offOut * info.mit[idxE];
            const ax = px + info.nx[idxE] * mA, az = pz + info.nz[idxE] * mA;
            const bx = px + info.nx[idxE] * mB, bz = pz + info.nz[idxE] * mB;
            const yb = yArr[idxE], yt = yRail[idxE];
            // Check cross to orient face outward along (enx, 0, enz)
            const crossDot = ((bz - az) * (yt - yb)) * enx + (-(bx - ax) * (yt - yb)) * enz;
            if (crossDot >= 0) {
              pushQuad(BRIDGE, ax, yb, az, bx, yb, bz, bx, yt, bz, ax, yt, az, enx, 0, enz, 0, 0, 0.3, 1, 1, 1, 1, 1, 1, 1, false);
            } else {
              pushQuad(BRIDGE, bx, yb, bz, ax, yb, az, ax, yt, az, bx, yt, bz, enx, 0, enz, 0, 0, 0.3, 1, 1, 1, 1, 1, 1, 1, false);
            }
          }
        }
        // Concrete support piers every ~20m where elevated
        let nextPier = 18;
        for (let i = 0; i < info.n - 1; i++) {
          const s0 = info.cum[i], s1 = info.cum[i + 1];
          while (nextPier <= s1 && nextPier < info.len - 12) {
            const frac = (nextPier - s0) / Math.max(0.01, s1 - s0);
            const px = P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * frac;
            const pz = P[i * 2 + 1] + (P[i * 2 + 3] - P[i * 2 + 1]) * frac;
            const py = yArr[i] + (yArr[i + 1] - yArr[i]) * frac;
            if (py > 1.8) {
              const dx = P[i * 2 + 2] - P[i * 2], dz = P[i * 2 + 3] - P[i * 2 + 1];
              const yaw = Math.atan2(dx, dz);
              // Pier cap beam across bridge underside
              pushBoxToA(BRIDGE, px, py - 0.95, pz, w + 0.4, 0.75, 1.4, yaw, 0.9, 0.9, 0.9, false, 4);
              // Twin columns for wide bridges, single thick pier for narrow
              if (w >= 11) {
                const lnx = -dz / (Math.hypot(dx, dz) || 1), lnz = dx / (Math.hypot(dx, dz) || 1);
                for (const ps of [-1, 1]) {
                  pushCylinderToA(BRIDGE, px + lnx * w * 0.28 * ps, -0.2, pz + lnz * w * 0.28 * ps, 0.65, 0.78, py - 0.9, 8, 1, 1, 1, false);
                }
              } else {
                pushCylinderToA(BRIDGE, px, -0.2, pz, 0.75, 0.92, py - 0.9, 8, 1, 1, 1, false);
              }
            }
            nextPier += 20;
          }
        }
        continue;
      }

      // Standard or short-arch road surface
      const roadY = isShortBridge ? roadBaseY + 0.32 : roadBaseY;
      const target = w >= 13 ? R4 : w >= 5 ? R2 : RP;
      pushRibbonY(target, P, info, w * 0.5, roadY, 16, 1, false);
      if (isShortBridge) {
        const sbTop = roadY + 0.75;
        for (const side of [-1, 1]) {
          const offIn = side * (w * 0.5 + 0.04);
          const offOut = side * (w * 0.5 + 0.36);
          pushVerticalWallRibbon(BRIDGE, P, info, offOut, 0.0, sbTop, side, 6);
          pushVerticalWallRibbon(BRIDGE, P, info, offIn, roadY, sbTop, -side, 6);
          pushOffsetRibbonY(BRIDGE, P, info, offIn, offOut, sbTop, 6, 0.25);
        }
      }

      // 3D Raised Sidewalks, Beveled Granite Curbs, Sealed Outer Skirts/End-Caps & Ankara Tactile Yellow Paving (3 <= c <= 9)
      if (c >= 3 && c <= 9 && !isShortBridge) {
        const swWidth = c <= 5 ? 3.2 : c <= 7 ? 2.4 : 1.7;
        const innerOff = w * 0.5;
        const bevelOff = innerOff + 0.03;
        const copingOff = innerOff + 0.16;
        const outerOff = innerOff + swWidth;
        const swY = 0.175 + lay * 0.025;
        const curbBevelY = swY - 0.016;
        const curbBot = 0.01;
        const hasTactile = (c >= 3 && c <= 6 && swWidth >= 1.8);
        const tactInOff = innerOff + 0.55;
        const tactOutOff = innerOff + 0.95; // 0.40m wide tactile strip
        const tactY = swY + 0.010;

        for (let i = 0; i < info.n - 1; i++) {
          const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
          const segLen = Math.hypot(bx - ax, bz - az);
          if (segLen < 0.8) continue;
          const steps = Math.max(1, Math.min(18, Math.ceil(segLen / 6.5)));
          const sdx = (bx - ax) / segLen, sdz = (bz - az) / segLen;
          const snx = -sdz, snz = sdx;
          const c0 = info.cum[i];

          for (const side of [-1, 1]) {
            const emitMask = new Uint8Array(steps);
            for (let k = 0; k < steps; k++) {
              const tm = (k + 0.5) / steps;
              const pmx = ax + (bx - ax) * tm, pmz = az + (bz - az) * tm;
              const midOff = innerOff + swWidth * 0.5;
              const testX = pmx + snx * side * midOff;
              const testZ = pmz + snz * side * midOff;
              if (insideOtherRoad(testX, testZ, way, 0.35)) continue;
              if (insideOtherRoad(pmx + snx * side * (innerOff + 0.15), pmz + snz * side * (innerOff + 0.15), way, 0.1)) continue;
              emitMask[k] = 1;
            }

            const sxn = snx * side, szn = snz * side;
            const bnx = -sxn * 0.7071, bnz = -szn * 0.7071;

            for (let k = 0; k < steps; k++) {
              if (!emitMask[k]) continue;
              const t0 = k / steps, t1 = (k + 1) / steps;
              const p0x = ax + (bx - ax) * t0, p0z = az + (bz - az) * t0;
              const p1x = ax + (bx - ax) * t1, p1z = az + (bz - az) * t1;

              const i0x = p0x + sxn * innerOff, i0z = p0z + szn * innerOff;
              const i1x = p1x + sxn * innerOff, i1z = p1z + szn * innerOff;
              const b0x = p0x + sxn * bevelOff, b0z = p0z + szn * bevelOff;
              const b1x = p1x + sxn * bevelOff, b1z = p1z + szn * bevelOff;
              const c0x = p0x + sxn * copingOff, c0z = p0z + szn * copingOff;
              const c1x = p1x + sxn * copingOff, c1z = p1z + szn * copingOff;
              const o0x = p0x + sxn * outerOff, o0z = p0z + szn * outerOff;
              const o1x = p1x + sxn * outerOff, o1z = p1z + szn * outerOff;

              const v0 = (c0 + segLen * t0) / 4.0, v1 = (c0 + segLen * t1) / 4.0;
              const paverSpan = (swWidth - 0.16) / 4.0;

              // 1. Raised interlocking sidewalk surface (starts cleanly behind 0.16m granite curb coping)
              if (side > 0) {
                pushQuad(SW, c0x, swY, c0z, o0x, swY, o0z, o1x, swY, o1z, c1x, swY, c1z, 0, 1, 0, 0, v0, paverSpan, v1, 1, 1, 1, 1, 1, 1, false);
              } else {
                pushQuad(SW, o0x, swY, o0z, c0x, swY, c0z, c1x, swY, c1z, o1x, swY, o1z, 0, 1, 0, 0, v0, paverSpan, v1, 1, 1, 1, 1, 1, 1, false);
              }

              // 2. Road-facing vertical granite curb skirt (full v = 0..0.90 gutter shadow -> dressed face)
              if (side > 0) {
                pushQuad(CURB, i1x, curbBot, i1z, i0x, curbBot, i0z, i0x, curbBevelY, i0z, i1x, curbBevelY, i1z, -snx, 0, -snz, v1, 0.0, v0, 0.90, 1, 1, 1, 1, 1, 1, false);
                // 3cm chamfered curb bevel edge (v = 0.90..0.96)
                pushQuad(CURB, i1x, curbBevelY, i1z, i0x, curbBevelY, i0z, b0x, swY, b0z, b1x, swY, b1z, bnx, 0.7071, bnz, v1, 0.90, v0, 0.96, 1, 1, 1, 1, 1, 1, false);
                // 0.16m granite curb coping top stone (U along road matches block joints, V=0.92..1.0 top highlight)
                pushQuad(CURB, c0x, swY, c0z, c1x, swY, c1z, b1x, swY, b1z, b0x, swY, b0z, 0, 1, 0, v0, 0.92, v1, 1.0, 1, 1, 1, 1, 1, 1, false);
                // Outer sidewalk drop-down skirt (swY -> 0.01) so sidewalks never float
                pushQuad(CURB, o0x, curbBot, o0z, o1x, curbBot, o1z, o1x, swY, o1z, o0x, swY, o0z, snx, 0, snz, v0, 0.0, v1, 1.0, 1, 1, 1, 1, 1, 1, false);
              } else {
                pushQuad(CURB, i0x, curbBot, i0z, i1x, curbBot, i1z, i1x, curbBevelY, i1z, i0x, curbBevelY, i0z, snx, 0, snz, v0, 0.0, v1, 0.90, 1, 1, 1, 1, 1, 1, false);
                pushQuad(CURB, i0x, curbBevelY, i0z, i1x, curbBevelY, i1z, b1x, swY, b1z, b0x, swY, b0z, bnx, 0.7071, bnz, v0, 0.90, v1, 0.96, 1, 1, 1, 1, 1, 1, false);
                pushQuad(CURB, b0x, swY, b0z, b1x, swY, b1z, c1x, swY, c1z, c0x, swY, c0z, 0, 1, 0, v0, 1.0, v1, 0.92, 1, 1, 1, 1, 1, 1, false);
                pushQuad(CURB, o1x, curbBot, o1z, o0x, curbBot, o0z, o0x, swY, o0z, o1x, swY, o1z, -snx, 0, -snz, v1, 0.0, v0, 1.0, 1, 1, 1, 1, 1, 1, false);
              }

              // 3. Sealed start & end sidewalk vertical end-caps where sidewalks clip at intersections
              if (k === 0 || !emitMask[k - 1]) {
                if (side > 0) {
                  pushQuad(CURB, i0x, curbBot, i0z, o0x, curbBot, o0z, o0x, swY, o0z, i0x, swY, i0z, -sdx, 0, -sdz, 0, 0, swWidth / 4.0, 1.0, 1, 1, 1, 1, 1, 1, false);
                } else {
                  pushQuad(CURB, o0x, curbBot, o0z, i0x, curbBot, i0z, i0x, swY, i0z, o0x, swY, o0z, -sdx, 0, -sdz, 0, 0, swWidth / 4.0, 1.0, 1, 1, 1, 1, 1, 1, false);
                }
              }
              if (k === steps - 1 || !emitMask[k + 1]) {
                if (side > 0) {
                  pushQuad(CURB, o1x, curbBot, o1z, i1x, curbBot, i1z, i1x, swY, i1z, o1x, swY, o1z, sdx, 0, sdz, 0, 0, swWidth / 4.0, 1.0, 1, 1, 1, 1, 1, 1, false);
                } else {
                  pushQuad(CURB, i1x, curbBot, i1z, o1x, curbBot, o1z, o1x, swY, o1z, i1x, swY, i1z, sdx, 0, sdz, 0, 0, swWidth / 4.0, 1.0, 1, 1, 1, 1, 1, 1, false);
                }
              }

              // 4. Authentic 0.40m Ankara yellow tactile blind-paving strip inset 0.55m from curb
              if (hasTactile) {
                const ti0x = p0x + sxn * tactInOff, ti0z = p0z + szn * tactInOff;
                const ti1x = p1x + sxn * tactInOff, ti1z = p1z + szn * tactInOff;
                const to0x = p0x + sxn * tactOutOff, to0z = p0z + szn * tactOutOff;
                const to1x = p1x + sxn * tactOutOff, to1z = p1z + szn * tactOutOff;
                const tv0 = (c0 + segLen * t0) / 0.40, tv1 = (c0 + segLen * t1) / 0.40;
                if (side > 0) {
                  pushQuad(TACTILE, ti0x, tactY, ti0z, to0x, tactY, to0z, to1x, tactY, to1z, ti1x, tactY, ti1z, 0, 1, 0, 0, tv0, 1, tv1, 1, 1, 1, 1, 1, 1, false);
                } else {
                  pushQuad(TACTILE, to0x, tactY, to0z, ti0x, tactY, ti0z, ti1x, tactY, ti1z, to1x, tactY, to1z, 0, 1, 0, 0, tv0, 1, tv1, 1, 1, 1, 1, 1, 1, false);
                }
              }
            }
          }
        }
      }

      // Optional thin raised center median strip on wide boulevards (c <= 3 && w >= 15) with sealed end-caps
      if (c <= 3 && w >= 15 && !isShortBridge && info.len > 36) {
        const medW = 1.15;
        const hmw = medW * 0.5;
        const mBot = roadY - 0.02, mTop = roadY + 0.16;
        const segCount = info.n - 1;
        const medMask = new Uint8Array(segCount);
        for (let i = 0; i < segCount; i++) {
          const s0 = info.cum[i], s1 = info.cum[i + 1];
          if (s1 < 10 || s0 > info.len - 10) continue;
          const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
          if (Math.hypot(bx - ax, bz - az) < 2) continue;
          if (insideOtherRoad((ax + bx) * 0.5, (az + bz) * 0.5, way, 2.0)) continue;
          medMask[i] = 1;
        }
        for (let i = 0; i < segCount; i++) {
          if (!medMask[i]) continue;
          const s0 = info.cum[i], s1 = info.cum[i + 1];
          const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
          const el = Math.hypot(bx - ax, bz - az);
          const sdx = (bx - ax) / el, sdz = (bz - az) / el;
          const nx = -sdz, nz = sdx;
          pushQuad(MED, ax - nx * hmw, mTop, az - nz * hmw, ax + nx * hmw, mTop, az + nz * hmw, bx + nx * hmw, mTop, bz + nz * hmw, bx - nx * hmw, mTop, bz - nz * hmw, 0, 1, 0, 0, s0 / 4, 1, s1 / 4, 1, 1, 1, 1, 1, 1, false);
          pushQuad(MED, ax + nx * hmw, mBot, az + nz * hmw, bx + nx * hmw, mBot, bz + nz * hmw, bx + nx * hmw, mTop, bz + nz * hmw, ax + nx * hmw, mTop, az + nz * hmw, nx, 0, nz, s0 / 4, 0, s1 / 4, 0.5, 1, 1, 1, 1, 1, 1, false);
          pushQuad(MED, bx - nx * hmw, mBot, bz - nz * hmw, ax - nx * hmw, mBot, az - nz * hmw, ax - nx * hmw, mTop, az - nz * hmw, bx - nx * hmw, mTop, bz - nz * hmw, -nx, 0, -nz, s1 / 4, 0, s0 / 4, 0.5, 1, 1, 1, 1, 1, 1, false);
          // Cap open start & end of raised median runs
          if (i === 0 || !medMask[i - 1]) {
            pushQuad(MED, ax - nx * hmw, mBot, az - nz * hmw, ax + nx * hmw, mBot, az + nz * hmw, ax + nx * hmw, mTop, az + nz * hmw, ax - nx * hmw, mTop, az - nz * hmw, -sdx, 0, -sdz, 0, 0, 0.35, 0.5, 1, 1, 1, 1, 1, 1, false);
          }
          if (i === segCount - 1 || !medMask[i + 1]) {
            pushQuad(MED, bx + nx * hmw, mBot, bz + nz * hmw, bx - nx * hmw, mBot, bz - nz * hmw, bx - nx * hmw, mTop, bz - nz * hmw, bx + nx * hmw, mTop, bz + nz * hmw, sdx, 0, sdz, 0, 0, 0.35, 0.5, 1, 1, 1, 1, 1, 1, false);
          }
        }
      }

      // Dynamic Zebra Crosswalks (Yaya Geçitleri), Stop Lines (Dur Çizgisi) & Lane Direction Arrows (Yön Okları)
      if (c >= 3 && c <= 6 && !isShortBridge && info.len >= 18) {
        const rawEndIdx = rawP.length / 2 - 1;
        const kStart = rawP[0] + ',' + rawP[1];
        const kEnd = rawP[rawP.length - 2] + ',' + rawP[rawP.length - 1];
        const ndStart = localNodeInfo.get(kStart);
        const ndEnd = localNodeInfo.get(kEnd);
        const cwY = roadY + 0.020;
        const stripeL = 2.9, stripeW = 0.48, pitch = 0.96;
        const span = Math.max(2.0, w - 1.3);
        const count = Math.floor(span / pitch);
        const startLat = -((count - 1) * pitch) * 0.5;

        const emitJunctionApproach = (endIdx, isStart, nd) => {
          const i0 = isStart ? 0 : endIdx - 1;
          const i1 = isStart ? 1 : endIdx;
          const ax = rawP[i0 * 2], az = rawP[i0 * 2 + 1], bx = rawP[i1 * 2], bz = rawP[i1 * 2 + 1];
          const el = Math.hypot(bx - ax, bz - az);
          const crossHalfW = getCrossHalfW(nd, way, w);
          const cwInset = Math.max(4.2, crossHalfW + 1.6);
          if (el < cwInset + 2.4) return;
          const dx = (bx - ax) / el * (isStart ? 1 : -1);
          const dz = (bz - az) / el * (isStart ? 1 : -1);
          const nx = -dz, nz = dx;
          const baseX = isStart ? ax : bx;
          const baseZ = isStart ? az : bz;
          const px = baseX + dx * cwInset;
          const pz = baseZ + dz * cwInset;

          // Zebra crosswalk stripes
          for (let q = 0; q < count; q++) {
            const lat = startLat + q * pitch;
            const cx = px + nx * lat, cz = pz + nz * lat;
            const hL = stripeL * 0.5, hW = stripeW * 0.5;
            const p0x = cx - dx * hL - nx * hW, p0z = cz - dz * hL - nz * hW;
            const p1x = cx - dx * hL + nx * hW, p1z = cz - dz * hL + nz * hW;
            const p2x = cx + dx * hL + nx * hW, p2z = cz + dz * hL + nz * hW;
            const p3x = cx + dx * hL - nx * hW, p3z = cz + dz * hL - nz * hW;
            pushOrientedQuad(CW, p0x, cwY, p0z, p1x, cwY, p1z, p2x, cwY, p2z, p3x, cwY, p3z, 0, 0, 1, 1, 1, 1, 1, false);
          }

          // Save crosswalk approach for sidewalk bollards in addTileDecoRealistic
          if (c <= 5 && t.crosswalkApproaches.length < 48) {
            t.crosswalkApproaches.push([px, pz, dx, dz, nx, nz, w]);
          }

          // Traffic approaching this junction travels along (-dx, -dz); right-hand side is (-nx, -nz)
          const hasApproach = !way.oneway || !isStart;
          if (!hasApproach) return;

          // Crisp white thermoplastic stop line (dur çizgisi) 1.35m behind crosswalk edge
          const stopDist = cwInset + stripeL * 0.5 + 1.35;
          if (el >= stopDist + 0.6) {
            const sx = baseX + dx * stopDist;
            const sz = baseZ + dz * stopDist;
            const lat0 = -w * 0.5 + 0.55;
            const lat1 = way.oneway ? (w * 0.5 - 0.55) : -0.25;
            if (lat1 - lat0 > 1.2) {
              const sLatMid = (lat0 + lat1) * 0.5;
              const sHalfW = (lat1 - lat0) * 0.5;
              const sHalfT = 0.22; // 0.44m crisp thermoplastic stop bar
              const scx = sx + nx * sLatMid, scz = sz + nz * sLatMid;
              const p0x = scx - dx * sHalfT - nx * sHalfW, p0z = scz - dz * sHalfT - nz * sHalfW;
              const p1x = scx - dx * sHalfT + nx * sHalfW, p1z = scz - dz * sHalfT + nz * sHalfW;
              const p2x = scx + dx * sHalfT + nx * sHalfW, p2z = scz + dz * sHalfT + nz * sHalfW;
              const p3x = scx + dx * sHalfT - nx * sHalfW, p3z = scz + dz * sHalfT - nz * sHalfW;
              pushOrientedQuad(CW, p0x, cwY, p0z, p1x, cwY, p1z, p2x, cwY, p2z, p3x, cwY, p3z, 0, 0, 1, 1, 1, 1, 1, false);
            }
          }

          // Batched lane direction arrows (yön okları) 9-12m before major junctions (c <= 5, w >= 7m)
          if (c <= 5 && w >= 7) {
            const arrowDist = clamp(cwInset + 6.4, 9.2, 13.5);
            if (el >= arrowDist + 2.4) {
              const acx = baseX + dx * arrowDist;
              const acz = baseZ + dz * arrowDist;
              const decalY = roadY + 0.024;
              const arrowLats = w >= 13
                ? (way.oneway ? [-w * 0.34, -w * 0.11, w * 0.11, w * 0.34] : [-w * 0.36, -w * 0.14])
                : (way.oneway ? [0] : [-w * 0.25]);
              for (let ai = 0; ai < arrowLats.length; ai++) {
                const lx = acx + nx * arrowLats[ai];
                const lz = acz + nz * arrowLats[ai];
                if (!insideOtherRoad(lx, lz, way, 0.5)) {
                  pushRoadDecalQuad(DECALS, lx, lz, decalY, -dx, -dz, 1.55, 3.6, 1, 1);
                }
              }
            }
          }
        };

        if (isRealJunction(ndStart)) emitJunctionApproach(rawEndIdx, true, ndStart);
        if (isRealJunction(ndEnd)) emitJunctionApproach(rawEndIdx, false, ndEnd);
      }

      // Batched Road Surface Realism Decals (Manhole Covers, Storm Drains & Asphalt Patches) on 3 <= c <= 7
      if (c >= 3 && c <= 7 && !isShortBridge && info.len >= 18) {
        const decalY = roadY + 0.024;
        const hSeed = hashInt(Math.round(P[0]) + wi * 13, Math.round(P[1]) - c * 29);

        // Helper to sample position & direction along polyline at arc length dist
        const sampleAlong = (dist) => {
          for (let i = 0; i < info.n - 1; i++) {
            const s0 = info.cum[i], s1 = info.cum[i + 1];
            if (dist >= s0 && dist <= s1 && s1 > s0 + 0.05) {
              const f = (dist - s0) / (s1 - s0);
              const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
              const el = s1 - s0;
              return {
                x: ax + (bx - ax) * f,
                z: az + (bz - az) * f,
                dx: (bx - ax) / el,
                dz: (bz - az) / el
              };
            }
          }
          return null;
        };

        // 1. Cast-iron Ankara manhole covers (ASKİ / ANKARA rögar kapağı) every ~42-58m
        const mhStep = 42 + (hSeed % 17);
        for (let s = 12 + (hSeed % 20); s < info.len - 10; s += mhStep) {
          const sp = sampleAlong(s);
          if (!sp) continue;
          const rnx = -sp.dz, rnz = sp.dx;
          const mhHash = hashInt(Math.round(sp.x), Math.round(sp.z));
          const sideSign = (mhHash & 1) ? 1 : -1;
          const lat = sideSign * clamp(w * 0.17, 0.7, 2.2);
          const mx = sp.x + rnx * lat, mz = sp.z + rnz * lat;
          if (!insideOtherRoad(mx, mz, way, 1.2)) {
            pushRoadDecalQuad(DECALS, mx, mz, decalY, sp.dx, sp.dz, 0.85, 0.85, 0, 0);
          }
        }

        // 2. Roadside storm drain grates (yağmur suyu ızgarası) tucked against curb gutter every ~32-44m
        const sdStep = 32 + ((hSeed >> 4) % 13);
        let sdIdx = 0;
        for (let s = 10 + ((hSeed >> 2) % 16); s < info.len - 9; s += sdStep, sdIdx++) {
          const sp = sampleAlong(s);
          if (!sp) continue;
          const rnx = -sp.dz, rnz = sp.dx;
          const gutterOff = Math.max(0.8, w * 0.5 - 0.34);
          const sides = w >= 11 ? [-1, 1] : [(sdIdx & 1) ? 1 : -1];
          for (let si = 0; si < sides.length; si++) {
            const side = sides[si];
            const gx = sp.x + rnx * side * gutterOff;
            const gz = sp.z + rnz * side * gutterOff;
            if (!insideOtherRoad(gx, gz, way, 1.0)) {
              pushRoadDecalQuad(DECALS, gx, gz, decalY, sp.dx, sp.dz, 0.55, 0.85, 1, 0);
            }
          }
        }

        // 3. Bitumen asphalt repair patches (asfalt yama) sparingly on secondary/older streets (4 <= c <= 7)
        if (c >= 4 && c <= 7 && info.len >= 30) {
          const ptStep = 64 + ((hSeed >> 8) % 38);
          for (let s = 18 + ((hSeed >> 6) % 24); s < info.len - 14; s += ptStep) {
            const sp = sampleAlong(s);
            if (!sp) continue;
            const pHash = hashInt(Math.round(sp.x * 2), Math.round(sp.z * 2));
            if ((pHash % 100) >= 44) continue; // sparingly scattered
            const rnx = -sp.dz, rnz = sp.dx;
            const patchW = Math.min(2.2, w * 0.42);
            const patchL = 3.0 + (pHash % 10) * 0.08;
            const sideSign = (pHash & 1) ? 1 : -1;
            const lat = sideSign * Math.max(0.2, w * 0.22 - patchW * 0.25);
            const px = sp.x + rnx * lat, pz = sp.z + rnz * lat;
            if (!insideOtherRoad(px, pz, way, 1.8)) {
              pushRoadDecalQuad(DECALS, px, pz, decalY, sp.dx, sp.dz, patchW, patchL, 0, 1);
            }
          }
        }
      }
    }

    const roadLayers = [
      [SW, M.sidewalk, -14, true, false],
      [CURB, M.curb, -13, true, false],
      [TACTILE, M.tactileYellow, -12, true, false],
      [RF, M.footpath, -11, true, false],
      [RP, M.roadPlain, -10, true, false],
      [R2, M.road2, -9, true, false],
      [R4, M.road4, -8, true, false],
      [INT, M.roadIntersection, -7, true, false],
      [CW, M.crosswalk, -6, true, false],
      [MED, M.median, -4, true, true],
      [BRIDGE, M.bridgeDeck, -4, true, true]
    ];
    for (let i = 0; i < roadLayers.length; i++) {
      const [A, matRef, ord, recv, cast] = roadLayers[i];
      if (!A.pos.length) continue;
      const m = new T.Mesh(geoFrom(T, A, true), matRef);
      m.renderOrder = ord;
      m.receiveShadow = recv;
      m.castShadow = cast;
      m.userData.sharedMat = true;
      grp.add(m);
      if (cast) t.shadowMeshes.push(m);
    }

    // Single batched road surface decals mesh placed in t.detailGroup (auto-culls > 900m, +1 draw call/tile!)
    if (DECALS.pos.length) {
      const dm = new T.Mesh(geoFrom(T, DECALS, true), M.roadDecal);
      dm.renderOrder = -5;
      dm.receiveShadow = true;
      dm.userData.sharedMat = true;
      t.detailGroup.add(dm);
    }

    /* ---- Railways & Streams (D.l) ---- */
    for (let li = 0; li < (D.l || []).length; li++) {
      const l = D.l[li];
      const k = l[0], rawLP = l.slice(1);
      if (k >= 10 && k < 20) continue; // underground tunnel
      if (rawLP.length < 4) continue;
      const P = hasDEM ? resamplePolyline(rawLP, 14) : rawLP;
      const info = analyzePolyline(P);
      if (k === 20) {
        pushRibbonY(WATER, P, info, 2.75, 0.048, 10, 1, false);
      } else if (k === 0 || k === 1 || k === 2) {
        const hw = k === 2 ? 1.3 : 2.1;
        pushRibbonY(RAIL, P, info, hw, 0.092, 4.0, 1, false);
      }
    }
    if (WATER.pos.length) {
      const wm = new T.Mesh(geoFrom(T, WATER, true), M.water);
      wm.renderOrder = -18;
      wm.userData.sharedMat = true;
      grp.add(wm);
      t.waterMeshes.push(wm);
      waterMeshes.push(wm);
    }
    if (RAIL.pos.length) {
      const rm = new T.Mesh(geoFrom(T, RAIL, true), M.rail);
      rm.renderOrder = -4;
      rm.receiveShadow = true;
      rm.userData.sharedMat = true;
      grp.add(rm);
    }

    /* ---- C. Architectural 3D Buildings (D.b) ---- */
    const buckets = {
      modern: newA(),
      apartman: newA(),
      historic: newA(),
      commercial: newA(),
      industrial: newA(),
      mosque: newA()
    };
    const ROOF_TILE = newA();
    const TRIM = newA();
    const RSG = [];
    for (let i = 0; i < t.ways.length; i++) {
      const w = t.ways[i];
      if (w.c <= 8 && !(w.fl & 6)) {
        const P = w.pts;
        for (let k = 0; k < P.length - 2; k += 2) RSG.push(P[k], P[k + 1], P[k + 2], P[k + 3]);
      }
    }

    const col = new T.Color();
    for (let bi = 0; bi < (D.b || []).length; bi++) {
      const b = D.b[bi];
      const rawH = b[0], cat = b[1];
      const P = b.slice(2), n0 = P.length / 2;
      if (n0 < 4) continue;

      let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
      for (let i = 0; i < n0; i++) {
        const px = P[i * 2], pz = P[i * 2 + 1];
        if (px < bx0) bx0 = px; if (px > bx1) bx1 = px;
        if (pz < bz0) bz0 = pz; if (pz > bz1) bz1 = pz;
      }

      // Road overlap suppression (exact match to original buildTile)
      let span = false;
      for (let k = 0; k < RSG.length && !span; k += 4) {
        const ax = RSG[k], az = RSG[k + 1], cx = RSG[k + 2], cz = RSG[k + 3];
        if (Math.max(ax, cx) < bx0 || Math.min(ax, cx) > bx1 || Math.max(az, cz) < bz0 || Math.min(az, cz) > bz1) continue;
        if (inPoly(ax + (cx - ax) * 0.25, az + (cz - az) * 0.25, P) ||
            inPoly(ax + (cx - ax) * 0.5,  az + (cz - az) * 0.5,  P) ||
            inPoly(ax + (cx - ax) * 0.75, az + (cz - az) * 0.75, P)) {
          span = true;
        }
      }
      if (span) continue;

      // Landmark SUPPRESS zone check (exact match to original buildTile)
      const bcx = (bx0 + bx1) * 0.5, bcz = (bz0 + bz1) * 0.5;
      let sup = false;
      for (let si = 0; si < SUPPRESS.length; si++) {
        const q = SUPPRESS[si];
        if (q.r ? (bcx - q.x) * (bcx - q.x) + (bcz - q.z) * (bcz - q.z) < q.r * q.r
                : (bcx > q.x0 && bcx < q.x1 && bcz > q.z0 && bcz < q.z1)) {
          sup = true; break;
        }
      }
      if (sup) continue;

      let ring = P.slice(0, (n0 - 1) * 2);
      let area = polyArea(ring);
      if (area < 0) {
        const rev = [];
        for (let i = ring.length / 2 - 1; i >= 0; i--) rev.push(ring[i * 2], ring[i * 2 + 1]);
        ring = rev;
        area = -area;
      }
      const n = ring.length / 2;
      if (n < 3 || area < 4) continue;

      const hv = hash2(ring[0], ring[1]);
      const dInfo = getDistrictInfo(DISTR, bcx, bcz);
      const h = estimateHeight(rawH, cat, area, dInfo.style, hv);
      const bucketName = pickBuildingBucket(cat, h, dInfo.style, hv);
      const B = buckets[bucketName];

      let pal = BPAL[cat] || BPAL[0];
      if (cat === 0 || cat === 6 || cat === 7) pal = STYLE_PAL[dInfo.style] || pal;
      col.setHex(pal[Math.floor(hv * pal.length) % pal.length]);
      if (bucketName === 'modern') col.lerp(new T.Color(0x9fb8cf), 0.35);

      const bnd = ringBounds(ring);

      // Extrude walls (from y = -0.15 so sidewalks never leave gaps underneath)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = ring[i * 2], az = ring[i * 2 + 1];
        const bx = ring[j * 2], bz = ring[j * 2 + 1];
        const el = Math.hypot(bx - ax, bz - az);
        if (el < 0.05) continue;
        const nx = (bz - az) / el, nz = -(bx - ax) / el;
        const base = B.pos.length / 3;
        B.pos.push(ax, -0.15, az, bx, -0.15, bz, bx, h, bz, ax, h, az);
        B.nor.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
        const kBot = 0.72;
        B.col.push(
          col.r * kBot, col.g * kBot, col.b * kBot,
          col.r * kBot, col.g * kBot, col.b * kBot,
          col.r, col.g, col.b,
          col.r, col.g, col.b
        );
        const u = Math.max(1, Math.round(el / 4.0));
        const v = Math.max(1, Math.round(h / 3.4));
        B.uv.push(0, 0, u, 0, u, v, 0, v);
        B.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }

      const [cx, cz] = polyCentroid(ring);
      const pts = [];
      for (let i = 0; i < n; i++) pts.push(new T.Vector2(ring[i * 2], ring[i * 2 + 1]));

      // Architectural roof & facade trim geometry
      const usePitchedRoof = (cat === 6 || (dInfo.style === 'old' && h <= 14 && cat !== 1 && cat !== 5 && cat !== 2))
        && n <= 12 && area >= 20 && area <= 900;

      if (usePitchedRoof) {
        pushPitchedRoof(ROOF_TILE, ring, h, area, bnd, cx, cz, true, !M.roofTile.userData.isFallback);
      } else {
        const roofTint = bucketName === 'industrial' ? 0.56 : 0.62;
        pushFlatRoofAndParapet(
          T, TRIM, ring, pts, h,
          col.r * roofTint, col.g * roofTint, col.b * roofTint,
          col.r * 0.88, col.g * 0.88, col.b * 0.88,
          roofTrimUsesCol,
          buildingDetail >= 2 && h >= 14 && n <= 12
        );
      }

      // Mosque domes & minarets on neighborhood OSM mosques (cat === 5)
      if (cat === 5 && area >= 80 && area <= 2600 && !usePitchedRoof) {
        const dRad = clamp(Math.min(bnd.w, bnd.d) * 0.34, 3.2, 11.0);
        pushDomeToA(TRIM, cx, h + 0.1, cz, dRad, 14, 7, 0.54, 0.64, 0.68, roofTrimUsesCol);
        // Corner minaret
        const mx = ring[0] + (cx - ring[0]) * 0.18, mz = ring[1] + (cz - ring[1]) * 0.18;
        const mh = h + 16 + hv * 8;
        pushCylinderToA(TRIM, mx, h, mz, 0.72, 1.0, mh - h, 8, 0.92, 0.89, 0.82, roofTrimUsesCol);
        pushCylinderToA(TRIM, mx, mh, mz, 0.08, 0.78, 4.8, 8, 0.45, 0.54, 0.58, roofTrimUsesCol);
      }

      // 3D Balcony / Cornice Ledges on mid/high-rise apartman & commercial
      if (buildingDetail >= 1 && !usePitchedRoof && h >= 12 && area >= 70 && n <= 10) {
        if (bucketName === 'apartman' || bucketName === 'historic') {
          const stepY = h >= 24 ? 6.8 : 3.4;
          let bands = 0;
          for (let y = 3.6; y < h - 2.0 && bands < (buildingDetail >= 2 ? 5 : 2); y += stepY, bands++) {
            pushLedgeBand(TRIM, ring, y, 0.52, 0.24, col.r * 0.93, col.g * 0.93, col.b * 0.93, roofTrimUsesCol);
          }
          // Crisp roof cornice lip
          pushLedgeBand(TRIM, ring, h - 0.18, 0.34, 0.26, col.r * 0.96, col.g * 0.96, col.b * 0.96, roofTrimUsesCol);
        } else if (bucketName === 'commercial' || bucketName === 'modern') {
          // Ground floor podium awning ledge + roofline cornice
          pushLedgeBand(TRIM, ring, 3.6, 0.72, 0.26, 0.78, 0.80, 0.82, roofTrimUsesCol);
          pushLedgeBand(TRIM, ring, h - 0.22, 0.42, 0.28, 0.84, 0.86, 0.88, roofTrimUsesCol);
        }
      }

      // Rooftop Mechanical Penthouses / HVAC & Water Tanks (h >= 16)
      if (buildingDetail >= 1 && !usePitchedRoof && h >= 16 && area >= 120 && cat !== 5) {
        const minSpan = Math.min(bnd.w, bnd.d);
        const pw = clamp(minSpan * (0.24 + hv * 0.12), 2.8, 7.5);
        const pd = clamp(minSpan * (0.20 + ((hv * 3.1) % 1) * 0.12), 2.4, 6.8);
        const ph = 2.6 + ((hv * 7.3) % 1) * 2.4;
        const yaw = Math.atan2(ring[3] - ring[1], ring[2] - ring[0]);
        pushBoxToA(TRIM, cx, h + ph * 0.5 - 0.1, cz, pw, ph, pd, yaw, 0.76, 0.75, 0.73, roofTrimUsesCol, 4);
        if (hv > 0.35 && minSpan >= 10) {
          // HVAC unit box
          pushBoxToA(TRIM, cx + (hv - 0.5) * 3.5, h + 0.65, cz - 2.0, 2.0, 1.3, 1.5, yaw, 0.66, 0.69, 0.72, roofTrimUsesCol, 2);
        }
        if (hv > 0.58 && minSpan >= 10) {
          // Classic Ankara rooftop cylindrical water tank
          pushCylinderToA(TRIM, cx - 2.4, h, cz + 2.0, 0.85, 0.85, 2.0, 8, 0.72, 0.74, 0.77, roofTrimUsesCol);
        }
      }

      addCollider({ t: 2, pts: ring, x0: bnd.x0, x1: bnd.x1, z0: bnd.z0, z1: bnd.z1, h }, t);
    }

    // Batch all building buckets into minimal draw calls
    const bEntries = [
      ['modern', M.modern],
      ['apartman', M.apartman],
      ['historic', M.historic],
      ['commercial', M.commercial],
      ['industrial', M.industrial],
      ['mosque', M.mosque]
    ];
    for (let i = 0; i < bEntries.length; i++) {
      const [key, matRef] = bEntries[i];
      if (!buckets[key].pos.length) continue;
      const bm = new T.Mesh(geoFrom(T, buckets[key], false), matRef);
      bm.castShadow = true;
      bm.receiveShadow = true;
      bm.userData.sharedMat = true;
      grp.add(bm);
      t.shadowMeshes.push(bm);
    }
    if (ROOF_TILE.pos.length) {
      const rtm = new T.Mesh(geoFrom(T, ROOF_TILE, !roofTileUsesCol), M.roofTile);
      rtm.castShadow = true;
      rtm.receiveShadow = true;
      rtm.userData.sharedMat = true;
      grp.add(rtm);
      t.shadowMeshes.push(rtm);
    }
    if (TRIM.pos.length) {
      const trm = new T.Mesh(geoFrom(T, TRIM, !roofTrimUsesCol), M.trim);
      trm.castShadow = true;
      trm.receiveShadow = true;
      trm.userData.sharedMat = true;
      grp.add(trm);
      t.shadowMeshes.push(trm);
    }

    scene.add(grp);
    t.state = 'built';
    liftGroupToDEM(T, grp);
    addTileDecoRealistic(t, ctx);
    liftGroupToDEM(T, grp);
  }

  /* ---- v3.0 Ankara DEM Terrain Elevation Lift for Tiles & Deco ---- */
  function liftGroupToDEM(T, rootObj) {
    if (!rootObj || typeof window.groundHeight !== 'function') return;
    const gH = window.groundHeight;
    const m = new T.Matrix4();
    const visit = (obj) => {
      if (!obj) return;
      if (!obj.userData) obj.userData = {};
      if (obj.userData._demLifted) return;
      if (obj.isInstancedMesh) {
        const cnt = obj.count || 0;
        for (let i = 0; i < cnt; i++) {
          obj.getMatrixAt(i, m);
          const dy = gH(m.elements[12], m.elements[14]);
          if (Math.abs(dy) > 1e-4) {
            m.elements[13] += dy;
            obj.setMatrixAt(i, m);
          }
        }
        obj.instanceMatrix.needsUpdate = true;
        obj.userData._demLifted = true;
        return;
      }
      if (obj !== rootObj && (Math.abs(obj.position.x) > 0.01 || Math.abs(obj.position.z) > 0.01)) {
        const dy = gH(obj.position.x, obj.position.z);
        if (Math.abs(dy) > 1e-4) obj.position.y += dy;
        obj.userData._demLifted = true;
        return;
      }
      if (obj.isMesh && obj.geometry && obj.geometry.attributes && obj.geometry.attributes.position && !obj.userData.sharedGeo) {
        const pos = obj.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
          const dy = gH(vx, vz);
          if (Math.abs(dy) > 1e-4) pos.setY(i, vy + dy);
        }
        pos.needsUpdate = true;
        obj.geometry.computeBoundingSphere();
        obj.userData._demLifted = true;
        return;
      }
      if (obj.children && obj.children.length) {
        for (let i = 0; i < obj.children.length; i++) visit(obj.children[i]);
      }
    };
    visit(rootObj);
  }

  /* ---- Exact Surface Height Query & Road Lane Clearance ---- */
  function isPointInsideRoad(x, z, pad, tile) {
    const p = pad || 0;
    const ix0 = Math.floor(x / 40), iz0 = Math.floor(z / 40);
    if (tile) {
      if (tile._roadGrid) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const key = (ix0 + dx + 2000) * 8192 + (iz0 + dz + 2000);
            const arr = tile._roadGrid.get(key);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const s = arr[i];
              if (s.way && !s.way.drive) continue;
              const hw = s.rwHalf !== undefined ? s.rwHalf : (s.way ? s.way.w * 0.5 : (s.hw - 0.65));
              const lim = hw + p;
              if (distToSegSq(x, z, s.ax, s.az, s.bx, s.bz) < lim * lim) return true;
            }
          }
        }
        return false;
      }
      if (tile.ways && tile.ways.length) {
        for (let wi = 0; wi < tile.ways.length; wi++) {
          const w = tile.ways[wi];
          if (!w.drive || w.isBridge) continue;
          const P = w.pts;
          const lim = w.w * 0.5 + p;
          const lim2 = lim * lim;
          for (let k = 0; k < P.length - 2; k += 2) {
            if (Math.abs(P[k] - x) > 85 && Math.abs(P[k + 2] - x) > 85) continue;
            if (distToSegSq(x, z, P[k], P[k + 1], P[k + 2], P[k + 3]) < lim2) return true;
          }
        }
      }
      return false;
    }
    for (let ti = 0; ti < _loadedRoadTiles.length; ti++) {
      const t = _loadedRoadTiles[ti];
      if (!t || !t._roadGrid) continue;
      if (Math.abs(x - t.cx) > 620 || Math.abs(z - t.cz) > 620) continue;
      if (isPointInsideRoad(x, z, p, t)) return true;
    }
    return false;
  }

  function isPointOnLoadedRoad(x, z) {
    if (_roadAtFn) {
      try { return !!_roadAtFn(x, z, 0.0); } catch (e) { /* fallback to tile road grid */ }
    }
    const ix = Math.floor(x / 40), iz = Math.floor(z / 40);
    const key = (ix + 2000) * 8192 + (iz + 2000);
    for (let ti = 0; ti < _loadedRoadTiles.length; ti++) {
      const t = _loadedRoadTiles[ti];
      if (!t || !t._roadGrid) continue;
      if (Math.abs(x - t.cx) > 600 || Math.abs(z - t.cz) > 600) continue;
      const arr = t._roadGrid.get(key);
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        const r = s.rwHalf || (s.hw - 0.65);
        if (distToSegSq(x, z, s.ax, s.az, s.bx, s.bz) <= r * r) return true;
      }
    }
    return false;
  }

  function getSurfaceHeight(x, z, isPedOrOpts, onRoadArg) {
    const gy = typeof window.groundHeight === 'function' ? window.groundHeight(x, z) : 0;

    // 1. Elevated Bridge Deck Check (fast AABB + segment distance interpolation)
    let bestBridgeY = -1e9;
    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      const dx = b.x1 - b.x0, dz = b.z1 - b.z0;
      const l2 = dx * dx + dz * dz;
      let tSeg = l2 > 1e-6 ? ((x - b.x0) * dx + (z - b.z0) * dz) / l2 : 0;
      if (tSeg < 0) tSeg = 0; else if (tSeg > 1) tSeg = 1;
      const ex = b.x0 + dx * tSeg - x, ez = b.z0 + dz * tSeg - z;
      if (ex * ex + ez * ez <= b.hw * b.hw) {
        const yDeck = b.y0 + (b.y1 - b.y0) * tSeg;
        if (yDeck > bestBridgeY) bestBridgeY = yDeck;
      }
    }
    if (bestBridgeY > gy + 0.5) return bestBridgeY + 0.02;

    // 2. Road vs Sidewalk Elevation Clearance
    let isPed = false;
    let onRoad = onRoadArg;
    if (isPedOrOpts && typeof isPedOrOpts === 'object') {
      isPed = !!isPedOrOpts.isPed;
      if (isPedOrOpts.onRoad !== undefined) onRoad = !!isPedOrOpts.onRoad;
    } else {
      isPed = !!isPedOrOpts;
    }
    if (!isPed) {
      // Vehicles sit cleanly on roadBaseY + intersection apron
      return gy + 0.115;
    }
    const crossingRoad = onRoad !== undefined ? !!onRoad : isPointOnLoadedRoad(x, z);
    return crossingRoad ? (gy + 0.12) : (gy + 0.18);
  }

  /* ==========================================================================
     2. Shared Deco Assets, Botanical Foliage, Turkish Signs & Traffic Lights
     ========================================================================== */
  let DECO = null;
  let TL_MATS = null;

  function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildDeciduousLeafTex(T) {
    return mkCanvasTex(T, 256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const r = seededRand(40219);

      // Helper to paint an organic lobed plane/oak leaf
      const drawLeaf = (cx, cy, len, wid, ang, colFill, colVein) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(ang);
        g.fillStyle = colFill;
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(len * 0.28, -wid * 0.85, len * 0.65, -wid * 0.68, len, 0);
        g.bezierCurveTo(len * 0.65, wid * 0.68, len * 0.28, wid * 0.85, 0, 0);
        g.closePath();
        g.fill();
        if (colVein) {
          g.strokeStyle = colVein;
          g.lineWidth = Math.max(0.9, wid * 0.09);
          g.beginPath();
          g.moveTo(len * 0.08, 0);
          g.lineTo(len * 0.86, 0);
          g.stroke();
        }
        g.restore();
      };

      // Subtle woody twigs fanning upward
      g.strokeStyle = '#5a432b';
      g.lineCap = 'round';
      const twigs = [
        [128, 224, 128, 124, 5.2],
        [128, 190, 74, 134, 3.8],
        [128, 186, 184, 132, 3.8],
        [128, 152, 86, 80, 2.8],
        [128, 148, 174, 82, 2.8],
        [128, 130, 128, 48, 2.4]
      ];
      for (let i = 0; i < twigs.length; i++) {
        const tw = twigs[i];
        g.lineWidth = tw[4];
        g.beginPath();
        g.moveTo(tw[0], tw[1]);
        g.quadraticCurveTo((tw[0] + tw[2]) * 0.5 + (r() - 0.5) * 14, (tw[1] + tw[3]) * 0.5, tw[2], tw[3]);
        g.stroke();
      }

      // Layer 1: deep volumetric interior shadow leaves (keeps mipmaps lush!)
      for (let i = 0; i < 42; i++) {
        const a = r() * TAU;
        const rad = Math.pow(r(), 0.72) * 74;
        const cx = 128 + Math.cos(a) * rad;
        const cy = 126 + Math.sin(a) * rad * 0.9;
        const len = 32 + r() * 24;
        const wid = 13 + r() * 10;
        const la = a + (r() - 0.5) * 1.4;
        const hue = 96 + r() * 22;
        const sat = 34 + r() * 16;
        const lit = 36 + r() * 12;
        drawLeaf(cx, cy, len, wid, la, `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${lit.toFixed(0)}%)`, null);
      }

      // Layer 2: rich mid-tone overlapping leaves with delicate midrib vein
      for (let i = 0; i < 46; i++) {
        const a = r() * TAU;
        const rad = Math.pow(r(), 0.65) * 90;
        const cx = 128 + Math.cos(a) * rad;
        const cy = 124 + Math.sin(a) * rad * 0.92;
        const len = 26 + r() * 20;
        const wid = 11 + r() * 8;
        const la = Math.atan2(cy - 140, cx - 128) + (r() - 0.5) * 1.3;
        const hue = 84 + r() * 22;
        const sat = 40 + r() * 16;
        const lit = 50 + r() * 13;
        drawLeaf(cx, cy, len, wid, la, `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${lit.toFixed(0)}%)`, `hsla(${(hue - 8).toFixed(0)},48%,70%,0.38)`);
      }

      // Layer 3: sunlit outer leaf tips (calibrated luminance for instanced color multiply)
      for (let i = 0; i < 30; i++) {
        const a = -Math.PI * 0.1 + r() * -Math.PI * 0.8 + (r() < 0.35 ? r() * TAU : 0);
        const rad = 28 + r() * 76;
        const cx = 128 + Math.cos(a) * rad;
        const cy = 118 + Math.sin(a) * rad * 0.88;
        const len = 20 + r() * 16;
        const wid = 8.5 + r() * 6.5;
        const la = Math.atan2(cy - 134, cx - 128) + (r() - 0.5) * 0.9;
        const hue = 72 + r() * 22;
        const sat = 44 + r() * 18;
        const lit = 64 + r() * 14;
        drawLeaf(cx, cy, len, wid, la, `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${lit.toFixed(0)}%)`, `hsla(68,55%,86%,0.42)`);
      }
    }, false, true);
  }

  function buildPineNeedleTex(T) {
    return mkCanvasTex(T, 256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const r = seededRand(88713);

      // Helper to draw a dense evergreen tuft of radiating pine needles
      const drawTuft = (cx, cy, baseAng, spread, count, lenMin, lenMax, hueBase, litBase) => {
        for (let i = 0; i < count; i++) {
          const ang = baseAng + (r() - 0.5) * spread;
          const len = lenMin + r() * (lenMax - lenMin);
          const wid = 2.6 + r() * 2.2;
          const hue = hueBase + (r() - 0.5) * 18;
          const sat = 30 + r() * 18;
          const lit = litBase + (r() - 0.5) * 14;
          g.save();
          g.translate(cx, cy);
          g.rotate(ang);
          g.fillStyle = `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${lit.toFixed(0)}%)`;
          g.beginPath();
          g.moveTo(0, -wid * 0.55);
          g.lineTo(len, 0);
          g.lineTo(0, wid * 0.55);
          g.closePath();
          g.fill();
          g.restore();
        }
      };

      // Central woody evergreen branchlet stems
      g.strokeStyle = '#4e3927';
      g.lineCap = 'round';
      const stems = [
        [128, 240, 128, 52, 5.0],
        [128, 210, 62, 148, 3.6],
        [128, 210, 194, 148, 3.6],
        [128, 162, 74, 96, 3.0],
        [128, 162, 182, 96, 3.0],
        [128, 118, 96, 62, 2.2],
        [128, 118, 160, 62, 2.2]
      ];
      for (let i = 0; i < stems.length; i++) {
        const st = stems[i];
        g.lineWidth = st[4];
        g.beginPath(); g.moveTo(st[0], st[1]); g.lineTo(st[2], st[3]); g.stroke();
      }

      // Layer 1: deep dense evergreen needle core (prevents see-through gaps & mipmap loss)
      const hubs = [
        [128, 188, -Math.PI * 0.5, 2.9, 44, 34, 62, 138, 34],
        [86,  166, -Math.PI * 0.72, 2.5, 36, 30, 56, 136, 36],
        [170, 166, -Math.PI * 0.28, 2.5, 36, 30, 56, 136, 36],
        [128, 134, -Math.PI * 0.5, 2.8, 42, 30, 56, 134, 38],
        [94,  112, -Math.PI * 0.68, 2.4, 32, 26, 48, 132, 42],
        [162, 112, -Math.PI * 0.32, 2.4, 32, 26, 48, 132, 42],
        [128, 84,  -Math.PI * 0.5, 2.6, 34, 24, 46, 128, 44]
      ];
      for (let i = 0; i < hubs.length; i++) {
        const hb = hubs[i];
        drawTuft(hb[0], hb[1], hb[2], hb[3], hb[4], hb[5], hb[6], hb[7], hb[8]);
      }

      // Layer 2: mid-emerald needle fans
      for (let i = 0; i < hubs.length; i++) {
        const hb = hubs[i];
        drawTuft(hb[0], hb[1] - 4, hb[2], hb[3] * 0.92, Math.floor(hb[4] * 0.72), hb[5] * 0.85, hb[6] * 0.92, hb[7] - 6, hb[8] + 15);
      }

      // Layer 3: bright sunlit evergreen tips
      const tips = [
        [68, 146, -Math.PI * 0.78, 1.9, 20],
        [188, 146, -Math.PI * 0.22, 1.9, 20],
        [80, 96, -Math.PI * 0.72, 1.9, 18],
        [176, 96, -Math.PI * 0.28, 1.9, 18],
        [128, 60, -Math.PI * 0.5, 2.1, 24],
        [128, 120, -Math.PI * 0.5, 2.3, 18]
      ];
      for (let i = 0; i < tips.length; i++) {
        const tp = tips[i];
        drawTuft(tp[0], tp[1], tp[2], tp[3], tp[4], 18, 36, 114, 62);
      }
    }, false, true);
  }

  function buildBarkTex(T) {
    return mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#5e4632'; g.fillRect(0, 0, w, h);
      const r = seededRand(12031);
      // Vertical bark ridges & dark furrows
      for (let x = 0; x < w; x += 4) {
        const shade = Math.floor((r() - 0.5) * 32);
        g.fillStyle = `rgb(${94 + shade},${70 + Math.floor(shade * 0.8)},${50 + Math.floor(shade * 0.65)})`;
        g.fillRect(x, 0, 3, h);
        if (r() < 0.65) {
          g.fillStyle = 'rgba(28,18,10,0.42)';
          g.fillRect(x + (r() < 0.5 ? 0 : 2), Math.floor(r() * h), 2, 18 + Math.floor(r() * 44));
        }
      }
      // Subtle Anatolian grey lichen flecks
      for (let i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(130,136,112,0.16)';
        g.fillRect(r() * w, r() * h, 4 + r() * 5, 3 + r() * 6);
      }
    }, true, true, 2, 2);
  }

  function buildTreeShadowTex(T) {
    return mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createRadialGradient(64, 64, 6, 64, 64, 60);
      gr.addColorStop(0.0, 'rgba(12,18,10,0.34)');
      gr.addColorStop(0.55, 'rgba(14,20,12,0.22)');
      gr.addColorStop(0.82, 'rgba(14,20,12,0.08)');
      gr.addColorStop(1.0, 'rgba(14,20,12,0.0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      // Soft dappled leaf gaps
      const r = seededRand(5521);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 14; i++) {
        const a = r() * TAU, rad = 14 + r() * 34;
        const dx = 64 + Math.cos(a) * rad, dy = 64 + Math.sin(a) * rad;
        const dg = g.createRadialGradient(dx, dy, 1, dx, dy, 6 + r() * 8);
        dg.addColorStop(0, 'rgba(0,0,0,0.35)');
        dg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = dg;
        g.beginPath(); g.arc(dx, dy, 14, 0, TAU); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }, false, false);
  }

  function buildTurkishShopSignAtlas(T) {
    // 512x512 = 2 columns x 4 rows (each sign 256x128)
    return mkCanvasTex(T, 512, 512, (g, w, h) => {
      g.fillStyle = '#20242a'; g.fillRect(0, 0, w, h);

      const frame = (x, y, bg, border) => {
        g.fillStyle = bg; g.fillRect(x, y, 256, 128);
        g.strokeStyle = border; g.lineWidth = 8;
        g.strokeRect(x + 4, y + 4, 248, 120);
        // Subtle lightbox inner sheen gradient
        const sheen = g.createLinearGradient(x, y, x, y + 128);
        sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
        sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
        g.fillStyle = sheen; g.fillRect(x + 8, y + 8, 240, 112);
      };

      // (0,0) ECZANE — iconic Turkish red-and-white E lightbox!
      frame(0, 0, '#ffffff', '#d7141e');
      g.fillStyle = '#d7141e'; g.fillRect(18, 20, 68, 88);
      g.fillStyle = '#ffffff'; g.font = 'bold 64px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('E', 52, 66);
      g.fillStyle = '#d7141e'; g.font = 'bold 34px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('ECZANE', 96, 56);
      g.fillStyle = '#333b45'; g.font = 'bold 14px system-ui, sans-serif';
      g.fillText('NÖBETÇİ • 7/24', 98, 86);

      // (1,0) FIRIN & PASTA
      frame(256, 0, '#4f2410', '#f4b740');
      g.fillStyle = '#f4b740';
      g.beginPath(); g.arc(298, 64, 22, 0.2, Math.PI * 1.85); g.fill();
      g.fillStyle = '#4f2410';
      g.beginPath(); g.arc(305, 58, 12, 0, TAU); g.fill();
      g.fillStyle = '#fff3d6'; g.font = 'bold 26px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('FIRIN & PASTA', 328, 55);
      g.fillStyle = '#f4b740'; g.font = 'bold 13px system-ui, sans-serif';
      g.fillText('SICAK EKMEK • POĞAÇA', 328, 84);

      // (0,1) KAFE & ÇAY
      frame(0, 128, '#174433', '#f2e4c8');
      // Tulip tea glass silhouette
      g.fillStyle = '#c85028';
      g.beginPath(); g.moveTo(32, 174); g.lineTo(54, 174); g.lineTo(50, 214); g.lineTo(36, 214); g.closePath(); g.fill();
      g.fillStyle = '#f2e4c8'; g.fillRect(28, 214, 30, 5);
      g.strokeStyle = 'rgba(255,245,220,0.7)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(39, 166); g.lineTo(39, 152); g.moveTo(48, 166); g.lineTo(48, 154); g.stroke();
      g.fillStyle = '#fff6e0'; g.font = 'bold 31px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('KAFE & ÇAY', 72, 182);
      g.fillStyle = '#d4c19a'; g.font = 'bold 13px system-ui, sans-serif';
      g.fillText('TÜRK KAHVESİ • TOST', 72, 212);

      // (1,1) MARKET
      frame(256, 128, '#0c4c90', '#f7ca24');
      g.fillStyle = '#f7ca24'; g.fillRect(264, 136, 240, 32);
      g.fillStyle = '#0c4c90'; g.font = 'bold 18px system-ui, sans-serif';
      g.textAlign = 'center'; g.fillText('SÜPER • 7/24 AÇIK', 384, 154);
      g.fillStyle = '#ffffff'; g.font = 'bold 42px system-ui, sans-serif';
      g.fillText('MARKET', 384, 206);

      // (0,2) BÜFE
      frame(0, 256, '#c83416', '#ffd633');
      g.fillStyle = '#ffd633'; g.font = 'bold 46px system-ui, sans-serif';
      g.textAlign = 'center'; g.fillText('BÜFE', 128, 305);
      g.fillStyle = '#fff5dc'; g.font = 'bold 16px system-ui, sans-serif';
      g.fillText('SİMİT • AYVALIK • ÇAY', 128, 344);

      // (1,2) OTOPARK
      frame(256, 256, '#0056a6', '#ffffff');
      g.fillStyle = '#ffffff'; g.fillRect(274, 276, 62, 88);
      g.fillStyle = '#0056a6'; g.font = 'bold 62px system-ui, sans-serif';
      g.textAlign = 'center'; g.fillText('P', 305, 323);
      g.fillStyle = '#ffffff'; g.font = 'bold 31px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('OTOPARK', 346, 312);
      g.fillStyle = '#cce4ff'; g.font = 'bold 14px system-ui, sans-serif';
      g.fillText('24 SAAT • AÇIK / KAPALI', 346, 340);

      // (0,3) BERBER
      frame(0, 384, '#1b212a', '#dfb15b');
      // Classic barber pole stripes
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 3 === 0 ? '#d82828' : i % 3 === 1 ? '#ffffff' : '#1864c4';
        g.fillRect(20, 398 + i * 16, 20, 14);
      }
      g.fillStyle = '#f2cb72'; g.font = 'bold 38px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('BERBER', 56, 439);
      g.fillStyle = '#d4d8de'; g.font = 'bold 13px system-ui, sans-serif';
      g.fillText('ERKEK KUAFÖRÜ', 58, 469);

      // (1,3) KİTAPÇI
      frame(256, 384, '#6d1828', '#f5e7ce');
      // Stylized open book
      g.fillStyle = '#f5e7ce';
      g.beginPath(); g.moveTo(298, 424); g.lineTo(276, 432); g.lineTo(276, 472); g.lineTo(298, 464); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(300, 424); g.lineTo(322, 432); g.lineTo(322, 472); g.lineTo(300, 464); g.closePath(); g.fill();
      g.fillStyle = '#fff3db'; g.font = 'bold 34px system-ui, sans-serif';
      g.textAlign = 'left'; g.fillText('KİTAPÇI', 336, 438);
      g.fillStyle = '#e8cfb0'; g.font = 'bold 13px system-ui, sans-serif';
      g.fillText('KİTAP • KIRTASİYE', 336, 468);
    }, false, true);
  }

  function buildGantryAtlasTex(T) {
    // 512x256 = 2 Turkish highway blue gantry banners stacked vertically
    return mkCanvasTex(T, 512, 256, (g, w, h) => {
      const drawPanel = (y0, cols, shield) => {
        g.fillStyle = '#004b93'; g.fillRect(0, y0, w, 128);
        // Subtle metallic panel vertical seams
        g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2;
        for (let x = 128; x < w; x += 128) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + 128); g.stroke(); }
        g.strokeStyle = '#f4f6f8'; g.lineWidth = 6;
        g.strokeRect(5, y0 + 5, w - 10, 118);

        // Route shield badge (Turkish yellow D-road / E-road)
        g.fillStyle = '#f7c927'; g.fillRect(w - 92, y0 + 16, 70, 26);
        g.fillStyle = '#11161c'; g.font = 'bold 16px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(shield, w - 57, y0 + 30);

        // Lane text labels + arrows
        g.fillStyle = '#ffffff';
        for (let i = 0; i < cols.length; i++) {
          const cx = cols[i].x;
          g.font = 'bold ' + (cols[i].sz || 22) + 'px system-ui, sans-serif';
          g.textAlign = 'center';
          g.fillText(cols[i].txt, cx, y0 + (cols[i].ty || 54));
          if (cols[i].arrow) {
            g.font = 'bold 34px system-ui, sans-serif';
            g.fillText(cols[i].arrow, cx, y0 + 96);
          }
        }
      };

      drawPanel(0, [
        { x: 76,  txt: 'KIZILAY', arrow: '←', sz: 22 },
        { x: 204, txt: 'ULUS',    arrow: '↑', sz: 24 },
        { x: 332, txt: 'ÇANKAYA', arrow: '→', sz: 22 },
        { x: 452, txt: 'ESKİŞEHİR\nYOLU'.split('\n')[0], arrow: '', sz: 14, ty: 72 }
      ], 'D200');
      g.fillStyle = '#d8ebff'; g.font = 'bold 13px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText('YOLU', 452, 92);

      drawPanel(128, [
        { x: 86,  txt: 'ANITKABİR',   arrow: '←', sz: 20 },
        { x: 222, txt: 'KIZILAY',     arrow: '↑', sz: 24 },
        { x: 364, txt: 'KAVAKLIDERE', arrow: '→', sz: 19 },
        { x: 462, txt: 'ATAKULE',     arrow: '',  sz: 13, ty: 82 }
      ], 'E89');
    }, false, true);
  }

  function buildGarageSignTex(T) {
    return mkCanvasTex(T, 512, 128, (g, w, h) => {
      g.fillStyle = '#0c4f2b'; g.fillRect(0, 0, w, h);
      // Hazard diagonal accents on left/right ends
      g.fillStyle = '#25e67d';
      for (let i = -2; i < 4; i++) {
        g.beginPath(); g.moveTo(0, i * 36); g.lineTo(38, i * 36 - 24); g.lineTo(38, i * 36 - 8); g.lineTo(0, i * 36 + 16); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(w, i * 36); g.lineTo(w - 38, i * 36 + 24); g.lineTo(w - 38, i * 36 + 8); g.lineTo(w, i * 36 - 16); g.closePath(); g.fill();
      }
      g.strokeStyle = '#3eff95'; g.lineWidth = 7; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#ffffff'; g.font = 'bold 42px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('TAMİR & BOYA', w * 0.5, 50);
      g.fillStyle = '#8dffc0'; g.font = 'bold 20px system-ui, sans-serif';
      g.fillText("PAY'N'SPRAY  •  7/24 OTO SERVİS", w * 0.5, 92);
    }, false, true);
  }

  function buildRadarSignTex(T) {
    return mkCanvasTex(T, 128, 128, (g, w, h) => {
      g.fillStyle = '#f8d22b'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#181c22'; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 52, 34, 0, TAU); g.fill();
      g.strokeStyle = '#d7141e'; g.lineWidth = 9; g.beginPath(); g.arc(64, 52, 34, 0, TAU); g.stroke();
      g.fillStyle = '#11151b'; g.font = 'bold 28px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('110', 64, 54);
      g.fillStyle = '#11151b'; g.font = 'bold 17px system-ui, sans-serif';
      g.fillText('EDS RADAR', 64, 106);
    }, false, true);
  }

  // Push a single angled leaf card (optionally curved 2-segment bowl) with spherical outward canopy normals
  function pushLeafCard(A, cx, cy, cz, w, h, rotY, tiltX, bow, nCenterY, nYMix) {
    const hw = w * 0.5, hh = h * 0.5;
    const cyr = Math.cos(rotY), syr = Math.sin(rotY);
    const ctx = Math.cos(tiltX), stx = Math.sin(tiltX);
    const cols = bow ? 2 : 1;
    const base = A.pos.length / 3;
    for (let j = 0; j <= 1; j++) {
      const v = j;
      const ly = (v - 0.5) * h;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const lx = (u - 0.5) * w;
        const lz = bow ? (1 - Math.abs(u - 0.5) * 2) * bow : 0;
        // Rotate around X (tilt), then around Y (yaw)
        const y1 = ly * ctx - lz * stx;
        const z1 = ly * stx + lz * ctx;
        const wx = cx + lx * cyr + z1 * syr;
        const wy = cy + y1;
        const wz = cz - lx * syr + z1 * cyr;
        A.pos.push(wx, wy, wz);
        // Outward spherical canopy normal blended upward for soft GTA V volumetric shading
        let nx = wx, ny = wy - nCenterY, nz = wz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        ny = ny * (1 - nYMix) + nYMix;
        const nl2 = Math.hypot(nx, ny, nz) || 1;
        A.nor.push(nx / nl2, ny / nl2, nz / nl2);
        A.uv.push(u, v);
      }
    }
    const stride = cols + 1;
    for (let i = 0; i < cols; i++) {
      const a = base + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      A.idx.push(a, b, d, a, d, c);
    }
  }

  function pushTaperedLeafCard(A, cx, cy, cz, wBot, wTop, h, rotY, tiltX, nCenterY, nYMix) {
    const hh = h * 0.5;
    const cyr = Math.cos(rotY), syr = Math.sin(rotY);
    const ctx = Math.cos(tiltX), stx = Math.sin(tiltX);
    const base = A.pos.length / 3;
    const corners = [
      [-wBot * 0.5, -hh, 0, 0],
      [ wBot * 0.5, -hh, 1, 0],
      [ wTop * 0.5,  hh, 1, 1],
      [-wTop * 0.5,  hh, 0, 1]
    ];
    for (let i = 0; i < 4; i++) {
      const [lx, ly, u, v] = corners[i];
      const y1 = ly * ctx;
      const z1 = ly * stx;
      const wx = cx + lx * cyr + z1 * syr;
      const wy = cy + y1;
      const wz = cz - lx * syr + z1 * cyr;
      A.pos.push(wx, wy, wz);
      let nx = wx, ny = wy - nCenterY, nz = wz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny = (ny / nl) * (1 - nYMix) + nYMix; nz /= nl;
      const nl2 = Math.hypot(nx, ny, nz) || 1;
      A.nor.push(nx / nl2, ny / nl2, nz / nl2);
      A.uv.push(u, v);
    }
    A.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function pushFlaredTrunkRing(A, rBot, rTop, y0, y1, seg, v0, v1) {
    const base = A.pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      A.pos.push(ca * rBot, y0, sa * rBot); A.nor.push(ca, 0.12, sa); A.uv.push(i / seg, v0);
      A.pos.push(ca * rTop, y1, sa * rTop); A.nor.push(ca, 0.08, sa); A.uv.push(i / seg, v1);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      A.idx.push(k, k + 3, k + 2, k, k + 1, k + 3);
    }
  }

  // Helper to append front (+Z) and back (-Z) crisp atlas-mapped shop sign faces in one merged BufferGeometry
  function pushShopSignFaces(A, cx, cy, cz, yaw, signIdx, w, h, d) {
    const col = signIdx & 1;
    const row = (signIdx >> 1) & 3;
    const pad = 0.008;
    const u0 = col * 0.5 + pad;
    const u1 = (col + 1) * 0.5 - pad;
    // flipY=true: canvas row 0 (top) maps to v 0.75..1.0
    const v0 = (3 - row) * 0.25 + pad;
    const v1 = (4 - row) * 0.25 - pad;

    const hx = w * 0.5, hy = h * 0.5, hz = d * 0.5;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const xf = (lx, ly, lz) => [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs];

    // +Z face (driver facing -Z reads Left->Right: u0 at -hx, u1 at +hx)
    const p0 = xf(-hx, -hy, hz), p1 = xf(hx, -hy, hz), p2 = xf(hx, hy, hz), p3 = xf(-hx, hy, hz);
    pushQuad(A, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
      sn, 0, cs, u0, v0, u1, v1, 1, 1, 1, 1, 1, 1, false);
    // -Z face (driver facing +Z reads Left->Right: u0 at +hx, u1 at -hx)
    const q0 = xf(hx, -hy, -hz), q1 = xf(-hx, -hy, -hz), q2 = xf(-hx, hy, -hz), q3 = xf(hx, hy, -hz);
    pushQuad(A, q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], q2[0], q2[1], q2[2], q3[0], q3[1], q3[2],
      -sn, 0, -cs, u0, v0, u1, v1, 1, 1, 1, 1, 1, 1, false);
  }

  function ensureDecoAssets(T) {
    if (DECO) return DECO;

    const decLeafTex = buildDeciduousLeafTex(T);
    const pineLeafTex = buildPineNeedleTex(T);
    const barkTex = buildBarkTex(T);
    const treeShadowTex = buildTreeShadowTex(T);
    const shopSignTex = buildTurkishShopSignAtlas(T);
    const gantryTex = buildGantryAtlasTex(T);
    const garageSignTex = buildGarageSignTex(T);
    const radarSignTex = buildRadarSignTex(T);

    // 1. Botanical Deciduous Oak/Plane Tree: multi-card volumetric crown (20 tris!) + flared bark trunk
    const dCrownA = newA();
    // 3 slightly bowed radial vertical leaf-cluster cards
    pushLeafCard(dCrownA, 0, 5.15, 0, 5.5, 4.5, 0,             0.12, 0.52, 4.8, 0.28);
    pushLeafCard(dCrownA, 0, 5.15, 0, 5.5, 4.5, TAU / 3,       0.12, 0.52, 4.8, 0.28);
    pushLeafCard(dCrownA, 0, 5.15, 0, 5.5, 4.5, (2 * TAU) / 3, 0.12, 0.52, 4.8, 0.28);
    // 3 wide angled upper dome cards (eliminate aerial/top-down flatness)
    pushLeafCard(dCrownA, 0, 5.65, 0, 5.1, 4.4, Math.PI / 6,   0.92, 0.0,  4.8, 0.36);
    pushLeafCard(dCrownA, 0, 5.65, 0, 5.1, 4.4, Math.PI * 5/6, 0.92, 0.0,  4.8, 0.36);
    pushLeafCard(dCrownA, 0, 5.65, 0, 5.1, 4.4, Math.PI * 3/2, 0.92, 0.0,  4.8, 0.36);
    // 1 upper crown cap umbrella card
    pushLeafCard(dCrownA, 0, 6.45, 0, 4.8, 4.4, 0.4,           1.44, 0.0,  4.8, 0.55);
    const decCrown = geoFrom(T, dCrownA, true);

    const dTrunkA = newA();
    pushFlaredTrunkRing(dTrunkA, 0.56, 0.32, -0.12, 0.85, 7, 0, 0.3);
    pushFlaredTrunkRing(dTrunkA, 0.32, 0.24, 0.85, 3.25, 7, 0.3, 1.3);
    pushFlaredTrunkRing(dTrunkA, 0.24, 0.16, 3.25, 4.65, 6, 1.3, 1.9);
    const decTrunk = geoFrom(T, dTrunkA, true);

    // 2. Anatolian Pine / Cypress Tree: crossed tapered core + 3 drooping needle bough whorls (24 tris!)
    const pCrownA = newA();
    pushTaperedLeafCard(pCrownA, 0, 5.85, 0, 4.6, 1.15, 7.0, 0,             0,    5.0, 0.25);
    pushTaperedLeafCard(pCrownA, 0, 5.85, 0, 4.6, 1.15, 7.0, TAU / 3,       0,    5.0, 0.25);
    pushTaperedLeafCard(pCrownA, 0, 5.85, 0, 4.6, 1.15, 7.0, (2 * TAU) / 3, 0,    5.0, 0.25);
    const boughTiers = [
      [3.75, 4.8, 2.3, 1.18, 0.1],
      [5.55, 3.7, 1.9, 1.12, 0.62],
      [7.35, 2.5, 1.4, 1.04, 1.15]
    ];
    for (let ti = 0; ti < boughTiers.length; ti++) {
      const [ty, bw, bh, tilt, off] = boughTiers[ti];
      for (let k = 0; k < 3; k++) {
        const ang = off + (k * TAU) / 3;
        pushLeafCard(pCrownA, 0, ty, 0, bw, bh, ang, tilt, 0.0, 5.0, 0.34);
      }
    }
    const pineCrown = geoFrom(T, pCrownA, true);

    const pTrunkA = newA();
    pushFlaredTrunkRing(pTrunkA, 0.42, 0.24, -0.12, 0.9, 6, 0, 0.35);
    pushFlaredTrunkRing(pTrunkA, 0.24, 0.14, 0.9, 5.8, 6, 0.35, 2.0);
    const pineTrunk = geoFrom(T, pTrunkA, true);

    // Ground canopy shadow disc (shared across all trees per tile at y = 0.04)
    const treeShadowGeo = new T.PlaneGeometry(5.8, 5.8);
    treeShadowGeo.rotateX(-Math.PI * 0.5);

    // Arched street lamp: pole + curved overhang arm merged
    const lpPole = new T.CylinderGeometry(0.10, 0.17, 7.2, 7); lpPole.translate(0, 3.6, 0);
    const lpBase = new T.CylinderGeometry(0.24, 0.28, 0.55, 8); lpBase.translate(0, 0.275, 0);
    const lpArm1 = new T.BoxGeometry(0.11, 0.11, 1.15); lpArm1.rotateX(-0.42); lpArm1.translate(0, 7.42, 0.50);
    const lpArm2 = new T.BoxGeometry(0.10, 0.09, 0.95); lpArm2.rotateX(-0.12); lpArm2.translate(0, 7.68, 1.42);
    const lampPole = mergeGeometriesSimple(T, [lpPole, lpBase, lpArm1, lpArm2]);
    const lampHead = new T.BoxGeometry(0.46, 0.16, 0.92);

    // Bus stop (EGO blue shelter)
    const bsCol1 = new T.BoxGeometry(0.12, 2.55, 0.12); bsCol1.translate(-1.85, 1.275, -0.7);
    const bsCol2 = new T.BoxGeometry(0.12, 2.55, 0.12); bsCol2.translate(1.85, 1.275, -0.7);
    const bsSignPole = new T.CylinderGeometry(0.05, 0.05, 2.9, 6); bsSignPole.translate(2.35, 1.45, 0.35);
    const busFrame = mergeGeometriesSimple(T, [bsCol1, bsCol2, bsSignPole]);
    const bsRoof = new T.BoxGeometry(4.1, 0.18, 1.85); bsRoof.translate(0, 2.62, -0.1);
    const bsSign = new T.CylinderGeometry(0.32, 0.32, 0.08, 12); bsSign.rotateX(Math.PI / 2); bsSign.translate(2.35, 2.92, 0.35);
    const busBlue = mergeGeometriesSimple(T, [bsRoof, bsSign]);
    const busGlass = new T.BoxGeometry(3.6, 2.05, 0.08); busGlass.translate(0, 1.32, -0.7);
    const busBench = new T.BoxGeometry(2.6, 0.12, 0.48); busBench.translate(0, 0.48, -0.35);

    // Park bench & trash bin
    const bnTop = new T.BoxGeometry(1.85, 0.1, 0.48); bnTop.translate(0, 0.46, 0);
    const bnBack = new T.BoxGeometry(1.85, 0.42, 0.08); bnBack.rotateX(-0.2); bnBack.translate(0, 0.78, -0.22);
    const benchWood = mergeGeometriesSimple(T, [bnTop, bnBack]);
    const bnL1 = new T.BoxGeometry(0.08, 0.46, 0.44); bnL1.translate(-0.78, 0.23, 0);
    const bnL2 = new T.BoxGeometry(0.08, 0.46, 0.44); bnL2.translate(0.78, 0.23, 0);
    const benchIron = mergeGeometriesSimple(T, [bnL1, bnL2]);
    const trashBin = new T.CylinderGeometry(0.24, 0.20, 0.85, 8); trashBin.translate(0, 0.425, 0);

    // Projecting Shop Sign Metal Cabinet Housing + Side Wall Arm
    const sBox = new T.BoxGeometry(1.72, 0.92, 0.17);
    const sArm = new T.BoxGeometry(0.75, 0.08, 0.08); sArm.translate(1.22, 0.34, 0);
    const sArm2 = new T.BoxGeometry(0.75, 0.08, 0.08); sArm2.translate(1.22, -0.34, 0);
    const shopSignFrame = mergeGeometriesSimple(T, [sBox, sArm, sArm2]);

    // Billboard monopole
    const bbPole = new T.CylinderGeometry(0.24, 0.32, 6.2, 8); bbPole.translate(0, 3.1, 0);
    const bbFrame = new T.BoxGeometry(6.6, 3.4, 0.35); bbFrame.translate(0, 7.6, 0);
    const billboardFrame = mergeGeometriesSimple(T, [bbPole, bbFrame]);
    const billboardFace = new T.PlaneGeometry(6.1, 3.0);

    // Traffic light geometry
    const tlPole = new T.CylinderGeometry(0.11, 0.14, 6.2, 7); tlPole.translate(0, 3.1, 0);
    const tlArm = new T.BoxGeometry(0.12, 0.12, 3.6); tlArm.translate(0, 6.0, 1.8);
    const tlBox = new T.BoxGeometry(0.46, 1.28, 0.22); tlBox.translate(0, 5.85, 3.5);
    const tlStructure = mergeGeometriesSimple(T, [tlPole, tlArm, tlBox]);
    const tlLens = new T.SphereGeometry(0.16, 8, 6);

    // Speed Camera (Hız Radarı / EDS) shared parts
    const rcPole = new T.CylinderGeometry(0.11, 0.15, 5.8, 7); rcPole.translate(0, 2.9, 0);
    const rcArm = new T.BoxGeometry(2.35, 0.12, 0.14); rcArm.translate(1.1, 5.55, 0);
    const rcHead = new T.BoxGeometry(0.76, 0.44, 0.56); rcHead.translate(2.15, 5.38, 0);
    const radarBody = mergeGeometriesSimple(T, [rcPole, rcArm, rcHead]);
    const radarBand = new T.CylinderGeometry(0.145, 0.155, 0.92, 8); radarBand.translate(0, 2.1, 0);
    const radarSignGeo = new T.PlaneGeometry(0.95, 0.95);
    const radarLensGeo = new T.BoxGeometry(0.28, 0.18, 0.08);

    // Pay'n'Spray Garage glowing ring & shared sign geometry
    const garageRingGeo = new T.RingGeometry(3.85, 4.75, 28);
    garageRingGeo.rotateX(-Math.PI * 0.5);
    const garageSignGeo = new T.PlaneGeometry(9.6, 2.15);

    // Ankara Sidewalk Bollard (kaldırım babası): sleek dark metallic post + reflective white/red upper safety collar
    const bollardA = newA();
    pushFlaredTrunkRing(bollardA, 0.095, 0.082, 0.00, 0.06, 8, 0.00, 0.08);
    pushFlaredTrunkRing(bollardA, 0.072, 0.068, 0.06, 0.76, 8, 0.08, 0.88);
    pushFlaredTrunkRing(bollardA, 0.068, 0.036, 0.76, 0.82, 8, 0.88, 0.96);
    pushFlaredTrunkRing(bollardA, 0.036, 0.004, 0.82, 0.84, 8, 0.96, 1.00);
    const bollardGeo = geoFrom(T, bollardA, true);

    const bollardTex = mkCanvasTex(T, 32, 64, (g, w, h) => {
      g.fillStyle = '#252930'; g.fillRect(0, 0, w, h);
      // Metallic highlight sheen down shaft
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(8, 0, 6, h);
      // Reflective red/white upper safety bands (canvas y=10..22 -> v=0.66..0.84)
      g.fillStyle = '#e22228'; g.fillRect(0, 10, w, 4);
      g.fillStyle = '#f6f8fa'; g.fillRect(0, 14, w, 5);
      g.fillStyle = '#e22228'; g.fillRect(0, 19, w, 4);
    }, false, true);
    const bollardEmTex = mkCanvasTex(T, 32, 64, (g, w, h) => {
      g.fillStyle = '#000000'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#cc1c22'; g.fillRect(0, 10, w, 4);
      g.fillStyle = '#eef4ff'; g.fillRect(0, 14, w, 5);
      g.fillStyle = '#cc1c22'; g.fillRect(0, 19, w, 4);
    }, false, true);

    // Kedi Gözü (Raised Road Reflector Stud): beveled trapezoidal cat's-eye
    const ceA = newA();
    const bx = 0.078, bz = 0.066, tx2 = 0.048, tz2 = 0.038, ch = 0.034;
    pushOrientedQuad(ceA, -tx2, ch, -tz2, -tx2, ch, tz2, tx2, ch, tz2, tx2, ch, -tz2, 0, 0, 1, 1, 1, 1, 1, false);
    pushOrientedQuad(ceA, -bx, 0, bz, bx, 0, bz, tx2, ch, tz2, -tx2, ch, tz2, 0, 0, 1, 1, 1, 1, 1, false);
    pushOrientedQuad(ceA, bx, 0, -bz, -bx, 0, -bz, -tx2, ch, -tz2, tx2, ch, -tz2, 0, 0, 1, 1, 1, 1, 1, false);
    pushOrientedQuad(ceA, bx, 0, bz, bx, 0, -bz, tx2, ch, -tz2, tx2, ch, tz2, 0, 0, 1, 1, 1, 1, 1, false);
    pushOrientedQuad(ceA, -bx, 0, -bz, -bx, 0, bz, -tx2, ch, tz2, -tx2, ch, -tz2, 0, 0, 1, 1, 1, 1, 1, false);
    const catEyeGeo = geoFrom(T, ceA, true);

    const tx = ensureFallbackTextures(T);

    // Dappled leaf-card shadow depth materials (Three.js r128 InstancedMesh cutout shadows!)
    const decDepthMat = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      map: decLeafTex,
      alphaTest: 0.42,
      side: T.DoubleSide
    });
    const pineDepthMat = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      map: pineLeafTex,
      alphaTest: 0.42,
      side: T.DoubleSide
    });
    decDepthMat.userData.sharedMat = pineDepthMat.userData.sharedMat = true;

    const shopSignMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: shopSignTex,
      roughness: 0.34,
      metalness: 0.08,
      emissive: new T.Color(0xfff2d6),
      emissiveMap: shopSignTex,
      emissiveIntensity: 0.28 + _lastNight * 2.15
    });
    const gantrySignMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: gantryTex,
      roughness: 0.40,
      metalness: 0.18,
      emissive: new T.Color(0xc4e6ff),
      emissiveMap: gantryTex,
      emissiveIntensity: 0.18 + _lastNight * 1.48
    });
    const garageSignMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: garageSignTex,
      roughness: 0.32,
      metalness: 0.12,
      emissive: new T.Color(0x6effb4),
      emissiveMap: garageSignTex,
      emissiveIntensity: 0.50 + _lastNight * 1.88
    });

    DECO = {
      decCrown, decTrunk, pineCrown, pineTrunk, treeShadowGeo,
      decDepthMat, pineDepthMat,
      lampPole, lampHead,
      busFrame, busBlue, busGlass, busBench,
      benchWood, benchIron, trashBin,
      shopSignFrame,
      billboardFrame, billboardFace,
      tlStructure, tlLens,
      radarBody, radarBand, radarSignGeo, radarLensGeo,
      garageRingGeo, garageSignGeo,
      bollardGeo, catEyeGeo,
      mats: {
        decCrown: new T.MeshStandardMaterial({
          color: 0xffffff,
          map: decLeafTex,
          alphaTest: 0.42,
          side: T.DoubleSide,
          roughness: 0.84,
          metalness: 0.0
        }),
        pineCrown: new T.MeshStandardMaterial({
          color: 0xffffff,
          map: pineLeafTex,
          alphaTest: 0.42,
          side: T.DoubleSide,
          roughness: 0.88,
          metalness: 0.0
        }),
        bark: new T.MeshStandardMaterial({
          color: 0xffffff,
          map: barkTex,
          roughness: 0.94,
          metalness: 0.0
        }),
        treeShadow: new T.MeshBasicMaterial({
          map: treeShadowTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -0.8,
          polygonOffsetUnits: -1.8
        }),
        pole: new T.MeshStandardMaterial({ color: 0x3b4047, roughness: 0.52, metalness: 0.65 }),
        galvSteel: new T.MeshStandardMaterial({ color: 0x7a838c, roughness: 0.42, metalness: 0.72 }),
        lampLed: new T.MeshBasicMaterial({ color: 0xfff3cb }),
        busBlue: new T.MeshStandardMaterial({ color: 0x0066b3, roughness: 0.38, metalness: 0.25 }),
        busGlass: new T.MeshStandardMaterial({ color: 0x8fb8d0, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 }),
        wood: new T.MeshStandardMaterial({ color: 0x8b5e34, roughness: 0.85, metalness: 0.0 }),
        bin: new T.MeshStandardMaterial({ color: 0x355240, roughness: 0.65, metalness: 0.3 }),
        shopSign: shopSignMat,
        gantrySign: gantrySignMat,
        garageSign: garageSignMat,
        garageGreen: new T.MeshStandardMaterial({ color: 0x107a42, roughness: 0.36, metalness: 0.28, emissive: 0x0e5e32, emissiveIntensity: 0.35 }),
        garageNeon: new T.MeshBasicMaterial({ color: 0x39ff8e }),
        radarWarn: new T.MeshStandardMaterial({ color: 0xf8c81c, roughness: 0.45, metalness: 0.2, emissive: 0x554200, emissiveIntensity: 0.15 }),
        radarSign: new T.MeshStandardMaterial({ color: 0xffffff, map: radarSignTex, roughness: 0.42, metalness: 0.1, side: T.DoubleSide, emissive: 0x332b00, emissiveMap: radarSignTex, emissiveIntensity: 0.22 }),
        billboard: new T.MeshStandardMaterial({ color: 0xffffff, map: tx.billboard, roughness: 0.42, metalness: 0.05, emissive: 0xdcecff, emissiveMap: tx.billboard, emissiveIntensity: 0.18 + _lastNight * 1.45 }),
        tlBody: new T.MeshStandardMaterial({ color: 0x202428, roughness: 0.55, metalness: 0.6 }),
        padDark: new T.MeshStandardMaterial({ color: 0x52565c, roughness: 0.9, metalness: 0.04 }),
        whiteTrim: new T.MeshStandardMaterial({ color: 0xe6e9ec, roughness: 0.48, metalness: 0.2 }),
        soffit: new T.MeshBasicMaterial({ color: 0xf0fff6 }),
        shutter: new T.MeshStandardMaterial({ color: 0x3b434d, roughness: 0.56, metalness: 0.58 }),
        bollard: new T.MeshStandardMaterial({
          color: 0xffffff,
          map: bollardTex,
          roughness: 0.36,
          metalness: 0.58,
          emissive: new T.Color(0xffffff),
          emissiveMap: bollardEmTex,
          emissiveIntensity: 0.14 + _lastNight * 0.78
        }),
        catEye: new T.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.16,
          metalness: 0.30,
          emissive: new T.Color(0xffc248),
          emissiveIntensity: 0.32 + _lastNight * 2.15
        })
      }
    };
    // Attach WebGL1+WebGL2 safe vertex canopy wind sway on deciduous & pine foliage
    const attachTreeWindShader = (mat, tag) => {
      mat.customProgramCacheKey = () => 'ankara_tree_wind_' + tag;
      mat.onBeforeCompile = (sh) => {
        const gfxU = window.AnkaraModules && window.AnkaraModules.Graphics && window.AnkaraModules.Graphics.sharedUniforms;
        sh.uniforms.uWindTime = (gfxU && gfxU.uTime) ? gfxU.uTime : _windUniforms.uTime;
        sh.uniforms.uWindStrength = (gfxU && gfxU.uWind) ? gfxU.uWind : _windUniforms.uWind;
        sh.vertexShader = 'uniform float uWindTime;\nuniform float uWindStrength;\n' +
          sh.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float ankCanopyH = clamp((transformed.y - 2.4) / 4.6, 0.0, 1.0);
            if (ankCanopyH > 0.001) {
              vec3 ankTreeSeed = vec3(0.0);
              #ifdef USE_INSTANCING
                ankTreeSeed = instanceMatrix[3].xyz;
              #endif
              float ankPhase = ankTreeSeed.x * 0.17 + ankTreeSeed.z * 0.23 + transformed.x * 0.42 + transformed.z * 0.42;
              float ankGust = sin(uWindTime * 1.45 + ankTreeSeed.x * 0.035 + ankTreeSeed.z * 0.028) * 0.5 + 0.5;
              float ankAmp = (0.08 + 0.24 * uWindStrength) * (0.65 + 0.55 * ankGust) * ankCanopyH * ankCanopyH;
              transformed.x += sin(uWindTime * 2.15 + ankPhase) * ankAmp;
              transformed.z += cos(uWindTime * 1.75 + ankPhase * 1.13) * ankAmp * 0.78;
              transformed.y += sin(uWindTime * 3.05 + ankPhase * 1.45) * ankAmp * 0.18;
            }`
          );
      };
    };
    attachTreeWindShader(DECO.mats.decCrown, 'dec');
    attachTreeWindShader(DECO.mats.pineCrown, 'pine');
    Object.values(DECO.mats).forEach(m => { m.userData.sharedMat = true; });
    return DECO;
  }

  /* ---- Turkish Blue Highway Overhead Gantry Builder ---- */
  function buildOverheadGantry(T, x, z, heading, roadWidth, variant, D, grp) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = heading;

    const spanHalf = roadWidth * 0.5 + 1.55;
    const spanW = spanHalf * 2;
    const clearH = 6.5;

    // Twin H-frame galvanized steel columns outside curbs
    for (const sx of [-1, 1]) {
      const col = new T.Mesh(new T.CylinderGeometry(0.24, 0.30, clearH + 2.35, 8), D.mats.galvSteel);
      col.position.set(sx * spanHalf, (clearH + 2.35) * 0.5, 0);
      col.userData.sharedMat = true;
      g.add(col);
      // Base concrete plinth collar
      const base = new T.Mesh(new T.BoxGeometry(0.95, 0.65, 0.95), D.mats.padDark);
      base.position.set(sx * spanHalf, 0.32, 0);
      base.userData.sharedMat = true;
      g.add(base);
    }

    // Horizontal overhead steel truss chords
    for (const ty of [clearH + 0.35, clearH + 1.85]) {
      const beam = new T.Mesh(new T.BoxGeometry(spanW + 0.4, 0.26, 0.28), D.mats.galvSteel);
      beam.position.set(0, ty, 0);
      beam.userData.sharedMat = true;
      g.add(beam);
    }

    // Double-sided wide Turkish blue directional gantry signboard
    const boardW = clamp(spanW * 0.84, 9.5, 16.5);
    const boardH = 2.25;
    const boardGeo = new T.PlaneGeometry(boardW, boardH);
    const uvAttr = boardGeo.attributes.uv;
    // Variant 0 = top half (v 0.5..1.0), Variant 1 = bottom half (v 0.0..0.5)
    const vMin = variant ? 0.01 : 0.51;
    const vMax = variant ? 0.49 : 0.99;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, uvAttr.getY(i) > 0.5 ? vMax : vMin);
    }
    uvAttr.needsUpdate = true;

    const backing = new T.Mesh(new T.BoxGeometry(boardW + 0.16, boardH + 0.16, 0.24), D.mats.galvSteel);
    backing.position.set(0, clearH + 1.12, 0);
    backing.userData.sharedMat = true;
    g.add(backing);

    const frontFace = new T.Mesh(boardGeo, D.mats.gantrySign);
    frontFace.position.set(0, clearH + 1.12, 0.14);
    frontFace.userData.sharedMat = true;
    const backFace = new T.Mesh(boardGeo, D.mats.gantrySign);
    backFace.position.set(0, clearH + 1.12, -0.14);
    backFace.rotation.y = Math.PI;
    backFace.userData.sharedGeo = backFace.userData.sharedMat = true;
    g.add(frontFace, backFace);

    grp.add(g);
  }

  /* ---- Ankara Sanayi / Pay'n'Spray Garage Builder ---- */
  function buildGarage(T, x, z, heading, name, tile, grp, D) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = heading;

    const add = (geo, mat, px, py, pz, cast) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(px, py, pz);
      o.castShadow = !!cast;
      o.receiveShadow = true;
      o.userData.sharedMat = true;
      g.add(o);
      return o;
    };

    // Concrete oil-stained apron pad
    add(new T.BoxGeometry(13.6, 0.14, 10.6), D.mats.padDark, 0, 0.07, 0, false);
    // Glowing green drive-in ground marker ring
    const ringMat = new T.MeshBasicMaterial({
      color: 0x2dff88, transparent: true, opacity: 0.72,
      side: T.DoubleSide, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1.2, polygonOffsetUnits: -2.5
    });
    const ring = new T.Mesh(D.garageRingGeo, ringMat);
    ring.position.set(0, 0.18, 0.6);
    ring.renderOrder = -3;
    ring.userData.sharedGeo = true;
    g.add(ring);

    // Steel canopy & glowing emerald fascia band (4.7m drive-through clearance!)
    add(new T.BoxGeometry(11.6, 0.5, 8.2), D.mats.whiteTrim, 0, 4.95, 0, true);
    add(new T.BoxGeometry(11.9, 0.78, 8.5), D.mats.garageGreen, 0, 5.45, 0, true);
    add(new T.BoxGeometry(12.0, 0.16, 8.6), D.mats.garageNeon, 0, 5.04, 0, false);
    // Soffit bay LED tubes
    add(new T.BoxGeometry(9.2, 0.07, 0.45), D.mats.soffit, 0, 4.66, -1.6, false);
    add(new T.BoxGeometry(9.2, 0.07, 0.45), D.mats.soffit, 0, 4.66, 1.8, false);

    // 4 Support columns
    for (const cx of [-5.2, 5.2]) {
      for (const cz of [-3.5, 3.5]) {
        add(new T.BoxGeometry(0.46, 4.75, 0.46), D.mats.garageGreen, cx, 2.38, cz, true);
        add(new T.BoxGeometry(0.54, 0.45, 0.54), D.mats.radarWarn, cx, 0.36, cz, false);
      }
    }

    // Back workshop wall + rolled-up shutter bay
    add(new T.BoxGeometry(11.2, 4.65, 0.8), D.mats.whiteTrim, 0, 2.4, -3.75, true);
    add(new T.BoxGeometry(6.8, 3.5, 0.18), D.mats.shutter, 0, 1.85, -3.28, false);
    // Glowing front & side Tamir & Boya fascia signage
    const signFront = new T.Mesh(D.garageSignGeo, D.mats.garageSign);
    signFront.position.set(0, 5.95, 4.28);
    signFront.userData.sharedGeo = signFront.userData.sharedMat = true;
    g.add(signFront);
    const signBack = new T.Mesh(D.garageSignGeo, D.mats.garageSign);
    signBack.position.set(0, 5.95, -4.28);
    signBack.rotation.y = Math.PI;
    signBack.userData.sharedGeo = signBack.userData.sharedMat = true;
    g.add(signBack);

    grp.add(g);
    const entry = { x, z, r: 10.5, heading, name: name || 'Tamir & Boya', tile, group: g, ring, ringMat };
    garages.push(entry);
    tile.garages.push(entry);
    landmarkAnim.garageRings.push(entry);
  }

  /* ---- Hız Radarı (Speed Camera / EDS) Builder ---- */
  function buildSpeedCamera(T, mastX, mastZ, roadX, roadZ, heading, side, tile, grp, D) {
    const g = new T.Group();
    g.position.set(mastX, 0.12, mastZ);
    // Local +X points inward across sidewalk over carriageway
    g.rotation.y = heading + (side > 0 ? 0 : Math.PI);

    const body = new T.Mesh(D.radarBody, D.mats.pole);
    body.userData.sharedGeo = body.userData.sharedMat = true;
    g.add(body);

    const band = new T.Mesh(D.radarBand, D.mats.radarWarn);
    band.userData.sharedGeo = band.userData.sharedMat = true;
    g.add(band);

    const signF = new T.Mesh(D.radarSignGeo, D.mats.radarSign);
    signF.position.set(0, 3.65, 0.19);
    signF.userData.sharedGeo = signF.userData.sharedMat = true;
    const signB = new T.Mesh(D.radarSignGeo, D.mats.radarSign);
    signB.position.set(0, 3.65, -0.19);
    signB.rotation.y = Math.PI;
    signB.userData.sharedGeo = signB.userData.sharedMat = true;
    g.add(signF, signB);

    // Individual lens material so flashing one camera won't flash the whole city!
    const lensMat = new T.MeshBasicMaterial({ color: 0x3b1010 });
    const l1 = new T.Mesh(D.radarLensGeo, lensMat);
    l1.position.set(2.15, 5.36, 0.28);
    l1.userData.sharedGeo = true;
    const l2 = new T.Mesh(D.radarLensGeo, lensMat);
    l2.position.set(2.15, 5.36, -0.28);
    l2.userData.sharedGeo = true;
    g.add(l1, l2);

    grp.add(g);
    const camObj = {
      x: roadX, z: roadZ, mastX, mastZ, heading,
      limitKmh: 110, r: 22, cooldown: 0, flash: 0,
      tile, group: g, lensMat
    };
    speedCameras.push(camObj);
    tile.speedCameras.push(camObj);
  }

  function ensureTrafficLightMats(T) {
    if (TL_MATS) return TL_MATS;
    // 4 phase slots: (offset 0/1) x (axis 0/1) => only 12 tiny materials across the whole city!
    TL_MATS = [];
    for (let slot = 0; slot < 4; slot++) {
      TL_MATS.push({
        red: new T.MeshBasicMaterial({ color: 0x330808 }),
        amber: new T.MeshBasicMaterial({ color: 0x332406 }),
        green: new T.MeshBasicMaterial({ color: 0x083312 }),
        state: 'red'
      });
    }
    return TL_MATS;
  }

  /* ---- Gas Station Builder ---- */
  function buildGasStation(T, x, z, heading, tile, grp, idx) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = heading;

    const brandRed = idx % 2 === 0;
    const fasciaColor = brandRed ? 0xc81e1e : 0x004a99;
    const accentColor = brandRed ? 0xffc824 : 0xff4032;

    const mPad = new T.MeshStandardMaterial({ color: 0x62656a, roughness: 0.88, metalness: 0.02 });
    const mWhite = new T.MeshStandardMaterial({ color: 0xedeff2, roughness: 0.45, metalness: 0.2 });
    const mFascia = new T.MeshStandardMaterial({ color: fasciaColor, roughness: 0.35, metalness: 0.25, emissive: fasciaColor, emissiveIntensity: 0.32 });
    const mAccent = new T.MeshStandardMaterial({ color: accentColor, roughness: 0.32, metalness: 0.2, emissive: accentColor, emissiveIntensity: 0.45 });
    const mDark = new T.MeshStandardMaterial({ color: 0x262a30, roughness: 0.6, metalness: 0.5 });
    const mGlass = new T.MeshStandardMaterial({ color: 0x7cb0d6, roughness: 0.14, metalness: 0.3, emissive: 0xffdea0, emissiveIntensity: 0.22 });
    const mSoffit = new T.MeshBasicMaterial({ color: 0xfff8e6 });

    const add = (geo, m, px, py, pz) => {
      const o = new T.Mesh(geo, m);
      o.position.set(px, py, pz);
      o.castShadow = py > 0.5;
      o.receiveShadow = true;
      g.add(o);
      return o;
    };

    // Concrete forecourt pad
    add(new T.BoxGeometry(20, 0.12, 14), mPad, 0, 0.06, 0);
    // Canopy + glowing red/yellow fascia band + soffit LED strips
    add(new T.BoxGeometry(15.2, 0.55, 9.6), mWhite, 0, 5.1, 0);
    add(new T.BoxGeometry(15.45, 0.65, 9.85), mFascia, 0, 5.45, 0);
    add(new T.BoxGeometry(15.55, 0.18, 9.95), mAccent, 0, 5.18, 0);
    add(new T.BoxGeometry(12.0, 0.08, 0.6), mSoffit, 0, 4.78, -2.0);
    add(new T.BoxGeometry(12.0, 0.08, 0.6), mSoffit, 0, 4.78, 2.0);
    // 4 Support Columns
    for (const cx of [-5.2, 5.2]) {
      for (const cz of [-2.9, 2.9]) {
        add(new T.CylinderGeometry(0.28, 0.32, 4.85, 8), mWhite, cx, 2.425, cz);
      }
    }
    // 2 Fuel Pump Islands & Dispensers
    for (const cz of [-1.8, 1.8]) {
      add(new T.BoxGeometry(7.2, 0.24, 1.35), mWhite, 0, 0.24, cz);
      for (const px of [-2.0, 2.0]) {
        add(new T.BoxGeometry(0.95, 1.95, 0.56), mWhite, px, 1.25, cz);
        add(new T.BoxGeometry(0.99, 0.55, 0.6), mFascia, px, 1.85, cz);
        add(new T.BoxGeometry(0.75, 0.36, 0.62), mDark, px, 1.3, cz);
      }
    }
    // Market Kiosk behind canopy
    add(new T.BoxGeometry(7.5, 3.2, 4.0), mWhite, 0, 1.65, -6.2);
    add(new T.BoxGeometry(7.7, 0.52, 4.2), mFascia, 0, 3.35, -6.2);
    add(new T.BoxGeometry(5.8, 1.9, 0.14), mGlass, 0, 1.45, -4.18);
    // Tall roadside price totem pylon
    add(new T.BoxGeometry(1.5, 7.6, 0.48), mDark, 8.6, 3.8, 5.2);
    add(new T.BoxGeometry(1.6, 1.8, 0.52), mFascia, 8.6, 6.6, 5.2);
    add(new T.BoxGeometry(1.62, 0.28, 0.54), mAccent, 8.6, 5.5, 5.2);
    add(new T.BoxGeometry(1.3, 0.35, 0.52), mSoffit, 8.6, 4.8, 5.2);
    add(new T.BoxGeometry(1.3, 0.35, 0.52), mSoffit, 8.6, 4.1, 5.2);

    grp.add(g);
    const entry = { x, z, r: 12.5, heading, brand: brandRed ? 'Ankara Petrol' : 'Başkent Yakıt', tile, group: g };
    gasStations.push(entry);
    tile.gasStations.push(entry);
  }

  /* ==========================================================================
     3. addTileDecoRealistic(t, ctx)
     ========================================================================== */
  function addTileDecoRealistic(t, ctx) {
    const T = ctx.T || window.THREE;
    const rand = ctx.rand || Math.random;
    const rr = ctx.rr || ((a, b) => a + (b - a) * rand());
    const pushOut = ctx.pushOut;
    const addCollider = ctx.addCollider;
    const wayPoint = ctx.wayPoint;
    const POOL_G = ctx.POOL_G;
    const POOLM = ctx.POOLM;
    const NIDX = ctx.NIDX;
    const qualityCfg = ctx.qualityCfg || {};
    const treeScale = clamp(qualityCfg.treeScale !== undefined ? qualityCfg.treeScale : 1.0, 0.35, 1.2);
    const maxTrees = clamp(Math.floor(680 * treeScale), 260, 750);

    const D = ensureDecoAssets(T);
    const sc = getScratch(T);
    const { m, q, e, v, s, c, wp } = sc;

    const spots = [];
    const baseTrees = t.trees || [];
    for (let i = 0; i < baseTrees.length; i++) spots.push([baseTrees[i][0], baseTrees[i][1], 0.058]);
    const lamps = [];
    const busStops = [];
    const billboards = [];
    const shopSigns = [];
    const gantries = [];
    const benches = (t.benchSpots || []).slice();

    // Dedicated LOD detail group (decals, bollards, kedi gözü, benches, trash bins, shop signs, tree shadow discs)
    let detailGrp = t.detailGroup;
    if (!detailGrp) {
      detailGrp = new T.Group();
      detailGrp.name = 'tileDetail_' + t.key;
      t.group.add(detailGrp);
      t.detailGroup = detailGrp;
    }

    const bollards = [];
    const catEyes = [];

    const tmp = { x: 0, z: 0 };
    const probe = { x: 0, z: 0 };

    // Collect roadside tree spots, lamps, EGO bus stops, billboards, shop signs & gantries
    let busCd = 0, bbCd = 0;
    for (let wi = 0; wi < t.ways.length; wi++) {
      const w = t.ways[wi];
      if (!w.drive || w.len < 30 || w.isBridge) continue;
      if (w.c >= 4 && w.c <= 7 && w.w >= 6) {
        for (let d = rr(8, 28); d < w.len - 8; d += rr(22, 36)) {
          for (const side of [-1, 1]) {
            if (rand() < 0.48) {
              wayPoint(w, d, 1, side * (w.w * 0.5 + 2.85), wp);
              spots.push([wp.x, wp.z, 0.188]);
            }
          }
        }
      }
      if (w.c >= 2 && w.c <= 5) {
        for (let d = 12, k = 0; d < w.len - 10; d += 40, k++) {
          const side = k % 2 ? 1 : -1;
          wayPoint(w, d, 1, side * (w.w * 0.5 + 0.72), wp);
          // Arm points inward over the carriageway (+Z local faces toward road)
          const yaw = wp.h + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          lamps.push([wp.x, wp.z, yaw, side, w.w * 0.5 + 0.72]);
        }
      }
      // Turkish Glowing Projecting Shopfront Signage (3 <= c <= 6) at y = 3.4m
      if (w.c >= 3 && w.c <= 6 && w.len >= 34 && shopSigns.length < 56) {
        const swW = w.c <= 5 ? 3.2 : 2.4;
        for (let d = 12; d < w.len - 10 && shopSigns.length < 56; d += 18 + Math.floor(rand() * 12)) {
          for (const side of [-1, 1]) {
            if (shopSigns.length >= 56 || rand() > 0.58) continue;
            // Confirm an adjacent commercial building facade exists before hanging a shop sign
            wayPoint(w, d, 1, side * (w.w * 0.5 + swW + 2.4), probe);
            const hasWall = pushOut ? pushOut(probe, 2.2) : false;
            if (!hasWall) continue;
            wayPoint(w, d, 1, side * (w.w * 0.5 + Math.max(1.35, swW - 0.85)), wp);
            tmp.x = wp.x; tmp.z = wp.z;
            if (pushOut && pushOut(tmp, 0.72)) continue;
            const yaw = wp.h + (side > 0 ? Math.PI : 0);
            // Boost iconic ECZANE frequency slightly (Turkish streets have one nearly every block!)
            const rPick = rand();
            const signIdx = rPick < 0.19 ? 0 : 1 + Math.floor(rand() * 7);
            shopSigns.push([wp.x, wp.z, yaw, signIdx]);
          }
        }
      }
      // Turkish Blue Highway Overhead Gantries (c <= 3 && w >= 14, sparse deterministic)
      if (w.c <= 3 && w.w >= 14 && w.len >= 68 && gantries.length < 2) {
        const gHash = hashInt(Math.round(w.pts[0]), Math.round(w.pts[1]));
        if ((gHash % 3) === 0 || (gantries.length === 0 && w.len >= 130)) {
          wayPoint(w, w.len * 0.5, 1, 0, wp);
          let farEnough = true;
          for (let gi = 0; gi < gantries.length; gi++) {
            const og = gantries[gi];
            if ((og[0] - wp.x) * (og[0] - wp.x) + (og[1] - wp.z) * (og[1] - wp.z) < 180 * 180) {
              farEnough = false; break;
            }
          }
          if (farEnough) gantries.push([wp.x, wp.z, wp.h, w.w, gHash & 1]);
        }
      }
      if (w.c >= 3 && w.c <= 5 && w.len > 65) {
        busCd -= w.len;
        if (busCd <= 0 && busStops.length < 7) {
          const side = rand() < 0.5 ? 1 : -1;
          wayPoint(w, w.len * (0.3 + rand() * 0.4), 1, side * (w.w * 0.5 + 1.85), wp);
          const yaw = wp.h + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          busStops.push([wp.x, wp.z, yaw]);
          busCd = 230;
        }
      }
      if (w.c <= 4 && w.len > 80) {
        bbCd -= w.len;
        if (bbCd <= 0 && billboards.length < 5) {
          const side = rand() < 0.5 ? 1 : -1;
          wayPoint(w, w.len * 0.5, 1, side * (w.w * 0.5 + 3.9), wp);
          billboards.push([wp.x, wp.z, wp.h + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)]);
          bbCd = 190;
        }
      }
      // Periodic Ankara sidewalk bollards along busy arterial curbs (3 <= c <= 5)
      if (w.c >= 3 && w.c <= 5 && w.len >= 32 && bollards.length < 220) {
        const bStep = w.c <= 4 ? 16 : 22;
        for (let d = 10; d < w.len - 10 && bollards.length < 220; d += bStep) {
          for (const side of [-1, 1]) {
            if (bollards.length >= 220) break;
            if (w.c === 5 && ((Math.floor(d) + (side > 0 ? 1 : 0)) & 1)) continue;
            wayPoint(w, d, 1, side * (w.w * 0.5 + 0.62), wp);
            bollards.push([wp.x, wp.z, wp.h]);
          }
        }
      }
      // Kedi Gözü (Raised Road Reflectors) every 14-18m along c <= 3 boulevard centerlines & highway edges
      if (w.c <= 3 && w.len >= 24 && catEyes.length < 440) {
        const ceStep = 16;
        const hasMed = (w.w >= 15 && w.len > 36);
        for (let d = 8; d < w.len - 8 && catEyes.length < 440; d += ceStep) {
          if (hasMed) {
            for (const side of [-1, 1]) {
              wayPoint(w, d, 1, side * 0.72, wp);
              catEyes.push([wp.x, wp.z, wp.h, 0xffb830]);
            }
          } else {
            wayPoint(w, d, 1, 0, wp);
            catEyes.push([wp.x, wp.z, wp.h, 0xffb830]);
          }
          // Highway / ring road crisp white edge reflectors
          if (w.c <= 2 && catEyes.length < 438) {
            const edgeOff = Math.max(2.0, w.w * 0.5 - 0.34);
            for (const side of [-1, 1]) {
              wayPoint(w, d, 1, side * edgeOff, wp);
              catEyes.push([wp.x, wp.z, wp.h, 0xf2f7ff]);
            }
          }
        }
      }
    }

    // Add protective Ankara sidewalk bollards flanking crosswalk approaches
    const cwApps = t.crosswalkApproaches || [];
    for (let ci = 0; ci < cwApps.length && bollards.length < 260; ci++) {
      const [cpx, cpz, cdx, cdz, cnx, cnz, cwW] = cwApps[ci];
      const yaw = Math.atan2(cdx, cdz);
      for (const side of [-1, 1]) {
        const curbLat = side * (cwW * 0.5 + 0.62);
        for (let bi = 0; bi < 3 && bollards.length < 260; bi++) {
          const along = 2.0 + bi * 1.75;
          bollards.push([cpx + cdx * along + cnx * curbLat, cpz + cdz * along + cnz * curbLat, yaw]);
        }
      }
    }

    // Filter spots against buildings/landmarks AND strictly outside ALL tile road lanes (pad = 1.1m)
    const decKeep = [];
    const pineKeep = [];
    let kept = 0;
    for (let i = 0; i < spots.length && kept < maxTrees; i++) {
      const p = spots[i];
      tmp.x = p[0]; tmp.z = p[1];
      if (pushOut && pushOut(tmp, 1.35)) continue;
      if (isPointInsideRoad(p[0], p[1], 1.1, t)) continue;
      if (hash2(p[0] + 13, p[1] - 7) < 0.3) pineKeep.push(p);
      else decKeep.push(p);
      kept++;
    }

    // Botanical Alpha-Mapped Deciduous Trees (InstancedMesh: flared bark trunk + multi-card leaf crown)
    const totalTrees = decKeep.length + pineKeep.length;
    const shadowDiscs = totalTrees ? new T.InstancedMesh(D.treeShadowGeo, D.mats.treeShadow, totalTrees) : null;
    let sdIdx = 0;

    if (decKeep.length) {
      const dCrown = new T.InstancedMesh(D.decCrown, D.mats.decCrown, decKeep.length);
      const dTrunk = new T.InstancedMesh(D.decTrunk, D.mats.bark, decKeep.length);
      dCrown.customDepthMaterial = D.decDepthMat;
      for (let i = 0; i < decKeep.length; i++) {
        const p = decKeep[i];
        const scv = rr(0.82, 1.34);
        const syv = scv * rr(0.92, 1.14);
        e.set(0, rand() * TAU, 0); q.setFromEuler(e);
        v.set(p[0], 0, p[1]); s.set(scv, syv, scv);
        m.compose(v, q, s);
        dCrown.setMatrixAt(i, m);
        dTrunk.setMatrixAt(i, m);
        if (addCollider) {
          addCollider({ t: 1, x: p[0], z: p[1], r: clamp(0.42 * scv, 0.32, 0.68), h: 7.5 * scv, kind: 'tree', tileKey: t.key }, t);
        }
        const autumn = rand() < 0.14;
        // High-luminance botanical multipliers so painted leaf texture keeps crisp sunlit depth!
        if (autumn) c.setHSL(rr(0.08, 0.14), rr(0.42, 0.62), rr(0.72, 0.88));
        else c.setHSL(rr(0.20, 0.31), rr(0.18, 0.34), rr(0.76, 0.96));
        dCrown.setColorAt(i, c);
        if (shadowDiscs) {
          v.set(p[0], p[2], p[1]); s.set(scv * 1.05, 1, scv * 1.05);
          m.compose(v, q, s);
          shadowDiscs.setMatrixAt(sdIdx++, m);
        }
      }
      dCrown.instanceMatrix.needsUpdate = true;
      dTrunk.instanceMatrix.needsUpdate = true;
      if (dCrown.instanceColor) dCrown.instanceColor.needsUpdate = true;
      dCrown.castShadow = true; dCrown.receiveShadow = true;
      dCrown.frustumCulled = false; dTrunk.frustumCulled = false;
      dCrown.userData.sharedGeo = dTrunk.userData.sharedGeo = true;
      dCrown.userData.sharedMat = dTrunk.userData.sharedMat = true;
      t.group.add(dCrown, dTrunk);
      t.shadowMeshes.push(dCrown);
    }

    // Botanical Anatolian Pine / Cypress Trees (InstancedMesh: flared bark trunk + needle-card crown)
    if (pineKeep.length) {
      const pCrown = new T.InstancedMesh(D.pineCrown, D.mats.pineCrown, pineKeep.length);
      const pTrunk = new T.InstancedMesh(D.pineTrunk, D.mats.bark, pineKeep.length);
      pCrown.customDepthMaterial = D.pineDepthMat;
      for (let i = 0; i < pineKeep.length; i++) {
        const p = pineKeep[i];
        const scv = rr(0.84, 1.38);
        const sxz = scv * 0.92;
        const syv = scv * rr(0.96, 1.24);
        e.set(0, rand() * TAU, 0); q.setFromEuler(e);
        v.set(p[0], 0, p[1]); s.set(sxz, syv, sxz);
        m.compose(v, q, s);
        pCrown.setMatrixAt(i, m);
        pTrunk.setMatrixAt(i, m);
        if (addCollider) {
          addCollider({ t: 1, x: p[0], z: p[1], r: clamp(0.42 * scv, 0.32, 0.68), h: 7.5 * scv, kind: 'tree', tileKey: t.key }, t);
        }
        c.setHSL(rr(0.32, 0.42), rr(0.14, 0.28), rr(0.70, 0.92));
        pCrown.setColorAt(i, c);
        if (shadowDiscs) {
          v.set(p[0], p[2], p[1]); s.set(sxz * 0.92, 1, sxz * 0.92);
          m.compose(v, q, s);
          shadowDiscs.setMatrixAt(sdIdx++, m);
        }
      }
      pCrown.instanceMatrix.needsUpdate = true;
      pTrunk.instanceMatrix.needsUpdate = true;
      if (pCrown.instanceColor) pCrown.instanceColor.needsUpdate = true;
      pCrown.castShadow = true; pCrown.receiveShadow = true;
      pCrown.frustumCulled = false; pTrunk.frustumCulled = false;
      pCrown.userData.sharedGeo = pTrunk.userData.sharedGeo = true;
      pCrown.userData.sharedMat = pTrunk.userData.sharedMat = true;
      t.group.add(pCrown, pTrunk);
      t.shadowMeshes.push(pCrown);
    }

    if (shadowDiscs && sdIdx > 0) {
      shadowDiscs.count = sdIdx;
      shadowDiscs.instanceMatrix.needsUpdate = true;
      shadowDiscs.frustumCulled = false;
      shadowDiscs.renderOrder = -3;
      shadowDiscs.userData.sharedGeo = shadowDiscs.userData.sharedMat = true;
      detailGrp.add(shadowDiscs);
    }

    // Modern Arched Street Lamps + LED Head + Night Ground Pools (strictly outside road lanes, pad = 0.55m)
    const lampKeep = [];
    for (let i = 0; i < lamps.length; i++) {
      const lx = lamps[i][0], lz = lamps[i][1];
      if (isPointInsideRoad(lx, lz, 0.55, t)) continue;
      tmp.x = lx; tmp.z = lz;
      if (!pushOut || !pushOut(tmp, 0.45)) lampKeep.push(lamps[i]);
    }
    if (lampKeep.length) {
      const lpMesh = new T.InstancedMesh(D.lampPole, D.mats.pole, lampKeep.length);
      const lhMesh = new T.InstancedMesh(D.lampHead, ctx.LAMPM || D.mats.lampLed, lampKeep.length);
      const pools = (POOL_G && POOLM) ? new T.InstancedMesh(POOL_G, POOLM, lampKeep.length) : null;
      s.set(1, 1, 1);
      for (let i = 0; i < lampKeep.length; i++) {
        const l = lampKeep[i];
        e.set(0, l[2], 0); q.setFromEuler(e);
        v.set(l[0], 0.14, l[1]); m.compose(v, q, s);
        lpMesh.setMatrixAt(i, m);
        const hx = l[0] + Math.sin(l[2]) * 1.85, hz = l[1] + Math.cos(l[2]) * 1.85;
        v.set(hx, 7.66, hz); m.compose(v, q, s);
        lhMesh.setMatrixAt(i, m);
        if (pools) {
          v.set(hx, 0.28, hz); m.compose(v, q.identity(), s);
          pools.setMatrixAt(i, m);
        }
        if (addCollider) {
          addCollider({
            t: 1, x: l[0], z: l[1], r: 0.26, h: 7.6, kind: 'pole',
            instMesh: lpMesh, headMesh: lhMesh, poolMesh: pools, instIdx: i, rotY: l[2], tileKey: t.key
          }, t);
        }
      }
      lpMesh.instanceMatrix.needsUpdate = true;
      lhMesh.instanceMatrix.needsUpdate = true;
      lpMesh.frustumCulled = lhMesh.frustumCulled = false;
      lpMesh.userData.sharedGeo = lhMesh.userData.sharedGeo = true;
      lpMesh.userData.sharedMat = lhMesh.userData.sharedMat = true;
      t.group.add(lpMesh, lhMesh);
      if (pools) {
        pools.instanceMatrix.needsUpdate = true;
        pools.frustumCulled = false; pools.renderOrder = -2;
        pools.userData.sharedGeo = pools.userData.sharedMat = true;
        t.group.add(pools);
      }
    }

    // EGO Bus Stops (InstancedMesh)
    const bsKeep = [];
    for (let i = 0; i < busStops.length; i++) {
      tmp.x = busStops[i][0]; tmp.z = busStops[i][1];
      if (!pushOut || !pushOut(tmp, 2.2)) bsKeep.push(busStops[i]);
    }
    if (bsKeep.length) {
      const mFrame = new T.InstancedMesh(D.busFrame, D.mats.pole, bsKeep.length);
      const mBlue = new T.InstancedMesh(D.busBlue, D.mats.busBlue, bsKeep.length);
      const mGlass = new T.InstancedMesh(D.busGlass, D.mats.busGlass, bsKeep.length);
      const mBench = new T.InstancedMesh(D.busBench, D.mats.wood, bsKeep.length);
      s.set(1, 1, 1);
      for (let i = 0; i < bsKeep.length; i++) {
        const b = bsKeep[i];
        e.set(0, b[2], 0); q.setFromEuler(e); v.set(b[0], 0.16, b[1]);
        m.compose(v, q, s);
        mFrame.setMatrixAt(i, m); mBlue.setMatrixAt(i, m); mGlass.setMatrixAt(i, m); mBench.setMatrixAt(i, m);
      }
      for (const om of [mFrame, mBlue, mGlass, mBench]) {
        om.frustumCulled = false; om.userData.sharedGeo = om.userData.sharedMat = true;
        t.group.add(om);
      }
    }

    // Park Benches & Trash Bins (InstancedMesh — inside detailGrp for 900m LOD culling!)
    const bnKeep = [];
    for (let i = 0; i < benches.length; i++) {
      tmp.x = benches[i][0]; tmp.z = benches[i][1];
      if (!pushOut || !pushOut(tmp, 1.0)) bnKeep.push(benches[i]);
    }
    if (bnKeep.length) {
      const mw = new T.InstancedMesh(D.benchWood, D.mats.wood, bnKeep.length);
      const mi = new T.InstancedMesh(D.benchIron, D.mats.pole, bnKeep.length);
      const mb = new T.InstancedMesh(D.trashBin, D.mats.bin, bnKeep.length);
      s.set(1, 1, 1);
      for (let i = 0; i < bnKeep.length; i++) {
        const b = bnKeep[i];
        e.set(0, b[2], 0); q.setFromEuler(e); v.set(b[0], 0.06, b[1]);
        m.compose(v, q, s); mw.setMatrixAt(i, m); mi.setMatrixAt(i, m);
        v.set(b[0] + Math.sin(b[2]) * 1.45, 0.06, b[1] + Math.cos(b[2]) * 1.45);
        m.compose(v, q, s); mb.setMatrixAt(i, m);
      }
      for (const om of [mw, mi, mb]) {
        om.frustumCulled = false; om.userData.sharedGeo = om.userData.sharedMat = true;
        detailGrp.add(om);
      }
    }

    // Projecting Glowing Turkish Shopfront Signage (InstancedMesh frames + 1 batched atlas face mesh, inside detailGrp!)
    if (shopSigns.length) {
      const sfMesh = new T.InstancedMesh(D.shopSignFrame, D.mats.pole, shopSigns.length);
      const signFaceA = newA();
      s.set(1, 1, 1);
      for (let i = 0; i < shopSigns.length; i++) {
        const sg = shopSigns[i];
        e.set(0, sg[2], 0); q.setFromEuler(e); v.set(sg[0], 3.4, sg[1]);
        m.compose(v, q, s);
        sfMesh.setMatrixAt(i, m);
        pushShopSignFaces(signFaceA, sg[0], 3.4, sg[1], sg[2], sg[3], 1.66, 0.86, 0.19);
      }
      sfMesh.instanceMatrix.needsUpdate = true;
      sfMesh.frustumCulled = false;
      sfMesh.userData.sharedGeo = sfMesh.userData.sharedMat = true;
      const sgMesh = new T.Mesh(geoFrom(T, signFaceA, true), D.mats.shopSign);
      sgMesh.userData.sharedMat = true;
      detailGrp.add(sfMesh, sgMesh);
    }

    // Turkish Blue Highway Overhead Gantries (visible past 900m)
    for (let gi = 0; gi < gantries.length; gi++) {
      const gn = gantries[gi];
      buildOverheadGantry(T, gn[0], gn[1], gn[2], gn[3], gn[4], D, t.group);
    }

    // Roadside Billboards (InstancedMesh frame + double-sided ad faces)
    const bbKeep = [];
    for (let i = 0; i < billboards.length; i++) {
      tmp.x = billboards[i][0]; tmp.z = billboards[i][1];
      if (!pushOut || !pushOut(tmp, 2.5)) bbKeep.push(billboards[i]);
    }
    if (bbKeep.length) {
      const bf = new T.InstancedMesh(D.billboardFrame, D.mats.pole, bbKeep.length);
      const ba = new T.InstancedMesh(D.billboardFace, D.mats.billboard, bbKeep.length * 2);
      s.set(1, 1, 1);
      for (let i = 0; i < bbKeep.length; i++) {
        const b = bbKeep[i];
        e.set(0, b[2], 0); q.setFromEuler(e); v.set(b[0], 0.14, b[1]);
        m.compose(v, q, s); bf.setMatrixAt(i, m);
        // Front face
        v.set(b[0] + Math.sin(b[2]) * 0.2, 7.74, b[1] + Math.cos(b[2]) * 0.2);
        m.compose(v, q, s); ba.setMatrixAt(i * 2, m);
        // Back face
        e.set(0, b[2] + Math.PI, 0); q.setFromEuler(e);
        v.set(b[0] - Math.sin(b[2]) * 0.2, 7.74, b[1] - Math.cos(b[2]) * 0.2);
        m.compose(v, q, s); ba.setMatrixAt(i * 2 + 1, m);
      }
      bf.frustumCulled = ba.frustumCulled = false;
      bf.userData.sharedGeo = ba.userData.sharedGeo = true;
      bf.userData.sharedMat = ba.userData.sharedMat = true;
      t.group.add(bf, ba);
    }

    // Instanced Ankara Sidewalk Bollards (kaldırım babası) — strictly outside road lanes (pad = 0.55m) + breakaway colliders
    if (bollards.length) {
      const bolKeep = [];
      for (let i = 0; i < bollards.length; i++) {
        const b = bollards[i];
        if (isPointInsideRoad(b[0], b[1], 0.55, t)) continue;
        tmp.x = b[0]; tmp.z = b[1];
        if (pushOut && pushOut(tmp, 0.35)) continue;
        bolKeep.push(b);
      }
      if (bolKeep.length) {
        const bolMesh = new T.InstancedMesh(D.bollardGeo, D.mats.bollard, bolKeep.length);
        s.set(1, 1, 1);
        for (let i = 0; i < bolKeep.length; i++) {
          const b = bolKeep[i];
          e.set(0, b[2], 0); q.setFromEuler(e);
          v.set(b[0], 0.175, b[1]);
          m.compose(v, q, s);
          bolMesh.setMatrixAt(i, m);
          if (addCollider) {
            addCollider({
              t: 1, x: b[0], z: b[1], r: 0.16, h: 0.9, kind: 'bollard',
              instMesh: bolMesh, instIdx: i, rotY: b[2], tileKey: t.key
            }, t);
          }
        }
        bolMesh.instanceMatrix.needsUpdate = true;
        bolMesh.frustumCulled = false;
        bolMesh.userData.sharedGeo = bolMesh.userData.sharedMat = true;
        detailGrp.add(bolMesh);
      }
    }

    // Instanced Kedi Gözü (Raised Road Reflectors) — 1 InstancedMesh in detailGrp!
    if (catEyes.length) {
      const ceMesh = new T.InstancedMesh(D.catEyeGeo, D.mats.catEye, catEyes.length);
      s.set(1, 1, 1);
      for (let i = 0; i < catEyes.length; i++) {
        const ce = catEyes[i];
        e.set(0, ce[2], 0); q.setFromEuler(e);
        v.set(ce[0], 0.105, ce[1]);
        m.compose(v, q, s);
        ceMesh.setMatrixAt(i, m);
        c.setHex(ce[3]);
        ceMesh.setColorAt(i, c);
      }
      ceMesh.instanceMatrix.needsUpdate = true;
      if (ceMesh.instanceColor) ceMesh.instanceColor.needsUpdate = true;
      ceMesh.frustumCulled = false;
      ceMesh.renderOrder = -4;
      ceMesh.userData.sharedGeo = ceMesh.userData.sharedMat = true;
      detailGrp.add(ceMesh);
    }

    // Working Traffic Lights at Major Intersections (>= 3 driveable ways, >= 70m apart)
    const tlMats = ensureTrafficLightMats(T);
    const nodeSeen = new Set();
    let tlAdded = 0;
    for (let wi = 0; wi < t.ways.length && tlAdded < 14; wi++) {
      const w = t.ways[wi];
      if (!w.drive || w.c > 5 || w.isBridge) continue;
      const P = w.pts, n = P.length / 2;
      for (const endIdx of [0, n - 1]) {
        if (tlAdded >= 14) break;
        const x = P[endIdx * 2], z = P[endIdx * 2 + 1];
        const key = x + ',' + z;
        if (nodeSeen.has(key)) continue;
        nodeSeen.add(key);

        const list = NIDX ? NIDX.get(key) : null;
        if (!list || list.length < 3) continue;

        let tooClose = false;
        for (let ti = 0; ti < trafficLights.length; ti++) {
          const ex = trafficLights[ti];
          if ((ex.x - x) * (ex.x - x) + (ex.z - z) * (ex.z - z) < 70 * 70) { tooClose = true; break; }
        }
        if (tooClose) continue;

        // Primary axis heading from the first arterial way at node
        const adj = endIdx === 0 ? 1 : n - 2;
        const h0 = Math.atan2(P[adj * 2] - x, P[adj * 2 + 1] - z);
        const phaseBit = (hashInt(Math.round(x), Math.round(z)) & 1);

        // Two poles guarding the two orthogonal axes of the intersection (verified outside road lanes, pad = 0.55m)
        for (let axis = 0; axis < 2; axis++) {
          const axisYaw = h0 + axis * (Math.PI * 0.5);
          const slot = (phaseBit << 1) | axis;
          const sm = tlMats[slot];
          const diagAng = axisYaw + Math.PI * 0.72;
          let offDist = w.w * 0.5 + 2.2;
          let px = x + Math.sin(diagAng) * offDist;
          let pz = z + Math.cos(diagAng) * offDist;
          if (isPointInsideRoad(px, pz, 0.55, t)) {
            offDist += 2.6;
            px = x + Math.sin(diagAng) * offDist;
            pz = z + Math.cos(diagAng) * offDist;
          }
          if (isPointInsideRoad(px, pz, 0.55, t)) continue;
          tmp.x = px; tmp.z = pz;
          if (pushOut && pushOut(tmp, 0.42)) continue;

          const poleGrp = new T.Group();
          poleGrp.position.set(px, 0.14, pz);
          poleGrp.rotation.y = axisYaw - Math.PI * 0.5;
          const body = new T.Mesh(D.tlStructure, D.mats.tlBody);
          body.userData.sharedGeo = body.userData.sharedMat = true;
          poleGrp.add(body);
          const rLens = new T.Mesh(D.tlLens, sm.red); rLens.position.set(0, 6.22, 3.5);
          const aLens = new T.Mesh(D.tlLens, sm.amber); aLens.position.set(0, 5.85, 3.5);
          const gLens = new T.Mesh(D.tlLens, sm.green); gLens.position.set(0, 5.48, 3.5);
          rLens.userData.sharedGeo = aLens.userData.sharedGeo = gLens.userData.sharedGeo = true;
          rLens.userData.sharedMat = aLens.userData.sharedMat = gLens.userData.sharedMat = true;
          poleGrp.add(rLens, aLens, gLens);
          t.group.add(poleGrp);

          if (addCollider) {
            addCollider({
              t: 1, x: px, z: pz, r: 0.28, h: 6.2, kind: 'pole',
              group: poleGrp, rotY: axisYaw - Math.PI * 0.5, tileKey: t.key
            }, t);
          }

          const tlObj = { x, z, heading: axisYaw, slot, r: 16, state: sm.state, tile: t, group: poleGrp };
          trafficLights.push(tlObj);
          t.trafficLights.push(tlObj);
        }
        tlAdded++;
      }
    }

    // Hız Radarı (Speed Cameras / EDS) along major Ankara boulevards (c <= 3)
    let scAdded = 0;
    for (let wi = 0; wi < t.ways.length && scAdded < 3; wi++) {
      const w = t.ways[wi];
      if (!w.drive || w.c > 3 || w.len < 90 || w.isBridge) continue;
      if ((hashInt(Math.round(w.pts[0]) + 5, Math.round(w.pts[1]) + 17) % 2) !== 0) continue;
      const side = (hashInt(wi, t.i + t.j) & 1) ? 1 : -1;
      const dPos = w.len * (0.38 + (hashInt(wi + 3, t.i * 7) % 25) * 0.01);
      wayPoint(w, dPos, 1, 0, wp);
      const roadX = wp.x, roadZ = wp.z, hd = wp.h;
      let tooClose = false;
      for (let ci = 0; ci < speedCameras.length; ci++) {
        const ex = speedCameras[ci];
        if ((ex.x - roadX) * (ex.x - roadX) + (ex.z - roadZ) * (ex.z - roadZ) < 220 * 220) {
          tooClose = true; break;
        }
      }
      if (tooClose) continue;
      wayPoint(w, dPos, 1, side * (w.w * 0.5 + 1.35), wp);
      tmp.x = wp.x; tmp.z = wp.z;
      if (pushOut && pushOut(tmp, 0.85)) continue;
      buildSpeedCamera(T, wp.x, wp.z, roadX, roadZ, hd, side, t, t.group, D);
      scAdded++;
    }

    // Deterministic Gas Station (1 per ~3rd urban tile along major road)
    if ((hashInt(t.i, t.j) % 3 === 0)) {
      const candidates = t.ways.filter(w => w.drive && w.c >= 3 && w.c <= 5 && w.len > 90 && !w.isBridge);
      if (candidates.length >= 2) {
        const w = candidates[hashInt(t.j, t.i) % candidates.length];
        for (const side of [1, -1]) {
          wayPoint(w, w.len * 0.5, 1, side * (w.w * 0.5 + 11.5), wp);
          tmp.x = wp.x; tmp.z = wp.z;
          if (!pushOut || !pushOut(tmp, 11.2)) {
            const yaw = wp.h + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
            buildGasStation(T, wp.x, wp.z, yaw, t, t.group, hashInt(t.i + 3, t.j + 7));
            break;
          }
        }
      }
    }

    // Ankara Sanayi / Pay'n'Spray Garages (every ~4th urban tile + guaranteed near Kızılay, Ulus & Çankaya!)
    const isKizilayTile = (t.i === 0 && t.j === 0);
    const isUlusTile = (t.i === -1 && t.j === -3) || (t.i === 0 && t.j === -3);
    const isCankayaTile = (t.i === 0 && t.j === 1) || (t.i === 0 && t.j === 2);
    const guaranteedGarage = isKizilayTile || isUlusTile || isCankayaTile;
    if (guaranteedGarage || (hashInt(t.i + 11, t.j + 23) % 4 === 0)) {
      const gName = isKizilayTile ? "Pay'n'Spray Kızılay"
        : isUlusTile ? 'Tamir & Boya Ulus'
        : isCankayaTile ? 'Çankaya Oto Sanayi'
        : ((hashInt(t.i, t.j) & 1) ? 'Ankara Oto Sanayi' : 'Tamir & Boya');
      const gCands = t.ways.filter(w => w.drive && w.c >= 3 && w.c <= 6 && w.len > (guaranteedGarage ? 60 : 85) && !w.isBridge);
      let placed = false;
      const startIdx = gCands.length ? (hashInt(t.i + 5, t.j + 13) % gCands.length) : 0;
      const triesMax = Math.min(gCands.length, guaranteedGarage ? 18 : 6);
      for (let gi = 0; gi < triesMax && !placed; gi++) {
        const w = gCands[(startIdx + gi) % gCands.length];
        const fracs = guaranteedGarage ? [0.5, 0.35, 0.65] : [0.5];
        for (let fi = 0; fi < fracs.length && !placed; fi++) {
          for (const side of [1, -1]) {
            wayPoint(w, w.len * fracs[fi], 1, side * (w.w * 0.5 + 8.6), wp);
            tmp.x = wp.x; tmp.z = wp.z;
            if (pushOut && pushOut(tmp, guaranteedGarage ? 6.8 : 8.2)) continue;
            // Avoid overlapping gas stations or nearby garages
            let clash = false;
            for (let k = 0; k < gasStations.length; k++) {
              const gs = gasStations[k];
              if ((gs.x - wp.x) * (gs.x - wp.x) + (gs.z - wp.z) * (gs.z - wp.z) < 34 * 34) { clash = true; break; }
            }
            if (!clash) {
              for (let k = 0; k < garages.length; k++) {
                const gr = garages[k];
                if ((gr.x - wp.x) * (gr.x - wp.x) + (gr.z - wp.z) * (gr.z - wp.z) < 160 * 160) { clash = true; break; }
              }
            }
            if (clash) continue;
            const yaw = wp.h + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
            buildGarage(T, wp.x, wp.z, yaw, gName, t, t.group, D);
            placed = true;
            break;
          }
        }
      }
    }
  }

  /* ==========================================================================
     4. unloadTileExtra(t)
     ========================================================================== */
  function unloadTileExtra(t) {
    if (!t) return;
    if (t.trafficLights && t.trafficLights.length) {
      for (let i = 0; i < t.trafficLights.length; i++) {
        const idx = trafficLights.indexOf(t.trafficLights[i]);
        if (idx >= 0) trafficLights.splice(idx, 1);
      }
      t.trafficLights = [];
    }
    if (t.gasStations && t.gasStations.length) {
      for (let i = 0; i < t.gasStations.length; i++) {
        const idx = gasStations.indexOf(t.gasStations[i]);
        if (idx >= 0) gasStations.splice(idx, 1);
      }
      t.gasStations = [];
    }
    if (t.garages && t.garages.length) {
      for (let i = 0; i < t.garages.length; i++) {
        const gr = t.garages[i];
        const idx = garages.indexOf(gr);
        if (idx >= 0) garages.splice(idx, 1);
        const rIdx = landmarkAnim.garageRings.indexOf(gr);
        if (rIdx >= 0) landmarkAnim.garageRings.splice(rIdx, 1);
        if (gr.ringMat && gr.ringMat.dispose) gr.ringMat.dispose();
      }
      t.garages = [];
    }
    if (t.speedCameras && t.speedCameras.length) {
      for (let i = 0; i < t.speedCameras.length; i++) {
        const sc = t.speedCameras[i];
        const idx = speedCameras.indexOf(sc);
        if (idx >= 0) speedCameras.splice(idx, 1);
        if (sc.lensMat && sc.lensMat.dispose) sc.lensMat.dispose();
      }
      t.speedCameras = [];
    }
    if (t.waterMeshes && t.waterMeshes.length) {
      for (let i = 0; i < t.waterMeshes.length; i++) {
        const idx = waterMeshes.indexOf(t.waterMeshes[i]);
        if (idx >= 0) waterMeshes.splice(idx, 1);
      }
      t.waterMeshes = [];
    }
    if (t._bridges && t._bridges.length) {
      for (let i = bridges.length - 1; i >= 0; i--) {
        if (bridges[i].tileKey === t.key) bridges.splice(i, 1);
      }
      t._bridges = [];
    }
    const rti = _loadedRoadTiles.indexOf(t);
    if (rti >= 0) _loadedRoadTiles.splice(rti, 1);
    t._roadGrid = null;
    t.shadowMeshes = [];
    t.detailGroup = null;
  }

  /* ==========================================================================
     5. Traffic Lights Update & AI Check
     ========================================================================== */
  let _tlTime = 0;
  const _cycleState = ['red', 'red', 'red', 'red'];
  function updateTrafficLights(dt, time) {
    _tlTime = time !== undefined ? time : _tlTime + (dt || 0);
    if (!TL_MATS) return;
    const half = 7.4; // 5.5s green + 1.5s amber + 0.4s all-red clearance
    const full = half * 2;
    for (let phaseBit = 0; phaseBit < 2; phaseBit++) {
      const cyc = (_tlTime + phaseBit * half) % full;
      let s0 = 'red', s1 = 'red';
      if (cyc < 5.5) s0 = 'green';
      else if (cyc < 7.0) s0 = 'amber';
      else if (cyc >= 7.4 && cyc < 12.9) s1 = 'green';
      else if (cyc >= 12.9 && cyc < 14.4) s1 = 'amber';

      for (let axis = 0; axis < 2; axis++) {
        const slot = (phaseBit << 1) | axis;
        const st = axis === 0 ? s0 : s1;
        _cycleState[slot] = st;
        const sm = TL_MATS[slot];
        if (sm.state !== st) {
          sm.state = st;
          sm.red.color.setHex(st === 'red' ? 0xff2828 : 0x330808);
          sm.amber.color.setHex(st === 'amber' ? 0xffb820 : 0x332406);
          sm.green.color.setHex(st === 'green' ? 0x22f060 : 0x083312);
        }
      }
    }
    for (let i = 0; i < trafficLights.length; i++) {
      const tl = trafficLights[i];
      tl.state = _cycleState[tl.slot];
    }
  }

  function isRedLightAt(x, z, heading) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (let i = 0; i < trafficLights.length; i++) {
      const tl = trafficLights[i];
      const dx = tl.x - x, dz = tl.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 280 || d2 < 9) continue; // within ~16.7m stop zone, past 3m ignore
      const d = Math.sqrt(d2);
      // Only stop when approaching the intersection center
      if ((dx * fx + dz * fz) / d < 0.45) continue;
      // Only match signal controlling this approach direction
      if (Math.abs(Math.cos(normAngle(heading - tl.heading))) < 0.58) continue;
      if (tl.state === 'red' || tl.state === 'amber') return true;
    }
    return false;
  }

  function getNearestGasStation(x, z, maxDist) {
    const lim = maxDist !== undefined ? maxDist : 14;
    let best = null, bd = lim * lim;
    for (let i = 0; i < gasStations.length; i++) {
      const gs = gasStations[i];
      const d2 = (gs.x - x) * (gs.x - x) + (gs.z - z) * (gs.z - z);
      if (d2 <= bd) { bd = d2; best = gs; }
    }
    return best;
  }

  function getNearestGarage(x, z, maxDist) {
    const lim = maxDist !== undefined ? maxDist : 14;
    let best = null, bd = lim * lim;
    for (let i = 0; i < garages.length; i++) {
      const gr = garages[i];
      const d2 = (gr.x - x) * (gr.x - x) + (gr.z - z) * (gr.z - z);
      if (d2 <= bd) { bd = d2; best = gr; }
    }
    return best;
  }

  function updateTileLOD(tiles, px, pz, quality) {
    if (!tiles) return;
    let q = 2;
    if (typeof quality === 'number') q = quality;
    else if (quality && typeof quality.q === 'number') q = quality.q;

    const shadowR = q >= 2 ? 1200 : q === 1 ? 900 : 550;
    const detailR = q >= 2 ? 900 : q === 1 ? 750 : 520;
    const shadowR2 = shadowR * shadowR;
    const detailR2 = detailR * detailR;

    const visit = (t) => {
      if (!t || !t.group) return;
      const tcx = t.cx !== undefined ? t.cx : (typeof t.i === 'number' ? (t.i + 0.5) * 1000 : 0);
      const tcz = t.cz !== undefined ? t.cz : (typeof t.j === 'number' ? (t.j + 0.5) * 1000 : 0);
      const dx = tcx - px, dz = tcz - pz;
      const d2 = dx * dx + dz * dz;

      // Dynamic shadow casting only on inner tiles within ~1200m (receiveShadow stays true!)
      const wantShadow = d2 < shadowR2;
      if (t._lodShadow !== wantShadow) {
        t._lodShadow = wantShadow;
        const sm = t.shadowMeshes;
        if (sm && sm.length) {
          for (let i = 0; i < sm.length; i++) {
            sm[i].castShadow = wantShadow;
          }
        }
      }

      // Cull tiny street furniture (benches, trash cans, shop signs, tree shadow discs) > 900m
      if (t.detailGroup) {
        const wantDetail = d2 < detailR2;
        if (t.detailGroup.visible !== wantDetail) t.detailGroup.visible = wantDetail;
      }
    };

    if (typeof tiles.forEach === 'function' && !Array.isArray(tiles)) {
      tiles.forEach(visit);
    } else if (Array.isArray(tiles)) {
      for (let i = 0; i < tiles.length; i++) visit(tiles[i]);
    } else {
      for (const k in tiles) {
        if (Object.prototype.hasOwnProperty.call(tiles, k)) visit(tiles[k]);
      }
    }
  }

  function setNight(night) {
    const n = clamp(night || 0, 0, 1);
    _lastNight = n;
    const ei = 0.04 + n * 1.15;
    for (let i = 0; i < _FALLBACK_BLDG_MATS.length; i++) {
      _FALLBACK_BLDG_MATS[i].emissiveIntensity = ei;
    }
    if (DECO && DECO.mats) {
      if (DECO.mats.shopSign) DECO.mats.shopSign.emissiveIntensity = 0.28 + n * 2.15;
      if (DECO.mats.gantrySign) DECO.mats.gantrySign.emissiveIntensity = 0.18 + n * 1.48;
      if (DECO.mats.garageSign) DECO.mats.garageSign.emissiveIntensity = 0.50 + n * 1.88;
      if (DECO.mats.garageGreen) DECO.mats.garageGreen.emissiveIntensity = 0.34 + n * 1.28;
      if (DECO.mats.billboard) DECO.mats.billboard.emissiveIntensity = 0.18 + n * 1.45;
      if (DECO.mats.radarSign) DECO.mats.radarSign.emissiveIntensity = 0.20 + n * 0.65;
      if (DECO.mats.bollard) DECO.mats.bollard.emissiveIntensity = 0.16 + n * 0.92;
      if (DECO.mats.catEye) DECO.mats.catEye.emissiveIntensity = 0.36 + n * 2.35;
    }
    if (landmarkAnim.atakuleLights.length) {
      const ledBase = 0.30 + n * 2.55;
      for (let i = 0; i < landmarkAnim.atakuleLights.length; i++) {
        const al = landmarkAnim.atakuleLights[i];
        if (al.mat) al.mat.emissiveIntensity = ledBase * al.baseIntensity;
      }
    }
  }

  /* ==========================================================================
     6. buildRealLandmarksRealistic(ctx)
     ========================================================================== */
  function buildTurkishFlagMesh(T, w, h) {
    const tex = mkCanvasTex(T, 128, 86, (g, cw, ch) => {
      g.fillStyle = '#e30a17'; g.fillRect(0, 0, cw, ch);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(46, ch * 0.5, 22, 0, TAU); g.fill();
      g.fillStyle = '#e30a17';
      g.beginPath(); g.arc(52, ch * 0.5, 17.6, 0, TAU); g.fill();
      // 5-pointed star
      g.fillStyle = '#ffffff';
      g.save(); g.translate(74, ch * 0.5); g.rotate(-Math.PI / 10);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 10 : 4.2;
        const a = (i * Math.PI) / 5;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill(); g.restore();
    }, false, true);
    const geo = new T.PlaneGeometry(w, h, 8, 2);
    geo.translate(w * 0.5, 0, 0);
    const mat = new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide, roughness: 0.75, metalness: 0.0 });
    const mesh = new T.Mesh(geo, mat);
    mesh.userData.basePos = new Float32Array(geo.attributes.position.array);
    mesh.userData.flagW = w;
    landmarkAnim.flags.push(mesh);
    return mesh;
  }

  function buildRealLandmarksRealistic(ctx) {
    const T = ctx.T || window.THREE;
    const scene = ctx.scene;
    _lastT = T;
    _lastScene = scene;
    const gfx = ctx.gfx;
    const P = ctx.P;
    const LL = ctx.LL || ((lat, lon) => ({ x: (lon - 32.8541) * 111320 * Math.cos(39.9208 * Math.PI / 180), z: (39.9208 - lat) * 110574 }));
    const DISTR = ctx.DISTR || [];
    const colBox = ctx.colBox;
    const colCirc = ctx.colCirc;
    const suppress = ctx.suppress;
    const suppressRect = ctx.suppressRect;
    const landmark = ctx.landmark;
    const label = ctx.label;
    const LANDMARK_DOTS = ctx.LANDMARK_DOTS || [];
    const setupFly = ctx.setupFly;
    const spawnVehicle = ctx.spawnVehicle;
    const mkTex = ctx.canvasTex || ((w, h, draw, rep) => mkCanvasTex(T, w, h, draw, rep, true));

    const M = resolveMats(T, gfx);
    const std = (hex, r, m, em) => new T.MeshStandardMaterial({
      color: hex, roughness: r !== undefined ? r : 0.72, metalness: m !== undefined ? m : 0.05,
      emissive: em || 0x000000, emissiveIntensity: em ? 0.6 : 0
    });
    const mTrav = M.travertine;
    const mTravDark = std(0xc8bfa8, 0.78, 0.03);
    const mTravLight = std(0xf2ece0, 0.68, 0.03);
    const mLead = std(0x6e858f, 0.42, 0.58);
    const mGold = std(0xe5b84b, 0.25, 0.88);
    const mBronze = std(0x6f5534, 0.38, 0.78);
    const mStone = M.stoneWall;
    const mRock = std(0x7d725e, 0.94, 0.02);
    const mTile = std(0x9f4f36, 0.84, 0.04);
    const mGlassBlue = std(0x7eb2d4, 0.14, 0.62, 0x3b6078);
    const mGlassWarm = std(0x3a4d60, 0.16, 0.45, 0xffcc80);
    const mSteel = std(0xc5ccd4, 0.32, 0.82);
    const mRedWhite = std(0xd93832, 0.55, 0.2);

    const addBx = (g, w, h, d, mt, x, y, z, ry) => {
      const o = new T.Mesh(new T.BoxGeometry(w, h, d), mt);
      o.position.set(x, y + h * 0.5, z);
      if (ry) o.rotation.y = ry;
      o.castShadow = h > 1.2; o.receiveShadow = true;
      g.add(o); return o;
    };
    const addCyl = (g, rt, rb, h, mt, x, y, z, seg) => {
      const o = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 14), mt);
      o.position.set(x, y + h * 0.5, z);
      o.castShadow = true; o.receiveShadow = true;
      g.add(o); return o;
    };

    /* ---- 1. Kocatepe Camii (P.kocatepe) ---- */
    if (P.kocatepe) {
      const X = P.kocatepe.x, Z = P.kocatepe.z, g = new T.Group();
      g.position.set(X, 0, Z);
      // Raised marble terrace & steps
      addBx(g, 80, 1.2, 92, mTravDark, 0, 0, -6);
      addBx(g, 58, 1.0, 58, mTravLight, 0, 1.2, 0);
      // Main sanctuary hall
      addBx(g, 54, 14, 54, mTrav, 0, 2.2, 0);
      // Arched clerestory window reliefs around sanctuary
      for (let i = -2; i <= 2; i++) {
        addBx(g, 5.2, 7.5, 54.6, mGlassWarm, i * 9.5, 6.2, 0);
        addBx(g, 54.6, 7.5, 5.2, mGlassWarm, 0, 6.2, i * 9.5);
      }
      // North courtyard (Avlu) colonnade arcade
      for (const sx of [-1, 1]) {
        addBx(g, 5.2, 6.5, 30, mTravLight, sx * 24, 1.2, -41);
        for (let i = 0; i < 4; i++) {
          const d = new T.Mesh(new T.SphereGeometry(2.6, 12, 6, 0, TAU, 0, Math.PI * 0.5), mLead);
          d.position.set(sx * 24, 7.7, -30 - i * 7.2); g.add(d);
        }
      }
      addBx(g, 54, 6.5, 5.2, mTravLight, 0, 1.2, -55);
      for (let i = -2; i <= 2; i++) {
        const d = new T.Mesh(new T.SphereGeometry(2.8, 12, 6, 0, TAU, 0, Math.PI * 0.5), mLead);
        d.position.set(i * 9.5, 7.7, -55); g.add(d);
      }
      // High windowed drum & massive central lead dome
      addCyl(g, 18.2, 18.6, 5.8, mTravLight, 0, 16.0, 0, 28);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        addBx(g, 1.9, 3.2, 1.0, mGlassWarm, Math.cos(a) * 18.3, 17.3, Math.sin(a) * 18.3, -a + Math.PI * 0.5);
      }
      const dome = new T.Mesh(new T.SphereGeometry(18.0, 28, 14, 0, TAU, 0, Math.PI * 0.5), mLead);
      dome.position.y = 21.6; dome.castShadow = true; g.add(dome);
      // Golden alem finial
      addCyl(g, 0.25, 0.4, 6.2, mGold, 0, 39.2, 0, 8);
      const cr = new T.Mesh(new T.TorusGeometry(1.1, 0.22, 6, 16), mGold); cr.position.y = 45.6; g.add(cr);
      // 4 flanking semi-domes + 4 corner turret domes
      for (const sx of [-1, 1]) {
        const sd1 = new T.Mesh(new T.SphereGeometry(10.5, 16, 8, 0, TAU, 0, Math.PI * 0.5), mLead);
        sd1.position.set(sx * 16.5, 15.8, 0); sd1.scale.set(0.85, 0.9, 1.15); g.add(sd1);
        const sd2 = new T.Mesh(new T.SphereGeometry(10.5, 16, 8, 0, TAU, 0, Math.PI * 0.5), mLead);
        sd2.position.set(0, 15.8, sx * 16.5); sd2.scale.set(1.15, 0.9, 0.85); g.add(sd2);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const hd = new T.Mesh(new T.SphereGeometry(7.2, 14, 8, 0, TAU, 0, Math.PI * 0.5), mLead);
        hd.position.set(sx * 20, 16.2, sz * 20); g.add(hd);
        // Tall 3-şerefe Ottoman minarets (84m)
        addBx(g, 5.2, 14, 5.2, mTravLight, sx * 34, 0, sz * 34);
        addCyl(g, 1.45, 2.05, 56, mTravLight, sx * 34, 14, sz * 34, 14);
        for (const by of [32, 46, 58]) {
          addCyl(g, 2.55, 2.25, 1.5, mTravDark, sx * 34, by, sz * 34, 14);
          addCyl(g, 2.65, 2.65, 0.45, mTravLight, sx * 34, by + 1.5, sz * 34, 14);
        }
        const tip = new T.Mesh(new T.ConeGeometry(1.75, 12, 12), mLead);
        tip.position.set(sx * 34, 76, sz * 34); tip.castShadow = true; g.add(tip);
        addCyl(g, 0.14, 0.22, 3.2, mGold, sx * 34, 81.8, sz * 34, 6);
        colCirc(X + sx * 34, Z + sz * 34, 2.8);
      }
      scene.add(g); colBox(X - 28, X + 28, Z - 28, Z + 28); suppress(X, Z, 64);
      landmark('Kocatepe Camii', X, Z, 94, 82);
    }

    /* ---- 2. Anıtkabir (P.anit) ---- */
    if (P.anit) {
      const X = P.anit.x, Z = P.anit.z, g = new T.Group();
      g.position.set(X, 0, Z);
      // Sweeping travertine Tören Meydanı plaza
      addBx(g, 152, 0.45, 192, mTrav, 0, 0, 0);
      // Subtle geometric stone rug inlays in plaza
      for (let rx = -2; rx <= 2; rx++) for (let rz = -1; rz <= 1; rz++) {
        addBx(g, 18, 0.48, 22, mTravDark, rx * 23, 0, 32 + rz * 28);
        addBx(g, 15, 0.50, 19, mTravLight, rx * 23, 0, 32 + rz * 28);
      }
      // Aslanlı Yol ceremonial approach extending along +X side axis with stone lion plinths
      addBx(g, 76, 0.55, 16, mTravLight, 72, 0, 32);
      for (let i = 0; i < 6; i++) {
        for (const sz of [-1, 1]) {
          addBx(g, 2.8, 1.0, 1.6, mTravDark, 44 + i * 11, 0.5, 32 + sz * 7.2);
          addBx(g, 2.2, 1.4, 1.0, mTravLight, 44 + i * 11, 1.5, 32 + sz * 7.2);
          addBx(g, 0.9, 1.1, 1.05, mTravLight, 43.2 + i * 11, 2.1, 32 + sz * 7.2);
        }
      }
      // Grand stepped podium leading up to Şeref Holü
      addBx(g, 56, 1.2, 72, mTravDark, 0, 0.4, -14);
      addBx(g, 52, 1.2, 68, mTrav, 0, 1.6, -14);
      addBx(g, 48, 1.2, 64, mTravLight, 0, 2.8, -14);
      // Inner Hall of Honor & Monumental Bronze Doors
      addBx(g, 38, 15.5, 50, mTrav, 0, 4.0, -14);
      addBx(g, 10, 12.5, 0.8, mBronze, 0, 4.0, 11.2);
      // Coffered entablature cornice
      addBx(g, 51, 3.6, 65, mTravDark, 0, 19.5, -14);
      addBx(g, 53, 1.2, 67, mTravLight, 0, 23.1, -14);
      // Fluted rectangular travertine colonnade piers around all sides
      for (let i = 0; i < 8; i++) {
        for (const sx of [-1, 1]) addBx(g, 2.1, 15.5, 2.1, mTravLight, sx * 22.8, 4.0, -41.5 + i * 7.9);
      }
      for (let i = 1; i < 5; i++) {
        addBx(g, 2.1, 15.5, 2.1, mTravLight, -22.8 + i * 9.1, 4.0, -41.5);
        addBx(g, 2.1, 15.5, 2.1, mTravLight, -22.8 + i * 9.1, 4.0, 13.8);
      }
      // 4 Corner Towers with pyramidal travertine caps
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBx(g, 12, 26, 12, mTrav, sx * 62, 0.4, sz * 82);
        addBx(g, 12.8, 1.6, 12.8, mTravDark, sx * 62, 24.8, sz * 82);
        const cap = new T.Mesh(new T.ConeGeometry(9.2, 8.5, 4), mTravDark);
        cap.position.set(sx * 62, 30.6, sz * 82); cap.rotation.y = Math.PI * 0.25; cap.castShadow = true; g.add(cap);
        colBox(X + sx * 62 - 6, X + sx * 62 + 6, Z + sz * 82 - 6, Z + sz * 82 + 6);
      }
      // Monumental Flagpole with animated Turkish flag
      addCyl(g, 0.22, 0.42, 34, mSteel, -28, 0.4, 54, 10);
      addCyl(g, 0.48, 0.48, 0.8, mGold, -28, 34.4, 54, 8);
      const aFlag = buildTurkishFlagMesh(T, 9.5, 6.2);
      aFlag.position.set(-28, 30.8, 54);
      g.add(aFlag);
      scene.add(g); colBox(X - 24, X + 24, Z - 30, Z + 30); suppress(X, Z, 122);
      landmark('Anıtkabir', X, Z, 58, 92, '#ff8a80');
    }

    /* ---- 3. Atakule (P.atakule) ---- */
    if (P.atakule) {
      const X = P.atakule.x, Z = P.atakule.z, g = new T.Group();
      g.position.set(X, 0, Z);
      // Modern mall podium terrace
      addCyl(g, 16, 19, 6, mTravDark, 0, 0, 0, 20);
      addCyl(g, 11, 13, 3.5, mTravLight, 0, 6, 0, 20);
      // Tapered fluted concrete tower shaft (92m)
      addCyl(g, 3.9, 5.8, 86, mTravLight, 0, 8, 0, 18);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        addBx(g, 0.85, 84, 1.35, mTravDark, Math.cos(a) * 4.5, 8, Math.sin(a) * 4.5, -a + Math.PI * 0.5);
      }
      // Sculpted under-bowl & panoramic observation glass deck
      addCyl(g, 16.2, 5.2, 6.5, mTravLight, 0, 84, 0, 24);
      addCyl(g, 16.6, 15.8, 7.8, mGlassBlue, 0, 90.5, 0, 24);
      // Vertical observation mullions
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        addBx(g, 0.35, 8.0, 0.5, mSteel, Math.cos(a) * 16.3, 90.4, Math.sin(a) * 16.3, -a + Math.PI * 0.5);
      }
      // Rotating restaurant crown & dome cap
      addCyl(g, 13.8, 15.4, 2.2, mTravDark, 0, 98.2, 0, 24);
      addCyl(g, 10.2, 10.8, 5.4, mGlassWarm, 0, 100.4, 0, 20);
      addCyl(g, 8.8, 10.6, 3.2, mTravLight, 0, 105.8, 0, 20);
      // Red & white striped aviation spire reaching 125m
      for (let i = 0; i < 6; i++) {
        const mt = i % 2 === 0 ? mRedWhite : mTravLight;
        addCyl(g, 0.9 - i * 0.13, 1.05 - i * 0.13, 3.0, mt, 0, 109 + i * 3.0, 0, 10);
      }
      // Animated Atakule Crown Skyline LED Lights (glowing LED rings + color-cycling crown band)
      const mkAtakuleLedMat = (hex) => new T.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.35 + _lastNight * 2.55,
        roughness: 0.22,
        metalness: 0.15
      });
      // Lower observation sphere LED halo ring
      const obsLedMat = mkAtakuleLedMat(0xff2442);
      const obsLedRing = new T.Mesh(new T.TorusGeometry(16.78, 0.46, 8, 32), obsLedMat);
      obsLedRing.rotation.x = Math.PI * 0.5;
      obsLedRing.position.y = 90.4;
      g.add(obsLedRing);
      landmarkAnim.atakuleLights.push({ mesh: obsLedRing, mat: obsLedMat, phase: 0.0, baseIntensity: 1.05 });

      // Animated color-cycling restaurant crown LED band
      const crownBandMat = mkAtakuleLedMat(0xffc738);
      const crownBand = new T.Mesh(new T.CylinderGeometry(15.35, 15.85, 1.38, 28, 1, true), crownBandMat);
      crownBand.material.side = T.DoubleSide;
      crownBand.position.y = 99.15;
      g.add(crownBand);
      landmarkAnim.atakuleLights.push({ mesh: crownBand, mat: crownBandMat, phase: 0.85, baseIntensity: 1.15 });

      // Upper dome skyline LED halo ring
      const domeLedMat = mkAtakuleLedMat(0x29e6ff);
      const domeLedRing = new T.Mesh(new T.TorusGeometry(10.82, 0.38, 8, 28), domeLedMat);
      domeLedRing.rotation.x = Math.PI * 0.5;
      domeLedRing.position.y = 105.95;
      g.add(domeLedRing);
      landmarkAnim.atakuleLights.push({ mesh: domeLedRing, mat: domeLedMat, phase: 1.7, baseIntensity: 1.0 });

      // Spire glowing LED collar ring
      const spireLedMat = mkAtakuleLedMat(0xad57fa);
      const spireLedRing = new T.Mesh(new T.TorusGeometry(1.42, 0.26, 6, 18), spireLedMat);
      spireLedRing.rotation.x = Math.PI * 0.5;
      spireLedRing.position.y = 111.4;
      g.add(spireLedRing);
      landmarkAnim.atakuleLights.push({ mesh: spireLedRing, mat: spireLedMat, phase: 2.55, baseIntensity: 1.1 });

      const beacon = new T.Mesh(new T.SphereGeometry(0.65, 10, 8), new T.MeshBasicMaterial({ color: 0xff2222 }));
      beacon.position.y = 127.6; g.add(beacon);
      landmarkAnim.beacons.push(beacon);
      scene.add(g); colCirc(X, Z, 6, 125); suppress(X, Z, 14);
      landmark('Atakule', X, Z, 142, 72, '#ffd54a');
    }

    /* ---- 4. Ankara Kalesi (P.kale) ---- */
    if (P.kale) {
      const X = P.kale.x, Z = P.kale.z, g = new T.Group();
      g.position.set(X, 0, Z); g.scale.set(0.8, 0.8, 0.8);
      // Layered rocky Anatolian bluff
      addCyl(g, 84, 96, 3.5, mRock, 0, 0, 0, 24);
      addCyl(g, 74, 84, 4.0, std(0x8e8064, 0.95, 0.02), 0, 3.5, 0, 22);
      // 16-sided crenellated masonry curtain walls
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const wx = Math.cos(a) * 73, wz = Math.sin(a) * 73, wy = -a + Math.PI * 0.5;
        addBx(g, 33, 15, 4.8, mStone, wx, 6.5, wz, wy);
        // Crenellated merlons along top
        for (let m = -3; m <= 3; m++) {
          const mx = wx + Math.cos(wy) * m * 4.1;
          const mz = wz - Math.sin(wy) * m * 4.1;
          addBx(g, 2.1, 2.3, 4.9, mStone, mx, 21.5, mz, wy);
        }
      }
      // 8 cylindrical/bastion watchtowers with tiled conical caps
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.22;
        const tx = Math.cos(a) * 76, tz = Math.sin(a) * 76;
        addCyl(g, 7.2, 8.6, 25, mStone, tx, 6.5, tz, 12);
        addCyl(g, 7.8, 7.4, 1.4, mTravDark, tx, 31.2, tz, 12);
        const cap = new T.Mesh(new T.ConeGeometry(8.5, 7.8, 12), mTile);
        cap.position.set(tx, 36.2, tz); cap.castShadow = true; g.add(cap);
      }
      // Inner Citadel Keep (İç Kale) + traditional Ankara houses inside
      addBx(g, 36, 26, 36, mStone, 0, 6.5, 0);
      addBx(g, 38, 2.2, 38, mTravDark, 0, 32.5, 0);
      for (const [hx, hz, hw, hd, hh] of [[-38, -22, 14, 10, 9], [34, 24, 12, 10, 8], [-28, 36, 15, 11, 8.5], [38, -32, 13, 12, 9]]) {
        addBx(g, hw, hh, hd, mTravLight, hx, 7.0, hz);
        const rf = new T.Mesh(new T.ConeGeometry(Math.max(hw, hd) * 0.72, 4.5, 4), mTile);
        rf.position.set(hx, 7.0 + hh + 2.25, hz); rf.rotation.y = Math.PI * 0.25; g.add(rf);
      }
      // Hilltop Turkish Flag
      addCyl(g, 0.25, 0.38, 24, mSteel, 0, 34.5, 0, 8);
      const kFlag = buildTurkishFlagMesh(T, 9.0, 5.8);
      kFlag.position.set(0, 55.0, 0); g.add(kFlag);
      scene.add(g); colCirc(X, Z, 55, 25); suppress(X, Z, 74);
      landmark('Ankara Kalesi', X, Z, 64, 92, '#ffd54a');
    }

    /* ---- 5. TBMM (P.tbmm — keep vx:-261, vz:976 completely clear!) ---- */
    if (P.tbmm) {
      const X = P.tbmm.x, Z = P.tbmm.z, g = new T.Group();
      g.position.set(X, 0, Z + 16); // north facade sits at Z+2=996 leaving vz=976 open plaza!
      addBx(g, 114, 1.0, 42, mTravDark, 0, 0, -6);
      // Main legislative body & projecting symmetrical wings
      addBx(g, 76, 18.5, 26, mTrav, 0, 1.0, 0);
      addBx(g, 24, 21.0, 30, mTravLight, -44, 1.0, -3);
      addBx(g, 24, 21.0, 30, mTravLight, 44, 1.0, -3);
      // Recessed bronze-glass window curtain wall behind portico
      addBx(g, 60, 13.5, 0.8, mGlassWarm, 0, 3.0, -13.1);
      // Monumental front colonnade (10 tall square piers)
      for (let i = 0; i < 10; i++) {
        addBx(g, 2.2, 16.5, 2.4, mTravLight, -29.2 + i * 6.5, 1.0, -16.2);
      }
      addBx(g, 72, 3.4, 8.5, mTravDark, 0, 17.5, -13.5);
      addBx(g, 76, 1.4, 10.0, mTravLight, 0, 20.9, -13.5);
      // 3 ceremonial flagpoles in front of portico
      for (const fx of [-10, 0, 10]) {
        addCyl(g, 0.14, 0.22, 18, mSteel, fx, 1.0, -23.5, 8);
        const tf = buildTurkishFlagMesh(T, 4.5, 3.0);
        tf.position.set(fx, 17.2, -23.5); g.add(tf);
      }
      scene.add(g); colBox(X - 56, X + 56, Z + 2, Z + 30); suppress(X, Z, 75);
      landmark('TBMM', X, Z, 44, 72, '#ffd54a');
    }

    /* ---- 6. Ankara Garı (P.gar — offset north so Başkentray rail at Z stays clear!) ---- */
    if (P.gar) {
      const X = P.gar.x, Z = P.gar.z, g = new T.Group();
      g.position.set(X, 0, Z - 22);
      const clockTex = mkTex(128, 128, (cg, cw, ch) => {
        cg.fillStyle = '#fffdf5'; cg.beginPath(); cg.arc(cw / 2, ch / 2, 58, 0, TAU); cg.fill();
        cg.strokeStyle = '#333'; cg.lineWidth = 6; cg.stroke();
        cg.lineWidth = 4;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          cg.beginPath(); cg.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
          cg.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); cg.stroke();
        }
        cg.lineWidth = 5; cg.beginPath(); cg.moveTo(64, 64); cg.lineTo(64, 34); cg.stroke();
        cg.lineWidth = 3.5; cg.beginPath(); cg.moveTo(64, 64); cg.lineTo(90, 64); cg.stroke();
      });
      // Main 1937 Art-Deco limestone facade
      addBx(g, 82, 14.5, 20, mTravLight, 0, 0, 0);
      addBx(g, 18, 18.0, 22, mTrav, -34, 0, 0);
      addBx(g, 18, 18.0, 22, mTrav, 34, 0, 0);
      // Tall vertical arched window bays
      for (let i = -3; i <= 3; i++) {
        addBx(g, 3.6, 10.2, 20.6, mGlassWarm, i * 6.8, 2.2, 0);
      }
      // Iconic raised central clock pediment
      addBx(g, 24, 5.2, 8.0, mTravDark, 0, 14.5, 6.2);
      const clock = new T.Mesh(new T.CylinderGeometry(2.1, 2.1, 0.4, 18), new T.MeshBasicMaterial({ map: clockTex }));
      clock.rotation.x = Math.PI * 0.5; clock.position.set(0, 17.2, 10.4); g.add(clock);
      // Projecting Art-Deco steel & glass entrance canopy facing rail platform
      addBx(g, 28, 0.65, 8.5, mSteel, 0, 5.2, 13.5);
      addBx(g, 26, 0.3, 7.6, mGlassBlue, 0, 5.55, 13.5);
      for (const cx of [-11, -3.7, 3.7, 11]) addCyl(g, 0.22, 0.26, 5.2, mSteel, cx, 0, 16.5, 8);
      scene.add(g); colBox(X - 42, X + 42, Z - 32, Z - 12); suppress(X, Z, 52);
      landmark('Ankara Garı', X, Z, 42, 72, '#ffd54a');
    }

    /* ---- 7. Hacı Bayram Camii & Augustus Tapınağı (LL(39.9441, 32.8578)) ---- */
    {
      const hp = LL(39.9441, 32.8578);
      const X = hp.x, Z = hp.z, g = new T.Group();
      g.position.set(X, 0, Z);
      // Shared stone square apron
      addBx(g, 52, 0.35, 42, mTravDark, 0, 0, 0);
      // Hacı Bayram Mosque: brick-stone walls + pitched Ottoman terracotta roof + wooden porch
      addBx(g, 18, 10.5, 22, mTrav, -11, 0.35, 2);
      addBx(g, 18.4, 1.4, 22.4, mTile, -11, 2.0, 2);
      addBx(g, 18.4, 1.4, 22.4, mTile, -11, 6.2, 2);
      const mRoof = new T.Mesh(new T.ConeGeometry(16.2, 6.4, 4), mTile);
      mRoof.position.set(-11, 14.0, 2); mRoof.rotation.y = Math.PI * 0.25; mRoof.scale.set(0.85, 1, 1.02); mRoof.castShadow = true; g.add(mRoof);
      addBx(g, 18, 4.6, 5.2, std(0x6c4c2f, 0.85, 0.02), -11, 0.35, -11);
      // Slender brick-and-stone minaret
      addBx(g, 3.6, 8.0, 3.6, mStone, -21, 0.35, -8);
      addCyl(g, 1.05, 1.45, 26, mTile, -21, 8.35, -8, 12);
      addCyl(g, 1.85, 1.55, 1.2, mTravLight, -21, 26.5, -8, 12);
      const mCap = new T.Mesh(new T.ConeGeometry(1.3, 6.8, 10), mLead);
      mCap.position.set(-21, 37.6, -8); g.add(mCap);
      // Adjacent Temple of Augustus ancient ruined ashlar cella walls
      addBx(g, 14, 1.1, 24, mStone, 12, 0.35, 0);
      addBx(g, 1.8, 10.5, 21, mTravDark, 6.2, 1.45, 0);
      addBx(g, 1.8, 7.6, 17, mTravDark, 17.8, 1.45, 2);
      addBx(g, 12.2, 11.2, 2.0, mTravDark, 12, 1.45, -9.8);
      // Iconic colossal ancient doorway lintel
      addBx(g, 5.2, 1.4, 2.4, mTravLight, 12, 9.6, -9.8);
      scene.add(g); colBox(X - 22, X - 1, Z - 11, Z + 14); colBox(X + 5, X + 19, Z - 11, Z + 11);
      suppress(X, Z, 34);
      landmark('Hacı Bayram Camii', X, Z, 42, 68, '#ffd54a');
    }

    /* ---- 8. Güvenpark & Güvenlik Anıtı + Animated Fountain ---- */
    if (P.guvenpark) {
      const X = P.guvenpark.x, Z = P.guvenpark.z, g = new T.Group();
      g.position.set(X, 0, Z);
      // Stepped travertine monument base & pylon
      addBx(g, 9.2, 1.1, 9.2, mTravDark, 0, 0, 0);
      addBx(g, 7.0, 3.2, 7.0, mTrav, 0, 1.1, 0);
      addBx(g, 3.4, 15.2, 2.6, mTravLight, 0, 4.3, 0);
      // Bronze heroic relief figures on front & rear
      addBx(g, 2.4, 7.2, 0.9, mBronze, 0, 4.3, 1.65);
      addBx(g, 2.1, 6.4, 0.85, mBronze, 0, 4.3, -1.65);
      const figTop = new T.Mesh(new T.SphereGeometry(1.1, 10, 8), mBronze);
      figTop.position.set(0, 12.2, 1.65); g.add(figTop);
      // Animated Circular Water Fountain Pool beside the monument (Güvenpark & Kızılay Living Plumes)
      addCyl(g, 7.6, 8.0, 0.85, mTravDark, 0, 0, 12, 22);
      const fwGeo = new T.CircleGeometry(6.9, 22); fwGeo.rotateX(-Math.PI * 0.5);
      const fwMat = new T.MeshStandardMaterial({ color: 0x3898c8, roughness: 0.10, metalness: 0.34, emissive: 0x0d364c, emissiveIntensity: 0.32 });
      const fw = new T.Mesh(fwGeo, fwMat); fw.position.set(0, 0.72, 12); g.add(fw);
      const jetGrp = new T.Group(); jetGrp.position.set(0, 0.75, 12);
      const jetMat = new T.MeshBasicMaterial({ color: 0xe2f6ff, transparent: true, opacity: 0.74, depthWrite: false });
      const mistMat = new T.MeshBasicMaterial({ color: 0xc4ecff, transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide });
      // Central rising/falling translucent water jet plume + outer mist cone
      const centerJetGeo = new T.ConeGeometry(0.46, 4.8, 10, 1, true);
      centerJetGeo.translate(0, 2.4, 0);
      const centerJet = new T.Mesh(centerJetGeo, jetMat);
      jetGrp.add(centerJet);
      const outerPlumeGeo = new T.ConeGeometry(1.15, 3.6, 12, 1, true);
      outerPlumeGeo.translate(0, 1.8, 0);
      const outerPlume = new T.Mesh(outerPlumeGeo, mistMat);
      jetGrp.add(outerPlume);
      // Shimmering spray crown ring near top of center plume
      const mistCrown = new T.Mesh(new T.TorusGeometry(0.72, 0.16, 6, 16), mistMat);
      mistCrown.rotation.x = Math.PI * 0.5;
      mistCrown.position.y = 3.85;
      jetGrp.add(mistCrown);
      // 8 arching perimeter spray jets
      const ringJets = [];
      const rjGeo = new T.ConeGeometry(0.24, 2.5, 6, 1, true);
      rjGeo.translate(0, 1.25, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const rj = new T.Mesh(rjGeo, jetMat);
        rj.position.set(Math.cos(a) * 3.35, 0.02, Math.sin(a) * 3.35);
        rj.rotation.z = Math.cos(a) * 0.42;
        rj.rotation.x = -Math.sin(a) * 0.42;
        jetGrp.add(rj); ringJets.push(rj);
      }
      // 3 concentric shimmering splash ripple rings expanding on basin surface
      const splashRings = [];
      const splashGeo = new T.RingGeometry(0.78, 1.0, 24);
      splashGeo.rotateX(-Math.PI * 0.5);
      for (let i = 0; i < 3; i++) {
        const srMat = new T.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.48, depthWrite: false, side: T.DoubleSide });
        const sr = new T.Mesh(splashGeo, srMat);
        sr.position.y = 0.04 + i * 0.008;
        jetGrp.add(sr);
        splashRings.push({ mesh: sr, mat: srMat, phase: i / 3 });
      }
      g.add(jetGrp);
      landmarkAnim.fountains.push({ centerJet, outerPlume, mistCrown, ringJets, splashRings, water: fw, jetMat, mistMat });
      scene.add(g); colBox(X - 4.2, X + 4.2, Z - 4.2, Z + 4.2);
      landmark('Güvenpark', X, Z, 34, 62, '#8ee08e');
    }

    /* ---- 9. Kızılay Meydanı flush pedestrian paving ---- */
    if (P.kizilay) {
      const kGeo = new T.RingGeometry(11.5, 18.0, 28);
      kGeo.rotateX(-Math.PI * 0.5);
      const kMesh = new T.Mesh(kGeo, new T.MeshStandardMaterial({ color: 0xc2b9a5, roughness: 0.85, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      kMesh.position.set(P.kizilay.x, 0.072, P.kizilay.z);
      kMesh.receiveShadow = true;
      scene.add(kMesh);
    }

    /* ---- 10. Ulus Meydanı / Zafer Anıtı ---- */
    if (P.ulus) {
      const X = P.ulus.x, Z = P.ulus.z, g = new T.Group();
      g.position.set(X, 0, Z);
      addCyl(g, 5.2, 6.0, 0.85, mTravDark, 0, 0, 0, 12);
      addBx(g, 4.4, 7.2, 6.0, mTravLight, 0, 0.85, 0);
      addBx(g, 4.8, 0.7, 6.4, mTravDark, 0, 8.05, 0);
      // Sculpted bronze equestrian silhouette
      addBx(g, 1.35, 1.55, 3.8, mBronze, 0, 10.6, 0); // horse body
      for (const lx of [-0.45, 0.45]) for (const lz of [-1.4, 1.3]) addCyl(g, 0.16, 0.18, 1.9, mBronze, lx, 8.75, lz, 6);
      addBx(g, 0.85, 1.7, 0.95, mBronze, 0, 11.4, 1.8, 0); // neck
      addBx(g, 0.75, 2.25, 0.75, mBronze, 0, 12.15, -0.2); // mounted Atatürk torso
      const hd = new T.Mesh(new T.SphereGeometry(0.42, 8, 6), mBronze); hd.position.set(0, 14.8, -0.2); g.add(hd);
      scene.add(g); colCirc(X, Z, 4.5, 18);
      landmark(P.ulus.n, X, Z, 40, 70, '#ffd54a');
    }

    /* ---- 11. Gençlik Parkı Ferris Wheel (compatible with game.js line 2189!) ---- */
    let ferris = null;
    if (P.genclik) {
      const X = P.genclik.x + 40, Z = P.genclik.z + 40, g = new T.Group();
      g.position.set(X, 0, Z);
      ferris = new T.Group(); ferris.position.y = 20.5; g.add(ferris);
      landmarkAnim.ferris = ferris;

      const rimMat = std(0xe04a4a, 0.35, 0.65, 0xaa2020);
      const innerMat = std(0xeef2f6, 0.35, 0.72, 0x444850);
      ferris.add(new T.Mesh(new T.TorusGeometry(16.8, 0.52, 8, 36), rimMat));
      ferris.add(new T.Mesh(new T.TorusGeometry(11.5, 0.28, 6, 28), innerMat));
      const hub = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 2.6, 14), mGold);
      hub.rotation.x = Math.PI * 0.5; ferris.add(hub);

      const cabCols = [0xff4f5e, 0xffd54a, 0x3ba8ff, 0x3fe08a];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const sp = new T.Mesh(new T.BoxGeometry(33.4, 0.24, 0.24), mSteel);
        sp.rotation.z = a; ferris.add(sp);
        // Core BoxGeometry width === 2.2 so game.js line 2189 automatically keeps gondolas upright!
        const colHex = cabCols[i % cabCols.length];
        const cab = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), std(colHex, 0.35, 0.2, colHex));
        cab.position.set(Math.cos(a) * 16.8, Math.sin(a) * 16.8, 0);
        // Sculpted domed roof & tinted glass band as children of cab
        const cRoof = new T.Mesh(new T.CylinderGeometry(0.9, 1.45, 0.55, 8), mTravLight);
        cRoof.position.y = 1.35; cab.add(cRoof);
        const cGlass = new T.Mesh(new T.BoxGeometry(2.28, 0.72, 2.28), mGlassBlue);
        cGlass.position.y = 0.25; cab.add(cGlass);
        ferris.add(cab);
      }
      // A-frame truss legs & concrete bases
      for (const sz of [-1.8, 1.8]) {
        for (const sx of [-1, 1]) {
          const leg = new T.Mesh(new T.BoxGeometry(0.95, 22.8, 0.95), mTravLight);
          leg.position.set(sx * 4.2, 10.6, sz);
          leg.rotation.z = sx * 0.34;
          leg.castShadow = true; g.add(leg);
        }
        addBx(g, 11.5, 0.9, 2.2, mTravDark, 0, 0, sz);
      }
      scene.add(g); colBox(X - 5, X + 5, Z - 3, Z + 3);
      landmark('Gençlik Parkı', P.genclik.x, P.genclik.z, 44, 72, '#8ee08e');
      if (ctx.setFerris) ctx.setFerris(ferris);
    }

    // Remaining standard landmark labels
    for (const k of ['kugulu', 'tunali', 'hacettepe']) {
      if (P[k]) landmark(P[k].n, P[k].x, P[k].z, 40, 70, '#ffd54a');
    }
    for (let i = 0; i < DISTR.length; i++) {
      const d = DISTR[i];
      if (label) label(d.n, d.x, 110, d.z, 300, '#ffffff');
    }

    /* ---- 12. Etimesgut Havalimanı & Helipad ---- */
    {
      const cx = -10200, rz = -1560, az = -1625;
      const rwTex = mkTex(1024, 128, (g2, w, h) => {
        g2.fillStyle = '#292c32'; g2.fillRect(0, 0, w, h);
        for (let i = 0; i < 2000; i++) {
          g2.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
          g2.fillRect((i * 73) % w, (i * 41) % h, 3, 2);
        }
        // Subtle rubber tire skid marks near thresholds
        g2.fillStyle = 'rgba(10,10,12,0.35)';
        g2.fillRect(100, h * 0.35, 130, 38); g2.fillRect(w - 230, h * 0.35, 130, 38);
        // Side white edge lines & centerline dashes
        g2.fillStyle = '#e8e8e0';
        g2.fillRect(8, 6, w - 16, 4); g2.fillRect(8, h - 10, w - 16, 4);
        for (let x = 110; x < w - 110; x += 56) g2.fillRect(x, h * 0.5 - 3, 30, 6);
        // Piano-key thresholds
        for (let i = 0; i < 8; i++) {
          g2.fillRect(14, 14 + i * 13, 56, 6);
          g2.fillRect(w - 70, 14 + i * 13, 56, 6);
        }
        // Runway numbers "09" / "27"
        g2.save(); g2.fillStyle = '#e8e8e0'; g2.font = 'bold 28px monospace'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
        g2.translate(92, h * 0.5); g2.rotate(Math.PI * 0.5); g2.fillText('09', 0, 0); g2.restore();
        g2.save(); g2.fillStyle = '#e8e8e0'; g2.font = 'bold 28px monospace'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
        g2.translate(w - 92, h * 0.5); g2.rotate(-Math.PI * 0.5); g2.fillText('27', 0, 0); g2.restore();
      });
      const rw = new T.Mesh(new T.PlaneGeometry(2200, 60), new T.MeshStandardMaterial({ map: rwTex, roughness: 0.85, metalness: 0.04, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.8, polygonOffsetUnits: -1.8 }));
      rw.rotation.x = -Math.PI * 0.5; rw.position.set(cx, 0.14, rz); rw.receiveShadow = true; rw.renderOrder = -6; scene.add(rw);
      const ap = new T.Mesh(new T.PlaneGeometry(420, 80), new T.MeshStandardMaterial({ color: 0x4f535a, roughness: 0.88, metalness: 0.03, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.8, polygonOffsetUnits: -1.8 }));
      ap.rotation.x = -Math.PI * 0.5; ap.position.set(cx, 0.13, az); ap.receiveShadow = true; ap.renderOrder = -7; scene.add(ap);

      // Modern Airport Terminal & Radar ATC Control Tower
      const g = new T.Group(); g.position.set(cx, 0, az - 70);
      addBx(g, 152, 14, 50, mTravLight, 0, 0, 0);
      addBx(g, 148, 8.5, 1.2, mGlassBlue, 0, 3.2, 25.1);
      addBx(g, 160, 2.2, 60, mSteel, 0, 14, 2);
      // Curved modern roof fins
      for (let i = -3; i <= 3; i++) addBx(g, 2.2, 2.8, 62, mTravDark, i * 22, 15.8, 2);
      // ATC Control Tower
      addCyl(g, 3.0, 4.4, 46, mTravLight, 100, 0, -20, 14);
      addCyl(g, 8.6, 5.4, 2.4, mTravDark, 100, 44.5, -20, 14);
      addCyl(g, 8.4, 7.2, 7.5, mGlassBlue, 100, 46.9, -20, 14);
      addCyl(g, 8.8, 8.8, 1.4, mSteel, 100, 54.4, -20, 14);
      // Rotating airport surveillance radar dish
      const radar = new T.Group(); radar.position.set(100, 57.5, -20);
      const dish = new T.Mesh(new T.BoxGeometry(6.5, 1.6, 0.8), mTravLight); radar.add(dish);
      g.add(radar); landmarkAnim.radars.push(radar);
      const tBeacon = new T.Mesh(new T.SphereGeometry(0.55, 8, 6), new T.MeshBasicMaterial({ color: 0xff2222 }));
      tBeacon.position.set(100, 59.5, -20); g.add(tBeacon); landmarkAnim.beacons.push(tBeacon);

      scene.add(g); colBox(cx - 75, cx + 75, az - 95, az - 45); colCirc(cx + 100, az - 90, 6);
      suppressRect(cx - 1150, cx + 1150, az - 105, rz + 60);
      landmark('Etimesgut Havalimanı', cx, az - 70, 92, 132, '#82b1ff');
      if (setupFly && spawnVehicle) {
        for (const x of [cx - 160, cx + 160]) setupFly(spawnVehicle('plane', x, az, Math.PI * 0.5));
      }

      // Helipad with glowing perimeter beacons
      if (P.helipad) {
        const hx = P.helipad.x, hz = P.helipad.z;
        const tx2 = mkTex(128, 128, (g2) => {
          g2.fillStyle = '#363b42'; g2.fillRect(0, 0, 128, 128);
          g2.strokeStyle = '#ffd54a'; g2.lineWidth = 6; g2.beginPath(); g2.arc(64, 64, 52, 0, TAU); g2.stroke();
          g2.strokeStyle = '#f4f4f0'; g2.lineWidth = 10;
          g2.beginPath(); g2.moveTo(42, 34); g2.lineTo(42, 94); g2.moveTo(86, 34); g2.lineTo(86, 94); g2.moveTo(42, 64); g2.lineTo(86, 64); g2.stroke();
        });
        const pad = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshStandardMaterial({ map: tx2, roughness: 0.82, metalness: 0.05, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -0.8, polygonOffsetUnits: -1.8 }));
        pad.rotation.x = -Math.PI * 0.5; pad.position.set(hx, 0.19, hz); pad.receiveShadow = true; pad.renderOrder = -5; scene.add(pad);
        const hLightMat = new T.MeshBasicMaterial({ color: 0x3dff8b });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const lm = new T.Mesh(new T.SphereGeometry(0.32, 6, 4), hLightMat);
          lm.position.set(hx + Math.cos(a) * 11.4, 0.38, hz + Math.sin(a) * 11.4);
          scene.add(lm);
        }
        landmarkAnim.heliLights.push(hLightMat);
        if (setupFly && spawnVehicle) setupFly(spawnVehicle('heli', hx, hz, 0));
        if (label) label('Helikopter Pisti', hx, 40, hz, 70, '#82b1ff');
        LANDMARK_DOTS.push({ name: 'Helikopter pisti', x: hx, z: hz, color: '#82b1ff' });
      }
    }

    /* ---- 13. v3.0 Esenboğa Uluslararası Havalimanı & Yeni Ankara Bölgeleri ---- */
    {
      const esb = LL(40.1281, 32.9951);
      const ex = esb.x, ez = esb.z;
      const g = new T.Group();
      const gy = typeof window.groundHeight === 'function' ? window.groundHeight(ex, ez) : 0;
      g.position.set(ex, gy, ez);
      const termMat = std(0xe5ecf2, 0.42, 0.2);
      const glassMat = std(0x3a6485, 0.14, 0.72);
      const roofMat = std(0x475569, 0.52, 0.4);
      const term = new T.Mesh(new T.BoxGeometry(220, 18, 64), termMat); term.position.set(0, 9, 0); g.add(term);
      const roof = new T.Mesh(new T.BoxGeometry(232, 3, 72), roofMat); roof.position.set(0, 19.5, 0); g.add(roof);
      const fac = new T.Mesh(new T.BoxGeometry(210, 10, 2), glassMat); fac.position.set(0, 9, 32.5); g.add(fac);
      const twr = new T.Mesh(new T.CylinderGeometry(4, 5.5, 58, 12), termMat); twr.position.set(135, 29, -15); g.add(twr);
      const cab = new T.Mesh(new T.CylinderGeometry(9.5, 7, 9, 12), glassMat); cab.position.set(135, 62, -15); g.add(cab);
      scene.add(g);
      if (colBox) colBox(ex - 110, ex + 110, ez - 32, ez + 32, 22);
      if (colCirc) colCirc(ex + 135, ez - 15, 7, 68);
      if (suppress) suppress(ex, ez, 150);
      if (landmark) landmark('Esenboğa Havalimanı', ex, ez, 96, 150, '#82b1ff');
      if (setupFly && spawnVehicle) {
        setupFly(spawnVehicle('plane', ex - 40, ez + 120, Math.PI * 0.18));
      }
      // Extra v3.0 newly-merged region labels
      const extraSpots = [
        ['Mogan Gölü', 39.7760, 32.7960, '#38bdf8'],
        ['Eymir Gölü', 39.8230, 32.8300, '#38bdf8'],
        ['Gölbaşı',    39.7930, 32.8090, '#ffd54a'],
        ['Sincan',     39.9740, 32.5810, '#ffd54a'],
        ['Eryaman',    39.9790, 32.6330, '#ffd54a'],
        ['Ümitköy',    39.8980, 32.6950, '#ffd54a'],
        ['İncek',      39.8220, 32.7120, '#ffd54a'],
        ['Bağlum',     40.0560, 32.8450, '#ffd54a'],
      ];
      for (const sp of extraSpots) {
        const pt = LL(sp[1], sp[2]);
        const py = (typeof window.groundHeight === 'function' ? window.groundHeight(pt.x, pt.z) : 0) + 95;
        if (label) label(sp[0], pt.x, py, pt.z, 240, sp[3]);
        LANDMARK_DOTS.push({ name: sp[0], x: pt.x, z: pt.z, color: sp[3] });
      }
    }

    /* ---- 14. Ambient Flocks of Circling Ankara Pigeons / Birds (24 shared-geo 2-wing V-silhouettes) ---- */
    {
      const birdsGroup = new T.Group();
      birdsGroup.name = 'AnkaraBirdFlocks';
      birdsGroup.userData._demLifted = true; // Heights include local DEM groundHeight directly

      // Single lightweight shared wing geometry (swept V-silhouette feather wing anchored at x = 0)
      const wingGeo = new T.BufferGeometry();
      const wingVerts = new Float32Array([
        0.0, 0.0,  0.14,   0.46, 0.03,  0.04,   0.0, 0.0, -0.14,
        0.46, 0.03, 0.04,  0.64, 0.01, -0.12,   0.0, 0.0, -0.14
      ]);
      wingGeo.setAttribute('position', new T.BufferAttribute(wingVerts, 3));
      wingGeo.computeVertexNormals();
      const birdMat = new T.MeshLambertMaterial({ color: 0x48525e, side: T.DoubleSide });

      const flockCenters = [
        { cx: (P.guvenpark ? P.guvenpark.x : (P.kizilay ? P.kizilay.x : 20)), cz: (P.guvenpark ? P.guvenpark.z : (P.kizilay ? P.kizilay.z : -80)), rMin: 18, rMax: 34, dir: 1 },
        { cx: (P.ulus ? P.ulus.x : -48), cz: (P.ulus ? P.ulus.z : -2225), rMin: 20, rMax: 38, dir: -1 },
        { cx: (P.genclik ? P.genclik.x : -455), cz: (P.genclik ? P.genclik.z : -1727), rMin: 24, rMax: 44, dir: 1 }
      ];

      for (let f = 0; f < flockCenters.length; f++) {
        const fc = flockCenters[f];
        const groundY = typeof window.groundHeight === 'function' ? window.groundHeight(fc.cx, fc.cz) : 0;
        for (let b = 0; b < 8; b++) {
          const seed = hashInt(f * 31 + b, b * 17 + 7) / 4294967296;
          const seed2 = hashInt(b * 23 + 3, f * 41 + 11) / 4294967296;
          const grp = new T.Group();
          const rw = new T.Mesh(wingGeo, birdMat);
          const lw = new T.Mesh(wingGeo, birdMat);
          lw.scale.x = -1;
          grp.add(rw);
          grp.add(lw);
          const sc = 0.85 + seed * 0.42;
          grp.scale.set(sc, sc, sc);
          birdsGroup.add(grp);

          landmarkAnim.birds.push({
            grp,
            lw,
            rw,
            cx: fc.cx + (seed - 0.5) * 14,
            cz: fc.cz + (seed2 - 0.5) * 14,
            baseY: groundY + 16 + seed * 16, // 16..32 m above ground
            radius: fc.rMin + seed2 * (fc.rMax - fc.rMin),
            speed: fc.dir * (0.24 + seed * 0.14),
            angle: (b / 8) * TAU + f * 1.3 + seed * 0.4,
            bobAmp: 0.9 + seed2 * 1.4,
            bobFreq: 0.75 + seed * 0.55,
            flapFreq: 7.2 + seed2 * 3.4,
            flapPhase: seed * TAU,
            glideOffset: seed2 * TAU
          });
        }
      }
      scene.add(birdsGroup);
    }

    // Lift all landmark root groups onto Ankara DEM hills
    if (typeof window.groundHeight === 'function') {
      scene.children.forEach((ch) => {
        if (ch && ch.isGroup && ch.name !== 'AnkaraDEMTerrain' && ch.name !== 'AnkaraInteractiveSpots' && !(ch.userData && ch.userData._demLifted)) {
          const cx = ch.position.x, cz = ch.position.z;
          if ((Math.abs(cx) > 20 || Math.abs(cz) > 20) && ch.position.y >= -1 && ch.position.y < 2) {
            ch.position.y += window.groundHeight(cx, cz);
            ch.userData._demLifted = true;
          }
        }
      });
    }

    /* ---- 15. Living Ankara Wildlife (Street Cats, Dogs, Scattering Ground Pigeons) & Ambient Wind Leaves ---- */
    buildAnkaraWildlifeAndWind(T, scene, P, ctx);

    return {
      ferris: landmarkAnim.ferris,
      flags: landmarkAnim.flags,
      beacons: landmarkAnim.beacons,
      fountains: landmarkAnim.fountains,
      atakuleLights: landmarkAnim.atakuleLights,
      birds: landmarkAnim.birds,
      animals: landmarkAnim.animals,
      groundPigeons: landmarkAnim.groundPigeons,
      windParticles: landmarkAnim.windParticles
    };
  }

  /* ==========================================================================
     6B. GTA V Breakaway Pole/Bollard Physics (knockProp) & Tree Leaf Burst
     ========================================================================== */
  function knockProp(collider, impVx, impVz, ctx) {
    if (!collider || collider.broken) return false;
    collider.broken = true;
    collider._origR = collider.r;
    collider.r = -10; // immediately clear collision radius for vanilla pushOut

    const T = (ctx && ctx.T) || _lastT || window.THREE;
    const scene = (ctx && ctx.scene) || _lastScene;

    // 1. Hide original instanced mesh or group
    if (collider.instMesh && collider.instIdx !== undefined && T) {
      const sc = getScratch(T);
      sc.m.makeScale(0, 0, 0);
      sc.m.setPosition(0, -9999, 0);
      collider.instMesh.setMatrixAt(collider.instIdx, sc.m);
      collider.instMesh.instanceMatrix.needsUpdate = true;
      if (collider.headMesh) {
        collider.headMesh.setMatrixAt(collider.instIdx, sc.m);
        collider.headMesh.instanceMatrix.needsUpdate = true;
      }
      if (collider.poolMesh) {
        collider.poolMesh.setMatrixAt(collider.instIdx, sc.m);
        collider.poolMesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (collider.group) {
      collider.group.visible = false;
    }

    if (!T || !scene) return true;
    const D = ensureDecoAssets(T);

    // 2. Cap active falling props pool at max 18 (recycle oldest)
    while (_fallingProps.length >= 18) {
      const old = _fallingProps.shift();
      if (old && old.obj && old.scene) old.scene.remove(old.obj);
    }

    const isBollard = collider.kind === 'bollard';
    const isTL = !isBollard && !!collider.group;
    let obj;
    if (isBollard) {
      obj = new T.Mesh(D.bollardGeo, D.mats.bollard);
      obj.renderOrder = 10;
      obj.userData.sharedGeo = obj.userData.sharedMat = true;
    } else if (isTL) {
      obj = new T.Mesh(D.tlStructure, D.mats.tlBody);
      obj.renderOrder = 10;
      obj.userData.sharedGeo = obj.userData.sharedMat = true;
    } else {
      obj = new T.Group();
      const poleM = new T.Mesh(D.lampPole, D.mats.pole);
      poleM.renderOrder = 10;
      poleM.userData.sharedGeo = poleM.userData.sharedMat = true;
      const headM = new T.Mesh(D.lampHead, D.mats.lampLed);
      headM.position.set(0, 7.52, 1.85);
      headM.renderOrder = 10;
      headM.userData.sharedGeo = headM.userData.sharedMat = true;
      obj.add(poleM, headM);
    }
    obj.userData._demLifted = true;

    const surfY = getSurfaceHeight(collider.x, collider.z, true, false);
    obj.position.set(collider.x, surfY, collider.z);
    obj.rotation.set(0, collider.rotY || 0, 0);
    scene.add(obj);

    let vx = (impVx || 0) * 0.55;
    let vz = (impVz || 0) * 0.55;
    let spd = Math.hypot(vx, vz);
    if (spd < 2.4) {
      const ang = (collider.rotY || 0) + 0.4;
      vx = Math.sin(ang) * 2.8;
      vz = Math.cos(ang) * 2.8;
      spd = 2.8;
    }
    const dirX = vx / spd;
    const dirZ = vz / spd;
    // Right-hand tumble axis so top (+Y) falls forward along impact direction (dirX, dirZ)
    const axis = new T.Vector3(dirZ, 0, -dirX).normalize();
    const vy = 3.2 + Math.random() * 2.3; // 3.2..5.5 m/s upward launch
    const angVel = clamp(spd * 0.36 + (isBollard ? 3.2 : 1.6), 3.0, 9.2);

    _fallingProps.push({
      obj,
      scene,
      isBollard,
      x: collider.x,
      y: surfY,
      z: collider.z,
      vx,
      vy,
      vz,
      axis,
      angVel,
      spinY: (Math.random() - 0.5) * (isBollard ? 4.5 : 1.6),
      settled: false,
      age: 0,
      bounces: 0
    });
    return true;
  }

  function updateFallingProps(dt) {
    if (!_fallingProps.length || dt <= 0) return;
    const T = _lastT || window.THREE;
    if (!T) return;
    const sc = getScratch(T);
    const dq = sc.q;
    const curUp = sc.v;

    for (let i = _fallingProps.length - 1; i >= 0; i--) {
      const p = _fallingProps[i];
      p.age += dt;
      if (p.age > 16.0) {
        if (p.scene && p.obj) p.scene.remove(p.obj);
        _fallingProps.splice(i, 1);
        continue;
      }

      const restOff = p.isBollard ? 0.08 : 0.16;
      const gy = getSurfaceHeight(p.x, p.z, false) + restOff;

      if (!p.settled) {
        p.vy -= 20.0 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        // Tumble around impact axis in world space
        dq.setFromAxisAngle(p.axis, p.angVel * dt);
        p.obj.quaternion.premultiply(dq);
        if (Math.abs(p.spinY) > 0.02) {
          sc.e.set(0, p.spinY * dt, 0);
          dq.setFromEuler(sc.e);
          p.obj.quaternion.premultiply(dq);
        }

        if (p.y <= gy) {
          p.y = gy;
          if (p.vy < -1.35 && p.bounces < 3) {
            p.vy = -p.vy * 0.32;
            p.vx *= 0.64;
            p.vz *= 0.64;
            p.angVel *= 0.56;
            p.spinY *= 0.55;
            p.bounces++;
          } else {
            p.vy = 0;
            p.settled = true;
          }
        }
      } else {
        // Smooth settling flat onto asphalt
        const damp = Math.exp(-7.5 * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y += (gy - p.y) * Math.min(1, dt * 10);

        curUp.set(0, 1, 0).applyQuaternion(p.obj.quaternion);
        if (Math.abs(curUp.y) > 0.08) {
          const tipRate = (curUp.y > 0 ? 1 : -1) * Math.min(4.2, Math.abs(curUp.y) * 6.5) * dt;
          dq.setFromAxisAngle(p.axis, tipRate);
          p.obj.quaternion.premultiply(dq);
        }
        p.angVel *= damp;
      }

      p.obj.position.set(p.x, p.y, p.z);
    }
  }

  function spawnLeafBurst(Targ, sceneArg, x, y, z) {
    const T = Targ || _lastT || window.THREE;
    const scene = sceneArg || _lastScene;
    if (!T || !scene) return false;

    if (!_leafBurstGeo) {
      _leafBurstGeo = new T.PlaneGeometry(0.32, 0.20);
    }
    // Cap simultaneous leaf bursts at 8
    while (_leafBursts.length >= 8) {
      const old = _leafBursts.shift();
      if (old && old.mesh) {
        if (old.scene) old.scene.remove(old.mesh);
        if (old.mat && old.mat.dispose) old.mat.dispose();
      }
    }

    const COUNT = 24;
    const mat = new T.MeshBasicMaterial({
      color: 0xffffff,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false
    });
    const inst = new T.InstancedMesh(_leafBurstGeo, mat, COUNT);
    inst.frustumCulled = false;
    inst.renderOrder = 13;
    inst.userData.sharedGeo = true;
    inst.userData._demLifted = true;

    const palette = [0x4c9137, 0x67a33d, 0x809c3b, 0x3f7b30, 0xcba134, 0xdfb93d];
    const leaves = [];
    const sc = getScratch(T);
    const baseY = (y !== undefined && y !== null) ? y : (getSurfaceHeight(x, z, true, false) + 4.2);

    for (let i = 0; i < COUNT; i++) {
      const ang = (i / COUNT) * TAU + (Math.random() - 0.5) * 0.45;
      const spd = 1.6 + Math.random() * 3.4;
      const lf = {
        x: x + (Math.random() - 0.5) * 1.4,
        y: baseY + (Math.random() - 0.5) * 1.5,
        z: z + (Math.random() - 0.5) * 1.4,
        vx: Math.cos(ang) * spd,
        vy: 0.8 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        rx: Math.random() * TAU,
        ry: Math.random() * TAU,
        rz: Math.random() * TAU,
        vrx: (Math.random() - 0.5) * 6.0,
        vry: (Math.random() - 0.5) * 5.2,
        vrz: (Math.random() - 0.5) * 5.5,
        phase: Math.random() * TAU,
        sc: 0.72 + Math.random() * 0.62
      };
      leaves.push(lf);
      sc.c.setHex(palette[i % palette.length]);
      inst.setColorAt(i, sc.c);
      sc.e.set(lf.rx, lf.ry, lf.rz);
      sc.q.setFromEuler(sc.e);
      sc.v.set(lf.x, lf.y, lf.z);
      sc.s.set(lf.sc, lf.sc, lf.sc);
      sc.m.compose(sc.v, sc.q, sc.s);
      inst.setMatrixAt(i, sc.m);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);

    _leafBursts.push({ mesh: inst, mat, scene, leaves, age: 0, maxAge: 3.2 });
    return true;
  }

  function updateLeafBursts(dt, time) {
    if (!_leafBursts.length || dt <= 0) return;
    const T = _lastT || window.THREE;
    if (!T) return;
    const sc = getScratch(T);
    const windStr = _windUniforms.uWind.value || 0.35;
    const windX = Math.cos(0.55) * (1.2 + windStr * 2.8);
    const windZ = Math.sin(0.55) * (1.2 + windStr * 2.8);

    for (let bi = _leafBursts.length - 1; bi >= 0; bi--) {
      const b = _leafBursts[bi];
      b.age += dt;
      if (b.age >= b.maxAge) {
        if (b.scene && b.mesh) b.scene.remove(b.mesh);
        if (b.mat && b.mat.dispose) b.mat.dispose();
        _leafBursts.splice(bi, 1);
        continue;
      }
      // Clean fade out over last 1.2s
      b.mat.opacity = clamp(1.0 - smoothstep(b.maxAge - 1.2, b.maxAge, b.age), 0, 1);
      const drag = Math.exp(-2.1 * dt);
      const leaves = b.leaves;
      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        lf.vx = lf.vx * drag + (windX + Math.sin(time * 3.1 + lf.phase) * 0.9) * dt * 1.4;
        lf.vz = lf.vz * drag + (windZ + Math.cos(time * 2.7 + lf.phase) * 0.9) * dt * 1.4;
        lf.vy = Math.max(-1.65, lf.vy - 3.6 * dt + Math.sin(time * 4.5 + lf.phase) * 0.55 * dt);
        lf.x += lf.vx * dt;
        lf.y += lf.vy * dt;
        lf.z += lf.vz * dt;
        lf.rx += lf.vrx * dt;
        lf.ry += lf.vry * dt;
        lf.rz += lf.vrz * dt;

        sc.e.set(lf.rx, lf.ry, lf.rz);
        sc.q.setFromEuler(sc.e);
        sc.v.set(lf.x, lf.y, lf.z);
        sc.s.set(lf.sc, lf.sc, lf.sc);
        sc.m.compose(sc.v, sc.q, sc.s);
        b.mesh.setMatrixAt(i, sc.m);
      }
      b.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* ==========================================================================
     6C. Living Ankara Wildlife (Street Cats, Dogs, Ground Pigeons) & Wind Leaves
     ========================================================================== */
  function ensureWildlifeAssets(T) {
    if (_wildlifeAssets) return _wildlifeAssets;

    const mkMat = (hex, rough) => {
      const m = new T.MeshStandardMaterial({ color: hex, roughness: rough || 0.85, metalness: 0.02 });
      m.userData.sharedMat = true;
      return m;
    };

    // Shared Cat geometries (articulated limbs pivoted at top)
    const catBody = new T.BoxGeometry(0.22, 0.21, 0.48);
    const catChest = new T.BoxGeometry(0.20, 0.19, 0.16);
    const catHead = new T.BoxGeometry(0.18, 0.16, 0.18);
    const catMuzzle = new T.BoxGeometry(0.09, 0.06, 0.07);
    const catEar = new T.ConeGeometry(0.042, 0.085, 4);
    const catLeg = new T.BoxGeometry(0.052, 0.22, 0.055);
    catLeg.translate(0, -0.11, 0);
    const catTail1 = new T.CylinderGeometry(0.022, 0.026, 0.24, 5);
    catTail1.translate(0, 0.12, 0);
    const catTail2 = new T.CylinderGeometry(0.016, 0.022, 0.18, 5);
    catTail2.translate(0, 0.09, 0);
    const eyeGeo = new T.BoxGeometry(0.026, 0.026, 0.02);

    // Shared Dog geometries
    const dogBody = new T.BoxGeometry(0.34, 0.32, 0.76);
    const dogHead = new T.BoxGeometry(0.24, 0.22, 0.26);
    const dogSnout = new T.BoxGeometry(0.13, 0.11, 0.18);
    const dogEar = new T.BoxGeometry(0.05, 0.14, 0.09);
    const dogLeg = new T.BoxGeometry(0.082, 0.36, 0.085);
    dogLeg.translate(0, -0.18, 0);
    const dogTail = new T.CylinderGeometry(0.028, 0.042, 0.34, 5);
    dogTail.translate(0, 0.17, 0);

    // Shared Ground Pigeon geometries (plump Ankara pigeon with articulated wings & head-bob)
    const pigBody = new T.SphereGeometry(0.125, 8, 6);
    pigBody.scale(0.85, 0.92, 1.38);
    const pigNeck = new T.CylinderGeometry(0.062, 0.082, 0.09, 7);
    const pigHead = new T.SphereGeometry(0.062, 7, 5);
    const pigBeak = new T.ConeGeometry(0.018, 0.065, 5);
    pigBeak.rotateX(Math.PI * 0.5);
    const pigWing = new T.BoxGeometry(0.22, 0.022, 0.18);
    pigWing.translate(0.11, 0, -0.02);
    const pigWingTip = new T.BoxGeometry(0.11, 0.018, 0.13);
    pigWingTip.translate(0.24, 0, -0.05);
    const pigTail = new T.BoxGeometry(0.11, 0.018, 0.16);
    pigTail.translate(0, 0, -0.08);
    const pigFoot = new T.BoxGeometry(0.022, 0.075, 0.022);

    // Soft ambient drifting leaf/dust sprite texture
    const leafTex = mkCanvasTex(T, 32, 32, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.save();
      g.translate(16, 16);
      g.rotate(0.4);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(0, 0, 12, 6.5, 0, 0, TAU);
      g.fill();
      g.restore();
    }, false, true);

    _wildlifeAssets = {
      catBody, catChest, catHead, catMuzzle, catEar, catLeg, catTail1, catTail2, eyeGeo,
      dogBody, dogHead, dogSnout, dogEar, dogLeg, dogTail,
      pigBody, pigNeck, pigHead, pigBeak, pigWing, pigWingTip, pigTail, pigFoot,
      leafTex,
      eyeMat: mkMat(0x16181c, 0.25),
      nosePink: mkMat(0xd99296, 0.55),
      noseDark: mkMat(0x1c1816, 0.35),
      catCoats: [
        { body: mkMat(0xf4f1eb, 0.88), accent: mkMat(0xe8e2d8, 0.90), paw: mkMat(0xf7f5f0, 0.88) }, // White Ankara Angora
        { body: mkMat(0xd98438, 0.86), accent: mkMat(0xa85b1e, 0.88), paw: mkMat(0xf3dec0, 0.88) }, // Ginger Tabby (Sarman)
        { body: mkMat(0x23262c, 0.82), accent: mkMat(0x191c20, 0.84), paw: mkMat(0xf0f0ec, 0.86) }, // Tuxedo (Smokin)
        { body: mkMat(0x7c828a, 0.86), accent: mkMat(0x525860, 0.88), paw: mkMat(0xcbd0d4, 0.88) }  // Gray Tabby (Tekir)
      ],
      dogCoats: [
        { body: mkMat(0xd2a359, 0.88), accent: mkMat(0x463628, 0.86), chest: mkMat(0xead6ae, 0.90) }, // Golden Anatolian
        { body: mkMat(0x91663f, 0.88), accent: mkMat(0x3a281a, 0.86), chest: mkMat(0xbe946b, 0.90) }, // Tan / Brown
        { body: mkMat(0x292c32, 0.84), accent: mkMat(0x1e2024, 0.86), chest: mkMat(0xb98249, 0.88) }  // Black-Tan
      ],
      pigBodyMat: mkMat(0x7d8a96, 0.80),
      pigBodyLightMat: mkMat(0x96a1ab, 0.82),
      pigNeckMat: mkMat(0x388474, 0.42),
      pigDarkMat: mkMat(0x2c323a, 0.78),
      pigBeakMat: mkMat(0x444240, 0.65),
      pigFootMat: mkMat(0xb8584e, 0.82)
    };
    return _wildlifeAssets;
  }

  function setRenderOrderTree(obj, ord) {
    obj.renderOrder = ord;
    if (obj.children) {
      for (let i = 0; i < obj.children.length; i++) setRenderOrderTree(obj.children[i], ord);
    }
  }

  function buildCatModel(T, A, coatIdx) {
    const coat = A.catCoats[coatIdx % A.catCoats.length];
    const grp = new T.Group();
    grp.userData._demLifted = true;

    const body = new T.Mesh(A.catBody, coat.body);
    body.position.set(0, 0.27, 0);
    body.castShadow = true;
    grp.add(body);

    const chest = new T.Mesh(A.catChest, coat.paw);
    chest.position.set(0, 0.25, 0.19);
    grp.add(chest);

    const head = new T.Group();
    head.position.set(0, 0.37, 0.25);
    const skull = new T.Mesh(A.catHead, coat.body);
    head.add(skull);
    const muzzle = new T.Mesh(A.catMuzzle, coat.paw);
    muzzle.position.set(0, -0.025, 0.10);
    head.add(muzzle);
    const nose = new T.Mesh(A.eyeGeo, coatIdx === 0 ? A.nosePink : A.noseDark);
    nose.position.set(0, -0.015, 0.138);
    head.add(nose);
    for (const sx of [-1, 1]) {
      const ear = new T.Mesh(A.catEar, coat.accent);
      ear.position.set(sx * 0.062, 0.105, 0.01);
      ear.rotation.z = -sx * 0.18;
      head.add(ear);
      const eye = new T.Mesh(A.eyeGeo, A.eyeMat);
      eye.position.set(sx * 0.048, 0.022, 0.088);
      head.add(eye);
    }
    grp.add(head);

    // 4 articulated legs
    const legCoords = [[-0.075, 0.22, 0.16], [0.075, 0.22, 0.16], [-0.075, 0.22, -0.16], [0.075, 0.22, -0.16]];
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const leg = new T.Mesh(A.catLeg, i < 2 ? coat.paw : coat.body);
      leg.position.set(legCoords[i][0], legCoords[i][1], legCoords[i][2]);
      grp.add(leg);
      legs.push(leg);
    }

    // Curved upward swaying tail
    const tail = new T.Group();
    tail.position.set(0, 0.34, -0.23);
    tail.rotation.x = -0.58;
    const t1 = new T.Mesh(A.catTail1, coat.accent);
    const t2 = new T.Mesh(A.catTail2, coat.body);
    t2.position.set(0, 0.23, 0);
    t2.rotation.x = 0.52;
    t1.add(t2);
    tail.add(t1);
    grp.add(tail);

    setRenderOrderTree(grp, 12);
    return { grp, body, head, tail, legs };
  }

  function buildDogModel(T, A, coatIdx) {
    const coat = A.dogCoats[coatIdx % A.dogCoats.length];
    const grp = new T.Group();
    grp.userData._demLifted = true;

    const body = new T.Mesh(A.dogBody, coat.body);
    body.position.set(0, 0.46, 0);
    body.castShadow = true;
    grp.add(body);

    const head = new T.Group();
    head.position.set(0, 0.61, 0.39);
    const skull = new T.Mesh(A.dogHead, coat.body);
    head.add(skull);
    const snout = new T.Mesh(A.dogSnout, coat.accent);
    snout.position.set(0, -0.035, 0.19);
    head.add(snout);
    const nose = new T.Mesh(A.eyeGeo, A.noseDark);
    nose.scale.set(1.5, 1.3, 1.2);
    nose.position.set(0, -0.01, 0.285);
    head.add(nose);
    for (const sx of [-1, 1]) {
      const ear = new T.Mesh(A.dogEar, coat.accent);
      ear.position.set(sx * 0.135, 0.02, -0.01);
      ear.rotation.z = sx * 0.26;
      head.add(ear);
      const eye = new T.Mesh(A.eyeGeo, A.eyeMat);
      eye.scale.set(1.25, 1.25, 1.0);
      eye.position.set(sx * 0.068, 0.038, 0.128);
      head.add(eye);
    }
    grp.add(head);

    const legCoords = [[-0.12, 0.36, 0.25], [0.12, 0.36, 0.25], [-0.12, 0.36, -0.25], [0.12, 0.36, -0.25]];
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const leg = new T.Mesh(A.dogLeg, coat.chest);
      leg.position.set(legCoords[i][0], legCoords[i][1], legCoords[i][2]);
      grp.add(leg);
      legs.push(leg);
    }

    const tail = new T.Group();
    tail.position.set(0, 0.57, -0.37);
    tail.rotation.x = -0.82;
    const tMesh = new T.Mesh(A.dogTail, coat.body);
    tail.add(tMesh);
    grp.add(tail);

    setRenderOrderTree(grp, 12);
    return { grp, body, head, tail, legs };
  }

  function buildGroundPigeonModel(T, A, variant) {
    const grp = new T.Group();
    grp.userData._demLifted = true;

    const body = new T.Mesh(A.pigBody, variant ? A.pigBodyLightMat : A.pigBodyMat);
    body.position.set(0, 0.15, 0);
    grp.add(body);

    const headPivot = new T.Group();
    headPivot.position.set(0, 0.20, 0.10);
    const neck = new T.Mesh(A.pigNeck, A.pigNeckMat);
    neck.position.set(0, 0.03, 0.02);
    headPivot.add(neck);
    const head = new T.Mesh(A.pigHead, A.pigBodyMat);
    head.position.set(0, 0.095, 0.045);
    headPivot.add(head);
    const beak = new T.Mesh(A.pigBeak, A.pigBeakMat);
    beak.position.set(0, 0.09, 0.115);
    headPivot.add(beak);
    grp.add(headPivot);

    // Articulated right & left wings with dark wingtips
    const rw = new T.Group();
    rw.position.set(0.08, 0.18, 0.01);
    rw.add(new T.Mesh(A.pigWing, A.pigBodyMat));
    rw.add(new T.Mesh(A.pigWingTip, A.pigDarkMat));
    const lw = new T.Group();
    lw.position.set(-0.08, 0.18, 0.01);
    lw.scale.x = -1;
    lw.add(new T.Mesh(A.pigWing, A.pigBodyMat));
    lw.add(new T.Mesh(A.pigWingTip, A.pigDarkMat));
    grp.add(rw, lw);

    const tail = new T.Mesh(A.pigTail, A.pigDarkMat);
    tail.position.set(0, 0.13, -0.14);
    tail.rotation.x = -0.22;
    grp.add(tail);

    for (const sx of [-0.038, 0.038]) {
      const ft = new T.Mesh(A.pigFoot, A.pigFootMat);
      ft.position.set(sx, 0.038, 0);
      grp.add(ft);
    }

    setRenderOrderTree(grp, 12);
    return { grp, head: headPivot, rw, lw };
  }

  function buildAnkaraWildlifeAndWind(T, scene, P, ctx) {
    if (!T || !scene) return;
    const A = ensureWildlifeAssets(T);
    const kiz = P.kizilay || { x: 0, z: 0 };
    const guv = P.guvenpark || { x: -45, z: 120 };
    const ulus = P.ulus || { x: -48, z: -2225 };
    const gen = P.genclik || { x: -455, z: -1727 };
    const ataturkMid1 = { x: (kiz.x + guv.x) * 0.5 + 14, z: (kiz.z + guv.z) * 0.5 };
    const ataturkMid2 = { x: kiz.x + 16, z: kiz.z - 160 };

    // 1. 16 Roaming Street Animals (9 Ankara Street Cats + 7 Friendly Street Dogs)
    const animalsGroup = new T.Group();
    animalsGroup.name = 'AnkaraWildlifeAnimals';
    animalsGroup.userData._demLifted = true;

    const animalSpecs = [
      // 9 Cats across Kızılay, Güvenpark, Atatürk Bulvarı sidewalks, Ulus, Gençlik Parkı
      { kind: 'cat', coat: 0, x: guv.x + 14,       z: guv.z - 12,      r: 22 },
      { kind: 'cat', coat: 1, x: guv.x - 16,       z: guv.z + 24,      r: 24 },
      { kind: 'cat', coat: 2, x: kiz.x + 22,       z: kiz.z + 18,      r: 20 },
      { kind: 'cat', coat: 3, x: kiz.x - 24,       z: kiz.z - 16,      r: 22 },
      { kind: 'cat', coat: 0, x: ataturkMid1.x,    z: ataturkMid1.z,   r: 26 },
      { kind: 'cat', coat: 1, x: ataturkMid2.x,    z: ataturkMid2.z,   r: 26 },
      { kind: 'cat', coat: 2, x: ulus.x + 18,      z: ulus.z + 14,     r: 24 },
      { kind: 'cat', coat: 3, x: ulus.x - 19,      z: ulus.z - 15,     r: 24 },
      { kind: 'cat', coat: 0, x: gen.x + 26,       z: gen.z + 18,      r: 28 },
      // 7 Dogs across Güvenpark, Kızılay, Atatürk Bulvarı, Ulus, Gençlik Parkı
      { kind: 'dog', coat: 0, x: guv.x + 22,       z: guv.z + 16,      r: 28 },
      { kind: 'dog', coat: 1, x: guv.x - 20,       z: guv.z - 18,      r: 28 },
      { kind: 'dog', coat: 2, x: kiz.x + 28,       z: kiz.z - 22,      r: 24 },
      { kind: 'dog', coat: 0, x: ataturkMid1.x - 28, z: ataturkMid1.z + 25, r: 28 },
      { kind: 'dog', coat: 1, x: ulus.x + 24,      z: ulus.z - 20,     r: 26 },
      { kind: 'dog', coat: 0, x: gen.x - 22,       z: gen.z + 32,      r: 32 },
      { kind: 'dog', coat: 2, x: gen.x + 14,       z: gen.z - 24,      r: 30 }
    ];

    for (let i = 0; i < animalSpecs.length; i++) {
      const sp = animalSpecs[i];
      const seed = hashInt(i * 47 + 13, sp.coat * 31 + 7) / 4294967296;
      const seed2 = hashInt(i * 29 + 5, 911 + i * 19) / 4294967296;
      const mdl = sp.kind === 'cat' ? buildCatModel(T, A, sp.coat) : buildDogModel(T, A, sp.coat);
      const sc = sp.kind === 'cat' ? (0.92 + seed * 0.18) : (0.90 + seed * 0.22);
      mdl.grp.scale.set(sc, sc, sc);
      const gy = getSurfaceHeight(sp.x, sp.z, true, false);
      mdl.grp.position.set(sp.x, gy, sp.z);
      animalsGroup.add(mdl.grp);

      landmarkAnim.animals.push({
        kind: sp.kind,
        grp: mdl.grp,
        body: mdl.body,
        head: mdl.head,
        tail: mdl.tail,
        legs: mdl.legs,
        homeX: sp.x,
        homeZ: sp.z,
        roamR: sp.r,
        x: sp.x,
        z: sp.z,
        heading: seed * TAU,
        targetHeading: seed * TAU,
        speed: 0,
        walkSpeed: sp.kind === 'cat' ? (0.95 + seed * 0.30) : (1.35 + seed * 0.38),
        fleeSpeed: sp.kind === 'cat' ? 3.55 : 4.35,
        state: seed2 < 0.35 ? 'idle' : 'walk',
        stateTimer: 3.0 + seed2 * 5.0,
        gaitPhase: seed * TAU,
        soundTimer: 12.0 + seed * 22.0
      });
    }
    scene.add(animalsGroup);

    // 2. 28 Plump Ground-Pecking Scattering Pigeons in 3 Plaza Flocks (Güvenpark 10, Kızılay 10, Ulus 8)
    const pigeonsGroup = new T.Group();
    pigeonsGroup.name = 'AnkaraGroundPigeons';
    pigeonsGroup.userData._demLifted = true;

    const plazaFlocks = [
      { id: 0, cx: guv.x + 12,  cz: guv.z + 24,  count: 10, rad: 9.5 },  // Güvenpark
      { id: 1, cx: kiz.x + 16,  cz: kiz.z + 14,  count: 10, rad: 9.0 },  // Kızılay Meydanı
      { id: 2, cx: ulus.x + 12, cz: ulus.z + 12, count: 8,  rad: 8.5 }   // Ulus Meydanı
    ];

    let pigIdx = 0;
    for (let f = 0; f < plazaFlocks.length; f++) {
      const fl = plazaFlocks[f];
      for (let k = 0; k < fl.count; k++, pigIdx++) {
        const s1 = hashInt(pigIdx * 37 + 11, f * 53 + 3) / 4294967296;
        const s2 = hashInt(pigIdx * 71 + 19, f * 29 + 17) / 4294967296;
        const s3 = hashInt(pigIdx * 17 + 7,  k * 43 + 23) / 4294967296;
        const ang = (k / fl.count) * TAU + s1 * 0.55;
        const dist = 2.0 + s2 * (fl.rad - 2.0);
        const px = fl.cx + Math.cos(ang) * dist;
        const pz = fl.cz + Math.sin(ang) * dist;
        const gy = getSurfaceHeight(px, pz, true, false);

        const mdl = buildGroundPigeonModel(T, A, pigIdx & 1);
        const sc = 0.90 + s3 * 0.24;
        mdl.grp.scale.set(sc, sc, sc);
        mdl.grp.position.set(px, gy, pz);
        pigeonsGroup.add(mdl.grp);

        landmarkAnim.groundPigeons.push({
          flockId: fl.id,
          grp: mdl.grp,
          head: mdl.head,
          rw: mdl.rw,
          lw: mdl.lw,
          homeX: fl.cx,
          homeZ: fl.cz,
          homeR: fl.rad,
          x: px,
          y: gy,
          z: pz,
          vx: 0,
          vy: 0,
          vz: 0,
          heading: s1 * TAU,
          state: 'ground',
          peckPhase: s2 * TAU,
          walkTimer: 1.5 + s3 * 4.0,
          walking: s1 > 0.45,
          flightTimer: 0,
          circleAlt: 15.0 + s2 * 8.5,
          circleRad: 12.0 + s3 * 11.0,
          circleAng: ang,
          circleDir: (pigIdx & 1) ? 1 : -1,
          flapFreq: 15.5 + s1 * 4.5,
          flapPhase: s3 * TAU
        });
      }
    }
    scene.add(pigeonsGroup);

    // 3. Ambient Drifting Wind Leaves (72-particle THREE.Points around player in 45m radius, renderOrder = 14)
    {
      const N = 72;
      const positions = new Float32Array(N * 3);
      const colors = new Float32Array(N * 3);
      const phases = new Float32Array(N * 3); // [phase, speedMul, altOff]
      const leafCols = [
        [0.44, 0.56, 0.28], // olive leaf
        [0.74, 0.58, 0.24], // warm golden leaf
        [0.64, 0.52, 0.34], // dry autumn leaf
        [0.78, 0.72, 0.58]  // Anatolian wind dust mote
      ];
      for (let i = 0; i < N; i++) {
        const s1 = hashInt(i * 41 + 3, 101) / 4294967296;
        const s2 = hashInt(i * 67 + 9, 211) / 4294967296;
        const s3 = hashInt(i * 89 + 17, 307) / 4294967296;
        positions[i * 3]     = (s1 - 0.5) * 90.0;
        positions[i * 3 + 1] = 1.0 + s2 * 13.0;
        positions[i * 3 + 2] = (s3 - 0.5) * 90.0;
        const lc = leafCols[i % leafCols.length];
        colors[i * 3]     = lc[0];
        colors[i * 3 + 1] = lc[1];
        colors[i * 3 + 2] = lc[2];
        phases[i * 3]     = s1 * TAU;
        phases[i * 3 + 1] = 0.75 + s2 * 0.75;
        phases[i * 3 + 2] = 0.8 + s3 * 12.5;
      }
      const geo = new T.BufferGeometry();
      const posAttr = new T.BufferAttribute(positions, 3);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      const mat = new T.PointsMaterial({
        size: 0.44,
        map: A.leafTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        sizeAttenuation: true
      });
      const pts = new T.Points(geo, mat);
      pts.name = 'AnkaraWindParticles';
      pts.renderOrder = 14;
      pts.frustumCulled = false;
      pts.userData._demLifted = true;
      scene.add(pts);

      landmarkAnim.windParticles = {
        points: pts,
        posAttr,
        positions,
        phases,
        count: N,
        radius: 45.0,
        mat
      };
    }
  }

  function updateWildlifeAndWind(dt, t, worldCtx) {
    if (dt <= 0) return;
    const wctx = worldCtx || {};
    const player = wctx.player || null;
    const vehicles = wctx.vehicles || null;
    const pushOut = typeof wctx.pushOut === 'function' ? wctx.pushOut : null;
    const onSound = typeof wctx.onWildlifeSound === 'function' ? wctx.onWildlifeSound : null;
    const hornActive = !!(wctx.horn || wctx.hornActive);
    const hasPlayer = !!(player && typeof player.x === 'number' && typeof player.z === 'number');
    const px = hasPlayer ? player.x : (wctx.camera && wctx.camera.position ? wctx.camera.position.x : 0);
    const pz = hasPlayer ? player.z : (wctx.camera && wctx.camera.position ? wctx.camera.position.z : 0);

    // 1. Update 16 Ankara Street Cats & Friendly Street Dogs
    const animals = landmarkAnim.animals;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      // Check player / fast car threat within 7m (or horn within 14m)
      let threatX = 0, threatZ = 0, threatDistSq = 1e9;
      if (hasPlayer) {
        const dx = a.x - px, dz = a.z - pz;
        const d2 = dx * dx + dz * dz;
        const lim = hornActive ? 14.0 : 7.0;
        if (d2 < lim * lim) { threatX = px; threatZ = pz; threatDistSq = d2; }
      }
      if (vehicles && vehicles.length) {
        for (let vi = 0; vi < vehicles.length; vi++) {
          const v = vehicles[vi];
          if (!v || typeof v.x !== 'number') continue;
          const dx = a.x - v.x, dz = a.z - v.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 49.0 && d2 < threatDistSq) {
            const vSpd = Math.abs(v.sp || v.speed || 0) + Math.hypot(v.vx || 0, v.vz || 0);
            if (vSpd > 1.2 || d2 < 20.0) {
              threatX = v.x; threatZ = v.z; threatDistSq = d2;
            }
          }
        }
      }

      if (threatDistSq < 1e8) {
        // Smoothly scurry/dodge aside (never teleport)
        const awayAng = Math.atan2(a.x - threatX, a.z - threatZ);
        const sideBias = ((i & 1) ? 0.45 : -0.45);
        a.targetHeading = awayAng + sideBias;
        a.state = 'flee';
        a.stateTimer = 2.2 + (i % 3) * 0.4;
      } else {
        a.stateTimer -= dt;
        if (a.stateTimer <= 0) {
          if (a.state === 'flee' || a.state === 'walk') {
            a.state = 'idle';
            a.stateTimer = 3.0 + ((hashInt(i * 19, Math.floor(t * 10)) % 40) * 0.1); // 3-7s idle sniff/sit
          } else {
            a.state = 'walk';
            a.stateTimer = 5.5 + ((hashInt(i * 23, Math.floor(t * 10)) % 75) * 0.1);
            const hDx = a.homeX - a.x, hDz = a.homeZ - a.z;
            if (hDx * hDx + hDz * hDz > a.roamR * a.roamR * 0.65) {
              a.targetHeading = Math.atan2(hDx, hDz) + ((i & 1) ? 0.3 : -0.3);
            } else {
              a.targetHeading = a.heading + (((hashInt(i * 31, Math.floor(t * 7)) % 100) / 100) - 0.5) * 2.4;
            }
          }
        }
      }

      const targetSpd = a.state === 'flee' ? a.fleeSpeed : a.state === 'walk' ? a.walkSpeed : 0.0;
      a.speed += (targetSpd - a.speed) * Math.min(1, dt * 6.5);

      if (a.speed > 0.05) {
        const diff = normAngle(a.targetHeading - a.heading);
        a.heading += clamp(diff, -5.5 * dt, 5.5 * dt);
        const nx = a.x + Math.sin(a.heading) * a.speed * dt;
        const nz = a.z + Math.cos(a.heading) * a.speed * dt;
        if (pushOut) {
          _wlTmp.x = nx; _wlTmp.z = nz;
          if (pushOut(_wlTmp, a.kind === 'dog' ? 0.52 : 0.36)) {
            a.x = _wlTmp.x; a.z = _wlTmp.z;
            a.targetHeading = a.heading + Math.PI * 0.65;
          } else {
            a.x = nx; a.z = nz;
          }
        } else {
          a.x = nx; a.z = nz;
        }
        // Keep within soft tether of home neighborhood
        const hDx = a.x - a.homeX, hDz = a.z - a.homeZ;
        const maxR = a.roamR * 1.45;
        if (hDx * hDx + hDz * hDz > maxR * maxR) {
          a.targetHeading = Math.atan2(-hDx, -hDz);
        }
      }

      const gy = getSurfaceHeight(a.x, a.z, true, false);
      const isSitting = a.state === 'idle' && a.kind === 'cat';
      a.grp.position.set(a.x, gy - (isSitting ? 0.045 : 0.0), a.z);
      a.grp.rotation.y = a.heading;

      // Animate 4 walking legs, head bob/sniff, and swaying/wagging tail
      const gaitFreq = a.kind === 'cat' ? 7.2 : 6.0;
      if (a.speed > 0.08) {
        a.gaitPhase += dt * a.speed * gaitFreq;
        const swing = Math.sin(a.gaitPhase) * (a.state === 'flee' ? 0.62 : 0.42);
        a.legs[0].rotation.x = swing;
        a.legs[1].rotation.x = -swing;
        a.legs[2].rotation.x = -swing;
        a.legs[3].rotation.x = swing;
        a.head.rotation.x = Math.sin(a.gaitPhase * 2.0) * 0.06;
        a.head.rotation.y = Math.sin(a.gaitPhase * 0.5) * 0.08;
      } else {
        for (let l = 0; l < 4; l++) a.legs[l].rotation.x *= Math.exp(-8.0 * dt);
        // Idle sniffing / looking around
        a.head.rotation.x = (a.kind === 'dog' ? 0.24 : 0.08) + Math.sin(t * 2.6 + i) * 0.09;
        a.head.rotation.y = Math.sin(t * 1.3 + i * 1.9) * 0.34;
      }

      if (a.kind === 'cat') {
        a.tail.rotation.z = Math.sin(t * 2.8 + i * 1.4) * 0.36;
      } else {
        const wagFreq = a.state === 'flee' ? 4.0 : 9.5;
        a.tail.rotation.z = Math.sin(t * wagFreq + i * 1.7) * (a.state === 'flee' ? 0.18 : 0.52);
      }

      // Periodic cat/dog vocalization every 18-35s when within 38m of player
      a.soundTimer -= dt;
      if (a.soundTimer <= 0) {
        a.soundTimer = 18.0 + ((hashInt(i * 53, Math.floor(t * 5)) % 170) * 0.1);
        if (onSound && hasPlayer) {
          const dist = Math.hypot(a.x - px, a.z - pz);
          if (dist <= 38.0) onSound(a.kind, dist);
        }
      }
    }

    // 2. Update 28 Ground-Pecking Scattering Pigeons in 3 Plaza Flocks
    const pigeons = landmarkAnim.groundPigeons;
    for (let f = 0; f < _pigeonFlockCd.length; f++) {
      if (_pigeonFlockCd[f] > 0) _pigeonFlockCd[f] -= dt;
    }

    // Detect scatter disturbances per flock (player or any car within 8.5m)
    let scatterFlock0 = false, scatterFlock1 = false, scatterFlock2 = false;
    let scDist0 = 999, scDist1 = 999, scDist2 = 999;
    let scSrcX0 = px, scSrcZ0 = pz, scSrcX1 = px, scSrcZ1 = pz, scSrcX2 = px, scSrcZ2 = pz;

    for (let i = 0; i < pigeons.length; i++) {
      const p = pigeons[i];
      if (p.state !== 'ground') continue;
      let hit = false, dBest = 999, sx = px, sz = pz;
      if (hasPlayer) {
        const d = Math.hypot(p.x - px, p.z - pz);
        if (d < (hornActive ? 14.0 : 8.5)) { hit = true; dBest = d; sx = px; sz = pz; }
      }
      if (!hit && vehicles && vehicles.length) {
        for (let vi = 0; vi < vehicles.length; vi++) {
          const v = vehicles[vi];
          if (!v || typeof v.x !== 'number') continue;
          const d = Math.hypot(p.x - v.x, p.z - v.z);
          if (d < 8.5) { hit = true; dBest = d; sx = v.x; sz = v.z; break; }
        }
      }
      if (hit) {
        if (p.flockId === 0) { scatterFlock0 = true; if (dBest < scDist0) { scDist0 = dBest; scSrcX0 = sx; scSrcZ0 = sz; } }
        else if (p.flockId === 1) { scatterFlock1 = true; if (dBest < scDist1) { scDist1 = dBest; scSrcX1 = sx; scSrcZ1 = sz; } }
        else { scatterFlock2 = true; if (dBest < scDist2) { scDist2 = dBest; scSrcX2 = sx; scSrcZ2 = sz; } }
      }
    }

    if (scatterFlock0 && _pigeonFlockCd[0] <= 0) {
      _pigeonFlockCd[0] = 4.5;
      if (onSound && hasPlayer) onSound('pigeon_scatter', Math.min(scDist0, Math.hypot(px - pigeons[0].homeX, pz - pigeons[0].homeZ)));
    }
    if (scatterFlock1 && _pigeonFlockCd[1] <= 0) {
      _pigeonFlockCd[1] = 4.5;
      if (onSound && hasPlayer) onSound('pigeon_scatter', scDist1);
    }
    if (scatterFlock2 && _pigeonFlockCd[2] <= 0) {
      _pigeonFlockCd[2] = 4.5;
      if (onSound && hasPlayer) onSound('pigeon_scatter', scDist2);
    }

    for (let i = 0; i < pigeons.length; i++) {
      const p = pigeons[i];
      const trig = p.flockId === 0 ? scatterFlock0 : (p.flockId === 1 ? scatterFlock1 : scatterFlock2);
      if (p.state === 'ground' && trig) {
        const sx = p.flockId === 0 ? scSrcX0 : (p.flockId === 1 ? scSrcX1 : scSrcX2);
        const sz = p.flockId === 0 ? scSrcZ0 : (p.flockId === 1 ? scSrcZ1 : scSrcZ2);
        const away = Math.atan2(p.x - sx, p.z - sz) + ((hashInt(i * 17, Math.floor(t * 20)) % 100) / 100 - 0.5) * 1.1;
        const burstSpd = 5.5 + ((i * 7) % 10) * 0.35;
        p.vx = Math.sin(away) * burstSpd;
        p.vz = Math.cos(away) * burstSpd;
        p.vy = 4.5 + ((hashInt(i * 29, 71) % 25) * 0.1); // 4.5..7.0 m/s upward burst
        p.heading = away;
        p.state = 'flying';
        p.flightTimer = 8.0 + ((hashInt(i * 43, Math.floor(t * 10)) % 60) * 0.1); // 8..14s
        p.circleAng = away;
      }

      if (p.state === 'ground') {
        p.walkTimer -= dt;
        if (p.walkTimer <= 0) {
          p.walking = !p.walking;
          p.walkTimer = p.walking ? (1.6 + (i % 4) * 0.6) : (2.0 + (i % 5) * 0.55);
          const hDx = p.homeX - p.x, hDz = p.homeZ - p.z;
          if (hDx * hDx + hDz * hDz > p.homeR * p.homeR * 0.72) {
            p.heading = Math.atan2(hDx, hDz) + ((i & 1) ? 0.35 : -0.35);
          } else {
            p.heading += (((hashInt(i * 13, Math.floor(t * 8)) % 100) / 100) - 0.5) * 2.2;
          }
        }
        if (p.walking) {
          p.x += Math.sin(p.heading) * 0.48 * dt;
          p.z += Math.cos(p.heading) * 0.48 * dt;
          p.head.rotation.x = Math.sin(t * 9.5 + p.peckPhase) * 0.22;
        } else {
          // Rhythmic bread/seed pecking bob
          const peck = Math.max(0, Math.sin(t * 6.2 + p.peckPhase));
          p.head.rotation.x = peck * peck * 0.88;
        }
        p.y = getSurfaceHeight(p.x, p.z, true, false);
        p.grp.position.set(p.x, p.y, p.z);
        p.grp.rotation.set(0, p.heading, 0);
        // Folded wings on ground
        p.rw.rotation.z = -1.25;
        p.lw.rotation.z = 1.25;
      } else {
        // 'flying': burst upward -> circle 14..24m high -> smooth glide descent back to plaza home
        p.flightTimer -= dt;
        const groundY = getSurfaceHeight(p.x, p.z, true, false);
        if (p.flightTimer > 2.8) {
          // Climb & circle high over plaza
          p.circleAng += dt * p.circleDir * 0.62;
          const tx = p.homeX + Math.cos(p.circleAng) * p.circleRad;
          const tz = p.homeZ + Math.sin(p.circleAng) * p.circleRad;
          const targetY = groundY + p.circleAlt;
          const toX = tx - p.x, toZ = tz - p.z;
          const toLen = Math.hypot(toX, toZ) || 1;
          const desiredVx = (toX / toLen) * 7.8;
          const desiredVz = (toZ / toLen) * 7.8;
          p.vx += (desiredVx - p.vx) * Math.min(1, dt * 2.4);
          p.vz += (desiredVz - p.vz) * Math.min(1, dt * 2.4);
          const desiredVy = clamp((targetY - p.y) * 1.4, -2.5, 6.5);
          p.vy += (desiredVy - p.vy) * Math.min(1, dt * 3.0);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.heading = Math.atan2(p.vx, p.vz);
          const flap = Math.sin(t * p.flapFreq + p.flapPhase) * 0.92;
          p.rw.rotation.z = flap;
          p.lw.rotation.z = -flap;
          p.grp.rotation.set(-clamp(p.vy * 0.08, -0.35, 0.45), p.heading, p.circleDir * 0.28);
        } else {
          // Smooth glide back down toward plaza home
          const landX = p.homeX + Math.cos(p.flapPhase) * (p.homeR * 0.55);
          const landZ = p.homeZ + Math.sin(p.flapPhase) * (p.homeR * 0.55);
          const landY = getSurfaceHeight(landX, landZ, true, false);
          const dx = landX - p.x, dz = landZ - p.z;
          const dHoriz = Math.hypot(dx, dz) || 0.01;
          const spd = Math.min(6.4, dHoriz * 1.2 + 1.2);
          p.vx += ((dx / dHoriz) * spd - p.vx) * Math.min(1, dt * 3.2);
          p.vz += ((dz / dHoriz) * spd - p.vz) * Math.min(1, dt * 3.2);
          const altRem = p.y - landY;
          p.vy = -clamp(altRem * 1.1 + 1.4, 1.4, 6.8);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.heading = Math.atan2(p.vx, p.vz);
          // Smooth glide with gentle landing flutter
          const flutter = altRem < 3.0 ? Math.sin(t * 19.0 + p.flapPhase) * 0.72 : 0.22;
          p.rw.rotation.z = flutter;
          p.lw.rotation.z = -flutter;
          p.grp.rotation.set(0.18, p.heading, 0);

          if (p.y <= landY + 0.05) {
            p.y = landY;
            p.vy = 0; p.vx = 0; p.vz = 0;
            p.state = 'ground';
            p.walking = false;
            p.walkTimer = 2.0;
          }
        }
        p.head.rotation.x = 0;
        p.grp.position.set(p.x, p.y, p.z);
      }
    }

    // 3. Ambient Drifting Wind Leaves (72 particles, 45m radius around player, zero per-frame allocations)
    const wp = landmarkAnim.windParticles;
    if (wp) {
      const pos = wp.positions;
      const ph = wp.phases;
      const N = wp.count;
      const R = wp.radius;
      const span = R * 2.0;
      const baseGroundY = getSurfaceHeight(px, pz, true, false);
      // High Ankara hills get brisker wind!
      const hillBonus = clamp((baseGroundY - 20.0) / 140.0, 0, 0.65);
      const gust = 0.75 + 0.45 * Math.sin(t * 0.55) * Math.cos(t * 0.31);
      const windStr = (_windUniforms.uWind.value || 0.35) + hillBonus;
      const windSpd = (1.6 + windStr * 5.8) * gust;
      const wDirX = Math.cos(0.42 + Math.sin(t * 0.12) * 0.22);
      const wDirZ = Math.sin(0.42 + Math.sin(t * 0.12) * 0.22);

      for (let i = 0; i < N; i++) {
        const idx3 = i * 3;
        const p0 = ph[idx3];
        const spdMul = ph[idx3 + 1];
        const altOff = ph[idx3 + 2];

        let x = pos[idx3]     + (wDirX * windSpd * spdMul + Math.sin(t * 1.9 + p0) * 0.75) * dt;
        let z = pos[idx3 + 2] + (wDirZ * windSpd * spdMul + Math.cos(t * 1.6 + p0) * 0.75) * dt;

        // Wrap smoothly inside [-R, +R] around player
        let dx = x - px;
        let dz = z - pz;
        if (dx > R) dx -= span * Math.ceil((dx - R) / span);
        else if (dx < -R) dx += span * Math.ceil((-R - dx) / span);
        if (dz > R) dz -= span * Math.ceil((dz - R) / span);
        else if (dz < -R) dz += span * Math.ceil((-R - dz) / span);
        x = px + dx;
        z = pz + dz;

        const y = baseGroundY + 0.6 + ((altOff + Math.sin(t * 1.35 + p0) * 1.45 + 14.0) % 13.5);
        pos[idx3] = x;
        pos[idx3 + 1] = y;
        pos[idx3 + 2] = z;
      }
      wp.posAttr.needsUpdate = true;
      if (wp.mat) wp.mat.opacity = clamp(0.46 + windStr * 0.28, 0.35, 0.85);
    }
  }

  /* ---- Landmark, Wildlife, Breakaway Prop & Water Animation Update (zero per-frame allocations) ---- */
  function updateLandmarks(dt, time, worldCtx) {
    const t = time !== undefined ? time : _tlTime;
    const dts = dt > 0 ? Math.min(dt, 0.08) : 0;

    // Sync shared wind uniforms for tree canopy sway, leaf bursts & ambient wind particles
    _windUniforms.uTime.value = t;
    const gfxU = window.AnkaraModules && window.AnkaraModules.Graphics && window.AnkaraModules.Graphics.sharedUniforms;
    if (worldCtx && typeof worldCtx.wind === 'number') {
      _windUniforms.uWind.value = clamp(worldCtx.wind, 0, 2.5);
    } else if (gfxU && gfxU.uWind) {
      _windUniforms.uWind.value = gfxU.uWind.value;
    }

    // Update breakaway poles/bollards, tree leaf bursts & living Ankara wildlife
    if (dts > 0) {
      updateFallingProps(dts);
      updateLeafBursts(dts, t);
      updateWildlifeAndWind(dts, t, worldCtx);
    }
    // Waving Turkish flags
    for (let fi = 0; fi < landmarkAnim.flags.length; fi++) {
      const f = landmarkAnim.flags[fi];
      const bp = f.userData.basePos;
      const fw = f.userData.flagW || 9.0;
      const pos = f.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = bp[i * 3], by = bp[i * 3 + 1];
        const amp = (bx / fw) * (fw * 0.055);
        pos.setZ(i, Math.sin(t * 4.2 - (bx / fw) * 6.5 + fi * 1.7) * amp);
        pos.setY(i, by + Math.cos(t * 3.1 - (bx / fw) * 4.0) * amp * 0.14);
      }
      pos.needsUpdate = true;
    }
    // Blinking red aviation beacons (Atakule spire & ATC tower)
    const bOn = Math.sin(t * 4.2) > 0.25;
    for (let i = 0; i < landmarkAnim.beacons.length; i++) {
      landmarkAnim.beacons[i].material.color.setHex(bOn ? 0xff2222 : 0x4a0808);
    }
    // Animated airport surveillance radar
    for (let i = 0; i < landmarkAnim.radars.length; i++) {
      landmarkAnim.radars[i].rotation.y = t * 1.6;
    }
    // Animated Atakule skyline crown LED lights (crimson / gold / cyan / violet cycle at dusk & night)
    if (landmarkAnim.atakuleLights.length) {
      const duskBoost = 0.30 + _lastNight * 2.55;
      for (let i = 0; i < landmarkAnim.atakuleLights.length; i++) {
        const al = landmarkAnim.atakuleLights[i];
        const ph = (t * 0.28 + al.phase) % 4;
        const idx = ph | 0;
        const f = ph - idx;
        const s = f * f * (3 - 2 * f);
        const c0 = ATAKULE_PALETTE[idx];
        const c1 = ATAKULE_PALETTE[(idx + 1) & 3];
        const r = c0[0] + (c1[0] - c0[0]) * s;
        const g = c0[1] + (c1[1] - c0[1]) * s;
        const b = c0[2] + (c1[2] - c0[2]) * s;
        al.mat.emissive.setRGB(r, g, b);
        al.mat.color.setRGB(r, g, b);
        const pulse = 0.80 + 0.20 * Math.sin(t * 2.6 + al.phase * 1.9);
        al.mat.emissiveIntensity = duskBoost * pulse * al.baseIntensity;
      }
    }
    // Pulsing & shimmering Güvenpark / Kızılay living water fountain plumes
    for (let i = 0; i < landmarkAnim.fountains.length; i++) {
      const fn = landmarkAnim.fountains[i];
      const mainSurge = 0.84 + Math.sin(t * 4.4) * 0.18 + Math.sin(t * 1.7) * 0.08;
      fn.centerJet.scale.set(0.95 + Math.sin(t * 5.6) * 0.08, mainSurge, 0.95 + Math.cos(t * 5.6) * 0.08);
      if (fn.outerPlume) {
        const outerSurge = 0.78 + Math.sin(t * 3.8 + 0.9) * 0.22;
        fn.outerPlume.scale.set(0.92 + Math.sin(t * 3.2) * 0.14, outerSurge, 0.92 + Math.sin(t * 3.2) * 0.14);
        fn.outerPlume.rotation.y = t * 0.7;
      }
      if (fn.mistCrown) {
        fn.mistCrown.position.y = 3.55 * mainSurge + 0.55;
        const mcSc = 0.86 + Math.sin(t * 6.2) * 0.18;
        fn.mistCrown.scale.set(mcSc, mcSc, 1);
      }
      if (fn.jetMat) fn.jetMat.opacity = 0.64 + Math.sin(t * 5.2) * 0.12;
      if (fn.mistMat) fn.mistMat.opacity = 0.32 + Math.sin(t * 4.1 + 1.2) * 0.11;
      for (let j = 0; j < fn.ringJets.length; j++) {
        const rSurge = 0.76 + Math.sin(t * 5.4 + j * 0.85) * 0.24;
        fn.ringJets[j].scale.set(1, rSurge, 1);
      }
      if (fn.splashRings) {
        for (let r = 0; r < fn.splashRings.length; r++) {
          const sr = fn.splashRings[r];
          const cyc = (t * 0.65 + sr.phase) % 1;
          const sc = 0.7 + cyc * 5.4;
          sr.mesh.scale.set(sc, 1, sc);
          sr.mat.opacity = (1 - cyc) * (0.48 + _lastNight * 0.18);
        }
      }
      if (fn.water && fn.water.material) {
        fn.water.material.emissiveIntensity = 0.26 + _lastNight * 0.55 + Math.sin(t * 3.2) * 0.06;
      }
    }
    // Ambient circling flocks of Ankara pigeons / birds (zero per-frame allocations)
    if (landmarkAnim.birds.length) {
      for (let i = 0; i < landmarkAnim.birds.length; i++) {
        const bd = landmarkAnim.birds[i];
        const ang = bd.angle + t * bd.speed;
        const rad = bd.radius + Math.sin(t * 0.35 + bd.flapPhase) * 3.6;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        bd.grp.position.set(
          bd.cx + cosA * rad,
          bd.baseY + Math.sin(t * bd.bobFreq + bd.flapPhase) * bd.bobAmp,
          bd.cz + sinA * rad
        );
        // Align forward along circular soaring tangent + gentle bank into turn
        bd.grp.rotation.y = Math.atan2(-sinA * bd.speed, cosA * bd.speed);
        bd.grp.rotation.z = bd.speed > 0 ? 0.20 : -0.20;
        // Natural alternating flap-and-glide V-wing stroke
        const glideMix = 0.28 + 0.72 * Math.max(0, Math.sin(t * 0.52 + bd.glideOffset));
        const flap = Math.sin(t * bd.flapFreq + bd.flapPhase) * 0.66 * glideMix + 0.16;
        bd.rw.rotation.z = flap;
        bd.lw.rotation.z = -flap;
      }
    }
    // Subtle helipad perimeter light pulse
    for (let i = 0; i < landmarkAnim.heliLights.length; i++) {
      landmarkAnim.heliLights[i].color.setHex(Math.sin(t * 3.0) > 0 ? 0x4dff98 : 0x1e8f4e);
    }
    // Pulsing Pay'n'Spray garage ground marker rings
    if (landmarkAnim.garageRings.length) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
      const rScale = 0.94 + pulse * 0.08;
      const rOp = 0.42 + pulse * 0.42;
      for (let i = 0; i < landmarkAnim.garageRings.length; i++) {
        const gr = landmarkAnim.garageRings[i];
        if (gr.ring) gr.ring.scale.set(rScale, 1, rScale);
        if (gr.ringMat) gr.ringMat.opacity = rOp;
      }
    }
    // Smooth speed camera cooldown & flash strobe decay
    if (dts > 0 && speedCameras.length) {
      for (let i = 0; i < speedCameras.length; i++) {
        const sc = speedCameras[i];
        if (sc.cooldown > 0) sc.cooldown -= dts;
        if (sc.flash > 0) {
          sc.flash -= dts;
          if (sc.lensMat) {
            sc.lensMat.color.setHex(sc.flash > 0 ? 0xffffff : 0x3b1010);
          }
        }
      }
    }
    // Subtle scrolling water texture UV offset
    if (_TEX_CACHE && _TEX_CACHE.water) {
      _TEX_CACHE.water.offset.y = (t * 0.04) % 1;
      _TEX_CACHE.water.offset.x = Math.sin(t * 0.12) * 0.03;
    }
  }

  /* ---- Export on window.AnkaraModules.City & global window.surfaceHeight ---- */
  window.surfaceHeight = getSurfaceHeight;
  window.AnkaraModules = window.AnkaraModules || {};
  window.AnkaraModules.City = {
    buildTileRealistic,
    addTileDecoRealistic,
    unloadTileExtra,
    updateTrafficLights,
    isRedLightAt,
    buildRealLandmarksRealistic,
    updateLandmarks,
    getNearestGasStation,
    getNearestGarage,
    updateTileLOD,
    setNight,
    getSurfaceHeight,
    isPointInsideRoad,
    knockProp,
    spawnLeafBurst,
    bridges,
    trafficLights,
    gasStations,
    garages,
    speedCameras,
    waterMeshes,
    fallingProps: _fallingProps,
    animals: landmarkAnim.animals,
    groundPigeons: landmarkAnim.groundPigeons
  };
})();
