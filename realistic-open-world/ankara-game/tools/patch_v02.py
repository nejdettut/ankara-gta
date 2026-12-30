import re, sys
p='/home/claude/ankara-game/src/game.js'
s=open(p,encoding='utf-8').read()

def rep(old,new,count=1):
    global s
    assert s.count(old)==count, ('anchor count', s.count(old), old[:70])
    s=s.replace(old,new)

# ---- R1 sınırlar
rep("const RX0 = -1650, RX1 = 800, RZ0 = -1550, RZ1 = 1400;",
    "const RX0 = -4600, RX1 = 2500, RZ0 = -2900, RZ1 = 2900;")

# ---- R2 yeni yollar + bölgeler
rep("road('Dikmen Caddesi', -640, 250, -640, RZ1, 22);", r'''road('Dikmen Caddesi', -640, 250, -640, RZ1, 22);

/* ---- genişletilmiş şehir: ana arterler ---- */
for (const [x, n] of [[-3900, 'Sincan Bulvarı'], [-2800, 'Etimesgut Bulvarı'], [-1650, 'Batıkent Bulvarı'], [1400, 'Mamak Bulvarı']]) road(n, x, RZ0, x, RZ1, 30);
for (const [z, n] of [[-2400, 'Pursaklar Bulvarı'], [-1800, 'Keçiören Bulvarı'], [-700, 'İstanbul Yolu'], [1500, 'Konya Yolu'], [2300, 'Gölbaşı Bulvarı']]) road(n, RX0, z, RX1, z, 26);
road('Terminal Yolu', 1800, -2490, 1800, -2400, 22);
function districtGrid(name, cx, cz, hw, hd, sp) {
  let i = 1;
  for (let z = cz - hd + sp / 2; z < cz + hd; z += sp) road(name + ' ' + (i++) + '. Cadde', cx - hw, z, cx + hw, z, 14);
  i = 1;
  for (let x = cx - hw + sp / 2; x < cx + hw; x += sp) road(name + ' ' + (i++) + '. Sokak', x, cz - hd, x, cz + hd, 14);
}
districtGrid('Sincan', -3950, -450, 650, 650, 220);
districtGrid('Etimesgut', -2800, -500, 700, 700, 220);
districtGrid('Yenimahalle', -1900, -1500, 700, 600, 220);
districtGrid('Keçiören', 200, -2200, 800, 500, 220);
districtGrid('Pursaklar', 1500, -2200, 600, 300, 220);
districtGrid('Mamak', 1400, -100, 800, 800, 220);
districtGrid('Altındağ', 950, -1300, 400, 450, 220);
districtGrid('Gölbaşı', -200, 2250, 700, 300, 220);
districtGrid('Çankaya', -1000, 1200, 450, 330, 220);

const ZGROUND = { com: 0x9a9a8f, high: 0x9a9a8f, res: 0xa3a08f, old: 0x948f80, gec: 0xa6a089, low: 0xafaa8c, ind: 0x8b8e92 };
const ZONES = [ // sırayla: sonraki, öncekinin üstüne yazar
  { n: 'Yenimahalle', t: 'res', x: -1750, z: -1500, r: 900 },
  { n: 'Keçiören', t: 'res', x: 200, z: -2200, r: 900 },
  { n: 'Pursaklar', t: 'low', x: 1500, z: -2250, r: 650 },
  { n: 'Mamak', t: 'gec', x: 1400, z: -100, r: 900 },
  { n: 'Altındağ', t: 'gec', x: 800, z: -1300, r: 650 },
  { n: 'Etimesgut', t: 'res', x: -2800, z: -500, r: 900 },
  { n: 'Sincan', t: 'low', x: -3950, z: -450, r: 750 },
  { n: 'Gölbaşı', t: 'low', x: -200, z: 2250, r: 650 },
  { n: 'Çankaya', t: 'high', x: -250, z: 950, r: 650 },
  { n: 'Dikmen', t: 'res', x: -640, z: 1000, r: 450 },
  { n: 'Maltepe', t: 'high', x: -700, z: -200, r: 500 },
  { n: 'Cebeci', t: 'res', x: 420, z: -700, r: 350 },
  { n: 'Kızılay', t: 'com', x: 0, z: 0, r: 700 },
  { n: 'Sıhhiye', t: 'com', x: -250, z: -550, r: 450 },
  { n: 'Ulus', t: 'old', x: 100, z: -1050, r: 450 },
  { n: 'Kavaklıdere', t: 'com', x: 200, z: 580, r: 450 },
  { n: 'OSTİM', t: 'ind', x: -2000, z: -1050, r: 400 },
  { n: 'İvedik OSB', t: 'ind', x: -1300, z: -2150, r: 380 },
  { n: 'Sincan OSB', t: 'ind', x: -4150, z: -1150, r: 380 },
];
const MAIN = [['Çankaya', -250, 950], ['Altındağ', 700, -1300], ['Mamak', 1400, -100], ['Keçiören', 200, -2200], ['Pursaklar', 1500, -2250],
  ['Yenimahalle', -1900, -1500], ['Etimesgut', -2800, -500], ['Sincan', -3950, -450], ['Gölbaşı', -200, 2250]];
function zoneAt(x, z) { let f = null; for (const q of ZONES) if (Math.hypot(x - q.x, z - q.z) < q.r) f = q; return f; }
''')

# ---- çarpışma listesi
rep("const CELL = 80; const grid = new Map(); let stampN = 0;",
    "const CELL = 80; const grid = new Map(); let stampN = 0;\nconst LM_COLL = []; let inCity = false;")
rep("function addCollider(c) {\n  let x0, x1, z0, z1;",
    "function addCollider(c) {\n  if (!inCity) LM_COLL.push(c);\n  let x0, x1, z0, z1;")

# ---- R3 zemin
rep("new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.MeshBasicMaterial({ color: 0xbcb088 }));",
    "new T.Mesh(new T.PlaneGeometry(30000, 30000), new T.MeshBasicMaterial({ color: 0xb7ae88 }));")
rep("new T.Mesh(new T.PlaneGeometry(RX1 - RX0, RZ1 - RZ0), mat(0x9a9a8f));",
    "new T.Mesh(new T.PlaneGeometry(RX1 - RX0, RZ1 - RZ0), mat(0xb7ae88));")
rep("inner.rotation.x = -Math.PI / 2; inner.position.set((RX0 + RX1) / 2, 0, (RZ0 + RZ1) / 2); scene.add(inner);",
    r'''inner.rotation.x = -Math.PI / 2; inner.position.set((RX0 + RX1) / 2, 0, (RZ0 + RZ1) / 2); scene.add(inner);
  const dm = {};
  const dmat = (c) => dm[c] || (dm[c] = new T.MeshLambertMaterial({ color: c, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  ZONES.forEach((q, i) => {
    const m = new T.Mesh(new T.CircleGeometry(q.r, 48), dmat(ZGROUND[q.t]));
    m.rotation.x = -Math.PI / 2; m.position.set(q.x, 0.03, q.z); m.renderOrder = 1 + i; scene.add(m);
  });''')
rep("const RESERVED = []; // [x0,x1,z0,z1]", "const RESERVED = []; // [x0,x1,z0,z1]\nconst LAKES = [];")

# ---- R4 bina üretimi (bölge tabanlı)
a=s.index("function urban(x, z)")
b=s.index("/* ================= SİMGE YAPILAR ================= */")
newcity=r'''const ZT = {
  com:  { d: 0.95, h: [12, 54], w: [20, 31], pal: [0xe9dcc2, 0xdccfb5, 0xd0c4ae, 0xe6d8bf, 0xc7bfae, 0xdad1c2, 0xcfd6da] },
  high: { d: 0.8,  h: [9, 38],  w: [18, 30], pal: [0xe9dcc2, 0xdad1c2, 0xcfd6da, 0xe2c9a8, 0xd9b99b] },
  res:  { d: 0.72, h: [8, 24],  w: [16, 26], pal: [0xe9dcc2, 0xd9c9a8, 0xcfd6da, 0xe4cfae, 0xd2b8a0] },
  old:  { d: 0.9,  h: [6, 16],  w: [14, 24], pal: [0xd9b99b, 0xe2c9a8, 0xc9a98b, 0xe6d3b3] },
  gec:  { d: 0.85, h: [4, 9],   w: [10, 17], pal: [0xd9a58a, 0xcfc3a5, 0xe0d2b0, 0x9fb8c9, 0xd8c47a, 0xc98b7b, 0xbcd1b0] },
  low:  { d: 0.5,  h: [4, 11],  w: [12, 21], pal: [0xe9dcc2, 0xd9c9a8, 0xe4cfae, 0xd2b8a0, 0xcfd6da] },
  ind:  { d: 0.6,  h: [6, 14],  w: [24, 33], pal: [0xaeb4ba, 0x9da4ab, 0xc7cbd0, 0x8f9aa6] },
  rural:{ d: 0.035, h: [4, 6],  w: [10, 14], pal: [0xd8c9a8, 0xcbb894] },
};
function buildCity() {
  inCity = true;
  for (const b of extraB) addBuilding(b.x0, b.x1, b.z0, b.z1, b.h, b.color);
  const step = 38;
  for (let cx = RX0 + 40; cx < RX1 - 40; cx += step) for (let cz = RZ0 + 40; cz < RZ1 - 40; cz += step) {
    const zn = zoneAt(cx, cz), p = zn ? ZT[zn.t] : ZT.rural;
    const f = zn ? clamp((1 - Math.hypot(cx - zn.x, cz - zn.z) / zn.r) * 2.4, 0.3, 1) : 1;
    if (rand() > p.d * (zn ? (0.35 + 0.65 * f) : 1)) continue;
    const w = rr(p.w[0], p.w[1]), d = rr(p.w[0], p.w[1]);
    const x = cx + rr(-3, 3), z = cz + rr(-3, 3);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    let bad = false;
    for (const r of ROADS) { const q = r.rect, m = 7; if (x1 > q.x0 - m && x0 < q.x1 + m && z1 > q.z0 - m && z0 < q.z1 + m) { bad = true; break; } }
    if (bad) continue;
    for (const q of RESERVED) { if (x1 > q[0] - 4 && x0 < q[1] + 4 && z1 > q[2] - 4 && z0 < q[3] + 4) { bad = true; break; } }
    if (bad) continue;
    for (const q of LAKES) { if (x1 > q.x - q.w / 2 - 15 && x0 < q.x + q.w / 2 + 15 && z1 > q.z - q.d / 2 - 15 && z0 < q.z + q.d / 2 + 15) { bad = true; break; } }
    if (bad) continue;
    const h = p.h[0] + (p.h[1] - p.h[0]) * Math.pow(rand(), zn && zn.t === 'com' ? 0.8 : 1.4) * (0.55 + 0.45 * f);
    addBuilding(x0, x1, z0, z1, h, pick(p.pal));
    if (zn && zn.t === 'ind' && rand() < 0.12) addBuilding(x1 - 4, x1 - 1, z1 - 4, z1 - 1, rr(26, 42), 0x8d8d8d);
    if (zn && (zn.t === 'res' || zn.t === 'low' || zn.t === 'gec') && rand() < 0.2) treeSpots.push([x0 - 4, z0 - 4]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(bArr.pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(bArr.nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(bArr.uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(bArr.col, 3));
  g.setIndex(bArr.idx);
  scene.add(new T.Mesh(g, new T.MeshLambertMaterial({ map: facade, vertexColors: true })));
}

'''
s=s[:a]+newcity+s[b:]

# ---- eski çevre yolu etiketleri
rep("label('Çevre Yolu', -1630, 20, 0, 70, '#ffcc80'); label('Çevre Yolu', 790, 20, 0, 70, '#ffcc80');",
    "label('Çevre Yolu', RX0 + 40, 20, 0, 90, '#ffcc80'); label('Çevre Yolu', RX1 - 40, 20, 0, 90, '#ffcc80');")

# ---- R5 yeni simge yapılar
lm2=r'''/* ================= YENİ İLÇELER: YAPILAR ================= */
function greenArea(x, z, w, d, color, nTrees) {
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.1, z); m.renderOrder = 5; scene.add(m);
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
  if (round) colCirc(x, z, w / 2 - 6); else colBox(x - w / 2 + 6, x + w / 2 - 6, z - d / 2 + 6, z + d / 2 - 6);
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
  lake('Eymir Gölü', -1500, 2150, 300, 300, true);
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

'''
rep("/* ================= AĞAÇLAR ================= */", lm2+"/* ================= AĞAÇLAR ================= */")
rep("buildLandmarks();\nbuildCity();", "buildLandmarks();\nbuildLandmarks2();\nbuildCity();")

# ---- R6 mahalle listesi
a=s.index("const DISTR = [")
b=s.index("];",a)+2
s=s[:a]+r'''const DISTR = [
  { n: 'Ulus', x: 100, z: -1050 }, { n: 'Altındağ', x: 800, z: -1300 }, { n: 'Sıhhiye', x: -100, z: -520 }, { n: 'Kızılay', x: 0, z: 0 },
  { n: 'Kocatepe', x: 320, z: 150 }, { n: 'Kavaklıdere', x: 100, z: 560 }, { n: 'Çankaya', x: -250, z: 950 }, { n: 'Maltepe', x: -600, z: -100 },
  { n: 'Tandoğan', x: -900, z: -150 }, { n: 'Anıttepe', x: -1250, z: -250 }, { n: 'Gençlik Parkı', x: -330, z: -800 }, { n: 'Dikmen', x: -640, z: 1000 },
  { n: 'Mamak', x: 1400, z: -100 }, { n: 'Keçiören', x: 200, z: -2200 }, { n: 'Pursaklar', x: 1500, z: -2250 }, { n: 'Yenimahalle (Batıkent)', x: -1900, z: -1500 },
  { n: 'OSTİM', x: -2000, z: -1050 }, { n: 'Etimesgut (Eryaman)', x: -2800, z: -500 }, { n: 'Sincan', x: -3950, z: -450 }, { n: 'Gölbaşı', x: -200, z: 2250 },
  { n: 'ODTÜ', x: -1500, z: 1750 }, { n: 'Bilkent', x: -2100, z: 1700 }, { n: 'Esenboğa', x: 1800, z: -2650 }, { n: 'İvedik OSB', x: -1300, z: -2150 },
  { n: 'Sincan OSB', x: -4150, z: -1150 }, { n: 'AOÇ', x: -1000, z: -1100 }, { n: 'Etlik', x: -400, z: -2000 }, { n: 'Cebeci', x: 420, z: -750 },
];'''+s[b:]

# ---- R7 trafik/yaya geri dönüşümü
rep("function updateAI(v, dt) {", r'''function relocateAI(v) {
  const px = player.x, pz = player.z;
  for (let k = 0; k < 14; k++) {
    const r = pick(ROADS);
    const perp = r.horiz ? Math.abs(pz - r.z0) : Math.abs(px - r.x0);
    if (perp > 600) continue;
    let sPos = clamp(r.horiz ? px : pz, r.smin, r.smax) + rr(-480, 480);
    sPos = clamp(sPos, r.smin + 20, r.smax - 20);
    aiAttach(v, r, sPos, rand() < 0.5 ? 1 : -1);
    const d = Math.hypot(v.x - px, v.z - pz);
    if (d > 130 && d < 800) { v.speed = 6; return; }
  }
}
function updateAI(v, dt) {''')
rep("    if (v.ai) updateAI(v, dt);\n    else if (v !== player.veh",
    "    if (v.ai && (v.x - player.x) ** 2 + (v.z - player.z) ** 2 > 850 * 850) relocateAI(v);\n    if (v.ai) updateAI(v, dt);\n    else if (v !== player.veh")
rep("  for (let i = 0; i < 55; i++) {\n    const r = pick(ROADS.filter(q => q.w >= 18 && q.kind !== 'ring'));",
    "  const pk = ROADS.filter(q => q.w >= 14 && q.kind !== 'ring');\n  for (let i = 0; i < 150; i++) {\n    let r; do { r = pick(pk); } while (rand() > 1 / (1 + Math.hypot((r.rect.x0 + r.rect.x1) / 2, (r.rect.z0 + r.rect.z1) / 2) / 1200));")
rep("    const near = dx * dx + dz * dz < 300 * 300;\n    p.g.visible = near;\n    if (!near) continue;",
    "    const d2p = dx * dx + dz * dz;\n    if (d2p > 450 * 450) { relocatePed(p); continue; }\n    const near = d2p < 300 * 300;\n    p.g.visible = near;\n    if (!near) continue;")
rep("function updatePeds(dt) {", r'''function relocatePed(p) {
  const rds = ROADS.filter(r => r.kind !== 'ring');
  for (let k = 0; k < 14; k++) {
    const r = pick(rds);
    const perp = r.horiz ? Math.abs(player.z - r.z0) : Math.abs(player.x - r.x0);
    if (perp > 300) continue;
    const sPos = clamp((r.horiz ? player.x : player.z) + rr(-300, 300), r.smin + 10, r.smax - 10), side = rand() < 0.5 ? -1 : 1;
    const x = r.horiz ? sPos : r.x0 + side * (r.w / 2 + 2.2), z = r.horiz ? r.z0 + side * (r.w / 2 + 2.2) : sPos;
    if (Math.hypot(x - player.x, z - player.z) < 15) continue;
    p.x = x; p.z = z; p.road = r; p.flee = 0;
    p.h = r.horiz ? (rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : (rand() < 0.5 ? 0 : Math.PI);
    p.g.position.set(x, 0, z); return;
  }
}
function updatePeds(dt) {''')
# araç hızları
rep("const tgt = block ? 0 : (r.kind === 'ring' ? 22 : r.kind === 'arterial' ? 13 : 9) * a.k;",
    "const tgt = block ? 0 : (r.kind === 'ring' ? 26 : r.kind === 'arterial' ? 16 : 9) * a.k;")

# ---- R8 büyük harita
rep("if (e.code === 'Escape') toMenu();", "if (e.code === 'KeyM') toggleBig();\n  if (e.code === 'Escape') { if (bigOpen) toggleBig(); else toMenu(); }")
rep("function toMenu() {\n", "function toMenu() {\n  if (bigOpen) toggleBig();\n")
rep("    updateWorldVehicles(dt); updatePeds(dt); updateMission(dt); updateCamera(dt); updateHUD(dt);",
    "    updateWorldVehicles(dt); updatePeds(dt); updateMission(dt); updateCamera(dt); updateHUD(dt);\n    if (bigOpen) { bigT -= dt; if (bigT <= 0) { bigT = 0.2; drawBig(); } }")
rep("/* ================= MENÜ & BAŞLAT ================= */", r'''/* ================= BÜYÜK HARİTA ================= */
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
  g.save(); g.beginPath(); g.rect(bmx(RX0), bmz(RZ0), (RX1 - RX0) * bmSc, (RZ1 - RZ0) * bmSc); g.clip();
  g.fillStyle = '#b7ae88'; g.fillRect(0, 0, c.width, c.height);
  for (const q of ZONES) { g.fillStyle = hex6(ZGROUND[q.t]); g.beginPath(); g.arc(bmx(q.x), bmz(q.z), q.r * bmSc, 0, TAU); g.fill(); }
  for (const p of PARKS) { g.fillStyle = p.color === 0xcfc8b5 ? '#cfc8b5' : hex6(p.color); g.fillRect(bmx(p.x - p.w / 2), bmz(p.z - p.d / 2), p.w * bmSc, p.d * bmSc); }
  g.fillStyle = '#4f93b8';
  for (const l of LAKES) { g.beginPath(); if (l.round) g.ellipse(bmx(l.x), bmz(l.z), l.w / 2 * bmSc, l.d / 2 * bmSc, 0, 0, TAU); else g.rect(bmx(l.x - l.w / 2), bmz(l.z - l.d / 2), l.w * bmSc, l.d * bmSc); g.fill(); }
  for (const r of ROADS) {
    g.fillStyle = r.kind === 'ring' ? '#ffb74d' : r.w >= 22 ? '#fafafa' : '#d3d1c8';
    const q = r.rect, w = Math.max(1.1, (q.x1 - q.x0) * bmSc), h = Math.max(1.1, (q.z1 - q.z0) * bmSc);
    g.fillRect(bmx(q.x0) - (q.x1 - q.x0) * bmSc < 1 ? bmx(q.x0) - 0.5 : bmx(q.x0), bmz(q.z0), w, h);
  }
  g.restore(); return c;
}
function drawBig() {
  if (!bmBase) bmBase = bmBuild();
  bctx.fillStyle = '#0b1016'; bctx.fillRect(0, 0, bm.width, bm.height); bctx.drawImage(bmBase, 0, 0);
  bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.lineJoin = 'round';
  for (const l of LANDMARK_DOTS) { bctx.fillStyle = l.color; bctx.beginPath(); bctx.arc(bmx(l.x), bmz(l.z), 2.6, 0, TAU); bctx.fill(); }
  bctx.font = '10px system-ui,sans-serif'; bctx.lineWidth = 3; bctx.strokeStyle = 'rgba(0,0,0,.7)'; bctx.fillStyle = '#fff6d6';
  for (const l of LANDMARK_DOTS) { bctx.strokeText(l.name, bmx(l.x), bmz(l.z) - 8); bctx.fillText(l.name, bmx(l.x), bmz(l.z) - 8); }
  bctx.font = 'bold 17px system-ui,sans-serif'; bctx.lineWidth = 4;
  for (const m of MAIN) { bctx.strokeText(m[0].toUpperCase(), bmx(m[1]), bmz(m[2])); bctx.fillStyle = '#ffffff'; bctx.fillText(m[0].toUpperCase(), bmx(m[1]), bmz(m[2])); }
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
  const q = { x: wx, z: wz }; pushOut(q, player.veh ? 3 : 0.6);
  if (player.veh) { player.veh.x = q.x; player.veh.z = q.z; player.veh.speed = 0; } else { player.x = q.x; player.z = q.z; }
  toast('📍 ' + districtAt(q.x, q.z) + ' bölgesine ışınlandın', 2500); toggleBig();
});

/* ================= MENÜ & BAŞLAT ================= */''')

# hata ayıklama
rep("window.__ankara = { step, start, keys, player, G, vehicles, ROADS, CHARS, THREEVER: T.REVISION };",
    r'''function checkOverlaps() {
  const out = [];
  for (const c of LM_COLL) {
    const b = c.t === 0 ? [c.x0, c.x1, c.z0, c.z1] : [c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r];
    for (const r of ROADS) { const q = r.rect; if (b[1] > q.x0 && b[0] < q.x1 && b[3] > q.z0 && b[2] < q.z1) out.push(r.name + ' @' + (b[0] | 0) + ',' + (b[2] | 0)); }
  }
  return out;
}
function tp(x, z) { if (player.veh) { player.veh.x = x; player.veh.z = z; } else { player.x = x; player.z = z; } }
window.__ankara = { step, start, keys, player, G, vehicles, ROADS, ZONES, CHARS, checkOverlaps, tp, toggleBig, cam, THREEVER: T.REVISION };''')

open(p,'w',encoding='utf-8').write(s)

# ---- HTML şablonu
t=open('/home/claude/ankara-game/src/template.html',encoding='utf-8').read()
def trep(o,n):
    global t
    assert t.count(o)==1,o[:60]
    t=t.replace(o,n)
trep("<title>Ankara — Açık Dünya (Prototip)</title>","<title>Ankara — Açık Dünya (Prototip v0.2)</title>")
trep("@media(max-width:720px)","#bigmap{position:fixed;inset:0;z-index:30;background:rgba(6,9,13,.96);display:flex;align-items:center;justify-content:center}\n#bm{max-width:100%;max-height:calc(100% - 40px);cursor:crosshair;border:1px solid rgba(255,255,255,.2);border-radius:8px}\n#bmhint{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);font-size:13px;opacity:.8;white-space:nowrap}\n@media(max-width:720px)")
trep('<div class="sub">Açık dünya • Prototip v0.1 • Kızılay – Ulus – Çankaya</div>','<div class="sub">Açık dünya • Prototip v0.2 • Çankaya, Altındağ, Mamak, Keçiören, Pursaklar, Yenimahalle, Etimesgut, Sincan, Gölbaşı</div>')
trep("Harita stilize edilmiştir: caddeler, semtler ve simge yapılar gerçek Ankara’dan esinlenir, konumlar yaklaşıktır. Tam Ankara haritası, havalimanı, metro ve diğer ilçeler sonraki sürümlerde gelecek.",
     "Harita stilize ve ölçeklidir: ilçelerin yönleri ve simge yapılar gerçek Ankara’ya göre yerleştirildi, mesafeler sıkıştırıldı. Merkez dışındaki sokak adları geçicidir; gerçek yol verisi sonraki sürümde. Havalimanı, metro ve tren görevleri yakında. Haritada (M) bir yere tıklayıp ışınlanabilirsin.")
trep("<kbd>H</kbd> yardım","<kbd>M</kbd> harita &nbsp; <kbd>H</kbd> yardım")
trep('<script>/*THREE*/</script>','<div id="bigmap" class="hidden"><canvas id="bm"></canvas><div id="bmhint">M / Esc: kapat • Haritaya tıkla: oraya ışınlan (prototip)</div></div>\n<script>/*THREE*/</script>')
open('/home/claude/ankara-game/src/template.html','w',encoding='utf-8').write(t)
print('patched')
