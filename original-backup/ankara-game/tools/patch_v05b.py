p='src/game.js'; s=open(p,encoding='utf-8').read()
def between(s,a,b,new):
    i=s.index(a); j=s.index(b,i); return s[:i]+new+s[j:]
s=between(s,'const P = {','function S(key, text, o)',r'''const P = {
  kizilay:   { x: 0, z: 0, n: 'Kızılay Meydanı' },
  guvenpark: { x: 30, z: -110, n: 'Güvenpark', fact: 'Güvenpark’taki Güvenlik Anıtı 1935’te dikildi; Kızılay’ın buluşma noktası.' },
  kugulu:    { x: 522, z: 2103, n: 'Kuğulu Park' },
  tunali:    { x: 693, z: 1066, n: 'Tunalı Hilmi Caddesi' },
  genclik:   { x: -455, z: -1727, n: 'Gençlik Parkı', fact: 'Gençlik Parkı 1943’te açıldı.' },
  hacettepe: { x: 1100, z: -1080, n: 'Hacettepe Sıhhiye Kampüsü' },
  ulus:      { x: -48, z: -2225, n: 'Ulus Meydanı', fact: 'Ulus’taki Zafer Anıtı 1927’de dikildi.' },
  kale:      { x: 888, z: -2234, n: 'Ankara Kalesi' },
  gar:       { x: -880, z: -1685, n: 'Ankara Garı' },
  anit:      { x: -1440, z: -500, n: 'Anıtkabir', fact: 'Anıtkabir 1953’te tamamlandı.' },
  atakule:   { x: 148, z: 3826, n: 'Atakule', fact: 'Atakule 125 metre yüksekliğinde.' },
  tbmm:      { x: -265, z: 994, n: 'TBMM' },
  kocatepe:  { x: 480, z: 420, n: 'Kocatepe Camii', fact: 'Kocatepe Camii 1987’de tamamlandı.' },
  durakUlus: { x: 12, z: -2156, n: 'Ulus durağı' },
  durakSih:  { x: 88, z: -640, n: 'Sıhhiye durağı' },
  durakKiz:  { x: 9, z: 37, n: 'Kızılay durağı' },
  durakKav:  { x: 67, z: 1019, n: 'Kavaklıdere durağı' },
  durakCan:  { x: 417, z: 1983, n: 'Çankaya durağı' },
};
''')
# spawns
s=s.replace("const player = { x: 0,", '''const SPAWNS = { deniz: P.kizilay, zeynep: { x: 1050, z: -1040 }, burak: P.kizilay, selin: { x: 640, z: 1040 }, murat: P.durakUlus, ayse: { x: -1400, z: -470 }, hasan: P.kizilay, fatma: { x: -40, z: -2200 }, robot: { x: -60, z: -2190 } };
for (const c of CHARS) { const q = SPAWNS[c.id]; if (q) c.spawn = { x: q.x + 6, z: q.z + 6 }; }
const player = { x: 0,''',1)
# remove extra missions that need train/plane/heli (ported later)
import re
i=s.index("Object.assign(P, {\n  garRay")
j=s.index("/* ================= OYUN DURUMU")
s=s[:i]+"/* tren/uçak/helikopter görevleri gerçek haritaya taşındıktan sonra eklenecek */\n\n"+s[j:]
# stubs
s=s.replace("const LANDMARK_DOTS = [];","const LANDMARK_DOTS = [];\nconst RAIL = { x0: -1, x1: 1, zs: [0, 0] }, STATIONS = [], ZGROUND = {};",1)
# DISTR
s=between(s,'const DISTR = [','function districtAt',r'''const DISTR = [['Kızılay', 39.9208, 32.8541], ['Sıhhiye', 39.9265, 32.8545], ['Ulus', 39.9425, 32.8545], ['Altındağ', 39.9480, 32.8660], ['Cebeci', 39.9340, 32.8790],
  ['Mamak', 39.9269, 32.9140], ['Kayaş', 39.9345, 32.9470], ['Keçiören', 39.9990, 32.8640], ['Etlik', 39.9650, 32.8300], ['Yenimahalle', 39.9680, 32.8130], ['Demetevler', 39.9600, 32.8050],
  ['Batıkent', 39.9700, 32.7300], ['OSTİM', 39.9697, 32.7750], ['İvedik', 39.9980, 32.7600], ['Etimesgut', 39.9500, 32.6700], ['Pursaklar', 40.0350, 32.9000],
  ['Maltepe', 39.9290, 32.8330], ['Anıttepe', 39.9253, 32.8369], ['Bahçelievler', 39.9175, 32.8267], ['Kavaklıdere', 39.9068, 32.8605], ['Çankaya', 39.9000, 32.8580], ['Dikmen', 39.8900, 32.8350],
  ['Çayyolu', 39.8800, 32.6900], ['ODTÜ', 39.8920, 32.7780], ['Bilkent', 39.8680, 32.7490], ['Tandoğan', 39.9330, 32.8200], ['Beştepe', 39.9330, 32.7980], ['Kocatepe', 39.9170, 32.8620]].map(a => Object.assign(LL(a[1], a[2]), { n: a[0] }));

''')
# minimap
s=between(s,"  for (const p of PARKS) { mctx.fillStyle = p.color === 0xcfc8b5","  for (const l of LANDMARK_DOTS) { mctx.fillStyle = l.color;",r'''  mctx.lineCap = 'round'; mctx.lineJoin = 'round';
  for (const t of tiles.values()) {
    if (t.state !== 'built' || Math.abs((t.i + 0.5) * TILE - player.x) > 900 || Math.abs((t.j + 0.5) * TILE - player.z) > 900) continue;
    for (const w of t.ways) {
      if (w.c > 8) continue; const P = w.pts;
      if (Math.abs(P[0] - player.x) > 520 && Math.abs(P[P.length - 2] - player.x) > 520 && Math.abs(P[(P.length >> 1) & ~1] - player.x) > 520) continue;
      mctx.strokeStyle = w.c <= 2 ? '#ffb74d' : w.c <= 5 ? '#f0f0f0' : '#a9adb3'; mctx.lineWidth = Math.max(3, w.w * (w.c <= 5 ? 1.15 : 1));
      mctx.beginPath(); mctx.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) mctx.lineTo(P[i], P[i + 1]); mctx.stroke();
    }
  }
''')
# bigmap base
s=between(s,'function bmBuild() {','function drawBig() {',r'''function bmBuild() {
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
''')
s=s.replace("for (const m of MAIN) { bctx.strokeText(m[0].toUpperCase(), bmx(m[1]), bmz(m[2])); bctx.fillStyle = '#ffffff'; bctx.fillText(m[0].toUpperCase(), bmx(m[1]), bmz(m[2])); }","for (const m of DISTR) { bctx.strokeText(m.n.toUpperCase(), bmx(m.x), bmz(m.z)); bctx.fillStyle = '#ffffff'; bctx.fillText(m.n.toUpperCase(), bmx(m.x), bmz(m.z)); }")
s=s.replace("bctx.font = 'bold 17px system-ui,sans-serif'","bctx.font = 'bold 12px system-ui,sans-serif'")
s=s.replace("if (wx < RX0 || wx > RX1 || wz < RZ0 || wz > RZ1) return;\n  const q = { x: wx, z: wz }; pushOut(q, player.veh ? 3 : 0.6);","if (wx < RX0 || wx > RX1 || wz < RZ0 || wz > RZ1) return;\n  const q = { x: wx, z: wz }; { const r = nearestSeg(wx, wz, 400, 8); if (r) { q.x = r.px; q.z = r.pz; } }")
s=s.replace("d.x - x) ** 2 + (d.z - z) ** 2","d.x - x) ** 2 + (d.z - z) ** 2")
# start ride
s=s.replace('''    const r = roadAt(player.x, player.z, 6) || ROADS[4];
    const h = r.horiz ? Math.PI / 2 : 0;
    const off = ch.ride === 'bus' ? 0 : 0;
    const v = spawnVehicle(ch.ride, player.x + (r.horiz ? 0 : 6), player.z + (r.horiz ? 6 : 0), h, { owner: ch.id, color: ch.ride === 'sedan' ? 0xf97316 : undefined });
    vehPush(v);''','''    const r = nearestSeg(player.x, player.z, 120, 8);
    let vx = player.x + 6, vz = player.z, h = 0;
    if (r) { const o = {}; wayPoint(r.w, r.w.cum[r.seg.i] + Math.hypot(r.px - r.seg.ax, r.pz - r.seg.az), 1, 1.8, o); vx = o.x; vz = o.z; h = o.h; }
    const v = spawnVehicle(ch.ride, vx, vz, h, { owner: ch.id, color: ch.ride === 'sedan' ? 0xf97316 : undefined });''')
s=s.replace("function start(i) {\n  const ch = CHARS[i]; player.ch = ch;","async function start(i) {\n  const ch = CHARS[i]; player.ch = ch;\n  $('loading').classList.remove('hidden'); $('loading').textContent = 'Ankara yükleniyor…'; await primeTiles(ch.spawn.x, ch.spawn.z, 1); $('loading').classList.add('hidden');")
# menu camera
s=s.replace("camera.position.set(Math.sin(a) * 330, 130, Math.cos(a) * 330 - 60); camera.lookAt(0, 25, -60);","camera.position.set(Math.sin(a) * 330, 130, Math.cos(a) * 330); camera.lookAt(0, 10, 0);")
s=s.replace("player.x = 0; player.z = -60;\n  } else {","player.x = 0; player.z = 0;\n  } else {")
s=s.replace("const fx = G.state === 'menu' ? 0 : player.x, fz = G.state === 'menu' ? -60 : player.z;","const fx = G.state === 'menu' ? 0 : player.x, fz = G.state === 'menu' ? 0 : player.z;\n  updateTiles(dt, fx, fz);")
# setup
i=s.index("/* ================= KURULUM")
j=s.index("buildMenu();",i)
s=s[:i]+'''/* ================= KURULUM ================= */
(function () {
  const outer = new T.Mesh(new T.PlaneGeometry(90000, 90000), new T.MeshLambertMaterial({ color: 0xaaa27c }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.04; outer.receiveShadow = true; scene.add(outer);
})();
buildTraffic();
spawnSpecials();
buildPeds();
'''+s[j:]
s=s.replace("scene.traverse((o) => {\n  if (o.isMesh && !o.isInstancedMesh","scene.traverse((o) => {\n  if (false && o.isMesh && !o.isInstancedMesh")
s=s.replace("$('loading').classList.add('hidden');\nfunction checkOverlaps","function checkOverlaps")
s=s.replace("window.__ankara = { cops,","window.__ankara = { tiles, nearestSeg, primeTiles, LL, cops,")
s+=''
open(p,'w',encoding='utf-8').write(s)
