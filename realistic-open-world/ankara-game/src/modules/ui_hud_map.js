/* Ankara Gerçek Harita — AAA Menu, Enhanced HUD & Interactive GPS Map Module
 * Exposes: window.AnkaraModules.UI
 * Compatible with Three.js r128 (classic script, ES2020, zero external assets).
 */
(function () {
  'use strict';

  const root = (window.AnkaraModules = window.AnkaraModules || {});
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const $ = (id) => document.getElementById(id);

  /* ================= KOORDİNAT & SABİTLER ================= */
  const LAT0 = 39.9208, LON0 = 32.8541, KZ = 110574.0;
  const KX = 111320.0 * Math.cos((LAT0 * Math.PI) / 180);
  const defaultLL = (lat, lon) => ({ x: (lon - LON0) * KX, z: (LAT0 - lat) * KZ });

  const DEFAULT_BOUNDS = { RX0: -20000, RX1: 17000, RZ0: -7000, RZ1: 6000 };

  const GARAGE_VEHICLES = [
    { type: 'sedan', name: 'Otomobil', icon: '🚗', desc: 'Dengeli şehir içi sedan. Ankara bulvarları için ideal.', speed: 78, acc: 72, hand: 80, color: 0x3b82f6, customizable: true },
    { type: 'hatch', name: 'Hatchback', icon: '🚙', desc: 'Kompakt ve çevik. Dar Ulus sokaklarında kolay manevra.', speed: 72, acc: 76, hand: 90, color: 0xe11d48, customizable: true },
    { type: 'suv', name: 'SUV', icon: '🛻', desc: 'Yüksek gövde, güçlü tork ve sağlam şasi.', speed: 76, acc: 74, hand: 68, color: 0x475569, customizable: true },
    { type: 'sport', name: 'Spor', icon: '🏎', desc: 'Yüksek devirli spor otomobil. Atatürk Bulvarı için doğdu.', speed: 98, acc: 96, hand: 92, color: 0xf59e0b, customizable: true },
    { type: 'van', name: 'Ticari', icon: '🚐', desc: 'Geniş hacimli dizel panelvan. Kurye ve yük görevlerine hazır.', speed: 62, acc: 56, hand: 62, color: 0xe2e8f0, customizable: true },
    { type: 'taxi', name: 'Taksi', icon: '🚕', desc: 'Klasik Ankara sarısı. Şehrin her köşesini ezbere bilir.', speed: 76, acc: 74, hand: 82, color: 0xf2c200, customizable: false },
    { type: 'dolmus', name: 'Dolmuş', icon: '🚌', desc: 'Kızılay–Çankaya hattının efsanesi. Müsait yer var!', speed: 64, acc: 58, hand: 66, color: 0xe0b500, customizable: false },
    { type: 'bus', name: 'EGO Otobüsü', icon: '🚍', desc: '12 metrelik dev mavi-beyaz EGO şehir otobüsü.', speed: 52, acc: 40, hand: 50, color: 0x1f4fa8, customizable: false },
    { type: 'police', name: 'Polis Aracı', icon: '🚓', desc: 'Çakarlı ve sirenli Emniyet devriye aracı.', speed: 90, acc: 88, hand: 86, color: 0x1d4ed8, customizable: false },
  ];

  const GARAGE_COLORS = [
    { name: 'Amber', hex: 0xf59e0b },
    { name: 'Kırmızı', hex: 0xef4444 },
    { name: 'Safir', hex: 0x2563eb },
    { name: 'Zümrüt', hex: 0x10b981 },
    { name: 'Gece Siyahı', hex: 0x1e293b },
    { name: 'İnci Beyazı', hex: 0xf1f5f9 },
    { name: 'Titanyum', hex: 0x64748b },
    { name: 'Bakır', hex: 0xea580c },
  ];

  const DEFAULT_GAS_STATIONS = [
    ['Kızılay Akaryakıt', 39.9182, 32.8518],
    ['Sıhhiye İstasyon', 39.9288, 32.8565],
    ['Ulus İstasyon', 39.9445, 32.8492],
    ['Söğütözü İstasyon', 39.9125, 32.8080],
    ['Tunalı / Esat Petrol', 39.9080, 32.8665],
    ['Çankaya İstasyon', 39.8895, 32.8610],
    ['Bahçelievler İstasyon', 39.9222, 32.8190],
    ['Yenimahalle İstasyon', 39.9610, 32.8100],
    ['Mamak İstasyon', 39.9290, 32.9050],
    ['Etimesgut İstasyon', 39.9450, 32.6850],
    ['OSTİM İstasyon', 39.9680, 32.7710],
    ['Dikmen İstasyon', 39.8940, 32.8380],
  ].map((a) => Object.assign(defaultLL(a[1], a[2]), { name: a[0] }));

  const QUICK_SPOTS = [
    { name: 'Kızılay Meydanı', lat: 39.9208, lon: 32.8541 },
    { name: 'Ulus Meydanı', lat: 39.9425, lon: 32.8545 },
    { name: 'Anıtkabir', lat: 39.9253, lon: 32.8369 },
    { name: 'Atakule', lat: 39.8862, lon: 32.8559 },
    { name: 'Tunalı Hilmi', lat: 39.9112, lon: 32.8622 },
    { name: 'TBMM', lat: 39.9118, lon: 32.8509 },
    { name: 'Ankara Garı', lat: 39.9362, lon: 32.8434 },
    { name: 'Söğütözü Plaza', lat: 39.9108, lon: 32.8098 },
    { name: 'Gençlik Parkı', lat: 39.9364, lon: 32.8487 },
    { name: 'Etimesgut Havalimanı', lat: 39.9349, lon: 32.7355 },
    { name: '✈ Esenboğa Havalimanı', lat: 40.1281, lon: 32.9951 },
    { name: '🌊 Mogan Gölü (Gölbaşı)', lat: 39.7760, lon: 32.7960 },
    { name: '🌲 Eymir Gölü', lat: 39.8230, lon: 32.8300 },
    { name: '🏙 Sincan Merkez', lat: 39.9740, lon: 32.5810 },
    { name: '🏘 Eryaman', lat: 39.9790, lon: 32.6330 },
    { name: '⛰ Pursaklar', lat: 40.0380, lon: 32.9020 },
  ];

  const CONTROL_LABELS = [
    { id: 'interact', label: 'Araca Bin / İn / Metro', fallback: 'KeyE' },
    { id: 'camera', label: 'Kamera Açısı Değiştir', fallback: 'KeyV' },
    { id: 'radio', label: 'Radyo İstasyonu', fallback: 'KeyR' },
    { id: 'horn', label: 'Korna', fallback: 'KeyF' },
    { id: 'jump', label: 'Zıpla / El Freni', fallback: 'Space' },
    { id: 'punch', label: 'Yumruk', fallback: 'KeyJ' },
    { id: 'kick', label: 'Tekme', fallback: 'KeyK' },
    { id: 'map', label: 'Büyük Harita & GPS', fallback: 'KeyM' },
    { id: 'time', label: 'Saat +3 İleri', fallback: 'KeyT' },
    { id: 'weather', label: 'Hava Durumu Değiştir', fallback: 'KeyY' },
    { id: 'graphics', label: 'Grafik Kalitesi', fallback: 'KeyG' },
    { id: 'help', label: 'Yardım Çubuğu', fallback: 'KeyH' },
  ];

  const CAM_MODE_NAMES = ['3. Şahıs', 'Yakın', 'Kaput', 'Kokpit', 'Sinematik'];
  const QUALITY_NAMES = ['Düşük', 'Orta', 'Yüksek', 'Ultra'];
  const WEATHER_IDS = ['clear', 'cloudy', 'rain', 'fog', 'snow'];
  const WEATHER_NAMES = ['Açık', 'Bulutlu', 'Yağmurlu', 'Sisli', 'Karlı'];
  const WEATHER_ICONS = ['☀', '☁', '🌧', '🌫', '❄'];

  function formatKeyCode(code) {
    if (!code) return '?';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code === 'Space') return 'Space';
    if (code === 'Escape') return 'Esc';
    if (code === 'ArrowUp') return '↑';
    if (code === 'ArrowDown') return '↓';
    if (code === 'ArrowLeft') return '←';
    if (code === 'ArrowRight') return '→';
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
    return code;
  }

  function getGameplay() {
    return root.Gameplay || null;
  }

  function getSaveManager() {
    const gp = getGameplay();
    return gp && gp.SaveManager ? gp.SaveManager : null;
  }

  function fmtTime(tod) {
    const t = ((((Number.isFinite(+tod) ? +tod : 10.2) % 24) + 24) % 24);
    const h = Math.floor(t);
    const m = Math.floor((t - h) * 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function fmtDist(meters) {
    if (meters >= 1000) return (meters / 1000).toFixed(1).replace('.', ',') + ' km';
    return Math.round(meters) + ' m';
  }

  /* ================= 1. LIGHTWEIGHT ANKARA ROAD GRAPH & A* GPS ================= */
  const GRAPH_GRID = 25;
  const BUCKET_CELL = 220;
  const roadGraph = {
    built: false,
    nodeCount: 0,
    nx: [],
    nz: [],
    adj: [],        // adj[u] = [v0, w0, v1, w1, ...]
    keyMap: new Map(),
    buckets: new Map(),
  };

  function gKey(gx, gz) {
    return (gx + 2048) * 4096 + (gz + 2048);
  }
  function bKey(bx, bz) {
    return (bx + 512) * 1024 + (bz + 512);
  }

  function getOrAddNode(x, z) {
    const gx = Math.round(x / GRAPH_GRID);
    const gz = Math.round(z / GRAPH_GRID);
    const key = gKey(gx, gz);
    let id = roadGraph.keyMap.get(key);
    if (id !== undefined) return id;
    id = roadGraph.nodeCount++;
    roadGraph.keyMap.set(key, id);
    const qx = gx * GRAPH_GRID;
    const qz = gz * GRAPH_GRID;
    roadGraph.nx.push(qx);
    roadGraph.nz.push(qz);
    roadGraph.adj.push([]);
    const bk = bKey(Math.floor(qx / BUCKET_CELL), Math.floor(qz / BUCKET_CELL));
    let bucket = roadGraph.buckets.get(bk);
    if (!bucket) { bucket = []; roadGraph.buckets.set(bk, bucket); }
    bucket.push(id);
    return id;
  }

  function addEdge(u, v, cost) {
    if (u === v) return;
    const au = roadGraph.adj[u];
    for (let i = 0; i < au.length; i += 2) {
      if (au[i] === v) {
        if (cost < au[i + 1]) au[i + 1] = cost;
        return;
      }
    }
    au.push(v, cost);
    const av = roadGraph.adj[v];
    av.push(u, cost);
  }

  function buildRoadGraph(OVERVIEW) {
    if (roadGraph.built || !OVERVIEW || !Array.isArray(OVERVIEW.r)) return roadGraph;
    roadGraph.nodeCount = 0;
    roadGraph.nx.length = 0;
    roadGraph.nz.length = 0;
    roadGraph.adj.length = 0;
    roadGraph.keyMap.clear();
    roadGraph.buckets.clear();

    // Road class preference weights so GPS favors major Ankara boulevards/highways
    const clsFactor = [1.0, 0.78, 0.85, 0.98, 1.15, 1.32];
    const roads = OVERVIEW.r;
    for (let rIdx = 0; rIdx < roads.length; rIdx++) {
      const r = roads[rIdx];
      if (!r || r.length < 5) continue;
      const cls = clamp(r[0] | 0, 1, 5);
      const cf = clsFactor[cls] || 1.0;
      let prevId = getOrAddNode(r[1], r[2]);
      let prevX = r[1], prevZ = r[2];
      for (let i = 3; i < r.length; i += 2) {
        const x = r[i];
        const z = r[i + 1];
        const id = getOrAddNode(x, z);
        if (id !== prevId) {
          const d = Math.hypot(x - prevX, z - prevZ);
          addEdge(prevId, id, Math.max(GRAPH_GRID * 0.5, d) * cf);
          prevId = id;
          prevX = x;
          prevZ = z;
        }
      }
    }
    roadGraph.built = roadGraph.nodeCount > 0;
    return roadGraph;
  }

  function findNearestNode(x, z) {
    if (!roadGraph.built) return -1;
    const cx = Math.floor(x / BUCKET_CELL);
    const cz = Math.floor(z / BUCKET_CELL);
    let bestId = -1;
    let bestD2 = Infinity;
    for (let rad = 0; rad <= 5; rad++) {
      for (let di = -rad; di <= rad; di++) {
        for (let dj = -rad; dj <= rad; dj++) {
          if (rad > 0 && Math.abs(di) !== rad && Math.abs(dj) !== rad) continue;
          const b = roadGraph.buckets.get(bKey(cx + di, cz + dj));
          if (!b) continue;
          for (let k = 0; k < b.length; k++) {
            const id = b[k];
            const dx = roadGraph.nx[id] - x;
            const dz = roadGraph.nz[id] - z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) { bestD2 = d2; bestId = id; }
          }
        }
      }
      if (bestId >= 0 && bestD2 < (rad + 1) * (rad + 1) * BUCKET_CELL * BUCKET_CELL) break;
    }
    return bestId;
  }

  // Binary Min-Heap for ultra-fast A*
  function MinHeap() {
    this.ids = [];
    this.fs = [];
  }
  MinHeap.prototype.push = function (id, f) {
    const ids = this.ids, fs = this.fs;
    let i = ids.length;
    ids.push(id);
    fs.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fs[p] <= fs[i]) break;
      const ti = ids[p], tf = fs[p];
      ids[p] = ids[i]; fs[p] = fs[i];
      ids[i] = ti; fs[i] = tf;
      i = p;
    }
  };
  MinHeap.prototype.pop = function () {
    const ids = this.ids, fs = this.fs;
    const n = ids.length;
    if (n === 0) return -1;
    const top = ids[0];
    const lid = ids.pop(), lf = fs.pop();
    if (n > 1) {
      ids[0] = lid; fs[0] = lf;
      let i = 0;
      const len = ids.length;
      while (true) {
        const l = (i << 1) + 1, r = l + 1;
        let m = i;
        if (l < len && fs[l] < fs[m]) m = l;
        if (r < len && fs[r] < fs[m]) m = r;
        if (m === i) break;
        const ti = ids[m], tf = fs[m];
        ids[m] = ids[i]; fs[m] = fs[i];
        ids[i] = ti; fs[i] = tf;
        i = m;
      }
    }
    return top;
  };

  function computeGPSRoute(sx, sz, tx, tz) {
    const directDist = Math.hypot(tx - sx, tz - sz);
    const directFallback = {
      points: [{ x: sx, z: sz }, { x: tx, z: tz }],
      distance: directDist,
      connected: false,
    };
    if (!roadGraph.built || directDist < 30) return directFallback;

    const startId = findNearestNode(sx, sz);
    const goalId = findNearestNode(tx, tz);
    if (startId < 0 || goalId < 0 || startId === goalId) return directFallback;

    const N = roadGraph.nodeCount;
    const nx = roadGraph.nx, nz = roadGraph.nz, adj = roadGraph.adj;
    const gx = nx[goalId], gz = nz[goalId];

    const gScore = new Float32Array(N);
    const parent = new Int32Array(N);
    const closed = new Uint8Array(N);
    gScore.fill(1e30);
    parent.fill(-1);

    const open = new MinHeap();
    gScore[startId] = 0;
    const h0 = Math.hypot(gx - nx[startId], gz - nz[startId]) * 0.78;
    open.push(startId, h0);

    let found = false;
    let bestPartial = startId;
    let bestPartialH = h0;
    let iters = 0;
    const MAX_ITERS = 24000;

    while (open.ids.length > 0 && iters++ < MAX_ITERS) {
      const u = open.pop();
      if (u < 0 || closed[u]) continue;
      if (u === goalId) { found = true; break; }
      closed[u] = 1;

      const uh = Math.hypot(gx - nx[u], gz - nz[u]);
      if (uh < bestPartialH) { bestPartialH = uh; bestPartial = u; }

      const edges = adj[u];
      const gu = gScore[u];
      for (let i = 0; i < edges.length; i += 2) {
        const v = edges[i];
        if (closed[v]) continue;
        const ng = gu + edges[i + 1];
        if (ng < gScore[v]) {
          gScore[v] = ng;
          parent[v] = u;
          const hv = Math.hypot(gx - nx[v], gz - nz[v]) * 0.78;
          open.push(v, ng + hv);
        }
      }
    }

    const endNode = found ? goalId : (bestPartial !== startId ? bestPartial : -1);
    if (endNode < 0) return directFallback;

    const rev = [];
    let cur = endNode;
    let guard = 0;
    while (cur >= 0 && guard++ < N) {
      rev.push({ x: nx[cur], z: nz[cur] });
      if (cur === startId) break;
      cur = parent[cur];
    }
    rev.reverse();

    // Ensure start & exact target pin connect cleanly
    const pts = [{ x: sx, z: sz }];
    for (let i = 0; i < rev.length; i++) {
      // Mild simplification: skip nearly collinear middle points
      if (i > 0 && i < rev.length - 1 && pts.length > 0) {
        const a = pts[pts.length - 1];
        const b = rev[i];
        const c = rev[i + 1];
        const dx1 = b.x - a.x, dz1 = b.z - a.z;
        const dx2 = c.x - b.x, dz2 = c.z - b.z;
        const cross = Math.abs(dx1 * dz2 - dz1 * dx2);
        const l1 = Math.hypot(dx1, dz1);
        const l2 = Math.hypot(dx2, dz2);
        if (l1 > 0 && l2 > 0 && cross / (l1 * l2) < 0.04 && l1 + l2 < 240) continue;
      }
      pts.push(rev[i]);
    }
    pts.push({ x: tx, z: tz });

    let totalDist = 0;
    for (let i = 1; i < pts.length; i++) {
      totalDist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }

    return { points: pts, distance: totalDist, connected: found };
  }

  /* ================= 2. SHARED UI & GPS STATE ================= */
  const gpsState = {
    active: false,
    x: 0,
    z: 0,
    label: '',
    route: null,
    distance: 0,
    connected: false,
    lastRerouteX: 0,
    lastRerouteZ: 0,
    lastRerouteT: 0,
  };

  let hudCache = {
    loc: '', money: '', lastMoneyNum: null, hp: -1, stam: -1, stars: -1, starsEvading: null, wantedActive: null,
    speed: '', radio: '', mtitle: '', mstep: '', mdist: '', mbar: -1,
    promptKey: '', tclock: '', cam: '', perf: '',
    fuel: -1, vhp: -1, nitro: -1, radarNitro: -1, boosting: null, gear: '', vehVis: null,
    rpmVal: 0, rpmDash: -1, rpmStroke: '', rpmLabel: '',
    gpsVis: null, gpsText: '', gpsDist: '', deadMode: '', isCinematic: null,
  };

  let fxFlashTimer = null;
  let districtBannerTimer = null;
  let dispatchTimer = null;
  let dispatchHideTimer = null;
  let bannerTimer = null;
  let bannerHideTimer = null;

  const RPM_ARC_LEN = 131.95;

  function spawnCashDelta(delta) {
    if (!delta) return;
    const host = $('cashDeltas');
    if (!host) return;
    while (host.children.length >= 5) host.removeChild(host.firstChild);
    const el = document.createElement('div');
    const isPos = delta > 0;
    el.className = 'cash-delta ' + (isPos ? 'pos' : 'neg');
    el.textContent = (isPos ? '+' : '−') + Math.abs(delta).toLocaleString('tr-TR') + ' ₺';
    const offset = host.children.length * 22;
    if (offset > 0) el.style.top = (4 + offset) + 'px';
    host.appendChild(el);
    setTimeout(() => {
      if (el.parentNode === host) host.removeChild(el);
    }, 1500);
  }

  function showDistrictBanner(districtName, streetName) {
    const el = $('districtBanner');
    if (!el || !districtName) return;
    const dEl = $('dbDistrict');
    const sEl = $('dbStreet');
    if (dEl) dEl.textContent = String(districtName).toLocaleUpperCase('tr-TR');
    if (sEl) sEl.textContent = streetName ? String(streetName) : '';
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    if (districtBannerTimer) clearTimeout(districtBannerTimer);
    districtBannerTimer = setTimeout(() => {
      el.classList.remove('show');
      districtBannerTimer = null;
    }, 3400);
  }

  function showDispatch(text, durationMs) {
    const el = $('dispatchSub');
    const txtEl = $('dispatchText');
    if (!el || !txtEl) return;
    if (dispatchTimer) { clearTimeout(dispatchTimer); dispatchTimer = null; }
    if (dispatchHideTimer) { clearTimeout(dispatchHideTimer); dispatchHideTimer = null; }
    if (!text) {
      el.classList.remove('show');
      el.classList.add('hidden');
      return;
    }
    txtEl.textContent = String(text);
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    const dur = Math.max(800, Number.isFinite(+durationMs) && +durationMs > 0 ? +durationMs : 4200);
    dispatchTimer = setTimeout(() => {
      el.classList.remove('show');
      dispatchTimer = null;
      dispatchHideTimer = setTimeout(() => {
        el.classList.add('hidden');
        dispatchHideTimer = null;
      }, 300);
    }, dur);
  }

  function showBanner(opts) {
    const el = $('cinematicBanner');
    if (!el) return;
    const o = opts || {};
    const kind = (o.kind || 'passed').toLowerCase();
    const kickerEl = $('cbKicker');
    const titleEl = $('cbTitle');
    const subEl = $('cbSub');
    const rewardEl = $('cbReward');

    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    if (bannerHideTimer) { clearTimeout(bannerHideTimer); bannerHideTimer = null; }

    let defKicker = '';
    let defTitle = 'GÖREV TAMAMLANDI';
    if (kind === 'passed') {
      defKicker = 'ANKARA';
      defTitle = 'GÖREV TAMAMLANDI';
    } else if (kind === 'race') {
      defKicker = 'ANKARA SOKAK YARIŞI';
      defTitle = 'YARIŞ BİTTİ / 1. SIRADA!';
    } else if (kind === 'wasted') {
      defKicker = '';
      defTitle = 'ÖLDÜN';
    } else if (kind === 'busted') {
      defKicker = 'EMNİYET';
      defTitle = 'YAKALANDIN';
    }

    el.classList.remove('kind-passed', 'kind-race', 'kind-wasted', 'kind-busted', 'show', 'hidden');
    el.classList.add('kind-' + (kind === 'race' || kind === 'wasted' || kind === 'busted' ? kind : 'passed'));

    if (kickerEl) kickerEl.textContent = o.kicker !== undefined ? String(o.kicker) : defKicker;
    if (titleEl) titleEl.textContent = o.title ? String(o.title) : defTitle;
    if (subEl) subEl.textContent = o.subtitle ? String(o.subtitle) : '';
    if (rewardEl) {
      if (o.reward !== undefined && o.reward !== null && o.reward !== '' && o.reward !== 0) {
        if (typeof o.reward === 'number') {
          rewardEl.textContent = (o.reward >= 0 ? '+' : '−') + Math.abs(Math.round(o.reward)).toLocaleString('tr-TR') + ' ₺';
        } else {
          rewardEl.textContent = String(o.reward);
        }
      } else {
        rewardEl.textContent = '';
      }
    }

    void el.offsetWidth;
    el.classList.add('show');

    if (kind === 'passed' || kind === 'race') triggerFlash('passed');

    const dur = Math.max(1200, Number.isFinite(+o.durationMs) && +o.durationMs > 0 ? +o.durationMs : 3400);
    bannerTimer = setTimeout(() => {
      el.classList.remove('show');
      bannerTimer = null;
      bannerHideTimer = setTimeout(() => {
        el.classList.add('hidden');
        bannerHideTimer = null;
      }, 360);
    }, dur);
  }

  /* ================= GTA V HOLD-Q RADIAL RADIO & ACTION WHEEL ================= */
  const DEFAULT_RADIO_STATIONS = ['Sessiz', 'Başkent FM', 'Ankara Rock', 'Gece Synth', 'Angara Havaları'];
  const RADIO_ICONS = ['🔇', '📻', '🎸', '🌆', '🪘'];
  const radialState = {
    open: false,
    ctx: null,
    slices: [],
    hoverIndex: -1,
    bound: false,
  };

  function polarXY(cx, cy, r, deg) {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function makeWedgePath(cx, cy, rIn, rOut, a0, a1) {
    const p0 = polarXY(cx, cy, rOut, a0);
    const p1 = polarXY(cx, cy, rOut, a1);
    const p2 = polarXY(cx, cy, rIn, a1);
    const p3 = polarXY(cx, cy, rIn, a0);
    const large = (a1 - a0) > 180 ? 1 : 0;
    return (
      'M ' + p0.x.toFixed(2) + ' ' + p0.y.toFixed(2) +
      ' A ' + rOut + ' ' + rOut + ' 0 ' + large + ' 1 ' + p1.x.toFixed(2) + ' ' + p1.y.toFixed(2) +
      ' L ' + p2.x.toFixed(2) + ' ' + p2.y.toFixed(2) +
      ' A ' + rIn + ' ' + rIn + ' 0 ' + large + ' 0 ' + p3.x.toFixed(2) + ' ' + p3.y.toFixed(2) +
      ' Z'
    );
  }

  function buildRadialSlices(ctx) {
    const c = ctx || {};
    if (c.inVeh) {
      const names = Array.isArray(c.stationNames) && c.stationNames.length >= 5
        ? c.stationNames.slice(0, 5)
        : DEFAULT_RADIO_STATIONS.map((def, i) => (Array.isArray(c.stationNames) && c.stationNames[i]) ? c.stationNames[i] : def);
      const out = [];
      for (let i = 0; i < 5; i++) {
        const nm = String(names[i]);
        const shortNm = nm.length > 12 ? nm.slice(0, 11) + '…' : nm;
        out.push({
          id: 'radio_' + i,
          kind: 'radio',
          value: i,
          label: nm,
          short: shortNm,
          icon: RADIO_ICONS[i] || '📻',
          isCurrent: typeof c.currentStation === 'number' && c.currentStation === i,
        });
      }
      out.push(
        { id: 'camera', kind: 'action', value: 'camera', label: 'Kamera (V)', short: 'Kamera', icon: '🎥' },
        { id: 'map', kind: 'action', value: 'map', label: 'Büyük Harita (M)', short: 'Harita', icon: '🗺' },
        { id: 'horn', kind: 'action', value: 'horn', label: 'Korna / Siren', short: 'Korna', icon: '📢' }
      );
      return out;
    }
    return [
      { id: 'mechanic', kind: 'action', value: 'mechanic', label: 'Aracı Çağır (Mekanik)', short: 'Mekanik', icon: '🚗' },
      { id: 'outfit', kind: 'action', value: 'outfit', label: 'Kıyafet Değiştir', short: 'Kıyafet', icon: '👕' },
      { id: 'camera', kind: 'action', value: 'camera', label: 'Kamera (V)', short: 'Kamera', icon: '🎥' },
      { id: 'map', kind: 'action', value: 'map', label: 'Büyük Harita (M)', short: 'Harita', icon: '🗺' },
      { id: 'time', kind: 'action', value: 'time', label: 'Saat +3 (T)', short: 'Saat +3', icon: '🕒' },
      { id: 'weather', kind: 'action', value: 'weather', label: 'Hava Değiştir (Y)', short: 'Hava', icon: '🌦' },
      { id: 'radio', kind: 'action', value: 'radio', label: 'Radyo Değiştir', short: 'Radyo', icon: '📻' },
      { id: 'menu', kind: 'action', value: 'menu', label: 'Ana Menü (ESC)', short: 'Menü', icon: '⚙' },
    ];
  }

  function setRadialHover(newIdx) {
    const idx = Number.isInteger(newIdx) && newIdx >= 0 && newIdx < radialState.slices.length ? newIdx : -1;
    if (idx !== radialState.hoverIndex) {
      radialState.hoverIndex = idx;
      updateRadialVisuals();
      if (radialState.ctx && typeof radialState.ctx.onTick === 'function') {
        radialState.ctx.onTick(idx);
      }
    }
    return radialState.hoverIndex;
  }

  function getRadialSliceResult(idx) {
    const chosen = idx >= 0 ? radialState.slices[idx] : null;
    if (!chosen) return null;
    return {
      id: chosen.id,
      kind: chosen.kind,
      value: chosen.value,
      label: chosen.label,
    };
  }

  function renderRadialWheelDOM() {
    const svg = $('rwSvg');
    if (!svg) return;
    const NS = 'http://www.w3.org/2000/svg';
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const cx = 160, cy = 160, rIn = 64, rOut = 152, rMid = 109;
    const count = radialState.slices.length || 8;
    const step = 360 / count;
    const gap = 2.4;

    // Subtle outer tactical ring
    const ring = document.createElementNS(NS, 'circle');
    ring.setAttribute('cx', cx);
    ring.setAttribute('cy', cy);
    ring.setAttribute('r', rOut + 5);
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'rgba(255,213,74,0.22)');
    ring.setAttribute('stroke-width', '1');
    ring.setAttribute('pointer-events', 'none');
    svg.appendChild(ring);

    for (let i = 0; i < count; i++) {
      const sl = radialState.slices[i];
      const midDeg = -90 + i * step;
      const a0 = midDeg - step * 0.5 + gap * 0.5;
      const a1 = midDeg + step * 0.5 - gap * 0.5;

      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'rw-wedge' + (sl.isCurrent ? ' is-current' : ''));
      g.dataset.idx = String(i);

      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', makeWedgePath(cx, cy, rIn, rOut, a0, a1));
      g.appendChild(path);

      const pos = polarXY(cx, cy, rMid, midDeg);
      const ic = document.createElementNS(NS, 'text');
      ic.setAttribute('x', pos.x.toFixed(1));
      ic.setAttribute('y', (pos.y - 5).toFixed(1));
      ic.setAttribute('text-anchor', 'middle');
      ic.setAttribute('dominant-baseline', 'central');
      ic.setAttribute('class', 'rw-icon');
      ic.textContent = sl.icon || '•';
      g.appendChild(ic);

      const lb = document.createElementNS(NS, 'text');
      lb.setAttribute('x', pos.x.toFixed(1));
      lb.setAttribute('y', (pos.y + 15).toFixed(1));
      lb.setAttribute('text-anchor', 'middle');
      lb.setAttribute('dominant-baseline', 'central');
      lb.setAttribute('class', 'rw-short');
      lb.textContent = sl.short || sl.label;
      g.appendChild(lb);

      // Direct wedge listeners so hovering/clicking a wedge ALWAYS selects its exact index
      g.addEventListener('mouseenter', () => {
        if (!radialState.open) return;
        setRadialHover(Number(g.dataset.idx));
      });
      g.addEventListener('pointerdown', (e) => {
        if (!radialState.open) return;
        e.stopPropagation();
        setRadialHover(Number(g.dataset.idx));
      });
      g.addEventListener('click', (e) => {
        if (!radialState.open) return;
        e.stopPropagation();
        const idx = Number(g.dataset.idx);
        setRadialHover(idx);
        if (radialState.ctx && typeof radialState.ctx.onSelect === 'function') {
          radialState.ctx.onSelect(getRadialSliceResult(idx));
        }
      });

      svg.appendChild(g);
    }
    updateRadialVisuals();
  }

  function updateRadialVisuals() {
    const svg = $('rwSvg');
    const center = $('rwCenter');
    const icEl = $('rwCenterIcon');
    const lblEl = $('rwCenterLabel');
    const hintEl = $('rwCenterHint');

    if (svg) {
      const wedges = svg.querySelectorAll('.rw-wedge');
      for (let i = 0; i < wedges.length; i++) {
        wedges[i].classList.toggle('active', i === radialState.hoverIndex);
      }
    }

    const active = radialState.hoverIndex >= 0 ? radialState.slices[radialState.hoverIndex] : null;
    if (center) center.classList.toggle('active', !!active);
    if (active) {
      if (icEl) icEl.textContent = active.icon || '✦';
      if (lblEl) lblEl.textContent = active.label;
      if (hintEl) hintEl.textContent = active.kind === 'radio' ? 'RADYO' : 'EYLEM';
    } else {
      if (icEl) icEl.textContent = '✕';
      if (lblEl) lblEl.textContent = 'İptal';
      if (hintEl) hintEl.textContent = radialState.ctx && radialState.ctx.inVeh ? 'ARAÇ ÇARKI' : 'HIZLI MENÜ';
    }
  }

  function bindRadialPointerOnce() {
    if (radialState.bound) return;
    const el = $('radialWheel');
    if (!el) return;
    radialState.bound = true;
    const onMove = (e) => {
      if (!radialState.open) return;
      updateRadialWheel(e.clientX, e.clientY);
    };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('pointermove', onMove);
  }

  function openRadialWheel(ctx) {
    const el = $('radialWheel');
    if (!el) return;
    bindRadialPointerOnce();
    radialState.ctx = ctx || {};
    radialState.slices = buildRadialSlices(radialState.ctx);
    radialState.hoverIndex = -1;
    radialState.open = true;
    renderRadialWheelDOM();
    el.classList.remove('hidden');
  }

  function updateRadialWheel(clientX, clientY) {
    if (!radialState.open) return -1;
    const centerEl = $('rwCenter');
    const shellEl = centerEl && centerEl.parentElement ? centerEl.parentElement : $('rwSvg');
    let cx = window.innerWidth * 0.5;
    let cy = window.innerHeight * 0.5;
    let deadzone = 54;

    if (centerEl && centerEl.getBoundingClientRect) {
      const cr = centerEl.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        cx = cr.left + cr.width * 0.5;
        cy = cr.top + cr.height * 0.5;
        deadzone = Math.max(44, Math.min(cr.width, cr.height) * 0.5);
      }
    } else if (shellEl && shellEl.getBoundingClientRect) {
      const sr = shellEl.getBoundingClientRect();
      if (sr.width > 0 && sr.height > 0) {
        cx = sr.left + sr.width * 0.5;
        cy = sr.top + sr.height * 0.5;
        deadzone = Math.max(44, Math.min(sr.width, sr.height) * (56 / 320));
      }
    }

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const count = radialState.slices.length || 8;
    let newIdx = -1;

    if (dist >= deadzone) {
      // 1. Direct DOM hit-test on rendered SVG wedge path (pixel-exact)
      let domHitIdx = -1;
      if (typeof document.elementFromPoint === 'function') {
        const hitEl = document.elementFromPoint(clientX, clientY);
        const wedge = hitEl && hitEl.closest ? hitEl.closest('.rw-wedge') : null;
        if (wedge && wedge.dataset && wedge.dataset.idx !== undefined) {
          const parsed = Number(wedge.dataset.idx);
          if (Number.isInteger(parsed) && parsed >= 0 && parsed < count) domHitIdx = parsed;
        }
      }
      if (domHitIdx >= 0) {
        newIdx = domHitIdx;
      } else {
        // 2. Exact angular sector matching SVG midDeg = -90 + i * step
        const step = 360 / count;
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90 + step * 0.5;
        deg = ((deg % 360) + 360) % 360;
        newIdx = Math.floor(deg / step) % count;
      }
    }

    return setRadialHover(newIdx);
  }

  function closeRadialWheel() {
    const el = $('radialWheel');
    if (el) el.classList.add('hidden');
    if (!radialState.open) return null;
    const res = getRadialSliceResult(radialState.hoverIndex);
    radialState.open = false;
    radialState.hoverIndex = -1;
    return res;
  }

  function isRadialWheelOpen() {
    return !!radialState.open;
  }

  /* ================= STUDIO LOADING TIPS, HELP PILL & GTA PHOTO MODE HUD ================= */
  const LOADING_TIPS = [
    'İpucu: Q tuşuna basılı tutarak ağır çekim Radyo & Mekanik Çarkını açabilirsin',
    'İpucu: P tuşuyla Fotoğraf Modunu açıp Ankara manzaralarını PNG olarak kaydedebilirsin',
    'İpucu: M tuşuyla Büyük Ankara Haritasını açıp herhangi bir sokağa canlı GPS rotası çizebilirsin',
    'İpucu: Araçta Shift tuşuna basılı tutarak Nitro takviyesini ateşleyebilirsin',
    'İpucu: V tuşuyla 3. Şahıs, Kaput, Kokpit ve Sinematik kamera açıları arasında geçiş yap',
    'İpucu: Haritadaki yeşil tamir garajlarına uğrayarak aracını onarabilir ve boyayabilirsin',
  ];
  let loadingTipIdx = 0;
  let loadingEnhancerReady = false;
  let loadingRestoring = false;

  function ensureLoadingMarkup(el, overrideMsg) {
    if (!el || loadingRestoring) return;
    if (el.querySelector('#loadingMsg') && el.querySelector('.load-bar-track') && el.querySelector('#loadingTip')) {
      if (overrideMsg !== undefined) {
        const msgEl = $('loadingMsg');
        if (msgEl) msgEl.textContent = overrideMsg;
      }
      return;
    }
    const rawMsg = overrideMsg !== undefined ? overrideMsg : (el.textContent || 'Ankara yükleniyor…').trim();
    loadingRestoring = true;
    try {
      el.textContent = '';
      const msgDiv = document.createElement('div');
      msgDiv.id = 'loadingMsg';
      msgDiv.className = 'load-msg';
      msgDiv.textContent = rawMsg || 'Ankara yükleniyor…';

      const track = document.createElement('div');
      track.className = 'load-bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('div');
      fill.className = 'load-bar-fill';
      track.appendChild(fill);

      const tipDiv = document.createElement('div');
      tipDiv.id = 'loadingTip';
      tipDiv.className = 'load-tip';
      tipDiv.textContent = LOADING_TIPS[loadingTipIdx % LOADING_TIPS.length];

      el.appendChild(msgDiv);
      el.appendChild(track);
      el.appendChild(tipDiv);
    } finally {
      loadingRestoring = false;
    }
  }

  function initLoadingEnhancer() {
    if (loadingEnhancerReady || typeof document === 'undefined') return;
    const el = $('loading');
    if (!el) return;
    loadingEnhancerReady = true;
    ensureLoadingMarkup(el);

    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (loadingRestoring) return;
        if (!el.querySelector('.load-bar-track')) {
          ensureLoadingMarkup(el);
        }
      });
      obs.observe(el, { childList: true });
    }

    setInterval(() => {
      if (!el || el.classList.contains('hidden')) return;
      const tipEl = $('loadingTip');
      if (!tipEl) return;
      loadingTipIdx = (loadingTipIdx + 1) % LOADING_TIPS.length;
      tipEl.style.opacity = '0';
      setTimeout(() => {
        const t2 = $('loadingTip');
        if (t2) {
          t2.textContent = LOADING_TIPS[loadingTipIdx];
          t2.style.opacity = '1';
        }
      }, 220);
    }, 3400);
  }

  let helpBound = false;
  function bindHelpOnce() {
    if (helpBound) return;
    const el = $('help');
    if (!el) return;
    helpBound = true;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleHelp();
    });
  }

  function toggleHelp(forceExpand) {
    const el = $('help');
    if (!el) return false;
    bindHelpOnce();
    const wasHidden = el.classList.contains('hidden');
    el.classList.remove('hidden');
    let expanded;
    if (typeof forceExpand === 'boolean') {
      expanded = forceExpand;
    } else if (wasHidden) {
      expanded = true;
    } else {
      expanded = el.classList.contains('compact');
    }
    el.classList.toggle('compact', !expanded);
    return expanded;
  }

  function appendKeycapPrompt(container, text, smallKey) {
    if (!container || !text) return;
    const raw = String(text).trim();
    const m = raw.match(/^(?:\[([A-Za-z0-9]+)\]\s*(.+)|([A-Z0-9]|Space|Shift|Tab|Esc)\s{2,}(.+)|([A-Z0-9]):\s+(.+))$/);
    if (m) {
      const keyTxt = m[1] || m[3] || m[5];
      const lblTxt = m[2] || m[4] || m[6];
      const kbd = document.createElement('kbd');
      kbd.className = 'prompt-key' + (smallKey ? ' sm' : '');
      kbd.textContent = keyTxt;
      const lbl = document.createElement('span');
      lbl.className = 'prompt-lbl';
      lbl.textContent = lblTxt;
      container.appendChild(kbd);
      container.appendChild(document.createTextNode(' '));
      container.appendChild(lbl);
    } else {
      const span = document.createElement('span');
      span.className = 'prompt-lbl';
      span.textContent = raw;
      container.appendChild(span);
    }
  }

  const PHOTO_FILTERS = [
    { name: 'Doğal', cls: '' },
    { name: 'Altın Saat', cls: 'photo-golden' },
    { name: 'Sinema', cls: 'photo-cinema' },
    { name: 'Noir', cls: 'photo-noir' },
  ];
  const photoState = {
    active: false,
    bound: false,
    prevHudHidden: false,
    filterIdx: 0,
    filterName: 'Doğal',
    fov: 55,
    opts: {},
  };

  function updatePhotoHudDOM() {
    const fBtn = $('btnPhotoFilter');
    const fovEl = $('photoFovVal');
    if (fBtn) fBtn.textContent = '🎨 Filtre: ' + photoState.filterName;
    if (fovEl) fovEl.textContent = Math.round(photoState.fov) + '°';
  }

  function applyStandalonePhotoFilter(cls) {
    const canvas = $('c');
    if (!canvas) return;
    canvas.classList.remove('photo-golden', 'photo-cinema', 'photo-noir');
    if (cls) canvas.classList.add(cls);
  }

  function fallbackSnapPNG() {
    try {
      const canvas = $('c');
      if (!canvas || typeof canvas.toDataURL !== 'function') return;
      const a = document.createElement('a');
      a.download = 'ankara-photo-' + Date.now() + '.png';
      a.href = canvas.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {}
  }

  function bindPhotoHudOnce() {
    if (photoState.bound) return;
    const hud = $('photoHud');
    if (!hud) return;
    photoState.bound = true;

    const fBtn = $('btnPhotoFilter');
    const downBtn = $('btnPhotoFovDown');
    const upBtn = $('btnPhotoFovUp');
    const snapBtn = $('btnPhotoSnap');
    const exitBtn = $('btnPhotoExit');

    if (fBtn) {
      fBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cb = photoState.opts && photoState.opts.onCycleFilter;
        if (typeof cb === 'function') {
          const res = cb();
          if (typeof res === 'string' && res) {
            photoState.filterName = res;
          } else if (res && typeof res === 'object') {
            photoState.filterName = String(res.filter || res.filterName || res.name || photoState.filterName);
          } else {
            photoState.filterIdx = (photoState.filterIdx + 1) % PHOTO_FILTERS.length;
            photoState.filterName = PHOTO_FILTERS[photoState.filterIdx].name;
          }
        } else {
          photoState.filterIdx = (photoState.filterIdx + 1) % PHOTO_FILTERS.length;
          const f = PHOTO_FILTERS[photoState.filterIdx];
          photoState.filterName = f.name;
          applyStandalonePhotoFilter(f.cls);
        }
        updatePhotoHudDOM();
      });
    }

    const changeFov = (delta) => {
      const next = clamp(Math.round(photoState.fov + delta), 25, 95);
      photoState.fov = next;
      const cb = photoState.opts && photoState.opts.onFovChange;
      if (typeof cb === 'function') {
        const ret = cb(next, delta);
        if (typeof ret === 'number' && Number.isFinite(ret)) photoState.fov = clamp(Math.round(ret), 25, 95);
      }
      updatePhotoHudDOM();
    };

    if (downBtn) downBtn.addEventListener('click', (e) => { e.stopPropagation(); changeFov(-5); });
    if (upBtn) upBtn.addEventListener('click', (e) => { e.stopPropagation(); changeFov(5); });

    if (snapBtn) {
      snapBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerFlash('radar');
        const cb = photoState.opts && photoState.opts.onSnap;
        if (typeof cb === 'function') cb();
        else fallbackSnapPNG();
      });
    }

    if (exitBtn) {
      exitBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cb = photoState.opts && photoState.opts.onExit;
        if (typeof cb === 'function') cb();
        else setPhotoModeUI(false);
      });
    }
  }

  function setPhotoModeUI(active, opts) {
    bindPhotoHudOnce();
    const photoEl = $('photoHud');
    const hudEl = $('hud');
    const o = opts || {};

    if (active) {
      if (!photoState.active) {
        photoState.prevHudHidden = hudEl ? hudEl.classList.contains('hidden') : false;
        photoState.opts = {};
      }
      photoState.active = true;
      photoState.opts = Object.assign({}, photoState.opts, o);

      if (typeof o.filter === 'string' && o.filter) photoState.filterName = o.filter;
      else if (typeof o.filterName === 'string' && o.filterName) photoState.filterName = o.filterName;
      if (Number.isFinite(+o.fov)) photoState.fov = clamp(Math.round(+o.fov), 25, 95);

      if (hudEl) hudEl.classList.add('hidden');
      if (photoEl) photoEl.classList.remove('hidden');
      updatePhotoHudDOM();
    } else {
      photoState.active = false;
      if (photoEl) photoEl.classList.add('hidden');
      if (!photoState.opts || typeof photoState.opts.onCycleFilter !== 'function') {
        applyStandalonePhotoFilter('');
      }
      photoState.opts = {};
      const menuEl = $('menu');
      const menuOpen = menuEl && !menuEl.classList.contains('hidden');
      if (hudEl && !menuOpen && o.restoreHud !== false) {
        hudEl.classList.remove('hidden');
      }
    }
    return photoState.active;
  }

  function isPhotoModeUIOpen() {
    return !!photoState.active;
  }

  function triggerFlash(kind) {
    try {
      const el = $('fxflash');
      if (!el) return;
      const cls = kind === 'radar' ? 'fx-radar'
        : kind === 'spray' ? 'fx-spray'
        : kind === 'hit' ? 'fx-hit'
        : kind === 'passed' ? 'fx-passed'
        : 'fx-radar';
      el.classList.remove('fx-radar', 'fx-spray', 'fx-hit', 'fx-passed');
      void el.offsetWidth;
      el.classList.add(cls);
      if (fxFlashTimer) clearTimeout(fxFlashTimer);
      const dur = cls === 'fx-passed' ? 700 : cls === 'fx-spray' ? 540 : cls === 'fx-hit' ? 360 : 480;
      fxFlashTimer = setTimeout(() => {
        el.classList.remove(cls);
        fxFlashTimer = null;
      }, dur);
    } catch (e) {}
  }

  function setDeadScreen(visible, mode, subtitle) {
    const el = $('dead');
    if (!el) return;
    const isBusted = mode === 'busted';
    el.classList.toggle('hidden', !visible);
    el.classList.toggle('busted', isBusted);
    const titleEl = el.querySelector('div');
    const subEl = el.querySelector('small');
    if (titleEl) titleEl.textContent = isBusted ? 'YAKALANDIN' : 'ÖLDÜN';
    if (subEl) {
      subEl.textContent = subtitle || (isBusted ? 'Emniyete götürülüyorsun… −₺500' : 'Hastaneye kaldırılıyorsun… −₺200');
    }
    hudCache.deadMode = visible ? (isBusted ? 'busted' : 'wasted') : '';
  }

  function resolveGarages(ctx) {
    if (ctx && Array.isArray(ctx.garages) && ctx.garages.length) return ctx.garages;
    if (ctx && ctx.CITY_MOD && Array.isArray(ctx.CITY_MOD.garages) && ctx.CITY_MOD.garages.length) return ctx.CITY_MOD.garages;
    if (root.City && Array.isArray(root.City.garages) && root.City.garages.length) return root.City.garages;
    return [];
  }

  function resolveSpeedCameras(ctx) {
    if (ctx && Array.isArray(ctx.speedCameras) && ctx.speedCameras.length) return ctx.speedCameras;
    if (ctx && ctx.CITY_MOD && Array.isArray(ctx.CITY_MOD.speedCameras) && ctx.CITY_MOD.speedCameras.length) return ctx.CITY_MOD.speedCameras;
    if (root.City && Array.isArray(root.City.speedCameras) && root.City.speedCameras.length) return root.City.speedCameras;
    return [];
  }

  function extractCoords(obj) {
    if (!obj) return null;
    const x = obj.x !== undefined ? obj.x : (obj.position ? obj.position.x : NaN);
    const z = obj.z !== undefined ? obj.z : (obj.position ? obj.position.z : NaN);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    return { x, z };
  }

  function resolveTaxiMarker(ctx) {
    const sys = (ctx && (ctx.taxiJob || ctx.TaxiJob)) ||
      (ctx && ctx.VEHTRAF && ctx.VEHTRAF.TaxiJobSystem) ||
      (root.VehTraffic && root.VehTraffic.TaxiJobSystem) ||
      root.TaxiJobSystem ||
      null;
    if (!sys) return null;
    const st = typeof sys.getState === 'function' ? sys.getState() : sys;
    if (!st) return null;
    const phase = st.phase || st.status || '';
    const active = !!(st.active || phase === 'pickup' || phase === 'dropoff' || st.job || st.hasPassenger);
    if (!active) return null;

    const hasPax = !!(st.hasPassenger || st.onboard || phase === 'dropoff' || (st.job && st.job.hasPassenger));
    const pickupPt = extractCoords(st.pickup || st.passenger || (st.job && st.job.pickup) || (!hasPax ? st.target : null));
    const dropoffPt = extractCoords(st.dropoff || st.dest || st.destination || (st.job && st.job.dropoff) || (hasPax ? st.target : null));

    if (hasPax && dropoffPt) {
      return { active: true, kind: 'dropoff', x: dropoffPt.x, z: dropoffPt.z, label: 'Taksi Yolcu İndirme' };
    }
    if (!hasPax && pickupPt) {
      return { active: true, kind: 'pickup', x: pickupPt.x, z: pickupPt.z, label: 'Taksi Yolcu Alma' };
    }
    const fallback = pickupPt || dropoffPt || extractCoords(st.target);
    if (!fallback) return { active: true, kind: hasPax ? 'dropoff' : 'pickup', x: NaN, z: NaN, label: 'Taksi Modu Aktif' };
    return { active: true, kind: hasPax ? 'dropoff' : 'pickup', x: fallback.x, z: fallback.z, label: hasPax ? 'Taksi Yolcu İndirme' : 'Taksi Yolcu Alma' };
  }

  // Smooth FPS accumulator (zero GC)
  let fpsAccum = 0, fpsFrames = 0, fpsValue = 60, fpsTimer = 0;
  let lastMapCtx = null;
  let bmBaseCanvas = null;
  let bmBaseKey = '';
  let bmLayoutState = { W: 0, H: 0, sc: 1, ox: 0, oy: 0, RX0: DEFAULT_BOUNDS.RX0, RX1: DEFAULT_BOUNDS.RX1, RZ0: DEFAULT_BOUNDS.RZ0, RZ1: DEFAULT_BOUNDS.RZ1 };
  let bmZoom = 1.0, bmPanX = 0, bmPanZ = 0;
  let bmSelected = null;
  let bmBound = false;
  let menuBound = false;
  let selectedGarageColor = 0x3b82f6;
  let activeMenuTab = null;
  let rebindingAction = null;
  let menuOptsRef = null;
  let lastDistrictName = '';

  function setGPSWaypoint(wx, wz, label, playerPos, OVERVIEW) {
    if (OVERVIEW && !roadGraph.built) buildRoadGraph(OVERVIEW);
    const sx = playerPos ? playerPos.x : 0;
    const sz = playerPos ? playerPos.z : 0;
    const res = computeGPSRoute(sx, sz, wx, wz);
    gpsState.active = true;
    gpsState.x = wx;
    gpsState.z = wz;
    gpsState.label = label || 'Seçili Konum';
    gpsState.route = res.points;
    gpsState.distance = res.distance;
    gpsState.connected = res.connected;
    gpsState.lastRerouteX = sx;
    gpsState.lastRerouteZ = sz;
    gpsState.lastRerouteT = performance.now ? performance.now() : Date.now();
    return gpsState;
  }

  function clearGPSWaypoint() {
    gpsState.active = false;
    gpsState.route = null;
    gpsState.distance = 0;
    gpsState.label = '';
    bmSelected = null;
  }

  function checkGPSProgress(px, pz, toastFn, sfxFn) {
    if (!gpsState.active) return;
    const direct = Math.hypot(gpsState.x - px, gpsState.z - pz);
    gpsState.distance = direct;
    if (direct < 25) {
      const lbl = gpsState.label || 'Hedef';
      clearGPSWaypoint();
      if (typeof sfxFn === 'function') sfxFn('refuel');
      if (typeof toastFn === 'function') toastFn('📍 GPS hedefine ulaştın: ' + lbl, 3000);
      return;
    }
    // Reroute only if player moved significantly far from last route anchor
    const moved = Math.hypot(px - gpsState.lastRerouteX, pz - gpsState.lastRerouteZ);
    const now = performance.now ? performance.now() : Date.now();
    if (moved > 130 && now - gpsState.lastRerouteT > 2500 && roadGraph.built) {
      const res = computeGPSRoute(px, pz, gpsState.x, gpsState.z);
      gpsState.route = res.points;
      gpsState.distance = res.distance;
      gpsState.connected = res.connected;
      gpsState.lastRerouteX = px;
      gpsState.lastRerouteZ = pz;
      gpsState.lastRerouteT = now;
    }
  }

  /* ================= 3. AAA ENHANCED HUD ================= */
  function updateHUD(dt, ctx) {
    if (!ctx) return;
    const d = Math.min(0.1, dt || 0.016);

    // FPS EMA
    fpsAccum += d;
    fpsFrames++;
    fpsTimer += d;
    if (fpsTimer >= 0.4) {
      fpsValue = Math.max(1, Math.round(fpsFrames / Math.max(0.001, fpsAccum)));
      fpsAccum = 0;
      fpsFrames = 0;
      fpsTimer = 0;
    }

    const player = ctx.player || {};
    const G = ctx.G || {};
    const ATM = ctx.ATM || {};
    const v = player.veh || null;
    const px = v ? v.x : (player.x || 0);
    const pz = v ? v.z : (player.z || 0);

    // Hide legacy duplicate #clock created by old game.js if topstrip exists
    const topStrip = $('topstrip');
    if (topStrip) {
      const legacyClock = $('clock');
      if (legacyClock && legacyClock.style.display !== 'none') legacyClock.style.display = 'none';
    }

    // Check GPS arrival
    checkGPSProgress(px, pz, ctx.toast, ctx.sfx);

    // Location, District Discovery & GTA V District Entry Banner
    const distName = typeof ctx.districtAt === 'function' ? ctx.districtAt(px, pz) : '';
    const road = typeof ctx.roadAt === 'function' ? ctx.roadAt(px, pz, 2) : null;
    if (distName && distName !== lastDistrictName) {
      lastDistrictName = distName;
      showDistrictBanner(distName, road && road.n ? road.n : '');
      const sm = getSaveManager();
      if (sm && sm.markDistrictDiscovered(distName) && typeof ctx.toast === 'function') {
        ctx.toast('🗺 Yeni bölge keşfedildi: ' + distName, 2600);
      }
    }
    const locStr = distName + (road && road.n ? ' • ' + road.n : '');
    if (locStr !== hudCache.loc) {
      hudCache.loc = locStr;
      const el = $('loc');
      if (el) el.textContent = locStr;
    }

    // Money + Floating Cash Delta Popups
    const moneyNum = Math.round(G.money || 0);
    if (hudCache.lastMoneyNum === null) {
      hudCache.lastMoneyNum = moneyNum;
    } else if (moneyNum !== hudCache.lastMoneyNum) {
      spawnCashDelta(moneyNum - hudCache.lastMoneyNum);
      hudCache.lastMoneyNum = moneyNum;
    }
    const moneyVal = '₺ ' + moneyNum.toLocaleString('tr-TR');
    if (moneyVal !== hudCache.money) {
      hudCache.money = moneyVal;
      const el = $('money');
      if (el) el.textContent = moneyVal;
    }

    // HP Bar
    const hp = clamp(Math.round(player.hp !== undefined ? player.hp : 100), 0, 100);
    if (hp !== hudCache.hp) {
      hudCache.hp = hp;
      const el = $('hp');
      if (el) el.style.width = hp + '%';
    }

    // Stamina Bar (#stam)
    const stam = clamp(Math.round(player.stamina !== undefined ? player.stamina : 100), 0, 100);
    if (stam !== hudCache.stam) {
      hudCache.stam = stam;
      const el = $('stam');
      if (el) el.style.width = stam + '%';
    }

    // Wanted Stars (Top-Right GTA V Glow / Evading Fade + Radar Border Flash)
    const st = typeof ctx.stars === 'function' ? ctx.stars() : Math.min(5, Math.ceil((G.heat || 0) / 20));
    const isEvading = st > 0 && !!(ctx.evading || G.evading || (ctx.policeState && ctx.policeState.evading));
    if (st !== hudCache.stars || isEvading !== hudCache.starsEvading) {
      hudCache.stars = st;
      hudCache.starsEvading = isEvading;
      const el = $('stars');
      if (el) {
        el.textContent = st ? '★'.repeat(st) + '☆'.repeat(5 - st) : '';
        el.classList.toggle('wanted', st > 0 && !isEvading);
        el.classList.toggle('evading', st > 0 && isEvading);
      }
    }
    const wantedActive = st > 0;
    if (wantedActive !== hudCache.wantedActive) {
      hudCache.wantedActive = wantedActive;
      const mw = $('miniw');
      if (mw) mw.classList.toggle('wanted-active', wantedActive);
    }

    // Speedometer + Radial RPM Arc + Gear + Vehicle Fuel/HP/Nitro (#vehstat & #radarNitro)
    const vehStatEl = $('vehstat');
    const brEl = $('br');
    const fxEl = $('fxflash');
    const rnEl = $('radarNitro');
    const dbEl = $('districtBanner');
    const inVeh = !!v;
    if (inVeh !== hudCache.vehVis) {
      hudCache.vehVis = inVeh;
      if (brEl) brEl.classList.toggle('hidden', !inVeh);
      if (vehStatEl) vehStatEl.classList.toggle('hidden', !inVeh);
      if (dbEl) dbEl.classList.toggle('on-foot', !inVeh);
      const gEl = $('gear');
      if (gEl) gEl.classList.toggle('hidden', !inVeh);
      const rEl = $('radio');
      if (rEl) rEl.style.display = inVeh ? '' : 'none';
      if (!inVeh) {
        if (brEl) brEl.classList.remove('boosting');
        if (fxEl) fxEl.classList.remove('fx-nitro');
        if (rnEl) {
          rnEl.style.width = '0%';
          rnEl.classList.remove('boosting');
        }
        hudCache.radarNitro = 0;
        hudCache.boosting = false;
        hudCache.rpmVal = 0;
      }
    }

    let speedStr = '';
    if (v) {
      const kmh = Math.round(Math.abs(v.speed || 0) * 3.6);
      speedStr = kmh + ' km/h' + (v.fly ? '  ↑' + Math.round(v.alt || 0) + ' m' : '');
      const fuel = clamp(Math.round(v.fuel !== undefined ? v.fuel : 100), 0, 100);
      const vhp = clamp(Math.round(v.hp !== undefined ? v.hp : 100), 0, 100);
      const nitro = clamp(Math.round(v.nitro !== undefined ? v.nitro : (ctx.nitro !== undefined ? ctx.nitro : 100)), 0, 100);
      const isBoosting = !!(ctx.boosting || v.boosting || player.boosting) && nitro > 0;
      if (fuel !== hudCache.fuel) {
        hudCache.fuel = fuel;
        const fEl = $('fuel');
        if (fEl) {
          fEl.style.width = fuel + '%';
          fEl.style.background = fuel < 20 ? '#ef4444' : fuel < 40 ? '#f59e0b' : '#22d3ee';
        }
      }
      if (vhp !== hudCache.vhp) {
        hudCache.vhp = vhp;
        const vhEl = $('vhp');
        if (vhEl) {
          vhEl.style.width = vhp + '%';
          vhEl.style.background = vhp < 30 ? '#ef4444' : vhp < 60 ? '#f59e0b' : '#22c55e';
        }
      }
      if (nitro !== hudCache.nitro) {
        hudCache.nitro = nitro;
        const nEl = $('nitro');
        if (nEl) nEl.style.width = nitro + '%';
      }
      if (nitro !== hudCache.radarNitro) {
        hudCache.radarNitro = nitro;
        if (rnEl) rnEl.style.width = nitro + '%';
      }
      if (isBoosting !== hudCache.boosting) {
        hudCache.boosting = isBoosting;
        const nEl = $('nitro');
        if (nEl) {
          nEl.classList.toggle('boosting', isBoosting);
          const row = nEl.closest ? nEl.closest('.vbar-row') : null;
          if (row) row.classList.toggle('nitro-active', isBoosting);
        }
        if (rnEl) rnEl.classList.toggle('boosting', isBoosting);
        if (brEl) brEl.classList.toggle('boosting', isBoosting);
        if (fxEl) fxEl.classList.toggle('fx-nitro', isBoosting);
        const arcEl = $('rpmArc');
        if (arcEl) arcEl.classList.toggle('boosting', isBoosting);
      }
      const gearNum = clamp(Math.ceil(kmh / 28), 1, 6);
      const gearStr = v.fly ? (v.type === 'heli' ? 'ROT' : 'JET') : (v.rail ? 'RAY' : ((v.speed || 0) < -0.5 ? 'R' : (kmh < 2 ? 'N' : 'D' + gearNum)));
      if (gearStr !== hudCache.gear) {
        hudCache.gear = gearStr;
        const gEl = $('gear');
        if (gEl) gEl.textContent = gearStr;
      }

      // Simulated Radial SVG RPM Arc
      const nowT = (G.time || (performance.now ? performance.now() * 0.001 : 0));
      let targetRpm = 0.14;
      if (v.fly || v.rail) {
        targetRpm = clamp(0.18 + kmh / (v.fly ? 220 : 110), 0.16, 0.98);
      } else if ((v.speed || 0) < -0.5) {
        targetRpm = clamp(0.22 + kmh / 45, 0.22, 0.94);
      } else if (kmh < 2) {
        targetRpm = 0.14 + Math.sin(nowT * 14) * 0.014;
      } else {
        const gLow = (gearNum - 1) * 28;
        const gSpan = gearNum === 6 ? 84 : 28;
        const frac = clamp((kmh - gLow) / gSpan, 0, 1);
        targetRpm = clamp(0.32 + frac * 0.64 + (isBoosting ? 0.08 : 0), 0.2, 1.0);
      }
      hudCache.rpmVal += (targetRpm - hudCache.rpmVal) * clamp(d * 14, 0, 1);
      const rpmNorm = clamp(hudCache.rpmVal, 0, 1);
      const dashOff = Math.round(RPM_ARC_LEN * (1 - rpmNorm) * 10) / 10;
      const strokeCol = isBoosting ? '#38bdf8' : (rpmNorm >= 0.84 ? '#ef4444' : (rpmNorm >= 0.65 ? '#f59e0b' : '#facc15'));
      const rpmLbl = isBoosting ? 'NITRO' : (rpmNorm >= 0.86 ? 'RED' : 'RPM');
      if (dashOff !== hudCache.rpmDash || strokeCol !== hudCache.rpmStroke) {
        hudCache.rpmDash = dashOff;
        hudCache.rpmStroke = strokeCol;
        const arcEl = $('rpmArc');
        if (arcEl) {
          arcEl.setAttribute('stroke-dashoffset', String(dashOff));
          arcEl.setAttribute('stroke', strokeCol);
        }
      }
      if (rpmLbl !== hudCache.rpmLabel) {
        hudCache.rpmLabel = rpmLbl;
        const lEl = $('rpmLabel');
        if (lEl) {
          lEl.textContent = rpmLbl;
          lEl.setAttribute('fill', isBoosting ? '#38bdf8' : (rpmNorm >= 0.86 ? '#f87171' : '#94a3b8'));
        }
      }
    }
    if (speedStr !== hudCache.speed) {
      hudCache.speed = speedStr;
      const el = $('speed');
      if (el) el.textContent = speedStr;
    }

    // Hollywood Cinematic Letterbox Bars (#cineBars)
    const camModeIdxForCine = ctx.camMode !== undefined ? ctx.camMode : (player.camMode !== undefined ? player.camMode : 0);
    const isCine = ctx.isCinematic !== undefined ? !!ctx.isCinematic : (camModeIdxForCine === 4 || camModeIdxForCine === 'Sinematik');
    if (isCine !== hudCache.isCinematic) {
      hudCache.isCinematic = isCine;
      const cb = $('cineBars');
      if (cb) cb.classList.toggle('active', isCine);
    }

    // WASTED / BUSTED screen polish sync when dead overlay is active
    if (G.dead) {
      const wantMode = G.busted ? 'busted' : 'wasted';
      if (wantMode !== hudCache.deadMode) setDeadScreen(true, wantMode);
    } else if (hudCache.deadMode) {
      hudCache.deadMode = '';
      const dEl = $('dead');
      if (dEl) dEl.classList.remove('busted');
    }

    // Top-center Status Strip: Time/Weather + Camera Badge + FPS/Tiles
    const wIcon = ATM.weatherIcon || ((ATM.rain || 0) > 0.5 ? '🌧' : (ATM.snow || 0) > 0.4 ? '❄' : (ATM.night || 0) > 0.5 ? '🌙' : '☀');
    const wLbl = ATM.weatherLabel || ((ATM.rain || 0) > 0.5 ? 'Yağmurlu' : (ATM.snow || 0) > 0.4 ? 'Karlı' : 'Açık');
    const tcStr = wIcon + ' ' + fmtTime(ATM.tod) + ' • ' + wLbl;
    if (tcStr !== hudCache.tclock) {
      hudCache.tclock = tcStr;
      const el = $('tclock');
      if (el) el.textContent = tcStr;
    }

    const camModeIdx = ctx.camMode !== undefined ? ctx.camMode : (player.camMode !== undefined ? player.camMode : 0);
    const camName = typeof camModeIdx === 'string' ? camModeIdx : (CAM_MODE_NAMES[camModeIdx % CAM_MODE_NAMES.length] || '3. Şahıs');
    const camStr = '[V] ' + camName;
    if (camStr !== hudCache.cam) {
      hudCache.cam = camStr;
      const el = $('camBadge');
      if (el) el.textContent = camStr;
    }

    let tileCount = 0;
    if (ctx.tiles && typeof ctx.tiles.forEach === 'function') {
      ctx.tiles.forEach((t) => { if (t && t.state === 'built') tileCount++; });
    }
    const wt = window.AnkaraModules && window.AnkaraModules.WorldTech;
    const drs = wt && wt.PerformanceManager ? wt.PerformanceManager.getStats() : null;
    const perfStr = fpsValue + ' FPS' + (drs && drs.enabled ? ' • DRS ' + drs.drsPct + '%' : '') + (tileCount ? ' • ' + tileCount + ' karo' : '');
    if (perfStr !== hudCache.perf) {
      hudCache.perf = perfStr;
      const el = $('perf');
      if (el) el.textContent = perfStr;
    }

    // Mission Panel (Side mission takes priority when active!)
    const gp = getGameplay();
    const sideHud = gp && typeof gp.getSideMissionHUD === 'function' ? gp.getSideMissionHUD(ctx) : null;
    if (sideHud) {
      if (sideHud.title !== hudCache.mtitle) { hudCache.mtitle = sideHud.title; const e = $('mtitle'); if (e) e.textContent = sideHud.title; }
      if (sideHud.stepText !== hudCache.mstep) { hudCache.mstep = sideHud.stepText; const e = $('mstep'); if (e) e.textContent = sideHud.stepText; }
      if (sideHud.distText !== hudCache.mdist) { hudCache.mdist = sideHud.distText; const e = $('mdist'); if (e) e.textContent = sideHud.distText; }
      const p = Math.round(sideHud.progress);
      if (p !== hudCache.mbar) { hudCache.mbar = p; const e = $('mbar'); if (e) e.style.width = p + '%'; }
    } else if (typeof ctx.curMission === 'function') {
      const m = ctx.curMission();
      if (m) {
        const mt = m.title + '  (' + ((G.si || 0) + 1) + '/' + m.steps.length + ')';
        if (mt !== hudCache.mtitle) { hudCache.mtitle = mt; const e = $('mtitle'); if (e) e.textContent = mt; }
        if (ctx.beacon && ctx.beacon.visible && typeof ctx.curStep === 'function') {
          const s = ctx.curStep();
          const dist = Math.round(Math.hypot(px - s.x, pz - s.z));
          const needTxt = typeof ctx.needOk === 'function' && !ctx.needOk(s.need)
            ? '➡ ' + (s.need === 'taxi' ? 'Taksiye' : s.need === 'bus' ? 'Otobüse' : s.need === 'dolmus' ? 'Dolmuşa' : s.need === 'train' ? 'Trene' : s.need === 'plane' ? 'Uçağa' : s.need === 'heli' ? 'Helikoptere' : 'Bir araca') + ' bin (E) — '
            : '';
          const ms = needTxt + s.text;
          const md = s.name + ' • ' + fmtDist(dist) + (s.limit ? '  ⏱ ' + Math.max(0, Math.ceil(s.limit - (G.stepT || 0))) + ' sn' : '');
          const mb = s.wait ? Math.round(clamp(((G.wait || 0) / s.wait) * 100, 0, 100)) : 0;
          if (ms !== hudCache.mstep) { hudCache.mstep = ms; const e = $('mstep'); if (e) e.textContent = ms; }
          if (md !== hudCache.mdist) { hudCache.mdist = md; const e = $('mdist'); if (e) e.textContent = md; }
          if (mb !== hudCache.mbar) { hudCache.mbar = mb; const e = $('mbar'); if (e) e.style.width = mb + '%'; }
        } else {
          if (hudCache.mstep !== 'Görev tamamlandı! Yenisi geliyor…') {
            hudCache.mstep = 'Görev tamamlandı! Yenisi geliyor…';
            const e = $('mstep'); if (e) e.textContent = hudCache.mstep;
          }
          if (hudCache.mdist !== '') { hudCache.mdist = ''; const e = $('mdist'); if (e) e.textContent = ''; }
          if (hudCache.mbar !== 0) { hudCache.mbar = 0; const e = $('mbar'); if (e) e.style.width = '0%'; }
        }
      }
    }

    // Active GPS Waypoint pill (#gpspill)
    const gpsEl = $('gpspill');
    if (gpsEl) {
      if (gpsState.active !== hudCache.gpsVis) {
        hudCache.gpsVis = gpsState.active;
        gpsEl.classList.toggle('hidden', !gpsState.active);
      }
      if (gpsState.active) {
        const gTxt = '📍 ' + gpsState.label;
        const gDst = fmtDist(gpsState.distance);
        if (gTxt !== hudCache.gpsText) { hudCache.gpsText = gTxt; const e = $('gpsName'); if (e) e.textContent = gTxt; }
        if (gDst !== hudCache.gpsDist) { hudCache.gpsDist = gDst; const e = $('gpsDist'); if (e) e.textContent = gDst; }
      }
    }

    // Stylized Keycap Prompt + Taxi Passenger Mode Badge
    const basePrompt = ctx.promptText !== undefined ? ctx.promptText : '';
    let taxiBadge = '';
    let taxiActive = false;
    if (v && v.type === 'taxi') {
      const tm = resolveTaxiMarker(ctx);
      if (tm && tm.active) {
        taxiActive = true;
        taxiBadge = tm.kind === 'dropoff' ? '🚕 Yolcuyu Bırak' : '🚕 Yolcuyu Al';
      } else {
        taxiBadge = 'B: Taksi Yolcu Modu';
      }
    }
    const promptKey = basePrompt + '|' + taxiBadge + '|' + (taxiActive ? '1' : '0');
    if (promptKey !== hudCache.promptKey) {
      hudCache.promptKey = promptKey;
      const e = $('prompt');
      if (e) {
        e.textContent = '';
        if (basePrompt) {
          const grp = document.createElement('span');
          grp.className = 'prompt-group';
          appendKeycapPrompt(grp, basePrompt, false);
          e.appendChild(grp);
        }
        if (taxiBadge) {
          const badge = document.createElement('span');
          badge.className = 'prompt-badge' + (taxiActive ? ' active' : '');
          appendKeycapPrompt(badge, taxiBadge, true);
          e.appendChild(badge);
        }
      }
    }

    // Enhanced Minimap
    drawMiniEnhanced(ctx);
  }

  /* ================= 4. GTA V TACTICAL RECTANGULAR RADAR ================= */
  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr);
    c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr);
    c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }

  function drawMiniEnhanced(ctx) {
    const mini = $('mini');
    if (!mini || !ctx) return;
    const mctx = mini.getContext('2d');
    if (!mctx) return;

    if (mini.width !== 256 || mini.height !== 156) {
      mini.width = 256;
      mini.height = 156;
    }

    const W = mini.width, H = mini.height;
    const s = 0.25;
    const cx = W * 0.5, cy = H * 0.5;
    const player = ctx.player || {};
    const G = ctx.G || {};
    const camYaw = ctx.cam ? ctx.cam.yaw : 0;
    const px = player.veh ? player.veh.x : (player.x || 0);
    const pz = player.veh ? player.veh.z : (player.z || 0);
    const ph = player.veh ? player.veh.h : (player.h || 0);
    const nowT = (G.time) || (performance.now() * 0.001);
    const st = typeof ctx.stars === 'function' ? ctx.stars() : Math.min(5, Math.ceil((G.heat || 0) / 20));

    mctx.clearRect(0, 0, W, H);
    mctx.save();
    roundRectPath(mctx, 0.5, 0.5, W - 1, H - 1, 5);
    mctx.clip();

    // Rich dark GTA V tactical radar background
    mctx.fillStyle = '#0d141d';
    mctx.fillRect(0, 0, W, H);

    // Subtle tactical orthogonal grid + center range ring
    mctx.strokeStyle = 'rgba(255,255,255,0.042)';
    mctx.lineWidth = 1;
    for (let gx = 32; gx < W; gx += 32) {
      mctx.beginPath(); mctx.moveTo(gx, 0); mctx.lineTo(gx, H); mctx.stroke();
    }
    for (let gy = 31; gy < H; gy += 31) {
      mctx.beginPath(); mctx.moveTo(0, gy); mctx.lineTo(W, gy); mctx.stroke();
    }
    mctx.strokeStyle = 'rgba(255,255,255,0.055)';
    mctx.beginPath(); mctx.arc(cx, cy, 46, 0, TAU); mctx.stroke();

    // World-space transform
    mctx.save();
    mctx.translate(cx, cy);
    mctx.rotate(camYaw + Math.PI);
    mctx.scale(s, s);
    mctx.translate(-px, -pz);
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';

    // Roads from built tiles
    const TILE = ctx.TILE || 1000;
    if (ctx.tiles && typeof ctx.tiles.values === 'function') {
      for (const t of ctx.tiles.values()) {
        if (!t || t.state !== 'built') continue;
        if (Math.abs((t.i + 0.5) * TILE - px) > 950 || Math.abs((t.j + 0.5) * TILE - pz) > 950) continue;
        const ways = t.ways || [];
        for (let wi = 0; wi < ways.length; wi++) {
          const w = ways[wi];
          if (w.c > 8) continue;
          const P = w.pts;
          if (!P || P.length < 4) continue;
          if (Math.abs(P[0] - px) > 640 && Math.abs(P[P.length - 2] - px) > 640 && Math.abs(P[(P.length >> 1) & ~1] - px) > 640) continue;
          mctx.strokeStyle = w.c <= 2 ? '#f59e0b' : w.c <= 5 ? '#cbd5e1' : '#52606d';
          mctx.lineWidth = Math.max(3.2, (w.w || 6) * (w.c <= 5 ? 1.15 : 0.95));
          mctx.beginPath();
          mctx.moveTo(P[0], P[1]);
          for (let i = 2; i < P.length; i += 2) mctx.lineTo(P[i], P[i + 1]);
          mctx.stroke();
        }
      }
    }

    // Glowing Cyan GPS Route polyline on minimap
    if (gpsState.active && gpsState.route && gpsState.route.length >= 2) {
      const rp = gpsState.route;
      mctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
      mctx.lineWidth = 28;
      mctx.beginPath();
      mctx.moveTo(rp[0].x, rp[0].z);
      for (let i = 1; i < rp.length; i++) mctx.lineTo(rp[i].x, rp[i].z);
      mctx.stroke();

      mctx.strokeStyle = '#22d3ee';
      mctx.lineWidth = 13;
      mctx.beginPath();
      mctx.moveTo(rp[0].x, rp[0].z);
      for (let i = 1; i < rp.length; i++) mctx.lineTo(rp[i].x, rp[i].z);
      mctx.stroke();

      // Target pin inside minimap
      const pulse = 1 + Math.sin(nowT * 5) * 0.2;
      mctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      mctx.beginPath(); mctx.arc(gpsState.x, gpsState.z, 34 * pulse, 0, TAU); mctx.fill();
      mctx.fillStyle = '#22d3ee';
      mctx.strokeStyle = '#082f49';
      mctx.lineWidth = 6;
      mctx.beginPath(); mctx.arc(gpsState.x, gpsState.z, 20, 0, TAU); mctx.fill(); mctx.stroke();
    }

    // Gas stations
    const gas = ctx.gasStations || DEFAULT_GAS_STATIONS;
    for (let i = 0; i < gas.length; i++) {
      const g = gas[i];
      if (Math.abs(g.x - px) > 620 || Math.abs(g.z - pz) > 620) continue;
      mctx.fillStyle = '#fb923c';
      mctx.beginPath(); mctx.arc(g.x, g.z, 13, 0, TAU); mctx.fill();
    }

    // Sanayi / Pay'n'Spray Repair & Repaint Bays (upright green wrench badges)
    const garages = resolveGarages(ctx);
    const invMiniRot = -(camYaw + Math.PI);
    for (let i = 0; i < garages.length; i++) {
      const g = garages[i];
      const gc = extractCoords(g);
      if (!gc || Math.abs(gc.x - px) > 640 || Math.abs(gc.z - pz) > 640) continue;
      mctx.save();
      mctx.translate(gc.x, gc.z);
      mctx.rotate(invMiniRot);
      mctx.fillStyle = 'rgba(16, 185, 129, 0.30)';
      mctx.beginPath(); mctx.arc(0, 0, 38, 0, TAU); mctx.fill();
      mctx.fillStyle = '#10b981';
      mctx.strokeStyle = '#052e16';
      mctx.lineWidth = 6;
      mctx.beginPath(); mctx.arc(0, 0, 28, 0, TAU); mctx.fill(); mctx.stroke();
      mctx.font = 'bold 32px system-ui, "Segoe UI Emoji", sans-serif';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillStyle = '#ecfdf5';
      mctx.fillText('🔧', 0, 1);
      mctx.restore();
    }

    // Speed Camera Radar Masts (upright amber radar camera icons)
    const speedCams = resolveSpeedCameras(ctx);
    const playerKmh = player.veh ? Math.abs(player.veh.speed || 0) * 3.6 : 0;
    for (let i = 0; i < speedCams.length; i++) {
      const sc = extractCoords(speedCams[i]);
      if (!sc || Math.abs(sc.x - px) > 640 || Math.abs(sc.z - pz) > 640) continue;
      mctx.save();
      mctx.translate(sc.x, sc.z);
      mctx.rotate(invMiniRot);
      if (playerKmh > 85) {
        const rp = 1 + Math.sin(nowT * 9) * 0.22;
        mctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
        mctx.beginPath(); mctx.arc(0, 0, 34 * rp, 0, TAU); mctx.fill();
      }
      mctx.fillStyle = playerKmh > 100 ? '#ef4444' : '#f59e0b';
      mctx.strokeStyle = '#451a03';
      mctx.lineWidth = 5;
      mctx.beginPath(); mctx.arc(0, 0, 24, 0, TAU); mctx.fill(); mctx.stroke();
      mctx.fillStyle = '#0f172a';
      mctx.fillRect(-12, -7, 24, 15);
      mctx.fillRect(-5, -12, 10, 6);
      mctx.fillStyle = '#fef3c7';
      mctx.beginPath(); mctx.arc(0, 0.5, 5.5, 0, TAU); mctx.fill();
      mctx.restore();
    }

    // Taxi Passenger Pickup / Dropoff Marker (green-gold pulsing beacon)
    const taxiMarker = resolveTaxiMarker(ctx);
    if (taxiMarker && Number.isFinite(taxiMarker.x) && Number.isFinite(taxiMarker.z)) {
      const isDrop = taxiMarker.kind === 'dropoff';
      const tp = 1 + Math.sin(nowT * 6) * 0.2;
      mctx.fillStyle = isDrop ? 'rgba(255, 213, 74, 0.34)' : 'rgba(52, 211, 153, 0.36)';
      mctx.beginPath(); mctx.arc(taxiMarker.x, taxiMarker.z, 48 * tp, 0, TAU); mctx.fill();
      mctx.fillStyle = isDrop ? '#ffd54a' : '#34d399';
      mctx.strokeStyle = isDrop ? '#422006' : '#052e16';
      mctx.lineWidth = 6;
      mctx.beginPath(); mctx.arc(taxiMarker.x, taxiMarker.z, 28, 0, TAU); mctx.fill(); mctx.stroke();
      mctx.save();
      mctx.translate(taxiMarker.x, taxiMarker.z);
      mctx.rotate(invMiniRot);
      mctx.font = 'bold 30px system-ui, "Segoe UI Emoji", sans-serif';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillText(isDrop ? '🏁' : '🚕', 0, 1);
      mctx.restore();
    }

    // Landmark dots
    const lds = ctx.LANDMARK_DOTS || [];
    for (let i = 0; i < lds.length; i++) {
      const l = lds[i];
      if (Math.abs(l.x - px) > 620 || Math.abs(l.z - pz) > 620) continue;
      mctx.fillStyle = l.color || '#ffd54a';
      mctx.beginPath(); mctx.arc(l.x, l.z, 14, 0, TAU); mctx.fill();
    }

    // Nearby Vehicles & Flashing Police Cruisers
    const flash = Math.floor(nowT * 5) % 2 === 0;
    const vehs = ctx.vehicles || [];
    for (let i = 0; i < vehs.length; i++) {
      const ov = vehs[i];
      if (!ov || ov === player.veh) continue;
      const dx = ov.x - px, dz = ov.z - pz;
      if (dx * dx + dz * dz > 620 * 620) continue;
      if (ov.type === 'police') {
        mctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
        mctx.beginPath(); mctx.arc(ov.x, ov.z, 18, 0, TAU); mctx.fill();
      } else {
        mctx.fillStyle = ov.owner ? '#fbbf24' : 'rgba(203, 213, 225, 0.55)';
        mctx.beginPath(); mctx.arc(ov.x, ov.z, ov.owner ? 13 : 8, 0, TAU); mctx.fill();
      }
    }

    // Dedicated pursuit policeCars if separate from vehicles array
    const pCars = ctx.policeCars || [];
    for (let i = 0; i < pCars.length; i++) {
      const pc = pCars[i];
      const coords = extractCoords(pc);
      if (!coords) continue;
      const dx = coords.x - px, dz = coords.z - pz;
      if (dx * dx + dz * dz > 620 * 620) continue;
      mctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
      mctx.beginPath(); mctx.arc(coords.x, coords.z, 18, 0, TAU); mctx.fill();
    }

    // On-foot chasing cops
    const cops = ctx.cops || [];
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i];
      if (!c || c.state === 'dead') continue;
      if (Math.abs(c.x - px) > 600 || Math.abs(c.z - pz) > 600) continue;
      mctx.fillStyle = flash ? '#ef4444' : '#60a5fa';
      mctx.beginPath(); mctx.arc(c.x, c.z, 16, 0, TAU); mctx.fill();
    }

    // Mission Beacon
    if (ctx.beacon && ctx.beacon.visible) {
      const pulse = 1 + Math.sin(nowT * 4.5) * 0.16;
      mctx.fillStyle = 'rgba(255, 213, 74, 0.28)';
      mctx.beginPath(); mctx.arc(ctx.beacon.position.x, ctx.beacon.position.z, 46 * pulse, 0, TAU); mctx.fill();
      mctx.fillStyle = '#ffd54a';
      mctx.strokeStyle = '#0f172a';
      mctx.lineWidth = 6;
      mctx.beginPath(); mctx.arc(ctx.beacon.position.x, ctx.beacon.position.z, 26, 0, TAU); mctx.fill(); mctx.stroke();
    }

    mctx.restore();

    // Faint red/blue flashing strobe corners when wanted (GTA V police radar aura)
    if (st > 0) {
      const redA = flash ? 0.26 : 0.06;
      const blueA = flash ? 0.06 : 0.26;
      const gL = mctx.createRadialGradient(0, 0, 2, 0, 0, 88);
      gL.addColorStop(0, 'rgba(239, 68, 68, ' + redA + ')');
      gL.addColorStop(1, 'rgba(239, 68, 68, 0)');
      mctx.fillStyle = gL;
      mctx.fillRect(0, 0, W, H);

      const gR = mctx.createRadialGradient(W, 0, 2, W, 0, 88);
      gR.addColorStop(0, 'rgba(59, 130, 246, ' + blueA + ')');
      gR.addColorStop(1, 'rgba(59, 130, 246, 0)');
      mctx.fillStyle = gR;
      mctx.fillRect(0, 0, W, H);

      const gBL = mctx.createRadialGradient(0, H, 2, 0, H, 76);
      gBL.addColorStop(0, 'rgba(59, 130, 246, ' + blueA * 0.85 + ')');
      gBL.addColorStop(1, 'rgba(59, 130, 246, 0)');
      mctx.fillStyle = gBL;
      mctx.fillRect(0, 0, W, H);

      const gBR = mctx.createRadialGradient(W, H, 2, W, H, 76);
      gBR.addColorStop(0, 'rgba(239, 68, 68, ' + redA * 0.85 + ')');
      gBR.addColorStop(1, 'rgba(239, 68, 68, 0)');
      mctx.fillStyle = gBR;
      mctx.fillRect(0, 0, W, H);
    }

    // Subtle rectangular inner vignette
    const vg = mctx.createRadialGradient(cx, cy, Math.min(cx, cy) * 0.65, cx, cy, Math.hypot(cx, cy));
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.44)');
    mctx.fillStyle = vg;
    mctx.fillRect(0, 0, W, H);

    // Subtle inner tactical corner ticks
    mctx.strokeStyle = 'rgba(255,255,255,0.22)';
    mctx.lineWidth = 1.2;
    const tl = 9;
    mctx.beginPath();
    mctx.moveTo(4, 4 + tl); mctx.lineTo(4, 4); mctx.lineTo(4 + tl, 4);
    mctx.moveTo(W - 4 - tl, 4); mctx.lineTo(W - 4, 4); mctx.lineTo(W - 4, 4 + tl);
    mctx.moveTo(4, H - 4 - tl); mctx.lineTo(4, H - 4); mctx.lineTo(4 + tl, H - 4);
    mctx.moveTo(W - 4 - tl, H - 4); mctx.lineTo(W - 4, H - 4); mctx.lineTo(W - 4, H - 4 - tl);
    mctx.stroke();

    // Clamped North (K) indicator along rectangular perimeter
    {
      const nx = Math.sin(camYaw);
      const ny = -Math.cos(camYaw);
      const nhw = cx - 10;
      const nhh = cy - 10;
      const t = Math.min(
        Math.abs(nx) > 1e-4 ? nhw / Math.abs(nx) : Infinity,
        Math.abs(ny) > 1e-4 ? nhh / Math.abs(ny) : Infinity
      );
      const kx = cx + nx * t;
      const ky = cy + ny * t;
      mctx.fillStyle = '#0f172a';
      mctx.strokeStyle = '#f59e0b';
      mctx.lineWidth = 1.6;
      mctx.beginPath(); mctx.arc(kx, ky, 7.5, 0, TAU); mctx.fill(); mctx.stroke();
      mctx.fillStyle = '#fde68a';
      mctx.font = 'bold 8.5px system-ui, sans-serif';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillText('K', kx, ky + 0.5);
    }

    // Player heading arrow
    mctx.save();
    mctx.translate(cx, cy);
    mctx.rotate(camYaw - ph + Math.PI);
    mctx.fillStyle = '#ffffff';
    mctx.strokeStyle = '#0f172a';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, -8.5);
    mctx.lineTo(6, 6.5);
    mctx.lineTo(0, 3.5);
    mctx.lineTo(-6, 6.5);
    mctx.closePath();
    mctx.fill();
    mctx.stroke();
    mctx.restore();

    // Rectangular-clamped edge arrows when off-radar (Gold = Mission, Cyan = GPS, Emerald/Gold = Taxi)
    if (ctx.beacon && ctx.beacon.visible) {
      drawEdgeArrowRect(mctx, W, H, s, camYaw, ctx.beacon.position.x - px, ctx.beacon.position.z - pz, '#ffd54a');
    }
    if (gpsState.active) {
      drawEdgeArrowRect(mctx, W, H, s, camYaw, gpsState.x - px, gpsState.z - pz, '#22d3ee');
    }
    if (taxiMarker && Number.isFinite(taxiMarker.x) && Number.isFinite(taxiMarker.z)) {
      drawEdgeArrowRect(mctx, W, H, s, camYaw, taxiMarker.x - px, taxiMarker.z - pz, taxiMarker.kind === 'dropoff' ? '#facc15' : '#34d399');
    }

    mctx.restore();
  }

  function drawEdgeArrowRect(mctx, W, H, s, camYaw, dx, dz, color) {
    const cx = W * 0.5, cy = H * 0.5;
    const hw = cx - 9, hh = cy - 9;
    const theta = camYaw + Math.PI;
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    const rx = (dx * cosT - dz * sinT) * s;
    const ry = (dx * sinT + dz * cosT) * s;
    if (Math.abs(rx) <= hw && Math.abs(ry) <= hh) return;

    const tx = Math.abs(rx) > 1e-4 ? hw / Math.abs(rx) : Infinity;
    const ty = Math.abs(ry) > 1e-4 ? hh / Math.abs(ry) : Infinity;
    const t = Math.min(tx, ty);
    const ex = cx + rx * t;
    const ey = cy + ry * t;
    const ang = Math.atan2(ry, rx);

    mctx.save();
    mctx.translate(ex, ey);
    mctx.rotate(ang + Math.PI * 0.5);
    mctx.fillStyle = color;
    mctx.strokeStyle = '#090d14';
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    mctx.moveTo(0, -6.5);
    mctx.lineTo(5.8, 5.5);
    mctx.lineTo(0, 3);
    mctx.lineTo(-5.8, 5.5);
    mctx.closePath();
    mctx.fill();
    mctx.stroke();
    mctx.restore();
  }

  /* ================= 5. ENHANCED INTERACTIVE BIG MAP ================= */
  function computeBmLayout(bm, ctx) {
    const RX0 = (ctx && ctx.RX0 !== undefined) ? ctx.RX0 : DEFAULT_BOUNDS.RX0;
    const RX1 = (ctx && ctx.RX1 !== undefined) ? ctx.RX1 : DEFAULT_BOUNDS.RX1;
    const RZ0 = (ctx && ctx.RZ0 !== undefined) ? ctx.RZ0 : DEFAULT_BOUNDS.RZ0;
    const RZ1 = (ctx && ctx.RZ1 !== undefined) ? ctx.RZ1 : DEFAULT_BOUNDS.RZ1;
    const W = Math.max(320, Math.min(window.innerWidth - 28, 1520));
    const H = Math.max(260, window.innerHeight - 116);
    if (bm.width !== W || bm.height !== H) { bm.width = W; bm.height = H; }
    bm.style.width = W + 'px';
    bm.style.height = H + 'px';
    const baseSc = Math.min(W / (RX1 - RX0), H / (RZ1 - RZ0));
    const sc = baseSc * bmZoom;
    const midX = (RX0 + RX1) * 0.5 + bmPanX;
    const midZ = (RZ0 + RZ1) * 0.5 + bmPanZ;
    const ox = W * 0.5 - (midX - RX0) * sc;
    const oy = H * 0.5 - (midZ - RZ0) * sc;
    bmLayoutState = { W, H, sc, ox, oy, RX0, RX1, RZ0, RZ1 };
    return bmLayoutState;
  }

  function bmx(x) { return bmLayoutState.ox + (x - bmLayoutState.RX0) * bmLayoutState.sc; }
  function bmz(z) { return bmLayoutState.oy + (z - bmLayoutState.RZ0) * bmLayoutState.sc; }

  function buildBmBase(ctx) {
    const st = bmLayoutState;
    const c = document.createElement('canvas');
    c.width = st.W;
    c.height = st.H;
    const g = c.getContext('2d');

    // Deep obsidian AAA tactical map background
    g.fillStyle = '#0e151f';
    g.fillRect(0, 0, st.W, st.H);

    // Map bounds frame
    const x0 = bmx(st.RX0), y0 = bmz(st.RZ0);
    g.fillStyle = '#141d28';
    g.fillRect(x0, y0, (st.RX1 - st.RX0) * st.sc, (st.RZ1 - st.RZ0) * st.sc);

    const O = ctx && ctx.OVERVIEW;
    if (O) {
      // Parks, forests, water bodies
      const areaCol = { 1: '#1d4e78', 2: '#1d3a2f', 3: '#213f30', 9: '#222a34' };
      const areas = O.a || [];
      for (let ai = 0; ai < areas.length; ai++) {
        const a = areas[ai];
        g.fillStyle = areaCol[a[0]] || '#1e2630';
        g.beginPath();
        for (let i = 1; i < a.length; i += 2) {
          const sx = bmx(a[i]), sy = bmz(a[i + 1]);
          if (i === 1) g.moveTo(sx, sy); else g.lineTo(sx, sy);
        }
        g.closePath();
        g.fill();
      }

      // Road hierarchy
      g.lineJoin = 'round';
      g.lineCap = 'round';
      const roads = O.r || [];
      const styles = [
        { cl: 5, col: '#2d3748', w: 0.75 * Math.min(2.0, bmZoom) },
        { cl: 4, col: '#3e4c5e', w: 0.95 * Math.min(2.0, bmZoom) },
        { cl: 3, col: '#7c8b9c', w: 1.45 * Math.min(2.0, bmZoom) },
        { cl: 2, col: '#f59e0b', w: 2.0 * Math.min(2.2, bmZoom) },
        { cl: 1, col: '#fbbf24', w: 2.5 * Math.min(2.2, bmZoom) },
      ];
      for (let si = 0; si < styles.length; si++) {
        const stInfo = styles[si];
        g.strokeStyle = stInfo.col;
        g.lineWidth = stInfo.w;
        g.beginPath();
        for (let ri = 0; ri < roads.length; ri++) {
          const r = roads[ri];
          if (r[0] !== stInfo.cl) continue;
          for (let i = 1; i < r.length; i += 2) {
            const sx = bmx(r[i]), sy = bmz(r[i + 1]);
            if (i === 1) g.moveTo(sx, sy); else g.lineTo(sx, sy);
          }
        }
        g.stroke();
      }

      // Rail (dashed slate) & Metro lines (electric blue / violet)
      const lines = O.l || [];
      g.strokeStyle = '#94a3b8';
      g.lineWidth = 1.4;
      g.setLineDash([5, 4]);
      g.beginPath();
      for (let li = 0; li < lines.length; li++) {
        const l = lines[li];
        if (l[0] !== 0) continue;
        for (let i = 1; i < l.length; i += 2) {
          const sx = bmx(l[i]), sy = bmz(l[i + 1]);
          if (i === 1) g.moveTo(sx, sy); else g.lineTo(sx, sy);
        }
      }
      g.stroke();
      g.setLineDash([]);

      // Secondary rail/metro in OVERVIEW.l
      g.strokeStyle = '#38bdf8';
      g.lineWidth = 2.0;
      g.beginPath();
      for (let li = 0; li < lines.length; li++) {
        const l = lines[li];
        if (l[0] === 0) continue;
        for (let i = 1; i < l.length; i += 2) {
          const sx = bmx(l[i]), sy = bmz(l[i + 1]);
          if (i === 1) g.moveTo(sx, sy); else g.lineTo(sx, sy);
        }
      }
      g.stroke();
    }

    // Subtle coordinate grid overlay
    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 1;
    for (let x = -20000; x <= 17000; x += 2500) {
      const sx = bmx(x);
      g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, st.H); g.stroke();
    }
    for (let z = -7000; z <= 6000; z += 2500) {
      const sy = bmz(z);
      g.beginPath(); g.moveTo(0, sy); g.lineTo(st.W, sy); g.stroke();
    }

    return c;
  }

  function updateBmToolbar(ctx) {
    const infoEl = $('bmSelectedInfo');
    const tpBtn = $('bmTeleportBtn');
    const clearBtn = $('bmClearBtn');
    if (!infoEl) return;
    if (gpsState.active) {
      infoEl.textContent = '📍 ' + gpsState.label + ' • ' + fmtDist(gpsState.distance) + (gpsState.connected ? ' (Yol rotası)' : ' (Kuş uçuşu)');
      if (tpBtn) tpBtn.disabled = false;
      if (clearBtn) clearBtn.disabled = false;
    } else if (bmSelected) {
      infoEl.textContent = '📍 ' + bmSelected.label;
      if (tpBtn) tpBtn.disabled = false;
      if (clearBtn) clearBtn.disabled = true;
    } else {
      infoEl.textContent = 'GPS rotası çizmek için haritaya sol tıkla • Shift+Tık: Işınlan';
      if (tpBtn) tpBtn.disabled = true;
      if (clearBtn) clearBtn.disabled = true;
    }
  }

  function drawBigEnhanced(ctx) {
    const bm = $('bm');
    if (!bm) return;
    if (ctx) lastMapCtx = ctx;
    const c = ctx || lastMapCtx || {};
    if (c.OVERVIEW && !roadGraph.built) buildRoadGraph(c.OVERVIEW);

    const bctx = bm.getContext('2d');
    if (!bctx) return;
    const st = computeBmLayout(bm, c);
    const key = st.W + '_' + st.H + '_' + bmZoom.toFixed(2) + '_' + Math.round(bmPanX) + '_' + Math.round(bmPanZ) + '_' + (c.OVERVIEW ? '1' : '0');
    if (!bmBaseCanvas || bmBaseKey !== key) {
      bmBaseCanvas = buildBmBase(c);
      bmBaseKey = key;
    }

    bctx.fillStyle = '#090d14';
    bctx.fillRect(0, 0, st.W, st.H);
    bctx.drawImage(bmBaseCanvas, 0, 0);

    const nowT = (c.G && c.G.time) || (performance.now() * 0.001);

    // Extra Metro line if provided separately
    if (c.metroLine && Array.isArray(c.metroLine) && c.metroLine.length >= 2) {
      bctx.strokeStyle = '#a855f7';
      bctx.lineWidth = 2.4;
      bctx.beginPath();
      for (let i = 0; i < c.metroLine.length; i++) {
        const pt = c.metroLine[i];
        const sx = bmx(pt.x), sy = bmz(pt.z);
        if (i === 0) bctx.moveTo(sx, sy); else bctx.lineTo(sx, sy);
      }
      bctx.stroke();
    }

    // Gas Stations
    const gas = c.gasStations || DEFAULT_GAS_STATIONS;
    for (let i = 0; i < gas.length; i++) {
      const g = gas[i];
      const sx = bmx(g.x), sy = bmz(g.z);
      bctx.fillStyle = '#ea580c';
      bctx.strokeStyle = '#0f172a';
      bctx.lineWidth = 1.5;
      bctx.beginPath(); bctx.arc(sx, sy, 4.5, 0, TAU); bctx.fill(); bctx.stroke();
      bctx.fillStyle = '#fff7ed';
      bctx.font = 'bold 6px system-ui';
      bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillText('P', sx, sy + 0.5);
    }

    // Sanayi / Pay'n'Spray Repair & Repaint Bays (green wrench icons)
    const garages = resolveGarages(c);
    for (let i = 0; i < garages.length; i++) {
      const g = garages[i];
      const gc = extractCoords(g);
      if (!gc) continue;
      const sx = bmx(gc.x), sy = bmz(gc.z);
      if (sx < -20 || sx > st.W + 20 || sy < -20 || sy > st.H + 20) continue;
      bctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
      bctx.beginPath(); bctx.arc(sx, sy, 12, 0, TAU); bctx.fill();
      bctx.fillStyle = '#10b981';
      bctx.strokeStyle = '#052e16';
      bctx.lineWidth = 1.8;
      bctx.beginPath(); bctx.arc(sx, sy, 8, 0, TAU); bctx.fill(); bctx.stroke();
      bctx.font = '9.5px system-ui, "Segoe UI Emoji", sans-serif';
      bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillStyle = '#ecfdf5';
      bctx.fillText('🔧', sx, sy + 0.5);
      if (bmZoom >= 1.5 && g.name) {
        bctx.font = '700 9px system-ui, sans-serif';
        bctx.lineWidth = 2.5;
        bctx.strokeStyle = 'rgba(6, 16, 12, 0.85)';
        bctx.strokeText(g.name, sx, sy + 14);
        bctx.fillStyle = '#a7f3d0';
        bctx.fillText(g.name, sx, sy + 14);
      }
    }

    // Speed Camera Radar Masts (amber radar icons)
    const speedCams = resolveSpeedCameras(c);
    for (let i = 0; i < speedCams.length; i++) {
      const sc = extractCoords(speedCams[i]);
      if (!sc) continue;
      const sx = bmx(sc.x), sy = bmz(sc.z);
      if (sx < -16 || sx > st.W + 16 || sy < -16 || sy > st.H + 16) continue;
      bctx.fillStyle = '#f59e0b';
      bctx.strokeStyle = '#451a03';
      bctx.lineWidth = 1.4;
      bctx.beginPath(); bctx.arc(sx, sy, 5.5, 0, TAU); bctx.fill(); bctx.stroke();
      bctx.fillStyle = '#0f172a';
      bctx.fillRect(sx - 3, sy - 1.8, 6, 3.8);
      bctx.fillStyle = '#fef3c7';
      bctx.beginPath(); bctx.arc(sx, sy + 0.1, 1.3, 0, TAU); bctx.fill();
    }

    // Taxi Passenger Pickup / Dropoff Marker on Big Map
    const taxiMarker = resolveTaxiMarker(c);
    if (taxiMarker && Number.isFinite(taxiMarker.x) && Number.isFinite(taxiMarker.z)) {
      const sx = bmx(taxiMarker.x), sy = bmz(taxiMarker.z);
      const isDrop = taxiMarker.kind === 'dropoff';
      const tp = 1 + Math.sin(nowT * 5.2) * 0.22;
      bctx.fillStyle = isDrop ? 'rgba(255, 213, 74, 0.34)' : 'rgba(52, 211, 153, 0.34)';
      bctx.beginPath(); bctx.arc(sx, sy, 14 * tp, 0, TAU); bctx.fill();
      bctx.fillStyle = isDrop ? '#ffd54a' : '#34d399';
      bctx.strokeStyle = isDrop ? '#422006' : '#052e16';
      bctx.lineWidth = 2;
      bctx.beginPath(); bctx.arc(sx, sy, 7.5, 0, TAU); bctx.fill(); bctx.stroke();
      bctx.font = '9px system-ui, "Segoe UI Emoji", sans-serif';
      bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillText(isDrop ? '🏁' : '🚕', sx, sy + 0.5);
    }

    // Nearby vehicles & Flashing Police Cruisers
    const flash = Math.floor(nowT * 5) % 2 === 0;
    const vehs = c.vehicles || [];
    for (let i = 0; i < vehs.length; i++) {
      const ov = vehs[i];
      if (!ov || Math.abs(ov.x) > 1e6) continue;
      const sx = bmx(ov.x), sy = bmz(ov.z);
      if (sx < -10 || sx > st.W + 10 || sy < -10 || sy > st.H + 10) continue;
      if (ov.type === 'police') {
        bctx.fillStyle = flash ? 'rgba(239,68,68,0.4)' : 'rgba(59,130,246,0.4)';
        bctx.beginPath(); bctx.arc(sx, sy, 9, 0, TAU); bctx.fill();
        bctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
        bctx.beginPath(); bctx.arc(sx, sy, 4, 0, TAU); bctx.fill();
      } else if (ov.owner || ov.type === 'plane' || ov.type === 'heli' || ov.type === 'train') {
        bctx.fillStyle = ov.type === 'plane' || ov.type === 'heli' ? '#38bdf8' : ov.type === 'train' ? '#e2e8f0' : '#fbbf24';
        bctx.beginPath(); bctx.arc(sx, sy, 3.2, 0, TAU); bctx.fill();
      } else {
        bctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        bctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
      }
    }

    // Flashing chasing cops
    const cops = c.cops || [];
    for (let i = 0; i < cops.length; i++) {
      const cp = cops[i];
      if (!cp || cp.state === 'dead') continue;
      const sx = bmx(cp.x), sy = bmz(cp.z);
      bctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
      bctx.beginPath(); bctx.arc(sx, sy, 4, 0, TAU); bctx.fill();
    }

    // Glowing Cyan GPS Route Polyline
    if (gpsState.active && gpsState.route && gpsState.route.length >= 2) {
      const rp = gpsState.route;
      bctx.lineCap = 'round';
      bctx.lineJoin = 'round';
      bctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      bctx.lineWidth = 8;
      bctx.beginPath();
      bctx.moveTo(bmx(rp[0].x), bmz(rp[0].z));
      for (let i = 1; i < rp.length; i++) bctx.lineTo(bmx(rp[i].x), bmz(rp[i].z));
      bctx.stroke();

      bctx.strokeStyle = '#22d3ee';
      bctx.lineWidth = 3;
      if (!gpsState.connected) bctx.setLineDash([7, 5]);
      bctx.beginPath();
      bctx.moveTo(bmx(rp[0].x), bmz(rp[0].z));
      for (let i = 1; i < rp.length; i++) bctx.lineTo(bmx(rp[i].x), bmz(rp[i].z));
      bctx.stroke();
      bctx.setLineDash([]);

      // Target Pin
      const tx = bmx(gpsState.x), ty = bmz(gpsState.z);
      const pulse = 1 + Math.sin(nowT * 4.5) * 0.22;
      bctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      bctx.beginPath(); bctx.arc(tx, ty, 13 * pulse, 0, TAU); bctx.fill();
      bctx.fillStyle = '#22d3ee';
      bctx.strokeStyle = '#083344';
      bctx.lineWidth = 2;
      bctx.beginPath(); bctx.arc(tx, ty, 6, 0, TAU); bctx.fill(); bctx.stroke();
    }

    // Landmark Icons & Labels
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.lineJoin = 'round';
    const lds = c.LANDMARK_DOTS || [];
    bctx.font = '600 10px system-ui, sans-serif';
    bctx.lineWidth = 3;
    bctx.strokeStyle = 'rgba(8, 12, 18, 0.85)';
    for (let i = 0; i < lds.length; i++) {
      const l = lds[i];
      const sx = bmx(l.x), sy = bmz(l.z);
      bctx.fillStyle = l.color || '#ffd54a';
      bctx.beginPath(); bctx.arc(sx, sy, 3.2, 0, TAU); bctx.fill();
      bctx.strokeText(l.name, sx, sy - 9);
      bctx.fillStyle = '#fef3c7';
      bctx.fillText(l.name, sx, sy - 9);
    }

    // District Labels
    const distr = c.DISTR || [];
    bctx.font = '800 11px system-ui, sans-serif';
    bctx.lineWidth = 3.5;
    bctx.strokeStyle = 'rgba(6, 9, 14, 0.88)';
    bctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (let i = 0; i < distr.length; i++) {
      const m = distr[i];
      const sx = bmx(m.x), sy = bmz(m.z);
      const txt = m.n.toUpperCase();
      bctx.strokeText(txt, sx, sy);
      bctx.fillText(txt, sx, sy);
    }

    // Active Mission Beacon
    if (c.beacon && c.beacon.visible) {
      const bx = bmx(c.beacon.position.x), by = bmz(c.beacon.position.z);
      const pulse = 1 + Math.sin(nowT * 4) * 0.2;
      bctx.strokeStyle = 'rgba(255, 213, 74, 0.5)';
      bctx.lineWidth = 2;
      bctx.beginPath(); bctx.arc(bx, by, 16 * pulse, 0, TAU); bctx.stroke();
      bctx.fillStyle = '#ffd54a';
      bctx.strokeStyle = '#0f172a';
      bctx.lineWidth = 2;
      bctx.beginPath(); bctx.arc(bx, by, 6.5, 0, TAU); bctx.fill(); bctx.stroke();
    }

    // Player Heading Arrow
    if (c.player) {
      const px = c.player.veh ? c.player.veh.x : c.player.x;
      const pz = c.player.veh ? c.player.veh.z : c.player.z;
      const h = c.player.veh ? c.player.veh.h : c.player.h;
      const sx = bmx(px), sy = bmz(pz);
      bctx.save();
      bctx.translate(sx, sy);
      bctx.rotate(Math.PI - (h || 0));
      // Soft heading cone
      bctx.fillStyle = 'rgba(255, 213, 74, 0.16)';
      bctx.beginPath(); bctx.moveTo(0, 0); bctx.arc(0, 0, 26, -Math.PI * 0.72, -Math.PI * 0.28); bctx.closePath(); bctx.fill();
      // Crisp arrow
      bctx.fillStyle = '#ffffff';
      bctx.strokeStyle = '#0f172a';
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.moveTo(0, -11);
      bctx.lineTo(7.5, 8.5);
      bctx.lineTo(0, 4.5);
      bctx.lineTo(-7.5, 8.5);
      bctx.closePath();
      bctx.fill();
      bctx.stroke();
      bctx.restore();
    }

    updateBmToolbar(c);
  }

  function snapToRoad(wx, wz, ctx) {
    if (ctx && typeof ctx.nearestSeg === 'function') {
      const r = ctx.nearestSeg(wx, wz, 400, 8);
      if (r) return { x: r.px, z: r.pz };
    }
    if (roadGraph.built) {
      const id = findNearestNode(wx, wz);
      if (id >= 0) return { x: roadGraph.nx[id], z: roadGraph.nz[id] };
    }
    return { x: wx, z: wz };
  }

  function teleportToPoint(wx, wz, ctx) {
    const c = ctx || lastMapCtx || {};
    const q = snapToRoad(wx, wz, c);
    if (c.player) {
      if (c.player.veh) {
        c.player.veh.x = q.x;
        c.player.veh.z = q.z;
        c.player.veh.speed = 0;
      } else {
        c.player.x = q.x;
        c.player.z = q.z;
      }
    }
    const name = typeof c.districtAt === 'function' ? c.districtAt(q.x, q.z) : 'Ankara';
    if (typeof c.toast === 'function') c.toast('📍 ' + name + ' bölgesine ışınlandın', 2500);
    if (typeof c.onCloseBig === 'function') c.onCloseBig();
    else if (typeof c.toggleBig === 'function') c.toggleBig();
  }

  function attachBigMapHandlers(opts) {
    if (opts) lastMapCtx = opts;
    if (bmBound) return;
    const bm = $('bm');
    if (!bm) return;
    bmBound = true;

    bm.addEventListener('click', (e) => {
      const c = lastMapCtx || {};
      const r = bm.getBoundingClientRect();
      const mx = ((e.clientX - r.left) * bm.width) / r.width;
      const my = ((e.clientY - r.top) * bm.height) / r.height;
      const st = bmLayoutState;
      const wx = st.RX0 + (mx - st.ox) / st.sc;
      const wz = st.RZ0 + (my - st.oy) / st.sc;
      if (wx < st.RX0 || wx > st.RX1 || wz < st.RZ0 || wz > st.RZ1) return;

      const snapped = snapToRoad(wx, wz, c);
      const label = typeof c.districtAt === 'function' ? c.districtAt(snapped.x, snapped.z) : 'Seçili Nokta';
      bmSelected = { x: snapped.x, z: snapped.z, label };

      if (e.shiftKey) {
        teleportToPoint(snapped.x, snapped.z, c);
        return;
      }

      const px = c.player ? (c.player.veh ? c.player.veh.x : c.player.x) : 0;
      const pz = c.player ? (c.player.veh ? c.player.veh.z : c.player.z) : 0;
      setGPSWaypoint(snapped.x, snapped.z, label, { x: px, z: pz }, c.OVERVIEW);
      if (typeof c.toast === 'function') c.toast('🧭 GPS rotası oluşturuldu: ' + label + ' (' + fmtDist(gpsState.distance) + ')', 2600);
      drawBigEnhanced(c);
    });

    bm.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      bmZoom = clamp(bmZoom * factor, 1.0, 5.0);
      if (bmZoom <= 1.01) { bmPanX = 0; bmPanZ = 0; }
      drawBigEnhanced(lastMapCtx);
    }, { passive: false });

    const tpBtn = $('bmTeleportBtn');
    if (tpBtn) {
      tpBtn.addEventListener('click', () => {
        const target = gpsState.active ? { x: gpsState.x, z: gpsState.z } : bmSelected;
        if (target) teleportToPoint(target.x, target.z, lastMapCtx);
      });
    }
    const clearBtn = $('bmClearBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        clearGPSWaypoint();
        drawBigEnhanced(lastMapCtx);
      });
    }
    const closeBtn = $('bmCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        const c = lastMapCtx || {};
        if (typeof c.onCloseBig === 'function') c.onCloseBig();
        else if (typeof c.toggleBig === 'function') c.toggleBig();
      });
    }
  }

  /* ================= 6. MODERN AAA DARK MENU CONTROLLER ================= */
  function setMenuTab(tabId) {
    activeMenuTab = tabId;
    const tabs = document.querySelectorAll('#menuTabs .mtab');
    tabs.forEach((b) => {
      const on = b.dataset.tab === tabId;
      b.classList.toggle('active', on);
    });
    const panels = document.querySelectorAll('#menuPanels .mpanel');
    panels.forEach((p) => {
      p.classList.toggle('hidden', p.dataset.panel !== tabId);
    });
    if (tabId === 'missions') renderMissionsPanel(menuOptsRef);
    if (tabId === 'settings') renderSettingsPanel(menuOptsRef);
    if (tabId === 'controls') renderControlsPanel(menuOptsRef);
    if (tabId === 'play') renderContinueBanner(menuOptsRef);
  }

  function renderContinueBanner(opts) {
    const sm = getSaveManager();
    const wrap = $('btnContinueWrap');
    const summaryEl = $('continueMeta');
    const playTabSummary = $('playSaveCard');
    const save = sm ? sm.load() : null;

    if (wrap) wrap.classList.toggle('hidden', !save);
    if (!save) {
      if (playTabSummary) playTabSummary.innerHTML = '<div class="empty-save">Henüz kayıtlı bir ilerleme yok. Karakterini seçerek Ankara’da maceraya başla!</div>';
      return;
    }
    const c = opts || {};
    const chars = c.CHARS || (window.__ankara && window.__ankara.CHARS) || [];
    const ch = chars[save.charIndex] || chars[0] || { name: 'Oyuncu', icon: '🧑' };
    const weatherIdx = WEATHER_IDS.indexOf(save.weather);
    const wLabel = weatherIdx >= 0 ? (WEATHER_ICONS[weatherIdx] + ' ' + WEATHER_NAMES[weatherIdx]) : '☀ Açık';
    const meta = ch.icon + ' ' + ch.name + ' • ' + save.money.toLocaleString('tr-TR') + ' ₺ • ' + wLabel + ' • ' + fmtTime(save.time) + ' • ' + save.discoveredDistricts.length + ' bölge';
    if (summaryEl) summaryEl.textContent = meta;
    if (playTabSummary) {
      playTabSummary.innerHTML =
        '<div class="save-hero-row">' +
          '<div class="save-hero-info">' +
            '<div class="save-kicker">SON KAYIT</div>' +
            '<div class="save-title">' + ch.icon + ' ' + ch.name + ' ile Ankara’ya dön</div>' +
            '<div class="save-sub">' + save.money.toLocaleString('tr-TR') + ' ₺ &nbsp;•&nbsp; ' + wLabel + ' &nbsp;•&nbsp; ' + fmtTime(save.time) + '</div>' +
            '<div class="save-badges">' +
              '<span>📖 ' + save.completedStory.length + ' hikâye</span>' +
              '<span>⭐ ' + save.completedSide.length + '/8 ek görev</span>' +
              '<span>🗺 ' + save.discoveredDistricts.length + ' keşfedilen bölge</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn-gold btn-lg" id="btnContinueHero">▶ Oyuna Devam Et</button>' +
        '</div>';
      const bh = $('btnContinueHero');
      if (bh) bh.addEventListener('click', () => triggerContinue(opts));
    }
  }

  function triggerContinue(opts) {
    const sm = getSaveManager();
    const save = sm ? sm.load() : null;
    if (!save) return;
    const c = opts || {};
    if (typeof c.onContinue === 'function') c.onContinue(save);
    else if (window.__ankara && typeof window.__ankara.start === 'function') {
      window.__ankara.start(save.charIndex);
    }
  }

  function renderGaragePanel(opts) {
    const wrap = $('garageGrid');
    const colorRow = $('garageColors');
    if (!wrap) return;
    const wv3 = window.AnkaraModules && window.AnkaraModules.WorldV3;
    const econ = wv3 && wv3.GarageEconomy;
    const G = (window.__ankara && window.__ankara.G) || { money: 0 };
    const playerRef = (opts && opts.player) || (window.__ankara && window.__ankara.player);

    if (colorRow) {
      colorRow.innerHTML = '';
      GARAGE_COLORS.forEach((col) => {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'swatch' + (selectedGarageColor === col.hex ? ' active' : '');
        sw.style.background = '#' + col.hex.toString(16).padStart(6, '0');
        sw.title = col.name;
        sw.addEventListener('click', () => {
          selectedGarageColor = col.hex;
          colorRow.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
          sw.classList.add('active');
        });
        colorRow.appendChild(sw);
      });
      if (econ) {
        const bal = document.createElement('span');
        bal.style.cssText = 'margin-left:auto;font-weight:800;color:#34d399;font-size:13.5px';
        bal.textContent = '💰 Bakiye: ' + (G.money || 0).toLocaleString('tr-TR') + ' ₺';
        colorRow.appendChild(bal);
        if (!econ.load().freeUnlockAll) {
          const uAll = document.createElement('button');
          uAll.type = 'button';
          uAll.className = 'pill-btn';
          uAll.textContent = '🔓 Serbest Mod (Tümünü Aç)';
          uAll.addEventListener('click', () => { econ.unlockAllFree(); renderGaragePanel(opts); });
          colorRow.appendChild(uAll);
        }
      }
    }
    wrap.innerHTML = '';
    GARAGE_VEHICLES.forEach((veh) => {
      const card = document.createElement('div');
      card.className = 'gcard';
      const hex = '#' + veh.color.toString(16).padStart(6, '0');
      const owned = !econ || econ.isOwned(veh.type);
      const price = econ ? econ.getPrice(veh.type) : 0;
      card.innerHTML =
        '<div class="ghead"><div class="gic" style="background:' + hex + '22;border-color:' + hex + '66">' + veh.icon + '</div>' +
        '<div><div class="gnm">' + veh.name + '</div><div class="gtag">' + (owned ? (veh.customizable ? 'Sahip • Kişisel' : 'Sahip • Hizmet') : '🔒 ' + price.toLocaleString('tr-TR') + ' ₺') + '</div></div></div>' +
        '<div class="gdesc">' + veh.desc + '</div>' +
        '<div class="gstats">' +
          '<div><span>Hız</span><div class="sbar"><i style="width:' + veh.speed + '%"></i></div></div>' +
          '<div><span>İvme</span><div class="sbar"><i style="width:' + veh.acc + '%"></i></div></div>' +
          '<div><span>Yol Tutuş</span><div class="sbar"><i style="width:' + veh.hand + '%"></i></div></div>' +
        '</div>';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = owned ? 'btn-gold btn-sm' : 'btn-ghost btn-sm';
      btn.textContent = owned ? 'Seç & Doğur' : ('Satın Al • ' + price.toLocaleString('tr-TR') + ' ₺');
      btn.addEventListener('click', () => {
        const c = opts || {};
        if (!owned && econ) {
          const res = econ.buyVehicle(veh.type, G);
          if (!res.ok) {
            btn.textContent = 'Yetersiz Bakiye (' + price.toLocaleString('tr-TR') + ' ₺)';
            setTimeout(() => renderGaragePanel(opts), 1400);
            return;
          }
          renderGaragePanel(opts);
          return;
        }
        const col = veh.customizable ? selectedGarageColor : veh.color;
        if (typeof c.onSpawnVehicle === 'function') c.onSpawnVehicle(veh.type, col);
        else {
          const ev = new CustomEvent('ankara:spawn-vehicle', { detail: { type: veh.type, color: col } });
          window.dispatchEvent(ev);
        }
      });
      card.appendChild(btn);
      wrap.appendChild(card);
    });

    // v3.0 Performance Upgrades & Wardrobe sections below vehicle grid
    if (wv3 && econ) {
      let extraBox = $('garageV3Extra');
      if (!extraBox) {
        extraBox = document.createElement('div');
        extraBox.id = 'garageV3Extra';
        extraBox.style.cssText = 'margin-top:18px;display:flex;flex-direction:column;gap:16px';
        wrap.parentNode.appendChild(extraBox);
      }
      extraBox.innerHTML = '';

      // Upgrades row
      const uSec = document.createElement('div');
      uSec.innerHTML = '<div class="mcol-title" style="margin-bottom:8px">🔧 Performans Modifiye (Tüm Araçlara Uygulanır)</div>';
      const uGrid = document.createElement('div');
      uGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px';
      (wv3.UPGRADE_DEFS || []).forEach((u) => {
        const lv = econ.getUpgradeLevel(u.id);
        const maxed = lv >= 3;
        const price = maxed ? 0 : u.prices[lv];
        const uc = document.createElement('div');
        uc.className = 'gcard';
        uc.innerHTML =
          '<div class="ghead"><div class="gic">' + u.icon + '</div><div><div class="gnm">' + u.name + '</div><div class="gtag">Seviye ' + lv + ' / 3</div></div></div>' +
          '<div class="gdesc" style="min-height:28px">' + u.desc + '</div>' +
          '<div class="sbar"><i style="width:' + Math.round((lv / 3) * 100) + '%"></i></div>';
        const ub = document.createElement('button');
        ub.type = 'button';
        ub.className = maxed ? 'btn-ghost btn-sm' : 'btn-gold btn-sm';
        ub.disabled = maxed;
        ub.textContent = maxed ? '✅ Maksimum Seviye' : ('Yükselt Lv ' + (lv + 1) + ' • ' + price + ' ₺');
        ub.addEventListener('click', () => {
          const r = econ.buyUpgrade(u.id, G);
          if (!r.ok && !r.maxed) { ub.textContent = 'Yetersiz Bakiye (' + price + ' ₺)'; setTimeout(() => renderGaragePanel(opts), 1400); return; }
          renderGaragePanel(opts);
        });
        uc.appendChild(ub);
        uGrid.appendChild(uc);
      });
      uSec.appendChild(uGrid);
      extraBox.appendChild(uSec);

      // Wardrobe row
      const wSec = document.createElement('div');
      wSec.innerHTML = '<div class="mcol-title" style="margin-bottom:8px">👕 Kıyafet & Ankara Stili</div>';
      const wRow = document.createElement('div');
      wRow.className = 'pill-grid';
      const curOut = econ.load().outfit || 'default';
      (wv3.OUTFITS || []).forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'seg-btn' + (curOut === o.id ? ' active' : '');
        b.textContent = o.icon + ' ' + o.name;
        b.addEventListener('click', () => {
          econ.applyOutfit(playerRef, o.id);
          renderGaragePanel(opts);
        });
        wRow.appendChild(b);
      });
      wSec.appendChild(wRow);
      extraBox.appendChild(wSec);
    }
  }

  function renderMissionsPanel(opts) {
    const storyWrap = $('storyMissionsList');
    const sideWrap = $('sideMissionsList');
    const c = opts || {};
    const sm = getSaveManager();
    const save = sm ? sm.load() : null;
    const doneStory = new Set((save && save.completedStory) || []);
    const doneSide = new Set((save && save.completedSide) || []);

    if (storyWrap) {
      storyWrap.innerHTML = '';
      const chars = c.CHARS || (window.__ankara && window.__ankara.CHARS) || [];
      const activeChar = (c.player && c.player.ch) || (window.__ankara && window.__ankara.player && window.__ankara.player.ch) || (save ? chars[save.charIndex] : chars[0]);
      const charIdx = activeChar ? chars.indexOf(activeChar) : 0;
      const ms = (activeChar && activeChar.missions) || [];
      if (!ms.length) {
        storyWrap.innerHTML = '<div class="empty-save">Hikâye görevlerini görmek için önce bir karakter seç.</div>';
      } else {
        ms.forEach((m, i) => {
          const done = doneStory.has(m.id || m.title);
          const row = document.createElement('div');
          row.className = 'mcard' + (done ? ' done' : '');
          row.innerHTML =
            '<div class="mcard-main">' +
              '<div class="mcard-top"><span class="mcard-type">Hikâye</span><span class="mcard-reward">+' + m.reward + ' ₺</span></div>' +
              '<div class="mcard-title">' + (done ? '✅ ' : '') + m.title + '</div>' +
              '<div class="mcard-desc">' + m.steps.length + ' aşama • ' + (activeChar ? activeChar.name : '') + '</div>' +
            '</div>';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-ghost btn-sm';
          btn.textContent = 'Başlat';
          btn.addEventListener('click', () => {
            if (typeof c.onStartStory === 'function') c.onStartStory(Math.max(0, charIdx), i);
            else if (window.__ankara && typeof window.__ankara.start === 'function') window.__ankara.start(Math.max(0, charIdx));
          });
          row.appendChild(btn);
          storyWrap.appendChild(row);
        });
      }
    }

    if (sideWrap) {
      sideWrap.innerHTML = '';
      const gp = getGameplay();
      const sideList = (c.sideMissions) || (gp && gp.SIDE_MISSIONS) || [];
      sideList.forEach((m, i) => {
        const done = doneSide.has(m.id);
        const row = document.createElement('div');
        row.className = 'mcard side' + (done ? ' done' : '');
        row.innerHTML =
          '<div class="mcard-main">' +
            '<div class="mcard-top">' +
              '<span class="mcard-type">' + m.icon + ' ' + m.type + (m.timed ? ' • ⏱ Zamanlı' : '') + '</span>' +
              '<span class="mcard-reward">+' + m.reward + ' ₺</span>' +
            '</div>' +
            '<div class="mcard-title">' + (done ? '✅ ' : '') + m.title + '</div>' +
            '<div class="mcard-desc">' + m.desc + '</div>' +
          '</div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-gold btn-sm';
        btn.textContent = 'Başlat';
        btn.addEventListener('click', () => {
          if (typeof c.onStartSide === 'function') c.onStartSide(i, m);
          else if (gp && typeof gp.startSideMission === 'function') gp.startSideMission(i);
        });
        row.appendChild(btn);
        sideWrap.appendChild(row);
      });

      // v3.0 Ankara Street Races
      const wv3 = window.AnkaraModules && window.AnkaraModules.WorldV3;
      if (wv3 && wv3.STREET_RACES) {
        const rHead = document.createElement('div');
        rHead.className = 'mcol-title';
        rHead.style.marginTop = '12px';
        rHead.textContent = '🏁 Ankara Sokak Yarışları (AI Rakip + Ödül)';
        sideWrap.appendChild(rHead);
        const won = new Set((wv3.GarageEconomy && wv3.GarageEconomy.load().racesWon) || []);
        wv3.STREET_RACES.forEach((rc) => {
          const isWon = won.has(rc.id);
          const row = document.createElement('div');
          row.className = 'mcard side' + (isWon ? ' done' : '');
          row.innerHTML =
            '<div class="mcard-main">' +
              '<div class="mcard-top"><span class="mcard-type">🏁 Sokak Yarışı • ⏱ ' + rc.limit + ' sn</span><span class="mcard-reward">+' + rc.reward + ' ₺</span></div>' +
              '<div class="mcard-title">' + (isWon ? '🏆 ' : '') + rc.name + '</div>' +
              '<div class="mcard-desc">' + rc.desc + '</div>' +
            '</div>';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-gold btn-sm';
          btn.textContent = 'Yarışa Başla';
          btn.addEventListener('click', () => {
            if (typeof c.onStartRace === 'function') c.onStartRace(rc.id);
            else if (window.__ankara && window.__ankara.startRace) window.__ankara.startRace(rc.id);
          });
          row.appendChild(btn);
          sideWrap.appendChild(row);
        });
      }
    }
  }

  function renderMapTabPanel(opts) {
    const quickWrap = $('mapQuickJumps');
    if (quickWrap && !quickWrap.dataset.ready) {
      quickWrap.dataset.ready = '1';
      quickWrap.innerHTML = '';
      QUICK_SPOTS.forEach((sp) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn';
        btn.textContent = '📍 ' + sp.name;
        btn.addEventListener('click', () => {
          const c = opts || {};
          const pt = defaultLL(sp.lat, sp.lon);
          if (typeof c.onJumpToSpot === 'function') c.onJumpToSpot(pt.x, pt.z, sp.name);
          else {
            setGPSWaypoint(pt.x, pt.z, sp.name, c.player ? { x: c.player.x, z: c.player.z } : { x: 0, z: 0 }, c.OVERVIEW);
            if (typeof c.onOpenMap === 'function') c.onOpenMap();
            else if (window.__ankara && typeof window.__ankara.toggleBig === 'function') window.__ankara.toggleBig();
          }
        });
        quickWrap.appendChild(btn);
      });
    }
    const openBtn = $('btnOpenBigMap');
    if (openBtn && !openBtn.dataset.ready) {
      openBtn.dataset.ready = '1';
      openBtn.addEventListener('click', () => {
        const c = opts || {};
        if (typeof c.onOpenMap === 'function') c.onOpenMap();
        else if (window.__ankara && typeof window.__ankara.toggleBig === 'function') window.__ankara.toggleBig();
      });
    }
  }

  function renderSettingsPanel(opts) {
    const wrap = $('settingsContent');
    if (!wrap) return;
    const sm = getSaveManager();
    const cur = sm ? sm.getSettings() : { graphicsQuality: 2, volumes: { master: 0.78, radio: 0.45, sfx: 0.75 }, trafficDensity: 1, pedDensity: 1, weather: 'clear', tod: 10.2 };
    const c = opts || {};
    const updateSetting = (partial) => {
      const next = sm ? sm.saveSettings(partial) : Object.assign({}, cur, partial);
      if (typeof c.onSettingChange === 'function') c.onSettingChange(next, partial);
      if (partial.graphicsQuality !== undefined && window.__ankara && typeof window.__ankara.setQ === 'function') {
        window.__ankara.setQ(partial.graphicsQuality);
      }
      if (partial.tod !== undefined && window.__ankara && typeof window.__ankara.setTime === 'function') {
        window.__ankara.setTime(partial.tod);
      }
      if (partial.weather !== undefined && typeof c.onWeatherChange === 'function') {
        c.onWeatherChange(partial.weather);
      }
    };

    wrap.innerHTML = '';

    // 1. Graphics Quality (4-tier)
    const gGroup = makeSettingGroup('Grafik Kalitesi');
    const qRow = document.createElement('div');
    qRow.className = 'seg-row';
    QUALITY_NAMES.forEach((lbl, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (cur.graphicsQuality === idx ? ' active' : '');
      b.textContent = lbl;
      b.addEventListener('click', () => {
        qRow.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        updateSetting({ graphicsQuality: idx });
      });
      qRow.appendChild(b);
    });
    gGroup.appendChild(qRow);
    wrap.appendChild(gGroup);

    // 2. Weather (5 states)
    const wGroup = makeSettingGroup('Hava Durumu');
    const wRow = document.createElement('div');
    wRow.className = 'seg-row wrap';
    WEATHER_IDS.forEach((wid, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (cur.weather === wid ? ' active' : '');
      b.textContent = WEATHER_ICONS[idx] + ' ' + WEATHER_NAMES[idx];
      b.addEventListener('click', () => {
        wRow.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        updateSetting({ weather: wid });
      });
      wRow.appendChild(b);
    });
    wGroup.appendChild(wRow);
    wrap.appendChild(wGroup);

    // 3. Time of Day
    const tGroup = makeSettingGroup('Saat Seçici');
    tGroup.appendChild(makeSlider('Günün Saati', 0, 23.75, 0.25, cur.tod, (v) => fmtTime(v), (v) => updateSetting({ tod: v })));
    const presets = document.createElement('div');
    presets.className = 'seg-row wrap';
    [['🌅 Sabah', 7.5], ['☀ Öğle', 12.5], ['🌇 Gün Batımı', 19.0], ['🌙 Gece', 23.0]].forEach(([lbl, hr]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill-btn';
      b.textContent = lbl;
      b.addEventListener('click', () => { updateSetting({ tod: hr }); renderSettingsPanel(opts); });
      presets.appendChild(b);
    });
    tGroup.appendChild(presets);
    wrap.appendChild(tGroup);

    // 4. Audio Volumes
    const aGroup = makeSettingGroup('Ses Düzeyleri');
    aGroup.appendChild(makeSlider('Ana Ses (Master)', 0, 1, 0.01, cur.volumes.master, (v) => Math.round(v * 100) + '%', (v) => updateSetting({ volumes: { master: v } })));
    aGroup.appendChild(makeSlider('Radyo', 0, 1, 0.01, cur.volumes.radio, (v) => Math.round(v * 100) + '%', (v) => updateSetting({ volumes: { radio: v } })));
    aGroup.appendChild(makeSlider('Efektler & Ortam (SFX)', 0, 1, 0.01, cur.volumes.sfx, (v) => Math.round(v * 100) + '%', (v) => updateSetting({ volumes: { sfx: v } })));
    wrap.appendChild(aGroup);

    // 5. Density
    const dGroup = makeSettingGroup('Trafik & NPC Yoğunluğu');
    dGroup.appendChild(makeSlider('Trafik Yoğunluğu', 0.25, 1.5, 0.05, cur.trafficDensity, (v) => Math.round(v * 100) + '%', (v) => updateSetting({ trafficDensity: v })));
    dGroup.appendChild(makeSlider('Yaya (NPC) Yoğunluğu', 0.25, 1.5, 0.05, cur.pedDensity, (v) => Math.round(v * 100) + '%', (v) => updateSetting({ pedDensity: v })));
    wrap.appendChild(dGroup);

    // 5.5 v3.0 WorldTech Engine Toggles (DEM Hills + Adaptive Resolution DRS)
    const wt = window.AnkaraModules && window.AnkaraModules.WorldTech;
    if (wt) {
      const eGroup = makeSettingGroup('v3.0 Motor & Dünya');
      const eRow = document.createElement('div');
      eRow.className = 'seg-row wrap';

      const demBtn = document.createElement('button');
      demBtn.type = 'button';
      demBtn.className = 'seg-btn' + (wt.DEM && wt.DEM.enabled ? ' active' : '');
      demBtn.textContent = '⛰️ Ankara Tepeleri (DEM): ' + (wt.DEM && wt.DEM.enabled ? 'AÇIK' : 'KAPALI');
      demBtn.addEventListener('click', () => {
        if (typeof c.onToggleDEM === 'function') c.onToggleDEM(!wt.DEM.enabled);
        else wt.DEM.setEnabled(!wt.DEM.enabled);
        renderSettingsPanel(opts);
      });
      eRow.appendChild(demBtn);

      const drsBtn = document.createElement('button');
      drsBtn.type = 'button';
      drsBtn.className = 'seg-btn' + (wt.PerformanceManager && wt.PerformanceManager.enabled ? ' active' : '');
      drsBtn.textContent = '⚡ Adaptif Çözünürlük (DRS): ' + (wt.PerformanceManager && wt.PerformanceManager.enabled ? 'AÇIK' : 'KAPALI');
      drsBtn.addEventListener('click', () => {
        wt.PerformanceManager.setEnabled(!wt.PerformanceManager.enabled);
        renderSettingsPanel(opts);
      });
      eRow.appendChild(drsBtn);

      eGroup.appendChild(eRow);
      wrap.appendChild(eGroup);
    }

    // 6. Save actions
    const sGroup = makeSettingGroup('Kayıt Yönetimi');
    const sRow = document.createElement('div');
    sRow.className = 'seg-row wrap';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-gold btn-sm';
    saveBtn.textContent = '💾 Şimdi Kaydet';
    saveBtn.addEventListener('click', () => {
      if (typeof c.onSave === 'function') c.onSave();
      else if (sm) sm.save(c);
      renderContinueBanner(opts);
    });
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn-danger btn-sm';
    clearBtn.textContent = '🗑 Kaydı Sıfırla';
    clearBtn.addEventListener('click', () => {
      if (sm) sm.clear(false);
      renderContinueBanner(opts);
      renderMissionsPanel(opts);
    });
    sRow.appendChild(saveBtn);
    sRow.appendChild(clearBtn);
    sGroup.appendChild(sRow);
    wrap.appendChild(sGroup);
  }

  function makeSettingGroup(title) {
    const g = document.createElement('div');
    g.className = 'sgroup';
    const h = document.createElement('div');
    h.className = 'sgroup-title';
    h.textContent = title;
    g.appendChild(h);
    return g;
  }

  function makeSlider(label, min, max, step, val, fmt, onChange) {
    const row = document.createElement('div');
    row.className = 'slider-row';
    const top = document.createElement('div');
    top.className = 'slider-top';
    const l = document.createElement('span'); l.textContent = label;
    const vEl = document.createElement('span'); vEl.className = 'slider-val'; vEl.textContent = fmt(val);
    top.appendChild(l); top.appendChild(vEl);
    const inp = document.createElement('input');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val;
    inp.addEventListener('input', () => {
      const nv = parseFloat(inp.value);
      vEl.textContent = fmt(nv);
      onChange(nv);
    });
    row.appendChild(top);
    row.appendChild(inp);
    return row;
  }

  function renderControlsPanel(opts) {
    const wrap = $('controlsGrid');
    if (!wrap) return;
    const sm = getSaveManager();
    const cur = sm ? sm.getSettings() : { keybinds: {} };
    const kb = cur.keybinds || {};
    wrap.innerHTML = '';

    // Static movement info row
    const moveRow = document.createElement('div');
    moveRow.className = 'ctrl-row static';
    moveRow.innerHTML = '<span class="ctrl-lbl">Hareket / Sürüş</span><span class="ctrl-key-fixed"><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></span>';
    wrap.appendChild(moveRow);
    const sprintRow = document.createElement('div');
    sprintRow.className = 'ctrl-row static';
    sprintRow.innerHTML = '<span class="ctrl-lbl">Koş / Nitro</span><span class="ctrl-key-fixed"><kbd>Shift</kbd></span>';
    wrap.appendChild(sprintRow);

    CONTROL_LABELS.forEach((item) => {
      const code = kb[item.id] || item.fallback;
      const row = document.createElement('div');
      row.className = 'ctrl-row';
      const lbl = document.createElement('span');
      lbl.className = 'ctrl-lbl';
      lbl.textContent = item.label;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctrl-bind' + (rebindingAction === item.id ? ' listening' : '');
      btn.textContent = rebindingAction === item.id ? 'Tuşa bas…' : formatKeyCode(code);
      btn.addEventListener('click', () => {
        rebindingAction = item.id;
        renderControlsPanel(opts);
      });
      row.appendChild(lbl);
      row.appendChild(btn);
      wrap.appendChild(row);
    });

    const resetBtn = $('btnResetKeys');
    if (resetBtn && !resetBtn.dataset.ready) {
      resetBtn.dataset.ready = '1';
      resetBtn.addEventListener('click', () => {
        const gp = getGameplay();
        const def = (gp && gp.DEFAULT_KEYBINDS) || {};
        if (sm) sm.saveSettings({ keybinds: def });
        rebindingAction = null;
        if (opts && typeof opts.onKeybindChange === 'function') opts.onKeybindChange(def);
        renderControlsPanel(opts);
      });
    }
  }

  function handleRebindKey(e) {
    if (!rebindingAction) return false;
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') {
      rebindingAction = null;
      renderControlsPanel(menuOptsRef);
      return true;
    }
    const sm = getSaveManager();
    const partial = {};
    partial[rebindingAction] = e.code;
    const updated = sm ? sm.saveSettings({ keybinds: partial }) : { keybinds: partial };
    rebindingAction = null;
    if (menuOptsRef && typeof menuOptsRef.onKeybindChange === 'function') {
      menuOptsRef.onKeybindChange(updated.keybinds);
    }
    renderControlsPanel(menuOptsRef);
    return true;
  }

  function initMenu(opts) {
    menuOptsRef = opts || menuOptsRef || {};
    if (!menuBound) {
      menuBound = true;
      document.querySelectorAll('#menuTabs .mtab').forEach((btn) => {
        btn.addEventListener('click', () => setMenuTab(btn.dataset.tab));
      });
      const contBtn = $('btnContinue');
      if (contBtn) contBtn.addEventListener('click', () => triggerContinue(menuOptsRef));
      const newGameBtn = $('btnGoChars');
      if (newGameBtn) newGameBtn.addEventListener('click', () => setMenuTab('chars'));
      const resumeBtn = $('btnResumeGame');
      if (resumeBtn) {
        resumeBtn.addEventListener('click', () => {
          if (menuOptsRef && typeof menuOptsRef.onResume === 'function') menuOptsRef.onResume();
        });
      }
      window.addEventListener('keydown', (e) => { if (rebindingAction) handleRebindKey(e); }, true);
    }

    const isPaused = !!(menuOptsRef && menuOptsRef.isPaused);
    const resumeBtn = $('btnResumeGame');
    if (resumeBtn) resumeBtn.classList.toggle('hidden', !isPaused);

    renderContinueBanner(menuOptsRef);
    renderGaragePanel(menuOptsRef);
    renderMissionsPanel(menuOptsRef);
    renderMapTabPanel(menuOptsRef);
    renderSettingsPanel(menuOptsRef);
    renderControlsPanel(menuOptsRef);

    // Default tab: show 'chars' when no save exists so all 9 characters are immediately visible,
    // or keep current tab if already selected
    if (!activeMenuTab) {
      const sm = getSaveManager();
      setMenuTab(sm && sm.hasSave() ? 'play' : 'chars');
    } else {
      setMenuTab(activeMenuTab);
    }
  }

  // Auto-init sleek tabs, loading enhancer & help pill on DOMContentLoaded
  if (typeof document !== 'undefined') {
    const autoMount = () => {
      initLoadingEnhancer();
      bindHelpOnce();
      bindPhotoHudOnce();
      if ($('menuTabs') && !menuBound) initMenu({});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
    else setTimeout(autoMount, 0);
  }

  /* ================= EXPORTS ================= */
  root.UI = {
    // Menu
    initMenu,
    setMenuTab,
    renderContinueBanner,
    renderGaragePanel,
    renderMissionsPanel,
    renderSettingsPanel,
    renderControlsPanel,
    GARAGE_VEHICLES,
    GARAGE_COLORS,
    // HUD
    updateHUD,
    drawMiniEnhanced,
    triggerFlash,
    setDeadScreen,
    showDispatch,
    showBanner,
    showDistrictBanner,
    toggleHelp,
    // Photo Mode HUD
    setPhotoModeUI,
    isPhotoModeUIOpen,
    // Radial Wheel
    openRadialWheel,
    updateRadialWheel,
    closeRadialWheel,
    isRadialWheelOpen,
    // Big Map & GPS
    buildRoadGraph,
    computeGPSRoute,
    setGPSWaypoint,
    clearGPSWaypoint,
    getGPSState: () => Object.assign({}, gpsState),
    drawBigEnhanced,
    attachBigMapHandlers,
    GAS_STATIONS: DEFAULT_GAS_STATIONS,
    QUICK_SPOTS,
  };
})();
