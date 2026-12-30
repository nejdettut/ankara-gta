/* ============================================================================
   ANKARA GERÇEK HARİTA — Realistic 3D Open World
   Module: src/modules/vehicles_traffic.js
   Target: Three.js r128 (classic global THREE, no ES imports/exports)
   Exports: window.AnkaraModules.VehTraffic
   AAA Sculpted Vehicles, Nitro Boost, Skidmarks, Pay'n'Spray & Taxi Job
   ============================================================================ */
(function () {
  'use strict';

  window.AnkaraModules = window.AnkaraModules || {};

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const angDiff = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  const rand = () => Math.random();
  const rr = (a, b) => a + (b - a) * Math.random();
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  const getT = (ctx) => (ctx && ctx.T) || window.THREE;
  const getCity = () => window.AnkaraModules && window.AnkaraModules.City;
  const getCharCam = () => window.AnkaraModules && window.AnkaraModules.CharCam;
  const getAudioSys = (ctx) => (ctx && ctx.audioSys)
    || (window.__ankara && window.__ankara.modules && window.__ankara.modules.audioSys)
    || null;

  /* Shared surface height helper (exact road/sidewalk/bridge elevation with fallback) */
  const surfH = (x, z, isPed, onRoad) => (typeof window.surfaceHeight === 'function'
    ? window.surfaceHeight(x, z, isPed ? { isPed: true, onRoad: !!onRoad } : false)
    : (typeof window.groundHeight === 'function'
      ? window.groundHeight(x, z) + (isPed ? 0.16 : 0.115)
      : (isPed ? 0.16 : 0.115)));

  /* Zero-GC 4-wheel corner ground elevation & true terrain slope sampler */
  const _wheelSample = { groundY: 0, slopePitch: 0, slopeRoll: 0, yFL: 0, yFR: 0, yRL: 0, yRR: 0 };
  function sampleVehicleWheels(x, z, h, wb, wid, out) {
    const o = out || _wheelSample;
    const sinH = Math.sin(h);
    const cosH = Math.cos(h);
    const wBase = wb || 2.7;
    const wTrack = wid || 1.9;
    const halfWb = wBase * 0.48;
    const halfW = wTrack * 0.44;
    // Forward = (sinH, cosH), Left = (cosH, -sinH)
    const fx = sinH * halfWb, fz = cosH * halfWb;
    const lx = cosH * halfW, lz = -sinH * halfW;

    const yFL = surfH(x + fx + lx, z + fz + lz, false);
    const yFR = surfH(x + fx - lx, z + fz - lz, false);
    const yRL = surfH(x - fx + lx, z - fz + lz, false);
    const yRR = surfH(x - fx - lx, z - fz - lz, false);

    const yFront = (yFL + yFR) * 0.5;
    const yRear = (yRL + yRR) * 0.5;
    const yLeft = (yFL + yRL) * 0.5;
    const yRight = (yFR + yRR) * 0.5;

    o.yFL = yFL; o.yFR = yFR; o.yRL = yRL; o.yRR = yRR;
    o.groundY = (yFL + yFR + yRL + yRR) * 0.25;
    o.slopePitch = Math.atan2(yFront - yRear, wBase);
    o.slopeRoll = Math.atan2(yLeft - yRight, wTrack);
    return o;
  }

  /* --------------------------------------------------------------------------
     1. VEHICLE TYPES & TRAFFIC SPAWN MIX
     -------------------------------------------------------------------------- */
  const TRAFFIC_MIX = [
    ['sedan', 0.28],
    ['hatchback', 0.20],
    ['suv', 0.14],
    ['van', 0.10],
    ['taxi', 0.11],
    ['dolmus', 0.08],
    ['bus', 0.04],
    ['sport', 0.05],
  ];

  const EXTRA_CAR_COLORS = [
    0xe6e8eb, 0x1e2329, 0x8f1d21, 0x1b3f6b, 0x737982,
    0xf4f4f0, 0x264b36, 0x9e7c33, 0x4b3152, 0x3b6e8c,
    0xb5441b, 0x5c6670, 0x22262b, 0xc4ccd4,
  ];
  const SPORT_COLORS = [0xd61f26, 0xffaa00, 0x0b5ed7, 0x16191d, 0xf2f4f7, 0x008b8b, 0x7e22ce, 0xe85d04];
  const SUV_COLORS = [0x1c2126, 0xd8dce0, 0x2b3e52, 0x4a5248, 0x6e2726, 0x8b867b, 0xf2f2ee];
  const VAN_COLORS = [0xf2f4f7, 0xd8dde3, 0xedf0f2, 0xe8edf2, 0xc8cfd6];
  const RESPRY_COLORS = [
    0xd61f26, 0x0b5ed7, 0x16a34a, 0xe85d04, 0x7e22ce, 0x008b8b,
    0x1e2329, 0xe6e8eb, 0xb8860b, 0x9d174d, 0x1d4ed8, 0x334155,
  ];
  const TAXI_SPRAY_COLORS = [0xf4c400, 0xffd21f, 0xe8b200, 0xf7b801];
  const POLICE_SPRAY_COLORS = [0xf5f7fa, 0xe6ebf0, 0xdce4ee, 0xcfd8e3];

  function pickTrafficType(rng) {
    const r = rng ? rng() : Math.random();
    let acc = 0;
    for (let i = 0; i < TRAFFIC_MIX.length; i++) {
      acc += TRAFFIC_MIX[i][1];
      if (r <= acc) return TRAFFIC_MIX[i][0];
    }
    return 'sedan';
  }

  function pickColorForType(type, fallback) {
    if (type === 'taxi') return 0xf4c400;
    if (type === 'dolmus') return 0xf4f2ea;
    if (type === 'bus') return 0xf4f4f2;
    if (type === 'police') return 0xf5f7fa;
    if (type === 'sport') return pick(SPORT_COLORS);
    if (type === 'suv') return pick(SUV_COLORS);
    if (type === 'van') return pick(VAN_COLORS);
    return fallback !== undefined ? fallback : pick(EXTRA_CAR_COLORS);
  }

  function extendVehicleTypes(VT) {
    if (!VT) return VT;

    const physicsPresets = {
      sedan:  { grip: 1.04, susp: 0.95, fuelCap: 55, hpMax: 100, brakePower: 34, wheelR: 0.36, mass: 1380, drag: 0.16, burnRate: 0.32 },
      taxi:   { grip: 1.03, susp: 1.00, fuelCap: 55, hpMax: 100, brakePower: 34, wheelR: 0.36, mass: 1410, drag: 0.16, burnRate: 0.33 },
      dolmus: { grip: 0.92, susp: 1.18, fuelCap: 68, hpMax: 120, brakePower: 28, wheelR: 0.40, mass: 2450, drag: 0.22, burnRate: 0.36 },
      bus:    { grip: 0.86, susp: 1.25, fuelCap: 180, hpMax: 190, brakePower: 24, wheelR: 0.50, mass: 11500, drag: 0.28, burnRate: 0.38 },
      plane:  { grip: 0.90, susp: 0.80, fuelCap: 400, hpMax: 220, brakePower: 36, wheelR: 0.55, mass: 42000, drag: 0.10, burnRate: 0.22 },
      heli:   { grip: 1.00, susp: 0.80, fuelCap: 220, hpMax: 160, brakePower: 26, wheelR: 0.00, mass: 3800, drag: 0.20, burnRate: 0.28 },
      train:  { grip: 1.00, susp: 0.40, fuelCap: 999, hpMax: 500, brakePower: 22, wheelR: 0.46, mass: 160000, drag: 0.06, burnRate: 0.00 },
    };

    for (const k in physicsPresets) {
      if (VT[k]) {
        const p = physicsPresets[k];
        for (const attr in p) {
          if (VT[k][attr] === undefined) VT[k][attr] = p[attr];
        }
      }
    }

    if (!VT.hatchback) {
      VT.hatchback = {
        len: 3.95, wid: 1.82, max: 40, acc: 17.5, wb: 2.52,
        circ: [-1.05, 1.05], cr: 1.02, cam: 8.4, name: 'Hatchback',
        grip: 1.13, susp: 0.92, fuelCap: 46, hpMax: 95, brakePower: 38,
        wheelR: 0.34, mass: 1180, drag: 0.15, burnRate: 0.29,
      };
    }
    if (!VT.suv) {
      VT.suv = {
        len: 4.85, wid: 2.08, max: 44, acc: 16, wb: 2.95,
        circ: [-1.45, 0, 1.45], cr: 1.22, cam: 10.6, name: 'SUV',
        grip: 0.98, susp: 1.38, fuelCap: 82, hpMax: 135, brakePower: 32,
        wheelR: 0.44, mass: 2250, drag: 0.21, burnRate: 0.40,
      };
    }
    if (!VT.sport) {
      VT.sport = {
        len: 4.55, wid: 2.02, max: 58, acc: 26, wb: 2.68,
        circ: [-1.3, 1.3], cr: 1.12, cam: 9.0, name: 'Spor Coupe',
        grip: 1.30, susp: 0.60, fuelCap: 64, hpMax: 95, brakePower: 50,
        wheelR: 0.36, mass: 1420, drag: 0.12, burnRate: 0.44,
      };
    }
    if (!VT.van) {
      VT.van = {
        len: 5.20, wid: 2.06, max: 32, acc: 11.5, wb: 3.25,
        circ: [-1.6, 0, 1.6], cr: 1.22, cam: 11.2, name: 'Ticari Araç',
        grip: 0.91, susp: 1.18, fuelCap: 76, hpMax: 120, brakePower: 28,
        wheelR: 0.39, mass: 2650, drag: 0.24, burnRate: 0.35,
      };
    }
    if (!VT.police) {
      VT.police = {
        len: 4.72, wid: 1.96, max: 52, acc: 22.5, wb: 2.82,
        circ: [-1.35, 1.35], cr: 1.16, cam: 9.4, name: 'Polis Aracı',
        grip: 1.20, susp: 0.80, fuelCap: 72, hpMax: 140, brakePower: 44,
        wheelR: 0.37, mass: 1620, drag: 0.15, burnRate: 0.36, isPolice: true,
      };
    }

    return VT;
  }

  /* --------------------------------------------------------------------------
     2. SHARED PBR MATERIALS, CANVAS TEXTURES & GEOMETRY CACHE
     -------------------------------------------------------------------------- */
  const cache = {
    T: null,
    mats: null,
    paint: Object.create(null),
    wheelGeos: Object.create(null),
    archGeos: Object.create(null),
    plateTex: [],
    taxiPlateTex: null,
    policePlateTex: null,
    smokePool: null,
    sparkPool: null,
    skidPool: null,
    lightPool: null,
    shadowTex: null,
    shadowMat: null,
    shadowPlaneGeo: null,
    flameOuterGeo: null,
    flameInnerGeo: null,
  };

  function makeCanvasTex(T, w, h, drawFn, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    drawFn(g, w, h);
    const t = new T.CanvasTexture(c);
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    if (T.sRGBEncoding !== undefined) t.encoding = T.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  function makePlateTexture(T, codeText, bgHex) {
    return makeCanvasTex(T, 128, 32, (g, w, h) => {
      g.fillStyle = bgHex || '#f5f6f8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#0f3f9a';
      g.fillRect(2, 2, 18, h - 4);
      g.fillStyle = '#ffffff';
      g.font = 'bold 9px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillText('TR', 11, h - 4);
      g.strokeStyle = '#1d2228';
      g.lineWidth = 2.5;
      g.strokeRect(1.5, 1.5, w - 3, h - 3);
      g.fillStyle = '#14171a';
      g.font = 'bold 17px monospace, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(codeText, 72, h / 2 + 1);
    });
  }

  function makeCarPaintMat(T, color, extra) {
    const opts = Object.assign({
      color,
      roughness: 0.20,
      metalness: 0.38,
      envMapIntensity: 1.55,
    }, extra || {});
    if (typeof T.MeshPhysicalMaterial === 'function') {
      if (opts.clearcoat === undefined) opts.clearcoat = 0.82;
      if (opts.clearcoatRoughness === undefined) opts.clearcoatRoughness = 0.11;
      return new T.MeshPhysicalMaterial(opts);
    }
    return new T.MeshStandardMaterial(opts);
  }

  function makeAutoGlassMat(T, color, roughness) {
    const opts = {
      color,
      roughness: roughness !== undefined ? roughness : 0.06,
      metalness: 0.18,
      envMapIntensity: 1.85,
    };
    if (typeof T.MeshPhysicalMaterial === 'function') {
      opts.clearcoat = 0.72;
      opts.clearcoatRoughness = 0.05;
      return new T.MeshPhysicalMaterial(opts);
    }
    return new T.MeshStandardMaterial(opts);
  }

  function ensureCache(T) {
    if (cache.mats && cache.T === T) return cache;
    cache.T = T;

    const std = (opts) => new T.MeshStandardMaterial(opts);

    cache.mats = {
      glass: makeAutoGlassMat(T, 0x09131c, 0.06),
      glassPrivacy: makeAutoGlassMat(T, 0x050a10, 0.05),
      chrome: std({ color: 0xe2e7ee, metalness: 0.96, roughness: 0.12, envMapIntensity: 1.45 }),
      brushedMetal: std({ color: 0xb0b8c2, metalness: 0.85, roughness: 0.26, envMapIntensity: 1.2 }),
      carbon: std({ color: 0x1a1d22, metalness: 0.42, roughness: 0.34, envMapIntensity: 1.15 }),
      alloy: std({ color: 0xd4dae2, metalness: 0.90, roughness: 0.18, envMapIntensity: 1.32 }),
      alloyGold: std({ color: 0xd9a844, metalness: 0.92, roughness: 0.19, envMapIntensity: 1.38 }),
      alloyDark: std({ color: 0x262b32, metalness: 0.86, roughness: 0.22, envMapIntensity: 1.22 }),
      tire: std({ color: 0x151619, metalness: 0.05, roughness: 0.88 }),
      trim: std({ color: 0x1c1f24, metalness: 0.12, roughness: 0.66 }),
      doorSeam: std({ color: 0x111317, metalness: 0.22, roughness: 0.55 }),
      grille: std({ color: 0x0e1013, metalness: 0.32, roughness: 0.50 }),
      underbody: std({ color: 0x0e1013, metalness: 0.10, roughness: 0.90 }),
      caliperRed: std({ color: 0xdc1e1e, metalness: 0.52, roughness: 0.28 }),
      mirrorGlass: std({ color: 0xd4e2ef, metalness: 0.98, roughness: 0.03 }),
      headlight: std({ color: 0xfff8e2, emissive: 0xffeec2, emissiveIntensity: 1.45, metalness: 0.1, roughness: 0.10 }),
      headlightLED: std({ color: 0xf4f9ff, emissive: 0xe2f2ff, emissiveIntensity: 1.75, metalness: 0.1, roughness: 0.08 }),
      headlightFlash: std({ color: 0xffffff, emissive: 0xfff4c8, emissiveIntensity: 4.2, metalness: 0.05, roughness: 0.06 }),
      fogLight: std({ color: 0xfff0c4, emissive: 0xffd27a, emissiveIntensity: 1.05, roughness: 0.16 }),
      amber: std({ color: 0xffa726, emissive: 0xff8c00, emissiveIntensity: 0.85, roughness: 0.22 }),
      signalOff: std({ color: 0x5c3808, emissive: 0x1a0c00, emissiveIntensity: 0.15, metalness: 0.15, roughness: 0.22 }),
      signalOn: std({ color: 0xffa800, emissive: 0xff8c00, emissiveIntensity: 2.8, metalness: 0.08, roughness: 0.12 }),
      brakeOff: std({ color: 0x720e14, emissive: 0x420405, emissiveIntensity: 0.58, metalness: 0.25, roughness: 0.20 }),
      brakeOn: std({ color: 0xff2828, emissive: 0xff1212, emissiveIntensity: 2.65, metalness: 0.1, roughness: 0.14 }),
      sirenRedOff: std({ color: 0x5c0c12, emissive: 0x2a0205, emissiveIntensity: 0.35, roughness: 0.18 }),
      sirenRedOn: std({ color: 0xff3240, emissive: 0xff0d1e, emissiveIntensity: 3.6, roughness: 0.10 }),
      sirenBlueOff: std({ color: 0x0c1e5c, emissive: 0x02082a, emissiveIntensity: 0.35, roughness: 0.18 }),
      sirenBlueOn: std({ color: 0x3596ff, emissive: 0x006bff, emissiveIntensity: 3.6, roughness: 0.10 }),
      lightbarLens: std({ color: 0xdde6f2, metalness: 0.3, roughness: 0.12, transparent: true, opacity: 0.42 }),
      navRed: new T.MeshBasicMaterial({ color: 0xff1f1f }),
      navGreen: new T.MeshBasicMaterial({ color: 0x1aff5a }),
      navWhite: new T.MeshBasicMaterial({ color: 0xf5f9ff }),
      whitePaint: makeCarPaintMat(T, 0xf4f6f9),
      creamPaint: makeCarPaintMat(T, 0xf5f0de),
      policeNavy: makeCarPaintMat(T, 0x0c2461),
      egoBlue: makeCarPaintMat(T, 0x144ca0),
      egoRed: makeCarPaintMat(T, 0xc81e24),
      dolmusYellow: makeCarPaintMat(T, 0xeab308),
      taxiYellow: makeCarPaintMat(T, 0xf4c400),
      thyRed: makeCarPaintMat(T, 0xc8102e),
      trainSteel: std({ color: 0xd9dee5, metalness: 0.76, roughness: 0.24, envMapIntensity: 1.25 }),
      heliRed: makeCarPaintMat(T, 0xc82328),
      flameOuter: new T.MeshBasicMaterial({
        color: 0xff6e1a, transparent: true, opacity: 0.85,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
      }),
      flameInner: new T.MeshBasicMaterial({
        color: 0x3eb0ff, transparent: true, opacity: 0.96,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
      }),
    };

    const plates = ['06 ANK 06', '06 ANK 42', '06 CKY 19', '06 BSK 34', '06 KZL 77', '06 ULS 58', '06 GZL 23', '06 YNM 81'];
    cache.plateTex = plates.map((s) => makePlateTexture(T, s, '#f5f6f8'));
    cache.taxiPlateTex = makePlateTexture(T, '06 T 4821', '#f7f1d0');
    cache.policePlateTex = makePlateTexture(T, '06 A 7155', '#153b87');
    cache.mats.platePolice = new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 128, 32, (g, w, h) => {
        g.fillStyle = '#0c3582'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.strokeRect(1.5, 1.5, w - 3, h - 3);
        g.fillStyle = '#ffffff'; g.font = 'bold 18px monospace, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('06 A 7155', w / 2, h / 2 + 1);
      }),
      roughness: 0.35, metalness: 0.15,
    });
    cache.mats.plateTaxi = new T.MeshStandardMaterial({ map: cache.taxiPlateTex, roughness: 0.35, metalness: 0.15 });
    cache.mats.plates = cache.plateTex.map((t) => new T.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.12 }));

    cache.mats.taxiCheck = new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 128, 16, (g, w, h) => {
        g.fillStyle = '#f4c400'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#151515';
        for (let i = 0; i < 16; i++) g.fillRect(i * 8, (i % 2) * 8, 8, 8);
      }, true),
      roughness: 0.28, metalness: 0.45,
    });
    cache.mats.taxiSign = new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 128, 40, (g, w, h) => {
        g.fillStyle = '#ffd54a'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#151515'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
        g.fillStyle = '#121212'; g.font = 'bold 24px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TAKSİ', w / 2, h / 2 + 1);
      }),
      emissive: 0xffd24c, emissiveIntensity: 0.95, roughness: 0.22,
    });

    cache.mats.policeDecalSide = makeCarPaintMat(T, 0xffffff, {
      map: makeCanvasTex(T, 256, 64, (g, w, h) => {
        g.fillStyle = '#f4f6fa'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#0c2461'; g.fillRect(0, h * 0.56, w, h * 0.44);
        for (let i = 0; i < 16; i++) {
          g.fillStyle = i % 2 ? '#ffffff' : '#1555c2';
          g.fillRect(i * 16, h * 0.44, 16, h * 0.12);
        }
        g.fillStyle = '#0c2461'; g.font = 'bold 26px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('POLİS', w * 0.5, h * 0.24);
        g.fillStyle = '#ffe066'; g.font = 'bold 16px system-ui, sans-serif';
        g.fillText('112  EMNİYET', w * 0.5, h * 0.79);
      }),
    });

    cache.mats.policeHood = makeCarPaintMat(T, 0xffffff, {
      map: makeCanvasTex(T, 128, 128, (g, w, h) => {
        g.fillStyle = '#f5f7fa'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#0c2461';
        g.beginPath(); g.moveTo(0, h); g.lineTo(w, h); g.lineTo(w * 0.80, 0); g.lineTo(w * 0.20, 0); g.closePath(); g.fill();
        g.fillStyle = '#ffffff'; g.font = 'bold 22px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.save(); g.translate(w / 2, h * 0.5); g.scale(1, -1); g.fillText('POLİS', 0, 0); g.restore();
      }),
    });

    cache.mats.dolmusSign = new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 256, 40, (g, w, h) => {
        g.fillStyle = '#15181d'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffcf40'; g.font = 'bold 21px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('KIZILAY - ULUS', w / 2, h / 2 + 1);
      }),
      emissive: 0xffc830, emissiveIntensity: 0.80, roughness: 0.28,
    });

    const busDests = ['413 ÇANKAYA - ULUS', '317 KIZILAY - DİKMEN', '442 ULUS - GAR', '114 KIRKONAKLAR'];
    cache.mats.busSigns = busDests.map((txt) => new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 320, 48, (g, w, h) => {
        g.fillStyle = '#0d1014'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ff9f1c'; g.font = 'bold 24px monospace, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(txt, w / 2, h / 2 + 1);
      }),
      emissive: 0xff9200, emissiveIntensity: 1.15, roughness: 0.24,
    }));

    cache.mats.trainSign = new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 256, 48, (g, w, h) => {
        g.fillStyle = '#0e141c'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffaa22'; g.font = 'bold 20px monospace, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('BAŞKENTRAY • SİNCAN', w / 2, h / 2 + 1);
      }),
      emissive: 0xff9b18, emissiveIntensity: 0.9, roughness: 0.28,
    });

    const vanBrands = [
      ['ANKARA KARGO', '#c22026', '#1c3b6e'],
      ['BAŞKENT LOJİSTİK', '#0f5c9c', '#f2a900'],
      ['HIZLI TESLİMAT', '#1b7a4a', '#24303c'],
      ['ANKARA SERVİS', '#d96b14', '#1f2d3d'],
    ];
    cache.mats.vanSides = vanBrands.map(([label, c1, c2]) => new T.MeshStandardMaterial({
      map: makeCanvasTex(T, 256, 96, (g, w, h) => {
        g.fillStyle = '#f2f4f7'; g.fillRect(0, 0, w, h);
        g.fillStyle = c2; g.fillRect(0, h - 18, w, 18);
        g.fillStyle = c1; g.fillRect(0, h - 24, w, 6);
        g.fillStyle = c1; g.font = 'bold 23px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, w / 2, h * 0.42);
      }),
      metalness: 0.48, roughness: 0.24, envMapIntensity: 1.15,
    }));

    // Soft additive halo for police siren glow cones
    const haloTex = makeCanvasTex(T, 64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1.0)');
      gr.addColorStop(0.28, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0.0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    cache.mats.sirenGlowRed = new T.SpriteMaterial({
      map: haloTex, color: 0xff2233, transparent: true, opacity: 0.92,
      blending: T.AdditiveBlending, depthWrite: false,
    });
    cache.mats.sirenGlowBlue = new T.SpriteMaterial({
      map: haloTex, color: 0x1a7fff, transparent: true, opacity: 0.92,
      blending: T.AdditiveBlending, depthWrite: false,
    });

    // Cached soft ground contact shadow texture & material
    cache.shadowTex = makeCanvasTex(T, 128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createRadialGradient(w / 2, h / 2, w * 0.08, w / 2, h / 2, w * 0.49);
      gr.addColorStop(0.0, 'rgba(0,0,0,0.92)');
      gr.addColorStop(0.45, 'rgba(0,0,0,0.72)');
      gr.addColorStop(0.75, 'rgba(0,0,0,0.28)');
      gr.addColorStop(1.0, 'rgba(0,0,0,0.0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    cache.shadowMat = new T.MeshBasicMaterial({
      map: cache.shadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    cache.shadowPlaneGeo = new T.PlaneGeometry(1, 1);
    cache.shadowPlaneGeo.rotateX(-Math.PI / 2);

    // Cached exhaust turbo boost flame cones pointing toward -Z
    cache.flameOuterGeo = new T.ConeGeometry(0.11, 0.95, 10, 1, true);
    cache.flameOuterGeo.rotateX(-Math.PI / 2);
    cache.flameOuterGeo.translate(0, 0, -0.475);
    cache.flameInnerGeo = new T.ConeGeometry(0.065, 0.62, 8, 1, true);
    cache.flameInnerGeo.rotateX(-Math.PI / 2);
    cache.flameInnerGeo.translate(0, 0, -0.31);

    // Cached corner turn-signal indicator lens geometry
    cache.signalGeo = new T.BoxGeometry(0.15, 0.085, 0.09);

    return cache;
  }

  function getPaint(T, color) {
    ensureCache(T);
    const key = typeof color === 'number' ? color : 0xd8d8d8;
    let m = cache.paint[key];
    if (!m) {
      m = makeCarPaintMat(T, key);
      cache.paint[key] = m;
    }
    return m;
  }

  /* --------------------------------------------------------------------------
     3. REUSABLE BEVELED 2D PROFILE EXTRUSION & GEOMETRY MERGER
     -------------------------------------------------------------------------- */
  function cleanPoints2D(points2D) {
    const out = [];
    for (let i = 0; i < points2D.length; i++) {
      const p = points2D[i];
      if (!p || p.length < 2) continue;
      if (out.length) {
        const prev = out[out.length - 1];
        if (Math.abs(p[0] - prev[0]) < 1e-4 && Math.abs(p[1] - prev[1]) < 1e-4) continue;
      }
      out.push(p);
    }
    if (out.length > 2) {
      const first = out[0], last = out[out.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-4 && Math.abs(first[1] - last[1]) < 1e-4) out.pop();
    }
    return out;
  }

  /* Build a beveled side-profile geometry (or Mesh if `mat` is provided).
     `points2D`: array of [z, y] points along side silhouette (+Z = front!).
     `width`: final total width across X (includes bevelThickness on both sides).
     `bevel`: bevel size/thickness (or { size, thickness, segments }). */
  function extrudeProfile(points2D, width, bevel, mat, T_opt) {
    const T = T_opt || window.THREE;
    const pts = cleanPoints2D(points2D);
    if (!T || pts.length < 3) return null;

    let bSize = 0.04, bThick = 0.04, bSegs = 2;
    if (typeof bevel === 'number') {
      bSize = bevel;
      bThick = bevel;
    } else if (bevel && typeof bevel === 'object') {
      bSize = bevel.size !== undefined ? bevel.size : 0.04;
      bThick = bevel.thickness !== undefined ? bevel.thickness : bSize;
      bSegs = bevel.segments !== undefined ? bevel.segments : 2;
    }

    const shape = new T.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();

    const innerDepth = Math.max(0.02, width - bThick * 2);
    const geo = new T.ExtrudeGeometry(shape, {
      depth: innerDepth,
      bevelEnabled: bSize > 0.001 && bThick > 0.001,
      bevelThickness: bThick,
      bevelSize: bSize,
      bevelSegments: bSegs,
      curveSegments: 1,
    });
    // Center extrusion along local Z, then rotateY(-PI/2) so shape X -> +Z (front) and extrusion Z -> -X..+X!
    geo.translate(0, 0, -innerDepth * 0.5);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();

    if (mat) {
      const m = new T.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    }
    return geo;
  }

  /* Builds watertight CCW [z, y] body side profile with crisp wheel-arch cutouts.
     Compensates for `bevel` so finished outer mesh matches [-hL..+hL] and sillY cleanly. */
  function buildBodyWithArches(zRear, zFront, wheelZs, wr, archClear, sillY, bevel, topPtsFrontToRear, archSegs) {
    const b = bevel || 0.04;
    const zr = zRear + b;
    const zf = zFront - b;
    const sy = sillY + b;
    const cutR = wr + archClear + b;
    const segs = archSegs || 7;
    const sorted = wheelZs.slice().sort((a, c) => a - c);

    const pts = [];
    // Walk bottom edge rear -> front with circular wheel arch cutouts
    pts.push([zr, sy]);
    for (let wi = 0; wi < sorted.length; wi++) {
      const wz = sorted[wi];
      const cy = wr;
      const dy = sy - cy;
      let aStart = Math.PI, aEnd = 0;
      if (dy >= cutR * 0.92) continue;
      if (dy > 0) {
        const s = clamp(dy / cutR, -0.92, 0.92);
        aStart = Math.PI - Math.asin(s);
        aEnd = Math.asin(s);
      } else {
        const dzStart = wz - cutR;
        if (dzStart > zr + 0.04) pts.push([dzStart, sy]);
      }
      for (let si = 0; si <= segs; si++) {
        const a = aStart + (aEnd - aStart) * (si / segs);
        const az = clamp(wz + Math.cos(a) * cutR, zr + 0.03, zf - 0.03);
        const ay = Math.max(sy, cy + Math.sin(a) * cutR);
        pts.push([az, ay]);
      }
      if (dy <= 0) {
        const dzEnd = wz + cutR;
        if (dzEnd < zf - 0.04) pts.push([dzEnd, sy]);
      }
    }
    pts.push([zf, sy]);

    // Walk front -> top -> rear silhouette points (inset slightly by bevel vertically/horizontally)
    for (let i = 0; i < topPtsFrontToRear.length; i++) {
      const p = topPtsFrontToRear[i];
      const pz = clamp(p[0], zr, zf);
      const py = p[1] - b * 0.65;
      pts.push([pz, Math.max(sy + 0.02, py)]);
    }

    return pts;
  }

  /* Lightweight BufferGeometry merger preserving normals + UVs + paint mesh tracking */
  function createMerger(T) {
    const parts = new Map();
    const m4 = new T.Matrix4();
    const q = new T.Quaternion();
    const eu = new T.Euler();
    const posV = new T.Vector3();
    const sclV = new T.Vector3(1, 1, 1);

    const api = {
      _push(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, own) {
        const g = geo.index ? geo.toNonIndexed() : (own ? geo : geo.clone());
        if (geo.index && own) geo.dispose();
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          const n = g.attributes.position.count;
          g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
        }
        posV.set(x || 0, y || 0, z || 0);
        eu.set(rx || 0, ry || 0, rz || 0);
        q.setFromEuler(eu);
        sclV.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
        m4.compose(posV, q, sclV);
        g.applyMatrix4(m4);
        let arr = parts.get(mat);
        if (!arr) { arr = []; parts.set(mat, arr); }
        arr.push(g);
      },
      add(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) {
        api._push(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, false);
      },
      addOwned(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) {
        if (!geo) return;
        api._push(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, true);
      },
      box(w, h, d, mat, x, y, z, rx, ry, rz) {
        api.addOwned(new T.BoxGeometry(w, h, d), mat, x, y + h / 2, z, rx, ry, rz);
      },
      extrude(points2D, width, bevel, mat, x, y, z) {
        const g = extrudeProfile(points2D, width, bevel, null, T);
        if (g) api.addOwned(g, mat, x || 0, y || 0, z || 0, 0, 0, 0);
      },
      frus(wb, wt, h, lb, lt, zs, mat, x, y, z) {
        const P = [
          [-wb / 2, 0, -lb / 2], [wb / 2, 0, -lb / 2], [wb / 2, 0, lb / 2], [-wb / 2, 0, lb / 2],
          [-wt / 2, h, -lt / 2 + zs], [wt / 2, h, -lt / 2 + zs], [wt / 2, h, lt / 2 + zs], [-wt / 2, h, lt / 2 + zs],
        ];
        const pos = [];
        const uv = [];
        const quads = [
          [4, 5, 1, 0], [3, 2, 6, 7], [2, 1, 5, 6], [0, 3, 7, 4], [7, 6, 5, 4],
        ];
        for (let qi = 0; qi < quads.length; qi++) {
          const quad = quads[qi];
          const a = P[quad[0]], b = P[quad[1]], c = P[quad[2]], d = P[quad[3]];
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
          pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
          uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        api.addOwned(g, mat, x, y, z);
      },
      build(targetGrp, castShadow, paintMat, paintMeshesOut) {
        const grp = targetGrp || new T.Group();
        const doCast = castShadow !== false;
        for (const [mat, gs] of parts) {
          let totalVerts = 0;
          for (let i = 0; i < gs.length; i++) totalVerts += gs[i].attributes.position.count;
          const pos = new Float32Array(totalVerts * 3);
          const nor = new Float32Array(totalVerts * 3);
          const uv = new Float32Array(totalVerts * 2);
          let off = 0;
          for (let i = 0; i < gs.length; i++) {
            const g = gs[i];
            const cnt = g.attributes.position.count;
            pos.set(g.attributes.position.array, off * 3);
            nor.set(g.attributes.normal.array, off * 3);
            if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
            off += cnt;
            g.dispose();
          }
          const merged = new T.BufferGeometry();
          merged.setAttribute('position', new T.BufferAttribute(pos, 3));
          merged.setAttribute('normal', new T.BufferAttribute(nor, 3));
          merged.setAttribute('uv', new T.BufferAttribute(uv, 2));
          const mesh = new T.Mesh(merged, mat);
          mesh.castShadow = doCast;
          mesh.receiveShadow = true;
          grp.add(mesh);
          if (paintMeshesOut && paintMat && mat === paintMat) paintMeshesOut.push(mesh);
        }
        return grp;
      },
    };
    return api;
  }

  /* Cached articulated wheel geometries by radius + width key */
  function getWheelGeos(T, r, wd) {
    const key = r.toFixed(2) + '_' + wd.toFixed(2);
    let wg = cache.wheelGeos[key];
    if (!wg) {
      const tireGeo = new T.CylinderGeometry(r, r, wd, 20);
      tireGeo.rotateZ(Math.PI / 2);
      const rimBarrelGeo = new T.CylinderGeometry(r * 0.66, r * 0.66, wd + 0.025, 18);
      rimBarrelGeo.rotateZ(Math.PI / 2);
      const hubGeo = new T.CylinderGeometry(r * 0.16, r * 0.16, wd + 0.06, 10);
      hubGeo.rotateZ(Math.PI / 2);
      const spokeGeo = new T.BoxGeometry(wd + 0.045, r * 0.60, r * 0.12);
      const thinSpokeGeo = new T.BoxGeometry(wd + 0.05, r * 0.62, r * 0.068);
      const rimLipGeo = new T.TorusGeometry(r * 0.63, r * 0.052, 6, 20);
      rimLipGeo.rotateY(Math.PI / 2);
      const caliperGeo = new T.BoxGeometry(wd * 0.45, r * 0.28, r * 0.22);
      wg = { tireGeo, rimBarrelGeo, hubGeo, spokeGeo, thinSpokeGeo, rimLipGeo, caliperGeo, r, wd };
      cache.wheelGeos[key] = wg;
    }
    return wg;
  }

  function getArchFlareGeo(T, archR, tube) {
    const key = archR.toFixed(3) + '_' + tube.toFixed(3);
    let g = cache.archGeos[key];
    if (!g) {
      g = new T.TorusGeometry(archR, tube, 7, 16, Math.PI);
      g.rotateY(Math.PI / 2);
      cache.archGeos[key] = g;
    }
    return g;
  }

  function addArticulatedWheel(T, rootGrp, wheelsArr, frontWheelsArr, r, wd, x, y, z, isFront, opts) {
    opts = opts || {};
    const M = cache.mats;
    const wg = getWheelGeos(T, r, wd);

    const steerPivot = new T.Group();
    steerPivot.position.set(x, y, z);
    rootGrp.add(steerPivot);

    const spinGroup = new T.Group();
    steerPivot.add(spinGroup);

    const tire = new T.Mesh(wg.tireGeo, M.tire);
    tire.castShadow = true;
    spinGroup.add(tire);

    const rimMat = opts.goldRim ? M.alloyGold : opts.darkRim ? M.alloyDark : M.alloy;
    const barrel = new T.Mesh(wg.rimBarrelGeo, opts.darkRim ? M.alloyDark : M.grille);
    spinGroup.add(barrel);

    const outerSign = x >= 0 ? 1 : -1;
    const lip = new T.Mesh(wg.rimLipGeo, rimMat);
    lip.position.x = outerSign * (wd * 0.48);
    spinGroup.add(lip);

    const hub = new T.Mesh(wg.hubGeo, opts.goldRim ? M.alloyGold : M.chrome);
    spinGroup.add(hub);

    const numSpokes = opts.numSpokes || 5;
    const sGeo = numSpokes >= 7 ? wg.thinSpokeGeo : wg.spokeGeo;
    for (let i = 0; i < numSpokes; i++) {
      const a = (i / numSpokes) * TAU;
      const spoke = new T.Mesh(sGeo, rimMat);
      spoke.position.set(outerSign * 0.012, Math.cos(a) * r * 0.31, Math.sin(a) * r * 0.31);
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }

    if (opts.caliper) {
      const cal = new T.Mesh(wg.caliperGeo, M.caliperRed);
      cal.position.set(outerSign * (wd * 0.16), r * 0.24, -r * 0.34);
      steerPivot.add(cal);
    }

    const entry = { steerPivot, spinGroup, radius: r, isFront, baseY: y };
    wheelsArr.push(entry);
    if (isFront) frontWheelsArr.push(entry);
  }

  /* Dark inner wheel-well tubs & curved fender arch flare lips */
  function addWheelArchDetails(T, b, M, flareMat, W, wheelZs, wr, archClear, tube) {
    const wellGeo = new T.CylinderGeometry(wr + archClear + 0.006, wr + archClear + 0.006, W * 0.34, 12, 1, false, 0, Math.PI);
    // After rotateZ(PI/2), cylinder axis runs along X and y = R*sin(theta) >= 0 arches cleanly OVER the wheel!
    wellGeo.rotateZ(Math.PI / 2);
    const flareGeo = getArchFlareGeo(T, wr + archClear + 0.01, tube || 0.036);
    for (let i = 0; i < wheelZs.length; i++) {
      const wz = wheelZs[i];
      for (const sx of [-1, 1]) {
        b.add(wellGeo, M.underbody, sx * (W * 0.31), wr, wz, 0, 0, 0);
        b.add(flareGeo, flareMat, sx * (W * 0.488), wr, wz, 0, 0, 0);
      }
    }
    wellGeo.dispose();
  }

  /* Connects exact beltline point to roof crown point as a sleek slanted pillar */
  function addPillarPair(T, b, mat, xBot, yBot, zBot, xTop, yTop, zTop, thickX, thickZ) {
    const vBot = new T.Vector3();
    const vTop = new T.Vector3();
    const dir = new T.Vector3();
    const up = new T.Vector3(0, 1, 0);
    const q = new T.Quaternion();
    const eu = new T.Euler();

    for (const sx of [-1, 1]) {
      vBot.set(sx * xBot, yBot, zBot);
      vTop.set(sx * xTop, yTop, zTop);
      dir.subVectors(vTop, vBot);
      const len = dir.length();
      if (len < 0.05) continue;
      dir.normalize();
      q.setFromUnitVectors(up, dir);
      eu.setFromQuaternion(q);
      const mx = (vBot.x + vTop.x) * 0.5;
      const my = (vBot.y + vTop.y) * 0.5;
      const mz = (vBot.z + vTop.z) * 0.5;
      b.addOwned(new T.BoxGeometry(thickX, len + 0.02, thickZ), mat, mx, my, mz, eu.x, eu.y, eu.z);
    }
  }

  /* Sculpted teardrop side mirrors with turn indicator accent */
  function addSideMirrors(b, M, paintMat, halfW, y, z, stalkLen) {
    const sl = stalkLen || 0.16;
    for (const sx of [-1, 1]) {
      b.box(sl, 0.05, 0.08, M.trim, sx * (halfW - 0.04 + sl * 0.42), y, z);
      b.box(0.20, 0.105, 0.15, paintMat, sx * (halfW + sl * 0.90), y + 0.015, z - 0.02, 0, sx * -0.18, 0);
      b.box(0.16, 0.08, 0.02, M.mirrorGlass, sx * (halfW + sl * 0.90), y + 0.028, z - 0.095, 0, sx * -0.18, 0);
      b.box(0.11, 0.022, 0.03, M.amber, sx * (halfW + sl * 0.94 + sx * 0.04), y + 0.045, z + 0.048, 0, sx * -0.18, 0);
    }
  }

  /* Door seam lines & chrome door handles along both flanks */
  function addDoorDetails(b, M, handleMat, halfW, seamY0, seamY1, handleY, zSeamList, zHandleList) {
    const seamH = Math.max(0.2, seamY1 - seamY0);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < zSeamList.length; i++) {
        b.box(0.016, seamH, 0.016, M.doorSeam, sx * (halfW + 0.004), seamY0, zSeamList[i]);
      }
      for (let i = 0; i < zHandleList.length; i++) {
        b.box(0.036, 0.04, 0.18, handleMat, sx * (halfW + 0.014), handleY, zHandleList[i]);
      }
    }
  }

  /* Recessed front grille with crisp horizontal chrome/trim slats */
  function addRecessedGrille(b, M, w, h, y, z, slats, slatMat) {
    b.box(w + 0.04, h + 0.03, 0.06, M.trim, 0, y - 0.015, z - 0.018);
    b.box(w, h, 0.05, M.grille, 0, y, z - 0.002);
    const n = slats || 3;
    const sm = slatMat || M.chrome;
    for (let i = 0; i < n; i++) {
      const sy = y + ((i + 0.6) / (n + 0.2)) * h;
      b.box(w - 0.03, 0.024, 0.04, sm, 0, sy, z + 0.018);
    }
  }

  function addPlatePair(T, b, yFront, zFront, yRear, zRear, plateMat) {
    const pGeo = new T.PlaneGeometry(0.56, 0.13);
    b.add(pGeo, plateMat, 0, yFront, zFront, 0, 0, 0);
    b.add(pGeo, plateMat, 0, yRear, zRear, 0, Math.PI, 0);
    pGeo.dispose();
  }

  function addBrakeLightMesh(T, bodyGroup, brakeLights, w, h, d, x, y, z) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), cache.mats.brakeOff);
    mesh.position.set(x, y + h / 2, z);
    bodyGroup.add(mesh);
    brakeLights.push(mesh);
    return mesh;
  }

  /* Chrome tailpipes + animated blue/orange nitro flame cones */
  function addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, pipePositions, radius, len, pipeMat) {
    const M = cache.mats;
    const pGeo = new T.CylinderGeometry(radius, radius * 1.08, len, 10);
    pGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < pipePositions.length; i++) {
      const p = pipePositions[i];
      b.add(pGeo, pipeMat || M.chrome, p[0], p[1], p[2], 0, 0, 0);

      const fGrp = new T.Group();
      fGrp.position.set(p[0], p[1], p[2] - len * 0.45);
      const outer = new T.Mesh(cache.flameOuterGeo, M.flameOuter);
      const inner = new T.Mesh(cache.flameInnerGeo, M.flameInner);
      const sc = clamp(radius / 0.036, 1.4, 2.5);
      outer.scale.set(sc, sc, sc * 1.45);
      inner.scale.set(sc, sc, sc * 1.45);
      fGrp.add(outer, inner);
      fGrp.visible = false;
      bodyGroup.add(fGrp);
      exhaustFlames.push({ grp: fGrp, outer, inner, baseScale: sc, phase: i * 1.7 + rand() * 3 });
    }
    pGeo.dispose();
  }

  /* --------------------------------------------------------------------------
     4. AIRCRAFT & TRAIN MODELS (Kept crisp & 100% compatible)
     -------------------------------------------------------------------------- */
  function makeRealisticPlane(T) {
    const M = ensureCache(T).mats;
    const grp = new T.Group();
    const bodyGroup = new T.Group();
    grp.add(bodyGroup);
    const b = createMerger(T);

    b.addOwned(new T.CylinderGeometry(1.9, 1.9, 24, 20), M.whitePaint, 0, 2.75, 0, Math.PI / 2, 0, 0);
    b.addOwned(new T.ConeGeometry(1.9, 5.4, 20), M.whitePaint, 0, 2.75, 14.7, Math.PI / 2, 0, 0);
    b.addOwned(new T.ConeGeometry(1.9, 8.6, 20), M.whitePaint, 0, 3.05, -16.3, -Math.PI / 2, 0, 0);
    b.box(3.86, 0.42, 23.6, M.thyRed, 0, 2.02, 0);
    b.box(3.82, 0.22, 23.4, M.egoBlue, 0, 1.80, 0);

    b.box(2.55, 0.78, 2.2, M.glass, 0, 3.55, 13.0, 0.35, 0, 0);
    for (let z = -9.5; z <= 9.5; z += 1.5) {
      for (const sx of [-1, 1]) b.box(0.08, 0.38, 0.65, M.glass, sx * 1.90, 2.95, z);
    }

    for (const sx of [-1, 1]) {
      b.box(16.8, 0.34, 4.6, M.brushedMetal, sx * 9.0, 2.28, 0.1, 0, sx * -0.18, sx * 0.04);
      b.box(0.32, 2.4, 1.7, M.thyRed, sx * 17.2, 2.45, -1.5, -0.25, 0, sx * -0.22);
      b.box(6.2, 0.24, 2.5, M.brushedMetal, sx * 3.4, 3.45, -17.2, 0, sx * -0.24, 0);
      b.addOwned(new T.CylinderGeometry(0.95, 0.88, 3.6, 16), M.brushedMetal, sx * 7.6, 1.55, 2.2, Math.PI / 2, 0, 0);
      b.addOwned(new T.TorusGeometry(0.92, 0.09, 8, 18), M.chrome, sx * 7.6, 1.55, 3.98, 0, 0, 0);
      b.addOwned(new T.CylinderGeometry(0.84, 0.84, 0.2, 12), M.grille, sx * 7.6, 1.55, 3.82, Math.PI / 2, 0, 0);
      b.box(0.35, 0.72, 2.4, M.trim, sx * 7.6, 1.95, 1.8);
    }
    b.box(0.36, 6.2, 4.4, M.thyRed, 0, 4.15, -16.8, -0.28, 0, 0);

    const gears = [[0, 12.8], [-3.3, 0.2], [3.3, 0.2]];
    for (let i = 0; i < gears.length; i++) {
      const gx = gears[i][0], gz = gears[i][1];
      b.box(0.22, 1.05, 0.22, M.chrome, gx, 0.55, gz);
      b.addOwned(new T.CylinderGeometry(0.54, 0.54, 0.34, 14), M.tire, gx, 0.54, gz, 0, 0, Math.PI / 2);
      b.addOwned(new T.CylinderGeometry(0.26, 0.26, 0.38, 10), M.alloy, gx, 0.54, gz, 0, 0, Math.PI / 2);
    }

    b.build(bodyGroup, true);

    const navGeo = new T.SphereGeometry(0.22, 8, 8);
    const navRed = new T.Mesh(navGeo, M.navRed);
    navRed.position.set(17.35, 4.8, -1.65);
    const navGreen = new T.Mesh(navGeo, M.navGreen);
    navGreen.position.set(-17.35, 4.8, -1.65);
    const strobe = new T.Mesh(new T.SphereGeometry(0.24, 8, 8), M.navWhite);
    strobe.position.set(0, 10.35, -18.5);
    bodyGroup.add(navRed, navGreen, strobe);

    grp.userData = {
      bodyGroup, wheels: [], frontWheels: [], brakeLights: [],
      navLights: { red: navRed, green: navGreen, strobe },
    };
    grp.renderOrder = 10;
    grp.traverse((m) => { if (m.isMesh && (!m.material || !m.material.transparent)) m.renderOrder = 10; });
    return grp;
  }

  function makeRealisticHeli(T) {
    const M = ensureCache(T).mats;
    const grp = new T.Group();
    const bodyGroup = new T.Group();
    grp.add(bodyGroup);
    const b = createMerger(T);

    const cab = new T.SphereGeometry(1, 20, 14);
    cab.scale(1.36, 1.24, 2.38);
    b.addOwned(cab, M.heliRed, 0, 1.92, 0.28);
    const stripe = new T.SphereGeometry(1, 18, 10);
    stripe.scale(1.38, 0.28, 2.30);
    b.addOwned(stripe, M.whitePaint, 0, 1.56, 0.24);

    const gl = new T.SphereGeometry(1, 18, 12);
    gl.scale(1.24, 0.96, 1.26);
    b.addOwned(gl, M.glass, 0, 2.02, 1.66);

    b.box(1.15, 0.56, 2.25, M.heliRed, 0, 2.86, -0.55);
    for (const sx of [-1, 1]) {
      b.addOwned(new T.CylinderGeometry(0.18, 0.20, 0.72, 10), M.brushedMetal, sx * 0.44, 3.16, -1.55, Math.PI / 2, 0, 0);
    }

    b.box(0.46, 0.48, 7.2, M.heliRed, 0, 1.72, -4.9);
    b.box(0.18, 2.0, 1.25, M.whitePaint, 0, 1.65, -8.35, -0.18, 0, 0);
    b.box(2.55, 0.14, 0.68, M.whitePaint, 0, 2.08, -7.6);

    for (const sx of [-1, 1]) {
      b.addOwned(new T.CylinderGeometry(0.075, 0.075, 4.9, 10), M.trim, sx * 1.32, 0.28, 0.35, Math.PI / 2, 0, 0);
      b.box(0.11, 0.96, 0.14, M.brushedMetal, sx * 1.2, 0.28, 1.25, 0, 0, sx * 0.15);
      b.box(0.11, 0.96, 0.14, M.brushedMetal, sx * 1.2, 0.28, -0.75, 0, 0, sx * 0.15);
    }
    b.box(0.26, 0.78, 0.26, M.trim, 0, 3.38, 0.12);
    b.addOwned(new T.SphereGeometry(0.24, 10, 8), M.headlightLED, 0, 1.05, 2.25);

    b.build(bodyGroup, true);

    const rotor = new T.Group();
    rotor.position.set(0, 4.18, 0.12);
    rotor.add(new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 0.24, 12), M.chrome));
    for (let i = 0; i < 4; i++) {
      const blade = new T.Mesh(new T.BoxGeometry(5.6, 0.055, 0.36), M.trim);
      const a = (i / 4) * TAU;
      blade.position.set(Math.cos(a) * 2.85, 0, Math.sin(a) * 2.85);
      blade.rotation.y = -a;
      blade.castShadow = true;
      rotor.add(blade);
    }
    bodyGroup.add(rotor);

    const tailRotor = new T.Group();
    tailRotor.position.set(0.26, 2.95, -8.55);
    const tHub = new T.Mesh(new T.CylinderGeometry(0.10, 0.10, 0.16, 8), M.chrome);
    tHub.rotation.z = Math.PI / 2;
    tailRotor.add(tHub);
    for (let i = 0; i < 2; i++) {
      const tb = new T.Mesh(new T.BoxGeometry(0.04, 1.85, 0.16), M.trim);
      tb.rotation.x = (i * Math.PI) / 2;
      tailRotor.add(tb);
    }
    bodyGroup.add(tailRotor);

    const navGeo = new T.SphereGeometry(0.12, 8, 6);
    const navRed = new T.Mesh(navGeo, M.navRed);
    navRed.position.set(1.36, 1.8, -0.3);
    const navGreen = new T.Mesh(navGeo, M.navGreen);
    navGreen.position.set(-1.36, 1.8, -0.3);
    const strobe = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), M.navRed);
    strobe.position.set(0, 3.68, -8.45);
    bodyGroup.add(navRed, navGreen, strobe);

    grp.userData = {
      bodyGroup, rotor, tailRotor, wheels: [], frontWheels: [], brakeLights: [],
      navLights: { red: navRed, green: navGreen, strobe },
    };
    grp.renderOrder = 10;
    grp.traverse((m) => { if (m.isMesh && (!m.material || !m.material.transparent)) m.renderOrder = 10; });
    return grp;
  }

  function makeRealisticTrain(T) {
    const M = ensureCache(T).mats;
    const grp = new T.Group();
    const bodyGroup = new T.Group();
    grp.add(bodyGroup);
    const b = createMerger(T);
    const brakeLights = [];

    const W = 3.2;
    const cl = 18.4;
    const gap = 0.6;
    for (let i = 0; i < 5; i++) {
      const z = (i - 2) * (cl + gap);
      b.box(W, 3.25, cl, M.trainSteel, 0, 0.78, z);
      b.box(W + 0.05, 0.44, cl - 0.1, M.egoBlue, 0, 1.25, z);
      b.box(W + 0.06, 0.16, cl - 0.1, M.egoRed, 0, 1.72, z);
      b.box(W + 0.06, 0.90, cl - 1.3, M.glass, 0, 2.22, z);
      for (const dz of [-5.2, 0, 5.2]) {
        for (const sx of [-1, 1]) {
          b.box(0.08, 2.15, 1.35, M.brushedMetal, sx * (W / 2 + 0.01), 0.92, z + dz);
        }
      }
      b.box(W * 0.84, 0.34, cl - 0.2, M.whitePaint, 0, 4.02, z);
      b.box(W * 0.56, 0.32, 3.4, M.brushedMetal, 0, 4.36, z - 4.2);
      b.box(W * 0.56, 0.32, 3.4, M.brushedMetal, 0, 4.36, z + 4.2);
      b.box(W * 0.94, 0.56, cl - 0.3, M.underbody, 0, 0.28, z);
      for (const bz of [-cl * 0.33, cl * 0.33]) {
        for (const sx of [-1, 1]) {
          b.addOwned(new T.CylinderGeometry(0.46, 0.46, 0.22, 12), M.brushedMetal, sx * 0.82, 0.46, z + bz, 0, 0, Math.PI / 2);
        }
      }
      if (i < 4) b.box(W * 0.78, 2.75, gap + 0.2, M.trim, 0, 0.98, z + (cl + gap) / 2);
      if (i === 1 || i === 3) {
        b.box(0.14, 0.78, 1.8, M.trim, 0, 4.36, z, 0.4, 0, 0);
        b.box(1.5, 0.08, 0.16, M.chrome, 0, 5.05, z);
      }
    }

    for (const sg of [-1, 1]) {
      const zf = sg * (2 * (cl + gap) + cl / 2);
      b.box(W * 0.96, 2.55, 0.95, M.whitePaint, 0, 0.82, zf + sg * 0.32);
      b.box(W * 0.90, 1.28, 0.24, M.glass, 0, 1.95, zf + sg * 0.78, sg * -0.18, 0, 0);
      b.addOwned(new T.PlaneGeometry(2.1, 0.34), M.trainSign, 0, 3.55, zf + sg * 0.84, 0, sg > 0 ? 0 : Math.PI, 0);
      for (const sx of [-1, 1]) {
        b.box(0.46, 0.22, 0.12, M.headlightLED, sx * 0.96, 1.05, zf + sg * 0.81);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.32, 0.18, 0.10, sx * 0.96, 1.32, zf + sg * 0.82);
      }
      b.box(W * 0.86, 0.38, 0.55, M.trim, 0, 0.42, zf + sg * 0.65);
    }

    b.build(bodyGroup, true);
    grp.userData = { bodyGroup, wheels: [], frontWheels: [], brakeLights };
    grp.renderOrder = 10;
    grp.traverse((m) => { if (m.isMesh && (!m.material || !m.material.transparent)) m.renderOrder = 10; });
    return grp;
  }

  /* --------------------------------------------------------------------------
     5. GTA V SCULPTED AERODYNAMIC ROAD VEHICLE BUILDER
     -------------------------------------------------------------------------- */
  function makeRealisticVehicle(type, color, ctx) {
    const T = getT(ctx);
    const M = ensureCache(T).mats;
    if (type === 'plane') return makeRealisticPlane(T);
    if (type === 'heli') return makeRealisticHeli(T);
    if (type === 'train') return makeRealisticTrain(T);

    const VT = (ctx && ctx.VT) || {};
    const d = VT[type] || { len: 4.4, wid: 1.9, wheelR: 0.36 };
    const L = d.len;
    const hL = L * 0.5;
    const W = d.wid;
    const hW = W * 0.5;
    const wr = d.wheelR || (type === 'bus' ? 0.50 : type === 'suv' ? 0.44 : type === 'van' ? 0.39 : type === 'dolmus' ? 0.40 : type === 'hatchback' ? 0.34 : 0.36);

    const grp = new T.Group();
    const bodyGroup = new T.Group();
    grp.add(bodyGroup);

    const b = createMerger(T);
    const wheels = [];
    const frontWheels = [];
    const brakeLights = [];
    const paintMeshes = [];
    const exhaustFlames = [];

    const chosenColor = (typeof color === 'number' && !isNaN(color)) ? color : pickColorForType(type);
    const paint = type === 'taxi' ? M.taxiYellow
      : type === 'police' ? M.whitePaint
      : type === 'dolmus' ? M.creamPaint
      : type === 'bus' ? M.whitePaint
      : getPaint(T, chosenColor);
    const plateMat = type === 'police' ? M.platePolice : type === 'taxi' ? M.plateTaxi : pick(M.plates);

    let wheelZ = [L * 0.31, -L * 0.31];
    let wheelW = 0.25;
    let darkRim = false;
    let goldRim = false;
    let numSpokes = 5;
    let hasCalipers = false;

    if (type === 'sport') {
      /* === SUPERCAR COUPE: low wedge nose, sculpted haunches, fastback glass, GT wing, quad exhaust === */
      wheelZ = [L * 0.31, -L * 0.31];
      wheelW = 0.31;
      const darkPaint = chosenColor === 0x16191d || chosenColor === 0xd61f26 || chosenColor === 0x0b5ed7 || chosenColor === 0x7e22ce || chosenColor === 0x008b8b;
      goldRim = darkPaint && rand() < 0.65;
      darkRim = !goldRim && (chosenColor === 0xf2f4f7 || chosenColor === 0xffaa00);
      numSpokes = 8;
      hasCalipers = true;

      const bev = 0.042;
      const bodyTop = [
        [hL - bev, 0.44],
        [hL - 0.14, 0.56],
        [hL - 0.46, 0.66],
        [L * 0.22, 0.78],      // sculpted front fender peak over wheel
        [L * 0.08, 0.74],
        [-L * 0.18, 0.80],     // muscular rear hip rise
        [-L * 0.34, 0.84],     // rear fender haunch peak
        [-hL + 0.22, 0.78],
        [-hL + bev, 0.70],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.048, 0.19, bev, bodyTop, 8);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Sculpted lower rocker skirt & carbon aero splitter + rear diffuser
      b.box(W - 0.02, 0.07, L * 0.46, M.carbon, 0, 0.16, 0);
      b.box(W * 0.96, 0.055, 0.34, M.carbon, 0, 0.15, hL - 0.08);
      b.box(W * 0.82, 0.15, 0.20, M.grille, 0, 0.16, -hL + 0.05);
      // Diffuser fins
      for (const fx of [-0.42, -0.14, 0.14, 0.42]) {
        b.box(0.03, 0.14, 0.18, M.carbon, fx, 0.16, -hL - 0.01);
      }

      // Sleek fastback cabin greenhouse (beveled tumblehome glass)
      const ghPts = [
        [-L * 0.36, 0.73],
        [L * 0.16, 0.68],
        [L * 0.02, 1.07],
        [-L * 0.12, 1.15],
        [-L * 0.25, 1.10],
        [-L * 0.37, 0.83],
      ];
      b.extrude(ghPts, W * 0.84, 0.04, M.glass);

      // Curved painted roof crown cap & A/B/C pillars
      const roofPts = [
        [-L * 0.26, 1.11],
        [L * 0.03, 1.07],
        [-L * 0.08, 1.18],
        [-L * 0.22, 1.17],
      ];
      b.extrude(roofPts, W * 0.76, 0.028, M.carbon);
      addPillarPair(T, b, M.carbon, hW * 0.81, 0.72, L * 0.15, hW * 0.74, 1.10, L * 0.01, 0.06, 0.08);
      addPillarPair(T, b, paint, hW * 0.81, 0.78, -L * 0.34, hW * 0.74, 1.12, -L * 0.22, 0.08, 0.14);

      // Hood air vent scoop & sculpted side intake scoops
      b.box(0.56, 0.04, 0.62, M.grille, 0, 0.72, L * 0.25, 0.14, 0, 0);
      for (const sx of [-1, 1]) {
        b.box(0.08, 0.22, 0.56, M.grille, sx * (hW - 0.01), 0.36, -0.22);
        b.box(0.11, 0.05, 0.64, M.carbon, sx * (hW - 0.01), 0.56, -0.22);
      }

      // Twin-pylon carbon GT rear wing spoiler
      b.box(W * 0.90, 0.05, 0.34, M.carbon, 0, 1.05, -hL + 0.20, 0.12, 0, 0);
      for (const sx of [-1, 1]) {
        b.box(0.055, 0.30, 0.22, M.carbon, sx * (W * 0.28), 0.76, -hL + 0.22, -0.18, 0, 0);
        b.box(0.036, 0.16, 0.40, paint, sx * (W * 0.455), 0.99, -hL + 0.20);
      }

      // Wheel wells & sleek body-colored fender flare lips
      addWheelArchDetails(T, b, M, paint, W, wheelZ, wr, 0.05, 0.034);
      addDoorDetails(b, M, M.carbon, hW - 0.01, 0.28, 0.71, 0.58, [L * 0.11, -L * 0.14], [-0.18]);
      addSideMirrors(b, M, M.carbon, hW - 0.01, 0.74, L * 0.10, 0.16);

      // Front aggressive air intake grille & razor LED headlights
      addRecessedGrille(b, M, W * 0.62, 0.16, 0.24, hL - 0.01, 2, M.carbon);
      for (const sx of [-1, 1]) {
        b.box(0.28, 0.11, 0.06, M.grille, sx * (W * 0.37), 0.24, hL - 0.03);
        b.box(0.46, 0.075, 0.08, M.headlightLED, sx * (W * 0.33), 0.48, hL - 0.05, -0.22, sx * -0.12, 0);
      }

      // Full-width LED taillight bar
      addBrakeLightMesh(T, bodyGroup, brakeLights, W * 0.84, 0.085, 0.06, 0, 0.58, -hL + 0.02);

      // Quad chrome exhausts + animated nitro flame cones
      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [
        [-0.56, 0.24, -hL - 0.02], [-0.40, 0.24, -hL - 0.02],
        [0.40, 0.24, -hL - 0.02], [0.56, 0.24, -hL - 0.02],
      ], 0.055, 0.22, M.chrome);

      addPlatePair(T, b, 0.29, hL + 0.028, 0.38, -hL - 0.016, plateMat);

    } else if (type === 'hatchback') {
      /* === SPORTY 5-DOOR COMPACT HATCHBACK === */
      wheelZ = [L * 0.31, -L * 0.31];
      wheelW = 0.24;
      numSpokes = 5;

      const bev = 0.044;
      const bodyTop = [
        [hL - bev, 0.56],
        [hL - 0.18, 0.72],
        [L * 0.22, 0.83],
        [L * 0.08, 0.84],
        [-L * 0.34, 0.88],
        [-hL + 0.10, 0.86],
        [-hL + bev, 0.68],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.05, 0.25, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      const ghPts = [
        [-L * 0.42, 0.82],
        [L * 0.20, 0.78],
        [L * 0.01, 1.29],
        [-L * 0.12, 1.35],
        [-L * 0.34, 1.32],
        [-L * 0.44, 0.96],
      ];
      b.extrude(ghPts, W * 0.86, 0.042, M.glass);

      const roofPts = [
        [-L * 0.37, 1.30],
        [L * 0.02, 1.27],
        [-L * 0.09, 1.38],
        [-L * 0.33, 1.38],
      ];
      b.extrude(roofPts, W * 0.80, 0.028, paint);
      // Roof spoiler lip & shark-fin antenna
      b.box(W * 0.76, 0.065, 0.22, paint, 0, 1.34, -hL + 0.30, -0.10, 0, 0);
      b.box(0.045, 0.11, 0.18, M.trim, 0, 1.38, -L * 0.26);

      addPillarPair(T, b, paint, hW * 0.83, 0.80, L * 0.18, hW * 0.76, 1.32, L * 0.00, 0.06, 0.08);
      addPillarPair(T, b, M.trim, hW * 0.84, 0.82, -L * 0.08, hW * 0.78, 1.33, -L * 0.09, 0.045, 0.08);
      addPillarPair(T, b, paint, hW * 0.82, 0.84, -L * 0.40, hW * 0.76, 1.33, -L * 0.33, 0.07, 0.15);

      addWheelArchDetails(T, b, M, M.trim, W, wheelZ, wr, 0.052, 0.032);
      addDoorDetails(b, M, M.chrome, hW - 0.01, 0.34, 0.79, 0.68, [L * 0.16, -L * 0.08, -L * 0.30], [-0.04, -L * 0.24]);
      addSideMirrors(b, M, paint, hW - 0.01, 0.87, L * 0.15, 0.15);

      // Molded bumpers, grille, fogs
      b.box(W * 0.96, 0.15, 0.12, M.trim, 0, 0.23, hL - 0.03);
      b.box(W * 0.96, 0.15, 0.12, M.trim, 0, 0.23, -hL + 0.03);
      addRecessedGrille(b, M, W * 0.48, 0.16, 0.45, hL - 0.005, 3, M.chrome);
      b.box(W * 0.56, 0.10, 0.06, M.grille, 0, 0.26, hL + 0.005);
      for (const sx of [-1, 1]) {
        b.box(0.36, 0.11, 0.07, M.headlightLED, sx * (W * 0.34), 0.56, hL - 0.04, -0.14, sx * -0.10, 0);
        b.box(0.14, 0.06, 0.05, M.fogLight, sx * (W * 0.36), 0.32, hL + 0.01);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.28, 0.20, 0.07, sx * (W * 0.36), 0.66, -hL + 0.01);
      }
      addBrakeLightMesh(T, bodyGroup, brakeLights, 0.42, 0.045, 0.05, 0, 1.33, -hL + 0.22);

      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [[-W * 0.28, 0.26, -hL - 0.02]], 0.048, 0.20, M.chrome);
      addPlatePair(T, b, 0.35, hL + 0.042, 0.50, -hL - 0.038, plateMat);

    } else if (type === 'suv') {
      /* === MUSCULAR MODERN SUV: high hood, cladding, roof rails, spoiler, twin exhausts === */
      wheelZ = [L * 0.31, -L * 0.31];
      wheelW = 0.29;
      numSpokes = 6;

      const bev = 0.050;
      const bodyTop = [
        [hL - bev, 0.78],
        [hL - 0.14, 0.99],
        [L * 0.22, 1.12],
        [L * 0.08, 1.12],
        [-L * 0.36, 1.14],
        [-hL + 0.10, 1.12],
        [-hL + bev, 0.88],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.055, 0.36, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Rugged matte lower cladding sills & skid plates
      b.box(W - 0.01, 0.18, L * 0.44, M.trim, 0, 0.34, 0);
      b.box(W * 0.58, 0.14, 0.14, M.brushedMetal, 0, 0.35, hL - 0.01);
      b.box(W * 0.60, 0.14, 0.14, M.brushedMetal, 0, 0.35, -hL + 0.01);

      const ghPts = [
        [-L * 0.44, 1.09],
        [L * 0.18, 1.06],
        [L * 0.02, 1.68],
        [-L * 0.08, 1.74],
        [-L * 0.38, 1.71],
        [-L * 0.46, 1.24],
      ];
      b.extrude(ghPts, W * 0.87, 0.044, M.glassPrivacy);

      const roofPts = [
        [-L * 0.40, 1.70],
        [L * 0.04, 1.67],
        [-L * 0.06, 1.78],
        [-L * 0.36, 1.77],
      ];
      b.extrude(roofPts, W * 0.82, 0.032, paint);
      // Rear spoiler & brushed aluminum roof rails
      b.box(W * 0.78, 0.07, 0.24, paint, 0, 1.74, -hL + 0.28);
      for (const sx of [-1, 1]) {
        b.box(0.065, 0.07, L * 0.44, M.chrome, sx * (W * 0.34), 1.83, -L * 0.18);
        b.box(0.075, 0.07, 0.12, M.trim, sx * (W * 0.34), 1.77, -L * 0.36);
        b.box(0.075, 0.07, 0.12, M.trim, sx * (W * 0.34), 1.77, 0.00);
      }

      addPillarPair(T, b, paint, hW * 0.85, 1.08, L * 0.16, hW * 0.78, 1.70, L * 0.01, 0.07, 0.09);
      addPillarPair(T, b, M.trim, hW * 0.85, 1.10, -L * 0.08, hW * 0.80, 1.71, -L * 0.08, 0.055, 0.09);
      addPillarPair(T, b, paint, hW * 0.84, 1.10, -L * 0.41, hW * 0.78, 1.71, -L * 0.36, 0.08, 0.16);

      addWheelArchDetails(T, b, M, M.trim, W, wheelZ, wr, 0.058, 0.052);
      addDoorDetails(b, M, M.chrome, hW - 0.01, 0.52, 1.06, 0.92, [L * 0.14, -L * 0.09, -L * 0.31], [-0.02, -L * 0.25]);
      addSideMirrors(b, M, paint, hW - 0.01, 1.15, L * 0.13, 0.20);

      // Bold front chrome grille, LED DRL headlights & fog pods
      addRecessedGrille(b, M, W * 0.56, 0.30, 0.68, hL - 0.005, 4, M.chrome);
      for (const sx of [-1, 1]) {
        b.box(0.42, 0.14, 0.07, M.headlightLED, sx * (W * 0.35), 0.82, hL - 0.03, -0.08, sx * -0.08, 0);
        b.box(0.18, 0.09, 0.06, M.fogLight, sx * (W * 0.38), 0.50, hL + 0.005);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.38, 0.16, 0.07, sx * (W * 0.36), 0.90, -hL + 0.01);
      }
      addBrakeLightMesh(T, bodyGroup, brakeLights, 0.48, 0.05, 0.05, 0, 1.72, -hL + 0.22);

      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [
        [-0.58, 0.38, -hL - 0.02], [0.58, 0.38, -hL - 0.02],
      ], 0.058, 0.22, M.chrome);
      addPlatePair(T, b, 0.52, hL + 0.065, 0.68, -hL - 0.02, plateMat);

    } else if (type === 'van') {
      /* === AERODYNAMIC COMMERCIAL PANEL VAN with sliding-door rail detail === */
      wheelZ = [L * 0.32, -L * 0.31];
      wheelW = 0.27;
      const vanSideMat = pick(M.vanSides);

      const bev = 0.052;
      const bodyTop = [
        [hL - bev, 0.62],
        [hL - 0.14, 0.90],
        [hL - 0.56, 1.09],
        [L * 0.28, 1.48],
        [L * 0.14, 1.98],
        [-L * 0.42, 2.02],
        [-hL + 0.08, 1.96],
        [-hL + bev, 1.10],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.052, 0.34, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Sloped panoramic front windshield & cab side windows
      const wsPts = [
        [L * 0.20, 1.08],
        [hL - 0.50, 1.09],
        [L * 0.26, 1.56],
        [L * 0.13, 1.84],
      ];
      b.extrude(wsPts, W * 0.88, 0.02, M.glass);
      // Branded cargo side panels
      b.box(W + 0.015, 0.96, L * 0.56, vanSideMat, 0, 0.82, -L * 0.16);
      // Sliding-door rail track & handle detail (right side + seam on left)
      b.box(0.032, 0.055, L * 0.34, M.trim, hW - 0.005, 1.16, -L * 0.16);
      b.box(0.032, 0.055, L * 0.34, M.trim, hW - 0.005, 1.88, -L * 0.12);
      b.box(0.042, 0.18, 0.05, M.trim, hW + 0.012, 0.96, L * 0.02);
      addDoorDetails(b, M, M.trim, hW - 0.01, 0.46, 1.48, 0.92, [L * 0.24, L * 0.06, -L * 0.26], [L * 0.10]);

      // Heavy-duty black bumpers & roof rack bars
      b.box(W * 1.00, 0.24, 0.18, M.trim, 0, 0.32, hL - 0.02);
      b.box(W * 1.00, 0.24, 0.18, M.trim, 0, 0.32, -hL + 0.02);
      for (const rz of [-1.5, -0.3, 0.65]) b.box(W * 0.80, 0.05, 0.08, M.brushedMetal, 0, 2.04, rz);

      addWheelArchDetails(T, b, M, M.trim, W, wheelZ, wr, 0.055, 0.044);
      addSideMirrors(b, M, M.trim, hW - 0.01, 1.24, L * 0.27, 0.19);
      addRecessedGrille(b, M, W * 0.56, 0.26, 0.62, hL - 0.005, 3, M.brushedMetal);
      for (const sx of [-1, 1]) {
        b.box(0.38, 0.17, 0.07, M.headlight, sx * (W * 0.35), 0.72, hL - 0.02);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.20, 0.52, 0.07, sx * (W * 0.43), 0.74, -hL + 0.01);
      }
      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [[-W * 0.30, 0.30, -hL - 0.02]], 0.05, 0.20, M.brushedMetal);
      addPlatePair(T, b, 0.40, hL + 0.08, 0.52, -hL - 0.08, plateMat);

    } else if (type === 'dolmus') {
      /* === ICONIC ROUNDED-FRONT ANKARA DOLMUŞ (yellow-cream stripes + illuminated sign) === */
      wheelZ = [L * 0.32, -L * 0.31];
      wheelW = 0.27;

      const bev = 0.058;
      const bodyTop = [
        [hL - bev, 0.62],
        [hL - 0.12, 0.96],
        [hL - 0.38, 1.18],
        [L * 0.34, 1.62],
        [L * 0.22, 1.94],
        [-L * 0.43, 1.96],
        [-hL + 0.08, 1.90],
        [-hL + bev, 1.12],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.052, 0.34, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Iconic Ankara dolmuş golden-yellow belt stripe + thin dark pin stripe
      b.box(W + 0.015, 0.22, L * 0.96, M.dolmusYellow, 0, 0.80, -0.02);
      b.box(W + 0.02, 0.05, L * 0.96, M.trim, 0, 0.75, -0.02);
      // Wraparound panoramic side windows & sloped front glass
      b.box(W + 0.01, 0.52, L * 0.76, M.glass, 0, 1.20, -0.26);
      const dWs = [
        [L * 0.25, 1.15],
        [hL - 0.30, 1.16],
        [L * 0.33, 1.66],
        [L * 0.20, 1.84],
      ];
      b.extrude(dWs, W * 0.90, 0.02, M.glass);
      // Roof ventilation hatch & rack trim
      b.box(0.80, 0.11, 0.90, M.brushedMetal, 0, 1.95, -0.45);
      // Glowing front destination board
      b.addOwned(new T.PlaneGeometry(1.26, 0.22), M.dolmusSign, 0, 1.78, L * 0.295, -0.32, 0, 0);

      addWheelArchDetails(T, b, M, M.trim, W, wheelZ, wr, 0.055, 0.042);
      addDoorDetails(b, M, M.chrome, hW - 0.01, 0.44, 1.16, 0.90, [L * 0.22, -L * 0.05], [L * 0.06]);
      addSideMirrors(b, M, M.trim, hW - 0.01, 1.18, L * 0.30, 0.20);

      b.box(W * 0.98, 0.18, 0.18, M.chrome, 0, 0.32, hL - 0.02);
      b.box(W * 0.98, 0.18, 0.18, M.chrome, 0, 0.32, -hL + 0.02);
      addRecessedGrille(b, M, W * 0.54, 0.22, 0.62, hL - 0.01, 3, M.chrome);
      for (const sx of [-1, 1]) {
        b.box(0.40, 0.16, 0.07, M.headlight, sx * (W * 0.35), 0.66, hL - 0.02);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.28, 0.24, 0.07, sx * (W * 0.36), 0.66, -hL + 0.01);
      }
      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [[-W * 0.32, 0.30, -hL - 0.02]], 0.052, 0.20, M.brushedMetal);
      addPlatePair(T, b, 0.40, hL + 0.08, 0.50, -hL - 0.08, plateMat);

    } else if (type === 'bus') {
      /* === SLEEK MODERN LOW-FLOOR ANKARA EGO CITY BUS === */
      wheelZ = [L * 0.33, -L * 0.15, -L * 0.33];
      wheelW = 0.32;
      const busSign = pick(M.busSigns);

      const bev = 0.068;
      const bodyTop = [
        [hL - bev, 0.88],
        [hL - 0.08, 1.56],
        [hL - 0.28, 2.74],
        [hL - 0.68, 2.94],
        [-hL + 0.46, 2.94],
        [-hL + 0.08, 2.78],
        [-hL + bev, 1.12],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.06, 0.38, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Ankara EGO blue skirt + red accent trim + panoramic dark glass band
      b.box(W + 0.012, 0.62, L - 0.30, M.egoBlue, 0, 0.48, 0);
      b.box(W + 0.02, 0.12, L - 0.24, M.egoRed, 0, 1.12, 0);
      b.box(W + 0.022, 1.06, L - 1.30, M.glassPrivacy, 0, 1.48, -0.22);
      // Curved front panoramic mask windshield
      b.box(W * 0.94, 1.24, 0.16, M.glassPrivacy, 0, 1.42, hL - 0.16, -0.14, 0, 0);
      // Double passenger doors (right side)
      for (const dz of [L * 0.22, -L * 0.02, -L * 0.26]) {
        b.box(0.06, 1.98, 1.12, M.trim, hW - 0.01, 0.48, dz);
        b.box(0.075, 1.42, 0.96, M.glass, hW - 0.006, 0.88, dz);
      }
      // Sculpted roof HVAC AC pods
      b.box(W * 0.72, 0.34, L * 0.26, M.whitePaint, 0, 2.92, -1.6);
      b.box(W * 0.66, 0.22, L * 0.22, M.brushedMetal, 0, 3.00, -1.6);
      b.box(W * 0.62, 0.26, L * 0.15, M.whitePaint, 0, 2.92, 2.4);

      // Glowing amber LED route display (front & boarding side!)
      b.addOwned(new T.PlaneGeometry(1.92, 0.34), busSign, 0, 2.66, hL - 0.14, -0.14, 0, 0);
      b.addOwned(new T.PlaneGeometry(1.45, 0.24), busSign, hW + 0.022, 2.62, L * 0.12, 0, Math.PI / 2, 0);

      addWheelArchDetails(T, b, M, M.egoBlue, W, wheelZ, wr, 0.062, 0.052);
      addSideMirrors(b, M, M.trim, hW - 0.01, 1.72, hL - 0.28, 0.30);

      b.box(W * 0.99, 0.22, 0.18, M.trim, 0, 0.36, hL - 0.01);
      b.box(W * 0.99, 0.22, 0.18, M.trim, 0, 0.36, -hL + 0.01);
      addRecessedGrille(b, M, W * 0.50, 0.26, 0.68, hL - 0.01, 2, M.chrome);
      for (const sx of [-1, 1]) {
        b.box(0.48, 0.18, 0.08, M.headlightLED, sx * (W * 0.38), 0.72, hL - 0.01);
        b.box(0.18, 0.10, 0.07, M.amber, sx * (W * 0.42), 0.54, hL - 0.01);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.42, 0.24, 0.08, sx * (W * 0.38), 0.76, -hL + 0.01);
      }
      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, [[-W * 0.36, 0.36, -hL - 0.02]], 0.068, 0.24, M.brushedMetal);
      addPlatePair(T, b, 0.47, hL + 0.09, 0.47, -hL - 0.09, plateMat);

    } else {
      /* === SLEEK MODERN 4-DOOR SEDAN, TAXI & ANKARA EMNİYET POLICE INTERCEPTOR === */
      const isPolice = type === 'police';
      const isTaxi = type === 'taxi';
      hasCalipers = isPolice;
      wheelW = isPolice ? 0.27 : 0.25;
      wheelZ = [L * 0.31, -L * 0.31];
      numSpokes = isPolice ? 7 : 5;

      const bev = 0.044;
      const bodyTop = [
        [hL - bev, 0.58],
        [hL - 0.16, 0.74],
        [L * 0.24, 0.85],      // sloped hood meeting fender crest
        [L * 0.14, 0.86],
        [-L * 0.22, 0.89],     // subtle ascending waistline
        [-L * 0.38, 0.87],     // tapered trunk decklid
        [-hL + 0.14, 0.82],
        [-hL + bev, 0.68],
      ];
      const lowerPts = buildBodyWithArches(-hL, hL, wheelZ, wr, 0.052, 0.24, bev, bodyTop, 7);
      b.extrude(lowerPts, W - 0.04, bev, paint);

      // Curved beveled saloon greenhouse (raked front windshield & swept rear glass)
      const ghPts = [
        [-L * 0.32, 0.82],
        [L * 0.18, 0.80],
        [L * 0.02, 1.32],
        [-L * 0.12, 1.38],
        [-L * 0.24, 1.34],
        [-L * 0.36, 0.90],
      ];
      b.extrude(ghPts, W * 0.85, 0.04, isPolice ? M.glassPrivacy : M.glass);

      // Rounded painted roof cap + shark-fin antenna + trunk lip spoiler
      const roofPts = [
        [-L * 0.26, 1.32],
        [L * 0.03, 1.30],
        [-L * 0.08, 1.41],
        [-L * 0.22, 1.40],
      ];
      b.extrude(roofPts, W * 0.78, 0.028, paint);
      b.box(0.045, 0.11, 0.18, isPolice ? M.policeNavy : M.trim, 0, 1.39, -L * 0.21);
      b.box(W * 0.86, 0.055, 0.20, isPolice ? M.policeNavy : paint, 0, 0.83, -hL + 0.16, 0.12, 0, 0);

      // Crisp A / B / C pillars hugging tumblehome flanks
      addPillarPair(T, b, paint, hW * 0.83, 0.82, L * 0.17, hW * 0.76, 1.34, L * 0.01, 0.06, 0.08);
      addPillarPair(T, b, M.trim, hW * 0.84, 0.84, -L * 0.07, hW * 0.78, 1.36, -L * 0.08, 0.048, 0.08);
      addPillarPair(T, b, paint, hW * 0.82, 0.85, -L * 0.34, hW * 0.76, 1.35, -L * 0.23, 0.075, 0.15);

      if (isPolice) {
        // Ankara Emniyet white & deep navy interceptor livery
        b.box(W + 0.012, 0.44, L * 0.48, M.policeDecalSide, 0, 0.36, -0.04);
        b.box(W * 0.88, 0.055, L * 0.30, M.policeHood, 0, 0.815, L * 0.27, 0.11, 0, 0);
        b.box(W * 0.90, 0.08, L * 0.16, M.policeNavy, 0, 0.81, -L * 0.38, -0.06, 0, 0);
        // Aggressive front push-bar bullbar bumper
        b.box(W * 0.50, 0.40, 0.10, M.trim, 0, 0.30, hL + 0.06);
        b.box(W * 0.52, 0.06, 0.12, M.trim, 0, 0.48, hL + 0.07);
        for (const sx of [-1, 1]) b.box(0.08, 0.48, 0.18, M.trim, sx * 0.34, 0.24, hL + 0.04);
      } else if (isTaxi) {
        // Checkered side strip + curved illuminated roof beacon
        b.box(W + 0.012, 0.09, L * 0.50, M.taxiCheck, 0, 0.56, -0.04);
        b.box(0.86, 0.20, 0.30, M.taxiSign, 0, 1.44, -L * 0.10);
        b.box(0.90, 0.045, 0.34, M.trim, 0, 1.41, -L * 0.10);
        b.box(0.68, 0.04, 0.20, M.taxiSign, 0, 1.62, -L * 0.10);
      }

      addWheelArchDetails(T, b, M, isPolice ? M.trim : paint, W, wheelZ, wr, 0.054, 0.036);
      addDoorDetails(b, M, isPolice ? M.trim : M.chrome, hW - 0.01, 0.34, 0.82, 0.72, [L * 0.16, -L * 0.07, -L * 0.29], [-0.02, -L * 0.22]);
      addSideMirrors(b, M, isPolice ? M.policeNavy : paint, hW - 0.01, 0.89, L * 0.14, 0.17);

      // Sculpted lower bumpers, recessed grille with horizontal chrome slats, fog pods
      b.box(W * 0.96, 0.13, 0.10, isPolice ? M.trim : M.carbon, 0, 0.22, hL - 0.02);
      b.box(W * 0.96, 0.13, 0.10, isPolice ? M.trim : M.carbon, 0, 0.22, -hL + 0.02);
      addRecessedGrille(b, M, W * 0.50, 0.20, 0.44, hL - 0.005, 3, isPolice ? M.brushedMetal : M.chrome);
      b.box(W * 0.58, 0.10, 0.06, M.grille, 0, 0.27, hL + 0.005);
      for (const sx of [-1, 1]) {
        b.box(0.40, 0.105, 0.075, isPolice ? M.headlightLED : M.headlight, sx * (W * 0.34), 0.56, hL - 0.04, -0.14, sx * -0.10, 0);
        b.box(0.14, 0.06, 0.055, M.fogLight, sx * (W * 0.36), 0.33, hL + 0.008);
        addBrakeLightMesh(T, bodyGroup, brakeLights, 0.44, 0.125, 0.07, sx * (W * 0.33), 0.60, -hL + 0.01);
      }
      addBrakeLightMesh(T, bodyGroup, brakeLights, 0.48, 0.045, 0.05, 0, 1.34, -L * 0.26);

      const pipes = isPolice
        ? [[-W * 0.30, 0.26, -hL - 0.02], [W * 0.30, 0.26, -hL - 0.02]]
        : [[-W * 0.30, 0.26, -hL - 0.02]];
      addExhaustPipesAndFlames(T, b, bodyGroup, exhaustFlames, pipes, 0.052, 0.22, M.chrome);
      addPlatePair(T, b, 0.35, isPolice ? (hL + 0.115) : (hL + 0.040), 0.48, -hL - 0.036, plateMat);
    }

    // Build merged static body meshes into bodyGroup & capture paint meshes for Pay'n'Spray!
    b.build(bodyGroup, true, paint, paintMeshes);

    // Mount 4 corner amber turn-signal / 4-way hazard indicator lenses (FL, FR, RL, RR) on bodyGroup
    // Note: in right-handed +Z-forward vehicle frame, +X is driver's LEFT (steer > 0 turns toward +X), -X is RIGHT!
    const sigFy = type === 'sport' ? 0.45
      : type === 'suv' ? 0.78
      : type === 'van' ? 0.68
      : type === 'dolmus' ? 0.62
      : type === 'bus' ? 0.68
      : 0.54;
    const sigRy = type === 'sport' ? 0.56
      : type === 'suv' ? 0.86
      : type === 'van' ? 0.72
      : type === 'dolmus' ? 0.64
      : type === 'bus' ? 0.74
      : type === 'hatchback' ? 0.64
      : 0.58;
    const sigX = hW - 0.04;
    const sigFz = hL - 0.03;
    const sigRz = -hL + 0.02;
    const makeSignalLens = (px, py, pz) => {
      const m = new T.Mesh(cache.signalGeo, M.signalOff);
      m.position.set(px, py, pz);
      m.renderOrder = 10;
      bodyGroup.add(m);
      return m;
    };
    const sigFL = makeSignalLens(sigX, sigFy, sigFz);
    const sigFR = makeSignalLens(-sigX, sigFy, sigFz);
    const sigRL = makeSignalLens(sigX, sigRy, sigRz);
    const sigRR = makeSignalLens(-sigX, sigRy, sigRz);
    const turnSignals = { left: [sigFL, sigRL], right: [sigFR, sigRR] };

    // Sculpted aerodynamic police lightbar kept dynamic on bodyGroup
    let sirenRed = null, sirenBlue = null, sirenRedGlow = null, sirenBlueGlow = null;
    if (type === 'police') {
      const barY = 1.44, barZ = -L * 0.11;
      // Curved aerodynamic casing
      const barBase = new T.Mesh(new T.BoxGeometry(1.24, 0.055, 0.30), M.trim);
      barBase.position.set(0, barY, barZ);
      bodyGroup.add(barBase);
      for (const sx of [-1, 1]) {
        const mount = new T.Mesh(new T.BoxGeometry(0.10, 0.055, 0.22), M.trim);
        mount.position.set(sx * 0.44, barY - 0.04, barZ);
        bodyGroup.add(mount);
      }
      const centerPod = new T.Mesh(new T.BoxGeometry(0.20, 0.11, 0.26), M.chrome);
      centerPod.position.set(0, barY + 0.06, barZ);
      bodyGroup.add(centerPod);

      const podGeo = new T.CylinderGeometry(0.065, 0.085, 0.48, 10);
      podGeo.rotateZ(Math.PI / 2);
      sirenRed = new T.Mesh(podGeo, M.sirenRedOff);
      sirenRed.position.set(0.35, barY + 0.068, barZ);
      bodyGroup.add(sirenRed);

      sirenBlue = new T.Mesh(podGeo.clone(), M.sirenBlueOff);
      sirenBlue.position.set(-0.35, barY + 0.068, barZ);
      bodyGroup.add(sirenBlue);

      // Clear outer aerodynamic lens cap
      const lens = new T.Mesh(new T.BoxGeometry(1.22, 0.13, 0.28), M.lightbarLens);
      lens.position.set(0, barY + 0.068, barZ);
      bodyGroup.add(lens);

      sirenRedGlow = new T.Sprite(M.sirenGlowRed.clone());
      sirenRedGlow.scale.set(3.2, 3.2, 1);
      sirenRedGlow.position.set(0.38, barY + 0.12, barZ);
      sirenRedGlow.visible = false;
      bodyGroup.add(sirenRedGlow);

      sirenBlueGlow = new T.Sprite(M.sirenGlowBlue.clone());
      sirenBlueGlow.scale.set(3.2, 3.2, 1);
      sirenBlueGlow.position.set(-0.38, barY + 0.12, barZ);
      sirenBlueGlow.visible = false;
      bodyGroup.add(sirenBlueGlow);
    }

    // Mount independent articulated wheels OUTSIDE bodyGroup so suspension moves body realistically!
    for (let wi = 0; wi < wheelZ.length; wi++) {
      const wz = wheelZ[wi];
      const isFront = wi === 0;
      for (const sx of [-1, 1]) {
        addArticulatedWheel(T, grp, wheels, frontWheels, wr, wheelW, sx * (hW - 0.075), wr, wz, isFront, {
          darkRim, goldRim, numSpokes, caliper: hasCalipers,
        });
      }
    }

    // Soft radial-gradient ground contact shadow planted cleanly just above asphalt (y = 0.018, renderOrder = -2)
    const contactShadow = new T.Mesh(cache.shadowPlaneGeo, cache.shadowMat);
    contactShadow.scale.set(W * 1.38, 1, L * 1.24);
    contactShadow.position.set(0, 0.018, 0);
    contactShadow.renderOrder = -2;
    grp.add(contactShadow);

    // Night headlight beam compatibility (matches BEAM_G / BEAMM in game.js)
    const BEAM_G = ctx && ctx.BEAM_G;
    const BEAMM = ctx && ctx.BEAMM;
    let headlightBeam = null;
    if (BEAM_G && BEAMM) {
      const bm = new T.Mesh(BEAM_G, BEAMM);
      bm.scale.set(W * 0.92, 1, type === 'bus' ? 1.35 : type === 'sport' ? 1.15 : 1.0);
      bm.position.set(0, 0.14, hL + 4.6);
      bm.renderOrder = 36;
      grp.add(bm);
      headlightBeam = bm;
    }

    // Collect headlight meshes & mount bent-hood damage plate for realistic crash deformation
    const headlightMeshes = [];
    bodyGroup.traverse((o) => {
      if (o.isMesh && (o.material === M.headlight || o.material === M.headlightLED)) {
        headlightMeshes.push({ mesh: o, origMat: o.material, side: o.position.x >= 0 ? 1 : -1 });
      }
    });
    const hoodDentPlate = new T.Mesh(
      new T.BoxGeometry(W * 0.78, 0.055, L * 0.28),
      new T.MeshStandardMaterial({ color: chosenColor, roughness: 0.55, metalness: 0.35 })
    );
    hoodDentPlate.position.set(0, 0.86, hL * 0.52);
    hoodDentPlate.visible = false;
    bodyGroup.add(hoodDentPlate);

    // Ensure opaque vehicle meshes always render cleanly ON TOP of roads (-10..-5) & contact shadows (-2)
    grp.renderOrder = 10;
    grp.traverse((m) => {
      if (m.isMesh && m !== contactShadow && m !== headlightBeam) {
        const mat = m.material;
        if (!mat || !mat.transparent) m.renderOrder = 10;
      }
    });

    grp.userData = {
      bodyGroup,
      wheels,
      frontWheels,
      brakeLights,
      brakeOn: false,
      turnSignals,
      signalState: 0,
      headlightMeshes,
      headlightBeam,
      hoodDentPlate,
      sirenRed,
      sirenBlue,
      sirenRedGlow,
      sirenBlueGlow,
      sirenState: -1,
      paintMeshes,
      paintColor: chosenColor,
      vehicleType: type,
      exhaustFlames,
      contactShadow,
    };
    return grp;
  }

  /* ---- v3.0 Realistic Vehicle Damage Deformation (Headlights, Hood Bend, Flat Tire) ---- */
  function applyVehicleDamageVisuals(v, T, scene, toast) {
    if (!v || !v.model || !v.model.userData) return;
    const ud = v.model.userData;
    const d = v.d || {};
    const hpMax = v.maxHp || d.hpMax || 100;
    const ratio = clamp((v.hp === undefined ? hpMax : v.hp) / hpMax, 0, 1);
    if (!v.dmgState) v.dmgState = { leftBroken: false, rightBroken: false, hoodBent: false, flatTire: -1 };
    const ds = v.dmgState;

    const brokenMat = new T.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.72, metalness: 0.25 });
    if (ratio < 0.78 && !ds.leftBroken) {
      ds.leftBroken = true;
      for (const hl of (ud.headlightMeshes || [])) if (hl.side < 0) hl.mesh.material = brokenMat;
      if (T && scene) {
        const gY = v.y !== undefined ? v.y : surfH(v.x, v.z, false);
        for (let i = 0; i < 6; i++) emitSmoke(T, scene, v.x + Math.sin(v.h) * (d.len * 0.48), gY + 0.55, v.z + Math.cos(v.h) * (d.len * 0.48), rr(-3, 3), rr(1, 4), rr(-3, 3), 1.0, 0.92, 0.55, 0.32, 0.25, 0.6);
      }
      if (toast) toast('💡 Sol far kırıldı!', 1600);
    }
    if (ratio < 0.56 && !ds.rightBroken) {
      ds.rightBroken = true;
      for (const hl of (ud.headlightMeshes || [])) if (hl.side > 0) hl.mesh.material = brokenMat;
      if (ud.headlightBeam) ud.headlightBeam.visible = false;
      if (toast) toast('💡 Sağ far da kırıldı — gece görüşü azaldı!', 2000);
    } else if (ud.headlightBeam && ds.leftBroken && !ds.rightBroken) {
      ud.headlightBeam.scale.x = (d.wid || 1.9) * 0.48;
    }
    if (ratio < 0.58 && ud.hoodDentPlate) {
      ds.hoodBent = true;
      ud.hoodDentPlate.visible = true;
      const severity = clamp((0.58 - ratio) / 0.45, 0.15, 1.0);
      ud.hoodDentPlate.rotation.x = -0.18 - severity * 0.28;
      ud.hoodDentPlate.rotation.z = (severity - 0.3) * 0.12;
      ud.hoodDentPlate.position.y = 0.88 + severity * 0.16;
    }
    if (ratio < 0.42 && ds.flatTire < 0 && ud.wheels && ud.wheels.length >= 2) {
      ds.flatTire = Math.floor(rand() * ud.wheels.length);
      if (toast) toast('🛞 Lastik patladı! Direksiyon çekiyor — Sanayi / Benzinliğe uğra.', 2800);
    }
  }

  function repairVehicleDamageVisuals(v) {
    if (!v || !v.model || !v.model.userData) return;
    const ud = v.model.userData;
    v.dmgState = { leftBroken: false, rightBroken: false, hoodBent: false, flatTire: -1 };
    for (const hl of (ud.headlightMeshes || [])) hl.mesh.material = hl.origMat;
    if (ud.headlightBeam) {
      ud.headlightBeam.visible = true;
      ud.headlightBeam.scale.x = ((v.d && v.d.wid) || 1.9) * 0.92;
    }
    if (ud.hoodDentPlate) {
      ud.hoodDentPlate.visible = false;
      ud.hoodDentPlate.rotation.set(0, 0, 0);
    }
    if (ud.wheels) {
      for (const w of ud.wheels) {
        const pv = w && (w.steerPivot || w.pivot);
        if (pv) {
          pv.rotation.z = 0;
          if (w.baseY !== undefined) pv.position.y = w.baseY;
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
     6. VISUAL HELPERS (BRAKE LIGHTS, WHEELS, SIREN STROBE, FLAMES, REPAINT)
     -------------------------------------------------------------------------- */
  function setBrakeLights(model, on) {
    if (!model || !model.userData || !model.userData.brakeLights) return;
    const ud = model.userData;
    const flag = !!on;
    if (ud.brakeOn === flag) return;
    ud.brakeOn = flag;
    const mat = flag ? cache.mats.brakeOn : cache.mats.brakeOff;
    if (!mat) return;
    const arr = ud.brakeLights;
    for (let i = 0; i < arr.length; i++) arr[i].material = mat;
  }

  function updateTurnSignals(v, tSec) {
    if (!v || !v.model || !v.model.userData || !v.model.userData.turnSignals || !cache.mats) return;
    const ud = v.model.userData;
    const sigs = ud.turnSignals;
    const ts = (typeof tSec === 'number' && !isNaN(tSec)) ? tSec : _timeSec;
    const maxHp = v.maxHp || (v.d && v.d.hpMax) || 100;
    const hp = v.hp !== undefined ? v.hp : maxHp;
    const hazardsOn = !!v.hazards || !!v.isBrokenDown || (hp < maxHp * 0.30);
    const moving = Math.abs(v.speed || 0) > 0.45;
    const steer = v.steer || 0;
    const wantLeft = hazardsOn || (moving && steer > 0.22);
    const wantRight = hazardsOn || (moving && steer < -0.22);
    const blink = (wantLeft || wantRight) ? (Math.sin(ts * Math.PI * 4.4) > 0) : false;
    const leftOn = wantLeft && blink;
    const rightOn = wantRight && blink;
    const stateCode = (leftOn ? 1 : 0) | (rightOn ? 2 : 0);
    if (ud.signalState === stateCode) return;
    ud.signalState = stateCode;
    const matL = leftOn ? cache.mats.signalOn : cache.mats.signalOff;
    const matR = rightOn ? cache.mats.signalOn : cache.mats.signalOff;
    if (matL && sigs.left) {
      for (let i = 0; i < sigs.left.length; i++) sigs.left[i].material = matL;
    }
    if (matR && sigs.right) {
      for (let i = 0; i < sigs.right.length; i++) sigs.right[i].material = matR;
    }
  }

  function toggleHazards(v) {
    if (!v) return false;
    v.hazards = !v.hazards;
    updateTurnSignals(v, _timeSec);
    return v.hazards;
  }

  function updateVehicleWheels(v, dt) {
    const ud = v.model && v.model.userData;
    if (!ud || !ud.wheels || !ud.wheels.length) return;
    const wheels = ud.wheels;
    const sp = v.speed || 0;
    const steer = v.steer || 0;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      w.spinGroup.rotation.x += (sp * dt) / w.radius;
      if (w.isFront) w.steerPivot.rotation.y = steer;
    }
  }

  function updatePoliceLightbar(model, active, tSec) {
    const ud = model && model.userData;
    if (!ud || !ud.sirenRed || !ud.sirenBlue || !cache.mats) return;
    if (!active) {
      if (ud.sirenState !== 0) {
        ud.sirenState = 0;
        ud.sirenRed.material = cache.mats.sirenRedOff;
        ud.sirenBlue.material = cache.mats.sirenBlueOff;
        if (ud.sirenRedGlow) ud.sirenRedGlow.visible = false;
        if (ud.sirenBlueGlow) ud.sirenBlueGlow.visible = false;
      }
      return;
    }
    const phase = (tSec * 2.4) % 1;
    const redOn = (phase > 0.00 && phase < 0.14) || (phase > 0.22 && phase < 0.36);
    const blueOn = (phase > 0.50 && phase < 0.64) || (phase > 0.72 && phase < 0.86);
    const stateCode = (redOn ? 1 : 0) | (blueOn ? 2 : 0) | 4;
    if (ud.sirenState === stateCode) return;
    ud.sirenState = stateCode;
    ud.sirenRed.material = redOn ? cache.mats.sirenRedOn : cache.mats.sirenRedOff;
    ud.sirenBlue.material = blueOn ? cache.mats.sirenBlueOn : cache.mats.sirenBlueOff;
    if (ud.sirenRedGlow) ud.sirenRedGlow.visible = redOn;
    if (ud.sirenBlueGlow) ud.sirenBlueGlow.visible = blueOn;
  }

  function updateExhaustFlames(v, active, tSec) {
    const ud = v.model && v.model.userData;
    if (!ud || !ud.exhaustFlames || !ud.exhaustFlames.length) return;
    const flames = ud.exhaustFlames;
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      if (!active) {
        if (f.grp.visible) f.grp.visible = false;
        continue;
      }
      f.grp.visible = true;
      const flick = 0.82 + 0.38 * Math.abs(Math.sin(tSec * 42 + f.phase)) + rand() * 0.28;
      const lenF = 0.90 + 0.85 * Math.abs(Math.cos(tSec * 33 + f.phase)) + rand() * 0.45;
      const bs = f.baseScale;
      f.outer.scale.set(bs * flick, bs * flick, bs * lenF);
      f.inner.scale.set(bs * (0.9 + rand() * 0.2), bs * (0.9 + rand() * 0.2), bs * (lenF * 0.92));
      f.outer.rotation.z += 0.35;
    }
  }

  function pickFreshSprayColor(type, curColor) {
    const pool = type === 'taxi' ? TAXI_SPRAY_COLORS
      : type === 'police' ? POLICE_SPRAY_COLORS
      : type === 'dolmus' ? [0xf5f0de, 0xfaf6e8, 0xf2ebd2]
      : type === 'bus' ? [0xf4f6f9, 0xe8edf2, 0xffffff]
      : RESPRY_COLORS;
    let c = pick(pool);
    if (pool.length > 1) {
      for (let i = 0; i < 6 && c === curColor; i++) c = pick(pool);
    }
    return c;
  }

  function repaintVehicle(v, newColor, T) {
    const ud = v && v.model && v.model.userData;
    if (!ud || !ud.paintMeshes || !ud.paintMeshes.length) return false;
    const mat = getPaint(T, newColor);
    for (let i = 0; i < ud.paintMeshes.length; i++) {
      ud.paintMeshes[i].material = mat;
    }
    ud.paintColor = newColor;
    v.paintColor = newColor;
    return true;
  }

  /* --------------------------------------------------------------------------
     7. ZERO-GC PARTICLE SMOKE POOL & PERSISTENT ASPHALT SKIDMARK RING BUFFER
     -------------------------------------------------------------------------- */
  const MAX_PARTS = 220;
  function ensureSmokePool(T, scene) {
    if (cache.smokePool && cache.smokePool.scene === scene) return cache.smokePool;
    if (!T || !scene) return null;

    const pos = new Float32Array(MAX_PARTS * 3);
    const col = new Float32Array(MAX_PARTS * 3);
    const siz = new Float32Array(MAX_PARTS);
    const alp = new Float32Array(MAX_PARTS);
    const vel = new Float32Array(MAX_PARTS * 3);
    const life = new Float32Array(MAX_PARTS);
    const maxLife = new Float32Array(MAX_PARTS);
    const grow = new Float32Array(MAX_PARTS);

    for (let i = 0; i < MAX_PARTS; i++) { pos[i * 3 + 1] = -9999; life[i] = 0; maxLife[i] = 1; }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(siz, 1));
    geo.setAttribute('aAlpha', new T.BufferAttribute(alp, 1));

    const tex = makeCanvasTex(T, 64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      gr.addColorStop(0.0, 'rgba(255,255,255,0.92)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0.48)');
      gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });

    const mat = new T.ShaderMaterial({
      uniforms: { uMap: { value: tex } },
      vertexShader: [
        'attribute vec3 aColor;',
        'attribute float aSize;',
        'attribute float aAlpha;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = clamp(aSize * (360.0 / max(1.0, -mv.z)), 2.0, 128.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  float a = t.a * vAlpha;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
    });

    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 40;
    scene.add(pts);

    cache.smokePool = {
      scene, pts, geo, pos, col, siz, alp, vel, life, maxLife, grow,
      cursor: 0, activeCount: 0,
    };
    return cache.smokePool;
  }

  function emitSmoke(T, scene, x, y, z, vx, vy, vz, r, g, b, size, dur, growRate) {
    const sp = ensureSmokePool(T, scene);
    if (!sp) return;
    const i = sp.cursor;
    sp.cursor = (sp.cursor + 1) % MAX_PARTS;
    const i3 = i * 3;
    sp.pos[i3] = x; sp.pos[i3 + 1] = y; sp.pos[i3 + 2] = z;
    sp.vel[i3] = vx; sp.vel[i3 + 1] = vy; sp.vel[i3 + 2] = vz;
    sp.col[i3] = r; sp.col[i3 + 1] = g; sp.col[i3 + 2] = b;
    sp.siz[i] = size;
    sp.alp[i] = 0.72;
    sp.life[i] = dur;
    sp.maxLife[i] = dur;
    sp.grow[i] = growRate;
    sp.activeCount = Math.min(MAX_PARTS, sp.activeCount + 1);
  }

  function updateSmokePool(dt) {
    updateSparkPool(dt);
    const sp = cache.smokePool;
    if (!sp || sp.activeCount === 0) return;
    let alive = 0;
    for (let i = 0; i < MAX_PARTS; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt;
      const i3 = i * 3;
      if (sp.life[i] <= 0) {
        sp.alp[i] = 0;
        sp.pos[i3 + 1] = -9999;
        continue;
      }
      alive++;
      const frac = sp.life[i] / sp.maxLife[i];
      sp.pos[i3] += sp.vel[i3] * dt;
      sp.pos[i3 + 1] += sp.vel[i3 + 1] * dt;
      sp.pos[i3 + 2] += sp.vel[i3 + 2] * dt;
      sp.vel[i3] *= Math.max(0, 1 - 1.8 * dt);
      sp.vel[i3 + 2] *= Math.max(0, 1 - 1.8 * dt);
      sp.siz[i] += sp.grow[i] * dt;
      sp.alp[i] = frac * 0.62;
    }
    sp.activeCount = alive;
    sp.geo.attributes.position.needsUpdate = true;
    sp.geo.attributes.aSize.needsUpdate = true;
    sp.geo.attributes.aAlpha.needsUpdate = true;
    sp.geo.attributes.aColor.needsUpdate = true;
  }

  /* Zero-GC Metallic Collision & Blown-Rim Sparks Pool (180 additive sparks with gravity & bounce!) */
  const MAX_SPARKS = 180;
  function ensureSparkPool(T, scene) {
    if (cache.sparkPool && cache.sparkPool.scene === scene) return cache.sparkPool;
    if (!T || !scene) return null;

    const pos = new Float32Array(MAX_SPARKS * 3);
    const vel = new Float32Array(MAX_SPARKS * 3);
    const col = new Float32Array(MAX_SPARKS * 3);
    const siz = new Float32Array(MAX_SPARKS);
    const baseSiz = new Float32Array(MAX_SPARKS);
    const alp = new Float32Array(MAX_SPARKS);
    const life = new Float32Array(MAX_SPARKS);
    const maxLife = new Float32Array(MAX_SPARKS);

    for (let i = 0; i < MAX_SPARKS; i++) {
      pos[i * 3 + 1] = -9999;
      life[i] = 0;
      maxLife[i] = 1;
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(siz, 1));
    geo.setAttribute('aAlpha', new T.BufferAttribute(alp, 1));

    const mat = new T.ShaderMaterial({
      uniforms: {},
      vertexShader: [
        'attribute vec3 aColor;',
        'attribute float aSize;',
        'attribute float aAlpha;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = clamp(aSize * (280.0 / max(1.0, -mv.z)), 2.0, 42.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vec2 p = gl_PointCoord - 0.5;',
        '  float d = length(p) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = exp(-d * d * 9.0);',
        '  float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.65;',
        '  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.82);',
        '  float a = clamp((core + halo) * vAlpha, 0.0, 1.0);',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(col * (1.25 + core * 1.35), a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });

    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 42;
    scene.add(pts);

    cache.sparkPool = {
      scene, pts, geo, pos, vel, col, siz, baseSiz, alp, life, maxLife,
      cursor: 0, activeCount: 0,
    };
    return cache.sparkPool;
  }

  function emitSparks(T, scene, x, y, z, count, dirX, dirY, dirZ, speed, spread) {
    const TR = T || window.THREE;
    const sp = ensureSparkPool(TR, scene);
    if (!sp) return;
    const n = Math.min(MAX_SPARKS, Math.max(1, (count || 16) | 0));
    const spd = speed !== undefined ? speed : 8.5;
    const spr = spread !== undefined ? spread : 0.85;
    let dx = dirX || 0;
    let dy = dirY !== undefined ? dirY : 0.45;
    let dz = dirZ || 0;
    const dLen = Math.hypot(dx, dy, dz);
    if (dLen > 1e-4) {
      dx /= dLen; dy /= dLen; dz /= dLen;
    } else {
      dx = 0; dy = 0.65; dz = 0;
    }

    for (let k = 0; k < n; k++) {
      const i = sp.cursor;
      sp.cursor = (sp.cursor + 1) % MAX_SPARKS;
      const i3 = i * 3;
      const mag = spd * rr(0.45, 1.25);
      sp.pos[i3] = x + rr(-0.14, 0.14);
      sp.pos[i3 + 1] = y + rr(-0.08, 0.12);
      sp.pos[i3 + 2] = z + rr(-0.14, 0.14);
      sp.vel[i3] = dx * mag + rr(-1, 1) * spd * spr;
      sp.vel[i3 + 1] = dy * mag + rr(0.15, 1.15) * spd * spr * 0.72;
      sp.vel[i3 + 2] = dz * mag + rr(-1, 1) * spd * spr;
      sp.col[i3] = 1.0;
      sp.col[i3 + 1] = 0.96;
      sp.col[i3 + 2] = 0.84;
      const s0 = rr(0.18, 0.38);
      sp.baseSiz[i] = s0;
      sp.siz[i] = s0;
      sp.alp[i] = 1.0;
      const dur = rr(0.24, 0.66);
      sp.life[i] = dur;
      sp.maxLife[i] = dur;
      sp.activeCount = Math.min(MAX_SPARKS, sp.activeCount + 1);
    }
  }

  function updateSparkPool(dt) {
    const sp = cache.sparkPool;
    if (!sp || sp.activeCount === 0) return;
    const drag = Math.max(0, 1 - 1.1 * dt);
    let alive = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt;
      const i3 = i * 3;
      if (sp.life[i] <= 0) {
        sp.alp[i] = 0;
        sp.pos[i3 + 1] = -9999;
        continue;
      }
      alive++;
      sp.vel[i3 + 1] -= 18.5 * dt;
      sp.vel[i3] *= drag;
      sp.vel[i3 + 2] *= drag;
      const nx = sp.pos[i3] + sp.vel[i3] * dt;
      let ny = sp.pos[i3 + 1] + sp.vel[i3 + 1] * dt;
      const nz = sp.pos[i3 + 2] + sp.vel[i3 + 2] * dt;

      const floorY = surfH(nx, nz, false) + 0.04;
      if (ny < floorY) {
        ny = floorY;
        if (sp.vel[i3 + 1] < -0.5) {
          sp.vel[i3 + 1] = -sp.vel[i3 + 1] * 0.42;
          sp.vel[i3] *= 0.72;
          sp.vel[i3 + 2] *= 0.72;
        } else {
          sp.vel[i3 + 1] = 0;
          sp.vel[i3] *= 0.85;
          sp.vel[i3 + 2] *= 0.85;
        }
      }
      sp.pos[i3] = nx;
      sp.pos[i3 + 1] = ny;
      sp.pos[i3 + 2] = nz;

      const frac = clamp(sp.life[i] / sp.maxLife[i], 0, 1);
      // White-hot -> golden-orange -> ember cool-down
      sp.col[i3] = 1.0;
      sp.col[i3 + 1] = clamp(0.18 + frac * 0.82, 0.16, 1.0);
      sp.col[i3 + 2] = clamp((frac - 0.48) * 1.75, 0.0, 0.92);
      sp.siz[i] = sp.baseSiz[i] * (0.42 + 0.58 * frac);
      sp.alp[i] = clamp(frac * 1.45, 0, 1);
    }
    sp.activeCount = alive;
    sp.geo.attributes.position.needsUpdate = true;
    sp.geo.attributes.aColor.needsUpdate = true;
    sp.geo.attributes.aSize.needsUpdate = true;
    sp.geo.attributes.aAlpha.needsUpdate = true;
  }

  /* Pooled Dynamic Vehicle & Police Siren PointLights (zero shader recompiles!) */
  function ensureLightPool(T, scene) {
    if (cache.lightPool && cache.lightPool.scene === scene) return cache.lightPool;
    if (!T || !scene) return null;

    const headlight = new T.PointLight(0xfff0cc, 0, 24, 2);
    const rear = new T.PointLight(0xff1e24, 0, 12, 2);
    const sirenRed = new T.PointLight(0xff1428, 0, 32, 1.8);
    const sirenBlue = new T.PointLight(0x1878ff, 0, 32, 1.8);
    headlight.position.set(0, -999, 0);
    rear.position.set(0, -999, 0);
    sirenRed.position.set(0, -999, 0);
    sirenBlue.position.set(0, -999, 0);
    scene.add(headlight);
    scene.add(rear);
    scene.add(sirenRed);
    scene.add(sirenBlue);

    cache.lightPool = { scene, headlight, rear, sirenRed, sirenBlue };
    return cache.lightPool;
  }

  function updateDynamicVehicleLights(dt, ctx) {
    const T = getT(ctx);
    const scene = ctx && ctx.scene;
    if (!T || !scene) return;
    const lp = ensureLightPool(T, scene);
    if (!lp) return;

    const q = (ctx && ctx.quality !== undefined) ? ctx.quality
      : (window.AnkaraModules && window.AnkaraModules.Graphics ? window.AnkaraModules.Graphics.quality : 2);
    if (q === 0) {
      lp.headlight.intensity = 0;
      lp.rear.intensity = 0;
      lp.sirenRed.intensity = 0;
      lp.sirenBlue.intensity = 0;
      return;
    }

    const player = ctx && ctx.player;
    const ATM = (ctx && ctx.ATM) || window.ATM;
    const night = clamp(ATM ? (ATM.night || 0) : 0, 0, 1);
    const wet = clamp(ATM ? (ATM.wet || 0) : 0, 0, 1);

    const pv = (player && player.veh && !player.veh.rail && !player.veh.fly) ? player.veh : null;
    if (pv) {
      const d = pv.d || {};
      const hLen = (d.len || 4.4) * 0.5;
      const sinH = Math.sin(pv.h);
      const cosH = Math.cos(pv.h);

      // Headlight PointLight 3.8m ahead of nose
      const ds = pv.dmgState;
      const brokenCount = ds ? ((ds.leftBroken ? 1 : 0) + (ds.rightBroken ? 1 : 0)) : 0;
      const hlMul = brokenCount >= 2 ? 0 : brokenCount === 1 ? 0.5 : 1.0;
      const hx = pv.x + sinH * (hLen + 3.8);
      const hz = pv.z + cosH * (hLen + 3.8);
      const hy = surfH(hx, hz, false) + 0.92;
      lp.headlight.position.set(hx, hy, hz);
      lp.headlight.intensity = (0.2 + night * 2.4) * hlMul;

      // Rear PointLight 2.6m behind tail (crimson brake / cyan-orange nitro / orange backfire flash)
      const rx = pv.x - sinH * (hLen + 2.6);
      const rz = pv.z - cosH * (hLen + 2.6);
      const ry = surfH(rx, rz, false) + 0.78;
      lp.rear.position.set(rx, ry, rz);
      const braking = !!(pv.model && pv.model.userData && pv.model.userData.brakeOn);
      if (pv.backfireT > 0) {
        lp.rear.color.setHex(0xff8c22);
        lp.rear.intensity = (2.6 + night * 1.4) * clamp(pv.backfireT / 0.16, 0.35, 1.0);
      } else if (pv.boosting) {
        const cyanMix = ((_timeSec * 22) % 1) < 0.65;
        lp.rear.color.setHex(cyanMix ? 0x38b6ff : 0xff8c22);
        lp.rear.intensity = 2.0 + night * 1.2 + Math.sin(_timeSec * 38) * 0.3;
      } else if (braking) {
        lp.rear.color.setHex(0xff1e24);
        lp.rear.intensity = 0.95 + night * 1.45;
      } else if (night > 0.12) {
        lp.rear.color.setHex(0xff1e24);
        lp.rear.intensity = night * 0.52;
      } else {
        lp.rear.intensity = 0;
      }
    } else {
      lp.headlight.intensity = 0;
      lp.rear.intensity = 0;
    }

    // Dynamic Red & Blue Police Siren PointLights (player police car OR closest 1-2 active cruisers within 65m)
    const px = player ? (player.veh ? player.veh.x : player.x) : 0;
    const pz = player ? (player.veh ? player.veh.z : player.z) : 0;
    let c0 = null, d0 = 65 * 65;
    let c1 = null, d1 = 65 * 65;

    if (pv && pv.d && pv.d.isPolice && pv.sirenActive) {
      c0 = pv;
      d0 = 0;
    }
    const cruisers = PolicePursuitSystem.policeCars;
    for (let i = 0; i < cruisers.length; i++) {
      const c = cruisers[i];
      if (!c || c === pv) continue;
      const ud = c.model && c.model.userData;
      if (!ud || !(ud.sirenState & 4)) continue;
      const dx = c.x - px, dz = c.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 65 * 65) continue;
      if (d2 < d0) {
        c1 = c0; d1 = d0;
        c0 = c; d0 = d2;
      } else if (d2 < d1) {
        c1 = c; d1 = d2;
      }
    }

    const baseSirenInt = 2.8 + night * 3.8 + wet * 1.2;
    let redSrc = null, redD2 = 0;
    let blueSrc = null, blueD2 = 0;

    if (c0) {
      const st0 = (c0.model && c0.model.userData) ? c0.model.userData.sirenState : 0;
      if (st0 & 1) { redSrc = c0; redD2 = d0; }
      if (st0 & 2) { blueSrc = c0; blueD2 = d0; }
    }
    if (c1) {
      const st1 = (c1.model && c1.model.userData) ? c1.model.userData.sirenState : 0;
      if (!redSrc && (st1 & 1)) { redSrc = c1; redD2 = d1; }
      if (!blueSrc && (st1 & 2)) { blueSrc = c1; blueD2 = d1; }
    }

    if (redSrc) {
      const fade = 1 - clamp(Math.sqrt(redD2) / 65, 0, 1);
      const sx = redSrc.x + Math.cos(redSrc.h) * 0.45;
      const sz = redSrc.z - Math.sin(redSrc.h) * 0.45;
      const sy = surfH(sx, sz, false) + 2.05;
      lp.sirenRed.position.set(sx, sy, sz);
      lp.sirenRed.intensity = baseSirenInt * (0.35 + 0.65 * fade);
    } else {
      lp.sirenRed.intensity = 0;
    }

    if (blueSrc) {
      const fade = 1 - clamp(Math.sqrt(blueD2) / 65, 0, 1);
      const sx = blueSrc.x - Math.cos(blueSrc.h) * 0.45;
      const sz = blueSrc.z + Math.sin(blueSrc.h) * 0.45;
      const sy = surfH(sx, sz, false) + 2.05;
      lp.sirenBlue.position.set(sx, sy, sz);
      lp.sirenBlue.intensity = baseSirenInt * (0.35 + 0.65 * fade);
    } else {
      lp.sirenBlue.intensity = 0;
    }
  }

  /* Zero-GC Persistent Asphalt Skidmark Ring-Buffer (single BufferGeometry, 220 quads!) */
  const MAX_SKIDMARKS = 220;
  function ensureSkidPool(T, scene) {
    if (cache.skidPool && cache.skidPool.scene === scene) return cache.skidPool;
    if (!T || !scene) return null;

    const pos = new Float32Array(MAX_SKIDMARKS * 4 * 3);
    const idx = new Uint16Array(MAX_SKIDMARKS * 6);
    for (let i = 0; i < MAX_SKIDMARKS; i++) {
      const v0 = i * 4;
      const i0 = i * 6;
      idx[i0] = v0; idx[i0 + 1] = v0 + 1; idx[i0 + 2] = v0 + 2;
      idx[i0 + 3] = v0; idx[i0 + 4] = v0 + 2; idx[i0 + 5] = v0 + 3;
      for (let k = 0; k < 4; k++) pos[(v0 + k) * 3 + 1] = -9999;
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setIndex(new T.BufferAttribute(idx, 1));

    const mat = new T.MeshBasicMaterial({
      color: 0x0b0c0f,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -3;
    scene.add(mesh);

    cache.skidPool = { scene, mesh, geo, pos, cursor: 0, dirty: false };
    return cache.skidPool;
  }

  function addSkidQuad(T, scene, ax, az, bx, bz, halfW) {
    const sk = ensureSkidPool(T, scene);
    if (!sk) return;
    const dx = bx - ax, dz = bz - az;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.08 || segLen > 6.5) return;
    const px = (-dz / segLen) * halfW;
    const pz = (dx / segLen) * halfW;
    const yA = surfH(ax, az, false) + 0.015;
    const yB = surfH(bx, bz, false) + 0.015;

    const i = sk.cursor;
    sk.cursor = (sk.cursor + 1) % MAX_SKIDMARKS;
    const o = i * 12;
    const P = sk.pos;
    P[o] = ax - px; P[o + 1] = yA; P[o + 2] = az - pz;
    P[o + 3] = ax + px; P[o + 4] = yA; P[o + 5] = az + pz;
    P[o + 6] = bx + px; P[o + 7] = yB; P[o + 8] = bz + pz;
    P[o + 9] = bx - px; P[o + 10] = yB; P[o + 11] = bz - pz;
    sk.dirty = true;
  }

  function updateSkidmarks() {
    const sk = cache.skidPool;
    if (!sk || !sk.dirty) return;
    sk.geo.attributes.position.needsUpdate = true;
    sk.dirty = false;
  }

  /* --------------------------------------------------------------------------
     8. ANKARA SANAYİ / PAY'N'SPRAY (Repair, Refill, Repaint & Clear Wanted!)
     -------------------------------------------------------------------------- */
  function findNearbyServiceBay(x, z, ctx, includeGas) {
    const city = getCity();
    const lists = [];
    if (ctx && ctx.garages && ctx.garages.length) lists.push(ctx.garages);
    if (city && city.garages && city.garages.length) lists.push(city.garages);
    if (includeGas !== false) {
      if (ctx && ctx.gasStations && ctx.gasStations.length) lists.push(ctx.gasStations);
      if (city && city.gasStations && city.gasStations.length) lists.push(city.gasStations);
    }
    for (let li = 0; li < lists.length; li++) {
      const list = lists[li];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const sx = s.pos ? s.pos.x : s.x;
        const sz = s.pos ? s.pos.z : s.z;
        const rad = s.r || s.radius || 13.5;
        if (sx === undefined || sz === undefined) continue;
        const dx = x - sx, dz = z - sz;
        if (dx * dx + dz * dz <= rad * rad) return s;
      }
    }
    return null;
  }

  function updatePayNSpray(v, dt, ctx) {
    if (!v || !dt || v.rail || v.fly) return false;
    const tMs = nowMs();
    if (v._sprayLastMs !== undefined && tMs - v._sprayLastMs < 4) return false;
    v._sprayLastMs = tMs;

    if (v._sprayTimer === undefined) v._sprayTimer = 0;
    if (v._sprayCooldown === undefined) v._sprayCooldown = 0;
    if (v._sprayHinted === undefined) v._sprayHinted = false;

    const bay = findNearbyServiceBay(v.x, v.z, ctx, true);
    if (!bay) {
      v._sprayTimer = 0;
      v._sprayHinted = false;
      v._sprayCooldown = 0;
      return false;
    }

    if (v._sprayCooldown > 0) {
      v._sprayCooldown = Math.max(0, v._sprayCooldown - dt);
      return false;
    }

    if (Math.abs(v.speed || 0) < 5.5) {
      const toast = ctx && ctx.toast;
      v._sprayTimer += dt;
      if (v._sprayTimer >= 0.22 && !v._sprayHinted) {
        v._sprayHinted = true;
        if (toast) toast('🔧 Sanayi / Boya — 1 sn bekle: Tamir, Nitro, Yeni Boya & Polis Temizleme!', 2200);
      }
      if (v._sprayTimer >= 1.2) {
        const T = getT(ctx);
        const scene = ctx && ctx.scene;
        const d = v.d || {};
        const hpMax = d.hpMax || v.maxHp || 100;
        const prevColor = (v.model && v.model.userData && v.model.userData.paintColor) || v.paintColor;
        const newColor = pickFreshSprayColor(v.type, prevColor);

        v.hp = hpMax;
        v.fuel = 100;
        v.nitro = 100;
        v.lowFuelWarned = false;
        repaintVehicle(v, newColor, T);
        repairVehicleDamageVisuals(v);

        // Clear Wanted stars like GTA Pay'n'Spray!
        let clearedWanted = false;
        if (ctx && ctx.G && ctx.G.heat > 0) {
          ctx.G.heat = 0;
          ctx.G.heatIdle = 99;
          ctx.G.lastStars = 0;
          clearedWanted = true;
        }
        if (clearedWanted) PolicePursuitSystem.clear(ctx);

        // Spray paint cloud burst around vehicle
        if (T && scene) {
          const cr = ((newColor >> 16) & 255) / 255;
          const cg = ((newColor >> 8) & 255) / 255;
          const cb = (newColor & 255) / 255;
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * TAU;
            const useTint = (i % 2 === 0);
            emitSmoke(T, scene,
              v.x + Math.cos(ang) * 1.4, 0.85 + rand() * 0.6, v.z + Math.sin(ang) * 1.4,
              Math.cos(ang) * rr(1.2, 2.8), rr(0.7, 2.0), Math.sin(ang) * rr(1.2, 2.8),
              useTint ? cr : 0.94, useTint ? cg : 0.95, useTint ? cb : 0.98,
              rr(0.95, 1.45), rr(0.75, 1.2), 2.1);
          }
        }

        try {
          if (ctx && ctx.Radio && ctx.Radio.sfx) {
            ctx.Radio.sfx('cash');
          }
        } catch (e) { /* defensive */ }

        if (toast) {
          toast(clearedWanted
            ? '🎨 Sanayi / Pay\'n\'Spray: %100 Tamir, Yeni Boya & Polis İzleri Silindi!'
            : '🎨 Sanayi / Pay\'n\'Spray: %100 Tamir, Yakıt, Nitro & Yeni Boya!', 3200);
        }
        if (ctx && typeof ctx.onPayNSpray === 'function') {
          try { ctx.onPayNSpray(v, bay, newColor, clearedWanted); } catch (e) { /* defensive */ }
        }

        v._sprayTimer = 0;
        v._sprayCooldown = 6.5;
        return true;
      }
    } else {
      v._sprayTimer = Math.max(0, v._sprayTimer - dt * 1.5);
    }
    return false;
  }

  /* --------------------------------------------------------------------------
     9. INSTANT GTA-STYLE ANKARA TAXI FARE MINI-GAME (`TaxiJobSystem`)
     -------------------------------------------------------------------------- */
  const TaxiJobSystem = {
    active: false,
    phase: 'idle', // 'idle' | 'pickup' | 'dropoff'
    targetX: 0,
    targetZ: 0,
    pickupDist: 0,
    curDist: 0,
    baseFare: 0,
    timeLeft: 0,
    timeLimit: 0,
    faresCompleted: 0,
    totalEarned: 0,
    awayFromTaxiT: 0,
    _lastKeyB: false,
    _lastToggleMs: 0,
    _lastTickMs: 0,
    _animT: 0,
    _scene: null,
    _beaconGrp: null,
    _ringMesh: null,
    _pillarMesh: null,
    _passGrp: null,
    _passArm: null,

    _ensureBeacon(T, scene) {
      if (!T || !scene) return null;
      if (this._beaconGrp && this._scene === scene) return this._beaconGrp;
      if (this._beaconGrp && this._scene) {
        try { this._scene.remove(this._beaconGrp); } catch (e) { /* ignore */ }
      }
      const grp = new T.Group();

      const ringMat = new T.MeshBasicMaterial({
        color: 0xffd000, transparent: true, opacity: 0.90, depthWrite: false, side: T.DoubleSide,
      });
      const ringGeo = new T.TorusGeometry(2.8, 0.16, 8, 28);
      ringGeo.rotateX(Math.PI / 2);
      const ringMesh = new T.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.12;
      grp.add(ringMesh);

      const pillarMat = new T.MeshBasicMaterial({
        color: 0xffd000, transparent: true, opacity: 0.24,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
      });
      const pillarMesh = new T.Mesh(new T.CylinderGeometry(0.95, 2.35, 26, 14, 1, true), pillarMat);
      pillarMesh.position.y = 13.0;
      grp.add(pillarMesh);

      // Stylized waving Ankara passenger figure
      const passGrp = new T.Group();
      passGrp.position.set(1.6, 0, 0);
      const mCoat = new T.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.65 });
      const mPants = new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
      const mSkin = new T.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.65 });
      const legL = new T.Mesh(new T.BoxGeometry(0.18, 0.78, 0.18), mPants);
      legL.position.set(-0.11, 0.39, 0);
      const legR = new T.Mesh(new T.BoxGeometry(0.18, 0.78, 0.18), mPants);
      legR.position.set(0.11, 0.39, 0);
      const torso = new T.Mesh(new T.BoxGeometry(0.46, 0.66, 0.26), mCoat);
      torso.position.set(0, 1.11, 0);
      const head = new T.Mesh(new T.SphereGeometry(0.18, 10, 8), mSkin);
      head.position.set(0, 1.62, 0);
      const armL = new T.Mesh(new T.BoxGeometry(0.14, 0.56, 0.14), mCoat);
      armL.position.set(-0.32, 1.14, 0);
      const armPivot = new T.Group();
      armPivot.position.set(0.30, 1.38, 0);
      const armR = new T.Mesh(new T.BoxGeometry(0.14, 0.58, 0.14), mCoat);
      armR.position.set(0, 0.24, 0);
      armPivot.add(armR);
      passGrp.add(legL, legR, torso, head, armL, armPivot);
      grp.add(passGrp);

      grp.visible = false;
      scene.add(grp);

      this._scene = scene;
      this._beaconGrp = grp;
      this._ringMesh = ringMesh;
      this._pillarMesh = pillarMesh;
      this._passGrp = passGrp;
      this._passArm = armPivot;
      return grp;
    },

    _pickRoadPoint(px, pz, minDist, maxDist, ctx) {
      const DRIVE = ctx && ctx.DRIVE;
      const wayPoint = ctx && ctx.wayPoint;
      const pushOut = ctx && ctx.pushOut;
      const o = { x: 0, z: 0, h: 0 };
      let best = null;
      let bestErr = 1e9;
      const midDist = (minDist + maxDist) * 0.5;

      if (DRIVE && DRIVE.length && wayPoint) {
        for (let k = 0; k < 64; k++) {
          const w = pick(DRIVE);
          if (!w || !w.len) continue;
          const s = rr(0, w.len);
          const off = w.oneway ? Math.min(2.2, w.w * 0.3) : Math.min((w.w || 8) * 0.32, 4.2);
          wayPoint(w, s, rand() < 0.5 ? 1 : -1, off, o);
          const d = Math.hypot(o.x - px, o.z - pz);
          if (d >= minDist && d <= maxDist) {
            return { x: o.x, z: o.z, d };
          }
          const err = Math.abs(d - midDist);
          if (err < bestErr) {
            bestErr = err;
            best = { x: o.x, z: o.z, d };
          }
        }
      }
      if (best && best.d >= minDist * 0.55) return best;

      // Fallback ring point pushed clear of buildings
      for (let k = 0; k < 16; k++) {
        const ang = rand() * TAU;
        const dist = rr(minDist, maxDist);
        const q = { x: px + Math.sin(ang) * dist, z: pz + Math.cos(ang) * dist };
        if (!pushOut || !pushOut(q, 2.2)) {
          return { x: q.x, z: q.z, d: Math.hypot(q.x - px, q.z - pz) };
        }
      }
      const ang = rand() * TAU;
      const dist = clamp(midDist, minDist, maxDist);
      return { x: px + Math.sin(ang) * dist, z: pz + Math.cos(ang) * dist, d: dist };
    },

    _startPickup(ctx) {
      const player = ctx && ctx.player;
      const px = player && player.veh ? player.veh.x : (player ? player.x : 0);
      const pz = player && player.veh ? player.veh.z : (player ? player.z : 0);
      const pt = this._pickRoadPoint(px, pz, 120, 460, ctx);
      this.phase = 'pickup';
      this.targetX = pt.x;
      this.targetZ = pt.z;
      this.pickupDist = pt.d;
      this.baseFare = 0;
      this.timeLeft = 0;
      this.timeLimit = 0;
      this.awayFromTaxiT = 0;

      const T = getT(ctx);
      if (ctx && ctx.scene) {
        const bg = this._ensureBeacon(T, ctx.scene);
        if (bg) {
          bg.position.set(this.targetX, surfH(this.targetX, this.targetZ, false), this.targetZ);
          bg.visible = true;
          this._ringMesh.material.color.setHex(0xffd000);
          this._pillarMesh.material.color.setHex(0xffd000);
          this._passGrp.visible = true;
          this._passGrp.rotation.y = Math.atan2(px - pt.x, pz - pt.z);
        }
      }
      if (ctx && ctx.toast) {
        ctx.toast('🚕 Yeni yolcu çağrısı! Sarı ışıklı noktaya (' + Math.round(pt.d) + 'm) git.', 3000);
      }
    },

    _startDropoff(ctx) {
      const player = ctx && ctx.player;
      const px = player && player.veh ? player.veh.x : (player ? player.x : this.targetX);
      const pz = player && player.veh ? player.veh.z : (player ? player.z : this.targetZ);
      const pt = this._pickRoadPoint(px, pz, 400, 1800, ctx);
      const realDist = clamp(pt.d, 400, 1800);
      this.phase = 'dropoff';
      this.targetX = pt.x;
      this.targetZ = pt.z;
      this.baseFare = Math.round(clamp(80 + ((realDist - 400) / 1400) * 140, 80, 220));
      this.timeLimit = Math.round(clamp(realDist / 13.5 + 24, 45, 165));
      this.timeLeft = this.timeLimit;

      const T = getT(ctx);
      if (ctx && ctx.scene) {
        const bg = this._ensureBeacon(T, ctx.scene);
        if (bg) {
          bg.position.set(this.targetX, surfH(this.targetX, this.targetZ, false), this.targetZ);
          bg.visible = true;
          this._ringMesh.material.color.setHex(0x22c55e);
          this._pillarMesh.material.color.setHex(0x22c55e);
          this._passGrp.visible = false;
        }
      }
      try {
        if (ctx && ctx.Radio && ctx.Radio.sfx) ctx.Radio.sfx('ok');
      } catch (e) { /* defensive */ }
      if (ctx && ctx.toast) {
        ctx.toast('👋 Yolcu bindi! Yeşil hedefe (' + Math.round(realDist) + 'm • ' + this.timeLimit + ' sn) götür.', 3600);
      }
    },

    cancel(ctx, reason) {
      this.active = false;
      this.phase = 'idle';
      this.timeLeft = 0;
      this.timeLimit = 0;
      this.awayFromTaxiT = 0;
      if (this._beaconGrp) this._beaconGrp.visible = false;
      if (reason && ctx && ctx.toast) ctx.toast(reason, 2600);
    },

    toggle(ctx) {
      const tMs = nowMs();
      if (tMs - this._lastToggleMs < 250) return this.active;
      this._lastToggleMs = tMs;

      if (this.active) {
        this.cancel(ctx, '🚕 Taksi mesaisi bitirildi. Toplam kazanç: ' + this.totalEarned + ' ₺');
        return false;
      }
      const player = ctx && ctx.player;
      const inTaxi = player && player.veh && player.veh.type === 'taxi';
      if (!inTaxi) {
        if (ctx && ctx.toast) ctx.toast('🚕 Taksi görevi için sarı bir taksiye binip B tuşuna bas!', 3000);
        return false;
      }
      this.active = true;
      this._startPickup(ctx);
      return true;
    },

    update(dt, ctx) {
      const tMs = nowMs();
      if (tMs - this._lastTickMs < 4) return;
      this._lastTickMs = tMs;

      const keys = ctx && ctx.keys;
      const keyB = !!(keys && keys.KeyB);
      if (keyB && !this._lastKeyB) {
        const pv = ctx && ctx.player && ctx.player.veh;
        if (this.active || (pv && pv.type === 'taxi')) {
          this.toggle(ctx);
        }
      }
      this._lastKeyB = keyB;

      if (!this.active) return;
      this._animT += dt;

      const player = ctx && ctx.player;
      const v = player && player.veh;
      const inTaxi = !!(v && v.type === 'taxi');
      if (!inTaxi) {
        this.awayFromTaxiT += dt;
        if (this.awayFromTaxiT > 18) {
          this.cancel(ctx, '🚕 Taksiden uzaklaştığın için mesai sona erdi.');
        }
        return;
      }
      this.awayFromTaxiT = 0;

      // Animate glowing pickup/dropoff beacon & waving passenger
      if (this._beaconGrp && this._beaconGrp.visible) {
        const pulse = 1 + Math.sin(this._animT * 5.0) * 0.14;
        this._ringMesh.scale.set(pulse, pulse, 1);
        this._pillarMesh.material.opacity = 0.18 + 0.12 * Math.sin(this._animT * 3.8);
        if (this._passGrp && this._passGrp.visible && this._passArm) {
          this._passGrp.rotation.y = Math.atan2(v.x - this.targetX, v.z - this.targetZ);
          this._passArm.rotation.z = -0.35 + Math.sin(this._animT * 9.5) * 0.55;
        }
      }

      const dist = Math.hypot(v.x - this.targetX, v.z - this.targetZ);
      this.curDist = Math.round(dist);
      const spd = Math.abs(v.speed || 0);

      if (this.phase === 'pickup') {
        if ((dist < 13.5 && spd < 11) || (dist < 8.0 && spd < 16)) {
          this._startDropoff(ctx);
        }
      } else if (this.phase === 'dropoff') {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        if ((dist < 15.5 && spd < 12) || (dist < 9.5 && spd < 18)) {
          const speedRatio = this.timeLimit > 0 ? clamp(this.timeLeft / this.timeLimit, 0, 1) : 0;
          const speedBonus = Math.round(speedRatio * 40);
          const fare = clamp(this.baseFare + speedBonus, 80, 260);
          this.faresCompleted++;
          this.totalEarned += fare;
          if (ctx && ctx.G && typeof ctx.G.money === 'number') ctx.G.money += fare;
          try {
            if (ctx && ctx.Radio && ctx.Radio.sfx) ctx.Radio.sfx('cash');
          } catch (e) { /* defensive */ }
          if (ctx && ctx.toast) {
            ctx.toast('💰 +' + fare + ' ₺ taksi ücreti!' + (speedBonus > 10 ? ' (+' + speedBonus + ' ₺ hız bonusu)' : ''), 3400);
          }
          if (ctx && typeof ctx.onTaxiFare === 'function') {
            try { ctx.onTaxiFare(fare, this.faresCompleted, this.totalEarned); } catch (e) { /* defensive */ }
          }
          this._startPickup(ctx);
        } else if (this.timeLeft <= 0) {
          if (ctx && ctx.toast) ctx.toast('⏱️ Süre doldu! Yolcu indi, yeni müşteri aranıyor…', 3000);
          this._startPickup(ctx);
        }
      }
    },

    getState() {
      const dist = this.active ? this.curDist : 0;
      return {
        active: this.active,
        phase: this.phase,
        fare: this.baseFare,
        baseFare: this.baseFare,
        timeLeft: this.timeLeft,
        timeLimit: this.timeLimit,
        dist,
        targetX: this.targetX,
        targetZ: this.targetZ,
        faresCompleted: this.faresCompleted,
        totalEarned: this.totalEarned,
        label: !this.active ? ''
          : this.phase === 'pickup' ? 'Yolcuyu Al'
          : 'Yolcuyu Bırak',
      };
    },

    drawMapIcons(ctx2d, toX, toY, size, tSec) {
      if (!this.active || !ctx2d) return;
      const x = toX(this.targetX);
      const y = toY(this.targetZ);
      const pulse = 1 + 0.25 * Math.sin((tSec || this._animT) * 6);
      ctx2d.save();
      ctx2d.fillStyle = this.phase === 'pickup' ? '#ffd000' : '#22c55e';
      ctx2d.strokeStyle = '#111827';
      ctx2d.lineWidth = Math.max(1.5, size * 0.25);
      ctx2d.beginPath();
      ctx2d.arc(x, y, Math.max(4, size * pulse), 0, TAU);
      ctx2d.fill();
      ctx2d.stroke();
      ctx2d.restore();
    },
  };

  /* --------------------------------------------------------------------------
     10. REALISTIC DRIVING PHYSICS, NITRO BOOST, SKIDMARKS & SMOKE
     -------------------------------------------------------------------------- */
  let _timeSec = 0;
  let _camShake = 0;
  let _refuelToastCd = 0;
  let _smokeTimer = 0;
  let _rimSparkTimer = 0;
  let _engineSmokeTimer = 0;
  let _lowFuelLimped = false;
  const _lastCrashEvent = { x: 0, z: 0, t: -99 };
  let _crashEventSeq = 0;
  let _trafficHornCd = 0;
  let _whooshCd = 0;
  const _trafficFrameSet = new Set();

  function notifyLoudEvent(x, z) {
    _lastCrashEvent.x = Number.isFinite(x) ? x : 0;
    _lastCrashEvent.z = Number.isFinite(z) ? z : 0;
    _lastCrashEvent.t = _timeSec;
    _crashEventSeq++;
  }

  function initVehicleState(v) {
    const d = v.d || {};
    if (v.fuel === undefined) v.fuel = 100;
    if (v.hp === undefined) v.hp = d.hpMax || 100;
    if (v.nitro === undefined) v.nitro = 100;
    if (v.boosting === undefined) v.boosting = false;
    if (v.driftAngle === undefined) v.driftAngle = 0;
    if (v.bodyPitch === undefined) v.bodyPitch = 0;
    if (v.bodyRoll === undefined) v.bodyRoll = 0;
    if (v.pitchVel === undefined) v.pitchVel = 0;
    if (v.rollVel === undefined) v.rollVel = 0;
    if (v.prevSpeed === undefined) v.prevSpeed = v.speed || 0;
    if (v.sirenActive === undefined) v.sirenActive = false;
    if (v.hazards === undefined) v.hazards = false;
    if (v.lowFuelWarned === undefined) v.lowFuelWarned = false;
    if (v._skidActive === undefined) v._skidActive = false;
    if (v._prevGear === undefined) v._prevGear = v.gear || Math.max(1, Math.min(6, Math.floor(Math.abs(v.speed || 0) / 9) + 1));
    if (v._prevTh === undefined) v._prevTh = 0;
    if (v._prevBoost === undefined) v._prevBoost = false;
    if (v.backfireT === undefined) v.backfireT = 0;
    // Real 2D momentum, vertical gravity, suspension & terrain slope state
    if (v.vx === undefined) v.vx = Math.sin(v.h || 0) * (v.speed || 0);
    if (v.vz === undefined) v.vz = Math.cos(v.h || 0) * (v.speed || 0);
    if (v.vy === undefined) v.vy = 0;
    if (!('y' in v)) v.y = undefined;
    if (v.grounded === undefined) v.grounded = true;
    if (v.airTime === undefined) v.airTime = 0;
    if (v.angVel === undefined) v.angVel = 0;
    if (v.suspComp === undefined) v.suspComp = 0;
    if (v.suspVel === undefined) v.suspVel = 0;
    if (v.terrainPitch === undefined) v.terrainPitch = 0;
    if (v.terrainRoll === undefined) v.terrainRoll = 0;
    if (v.pushVx === undefined) v.pushVx = 0;
    if (v.pushVz === undefined) v.pushVz = 0;
  }

  function findNearbyGasStation(x, z, ctx) {
    return findNearbyServiceBay(x, z, ctx, true);
  }

  function consumeCameraShake() {
    const s = _camShake;
    _camShake = 0;
    return s;
  }

  function togglePoliceSiren(v) {
    if (!v || !v.d || !v.d.isPolice) return false;
    v.sirenActive = !v.sirenActive;
    return v.sirenActive;
  }

  function updateDrivingRealistic(v, dt, ctx) {
    if (!v) return;
    _timeSec += dt;
    const T = getT(ctx);
    const scene = ctx && ctx.scene;
    const keys = (ctx && ctx.keys) || {};
    const player = ctx && ctx.player;
    const toast = ctx && ctx.toast;
    const Radio = ctx && ctx.Radio;
    const ATM = (ctx && ctx.ATM) || window.ATM;
    const wet = clamp(ATM ? (ATM.wet || 0) : 0, 0, 1);
    const snow = clamp(ATM ? (ATM.snow || 0) : 0, 0, 1);
    const safeDt = Math.min(Math.max(dt || 0.016, 0.0001), 0.05);

    initVehicleState(v);
    const d = v.d || {};

    if (v.rail) {
      if (ctx && ctx.updateTrainPlayer) ctx.updateTrainPlayer(v, dt);
      setBrakeLights(v.model, !!(keys.KeyS || keys.ArrowDown || keys.Space));
      if (player) { player.x = v.x; player.z = v.z; player.h = v.h; }
      updateSmokePool(dt);
      updateDynamicVehicleLights(dt, ctx);
      return;
    }
    if (v.fly) {
      if (ctx && ctx.updateAircraft) ctx.updateAircraft(v, dt);
      const ud = v.model && v.model.userData;
      if (ud) {
        if (ud.tailRotor) ud.tailRotor.rotation.x += dt * 44;
        if (ud.navLights && ud.navLights.strobe) {
          ud.navLights.strobe.visible = ((_timeSec * 1.6) % 1) < 0.14;
        }
      }
      if (player) { player.x = v.x; player.z = v.z; player.h = v.h; }
      updateSmokePool(dt);
      updateDynamicVehicleLights(dt, ctx);
      return;
    }

    // Sync (v.vx, v.vz) if v.speed was modified externally (entry, hijack, teleport)
    const curSpd = v.speed || 0;
    if (v._lastSyncX !== undefined && Math.hypot(v.x - v._lastSyncX, v.z - v._lastSyncZ) > 12) {
      v.y = undefined;
      v.vy = 0;
      v.grounded = true;
      v.airTime = 0;
      v._prevGroundY = undefined;
      v.angVel = 0;
      v.vx = Math.sin(v.h) * curSpd;
      v.vz = Math.cos(v.h) * curSpd;
    } else if (v._lastSyncVx === undefined) {
      if (v.vx === 0 && v.vz === 0 && Math.abs(curSpd) > 0.01) {
        v.vx = Math.sin(v.h) * curSpd;
        v.vz = Math.cos(v.h) * curSpd;
      }
    } else {
      const velChangedExt = Math.hypot(v.vx - v._lastSyncVx, v.vz - v._lastSyncVz) > 0.05;
      const spdChangedExt = Math.abs(curSpd - v._lastSyncSpeed) > 0.25;
      if (!velChangedExt && spdChangedExt) {
        if (Math.abs(curSpd) < 0.01) {
          v.vx = 0;
          v.vz = 0;
        } else {
          const sh0 = Math.sin(v.h), ch0 = Math.cos(v.h);
          const lat0 = v.vx * ch0 - v.vz * sh0;
          v.vx = curSpd * sh0 + lat0 * 0.5 * ch0;
          v.vz = curSpd * ch0 - lat0 * 0.5 * sh0;
        }
      }
    }
    if (v.pushVx || v.pushVz) {
      v.vx += v.pushVx;
      v.vz += v.pushVz;
      v.pushVx = 0;
      v.pushVz = 0;
    }

    // Pre-step 4-wheel ground sample for hill-grade gravity & grounding
    const wb = d.wb || 2.7;
    const wid = d.wid || 1.9;
    const len = d.len || 4.4;
    const preSample = sampleVehicleWheels(v.x, v.z, v.h, wb, wid, _wheelSample);
    const preSlopePitch = clamp(preSample.slopePitch, -0.52, 0.52);
    if (v.y === undefined) {
      v.y = preSample.groundY;
      v._prevGroundY = preSample.groundY;
      v.grounded = true;
      v.airTime = 0;
    }

    let sinH = Math.sin(v.h);
    let cosH = Math.cos(v.h);
    let vFwd = v.vx * sinH + v.vz * cosH;
    let vLat = v.vx * cosH - v.vz * sinH;

    const th = (keys.KeyW || keys.ArrowUp) ? 1 : 0;
    const br = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
    const stIn = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
    const hb = !!keys.Space;
    const shiftHeld = !!(keys.ShiftLeft || keys.ShiftRight);

    // Fuel consumption
    const burnRate = d.burnRate || 0.34;
    if (v.fuel > 0) {
      const burn = th ? burnRate : 0.035;
      v.fuel = Math.max(0, v.fuel - burn * safeDt);
      _lowFuelLimped = false;
      if (v.fuel < 15 && !v.lowFuelWarned) {
        v.lowFuelWarned = true;
        if (toast) toast('⛽ Yakıt azalıyor (%' + Math.round(v.fuel) + ')! Benzin istasyonuna uğra.', 3600);
      }
    } else if (!_lowFuelLimped) {
      _lowFuelLimped = true;
      if (toast) toast('⛽ Yakıt bitti! Yedek güçle en yakın benzinliğe ilerle.', 4000);
    }

    // v3.0 Garage performance upgrades (Engine, Brakes, Nitro, Armor)
    const econ = window.AnkaraModules && window.AnkaraModules.WorldV3 && window.AnkaraModules.WorldV3.GarageEconomy;
    const upg = econ ? econ.getPhysicsMultipliers() : { speedMul: 1, accMul: 1, brakeMul: 1, gripMul: 1, nitroCap: 100, nitroRegenMul: 1, armorMul: 1 };
    const nitroMax = upg.nitroCap || 100;

    // Nitro Boost (ShiftLeft / ShiftRight while accelerating forward!)
    const canBoost = shiftHeld && th && v.fuel > 0 && vFwd >= 0.5 && v.nitro > (v.boosting ? 0.5 : 4);
    v.boosting = !!canBoost;
    if (v.boosting) {
      v.nitro = Math.max(0, v.nitro - 30 * safeDt);
      if (v.nitro <= 0.1) v.boosting = false;
    } else {
      v.nitro = Math.min(nitroMax, v.nitro + 12 * upg.nitroRegenMul * safeDt);
    }

    // Gas Station gentle auto-refuel & repair when stopped/slowed inside station zone
    _refuelToastCd = Math.max(0, _refuelToastCd - safeDt);
    const hpMax = Math.round((d.hpMax || 100) * upg.armorMul);
    v.maxHp = hpMax;
    const station = findNearbyGasStation(v.x, v.z, ctx);
    if (station && Math.abs(vFwd) < 6) {
      const needsFuel = v.fuel < 99.5;
      const needsRepair = v.hp < hpMax - 0.5;
      if (needsFuel || needsRepair) {
        v.fuel = Math.min(100, v.fuel + 35 * safeDt);
        v.hp = Math.min(hpMax, v.hp + 30 * safeDt);
        if (v.hp >= hpMax * 0.85) repairVehicleDamageVisuals(v);
        if (v.fuel > 25) v.lowFuelWarned = false;
        if (_refuelToastCd <= 0) {
          _refuelToastCd = 2.0;
          if (toast) toast('⛽ Yakıt dolduruluyor & araç onarılıyor…', 1800);
        }
      }
    }

    // Pay'n'Spray / Ankara Sanayi (1.2s stop inside garage/gas bay repairs, repaints & clears Wanted!)
    updatePayNSpray(v, safeDt, ctx);

    // Surface-dependent tire grip (mu): dry 1.0 (boosted by brakes/grip upgrades), rain -> 0.62, snow -> 0.40, flat -> -32%
    const onRoad = !(ctx && ctx.roadAt) || !!ctx.roadAt(v.x, v.z, 2.5);
    const hasFlatTire = !!(v.dmgState && v.dmgState.flatTire >= 0);
    let mu = 1.0;
    mu = lerp(mu, 0.62, wet);
    mu = lerp(mu, 0.40, snow);
    if (!onRoad) mu *= 0.78;
    mu *= (upg.gripMul || 1.0) * (1 + ((upg.brakeMul || 1.0) - 1) * 0.25);
    if (hasFlatTire) mu *= 0.68;
    v.mu = mu;

    const hpRatio = clamp(v.hp / hpMax, 0, 1);
    const flatPen = hasFlatTire ? 0.78 : 1.0;
    const baseMaxCap = (v.fuel <= 0 ? 9 : hpRatio < 0.2 ? Math.max(12, d.max * 0.45) : onRoad ? d.max * upg.speedMul : d.max * 0.72 * upg.speedMul) * flatPen;
    const maxCap = v.boosting ? baseMaxCap * 1.28 : baseMaxCap;
    const brakePow = (d.brakePower || 34) * upg.brakeMul;

    // Longitudinal forces: torque curve, braking, drag, handbrake & real hill-grade gravity (-9.81 * sin(slopePitch))
    if (v.grounded) {
      if (th) {
        const ratio = clamp(Math.max(0, vFwd) / Math.max(1, maxCap), 0, 1);
        const curve = Math.max(0, 1.15 * (1 - ratio * ratio) + 0.08 * (1 - ratio));
        const tractMul = Math.min(1.15, 0.45 + 0.55 * mu);
        const rawTorque = vFwd < -0.2 ? brakePow * (0.38 + 0.62 * mu) * 1.05 : d.acc * upg.accMul * curve * tractMul;
        const boostMul = v.boosting ? 1.45 : 1.0;
        vFwd += rawTorque * boostMul * (hpRatio < 0.2 ? 0.55 : 1.0) * safeDt;
      }
      if (br) {
        const effBrake = brakePow * (0.35 + 0.65 * mu);
        vFwd -= (vFwd > 0.4 ? effBrake : d.acc * 0.58 * (0.4 + 0.6 * mu)) * safeDt;
      }
      if (!th && !br) {
        const dragBase = onRoad ? 2.1 : 5.0;
        const aero = (d.drag || 0.16) * Math.abs(vFwd);
        vFwd -= Math.sign(vFwd) * Math.min(Math.abs(vFwd), (dragBase + aero) * safeDt);
      }
      if (hb) {
        vFwd -= Math.sign(vFwd) * Math.min(Math.abs(vFwd), 21.0 * (0.38 + 0.62 * mu) * safeDt);
      }
      // Hill-grade gravity along longitudinal axis (climbing hills loads engine, downhill accelerates!)
      const hillAcc = -9.81 * Math.sin(preSlopePitch);
      vFwd += hillAcc * safeDt;
      if (!th && !br && Math.abs(vFwd) < 0.18 && Math.abs(preSlopePitch) < 0.05) {
        vFwd = 0;
      }
    } else {
      // Airborne: mild aerodynamic drag only
      const airAero = (d.drag || 0.16) * 0.35 * Math.abs(vFwd);
      vFwd -= Math.sign(vFwd) * Math.min(Math.abs(vFwd), airAero * safeDt);
    }
    vFwd = clamp(vFwd, -d.max * 0.30, Math.max(maxCap, vFwd - 14 * safeDt));

    // Reconstruct pre-turn 2D world velocity after longitudinal acceleration
    v.vx = vFwd * sinH + vLat * cosH;
    v.vz = vFwd * cosH - vLat * sinH;

    // Speed-sensitive steering (nimble city turns at low speed, planted stability at 160 km/h)
    const speedNorm = clamp(Math.abs(vFwd) / 36, 0, 1);
    const steerLimit = lerp(0.56, 0.22, speedNorm);
    const steerResp = lerp(9.0, 5.0, speedNorm);
    v.steer += (stIn * steerLimit - v.steer) * Math.min(1, steerResp * safeDt);

    // Flat tire steering pull + Pacejka-inspired yaw rate & PIT spin (v.angVel)
    const flatPull = hasFlatTire
      ? ((v.dmgState.flatTire % 2 === 0 ? 0.055 : -0.055) * clamp(Math.abs(vFwd) / 14, 0, 1))
      : 0;
    const frontGrip = clamp(0.75 + 0.25 * mu, 0.72, 1.12);
    const hbYawGain = (hb && Math.abs(vFwd) > 5) ? 1.48 : 1.0;
    const airCtrl = v.grounded ? 1.0 : 0.12;
    const effSteer = ((v.steer + flatPull) / (1 + Math.abs(vFwd) * 0.068)) * frontGrip * hbYawGain;
    const steerYawRate = clamp((vFwd / wb) * Math.tan(effSteer) * airCtrl, -3.0, 3.0);

    // Gentle caster self-aligning torque for controllable counter-steer recovery
    const selfAlign = (v.grounded && vFwd > 3 && !hb && Math.abs(stIn) < 0.1)
      ? clamp((v.driftAngle || 0) * 0.75 * clamp(mu, 0.35, 1.1), -0.55, 0.55)
      : 0;

    // Smoothly damp external angular velocity (PIT maneuvers / off-center impacts) via tire grip
    v.angVel *= Math.exp(-(v.grounded ? 5.5 : 0.85) * safeDt);
    if (Math.abs(v.angVel) < 0.002) v.angVel = 0;

    const yawRate = steerYawRate + selfAlign + v.angVel;
    v.h += yawRate * safeDt;

    // Re-decompose world 2D momentum into the rotated vehicle frame -> creates real lateral slip!
    sinH = Math.sin(v.h);
    cosH = Math.cos(v.h);
    vFwd = v.vx * sinH + v.vz * cosH;
    vLat = v.vx * cosH - v.vz * sinH;

    // Pacejka-inspired lateral tire friction force (saturates at maxLatAcc -> realistic drift slip!)
    if (v.grounded) {
      const maxLatAcc = (d.grip || 1.0) * mu * 19.5 * (hb ? 0.36 : 1.0);
      const slipScale = 0.48 + 0.015 * Math.abs(vFwd);
      const latAcc = maxLatAcc * Math.tanh(vLat / slipScale);
      const latDelta = -Math.sign(vLat) * Math.min(Math.abs(vLat), Math.abs(latAcc) * safeDt);
      vLat += latDelta;
      // Tire scrub energy loss during heavy sideways slide
      const slipMag = Math.abs(vLat) / Math.max(4, Math.abs(vFwd));
      if (slipMag > 0.14) {
        vFwd *= Math.max(0.84, 1 - Math.min(0.65, slipMag * 0.42) * safeDt);
      }
    } else {
      vLat *= Math.max(0, 1 - 0.35 * safeDt);
    }

    // Reconstruct world 2D momentum & integrate horizontal position
    v.vx = vFwd * sinH + vLat * cosH;
    v.vz = vFwd * cosH - vLat * sinH;
    v.x += v.vx * safeDt;
    v.z += v.vz * safeDt;

    // Material-aware collision physics: breakaway poles/bollards, solid trees & glancing building walls
    const city = (ctx && ctx.city) || getCity();
    const audioSys = getAudioSys(ctx);
    const pushPreX = v.x;
    const pushPreZ = v.z;
    const pushRes = ctx && ctx.vehPush ? ctx.vehPush(v) : false;
    const hitWall = !!(pushRes && (pushRes === true || pushRes.hit));
    const hitKind = (pushRes && typeof pushRes === 'object' && pushRes.kind) ? pushRes.kind : 'building';
    const hitColl = (pushRes && typeof pushRes === 'object') ? (pushRes.collider || null) : null;
    const hitPtX = (pushRes && typeof pushRes === 'object' && Number.isFinite(pushRes.x))
      ? pushRes.x
      : (hitColl && Number.isFinite(hitColl.x) ? hitColl.x : v.x + sinH * (len * 0.44 * (vFwd >= 0 ? 1 : -1)));
    const hitPtZ = (pushRes && typeof pushRes === 'object' && Number.isFinite(pushRes.z))
      ? pushRes.z
      : (hitColl && Number.isFinite(hitColl.z) ? hitColl.z : v.z + cosH * (len * 0.44 * (vFwd >= 0 ? 1 : -1)));

    let wallNormalImpact = 0;
    let wallScrape = false;
    let handledSpecialWall = false;

    if (hitWall) {
      let nx = 0, nz = 0;
      if (typeof pushRes === 'object' && Number.isFinite(pushRes.nx) && Number.isFinite(pushRes.nz)) {
        const nLen = Math.hypot(pushRes.nx, pushRes.nz);
        if (nLen > 1e-4) { nx = pushRes.nx / nLen; nz = pushRes.nz / nLen; }
      }
      if (nx === 0 && nz === 0) {
        const px = v.x - pushPreX;
        const pz = v.z - pushPreZ;
        const pLen = Math.hypot(px, pz);
        if (pLen > 1e-5) {
          nx = px / pLen;
          nz = pz / pLen;
        } else if (hitColl && Number.isFinite(hitColl.x) && Number.isFinite(hitColl.z)) {
          const dx = v.x - hitColl.x, dz = v.z - hitColl.z;
          const dLen = Math.hypot(dx, dz);
          if (dLen > 1e-4) { nx = dx / dLen; nz = dz / dLen; }
        }
        if (nx === 0 && nz === 0) {
          const vLen = Math.hypot(v.vx, v.vz) || 1;
          nx = -v.vx / vLen;
          nz = -v.vz / vLen;
        }
      }
      const vn = v.vx * nx + v.vz * nz;
      const spdNow = Math.hypot(v.vx || 0, v.vz || 0);

      if (hitKind === 'pole' || hitKind === 'bollard') {
        // Case A — Breakaway Street Lamp Pole or Bollard
        const breakThresh = hitKind === 'bollard' ? 5.2 : 8.8;
        if (spdNow >= breakThresh && hitColl && !hitColl.broken) {
          if (city && typeof city.knockProp === 'function') {
            city.knockProp(hitColl, v.vx, v.vz, { T, scene });
          }
          // Realistic momentum drag + slight yaw deflection (never dead-stop the car!)
          const drag = hitKind === 'bollard' ? 0.90 : 0.76;
          v.vx *= drag;
          v.vz *= drag;
          const cross = sinH * nz - cosH * nx;
          const yawSign = Math.abs(cross) > 0.05
            ? Math.sign(cross)
            : (((hitPtX - v.x) * cosH - (hitPtZ - v.z) * sinH) >= 0 ? -1 : 1);
          v.angVel += clamp(yawSign * (hitKind === 'bollard' ? 0.28 : 0.55) * clamp(spdNow / 20, 0.4, 1.3), -0.95, 0.95);

          const dmg = (hitKind === 'bollard' ? clamp(spdNow * 0.35, 2, 7) : clamp(spdNow * 0.65, 5, 16)) / upg.armorMul;
          v.hp = Math.max(0, v.hp - dmg);
          applyVehicleDamageVisuals(v, T, scene, toast);

          if (T && scene) {
            const sparkCnt = Math.round(clamp(16 + (spdNow - breakThresh) * 0.5, 16, 24));
            emitSparks(T, scene, hitPtX, (v.y || 0) + 0.62, hitPtZ, sparkCnt, nx, 0.62, nz, clamp(7.5 + spdNow * 0.35, 7.5, 16), 0.95);
          }
          _camShake = Math.max(_camShake, clamp(hitKind === 'bollard' ? 0.28 + spdNow * 0.008 : 0.34 + spdNow * 0.01, 0.28, 0.52));

          const snapInt = clamp(spdNow / 24, 0.35, 1.0);
          if (audioSys && typeof audioSys.playPoleSnap === 'function') {
            audioSys.playPoleSnap(snapInt);
          } else if (Radio && Radio.sfx) {
            Radio.sfx('pole_snap', snapInt);
          }
          notifyLoudEvent(v.x, v.z);
          handledSpecialWall = true;
        } else if (vn < 0) {
          // Low-speed solid bumper impact — bounce & stop cleanly without clipping through
          wallNormalImpact = -vn;
          const tx = -nz, tz = nx;
          const vt = v.vx * tx + v.vz * tz;
          const newVn = -0.20 * vn;
          const newVt = vt * 0.65;
          v.vx = newVn * nx + newVt * tx;
          v.vz = newVn * nz + newVt * tz;
        }
      } else if (hitKind === 'tree') {
        // Case B — Solid Immovable Tree Trunk Crash
        const impact = Math.max(0, -vn);
        if (vn < 0) {
          wallNormalImpact = impact;
          const tx = -nz, tz = nx;
          const vt = v.vx * tx + v.vz * tz;
          // Strong normal recoil bounce (0.28) & bumper-catching tangential friction (0.72)
          const newVn = -0.28 * vn;
          const newVt = vt * 0.72;
          v.vx = newVn * nx + newVt * tx;
          v.vz = newVn * nz + newVt * tz;
          if (impact > 2.2) {
            const cross = sinH * nz - cosH * nx;
            const dirSign = (sinH * tx + cosH * tz) >= 0 ? 1 : -1;
            v.angVel += clamp(cross * impact * 0.065 * dirSign, -1.8, 1.8);
          }
        }
        if (impact > 4.0) {
          const dmg = clamp((impact - 3.0) * 1.45, 4, 34) / upg.armorMul;
          v.hp = Math.max(0, v.hp - dmg);
          applyVehicleDamageVisuals(v, T, scene, toast);

          if (impact > 16 && v.model && v.model.userData && v.model.userData.wheels && v.model.userData.wheels.length >= 2) {
            if (!v.dmgState) v.dmgState = { leftBroken: false, rightBroken: false, hoodBent: false, flatTire: -1 };
            if (v.dmgState.flatTire < 0) {
              v.dmgState.flatTire = rand() < 0.5 ? 0 : 1;
              if (toast) toast('🛞 Ağaç çarpmasında ön lastik patladı!', 2400);
            }
          }
          if (impact > 15.0 && ctx && ctx.hurtPlayer) {
            ctx.hurtPlayer((impact - 15.0) * 1.05);
          }

          if (city && typeof city.spawnLeafBurst === 'function') {
            city.spawnLeafBurst(
              T,
              scene,
              (hitColl && Number.isFinite(hitColl.x)) ? hitColl.x : v.x,
              (v.y || 0) + 4.8,
              (hitColl && Number.isFinite(hitColl.z)) ? hitColl.z : v.z
            );
          }

          if (T && scene) {
            const sparkCnt = Math.round(clamp(12 + (impact - 4.0) * 1.25, 12, 34));
            emitSparks(T, scene, hitPtX, (v.y || 0) + 0.56, hitPtZ, sparkCnt, nx, 0.52, nz, clamp(6.5 + impact * 0.35, 6.5, 16), 0.95);
            const dustN = impact > 12 ? 5 : 3;
            for (let di = 0; di < dustN; di++) {
              emitSmoke(T, scene,
                hitPtX + rr(-0.45, 0.45), (v.y || 0) + rr(0.45, 1.35), hitPtZ + rr(-0.45, 0.45),
                nx * rr(0.8, 2.5) + rr(-1.4, 1.4), rr(1.0, 2.8), nz * rr(0.8, 2.5) + rr(-1.4, 1.4),
                0.46, 0.36, 0.24, rr(0.75, 1.25), rr(0.65, 1.05), 1.9);
            }
          }

          _camShake = Math.max(_camShake, clamp(impact * 0.032, 0.25, 0.78));
          const treeInt = clamp(impact / 22, 0.35, 1.0);
          if (audioSys && typeof audioSys.playTreeCrash === 'function') {
            audioSys.playTreeCrash(treeInt);
          } else if (Radio && Radio.sfx) {
            Radio.sfx('tree_crash', treeInt);
          }
          if (impact > 13 && toast) {
            toast('🌳 Ağaca çarptın! Araç hasar aldı!', 2400);
          }
          notifyLoudEvent(v.x, v.z);
          handledSpecialWall = true;
        }
      } else if (vn < 0) {
        // Case C — Standard Building / Wall Impact (glancing wall slide)
        wallNormalImpact = -vn;
        const tx = -nz, tz = nx;
        const vt = v.vx * tx + v.vz * tz;
        // Inelastic bounce ONLY along normal (restitution 0.22); preserve tangential speed with 0.88 friction!
        const newVn = -0.22 * vn;
        const newVt = vt * 0.88;
        v.vx = newVn * nx + newVt * tx;
        v.vz = newVn * nz + newVt * tz;
        wallScrape = Math.abs(vt) > 7.5 && wallNormalImpact > 1.0;
        if (wallNormalImpact > 2.5) {
          const cross = sinH * nz - cosH * nx;
          const dirSign = (sinH * tx + cosH * tz) >= 0 ? 1 : -1;
          v.angVel += clamp(cross * wallNormalImpact * 0.045 * dirSign, -1.3, 1.3);
        }
      }
    }

    // Mass-weighted car-to-car collision & PIT spin impulse
    const carPreX = v.x;
    const carPreZ = v.z;
    const carRes = ctx && ctx.vehVsVeh ? ctx.vehVsVeh(v) : false;
    const hitCar = !!(carRes && (carRes === true || carRes.hit));
    let carNormalImpact = 0;
    if (hitCar) {
      let nx = 0, nz = 0;
      let other = (typeof carRes === 'object' && carRes.other) ? carRes.other : null;
      if (typeof carRes === 'object' && Number.isFinite(carRes.nx) && Number.isFinite(carRes.nz)) {
        const nLen = Math.hypot(carRes.nx, carRes.nz);
        if (nLen > 1e-4) { nx = carRes.nx / nLen; nz = carRes.nz / nLen; }
      }
      if (nx === 0 && nz === 0) {
        const px = v.x - carPreX;
        const pz = v.z - carPreZ;
        const pLen = Math.hypot(px, pz);
        if (pLen > 1e-5) { nx = px / pLen; nz = pz / pLen; }
      }
      if (!other && ctx && ctx.vehicles) {
        let bestD2 = 36;
        for (let i = 0; i < ctx.vehicles.length; i++) {
          const o = ctx.vehicles[i];
          if (!o || o === v) continue;
          const d2 = (o.x - v.x) * (o.x - v.x) + (o.z - v.z) * (o.z - v.z);
          if (d2 < bestD2) { bestD2 = d2; other = o; }
        }
      }
      if (nx === 0 && nz === 0 && other) {
        const dx = v.x - other.x, dz = v.z - other.z;
        const dLen = Math.hypot(dx, dz) || 1;
        nx = dx / dLen; nz = dz / dLen;
      }
      if (nx !== 0 || nz !== 0) {
        const m1 = d.mass || 1400;
        const m2 = (other && other.d && other.d.mass) ? other.d.mass : 1400;
        const ovx = other ? (other.vx !== undefined ? other.vx : Math.sin(other.h || 0) * (other.speed || 0)) : 0;
        const ovz = other ? (other.vz !== undefined ? other.vz : Math.cos(other.h || 0) * (other.speed || 0)) : 0;
        const rvx = v.vx - ovx;
        const rvz = v.vz - ovz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          carNormalImpact = -vn;
          const invM1 = 1 / m1;
          const invM2 = (other && !other.rail) ? (1 / m2) : 0;
          const j = -(1 + 0.28) * vn / (invM1 + invM2);
          v.vx += j * invM1 * nx;
          v.vz += j * invM1 * nz;
          if (other && !other.rail) {
            const dvx = -j * invM2 * nx;
            const dvz = -j * invM2 * nz;
            other.pushVx = (other.pushVx || 0) + dvx;
            other.pushVz = (other.pushVz || 0) + dvz;
            const oFx = Math.sin(other.h || 0), oFz = Math.cos(other.h || 0);
            const relX = v.x - other.x, relZ = v.z - other.z;
            const leverArm = clamp(relX * oFx + relZ * oFz, -2.5, 2.5);
            const latImp = dvx * oFz - dvz * oFx;
            other.angVel = (other.angVel || 0) + clamp(leverArm * latImp * 0.085, -3.5, 3.5);
          }
          if (other) {
            const relX = other.x - v.x, relZ = other.z - v.z;
            const lever = clamp(relX * sinH + relZ * cosH, -2.5, 2.5);
            const latImpSelf = (j * invM1 * nx) * cosH - (j * invM1 * nz) * sinH;
            v.angVel += clamp(lever * latImpSelf * 0.06, -2.4, 2.4);
          }
        }
      }
    }

    // Sync scalar forward speed, drift slip angle, gear & RPM so HUD/audio stay 100% accurate
    sinH = Math.sin(v.h);
    cosH = Math.cos(v.h);
    vFwd = v.vx * sinH + v.vz * cosH;
    vLat = v.vx * cosH - v.vz * sinH;
    v.speed = vFwd;
    v.driftAngle = (Math.abs(vFwd) > 1.0 || Math.abs(vLat) > 1.0)
      ? Math.atan2(vLat, Math.max(4, Math.abs(vFwd)))
      : 0;
    v.tireSlip = clamp(Math.abs(vLat) / Math.max(4, Math.abs(vFwd)), 0, 1.5);

    v.gear = Math.max(1, Math.min(6, Math.floor(Math.abs(v.speed) / 9) + 1));
    v.rpm = clamp(0.18 + ((Math.abs(v.speed) % 9) / 9) * 0.72 + th * 0.10 + (v.boosting ? 0.14 : 0), 0.15, 1.0);

    // Post-move 4-wheel ground contact, real vertical gravity, airtime & landing compression
    const prevGroundY = (v._prevGroundY !== undefined) ? v._prevGroundY : (v.y !== undefined ? v.y : 0);
    const ws = sampleVehicleWheels(v.x, v.z, v.h, wb, wid, _wheelSample);
    const groundY = ws.groundY;
    const slopePitch = clamp(ws.slopePitch, -0.48, 0.48);
    const slopeRoll = clamp(ws.slopeRoll, -0.38, 0.38);

    const wasGrounded = v.grounded;
    v.vy -= 21.0 * safeDt;
    v.y += v.vy * safeDt;

    if (v.y <= groundY) {
      if (!wasGrounded && v.vy < -3.2) {
        v.suspVel += v.vy * 0.42;
        _camShake = Math.max(_camShake, clamp(-v.vy * 0.035, 0.08, 0.45));
        if (v.vy < -8.5 && T && scene) {
          emitSparks(T, scene, v.x, groundY + 0.14, v.z, 16, 0, 0.48, 0, clamp(-v.vy * 0.78, 5, 13), 0.95);
          emitSmoke(T, scene, v.x, groundY + 0.18, v.z, rr(-1.8, 1.8), rr(0.6, 1.6), rr(-1.8, 1.8), 0.74, 0.72, 0.66, 1.1, 0.75, 2.0);
        }
        if (ctx && ctx.audioSys && v.vy < -8.5 && typeof ctx.audioSys.playMetalCrunch === 'function') {
          ctx.audioSys.playMetalCrunch(clamp(-v.vy / 20, 0.2, 0.85));
        } else if (Radio && Radio.sfx) {
          Radio.sfx('thud');
        }
      }
      v.y = groundY;
      const groundRiseRate = (groundY - prevGroundY) / Math.max(safeDt, 0.008);
      v.vy = Math.max(0, Math.min(24, groundRiseRate * 0.65));
      v.grounded = true;
      v.airTime = 0;
    } else if (v.y > groundY + 0.06) {
      v.grounded = false;
      v.airTime += safeDt;
    } else if (v.vy <= 0) {
      v.y = groundY;
      v.vy = 0;
      v.grounded = true;
      v.airTime = 0;
    } else {
      v.grounded = false;
      v.airTime += safeDt;
    }
    v._prevGroundY = groundY;

    // Exhaust Backfire Flashes & GTA Driving Juice (upshift pop, high-speed lift-off, boost release)
    v.backfireT = Math.max(0, (v.backfireT || 0) - safeDt);
    const didUpshift = v.gear > v._prevGear && v.speed > 12;
    const didLiftOff = v._prevTh > 0.5 && th <= 0.05 && v.speed > 20;
    const didBoostEnd = !!v._prevBoost && !v.boosting;
    if (didBoostEnd || ((didUpshift || didLiftOff) && v.backfireT <= 0.02)) {
      v.backfireT = 0.16;
      if (ctx && ctx.audioSys) {
        if (typeof ctx.audioSys.playBackfire === 'function') ctx.audioSys.playBackfire(0.85);
        if ((didBoostEnd || (didLiftOff && v.speed > 26)) && typeof ctx.audioSys.playTurboBOV === 'function') {
          ctx.audioSys.playTurboBOV();
        }
      }
      if (T && scene) {
        const exX = v.x - sinH * (len * 0.52);
        const exZ = v.z - cosH * (len * 0.52);
        const exY = v.y + 0.24;
        emitSparks(T, scene, exX, exY, exZ, 6, -sinH, 0.18, -cosH, 9.5, 0.45);
      }
      _camShake = Math.max(_camShake, 0.14);
      v.pitchVel -= 0.42;
    }
    v._prevGear = v.gear;
    v._prevTh = th;
    v._prevBoost = !!v.boosting;

    // Collision damage, sparks & shake scaled strictly from actual normal impact speed (-vn)!
    const genericWallHit = hitWall && !handledSpecialWall;
    if (genericWallHit || hitCar) {
      const impact = Math.max(genericWallHit ? wallNormalImpact : 0, hitCar ? carNormalImpact : 0);
      const doScrape = genericWallHit && wallScrape;
      if (impact > 4.5 || doScrape) {
        if (T && scene) {
          const fwdSign = vFwd >= 0 ? 1 : -1;
          const cx = v.x + sinH * (len * 0.44 * fwdSign);
          const cz = v.z + cosH * (len * 0.44 * fwdSign);
          const cy = v.y + 0.52;
          const sparkCount = impact > 4.5 ? Math.round(clamp(12 + (impact - 4.5) * 1.15, 12, 36)) : 7;
          emitSparks(T, scene, cx, cy, cz, sparkCount, -sinH * fwdSign, 0.55, -cosH * fwdSign, clamp(6 + impact * 0.34, 6, 16), 0.95);
        }
        if (impact > 5.0) {
          if (audioSys && typeof audioSys.playMetalCrunch === 'function') {
            audioSys.playMetalCrunch(clamp(impact / 26, 0.15, 1.0));
          } else if (Radio && Radio.sfx) {
            Radio.sfx('crunch', clamp(impact / 26, 0.15, 1.0));
          }
        }
      }
      if (impact > 8.0) {
        const dmg = ((impact - 7.5) * (genericWallHit ? 1.25 : 0.85)) / upg.armorMul;
        v.hp = Math.max(0, v.hp - dmg);
        applyVehicleDamageVisuals(v, T, scene, toast);
        _camShake = Math.max(_camShake, clamp(impact / 28, 0.18, 1.0));
        if (Radio && Radio.sfx) Radio.sfx('thud');
        if (impact > 9.0) notifyLoudEvent(v.x, v.z);
        if (impact > 15.0 && ctx && ctx.hurtPlayer) {
          ctx.hurtPlayer((impact - 15.0) * (genericWallHit ? 0.95 : 0.55));
        }
        if (T && scene && impact > 10.5) {
          emitSmoke(T, scene, v.x + sinH * (len * 0.45), v.y + 0.65, v.z + cosH * (len * 0.45),
            rr(-2, 2), rr(1.2, 3.2), rr(-2, 2), 0.75, 0.75, 0.72, 1.2, 0.85, 2.2);
        }
      }
    }

    if (ctx && ctx.runOver) ctx.runOver(v);

    // Damped Harmonic Suspension Spring-Damper (k = 72, c = 11.5) for vertical, pitch & roll
    const suspAcc = -72.0 * v.suspComp - 11.5 * v.suspVel;
    v.suspVel += suspAcc * safeDt;
    v.suspComp = clamp(v.suspComp + v.suspVel * safeDt, -0.26, 0.18);

    const longAccel = clamp((vFwd - v.prevSpeed) / Math.max(safeDt, 0.004), -45, 45);
    v.prevSpeed = vFwd;
    const susp = d.susp || 1.0;
    const targetPitch = v.grounded ? clamp(-longAccel * 0.0032 * susp, -0.10, 0.10) : 0;
    const latG = v.grounded ? clamp(vFwd * yawRate, -32, 32) : 0;
    const targetRoll = clamp(latG * 0.0034 * susp, -0.115, 0.115);

    v.pitchVel += (72.0 * (targetPitch - v.bodyPitch) - 11.5 * v.pitchVel) * safeDt;
    v.bodyPitch = clamp(v.bodyPitch + v.pitchVel * safeDt, -0.14, 0.14);

    v.rollVel += (72.0 * (targetRoll - v.bodyRoll) - 11.5 * v.rollVel) * safeDt;
    v.bodyRoll = clamp(v.bodyRoll + v.rollVel * safeDt, -0.15, 0.15);

    // Smooth terrain pitch & roll on root vehicle model
    const terrainRate = v.grounded ? Math.min(1, 12.0 * safeDt) : Math.min(1, 1.8 * safeDt);
    const pitchTarget = v.grounded ? slopePitch : clamp(Math.atan2(v.vy, Math.max(10, Math.abs(vFwd))) * 0.55, -0.35, 0.35);
    const rollTarget = v.grounded ? slopeRoll : 0;
    v.terrainPitch += (pitchTarget - v.terrainPitch) * terrainRate;
    v.terrainRoll += (rollTarget - v.terrainRoll) * terrainRate;

    if (v.model) {
      v.model.position.set(v.x, v.y, v.z);
      if (v.model.rotation) {
        if (v.model.rotation.order !== 'YXZ') v.model.rotation.order = 'YXZ';
        v.model.rotation.y = v.h;
        v.model.rotation.x = -v.terrainPitch;
        v.model.rotation.z = v.terrainRoll;
      }
      const cs = v.model.userData && v.model.userData.contactShadow;
      if (cs) {
        const hAbove = Math.max(0, v.y - groundY);
        cs.position.y = 0.018 - hAbove;
        cs.visible = hAbove < 4.5;
      }
    }

    const bg = v.model && v.model.userData && v.model.userData.bodyGroup;
    if (bg) {
      bg.rotation.x = v.bodyPitch;
      bg.rotation.z = v.bodyRoll;
      const bumpAmp = (onRoad ? 0.005 : 0.028) + (v.boosting ? 0.004 : 0);
      const roadNoise = (v.grounded && Math.abs(vFwd) > 0.6)
        ? Math.sin(_timeSec * (onRoad ? 22 : 34)) * bumpAmp * clamp(Math.abs(vFwd) / 14, 0, 1)
        : 0;
      bg.position.y = v.suspComp + roadNoise;
    }

    updateVehicleWheels(v, safeDt);
    // Flat tire wobble + drop + continuous blown-rim metallic sparks
    if (hasFlatTire && v.model && v.model.userData && v.model.userData.wheels) {
      const fw = v.model.userData.wheels[v.dmgState.flatTire];
      const pv = fw && (fw.steerPivot || fw.pivot);
      if (pv) {
        pv.rotation.z = 0.22 + Math.sin(_timeSec * (10 + Math.abs(vFwd) * 1.4)) * 0.14;
        if (fw.baseY !== undefined) pv.position.y = fw.baseY - 0.055;
        if (T && scene && v.grounded && Math.abs(vFwd) > 9) {
          _rimSparkTimer -= safeDt;
          if (_rimSparkTimer <= 0) {
            _rimSparkTimer = 0.042;
            const lx = pv.position.x, lz = pv.position.z;
            const wx = v.x + lx * cosH + lz * sinH;
            const wz = v.z - lx * sinH + lz * cosH;
            const wy = surfH(wx, wz, false) + 0.08;
            const dirSign = vFwd >= 0 ? -1 : 1;
            emitSparks(T, scene, wx, wy, wz, 3, sinH * dirSign, 0.34, cosH * dirSign, clamp(Math.abs(vFwd) * 0.42, 4.5, 11), 0.48);
          }
        }
      }
    }

    const braking = (br && vFwd > 0.35) || (hb && Math.abs(vFwd) > 0.4) || vFwd < -0.25;
    setBrakeLights(v.model, braking);
    updateTurnSignals(v, _timeSec);
    updateExhaustFlames(v, v.boosting || v.backfireT > 0, _timeSec);

    if (d.isPolice) updatePoliceLightbar(v.model, !!v.sirenActive, _timeSec);

    // Persistent asphalt tire skidmarks under both rear wheels when grounded & handbraking or drifting!
    const laySkid = T && scene && v.grounded && ((hb && Math.abs(vFwd) > 3.5) || (Math.abs(v.driftAngle) > 0.12 && Math.abs(vFwd) > 5));
    if (laySkid) {
      const rearDist = -(len * 0.31);
      const halfTrack = wid * 0.42;
      const wxL = v.x - halfTrack * cosH + rearDist * sinH;
      const wzL = v.z + halfTrack * sinH + rearDist * cosH;
      const wxR = v.x + halfTrack * cosH + rearDist * sinH;
      const wzR = v.z - halfTrack * sinH + rearDist * cosH;

      if (v._skidActive) {
        const dL = Math.hypot(wxL - v._skidLX, wzL - v._skidLZ);
        if (dL >= 0.32) {
          addSkidQuad(T, scene, v._skidLX, v._skidLZ, wxL, wzL, 0.14);
          addSkidQuad(T, scene, v._skidRX, v._skidRZ, wxR, wzR, 0.14);
          v._skidLX = wxL; v._skidLZ = wzL;
          v._skidRX = wxR; v._skidRZ = wzR;
        }
      } else {
        v._skidActive = true;
        v._skidLX = wxL; v._skidLZ = wzL;
        v._skidRX = wxR; v._skidRZ = wzR;
      }
    } else {
      v._skidActive = false;
    }
    updateSkidmarks();

    // Tire Smoke, Nitro Exhaust Spark/Puff, Wet Spray & Engine Smoke
    _smokeTimer -= safeDt;
    if (_smokeTimer <= 0 && T && scene) {
      const doDriftSmoke = v.grounded && (Math.abs(v.driftAngle) > 0.12 || (hb && Math.abs(vFwd) > 4.5)) && Math.abs(vFwd) > 4;
      const doWetSpray = v.grounded && wet > 0.25 && Math.abs(vFwd) > 10;
      if (doDriftSmoke || doWetSpray) {
        _smokeTimer = doDriftSmoke ? 0.042 : 0.08;
        const rx = -sinH * (len * 0.32), rz = -cosH * (len * 0.32);
        const sideX = cosH * (wid * 0.42), sideZ = -sinH * (wid * 0.42);
        const c = doDriftSmoke ? 0.90 : 0.78;
        const aSiz = doDriftSmoke ? 0.90 : 0.55;
        const smY = v.y + 0.16;
        emitSmoke(T, scene, v.x + rx + sideX, smY, v.z + rz + sideZ,
          rr(-0.8, 0.8), rr(0.6, 1.5), rr(-0.8, 0.8), c, c, doDriftSmoke ? c : 0.84, aSiz, doDriftSmoke ? 0.92 : 0.5, 1.85);
        emitSmoke(T, scene, v.x + rx - sideX, smY, v.z + rz - sideZ,
          rr(-0.8, 0.8), rr(0.6, 1.5), rr(-0.8, 0.8), c, c, doDriftSmoke ? c : 0.84, aSiz, doDriftSmoke ? 0.92 : 0.5, 1.85);
      } else if (v.boosting) {
        _smokeTimer = 0.045;
        const rx = -sinH * (len * 0.54), rz = -cosH * (len * 0.54);
        const isBlue = rand() < 0.55;
        emitSmoke(T, scene, v.x + rx + rr(-0.32, 0.32), v.y + 0.24, v.z + rz + rr(-0.32, 0.32),
          -sinH * rr(2, 4), rr(0.2, 0.7), -cosH * rr(2, 4),
          isBlue ? 0.25 : 1.0, isBlue ? 0.70 : 0.50, isBlue ? 1.0 : 0.14, 0.45, 0.28, 1.4);
      }
    }

    _engineSmokeTimer -= safeDt;
    if (_engineSmokeTimer <= 0 && T && scene && hpRatio < 0.50) {
      _engineSmokeTimer = hpRatio < 0.20 ? 0.07 : 0.14;
      const hoodX = v.x + sinH * (len * 0.34);
      const hoodZ = v.z + cosH * (len * 0.34);
      const hoodY = v.y + 0.85;
      const dark = hpRatio < 0.18 ? 0.14 : 0.34;
      emitSmoke(T, scene, hoodX + rr(-0.22, 0.22), hoodY, hoodZ + rr(-0.22, 0.22),
        rr(-0.6, 0.6), rr(1.8, 3.0), rr(-0.6, 0.6), dark, dark, dark, 0.72, 1.15, 1.9);
      if (hpRatio < 0.20 && rand() < 0.32) {
        emitSmoke(T, scene, hoodX + rr(-0.18, 0.18), hoodY + 0.05, hoodZ + rr(-0.18, 0.18),
          rr(-0.4, 0.4), rr(1.4, 2.2), rr(-0.4, 0.4), 1.0, 0.45, 0.08, 0.45, 0.35, 0.8);
      }
    }

    updateSmokePool(safeDt);
    updateDynamicVehicleLights(safeDt, ctx);

    // Taxi mini-game hook (safe double-tick guard if game.js also calls TaxiJobSystem.update!)
    if (v.type === 'taxi' || TaxiJobSystem.active) {
      TaxiJobSystem.update(safeDt, ctx);
    }

    v._lastSyncSpeed = v.speed;
    v._lastSyncVx = v.vx;
    v._lastSyncVz = v.vz;
    v._lastSyncX = v.x;
    v._lastSyncZ = v.z;

    if (player) {
      player.x = v.x;
      player.y = v.y;
      player.z = v.z;
      player.h = v.h;
    }
  }

  /* --------------------------------------------------------------------------
     11. FIXED AIRCRAFT COLLISION (supports c.t === 0 AABB, 1 Circle, 2 Polygon!)
     -------------------------------------------------------------------------- */
  function airHitFixed(vOrX, ctxOrZ, rOpt, altOpt, ctxOpt) {
    let x, z, r, alt, ctx;
    if (typeof vOrX === 'object' && vOrX !== null) {
      x = vOrX.x; z = vOrX.z;
      r = (vOrX.d && vOrX.d.cr) || vOrX.r || 2.5;
      alt = vOrX.alt || 0;
      ctx = ctxOrZ;
    } else {
      x = vOrX; z = ctxOrZ; r = rOpt; alt = altOpt; ctx = ctxOpt;
    }
    const queryColl = ctx && ctx.queryColl;
    if (!queryColl) return false;
    const cols = queryColl(x, z, r + 2);
    const r2 = r * r;

    for (let ci = 0; ci < cols.length; ci++) {
      const c = cols[ci];
      if ((c.h || 60) < alt - 0.5) continue;

      if (c.t === 0) {
        const cx = clamp(x, c.x0, c.x1);
        const cz = clamp(z, c.z0, c.z1);
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz < r2) return true;
      } else if (c.t === 1) {
        const dx = x - c.x, dz = z - c.z;
        const mr = r + c.r;
        if (dx * dx + dz * dz < mr * mr) return true;
      } else if (c.t === 2) {
        if (x < c.x0 - r || x > c.x1 + r || z < c.z0 - r || z > c.z1 + r) continue;
        const P = c.pts;
        if (!P || P.length < 6) continue;
        const n = P.length / 2;
        let inside = false;
        let minD2 = 1e18;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = P[j * 2], az = P[j * 2 + 1];
          const bx = P[i * 2], bz = P[i * 2 + 1];
          if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
            inside = !inside;
          }
          const edx = bx - ax, edz = bz - az;
          const l2 = edx * edx + edz * edz;
          let t = l2 > 1e-8 ? ((x - ax) * edx + (z - az) * edz) / l2 : 0;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          const qx = ax + edx * t, qz = az + edz * t;
          const d2 = (x - qx) * (x - qx) + (z - qz) * (z - qz);
          if (d2 < minD2) minD2 = d2;
        }
        if (inside || minD2 < r2) return true;
      }
    }
    return false;
  }

  /* --------------------------------------------------------------------------
     12. REALISTIC TRAFFIC AI (Red lights, smooth braking, separation, wheels)
     -------------------------------------------------------------------------- */
  const _wpScratch = { x: 0, z: 0, h: 0, i: 0 };

  function aiPlaceLocal(v, ctx) {
    const a = v.ai;
    const off = a.w.oneway ? a.lane : Math.min(a.w.w * 0.25, 3.4);
    ctx.wayPoint(a.w, a.s, a.dir, off, _wpScratch);
    return _wpScratch;
  }

  function aiTurnLocal(a, k, ctx) {
    const NIDX = ctx && ctx.NIDX;
    if (!NIDX) return false;
    const cand = NIDX.get(a.w.pts[k * 2] + ',' + a.w.pts[k * 2 + 1]);
    if (!cand) return false;
    const opts = [];
    for (let i = 0; i < cand.length; i++) {
      if (cand[i].w !== a.w && cand[i].w.drive) opts.push(cand[i]);
    }
    if (!opts.length) return false;
    const e = pick(opts);
    const n = e.w.pts.length / 2;
    let dir = e.i === 0 ? 1 : e.i === n - 1 ? -1 : (rand() < 0.5 ? 1 : -1);
    if (e.w.oneway) {
      if (e.i === n - 1) return false;
      dir = 1;
    }
    a.w = e.w; a.s = e.w.cum[e.i]; a.prev = a.s; a.dir = dir; a.s += dir * 0.3;
    a.lane = rr(1, Math.max(1.2, e.w.w * 0.3));
    return true;
  }

  function updateTrafficRealistic(v, dt, ctx) {
    if (!v || !v.ai || !v.ai.w) return;
    if (_trafficFrameSet.size === 0 || _trafficFrameSet.has(v)) {
      _trafficFrameSet.clear();
      _trafficHornCd = Math.max(0, _trafficHornCd - dt);
      _whooshCd = Math.max(0, _whooshCd - dt);
    }
    _trafficFrameSet.add(v);

    const a = v.ai;
    const vehicles = (ctx && ctx.vehicles) || [];
    const player = ctx && ctx.player;
    const ATM = (ctx && ctx.ATM) || window.ATM;
    const wet = ATM ? (ATM.wet || 0) : 0;
    const city = (ctx && ctx.city) || getCity();
    const audioSys = getAudioSys(ctx);
    const Radio = ctx && ctx.Radio;
    const redLightOwner = (city && typeof city.isRedLightAt === 'function') ? city : null;
    const redLightFn = redLightOwner ? city.isRedLightAt : (ctx && ctx.isRedLightAt);

    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const halfLen = (v.d && v.d.len ? v.d.len * 0.5 : 2.2);
    let targetRatio = 1.0;
    let mustStop = false;

    if (redLightFn) {
      try {
        const probeD = halfLen + Math.min(7.5, Math.max(2.5, v.speed * 0.45));
        if (redLightFn.call(redLightOwner || ctx, v.x + fx * probeD, v.z + fz * probeD, v.h)) {
          mustStop = true;
          targetRatio = 0;
        }
      } catch (e) { /* defensive */ }
    }

    for (let i = 0; i < vehicles.length; i++) {
      const o = vehicles[i];
      if (o === v) continue;
      const dx = o.x - v.x, dz = o.z - v.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 1296) continue;
      const fwdDist = dx * fx + dz * fz;
      const latDist = Math.abs(dx * fz - dz * fx);
      const minLat = Math.max(2.3, ((v.d.wid || 1.9) + (o.d.wid || 1.9)) * 0.56);

      if (fwdDist > 0 && latDist < minLat) {
        const gap = fwdDist - halfLen - ((o.d && o.d.len ? o.d.len * 0.5 : 2.2));
        const safeDist = 4.2 + v.speed * 0.95;
        if (gap < safeDist) {
          if (gap < 2.4) {
            mustStop = true;
            targetRatio = 0;
          } else {
            const slow = clamp((gap - 2.4) / Math.max(1, safeDist - 2.4), 0, 1);
            if (slow < targetRatio) targetRatio = slow;
          }
        }
      }
      if (d2 < 25 && d2 > 1e-4) {
        const minR = ((v.d.cr || 1.1) + (o.d.cr || 1.1)) * 0.92;
        const d = Math.sqrt(d2);
        if (d < minR) {
          const push = (minR - d) * 0.35;
          v.x -= (dx / d) * push;
          v.z -= (dz / d) * push;
        }
      }
    }

    if (!mustStop && player && player.onFoot) {
      const dx = player.x - v.x, dz = player.z - v.z;
      const fwdDist = dx * fx + dz * fz;
      if (fwdDist > 0 && fwdDist < halfLen + 6.5 && Math.abs(dx * fz - dz * fx) < 2.35) {
        mustStop = true;
        targetRatio = 0;
      }
    }
    if (!mustStop && player && player.veh && player.veh !== v) {
      const pvObj = player.veh;
      const dx = pvObj.x - v.x, dz = pvObj.z - v.z;
      const fwdDist = dx * fx + dz * fz;
      const latDist = Math.abs(dx * fz - dz * fx);
      const minLat = Math.max(2.3, (((v.d && v.d.wid) || 1.9) + ((pvObj.d && pvObj.d.wid) || 1.9)) * 0.56);
      if (fwdDist > 0 && latDist < minLat) {
        const gap = fwdDist - halfLen - ((pvObj.d && pvObj.d.len) ? pvObj.d.len * 0.5 : 2.2);
        const safeDist = 4.2 + (v.speed || 0) * 0.95;
        if (gap < safeDist) {
          if (gap < 2.4) {
            mustStop = true;
            targetRatio = 0;
          } else {
            const slow = clamp((gap - 2.4) / Math.max(1, safeDist - 2.4), 0, 1);
            if (slow < targetRatio) targetRatio = slow;
          }
        }
      }
    }

    const w = a.w;
    const baseSpd = w.kind === 'ring' ? 24 : w.kind === 'arterial' ? 15 : 9;
    const typeMult = v.type === 'bus' ? 0.80 : v.type === 'dolmus' ? 0.90 : v.type === 'sport' ? 1.18 : v.type === 'van' ? 0.88 : 1.0;
    const rainMult = 1 - wet * 0.16;
    const tgt = mustStop ? 0 : baseSpd * a.k * typeMult * rainMult * targetRatio;

    const prevSpd = v.speed || 0;
    const delta = clamp(tgt - prevSpd, -22 * dt, 6.2 * dt);
    v.speed = Math.max(0, prevSpd + delta);
    const accel = delta / Math.max(dt, 0.001);

    setBrakeLights(v.model, accel < -1.1 || (v.speed < 0.8 && tgt < 1.2));

    const bg = v.model && v.model.userData && v.model.userData.bodyGroup;
    if (bg) {
      const tp = clamp(-accel * 0.0022, -0.045, 0.045);
      bg.rotation.x += (tp - bg.rotation.x) * Math.min(1, 6 * dt);
    }

    a.prev = a.s;
    a.s += a.dir * v.speed * dt;
    const P = w.cum;
    for (let k = 1; k < P.length - 1; k++) {
      const c = P[k];
      if (a.dir > 0 ? (a.prev < c && a.s >= c) : (a.prev > c && a.s <= c)) {
        if (rand() < 0.30 && aiTurnLocal(a, k, ctx)) break;
      }
    }
    const W = a.w;
    if (a.s > W.len || a.s < 0) {
      const endK = a.s > W.len ? W.cum.length - 1 : 0;
      if (!aiTurnLocal(a, endK, ctx)) {
        if (W.oneway) { v.ai.w = null; v.x = 1e7; return; }
        a.s = clamp(a.s, 0, W.len);
        a.dir *= -1;
      }
    }

    const p = aiPlaceLocal(v, ctx);
    // Integrate external knockback (pushVx, pushVz) & PIT spin (angVel) smoothly when rammed
    const pushMag = Math.hypot(v.pushVx || 0, v.pushVz || 0);
    const spinMag = Math.abs(v.angVel || 0);
    const knocked = pushMag > 0.05 || spinMag > 0.02;
    if (knocked) {
      v.x += (v.pushVx || 0) * dt;
      v.z += (v.pushVz || 0) * dt;
      v.h += (v.angVel || 0) * dt;
      const kDamp = Math.exp(-4.2 * dt);
      v.pushVx = (v.pushVx || 0) * kDamp;
      v.pushVz = (v.pushVz || 0) * kDamp;
      v.angVel = (v.angVel || 0) * Math.exp(-4.6 * dt);
      if (Math.hypot(v.pushVx, v.pushVz) < 0.05) { v.pushVx = 0; v.pushVz = 0; }
      if (Math.abs(v.angVel) < 0.01) v.angVel = 0;
    }

    const strongKnock = pushMag > 1.5 || spinMag > 0.4;
    const follow = Math.min(1, (strongKnock ? 1.2 : 6.0) * dt);
    if (Math.hypot(p.x - v.x, p.z - v.z) > 30) {
      v.x = p.x; v.z = p.z; v.h = p.h;
      v.pushVx = 0; v.pushVz = 0; v.angVel = 0;
    } else {
      v.x += (p.x - v.x) * follow;
      v.z += (p.z - v.z) * follow;
      const hd = angDiff(v.h, p.h);
      v.h += hd * Math.min(1, (strongKnock ? 1.5 : 5.2) * dt);
      v.steer = clamp(hd * 1.4, -0.45, 0.45);
    }

    v.vx = Math.sin(v.h) * v.speed + (v.pushVx || 0);
    v.vz = Math.cos(v.h) * v.speed + (v.pushVz || 0);

    // Exact road/bridge surface elevation & smooth 4-point terrain slope pitch/roll
    const ws = sampleVehicleWheels(v.x, v.z, v.h, (v.d && v.d.wb) || 2.7, (v.d && v.d.wid) || 1.9, _wheelSample);
    v.y = ws.groundY;
    const slopeRate = Math.min(1, 10.0 * dt);
    v.terrainPitch = (v.terrainPitch || 0) + (clamp(ws.slopePitch, -0.45, 0.45) - (v.terrainPitch || 0)) * slopeRate;
    v.terrainRoll = (v.terrainRoll || 0) + (clamp(ws.slopeRoll, -0.35, 0.35) - (v.terrainRoll || 0)) * slopeRate;
    if (v.model) {
      v.model.position.set(v.x, v.y, v.z);
      if (v.model.rotation) {
        if (v.model.rotation.order !== 'YXZ') v.model.rotation.order = 'YXZ';
        v.model.rotation.y = v.h;
        v.model.rotation.x = -v.terrainPitch;
        v.model.rotation.z = v.terrainRoll;
      }
    }

    updateVehicleWheels(v, dt);
    const tSig = (typeof performance !== 'undefined' && performance.now) ? performance.now() * 0.001 : _timeSec;
    updateTurnSignals(v, tSig);

    // Living Street Reactions: Angry Traffic Horns & On-Foot Pass-By Whoosh
    if (player) {
      const px = player.veh ? player.veh.x : player.x;
      const pz = player.veh ? player.veh.z : player.z;
      const pdx = px - v.x, pdz = pz - v.z;
      const pDist = Math.hypot(pdx, pdz);
      const pFwd = pdx * fx + pdz * fz;
      const pLat = Math.abs(pdx * fz - pdz * fx);
      const blockLat = player.veh
        ? Math.max(2.6, (((v.d && v.d.wid) || 1.9) + ((player.veh.d && player.veh.d.wid) || 1.9)) * 0.65)
        : 2.6;
      const blockedByPlayer = (pFwd > 0 && pDist < 12.0 && pLat < blockLat && v.speed < 1.5);
      if (blockedByPlayer) {
        v._blockT = (v._blockT || 0) + dt;
        if (v._blockT > 1.4 && _trafficHornCd <= 0) {
          v._blockT = -2.8;
          _trafficHornCd = 2.6;
          v._flashT = 0.45;
          if (audioSys && typeof audioSys.playTrafficHorn === 'function') {
            audioSys.playTrafficHorn(pDist);
          } else if (Radio && Radio.sfx) {
            Radio.sfx('traffic_horn', pDist);
          }
        }
      } else if ((v._blockT || 0) > 0) {
        v._blockT = Math.max(0, v._blockT - dt * 1.5);
      } else if ((v._blockT || 0) < 0) {
        v._blockT = Math.min(0, v._blockT + dt);
      }

      // Pass-by traffic whoosh when player is on foot and a fast car zooms past
      if (!player.veh) {
        if (pDist > 20.0) {
          v._whooshed = false;
        } else if (pDist < 11.0 && v.speed > 9.5 && _whooshCd <= 0 && !v._whooshed) {
          v._whooshed = true;
          _whooshCd = 1.1;
          if (audioSys && typeof audioSys.playTrafficWhoosh === 'function') {
            audioSys.playTrafficWhoosh(v.speed, pDist);
          }
        }
      }
    }

    // Brief headlight "selektör" double-flash when honking
    if (v._flashT > 0) {
      v._flashT = Math.max(0, v._flashT - dt);
      const ud = v.model && v.model.userData;
      const hls = ud && ud.headlightMeshes;
      if (hls && hls.length && cache.mats && cache.mats.headlightFlash) {
        const flashOn = v._flashT > 0 && (Math.sin(v._flashT * Math.PI * 10) > -0.15);
        const ds = v.dmgState;
        for (let hi = 0; hi < hls.length; hi++) {
          const hl = hls[hi];
          if (ds && ((hl.side < 0 && ds.leftBroken) || (hl.side > 0 && ds.rightBroken))) continue;
          hl.mesh.material = flashOn ? cache.mats.headlightFlash : hl.origMat;
        }
      }
    }
    // Flat tire wobble + camber tilt animation
    if (v.dmgState && v.dmgState.flatTire >= 0 && v.model && v.model.userData && v.model.userData.wheels) {
      const fw = v.model.userData.wheels[v.dmgState.flatTire];
      const pv = fw && (fw.steerPivot || fw.pivot);
      if (pv) {
        pv.rotation.z = 0.22 + Math.sin(_timeSec * (10 + Math.abs(v.speed) * 1.4)) * 0.14;
        if (fw.baseY !== undefined) pv.position.y = fw.baseY - 0.055;
      }
    }
  }

  /* --------------------------------------------------------------------------
     13. POLICE PURSUIT SYSTEM (Up to 4 Flashing Cruisers at 2–5★)
     -------------------------------------------------------------------------- */
  const PolicePursuitSystem = {
    policeCars: [],
    spawnCd: 0,
    sirenTime: 0,

    desiredCount(stars) {
      if (stars < 2) return 0;
      return Math.min(4, stars - 1);
    },

    findSpawnPoint(px, pz, ctx) {
      const DRIVE = ctx && ctx.DRIVE;
      const wayPoint = ctx && ctx.wayPoint;
      const pushOut = ctx && ctx.pushOut;
      const o = { x: 0, z: 0, h: 0 };
      if (DRIVE && DRIVE.length && wayPoint) {
        for (let k = 0; k < 28; k++) {
          const w = pick(DRIVE);
          const s = rr(0, w.len);
          wayPoint(w, s, rand() < 0.5 ? 1 : -1, 0, o);
          const d = Math.hypot(o.x - px, o.z - pz);
          if (d >= 60 && d <= 160) {
            o.h = Math.atan2(px - o.x, pz - o.z);
            return o;
          }
        }
      }
      for (let k = 0; k < 12; k++) {
        const ang = rand() * TAU;
        const dist = rr(75, 145);
        const q = { x: px + Math.sin(ang) * dist, z: pz + Math.cos(ang) * dist };
        if (!pushOut || !pushOut(q, 2.2)) {
          return { x: q.x, z: q.z, h: Math.atan2(px - q.x, pz - q.z) };
        }
      }
      return null;
    },

    spawnCruiser(px, pz, ctx) {
      const sp = this.findSpawnPoint(px, pz, ctx);
      if (!sp) return null;
      const VT = ctx && ctx.VT;
      const scene = ctx && ctx.scene;
      let v = null;
      if (ctx && ctx.spawnVehicle) {
        v = ctx.spawnVehicle('police', sp.x, sp.z, sp.h, { isPursuitPolice: true });
      } else if (VT && VT.police && scene) {
        const model = makeRealisticVehicle('police', 0xf5f7fa, ctx);
        const spawnY = surfH(sp.x, sp.z, false);
        model.position.set(sp.x, spawnY, sp.z);
        model.rotation.y = sp.h;
        scene.add(model);
        v = { type: 'police', d: VT.police, x: sp.x, y: spawnY, z: sp.z, h: sp.h, speed: 12, steer: 0, ai: null, owner: null, model };
        if (ctx.vehicles) ctx.vehicles.push(v);
      }
      if (!v) return null;
      v.isPoliceCruiser = true;
      v.sirenActive = true;
      v.speed = 10;
      v.stuckT = 0;
      v.revT = 0;
      v.deployCd = rr(4.0, 9.0);
      v.ramCd = 0;
      v.flashPhase = rand();
      initVehicleState(v);
      this.policeCars.push(v);
      return v;
    },

    removeCruiser(idx, ctx) {
      const v = this.policeCars[idx];
      if (!v) return;
      this.policeCars.splice(idx, 1);
      if (ctx && ctx.player && ctx.player.veh === v) {
        v.isPoliceCruiser = false;
        return;
      }
      if (ctx && ctx.scene && v.model) ctx.scene.remove(v.model);
      if (ctx && ctx.vehicles) {
        const vi = ctx.vehicles.indexOf(v);
        if (vi >= 0) ctx.vehicles.splice(vi, 1);
      }
    },

    clear(ctx) {
      for (let i = this.policeCars.length - 1; i >= 0; i--) {
        this.removeCruiser(i, ctx);
      }
      this.spawnCd = 0;
    },

    update(dt, ctx) {
      this.sirenTime += dt;
      const st = ctx && ctx.stars ? ctx.stars() : 0;
      const G = ctx && ctx.G;
      const player = ctx && ctx.player;
      if (!player) return;
      const px = player.veh ? player.veh.x : player.x;
      const pz = player.veh ? player.veh.z : player.z;
      const pvx = player.veh ? Math.sin(player.veh.h) * (player.veh.speed || 0) : 0;
      const pvz = player.veh ? Math.cos(player.veh.h) * (player.veh.speed || 0) : 0;

      if (st === 0 && (!G || G.heatIdle > 6)) {
        if (this.policeCars.length) this.clear(ctx);
        if (!player.veh) updateDynamicVehicleLights(dt, ctx);
        return;
      }

      const want = this.desiredCount(st);
      this.spawnCd = Math.max(0, this.spawnCd - dt);
      if (this.policeCars.length < want && this.spawnCd <= 0) {
        if (this.spawnCruiser(px, pz, ctx)) this.spawnCd = 3.2;
        else this.spawnCd = 1.0;
      }

      const queryColl = ctx && ctx.queryColl;
      const vehPush = ctx && ctx.vehPush;
      const vehVsVeh = ctx && ctx.vehVsVeh;
      const spawnCop = ctx && ctx.spawnCop;
      const cops = ctx && ctx.cops;
      const Radio = ctx && ctx.Radio;
      const hurtPlayer = ctx && ctx.hurtPlayer;
      const T = getT(ctx);
      const scene = ctx && ctx.scene;

      for (let i = this.policeCars.length - 1; i >= 0; i--) {
        const v = this.policeCars[i];
        if (player.veh === v) {
          v.isPoliceCruiser = false;
          this.policeCars.splice(i, 1);
          continue;
        }
        const dx = px - v.x, dz = pz - v.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 420 || (this.policeCars.length > want && dist > 180)) {
          this.removeCruiser(i, ctx);
          continue;
        }

        const lead = clamp(dist / 36, 0, 1.4);
        const tx = px + pvx * lead * 0.45;
        const tz = pz + pvz * lead * 0.45;
        let desiredH = Math.atan2(tx - v.x, tz - v.z);

        if (queryColl) {
          const probeDist = 11 + v.speed * 0.3;
          const lh = desiredH + 0.52, rh = desiredH - 0.52;
          const lx = v.x + Math.sin(lh) * probeDist, lz = v.z + Math.cos(lh) * probeDist;
          const rx = v.x + Math.sin(rh) * probeDist, rz = v.z + Math.cos(rh) * probeDist;
          const fx = v.x + Math.sin(desiredH) * probeDist, fz = v.z + Math.cos(desiredH) * probeDist;
          if (queryColl(fx, fz, 2.2).length > 0) {
            const blL = queryColl(lx, lz, 2.0).length;
            const blR = queryColl(rx, rz, 2.0).length;
            desiredH += blL <= blR ? 0.72 : -0.72;
          }
        }

        const hd = angDiff(v.h, desiredH);
        let braking = false;

        if (v.revT > 0) {
          v.revT -= dt;
          v.speed += clamp(-9 - v.speed, -22 * dt, 10 * dt);
          v.steer = clamp(-Math.sign(hd || 1) * 0.5, -0.5, 0.5);
          braking = true;
        } else {
          const pursuitMax = Math.min(v.d.max * 0.88, 22 + st * 5.2);
          const tgtSpd = dist < 8 ? 5 : dist < 16 ? Math.min(pursuitMax, 18) : pursuitMax;
          const prevSpd = v.speed;
          const delta = clamp(tgtSpd - v.speed, -26 * dt, (v.d.acc * 0.82) * dt);
          v.speed += delta;
          if (delta / Math.max(dt, 0.001) < -2) braking = true;
          v.steer = clamp(hd * 1.15, -0.56, 0.56);
          if (Math.abs(hd) > 0.9 && v.speed > 14) {
            v.speed = Math.max(14, v.speed - 14 * dt);
            braking = true;
          }
          if (prevSpd < 1.5 && dist > 14) {
            v.stuckT += dt;
            if (v.stuckT > 1.3) { v.revT = 0.85; v.stuckT = 0; }
          } else {
            v.stuckT = Math.max(0, v.stuckT - dt);
          }
        }

        v.h += (v.speed / (v.d.wb || 2.8)) * Math.tan(v.steer * 0.78) * dt;
        v.x += Math.sin(v.h) * v.speed * dt;
        v.z += Math.cos(v.h) * v.speed * dt;

        // Integrate external ram/PIT knockback (pushVx, pushVz) & spin (angVel)
        if (v.pushVx || v.pushVz || v.angVel) {
          v.x += (v.pushVx || 0) * dt;
          v.z += (v.pushVz || 0) * dt;
          v.h += (v.angVel || 0) * dt;
          const pDamp = Math.exp(-4.5 * dt);
          v.pushVx = (v.pushVx || 0) * pDamp;
          v.pushVz = (v.pushVz || 0) * pDamp;
          v.angVel = (v.angVel || 0) * Math.exp(-5.0 * dt);
          if (Math.hypot(v.pushVx, v.pushVz) < 0.05) { v.pushVx = 0; v.pushVz = 0; }
          if (Math.abs(v.angVel) < 0.01) v.angVel = 0;
        }
        v.vx = Math.sin(v.h) * v.speed + (v.pushVx || 0);
        v.vz = Math.cos(v.h) * v.speed + (v.pushVz || 0);

        const wallRes = vehPush ? vehPush(v) : false;
        const hitWall = !!(wallRes && (wallRes === true || wallRes.hit));
        const hitCar = vehVsVeh ? vehVsVeh(v) : false;
        if (hitWall) {
          v.speed *= 0.45;
          v.stuckT += dt * 4;
        } else if (hitCar) {
          v.speed *= 0.75;
        }

        v.ramCd = Math.max(0, v.ramCd - dt);
        if (dist < 4.4 && v.ramCd <= 0 && (!G || !G.dead)) {
          v.ramCd = 1.6;
          if (Radio && Radio.sfx) Radio.sfx('thud');
          if (ctx && ctx.audioSys && typeof ctx.audioSys.playMetalCrunch === 'function') {
            ctx.audioSys.playMetalCrunch(0.72);
          }
          if (T && scene) {
            const mx = (v.x + px) * 0.5;
            const mz = (v.z + pz) * 0.5;
            const my = surfH(mx, mz, false) + 0.55;
            emitSparks(T, scene, mx, my, mz, 18, 0, 0.55, 0, 9.5, 0.95);
          }
          if (player.veh) {
            const pHp = player.veh.hp !== undefined ? player.veh.hp : 100;
            player.veh.hp = Math.max(5, pHp - 5);
            _camShake = Math.max(_camShake, 0.42);
            const ndx = dx / (dist || 1), ndz = dz / (dist || 1);
            player.veh.x += ndx * 0.65;
            player.veh.z += ndz * 0.65;
            player.veh.pushVx = (player.veh.pushVx || 0) + ndx * 4.5;
            player.veh.pushVz = (player.veh.pushVz || 0) + ndz * 4.5;
          } else if (hurtPlayer && v.speed > 5) {
            hurtPlayer(5 + st * 1.2);
          }
        }

        v.deployCd = Math.max(0, v.deployCd - dt);
        const copCount = cops ? cops.reduce((acc, c) => acc + (c.state !== 'dead' ? 1 : 0), 0) : 0;
        if (spawnCop && v.deployCd <= 0 && dist < 30 && Math.abs(v.speed) < 15 && copCount < st * 2) {
          v.deployCd = rr(8.5, 13.0);
          spawnCop();
        }

        updatePoliceLightbar(v.model, st > 0, this.sirenTime + v.flashPhase);
        v.sirenAlt = ((this.sirenTime + v.flashPhase) * 2.4) % 1 < 0.5;
        updateVehicleWheels(v, dt);
        // Flat tire wobble + camber tilt animation
        if (v.dmgState && v.dmgState.flatTire >= 0 && v.model && v.model.userData && v.model.userData.wheels) {
          const fw = v.model.userData.wheels[v.dmgState.flatTire];
          const pv = fw && (fw.steerPivot || fw.pivot);
          if (pv) {
            pv.rotation.z = 0.22 + Math.sin(_timeSec * (10 + Math.abs(v.speed) * 1.4)) * 0.14;
            if (fw.baseY !== undefined) pv.position.y = fw.baseY - 0.055;
          }
        }
        setBrakeLights(v.model, braking);

        // Exact road/bridge surface elevation & smooth 4-point terrain slope pitch/roll
        const ws = sampleVehicleWheels(v.x, v.z, v.h, (v.d && v.d.wb) || 2.8, (v.d && v.d.wid) || 1.96, _wheelSample);
        v.y = ws.groundY;
        const sr = Math.min(1, 10.0 * dt);
        v.terrainPitch = (v.terrainPitch || 0) + (clamp(ws.slopePitch, -0.45, 0.45) - (v.terrainPitch || 0)) * sr;
        v.terrainRoll = (v.terrainRoll || 0) + (clamp(ws.slopeRoll, -0.35, 0.35) - (v.terrainRoll || 0)) * sr;

        if (v.model) {
          v.model.visible = dist < 650;
          v.model.position.set(v.x, v.y, v.z);
          if (v.model.rotation) {
            if (v.model.rotation.order !== 'YXZ') v.model.rotation.order = 'YXZ';
            v.model.rotation.y = v.h;
            v.model.rotation.x = -v.terrainPitch;
            v.model.rotation.z = v.terrainRoll;
          }
          const bg = v.model.userData && v.model.userData.bodyGroup;
          if (bg) {
            const targetRoll = clamp(v.steer * v.speed * 0.0028, -0.09, 0.09);
            bg.rotation.z += (targetRoll - bg.rotation.z) * Math.min(1, 7 * dt);
          }
        }

        if (T && scene && Math.abs(v.steer) > 0.35 && v.speed > 13 && rand() < 0.35) {
          const rx = -Math.sin(v.h) * (v.d.len * 0.32), rz = -Math.cos(v.h) * (v.d.len * 0.32);
          emitSmoke(T, scene, v.x + rx, v.y + 0.18, v.z + rz, rr(-0.6, 0.6), 0.9, rr(-0.6, 0.6), 0.9, 0.9, 0.9, 0.6, 0.55, 1.4);
        }
      }
      if (!player.veh) updateDynamicVehicleLights(dt, ctx);
    },

    drawMapIcons(ctx2d, toX, toY, size, tSec) {
      if (!this.policeCars.length) return;
      const alt = ((tSec || this.sirenTime) * 4) % 2 < 1;
      for (let i = 0; i < this.policeCars.length; i++) {
        const c = this.policeCars[i];
        const x = toX(c.x), y = toY(c.z);
        const flash = (alt ? (i % 2 === 0) : (i % 2 === 1));
        ctx2d.fillStyle = flash ? '#ff2a38' : '#1a7fff';
        ctx2d.strokeStyle = '#ffffff';
        ctx2d.lineWidth = Math.max(1.2, size * 0.22);
        ctx2d.beginPath();
        ctx2d.arc(x, y, size, 0, TAU);
        ctx2d.fill();
        ctx2d.stroke();
      }
    },
  };

  /* --------------------------------------------------------------------------
     14. REALISTIC PEDESTRIANS (Umbrellas in rain, CharCam gait, traffic pause)
     -------------------------------------------------------------------------- */
  const _pedAnimState = {
    speed: 0,
    maxSpeed: 3.5,
    stride: 0,
    time: 0,
    onGround: true,
    jv: 0,
    atk: 0,
    dead: false,
    holdingUmbrella: false,
    phone: false,
    lookAround: false,
    fleeing: false,
  };
  const _pedMoveQ = { x: 0, z: 0 };

  function initPedPersona(p, idx) {
    if (p._personaInit) return;
    p._personaInit = true;
    const m = idx % 20;
    if (p.baseSpd === undefined) {
      if (p.isJogger || (p.isJogger === undefined && m < 2)) {
        p.isJogger = true;
        p.persona = 'jogger';
        p.baseSpd = 2.6 + ((idx * 17) % 7) * 0.1;
        if (p.hasPhone === undefined) p.hasPhone = false;
      } else if (m < 7) {
        p.isJogger = false;
        p.persona = 'phone';
        p.baseSpd = 1.15 + ((idx * 13) % 7) * 0.05;
        if (p.hasPhone === undefined) p.hasPhone = true;
      } else if (m < 14) {
        p.isJogger = false;
        p.persona = 'commuter';
        p.baseSpd = 1.55 + ((idx * 11) % 8) * 0.05;
        if (p.hasPhone === undefined) p.hasPhone = (idx % 4 === 0);
      } else {
        p.isJogger = false;
        p.persona = 'stroller';
        p.baseSpd = 1.15 + ((idx * 19) % 7) * 0.05;
        if (p.hasPhone === undefined) p.hasPhone = (idx % 4 === 0);
      }
      p.sp = p.baseSpd;
    } else {
      if (p.isJogger === undefined) p.isJogger = p.baseSpd >= 2.4;
      if (p.hasPhone === undefined) p.hasPhone = !p.isJogger && (idx % 3 === 0);
      if (p.persona === undefined) p.persona = p.isJogger ? 'jogger' : (p.baseSpd >= 1.55 ? 'commuter' : 'stroller');
    }
    if (p.visH === undefined) p.visH = p.h || 0;
    if (p.stride === undefined) p.stride = 0;
    if (p.pauseT === undefined) p.pauseT = 0;
    if (p.waitingTraffic === undefined) p.waitingTraffic = false;
    if (p.nextPauseT === undefined) p.nextPauseT = 10 + ((idx * 23) % 35);
    if (p.phoneT === undefined) p.phoneT = 5 + ((idx * 13) % 16);
    if (p.onPhone === undefined) p.onPhone = p.persona === 'phone';
  }

  function updatePedsRealistic(peds, dt, ctx) {
    if (!peds || !peds.length) return;
    const player = ctx && ctx.player;
    if (!player) return;
    const pv = player.veh;
    if (!pv) _timeSec += Math.min(Math.max(dt || 0.016, 0.0001), 0.05);
    const crashAge = _timeSec - _lastCrashEvent.t;
    const hasRecentCrash = (crashAge >= 0 && crashAge < 1.2);
    const vehicles = (ctx && ctx.vehicles) || [];
    const pushOut = ctx && ctx.pushOut;
    const relocatePed = ctx && ctx.relocatePed;
    const ATM = (ctx && ctx.ATM) || window.ATM;
    const raining = ATM ? (ATM.rain || 0) > 0.25 : !!(ctx && ctx.rain > 0.25);
    const bounds = ctx || {};
    const RX0 = bounds.RX0 !== undefined ? bounds.RX0 : -20000;
    const RX1 = bounds.RX1 !== undefined ? bounds.RX1 : 17000;
    const RZ0 = bounds.RZ0 !== undefined ? bounds.RZ0 : -7000;
    const RZ1 = bounds.RZ1 !== undefined ? bounds.RZ1 : 6000;
    const maxActive = (ctx && typeof ctx.maxActive === 'number')
      ? Math.min(peds.length, Math.max(0, ctx.maxActive | 0))
      : peds.length;

    const charCam = getCharCam();
    const realAnim = charCam && typeof charCam.animateRealisticPerson === 'function'
      ? charCam.animateRealisticPerson : null;

    for (let i = maxActive; i < peds.length; i++) {
      const hiddenModel = peds[i] && (peds[i].g || peds[i].model);
      if (hiddenModel && hiddenModel.visible) hiddenModel.visible = false;
    }

    for (let i = 0; i < maxActive; i++) {
      const p = peds[i];
      const model = p.g || p.model;
      if (!model) continue;

      initPedPersona(p, i);

      const dx = p.x - player.x, dz = p.z - player.z;
      const d2p = dx * dx + dz * dz;
      if (d2p > 450 * 450) {
        if (relocatePed) relocatePed(p);
        continue;
      }
      if (p.state === 'dead' || p.ragdoll) {
        if (p.state === 'dead' && typeof p.downT === 'number') p.downT -= dt;
        const visDead = d2p < 300 * 300;
        model.visible = visDead;

        const baseFloorY = surfH(p.x, p.z, true, true) + 0.16;
        if (p.y === undefined) p.y = Math.max(baseFloorY, (model.position && model.position.y) || baseFloorY);
        const hasBallistic = !!(p.ragdoll || Math.abs(p.vx || 0) > 0.02 || Math.abs(p.vz || 0) > 0.02 || Math.abs(p.vy || 0) > 0.02 || p.y > baseFloorY + 0.02);

        if (hasBallistic) {
          const pDt = Math.min(Math.max(dt || 0.016, 0.0001), 0.05);
          p.vx = p.vx || 0;
          p.vy = (p.vy || 0) - 21.0 * pDt;
          p.vz = p.vz || 0;

          _pedMoveQ.x = p.x + p.vx * pDt;
          _pedMoveQ.z = p.z + p.vz * pDt;
          if (pushOut && pushOut(_pedMoveQ, 0.45)) {
            p.vx *= -0.35;
            p.vz *= -0.35;
            if (p.rxVel) p.rxVel *= 0.5;
            if (p.ryVel) p.ryVel *= 0.5;
          }
          p.x = _pedMoveQ.x;
          p.z = _pedMoveQ.z;
          p.y += p.vy * pDt;

          if (p.rxVel) model.rotation.x += p.rxVel * pDt;
          if (p.ryVel) model.rotation.y += p.ryVel * pDt;

          const floorY = surfH(p.x, p.z, true, true) + 0.16;
          if (p.y <= floorY) {
            p.y = floorY;
            if (p.vy < -2.2) {
              p.vy = -p.vy * 0.28;
            } else {
              p.vy = 0;
            }
            const gFric = Math.max(0, 1 - 6.5 * pDt);
            p.vx *= gFric;
            p.vz *= gFric;
            if (p.rxVel) p.rxVel *= Math.max(0, 1 - 8.0 * pDt);
            if (p.ryVel) p.ryVel *= Math.max(0, 1 - 8.0 * pDt);
            model.rotation.x += (-Math.PI / 2 - model.rotation.x) * Math.min(1, 8.5 * pDt);
            if (Math.abs(p.vy) < 0.05 && Math.hypot(p.vx, p.vz) < 0.08) {
              p.vx = 0; p.vy = 0; p.vz = 0;
              p.rxVel = 0; p.ryVel = 0;
              if (Math.abs(model.rotation.x - (-Math.PI / 2)) < 0.02) {
                model.rotation.x = -Math.PI / 2;
                p.ragdoll = false;
              }
            }
          }
          if (p.y < floorY) p.y = floorY;
          if (visDead) model.position.set(p.x, p.y, p.z);
        } else if (visDead) {
          p.y = baseFloorY;
          model.position.set(p.x, baseFloorY, p.z);
          model.rotation.x += (-Math.PI / 2 - model.rotation.x) * Math.min(1, 10 * dt);
        }

        if (p.state === 'dead' && p.downT < 0 && relocatePed) {
          p.vx = 0; p.vy = 0; p.vz = 0;
          p.rxVel = 0; p.ryVel = 0;
          p.ragdoll = false;
          p.y = undefined;
          relocatePed(p);
        }
        continue;
      }
      const near = d2p < 300 * 300;
      model.visible = near;
      if (!near) continue;

      p.t += dt;

      const ud = model.userData;
      if (ud && ud.umbrella) {
        if (p._hasUmbrella === undefined) p._hasUmbrella = ((i * 37) % 10) < 8;
        ud.umbrella.visible = raining && p._hasUmbrella;
      }
      const holdingUmb = !!(ud && ud.umbrella && ud.umbrella.visible);

      // Flee from fast-approaching player vehicle
      if (pv && Math.abs(pv.speed) > 4) {
        const vx = p.x - pv.x, vz = p.z - pv.z;
        const d2 = vx * vx + vz * vz;
        if (d2 < 100) {
          p.flee = 1.5;
          p.pauseT = 0;
          p.waitingTraffic = false;
          p.onPhone = false;
          p.h = Math.atan2(vx, vz) + Math.PI / 2 * (vx * Math.cos(pv.h) - vz * Math.sin(pv.h) > 0 ? 1 : -1) * 0.5;
        }
      }

      // Startle & panic-flee from nearby loud crash, tree/pole hit, or horn honk
      if (hasRecentCrash && p._lastStartleSeq !== _crashEventSeq) {
        const cx = p.x - _lastCrashEvent.x;
        const cz = p.z - _lastCrashEvent.z;
        const cd2 = cx * cx + cz * cz;
        if (cd2 < 18 * 18) {
          p._lastStartleSeq = _crashEventSeq;
          p.flee = Math.max(p.flee || 0, 3.2);
          p.pauseT = 0;
          p.waitingTraffic = false;
          p.onPhone = false;
          if (cd2 > 1e-4) {
            p.h = Math.atan2(cx, cz);
          }
        }
      }

      // Phone-checking toggle for everyday Ankara walkers (only when dry and not fleeing)
      if (raining || p.flee > 0 || !p.hasPhone) {
        p.onPhone = false;
      } else {
        p.phoneT -= dt;
        if (p.phoneT <= 0) {
          if (p.onPhone) {
            p.onPhone = false;
            p.phoneT = rr(14, 30);
          } else {
            p.onPhone = rand() < (p.persona === 'phone' ? 0.72 : 0.35);
            p.phoneT = p.onPhone ? rr(6, 14) : rr(14, 28);
          }
        }
      }

      // Traffic yield pause & natural occasional curb/sidewalk idle pauses
      let waitingTraffic = false;
      let isPaused = false;
      if (p.flee <= 0) {
        if (p.pauseT > 0) {
          p.pauseT -= dt;
          isPaused = true;
          waitingTraffic = !!p.waitingTraffic;
          if (p.pauseT <= 0) {
            p.pauseT = 0;
            p.waitingTraffic = false;
          }
        } else {
          if (d2p < 140 * 140 && (i & 1) === ((Math.floor(p.t * 4)) & 1)) {
            const stepX = p.x + Math.sin(p.h) * 2.2;
            const stepZ = p.z + Math.cos(p.h) * 2.2;
            for (let vi = 0; vi < vehicles.length; vi++) {
              const v = vehicles[vi];
              if (Math.abs(v.speed) < 6) continue;
              const cdx = stepX - v.x, cdz = stepZ - v.z;
              if (cdx * cdx + cdz * cdz > 225) continue;
              const fx = Math.sin(v.h), fz = Math.cos(v.h);
              const ahead = cdx * fx + cdz * fz;
              const lat = Math.abs(cdx * fz - cdz * fx);
              if (ahead > 0 && ahead < 13 && lat < 2.8) {
                p.pauseT = rr(0.7, 1.4);
                p.waitingTraffic = true;
                waitingTraffic = true;
                isPaused = true;
                break;
              }
            }
          }
          if (!isPaused && !p.isJogger) {
            p.nextPauseT -= dt;
            if (p.nextPauseT <= 0) {
              p.pauseT = rr(2.0, 4.0);
              p.waitingTraffic = false;
              p.nextPauseT = rr(25, 45);
              if (p.hasPhone && !raining && rand() < 0.55) {
                p.onPhone = true;
                p.phoneT = Math.max(p.phoneT, p.pauseT + 2);
              }
              isPaused = true;
            }
          }
        }
      }

      const fleeing = p.flee > 0;
      let sp = isPaused ? 0 : (p.baseSpd || p.sp || 1.35);
      if (fleeing) {
        p.flee -= dt;
        sp = 6.2;
      } else if (!isPaused) {
        if (p.onPhone && !raining) {
          sp = Math.min(sp, 1.05);
        }
        if (rand() < dt * 0.05) {
          p.h += pick([Math.PI, Math.PI / 2, -Math.PI / 2]);
        }
      }

      if (sp > 0) {
        _pedMoveQ.x = p.x + Math.sin(p.h) * sp * dt;
        _pedMoveQ.z = p.z + Math.cos(p.h) * sp * dt;
        if (pushOut && pushOut(_pedMoveQ, 0.5)) p.h += Math.PI * 0.8;
        p.x = _pedMoveQ.x;
        p.z = _pedMoveQ.z;
      }
      if (p.x < RX0 + 60 || p.x > RX1 - 60 || p.z < RZ0 + 60 || p.z > RZ1 - 60) p.h += Math.PI;

      // Smooth heading interpolation so turns feel organic instead of snapping
      const turnRate = fleeing ? 11.0 : (isPaused ? 3.5 : 6.5);
      p.visH += angDiff(p.visH, p.h) * Math.min(1, turnRate * dt);

      // Advance stride proportional to actual movement speed
      p.stride += sp * dt * 2.35;

      // Exact sidewalk/road/bridge surface grounding (zero sinking!)
      const pedOnRoad = !!(ctx && typeof ctx.roadAt === 'function' && ctx.roadAt(p.x, p.z, 0.6));
      const pedY = surfH(p.x, p.z, true, pedOnRoad);
      p.y = pedY;
      model.position.set(p.x, pedY, p.z);
      model.rotation.y = p.visH;

      const phonePose = !fleeing && !waitingTraffic && !raining && !!p.onPhone;
      const lookAroundPose = !fleeing && (waitingTraffic || (isPaused && !phonePose));

      if (d2p < 95 * 95 && realAnim) {
        _pedAnimState.speed = sp;
        _pedAnimState.maxSpeed = fleeing ? 6.5 : 3.5;
        _pedAnimState.stride = p.stride;
        _pedAnimState.time = p.t;
        _pedAnimState.onGround = true;
        _pedAnimState.jv = 0;
        _pedAnimState.atk = 0;
        _pedAnimState.dead = false;
        _pedAnimState.holdingUmbrella = holdingUmb;
        _pedAnimState.phone = phonePose;
        _pedAnimState.lookAround = lookAroundPose;
        _pedAnimState.fleeing = fleeing;
        try {
          realAnim.call(charCam, model, _pedAnimState, dt);
          continue;
        } catch (e) { /* fall back to standard swing */ }
      }

      if (ud && ud.legs && ud.legs.length >= 2) {
        const sw = sp > 0 ? Math.sin(p.stride) * (fleeing ? 0.72 : (p.isJogger ? 0.62 : 0.46)) : 0;
        ud.legs[0].rotation.x = sw;
        ud.legs[1].rotation.x = -sw;
        if (ud.arms && ud.arms.length >= 2) {
          ud.arms[0].rotation.x = -sw * 0.8;
          ud.arms[1].rotation.x = holdingUmb ? -0.45 : sw * 0.8;
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
     PUBLIC MODULE EXPORT
     -------------------------------------------------------------------------- */
  window.AnkaraModules.VehTraffic = {
    TRAFFIC_MIX,
    EXTRA_CAR_COLORS,
    pickTrafficType,
    pickColorForType,
    extendVehicleTypes,
    makeRealisticVehicle,
    initVehicleState,
    updateDrivingRealistic,
    airHitFixed,
    updateTrafficRealistic,
    PolicePursuitSystem,
    updatePedsRealistic,
    // Visual, driving juice & gameplay systems
    extrudeProfile,
    setBrakeLights,
    updateTurnSignals,
    toggleHazards,
    updateVehicleWheels,
    updatePoliceLightbar,
    togglePoliceSiren,
    consumeCameraShake,
    updateSmokePool,
    updateSparkPool,
    emitSparks,
    updateDynamicVehicleLights,
    updateSkidmarks,
    updatePayNSpray,
    TaxiJobSystem,
    applyVehicleDamageVisuals,
    repairVehicleDamageVisuals,
    notifyLoudEvent,
  };
})();
