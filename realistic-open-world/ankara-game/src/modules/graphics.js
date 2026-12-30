/* Ankara Gerçek Harita — Realistic 3D Open World
 * Module: Graphics (Procedural HDR PMREM, PBR Texture Suite, Shader Hooks, 4-Tier Quality)
 * Target: Three.js r128 (classic script, global THREE)
 * Exports: window.AnkaraModules.Graphics
 */
(function () {
  'use strict';

  const root = window;
  root.AnkaraModules = root.AnkaraModules || {};

  const T = root.THREE;
  if (!T) {
    console.warn('[Graphics] THREE not found on window.');
    return;
  }

  /* ================= CONSTANTS & STATE ================= */
  const QUALITY_NAMES = ['Düşük', 'Orta', 'Yüksek', 'Ultra'];
  const QUALITY_PRESETS = [
    { q: 0, name: 'Düşük',  pixelRatio: 0.9,  shadowSize: 0,    castShadow: false, hdr: false, envScale: 0.65, fogScale: 0.78, trafficScale: 0.45, pedScale: 0.40, treeScale: 0.45, tileRad: 1, frustum: 120, bias: -0.0008, normalBias: 0.55 },
    { q: 1, name: 'Orta',   pixelRatio: 1.15, shadowSize: 1024, castShadow: true,  hdr: false, envScale: 0.85, fogScale: 0.95, trafficScale: 0.72, pedScale: 0.68, treeScale: 0.75, tileRad: 1, frustum: 150, bias: -0.0006, normalBias: 0.42 },
    { q: 2, name: 'Yüksek', pixelRatio: 1.5,  shadowSize: 2048, castShadow: true,  hdr: true,  envScale: 1.05, fogScale: 1.12, trafficScale: 1.00, pedScale: 1.00, treeScale: 1.00, tileRad: 2, frustum: 195, bias: -0.00045, normalBias: 0.34 },
    { q: 3, name: 'Ultra',  pixelRatio: 2.0,  shadowSize: 4096, castShadow: true,  hdr: true,  envScale: 1.25, fogScale: 1.32, trafficScale: 1.25, pedScale: 1.25, treeScale: 1.30, tileRad: 2, frustum: 235, bias: -0.0003, normalBias: 0.28 },
  ];

  const AREA_BASE_COLORS = {
    1: 0x1e5c78, // water (override uses animated water mat)
    2: 0x587f44, // park
    3: 0x4b703a, // forest / wood
    4: 0x8d8a84, // plaza / square
    5: 0x9b9588, // pedestrian / paved
    6: 0xa49e8b, // residential / campus
    7: 0xb6aa76, // grass / meadow / steppe
    8: 0xa49e8f, // commercial / civic
    9: 0x7c8085, // industrial / parking
  };

  const sharedUniforms = {
    uNight:  { value: 0.0 },
    uWet:    { value: 0.0 },
    uSnow:   { value: 0.0 },
    uTime:   { value: 0.0 },
    uGolden: { value: 0.25 },
    uWind:   { value: 0.35 },
    uSunDir: { value: new T.Vector3(0.45, 0.55, 0.70).normalize() },
  };

  const state = {
    initialized: false,
    renderer: null,
    scene: null,
    pmrem: null,
    envRT: null,
    envBucket: '',
    envLastNight: -1,
    envLastRain: -1,
    envLastFog: -1,
    maxAniso: 8,
    quality: 2,
    envScale: 1.0,
    hdrSupported: null,
    composer: null,
    bloomPass: null,
    finalPass: null,
    camera: null,
    textures: {},
    materials: {},
    areaMaterials: {},
    wetList: [],
    envMaterials: [],
  };

  // Reusable scratch objects (zero per-frame allocations)
  const _tmpCol = new T.Color();
  const _snowCol = new T.Color(0xdce5f0);
  const _rainHazeCol = new T.Color(0x6e7d8e);
  const _nightHazeCol = new T.Color(0x0c1322);
  const _dayHazeCol = new T.Color(0xc8d8e8);
  const _tmpSunWorld = new T.Vector3();
  const _tmpCamFwd = new T.Vector3();
  const _tmpSunNDC = new T.Vector3();

  /* ================= HELPERS: PRNG, CANVAS, NOISE ================= */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  function mulberry32(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2i(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Seamless periodic 2D value noise over period (px, py)
  function tileNoise(u, v, px, py, seed) {
    const x = u * px;
    const y = v * py;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const ix0 = ((x0 % px) + px) % px;
    const iy0 = ((y0 % py) + py) % py;
    const ix1 = (ix0 + 1) % px;
    const iy1 = (iy0 + 1) % py;
    const a = hash2i(ix0, iy0, seed);
    const b = hash2i(ix1, iy0, seed);
    const c = hash2i(ix0, iy1, seed);
    const d = hash2i(ix1, iy1, seed);
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
  }

  function tileFbm(u, v, basePx, basePy, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let px = basePx;
    let py = basePy;
    for (let o = 0; o < octaves; o++) {
      sum += amp * tileNoise(u, v, px, py, seed + o * 31);
      norm += amp;
      amp *= 0.5;
      px *= 2;
      py *= 2;
    }
    return sum / norm;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function configureTex(tex, isColor, repeatX, repeatY, wrap) {
    if (wrap !== false) {
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
    }
    tex.anisotropy = state.maxAniso;
    tex.encoding = isColor ? T.sRGBEncoding : T.LinearEncoding;
    if (repeatX !== undefined && repeatY !== undefined) {
      tex.repeat.set(repeatX, repeatY);
    }
    tex.needsUpdate = true;
    return tex;
  }

  function canvasToTex(canvas, isColor, repeatX, repeatY) {
    return configureTex(new T.CanvasTexture(canvas), isColor, repeatX, repeatY, true);
  }

  /**
   * Convert a greyscale/height canvas into a seamlessly tiling tangent-space Normal Map
   * using a wrap-around 3x3 Sobel filter.
   */
  function heightToNormalTex(srcCanvas, strength) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const s = (strength === undefined ? 2.5 : strength) / 255.0;
    const srcCtx = srcCanvas.getContext('2d');
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    const dstCanvas = makeCanvas(w, h);
    const dstCtx = dstCanvas.getContext('2d');
    const dstImg = dstCtx.createImageData(w, h);
    const dst = dstImg.data;

    // Precompute luminance buffer (red/luma) for faster Sobel
    const hbuf = new Float32Array(w * h);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      hbuf[i] = srcData[p] * 0.299 + srcData[p + 1] * 0.587 + srcData[p + 2] * 0.114;
    }

    for (let y = 0; y < h; y++) {
      const ym = ((y - 1 + h) % h) * w;
      const y0 = y * w;
      const yp = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w;
        const xp = (x + 1) % w;

        const tl = hbuf[ym + xm];
        const t  = hbuf[ym + x];
        const tr = hbuf[ym + xp];
        const l  = hbuf[y0 + xm];
        const r  = hbuf[y0 + xp];
        const bl = hbuf[yp + xm];
        const b  = hbuf[yp + x];
        const br = hbuf[yp + xp];

        const dx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl);
        const dy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr);

        let nx = -dx * s;
        let ny = dy * s; // Canvas Y down -> Three.js UV V up
        let nz = 1.0;
        const inv = 1.0 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1.0);
        nx *= inv;
        ny *= inv;
        nz *= inv;

        const idx = (y0 + x) * 4;
        dst[idx]     = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
        dst[idx + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
        dst[idx + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
        dst[idx + 3] = 255;
      }
    }
    dstCtx.putImageData(dstImg, 0, 0);
    return configureTex(new T.CanvasTexture(dstCanvas), false, 1, 1, true);
  }

  function makeTriadCanvas(w, h) {
    return {
      a: makeCanvas(w, h), // albedo
      h: makeCanvas(w, h), // height -> normal
      r: makeCanvas(w, h), // roughness
    };
  }

  function setPixelRGBA(d, idx, r, g, b, a) {
    d[idx]     = clamp(r | 0, 0, 255);
    d[idx + 1] = clamp(g | 0, 0, 255);
    d[idx + 2] = clamp(b | 0, 0, 255);
    d[idx + 3] = a === undefined ? 255 : clamp(a | 0, 0, 255);
  }

  /* ================= 1. PROCEDURAL HDR ENVIRONMENT (PMREM) ================= */
  function buildEnvCanvas(bucket, w, h) {
    const c = makeCanvas(w || 512, h || 256);
    const g = c.getContext('2d');
    const W = c.width;
    const H = c.height;
    const rng = mulberry32(bucket === 'day' ? 101 : bucket === 'twilight' ? 202 : bucket === 'overcast' ? 303 : 404);

    // Sky-to-ground gradient
    const gr = g.createLinearGradient(0, 0, 0, H);
    if (bucket === 'day') {
      gr.addColorStop(0.00, '#16458c');
      gr.addColorStop(0.24, '#3e7cc2');
      gr.addColorStop(0.42, '#9ec4e8');
      gr.addColorStop(0.495, '#e2e9ef');
      gr.addColorStop(0.515, '#c4bdb0'); // Ankara valley horizon haze
      gr.addColorStop(0.58, '#877d6c');
      gr.addColorStop(0.76, '#62594a');
      gr.addColorStop(1.00, '#443d33');
    } else if (bucket === 'twilight') {
      gr.addColorStop(0.00, '#101d42');
      gr.addColorStop(0.22, '#303b6b');
      gr.addColorStop(0.38, '#916072');
      gr.addColorStop(0.47, '#ee8e48');
      gr.addColorStop(0.50, '#ffd48a');
      gr.addColorStop(0.525, '#684539');
      gr.addColorStop(0.66, '#392e29');
      gr.addColorStop(1.00, '#1d1816');
    } else if (bucket === 'overcast') {
      gr.addColorStop(0.00, '#4a5460');
      gr.addColorStop(0.25, '#6b7580');
      gr.addColorStop(0.45, '#96a0a9');
      gr.addColorStop(0.50, '#aeb6be');
      gr.addColorStop(0.53, '#6e7378');
      gr.addColorStop(0.68, '#4e5256');
      gr.addColorStop(1.00, '#36393d');
    } else {
      // night — rich deep indigo sky + warm Ankara sodium-vapor urban horizon (keeps glass & cars readable!)
      gr.addColorStop(0.00, '#060c1a');
      gr.addColorStop(0.24, '#0f1c36');
      gr.addColorStop(0.41, '#1d2d4a');
      gr.addColorStop(0.48, '#543c2f');
      gr.addColorStop(0.505, '#3b2c25');
      gr.addColorStop(0.62, '#1d1c26');
      gr.addColorStop(1.00, '#10121b');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // Subtle soft atmospheric clouds / haze bands
    if (bucket === 'day' || bucket === 'twilight' || bucket === 'overcast') {
      const cloudN = bucket === 'overcast' ? 42 : 24;
      for (let i = 0; i < cloudN; i++) {
        const cx = rng() * W;
        const cy = H * (0.14 + rng() * 0.33);
        const rx = 28 + rng() * 88;
        const ry = 5 + rng() * 16;
        const cg = g.createRadialGradient(cx, cy, 1, cx, cy, rx);
        if (bucket === 'day') {
          cg.addColorStop(0, 'rgba(255,253,248,0.28)');
          cg.addColorStop(1, 'rgba(255,253,248,0)');
        } else if (bucket === 'twilight') {
          cg.addColorStop(0, rng() < 0.6 ? 'rgba(255,175,105,0.26)' : 'rgba(130,90,120,0.22)');
          cg.addColorStop(1, 'rgba(255,140,80,0)');
        } else {
          cg.addColorStop(0, rng() < 0.5 ? 'rgba(210,218,226,0.24)' : 'rgba(70,78,88,0.20)');
          cg.addColorStop(1, 'rgba(140,148,158,0)');
        }
        g.save();
        g.translate(cx, cy);
        g.scale(1, ry / rx);
        g.fillStyle = cg;
        g.beginPath();
        g.arc(0, 0, rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // Sun / Moon bright specular disk + Mie halo (drives crisp car/glass/wet asphalt reflections!)
    if (bucket === 'day' || bucket === 'twilight') {
      const sx = W * (bucket === 'day' ? 0.34 : 0.28);
      const sy = H * (bucket === 'day' ? 0.22 : 0.44);
      const haloR = bucket === 'day' ? 92 : 120;
      const sg = g.createRadialGradient(sx, sy, 2, sx, sy, haloR);
      if (bucket === 'day') {
        sg.addColorStop(0.00, 'rgba(255,252,238,1.0)');
        sg.addColorStop(0.08, 'rgba(255,244,205,0.92)');
        sg.addColorStop(0.32, 'rgba(255,232,180,0.34)');
        sg.addColorStop(1.00, 'rgba(255,220,165,0.0)');
      } else {
        sg.addColorStop(0.00, 'rgba(255,242,205,1.0)');
        sg.addColorStop(0.10, 'rgba(255,180,95,0.88)');
        sg.addColorStop(0.42, 'rgba(255,125,58,0.36)');
        sg.addColorStop(1.00, 'rgba(240,90,45,0.0)');
      }
      g.fillStyle = sg;
      g.fillRect(0, 0, W, H);
    } else if (bucket === 'overcast') {
      const sx = W * 0.35;
      const sy = H * 0.24;
      const sg = g.createRadialGradient(sx, sy, 8, sx, sy, 130);
      sg.addColorStop(0, 'rgba(236,242,248,0.65)');
      sg.addColorStop(1, 'rgba(200,208,218,0)');
      g.fillStyle = sg;
      g.fillRect(0, 0, W, H);
    } else {
      // Cool moon + subtle Ankara night urban reflections
      const mx = W * 0.68;
      const my = H * 0.26;
      const mg = g.createRadialGradient(mx, my, 1, mx, my, 64);
      mg.addColorStop(0.00, 'rgba(235,244,255,0.98)');
      mg.addColorStop(0.10, 'rgba(180,204,245,0.48)');
      mg.addColorStop(1.00, 'rgba(90,120,180,0.0)');
      g.fillStyle = mg;
      g.fillRect(0, 0, W, H);

      // Subtle glowing city reflection band along the horizon (amazing on wet asphalt & car clearcoats!)
      for (let i = 0; i < 190; i++) {
        const lx = rng() * W;
        const ly = H * (0.485 + rng() * 0.055);
        const warm = rng() < 0.72;
        const r = 1.5 + rng() * 4.5;
        const alpha = 0.22 + rng() * 0.55;
        g.fillStyle = warm
          ? 'rgba(255,' + (165 + Math.floor(rng() * 55)) + ',' + (85 + Math.floor(rng() * 50)) + ',' + alpha.toFixed(2) + ')'
          : 'rgba(195,222,255,' + (alpha * 0.85).toFixed(2) + ')';
        g.fillRect(lx, ly, r * 1.4, Math.max(1.2, r * 0.55));
      }
      // Subtle starry zenith speckles
      for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(220,234,255,' + (0.25 + rng() * 0.55).toFixed(2) + ')';
        g.fillRect(rng() * W, rng() * H * 0.36, 1.2, 1.2);
      }
    }

    // Subtle distant Anatolian hills silhouette & urban bounce strip
    g.fillStyle = bucket === 'day' ? 'rgba(105,108,112,0.22)'
      : bucket === 'twilight' ? 'rgba(42,28,36,0.42)'
      : bucket === 'overcast' ? 'rgba(72,76,82,0.26)'
      : 'rgba(10,12,18,0.55)';
    g.beginPath();
    g.moveTo(0, H * 0.53);
    for (let x = 0; x <= W; x += 8) {
      const a = (x / W) * Math.PI * 2;
      const hill = Math.sin(a * 3 + 0.5) * 4 + Math.sin(a * 7 + 1.8) * 2.2 + Math.cos(a * 11) * 1.2;
      g.lineTo(x, H * 0.505 - hill);
    }
    g.lineTo(W, H * 0.56);
    g.lineTo(0, H * 0.56);
    g.closePath();
    g.fill();

    // Horizon city skylight bounce dots on twilight too
    if (bucket === 'twilight') {
      for (let i = 0; i < 110; i++) {
        g.fillStyle = 'rgba(255,200,118,' + (0.18 + rng() * 0.4).toFixed(2) + ')';
        g.fillRect(rng() * W, H * (0.492 + rng() * 0.03), 1.5 + rng() * 3, 1.5);
      }
    }

    return c;
  }

  function resolveEnvBucket(night, rain, fogAmount) {
    const n = clamp(night || 0, 0, 1);
    const r = clamp(rain || 0, 0, 1);
    const f = clamp(fogAmount || 0, 0, 1);
    if (n > 0.62) return 'night';
    if (r > 0.48 || f > 0.68) return 'overcast';
    if (n > 0.22) return 'twilight';
    return 'day';
  }

  /**
   * Updates scene.environment via PMREMGenerator ONLY when the lighting bucket changes.
   * Cleanly disposes previous WebGLRenderTarget to prevent GPU memory leaks.
   */
  function updateEnv(night, rain, fogAmount, force) {
    if (!state.renderer || !state.scene) return state.envBucket;
    const bucket = resolveEnvBucket(night, rain, fogAmount);
    if (!force && bucket === state.envBucket && state.envRT) {
      return bucket;
    }

    try {
      if (!state.pmrem) {
        if (typeof T.PMREMGenerator !== 'function') return '';
        state.pmrem = new T.PMREMGenerator(state.renderer);
        if (typeof state.pmrem.compileEquirectangularShader === 'function') {
          state.pmrem.compileEquirectangularShader();
        }
      }
      const envCanvas = buildEnvCanvas(bucket, 512, 256);
      const envTex = new T.CanvasTexture(envCanvas);
      envTex.mapping = T.EquirectangularReflectionMapping;
      envTex.encoding = T.sRGBEncoding;
      envTex.needsUpdate = true;

      const newRT = state.pmrem.fromEquirectangular(envTex);
      envTex.dispose();

      const oldRT = state.envRT;
      state.envRT = newRT;
      state.envBucket = bucket;
      state.envLastNight = clamp(night || 0, 0, 1);
      state.envLastRain = clamp(rain || 0, 0, 1);
      state.envLastFog = clamp(fogAmount || 0, 0, 1);

      state.scene.environment = newRT.texture;
      if (oldRT && typeof oldRT.dispose === 'function') {
        oldRT.dispose();
      }
    } catch (e) {
      console.warn('[Graphics] updateEnv failed:', e);
    }
    return bucket;
  }

  /* ================= 2. PROCEDURAL PBR TEXTURE SUITE ================= */

  // ---- Roads: road2, road4, roadPlain, normal, rough (512x1024 / 512x512 Ankara basalt asphalt) ----
  function generateRoadSet(variant) {
    const isPlain = variant === 'plain';
    const is4 = variant === 'road4';
    const W = 512;
    const H = isPlain ? 512 : 1024;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');

    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);
    const ad = aImg.data;
    const hd = hImg.data;
    const rd = rImg.data;

    const seed = is4 ? 17 : isPlain ? 29 : 11;
    // Longitudinal rubber-polished tire track centers in U
    const tracks = is4 ? [0.165, 0.325, 0.675, 0.835]
      : isPlain ? [0.30, 0.70]
      : [0.22, 0.36, 0.64, 0.78];

    // Precompute per-row crack offsets (primary tar seams + branching hairline micro-cracks)
    const crackU1 = new Float32Array(H);
    const crackU2 = new Float32Array(H);
    const hairU1 = new Float32Array(H);
    const hairU2 = new Float32Array(H);
    const TAU = Math.PI * 2;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      crackU1[y] = (is4 ? 0.39 : 0.61) + 0.045 * Math.sin(v * TAU * 2 + seed) + 0.016 * Math.sin(v * TAU * 5 + 1.3) + 0.006 * Math.cos(v * TAU * 11);
      crackU2[y] = (is4 ? 0.62 : 0.31) + 0.032 * Math.cos(v * TAU * 3 + seed * 0.7) + 0.011 * Math.sin(v * TAU * 7);
      // Organic branching hairline bitumen micro-cracks forking off main seams
      hairU1[y] = crackU1[y] + 0.075 * Math.sin(v * TAU * 4 + 0.8) + 0.022 * Math.cos(v * TAU * 9 + seed) + 0.007 * Math.sin(v * TAU * 19);
      hairU2[y] = crackU2[y] - 0.068 * Math.cos(v * TAU * 3 + 1.9) + 0.018 * Math.sin(v * TAU * 13 + 0.4);
    }

    const vFreqCoarse = isPlain ? 8 : 16;
    const vFreqMid = isPlain ? 32 : 64;
    const vFreqFine = isPlain ? 96 : 192;

    for (let y = 0; y < H; y++) {
      const v = y / H;
      const c1 = crackU1[y];
      const c2 = crackU2[y];
      const hc1 = hairU1[y];
      const hc2 = hairU2[y];
      const crossV1 = 0.28 + 0.05 * Math.sin(v * TAU * 2);
      const crossV2 = 0.72 + 0.04 * Math.cos(v * TAU * 3 + 0.9);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;

        // Multi-octave Ankara granite/basalt aggregate speckle (crisp coarse + medium + fine mineral chips)
        const coarse = tileFbm(u, v, 8, vFreqCoarse, 2, seed);
        const mid = tileNoise(u, v, 32, vFreqMid, seed + 7);
        const fine = tileNoise(u, v, 96, vFreqFine, seed + 23);
        const grit = hash2i(x, y, seed + 19);
        const chip2 = hash2i(x >> 1, y >> 1, seed + 43);
        const microPit = hash2i(x, y, seed + 71);
        // Realistic light quartz & dark basalt mineral aggregate chips with high micro-relief
        const stoneChip = grit > 0.91 ? 34 : (grit < 0.10 ? -24 : (grit - 0.5) * 26);
        const medChip = chip2 > 0.88 ? 19 : (chip2 < 0.13 ? -16 : (chip2 - 0.5) * 13);
        const pitDepth = microPit < 0.05 ? -22 : 0;

        // Tire track wear ruts (darker rubber-polished channels, distinct lower roughness 0.52-0.64)
        let wear = 0;
        for (let i = 0; i < tracks.length; i++) {
          const d = Math.abs(u - tracks[i]);
          if (d < 0.068) {
            const wgt = 1 - d / 0.068;
            const w2 = wgt * wgt;
            if (w2 > wear) wear = w2;
          }
        }

        // Subtle gutter dust & oil darkening along road edges (u < 0.08 and u > 0.92)
        const edgeDist = u < 0.5 ? u : 1.0 - u;
        const gutterDark = isPlain ? 0.0 : smoothstep(0.045, 0.0, edgeDist);
        const gutterDust = isPlain ? 0.0 : smoothstep(0.09, 0.020, edgeDist) * (0.38 + 0.62 * mid) * (1.0 - gutterDark * 0.72);

        // Center-lane dark engine oil-drip track + subtle intermittent oil stain spots
        let oil = 0;
        if (!isPlain) {
          const oilMod = 0.55 + 0.45 * tileNoise(u, v, 16, 48, seed + 61);
          const oilSpot = smoothstep(0.76, 0.95, tileNoise(u, v, 28, 84, seed + 83));
          if (is4) {
            const lCenter = smoothstep(0.044, 0.0, Math.abs(u - 0.245)) + smoothstep(0.044, 0.0, Math.abs(u - 0.755));
            oil = lCenter * (oilMod + oilSpot * 0.65);
          } else {
            const lCenter = smoothstep(0.048, 0.0, Math.abs(u - 0.29)) + smoothstep(0.048, 0.0, Math.abs(u - 0.71));
            oil = lCenter * (oilMod + oilSpot * 0.65);
          }
        }

        // Glossy black bitumen tar repair cracks + organic branching hairline micro-cracks
        const dCrack1 = Math.abs(u - c1);
        const dCrack2 = Math.abs(u - c2);
        const dHair1 = Math.abs(u - hc1);
        const dHair2 = Math.abs(u - hc2);
        const dCross1 = Math.abs(v - (crossV1 + 0.03 * Math.sin(u * TAU * 3 + seed))) * (isPlain ? 1.0 : 2.0);
        const dCross2 = Math.abs(v - (crossV2 + 0.024 * Math.cos(u * TAU * 4 + 1.1))) * (isPlain ? 1.0 : 2.0);
        const isTar1 = !isPlain && dCrack1 < 0.0054 && coarse > 0.40;
        const isTar2 = !isPlain && dCrack2 < 0.0040 && coarse > 0.54 && v > 0.14 && v < 0.80;
        const isTarCross = dCross1 < 0.0048 && mid > 0.50 && u > 0.14 && u < 0.86 && (isPlain || coarse > 0.50);
        const isHair1 = dHair1 < 0.0024 && coarse > 0.48 && mid > 0.36 && v > 0.18 && v < 0.72;
        const isHair2 = dHair2 < 0.0022 && coarse > 0.46 && fine > 0.34 && v > 0.32 && v < 0.88;
        const isHairCross = dCross2 < 0.0026 && mid > 0.44 && u > 0.18 && u < 0.82 && coarse > 0.44;
        const crack = (isTar1 || isTar2 || isTarCross) ? 1.0 : 0.0;
        const hairline = (isHair1 || isHair2 || isHairCross) ? 1.0 : 0.0;

        // Deep dark Ankara basalt asphalt base (#292b31 -> RGB ~41, 43, 49)
        const baseL = (coarse - 0.5) * 15 + (mid - 0.5) * 11 + (fine - 0.5) * 9
          + stoneChip * 0.50 + medChip * 0.40 + pitDepth * 0.25
          - wear * 11.0 - oil * 8.8 - gutterDark * 17.5 - crack * 22.0 - hairline * 14.0;

        // Slight mineral tint on light quartz / dark basalt stone chips
        const rr = 41 + baseL + gutterDust * 20 + (grit > 0.93 ? 6 : 0);
        const gg = 43 + baseL + gutterDust * 17 + (grit > 0.93 ? 4 : 0);
        const bb = 49 + baseL + gutterDust * 12 - (grit < 0.10 ? 2 : 0);

        // Height: strong multi-scale basalt aggregate relief + shallow tire rut + tar/hairline troughs
        const hVal = 134 + stoneChip * 1.48 + medChip * 1.24 + pitDepth + (fine - 0.5) * 24 + (mid - 0.5) * 16
          - wear * 13 - gutterDark * 18 - (crack > 0.5 ? 42 : 0) - (hairline > 0.5 ? 28 : 0);

        // Distinct roughness contrast:
        //   matte coarse aggregate: 0.86-0.96 (219-245)
        //   rubber-polished wheel tracks & center oil drip: 0.50-0.64 (128-163)
        //   glossy black bitumen tar cracks: 0.28-0.38 (72-97)
        let rVal = 234 + (grit - 0.5) * 20 + (mid - 0.5) * 14 - wear * 80 - oil * 28 - gutterDark * 16 + gutterDust * 15;
        if (crack > 0.5) {
          rVal = 82 + (grit - 0.5) * 16;
        } else if (hairline > 0.5) {
          rVal = 112 + (grit - 0.5) * 18;
        } else {
          rVal = clamp(rVal, 128, 248);
        }

        setPixelRGBA(ad, idx, rr, gg, bb, 255);
        setPixelRGBA(hd, idx, hVal, hVal, hVal, 255);
        setPixelRGBA(rd, idx, rVal, rVal, rVal, 255);
      }
    }

    // Crisp, weathered thermoplastic Turkish lane markings with realistically chipped/worn edges
    if (!isPlain) {
      const paintLine = (x0, x1, y0, y1, cr, cg, cb, alpha) => {
        const hSpan = Math.max(1, y1 - y0);
        for (let y = y0; y < y1; y++) {
          const yy = ((y % H) + H) % H;
          const vNorm = yy / H;
          const vEdgeRaw = Math.min(y - y0, y1 - 1 - y);
          // Organic jagged chipped paint ends & side borders
          const endChipJitter = (tileNoise(x0 / W, vNorm, 32, 96, seed + 149) - 0.5) * 5.0;
          const endFade = hSpan < H ? smoothstep(0, 5.5, vEdgeRaw + endChipJitter) : 1.0;
          for (let x = x0; x < x1; x++) {
            const xx = clamp(x, 0, W - 1);
            const uNorm = xx / W;
            const uEdgeRaw = Math.min(x - x0, x1 - 1 - x);
            const edgeNoise = tileNoise(uNorm, vNorm, 64, 160, seed + 157);
            const sideFade = smoothstep(0.0, 2.8, uEdgeRaw + (edgeNoise - 0.52) * 2.4);
            if (sideFade <= 0.05) continue;
            const micro = hash2i(xx, yy, seed + 101);
            const chipPatch = tileNoise(uNorm, vNorm, 48, 112, seed + 131);
            // Asphalt aggregate peeking through micro-chips + worn edge flaking
            const nearBorder = uEdgeRaw < 2.2 || (hSpan < H && vEdgeRaw < 5);
            if (micro < (nearBorder ? 0.24 : 0.095) || (chipPatch < (nearBorder ? 0.30 : 0.17) && micro < 0.52)) continue;
            // Tire-scuff bands darkening paint slightly in patches
            const scuff = smoothstep(0.64, 0.93, tileNoise(uNorm, vNorm, 12, 24, seed + 173));
            const wear = alpha * endFade * sideFade * (0.78 + 0.22 * micro) * (1.0 - scuff * 0.26);
            if (wear <= 0.04) continue;
            const idx = (yy * W + xx) * 4;
            const sr = cr - scuff * 40;
            const sg = cg - scuff * 38;
            const sb = cb - scuff * 32;
            ad[idx]     = Math.round(lerp(ad[idx], sr, wear));
            ad[idx + 1] = Math.round(lerp(ad[idx + 1], sg, wear));
            ad[idx + 2] = Math.round(lerp(ad[idx + 2], sb, wear));
            hd[idx] = hd[idx + 1] = hd[idx + 2] = clamp(hd[idx] + Math.round(24 * wear), 0, 255);
            rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.round(lerp(rd[idx], 156 + scuff * 30, wear));
          }
        }
      };

      // Solid crisp white outer edge lines (left & right)
      paintLine(12, 24, 0, H, 226, 225, 218, 0.94);
      paintLine(W - 24, W - 12, 0, H, 226, 225, 218, 0.94);

      if (is4) {
        // Double yellow Turkish boulevard center divider
        paintLine(W / 2 - 17, W / 2 - 6, 0, H, 234, 196, 62, 0.95);
        paintLine(W / 2 + 6, W / 2 + 17, 0, H, 234, 196, 62, 0.95);
        // Dashed white lane lines (two dashes per 1024 repeat)
        const lx1 = Math.round(W * 0.255);
        const lx2 = Math.round(W * 0.745);
        for (const baseY of [72, 584]) {
          paintLine(lx1 - 5, lx1 + 5, baseY, baseY + 296, 222, 222, 215, 0.91);
          paintLine(lx2 - 5, lx2 + 5, baseY, baseY + 296, 222, 222, 215, 0.91);
        }
      } else {
        // 2-lane dashed white center divider
        for (const baseY of [68, 580]) {
          paintLine(W / 2 - 7, W / 2 + 7, baseY, baseY + 308, 228, 226, 218, 0.93);
        }
      }
    }

    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.9),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // ---- Ankara Kaldırım (512x512 photorealistic seamless Kilit Parke Taşı / Andesite-Basalt pavers) ----
  function generateSidewalkSet() {
    const W = 512;
    const H = 512;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');

    // Deep recessed sandy mortar joint base with baked AO darkness
    ag.fillStyle = '#332e27';
    ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#0c0c0c';
    hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#f2f2f2'; // rough grainy mortar (~0.95)
    rg.fillRect(0, 0, W, H);

    // Interlocking Turkish kilit parke taşı courses (staggered notched blocks, seamless periodic wrap)
    const rows = 16;
    const cols = 8;
    const rw = W / cols;
    const rh = H / rows;

    function drawPaverPath(ctx, x, y, w, h, notch, inset) {
      const g = inset;
      ctx.beginPath();
      ctx.moveTo(x + g, y + g);
      ctx.lineTo(x + w * 0.30, y + g);
      ctx.lineTo(x + w * 0.37, y + g + notch);
      ctx.lineTo(x + w * 0.63, y + g + notch);
      ctx.lineTo(x + w * 0.70, y + g);
      ctx.lineTo(x + w - g, y + g);
      ctx.lineTo(x + w - g, y + h - g);
      ctx.lineTo(x + w * 0.70, y + h - g);
      ctx.lineTo(x + w * 0.63, y + h - g + notch);
      ctx.lineTo(x + w * 0.37, y + h - g + notch);
      ctx.lineTo(x + w * 0.30, y + h - g);
      ctx.lineTo(x + g, y + h - g);
      ctx.closePath();
    }

    // Authentic Ankara sidewalk palette: warm Ankara rose-andesite, cool basalt gray, weathered sandstone beige
    const paverColors = [
      [182, 152, 144], // warm Ankara rose-andesite (Ankara taşı!)
      [172, 146, 139], // deeper rose-andesite
      [152, 156, 161], // cool basalt gray
      [162, 165, 168], // weathered basalt slate
      [186, 177, 160], // weathered sandstone beige
      [176, 167, 151], // warm travertine-sandstone
      [168, 162, 154], // neutral granite concrete
      [144, 147, 152], // dark basalt accent stone
    ];

    for (let row = -1; row <= rows; row++) {
      const off = (row & 1) ? rw * 0.5 : 0;
      const notch = (row & 1) ? 4.8 : -4.8;
      for (let col = -1; col <= cols; col++) {
        const bx = col * rw + off;
        const by = row * rh;
        const seedR = ((row % rows) + rows) % rows;
        const seedC = ((col % cols) + cols) % cols;
        const h1 = hash2i(seedC, seedR, 55);
        const h2 = hash2i(seedC, seedR, 89);
        const h3 = hash2i(seedC, seedR, 131);
        const h4 = hash2i(seedC, seedR, 197);
        const h5 = hash2i(seedC, seedR, 263);
        const pc = paverColors[Math.floor(h1 * paverColors.length) % paverColors.length];
        const tone = 0.86 + h2 * 0.25;
        const r0 = clamp(Math.round(pc[0] * tone), 0, 255);
        const g0 = clamp(Math.round(pc[1] * tone), 0, 255);
        const b0 = clamp(Math.round(pc[2] * tone), 0, 255);

        // 1. Baked joint AO rim + subtle directional brightness tilt per stone so no two stones look identical
        drawPaverPath(ag, bx, by, rw, rh, notch, 1.5);
        ag.fillStyle = 'rgb(' + Math.round(r0 * 0.66) + ',' + Math.round(g0 * 0.66) + ',' + Math.round(b0 * 0.66) + ')';
        ag.fill();

        const tiltX = (h4 - 0.5) * 18;
        const tiltY = (h5 - 0.5) * 14;
        const sGrad = ag.createLinearGradient(bx + 2, by + 2, bx + rw - 2, by + rh - 2);
        sGrad.addColorStop(0.0, 'rgb(' + clamp(Math.round(r0 + 10 + tiltX), 0, 255) + ',' + clamp(Math.round(g0 + 9 + tiltX * 0.9), 0, 255) + ',' + clamp(Math.round(b0 + 8 + tiltX * 0.8), 0, 255) + ')');
        sGrad.addColorStop(0.5, 'rgb(' + r0 + ',' + g0 + ',' + b0 + ')');
        sGrad.addColorStop(1.0, 'rgb(' + clamp(Math.round(r0 - 11 + tiltY), 0, 255) + ',' + clamp(Math.round(g0 - 11 + tiltY * 0.9), 0, 255) + ',' + clamp(Math.round(b0 - 10 + tiltY * 0.8), 0, 255) + ')');

        drawPaverPath(ag, bx, by, rw, rh, notch, 2.8);
        ag.fillStyle = sGrad;
        ag.fill();

        // Crisp chamfer highlight rim along stone crown
        ag.strokeStyle = 'rgba(244,238,228,0.26)';
        ag.lineWidth = 1.3;
        ag.stroke();

        // Tiny authentic edge chips along paver borders
        if (h4 > 0.35) {
          const cx = bx + 6 + h5 * (rw - 12);
          const cy = (h3 > 0.5) ? (by + 2.6) : (by + rh - 2.6);
          ag.fillStyle = 'rgba(48,43,36,0.65)';
          ag.fillRect(cx, cy - 1.2, 2.2 + h2 * 2.4, 2.2);
          hg.fillStyle = '#383838';
          hg.fillRect(cx, cy - 1.2, 2.2 + h2 * 2.4, 2.2);
        }

        // 2. Multi-step chamfered height profile (deep mortar valley 12 -> outer bevel 88 -> mid chamfer 162 -> flat crown 202..248)
        drawPaverPath(hg, bx, by, rw, rh, notch, 1.5);
        hg.fillStyle = 'rgb(88,88,88)';
        hg.fill();

        drawPaverPath(hg, bx, by, rw, rh, notch, 2.6);
        hg.fillStyle = 'rgb(162,162,162)';
        hg.fill();

        drawPaverPath(hg, bx, by, rw, rh, notch, 3.8);
        const hvTop = clamp(Math.round(206 + h2 * 38), 192, 248);
        const hvTilt = Math.round((h4 - 0.5) * 18);
        const hGrad = hg.createLinearGradient(bx + 4, by + 4, bx + rw - 4, by + rh - 4);
        hGrad.addColorStop(0, 'rgb(' + clamp(hvTop + hvTilt, 185, 252) + ',' + clamp(hvTop + hvTilt, 185, 252) + ',' + clamp(hvTop + hvTilt, 185, 252) + ')');
        hGrad.addColorStop(1, 'rgb(' + clamp(hvTop - hvTilt, 185, 252) + ',' + clamp(hvTop - hvTilt, 185, 252) + ',' + clamp(hvTop - hvTilt, 185, 252) + ')');
        hg.fillStyle = hGrad;
        hg.fill();

        // 3. Roughness: pedestrian-worn slightly polished stone center (0.72-0.84) vs rough bevel & grainy mortar (0.90-0.95)
        drawPaverPath(rg, bx, by, rw, rh, notch, 1.8);
        rg.fillStyle = 'rgb(236,236,236)';
        rg.fill();

        drawPaverPath(rg, bx, by, rw, rh, notch, 3.2);
        const rEdge = clamp(Math.round(212 + h3 * 22), 202, 236); // ~0.80-0.92
        const rCenter = clamp(Math.round(184 + h3 * 20), 182, 212); // ~0.72-0.83
        const rGrad = rg.createRadialGradient(bx + rw * 0.5, by + rh * 0.5, 2, bx + rw * 0.5, by + rh * 0.5, rw * 0.52);
        rGrad.addColorStop(0, 'rgb(' + rCenter + ',' + rCenter + ',' + rCenter + ')');
        rGrad.addColorStop(1, 'rgb(' + rEdge + ',' + rEdge + ',' + rEdge + ')');
        rg.fillStyle = rGrad;
        rg.fill();
      }
    }

    // Pixel pass: mineral sand grit, baked joint AO, and faint organic moss/dust speckles tucked inside mortar seams
    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    const rImg = rg.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const hCur = hImg.data[idx];
        const gRand = hash2i(x, y, 147);
        const gNoise = (gRand - 0.5) * 22;
        const microSpeck = gRand > 0.94 ? 18 : (gRand < 0.06 ? -16 : 0);
        const grime = (tileFbm(u, v, 4, 4, 2, 163) - 0.5) * 18;

        // Mortar valley & bevel seam detection
        const inMortar = smoothstep(98, 28, hCur);
        const onBevel = smoothstep(186, 108, hCur) * (1.0 - inMortar);

        // Sand grit & faint organic moss/dust tucked inside recessed mortar joints
        let r = aImg.data[idx] + gNoise + microSpeck * 0.55 + grime;
        let g = aImg.data[idx + 1] + gNoise + microSpeck * 0.50 + grime;
        let b = aImg.data[idx + 2] + gNoise + microSpeck * 0.45 + grime * 0.85;

        // Subtle baked joint AO along stone chamfer transition
        if (onBevel > 0.01) {
          const aoMul = 1.0 - onBevel * 0.14;
          r *= aoMul; g *= aoMul; b *= aoMul;
        }
        if (inMortar > 0.05) {
          const sandGrain = (hash2i(x, y, 277) - 0.5) * 34;
          const dustMix = tileFbm(u, v, 8, 8, 2, 283);
          const mossPatch = smoothstep(0.66, 0.90, tileFbm(u, v, 6, 6, 2, 293));
          // Sandy mortar dust + faint olive moss speckles inside joints
          r = lerp(r, 86 + dustMix * 26 + sandGrain, inMortar * 0.52);
          g = lerp(g, 80 + dustMix * 24 + sandGrain, inMortar * 0.52);
          b = lerp(b, 67 + dustMix * 18 + sandGrain * 0.8, inMortar * 0.52);
          if (mossPatch > 0.05) {
            r = lerp(r, 64, mossPatch * inMortar * 0.55);
            g = lerp(g, 82, mossPatch * inMortar * 0.58);
            b = lerp(b, 48, mossPatch * inMortar * 0.55);
          }
        }

        aImg.data[idx]     = clamp(r, 0, 255);
        aImg.data[idx + 1] = clamp(g, 0, 255);
        aImg.data[idx + 2] = clamp(b, 0, 255);

        const hBump = gNoise * (inMortar > 0.3 ? 1.15 : 0.65) + microSpeck * 0.45;
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = clamp(hCur + hBump, 0, 255);

        const rVal = clamp(rImg.data[idx] + gNoise * 0.48 - grime * 0.35 + inMortar * 18, 182, 244); // 0.71..0.96
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rVal;
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 5.0),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  function generateCurbSet() {
    const W = 512;
    const H = 128;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');

    // Deep recessed granite mortar joint base
    ag.fillStyle = '#302d28'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#101010'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#f2f2f2'; rg.fillRect(0, 0, W, H);

    // 4 chamfered granite curbstone blocks (v=1 top canvas y=0 -> highlight, v=0 bottom canvas y=H -> gutter shadow)
    const blocks = 4;
    const bw = W / blocks;
    for (let i = 0; i < blocks; i++) {
      const h1 = hash2i(i, 3, 211);
      const h2 = hash2i(i, 7, 239);
      const tone = 0.88 + h1 * 0.21;
      const warm = (h2 - 0.5) * 12;
      const x = i * bw + 3.5;
      const w = bw - 7;

      // Vertical gradient: crisp top-edge chamfer highlight -> dressed granite face -> weathered gutter base shadow
      const bg = ag.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0.00, 'rgb(' + Math.round(220 * tone + warm) + ',' + Math.round(216 * tone + warm * 0.6) + ',' + Math.round(208 * tone) + ')');
      bg.addColorStop(0.14, 'rgb(' + Math.round(204 * tone + warm) + ',' + Math.round(200 * tone + warm * 0.6) + ',' + Math.round(192 * tone) + ')');
      bg.addColorStop(0.26, 'rgb(' + Math.round(176 * tone + warm) + ',' + Math.round(172 * tone + warm * 0.6) + ',' + Math.round(165 * tone) + ')');
      bg.addColorStop(0.74, 'rgb(' + Math.round(124 * tone) + ',' + Math.round(120 * tone) + ',' + Math.round(113 * tone) + ')');
      bg.addColorStop(1.00, 'rgb(' + Math.round(48 * tone) + ',' + Math.round(46 * tone) + ',' + Math.round(42 * tone) + ')');
      ag.fillStyle = bg;
      ag.fillRect(x, 1, w, H - 2);

      // Subtle side joint bevel shadow & top bevel sheen highlight line
      ag.fillStyle = 'rgba(255,252,245,0.30)';
      ag.fillRect(x + 3, 12, w - 6, 4);
      ag.fillStyle = 'rgba(32,30,26,0.32)';
      ag.fillRect(x, 1, 3, H - 2);
      ag.fillRect(x + w - 3, 1, 3, H - 2);

      // Crisp chamfered block height profile + deep V-bevel side joints
      const hgr = hg.createLinearGradient(0, 0, 0, H);
      hgr.addColorStop(0.00, '#b8b8b8');
      hgr.addColorStop(0.14, '#ffffff');
      hgr.addColorStop(0.28, '#e8e8e8');
      hgr.addColorStop(0.84, '#d2d2d2');
      hgr.addColorStop(1.00, '#6e6e6e');
      hg.fillStyle = hgr;
      hg.fillRect(x, 1, w, H - 2);
      hg.fillStyle = 'rgba(64,64,64,0.82)';
      hg.fillRect(x, 1, 4, H - 2);
      hg.fillRect(x + w - 4, 1, 4, H - 2);
      hg.fillStyle = 'rgba(130,130,130,0.65)';
      hg.fillRect(x + 4, 1, 2, H - 2);
      hg.fillRect(x + w - 6, 1, 2, H - 2);

      // Roughness: smoother worn top bevel, rougher weathered gutter base
      const rgr = rg.createLinearGradient(0, 0, 0, H);
      const rTop = Math.round(166 + h1 * 24);
      const rBot = Math.round(228 + h2 * 20);
      rgr.addColorStop(0.0, 'rgb(' + rTop + ',' + rTop + ',' + rTop + ')');
      rgr.addColorStop(0.3, 'rgb(' + (rTop + 20) + ',' + (rTop + 20) + ',' + (rTop + 20) + ')');
      rgr.addColorStop(1.0, 'rgb(' + rBot + ',' + rBot + ',' + rBot + ')');
      rg.fillStyle = rgr;
      rg.fillRect(x, 1, w, H - 2);
    }

    // Granite crystal speckle + bottom gutter grit/silt & subtle base lichen variation
    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    const rImg = rg.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      const baseGrimeMask = smoothstep(0.56, 0.96, v);
      const gutterGritMask = smoothstep(0.72, 0.98, v);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const g = hash2i(x, y, 223);
        const s = g > 0.93 ? 28 : (g < 0.08 ? -22 : (g - 0.5) * 26);
        const lichen = tileNoise(u, v, 12, 4, 251);
        const moss = baseGrimeMask * smoothstep(0.62, 0.92, lichen);
        // Sandy roadside gutter grit & micro-pebbles accumulated along bottom edge
        const gritNoise = hash2i(x, y, 269);
        const pebble = gutterGritMask * (gritNoise > 0.82 ? 1.0 : 0.0);
        const silt = gutterGritMask * (0.45 + 0.55 * tileNoise(u, v, 20, 6, 271));

        let rr = lerp(aImg.data[idx] + s, 72, moss * 0.45);
        let gg = lerp(aImg.data[idx + 1] + s, 78, moss * 0.45);
        let bb = lerp(aImg.data[idx + 2] + s, 60, moss * 0.45);
        if (gutterGritMask > 0.02) {
          rr = lerp(rr, 92 + (gritNoise - 0.5) * 42, silt * 0.58) + pebble * 24;
          gg = lerp(gg, 86 + (gritNoise - 0.5) * 38, silt * 0.58) + pebble * 21;
          bb = lerp(bb, 74 + (gritNoise - 0.5) * 32, silt * 0.58) + pebble * 16;
        }
        aImg.data[idx]     = clamp(rr, 0, 255);
        aImg.data[idx + 1] = clamp(gg, 0, 255);
        aImg.data[idx + 2] = clamp(bb, 0, 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = clamp(hImg.data[idx] + s * 0.72 + pebble * 36 - silt * 12, 0, 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = clamp(rImg.data[idx] + gutterGritMask * 22, 150, 250);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 3.9),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // ---- 5 Dedicated Road & Street PBR Texture Sets ----

  // 1. Weathered thermoplastic zebra crosswalk & stop-line paint
  function generateCrosswalkSet() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const macro = tileFbm(u, v, 6, 6, 2, 1301);
        const grain = hash2i(x, y, 1307);
        const coarse = tileNoise(u, v, 24, 24, 1319);
        // Tire scuff streaks running across the painted stripe
        const scuffBand = smoothstep(0.60, 0.92, tileNoise(u, v, 10, 3, 1327)) * (0.45 + 0.55 * coarse);
        // Aggregate grain bleed-through & micro-chipping near stripe edges
        const edgeDist = Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v));
        const edgeChip = smoothstep(0.06, 0.0, edgeDist) * (coarse > 0.42 ? 1.0 : 0.0);
        const microChip = (grain < 0.075 || (coarse < 0.16 && grain < 0.35)) ? 1.0 : 0.0;
        const chip = Math.max(edgeChip * 0.72, microChip * 0.65);

        // Off-white weathered thermoplastic paint (#e2e0d6) darkened by rubber scuffs & asphalt bleed
        const paintL = 224 + (macro - 0.5) * 16 + (grain - 0.5) * 14 - scuffBand * 56;
        const r = lerp(paintL, 48 + (grain - 0.5) * 16, chip);
        const g = lerp(paintL - 1, 50 + (grain - 0.5) * 16, chip);
        const b = lerp(paintL - 7, 55 + (grain - 0.5) * 16, chip);
        setPixelRGBA(aImg.data, idx, r, g, b);

        // Thick thermoplastic paint sits slightly proud above chipped asphalt aggregate
        const hv = lerp(178 + (grain - 0.5) * 26 + (coarse - 0.5) * 14 - scuffBand * 16, 112 + (grain - 0.5) * 24, chip);
        setPixelRGBA(hImg.data, idx, hv, hv, hv);
        // Semi-matte thermoplastic (0.62) vs rough exposed aggregate (0.90) & rubber scuff
        const rv = clamp(lerp(158 + (grain - 0.5) * 18 + scuffBand * 28, 232, chip), 128, 246);
        setPixelRGBA(rImg.data, idx, rv, rv, rv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);
    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.2),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // 2. Boulevard median top-cap concrete/granite block paving
  function generateMedianSet() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');

    ag.fillStyle = '#4a4740'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#202020'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#efefef'; rg.fillRect(0, 0, W, H);

    // Side granite border kerbs (left & right 24px) + central stone cap slabs
    const rows = 8;
    const rh = H / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const h1 = hash2i(1, r, 1409);
      const h2 = hash2i(2, r, 1423);
      // Left & right raised border curb caps
      for (const bx of [2, W - 34]) {
        const tone = 0.90 + hash2i(bx, r, 1427) * 0.16;
        ag.fillStyle = 'rgb(' + Math.round(192 * tone) + ',' + Math.round(188 * tone) + ',' + Math.round(180 * tone) + ')';
        ag.fillRect(bx, y + 2, 32, rh - 4);
        hg.fillStyle = '#e8e8e8'; hg.fillRect(bx, y + 2, 32, rh - 4);
        rg.fillStyle = '#c2c2c2'; rg.fillRect(bx, y + 2, 32, rh - 4);
      }
      // Inner staggered granite/concrete median cap pavers
      const off = (r & 1) ? 30 : 0;
      const innerX = 36, innerW = W - 72;
      const splitX = innerX + innerW * 0.5 + (off - 15);
      const segs = [[innerX + 2, splitX - innerX - 4], [splitX + 2, innerX + innerW - splitX - 4]];
      for (let si = 0; si < segs.length; si++) {
        const hv = si === 0 ? h1 : h2;
        const tone = 0.88 + hv * 0.20;
        ag.fillStyle = 'rgb(' + Math.round(168 * tone) + ',' + Math.round(163 * tone) + ',' + Math.round(154 * tone) + ')';
        ag.fillRect(segs[si][0], y + 2, segs[si][1], rh - 4);
        const hVal = Math.round(185 + hv * 36);
        hg.fillStyle = 'rgb(' + hVal + ',' + hVal + ',' + hVal + ')';
        hg.fillRect(segs[si][0], y + 2, segs[si][1], rh - 4);
        const rVal = Math.round(202 + hv * 28);
        rg.fillStyle = 'rgb(' + rVal + ',' + rVal + ',' + rVal + ')';
        rg.fillRect(segs[si][0], y + 2, segs[si][1], rh - 4);
      }
    }

    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) * 4;
        const g = (hash2i(x, y, 1433) - 0.5) * 20;
        const grime = (tileFbm(x / W, y / H, 4, 4, 2, 1439) - 0.5) * 16;
        aImg.data[idx]     = clamp(aImg.data[idx] + g + grime, 0, 255);
        aImg.data[idx + 1] = clamp(aImg.data[idx + 1] + g + grime, 0, 255);
        aImg.data[idx + 2] = clamp(aImg.data[idx + 2] + g + grime * 0.9, 0, 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = clamp(hImg.data[idx] + g * 0.6, 0, 255);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 3.2),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // 3. Weathered poured formwork bridge deck & barrier concrete
  function generateBridgeDeckSet() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      const hSeam = (y % 64 < 2);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const vSeam = (x % 128 < 2);
        const macro = tileFbm(u, v, 5, 5, 3, 1511);
        const fine = hash2i(x, y, 1523);
        // Vertical rain-streak weathering descending from panel joints
        const streakNoise = tileNoise(u, v * 0.25, 28, 2, 1531);
        const rainStreak = smoothstep(0.55, 0.95, streakNoise) * smoothstep(0.0, 0.65, v) * 24;
        // Subtle formwork tie-rod dimples
        const tx = ((x + 32) % 64) - 32;
        const ty = ((y + 32) % 64) - 32;
        const tieDist = Math.hypot(tx, ty);
        const tieHole = tieDist < 3.5 ? smoothstep(3.5, 1.2, tieDist) : 0.0;

        const base = 162 + (macro - 0.5) * 26 + (fine - 0.5) * 16 - rainStreak - (hSeam || vSeam ? 26 : 0) - tieHole * 38;
        setPixelRGBA(aImg.data, idx, base, base - 1, base - 5);
        const hv = 152 + (macro - 0.5) * 22 + (fine - 0.5) * 24 - (hSeam || vSeam ? 58 : 0) - tieHole * 72;
        setPixelRGBA(hImg.data, idx, hv, hv, hv);
        const rv = clamp(214 + (macro - 0.5) * 24 + (fine - 0.5) * 14 + rainStreak * 0.6, 175, 248);
        setPixelRGBA(rImg.data, idx, rv, rv, rv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);
    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.8),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // 4. Authentic Ankara Yellow Tactile Blind-Paving (Hissedilebilir Sarı Yürüme Yüzeyi)
  function generateTactileYellowSet() {
    const W = 128, H = 128;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);

    // 4 parallel raised directional guide bars along V with crisp beveled tile joints
    const bars = 4;
    const cellW = W / bars;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      const jointV = Math.min(v, 1.0 - v);
      const endMask = smoothstep(0.035, 0.095, jointV);
      const isTileJoint = (y < 2 || y >= H - 2);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const isSideJoint = (x < 2 || x >= W - 2);
        const bx = ((x % cellW) / cellW) - 0.5; // -0.5..0.5 across each rib pitch
        const ribDist = Math.abs(bx);
        // Raised trapezoid/rounded tactile rib profile
        const rib = smoothstep(0.32, 0.14, ribDist) * endMask;
        const grain = (hash2i(x, y, 1601) - 0.5) * 14;
        const wear = tileFbm(u, v, 4, 4, 2, 1609);

        // Weathered Ankara tactile yellow (#e5b818), slightly dirtier in recessed valleys
        let r = lerp(188, 232, rib) + (wear - 0.5) * 16 + grain;
        let g = lerp(146, 186, rib) + (wear - 0.5) * 14 + grain * 0.85;
        let b = lerp(24,  28,  rib) + (wear - 0.5) * 10 + grain * 0.5;
        if (isTileJoint || isSideJoint) { r *= 0.42; g *= 0.42; b *= 0.45; }
        setPixelRGBA(aImg.data, idx, r, g, b);

        // Strong crisp relief height for Sobel normal (strength: 4.5)
        let hv = 62 + rib * 184 + grain * 0.5;
        if (isTileJoint || isSideJoint) hv = 16;
        setPixelRGBA(hImg.data, idx, hv, hv, hv);

        // Smoother foot-polished rib crowns (~0.56), dustier rougher valleys (~0.88)
        const rv = clamp(lerp(224, 144, rib) + grain * 0.6, 120, 245);
        setPixelRGBA(rImg.data, idx, rv, rv, rv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);
    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 4.5),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // 5. 512x512 2x2 RGBA Road Decal Atlas (Manhole, Storm Drain, Asphalt Patch, Lane Arrow)
  // Remember CanvasTexture flipY=true:
  //   Top-Left  (0..256,   0..256)   -> UV (0..0.5,   0.5..1.0) : Quadrant (0,0) Cast-Iron ASKİ/ANKARA Manhole Cover
  //   Top-Right (256..512, 0..256)   -> UV (0.5..1.0, 0.5..1.0) : Quadrant (1,0) Roadside Storm Drain Grate
  //   Bot-Left  (0..256,   256..512) -> UV (0..0.5,   0..0.5)   : Quadrant (0,1) Bitumen Asphalt Repair Patch
  //   Bot-Right (256..512, 256..512) -> UV (0.5..1.0, 0..0.5)   : Quadrant (1,1) Painted Thermoplastic Lane Arrow
  function generateRoadDecalAtlas() {
    const W = 512, H = 512;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');

    ag.clearRect(0, 0, W, H);
    hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#d8d8d8'; rg.fillRect(0, 0, W, H);

    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    const rImg = rg.getImageData(0, 0, W, H);
    const ad = aImg.data, hd = hImg.data, rd = rImg.data;
    const TAU = Math.PI * 2;

    // --- Quadrant (0,0) Top-Left: Cast-iron Ankara Manhole Cover (ASKİ / ANKARA rögar kapağı) ---
    {
      const cx = 128, cy = 128;
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > 118) continue;
          const idx = (y * W + x) * 4;
          const g = hash2i(x, y, 1701);
          const ang = Math.atan2(dy, dx);

          if (dist > 96) {
            // Feathered dark asphalt collar ring around cast-iron frame
            const alpha = smoothstep(118, 98, dist) * (0.78 + 0.22 * g);
            const l = 34 + (g - 0.5) * 16;
            setPixelRGBA(ad, idx, l, l + 1, l + 4, Math.round(alpha * 255));
            setPixelRGBA(hd, idx, 118 + (g - 0.5) * 18, 118 + (g - 0.5) * 18, 118 + (g - 0.5) * 18);
            setPixelRGBA(rd, idx, 210, 210, 210);
          } else {
            // Outer heavy cast-iron seating collar (82..96) & inner waffle-grip cover (0..82)
            const isRim = dist > 83;
            const isGap = dist > 80 && dist <= 83.5;
            const ring1 = Math.abs(dist - 62) < 2.2;
            const ring2 = Math.abs(dist - 38) < 2.2;
            // Concentric radial waffle grip lugs
            const spoke1 = dist > 38 && dist < 80 && (Math.abs(Math.sin(ang * 12)) < 0.22);
            const spoke2 = dist > 18 && dist < 62 && (Math.abs(Math.sin(ang * 8)) < 0.24);
            const waffle = (ring1 || ring2 || spoke1 || spoke2) && !isRim && !isGap;
            // Two small recessed pry/keyhole slots
            const isSlot = (Math.abs(dx) > 68 && Math.abs(dx) < 77 && Math.abs(dy) < 5);

            // Cast iron dark gunmetal with subtle warm rust patina
            const rust = smoothstep(0.62, 0.92, tileNoise(x / 128, y / 128, 6, 6, 1709));
            let rr = 64 + (g - 0.5) * 14 + rust * 22;
            let gg = 66 + (g - 0.5) * 14 + rust * 10;
            let bb = 72 + (g - 0.5) * 14 - rust * 4;
            let hv = 152 + (g - 0.5) * 14;
            let rv = 148 + rust * 48;

            if (isRim) { rr += 12; gg += 12; bb += 12; hv = 178; rv = 132; }
            if (waffle) { rr += 16; gg += 16; bb += 17; hv = 212; rv = 118; }
            if (isGap || isSlot) { rr = 22; gg = 22; bb = 24; hv = 42; rv = 235; }

            setPixelRGBA(ad, idx, rr, gg, bb, 255);
            setPixelRGBA(hd, idx, hv, hv, hv);
            setPixelRGBA(rd, idx, rv, rv, rv);
          }
        }
      }
    }

    // --- Quadrant (1,0) Top-Right: Roadside Storm Drain Grate (Yağmur Suyu Izgarası) ---
    {
      const ox = 256, oy = 0;
      for (let ly = 16; ly < 240; ly++) {
        for (let lx = 24; lx < 232; lx++) {
          const x = ox + lx, y = oy + ly;
          const idx = (y * W + x) * 4;
          const g = hash2i(x, y, 1733);
          const inFrame = (lx < 42 || lx > 214 || ly < 32 || ly > 224);
          const inConcrete = (lx < 32 || lx > 224 || ly < 24 || ly > 232);

          if (inConcrete) {
            const edge = Math.min(Math.min(lx - 24, 232 - lx), Math.min(ly - 16, 240 - ly));
            const alpha = smoothstep(0, 6, edge);
            const c = 112 + (g - 0.5) * 22;
            setPixelRGBA(ad, idx, c, c - 2, c - 6, Math.round(alpha * 255));
            setPixelRGBA(hd, idx, 146 + (g - 0.5) * 16, 146 + (g - 0.5) * 16, 146 + (g - 0.5) * 16);
            setPixelRGBA(rd, idx, 218, 218, 218);
          } else if (inFrame) {
            // Heavy cast-iron perimeter frame
            const l = 58 + (g - 0.5) * 14;
            setPixelRGBA(ad, idx, l + 4, l + 2, l + 4, 255);
            setPixelRGBA(hd, idx, 186, 186, 186);
            setPixelRGBA(rd, idx, 138, 138, 138);
          } else {
            // Dark recessed storm drain slots separated by heavy iron crossbars
            const barY = ((ly - 32) % 24) < 8;
            const centerSpine = Math.abs(lx - 128) < 7;
            if (barY || centerSpine) {
              const rust = g > 0.72 ? 12 : 0;
              const l = 66 + (g - 0.5) * 14;
              setPixelRGBA(ad, idx, l + rust, l + rust * 0.4, l + 3, 255);
              setPixelRGBA(hd, idx, 198, 198, 198);
              setPixelRGBA(rd, idx, 128, 128, 128);
            } else {
              // Deep dark recessed culvert void
              setPixelRGBA(ad, idx, 14, 15, 18, 255);
              setPixelRGBA(hd, idx, 18, 18, 18);
              setPixelRGBA(rd, idx, 248, 248, 248);
            }
          }
        }
      }
    }

    // --- Quadrant (0,1) Bot-Left: Bitumen Asphalt Repair Patch (Asfalt Yama) ---
    {
      const ox = 0, oy = 256;
      for (let ly = 8; ly < 248; ly++) {
        for (let lx = 8; lx < 248; lx++) {
          const x = ox + lx, y = oy + ly;
          const u = (lx - 128) / 112;
          const v = (ly - 128) / 112;
          // Organic slightly rounded rectangular patch shape with noisy edge
          const wobble = (tileNoise(lx / 256, ly / 256, 6, 6, 1759) - 0.5) * 0.16;
          const sqDist = Math.max(Math.abs(u), Math.abs(v)) + 0.18 * Math.hypot(u, v) + wobble;
          if (sqDist > 1.04) continue;

          const idx = (y * W + x) * 4;
          const g = hash2i(x, y, 1777);
          const agg = tileNoise(lx / 256, ly / 256, 36, 36, 1783);
          const alpha = smoothstep(1.04, 0.94, sqDist);
          // Dark glossy sealed bitumen tar perimeter tape
          const tarRim = smoothstep(0.84, 0.92, sqDist) * smoothstep(1.03, 0.95, sqDist);

          let rr = 30 + (agg - 0.5) * 14 + (g - 0.5) * 16;
          let gg = 32 + (agg - 0.5) * 14 + (g - 0.5) * 16;
          let bb = 37 + (agg - 0.5) * 14 + (g - 0.5) * 16;
          let hv = 148 + (g - 0.5) * 24 + (agg - 0.5) * 16;
          let rv = 204 + (g - 0.5) * 22;

          if (tarRim > 0.05) {
            rr = lerp(rr, 15, tarRim * 0.85);
            gg = lerp(gg, 16, tarRim * 0.85);
            bb = lerp(bb, 19, tarRim * 0.85);
            hv = lerp(hv, 172, tarRim);
            rv = lerp(rv, 82, tarRim * 0.92); // glossy sealed bitumen edge!
          }
          setPixelRGBA(ad, idx, rr, gg, bb, Math.round(alpha * 255));
          setPixelRGBA(hd, idx, hv, hv, hv);
          setPixelRGBA(rd, idx, rv, rv, rv);
        }
      }
    }

    // --- Quadrant (1,1) Bot-Right: Painted Thermoplastic Lane Arrow (Düz Yön Oku) ---
    // Arrow points UP in canvas (ly: 236 -> 20) which maps to +V (forward along lane!)
    {
      const ox = 256, oy = 256;
      for (let ly = 16; ly < 242; ly++) {
        for (let lx = 24; lx < 232; lx++) {
          const dx = Math.abs(lx - 128);
          let inside = false;
          // Crisp Turkish road-standard straight arrow head + shaft
          if (ly >= 22 && ly < 114) {
            const halfW = ((ly - 22) / 92) * 66;
            if (dx <= halfW) inside = true;
          } else if (ly >= 114 && ly <= 236) {
            if (dx <= 20) inside = true;
          }
          if (!inside) continue;

          const x = ox + lx, y = oy + ly;
          const idx = (y * W + x) * 4;
          const g = hash2i(x, y, 1811);
          const chip = tileNoise(lx / 256, ly / 256, 28, 28, 1823);
          // Micro-chipping & tire-scuff wear so arrow looks bonded to asphalt
          if (g < 0.07 || (chip < 0.14 && g < 0.42)) continue;
          const scuff = smoothstep(0.60, 0.92, tileNoise(lx / 256, ly / 256, 6, 14, 1831));
          const l = 228 + (g - 0.5) * 14 - scuff * 48;
          const alpha = (0.86 + 0.14 * g) * (1.0 - scuff * 0.18);

          setPixelRGBA(ad, idx, l, l - 1, l - 6, Math.round(alpha * 255));
          setPixelRGBA(hd, idx, 168 + (g - 0.5) * 18, 168 + (g - 0.5) * 18, 168 + (g - 0.5) * 18);
          setPixelRGBA(rd, idx, 158 + scuff * 32, 158 + scuff * 32, 158 + scuff * 32);
        }
      }
    }

    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    // Subtle crisp embossed "ASKİ / ANKARA" typography inside manhole center
    ag.save();
    ag.fillStyle = 'rgba(135,138,144,0.72)';
    ag.font = 'bold 16px system-ui, sans-serif';
    ag.textAlign = 'center';
    ag.textBaseline = 'middle';
    ag.fillText('ASKİ', 128, 118);
    ag.font = 'bold 11px system-ui, sans-serif';
    ag.fillText('ANKARA', 128, 137);
    ag.restore();

    const mapTex = configureTex(new T.CanvasTexture(tri.a), true, 1, 1, false);
    const normTex = heightToNormalTex(tri.h, 3.0);
    normTex.wrapS = normTex.wrapT = T.ClampToEdgeWrapping;
    const roughTex = configureTex(new T.CanvasTexture(tri.r), false, 1, 1, false);
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  }

  // ---- Architectural Building Facade PBR Sets (1 UV tile = ~4m × 3.4m = 1 bay × 1 story) ----
  // NOTE: Keep bottom-left corner (0..12, 244..256) solid wall color & black emissive so legacy flat roof UVs (0.02, 0.02) stay clean!

  function generateFacadeModern() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const mc = makeCanvas(W, H); // metalness map
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');
    const mg = mc.getContext('2d');

    // Spandrel/mullion base
    ag.fillStyle = '#68798a'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#d8d8d8'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#5a5a5a'; rg.fillRect(0, 0, W, H);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);
    mg.fillStyle = '#c4c4c4'; mg.fillRect(0, 0, W, H);

    // Top & bottom aluminum spandrel floor slab panels
    const spandrelTop = 34;
    const spandrelBot = 42;
    const sg = ag.createLinearGradient(0, 0, 0, spandrelTop);
    sg.addColorStop(0, '#445360'); sg.addColorStop(1, '#2f3d49');
    ag.fillStyle = sg; ag.fillRect(0, 0, W, spandrelTop);
    const sgb = ag.createLinearGradient(0, H - spandrelBot, 0, H);
    sgb.addColorStop(0, '#2c3944'); sgb.addColorStop(1, '#44525e');
    ag.fillStyle = sgb; ag.fillRect(0, H - spandrelBot, W, spandrelBot);

    // Subtle louver lines on spandrel
    ag.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 6; y < spandrelTop - 4; y += 6) ag.fillRect(0, y, W, 2);
    for (let y = H - spandrelBot + 6; y < H - 4; y += 6) ag.fillRect(0, y, W, 2);
    hg.fillStyle = '#b4b4b4';
    hg.fillRect(0, 0, W, spandrelTop);
    hg.fillRect(0, H - spandrelBot, W, spandrelBot);
    rg.fillStyle = '#707070';
    rg.fillRect(0, 0, W, spandrelTop);
    rg.fillRect(0, H - spandrelBot, W, spandrelBot);
    mg.fillStyle = '#9c9c9c';
    mg.fillRect(0, 0, W, spandrelTop);
    mg.fillRect(0, H - spandrelBot, W, spandrelBot);

    // 4 vertical glass curtain-wall panes
    const panes = 4;
    const mW = 8;
    const cellW = W / panes;
    const gy0 = spandrelTop + 4;
    const gy1 = H - spandrelBot - 4;
    const gh = gy1 - gy0;
    for (let i = 0; i < panes; i++) {
      const px = i * cellW + mW * 0.5;
      const pw = cellW - mW;
      const hv = hash2i(i, 1, 307);

      // Sleek dark blue-teal architectural glass with interior vertical tone shift
      const gg = ag.createLinearGradient(px, gy0, px, gy1);
      const tShift = Math.round((hv - 0.5) * 14);
      gg.addColorStop(0.0, 'rgb(' + (32 + tShift) + ',' + (62 + tShift) + ',' + (88 + tShift) + ')');
      gg.addColorStop(0.45, 'rgb(' + (22 + tShift) + ',' + (48 + tShift) + ',' + (70 + tShift) + ')');
      gg.addColorStop(1.0, 'rgb(' + (16 + tShift) + ',' + (32 + tShift) + ',' + (48 + tShift) + ')');
      ag.fillStyle = gg;
      ag.fillRect(px, gy0, pw, gh);

      // Diagonal reflection sheen + subtle venetian blinds on top third
      ag.fillStyle = 'rgba(180,218,245,0.11)';
      ag.beginPath();
      ag.moveTo(px, gy0);
      ag.lineTo(px + pw * 0.65, gy0);
      ag.lineTo(px, gy0 + gh * 0.55);
      ag.closePath();
      ag.fill();

      if (hv > 0.45) {
        ag.fillStyle = 'rgba(140,158,175,0.18)';
        for (let by = gy0 + 4; by < gy0 + gh * 0.36; by += 5) ag.fillRect(px + 2, by, pw - 4, 2);
      }
      // Subtle desk horizon silhouette near bottom of pane
      ag.fillStyle = 'rgba(8,14,20,0.28)';
      ag.fillRect(px + 4, gy1 - 24, pw - 8, 24);

      // Recessed ultra-smooth reflective glass
      hg.fillStyle = '#525252';
      hg.fillRect(px, gy0, pw, gh);
      rg.fillStyle = 'rgb(' + Math.round(24 + hv * 16) + ',' + Math.round(24 + hv * 16) + ',' + Math.round(24 + hv * 16) + ')';
      rg.fillRect(px, gy0, pw, gh);
      mg.fillStyle = '#5e5e5e';
      mg.fillRect(px, gy0, pw, gh);

      // Bright anodized metallic vertical mullion highlight
      ag.fillStyle = '#8b99a6';
      ag.fillRect(i * cellW - 1, 0, 2, H);
      hg.fillStyle = '#f8f8f8';
      hg.fillRect(i * cellW - 2, 0, 4, H);

      // Crisp modern interior ceiling light + desk bay emissive
      const egr = eg.createLinearGradient(px, gy0, px, gy1);
      egr.addColorStop(0.00, '#ffffff');
      egr.addColorStop(0.22, '#dde8f5');
      egr.addColorStop(0.72, '#8da0b8');
      egr.addColorStop(1.00, '#384658');
      eg.fillStyle = egr;
      eg.fillRect(px + 2, gy0 + 2, pw - 4, gh - 4);
      // Ceiling luminaire strip
      eg.fillStyle = '#ffffff';
      eg.fillRect(px + 8, gy0 + 10, pw - 16, 8);
      if (hv > 0.45) {
        eg.fillStyle = 'rgba(0,0,0,0.45)';
        for (let by = gy0 + 4; by < gy0 + gh * 0.36; by += 5) eg.fillRect(px + 2, by, pw - 4, 2);
      }
      // Subtle floor mullion divider mid-height
      eg.fillStyle = '#000000';
      eg.fillRect(px, gy0 + gh * 0.62, pw, 3);
      ag.fillStyle = '#62707d';
      ag.fillRect(px, gy0 + gh * 0.62, pw, 3);
      hg.fillStyle = '#dadada';
      hg.fillRect(px, gy0 + gh * 0.62, pw, 3);
    }

    // Crisp horizontal top/bottom anodized trim bars
    ag.fillStyle = '#9aa6b2';
    ag.fillRect(0, spandrelTop - 2, W, 5);
    ag.fillRect(0, H - spandrelBot - 3, W, 5);
    hg.fillStyle = '#ffffff';
    hg.fillRect(0, spandrelTop - 2, W, 5);
    hg.fillRect(0, H - spandrelBot - 3, W, 5);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.2),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
      metalnessMap: canvasToTex(mc, false, 1, 1),
    };
  }

  function generateFacadeApartman() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');

    // Warm neutral Ankara travertine plaster base (tinted further by vertexColors!)
    ag.fillStyle = '#ebe6dc'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#c8c8c8'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#e0e0e0'; rg.fillRect(0, 0, W, H);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);

    // Fine seamless plaster/travertine trowel grain
    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const st = (tileFbm(u, v, 8, 8, 2, 401) - 0.5) * 18;
        const gr = (hash2i(x, y, 409) - 0.5) * 10;
        const band = Math.sin(v * Math.PI * 16) * 2.5;
        aImg.data[idx]     = clamp(aImg.data[idx] + st + gr + band, 0, 255);
        aImg.data[idx + 1] = clamp(aImg.data[idx + 1] + st + gr + band, 0, 255);
        aImg.data[idx + 2] = clamp(aImg.data[idx + 2] + st + gr + band * 0.8, 0, 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = clamp(hImg.data[idx] + st * 0.8 + gr, 0, 255);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);

    // Top cornice & bottom floor slab band
    ag.fillStyle = '#d4cec2'; ag.fillRect(0, 0, W, 16);
    ag.fillStyle = '#a8a296'; ag.fillRect(0, 14, W, 4);
    ag.fillStyle = '#d8d2c6'; ag.fillRect(0, H - 22, W, 22);
    ag.fillStyle = '#9c968a'; ag.fillRect(0, H - 24, W, 3);
    hg.fillStyle = '#e8e8e8'; hg.fillRect(0, 0, W, 16); hg.fillRect(0, H - 22, W, 22);
    hg.fillStyle = '#888888'; hg.fillRect(0, 16, W, 3); hg.fillRect(0, H - 25, W, 3);

    // Subtle rain drip weathering under sill line
    const dw = ag.createLinearGradient(0, 166, 0, 214);
    dw.addColorStop(0, 'rgba(90,82,70,0.22)');
    dw.addColorStop(1, 'rgba(90,82,70,0.0)');
    ag.fillStyle = dw;
    ag.fillRect(28, 166, 114, 48);

    // Helper: draw realistic double-casement PVC/aluminum Ankara apartment window
    const drawWindow = (wx, wy, ww, wh, hasCurtain) => {
      // Recessed wall reveal shadow
      ag.fillStyle = '#b4aea2';
      ag.fillRect(wx - 6, wy - 6, ww + 12, wh + 10);
      ag.fillStyle = '#757068';
      ag.fillRect(wx - 4, wy - 4, ww + 8, 5);
      ag.fillRect(wx - 4, wy - 4, 4, wh + 6);
      hg.fillStyle = '#686868';
      hg.fillRect(wx - 5, wy - 5, ww + 10, wh + 8);

      // White/cream frame
      ag.fillStyle = '#eceae4';
      ag.fillRect(wx, wy, ww, wh);
      hg.fillStyle = '#aeaeae';
      hg.fillRect(wx, wy, ww, wh);
      rg.fillStyle = '#707070';
      rg.fillRect(wx, wy, ww, wh);

      // Glass interior gradient
      const gx = wx + 5, gy = wy + 5, gw = ww - 10, gh = wh - 10;
      const ggr = ag.createLinearGradient(gx, gy, gx, gy + gh);
      ggr.addColorStop(0.0, '#6a86a3');
      ggr.addColorStop(0.45, '#30475f');
      ggr.addColorStop(1.0, '#1e2c3d');
      ag.fillStyle = ggr;
      ag.fillRect(gx, gy, gw, gh);

      // Sheer curtain ("tül perde") drapes inside corners
      if (hasCurtain) {
        ag.fillStyle = 'rgba(235,232,226,0.34)';
        ag.fillRect(gx, gy, gw * 0.24, gh);
        ag.fillRect(gx + gw * 0.76, gy, gw * 0.24, gh);
        ag.fillStyle = 'rgba(255,255,255,0.16)';
        for (let fx = gx + 3; fx < gx + gw * 0.24; fx += 5) ag.fillRect(fx, gy, 2, gh);
        for (let fx = gx + gw * 0.76; fx < gx + gw; fx += 5) ag.fillRect(fx, gy, 2, gh);
      }

      // Soft sky diagonal reflection
      ag.fillStyle = 'rgba(210,232,250,0.16)';
      ag.beginPath();
      ag.moveTo(gx, gy); ag.lineTo(gx + gw * 0.62, gy); ag.lineTo(gx, gy + gh * 0.65); ag.closePath(); ag.fill();

      // Deep smooth glass in height & roughness
      hg.fillStyle = '#2d2d2d';
      hg.fillRect(gx, gy, gw, gh);
      rg.fillStyle = '#1c1c1c';
      rg.fillRect(gx, gy, gw, gh);

      // Warm interior emissive with curtain falloff
      const egr = eg.createRadialGradient(gx + gw * 0.5, gy + gh * 0.35, 4, gx + gw * 0.5, gy + gh * 0.5, gw * 0.72);
      egr.addColorStop(0.0, '#fff2d8');
      egr.addColorStop(0.65, '#d6b078');
      egr.addColorStop(1.0, '#6a5238');
      eg.fillStyle = egr;
      eg.fillRect(gx, gy, gw, gh);
      if (hasCurtain) {
        eg.fillStyle = 'rgba(0,0,0,0.35)';
        for (let fx = gx + 3; fx < gx + gw * 0.22; fx += 5) eg.fillRect(fx, gy, 2, gh);
        for (let fx = gx + gw * 0.78; fx < gx + gw; fx += 5) eg.fillRect(fx, gy, 2, gh);
      }

      // Casement mullion & transom
      ag.fillStyle = '#e8e5de';
      ag.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
      ag.fillRect(gx, gy + gh * 0.66, gw, 3);
      hg.fillStyle = '#b4b4b4';
      hg.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
      hg.fillRect(gx, gy + gh * 0.66, gw, 3);
      eg.fillStyle = '#000000';
      eg.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
      eg.fillRect(gx, gy + gh * 0.66, gw, 3);

      // Projecting travertine sill
      ag.fillStyle = '#cbc3b4';
      ag.fillRect(wx - 9, wy + wh, ww + 18, 9);
      ag.fillStyle = '#8b8478';
      ag.fillRect(wx - 9, wy + wh + 7, ww + 18, 3);
      hg.fillStyle = '#f8f8f8';
      hg.fillRect(wx - 9, wy + wh, ww + 18, 9);
      rg.fillStyle = '#c8c8c8';
      rg.fillRect(wx - 9, wy + wh, ww + 18, 9);
    };

    // Main apartment window (left bay)
    drawWindow(32, 48, 102, 114, true);

    // Classic Ankara side balcony door + slender wrought-iron balcony railing (right bay)
    drawWindow(164, 52, 62, 152, false);
    // Balcony shadow recess above railing
    ag.fillStyle = 'rgba(65,60,52,0.16)';
    ag.fillRect(150, 150, 92, 58);
    // Balcony projecting concrete slab & dark iron rail
    ag.fillStyle = '#cbc5b8';
    ag.fillRect(148, 206, 96, 12);
    hg.fillStyle = '#fafafa';
    hg.fillRect(148, 206, 96, 12);
    ag.fillStyle = '#33363b';
    ag.fillRect(148, 146, 96, 4); // handrail
    ag.fillRect(148, 198, 96, 3); // lower rail
    hg.fillStyle = '#f0f0f0';
    hg.fillRect(148, 146, 96, 4);
    rg.fillStyle = '#606060';
    rg.fillRect(148, 146, 96, 4);
    for (let bx = 154; bx <= 238; bx += 12) {
      ag.fillStyle = '#383b40';
      ag.fillRect(bx, 148, 3, 52);
      hg.fillStyle = '#eaeaea';
      hg.fillRect(bx, 148, 3, 52);
      eg.fillStyle = '#000000';
      eg.fillRect(bx, 148, 3, 52);
    }
    eg.fillStyle = '#000000';
    eg.fillRect(148, 146, 96, 4);
    eg.fillRect(148, 198, 96, 8);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.8),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
    };
  }

  function generateFacadeHistoric() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');

    // Mortar base
    ag.fillStyle = '#9a8e7f'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#383838'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#f0f0f0'; rg.fillRect(0, 0, W, H);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);

    // Alternating dressed Ankara andesite stone courses & thin terracotta brick bands (Ulus / Kale heritage)
    let y = 0;
    let rowIdx = 0;
    while (y < H) {
      const isBrickBand = (rowIdx % 4 === 1);
      const rh = isBrickBand ? 14 : 26;
      const count = isBrickBand ? 6 : 3;
      const bw = W / count;
      const off = (rowIdx & 1) ? bw * 0.5 : 0;
      for (let c = -1; c <= count; c++) {
        const bx = c * bw + off + 2;
        const ww = bw - 4;
        const hh = rh - 3;
        const hv = hash2i(((c % count) + count) % count, rowIdx, 509);
        if (isBrickBand) {
          ag.fillStyle = 'rgb(' + Math.round(166 + (hv - 0.5) * 32) + ',' + Math.round(108 + (hv - 0.5) * 20) + ',' + Math.round(86 + (hv - 0.5) * 18) + ')';
          hg.fillStyle = 'rgb(' + Math.round(180 + hv * 32) + ',' + Math.round(180 + hv * 32) + ',' + Math.round(180 + hv * 32) + ')';
          rg.fillStyle = '#e8e8e8';
        } else {
          ag.fillStyle = 'rgb(' + Math.round(186 + (hv - 0.5) * 26) + ',' + Math.round(176 + (hv - 0.5) * 22) + ',' + Math.round(165 + (hv - 0.5) * 22) + ')';
          hg.fillStyle = 'rgb(' + Math.round(196 + hv * 42) + ',' + Math.round(196 + hv * 42) + ',' + Math.round(196 + hv * 42) + ')';
          rg.fillStyle = 'rgb(' + Math.round(220 + hv * 26) + ',' + Math.round(220 + hv * 26) + ',' + Math.round(220 + hv * 26) + ')';
        }
        ag.fillRect(bx, y + 1.5, ww, hh);
        hg.fillRect(bx, y + 1.5, ww, hh);
        rg.fillRect(bx, y + 1.5, ww, hh);
      }
      y += rh;
      rowIdx++;
    }

    // Subtle stone grain
    const aImg = ag.getImageData(0, 0, W, H);
    const hImg = hg.getImageData(0, 0, W, H);
    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const idx = (py * W + px) * 4;
        const g = (hash2i(px, py, 521) - 0.5) * 22;
        aImg.data[idx]     = clamp(aImg.data[idx] + g, 0, 255);
        aImg.data[idx + 1] = clamp(aImg.data[idx + 1] + g, 0, 255);
        aImg.data[idx + 2] = clamp(aImg.data[idx + 2] + g, 0, 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = clamp(hImg.data[idx] + g * 0.85, 0, 255);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);

    // Timber belt course & cornice
    ag.fillStyle = '#5e4532'; ag.fillRect(0, 0, W, 10); ag.fillRect(0, H - 14, W, 14);
    hg.fillStyle = '#f2f2f2'; hg.fillRect(0, 0, W, 10); hg.fillRect(0, H - 14, W, 14);

    // Centered arched heritage stone window with 6-pane wooden muntin grid
    const cx = W * 0.5, wx = 78, wy = 88, ww = 100, wh = 108;
    const archR = ww * 0.5;

    // Carved stone voussoir surround
    ag.fillStyle = '#d8cdbc';
    ag.beginPath();
    ag.arc(cx, wy, archR + 14, Math.PI, 0);
    ag.lineTo(wx + ww + 14, wy + wh);
    ag.lineTo(wx - 14, wy + wh);
    ag.closePath();
    ag.fill();
    hg.fillStyle = '#f5f5f5';
    hg.beginPath();
    hg.arc(cx, wy, archR + 14, Math.PI, 0);
    hg.lineTo(wx + ww + 14, wy + wh);
    hg.lineTo(wx - 14, wy + wh);
    hg.closePath();
    hg.fill();

    // Voussoir radial stone joints
    ag.strokeStyle = '#7f7364';
    ag.lineWidth = 2;
    for (let i = 1; i < 7; i++) {
      const ang = Math.PI + (Math.PI * i) / 7;
      ag.beginPath();
      ag.moveTo(cx + Math.cos(ang) * archR, wy + Math.sin(ang) * archR);
      ag.lineTo(cx + Math.cos(ang) * (archR + 14), wy + Math.sin(ang) * (archR + 14));
      ag.stroke();
    }

    // Recessed dark glass arch opening
    const traceArch = (ctx, r, ox, oy, bottom) => {
      ctx.beginPath();
      ctx.arc(cx, oy, r, Math.PI, 0);
      ctx.lineTo(cx + r, bottom);
      ctx.lineTo(cx - r, bottom);
      ctx.closePath();
    };
    traceArch(ag, archR - 4, 0, wy, wy + wh - 4);
    const gg = ag.createLinearGradient(0, wy - archR, 0, wy + wh);
    gg.addColorStop(0, '#4d6070'); gg.addColorStop(0.5, '#2b3946'); gg.addColorStop(1, '#1a242e');
    ag.fillStyle = gg; ag.fill();

    traceArch(hg, archR - 4, 0, wy, wy + wh - 4);
    hg.fillStyle = '#303030'; hg.fill();
    traceArch(rg, archR - 4, 0, wy, wy + wh - 4);
    rg.fillStyle = '#2e2e2e'; rg.fill();

    // Warm amber glowing heritage window emissive
    traceArch(eg, archR - 5, 0, wy, wy + wh - 5);
    const eg2 = eg.createRadialGradient(cx, wy + 24, 6, cx, wy + 24, 92);
    eg2.addColorStop(0, '#ffdca0'); eg2.addColorStop(0.7, '#d89b4e'); eg2.addColorStop(1, '#7a4b1f');
    eg.fillStyle = eg2; eg.fill();

    // Wooden dark-walnut window frame & 6-pane divided lights
    ag.fillStyle = '#4f3827';
    hg.fillStyle = '#c8c8c8';
    rg.fillStyle = '#b4b4b4';
    eg.fillStyle = '#000000';
    // Transoms & vertical center bar
    const bars = [
      [cx - 3, wy - archR + 2, 6, wh + archR - 6],
      [wx + 4, wy, ww - 8, 6],
      [wx + 4, wy + 48, ww - 8, 5],
    ];
    for (const b of bars) {
      ag.fillRect(b[0], b[1], b[2], b[3]);
      hg.fillRect(b[0], b[1], b[2], b[3]);
      rg.fillRect(b[0], b[1], b[2], b[3]);
      eg.fillRect(b[0], b[1], b[2], b[3]);
    }
    // Weathered projecting sill
    ag.fillStyle = '#c9beac'; ag.fillRect(wx - 16, wy + wh, ww + 32, 12);
    ag.fillStyle = '#7e7364'; ag.fillRect(wx - 16, wy + wh + 9, ww + 32, 3);
    hg.fillStyle = '#ffffff'; hg.fillRect(wx - 16, wy + wh, ww + 32, 12);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 3.6),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
    };
  }

  function generateFacadeCommercial() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');

    // Architectural composite panel cladding base
    ag.fillStyle = '#d4d3cf'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#d0d0d0'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#7a7a7a'; rg.fillRect(0, 0, W, H);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);

    // Panel grid seams
    ag.fillStyle = '#8b8d90';
    hg.fillStyle = '#707070';
    for (let x = 0; x < W; x += 64) { ag.fillRect(x, 0, 2, H); hg.fillRect(x, 0, 2, H); }
    for (let y = 0; y < H; y += 48) { ag.fillRect(0, y, W, 2); hg.fillRect(0, y, W, 2); }

    // Sleek projecting signage fascia band above wide window
    const fg = ag.createLinearGradient(0, 26, 0, 62);
    fg.addColorStop(0, '#3a424c'); fg.addColorStop(1, '#262d35');
    ag.fillStyle = fg; ag.fillRect(10, 26, W - 20, 36);
    ag.fillStyle = '#c4a96d'; ag.fillRect(10, 59, W - 20, 3);
    hg.fillStyle = '#f8f8f8'; hg.fillRect(10, 26, W - 20, 36);
    rg.fillStyle = '#4c4c4c'; rg.fillRect(10, 26, W - 20, 36);
    // Subtle backlit fascia strip (dim so building windows pop stronger)
    eg.fillStyle = '#383024'; eg.fillRect(26, 38, W - 52, 12);

    // Wide panoramic ribbon window
    const wy = 76, wh = 132, wx = 12, ww = W - 24;
    ag.fillStyle = '#2a3038'; ag.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    const gg = ag.createLinearGradient(0, wy, 0, wy + wh);
    gg.addColorStop(0.0, '#4f718d');
    gg.addColorStop(0.45, '#253c50');
    gg.addColorStop(1.0, '#14222e');
    ag.fillStyle = gg; ag.fillRect(wx, wy, ww, wh);
    hg.fillStyle = '#3a3a3a'; hg.fillRect(wx, wy, ww, wh);
    rg.fillStyle = '#181818'; rg.fillRect(wx, wy, ww, wh);

    // Subtle interior office/shop glow + display shapes
    ag.fillStyle = 'rgba(205,228,248,0.14)';
    ag.beginPath(); ag.moveTo(wx, wy); ag.lineTo(wx + ww * 0.48, wy); ag.lineTo(wx, wy + wh); ag.closePath(); ag.fill();
    ag.fillStyle = 'rgba(14,20,28,0.34)';
    ag.fillRect(wx + 12, wy + wh - 34, 48, 34);
    ag.fillRect(wx + 132, wy + wh - 42, 62, 42);

    const egr = eg.createLinearGradient(0, wy, 0, wy + wh);
    egr.addColorStop(0.0, '#fff5dc');
    egr.addColorStop(0.6, '#e5d4b2');
    egr.addColorStop(1.0, '#786852');
    eg.fillStyle = egr; eg.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
    eg.fillStyle = 'rgba(0,0,0,0.35)';
    eg.fillRect(wx + 12, wy + wh - 34, 48, 34);
    eg.fillRect(wx + 132, wy + wh - 42, 62, 42);

    // Dark bronze vertical mullions
    for (const mx of [wx + ww * 0.33, wx + ww * 0.67]) {
      ag.fillStyle = '#2d343d'; ag.fillRect(mx - 3, wy, 6, wh);
      hg.fillStyle = '#e0e0e0'; hg.fillRect(mx - 3, wy, 6, wh);
      rg.fillStyle = '#555555'; rg.fillRect(mx - 3, wy, 6, wh);
      eg.fillStyle = '#000000'; eg.fillRect(mx - 3, wy, 6, wh);
    }

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.5),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
    };
  }

  function generateFacadeIndustrial() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const mc = makeCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');
    const mg = mc.getContext('2d');

    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);
    const mImg = mg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      const isPlinth = y > H - 46;
      const seam = (y === 96 || y === 97 || y === 172 || y === 173);
      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) * 4;
        if (isPlinth) {
          const g = (hash2i(x, y, 601) - 0.5) * 18;
          const base = 150 + g - (y > H - 14 ? 22 : 0);
          setPixelRGBA(aImg.data, idx, base, base - 1, base - 5);
          setPixelRGBA(hImg.data, idx, 168 + g, 168 + g, 168 + g);
          setPixelRGBA(rImg.data, idx, 224, 224, 224);
          setPixelRGBA(mImg.data, idx, 24, 24, 24);
        } else {
          // Crisp vertical corrugated ribbed sheet metal
          const rib = Math.sin((x / W) * Math.PI * 2 * 24);
          const streak = (hash2i(x, 0, 613) - 0.5) * 12;
          const grime = Math.max(0, (v - 0.55) * 48);
          const c = 188 + rib * 24 + streak - grime - (seam ? 32 : 0);
          setPixelRGBA(aImg.data, idx, c, c + 2, c + 5);
          const hv = 148 + rib * 82 - (seam ? 45 : 0);
          setPixelRGBA(hImg.data, idx, hv, hv, hv);
          setPixelRGBA(rImg.data, idx, 128 + rib * 12, 128 + rib * 12, 128 + rib * 12);
          setPixelRGBA(mImg.data, idx, 195, 195, 195);
        }
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);
    mg.putImageData(mImg, 0, 0);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);

    // High clerestory ribbon window strip
    const wy = 28, wh = 44;
    ag.fillStyle = '#3b424a'; ag.fillRect(8, wy - 3, W - 16, wh + 6);
    ag.fillStyle = '#384b5c'; ag.fillRect(12, wy, W - 24, wh);
    hg.fillStyle = '#383838'; hg.fillRect(12, wy, W - 24, wh);
    rg.fillStyle = '#404040'; rg.fillRect(12, wy, W - 24, wh);
    mg.fillStyle = '#606060'; mg.fillRect(12, wy, W - 24, wh);
    eg.fillStyle = '#c8e0f5'; eg.fillRect(14, wy + 2, W - 28, wh - 4);
    for (let mx = 12; mx <= W - 12; mx += 38) {
      ag.fillStyle = '#3b424a'; ag.fillRect(mx - 2, wy, 4, wh);
      eg.fillStyle = '#000000'; eg.fillRect(mx - 2, wy, 4, wh);
    }

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 3.4),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
      metalnessMap: canvasToTex(mc, false, 1, 1),
    };
  }

  function generateFacadeMosque() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ec = makeCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const eg = ec.getContext('2d');

    // Fine dressed Ottoman limestone (küfeki taşı) ashlar courses
    ag.fillStyle = '#c7bfb0'; ag.fillRect(0, 0, W, H);
    hg.fillStyle = '#787878'; hg.fillRect(0, 0, W, H);
    rg.fillStyle = '#cccccc'; rg.fillRect(0, 0, W, H);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, W, H);

    const rows = 8;
    const rh = H / rows;
    const cols = 4;
    const bw = W / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? bw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const hv = hash2i(((c % cols) + cols) % cols, r, 709);
        const lum = 222 + (hv - 0.5) * 18;
        ag.fillStyle = 'rgb(' + Math.round(lum) + ',' + Math.round(lum - 6) + ',' + Math.round(lum - 18) + ')';
        ag.fillRect(c * bw + off + 1.5, r * rh + 1.5, bw - 3, rh - 3);
        const hv2 = Math.round(196 + hv * 26);
        hg.fillStyle = 'rgb(' + hv2 + ',' + hv2 + ',' + hv2 + ')';
        hg.fillRect(c * bw + off + 1.5, r * rh + 1.5, bw - 3, rh - 3);
      }
    }

    // Carved cornice moldings
    ag.fillStyle = '#dad1c0'; ag.fillRect(0, 0, W, 16); ag.fillRect(0, H - 18, W, 18);
    ag.fillStyle = '#aba18f'; ag.fillRect(0, 15, W, 4); ag.fillRect(0, H - 20, W, 3);
    hg.fillStyle = '#fcfcfc'; hg.fillRect(0, 0, W, 16); hg.fillRect(0, H - 18, W, 18);

    // Tall pointed Ottoman arch window with carved stone surround + lattice tracery (şebeke)
    const cx = W * 0.5;
    const drawPointedArch = (ctx, hw, tipY, springY, botY) => {
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.quadraticCurveTo(cx + hw * 1.05, tipY + (springY - tipY) * 0.35, cx + hw, springY);
      ctx.lineTo(cx + hw, botY);
      ctx.lineTo(cx - hw, botY);
      ctx.lineTo(cx - hw, springY);
      ctx.quadraticCurveTo(cx - hw * 1.05, tipY + (springY - tipY) * 0.35, cx, tipY);
      ctx.closePath();
    };

    drawPointedArch(ag, 60, 28, 108, 212);
    ag.fillStyle = '#d3c8b4'; ag.fill();
    drawPointedArch(hg, 60, 28, 108, 212);
    hg.fillStyle = '#f5f5f5'; hg.fill();

    drawPointedArch(ag, 46, 46, 114, 206);
    const gg = ag.createLinearGradient(0, 46, 0, 206);
    gg.addColorStop(0, '#506478'); gg.addColorStop(0.5, '#2b3e50'); gg.addColorStop(1, '#1b2836');
    ag.fillStyle = gg; ag.fill();
    drawPointedArch(hg, 46, 46, 114, 206);
    hg.fillStyle = '#303030'; hg.fill();
    drawPointedArch(rg, 46, 46, 114, 206);
    rg.fillStyle = '#282828'; rg.fill();

    drawPointedArch(eg, 45, 48, 114, 205);
    const egr = eg.createRadialGradient(cx, 130, 8, cx, 130, 96);
    egr.addColorStop(0, '#ffe6aa'); egr.addColorStop(0.7, '#d89f48'); egr.addColorStop(1, '#84561f');
    eg.fillStyle = egr; eg.fill();

    // Diamond lattice tracery (clipped inside opening)
    const drawTracery = (ctx, color, lw) => {
      ctx.save();
      drawPointedArch(ctx, 46, 46, 114, 206);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      for (let d = -180; d < 260; d += 22) {
        ctx.beginPath(); ctx.moveTo(cx - 56, d); ctx.lineTo(cx + 56, d + 112); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 56, d); ctx.lineTo(cx - 56, d + 112); ctx.stroke();
      }
      ctx.restore();
    };
    drawTracery(ag, '#c8beac', 3.5);
    drawTracery(hg, '#c0c0c0', 3.5);
    drawTracery(rg, '#b8b8b8', 3.5);
    drawTracery(eg, '#000000', 4.0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 3.0),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
      emissiveMap: canvasToTex(ec, true, 1, 1),
    };
  }

  // ---- Roofs: roofFlat (gravel/bitumen), roofTile (terracotta Turkish kiremit) ----
  function generateRoofFlatSet() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      const seam = (y % 64 < 3);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const n = tileFbm(u, v, 6, 6, 3, 809);
        const gr = (hash2i(x, y, 811) - 0.5) * 28;
        const base = 104 + (n - 0.5) * 32 + gr - (seam ? 22 : 0);
        setPixelRGBA(aImg.data, idx, base, base - 1, base - 3);
        const hv = 128 + gr * 2.2 - (seam ? 38 : 0);
        setPixelRGBA(hImg.data, idx, hv, hv, hv);
        const rv = 222 + (n - 0.5) * 26 - (seam ? 68 : 0);
        setPixelRGBA(rImg.data, idx, rv, rv, rv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 2.4),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  function generateRoofTileSet() {
    const W = 256, H = 256;
    const tri = makeTriadCanvas(W, H);
    const ag = tri.a.getContext('2d');
    const hg = tri.h.getContext('2d');
    const rg = tri.r.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);
    const rImg = rg.createImageData(W, H);

    const cols = 10; // 10 curved kiremit barrel tiles across
    const rows = 8;  // 8 overlapping courses down
    for (let y = 0; y < H; y++) {
      const vRow = (y / H) * rows;
      const ri = Math.floor(vRow);
      const vf = vRow - ri; // 0 top, 1 bottom overlap lip
      for (let x = 0; x < W; x++) {
        const uCol = (x / W) * cols;
        const ci = Math.floor(uCol);
        const uf = uCol - ci;
        const idx = (y * W + x) * 4;

        // Per-tile terracotta color variation (richer Turkish kiremit red-brown)
        const hv = hash2i(ci % cols, ri % rows, 907);
        const arch = Math.sin(uf * Math.PI); // convex curved barrel ridge
        const valley = 1.0 - arch;
        const lipShadow = vf > 0.84 ? (vf - 0.84) / 0.16 : 0.0;
        const grain = (hash2i(x, y, 919) - 0.5) * 16;

        // Authentic Turkish terracotta kiremit hues with crisp curved valleys
        const rBase = 152 + (hv - 0.5) * 36 + arch * 34 - valley * 38 - lipShadow * 62 + grain;
        const gBase = 64  + (hv - 0.5) * 20 + arch * 16 - valley * 24 - lipShadow * 34 + grain * 0.7;
        const bBase = 38  + (hv - 0.5) * 14 + arch * 10 - valley * 18 - lipShadow * 22 + grain * 0.5;
        setPixelRGBA(aImg.data, idx, rBase, gBase, bBase);

        const hVal = 40 + arch * 175 + (1 - vf) * 36 - lipShadow * 80 + grain * 0.5;
        setPixelRGBA(hImg.data, idx, hVal, hVal, hVal);
        const rVal = clamp(216 + (hv - 0.5) * 24 - arch * 22 + lipShadow * 28, 155, 250);
        setPixelRGBA(rImg.data, idx, rVal, rVal, rVal);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    return {
      map: canvasToTex(tri.a, true, 1, 1),
      normalMap: heightToNormalTex(tri.h, 4.6),
      roughnessMap: canvasToTex(tri.r, false, 1, 1),
    };
  }

  // ---- Nature & Water: parkGrass, waterNormal, groundSteppe ----
  function generateParkGrassSet() {
    const W = 256, H = 256;
    const ac = makeCanvas(W, H);
    const hc = makeCanvas(W, H);
    const ag = ac.getContext('2d');
    const hg = hc.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const patch = tileFbm(u, v, 5, 5, 3, 1013);
        const fine = tileNoise(u, v, 32, 32, 1021);
        const speck = hash2i(x, y, 1031);
        // Subtle organic lawn greens (Ankara park grass — slightly sunlit olive-emerald, never neon!)
        const r = 74 + patch * 30 + (fine - 0.5) * 20 + (speck > 0.92 ? 22 : 0);
        const g = 112 + patch * 34 + (fine - 0.5) * 24 + (speck > 0.92 ? 12 : 0);
        const b = 56 + patch * 16 + (fine - 0.5) * 14;
        setPixelRGBA(aImg.data, idx, r, g, b);
        const hv = 100 + fine * 95 + (speck - 0.5) * 58;
        setPixelRGBA(hImg.data, idx, hv, hv, hv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);

    // Organic grass blade wisps wrapped seamlessly
    const rng = mulberry32(1049);
    for (let i = 0; i < 650; i++) {
      const x = rng() * W, y = rng() * H;
      const dx = (rng() - 0.5) * 5, dy = -3 - rng() * 5;
      ag.strokeStyle = rng() < 0.16 ? 'rgba(165,155,88,0.28)' : 'rgba(128,162,82,0.28)';
      ag.lineWidth = 1;
      for (const ox of [-W, 0, W]) {
        if (x + ox < -8 || x + ox > W + 8) continue;
        for (const oy of [-H, 0, H]) {
          if (y + oy < -8 || y + oy > H + 8) continue;
          ag.beginPath(); ag.moveTo(x + ox, y + oy); ag.lineTo(x + ox + dx, y + oy + dy); ag.stroke();
        }
      }
    }

    return {
      map: canvasToTex(ac, true, 1, 1),
      normalMap: heightToNormalTex(hc, 2.0),
    };
  }

  /**
   * Mathematically seamless periodic wave ripple normal map for animated lakes/pools/rivers.
   */
  function generateWaterNormal() {
    const W = 256, H = 256;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d = img.data;

    // Integer cycle frequencies guarantee zero seams when tiled & scrolled!
    const waves = [
      { kx: 2,  ky: 1,  amp: 0.42, ph: 0.3 },
      { kx: -3, ky: 2,  amp: 0.30, ph: 1.7 },
      { kx: 1,  ky: -4, amp: 0.24, ph: 2.9 },
      { kx: 5,  ky: 3,  amp: 0.18, ph: 0.8 },
      { kx: -4, ky: -6, amp: 0.13, ph: 4.1 },
      { kx: 7,  ky: -5, amp: 0.09, ph: 2.2 },
      { kx: -9, ky: 8,  amp: 0.06, ph: 5.0 },
      { kx: 11, ky: 9,  amp: 0.045, ph: 1.1 },
    ];
    const TAU = Math.PI * 2;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        let dhdu = 0;
        let dhdv = 0;
        for (let i = 0; i < waves.length; i++) {
          const w = waves[i];
          const phase = TAU * (w.kx * u + w.ky * v) + w.ph;
          const dc = Math.cos(phase) * w.amp;
          dhdu += dc * w.kx;
          dhdv += dc * w.ky;
        }
        let nx = -dhdu * 0.22;
        let ny = dhdv * 0.22;
        let nz = 1.0;
        const inv = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        const idx = (y * W + x) * 4;
        d[idx]     = clamp(Math.round((nx * inv * 0.5 + 0.5) * 255), 0, 255);
        d[idx + 1] = clamp(Math.round((ny * inv * 0.5 + 0.5) * 255), 0, 255);
        d[idx + 2] = clamp(Math.round((nz * inv * 0.5 + 0.5) * 255), 0, 255);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return configureTex(new T.CanvasTexture(c), false, 1, 1, true);
  }

  function generateGroundSteppeSet() {
    const W = 256, H = 256;
    const ac = makeCanvas(W, H);
    const hc = makeCanvas(W, H);
    const ag = ac.getContext('2d');
    const hg = hc.getContext('2d');
    const aImg = ag.createImageData(W, H);
    const hImg = hg.createImageData(W, H);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const macro = tileFbm(u, v, 3, 3, 3, 1201);
        const streak = tileNoise(u, v, 6, 2, 1213);
        const scrub = tileFbm(u, v, 6, 6, 3, 1217);
        const pebble = hash2i(x, y, 1229);

        // Central Anatolian Bozkır: warm ochre-tan soil + soft dry sage variations + fine limestone grit
        let r = 166 + (macro - 0.5) * 28 + (streak - 0.5) * 14;
        let g = 152 + (macro - 0.5) * 24 + (streak - 0.5) * 12;
        let b = 116 + (macro - 0.5) * 20 + (streak - 0.5) * 10;

        // Subtle diffused dry olive-sage vegetation wash (no blotchy spots)
        const olive = smoothstep(0.46, 0.86, scrub);
        r = lerp(r, 134, olive * 0.42);
        g = lerp(g, 134, olive * 0.36);
        b = lerp(b, 92, olive * 0.40);

        // Limestone grit / pebbles
        if (pebble > 0.965) { r += 28; g += 26; b += 22; }
        else if (pebble < 0.045) { r -= 18; g -= 16; b -= 14; }
        else { const gn = (pebble - 0.5) * 12; r += gn; g += gn; b += gn * 0.85; }

        setPixelRGBA(aImg.data, idx, r, g, b);
        const hv = 118 + (macro - 0.5) * 44 + (streak - 0.5) * 20 + olive * 18 + (pebble > 0.965 ? 38 : (pebble - 0.5) * 26);
        setPixelRGBA(hImg.data, idx, hv, hv, hv);
      }
    }
    ag.putImageData(aImg, 0, 0);
    hg.putImageData(hImg, 0, 0);

    return {
      map: canvasToTex(ac, true, 1, 1),
      normalMap: heightToNormalTex(hc, 2.5),
    };
  }

  function buildAllTextures() {
    const t = state.textures;
    if (t.road2) return t;

    const r2 = generateRoadSet('road2');
    const r4 = generateRoadSet('road4');
    const rp = generateRoadSet('plain');
    t.road2 = r2.map;
    t.road2Normal = r2.normalMap;
    t.road2Rough = r2.roughnessMap;
    t.road4 = r4.map;
    t.road4Normal = r4.normalMap;
    t.road4Rough = r4.roughnessMap;
    t.roadPlain = rp.map;
    t.roadNormal = r2.normalMap; // shared alias
    t.roadRough = r2.roughnessMap; // shared alias
    t.roadPlainNormal = rp.normalMap;
    t.roadPlainRough = rp.roughnessMap;

    const sw = generateSidewalkSet();
    t.sidewalk = sw.map;
    t.sidewalkNormal = sw.normalMap;
    t.sidewalkRough = sw.roughnessMap;

    const cb = generateCurbSet();
    t.curb = cb.map;
    t.curbNormal = cb.normalMap;
    t.curbRough = cb.roughnessMap;

    const cw = generateCrosswalkSet();
    t.crosswalk = cw.map;
    t.crosswalkNormal = cw.normalMap;
    t.crosswalkRough = cw.roughnessMap;

    const md = generateMedianSet();
    t.median = md.map;
    t.medianNormal = md.normalMap;
    t.medianRough = md.roughnessMap;

    const bd = generateBridgeDeckSet();
    t.bridgeDeck = bd.map;
    t.bridgeDeckNormal = bd.normalMap;
    t.bridgeDeckRough = bd.roughnessMap;

    const ty = generateTactileYellowSet();
    t.tactileYellow = ty.map;
    t.tactileYellowNormal = ty.normalMap;
    t.tactileYellowRough = ty.roughnessMap;

    const rd = generateRoadDecalAtlas();
    t.roadDecal = rd.map;
    t.roadDecalNormal = rd.normalMap;
    t.roadDecalRough = rd.roughnessMap;

    const fm = generateFacadeModern();
    t.modern = fm.map; t.modernNormal = fm.normalMap; t.modernRough = fm.roughnessMap; t.modernEmissive = fm.emissiveMap; t.modernMetal = fm.metalnessMap;

    const fa = generateFacadeApartman();
    t.apartman = fa.map; t.apartmanNormal = fa.normalMap; t.apartmanRough = fa.roughnessMap; t.apartmanEmissive = fa.emissiveMap;

    const fh = generateFacadeHistoric();
    t.historic = fh.map; t.historicNormal = fh.normalMap; t.historicRough = fh.roughnessMap; t.historicEmissive = fh.emissiveMap;

    const fc = generateFacadeCommercial();
    t.commercial = fc.map; t.commercialNormal = fc.normalMap; t.commercialRough = fc.roughnessMap; t.commercialEmissive = fc.emissiveMap;

    const fi = generateFacadeIndustrial();
    t.industrial = fi.map; t.industrialNormal = fi.normalMap; t.industrialRough = fi.roughnessMap; t.industrialEmissive = fi.emissiveMap; t.industrialMetal = fi.metalnessMap;

    const fq = generateFacadeMosque();
    t.mosque = fq.map; t.mosqueNormal = fq.normalMap; t.mosqueRough = fq.roughnessMap; t.mosqueEmissive = fq.emissiveMap;

    const rf = generateRoofFlatSet();
    t.roofFlat = rf.map; t.roofFlatNormal = rf.normalMap; t.roofFlatRough = rf.roughnessMap;

    const rt = generateRoofTileSet();
    t.roofTile = rt.map; t.roofTileNormal = rt.normalMap; t.roofTileRough = rt.roughnessMap;

    const pg = generateParkGrassSet();
    t.parkGrass = pg.map; t.parkGrassNormal = pg.normalMap;

    t.waterNormal = generateWaterNormal();

    const gs = generateGroundSteppeSet();
    t.groundSteppe = gs.map; t.groundSteppeNormal = gs.normalMap;

    return t;
  }

  /* ================= 3. SHARED PBR MATERIAL LIBRARY & SHADERS ================= */

  function attachBuildingShader(mat, style) {
    mat.customProgramCacheKey = function () { return 'ankara_bldg_pbr_v2_' + style; };
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uNight = sharedUniforms.uNight;
      sh.uniforms.uWet = sharedUniforms.uWet;
      sh.uniforms.uSnow = sharedUniforms.uSnow;
      sh.uniforms.uTime = sharedUniforms.uTime;
      sh.uniforms.uGolden = sharedUniforms.uGolden;
      sh.uniforms.uSunDir = sharedUniforms.uSunDir;

      sh.vertexShader =
        'varying vec3 vWp;\nvarying vec3 vNormalW;\n' +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 ankWp = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            ankWp = instanceMatrix * ankWp;
          #endif
          ankWp = modelMatrix * ankWp;
          vWp = ankWp.xyz;
          vec3 ankWn = objectNormal;
          #ifdef USE_INSTANCING
            ankWn = mat3( instanceMatrix ) * ankWn;
          #endif
          vNormalW = normalize( mat3( modelMatrix ) * ankWn );`
        );

      const isShopStyle = (style === 'apartman' || style === 'commercial' || style === 'modern' || style === 'historic');
      const litThresh = style === 'mosque' ? '0.22'
        : style === 'modern' ? '0.46'
        : style === 'commercial' ? '0.42'
        : style === 'apartman' ? '0.54'
        : style === 'historic' ? '0.62'
        : '0.70';
      const emBoost = style === 'mosque' ? '1.32'
        : style === 'modern' ? '1.22'
        : style === 'commercial' ? '1.26'
        : style === 'industrial' ? '1.08'
        : '1.18';
      const dayIntMix = (style === 'modern' || style === 'commercial') ? '0.34'
        : style === 'apartman' ? '0.28'
        : '0.24';
      const glassReflScale = style === 'modern' ? '1.12'
        : style === 'commercial' ? '0.96'
        : '0.82';
      const glassGlowScale = style === 'modern' ? '0.44'
        : style === 'commercial' ? '0.34'
        : '0.24';

      const colorPaletteBlock = style === 'modern'
        ? 'vec3 ankWinCol = mix(vec3(0.80, 0.90, 1.0), vec3(1.0, 0.93, 0.78), step(0.72, ankH3(ankCell + 7.1)));'
        : style === 'mosque'
        ? 'vec3 ankWinCol = mix(vec3(1.0, 0.78, 0.38), vec3(1.0, 0.88, 0.58), ankH3(ankCell + 3.2));'
        : style === 'historic'
        ? 'vec3 ankWinCol = mix(vec3(1.0, 0.68, 0.34), vec3(1.0, 0.82, 0.48), ankH3(ankCell + 4.3));'
        : style === 'industrial'
        ? 'vec3 ankWinCol = vec3(0.84, 0.94, 1.0);'
        : 'vec3 ankWinCol = mix(vec3(1.0, 0.78, 0.46), mix(vec3(1.0, 0.92, 0.78), vec3(0.72, 0.85, 1.0), step(0.84, ankH3(ankCell + 9.4))), step(0.52, ankH3(ankCell + 5.1)));';

      const shopBlock = isShopStyle ? (style === 'historic' ? `
        if ( ankSide && localY > 0.08 && localY < 3.35 ) {
          float ankShopBay = floor(vUv.x + 0.001);
          float ankSh = ankH3(vec3(ankShopBay, floor(dot(vNormalW, vec3(2.3, 0.0, 5.1))), floor(vWp.x * 0.04 + vWp.z * 0.05)));
          vec2 ankFu = fract(vUv);
          float ankMull = step(0.08, ankFu.x) * step(ankFu.x, 0.92) * step(0.08, ankFu.y) * step(ankFu.y, 0.72);
          float ankBar = 1.0 - step(abs(ankFu.x - 0.5), 0.025) - step(abs(ankFu.y - 0.44), 0.022);
          ankShopGlass = ankMull * clamp(ankBar, 0.0, 1.0);
          ankShopLit = step(0.26, ankSh);
          vec3 ankTrim = vec3(0.26, 0.18, 0.12);
          vec3 ankShopCol = mix(diffuseColor.rgb * 0.82, vec3(0.09, 0.12, 0.15), ankShopGlass * 0.86);
          ankShopCol = mix(ankShopCol, ankTrim, step(0.72, ankFu.y) * step(ankFu.y, 0.82) * 0.88);
          diffuseColor.rgb = ankShopCol;
        }` : style === 'modern' ? `
        if ( ankSide && localY > 0.08 && localY < 3.35 ) {
          float ankShopBay = floor(vUv.x + 0.001);
          float ankSh = ankH3(vec3(ankShopBay, floor(dot(vNormalW, vec3(2.3, 0.0, 5.1))), floor(vWp.x * 0.04 + vWp.z * 0.05)));
          vec2 ankFu = fract(vUv);
          float ankOpen = step(0.04, ankFu.x) * step(ankFu.x, 0.96) * step(0.05, ankFu.y) * step(ankFu.y, 0.78);
          float ankMull = clamp(1.0 - step(abs(ankFu.x - 0.5), 0.014) - step(abs(ankFu.x - 0.25), 0.010) - step(abs(ankFu.x - 0.75), 0.010), 0.0, 1.0);
          ankShopGlass = ankOpen * ankMull;
          ankShopLit = step(0.18, ankSh);
          vec3 ankShopCol = mix(diffuseColor.rgb * 0.84, vec3(0.06, 0.10, 0.14), ankShopGlass * 0.86);
          ankShopCol = mix(ankShopCol, vec3(0.14, 0.16, 0.19), ankOpen * (1.0 - ankMull));
          ankShopCol = mix(ankShopCol, vec3(0.16, 0.17, 0.20), step(0.78, ankFu.y) * step(ankFu.y, 0.90) * 0.90);
          diffuseColor.rgb = ankShopCol;
        }` : `
        if ( ankSide && localY > 0.08 && localY < 3.35 ) {
          float ankShopBay = floor(vUv.x + 0.001);
          float ankSh = ankH3(vec3(ankShopBay, floor(dot(vNormalW, vec3(2.3, 0.0, 5.1))), floor(vWp.x * 0.04 + vWp.z * 0.05)));
          vec2 ankFu = fract(vUv);
          float ankOpen = step(0.06, ankFu.x) * step(ankFu.x, 0.94) * step(0.06, ankFu.y) * step(ankFu.y, 0.68);
          float ankMull = clamp(1.0 - step(abs(ankFu.x - 0.5), 0.018) - step(abs(ankFu.x - 0.25), 0.012) - step(abs(ankFu.x - 0.75), 0.012), 0.0, 1.0);
          ankShopGlass = ankOpen * ankMull;
          ankShopLit = step(0.20, ankSh);
          vec3 ankAwn = ankSh < 0.25 ? vec3(0.46, 0.16, 0.14)
            : (ankSh < 0.50 ? vec3(0.13, 0.24, 0.36)
            : (ankSh < 0.75 ? vec3(0.15, 0.29, 0.22) : vec3(0.32, 0.28, 0.24)));
          vec3 ankShopCol = mix(diffuseColor.rgb * 0.86, vec3(0.07, 0.11, 0.16), ankShopGlass * 0.88);
          ankShopCol = mix(ankShopCol, vec3(0.16, 0.18, 0.21), ankOpen * (1.0 - ankMull));
          ankShopCol = mix(ankShopCol, ankAwn, step(0.68, ankFu.y) * step(ankFu.y, 0.84) * step(0.03, ankFu.x) * step(ankFu.x, 0.97) * 0.92);
          diffuseColor.rgb = ankShopCol;
        }`) : '';

      const fragHeader = `varying vec3 vWp;
varying vec3 vNormalW;
uniform float uNight;
uniform float uWet;
uniform float uSnow;
uniform float uTime;
uniform float uGolden;
uniform vec3 uSunDir;
float ankH3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`;

      sh.fragmentShader = fragHeader + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        bool ankSide = abs(vNormalW.y) < 0.55;
        float localY = max(0.0, vUv.y) * 3.4;
        float ankShopGlass = 0.0;
        float ankShopLit = 0.0;
        float ankSnowMask = 0.0;
        ${shopBlock}
        if ( ankSide ) {
          // Baked building-base contact AO & subtle floor-ledge shadowing for grounded architectural weight
          float baseAO = smoothstep(0.0, 2.8, localY);
          diffuseColor.rgb *= mix(0.58, 1.0, baseAO);
          diffuseColor.rgb *= 0.90 + 0.10 * smoothstep(0.0, 0.14, fract(vUv.y));
          diffuseColor.rgb *= mix(0.95, 1.05, smoothstep(3.0, 28.0, localY));
        }
        if ( uWet > 0.001 ) {
          float ankSplash = mix(0.20, 0.34, smoothstep(5.5, 0.0, localY));
          float ankRoofWet = step(0.55, vNormalW.y) * 0.32;
          diffuseColor.rgb *= 1.0 - clamp((ankSide ? ankSplash : ankRoofWet) * uWet, 0.0, 0.42);
        }
        if ( uSnow > 0.001 && vNormalW.y > 0.52 ) {
          float ankSn = ankH3(floor(vWp * 0.45));
          ankSnowMask = smoothstep(0.58, 0.84, vNormalW.y) * uSnow * (0.72 + 0.28 * ankSn);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.96), ankSnowMask * 0.90);
        }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float ankBaseRough = roughnessFactor;
        if ( ankShopGlass > 0.5 ) {
          roughnessFactor = mix(roughnessFactor, 0.09, 0.92);
          ankBaseRough = 0.09;
        }
        if ( uWet > 0.001 ) {
          float ankWetTarget = ankSide ? max(0.16, roughnessFactor * 0.45) : 0.16;
          roughnessFactor = mix(roughnessFactor, ankWetTarget, uWet * (ankSide ? 0.82 : 0.96));
        }
        if ( ankSnowMask > 0.01 ) {
          roughnessFactor = mix(roughnessFactor, 0.84, ankSnowMask * 0.85);
        }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ankEmLum = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
        float ankEmWin = smoothstep(0.055, 0.16, ankEmLum);
        float ankSmoothGlass = smoothstep(0.35, 0.20, ankBaseRough);
        float ankWinMask = ankSide ? clamp(max(ankSmoothGlass * ankEmWin, ankShopGlass), 0.0, 1.0) : 0.0;
        vec3 ankRoomCol = vec3(0.0);
        vec3 ankGlassAdd = vec3(0.0);
        vec3 ankCell = vec3(0.0);

        if ( ankWinMask > 0.01 ) {
          vec3 ankN = normalize(vNormalW);
          vec3 ankV = normalize(cameraPosition - vWp);
          vec3 ankTan = normalize(cross(vec3(0.0, 1.0, 0.0), ankN));
          vec3 ankBit = cross(ankN, ankTan);
          float ankVx = dot(ankV, ankTan);
          float ankVy = dot(ankV, ankBit);
          float ankVz = max(abs(dot(ankV, ankN)), 0.14);

          // Per-room 3D Interior Parallax Mapping (box depth = 0.55)
          vec2 ankRoomGrid = vec2(vUv.x * 2.0, max(0.0, vUv.y));
          vec2 ankRoomId = floor(ankRoomGrid);
          vec2 ankRoomF = fract(ankRoomGrid);
          float ankFaceId = floor(dot(ankN, vec3(2.3, 0.0, 5.1)) + 0.5);
          float ankBldgId = floor(vWp.x * 0.045 + vWp.z * 0.065);
          ankCell = vec3(ankRoomId.x + ankFaceId * 1.7, ankRoomId.y, ankBldgId);
          float rHash = ankH3(ankCell);
          float rHash2 = ankH3(ankCell + vec3(11.3, 5.7, 3.1));

          vec3 ankP0 = vec3(ankRoomF * 2.0 - 1.0, 0.0);
          vec3 ankRd = vec3(-ankVx, -ankVy, ankVz / 0.55);
          float ankSx = ankRd.x >= 0.0 ? 1.0 : -1.0;
          float ankSy = ankRd.y >= 0.0 ? 1.0 : -1.0;
          float ankTx = (ankSx - ankP0.x) / (ankSx * max(abs(ankRd.x), 0.0001));
          float ankTy = (ankSy - ankP0.y) / (ankSy * max(abs(ankRd.y), 0.0001));
          float ankTz = 1.0 / max(ankRd.z, 0.0001);
          float ankTHit = min(ankTz, min(ankTx, ankTy));
          vec3 ankHit = ankP0 + ankRd * ankTHit;

          float ankIsBack = step(ankTz - 0.004, ankTHit);
          float ankIsCeil = step(0.94, ankHit.y) * (1.0 - ankIsBack);
          float ankIsFloor = step(ankHit.y, -0.94) * (1.0 - ankIsBack);
          float ankIsSide = (1.0 - ankIsBack) * (1.0 - ankIsCeil) * (1.0 - ankIsFloor);

          // Warm tungsten / soft cream / cool office / curtained room palette
          vec3 ankRoomTint = rHash < 0.44
            ? vec3(1.00, 0.78, 0.46)
            : (rHash < 0.72
              ? vec3(0.96, 0.89, 0.74)
              : (rHash < 0.90 ? vec3(0.76, 0.89, 1.00) : vec3(0.92, 0.74, 0.62)));

          // Recessed ceiling light strip, back wall depth & desk/furniture silhouette
          float ankCeilStrip = smoothstep(0.58, 0.14, abs(ankHit.x))
            * smoothstep(0.14, 0.36, ankHit.z) * smoothstep(0.90, 0.66, ankHit.z);
          float ankCeilShade = mix(0.42, 1.58, ankCeilStrip);
          float ankBackGrad = mix(0.32, 0.84, smoothstep(-0.95, 0.85, ankHit.y));
          float ankWallBand = 1.0 - 0.22 * smoothstep(0.08, 0.0, abs(ankHit.y - 0.18)) * smoothstep(0.54, 0.38, abs(ankHit.x));
          float ankDeskSil = 1.0 - 0.46 * step(ankHit.y, -0.34) * smoothstep(0.68, 0.42, abs(ankHit.x - (rHash2 - 0.5) * 0.5));
          float ankBackShade = ankBackGrad * ankWallBand * ankDeskSil;
          float ankFloorShade = mix(0.18, 0.34, 1.0 - ankHit.z * 0.55) * (0.86 + 0.14 * step(0.0, sin(ankHit.x * 12.0)));
          float ankSideShade = mix(0.62, 0.34, ankHit.z) * mix(0.66, 1.0, smoothstep(-0.9, 0.9, ankHit.y));

          float ankRoomLum = ankIsBack * ankBackShade
            + ankIsCeil * ankCeilShade
            + ankIsFloor * ankFloorShade
            + ankIsSide * ankSideShade;

          float ankCurtain = step(0.56, rHash2) * smoothstep(0.58, 0.84, abs(ankP0.x));
          float ankBlinds = step(0.70, rHash) * smoothstep(0.34, 0.54, ankP0.y) * (0.55 + 0.45 * sin(ankP0.y * 42.0));
          ankRoomCol = ankRoomTint * ankRoomLum;
          ankRoomCol = mix(ankRoomCol, ankRoomTint * 0.56 + vec3(0.12), ankCurtain * 0.50);
          ankRoomCol *= 1.0 - ankBlinds * 0.30;

          // Subtle recessed 3D interior depth visible through tinted glass during daytime
          float ankDayIntMix = ${dayIntMix} * (1.0 - uNight * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, ankRoomCol * 0.52 + diffuseColor.rgb * 0.28, ankWinMask * ankDayIntMix);

          // Realistic Glass Fresnel Sky-Horizon Gradient & Sun Specular Reflection
          float ankFres = pow(1.0 - clamp(abs(dot(ankV, ankN)), 0.0, 1.0), 3.2);
          vec3 ankRefl = reflect(-ankV, ankN);
          float ankSkyT = clamp(ankRefl.y * 0.85 + 0.25, 0.0, 1.0);
          vec3 ankSkyDay = mix(vec3(0.76, 0.87, 0.98), vec3(0.24, 0.50, 0.86), ankSkyT);
          vec3 ankSkyGold = mix(vec3(1.08, 0.72, 0.38), vec3(0.54, 0.46, 0.64), ankSkyT);
          vec3 ankSkyNight = mix(vec3(0.18, 0.14, 0.11), vec3(0.03, 0.05, 0.11), ankSkyT);
          vec3 ankReflSky = mix(ankSkyDay, ankSkyGold, uGolden * (1.0 - uNight));
          ankReflSky = mix(ankReflSky, vec3(0.38, 0.44, 0.50), uWet * 0.55 * (1.0 - uNight));
          ankReflSky = mix(ankReflSky, ankSkyNight, uNight);

          float ankSunGlint = pow(max(dot(ankRefl, normalize(uSunDir)), 0.0), 42.0) * (1.0 - uNight) * (1.0 - uWet * 0.65);
          vec3 ankSunCol = mix(vec3(1.00, 0.95, 0.86), vec3(1.16, 0.74, 0.36), uGolden);
          float ankReflMix = clamp(ankWinMask * (0.12 + 0.76 * ankFres) * ${glassReflScale} * (1.0 - uNight * 0.62), 0.0, 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, ankReflSky, ankReflMix);
          ankGlassAdd = (ankReflSky * ankFres * ${glassGlowScale} * (1.0 - uNight * 0.70) + ankSunCol * ankSunGlint * 0.82) * ankWinMask;
        }

        if ( uNight < 0.01 || !ankSide ) {
          totalEmissiveRadiance = ankGlassAdd;
        } else {
          float ankLit = step(${litThresh}, ankH3(ankCell));
          ${colorPaletteBlock}
          float ankBright = 0.74 + 0.46 * ankH3(ankCell + 11.7);
          vec3 ankLitRoom = mix(ankWinCol, ankRoomCol * 1.38, ankWinMask * 0.74);
          totalEmissiveRadiance = totalEmissiveRadiance * ankLit * ankLitRoom * ankBright * uNight * ${emBoost} + ankGlassAdd;
          ${isShopStyle ? `if ( localY > 0.08 && localY < 3.35 && ankShopGlass > 0.5 ) {
            vec2 ankSf = fract(vUv);
            float ankIntGrad = mix(0.38, 1.08, smoothstep(0.05, 0.62, ankSf.y));
            float ankCounter = 0.72 + 0.28 * step(0.26, ankSf.y);
            vec3 ankCafeDepth = mix(vec3(1.05, 0.78, 0.44), ankRoomCol * vec3(1.22, 0.94, 0.62) + vec3(0.36, 0.22, 0.08), 0.62);
            totalEmissiveRadiance = ankCafeDepth * ankShopGlass * ankShopLit * ankIntGrad * ankCounter * uNight * 1.05 + ankGlassAdd * 0.5;
          }` : ''}
        }`);
    };
  }

  function attachRoofWeatherShader(mat, key) {
    mat.customProgramCacheKey = function () { return 'ankara_roof_' + key; };
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uWet = sharedUniforms.uWet;
      sh.uniforms.uSnow = sharedUniforms.uSnow;
      sh.vertexShader =
        'varying vec3 vWp;\nvarying vec3 vWorldNormal;\n' +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 ankWp = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            ankWp = instanceMatrix * ankWp;
          #endif
          ankWp = modelMatrix * ankWp;
          vWp = ankWp.xyz;
          vec3 ankWn = objectNormal;
          #ifdef USE_INSTANCING
            ankWn = mat3( instanceMatrix ) * ankWn;
          #endif
          vWorldNormal = normalize( mat3( modelMatrix ) * ankWn );`
        );
      sh.fragmentShader =
        'varying vec3 vWp;\nvarying vec3 vWorldNormal;\nuniform float uWet;\nuniform float uSnow;\nfloat ankRh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }\n' +
        sh.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
          float ankRsn = 0.0;
          if ( uWet > 0.001 ) diffuseColor.rgb *= 1.0 - 0.30 * uWet;
          if ( uSnow > 0.001 && vWorldNormal.y > 0.45 ) {
            ankRsn = smoothstep(0.45, 0.80, vWorldNormal.y) * uSnow * (0.76 + 0.24 * ankRh(floor(vWp * 0.35)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.96), ankRsn * 0.92);
          }`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if ( uWet > 0.001 ) roughnessFactor = mix(roughnessFactor, 0.20, uWet * 0.9);
          if ( ankRsn > 0.01 ) roughnessFactor = mix(roughnessFactor, 0.85, ankRsn * 0.85);`);
    };
  }

  /**
   * World-space road & pavement shader:
   *  - Always-on dry macro noise mottling, resurfacing shifts & grazing Fresnel sheen (breaks 16m repeat)
   *  - Mirror-flat puddles (roughness 0.04) pooled in wheel ruts/gutters + animated concentric raindrop ripples
   *  - Realistic winter snow along road shoulders/curbs with dark slushy tire-cleared tracks
   */
  function attachRoadWetnessShader(mat, key) {
    const isRoad2 = key === 'road2';
    const isRoad4 = key === 'road4';
    const isLaned = isRoad2 || isRoad4;
    const isAsphalt = isLaned || key === 'roadPlain' || key === 'roadIntersection' || key === 'crosswalk' || key === 'roadDecal';

    const rutSnippet = isRoad4
      ? `float ankRut = max(max(smoothstep(0.075, 0.0, abs(vRoadUv.x - 0.165)), smoothstep(0.075, 0.0, abs(vRoadUv.x - 0.325))),
                           max(smoothstep(0.075, 0.0, abs(vRoadUv.x - 0.675)), smoothstep(0.075, 0.0, abs(vRoadUv.x - 0.835))));
         float ankGutter = smoothstep(0.41, 0.49, abs(vRoadUv.x - 0.5));`
      : isRoad2
      ? `float ankRut = max(smoothstep(0.088, 0.0, abs(vRoadUv.x - 0.25)), smoothstep(0.088, 0.0, abs(vRoadUv.x - 0.75)));
         float ankGutter = smoothstep(0.40, 0.49, abs(vRoadUv.x - 0.5));`
      : `float ankRut = 0.0;
         float ankGutter = 0.0;`;

    const snowSnippet = isLaned
      ? `float ankMidStrip = smoothstep(0.075, 0.0, abs(vRoadUv.x - 0.5)) * 0.45;
         float ankShoulder = smoothstep(0.32, 0.48, abs(vRoadUv.x - 0.5));
         ankSnowAmt = clamp(ankShoulder * 0.92 + ankMidStrip + smoothstep(0.38, 0.78, ankMacro) * 0.55 - ankRut * 0.82, 0.0, 1.0) * uSnow;
         diffuseColor.rgb *= mix(1.0, 0.74, ankRut * uSnow * (1.0 - ankSnowAmt));`
      : `ankSnowAmt = smoothstep(0.28, 0.76, ankMacro + 0.14) * uSnow * ${isAsphalt ? '0.68' : '0.82'};`;

    mat.customProgramCacheKey = function () { return 'ankara_wet_surf_v2_' + key; };
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uWet = sharedUniforms.uWet;
      sh.uniforms.uSnow = sharedUniforms.uSnow;
      sh.uniforms.uTime = sharedUniforms.uTime;

      sh.vertexShader =
        'varying vec3 vWp;\nvarying vec2 vRoadUv;\nvarying vec3 vViewUp;\nvarying vec3 vViewX;\nvarying vec3 vViewZ;\n' +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 ankWpS = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            ankWpS = instanceMatrix * ankWpS;
          #endif
          ankWpS = modelMatrix * ankWpS;
          vWp = ankWpS.xyz;
          vRoadUv = uv;
          vViewUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
          vViewX  = normalize( ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
          vViewZ  = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );`
        );

      const fragHelpers = `varying vec3 vWp;
varying vec2 vRoadUv;
varying vec3 vViewUp;
varying vec3 vViewX;
varying vec3 vViewZ;
uniform float uWet;
uniform float uSnow;
uniform float uTime;

float ankRdHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}
float ankRdNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(ankRdHash(i), ankRdHash(i + vec2(1.0, 0.0)), u.x),
    mix(ankRdHash(i + vec2(0.0, 1.0)), ankRdHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
vec2 ankRainRipple(vec2 p, float t) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float h1 = ankRdHash(cell);
  float h2 = ankRdHash(cell + vec2(19.3, 47.7));
  vec2 ctr = vec2(0.22 + 0.56 * h1, 0.22 + 0.56 * h2);
  float ph = fract(t * (0.72 + 0.44 * h1) + h2 * 6.2831);
  vec2 dv = f - ctr;
  float dist = length(dv);
  float ringR = ph * 0.46;
  float env = exp(-abs(dist - ringR) * 26.0) * (1.0 - ph) * smoothstep(0.01, 0.05, dist) * smoothstep(0.49, 0.34, dist);
  float wave = cos((dist - ringR) * 46.0) * env;
  return (dv / max(dist, 0.001)) * wave;
}
`;

      sh.fragmentShader = fragHelpers + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        // Always-on dry macro world-space noise (breaks up 16m tiling repeat)
        float ankN1 = ankRdNoise(vWp.xz * 0.024);
        float ankN2 = ankRdNoise(vWp.xz * 0.088 + vec2(17.3, -9.1));
        float ankMacro = ankN1 * 0.62 + ankN2 * 0.38;
        float ankMottle = mix(0.91, 1.09, ankMacro);
        vec3 ankResurfTint = mix(vec3(0.965, 0.98, 1.025), vec3(1.035, 1.01, 0.965), ankN1);
        diffuseColor.rgb *= ankMottle * ankResurfTint;

        vec3 ankViewW = normalize(cameraPosition - vWp);
        float ankFres = pow(1.0 - clamp(ankViewW.y, 0.0, 1.0), 4.0);
        ${isAsphalt ? 'diffuseColor.rgb += vec3(0.030, 0.034, 0.042) * ankFres * (1.0 - uWet * 0.55) * (1.0 - uSnow * 0.72);' : ''}

        ${rutSnippet}
        float ankPuddle = 0.0;
        float ankSnowAmt = 0.0;

        if ( uWet > 0.005 ) {
          float ankWave = sin(vWp.x * 0.085 + cos(vWp.z * 0.068) * 2.1) * cos(vWp.z * 0.082 - sin(vWp.x * 0.058) * 1.8)
                        + 0.44 * (ankN2 - 0.5) * 2.0 + ankRut * 0.46 + ankGutter * 0.38;
          ankPuddle = smoothstep(0.24, 0.78, ankWave) * uWet;
          diffuseColor.rgb *= mix(1.0, 0.62, ankPuddle);
        }

        if ( uSnow > 0.005 ) {
          ${snowSnippet}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.91, 0.96), ankSnowAmt * 0.88);
          ankPuddle *= (1.0 - ankSnowAmt * 0.85);
        }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (ankMacro - 0.5) * 0.11 - ankFres * ${isAsphalt ? '0.065' : '0.035'}, 0.04, 1.0);
        if ( ankPuddle > 0.005 ) {
          roughnessFactor = mix(roughnessFactor, 0.04, ankPuddle * 0.96);
        }
        if ( ankSnowAmt > 0.005 ) {
          roughnessFactor = mix(roughnessFactor, 0.86, ankSnowAmt * 0.85);
        }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if ( ankPuddle > 0.005 ) {
          vec2 ankRip = ankRainRipple(vWp.xz * 1.15, uTime) + ankRainRipple(vWp.xz * 1.65 + vec2(4.7, 9.3), uTime * 1.18 + 0.5) * 0.7;
          vec3 ankFlatUp = normalize(vViewUp + (vViewX * ankRip.x + vViewZ * ankRip.y) * (0.085 * uWet));
          normal = normalize(mix(normal, ankFlatUp, ankPuddle * 0.94));
        }`);
    };
    return mat;
  }

  function registerWetMaterial(mat, opts) {
    if (!mat) return mat;
    const o = opts || {};
    state.wetList.push({
      mat,
      baseColor: mat.color ? mat.color.clone() : new T.Color(0xffffff),
      baseRough: o.baseRough !== undefined ? o.baseRough : (mat.roughness !== undefined ? mat.roughness : 0.85),
      wetRough: o.wetRough !== undefined ? o.wetRough : 0.18,
      darken: o.darken !== undefined ? o.darken : 0.36,
      snowFactor: o.snowFactor !== undefined ? o.snowFactor : 0.55,
      baseEnv: o.baseEnv !== undefined ? o.baseEnv : (mat.envMapIntensity !== undefined ? mat.envMapIntensity : 1.0),
      wetEnvBoost: o.wetEnvBoost !== undefined ? o.wetEnvBoost : 0.55,
      baseNs: o.ns !== undefined ? o.ns : (mat.normalScale ? mat.normalScale.x : 0.75),
      wetNs: o.wetNs !== undefined ? o.wetNs : (o.ns !== undefined ? o.ns * 0.65 : 0.45),
    });
    if (state.envMaterials.indexOf(mat) < 0) {
      state.envMaterials.push(mat);
      mat.userData.ankBaseEnv = o.baseEnv !== undefined ? o.baseEnv : (mat.envMapIntensity !== undefined ? mat.envMapIntensity : 1.0);
    }
    return mat;
  }

  function trackEnvMaterial(mat, baseEnv) {
    if (!mat) return mat;
    mat.envMapIntensity = baseEnv;
    mat.userData.ankBaseEnv = baseEnv;
    if (state.envMaterials.indexOf(mat) < 0) {
      state.envMaterials.push(mat);
    }
    return mat;
  }

  function buildAllMaterials() {
    const m = state.materials;
    if (m.buildingApartman) return m;
    const t = buildAllTextures();

    // --- 6 Distinct Architectural Building PBR Materials ---
    const makeBldgMat = (style, map, normalMap, roughnessMap, emissiveMap, opts) => {
      const mat = new T.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new T.Vector2(opts.ns, opts.ns),
        roughnessMap,
        roughness: opts.roughness !== undefined ? opts.roughness : 1.0,
        metalnessMap: opts.metalnessMap || null,
        metalness: opts.metalness,
        vertexColors: true,
        emissive: new T.Color(0xffffff),
        emissiveMap,
        emissiveIntensity: 1.0,
        envMapIntensity: opts.env,
      });
      attachBuildingShader(mat, style);
      return trackEnvMaterial(mat, opts.env);
    };

    m.buildingModern = makeBldgMat('modern', t.modern, t.modernNormal, t.modernRough, t.modernEmissive, {
      ns: 0.72, metalness: 0.62, metalnessMap: t.modernMetal, env: 1.55,
    });
    m.buildingApartman = makeBldgMat('apartman', t.apartman, t.apartmanNormal, t.apartmanRough, t.apartmanEmissive, {
      ns: 0.88, metalness: 0.08, env: 0.85,
    });
    m.buildingHistoric = makeBldgMat('historic', t.historic, t.historicNormal, t.historicRough, t.historicEmissive, {
      ns: 1.05, metalness: 0.05, env: 0.72,
    });
    m.buildingCommercial = makeBldgMat('commercial', t.commercial, t.commercialNormal, t.commercialRough, t.commercialEmissive, {
      ns: 0.82, metalness: 0.25, env: 1.05,
    });
    m.buildingIndustrial = makeBldgMat('industrial', t.industrial, t.industrialNormal, t.industrialRough, t.industrialEmissive, {
      ns: 1.12, metalness: 0.75, metalnessMap: t.industrialMetal, env: 0.96,
    });
    m.buildingMosque = makeBldgMat('mosque', t.mosque, t.mosqueNormal, t.mosqueRough, t.mosqueEmissive, {
      ns: 0.94, metalness: 0.04, env: 0.82,
    });

    // --- Roofs ---
    m.roofFlat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: t.roofFlat,
      normalMap: t.roofFlatNormal,
      normalScale: new T.Vector2(0.7, 0.7),
      roughnessMap: t.roofFlatRough,
      roughness: 0.95,
      metalness: 0.04,
      envMapIntensity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -0.5,
      polygonOffsetUnits: -0.5,
    });
    attachRoofWeatherShader(m.roofFlat, 'flat');
    trackEnvMaterial(m.roofFlat, 0.65);

    m.roofTile = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: t.roofTile,
      normalMap: t.roofTileNormal,
      normalScale: new T.Vector2(1.15, 1.15),
      roughnessMap: t.roofTileRough,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.70,
    });
    attachRoofWeatherShader(m.roofTile, 'tile');
    trackEnvMaterial(m.roofTile, 0.70);

    // --- Roads / Sidewalks / Curbs / Rail (all tracked in wetList!) ---
    const makeSurfaceMat = (opts) => {
      const mat = new T.MeshStandardMaterial({
        color: opts.color !== undefined ? opts.color : 0xffffff,
        map: opts.map || null,
        normalMap: opts.normalMap || null,
        normalScale: new T.Vector2(opts.ns || 0.75, opts.ns || 0.75),
        roughnessMap: opts.roughnessMap || null,
        roughness: opts.baseRough !== undefined ? opts.baseRough : 0.85,
        metalness: opts.metalness !== undefined ? opts.metalness : 0.05,
        envMapIntensity: opts.baseEnv !== undefined ? opts.baseEnv : 0.95,
        depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true,
        polygonOffset: opts.polygonOffset !== undefined ? opts.polygonOffset : true,
        polygonOffsetFactor: opts.poFactor !== undefined ? opts.poFactor : -0.3,
        polygonOffsetUnits: opts.poUnits !== undefined ? opts.poUnits : -0.8,
      });
      return registerWetMaterial(mat, opts);
    };

    m.road2 = attachRoadWetnessShader(makeSurfaceMat({
      map: t.road2, normalMap: t.road2Normal, roughnessMap: t.road2Rough, ns: 0.62, wetNs: 0.34,
      baseRough: 0.94, wetRough: 0.24, darken: 0.26, snowFactor: 0.14, metalness: 0.08, baseEnv: 1.08, wetEnvBoost: 1.02,
      depthWrite: true, poFactor: -0.7, poUnits: -1.6,
    }), 'road2');
    m.road4 = attachRoadWetnessShader(makeSurfaceMat({
      map: t.road4, normalMap: t.road4Normal, roughnessMap: t.road4Rough, ns: 0.62, wetNs: 0.34,
      baseRough: 0.94, wetRough: 0.22, darken: 0.26, snowFactor: 0.12, metalness: 0.08, baseEnv: 1.14, wetEnvBoost: 1.08,
      depthWrite: true, poFactor: -0.9, poUnits: -2.0,
    }), 'road4');
    m.roadPlain = attachRoadWetnessShader(makeSurfaceMat({
      map: t.roadPlain, normalMap: t.roadPlainNormal, roughnessMap: t.roadPlainRough, ns: 0.56, wetNs: 0.32,
      baseRough: 0.94, wetRough: 0.24, darken: 0.24, snowFactor: 0.20, metalness: 0.06, baseEnv: 1.0, wetEnvBoost: 0.90,
      depthWrite: true, poFactor: -0.5, poUnits: -1.2,
    }), 'roadPlain');
    m.roadIntersection = attachRoadWetnessShader(makeSurfaceMat({
      map: t.roadPlain, normalMap: t.roadPlainNormal, roughnessMap: t.roadPlainRough, ns: 0.56, wetNs: 0.32,
      baseRough: 0.94, wetRough: 0.24, darken: 0.24, snowFactor: 0.20, metalness: 0.06, baseEnv: 1.0, wetEnvBoost: 0.90,
      depthWrite: true, poFactor: -1.1, poUnits: -2.4,
    }), 'roadIntersection');
    m.crosswalk = attachRoadWetnessShader(makeSurfaceMat({
      map: t.crosswalk, normalMap: t.crosswalkNormal, roughnessMap: t.crosswalkRough, ns: 0.58, wetNs: 0.28,
      baseRough: 0.86, wetRough: 0.22, darken: 0.22, snowFactor: 0.22, metalness: 0.04, baseEnv: 0.92, wetEnvBoost: 0.82,
      depthWrite: false, poFactor: -1.3, poUnits: -3.0,
    }), 'crosswalk');
    m.median = makeSurfaceMat({
      map: t.median, normalMap: t.medianNormal, roughnessMap: t.medianRough, ns: 0.92, wetNs: 0.52,
      baseRough: 0.88, wetRough: 0.24, darken: 0.28, snowFactor: 0.72, metalness: 0.04, baseEnv: 0.82, wetEnvBoost: 0.52,
      depthWrite: true, polygonOffset: false,
    });
    m.bridgeDeck = makeSurfaceMat({
      map: t.bridgeDeck, normalMap: t.bridgeDeckNormal, roughnessMap: t.bridgeDeckRough, ns: 0.86, wetNs: 0.48,
      baseRough: 0.88, wetRough: 0.26, darken: 0.30, snowFactor: 0.65, metalness: 0.05, baseEnv: 0.78, wetEnvBoost: 0.48,
      depthWrite: true, polygonOffset: false,
    });
    m.tactileYellow = attachRoadWetnessShader(makeSurfaceMat({
      map: t.tactileYellow, normalMap: t.tactileYellowNormal, roughnessMap: t.tactileYellowRough, ns: 1.12, wetNs: 0.68,
      baseRough: 0.84, wetRough: 0.22, darken: 0.22, snowFactor: 0.58, metalness: 0.05, baseEnv: 0.86, wetEnvBoost: 0.64,
      depthWrite: false, poFactor: -0.6, poUnits: -1.5,
    }), 'tactileYellow');
    m.roadDecal = attachRoadWetnessShader(registerWetMaterial(new T.MeshStandardMaterial({
      color: 0xffffff,
      map: t.roadDecal,
      normalMap: t.roadDecalNormal,
      normalScale: new T.Vector2(0.88, 0.88),
      roughnessMap: t.roadDecalRough,
      roughness: 0.88,
      metalness: 0.16,
      envMapIntensity: 1.0,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -3.5,
    }), {
      ns: 0.88, wetNs: 0.52, baseRough: 0.88, wetRough: 0.22, darken: 0.24, snowFactor: 0.18, baseEnv: 1.0, wetEnvBoost: 0.85,
    }), 'roadDecal');
    m.sidewalk = attachRoadWetnessShader(makeSurfaceMat({
      map: t.sidewalk, normalMap: t.sidewalkNormal, roughnessMap: t.sidewalkRough, ns: 0.96, wetNs: 0.48,
      baseRough: 0.92, wetRough: 0.23, darken: 0.28, snowFactor: 0.48, metalness: 0.04, baseEnv: 0.84, wetEnvBoost: 0.68,
      depthWrite: true, poFactor: -0.3, poUnits: -0.8,
    }), 'sidewalk');
    m.footpath = attachRoadWetnessShader(makeSurfaceMat({
      color: 0xa49e93, map: t.sidewalk, normalMap: t.sidewalkNormal, roughnessMap: t.sidewalkRough, ns: 0.88,
      baseRough: 0.92, wetRough: 0.25, darken: 0.28, snowFactor: 0.76, metalness: 0.03, baseEnv: 0.74, wetEnvBoost: 0.52,
      depthWrite: true, poFactor: -0.3, poUnits: -0.8,
    }), 'footpath');
    m.curb = makeSurfaceMat({
      map: t.curb, normalMap: t.curbNormal, roughnessMap: t.curbRough, ns: 0.9,
      baseRough: 0.86, wetRough: 0.24, darken: 0.30, snowFactor: 0.68, metalness: 0.05, baseEnv: 0.82, wetEnvBoost: 0.48,
      depthWrite: true, polygonOffset: false,
    });
    m.rail = makeSurfaceMat({
      color: 0x625d55, normalMap: t.groundSteppeNormal, ns: 0.65,
      baseRough: 0.84, wetRough: 0.28, darken: 0.30, snowFactor: 0.52, metalness: 0.22, baseEnv: 0.85, wetEnvBoost: 0.4,
      depthWrite: true, poFactor: -1.0, poUnits: -2.2,
    });

    // --- Nature & Terrain ---
    m.parkGrass = makeSurfaceMat({
      map: t.parkGrass, normalMap: t.parkGrassNormal, ns: 0.68,
      baseRough: 0.94, wetRough: 0.58, darken: 0.24, snowFactor: 0.86, metalness: 0.0, baseEnv: 0.48, wetEnvBoost: 0.22,
      depthWrite: true, poFactor: -0.2, poUnits: -0.5,
    });
    m.groundSteppe = makeSurfaceMat({
      map: t.groundSteppe, normalMap: t.groundSteppeNormal, ns: 0.78,
      baseRough: 0.96, wetRough: 0.62, darken: 0.28, snowFactor: 0.82, metalness: 0.0, baseEnv: 0.46, wetEnvBoost: 0.18,
      depthWrite: true, polygonOffset: false,
    });

    // --- Animated Reflective Water ---
    m.water = new T.MeshStandardMaterial({
      color: 0x1e5c78,
      normalMap: t.waterNormal,
      normalScale: new T.Vector2(0.55, 0.55),
      roughness: 0.08,
      metalness: 0.25,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -0.4,
      polygonOffsetUnits: -1.0,
    });
    trackEnvMaterial(m.water, 1.65);

    // Pre-build OSM area kind materials (1..9) matching game.js AREA_ORD
    for (let k = 1; k <= 9; k++) {
      if (k === 1) {
        state.areaMaterials[k] = m.water;
      } else if (k === 2 || k === 3) {
        const am = makeSurfaceMat({
          color: k === 2 ? 0xcfdac0 : 0xb2c2a2,
          map: t.parkGrass, normalMap: t.parkGrassNormal, ns: 0.6,
          baseRough: 0.94, wetRough: 0.60, darken: 0.24, snowFactor: 0.86, metalness: 0.0, baseEnv: 0.48, wetEnvBoost: 0.2,
          depthWrite: true, poFactor: -0.2, poUnits: -0.5,
        });
        state.areaMaterials[k] = am;
      } else if (k === 4 || k === 5) {
        const am = attachRoadWetnessShader(makeSurfaceMat({
          color: k === 4 ? 0xd8d4cc : 0xe2ddd4,
          map: t.sidewalk, normalMap: t.sidewalkNormal, roughnessMap: t.sidewalkRough, ns: 0.76,
          baseRough: 0.90, wetRough: 0.22, darken: 0.30, snowFactor: 0.72, metalness: 0.04, baseEnv: 0.78, wetEnvBoost: 0.62,
          depthWrite: true, poFactor: -0.2, poUnits: -0.5,
        }), 'area_' + k);
        state.areaMaterials[k] = am;
      } else {
        const am = makeSurfaceMat({
          color: AREA_BASE_COLORS[k] || 0x99958c,
          normalMap: t.groundSteppeNormal, ns: 0.5,
          baseRough: k === 9 ? 0.88 : 0.94, wetRough: k === 9 ? 0.22 : 0.46, darken: 0.28, snowFactor: 0.74, metalness: k === 9 ? 0.06 : 0.0,
          baseEnv: 0.55, wetEnvBoost: k === 9 ? 0.54 : 0.22,
          depthWrite: true, poFactor: -0.2, poUnits: -0.5,
        });
        if (k === 9) attachRoadWetnessShader(am, 'area_9');
        state.areaMaterials[k] = am;
      }
    }

    return m;
  }

  function getAreaMat(kind) {
    buildAllMaterials();
    return state.areaMaterials[kind] || state.areaMaterials[6] || state.materials.sidewalk;
  }

  function getBuildingMat(category) {
    buildAllMaterials();
    const m = state.materials;
    if (category === 1 || category === 'modern') return m.buildingModern;
    if (category === 2 || category === 'commercial') return m.buildingCommercial;
    if (category === 3 || category === 'historic') return m.buildingHistoric;
    if (category === 4 || category === 'mosque') return m.buildingMosque;
    if (category === 5 || category === 'industrial') return m.buildingIndustrial;
    return m.buildingApartman;
  }

  /**
   * Per-frame material updates: night windows, wet asphalt sheen, snow frost, scrolling water ripples.
   * Zero allocations in hot loop.
   */
  function updateMaterials(dt, atm) {
    const d = dt || 0.016;
    const a = atm || {};
    const night = clamp(a.night || 0, 0, 1);
    const wet = clamp(a.wet || 0, 0, 1);
    const snow = clamp(a.snow || 0, 0, 1);
    const rain = clamp(a.rain || 0, 0, 1);

    sharedUniforms.uNight.value = night;
    sharedUniforms.uWet.value = wet;
    sharedUniforms.uSnow.value = snow;
    sharedUniforms.uTime.value += d;
    sharedUniforms.uWind.value = clamp(a.wind || (0.28 + rain * 0.55 + snow * 0.45), 0, 2.5);
    const sunV = a.sunV || a.L;
    if (sunV && typeof sunV.x === 'number') {
      sharedUniforms.uSunDir.value.set(sunV.x, sunV.y, sunV.z).normalize();
      const sunElev = sharedUniforms.uSunDir.value.y;
      sharedUniforms.uGolden.value = clamp(Math.exp(-Math.pow((sunElev - 0.14) / 0.24, 2)) * (1.0 - night * 0.8) * (1.0 - rain * 0.7), 0, 1);
    }

    // Smooth wet asphalt / sidewalk roughness & color darkening + winter snow frost
    const wl = state.wetList;
    for (let i = 0; i < wl.length; i++) {
      const e = wl[i];
      const mat = e.mat;
      const darkMul = 1.0 - e.darken * wet;
      _tmpCol.copy(e.baseColor).multiplyScalar(darkMul);
      if (snow > 0.001) {
        _tmpCol.lerp(_snowCol, snow * e.snowFactor * (1.0 - 0.35 * wet));
      }
      mat.color.copy(_tmpCol);

      let targetRough = lerp(e.baseRough, e.wetRough, wet);
      if (snow > 0.001) {
        targetRough = lerp(targetRough, 0.84, snow * e.snowFactor * 0.72);
      }
      mat.roughness = targetRough;

      const envBase = e.baseEnv * state.envScale;
      mat.envMapIntensity = envBase * (1.0 + e.wetEnvBoost * wet) * (1.0 - 0.12 * night);
      if (mat.normalScale && mat.normalMap) {
        const ns = lerp(e.baseNs, e.wetNs, wet);
        mat.normalScale.set(ns, ns);
      }
    }

    // Animated scrolling water ripples & subtle swell normal breathing
    const wn = state.textures.waterNormal;
    if (wn) {
      wn.offset.x = (wn.offset.x + d * 0.032) % 1.0;
      wn.offset.y = (wn.offset.y + d * 0.019) % 1.0;
    }
    const waterMat = state.materials.water;
    if (waterMat) {
      const t = sharedUniforms.uTime.value;
      const windAmp = 0.50 + rain * 0.36;
      waterMat.normalScale.set(
        windAmp + Math.sin(t * 0.9) * 0.08,
        windAmp + Math.cos(t * 0.7) * 0.08
      );
      waterMat.envMapIntensity = (1.65 - 0.35 * night) * state.envScale;
    }
  }

  /* ================= 4. 4-TIER GRAPHICS QUALITY & POST-PROCESS ================= */

  function detectDefaultQuality(renderer) {
    try {
      if (!renderer || !renderer.capabilities) return 1;
      const isWebGL2 = !!renderer.capabilities.isWebGL2;
      const maxTex = renderer.capabilities.maxTextureSize || 0;
      const gl = renderer.getContext ? renderer.getContext() : null;
      let gpu = '';
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          gpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        }
      }
      const lowGpu = /swiftshader|llvmpipe|software|basic render driver|microsoft basic|mesa offscreen|virtualbox|vmware/i.test(gpu);
      if (lowGpu) return 1;
      if (!isWebGL2 || maxTex < 4096) return 1;

      const weakMobile = /adreno\s*[1-5]|mali-t|mali-4|mali-g3|mali-g5[0-2]|powervr|intel\s*\(r\)\s*hd/i.test(gpu);
      if (weakMobile) return 1;

      const ultraGpu = /rtx\s*(30[7-9]0|40[6-9]0|50\d0)|rx\s*(6[89]00|7[7-9]00|8\d00)|apple\s*m[2-9]\s*(pro|max|ultra)|radeon\s*pro\s*w[67]/i.test(gpu);
      const mem = navigator.deviceMemory || 0;
      if (ultraGpu && maxTex >= 16384 && (mem === 0 || mem >= 8)) {
        return 3;
      }
      return 2;
    } catch (e) {
      return 2;
    }
  }

  const FINAL_SHADER_AAA = {
    uniforms: {
      tDiffuse:   { value: null },
      uTexel:     { value: new T.Vector2(1 / 1280, 1 / 720) },
      exposure:   { value: 1.14 },
      contrast:   { value: 1.08 },
      saturation: { value: 1.12 },
      vig:        { value: 0.42 },
      uRain:      { value: 0.0 },
      uNight:     { value: 0.0 },
      uHaze:      { value: 0.06 },
      uHazeCol:   { value: new T.Color(0xc8d8e8) },
      uClarity:   { value: 0.22 },
      uSRGB:      { value: 1.0 },
      uDesat:     { value: 0.0 },
      uDesatMode: { value: 0.0 },
      uBoost:     { value: 0.0 },
      uGolden:    { value: 0.25 },
      uTime:      { value: 0.0 },
      uSunScreen: { value: new T.Vector2(0.5, 0.7) },
      uSunVis:    { value: 0.0 },
      uPhotoFilter: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float exposure;
uniform float contrast;
uniform float saturation;
uniform float vig;
uniform float uRain;
uniform float uNight;
uniform float uHaze;
uniform vec3 uHazeCol;
uniform float uClarity;
uniform float uSRGB;
uniform float uDesat;
uniform float uDesatMode;
uniform float uBoost;
uniform float uGolden;
uniform float uTime;
uniform vec2 uSunScreen;
uniform float uSunVis;
uniform float uPhotoFilter;
varying vec2 vUv;

vec3 ankACES(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 q = vUv - 0.5;
  float distC = length(q);
  vec3 c = texture2D(tDiffuse, vUv).rgb;

  // GTA Nitro / High-Speed micro radial edge clarity & subtle directional split
  if (uBoost > 0.001) {
    vec2 rDir = distC > 0.001 ? q / distC : vec2(0.0);
    float edgeMask = smoothstep(0.18, 0.72, distC) * uBoost;
    float caOff = edgeMask * 0.0042;
    float cr = texture2D(tDiffuse, vUv + rDir * caOff).r;
    float cb = texture2D(tDiffuse, vUv - rDir * caOff).b;
    c.r = mix(c.r, cr, 0.65);
    c.b = mix(c.b, cb, 0.65);
  }

  // Subtle radial depth-clarity unsharp polish (boosted gently at edges during Nitro)
  float effClarity = uClarity + uBoost * smoothstep(0.16, 0.74, distC) * 0.34;
  if (effClarity > 0.001) {
    vec3 blur = (
      texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb +
      texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb +
      texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb +
      texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb
    ) * 0.25;
    vec3 detail = clamp(c - blur, vec3(-0.20), vec3(0.20));
    float centerW = 1.0 - smoothstep(0.15, 0.78, length(vUv - vec2(0.5, 0.52)));
    float mixW = mix(0.45 + 0.55 * centerW, 1.0, uBoost * 0.75);
    c = max(vec3(0.0), c + detail * effClarity * mixW);
  }

  // Crisp aerial depth haze near upper horizon (sunlit golden scatter by day, veiled slate in rain)
  if (uHaze > 0.001) {
    float horizonBand = smoothstep(0.24, 0.88, vUv.y);
    float crispDay = (1.0 - uNight) * (1.0 - uRain * 0.75);
    vec3 hazeTint = mix(uHazeCol, vec3(0.82, 0.90, 0.98), crispDay * 0.26);
    hazeTint = mix(hazeTint, vec3(1.02, 0.84, 0.62), uGolden * crispDay * (0.34 + 0.14 * uSunVis));
    float hazeAmt = clamp(horizonBand * (uHaze + uGolden * crispDay * 0.025), 0.0, 0.27);
    c = mix(c, hazeTint * (1.0 - 0.55 * uNight), hazeAmt);
  }

  // GTA V Volumetric Mie sun-shaft halo + subtle horizontal golden anamorphic lens streak (linear HDR space)
  if (uSunVis > 0.001) {
    float aspect = clamp(uTexel.y / max(uTexel.x, 1e-6), 0.5, 3.0);
    vec2 sd = vUv - uSunScreen;
    vec2 sdA = vec2(sd.x * aspect, sd.y);
    float sDist = length(sdA);
    float sAng = atan(sdA.y, sdA.x);

    // Broad atmospheric Mie scatter + tight golden solar corona + soft volumetric shafts
    float mieWide = exp(-sDist * 2.25) * 0.22;
    float mieCore = exp(-sDist * 7.8) * 0.30;
    float rayMod = 0.78 + 0.22 * sin(sAng * 7.0 + uTime * 0.14) * cos(sAng * 5.0 - uTime * 0.10);
    float sunShaft = exp(-sDist * 3.35) * rayMod * 0.11;
    float skySpill = smoothstep(-0.06, 0.52, vUv.y) * 0.62 + 0.38;

    // Subtle horizontal golden anamorphic lens streak
    float anamY = exp(-abs(sd.y) * 46.0);
    float anamX = exp(-abs(sd.x) * 2.75);
    float anamStreak = anamY * anamX * (0.14 + 0.10 * uGolden);

    // Delicate opposite-quadrant warm lens ghost
    vec2 gDelta = vUv - (vec2(1.0) - uSunScreen);
    float gDist = length(vec2(gDelta.x * aspect, gDelta.y));
    float ghostRing = smoothstep(0.065, 0.0, abs(gDist - 0.085)) * 0.028;

    vec3 sunGlowCol = mix(vec3(1.00, 0.91, 0.76), vec3(1.08, 0.72, 0.36), uGolden);
    vec3 anamCol = mix(vec3(1.00, 0.87, 0.64), vec3(1.12, 0.68, 0.30), uGolden);
    c += (sunGlowCol * (mieWide + mieCore + sunShaft) * skySpill + anamCol * (anamStreak + ghostRing)) * uSunVis;
  }

  // Exposure (+ subtle Nitro brightness energy) + ACES Filmic tone mapping
  c = ankACES(c * (exposure + uBoost * 0.09));

  // GTA V Los Santos golden-hour split-toning: warm sunlit gold highlights + cool turquoise-cobalt shadows
  float dayAmt = (1.0 - uNight) * (1.0 - uRain * 0.80);
  if (dayAmt > 0.01) {
    float lumD = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 coolSkySh = mix(vec3(0.955, 0.985, 1.028), vec3(0.895, 0.978, 1.068), uGolden);
    vec3 warmSunHi = mix(vec3(1.045, 1.015, 0.960), vec3(1.125, 1.005, 0.855), uGolden);
    vec3 dayGrade = mix(coolSkySh, warmSunHi, smoothstep(0.14, 0.76, lumD));
    c *= mix(vec3(1.0), dayGrade, dayAmt * (0.48 + 0.38 * uGolden));
  }

  // Cinematic shadow/highlight tint for rain & night (preserves crisp neon, headlights & red/blue sirens)
  if (uRain > 0.01) {
    c *= mix(vec3(1.0), vec3(0.91, 0.96, 1.04), uRain * 0.58);
  }
  if (uNight > 0.01) {
    float lumN = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float maxCh = max(c.r, max(c.g, c.b));
    float minCh = min(c.r, min(c.g, c.b));
    float emissivePop = smoothstep(0.32, 0.78, maxCh) * (0.45 + 0.55 * smoothstep(0.16, 0.52, maxCh - minCh));
    vec3 coolSh = vec3(0.91, 0.97, 1.09);
    vec3 warmHi = vec3(1.06, 1.01, 0.94);
    c *= mix(vec3(1.0), mix(coolSh, warmHi, smoothstep(0.18, 0.72, lumN)), uNight * 0.54 * (1.0 - emissivePop * 0.58));
    c = clamp(c + c * (emissivePop * uNight * 0.09), 0.0, 1.0);
  }

  // Gentle filmic S-curve shadow contrast without crushing blacks
  vec3 lifted = max(c, vec3(0.0)) + vec3(0.004 * (1.0 - uNight));
  vec3 sCurve = lifted * lifted * (3.0 - 2.0 * clamp(lifted, 0.0, 1.0));
  c = clamp(mix(c, sCurve, 0.18), 0.0, 1.0);

  // Contrast & saturation grading
  c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(luma), c, saturation + uBoost * 0.10), 0.0, 1.0);

  // Photo Mode Color Filter Grading (0: Doğal, 1: Altın Saat / Warm Film, 2: Sinema Teal-Orange, 3: Noir B&W + Grain)
  float pfVigBoost = 0.0;
  if (uPhotoFilter > 0.5) {
    float pfLum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (uPhotoFilter < 1.5) {
      // 1: Altın Saat / Warm Film
      vec3 warmHi = c * vec3(1.14, 1.03, 0.84) + vec3(0.032, 0.014, 0.0);
      vec3 warmSh = c * vec3(1.04, 0.98, 0.90);
      c = clamp(mix(warmSh, warmHi, smoothstep(0.18, 0.82, pfLum)), 0.0, 1.0);
      c = clamp((c - 0.5) * 1.06 + 0.5, 0.0, 1.0);
    } else if (uPhotoFilter < 2.5) {
      // 2: Sinema Teal-Orange + slight contrast
      vec3 tealSh = vec3(0.84, 1.04, 1.12);
      vec3 orangeHi = vec3(1.16, 1.00, 0.82);
      c = clamp(c * mix(tealSh, orangeHi, smoothstep(0.20, 0.78, pfLum)), 0.0, 1.0);
      c = clamp((c - 0.5) * 1.14 + 0.5, 0.0, 1.0);
      float cLum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = clamp(mix(vec3(cLum), c, 1.10), 0.0, 1.0);
    } else {
      // 3: Noir high-contrast B&W with subtle film grain
      float bw = clamp((pfLum - 0.48) * 1.38 + 0.48, 0.0, 1.0);
      bw = mix(bw, bw * bw * (3.0 - 2.0 * bw), 0.45);
      float grain = fract(sin(dot(vUv * vec2(1280.0, 720.0) + vec2(fract(uTime) * 37.0, fract(uTime * 1.3) * 53.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c = clamp(vec3(bw + grain * 0.065) * vec3(1.01, 1.00, 0.98), 0.0, 1.0);
      pfVigBoost = 0.24;
    }
  }

  // Slight warm golden Nitro peripheral speed-glow
  if (uBoost > 0.001) {
    float rimGlow = smoothstep(0.28, 0.78, distC) * uBoost;
    c += vec3(0.18, 0.11, 0.03) * rimGlow * (0.65 + 0.35 * sin(uTime * 14.0));
    c = clamp(c, 0.0, 1.0);
  }

  // GTA WASTED / BUSTED cinematic desaturation + red/blue vignette tint
  if (uDesat > 0.001) {
    float dAmt = clamp(uDesat, 0.0, 1.0);
    float dLum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Cool high-contrast desaturated silver tone
    vec3 grey = clamp((vec3(dLum) - 0.44) * (1.0 + 0.24 * dAmt) + 0.42, 0.0, 1.0) * vec3(0.95, 0.97, 1.02);
    c = mix(c, grey, dAmt * 0.92);
    float dVig = smoothstep(0.18, 0.76, distC) * dAmt;
    float flash = 0.5 + 0.5 * sin(uTime * 5.0);
    vec3 wastedTint = mix(vec3(0.68, 0.12, 0.14), vec3(0.14, 0.24, 0.56), smoothstep(0.35, 0.95, abs(q.y) + 0.2) * 0.28);
    vec3 bustedTint = mix(vec3(0.86, 0.16, 0.18), vec3(0.16, 0.38, 0.96), step(0.0, q.x) * (0.35 + 0.65 * flash) + (1.0 - step(0.0, q.x)) * (0.65 - 0.65 * flash));
    vec3 dEdgeCol = mix(wastedTint, bustedTint, clamp(uDesatMode, 0.0, 1.0));
    c = mix(c, dEdgeCol * (0.35 + 0.65 * dLum), dVig * 0.62);
  }

  // Subtle vignette
  c *= 1.0 - dot(q, q) * (vig + uDesat * 0.28 + pfVigBoost);

  // Linear -> sRGB output encoding when rendering from HDR composer directly to screen
  if (uSRGB > 0.5) {
    c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  }
  gl_FragColor = vec4(c, 1.0);
}`,
  };

  function createComposer(renderer, scene, camera, width, height) {
    if (state.hdrSupported === false) return null;
    if (!renderer || !scene || !camera) return null;
    try {
      const caps = renderer.capabilities;
      const exts = renderer.extensions;
      const hasFloat = exts && (exts.has('EXT_color_buffer_float') || exts.has('EXT_color_buffer_half_float'));
      if (!(caps && caps.isWebGL2 && hasFloat && T.EffectComposer && T.RenderPass && T.UnrealBloomPass && T.ShaderPass)) {
        state.hdrSupported = false;
        return null;
      }

      const w = Math.max(1, width || window.innerWidth || 1280);
      const h = Math.max(1, height || window.innerHeight || 720);
      const pr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
      const rw = Math.max(1, Math.floor(w * pr));
      const rh = Math.max(1, Math.floor(h * pr));

      let rt = null;
      try {
        if (typeof T.WebGLMultisampleRenderTarget === 'function') {
          const gl = renderer.getContext();
          const maxSamples = gl && gl.MAX_SAMPLES ? gl.getParameter(gl.MAX_SAMPLES) : 4;
          const samples = Math.min(4, maxSamples || 0);
          if (samples >= 2) {
            rt = new T.WebGLMultisampleRenderTarget(rw, rh, {
              type: T.HalfFloatType,
              format: T.RGBAFormat,
              minFilter: T.LinearFilter,
              magFilter: T.LinearFilter,
            });
            rt.samples = samples;
          }
        }
      } catch (msaaErr) {
        rt = null;
      }
      if (!rt) {
        rt = new T.WebGLRenderTarget(rw, rh, {
          type: T.HalfFloatType,
          format: T.RGBAFormat,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
        });
      }

      const composer = new T.EffectComposer(renderer, rt);
      if (typeof composer.setPixelRatio === 'function') composer.setPixelRatio(pr);
      composer.setSize(w, h);
      composer.addPass(new T.RenderPass(scene, camera));

      const bloomPass = new T.UnrealBloomPass(
        new T.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.16,
        0.48,
        1.0
      );
      composer.addPass(bloomPass);

      const finalPass = new T.ShaderPass(FINAL_SHADER_AAA);
      finalPass.uniforms.uTexel.value.set(1 / rw, 1 / rh);
      composer.addPass(finalPass);

      state.composer = composer;
      state.bloomPass = bloomPass;
      state.finalPass = finalPass;
      state.camera = camera;
      state.hdrSupported = true;
      return { composer, bloomPass, finalPass };
    } catch (e) {
      console.warn('[Graphics] createComposer fallback:', e);
      state.hdrSupported = false;
      state.composer = null;
      state.bloomPass = null;
      state.finalPass = null;
      return null;
    }
  }

  function updateFinalPass(finalPass, atm, width, height, camera) {
    const fp = finalPass || state.finalPass;
    if (!fp || !fp.uniforms) return;
    const u = fp.uniforms;
    const a = atm || {};
    const night = clamp(a.night || 0, 0, 1);
    const rain = clamp(a.rain || 0, 0, 1);
    const fogAmt = clamp(a.fogAmount !== undefined ? a.fogAmount : (a.fogFactor !== undefined ? a.fogFactor : rain * 0.65), 0, 1);
    const sunElev = (a.sunV && typeof a.sunV.y === 'number') ? a.sunV.y : 0.45;
    const golden = clamp(Math.exp(-Math.pow((sunElev - 0.14) / 0.24, 2)) * (1.0 - night * 0.8) * (1.0 - rain * 0.7), 0, 1);
    const boost = clamp(a.boost !== undefined ? a.boost : (u.uBoost ? u.uBoost.value : 0), 0, 1);

    if (u.exposure) u.exposure.value = 1.15 - night * 0.34 - rain * 0.06 + golden * 0.03;
    if (u.uNight) u.uNight.value = night;
    if (u.uRain) u.uRain.value = rain;
    if (u.uGolden) u.uGolden.value = golden;
    if (u.uPhotoFilter) u.uPhotoFilter.value = a.photoFilter || 0;
    sharedUniforms.uGolden.value = golden;
    if (a.sunV && typeof a.sunV.x === 'number') {
      sharedUniforms.uSunDir.value.set(a.sunV.x, a.sunV.y, a.sunV.z).normalize();
    }
    if (u.uTime) u.uTime.value = sharedUniforms.uTime.value;
    if (u.uHaze) u.uHaze.value = 0.048 + rain * 0.08 + fogAmt * 0.065;
    if (u.uHazeCol) {
      u.uHazeCol.value.copy(_dayHazeCol).lerp(_rainHazeCol, rain * 0.85).lerp(_nightHazeCol, night);
    }
    if (u.saturation) u.saturation.value = 1.13 + golden * 0.05 - rain * 0.14 - night * 0.05;
    if (u.uDesat && a.desat !== undefined) u.uDesat.value = clamp(a.desat, 0, 1);
    if (u.uDesatMode && a.desatMode !== undefined) u.uDesatMode.value = clamp(a.desatMode, 0, 1);
    if (u.uBoost && a.boost !== undefined) u.uBoost.value = boost;
    if (u.uTexel && width && height) {
      u.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
    }

    // Screen-space sun glare & anamorphic flare projection (zero per-frame GC)
    const cam = camera || a.camera || state.camera;
    const sunDir = (a.sunV && typeof a.sunV.x === 'number') ? a.sunV : null;
    let sunVis = 0;
    if (sunDir && cam && cam.position && typeof cam.getWorldDirection === 'function') {
      cam.getWorldDirection(_tmpCamFwd);
      _tmpSunNDC.copy(sunDir).normalize();
      const sunY = _tmpSunNDC.y;
      const facing = _tmpCamFwd.dot(_tmpSunNDC);
      _tmpSunWorld.copy(cam.position).addScaledVector(_tmpSunNDC, 1000);
      _tmpSunNDC.copy(_tmpSunWorld).project(cam);
      if (u.uSunScreen) {
        u.uSunScreen.value.set(_tmpSunNDC.x * 0.5 + 0.5, _tmpSunNDC.y * 0.5 + 0.5);
      }
      sunVis = clamp((facing - 0.35) / 0.65, 0, 1) * smoothstep(0.02, 0.22, sunY) * (1.0 - rain) * (1.0 - night);
    }
    if (u.uSunVis) u.uSunVis.value = sunVis;

    // Smooth cinematic HDR bloom tuning (golden-hour sun, headlights, neon signs, night sirens)
    const bp = state.bloomPass;
    if (bp && bp.enabled) {
      bp.threshold = clamp(1.02 - night * 0.08 - golden * 0.02, 0.92, 1.02);
      bp.strength = 0.15 + golden * 0.12 + night * 0.26 + boost * 0.16;
      bp.radius = 0.48 + night * 0.14;
    }
  }

  /**
   * Volumetric-Style Layered Sky Cloud Dome (Three.js r128 WebGL1/2 safe FBM shader).
   * Sits at r = 2100m inside the sky dome (2400m) with sunlit silver-gold cloud tops,
   * shaded blue-grey undersides, gentle wind drift, and weather-reactive thickening.
   */
  function createVolumetricCloudLayer(ThreeRef, scene) {
    const TR = ThreeRef || T;
    if (!TR) return null;

    const uniforms = {
      uTime:      { value: 0.0 },
      uSunDir:    { value: new TR.Vector3(0.42, 0.58, 0.68).normalize() },
      uCover:     { value: 0.36 },
      uNight:     { value: 0.0 },
      uRain:      { value: 0.0 },
      uSnow:      { value: 0.0 },
      uLightning: { value: 0.0 },
    };

    const mat = new TR.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: TR.BackSide,
      vertexShader: `varying vec3 vLocalDir;
void main() {
  vLocalDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: `uniform float uTime;
uniform vec3 uSunDir;
uniform float uCover;
uniform float uNight;
uniform float uRain;
uniform float uSnow;
uniform float uLightning;
varying vec3 vLocalDir;

float ankHash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float ankNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = ankHash2(i);
  float b = ankHash2(i + vec2(1.0, 0.0));
  float c = ankHash2(i + vec2(0.0, 1.0));
  float d = ankHash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 4-octave rotated FBM eliminates axis-aligned grid artifacts
float ankFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * ankNoise(p);
    p = rot * p * 2.04 + vec2(13.1, 7.7);
    a *= 0.49;
  }
  return v;
}

void main() {
  vec3 d = normalize(vLocalDir);
  if (d.y <= 0.015) discard;

  vec3 sDir = normalize(uSunDir);
  float horizonFade = smoothstep(0.02, 0.22, d.y);
  // Perspective-foreshortened curved cloud-deck projection
  vec2 skyUv = d.xz / (d.y + 0.16);

  // Layer 1: High wispy cirrus streaks drifting gently
  vec2 cirrusUv = skyUv * 0.72 + vec2(uTime * 0.018, -uTime * 0.005);
  float cirrusN = ankFbm(cirrusUv * vec2(1.6, 0.75));
  float cirrusMask = smoothstep(0.56 - uCover * 0.14, 0.88, cirrusN) * (1.0 - uRain * 0.65) * 0.42;

  // Layer 2: Volumetric-style primary cumulus / stratocumulus deck
  vec2 drift = vec2(uTime * 0.011, uTime * 0.0042);
  vec2 p = skyUv * 0.92 + drift;
  float baseN = ankFbm(p);
  float detailN = ankNoise(p * 3.1 - drift * 0.65);
  float rawD = baseN * 0.82 + detailN * 0.18;

  // Coverage threshold tightens smoothly during cloudy / rain / snow
  float covLow = mix(0.52, 0.22, uCover);
  float covHigh = mix(0.84, 0.58, uCover);
  float dens = smoothstep(covLow, covHigh, rawD);

  // Self-shadowing directional lighting offset toward the sun
  vec2 sunStep = sDir.xz * 0.14;
  float litN = ankFbm(p + sunStep);
  float sunLit = clamp((baseN - litN) * 2.8 + 0.56, 0.0, 1.0);
  // Secondary top-edge thickness brightening
  float topLight = clamp(sunLit * 0.72 + (1.0 - dens) * 0.38, 0.0, 1.0);

  // Sun elevation drives warm golden-hour silver-gold tops (multiply instead of pow to avoid NaN on negative sun elev)
  float twX = (sDir.y - 0.06) / 0.20;
  float twilight = exp(-(twX * twX)) * (1.0 - uNight * 0.55);
  float stormAmt = clamp(uRain * 0.85 + uSnow * 0.55 + uCover * 0.35, 0.0, 1.0);

  // Day sunlit silver-gold tops & cool blue-grey bottoms
  vec3 dayTop = mix(vec3(1.02, 0.99, 0.94), vec3(1.12, 0.82, 0.56), twilight * 0.82);
  vec3 dayBot = mix(vec3(0.54, 0.62, 0.73), vec3(0.56, 0.44, 0.50), twilight * 0.72);

  // Overcast / storm cloud palette
  vec3 stormTop = mix(vec3(0.62, 0.67, 0.74), vec3(0.76, 0.80, 0.86), uSnow * 0.7);
  vec3 stormBot = mix(vec3(0.24, 0.28, 0.34), vec3(0.42, 0.46, 0.52), uSnow * 0.65);

  vec3 topCol = mix(dayTop, stormTop, stormAmt * 0.82);
  vec3 botCol = mix(dayBot, stormBot, stormAmt * 0.85);

  // Night moonlight-silver rims & faint Ankara sodium-vapor underside warmth
  vec3 nightTop = vec3(0.18, 0.24, 0.36);
  vec3 nightBot = vec3(0.06, 0.08, 0.13) + vec3(0.05, 0.032, 0.02) * (1.0 - smoothstep(0.05, 0.55, d.y));
  topCol = mix(topCol, nightTop, uNight);
  botCol = mix(botCol, nightBot, uNight);

  vec3 cloudCol = mix(botCol, topCol, topLight);

  // Forward-scattering Mie silver-lining halo toward the sun
  float sunAlign = max(dot(d, sDir), 0.0001);
  float silver = pow(sunAlign, 8.0) * (1.0 - dens * 0.58) * (1.0 - uNight * 0.85) * (1.0 - uRain * 0.68);
  cloudCol += mix(vec3(0.55, 0.52, 0.44), vec3(0.75, 0.48, 0.22), twilight) * silver * 0.62;

  // Lightning underside flash during thunderstorms
  if (uLightning > 0.001) {
    cloudCol += vec3(0.72, 0.82, 1.0) * uLightning * (0.45 + 0.55 * (1.0 - topLight));
  }

  // Blend wispy cirrus with denser cumulus deck
  float combinedAlpha = clamp(cirrusMask + dens * (0.76 + 0.20 * uCover), 0.0, 0.94) * horizonFade;
  vec3 cirrusCol = mix(topCol * 1.04, mix(vec3(0.95, 0.96, 1.0), vec3(1.05, 0.82, 0.64), twilight * 0.7), 0.5);
  vec3 finalCol = mix(cirrusCol, cloudCol, smoothstep(0.04, 0.42, dens));

  // Subtle distance zenith-to-horizon softening
  float distHaze = smoothstep(0.32, 0.03, d.y);
  finalCol = mix(finalCol, mix(dayBot, nightBot, uNight) * (1.18 - 0.35 * stormAmt), distHaze * 0.45);

  if (combinedAlpha < 0.004) discard;
  gl_FragColor = vec4(finalCol, combinedAlpha);
}`,
    });

    const geo = new TR.SphereGeometry(2100, 48, 24);
    const mesh = new TR.Mesh(geo, mat);
    mesh.name = 'AnkaraVolumetricCloudLayer';
    mesh.renderOrder = -8;
    mesh.frustumCulled = false;

    if (scene && typeof scene.add === 'function') {
      scene.add(mesh);
    }

    function update(dt, atm, camPos) {
      const stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
      uniforms.uTime.value += stepDt;

      const a = atm || {};
      const night = clamp(a.night || 0, 0, 1);
      const rain = clamp(a.rain || 0, 0, 1);
      const snow = clamp(a.snow || 0, 0, 1);
      const fogF = clamp(a.fogFactor !== undefined ? a.fogFactor : (a.fogAmount || 0), 0, 1);
      const baseCover = a.cloudCover !== undefined ? a.cloudCover : (a.cloudy !== undefined ? a.cloudy : 0.28);
      const targetCover = clamp(Math.max(baseCover, rain * 0.92, snow * 0.88, fogF * 0.65), 0.12, 1.0);

      uniforms.uCover.value = lerp(uniforms.uCover.value, targetCover, clamp(stepDt * 1.4, 0, 1));
      uniforms.uNight.value = night;
      uniforms.uRain.value = rain;
      uniforms.uSnow.value = snow;
      uniforms.uLightning.value = clamp(a.lightning || 0, 0, 1);

      const sv = a.sunV || a.L;
      if (sv && typeof sv.x === 'number') {
        uniforms.uSunDir.value.set(sv.x, sv.y, sv.z).normalize();
      }

      if (camPos && typeof camPos.x === 'number') {
        mesh.position.set(camPos.x, camPos.y || 0, camPos.z);
      }
    }

    return { mesh, update };
  }

  /**
   * 4-Tier Quality Switcher (0: Düşük, 1: Orta, 2: Yüksek, 3: Ultra).
   * Returns scaling hints so traffic, pedestrian, tree, and tile streaming systems adapt automatically.
   */
  function applyQuality4(q, ctx) {
    const qi = clamp(Math.round(Number.isFinite(+q) ? +q : 2), 0, 3);
    const p = QUALITY_PRESETS[qi];
    const c = ctx || {};
    const renderer = c.renderer || state.renderer;
    const scene = c.scene || state.scene;
    const camera = c.camera;
    const sun = c.sun;
    const dpr = window.devicePixelRatio || 1;
    const pr = qi <= 1 ? p.pixelRatio : Math.min(dpr, p.pixelRatio);

    state.quality = qi;
    state.envScale = p.envScale;
    try { localStorage.setItem('gt_q', String(qi)); } catch (e) { /* ignore storage errors */ }

    if (renderer) {
      renderer.setPixelRatio(pr);
      const wantShadowType = qi >= 2 ? T.PCFSoftShadowMap : T.PCFShadowMap;
      if (renderer.shadowMap && renderer.shadowMap.type !== wantShadowType) {
        renderer.shadowMap.type = wantShadowType;
        renderer.shadowMap.needsUpdate = true;
      }
      if (renderer.shadowMap) {
        renderer.shadowMap.enabled = p.castShadow;
      }
      if (c.useSRGB !== false) {
        renderer.outputEncoding = T.sRGBEncoding;
      }
    }

    // Shadow map sizing & tuned frustum
    let appliedShadowSize = 0;
    if (sun && sun.shadow) {
      sun.castShadow = p.castShadow;
      if (p.castShadow) {
        const maxTex = (renderer && renderer.capabilities && renderer.capabilities.maxTextureSize) || 2048;
        appliedShadowSize = Math.min(p.shadowSize, maxTex);
        if (sun.shadow.mapSize.x !== appliedShadowSize || sun.shadow.mapSize.y !== appliedShadowSize) {
          sun.shadow.mapSize.set(appliedShadowSize, appliedShadowSize);
          if (sun.shadow.map) {
            sun.shadow.map.dispose();
            sun.shadow.map = null;
          }
        }
        const sc = sun.shadow.camera;
        if (sc) {
          sc.left = -p.frustum;
          sc.right = p.frustum;
          sc.top = p.frustum;
          sc.bottom = -p.frustum;
          if (typeof sc.updateProjectionMatrix === 'function') sc.updateProjectionMatrix();
        }
        sun.shadow.bias = p.bias;
        sun.shadow.normalBias = p.normalBias;
      }
    }

    // HDR EffectComposer + Bloom on High & Ultra (q >= 2)
    let composer = c.composer || state.composer;
    let bloomPass = c.bloomPass || state.bloomPass;
    let finalPass = c.finalPass || state.finalPass;
    const w = c.width || window.innerWidth || 1280;
    const h = c.height || window.innerHeight || 720;

    if (p.hdr) {
      if (typeof c.initComposer === 'function' && !composer) {
        try { c.initComposer(); } catch (e) { console.warn('[Graphics] ctx.initComposer:', e); }
        composer = c.composer || state.composer;
        bloomPass = c.bloomPass || state.bloomPass;
        finalPass = c.finalPass || state.finalPass;
      } else if (!composer && renderer && scene && camera) {
        const created = createComposer(renderer, scene, camera, w, h);
        if (created) {
          composer = created.composer;
          bloomPass = created.bloomPass;
          finalPass = created.finalPass;
        }
      }
    }

    if (camera) state.camera = camera;
    const useHDR = !!(p.hdr && composer);
    if (composer && useHDR) {
      if (typeof composer.setPixelRatio === 'function') composer.setPixelRatio(pr);
      composer.setSize(w, h);
    }
    if (bloomPass) {
      bloomPass.enabled = useHDR;
      bloomPass.strength = qi === 3 ? 0.22 : 0.16;
      bloomPass.radius = qi === 3 ? 0.56 : 0.46;
      bloomPass.threshold = qi === 3 ? 0.96 : 1.02;
    }
    if (finalPass && finalPass.uniforms) {
      if (finalPass.uniforms.uClarity) finalPass.uniforms.uClarity.value = qi === 3 ? 0.28 : 0.18;
      if (finalPass.uniforms.uSRGB) finalPass.uniforms.uSRGB.value = (useHDR && c.useSRGB !== false) ? 1.0 : 0.0;
      if (finalPass.uniforms.uTexel) finalPass.uniforms.uTexel.value.set(1 / Math.max(1, w * pr), 1 / Math.max(1, h * pr));
    }

    if (renderer) {
      renderer.toneMapping = useHDR ? T.NoToneMapping : T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = useHDR ? 1.0 : (qi === 0 ? 1.04 : 1.08);
    }

    // Update envMapIntensity on all tracked PBR materials
    for (let i = 0; i < state.envMaterials.length; i++) {
      const mat = state.envMaterials[i];
      if (mat && mat.userData) {
        mat.envMapIntensity = (mat.userData.ankBaseEnv !== undefined ? mat.userData.ankBaseEnv : 1.0) * p.envScale;
      }
    }

    // Tune fog distance gently with quality tier
    if (scene && scene.fog && c.fogNear !== undefined && c.fogFar !== undefined) {
      scene.fog.near = c.fogNear * p.fogScale;
      scene.fog.far = c.fogFar * p.fogScale;
    }

    // Refresh anisotropies if needed (low tier drops to 2x for bandwidth savings)
    const targetAniso = qi === 0 ? 2 : qi === 1 ? 4 : Math.min(8, state.maxAniso);
    for (const k in state.textures) {
      const tx = state.textures[k];
      if (tx && tx.anisotropy !== undefined && tx.anisotropy !== targetAniso) {
        tx.anisotropy = targetAniso;
        tx.needsUpdate = true;
      }
    }

    if (typeof c.resize === 'function') {
      try { c.resize(); } catch (e) { /* ignore */ }
    }

    return {
      quality: qi,
      name: p.name,
      pixelRatio: pr,
      shadowSize: appliedShadowSize,
      castShadow: p.castShadow,
      hdr: useHDR,
      envScale: p.envScale,
      fogScale: p.fogScale,
      trafficScale: p.trafficScale,
      pedScale: p.pedScale,
      treeScale: p.treeScale,
      tileRad: p.tileRad,
      composer,
      bloomPass,
      finalPass,
    };
  }

  /* ================= 5. LIFECYCLE & PUBLIC API ================= */

  function init(renderer, scene, opts) {
    if (renderer) {
      state.renderer = renderer;
      const maxAnisoCap = renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function'
        ? renderer.capabilities.getMaxAnisotropy()
        : 8;
      state.maxAniso = clamp(maxAnisoCap || 4, 1, 8);
    }
    if (scene) state.scene = scene;

    buildAllTextures();
    buildAllMaterials();

    const o = opts || {};
    if (state.renderer && state.scene) {
      updateEnv(o.night !== undefined ? o.night : 0, o.rain !== undefined ? o.rain : 0, o.fogAmount !== undefined ? o.fogAmount : 0, true);
    }
    state.initialized = true;
    return Graphics;
  }

  function dispose() {
    if (state.envRT && typeof state.envRT.dispose === 'function') {
      state.envRT.dispose();
      state.envRT = null;
    }
    if (state.pmrem && typeof state.pmrem.dispose === 'function') {
      state.pmrem.dispose();
      state.pmrem = null;
    }
    for (const k in state.textures) {
      const tx = state.textures[k];
      if (tx && typeof tx.dispose === 'function') tx.dispose();
    }
    for (const k in state.materials) {
      const mat = state.materials[k];
      if (mat && typeof mat.dispose === 'function') mat.dispose();
    }
    for (const k in state.areaMaterials) {
      const mat = state.areaMaterials[k];
      if (mat && mat !== state.materials.water && typeof mat.dispose === 'function') mat.dispose();
    }
    state.textures = {};
    state.materials = {};
    state.areaMaterials = {};
    state.wetList = [];
    state.envMaterials = [];
    state.envBucket = '';
    state.composer = null;
    state.bloomPass = null;
    state.finalPass = null;
    state.camera = null;
    state.initialized = false;
  }

  const Graphics = {
    QUALITY_NAMES,
    QUALITY_PRESETS,
    FINAL_SHADER_AAA,
    sharedUniforms,

    // Getters so textures/materials remain accessible and live-built if needed
    get textures() { return buildAllTextures(); },
    get materials() { return buildAllMaterials(); },
    get wetList() { return state.wetList; },
    get envBucket() { return state.envBucket; },
    get quality() { return state.quality; },

    init,
    dispose,
    heightToNormalTex,
    buildEnvCanvas,
    updateEnv,
    updateMaterials,
    getAreaMat,
    getBuildingMat,
    registerWetMaterial,
    trackEnvMaterial,
    detectDefaultQuality,
    createComposer,
    updateFinalPass,
    applyQuality4,
    createVolumetricCloudLayer,
  };

  root.AnkaraModules.Graphics = Graphics;
})();
