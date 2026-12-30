/* ANKARA — Realistic 3D Open World
 * Module: src/modules/character_camera.js
 * Exports: window.AnkaraModules.CharCam
 *   - makeRealisticPerson(shirt, pants, skin, hair, robot, opts, ctx)
 *   - animateRealisticPerson(model, state, dt)
 *   - createCameraSystem(ctx)
 *   - setUmbrella(model, visible)
 *   - resetPersonPose(model)
 *
 * Targets Three.js r128 (classic script, no ES module syntax).
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
  const angDiff = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };

  function getTHREE(ctx) {
    const T = (ctx && ctx.T) || (typeof THREE !== 'undefined' ? THREE : null);
    if (!T) throw new Error('CharCam: THREE (r128) is not available');
    return T;
  }

  /* ================= SHARED CACHE (low GC, high FPS) ================= */
  let _geoCache = null;
  const _matCache = new Map();
  const _faceTexCache = new Map();
  const _patternTexCache = new Map();
  let _clockDialTex = null;
  let _visorTex = null;
  let _badgeTex = null;
  let _fabricTex = null;
  let _fabricBumpTex = null;
  let _denimTex = null;
  let _denimBumpTex = null;
  let _knitTex = null;
  let _knitBumpTex = null;
  let _leatherBumpTex = null;
  let _hairTex = null;
  let _hairBumpTex = null;
  let _phoneTex = null;
  let _contactShadowTex = null;

  function colorHash(a, b, c, d) {
    let h = ((a | 0) * 73856093) ^ ((b | 0) * 19349663) ^ ((c | 0) * 83492791) ^ ((d | 0) * 2971215073);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function makeCanvasTex(T, w, h, drawFn, isSRGB) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g) drawFn(g, w, h);
    const tex = new T.CanvasTexture(c);
    if (isSRGB && T.sRGBEncoding !== undefined) tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function getMat(T, key, factory) {
    let m = _matCache.get(key);
    if (!m) {
      m = factory();
      _matCache.set(key, m);
    }
    return m;
  }

  function stdMat(T, color, roughness, metalness, extra) {
    const ex = extra || {};
    const k = 's|' + color + '|' + roughness + '|' + metalness + '|' +
      (ex.emissive || 0) + '|' + (ex.emissiveIntensity || 0) + '|' +
      (ex.side || 0) + '|' + (ex.transparent ? 1 : 0) + '|' + (ex.opacity === undefined ? 1 : ex.opacity) + '|' +
      (ex.depthWrite === false ? 0 : 1) + '|' + (ex.mapTag || '') + '|' +
      (ex.bumpTag || '') + '|' + (ex.bumpScale || 0) + '|' + (ex.roughTag || '');
    return getMat(T, k, () => {
      const cfg = {
        color,
        roughness: roughness === undefined ? 0.65 : roughness,
        metalness: metalness === undefined ? 0.05 : metalness,
      };
      if (ex.map) cfg.map = ex.map;
      if (ex.bumpMap) {
        cfg.bumpMap = ex.bumpMap;
        cfg.bumpScale = ex.bumpScale === undefined ? 0.018 : ex.bumpScale;
      }
      if (ex.roughnessMap) cfg.roughnessMap = ex.roughnessMap;
      if (ex.emissive !== undefined) cfg.emissive = ex.emissive;
      if (ex.emissiveMap) cfg.emissiveMap = ex.emissiveMap;
      if (ex.emissiveIntensity !== undefined) cfg.emissiveIntensity = ex.emissiveIntensity;
      if (ex.side !== undefined) cfg.side = ex.side;
      if (ex.transparent) {
        cfg.transparent = true;
        cfg.opacity = ex.opacity === undefined ? 0.85 : ex.opacity;
      }
      if (ex.depthWrite !== undefined) cfg.depthWrite = ex.depthWrite;
      const m = new T.MeshStandardMaterial(cfg);
      if (ex.envMapIntensity !== undefined) m.envMapIntensity = ex.envMapIntensity;
      return m;
    });
  }

  function getFabricTex(T) {
    if (_fabricTex) return _fabricTex;
    _fabricTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      c.fillStyle = '#efefef';
      c.fillRect(0, 0, w, h);
      const img = c.getImageData(0, 0, w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const warp = ((x & 3) < 2) ? 6 : -5;
          const weft = ((y & 3) < 2) ? 5 : -4;
          const cross = ((x + y) & 2) ? 4 : -4;
          const slub = (Math.sin(y * 0.42 + x * 0.08) + Math.cos(x * 0.37 - y * 0.09)) * 3.2;
          const h1 = ((Math.imul(x * 374761 + y * 668265, 1274126177) >>> 24) - 128) * 0.055;
          const v = clamp(Math.round(238 + (warp + weft) * 0.55 + cross * 0.45 + slub + h1), 208, 255);
          d[i] = v; d[i + 1] = v; d[i + 2] = Math.min(255, v + 1); d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);
    _fabricTex.wrapS = T.RepeatWrapping;
    _fabricTex.wrapT = T.RepeatWrapping;
    _fabricTex.repeat.set(3, 3);
    return _fabricTex;
  }

  function getFabricBumpTex(T) {
    if (_fabricBumpTex) return _fabricBumpTex;
    _fabricBumpTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const wx = Math.sin(x * Math.PI * 0.5);
          const wy = Math.sin(y * Math.PI * 0.5);
          const weave = (((x >> 1) + (y >> 1)) & 1) ? wx * 22 : wy * 22;
          const fold = Math.sin(y * 0.14 + Math.sin(x * 0.09) * 1.4) * 14;
          const n = ((Math.imul(x * 374761 + y * 668265, 1274126177) >>> 24) - 128) * 0.12;
          const v = clamp(Math.round(138 + weave + fold + n), 45, 240);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, false);
    _fabricBumpTex.wrapS = T.RepeatWrapping;
    _fabricBumpTex.wrapT = T.RepeatWrapping;
    _fabricBumpTex.repeat.set(3, 3);
    return _fabricBumpTex;
  }

  function getDenimTex(T) {
    if (_denimTex) return _denimTex;
    _denimTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      c.fillStyle = '#eceef2';
      c.fillRect(0, 0, w, h);
      const img = c.getImageData(0, 0, w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // Classic diagonal 3x1 denim twill weave + subtle cotton slubbing
          const twill = ((x + y) & 3) === 0 ? -15 : (((x + y) & 3) === 1 ? 8 : 2);
          const vThread = Math.sin(x * 0.78 + Math.sin(y * 0.14) * 1.2) * 5.5;
          const hFade = Math.sin(y * 0.34) * 3.0;
          const grit = ((Math.imul(x * 193496 + y * 834927, 2246822519) >>> 24) - 128) * 0.065;
          const v = clamp(Math.round(234 + twill + vThread + hFade + grit), 192, 255);
          d[i] = Math.max(0, v - 2); d[i + 1] = v; d[i + 2] = Math.min(255, v + 3); d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);
    _denimTex.wrapS = T.RepeatWrapping;
    _denimTex.wrapT = T.RepeatWrapping;
    _denimTex.repeat.set(3, 4);
    return _denimTex;
  }

  function getDenimBumpTex(T) {
    if (_denimBumpTex) return _denimBumpTex;
    _denimBumpTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const twill = ((x + y) & 3) === 0 ? -30 : (((x + y) & 3) === 1 ? 18 : 6);
          const slub = Math.sin(y * 0.25 + x * 0.06) * 10;
          const n = ((Math.imul(x * 193496 + y * 834927, 2246822519) >>> 24) - 128) * 0.14;
          const v = clamp(Math.round(135 + twill + slub + n), 40, 240);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, false);
    _denimBumpTex.wrapS = T.RepeatWrapping;
    _denimBumpTex.wrapT = T.RepeatWrapping;
    _denimBumpTex.repeat.set(3, 4);
    return _denimBumpTex;
  }

  function getKnitTex(T) {
    if (_knitTex) return _knitTex;
    _knitTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // Ribbed V-stitch wool knit pattern
          const rib = Math.sin(x * Math.PI / 4) * 10;
          const stitch = Math.sin((y + Math.abs((x % 8) - 4)) * Math.PI / 4) * 9;
          const fuzz = ((Math.imul(x * 612341 + y * 297121, 1597334677) >>> 24) - 128) * 0.09;
          const v = clamp(Math.round(234 + rib + stitch + fuzz), 196, 255);
          d[i] = v; d[i + 1] = v; d[i + 2] = Math.max(0, v - 2); d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);
    _knitTex.wrapS = T.RepeatWrapping;
    _knitTex.wrapT = T.RepeatWrapping;
    _knitTex.repeat.set(3, 3);
    return _knitTex;
  }

  function getKnitBumpTex(T) {
    if (_knitBumpTex) return _knitBumpTex;
    _knitBumpTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const rib = Math.sin(x * Math.PI / 4) * 28;
          const stitch = Math.sin((y + Math.abs((x % 8) - 4)) * Math.PI / 4) * 24;
          const fuzz = ((Math.imul(x * 612341 + y * 297121, 1597334677) >>> 24) - 128) * 0.16;
          const v = clamp(Math.round(132 + rib + stitch + fuzz), 35, 245);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, false);
    _knitBumpTex.wrapS = T.RepeatWrapping;
    _knitBumpTex.wrapT = T.RepeatWrapping;
    _knitBumpTex.repeat.set(3, 3);
    return _knitBumpTex;
  }

  function getLeatherBumpTex(T) {
    if (_leatherBumpTex) return _leatherBumpTex;
    _leatherBumpTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // Pebbled matte leather grain + subtle crease veins
          const cx = Math.floor(x / 6), cy = Math.floor(y / 6);
          const lx = (x % 6) / 6 - 0.5, ly = (y % 6) / 6 - 0.5;
          const cellH = ((Math.imul(cx * 73856093 ^ cy * 19349663, 2246822519) >>> 24) / 255 - 0.5) * 24;
          const pebble = (0.28 - (lx * lx + ly * ly)) * 68;
          const crease = Math.sin(x * 0.18 + Math.sin(y * 0.15) * 2.2) * 10;
          const v = clamp(Math.round(132 + pebble + cellH + crease), 40, 242);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, false);
    _leatherBumpTex.wrapS = T.RepeatWrapping;
    _leatherBumpTex.wrapT = T.RepeatWrapping;
    _leatherBumpTex.repeat.set(2, 2);
    return _leatherBumpTex;
  }

  function getPatternTex(T, kind) {
    let tex = _patternTexCache.get(kind);
    if (tex) return tex;
    tex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const weave = (((x + y) & 2) ? 4 : -4) + ((Math.imul(x * 374761 + y * 668265, 1274126177) >>> 24) - 128) * 0.05;
          let r = 238, g = 238, b = 238;
          if (kind === 'stripe') {
            // Fine tailored vertical shirt stripe
            const st = (x % 12) < 2 ? -24 : ((x % 12) === 6 ? 10 : 0);
            r = g = b = 236 + st + weave;
          } else if (kind === 'plaid') {
            // Classic Ankara autumn flannel plaid (neutral tonal modulation so any base hue works)
            const vx = (x % 32);
            const hy = (y % 32);
            const bandX = vx < 6 ? -26 : (vx >= 15 && vx < 18 ? -14 : (vx === 25 ? 12 : 0));
            const bandY = hy < 6 ? -26 : (hy >= 15 && hy < 18 ? -14 : (hy === 25 ? 12 : 0));
            const base = 238 + (bandX + bandY) * 0.65 + weave;
            r = base + (vx === 25 || hy === 25 ? 6 : 0);
            g = base;
            b = base - (vx < 6 || hy < 6 ? 4 : 0);
          } else {
            // 'heather' marled melange cotton/wool flecking
            const fleck = ((Math.imul((x >> 1) * 928371 + y * 518231, 1664525) >>> 24) - 128) * 0.24;
            const streak = Math.sin(x * 0.9 + y * 0.12) * 5;
            r = g = b = 232 + fleck + streak + weave;
          }
          d[i] = clamp(Math.round(r), 165, 255);
          d[i + 1] = clamp(Math.round(g), 165, 255);
          d[i + 2] = clamp(Math.round(b), 165, 255);
          d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(kind === 'plaid' ? 2 : 3, kind === 'plaid' ? 2 : 3);
    _patternTexCache.set(kind, tex);
    return tex;
  }

  function getHairTex(T) {
    if (_hairTex) return _hairTex;
    _hairTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // Combed directional hair strands with gentle sheen variation
          const waveX = x + Math.sin(y * 0.10) * 2.2;
          const strand1 = Math.sin(waveX * 2.4) * 16;
          const strand2 = Math.sin(waveX * 5.7 + 1.3) * 9;
          const clumping = Math.sin(waveX * 0.65) * 12;
          const specBand = Math.exp(-Math.pow((y - 44) / 22, 2)) * 18;
          const n = ((Math.imul((x | 0) * 48271 + (y >> 2) * 16807, 2246822519) >>> 24) - 128) * 0.08;
          const v = clamp(Math.round(218 + strand1 + strand2 + clumping + specBand + n), 152, 255);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);
    _hairTex.wrapS = T.RepeatWrapping;
    _hairTex.wrapT = T.RepeatWrapping;
    _hairTex.repeat.set(3, 2);
    return _hairTex;
  }

  function getHairBumpTex(T) {
    if (_hairBumpTex) return _hairBumpTex;
    _hairBumpTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const waveX = x + Math.sin(y * 0.10) * 2.2;
          const ridge = Math.sin(waveX * 2.4) * 34 + Math.sin(waveX * 5.7 + 1.3) * 22;
          const v = clamp(Math.round(132 + ridge), 25, 245);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, false);
    _hairBumpTex.wrapS = T.RepeatWrapping;
    _hairBumpTex.wrapT = T.RepeatWrapping;
    _hairBumpTex.repeat.set(3, 2);
    return _hairBumpTex;
  }

  function getPhoneTex(T) {
    if (_phoneTex) return _phoneTex;
    _phoneTex = makeCanvasTex(T, 64, 128, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#1e3a5f');
      gr.addColorStop(0.45, '#0f2942');
      gr.addColorStop(1, '#1e293b');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
      // Soft chat / map UI blocks
      c.fillStyle = '#38bdf8';
      c.fillRect(8, 12, 48, 10);
      c.fillStyle = 'rgba(226,232,240,0.85)';
      c.fillRect(8, 30, 38, 14);
      c.fillStyle = 'rgba(56,189,248,0.65)';
      c.fillRect(18, 52, 38, 14);
      c.fillStyle = 'rgba(241,245,249,0.78)';
      c.fillRect(8, 74, 42, 18);
      c.fillStyle = '#22c55e';
      c.fillRect(14, 102, 36, 12);
    }, true);
    return _phoneTex;
  }

  function getVisorTex(T) {
    if (_visorTex) return _visorTex;
    _visorTex = makeCanvasTex(T, 256, 64, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#0a2540');
      gr.addColorStop(0.5, '#19b6f0');
      gr.addColorStop(1, '#082038');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
      // Subtle horizontal HUD scanlines
      c.fillStyle = 'rgba(186, 245, 255, 0.22)';
      for (let y = 4; y < h; y += 6) c.fillRect(0, y, w, 2);
      // Twin futuristic optical reticles
      c.strokeStyle = 'rgba(224, 252, 255, 0.85)';
      c.lineWidth = 2;
      for (const cx of [84, 172]) {
        c.beginPath(); c.arc(cx, 32, 13, 0, TAU); c.stroke();
        c.fillStyle = '#e0faff';
        c.beginPath(); c.arc(cx, 32, 4, 0, TAU); c.fill();
      }
      // Center telemetry ticks
      c.fillStyle = 'rgba(125, 242, 255, 0.72)';
      for (let x = 114; x <= 142; x += 7) c.fillRect(x, 28, 3, 8);
    }, true);
    return _visorTex;
  }

  /* ================= PROCEDURAL REALISTIC FACE TEXTURE (256x256 EQUIRECTANGULAR) ================= */
  // Mapped onto SphereGeometry rotated Y by -PI/2 so u = 0.5 (x = 128) faces straight +Z
  // and UV seam (u = 0/1) sits cleanly at -Z behind hair.
  // Note: equirectangular 256x256 has 2x vertical vs horizontal angular pixel density (ry ≈ 1.85 * rx for circles).
  function getFaceTex(T, skinHex, variant) {
    const vId = variant & 15; // 16 cached archetypes: 0..7 female, 8..15 male
    const key = skinHex + '|' + vId;
    let tex = _faceTexCache.get(key);
    if (tex) return tex;

    const sr = (skinHex >> 16) & 255;
    const sg = (skinHex >> 8) & 255;
    const sb = skinHex & 255;
    const rgba = (r, g, b, a) =>
      'rgba(' + clamp(Math.round(r), 0, 255) + ',' + clamp(Math.round(g), 0, 255) + ',' + clamp(Math.round(b), 0, 255) + ',' + a + ')';

    const isFemale = vId < 8;
    const sub = vId & 7;
    // Diverse natural Turkish / Ankara iris colors (dark brown, warm hazel, deep amber, espresso, blue-gray)
    const irisPal = ['#2e1d12', '#4a3019', '#5a4626', '#241710', '#485966', '#3d2817', '#5e3d1e', '#364a46'];
    const irisCol = irisPal[(vId * 3 + (skinHex & 3)) % irisPal.length];
    const isOlder = (sub === 6 || sub === 7);
    const browCol = isOlder
      ? 'rgba(84,82,80,0.78)'
      : (sub === 2 || sub === 5 ? 'rgba(66,44,28,0.84)' : 'rgba(36,26,20,0.86)');

    // Linear encoding matches MeshStandardMaterial({ color: skinHex }) identically in Three.js r128 (zero neck/nose seam!)
    tex = makeCanvasTex(T, 256, 256, (c, w, h) => {
      const cx = 128;
      // Base skin fill
      c.fillStyle = rgba(sr, sg, sb, 1);
      c.fillRect(0, 0, w, h);

      // Subtle organic skin micro-variation & warm forehead/midface tonal lighting
      const midGrad = c.createRadialGradient(cx, 122, 8, cx, 128, 72);
      midGrad.addColorStop(0.0, rgba(sr + 12, sg + 8, sb + 5, 0.34));
      midGrad.addColorStop(0.65, rgba(sr, sg, sb, 0.0));
      midGrad.addColorStop(1.0, rgba(sr * 0.84, sg * 0.80, sb * 0.78, 0.28));
      c.fillStyle = midGrad;
      c.fillRect(0, 0, w, h);

      // Gentle jaw & under-chin contour shadow (bottom latitude)
      const chinGrad = c.createLinearGradient(0, 174, 0, 246);
      chinGrad.addColorStop(0.0, rgba(sr * 0.78, sg * 0.72, sb * 0.68, 0.0));
      chinGrad.addColorStop(0.55, rgba(sr * 0.72, sg * 0.66, sb * 0.62, 0.44));
      chinGrad.addColorStop(1.0, rgba(sr * 0.64, sg * 0.58, sb * 0.55, 0.62));
      c.fillStyle = chinGrad;
      c.fillRect(0, 174, w, 82);

      // Subtle cheekbone & ear warmth (blush)
      const blushA = isFemale ? (sub % 2 === 0 ? 0.24 : 0.16) : 0.11;
      for (const sx of [-1, 1]) {
        const bx = cx + sx * 21;
        const cg = c.createRadialGradient(bx, 138, 1, bx, 138, 15);
        cg.addColorStop(0, rgba(sr + 22, sg - 18, sb - 16, blushA));
        cg.addColorStop(1, rgba(sr, sg, sb, 0));
        c.fillStyle = cg;
        c.beginPath();
        c.ellipse(bx, 138, 12, 16, 0, 0, TAU);
        c.fill();

        // Warm ear zone shading around u = 0.25 / 0.75
        const ex = cx + sx * 62;
        const eg = c.createRadialGradient(ex, 130, 2, ex, 130, 14);
        eg.addColorStop(0, rgba(sr * 0.85, sg * 0.78, sb * 0.74, 0.35));
        eg.addColorStop(1, rgba(sr, sg, sb, 0));
        c.fillStyle = eg;
        c.fillRect(ex - 16, 114, 32, 32);
      }

      // Soft eye-socket AO shadow + nose bridge highlight & side shading
      for (const sx of [-1, 1]) {
        const ex = cx + sx * 13.5;
        const sgEye = c.createRadialGradient(ex, 115, 2, ex, 115, 11);
        sgEye.addColorStop(0, rgba(sr * 0.72, sg * 0.66, sb * 0.64, isFemale ? 0.32 : 0.38));
        sgEye.addColorStop(1, rgba(sr, sg, sb, 0));
        c.fillStyle = sgEye;
        c.beginPath();
        c.ellipse(ex, 115, 9, 11, 0, 0, TAU);
        c.fill();
      }

      // Nose bridge subtle highlight & side contour + delicate nostrils
      const nHi = c.createLinearGradient(cx, 110, cx, 140);
      nHi.addColorStop(0, rgba(sr + 18, sg + 14, sb + 10, 0.26));
      nHi.addColorStop(0.75, rgba(sr + 22, sg + 18, sb + 14, 0.34));
      nHi.addColorStop(1, rgba(sr + 10, sg + 8, sb + 6, 0.0));
      c.fillStyle = nHi;
      c.beginPath();
      c.ellipse(cx, 127, 2.2, 12, 0, 0, TAU);
      c.fill();

      // Nose tip underside shadow + subtle nostrils
      c.fillStyle = rgba(sr * 0.68, sg * 0.60, sb * 0.56, 0.42);
      c.beginPath();
      c.ellipse(cx, 142.5, 4.8, 3.0, 0, 0, TAU);
      c.fill();
      c.fillStyle = rgba(sr * 0.44, sg * 0.36, sb * 0.33, 0.58);
      c.beginPath(); c.ellipse(cx - 2.6, 142.0, 1.3, 1.6, 0.25, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(cx + 2.6, 142.0, 1.3, 1.6, -0.25, 0, TAU); c.fill();

      // Natural male facial hair variants (stubble, goatee, neat mustache, full trimmed beard)
      if (!isFemale && sub >= 2) {
        const beardRgb = isOlder ? [92, 92, 94] : [38, 28, 22];
        if (sub === 2 || sub === 3) {
          // Light / medium 5-o'clock stubble around jaw, chin & upper lip
          const stA = sub === 2 ? 0.20 : 0.32;
          const bGrad = c.createRadialGradient(cx, 178, 6, cx, 178, 36);
          bGrad.addColorStop(0, rgba(beardRgb[0], beardRgb[1], beardRgb[2], stA));
          bGrad.addColorStop(0.72, rgba(beardRgb[0], beardRgb[1], beardRgb[2], stA * 0.72));
          bGrad.addColorStop(1, rgba(beardRgb[0], beardRgb[1], beardRgb[2], 0));
          c.fillStyle = bGrad;
          c.beginPath();
          c.ellipse(cx, 176, 26, 32, 0, 0, TAU);
          c.fill();
          // Fine stubble stipple
          c.fillStyle = rgba(beardRgb[0], beardRgb[1], beardRgb[2], stA * 0.75);
          for (let k = 0; k < 140; k++) {
            const h2 = Math.imul((k + 17) * 73856093, 2246822519) >>> 0;
            const px = cx + ((h2 & 63) - 32) * 0.72;
            const py = 154 + ((h2 >>> 8) % 44);
            if (Math.hypot((px - cx) / 23, (py - 175) / 26) < 1 && !(Math.abs(px - cx) < 9 && py > 158 && py < 170)) {
              c.fillRect(px, py, 1, 1.4);
            }
          }
        } else if (sub === 4 || sub === 7) {
          // Full neatly trimmed Turkish beard + mustache
          const bAlpha = sub === 7 ? 0.62 : 0.76;
          c.fillStyle = rgba(beardRgb[0], beardRgb[1], beardRgb[2], bAlpha);
          c.beginPath();
          c.moveTo(cx - 24, 144);
          c.quadraticCurveTo(cx - 21, 198, cx, 212);
          c.quadraticCurveTo(cx + 21, 198, cx + 24, 144);
          c.quadraticCurveTo(cx + 16, 166, cx + 10, 162);
          c.quadraticCurveTo(cx, 154, cx - 10, 162);
          c.quadraticCurveTo(cx - 16, 166, cx - 24, 144);
          c.closePath();
          c.fill();
          // Mustache bridge
          c.fillStyle = rgba(beardRgb[0], beardRgb[1], beardRgb[2], bAlpha * 0.92);
          c.beginPath();
          c.moveTo(cx - 11, 157);
          c.quadraticCurveTo(cx, 149, cx + 11, 157);
          c.quadraticCurveTo(cx, 156, cx - 11, 157);
          c.fill();
          // Clear mouth opening softly so lips read naturally
          c.fillStyle = rgba(sr, sg, sb, 0.75);
          c.beginPath();
          c.ellipse(cx, 163.5, 9.5, 5.2, 0, 0, TAU);
          c.fill();
        } else if (sub === 5 || sub === 6) {
          // Classic neat Ankara mustache + subtle chin shadow
          c.fillStyle = rgba(beardRgb[0], beardRgb[1], beardRgb[2], 0.72);
          c.beginPath();
          c.moveTo(cx - 10.5, 156);
          c.quadraticCurveTo(cx, 148.5, cx + 10.5, 156);
          c.quadraticCurveTo(cx + 5, 158.5, cx, 155.5);
          c.quadraticCurveTo(cx - 5, 158.5, cx - 10.5, 156);
          c.closePath();
          c.fill();
        }
      }

      // Expressive almond eyes (left & right, aspect-corrected for 256x256 equirectangular UV!)
      for (const sx of [-1, 1]) {
        const ex = cx + sx * 13.5;
        const ey = 115.5;

        // Upper eyelid crease
        c.strokeStyle = rgba(sr * 0.54, sg * 0.46, sb * 0.43, 0.55);
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(ex - 5.6, ey - 3.6);
        c.quadraticCurveTo(ex, ey - 8.2, ex + 5.6, ey - 3.2);
        c.stroke();

        // Almond sclera (soft off-white, not blinding pure white)
        c.save();
        c.beginPath();
        c.moveTo(ex - 5.2, ey + 0.4);
        c.quadraticCurveTo(ex, ey - 5.6, ex + 5.2, ey + 0.2);
        c.quadraticCurveTo(ex, ey + 5.0, ex - 5.2, ey + 0.4);
        c.closePath();
        c.fillStyle = '#e7e8eb';
        c.fill();
        c.clip();

        // Subtle upper sclera shadow from lashes
        c.fillStyle = 'rgba(40,48,60,0.22)';
        c.fillRect(ex - 6, ey - 6, 12, 3.2);

        // Colored iris (rx = 2.6, ry = 4.7 -> crisp circle on 3D head!)
        c.fillStyle = irisCol;
        c.beginPath();
        c.ellipse(ex, ey + 0.2, 2.6, 4.7, 0, 0, TAU);
        c.fill();

        // Dark limbal ring around iris
        c.strokeStyle = 'rgba(15,12,10,0.55)';
        c.lineWidth = 0.8;
        c.stroke();

        // Pupil
        c.fillStyle = '#111012';
        c.beginPath();
        c.ellipse(ex, ey + 0.2, 1.25, 2.3, 0, 0, TAU);
        c.fill();

        // Crisp specular catchlight
        c.fillStyle = 'rgba(255,255,255,0.92)';
        c.beginPath();
        c.ellipse(ex + 0.85, ey - 1.4, 0.68, 1.15, 0, 0, TAU);
        c.fill();
        c.restore();

        // Upper lash line (slightly fuller & subtle wing for female variants)
        c.strokeStyle = isFemale ? 'rgba(24,18,16,0.90)' : 'rgba(34,26,22,0.72)';
        c.lineWidth = isFemale ? 1.85 : 1.35;
        c.beginPath();
        c.moveTo(ex - 5.2, ey + 0.3);
        c.quadraticCurveTo(ex, ey - 5.7, ex + 5.3, ey + 0.1);
        c.stroke();

        // Soft lower lid rim
        c.strokeStyle = rgba(sr * 0.62, sg * 0.54, sb * 0.52, 0.48);
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(ex - 4.4, ey + 1.0);
        c.quadraticCurveTo(ex, ey + 5.0, ex + 4.4, ey + 0.9);
        c.stroke();

        // Natural feathered eyebrow
        c.strokeStyle = browCol;
        c.lineWidth = isFemale ? 2.1 : 2.9;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(ex - sx * 5.6, ey - 10.6);
        c.quadraticCurveTo(ex + sx * 0.8, ey - (isFemale ? 14.2 : 12.8), ex + sx * 5.8, ey - 9.8);
        c.stroke();
      }

      // Realistic shaded lips (cupid's bow upper lip + fuller lower lip + gentle mouth crease)
      const lipY = 163;
      const lipW = isFemale ? 8.2 : 8.8;
      let uLipCol, lLipCol;
      if (isFemale && (sub === 1 || sub === 3 || sub === 5)) {
        // Subtle natural rose / berry / warm peach lipstick
        const tints = [[176, 86, 92], [156, 64, 78], [186, 102, 88]];
        const tc = tints[(sub >> 1) % tints.length];
        uLipCol = rgba(tc[0] * 0.86, tc[1] * 0.84, tc[2] * 0.86, 0.86);
        lLipCol = rgba(tc[0], tc[1], tc[2], 0.84);
      } else {
        uLipCol = rgba(sr * 0.74, sg * 0.52, sb * 0.50, 0.82);
        lLipCol = rgba(sr * 0.84, sg * 0.60, sb * 0.57, 0.78);
      }

      // Upper lip with cupid's bow
      c.fillStyle = uLipCol;
      c.beginPath();
      c.moveTo(cx - lipW, lipY);
      c.quadraticCurveTo(cx - lipW * 0.35, lipY - 4.4, cx, lipY - 2.2);
      c.quadraticCurveTo(cx + lipW * 0.35, lipY - 4.4, cx + lipW, lipY);
      c.quadraticCurveTo(cx, lipY + 1.4, cx - lipW, lipY);
      c.closePath();
      c.fill();

      // Lower lip
      c.fillStyle = lLipCol;
      c.beginPath();
      c.moveTo(cx - lipW * 0.92, lipY + 0.4);
      c.quadraticCurveTo(cx, lipY + 6.4, cx + lipW * 0.92, lipY + 0.4);
      c.quadraticCurveTo(cx, lipY + 1.4, cx - lipW * 0.92, lipY + 0.4);
      c.closePath();
      c.fill();

      // Subtle lower-lip soft highlight & mouth parting crease
      c.fillStyle = 'rgba(255,240,235,0.22)';
      c.beginPath();
      c.ellipse(cx, lipY + 2.8, 3.2, 1.3, 0, 0, TAU);
      c.fill();
      c.strokeStyle = rgba(sr * 0.44, sg * 0.30, sb * 0.28, 0.65);
      c.lineWidth = 1.05;
      c.beginPath();
      c.moveTo(cx - lipW * 0.95, lipY + 0.3);
      c.quadraticCurveTo(cx, lipY + 1.4, cx + lipW * 0.95, lipY + 0.3);
      c.stroke();

      // Subtle chin dimple shadow below lower lip
      c.fillStyle = rgba(sr * 0.72, sg * 0.64, sb * 0.60, 0.30);
      c.beginPath();
      c.ellipse(cx, lipY + 9.2, 4.6, 2.2, 0, 0, TAU);
      c.fill();

      // Distinguished subtle expression lines for mature/older variants
      if (isOlder) {
        c.strokeStyle = rgba(sr * 0.66, sg * 0.58, sb * 0.54, 0.34);
        c.lineWidth = 1.0;
        // Soft forehead lines
        c.beginPath(); c.moveTo(cx - 14, 92); c.quadraticCurveTo(cx, 90, cx + 14, 92); c.stroke();
        c.beginPath(); c.moveTo(cx - 11, 86); c.quadraticCurveTo(cx, 84.5, cx + 11, 86); c.stroke();
        // Subtle nasolabial folds
        for (const sx of [-1, 1]) {
          c.beginPath();
          c.moveTo(cx + sx * 6.5, 141);
          c.quadraticCurveTo(cx + sx * 12, 152, cx + sx * 11, 165);
          c.stroke();
        }
      }
    }, false);

    _faceTexCache.set(key, tex);
    return tex;
  }

  function getContactShadowTex(T) {
    if (_contactShadowTex) return _contactShadowTex;
    _contactShadowTex = makeCanvasTex(T, 128, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      const gr = c.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.48);
      gr.addColorStop(0.00, 'rgba(6, 8, 12, 0.54)');
      gr.addColorStop(0.42, 'rgba(8, 10, 14, 0.34)');
      gr.addColorStop(0.75, 'rgba(10, 12, 16, 0.11)');
      gr.addColorStop(1.00, 'rgba(10, 12, 16, 0.0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }, false);
    return _contactShadowTex;
  }

  function addContactShadow(T, geos, parent, radius) {
    const mat = getMat(T, 'char_contact_shadow', () => new T.MeshBasicMaterial({
      map: getContactShadowTex(T),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }));
    const m = new T.Mesh(geos.contactShadow, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.018, 0);
    m.scale.set(radius, radius * 0.92, 1);
    m.renderOrder = -2;
    m.castShadow = false;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  function ensureGeos(T) {
    if (_geoCache) return _geoCache;
    const g = {};

    // Sculpted human head (seamless cranium + jawline + chin, UV u=0.5 aligned to +Z front)
    g.head = new T.SphereGeometry(0.118, 22, 18);
    g.head.rotateY(-Math.PI / 2);
    g.head.scale(0.92, 1.09, 0.99);
    {
      const pos = g.head.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // Gently taper lower jaw & sculpt subtle chin projection while keeping UVs clean
        if (y < -0.015) {
          const jt = clamp((-y - 0.015) / 0.11, 0, 1);
          x *= 1 - 0.18 * jt;
          if (z > 0) z += 0.009 * jt * Math.max(0, 1 - Math.abs(x) / 0.105);
        }
        // Subtle flatter temple profile
        if (y > -0.02 && y < 0.065 && Math.abs(x) > 0.075) {
          x *= 0.965;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
      g.head.computeVertexNormals();
    }
    g.neck = new T.CylinderGeometry(0.050, 0.063, 0.125, 14);
    g.ear = new T.SphereGeometry(0.019, 9, 7);
    g.ear.scale(0.42, 1.15, 0.72);
    // Subtle sculpted 3D nose bridge (blends seamlessly with painted face shading)
    g.noseBridge = new T.CylinderGeometry(0.0055, 0.0125, 0.036, 9);
    g.noseBridge.scale(0.86, 1.0, 1.25);

    // Organic hairstyles & Ankara headwear (all shared cached geometries)
    g.hairCap = new T.SphereGeometry(0.124, 16, 12, 0, TAU, 0, Math.PI * 0.56);
    g.hairCap.scale(0.94, 1.09, 1.02);
    g.hairBuzz = new T.SphereGeometry(0.121, 16, 11, 0, TAU, 0, Math.PI * 0.54);
    g.hairBuzz.scale(0.93, 1.09, 1.00);
    g.hairBackShort = new T.SphereGeometry(0.098, 14, 10);
    g.hairBackShort.scale(0.96, 0.74, 0.64);
    g.hairPart = new T.SphereGeometry(0.082, 12, 9);
    g.hairPart.scale(1.14, 0.34, 0.64);
    g.hairBob = new T.LatheGeometry([
      new T.Vector2(0.072, 0.06),
      new T.Vector2(0.124, 0.01),
      new T.Vector2(0.130, -0.06),
      new T.Vector2(0.122, -0.125),
      new T.Vector2(0.106, -0.155),
    ], 14, 0.65, TAU - 1.30);
    g.hairBob.scale(0.96, 1.0, 1.02);
    g.hairBob.computeVertexNormals();
    g.hairLong = new T.LatheGeometry([
      new T.Vector2(0.085, 0.06),
      new T.Vector2(0.122, -0.02),
      new T.Vector2(0.132, -0.14),
      new T.Vector2(0.138, -0.25),
      new T.Vector2(0.118, -0.29),
    ], 14, 0.78, TAU - 1.56);
    g.hairLong.scale(0.96, 1.0, 0.96);
    g.hairLong.computeVertexNormals();
    g.hairSide = new T.CylinderGeometry(0.024, 0.030, 0.22, 10);
    g.hairSide.scale(0.86, 1, 1.65);
    g.hairPonytail = new T.CylinderGeometry(0.034, 0.014, 0.24, 10);
    g.hairTie = new T.TorusGeometry(0.032, 0.0085, 7, 12);
    g.hairBun = new T.SphereGeometry(0.055, 12, 9);

    // Authentic Ankara hijab / modest headscarf (smooth crown + draped hood + neck wrap)
    g.hijabCrown = new T.SphereGeometry(0.127, 16, 13, 0, TAU, 0, Math.PI * 0.68);
    g.hijabCrown.scale(0.96, 1.10, 1.03);
    g.hijabDrape = new T.LatheGeometry([
      new T.Vector2(0.112, 0.025),
      new T.Vector2(0.125, -0.045),
      new T.Vector2(0.120, -0.118),
      new T.Vector2(0.138, -0.175),
      new T.Vector2(0.152, -0.215),
    ], 16, 0.56, TAU - 1.12);
    g.hijabDrape.scale(0.98, 1.0, 1.02);
    g.hijabDrape.computeVertexNormals();
    g.hijabNeck = new T.CylinderGeometry(0.088, 0.112, 0.115, 14);
    g.hijabNeck.scale(0.96, 1.0, 0.94);

    // Knit winter beanie & baseball cap
    g.beanieCrown = new T.SphereGeometry(0.127, 16, 11, 0, TAU, 0, Math.PI * 0.55);
    g.beanieCrown.scale(0.95, 1.14, 1.02);
    g.beanieCuff = new T.TorusGeometry(0.116, 0.022, 8, 18);
    g.beanieCuff.scale(0.95, 1.02, 1.0);
    g.capCrown = new T.SphereGeometry(0.128, 16, 10, 0, TAU, 0, Math.PI * 0.52);
    g.capCrown.scale(0.95, 0.93, 1.04);
    g.capBrim = new T.CylinderGeometry(0.096, 0.098, 0.012, 14);
    g.capBrim.scale(0.88, 1, 0.98);

    // Anatomically sculpted pelvis, torso & open layered jackets via 16-segment LatheGeometry
    g.pelvis = new T.LatheGeometry([
      new T.Vector2(0.004, -0.095),
      new T.Vector2(0.126, -0.086),
      new T.Vector2(0.156, -0.024),
      new T.Vector2(0.155, 0.048),
      new T.Vector2(0.146, 0.092),
      new T.Vector2(0.004, 0.092),
    ], 16);
    g.pelvis.scale(1.18, 1, 0.80);
    g.pelvis.computeVertexNormals();

    g.belt = new T.CylinderGeometry(0.153, 0.154, 0.042, 16);
    g.belt.scale(1.19, 1, 0.82);
    g.buckle = new T.CylinderGeometry(0.024, 0.024, 0.015, 10);
    g.buckle.rotateX(Math.PI / 2);
    g.buckle.scale(1.12, 0.80, 1);

    const chestPts = [
      new T.Vector2(0.004, -0.232),
      new T.Vector2(0.148, -0.226),
      new T.Vector2(0.142, -0.135),
      new T.Vector2(0.162, -0.015),
      new T.Vector2(0.186, 0.098),
      new T.Vector2(0.194, 0.168),
      new T.Vector2(0.160, 0.214),
      new T.Vector2(0.082, 0.232),
      new T.Vector2(0.004, 0.232),
    ];
    g.chest = new T.LatheGeometry(chestPts, 16);
    g.chest.scale(1.14, 1, 0.75);
    g.chest.computeVertexNormals();

    const chestFemPts = [
      new T.Vector2(0.004, -0.222),
      new T.Vector2(0.148, -0.214),
      new T.Vector2(0.128, -0.112),
      new T.Vector2(0.158, 0.032),
      new T.Vector2(0.172, 0.132),
      new T.Vector2(0.166, 0.184),
      new T.Vector2(0.128, 0.212),
      new T.Vector2(0.072, 0.226),
      new T.Vector2(0.004, 0.226),
    ];
    g.chestFemale = new T.LatheGeometry(chestFemPts, 16);
    g.chestFemale.scale(1.09, 1, 0.74);
    g.chestFemale.computeVertexNormals();

    // Open layered jacket shells (partial LatheGeometry leaving clean front opening for contrasting inner shirt!)
    const jktPts = [
      new T.Vector2(0.157, -0.238),
      new T.Vector2(0.151, -0.135),
      new T.Vector2(0.171, -0.015),
      new T.Vector2(0.196, 0.098),
      new T.Vector2(0.203, 0.170),
      new T.Vector2(0.168, 0.216),
      new T.Vector2(0.092, 0.232),
    ];
    g.jacketOpen = new T.LatheGeometry(jktPts, 16, 0.34, TAU - 0.68);
    g.jacketOpen.scale(1.14, 1, 0.77);
    g.jacketOpen.computeVertexNormals();

    const jktFemPts = [
      new T.Vector2(0.156, -0.228),
      new T.Vector2(0.137, -0.112),
      new T.Vector2(0.167, 0.032),
      new T.Vector2(0.181, 0.132),
      new T.Vector2(0.175, 0.186),
      new T.Vector2(0.136, 0.214),
      new T.Vector2(0.082, 0.226),
    ];
    g.jacketOpenFemale = new T.LatheGeometry(jktFemPts, 16, 0.34, TAU - 0.68);
    g.jacketOpenFemale.scale(1.09, 1, 0.76);
    g.jacketOpenFemale.computeVertexNormals();

    // Long autumn/winter coat skirt flare (aligned open front vent so walking thighs step cleanly)
    g.coatSkirt = new T.LatheGeometry([
      new T.Vector2(0.158, 0.088),
      new T.Vector2(0.176, -0.040),
      new T.Vector2(0.198, -0.190),
      new T.Vector2(0.218, -0.340),
    ], 16, 0.34, TAU - 0.68);
    g.coatSkirt.scale(1.18, 1.0, 0.85);
    g.coatSkirt.computeVertexNormals();

    // Female midi skirt (graceful A-line over dark tights/boots)
    g.midiSkirt = new T.LatheGeometry([
      new T.Vector2(0.150, 0.090),
      new T.Vector2(0.168, -0.040),
      new T.Vector2(0.198, -0.240),
      new T.Vector2(0.228, -0.475),
    ], 16);
    g.midiSkirt.scale(1.16, 1.0, 0.84);
    g.midiSkirt.computeVertexNormals();

    // Hoodie hood, kangaroo pocket, drawstrings & sweater turtleneck
    g.hoodieHood = new T.TorusGeometry(0.095, 0.034, 9, 14, Math.PI * 1.15);
    g.hoodieHood.scale(1.18, 0.86, 1.10);
    g.hoodiePocket = new T.CylinderGeometry(0.092, 0.108, 0.125, 12, 1, false, -0.78, 1.56);
    g.hoodiePocket.scale(1.22, 1.0, 0.56);
    g.drawstring = new T.CylinderGeometry(0.004, 0.004, 0.15, 6);
    g.turtleneck = new T.CylinderGeometry(0.068, 0.080, 0.072, 14);
    g.button = new T.CylinderGeometry(0.0085, 0.0085, 0.008, 8);
    g.button.rotateX(Math.PI / 2);

    g.shoulderCap = new T.SphereGeometry(0.066, 12, 10);
    g.shoulderCap.scale(1.04, 0.96, 0.94);
    g.collar = new T.TorusGeometry(0.078, 0.020, 8, 16);
    g.lapel = new T.CylinderGeometry(0.026, 0.013, 0.27, 8);
    g.lapel.scale(1.25, 1, 0.36);
    g.pocket = new T.CylinderGeometry(0.034, 0.032, 0.012, 10);
    g.pocket.rotateX(Math.PI / 2);
    g.pocket.scale(1.0, 0.85, 1);
    g.zipper = new T.CylinderGeometry(0.0055, 0.0055, 0.41, 6);
    g.tie = new T.CylinderGeometry(0.014, 0.024, 0.24, 8);
    g.tie.scale(1.0, 1, 0.35);

    // Anatomically sculpted arms (14-segment LatheGeometry hiding ball-joint seams)
    g.upperArm = new T.LatheGeometry([
      new T.Vector2(0.056, 0.024),
      new T.Vector2(0.068, -0.020),
      new T.Vector2(0.065, -0.115),
      new T.Vector2(0.059, -0.195),
      new T.Vector2(0.053, -0.268),
    ], 14);
    g.upperArm.computeVertexNormals();

    g.shortSleeve = new T.LatheGeometry([
      new T.Vector2(0.058, 0.024),
      new T.Vector2(0.072, -0.020),
      new T.Vector2(0.069, -0.105),
      new T.Vector2(0.068, -0.145),
    ], 14);
    g.shortSleeve.computeVertexNormals();

    g.lowerUpperArm = new T.LatheGeometry([
      new T.Vector2(0.058, -0.128),
      new T.Vector2(0.055, -0.195),
      new T.Vector2(0.050, -0.268),
    ], 14);
    g.lowerUpperArm.computeVertexNormals();

    g.elbowJoint = new T.SphereGeometry(0.051, 12, 10);

    g.foreArm = new T.LatheGeometry([
      new T.Vector2(0.052, 0.016),
      new T.Vector2(0.055, -0.052),
      new T.Vector2(0.049, -0.135),
      new T.Vector2(0.041, -0.215),
      new T.Vector2(0.038, -0.254),
    ], 14);
    g.foreArm.computeVertexNormals();

    g.cuff = new T.CylinderGeometry(0.045, 0.043, 0.042, 14);
    g.handPalm = new T.SphereGeometry(0.039, 10, 9);
    g.handPalm.scale(0.84, 1.06, 0.56);
    g.handFingers = new T.CylinderGeometry(0.028, 0.022, 0.054, 10);
    g.handFingers.scale(1.06, 1, 0.54);
    g.thumb = new T.CylinderGeometry(0.012, 0.0085, 0.042, 8);

    // Anatomically sculpted legs (14-segment LatheGeometry with thigh quad & calf gastrocnemius curve)
    g.thigh = new T.LatheGeometry([
      new T.Vector2(0.088, 0.030),
      new T.Vector2(0.097, -0.045),
      new T.Vector2(0.092, -0.165),
      new T.Vector2(0.081, -0.290),
      new T.Vector2(0.068, -0.394),
    ], 14);
    g.thigh.computeVertexNormals();

    g.kneeJoint = new T.SphereGeometry(0.066, 12, 10);

    // Calf extends cleanly down to shoe collar (y = -0.415) — fixes bare ankle gap!
    g.calf = new T.LatheGeometry([
      new T.Vector2(0.066, 0.018),
      new T.Vector2(0.070, -0.090),
      new T.Vector2(0.068, -0.165),
      new T.Vector2(0.057, -0.285),
      new T.Vector2(0.051, -0.375),
      new T.Vector2(0.053, -0.418),
    ], 14);
    g.calf.computeVertexNormals();

    g.trouserCuff = new T.CylinderGeometry(0.055, 0.056, 0.032, 14);
    g.bootShaft = new T.CylinderGeometry(0.060, 0.055, 0.145, 14);

    // Sleek sculpted sneakers / leather loafers / boots (tapered realistic profile, zero bulky balls)
    g.shoeHeel = new T.CylinderGeometry(0.046, 0.049, 0.064, 14);
    g.shoeHeel.scale(0.95, 1.0, 1.15);
    g.shoeUpper = new T.SphereGeometry(0.056, 14, 10);
    g.shoeUpper.scale(0.88, 0.56, 1.66);
    g.shoeToe = new T.SphereGeometry(0.047, 14, 10);
    g.shoeToe.scale(0.92, 0.46, 1.24);
    g.shoeSole = new T.CylinderGeometry(0.052, 0.054, 0.022, 16);
    g.shoeSole.scale(0.96, 1.0, 2.18);
    g.shoeCollar = new T.TorusGeometry(0.049, 0.012, 8, 14);

    // Soft ground contact shadow disc (flat plane scaled per character)
    g.contactShadow = new T.PlaneGeometry(1, 1);

    // Everyday Accessories (glasses, headphones, scarf, bags, smartphone)
    g.glassRim = new T.TorusGeometry(0.020, 0.0026, 6, 14);
    g.glassRim.scale(1.18, 0.86, 1);
    g.glassLens = new T.CircleGeometry(0.019, 12);
    g.glassLens.scale(1.18, 0.86, 1);
    g.glassBridge = new T.CylinderGeometry(0.0022, 0.0022, 0.024, 6);
    g.glassBridge.rotateZ(Math.PI / 2);
    g.glassTemple = new T.CylinderGeometry(0.0020, 0.0020, 0.105, 6);
    g.glassTemple.rotateX(Math.PI / 2);

    g.hpBand = new T.TorusGeometry(0.118, 0.009, 7, 18, Math.PI);
    g.hpBand.scale(0.96, 1.12, 1.0);
    g.hpCup = new T.CylinderGeometry(0.032, 0.030, 0.024, 12);
    g.hpCup.rotateZ(Math.PI / 2);

    g.scarfWrap = new T.TorusGeometry(0.088, 0.028, 9, 16);
    g.scarfWrap.scale(1.06, 0.96, 0.88);
    g.scarfTail = new T.CylinderGeometry(0.030, 0.034, 0.24, 10);
    g.scarfTail.scale(1.25, 1.0, 0.34);

    // Bags: backpack, shoulder tote, crossbody messenger, commuter briefcase
    g.bpMain = new T.CylinderGeometry(0.132, 0.140, 0.34, 14);
    g.bpMain.scale(1.02, 1, 0.54);
    g.bpTop = new T.SphereGeometry(0.130, 14, 9);
    g.bpTop.scale(1.04, 0.44, 0.55);
    g.bpPocket = new T.CylinderGeometry(0.095, 0.100, 0.15, 12);
    g.bpPocket.scale(1.05, 1, 0.34);
    g.bpStrap = new T.CylinderGeometry(0.018, 0.018, 0.34, 8);
    g.bpStrap.scale(1.1, 1, 5.2);

    g.toteBody = new T.CylinderGeometry(0.055, 0.048, 0.26, 12);
    g.toteBody.scale(0.75, 1.0, 2.45);
    g.toteStrap = new T.TorusGeometry(0.115, 0.0085, 6, 14, Math.PI);
    g.toteStrap.scale(0.35, 1.55, 1.0);

    g.crossBodyBag = new T.CylinderGeometry(0.048, 0.045, 0.18, 12);
    g.crossBodyBag.scale(0.68, 1.0, 2.05);
    g.crossStrap = new T.TorusGeometry(0.215, 0.010, 6, 20);
    g.crossStrap.scale(1.05, 1.38, 0.68);

    g.briefBody = new T.BoxGeometry(0.058, 0.24, 0.34);
    g.briefHandle = new T.TorusGeometry(0.048, 0.008, 6, 12, Math.PI);
    g.briefHandle.rotateY(Math.PI / 2);

    // Smartphone (mounted in right hand, toggled by state.phone)
    g.phoneBody = new T.BoxGeometry(0.068, 0.010, 0.136);
    g.phoneScreen = new T.PlaneGeometry(0.058, 0.122);
    g.phoneScreen.rotateX(-Math.PI / 2);

    // Role props (softened bevels)
    g.policeCrown = new T.CylinderGeometry(0.148, 0.118, 0.088, 16);
    g.policeBand = new T.CylinderGeometry(0.123, 0.123, 0.028, 16);
    g.badge = new T.CylinderGeometry(0.026, 0.026, 0.012, 10);
    g.badge.rotateX(Math.PI / 2);
    g.stripe = new T.BoxGeometry(0.08, 0.018, 0.022);
    g.pouch = new T.CylinderGeometry(0.032, 0.032, 0.078, 8);
    g.pouch.scale(1.0, 1, 0.78);
    g.epaulet = new T.BoxGeometry(0.095, 0.016, 0.055);
    g.vestPanel = new T.LatheGeometry([
      new T.Vector2(0.004, -0.19),
      new T.Vector2(0.154, -0.18),
      new T.Vector2(0.156, -0.09),
      new T.Vector2(0.188, 0.08),
      new T.Vector2(0.194, 0.155),
      new T.Vector2(0.150, 0.185),
      new T.Vector2(0.004, 0.185),
    ], 16);
    g.vestPanel.scale(1.16, 1, 0.79);
    g.vestPanel.computeVertexNormals();

    // Umbrella
    g.umbShaft = new T.CylinderGeometry(0.009, 0.009, 0.72, 6);
    g.umbHandle = new T.TorusGeometry(0.026, 0.009, 5, 8, Math.PI);
    g.umbCanopy = new T.ConeGeometry(0.56, 0.18, 12, 1, true);
    g.umbTip = new T.CylinderGeometry(0.006, 0.012, 0.07, 6);

    // Upgraded sleek Zaman Robotu parts (14–16 sided chamfered armor & curved visor)
    g.rTorso = new T.LatheGeometry([
      new T.Vector2(0.01, -0.28),
      new T.Vector2(0.175, -0.27),
      new T.Vector2(0.205, -0.16),
      new T.Vector2(0.265, 0.08),
      new T.Vector2(0.288, 0.21),
      new T.Vector2(0.235, 0.275),
      new T.Vector2(0.115, 0.29),
      new T.Vector2(0.01, 0.29),
    ], 16);
    g.rTorso.scale(1.18, 1, 0.74);
    g.rTorso.computeVertexNormals();

    g.rChestPlate = new T.LatheGeometry([
      new T.Vector2(0.215, -0.14),
      new T.Vector2(0.275, 0.08),
      new T.Vector2(0.292, 0.20),
      new T.Vector2(0.238, 0.255),
    ], 14, -0.68, 1.36);
    g.rChestPlate.scale(1.18, 1, 0.78);
    g.rChestPlate.computeVertexNormals();

    g.rPelvis = new T.LatheGeometry([
      new T.Vector2(0.01, -0.095),
      new T.Vector2(0.155, -0.085),
      new T.Vector2(0.195, 0.015),
      new T.Vector2(0.178, 0.092),
      new T.Vector2(0.01, 0.092),
    ], 14);
    g.rPelvis.scale(1.12, 1, 0.76);
    g.rPelvis.computeVertexNormals();

    g.rSpine = new T.CylinderGeometry(0.105, 0.118, 0.16, 14);
    // Sleek sculpted android head + curved dome + curved wraparound HUD visor
    g.rHead = new T.LatheGeometry([
      new T.Vector2(0.01, -0.135),
      new T.Vector2(0.125, -0.122),
      new T.Vector2(0.168, -0.045),
      new T.Vector2(0.184, 0.055),
      new T.Vector2(0.165, 0.128),
      new T.Vector2(0.095, 0.168),
      new T.Vector2(0.01, 0.178),
    ], 16);
    g.rHead.scale(1.04, 1.0, 0.94);
    g.rHead.computeVertexNormals();

    g.rHelmet = new T.SphereGeometry(0.195, 16, 12, 0, TAU, 0, Math.PI * 0.56);
    g.rHelmet.scale(1.06, 0.94, 0.98);
    // Curved panoramic glass visor wrapping front +Z
    g.rVisor = new T.CylinderGeometry(0.188, 0.184, 0.082, 18, 1, true, -0.76, 1.52);
    g.rVisor.scale(1.03, 1.0, 0.95);
    g.rVisorFrame = new T.CylinderGeometry(0.192, 0.188, 0.106, 18, 1, true, -0.84, 1.68);
    g.rVisorFrame.scale(1.03, 1.0, 0.93);

    g.rEarPod = new T.CylinderGeometry(0.062, 0.054, 0.048, 14);
    g.rEarPod.rotateZ(Math.PI / 2);
    g.rAntenna = new T.CylinderGeometry(0.010, 0.017, 0.24, 10);
    g.rAntennaTip = new T.SphereGeometry(0.032, 12, 10);
    g.rPauldron = new T.SphereGeometry(0.128, 14, 10, 0, TAU, 0, Math.PI * 0.65);
    g.rUpperArm = new T.LatheGeometry([
      new T.Vector2(0.068, 0.14),
      new T.Vector2(0.072, 0.06),
      new T.Vector2(0.062, -0.06),
      new T.Vector2(0.052, -0.145),
    ], 14);
    g.rUpperArm.computeVertexNormals();
    g.rForeArm = new T.LatheGeometry([
      new T.Vector2(0.058, 0.14),
      new T.Vector2(0.068, 0.05),
      new T.Vector2(0.058, -0.07),
      new T.Vector2(0.046, -0.14),
    ], 14);
    g.rForeArm.computeVertexNormals();
    g.rJoint = new T.SphereGeometry(0.062, 12, 10);
    g.rJointRing = new T.TorusGeometry(0.064, 0.011, 8, 16);
    g.rHand = new T.CylinderGeometry(0.042, 0.036, 0.095, 12);
    g.rHand.scale(1.05, 1.0, 0.68);
    g.rThigh = new T.LatheGeometry([
      new T.Vector2(0.092, 0.19),
      new T.Vector2(0.098, 0.08),
      new T.Vector2(0.084, -0.08),
      new T.Vector2(0.070, -0.19),
    ], 14);
    g.rThigh.computeVertexNormals();
    g.rCalf = new T.LatheGeometry([
      new T.Vector2(0.076, 0.185),
      new T.Vector2(0.090, 0.06),
      new T.Vector2(0.078, -0.09),
      new T.Vector2(0.062, -0.185),
    ], 14);
    g.rCalf.computeVertexNormals();
    g.rBoot = new T.LatheGeometry([
      new T.Vector2(0.008, -0.045),
      new T.Vector2(0.082, -0.042),
      new T.Vector2(0.086, 0.012),
      new T.Vector2(0.068, 0.048),
      new T.Vector2(0.008, 0.048),
    ], 14);
    g.rBoot.scale(0.95, 1.0, 1.65);
    g.rBoot.computeVertexNormals();
    g.rThruster = new T.CylinderGeometry(0.066, 0.052, 0.058, 14);
    g.rJet = new T.ConeGeometry(0.056, 0.36, 12, 1, true);
    g.rJet.rotateX(Math.PI);
    g.rBezel = new T.TorusGeometry(0.152, 0.020, 10, 24);
    g.rDial = new T.CircleGeometry(0.145, 24);
    g.rHandHour = new T.BoxGeometry(0.014, 0.072, 0.01);
    g.rHandHour.translate(0, 0.032, 0);
    g.rHandMin = new T.BoxGeometry(0.01, 0.105, 0.01);
    g.rHandMin.translate(0, 0.048, 0);
    g.rHandSec = new T.BoxGeometry(0.005, 0.118, 0.008);
    g.rHandSec.translate(0, 0.052, 0);
    g.rJetPack = new T.CylinderGeometry(0.145, 0.132, 0.32, 14);
    g.rJetPack.scale(1.12, 1.0, 0.56);

    _geoCache = g;
    return g;
  }

  function getClockDialTex(T) {
    if (_clockDialTex) return _clockDialTex;
    _clockDialTex = makeCanvasTex(T, 256, 256, (c) => {
      const cx = 128, cy = 128;
      const grad = c.createRadialGradient(cx, cy, 12, cx, cy, 120);
      grad.addColorStop(0, '#0a2239');
      grad.addColorStop(0.82, '#0b1829');
      grad.addColorStop(1, '#123e68');
      c.fillStyle = grad;
      c.fillRect(0, 0, 256, 256);

      c.strokeStyle = '#38bdf8';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(cx, cy, 114, 0, TAU);
      c.stroke();

      c.strokeStyle = 'rgba(56, 232, 255, 0.45)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(cx, cy, 98, 0, TAU);
      c.stroke();

      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU - Math.PI / 2;
        const maj = i % 5 === 0;
        const r0 = maj ? 84 : 94;
        const r1 = 104;
        c.strokeStyle = maj ? '#e0f7ff' : '#38bdf8';
        c.lineWidth = maj ? 5 : 2;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.stroke();
      }
      c.fillStyle = '#38bdf8';
      c.font = 'bold 20px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('2026', cx, cy + 50);
    }, true);
    return _clockDialTex;
  }

  function getBadgeTex(T) {
    if (_badgeTex) return _badgeTex;
    _badgeTex = makeCanvasTex(T, 64, 64, (c) => {
      c.clearRect(0, 0, 64, 64);
      c.fillStyle = '#d4af37';
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU - Math.PI / 2;
        const r = i % 2 === 0 ? 28 : 14;
        const x = 32 + Math.cos(a) * r;
        const y = 32 + Math.sin(a) * r;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.fill();
      c.fillStyle = '#1e3a8a';
      c.beginPath();
      c.arc(32, 32, 9, 0, TAU);
      c.fill();
    }, true);
    return _badgeTex;
  }

  function addMesh(T, geo, mat, parent, x, y, z, rx, ry, rz, cast, recv, name) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = cast !== false;
    m.receiveShadow = recv !== false;
    if (name) m.name = name;
    parent.add(m);
    return m;
  }

  function resolveOpts(shirt, pants, skin, hair, robot, opts) {
    const o = Object.assign({}, opts || {});
    const h = colorHash(shirt, pants, skin, hair);
    const id = o.id || '';

    if (id === 'robot') robot = true;
    if (o.robot) robot = true;

    if (!robot) {
      // Named playable Ankara characters
      if (id === 'deniz') {
        if (o.backpack === undefined) o.backpack = true;
        if (o.outfit === undefined) o.outfit = 'hoodie';
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'short';
        if (o.headphones === undefined) o.headphones = true;
        if (o.faceVariant === undefined) o.faceVariant = 8; // clean-shaven young male
      }
      if (id === 'zeynep') {
        if (o.backpack === undefined) o.backpack = true;
        if (o.outfit === undefined) o.outfit = 'jacket';
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'ponytail';
        if (o.isFemale === undefined) o.isFemale = true;
        if (o.faceVariant === undefined) o.faceVariant = 1;
      }
      if (id === 'burak') {
        if (o.taxi === undefined) o.taxi = true;
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'short';
        if (o.faceVariant === undefined) o.faceVariant = 10; // light stubble
      }
      if (id === 'selin') {
        if (o.isFemale === undefined) o.isFemale = true;
        if (o.courier === undefined) o.courier = true;
        if (o.outfit === undefined) o.outfit = 'jacket';
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'long';
        if (o.faceVariant === undefined) o.faceVariant = 3;
      }
      if (id === 'murat') {
        if (o.bus === undefined) o.bus = true;
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'parted';
        if (o.faceVariant === undefined) o.faceVariant = 13; // neat Ankara mustache
      }
      if (id === 'ayse') {
        if (o.isFemale === undefined) o.isFemale = true;
        if (o.outfit === undefined) o.outfit = 'coat';
        if (o.scarf === undefined) o.scarf = true;
        if (o.bag === undefined) o.bag = 'tote';
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'bun';
        if (o.faceVariant === undefined) o.faceVariant = 6;
      }
      if (id === 'fatma') {
        if (o.isFemale === undefined) o.isFemale = true;
        if (o.outfit === undefined) o.outfit = 'coat';
        if (o.scarf === undefined) o.scarf = true;
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'bun';
        if (o.faceVariant === undefined) o.faceVariant = 7;
      }
      if (id === 'hasan') {
        if (o.outfit === undefined) o.outfit = 'coat';
        if (o.glasses === undefined) o.glasses = 'clear';
        if (o.hairStyle === undefined && o.style === undefined) o.hairStyle = 'parted';
        if (o.faceVariant === undefined) o.faceVariant = 14; // distinguished older male
      }

      if (o.police) {
        o.hairStyle = 'police';
        o.outfit = 'uniform';
        o.isFemale = false;
      }

      // Authentic Ankara pedestrian gender, hairstyle, outfit & accessory diversity
      if (o.isFemale === undefined) {
        const hs0 = o.hairStyle || o.style;
        if (hs0 === 'long' || hs0 === 'ponytail' || hs0 === 'bun' || hs0 === 'wavy_bob' || hs0 === 'hijab') {
          o.isFemale = true;
        } else if (hs0 === 'buzz' || hs0 === 'police') {
          o.isFemale = false;
        } else {
          o.isFemale = ((h >>> 1) % 10) < 5; // balanced 50/50 street demographics
        }
      }

      if (!o.hairStyle && !o.style) {
        if (o.isFemale) {
          const fStyles = ['long', 'ponytail', 'wavy_bob', 'bun', 'hijab', 'hijab', 'long', 'wavy_bob', 'ponytail', 'beanie'];
          o.hairStyle = fStyles[(h >>> 3) % fStyles.length];
        } else {
          const mStyles = ['short', 'parted', 'short', 'buzz', 'parted', 'beanie', 'cap', 'short', 'parted', 'buzz'];
          o.hairStyle = mStyles[(h >>> 3) % mStyles.length];
        }
      }
      o.hairStyle = o.hairStyle || o.style;

      if (o.outfit === undefined) {
        if (o.police || o.taxi || o.bus) {
          o.outfit = 'uniform';
        } else if (o.isFemale) {
          const fOutfits = ['coat', 'jacket', 'sweater', 'skirt', 'hoodie', 'jacket', 'coat', 'tshirt', 'skirt', 'sweater'];
          o.outfit = fOutfits[(h >>> 6) % fOutfits.length];
        } else {
          const mOutfits = ['jacket', 'hoodie', 'coat', 'sweater', 'tshirt', 'jacket', 'hoodie', 'coat', 'sweater', 'jacket'];
          o.outfit = mOutfits[(h >>> 6) % mOutfits.length];
        }
      }
      if (o.jacket === undefined) {
        o.jacket = (o.outfit === 'jacket' || o.outfit === 'coat');
      }

      // Deterministic face variant (0..7 female, 8..15 male)
      if (o.faceVariant === undefined) {
        o.faceVariant = (o.isFemale ? 0 : 8) + ((h >>> 10) & 7);
      }

      // Deterministic realistic height & build scale (0.91..1.07, feet remain planted at y=0)
      if (o.scaleY === undefined) {
        const uH = ((h >>> 14) & 255) / 255;
        o.scaleY = o.isFemale ? lerp(0.91, 1.01, uH) : lerp(0.96, 1.07, uH);
        if (o.police) o.scaleY = lerp(1.00, 1.06, uH);
      }
      if (o.scaleXZ === undefined) {
        const uW = ((h >>> 22) & 63) / 63;
        o.scaleXZ = lerp(0.94, 1.06, uW);
      }

      // Everyday Ankara accessories (deterministic, tasteful frequency)
      if (!o.police && !o.taxi && !o.bus) {
        if (o.glasses === undefined) {
          const gm = (h >>> 18) % 13;
          if (gm === 0 || gm === 1) o.glasses = 'clear';
          else if (gm === 2) o.glasses = 'sun';
        }
        if (o.scarf === undefined && (o.outfit === 'coat' || o.outfit === 'sweater') && ((h >>> 12) % 3 === 0)) {
          o.scarf = true;
        }
        if (o.headphones === undefined && (o.outfit === 'hoodie' || o.outfit === 'tshirt') &&
            o.hairStyle !== 'hijab' && o.hairStyle !== 'beanie' && ((h >>> 15) % 6 === 0)) {
          o.headphones = true;
        }
        if (o.bag === undefined && !o.backpack) {
          const bm = (h >>> 9) % 10;
          if (o.isFemale) {
            if (bm === 0 || bm === 1 || bm === 2) o.bag = 'tote';
            else if (bm === 3 || bm === 4) o.bag = 'crossbody';
            else if (bm === 5) o.backpack = true;
          } else {
            if (bm === 0 || bm === 1) o.backpack = true;
            else if (bm === 2) o.bag = 'crossbody';
            else if (bm === 3 && (o.outfit === 'coat' || o.outfit === 'jacket')) o.bag = 'briefcase';
          }
        }
        if (o.phoneCapable === undefined) {
          o.phoneCapable = !id && ((h >>> 20) % 10) < 3; // ~30% of casual pedestrians walk checking phone
        }
      }
    }
    o._hash = h;
    o._robot = !!robot;
    return o;
  }

  function buildUmbrella(T, geos, color, parent) {
    const umb = new T.Group();
    umb.name = 'umb';
    // Anchor at hand, extending straight up in character space when arm holds it
    const poleMat = stdMat(T, 0x22262d, 0.35, 0.72);
    const canopyMat = stdMat(T, color, 0.72, 0.04, { side: T.DoubleSide });
    addMesh(T, geos.umbShaft, poleMat, umb, 0, 0.34, 0, 0, 0, 0, true, false, 'umb');
    addMesh(T, geos.umbHandle, poleMat, umb, 0, -0.02, -0.024, 0, Math.PI / 2, Math.PI, false, false, 'umb');
    addMesh(T, geos.umbCanopy, canopyMat, umb, 0, 0.64, 0, 0, 0, 0, true, true, 'umb');
    addMesh(T, geos.umbTip, poleMat, umb, 0, 0.74, 0, 0, 0, 0, false, false, 'umb');
    // Subtle rib crossbars underside
    const ribMat = stdMat(T, 0x555c66, 0.45, 0.6);
    for (let i = 0; i < 4; i++) {
      const r = new T.Mesh(geos.umbShaft, ribMat);
      r.name = 'umb';
      r.scale.set(0.45, 0.72, 0.45);
      r.position.set(0, 0.56, 0);
      r.rotation.order = 'YXZ';
      r.rotation.y = (i * Math.PI) / 4;
      r.rotation.z = Math.PI / 2;
      r.castShadow = false;
      umb.add(r);
    }
    umb.position.set(0, -0.02, 0.08);
    umb.visible = false;
    parent.add(umb);
    return umb;
  }

  /* ================= REALISTIC HUMANOID / ROBOT FACTORY ================= */
  function makeRealisticPerson(shirt, pants, skin, hair, robot, opts, ctx) {
    const T = getTHREE(ctx);
    const geos = ensureGeos(T);
    const o = resolveOpts(shirt, pants, skin, hair, robot, opts);

    const g = new T.Group();
    g.rotation.order = 'YXZ';
    g.renderOrder = 12;

    const rig = new T.Group();
    rig.rotation.order = 'YXZ';
    g.add(rig);

    const legs = [];
    const knees = [];
    const arms = [];
    const elbows = [];

    g.userData = {
      rig,
      legs,
      knees,
      arms,
      elbows,
      torso: null,
      head: null,
      hips: null,
      umbrella: null,
      phone: null,
      _hasPhone: !!o.phoneCapable,
      robot: o._robot,
      _anim: {
        sw: 0,
        speed: 0,
        time: 0,
        stride: 0,
        fall: 0,
        crouch: 0,
        enter: 0,
        air: 0,
        phone: 0,
        look: 0,
        flee: 0,
        umb: 0,
        lookSeed: ((o._hash & 255) / 255) * TAU,
        baseHipsY: 0,
        baseTorsoY: 0,
        baseHeadY: 0,
      },
    };

    if (o._robot) {
      buildRobot(T, geos, g, rig, o);
      g.userData.contactShadow = addContactShadow(T, geos, g, 1.12);
    } else {
      buildHuman(T, geos, g, rig, shirt, pants, skin, hair, o);
      rig.scale.set(o.scaleXZ || 1, o.scaleY || 1, o.scaleXZ || 1);
      g.userData.contactShadow = addContactShadow(T, geos, g, (o.isFemale ? 0.78 : 0.86) * (o.scaleXZ || 1));
    }

    // Ensure opaque character meshes always render cleanly above roads (-10..-5) & sidewalks (-14)
    g.traverse((obj) => {
      if (!obj.isMesh || obj === g.userData.contactShadow) return;
      const mat = obj.material;
      const isTransparent = Array.isArray(mat) ? mat.some(m => m && m.transparent) : !!(mat && mat.transparent);
      if (!isTransparent) obj.renderOrder = 12;
    });
    if (g.userData.contactShadow) {
      g.userData.contactShadow.renderOrder = -2;
      g.userData.contactShadow.position.y = 0.018;
    }

    if (o.scale && o.scale !== 1) {
      g.scale.setScalar(o.scale);
    }

    return g;
  }

  function buildRobot(T, geos, g, rig, o) {
    const armorMat = stdMat(T, 0xd8e1ec, 0.22, 0.84, { envMapIntensity: 1.3 });
    const trimMat = stdMat(T, 0x7e92aa, 0.28, 0.86, { envMapIntensity: 1.2 });
    const jointMat = stdMat(T, 0x24303d, 0.34, 0.74, { envMapIntensity: 1.0 });
    const darkMat = stdMat(T, 0x151c25, 0.36, 0.68);
    const visorTex = getVisorTex(T);
    const visorMat = stdMat(T, 0x8ef2ff, 0.10, 0.28, {
      map: visorTex,
      mapTag: 'rvisor',
      emissive: 0x1ad8ff,
      emissiveMap: visorTex,
      emissiveIntensity: 1.65,
      side: T.DoubleSide,
    });
    const ringGlowMat = stdMat(T, 0x22d3ee, 0.2, 0.3, { emissive: 0x0ea5e9, emissiveIntensity: 1.35 });
    const antGlowMat = stdMat(T, 0xff5252, 0.25, 0.2, { emissive: 0xff2a2a, emissiveIntensity: 1.6 });
    const jetMat = stdMat(T, 0x38bdf8, 0.1, 0.0, {
      emissive: 0x00d9ff,
      emissiveIntensity: 2.2,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      depthWrite: false,
    });
    const dialMat = getMat(T, 'robot_dial', () => new T.MeshStandardMaterial({
      map: getClockDialTex(T),
      emissive: 0x0ea5e9,
      emissiveMap: getClockDialTex(T),
      emissiveIntensity: 0.56,
      roughness: 0.20,
      metalness: 0.28,
    }));
    const handMat = stdMat(T, 0xe0f7ff, 0.2, 0.6, { emissive: 0x38bdf8, emissiveIntensity: 0.65 });
    const secMat = stdMat(T, 0xff5c5c, 0.2, 0.3, { emissive: 0xff3b3b, emissiveIntensity: 1.3 });

    // Hips / pelvis
    const hips = new T.Group();
    hips.position.set(0, 0.96, 0);
    rig.add(hips);
    g.userData.hips = hips;
    g.userData._anim.baseHipsY = 0.96;

    addMesh(T, geos.rPelvis, jointMat, hips, 0, 0, 0, 0, 0, 0, true, true);
    addMesh(T, geos.rSpine, armorMat, hips, 0, 0.14, 0, 0, 0, 0, true, true);

    // Legs (hip -> 14-sided thigh -> knee -> 14-sided calf -> chamfered thruster boot)
    const thrusters = [];
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -0.18 : 0.18;
      const leg = new T.Group();
      leg.position.set(sx, -0.05, 0);
      hips.add(leg);
      g.userData.legs.push(leg);

      addMesh(T, geos.rJoint, jointMat, leg, 0, 0, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rThigh, armorMat, leg, 0, -0.21, 0, 0, 0, 0, true, true);

      const knee = new T.Group();
      knee.position.set(0, -0.42, 0);
      leg.add(knee);
      g.userData.knees.push(knee);

      addMesh(T, geos.rJoint, jointMat, knee, 0, 0, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rJointRing, ringGlowMat, knee, 0, 0, 0.015, Math.PI / 2, 0, 0, false, false);
      addMesh(T, geos.rCalf, trimMat, knee, 0, -0.21, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rBoot, darkMat, knee, 0, -0.425, 0.042, 0, 0, 0, true, true);
      addMesh(T, geos.rThruster, jointMat, knee, 0, -0.478, 0.025, 0, 0, 0, false, false);

      const jet = new T.Mesh(geos.rJet, jetMat);
      jet.position.set(0, -0.68, 0.025);
      jet.castShadow = false;
      jet.receiveShadow = false;
      knee.add(jet);
      thrusters.push(jet);
    }

    // Torso (sculpted chamfered armor + layered chest plate + twin jetpack)
    const torso = new T.Group();
    torso.position.set(0, 0.45, 0);
    hips.add(torso);
    g.userData.torso = torso;
    g.userData._anim.baseTorsoY = 0.45;

    addMesh(T, geos.rTorso, armorMat, torso, 0, 0, 0, 0, 0, 0, true, true);
    addMesh(T, geos.rChestPlate, trimMat, torso, 0, 0.005, 0.004, 0, 0, 0, true, true);
    addMesh(T, geos.rJetPack, jointMat, torso, 0, 0.03, -0.22, 0, 0, 0, true, true);
    for (const sx of [-0.09, 0.09]) {
      addMesh(T, geos.rThruster, darkMat, torso, sx, -0.14, -0.235, 0.16, 0, 0, false, false);
      addMesh(T, geos.rJointRing, ringGlowMat, torso, sx, -0.165, -0.24, Math.PI / 2 + 0.16, 0, 0, false, false);
    }

    // Animated chest chronometer core + glowing outer ring + rotating hands
    addMesh(T, geos.rBezel, trimMat, torso, 0, 0.04, 0.215, 0, 0, 0, true, false);
    const coreRing = addMesh(T, geos.rBezel, ringGlowMat, torso, 0, 0.04, 0.220, 0, 0, 0, false, false);
    coreRing.scale.setScalar(1.06);
    addMesh(T, geos.rDial, dialMat, torso, 0, 0.04, 0.220, 0, 0, 0, false, false);
    const hourHand = new T.Mesh(geos.rHandHour, handMat);
    hourHand.position.set(0, 0.04, 0.228);
    torso.add(hourHand);
    const minHand = new T.Mesh(geos.rHandMin, handMat);
    minHand.position.set(0, 0.04, 0.233);
    torso.add(minHand);
    const secHand = new T.Mesh(geos.rHandSec, secMat);
    secHand.position.set(0, 0.04, 0.238);
    torso.add(secHand);

    // Arms (pauldron -> shoulder -> 14-sided upper arm -> glowing elbow -> 14-sided forearm -> mech hand)
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -0.37 : 0.37;
      const arm = new T.Group();
      arm.position.set(sx, 0.20, 0);
      torso.add(arm);
      g.userData.arms.push(arm);

      addMesh(T, geos.rPauldron, armorMat, arm, sx * 0.06, 0.025, 0, 0, 0, -sx * 0.55, true, true);
      addMesh(T, geos.rJoint, jointMat, arm, 0, -0.02, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rUpperArm, trimMat, arm, 0, -0.17, 0, 0, 0, 0, true, true);

      const elbow = new T.Group();
      elbow.position.set(0, -0.32, 0);
      arm.add(elbow);
      g.userData.elbows.push(elbow);

      addMesh(T, geos.rJoint, jointMat, elbow, 0, 0, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rJointRing, ringGlowMat, elbow, 0, 0, 0, Math.PI / 2, 0, 0, false, false);
      addMesh(T, geos.rForeArm, armorMat, elbow, 0, -0.16, 0, 0, 0, 0, true, true);
      addMesh(T, geos.rHand, darkMat, elbow, 0, -0.34, 0.01, 0, 0, 0, true, true);
    }

    // Head (sculpted chamfered android helmet + curved panoramic HUD visor)
    const head = new T.Group();
    head.position.set(0, 0.42, 0);
    torso.add(head);
    g.userData.head = head;
    g.userData._anim.baseHeadY = 0.42;

    addMesh(T, geos.neck, jointMat, head, 0, -0.12, 0, 0, 0, 0, true, true);
    addMesh(T, geos.rHead, armorMat, head, 0, 0.015, 0, 0, 0, 0, true, true);
    addMesh(T, geos.rHelmet, trimMat, head, 0, 0.02, -0.005, -0.08, 0, 0, true, true);
    addMesh(T, geos.rVisorFrame, darkMat, head, 0, 0.035, 0.002, 0, 0, 0, false, false);
    const visor = addMesh(T, geos.rVisor, visorMat, head, 0, 0.035, 0.008, 0, 0, 0, false, false);
    for (const sx of [-0.19, 0.19]) {
      addMesh(T, geos.rEarPod, jointMat, head, sx, 0.025, -0.01, 0, 0, 0, true, false);
    }
    addMesh(T, geos.rAntenna, jointMat, head, 0.135, 0.23, -0.055, -0.25, 0, -0.18, false, false);
    const antTip = addMesh(T, geos.rAntennaTip, antGlowMat, head, 0.155, 0.34, -0.08, 0, 0, 0, false, false);

    g.userData.clockHands = { hour: hourHand, minute: minHand, second: secHand };
    g.userData.thrusters = thrusters;
    g.userData.visor = visor;
    g.userData.antennaTip = antTip;
  }

  function buildHuman(T, geos, g, rig, shirt, pants, skin, hair, o) {
    const fabricTex = getFabricTex(T);
    const fabricBump = getFabricBumpTex(T);
    const denimTex = getDenimTex(T);
    const denimBump = getDenimBumpTex(T);
    const knitTex = getKnitTex(T);
    const knitBump = getKnitBumpTex(T);
    const leatherBump = getLeatherBumpTex(T);
    const hairTex = getHairTex(T);
    const hairBump = getHairBumpTex(T);

    const skinMat = stdMat(T, skin, 0.58, 0.02);
    const faceTex = getFaceTex(T, skin, o.faceVariant || 0);
    const faceMat = stdMat(T, 0xffffff, 0.56, 0.02, {
      map: faceTex,
      mapTag: 'face_' + skin + '_' + ((o.faceVariant || 0) & 15),
    });

    // Clothing fabric/pattern/leather/knit material selection (cached, zero per-ped leaks)
    const outfit = o.outfit || 'jacket';
    const patRoll = (o._hash >>> 11) % 10;
    const isLeatherJacket = outfit === 'jacket' && !o.police && !o.taxi && !o.bus && (patRoll === 0 || patRoll === 1);

    let shirtMat;
    if (o.police || o.taxi || o.bus) {
      shirtMat = stdMat(T, shirt, 0.80, 0.04, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.016 });
    } else if (isLeatherJacket) {
      shirtMat = stdMat(T, shirt, 0.44, 0.12, { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.022 });
    } else if (outfit === 'sweater') {
      shirtMat = stdMat(T, shirt, 0.90, 0.02, { map: knitTex, mapTag: 'knit', bumpMap: knitBump, bumpTag: 'knitb', bumpScale: 0.024 });
    } else if (outfit === 'hoodie') {
      const hTex = getPatternTex(T, 'heather');
      shirtMat = stdMat(T, shirt, 0.88, 0.02, { map: hTex, mapTag: 'p_heath', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.018 });
    } else if (outfit === 'tshirt' && patRoll < 4) {
      const pKind = patRoll < 2 ? 'stripe' : 'heather';
      shirtMat = stdMat(T, shirt, 0.86, 0.02, { map: getPatternTex(T, pKind), mapTag: 'p_' + pKind, bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.015 });
    } else if (outfit === 'jacket' && patRoll === 2) {
      shirtMat = stdMat(T, shirt, 0.84, 0.03, { map: getPatternTex(T, 'plaid'), mapTag: 'p_plaid', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.018 });
    } else {
      shirtMat = stdMat(T, shirt, 0.83, 0.03, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.017 });
    }

    const pantsMat = stdMat(T, pants, 0.86, 0.02, {
      map: denimTex,
      mapTag: 'den',
      bumpMap: denimBump,
      bumpTag: 'denb',
      bumpScale: 0.020,
    });
    const tightsMat = stdMat(T, 0x1e2228, 0.78, 0.04, { bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.010 });
    const hairMat = stdMat(T, hair, 0.56, 0.08, {
      map: hairTex,
      mapTag: 'hair',
      bumpMap: hairBump,
      bumpTag: 'hairb',
      bumpScale: 0.018,
    });
    const beltMat = stdMat(T, 0x221c17, 0.44, 0.16, { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.016 });
    const buckleMat = stdMat(T, o.police ? 0xd8b24c : 0xc0c6ce, 0.24, 0.86);

    // Varied natural Ankara shoe/boot/sneaker palette (not identical bright white soles!)
    const shoeStyles = [
      { up: 0x17191d, sole: 0x1d2026, r: 0.42, boot: false, leather: true },  // black leather loafer
      { up: 0x3c271c, sole: 0x241913, r: 0.48, boot: true,  leather: true },  // dark espresso boot
      { up: 0x2f353f, sole: 0xd6dbe2, r: 0.64, boot: false, leather: false }, // charcoal urban sneaker
      { up: 0x1e2c44, sole: 0xe6e0d4, r: 0.68, boot: false, leather: false }, // navy suede sneaker
      { up: 0x5c4635, sole: 0x26221f, r: 0.56, boot: true,  leather: true },  // warm tan autumn boot
      { up: 0xdfe3e8, sole: 0xcbd0d8, r: 0.62, boot: false, leather: false }, // off-white casual trainer
    ];
    const shoePick = o.police
      ? { up: 0x121418, sole: 0x181b20, r: 0.38, boot: true, leather: true }
      : (outfit === 'skirt' ? shoeStyles[(o._hash & 1) ? 0 : 1] : shoeStyles[(o._hash >>> 2) % shoeStyles.length]);
    const isBoot = shoePick.boot || outfit === 'skirt';
    const shoeMat = stdMat(T, shoePick.up, shoePick.r, shoePick.leather ? 0.12 : 0.04,
      shoePick.leather ? { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.016 } : { bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.012 });
    const soleMat = stdMat(T, shoePick.sole, 0.80, 0.02);

    // Subtle darker lapel / collar & contrasting inner shirt for layered open jacket/coat
    const shirtColor = new T.Color(shirt);
    const collarHex = shirtColor.clone().multiplyScalar(0.76).getHex();
    const collarMat = stdMat(T, o.police ? 0x10214f : collarHex, isLeatherJacket ? 0.44 : 0.80, isLeatherJacket ? 0.12 : 0.04,
      isLeatherJacket
        ? { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.020 }
        : { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.015 });
    const innerPal = [0xeceef2, 0xe7dfd5, 0x262b33, 0xd4dbe3, 0x1f2b3d];
    const innerHex = o.police ? 0x4b74b8 : innerPal[(o._hash >>> 8) % innerPal.length];
    const innerShirtMat = stdMat(T, innerHex, 0.82, 0.02, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.014 });

    const hipX = o.isFemale ? 0.104 : 0.118;
    const shoulderX = o.isFemale ? 0.212 : 0.240;
    const limbScale = o.isFemale ? 0.86 : 0.98;

    // Hips / pelvis at y = 0.925 so shoe soles sit cleanly on pavement at y ≈ 0.015m
    const hips = new T.Group();
    hips.position.set(0, 0.925, 0);
    rig.add(hips);
    g.userData.hips = hips;
    g.userData._anim.baseHipsY = 0.925;

    addMesh(T, geos.pelvis, pantsMat, hips, 0, 0.02, 0, 0, 0, 0, true, true, 'pants_main');
    if (outfit !== 'coat' && outfit !== 'hoodie') {
      addMesh(T, geos.belt, beltMat, hips, 0, 0.092, 0, 0, 0, 0, true, true, 'belt');
      addMesh(T, geos.buckle, buckleMat, hips, 0, 0.092, 0.125, 0, 0, 0, false, false, 'acc');
    }

    if (outfit === 'coat') {
      const coatMat = stdMat(T, shirt, 0.84, 0.03, {
        map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.018, side: T.DoubleSide,
      });
      addMesh(T, geos.coatSkirt, coatMat, hips, 0, 0.015, 0, 0, 0, 0, true, true, 'jacket_coat');
    } else if (outfit === 'skirt') {
      const skirtMat = stdMat(T, pants, 0.82, 0.03, {
        map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.016, side: T.DoubleSide,
      });
      addMesh(T, geos.midiSkirt, skirtMat, hips, 0, 0.01, 0, 0, 0, 0, true, true, 'pants_main');
    }

    if (o.police) {
      addMesh(T, geos.pouch, beltMat, hips, -0.175, 0.07, 0.02, 0, 0, 0, false, false, 'acc');
      addMesh(T, geos.pouch, beltMat, hips, 0.175, 0.07, -0.02, 0, 0, 0, false, false, 'acc');
    }

    // Smooth tapered multi-jointed legs: hip -> anatomical thigh -> knee -> anatomical calf -> trouser cuff -> sleek shoe/boot
    const legMat = outfit === 'skirt' ? tightsMat : pantsMat;
    const legName = outfit === 'skirt' ? 'acc' : 'pants_leg';
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -hipX : hipX;
      const leg = new T.Group();
      leg.position.set(sx, -0.025, 0);
      hips.add(leg);
      g.userData.legs.push(leg);

      const thighM = addMesh(T, geos.thigh, legMat, leg, 0, 0, 0, 0, 0, 0, true, true, legName);
      thighM.scale.set(limbScale, 1, limbScale);

      const knee = new T.Group();
      knee.position.set(0, -0.39, 0);
      leg.add(knee);
      g.userData.knees.push(knee);

      const kneeM = addMesh(T, geos.kneeJoint, legMat, knee, 0, 0, 0, 0, 0, 0, true, true, legName);
      kneeM.scale.setScalar(limbScale);
      const calfM = addMesh(T, geos.calf, legMat, knee, 0, 0, 0, 0, 0, 0, true, true, legName);
      calfM.scale.set(limbScale, 1, limbScale);

      // Tailored trouser cuff or leather boot shaft seamlessly meeting shoe collar (zero bare ankle gap!)
      if (isBoot) {
        const bShaft = addMesh(T, geos.bootShaft, shoeMat, knee, 0, -0.362, 0, 0, 0, 0, true, true, 'shoe');
        bShaft.scale.set(limbScale, 1, limbScale);
      } else {
        const cuffL = addMesh(T, geos.trouserCuff, legMat, knee, 0, -0.405, 0, 0, 0, 0, false, true, legName);
        cuffL.scale.set(limbScale, 1, limbScale);
      }

      // Sleek sculpted shoe / loafer / sneaker / boot
      addMesh(T, geos.shoeCollar, shoeMat, knee, 0, -0.422, 0.002, Math.PI / 2, 0, 0, false, true, 'shoe');
      addMesh(T, geos.shoeHeel, shoeMat, knee, 0, -0.452, -0.006, 0, 0, 0, true, true, 'shoe');
      addMesh(T, geos.shoeUpper, shoeMat, knee, 0, -0.454, 0.044, 0, 0, 0, true, true, 'shoe');
      addMesh(T, geos.shoeToe, shoeMat, knee, 0, -0.465, 0.118, 0, 0, 0, true, true, 'shoe');
      addMesh(T, geos.shoeSole, soleMat, knee, 0, -0.484, 0.056, 0, 0, 0, false, true, 'sole');
    }

    // Contoured sculpted torso + layered clothing silhouettes
    const torso = new T.Group();
    torso.position.set(0, 0.315, 0);
    hips.add(torso);
    g.userData.torso = torso;
    g.userData._anim.baseTorsoY = 0.315;

    const chestGeo = o.isFemale ? geos.chestFemale : geos.chest;
    if (outfit === 'jacket' || outfit === 'coat') {
      // Layered open jacket/coat over contrasting inner crewneck/turtleneck shirt!
      const innerChest = addMesh(T, chestGeo, innerShirtMat, torso, 0, 0, 0, 0, 0, 0, true, true, 'inner_top');
      innerChest.scale.set(0.955, 0.99, 0.955);

      const outerMat = stdMat(T, shirt, isLeatherJacket ? 0.44 : 0.83, isLeatherJacket ? 0.12 : 0.03,
        isLeatherJacket
          ? { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.022, side: T.DoubleSide }
          : { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.017, side: T.DoubleSide });
      addMesh(T, o.isFemale ? geos.jacketOpenFemale : geos.jacketOpen, outerMat, torso, 0, 0, 0, 0, 0, 0, true, true, 'jacket_main');
      addMesh(T, geos.collar, collarMat, torso, 0, 0.214, -0.008, Math.PI / 2, 0, 0, true, true, 'jacket_collar');
      addMesh(T, geos.lapel, collarMat, torso, -0.062, 0.075, 0.132, -0.06, 0.15, 0.16, false, true, 'jacket_lapel');
      addMesh(T, geos.lapel, collarMat, torso, 0.062, 0.075, 0.132, -0.06, -0.15, -0.16, false, true, 'jacket_lapel');
      if (outfit === 'coat') {
        for (const by of [0.02, -0.07, -0.16]) {
          addMesh(T, geos.button, beltMat, torso, -0.056, by, 0.136, 0, 0, 0, false, false, 'acc');
          addMesh(T, geos.button, beltMat, torso, 0.056, by, 0.136, 0, 0, 0, false, false, 'acc');
        }
      } else {
        addMesh(T, geos.pocket, collarMat, torso, -0.102, 0.082, 0.126, 0, 0.24, 0, false, false, 'jacket_main');
      }
    } else if (outfit === 'hoodie') {
      addMesh(T, chestGeo, shirtMat, torso, 0, 0, 0, 0, 0, 0, true, true, 'shirt_main');
      addMesh(T, geos.collar, collarMat, torso, 0, 0.214, -0.005, Math.PI / 2, 0, 0, true, true, 'shirt_collar');
      // Draped fabric hood behind neck + kangaroo pocket + drawstrings
      addMesh(T, geos.hoodieHood, shirtMat, torso, 0, 0.205, -0.068, 0.62, 0, Math.PI, true, true, 'shirt_hood');
      addMesh(T, geos.hoodiePocket, collarMat, torso, 0, -0.118, 0.064, 0, 0, 0, false, true, 'shirt_main');
      const dsMat = stdMat(T, 0xe2e6ec, 0.85, 0.02);
      addMesh(T, geos.drawstring, dsMat, torso, -0.026, 0.125, 0.135, -0.10, 0, 0.06, false, false, 'acc');
      addMesh(T, geos.drawstring, dsMat, torso, 0.026, 0.125, 0.135, -0.10, 0, -0.06, false, false, 'acc');
    } else if (outfit === 'sweater') {
      addMesh(T, chestGeo, shirtMat, torso, 0, 0, 0, 0, 0, 0, true, true, 'shirt_main');
      addMesh(T, geos.turtleneck, shirtMat, torso, 0, 0.242, -0.004, 0, 0, 0, true, true, 'shirt_collar');
    } else {
      // 'tshirt', 'skirt' top, or role uniforms
      addMesh(T, chestGeo, shirtMat, torso, 0, 0, 0, 0, 0, 0, true, true, 'shirt_main');
      addMesh(T, geos.collar, collarMat, torso, 0, 0.214, -0.005, Math.PI / 2, 0, 0, true, true, 'shirt_collar');
      if (o.police || o.taxi || o.bus) {
        addMesh(T, geos.lapel, collarMat, torso, -0.048, 0.092, 0.132, -0.08, 0, 0.20, false, true, 'shirt_lapel');
        addMesh(T, geos.lapel, collarMat, torso, 0.048, 0.092, 0.132, -0.08, 0, -0.20, false, true, 'shirt_lapel');
      } else {
        addMesh(T, geos.pocket, collarMat, torso, 0.084, 0.085, 0.132, 0, -0.18, 0, false, false, 'shirt_main');
      }
    }

    // Cozy draped knit scarf for autumn/winter Ankara outfits
    if (o.scarf && !o.police && !o.taxi && !o.bus) {
      const scarfPal = [0x8b2635, 0x2f4858, 0xc7a27c, 0x3b5249, 0x4a3b5c, 0x9c6644, 0xd6cfc2];
      const scCol = typeof o.scarf === 'number' ? o.scarf : scarfPal[(o._hash >>> 13) % scarfPal.length];
      const scarfMat = stdMat(T, scCol, 0.90, 0.02, { map: knitTex, mapTag: 'knit', bumpMap: knitBump, bumpTag: 'knitb', bumpScale: 0.022 });
      addMesh(T, geos.scarfWrap, scarfMat, torso, 0, 0.228, 0.002, Math.PI / 2, 0, 0, true, true, 'acc');
      addMesh(T, geos.scarfTail, scarfMat, torso, -0.045, 0.085, 0.146, -0.08, 0.12, 0.08, false, true, 'acc');
    }

    // Role uniforms
    if (o.police) {
      const hiVisMat = stdMat(T, 0xd4f020, 0.52, 0.08, { emissive: 0x3b4804, emissiveIntensity: 0.25 });
      const badgeMat = getMat(T, 'police_badge_mat', () => new T.MeshStandardMaterial({
        map: getBadgeTex(T),
        roughness: 0.25,
        metalness: 0.85,
      }));
      addMesh(T, geos.stripe, hiVisMat, torso, -0.14, 0.18, 0.092, 0, 0.4, 0.12, false, false, 'acc');
      addMesh(T, geos.stripe, hiVisMat, torso, 0.14, 0.18, 0.092, 0, -0.4, -0.12, false, false, 'acc');
      addMesh(T, geos.epaulet, hiVisMat, torso, -0.19, 0.205, 0, 0, 0, 0.1, false, false, 'acc');
      addMesh(T, geos.epaulet, hiVisMat, torso, 0.19, 0.205, 0, 0, 0, -0.1, false, false, 'acc');
      addMesh(T, geos.badge, badgeMat, torso, 0.096, 0.095, 0.142, 0, -0.16, 0, false, false, 'acc');
      addMesh(T, geos.tie, innerShirtMat, torso, 0, 0.11, 0.136, 0, 0, 0, false, false, 'acc');
    } else if (o.taxi) {
      const vestMat = stdMat(T, 0x262930, 0.78, 0.05, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.016 });
      const tieMat = stdMat(T, 0xd99b00, 0.65, 0.06);
      addMesh(T, geos.vestPanel, vestMat, torso, 0, -0.01, 0.004, 0, 0, 0, true, true, 'acc');
      addMesh(T, geos.tie, tieMat, torso, 0, 0.08, 0.145, 0, 0, 0, false, false, 'acc');
      addMesh(T, geos.badge, buckleMat, torso, 0.096, 0.09, 0.145, 0, -0.14, 0, false, false, 'acc');
    } else if (o.bus) {
      const egoBlue = stdMat(T, 0x164194, 0.78, 0.05, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.016 });
      addMesh(T, geos.vestPanel, egoBlue, torso, 0, -0.01, 0.004, 0, 0, 0, true, true, 'acc');
      addMesh(T, geos.epaulet, buckleMat, torso, -0.18, 0.205, 0, 0, 0, 0.08, false, false, 'acc');
      addMesh(T, geos.epaulet, buckleMat, torso, 0.18, 0.205, 0, 0, 0, -0.08, false, false, 'acc');
      addMesh(T, geos.tie, stdMat(T, 0x0f2557, 0.7, 0.04), torso, 0, 0.09, 0.145, 0, 0, 0, false, false, 'acc');
      addMesh(T, geos.badge, stdMat(T, 0x93c5fd, 0.4, 0.2), torso, 0.096, 0.085, 0.145, 0, -0.14, 0, false, false, 'acc');
    } else if (o.courier) {
      const strapMat = stdMat(T, 0xf97316, 0.62, 0.08);
      addMesh(T, geos.bpStrap, strapMat, torso, 0, 0.02, 0.01, 0, 0, 0.55, false, false, 'acc');
    }

    // Bags: Backpack / Shoulder Tote / Crossbody Messenger
    const bagPal = [0x2b231e, 0x4f3524, 0x1f2937, 0x5c2c35, 0x2e4038, 0x7a5b42];
    const bagMat = stdMat(T, bagPal[(o._hash >>> 5) % bagPal.length], 0.56, 0.08, { bumpMap: leatherBump, bumpTag: 'lthb', bumpScale: 0.018 });
    if (o.backpack) {
      const bpColor = typeof o.backpack === 'number' ? o.backpack : (o.isFemale ? 0x831843 : 0x1f2937);
      const bpMat = stdMat(T, bpColor, 0.85, 0.04, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.018 });
      const bpAccMat = stdMat(T, 0x374151, 0.78, 0.08);
      const bp = new T.Group();
      bp.position.set(0, 0.02, -0.185);
      addMesh(T, geos.bpMain, bpMat, bp, 0, 0, 0, 0, 0, 0, true, true, 'bag');
      addMesh(T, geos.bpTop, bpMat, bp, 0, 0.165, 0, 0, 0, 0, true, true, 'bag');
      addMesh(T, geos.bpPocket, bpAccMat, bp, 0, -0.06, -0.072, 0, 0, 0, true, true, 'bag');
      addMesh(T, geos.bpStrap, bpAccMat, torso, -0.118, 0.05, -0.02, 0, 0, 0, false, false, 'bag');
      addMesh(T, geos.bpStrap, bpAccMat, torso, 0.118, 0.05, -0.02, 0, 0, 0, false, false, 'bag');
      torso.add(bp);
    } else if (o.bag === 'tote') {
      addMesh(T, geos.toteStrap, bagMat, torso, shoulderX - 0.02, 0.04, 0, 0, 0, -0.08, false, false, 'bag');
      addMesh(T, geos.toteBody, bagMat, hips, hipX + 0.125, -0.04, -0.01, 0, 0, -0.08, true, true, 'bag');
    } else if (o.bag === 'crossbody') {
      addMesh(T, geos.crossStrap, beltMat, torso, 0, -0.02, 0, 0, 0, 0.52, false, false, 'bag');
      addMesh(T, geos.crossBodyBag, bagMat, hips, hipX + 0.108, -0.04, -0.02, 0, 0, -0.06, true, true, 'bag');
    }

    // Smooth tapered multi-jointed arms: deltoid shoulder -> anatomical upper arm -> elbow -> forearm -> sculpted hand
    const sleeveMat = o.police
      ? stdMat(T, 0x1e3a8a, 0.80, 0.04, { map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.016 })
      : shirtMat;
    const isShortSleeve = (outfit === 'tshirt' || o.police);

    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -shoulderX : shoulderX;
      const arm = new T.Group();
      arm.position.set(sx, 0.165, 0);
      torso.add(arm);
      g.userData.arms.push(arm);

      const shCap = addMesh(T, geos.shoulderCap, sleeveMat, arm, 0, 0.008, 0, 0, 0, 0, true, true, 'shirt_sleeve');
      shCap.scale.multiplyScalar(limbScale);

      if (isShortSleeve) {
        const ssM = addMesh(T, geos.shortSleeve, sleeveMat, arm, 0, 0, 0, 0, 0, 0, true, true, 'shirt_sleeve');
        ssM.scale.set(limbScale, 1, limbScale);
        const lowUp = addMesh(T, geos.lowerUpperArm, skinMat, arm, 0, 0, 0, 0, 0, 0, true, true, 'skin');
        lowUp.scale.set(limbScale, 1, limbScale);
      } else {
        const upArm = addMesh(T, geos.upperArm, sleeveMat, arm, 0, 0, 0, 0, 0, 0, true, true, 'shirt_sleeve');
        upArm.scale.set(limbScale, 1, limbScale);
      }

      const elbow = new T.Group();
      elbow.position.set(0, -0.265, 0);
      arm.add(elbow);
      g.userData.elbows.push(elbow);

      const elbMat = isShortSleeve ? skinMat : sleeveMat;
      const elbName = isShortSleeve ? 'skin' : 'shirt_sleeve';
      const elbM = addMesh(T, geos.elbowJoint, elbMat, elbow, 0, 0, 0, 0, 0, 0, true, true, elbName);
      elbM.scale.setScalar(limbScale);
      const foreM = addMesh(T, geos.foreArm, elbMat, elbow, 0, 0, 0, 0, 0, 0, true, true, elbName);
      foreM.scale.set(limbScale, 1, limbScale);
      if (!isShortSleeve) {
        const cuffM = addMesh(T, geos.cuff, collarMat, elbow, 0, -0.232, 0, 0, 0, 0, false, false, 'shirt_sleeve');
        cuffM.scale.set(limbScale, 1, limbScale);
      }

      // Sculpted rounded hand + finger cluster + thumb
      const hand = new T.Group();
      hand.position.set(0, -0.268, 0.008);
      elbow.add(hand);
      addMesh(T, geos.handPalm, skinMat, hand, 0, 0, 0, 0, 0, 0, true, true, 'skin');
      addMesh(T, geos.handFingers, skinMat, hand, 0, -0.044, 0.008, -0.22, 0, 0, true, false, 'skin');
      addMesh(T, geos.thumb, skinMat, hand, i === 0 ? 0.032 : -0.032, 0.004, 0.018, 0.35, 0, i === 0 ? -0.58 : 0.58, false, false, 'skin');

      // Right hand (index 0, -X side): sleek smartphone (hidden until state.phone is active)
      if (i === 0) {
        const phoneGrp = new T.Group();
        phoneGrp.name = 'phone';
        const phoneFrameMat = stdMat(T, 0x161a20, 0.26, 0.72);
        const pTex = getPhoneTex(T);
        const phoneScrMat = stdMat(T, 0xffffff, 0.14, 0.05, {
          map: pTex, mapTag: 'phone_scr', emissive: 0x38bdf8, emissiveMap: pTex, emissiveIntensity: 0.78,
        });
        addMesh(T, geos.phoneBody, phoneFrameMat, phoneGrp, 0, 0, 0, 0, 0, 0, false, false, 'phone');
        addMesh(T, geos.phoneScreen, phoneScrMat, phoneGrp, 0, 0.0056, 0, 0, 0, 0, false, false, 'phone');
        // Positioned in palm facing up toward face when forearm raises
        phoneGrp.position.set(0.014, -0.025, 0.052);
        phoneGrp.rotation.set(0.28, -0.18, 0.12);
        phoneGrp.visible = false;
        hand.add(phoneGrp);
        g.userData.phone = phoneGrp;
      }

      // Left hand (index 1, +X side): umbrella or commuter briefcase
      if (i === 1) {
        if (o.umbrella) {
          const umbColPalette = [0x1d4ed8, 0xb91c1c, 0x047857, 0x334155, 0x7c3aed, 0xd97706];
          const umbCol = typeof o.umbrella === 'number' ? o.umbrella : umbColPalette[(o._hash >>> 7) % umbColPalette.length];
          g.userData.umbrella = buildUmbrella(T, geos, umbCol, hand);
        }
        if (o.bag === 'briefcase') {
          const bc = new T.Group();
          bc.position.set(0.032, -0.155, 0.01);
          addMesh(T, geos.briefHandle, beltMat, bc, 0, 0.12, 0, 0, 0, 0, false, false, 'bag');
          addMesh(T, geos.briefBody, bagMat, bc, 0, 0, 0, 0, 0, 0, true, true, 'bag');
          hand.add(bc);
        }
      }
    }

    // Neck & realistic textured sculpted head (zero floating toy-ball facial features!)
    const head = new T.Group();
    head.position.set(0, 0.388, 0);
    torso.add(head);
    g.userData.head = head;
    g.userData._anim.baseHeadY = 0.388;

    const hs = o.hairStyle;
    addMesh(T, geos.neck, skinMat, head, 0, -0.12, 0, 0, 0, 0, true, true, 'skin');
    addMesh(T, geos.head, faceMat, head, 0, 0, 0, 0, 0, 0, true, true, 'head_face');
    // Subtle sculpted 3D nose bridge + ears (hide ears under hijab so nothing pokes through)
    addMesh(T, geos.noseBridge, skinMat, head, 0, -0.006, 0.111, -0.18, 0, 0, false, false, 'skin');
    if (hs !== 'hijab') {
      addMesh(T, geos.ear, skinMat, head, -0.104, -0.008, -0.008, 0, -0.18, 0, false, false, 'skin');
      addMesh(T, geos.ear, skinMat, head, 0.104, -0.008, -0.008, 0, 0.18, 0, false, false, 'skin');
    }

    // Optional Glasses / Sunglasses (thin metallic frame + clear or tinted dark lenses)
    if (o.glasses) {
      const isSun = o.glasses === 'sun';
      const frameMat = stdMat(T, isSun ? 0x16181c : 0x4b525c, 0.28, 0.78);
      const lensMat = stdMat(T, isSun ? 0x0b0f16 : 0xdbeafe, 0.08, isSun ? 0.55 : 0.15, {
        transparent: true,
        opacity: isSun ? 0.84 : 0.24,
        side: T.DoubleSide,
      });
      for (const sx of [-0.036, 0.036]) {
        addMesh(T, geos.glassRim, frameMat, head, sx, 0.015, 0.119, 0, 0, 0, false, false, 'acc');
        addMesh(T, geos.glassLens, lensMat, head, sx, 0.015, 0.119, 0, 0, 0, false, false, 'acc');
        addMesh(T, geos.glassTemple, frameMat, head, sx > 0 ? 0.068 : -0.068, 0.016, 0.068, 0, sx > 0 ? 0.24 : -0.24, 0, false, false, 'acc');
      }
      addMesh(T, geos.glassBridge, frameMat, head, 0, 0.018, 0.122, 0, 0, 0, false, false, 'acc');
    }

    // Hairstyles & authentic Ankara headwear
    if (hs === 'police') {
      const capNavy = stdMat(T, 0x0f1f44, 0.62, 0.08);
      const visorMat = stdMat(T, 0x0a0c10, 0.25, 0.2);
      const bandMat = stdMat(T, 0x2563eb, 0.55, 0.1);
      addMesh(T, geos.hairBackShort, hairMat, head, 0, 0.01, -0.075, 0, 0, 0, false, false, 'hair');
      addMesh(T, geos.policeCrown, capNavy, head, 0, 0.105, 0.005, -0.08, 0, 0, true, true, 'acc');
      addMesh(T, geos.policeBand, bandMat, head, 0, 0.068, 0.005, -0.06, 0, 0, false, false, 'acc');
      addMesh(T, geos.capBrim, visorMat, head, 0, 0.056, 0.105, 0.18, 0, 0, true, false, 'acc');
      addMesh(T, geos.badge, buckleMat, head, 0, 0.105, 0.132, -0.18, 0, 0, false, false, 'acc');
    } else if (hs === 'hijab') {
      const hijabPal = [0xd6cfc2, 0x6b7f76, 0x8f6b70, 0x2c3e55, 0x6a2e3b, 0x8d7b68, 0x52657a, 0x3b3533];
      const hijCol = hijabPal[(o._hash >>> 7) % hijabPal.length];
      const hijabMat = stdMat(T, hijCol, 0.78, 0.03, {
        map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.014, side: T.DoubleSide,
      });
      addMesh(T, geos.hijabCrown, hijabMat, head, 0, 0.014, -0.014, -0.22, 0, 0, true, true, 'acc');
      addMesh(T, geos.hijabDrape, hijabMat, head, 0, 0.008, -0.008, 0, 0, 0, true, true, 'acc');
      addMesh(T, geos.hijabNeck, hijabMat, head, 0, -0.125, -0.004, 0, 0, 0, true, true, 'acc');
    } else if (hs === 'beanie') {
      const beanPal = [0x262a33, 0x7a2e2e, 0x2d4a3e, 0x4b5563, 0x8a6d4b, 0x1e3a5f];
      const beanMat = stdMat(T, beanPal[(o._hash >>> 7) % beanPal.length], 0.90, 0.02, {
        map: knitTex, mapTag: 'knit', bumpMap: knitBump, bumpTag: 'knitb', bumpScale: 0.024,
      });
      addMesh(T, geos.hairBackShort, hairMat, head, 0, -0.01, -0.075, 0, 0, 0, false, false, 'hair');
      addMesh(T, geos.beanieCrown, beanMat, head, 0, 0.025, -0.012, -0.14, 0, 0, true, true, 'acc');
      addMesh(T, geos.beanieCuff, beanMat, head, 0, 0.044, -0.008, Math.PI / 2 - 0.14, 0, 0, true, true, 'acc');
    } else if (hs === 'cap') {
      const capPal = [0x1f2937, 0x1e3a5f, 0x4b5563, 0x3b4d3b, 0x7c2d12, shirt];
      const capMat = stdMat(T, capPal[(o._hash >>> 7) % capPal.length], 0.74, 0.04, {
        map: fabricTex, mapTag: 'fab', bumpMap: fabricBump, bumpTag: 'fabb', bumpScale: 0.014,
      });
      addMesh(T, geos.hairBackShort, hairMat, head, 0, 0.005, -0.078, 0, 0, 0, false, false, 'hair');
      addMesh(T, geos.capCrown, capMat, head, 0, 0.025, 0, -0.04, 0, 0, true, true, 'acc');
      addMesh(T, geos.capBrim, capMat, head, 0, 0.046, 0.118, 0.12, 0, 0, true, false, 'acc');
    } else if (hs === 'wavy_bob') {
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.016, -0.006, 0, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairBob, hairMat, head, 0, 0.0, -0.006, 0.04, 0, 0, true, true, 'hair');
    } else if (hs === 'long') {
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.016, -0.006, 0, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairLong, hairMat, head, 0, 0.0, -0.010, 0.06, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairSide, hairMat, head, -0.094, -0.062, 0.016, 0, 0, -0.08, true, true, 'hair');
      addMesh(T, geos.hairSide, hairMat, head, 0.094, -0.062, 0.016, 0, 0, 0.08, true, true, 'hair');
    } else if (hs === 'ponytail') {
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.018, -0.005, 0, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairBackShort, hairMat, head, 0, -0.01, -0.078, 0, 0, 0, false, false, 'hair');
      addMesh(T, geos.hairTie, stdMat(T, shirt, 0.65, 0.05), head, 0, 0.025, -0.125, Math.PI * 0.45, 0, 0, false, false, 'acc');
      addMesh(T, geos.hairPonytail, hairMat, head, 0, -0.065, -0.17, 0.42, 0, 0, true, true, 'hair');
    } else if (hs === 'bun') {
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.018, -0.005, 0, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairBun, hairMat, head, 0, 0.05, -0.125, 0, 0, 0, true, true, 'hair');
    } else if (hs === 'buzz') {
      addMesh(T, geos.hairBuzz, hairMat, head, 0, 0.014, -0.005, -0.04, 0, 0, true, true, 'hair');
    } else if (hs === 'parted') {
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.02, -0.005, -0.08, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairBackShort, hairMat, head, 0, -0.005, -0.078, 0, 0, 0, false, false, 'hair');
      addMesh(T, geos.hairPart, hairMat, head, 0.022, 0.092, 0.078, 0.25, -0.25, -0.22, false, false, 'hair');
    } else {
      // 'short'
      addMesh(T, geos.hairCap, hairMat, head, 0, 0.018, -0.006, 0, 0, 0, true, true, 'hair');
      addMesh(T, geos.hairBackShort, hairMat, head, 0, 0.0, -0.075, 0, 0, 0, false, false, 'hair');
    }

    // Sleek over-ear wireless headphones on young commuters/students
    if (o.headphones && hs !== 'hijab' && hs !== 'police') {
      const hpMat = stdMat(T, (o._hash & 2) ? 0x1c2026 : 0xdce1e8, 0.32, 0.45);
      const padMat = stdMat(T, 0x14161a, 0.65, 0.08);
      addMesh(T, geos.hpBand, hpMat, head, 0, 0.026, -0.004, -0.06, 0, 0, false, false, 'acc');
      addMesh(T, geos.hpCup, hpMat, head, -0.114, -0.004, -0.006, 0, 0, 0, false, false, 'acc');
      addMesh(T, geos.hpCup, hpMat, head, 0.114, -0.004, -0.006, 0, 0, 0, false, false, 'acc');
      const padL = addMesh(T, geos.hpCup, padMat, head, -0.105, -0.004, -0.006, 0, 0, 0, false, false, 'acc');
      padL.scale.set(0.55, 0.92, 0.92);
      const padR = addMesh(T, geos.hpCup, padMat, head, 0.105, -0.004, -0.006, 0, 0, 0, false, false, 'acc');
      padR.scale.set(0.55, 0.92, 0.92);
    }
  }

  function setUmbrella(model, visible) {
    if (model && model.userData && model.userData.umbrella) {
      model.userData.umbrella.visible = !!visible;
    }
  }

  function resetPersonPose(model) {
    if (!model || !model.userData) return;
    const ud = model.userData;
    const an = ud._anim;
    if (an) {
      an.phone = 0; an.look = 0; an.flee = 0; an.umb = 0;
    }
    if (ud.phone) ud.phone.visible = false;
    if (ud.rig) {
      ud.rig.position.set(0, 0, 0);
      ud.rig.rotation.set(0, 0, 0);
    }
    if (ud.hips && an) {
      ud.hips.position.y = an.baseHipsY;
      ud.hips.rotation.set(0, 0, 0);
    }
    if (ud.torso && an) {
      ud.torso.position.y = an.baseTorsoY;
      ud.torso.rotation.set(0, 0, 0);
    }
    if (ud.head && an) {
      ud.head.position.y = an.baseHeadY;
      ud.head.rotation.set(0, 0, 0);
    }
    if (ud.legs) for (let i = 0; i < ud.legs.length; i++) ud.legs[i].rotation.set(0, 0, 0);
    if (ud.knees) for (let i = 0; i < ud.knees.length; i++) ud.knees[i].rotation.set(0, 0, 0);
    if (ud.arms) for (let i = 0; i < ud.arms.length; i++) ud.arms[i].rotation.set(0, 0, 0);
    if (ud.elbows) for (let i = 0; i < ud.elbows.length; i++) ud.elbows[i].rotation.set(0, 0, 0);
  }

  /* ================= REALISTIC PROCEDURAL ANIMATION ================= */
  function animateRealisticPerson(model, state, dt) {
    if (!model || !model.userData) return;
    const ud = model.userData;
    const L = ud.legs;
    const K = ud.knees;
    const A = ud.arms;
    const E = ud.elbows;
    const torso = ud.torso;
    const head = ud.head;
    const hips = ud.hips;
    const rig = ud.rig;

    if (!L || L.length < 2 || !A || A.length < 2) return;

    // 100% backward compatible with both (model, stateObj, dt) AND positional (model, time, speed, dt, fleeing)
    let st;
    let rawDt = dt;
    if (typeof state === 'number') {
      const pedSpd = typeof dt === 'number' ? dt : 0;
      rawDt = (arguments.length >= 4 && typeof arguments[3] === 'number') ? arguments[3] : 0.016;
      const pedFlee = !!(arguments.length >= 5 && arguments[4]);
      const umbOpen = !!(ud.umbrella && ud.umbrella.visible);
      st = {
        time: state,
        speed: pedSpd,
        maxSpeed: pedFlee ? 7.2 : 6.5,
        onGround: true,
        fleeing: pedFlee,
        lookAround: !pedFlee && pedSpd < 0.08,
        phone: !!(ud._hasPhone) && !pedFlee && !umbOpen && pedSpd > 0.25 && pedSpd < 2.2,
      };
    } else {
      st = state || {};
    }

    const stepDt = rawDt > 0 && rawDt < 0.25 ? rawDt : 0.016;
    const an = ud._anim || (ud._anim = {
      sw: 0, speed: 0, time: 0, stride: 0, fall: 0, crouch: 0, enter: 0, air: 0,
      phone: 0, look: 0, flee: 0, umb: 0, lookSeed: 0,
      turnRate: 0, prevHeading: undefined,
      baseHipsY: hips ? hips.position.y : 0.925,
      baseTorsoY: torso ? torso.position.y : 0.315,
      baseHeadY: head ? head.position.y : 0.388,
    });

    // Track turning angular rate for GTA-style banking lean & brisk head-look stabilization
    const curHeading = (model.rotation && typeof model.rotation.y === 'number') ? model.rotation.y : 0;
    let rawTurnRate = 0;
    if (st.turnRate !== undefined) {
      rawTurnRate = clamp(st.turnRate, -5, 5);
    } else if (an.prevHeading !== undefined) {
      const dh = angDiff(an.prevHeading, curHeading);
      // Ignore instant teleports / respawns (>1.6 rad in one frame)
      if (Math.abs(dh) < 1.6) {
        rawTurnRate = clamp(dh / stepDt, -5, 5);
      }
    }
    an.prevHeading = curHeading;
    an.turnRate = damp(an.turnRate || 0, rawTurnRate, 9, stepDt);

    an.time = st.time !== undefined ? st.time : an.time + stepDt;
    const t = an.time;
    const isRobot = !!ud.robot;
    const maxSpd = st.maxSpeed || (isRobot ? 15 : 8.5);
    const rawSpd = st.speed !== undefined ? Math.max(0, st.speed) : 0;
    an.speed = damp(an.speed, rawSpd, 10, stepDt);
    const spdN = clamp(an.speed / maxSpd, 0, 1.3);
    const moveFactor = clamp(an.speed / 1.05, 0, 1);

    // Smooth behavioral state blends (phone, lookAround, fleeing, umbrella)
    const wantFlee = st.fleeing ? 1 : 0;
    an.flee = damp(an.flee || 0, wantFlee, 9, stepDt);

    const rollP = typeof st.roll === 'number' ? clamp(st.roll, 0, 1) : 0;

    const wantPhone = (st.phone && !st.atk && !wantFlee && !isRobot && rollP <= 0) ? 1 : 0;
    an.phone = damp(an.phone || 0, wantPhone, 8, stepDt);
    if (ud.phone) ud.phone.visible = an.phone > 0.12 && !st.dead && !st.falling && rollP <= 0;

    const wantLook = (st.lookAround && !st.atk && !wantFlee && rollP <= 0 && moveFactor < 0.25) ? 1 : 0;
    an.look = damp(an.look || 0, wantLook, 6, stepDt);

    const holdingUmb = st.holdingUmbrella !== undefined
      ? !!st.holdingUmbrella
      : !!(ud.umbrella && ud.umbrella.visible);
    an.umb = damp(an.umb || 0, (holdingUmb && !st.atk && rollP <= 0) ? 1 : 0, 10, stepDt);

    if (st.stride !== undefined) an.stride = st.stride;
    else an.stride += an.speed * stepDt * (isRobot ? 1.8 : (2.35 + 0.35 * an.flee));

    const onGround = st.onGround !== undefined ? !!st.onGround : true;
    const jv = st.jv || 0;
    an.air = damp(an.air, onGround ? 0 : 1, 12, stepDt);

    const crouchT = st.isCrouch ? 1 : 0;
    an.crouch = damp(an.crouch, crouchT, 12, stepDt);

    const enterT = typeof st.enteringVeh === 'number' ? clamp(st.enteringVeh, 0, 1) : (st.enteringVeh ? 1 : 0);
    an.enter = damp(an.enter, enterT, 14, stepDt);

    let fallT = 0;
    const hasFallControl = st.falling !== undefined || st.dead !== undefined || st.getup !== undefined;
    if (st.dead) fallT = 1;
    else if (typeof st.falling === 'number') fallT = clamp(st.falling, 0, 1);
    else if (st.falling) fallT = 1;
    if (typeof st.getup === 'number' && st.getup > 0) {
      fallT = clamp(1 - st.getup, 0, 1);
    }
    an.fall = damp(an.fall, fallT, 9, stepDt);

    // Fall / knockdown & get-up (applied to internal rig so external rotation.y stays clean)
    if (rig && hasFallControl) {
      const f = an.fall;
      rig.rotation.x = -Math.PI * 0.49 * f;
      rig.position.y = 0.17 * f;
      if (f > 0.72) {
        if (ud.phone) ud.phone.visible = false;
        L[0].rotation.set(0.08, 0, 0.12);
        L[1].rotation.set(-0.04, 0, -0.15);
        if (K && K.length >= 2) { K[0].rotation.x = 0.25; K[1].rotation.x = 0.12; }
        A[0].rotation.set(-0.35, 0, -0.55);
        A[1].rotation.set(-0.2, 0, 0.65);
        if (E && E.length >= 2) { E[0].rotation.x = -0.35; E[1].rotation.x = -0.45; }
        if (torso) torso.rotation.set(0, 0, 0);
        if (head) head.rotation.set(0, 0.25, 0);
        return;
      }
    }

    // Gait math: sin phase drives left/right legs; positive knee.x bends calf BACK
    const phase = an.stride;
    const s0 = Math.sin(phase);
    const s1 = -s0;
    const c0 = Math.cos(phase);
    const c1 = -c0;

    // Stride amplitude scales naturally from walk -> brisk -> run -> urgent flee/sprint
    const fleeBoost = 1 + 0.18 * an.flee;
    const strideAmp = (0.38 + 0.56 * clamp(spdN, 0, 1)) * fleeBoost * moveFactor * (1 - an.air * 0.85);
    const hipL0 = -s0 * strideAmp;
    const hipL1 = -s1 * strideAmp;

    // Trailing & lifting knee bends backward cleanly (+X rotation)
    const swingLift0 = Math.max(0, c0);
    const swingLift1 = Math.max(0, c1);
    const kneeAmp = (0.36 + 0.80 * clamp(spdN, 0, 1)) * (1 + 0.16 * an.flee) * moveFactor;
    let knee0 = (Math.max(0, s0 * 0.65) + swingLift0 * 0.72) * kneeAmp;
    let knee1 = (Math.max(0, s1 * 0.65) + swingLift1 * 0.72) * kneeAmp;

    // Subtle idle weight & breathing
    const breath = Math.sin(t * 2.15);
    const idleSway = Math.sin(t * 1.1 + (an.lookSeed || 0)) * (1 - moveFactor);

    // Arms swing opposite legs; elbows flex naturally forward (-X rotation)
    const armAmp = (0.30 + 0.60 * clamp(spdN, 0, 1)) * (1 + 0.30 * an.flee) * moveFactor;
    let arm0x = -s1 * armAmp + Math.sin(t * 1.6) * 0.025 * (1 - moveFactor);
    let arm1x = -s0 * armAmp - Math.sin(t * 1.6) * 0.025 * (1 - moveFactor);
    let arm0z = -0.075 - 0.045 * spdN - 0.06 * an.flee;
    let arm1z = 0.075 + 0.045 * spdN + 0.06 * an.flee;

    const baseElbow = -0.14 - (0.82 * clamp(spdN, 0, 1) + 0.35 * an.flee) * moveFactor;
    let elb0 = baseElbow - Math.max(0, -arm0x) * 0.55;
    let elb1 = baseElbow - Math.max(0, -arm1x) * 0.55;

    // Vertical hip weight-transfer bounce (double stride freq) + pelvic/shoulder counter-twist + sprint/flee lean
    const sprintN = Math.pow(clamp(spdN, 0, 1.25), 1.32);
    const bankLean = clamp(-an.turnRate * clamp(spdN, 0.25, 1.15) * 0.11, -0.22, 0.22) * moveFactor * (1 - an.air * 0.6);
    const weightTransferY = (Math.abs(s0) * 0.042 + Math.max(0, -c0 * c0) * 0.008) * clamp(spdN + 0.25, 0.3, 1.15) * moveFactor;
    let hipsY = an.baseHipsY + weightTransferY - an.crouch * 0.24;
    let hipLateralRoll = s0 * 0.032 * moveFactor * (1 - an.air);
    let torsoLeanX = (0.045 + 0.26 * sprintN + 0.18 * an.flee) * moveFactor + an.crouch * 0.34;
    let torsoTwistY = -s0 * (0.14 + 0.06 * clamp(spdN, 0, 1) + 0.07 * an.flee) * clamp(spdN + 0.2, 0.35, 1.2) * moveFactor;
    let torsoRollZ = idleSway * 0.015 + bankLean - hipLateralRoll * 0.55;

    // Brisk head-look stabilization + idle gaze
    let headPitch = -torsoLeanX * 0.66 + breath * 0.012;
    let headYaw = -torsoTwistY * 0.78 + clamp(an.turnRate * 0.16, -0.28, 0.28) * moveFactor + Math.sin(t * 0.7 + (an.lookSeed || 0)) * 0.08 * (1 - moveFactor);
    let headRollZ = -torsoRollZ * 0.62;

    // Curb / idle traffic look-around (smooth natural left-right scan)
    if (an.look > 0.01) {
      const scanWave = Math.sin(t * 1.15 + (an.lookSeed || 0));
      const easedScan = Math.sign(scanWave) * Math.pow(Math.abs(scanWave), 0.72);
      headYaw = lerp(headYaw, easedScan * 0.56, an.look);
      headPitch = lerp(headPitch, -0.04 + Math.cos(t * 2.3) * 0.03, an.look);
    }

    // Fleeing nervous glance back over shoulder
    if (an.flee > 0.05) {
      const glance = Math.max(0, Math.sin(t * 2.4 + (an.lookSeed || 0)) - 0.55) / 0.45;
      headYaw += glance * 0.78 * an.flee;
      headPitch -= 0.05 * an.flee;
    }

    // Smartphone browsing while walking or standing (raises right hand + slight downward head glance)
    if (an.phone > 0.01) {
      const pBob = Math.sin(phase * 2) * 0.025 * moveFactor;
      arm0x = lerp(arm0x, -0.50 + pBob, an.phone);
      arm0z = lerp(arm0z, 0.19, an.phone);
      elb0 = lerp(elb0, -1.34 + pBob * 0.5, an.phone);
      headPitch = lerp(headPitch, 0.28, an.phone);
      headYaw = lerp(headYaw, -0.10, an.phone);
    }

    // Crouch stance
    let finalLeg0 = hipL0;
    let finalLeg1 = hipL1;
    if (an.crouch > 0.01) {
      finalLeg0 = lerp(finalLeg0, -0.58, an.crouch);
      finalLeg1 = lerp(finalLeg1, -0.58, an.crouch);
      knee0 = lerp(knee0, 1.05, an.crouch);
      knee1 = lerp(knee1, 1.05, an.crouch);
      elb0 = lerp(elb0, -0.75, an.crouch);
      elb1 = lerp(elb1, -0.75, an.crouch);
    }

    // Airborne / jump knee tuck & raised arms
    if (an.air > 0.01) {
      const rising = clamp(jv / 8.5, -1, 1);
      const tuckL0 = rising > 0 ? -0.68 : -0.35;
      const tuckL1 = rising > 0 ? -0.22 : -0.52;
      finalLeg0 = lerp(finalLeg0, tuckL0, an.air);
      finalLeg1 = lerp(finalLeg1, tuckL1, an.air);
      knee0 = lerp(knee0, rising > 0 ? 1.15 : 0.62, an.air);
      knee1 = lerp(knee1, rising > 0 ? 0.55 : 0.88, an.air);
      arm0x = lerp(arm0x, rising > 0 ? -1.05 : -0.65, an.air);
      arm1x = lerp(arm1x, rising > 0 ? -0.92 : -0.75, an.air);
      arm0z = lerp(arm0z, -0.45, an.air);
      arm1z = lerp(arm1z, 0.45, an.air);
      elb0 = lerp(elb0, -0.55, an.air);
      elb1 = lerp(elb1, -0.6, an.air);
      torsoLeanX = lerp(torsoLeanX, rising > 0 ? 0.16 : -0.06, an.air);
    }

    // Door-reaching gesture when entering/exiting vehicle
    if (an.enter > 0.01) {
      arm0x = lerp(arm0x, -1.12, an.enter);
      arm0z = lerp(arm0z, 0.12, an.enter);
      elb0 = lerp(elb0, -0.35, an.enter);
      torsoTwistY = lerp(torsoTwistY, 0.25, an.enter);
    }

    // Smooth blend when holding rain umbrella upright in left hand (index 1)
    if (an.umb > 0.01) {
      const umbSway = Math.sin(phase) * 0.03 * moveFactor;
      arm1x = lerp(arm1x, -0.36 + umbSway, an.umb);
      arm1z = lerp(arm1z, 0.20, an.umb);
      elb1 = lerp(elb1, -1.22 - umbSway * 0.5, an.umb);
    }

    // Combat attacks (punch / kick) — supports 3-hit melee combo (atk.comboStep 1/2/3) & both atk.kind / atk.type
    const atk = st.atk;
    if (atk && rollP <= 0) {
      const kind = atk.kind || atk.type || 'punch';
      const comboStep = atk.comboStep || 0;
      const dur = atk.dur || (comboStep === 3 ? 0.56 : (kind === 'kick' ? 0.5 : 0.36));
      const u = clamp((atk.t || 0) / dur, 0, 1);
      // Fast snap-out, smooth follow-through retraction
      const k = u < 0.32 ? Math.sin((u / 0.32) * (Math.PI / 2)) : Math.cos(((u - 0.32) / 0.68) * (Math.PI / 2));
      const hand = atk.hand ? 1 : 0;
      const sgn = hand === 1 ? 1 : -1;

      if (comboStep === 1) {
        // Combo Hit 1: Crisp fast left/right straight jab
        const k1 = u < 0.24 ? Math.sin((u / 0.24) * (Math.PI / 2)) : Math.cos(((u - 0.24) / 0.76) * (Math.PI / 2));
        torsoTwistY += -sgn * 0.52 * k1;
        torsoLeanX += 0.18 * k1;
        headYaw += sgn * 0.38 * k1;
        if (hand === 0) {
          arm0x = lerp(arm0x, -1.64, k1);
          arm0z = lerp(arm0z, 0.14, k1);
          elb0 = lerp(elb0, -0.04, k1);
          arm1x = lerp(arm1x, -0.76, k1);
          arm1z = lerp(arm1z, -0.14, k1);
          elb1 = lerp(elb1, -1.72, k1);
        } else {
          arm1x = lerp(arm1x, -1.64, k1);
          arm1z = lerp(arm1z, -0.14, k1);
          elb1 = lerp(elb1, -0.04, k1);
          arm0x = lerp(arm0x, -0.76, k1);
          arm0z = lerp(arm0z, 0.14, k1);
          elb0 = lerp(elb0, -1.72, k1);
        }
        hipsY -= 0.03 * k1;
      } else if (comboStep === 2) {
        // Combo Hit 2: Wide powerful cross hook with deep torso.rotation.y windup & follow-through
        let windup = 0;
        let strike = 0;
        if (u < 0.22) {
          windup = Math.sin((u / 0.22) * (Math.PI / 2));
        } else if (u < 0.54) {
          const p = (u - 0.22) / 0.32;
          windup = Math.cos(p * (Math.PI / 2));
          strike = Math.sin(p * (Math.PI / 2));
        } else {
          const p = (u - 0.54) / 0.46;
          strike = Math.cos(p * (Math.PI / 2));
        }
        torsoTwistY += sgn * 0.58 * windup - sgn * 1.08 * strike;
        torsoLeanX += 0.30 * strike - 0.08 * windup;
        torsoRollZ += -sgn * 0.16 * strike;
        headYaw += -sgn * 0.34 * windup + sgn * 0.62 * strike;
        if (hand === 0) {
          arm0x = lerp(arm0x, -1.05 * windup - 1.52 * strike, clamp(windup + strike, 0, 1));
          arm0z = lerp(arm0z, -0.78 * windup + 0.58 * strike, clamp(windup + strike, 0, 1));
          elb0 = lerp(elb0, -0.85 * windup - 1.24 * strike, clamp(windup + strike, 0, 1));
          arm1x = lerp(arm1x, -0.68, strike);
          elb1 = lerp(elb1, -1.65, strike);
        } else {
          arm1x = lerp(arm1x, -1.05 * windup - 1.52 * strike, clamp(windup + strike, 0, 1));
          arm1z = lerp(arm1z, 0.78 * windup - 0.58 * strike, clamp(windup + strike, 0, 1));
          elb1 = lerp(elb1, -0.85 * windup - 1.24 * strike, clamp(windup + strike, 0, 1));
          arm0x = lerp(arm0x, -0.68, strike);
          elb0 = lerp(elb0, -1.65, strike);
        }
        hipsY -= 0.065 * strike;
      } else if (comboStep === 3) {
        // Combo Hit 3: Dramatic spinning roundhouse kick / heavy uppercut finisher with impact hold
        let windup = 0;
        let strike = 0;
        if (u < 0.18) {
          windup = Math.sin((u / 0.18) * (Math.PI / 2));
        } else if (u < 0.42) {
          const p = (u - 0.18) / 0.24;
          windup = Math.cos(p * (Math.PI / 2));
          strike = Math.sin(p * (Math.PI / 2));
        } else if (u < 0.64) {
          // Dramatic impact hold!
          strike = 1.0;
        } else {
          const p = (u - 0.64) / 0.36;
          strike = Math.cos(p * (Math.PI / 2));
        }
        const env = clamp(windup + strike, 0, 1);

        if (kind === 'punch') {
          // Heavy rising uppercut finisher: deep crouch dip -> explosive skyward twist & fist arc
          hipsY += -0.14 * windup + 0.08 * strike;
          torsoTwistY += sgn * 0.65 * windup - sgn * 1.22 * strike;
          torsoLeanX += 0.32 * windup - 0.22 * strike;
          torsoRollZ += -sgn * 0.20 * strike;
          headPitch += -0.18 * strike;
          headYaw += sgn * 0.58 * strike;
          if (hand === 0) {
            arm0x = lerp(arm0x, -0.25 * windup - 2.28 * strike, env);
            arm0z = lerp(arm0z, -0.28 * windup + 0.36 * strike, env);
            elb0 = lerp(elb0, -1.35 * windup - 0.78 * strike, env);
            arm1x = lerp(arm1x, 0.38, strike);
            elb1 = lerp(elb1, -1.25, strike);
          } else {
            arm1x = lerp(arm1x, -0.25 * windup - 2.28 * strike, env);
            arm1z = lerp(arm1z, 0.28 * windup - 0.36 * strike, env);
            elb1 = lerp(elb1, -1.35 * windup - 0.78 * strike, env);
            arm0x = lerp(arm0x, 0.38, strike);
            elb0 = lerp(elb0, -1.25, strike);
          }
          finalLeg0 = lerp(finalLeg0, -0.35, windup);
          finalLeg1 = lerp(finalLeg1, -0.35, windup);
          knee0 = lerp(knee0, 0.65, windup);
          knee1 = lerp(knee1, 0.65, windup);
        } else {
          // Dramatic spinning roundhouse kick finisher with pronounced torso twist, raised leg arc & impact hold
          hipsY += -0.05 * windup + 0.07 * strike;
          torsoLeanX += 0.14 * windup - 0.44 * strike;
          torsoTwistY += -sgn * 0.72 * windup + sgn * 1.38 * strike;
          torsoRollZ += -sgn * 0.38 * strike;
          headYaw += -sgn * 0.42 * strike;
          if (hand === 1) {
            finalLeg1 = lerp(finalLeg1, -0.65 * windup - 1.92 * strike, env);
            knee1 = lerp(knee1, 1.25 * windup + 0.08 * strike, env);
            finalLeg0 = lerp(finalLeg0, 0.18, strike);
            knee0 = lerp(knee0, 0.28, strike);
          } else {
            finalLeg0 = lerp(finalLeg0, -0.65 * windup - 1.92 * strike, env);
            knee0 = lerp(knee0, 1.25 * windup + 0.08 * strike, env);
            finalLeg1 = lerp(finalLeg1, 0.18, strike);
            knee1 = lerp(knee1, 0.28, strike);
          }
          arm0x = lerp(arm0x, -0.82, strike);
          arm1x = lerp(arm1x, -0.82, strike);
          arm0z = lerp(arm0z, -0.64, strike);
          arm1z = lerp(arm1z, 0.64, strike);
          elb0 = lerp(elb0, -1.12, strike);
          elb1 = lerp(elb1, -1.12, strike);
        }
      } else if (kind === 'punch') {
        torsoTwistY += -sgn * 0.58 * k;
        torsoLeanX += 0.22 * k;
        headYaw += sgn * 0.44 * k;
        if (hand === 0) {
          arm0x = lerp(arm0x, -1.58, k);
          arm0z = lerp(arm0z, 0.12, k);
          elb0 = lerp(elb0, -0.06, k);
          arm1x = lerp(arm1x, -0.58, k);
          elb1 = lerp(elb1, -1.55, k);
        } else {
          arm1x = lerp(arm1x, -1.58, k);
          arm1z = lerp(arm1z, -0.12, k);
          elb1 = lerp(elb1, -0.06, k);
          arm0x = lerp(arm0x, -0.58, k);
          elb0 = lerp(elb0, -1.55, k);
        }
        hipsY -= 0.04 * k;
      } else {
        // Snappy front/roundhouse kick
        torsoLeanX -= 0.28 * k;
        torsoTwistY += sgn * 0.34 * k;
        if (hand === 1) {
          finalLeg1 = lerp(finalLeg1, -1.56, k);
          knee1 = lerp(knee1, 0.08 * (1 - Math.sin(u * Math.PI)) + 0.04, k);
          finalLeg0 = lerp(finalLeg0, 0.14, k);
          knee0 = lerp(knee0, 0.24, k);
        } else {
          finalLeg0 = lerp(finalLeg0, -1.56, k);
          knee0 = lerp(knee0, 0.08 * (1 - Math.sin(u * Math.PI)) + 0.04, k);
          finalLeg1 = lerp(finalLeg1, 0.14, k);
          knee1 = lerp(knee1, 0.24, k);
        }
        arm0x = lerp(arm0x, -0.65, k);
        arm1x = lerp(arm1x, -0.65, k);
        arm0z = lerp(arm0z, -0.42, k);
        arm1z = lerp(arm1z, 0.42, k);
        elb0 = lerp(elb0, -1.15, k);
        elb1 = lerp(elb1, -1.15, k);
      }
    }

    // Forward dodge roll (state.roll in 0..1): tight tucked somersault around rig.rotation.x
    if (rollP > 0 && an.fall < 0.5) {
      const tuck = Math.sin(rollP * Math.PI);
      finalLeg0 = lerp(finalLeg0, -1.48, tuck);
      finalLeg1 = lerp(finalLeg1, -1.36, tuck);
      knee0 = lerp(knee0, 2.08, tuck);
      knee1 = lerp(knee1, 2.02, tuck);
      arm0x = lerp(arm0x, -1.38, tuck);
      arm1x = lerp(arm1x, -1.38, tuck);
      arm0z = lerp(arm0z, 0.30, tuck);
      arm1z = lerp(arm1z, -0.30, tuck);
      elb0 = lerp(elb0, -1.88, tuck);
      elb1 = lerp(elb1, -1.88, tuck);
      torsoLeanX = lerp(torsoLeanX, 0.72, tuck);
      torsoTwistY = lerp(torsoTwistY, 0, tuck);
      torsoRollZ = lerp(torsoRollZ, 0, tuck);
      headPitch = lerp(headPitch, 0.56, tuck);
      headYaw = lerp(headYaw, 0, tuck);
      hipsY = lerp(hipsY, 0.55, tuck);
      if (rig) {
        const rollAngle = rollP * TAU;
        rig.rotation.x = rollAngle;
        // Keep tucked body center above ground throughout full 360-degree forward roll
        rig.position.y = 0.55 * (1 - Math.cos(rollAngle));
      }
    } else if (rig && (!hasFallControl || an.fall <= 0.001)) {
      rig.rotation.x = 0;
      rig.position.y = 0;
    }

    // Apply pose
    L[0].rotation.set(finalLeg0, 0, 0);
    L[1].rotation.set(finalLeg1, 0, 0);
    if (K && K.length >= 2) {
      K[0].rotation.x = knee0;
      K[1].rotation.x = knee1;
    }
    A[0].rotation.set(arm0x, 0, arm0z);
    A[1].rotation.set(arm1x, 0, arm1z);
    if (E && E.length >= 2) {
      E[0].rotation.x = elb0;
      E[1].rotation.x = elb1;
    }

    if (hips) {
      hips.position.y = hipsY;
      // Natural human counter-rotation: pelvis rotates opposite shoulder/torso twist
      hips.rotation.y = -torsoTwistY * 0.36;
      hips.rotation.z = hipLateralRoll - torsoRollZ * 0.45;
    }
    if (torso) {
      torso.position.y = an.baseTorsoY + breath * 0.011 * (1 - 0.5 * moveFactor);
      torso.rotation.set(torsoLeanX, torsoTwistY * 0.72, torsoRollZ);
    }
    if (head) {
      head.position.y = an.baseHeadY + breath * 0.005;
      head.rotation.set(headPitch, headYaw, headRollZ);
    }

    // Keep umbrella shaft strictly vertical above head while holding
    if (ud.umbrella && ud.umbrella.visible) {
      ud.umbrella.rotation.set(-(arm1x + elb1), 0, -arm1z - torsoRollZ);
    }

    // Robot secondary life: clock hands (clockwise when facing robot), hover thrusters, beacon pulse
    if (isRobot) {
      if (ud.clockHands) {
        const ch = ud.clockHands;
        ch.second.rotation.z = t * 1.4;
        ch.minute.rotation.z = t * 0.25 + 0.6;
        ch.hour.rotation.z = t * 0.04 + 1.2;
      }
      if (ud.thrusters) {
        const pulse = 0.85 + Math.sin(t * 24) * 0.16 + spdN * 0.45;
        for (let i = 0; i < ud.thrusters.length; i++) {
          ud.thrusters[i].scale.set(0.95 + spdN * 0.18, pulse, 0.95 + spdN * 0.18);
        }
      }
      if (ud.antennaTip && ud.antennaTip.material) {
        const blink = 0.8 + 0.9 * (Math.sin(t * 5.2) > 0.2 ? 1 : 0.15);
        ud.antennaTip.material.emissiveIntensity = blink;
      }
    }
  }

  /* ================= 3D INTERIOR COCKPIT RIG ================= */
  function buildCockpitRig(T) {
    const rig = new T.Group();
    rig.name = 'CockpitRig';
    rig.rotation.order = 'YXZ';
    rig.visible = false;

    const dashMat = stdMat(T, 0x16191f, 0.72, 0.14);
    const dashTopMat = stdMat(T, 0x111318, 0.82, 0.08);
    const trimMat = stdMat(T, 0x3a414c, 0.34, 0.72);
    const leatherMat = stdMat(T, 0x191b20, 0.54, 0.08);
    const pillarMat = stdMat(T, 0x1c2028, 0.76, 0.1);
    const mirrorGlassMat = stdMat(T, 0x5c728a, 0.1, 0.88);
    const redAccentMat = stdMat(T, 0xdc2626, 0.42, 0.25, { emissive: 0x6b0000, emissiveIntensity: 0.35 });

    // Dynamic speedometer canvas
    const dashCanvas = document.createElement('canvas');
    dashCanvas.width = 512;
    dashCanvas.height = 128;
    const dashCtx = dashCanvas.getContext('2d');
    const dashTex = new T.CanvasTexture(dashCanvas);
    if (T.sRGBEncoding !== undefined) dashTex.encoding = T.sRGBEncoding;
    dashTex.anisotropy = 4;
    const gaugeMat = new T.MeshBasicMaterial({ map: dashTex });

    // Center infotainment canvas
    const infoTex = makeCanvasTex(T, 256, 128, (c) => {
      c.fillStyle = '#09111d';
      c.fillRect(0, 0, 256, 128);
      c.strokeStyle = '#1e3a5f';
      c.lineWidth = 3;
      c.strokeRect(4, 4, 248, 120);
      c.fillStyle = '#38bdf8';
      c.font = 'bold 20px sans-serif';
      c.fillText('ANKARA NAV', 18, 34);
      c.fillStyle = '#94a3b8';
      c.font = '15px sans-serif';
      c.fillText('FM • OYUN HAVASI', 18, 62);
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(18, 96); c.lineTo(74, 84); c.lineTo(132, 98); c.lineTo(192, 76); c.lineTo(234, 86);
      c.stroke();
      c.fillStyle = '#facc15';
      c.beginPath(); c.arc(132, 98, 5, 0, TAU); c.fill();
    }, true);
    const infoMat = new T.MeshBasicMaterial({ map: infoTex });

    // Dashboard body (local +Z is forward toward windshield, +X is left, +Y is up)
    const dash = new T.Mesh(new T.BoxGeometry(1.96, 0.24, 0.42), dashMat);
    dash.position.set(-0.22, -0.34, 0.68);
    rig.add(dash);

    const dashTop = new T.Mesh(new T.BoxGeometry(1.98, 0.05, 0.46), dashTopMat);
    dashTop.position.set(-0.22, -0.21, 0.72);
    rig.add(dashTop);

    // Metallic accent strip along dashboard
    const trim = new T.Mesh(new T.BoxGeometry(1.88, 0.018, 0.025), trimMat);
    trim.position.set(-0.22, -0.28, 0.47);
    rig.add(trim);

    // Instrument cluster hood + glowing speedometer panel directly ahead of driver (x = 0)
    const binnacle = new T.Mesh(new T.BoxGeometry(0.46, 0.16, 0.22), dashTopMat);
    binnacle.position.set(0, -0.17, 0.62);
    rig.add(binnacle);

    const gaugePanel = new T.Mesh(new T.PlaneGeometry(0.40, 0.105), gaugeMat);
    gaugePanel.position.set(0, -0.185, 0.506);
    gaugePanel.rotation.y = Math.PI; // face -Z toward driver eye at (0,0,0)
    gaugePanel.rotation.x = -0.14;
    rig.add(gaugePanel);

    // Center console / radio screen on right (-X side for LHD)
    const consoleScreen = new T.Mesh(new T.PlaneGeometry(0.26, 0.13), infoMat);
    consoleScreen.position.set(-0.46, -0.21, 0.465);
    consoleScreen.rotation.y = Math.PI;
    rig.add(consoleScreen);
    const consoleBezel = new T.Mesh(new T.BoxGeometry(0.29, 0.155, 0.025), trimMat);
    consoleBezel.position.set(-0.46, -0.21, 0.48);
    rig.add(consoleBezel);

    // A-pillars & upper windshield visor frame
    const leftPillar = new T.Mesh(new T.BoxGeometry(0.068, 0.78, 0.085), pillarMat);
    leftPillar.position.set(0.70, 0.10, 0.66);
    leftPillar.rotation.set(-0.44, 0, -0.18);
    rig.add(leftPillar);

    const rightPillar = new T.Mesh(new T.BoxGeometry(0.068, 0.78, 0.085), pillarMat);
    rightPillar.position.set(-1.14, 0.10, 0.66);
    rightPillar.rotation.set(-0.44, 0, 0.18);
    rig.add(rightPillar);

    const roofHeader = new T.Mesh(new T.BoxGeometry(1.94, 0.09, 0.22), pillarMat);
    roofHeader.position.set(-0.22, 0.44, 0.48);
    rig.add(roofHeader);

    // Rear-view mirror (upgraded v3.0: live rear-view RenderTarget mirror!)
    const mirrorStem = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.11, 6), pillarMat);
    mirrorStem.position.set(-0.34, 0.365, 0.50);
    mirrorStem.rotation.x = 0.25;
    rig.add(mirrorStem);
    const mirrorCase = new T.Mesh(new T.BoxGeometry(0.24, 0.068, 0.026), pillarMat);
    mirrorCase.position.set(-0.34, 0.31, 0.51);
    rig.add(mirrorCase);
    const mirrorRT = new T.WebGLRenderTarget(256, 96, { minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    const mirrorLiveMat = new T.MeshBasicMaterial({ map: mirrorRT.texture });
    const mirrorGeo = new T.PlaneGeometry(0.215, 0.052);
    // Flip U coordinate horizontally so rearview mirror reflects left/right accurately
    const mUv = mirrorGeo.attributes.uv;
    for (let i = 0; i < mUv.count; i++) mUv.setX(i, 1 - mUv.getX(i));
    const mirrorFace = new T.Mesh(mirrorGeo, mirrorLiveMat);
    mirrorFace.position.set(-0.34, 0.31, 0.495);
    mirrorFace.rotation.y = Math.PI;
    rig.add(mirrorFace);
    const mirrorCam = new T.PerspectiveCamera(58, 256 / 96, 0.6, 380);
    let mirrorTick = 0;

    // Subtle windshield wipers at lower edge
    const wipers = [];
    for (const wx of [0.22, -0.45]) {
      const wp = new T.Group();
      wp.position.set(wx, -0.175, 0.85);
      const blade = new T.Mesh(new T.BoxGeometry(0.46, 0.014, 0.014), pillarMat);
      blade.position.set(-0.22, 0.01, 0);
      wp.add(blade);
      rig.add(wp);
      wipers.push(wp);
    }

    // Steering column & live rotating 3D steering wheel
    const column = new T.Mesh(new T.CylinderGeometry(0.042, 0.052, 0.24, 10), dashMat);
    column.position.set(0, -0.255, 0.50);
    column.rotation.x = Math.PI / 2 - 0.34;
    rig.add(column);

    const steerWheel = new T.Group();
    steerWheel.position.set(0, -0.215, 0.42);
    steerWheel.rotation.x = -0.34;
    rig.add(steerWheel);

    const rim = new T.Mesh(new T.TorusGeometry(0.165, 0.021, 10, 28), leatherMat);
    steerWheel.add(rim);

    // Top 12 o'clock sport centering stripe so wheel turning reads sharply
    const topMark = new T.Mesh(new T.BoxGeometry(0.026, 0.046, 0.048), redAccentMat);
    topMark.position.set(0, 0.165, 0);
    steerWheel.add(topMark);

    // Spokes (9, 3, and 6 o'clock)
    const spokeH = new T.Mesh(new T.BoxGeometry(0.31, 0.036, 0.018), trimMat);
    spokeH.position.set(0, -0.008, 0.004);
    steerWheel.add(spokeH);
    const spokeB = new T.Mesh(new T.BoxGeometry(0.042, 0.165, 0.018), trimMat);
    spokeB.position.set(0, -0.082, 0.004);
    steerWheel.add(spokeB);

    // Center horn pad / airbag hub
    const hub = new T.Mesh(new T.CylinderGeometry(0.058, 0.064, 0.042, 16), leatherMat);
    hub.rotation.x = Math.PI / 2;
    steerWheel.add(hub);
    const emblem = new T.Mesh(new T.TorusGeometry(0.022, 0.0045, 6, 14), trimMat);
    emblem.position.set(0, 0, -0.024);
    steerWheel.add(emblem);

    rig.userData = {
      steerWheel,
      dashCanvas,
      dashCtx,
      dashTex,
      wipers,
      lastKmh: -999,
      lastGear: '',
      lastType: '',
      drawT: 0,
      wiperPhase: 0,
      refreshSpeedometer(kmh, vType, isNight, fuelNorm) {
        const g = dashCtx;
        if (!g) return;
        const speedInt = Math.max(0, Math.round(Math.abs(kmh)));
        const gear = kmh < -1 ? 'R' : speedInt < 1 ? 'N' : speedInt < 22 ? 'D1' : speedInt < 45 ? 'D2' : speedInt < 72 ? 'D3' : speedInt < 105 ? 'D4' : speedInt < 140 ? 'D5' : 'D6';
        if (speedInt === rig.userData.lastKmh && gear === rig.userData.lastGear && vType === rig.userData.lastType) return;
        rig.userData.lastKmh = speedInt;
        rig.userData.lastGear = gear;
        rig.userData.lastType = vType;

        g.fillStyle = isNight ? '#040914' : '#08111f';
        g.fillRect(0, 0, 512, 128);

        // Outer framing glow
        g.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        g.lineWidth = 3;
        g.strokeRect(6, 6, 500, 116);

        // RPM bar
        const maxRef = vType === 'plane' ? 320 : vType === 'heli' ? 180 : 160;
        const rpmRatio = clamp((speedInt % 42) / 42 * 0.65 + (speedInt / maxRef) * 0.35, 0.08, 1);
        const bars = 22;
        for (let i = 0; i < bars; i++) {
          const on = i / bars < rpmRatio;
          g.fillStyle = !on ? '#132338' : i > 17 ? '#ef4444' : i > 12 ? '#facc15' : '#22d3ee';
          g.fillRect(24 + i * 11, 20, 8, 22);
        }

        // Digital KM/H readout
        g.fillStyle = '#e0f7ff';
        g.font = 'bold 58px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(speedInt), 342, 64);

        g.fillStyle = '#38bdf8';
        g.font = 'bold 18px sans-serif';
        g.fillText('KM/H', 442, 76);

        // Gear badge
        g.fillStyle = gear === 'R' ? '#ef4444' : '#22c55e';
        g.font = 'bold 34px monospace';
        g.textAlign = 'left';
        g.fillText(gear, 26, 86);

        // Fuel / status mini bar
        const fuel = fuelNorm === undefined ? 0.82 : clamp(fuelNorm, 0, 1);
        g.fillStyle = '#1e293b';
        g.fillRect(104, 80, 128, 12);
        g.fillStyle = fuel < 0.2 ? '#ef4444' : '#38bdf8';
        g.fillRect(104, 80, Math.round(128 * fuel), 12);
        g.fillStyle = '#94a3b8';
        g.font = '12px sans-serif';
        g.fillText('ANK • ' + (vType || 'CAR').toUpperCase(), 104, 68);

        dashTex.needsUpdate = true;
      },
      mirrorRT,
      mirrorCam,
      updateMirror(renderer, scene, v) {
        if (!renderer || !scene || !v) return;
        mirrorTick = (mirrorTick + 1) % 2;
        if (mirrorTick !== 0) return;
        const sH = typeof window.surfaceHeight === 'function'
          ? window.surfaceHeight(v.x, v.z, false)
          : (typeof window.groundHeight === 'function' ? window.groundHeight(v.x, v.z) : 0);
        const baseY = v.metro ? (v.alt || -9) : (typeof v.y === 'number' && !v.fly && !v.rail ? v.y : sH + (v.alt || 0));
        const y = baseY + 1.55;
        const sh = Math.sin(v.h || 0), ch = Math.cos(v.h || 0);
        mirrorCam.position.set(v.x - sh * 1.1, y, v.z - ch * 1.1);
        mirrorCam.lookAt(v.x - sh * 45, y - 0.8, v.z - ch * 45);
        const prevVis = rig.visible;
        rig.visible = false;
        const prevRT = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(mirrorRT);
          renderer.render(scene, mirrorCam);
        } catch (e) { /* ignore */ }
        renderer.setRenderTarget(prevRT);
        rig.visible = prevVis;
      },
    };

    rig.userData.refreshSpeedometer(0, 'sedan', false, 0.82);
    return rig;
  }

  /* ================= COLLISION RAY AVOIDANCE (AABB + Circle + Polygon) ================= */
  function pointHitsCollider(x, y, z, c, pad) {
    if ((c.h || 60) < y - 0.15) return false;
    if (c.t === 0) {
      return x >= c.x0 - pad && x <= c.x1 + pad && z >= c.z0 - pad && z <= c.z1 + pad;
    }
    if (c.t === 1) {
      const dx = x - c.x;
      const dz = z - c.z;
      const mr = c.r + pad;
      return dx * dx + dz * dz < mr * mr;
    }
    if (c.t === 2) {
      if (x < c.x0 - pad || x > c.x1 + pad || z < c.z0 - pad || z > c.z1 + pad) return false;
      const pts = c.pts;
      if (!pts || pts.length < 6) return false;
      const n = pts.length / 2;
      let inside = false;
      const pad2 = pad * pad;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = pts[j * 2], az = pts[j * 2 + 1];
        const bx = pts[i * 2], bz = pts[i * 2 + 1];
        if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz;
        let t = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const ex = ax + dx * t - x, ez = az + dz * t - z;
        if (ex * ex + ez * ez < pad2) return true;
      }
      return inside;
    }
    return false;
  }

  function resolveCameraCollision(tx, ty, tz, cx, cy, cz, queryColl, pad, minFrac) {
    if (typeof queryColl !== 'function') return 1;
    const dx = cx - tx, dy = cy - ty, dz = cz - tz;
    const horizLen = Math.hypot(dx, dz);
    if (horizLen < 0.4) return 1;

    // Single broad-phase query covering entire camera ray
    const mx = tx + dx * 0.5;
    const mz = tz + dz * 0.5;
    const cols = queryColl(mx, mz, horizLen * 0.5 + pad + 0.6);
    if (!cols || !cols.length) return 1;

    const totalLen = Math.hypot(dx, dy, dz);
    const steps = Math.max(6, Math.min(28, Math.ceil(totalLen / 0.55)));
    let prevT = minFrac;

    for (let s = 1; s <= steps; s++) {
      const t = minFrac + ((1 - minFrac) * s) / steps;
      const sx = tx + dx * t;
      const sy = ty + dy * t;
      const sz = tz + dz * t;
      let hit = false;
      for (let i = 0; i < cols.length; i++) {
        if (pointHitsCollider(sx, sy, sz, cols[i], pad)) {
          hit = true;
          break;
        }
      }
      if (hit) {
        // Binary search refinement (4 iterations)
        let lo = prevT, hi = t;
        for (let b = 0; b < 4; b++) {
          const mid = (lo + hi) * 0.5;
          const bx = tx + dx * mid;
          const by = ty + dy * mid;
          const bz = tz + dz * mid;
          let mHit = false;
          for (let i = 0; i < cols.length; i++) {
            if (pointHitsCollider(bx, by, bz, cols[i], pad)) {
              mHit = true;
              break;
            }
          }
          if (mHit) hi = mid; else lo = mid;
        }
        return Math.max(minFrac, lo - 0.035);
      }
      prevT = t;
    }
    return 1;
  }

  /* ================= DUAL CAMERA SYSTEM ================= */
  const FOOT_LABELS = ['3. Şahıs', '1. Şahıs'];
  const VEH_LABELS = ['Takip', 'Yakın Takip', 'Kaput', 'Kokpit', 'Sinematik'];

  function getVehicleViewOffset(v, isHood) {
    const type = (v && v.type) || 'sedan';
    const L = (v && v.d && v.d.len) || 4.4;
    if (isHood) {
      if (type === 'bus') return { x: 0, y: 2.02, z: L * 0.5 + 0.06 };
      if (type === 'dolmus') return { x: 0, y: 1.48, z: L * 0.5 + 0.04 };
      if (type === 'train') return { x: 0, y: 2.45, z: L * 0.5 + 0.22 };
      if (type === 'plane') return { x: 0, y: 4.45, z: 14.8 };
      if (type === 'heli') return { x: 0, y: 2.24, z: 3.05 };
      return { x: 0, y: 1.12, z: 1.12 }; // sedan / taxi hood view
    }
    // Cockpit (driver eye LHD)
    if (type === 'bus') return { x: 0.62, y: 2.08, z: L * 0.5 + 0.08 };
    if (type === 'dolmus') return { x: 0.42, y: 1.56, z: L * 0.5 + 0.08 };
    if (type === 'train') return { x: 0.0, y: 2.45, z: L * 0.5 + 0.14 };
    if (type === 'plane') return { x: 0.0, y: 4.38, z: 14.3 };
    if (type === 'heli') return { x: 0.35, y: 2.18, z: 2.95 };
    return { x: 0.32, y: 1.20, z: 0.80 }; // sedan / taxi (clears opaque GLASS mesh, frames hood)
  }

  function createCameraSystem(baseCtx) {
    const T = getTHREE(baseCtx);
    const cockpitRig = buildCockpitRig(T);
    let cockpitMounted = false;

    const state = {
      footMode: 0,   // 0 = 3rd-Person, 1 = 1st-Person
      vehMode: 0,    // 0 = 3rd-Person Chase, 1 = 3rd-Person Close, 2 = Hood/Bumper, 3 = 1st-Person Cockpit, 4 = Hollywood Cinematic
      zoomDist: 6.8, // 3.2m .. 14.5m
      blendPos: new T.Vector3(),
      blendLook: new T.Vector3(),
    };

    // Pre-allocated scratch math objects (zero GC in hot loop)
    const _desPos = new T.Vector3();
    const _desLook = new T.Vector3();
    const _fromPos = new T.Vector3();
    const _fromLook = new T.Vector3();
    const _tmpVec = new T.Vector3();
    const _vehEuler = new T.Euler(0, 0, 0, 'YXZ');
    const _vehQuat = new T.Quaternion();
    const _lookEuler = new T.Euler(0, 0, 0, 'YXZ');
    const _lookQuat = new T.Quaternion();
    const _fwd = new T.Vector3(0, 0, 1);
    const _up = new T.Vector3(0, 1, 0);
    const _camUp = new T.Vector3(0, 1, 0);
    const _cineFlyPos = new T.Vector3();

    let targetZoom = 6.8;
    let collDistFrac = 1;
    let transT = 1;
    const transDur = 0.25;
    let lastModeKey = '';
    let initialized = false;
    let bobPhase = 0;
    let bobAmp = 0;
    let curFov = 62;
    let curNear = 1.0;
    let shakeT = 0;
    let curSpeedDist = 7;
    let boostAmt = 0;
    let driftLagYaw = 0;
    let prevVehH = null;
    let prevVehRef = null;
    // GTA V chase camera spring inertia scratch state
    let _prevVehSpd = 0;
    let _accelLag = 0;
    let _latLag = 0;
    // Hollywood Cinematic mode scratch state
    let cineShot = 0;
    let cineTimer = 0;
    let cineOrbitAng = 0;
    let cineSide = 1;
    let cineFlybyInit = false;
    let cineJustCut = false;

    function isFirstPerson(inVeh) {
      return inVeh ? state.vehMode === 3 : state.footMode === 1;
    }

    function isCinematic(inVeh) {
      return !!inVeh && state.vehMode === 4;
    }

    function getModeLabel(inVeh) {
      return inVeh ? VEH_LABELS[state.vehMode] : FOOT_LABELS[state.footMode];
    }

    function resetCinematic() {
      cineShot = 0;
      cineTimer = 0;
      cineOrbitAng = 0;
      cineSide = 1;
      cineFlybyInit = false;
    }

    function startTransition() {
      if (!initialized) return;
      _fromPos.copy(state.blendPos);
      _fromLook.copy(state.blendLook);
      transT = 0;
    }

    function toggleMode(inVeh) {
      if (inVeh) {
        state.vehMode = (state.vehMode + 1) % 5;
        if (state.vehMode === 4) resetCinematic();
      } else {
        state.footMode = (state.footMode + 1) % 2;
      }
      startTransition();
      return getModeLabel(inVeh);
    }

    function onWheel(deltaY) {
      const step = clamp(deltaY * 0.0085, -1.6, 1.6);
      targetZoom = clamp(targetZoom + step, 3.2, 14.5);
    }

    function ensureCockpitScene(scene) {
      if (!cockpitMounted && scene) {
        scene.add(cockpitRig);
        cockpitMounted = true;
      }
    }

    function getCockpitRig() {
      return cockpitRig;
    }

    function resetTransition(fromPos, fromLook, snapImmediate) {
      if (snapImmediate) {
        initialized = false;
        transT = 1;
        collDistFrac = 1;
        return;
      }
      const camRef = baseCtx && baseCtx.camera;
      if (fromPos && typeof fromPos.x === 'number') {
        _fromPos.set(fromPos.x, fromPos.y, fromPos.z);
        state.blendPos.copy(_fromPos);
      } else if (camRef) {
        _fromPos.copy(camRef.position);
        state.blendPos.copy(_fromPos);
      } else {
        _fromPos.copy(state.blendPos);
      }
      if (fromLook && typeof fromLook.x === 'number') {
        _fromLook.set(fromLook.x, fromLook.y, fromLook.z);
        state.blendLook.copy(_fromLook);
      } else if (camRef && typeof camRef.getWorldDirection === 'function') {
        camRef.getWorldDirection(_fwd);
        _fromLook.copy(_fromPos).addScaledVector(_fwd, 12);
        state.blendLook.copy(_fromLook);
      } else {
        _fromLook.copy(state.blendLook);
      }
      if (camRef) {
        curFov = camRef.fov || curFov;
        curNear = camRef.near || curNear;
      }
      collDistFrac = 1;
      initialized = true;
      transT = 0;
    }

    function update(dt, callCtx) {
      const ctx = callCtx || baseCtx || {};
      const camera = ctx.camera || (baseCtx && baseCtx.camera);
      const scene = ctx.scene || (baseCtx && baseCtx.scene);
      const player = ctx.player || (baseCtx && baseCtx.player);
      const cam = ctx.cam || (baseCtx && baseCtx.cam);
      const queryColl = ctx.queryColl || (baseCtx && baseCtx.queryColl);
      const dragging = !!ctx.dragging;
      const keys = ctx.keys || (baseCtx && baseCtx.keys) || {};
      const rain = ctx.rain || 0;
      const isNight = !!ctx.isNight;

      if (!camera || !player || !cam) return;
      const stepDt = dt > 0 && dt < 0.25 ? dt : 0.016;

      ensureCockpitScene(scene);

      // Smooth mouse-wheel zoom distance
      state.zoomDist = damp(state.zoomDist, targetZoom, 12, stepDt);

      const v = player.veh || null;
      const inVeh = !!v;
      const modeKey = (inVeh ? 'V' + state.vehMode : 'F' + state.footMode) + (inVeh ? v.type : '');

      if (!initialized) {
        lastModeKey = modeKey;
      } else if (modeKey !== lastModeKey) {
        lastModeKey = modeKey;
        if (inVeh && state.vehMode === 4) resetCinematic();
        startTransition();
      }

      const fpFoot = !inVeh && state.footMode === 1;
      const cockpit = inVeh && state.vehMode === 3;
      const hood = inVeh && state.vehMode === 2;
      const cinematic = inVeh && state.vehMode === 4;
      const isChaseCam = inVeh && (state.vehMode === 0 || state.vehMode === 1);
      cineJustCut = false;

      // Update player model visibility cleanly
      if (player.model) {
        player.model.visible = !inVeh && !fpFoot;
      }

      // Cockpit rig visibility
      cockpitRig.visible = cockpit;

      // Default camera up vector (tilts with aircraft in cockpit/hood)
      _camUp.set(0, 1, 0);
      let desiredFov = 62;
      let desiredNear = 0.85;
      let applyCollision = false;
      let collTargetX = player.x;
      let collTargetY = 1.5 + (player.y || 0);
      let collTargetZ = player.z;
      let minCollFrac = 0.14;

      const gH = (x, z) => (
        typeof window.surfaceHeight === 'function'
          ? window.surfaceHeight(x, z, false)
          : (typeof window.groundHeight === 'function' ? window.groundHeight(x, z) : 0)
      );
      if (inVeh) {
        const vx = v.x;
        const vy = v.metro
          ? (v.alt || 0)
          : (typeof v.y === 'number' && Number.isFinite(v.y) && !v.fly && !v.rail ? v.y : (v.alt || 0) + gH(vx, v.z));
        const vz = v.z;
        const vh = v.h || 0;
        const spd = v.speed || 0;
        const absSpd = Math.abs(spd);
        const vehRotX = v.fly ? (v.type === 'plane' ? -(v.pitch || 0) : (v.pitch || 0)) : 0;
        const vehRotZ = v.fly ? (v.roll || 0) : (-(v.steer || 0) * spd * 0.0025);

        // GTA Nitro / High-Speed surge state (smoothly damped)
        const boosting = !!v.boosting;
        boostAmt = damp(boostAmt, boosting ? 1 : 0, boosting ? 8.5 : 4.2, stepDt);

        // Vehicle angular rate, longitudinal accel & drift cornering camera lag
        let vehTurnRate = 0;
        let vehAccel = 0;
        if (prevVehRef !== v || prevVehH === null) {
          prevVehRef = v;
          prevVehH = vh;
          _prevVehSpd = spd;
          _accelLag = 0;
          _latLag = 0;
        } else {
          const dvh = angDiff(prevVehH, vh);
          if (Math.abs(dvh) < 1.2) vehTurnRate = clamp(dvh / stepDt, -4.5, 4.5);
          prevVehH = vh;
          vehAccel = clamp((spd - _prevVehSpd) / stepDt, -22, 22);
          _prevVehSpd = spd;
        }
        const rawDrift = clamp(v.driftAngle || 0, -0.9, 0.9);
        const cornerLagTarget = (!v.fly && spd > 5)
          ? (Math.abs(rawDrift) > 0.04
              ? -rawDrift * 0.56
              : clamp(-vehTurnRate * Math.min(1, absSpd / 22) * 0.095, -0.22, 0.22))
          : 0;
        const lagRate = Math.abs(cornerLagTarget) > Math.abs(driftLagYaw) ? 4.4 : 2.8;
        driftLagYaw = damp(driftLagYaw, cornerLagTarget, lagRate, stepDt);

        if (isChaseCam) {
          // Smooth longitudinal acceleration pullback (+0.9..1.8m) & braking lean-in (-0.6m)
          const accelTarget = vehAccel >= 0
            ? clamp(vehAccel * 0.088, 0, 1.45) + boostAmt * 0.35
            : clamp(vehAccel * 0.036, -0.62, 0);
          _accelLag = damp(_accelLag, accelTarget, accelTarget > _accelLag ? 4.8 : 3.6, stepDt);

          // Subtle lateral drift swing to showcase sleek rear-three-quarter angle in corners
          const latTarget = (!v.fly && absSpd > 3)
            ? clamp(rawDrift * 1.42 + vehTurnRate * Math.min(1, absSpd / 20) * 0.34, -1.35, 1.35) * (state.vehMode === 1 ? 0.72 : 1.0)
            : 0;
          _latLag = damp(_latLag, latTarget, Math.abs(latTarget) > Math.abs(_latLag) ? 4.4 : 2.9, stepDt);
        } else {
          _accelLag = damp(_accelLag, 0, 6, stepDt);
          _latLag = damp(_latLag, 0, 6, stepDt);
        }

        if (cockpit || hood) {
          desiredNear = cockpit ? 0.14 : 0.35;
          desiredFov = (cockpit ? 68 : 66) + Math.min(14, absSpd * 0.32) + boostAmt * 9.0;

          // Auto-align look yaw & pitch smoothly when not dragging mouse
          if (!dragging) {
            cam.yaw += angDiff(cam.yaw, vh) * (1 - Math.exp(-5.0 * stepDt));
            cam.pitch = damp(cam.pitch, cockpit ? 0.06 : 0.04, 3.2, stepDt);
          }
          const relYaw = clamp(angDiff(vh, cam.yaw), -1.15, 1.15);
          // Clamp vertical glance safely in interior/hood (0 = dead ahead horizon)
          const relPitch = clamp(cam.pitch, -0.58, 0.52);

          const off = getVehicleViewOffset(v, hood);
          _vehEuler.set(vehRotX, vh, vehRotZ, 'YXZ');
          _vehQuat.setFromEuler(_vehEuler);

          _tmpVec.set(off.x, off.y, off.z).applyQuaternion(_vehQuat);
          _desPos.set(vx + _tmpVec.x, vy + _tmpVec.y, vz + _tmpVec.z);

          // Subtle micro road vibration at high speed + kinetic Nitro boost shudder
          if ((!v.fly && absSpd > 6) || boostAmt > 0.02) {
            shakeT += stepDt * (16 + absSpd * 0.45 + boostAmt * 22);
            const roadSh = (!v.fly && absSpd > 6) ? Math.min(0.012, (absSpd - 6) * 0.00028) : 0;
            const boostSh = boostAmt * 0.014;
            const sh = roadSh + boostSh;
            _desPos.y += Math.sin(shakeT * 1.9) * sh;
            _desPos.x += Math.cos(shakeT * 2.7) * boostSh * 0.65;
          }

          // Compose driver head look offset on top of vehicle orientation
          _lookEuler.set(relPitch, relYaw, 0, 'YXZ');
          _lookQuat.setFromEuler(_lookEuler);
          _lookQuat.premultiply(_vehQuat);

          _fwd.set(0, 0, 1).applyQuaternion(_lookQuat);
          _camUp.set(0, 1, 0).applyQuaternion(_lookQuat);

          _desLook.set(
            _desPos.x + _fwd.x * 20,
            _desPos.y + _fwd.y * 20,
            _desPos.z + _fwd.z * 20
          );

          if (cockpit) {
            // Mount cockpit rig directly onto driver's vehicle seat frame (stays fixed as driver glances left/right!)
            cockpitRig.position.copy(_desPos);
            cockpitRig.quaternion.copy(_vehQuat);

            // Turn steering wheel: A (left) => v.steer > 0 => counter-clockwise => negative rotation.z
            if (cockpitRig.userData.steerWheel) {
              cockpitRig.userData.steerWheel.rotation.z = -(v.steer || 0) * 2.35;
            }

            // Refresh digital speedometer throttled (~12 Hz)
            cockpitRig.userData.drawT += stepDt;
            if (cockpitRig.userData.drawT >= 0.08) {
              cockpitRig.userData.drawT = 0;
              cockpitRig.userData.refreshSpeedometer(spd * 3.6, v.type, isNight, 0.82);
            }

            // Refresh live rear-view mirror in Cockpit view
            if (callCtx && callCtx.renderer && cockpitRig.userData.updateMirror) {
              cockpitRig.userData.updateMirror(callCtx.renderer, scene, v);
            }

            // Windshield wipers gentle sweep during rain
            const wipers = cockpitRig.userData.wipers;
            if (wipers && wipers.length) {
              if (rain > 0.12) {
                cockpitRig.userData.wiperPhase += stepDt * (2.6 + rain * 1.8);
                const ang = Math.max(0.05, Math.sin(cockpitRig.userData.wiperPhase) * 0.65 + 0.70);
                wipers[0].rotation.z = -ang;
                wipers[1].rotation.z = -ang;
              } else {
                wipers[0].rotation.z = damp(wipers[0].rotation.z, 0, 6, stepDt);
                wipers[1].rotation.z = damp(wipers[1].rotation.z, 0, 6, stepDt);
              }
            }
          }
        } else if (cinematic) {
          // Hollywood Cinematic Camera Mode (vehMode === 4): cycles 4 dramatic angles every 5.0 s
          cineTimer += stepDt;
          if (cineTimer >= 5.0) {
            cineTimer = 0;
            cineShot = (cineShot + 1) % 4;
            cineSide = -cineSide;
            cineFlybyInit = false;
            if (cineShot === 2) cineOrbitAng = vh + 0.85 * cineSide;
            cineJustCut = true;
          }

          const vehLen = (v.d && v.d.len) || 4.4;
          const vehW = (v.d && v.d.w) || 2.0;
          const fwdX = Math.sin(vh);
          const fwdZ = Math.cos(vh);
          const rightX = -fwdZ;
          const rightZ = fwdX;

          // Shot 3: static roadside flyby camera placed 24m ahead & 5.5m beside velocity vector
          if (cineShot === 3) {
            const moveH = spd < -1 ? vh + Math.PI : vh;
            const mDirX = Math.sin(moveH);
            const mDirZ = Math.cos(moveH);
            if (!cineFlybyInit) {
              const rX = -mDirZ * cineSide;
              const rZ = mDirX * cineSide;
              const fx = vx + mDirX * 24 + rX * 5.5;
              const fz = vz + mDirZ * 24 + rZ * 5.5;
              const fy = Math.max(vy + 1.45, gH(fx, fz) + 1.15);
              _cineFlyPos.set(fx, fy, fz);
              cineFlybyInit = true;
              cineJustCut = true;
            }
            const passed = (vx - _cineFlyPos.x) * mDirX + (vz - _cineFlyPos.z) * mDirZ;
            if (passed > 26 || (absSpd < 1.1 && cineTimer > 2.0)) {
              cineShot = 0;
              cineTimer = 0;
              cineSide = -cineSide;
              cineFlybyInit = false;
              cineJustCut = true;
            }
          }

          if (cineShot === 0) {
            // Shot 0: Low wheel-well / rear-quarter tracking shot with slight cinematic Dutch tilt
            const sideOff = (vehW * 0.5 + 1.32) * cineSide;
            const backOff = vehLen * 0.5 + 2.35;
            _desPos.set(
              vx - fwdX * backOff + rightX * sideOff,
              vy + 0.85,
              vz - fwdZ * backOff + rightZ * sideOff
            );
            _desLook.set(
              vx + fwdX * (vehLen * 0.65 + 2.4),
              vy + 1.05,
              vz + fwdZ * (vehLen * 0.65 + 2.4)
            );
            const dutch = 0.085 * cineSide;
            _camUp.set(rightX * Math.sin(dutch), Math.cos(dutch), rightZ * Math.sin(dutch)).normalize();
            desiredFov = 46;
            desiredNear = 0.45;
            applyCollision = !v.fly || vy < 80;
            collTargetX = vx;
            collTargetY = vy + 1.05;
            collTargetZ = vz;
            minCollFrac = 0.35;
          } else if (cineShot === 1) {
            // Shot 1: Front-fender hero reverse angle looking back across hood & windshield
            const sideOff = (vehW * 0.5 + 1.12) * cineSide;
            const frontOff = vehLen * 0.5 + 1.85;
            _desPos.set(
              vx + fwdX * frontOff + rightX * sideOff,
              vy + 1.22,
              vz + fwdZ * frontOff + rightZ * sideOff
            );
            _desLook.set(
              vx - fwdX * (vehLen * 0.28),
              vy + 1.18,
              vz - fwdZ * (vehLen * 0.28)
            );
            desiredFov = 50;
            desiredNear = 0.45;
            applyCollision = !v.fly || vy < 80;
            collTargetX = vx;
            collTargetY = vy + 1.18;
            collTargetZ = vz;
            minCollFrac = 0.38;
          } else if (cineShot === 2) {
            // Shot 2: Sweeping high helicopter orbit circling smoothly around moving car
            cineOrbitAng += stepDt * 0.42 * cineSide;
            const orbitDist = v.metro ? 20 : 15;
            const orbitH = v.metro ? 11 : 9;
            _desPos.set(
              vx + Math.sin(cineOrbitAng) * orbitDist,
              vy + orbitH,
              vz + Math.cos(cineOrbitAng) * orbitDist
            );
            _desLook.set(
              vx + fwdX * 1.6,
              vy + 1.2,
              vz + fwdZ * 1.6
            );
            desiredFov = 44;
            desiredNear = 0.75;
            applyCollision = !v.fly || vy < 80;
            collTargetX = vx;
            collTargetY = vy + 1.8;
            collTargetZ = vz;
            minCollFrac = 0.28;
          } else {
            // Shot 3: Static roadside flyby camera tracking the passing vehicle
            _desPos.copy(_cineFlyPos);
            _desLook.set(vx, vy + 1.08, vz);
            desiredFov = 48;
            desiredNear = 0.55;
            applyCollision = false;
          }
        } else {
          // 3rd-Person Chase (vehMode === 0) or Close Chase (vehMode === 1)
          const baseDist = v.metro ? 17 : ((v.d && v.d.cam) || 9);
          const zoomMul = clamp(state.zoomDist / 6.8, 0.58, 1.95);
          const modeMul = state.vehMode === 1 ? 0.64 : 1.0;
          // Subtle Nitro / High-Speed dynamic pullback + longitudinal accel/brake spring inertia
          const boostPull = (state.vehMode === 1 ? 1.15 : 1.85) * boostAmt + Math.min(1.1, Math.max(0, absSpd - 24) * 0.045);
          const targetDist = Math.max(2.6, baseDist * modeMul * zoomMul + boostPull + _accelLag);

          curSpeedDist = damp(curSpeedDist, targetDist, 5.5, stepDt);
          cam.dist = curSpeedDist;

          const baseTy = (v.rail ? (v.metro ? 2.2 : 4.0) : (v.type === 'bus' ? 2.3 : 1.6)) + vy;
          collTargetX = vx;
          collTargetY = baseTy;
          collTargetZ = vz;

          if (!dragging) {
            // Follow car heading smoothly while driftLagYaw adds cornering profile lag
            cam.yaw += angDiff(cam.yaw, vh + (spd < -1 ? Math.PI : 0)) * (1 - Math.exp(-3.1 * stepDt));
          }

          const orbitYaw = cam.yaw + (dragging ? 0 : driftLagYaw);
          const pitchBias = state.vehMode === 1 ? -0.10 : 0;
          const usePitch = clamp(cam.pitch + pitchBias, 0.08, 1.12);
          const hz = Math.cos(usePitch) * curSpeedDist;
          const vt = Math.sin(usePitch) * curSpeedDist;
          const latOffset = dragging ? 0 : _latLag;

          _desPos.set(
            vx - Math.sin(orbitYaw) * hz - Math.cos(orbitYaw) * latOffset,
            baseTy + vt,
            vz - Math.cos(orbitYaw) * hz + Math.sin(orbitYaw) * latOffset
          );

          // Gentle speed & Nitro micro-vibration
          if (boostAmt > 0.02 || (!v.fly && absSpd > 28)) {
            shakeT += stepDt * (24 + absSpd * 0.5 + boostAmt * 28);
            const shAmp = boostAmt * 0.055 + Math.min(0.025, Math.max(0, absSpd - 28) * 0.0012);
            _desPos.x += Math.sin(shakeT * 2.3) * shAmp;
            _desPos.y += Math.cos(shakeT * 3.1) * shAmp * 0.85;
          }

          // Subtle drift look-lead ahead of the car nose / slide arc
          const leadDist = Math.abs(driftLagYaw) * 2.1;
          _desLook.set(
            vx + Math.sin(vh) * leadDist,
            baseTy + (state.vehMode === 1 ? 0.28 : 0.42),
            vz + Math.cos(vh) * leadDist
          );

          // +9° dynamic FOV surge during Nitro / boost
          desiredFov = (state.vehMode === 1 ? 66 : 62) + Math.min(16, absSpd * 0.36) + boostAmt * 9.0;
          desiredNear = 0.85;
          applyCollision = !v.fly || vy < 80;
          minCollFrac = clamp(1.8 / Math.max(2, curSpeedDist), 0.14, 0.5);
        }
      } else {
        // ON FOOT — clear vehicle boost/drift/inertia lag smoothly
        boostAmt = damp(boostAmt, 0, 8, stepDt);
        driftLagYaw = damp(driftLagYaw, 0, 8, stepDt);
        _accelLag = damp(_accelLag, 0, 8, stepDt);
        _latLag = damp(_latLag, 0, 8, stepDt);
        _prevVehSpd = 0;
        prevVehRef = null;
        prevVehH = null;
        const px = player.x;
        const py = player.y || 0;
        const pz = player.z;
        const spd = Math.hypot(player.vx || 0, player.vz || 0);
        const onGround = (player.jy || 0) <= 0.02;

        if (fpFoot) {
          desiredNear = 0.15;
          desiredFov = 70 + Math.min(8, spd * 0.8);

          // Head bobbing synced to walking/running speed
          const moving = spd > 0.35 && onGround;
          if (moving) {
            bobPhase += stepDt * (6.2 + spd * 0.85);
            bobAmp = damp(bobAmp, Math.min(0.055, spd * 0.0068), 10, stepDt);
          } else {
            bobAmp = damp(bobAmp, 0, 10, stepDt);
          }
          const headBobY = Math.sin(bobPhase * 2) * bobAmp;
          const headBobX = Math.cos(bobPhase) * bobAmp * 0.55;

          const eyeY = py + 1.66 + headBobY;
          const rx = -Math.cos(cam.yaw);
          const rz = Math.sin(cam.yaw);
          _desPos.set(px + rx * headBobX, eyeY, pz + rz * headBobX);

          // Clamp pitch for comfortable 1st-person vertical look [-1.05, 1.15]
          const fpPitch = clamp(cam.pitch, -1.05, 1.15);
          const cosP = Math.cos(fpPitch);
          const fx = Math.sin(cam.yaw) * cosP;
          const fy = -Math.sin(fpPitch);
          const fz = Math.cos(cam.yaw) * cosP;
          _desLook.set(_desPos.x + fx * 15, _desPos.y + fy * 15, _desPos.z + fz * 15);

          // Align player heading smoothly with look yaw when moving (or keyboard strafing)
          const anyMoveKey = keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || keys.ArrowUp || keys.ArrowDown;
          if (spd > 0.25 || anyMoveKey) {
            player.h += angDiff(player.h, cam.yaw) * Math.min(1, 14 * stepDt);
            if (player.model) player.model.rotation.y = player.h;
          }
        } else {
          // 3rd-Person On-Foot (smooth mouse-wheel zoom between 3.2m and 14.5m)
          curSpeedDist = damp(curSpeedDist, state.zoomDist, 9, stepDt);
          cam.dist = curSpeedDist;

          const ty = 1.52 + py;
          collTargetX = px;
          collTargetY = ty;
          collTargetZ = pz;

          const usePitch = clamp(cam.pitch, 0.10, 1.15);
          const hz = Math.cos(usePitch) * curSpeedDist;
          const vt = Math.sin(usePitch) * curSpeedDist;

          _desPos.set(
            px - Math.sin(cam.yaw) * hz,
            ty + vt,
            pz - Math.cos(cam.yaw) * hz
          );
          _desLook.set(px, ty + 0.34, pz);

          desiredFov = 62 + Math.min(6, spd * 0.45);
          desiredNear = 0.65;
          applyCollision = true;
          minCollFrac = 0.16;
        }
      }

      // Ground floor clamp for 3rd-person & cinematic cameras (DEM clearance gh + 0.7 in cinematic)
      const floorMin = player.ug ? -8.6 : gH(_desPos.x, _desPos.z) + (cinematic ? 0.7 : 0.45);
      if (_desPos.y < floorMin && !cockpit && !hood) _desPos.y = floorMin;
      if (player.ug) _desPos.y = clamp(_desPos.y, -8.6, -4.4);

      // 3rd-person wall/building collision avoidance
      if (applyCollision && !player.ug) {
        const hitFrac = resolveCameraCollision(
          collTargetX, collTargetY, collTargetZ,
          _desPos.x, _desPos.y, _desPos.z,
          queryColl, 0.55, minCollFrac
        );
        // Fast pull-in so we never clip walls; smooth ease-out when leaving wall
        const rate = hitFrac < collDistFrac ? 24 : 6.5;
        collDistFrac = damp(collDistFrac, hitFrac, rate, stepDt);
        if (collDistFrac < 0.999) {
          _desPos.x = lerp(collTargetX, _desPos.x, collDistFrac);
          _desPos.y = lerp(collTargetY, _desPos.y, collDistFrac);
          _desPos.z = lerp(collTargetZ, _desPos.z, collDistFrac);
        }
        // Re-enforce DEM clearance after collision pull-in for cinematic shots
        if (cinematic) {
          const cineMinY = gH(_desPos.x, _desPos.z) + 0.7;
          if (_desPos.y < cineMinY) _desPos.y = cineMinY;
        }
      } else {
        collDistFrac = 1;
      }

      // Smooth 0.25s transition blend on camera toggle or vehicle enter/exit, plus GTA V chase spring inertia
      if (!initialized || (cinematic && cineJustCut)) {
        state.blendPos.copy(_desPos);
        state.blendLook.copy(_desLook);
        initialized = true;
        transT = 1;
      } else if (transT < 1) {
        transT = Math.min(1, transT + stepDt / transDur);
        const smooth = transT * transT * (3 - 2 * transT); // cubic smoothstep
        state.blendPos.lerpVectors(_fromPos, _desPos, smooth);
        state.blendLook.lerpVectors(_fromLook, _desLook, smooth);
      } else if (isChaseCam) {
        // GTA V smooth chase camera spring damping (snap instantly on teleports > 35m)
        if (state.blendPos.distanceToSquared(_desPos) > 1225) {
          state.blendPos.copy(_desPos);
          state.blendLook.copy(_desLook);
        } else {
          state.blendPos.x = damp(state.blendPos.x, _desPos.x, 11, stepDt);
          state.blendPos.y = damp(state.blendPos.y, _desPos.y, 8.5, stepDt);
          state.blendPos.z = damp(state.blendPos.z, _desPos.z, 11, stepDt);
          state.blendLook.x = damp(state.blendLook.x, _desLook.x, 16, stepDt);
          state.blendLook.y = damp(state.blendLook.y, _desLook.y, 16, stepDt);
          state.blendLook.z = damp(state.blendLook.z, _desLook.z, 16, stepDt);
        }
      } else if (cinematic) {
        if (cineShot === 3 || state.blendPos.distanceToSquared(_desPos) > 1600) {
          state.blendPos.copy(_desPos);
        } else {
          state.blendPos.x = damp(state.blendPos.x, _desPos.x, 10, stepDt);
          state.blendPos.y = damp(state.blendPos.y, _desPos.y, 8.5, stepDt);
          state.blendPos.z = damp(state.blendPos.z, _desPos.z, 10, stepDt);
        }
        state.blendLook.x = damp(state.blendLook.x, _desLook.x, 14, stepDt);
        state.blendLook.y = damp(state.blendLook.y, _desLook.y, 14, stepDt);
        state.blendLook.z = damp(state.blendLook.z, _desLook.z, 14, stepDt);
      } else {
        // Hard copy (zero lag) for cockpit, hood, 1st-person on-foot, and 3rd-person on-foot
        state.blendPos.copy(_desPos);
        state.blendLook.copy(_desLook);
      }

      // Apply transform to Three.js camera
      camera.position.copy(state.blendPos);
      camera.up.copy(_camUp);
      camera.lookAt(state.blendLook);

      // Smooth FOV & near-plane update (snap near down immediately so steering wheel/dash never clip)
      const nextFov = (cinematic && cineJustCut) ? desiredFov : damp(curFov, desiredFov, 7, stepDt);
      const nextNear = desiredNear < curNear ? desiredNear : damp(curNear, desiredNear, 12, stepDt);
      if (Math.abs(nextFov - curFov) > 0.08 || Math.abs(nextNear - curNear) > 0.005) {
        curFov = nextFov;
        curNear = nextNear;
        camera.fov = curFov;
        camera.near = curNear;
        camera.updateProjectionMatrix();
      }
    }

    return {
      state,
      toggleMode,
      onWheel,
      getModeLabel,
      update,
      isFirstPerson,
      isCinematic,
      getCockpitRig,
      resetTransition,
    };
  }

  /* ================= EXPORT ================= */
  window.AnkaraModules = window.AnkaraModules || {};
  window.AnkaraModules.CharCam = {
    makeRealisticPerson,
    animateRealisticPerson,
    createCameraSystem,
    setUmbrella,
    resetPersonPose,
  };
})();
