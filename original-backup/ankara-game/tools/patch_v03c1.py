p='/home/claude/ankara-game/src/game.js'
s=open(p,encoding='utf-8').read()
def rep(o,n,c=1):
    global s
    assert s.count(o)==c,(s.count(o),o[:80]); s=s.replace(o,n)

# --- raylar/istasyonlar veri (erken tanım)
rep("function zoneAt(x, z) {", r'''const RAIL = { x0: -4450, x1: 1350, zs: [-623, -617] };
const STATIONS = [{ x: -3950, n: 'Sincan İstasyonu' }, { x: -2800, n: 'Etimesgut İstasyonu' }, { x: -600, n: 'Ankara Garı' }, { x: 1100, n: 'Kayaş İstasyonu' }];
function zoneAt(x, z) {''')

# --- çarpışma yükseklikleri
rep("const colBox = (x0, x1, z0, z1) => addCollider({ t: 0, x0, x1, z0, z1 });", "const colBox = (x0, x1, z0, z1, h) => addCollider({ t: 0, x0, x1, z0, z1, h: h || 60 });")
rep("const colCirc = (x, z, r) => addCollider({ t: 1, x, z, r });", "const colCirc = (x, z, r, h) => addCollider({ t: 1, x, z, r, h: h || 60 });")
rep("if (!y0) colBox(x0, x1, z0, z1);", "if (!y0) colBox(x0, x1, z0, z1, h);")
rep("scene.add(g); colCirc(-340, 1020, 6);", "scene.add(g); colCirc(-340, 1020, 6, 125);")
rep("if (round) colCirc(x, z, w / 2 - 6); else colBox(x - w / 2 + 6, x + w / 2 - 6, z - d / 2 + 6, z + d / 2 - 6);", "if (round) colCirc(x, z, w / 2 - 6, 0.3); else colBox(x - w / 2 + 6, x + w / 2 - 6, z - d / 2 + 6, z + d / 2 - 6, 0.3);")

# --- eski dekoratif treni kaldır
a=s.index("    for (const dz of [-2, 2]) { const r = new T.Mesh(new T.BoxGeometry(310, 0.25, 0.3)")
b=s.index("    scene.add(train);",a)+len("    scene.add(train);")
s=s[:a]+s[b:]

# --- ray kurulumu
rep("/* ================= AĞAÇLAR ================= */", r'''/* ================= RAY HATTI ================= */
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

/* ================= AĞAÇLAR ================= */''')
rep("buildLandmarks();\nbuildLandmarks2();\nbuildCity();", "buildLandmarks();\nbuildLandmarks2();\nbuildRail();\nbuildCity();")

# --- araç türleri: tren
rep("const CAR_COLORS = [", "VT.train = { len: 95, wid: 3.2, max: 46, acc: 6, wb: 40, circ: [], cr: 1, cam: 30, name: 'Banliyö Treni' };\nconst CAR_COLORS = [")
rep("function makeVehicleModel(type, color) {\n  const d = VT[type]", "function makeTrainModel() {\n  const b = MB(), W = 3.2, cl = 18.4, gap = 0.6, body = phong(0xe9eef2, 60, 0x555555), blue = phong(0x1d4e89, 60, 0x555555), dark = phong(0x2a2c30, 20, 0x222222), roofM = phong(0xcfd6dc);\n  for (let i = 0; i < 5; i++) {\n    const z = (i - 2) * (cl + gap);\n    b.box(W, 3.2, cl, body, 0, 0.8, z); b.box(W + 0.04, 0.5, cl, blue, 0, 1.3, z); b.box(W + 0.05, 0.85, cl - 1.2, GLASS, 0, 2.15, z);\n    b.box(W * 0.8, 0.35, cl, roofM, 0, 4.0, z); b.box(W, 0.6, cl, dark, 0, 0.35, z);\n    for (const bz of [-cl * 0.32, cl * 0.32]) for (const sx of [-1, 1]) b.add(new T.CylinderGeometry(0.46, 0.46, 0.2, 10), TIRE, sx * 0.8, 0.5, z + bz, 0, 0, Math.PI / 2);\n  }\n  for (const sg of [-1, 1]) { const zf = sg * (2 * (cl + gap) + cl / 2); b.box(W * 0.94, 1.3, 0.2, GLASS, 0, 1.6, zf + sg * 0.1); b.box(0.5, 0.25, 0.1, LIGHTON, -0.9, 1.0, zf + sg * 0.2); b.box(0.5, 0.25, 0.1, LIGHTON, 0.9, 1.0, zf + sg * 0.2); }\n  return b.build();\n}\nfunction makeVehicleModel(type, color) {\n  if (type === 'train') return makeTrainModel();\n  if (type === 'plane') return makePlaneModel();\n  if (type === 'heli') return makeHeliModel();\n  const d = VT[type]")
# uçak/heli model fonksiyonlarını (aşama 2'de) tanımlayacağız; şimdilik yer tutucu
rep("function makeTrainModel() {", "function makePlaneModel() { return new T.Group(); }\nfunction makeHeliModel() { return new T.Group(); }\nfunction makeTrainModel() {")

# --- dünya araç döngüsü: tren
rep("    if (v.ai) updateAI(v, dt);\n    else if (v !== player.veh", "    if (v.rail) { if (v !== player.veh) updateTrainAuto(v, dt); }\n    else if (v.ai) updateAI(v, dt);\n    else if (v !== player.veh")

# --- tren mantığı
rep("function updateWorldVehicles(dt) {", r'''function trainRunOver(v) {
  const half = v.d.len / 2, sg = Math.sign(Math.sin(v.h)) || 1;
  for (const p of peds) if (p.state !== 'dead' && Math.abs(p.x - v.x) < half && Math.abs(p.z - v.z) < 2.4) hurtPed(p, 100, sg, 0);
  for (const c of cops) if (c.state !== 'dead' && Math.abs(c.x - v.x) < half && Math.abs(c.z - v.z) < 2.4) hurtCop(c, 100, sg, 0);
  for (const o of vehicles) if (o !== v && !o.rail && !o.fly && Math.abs(o.x - v.x) < half && Math.abs(o.z - v.z) < 3.4) {
    if (o === player.veh) continue;
    if (o.ai) relocateAI(o); else { o.z += 12; o.speed = 0; } Radio.sfx('thud');
  }
}
function updateTrainAuto(v, dt) {
  const a = v.autoRail;
  if (!a) { if (Math.abs(v.speed) > 0.05) { v.speed *= Math.max(0, 1 - 0.4 * dt); v.x += (Math.sin(v.h) > 0 ? 1 : -1) * v.speed * dt; } return; }
  if (a.dwell > 0) {
    a.dwell -= dt; v.speed = 0;
    if (a.dwell <= 0) {
      a.ti += a.dir; if (a.ti < 0 || a.ti >= STATIONS.length) { a.dir = -a.dir; a.ti += 2 * a.dir; }
      v.h = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2; v.z = a.dir > 0 ? RAIL.zs[1] : RAIL.zs[0];
    }
    return;
  }
  const rem = (STATIONS[a.ti].x - v.x) * a.dir, target = Math.min(24, Math.sqrt(2 * 3.2 * Math.max(rem - 1, 0)) + 0.8);
  v.speed += clamp(target - v.speed, -3.5 * dt, 2.2 * dt); v.x += a.dir * v.speed * dt;
  if (rem < 0.8 && v.speed < 1.5) { v.x = STATIONS[a.ti].x; v.speed = 0; a.dwell = 12; }
  v.hitT = (v.hitT || 0) - dt;
  if (v.speed > 3) {
    trainRunOver(v);
    if (!player.veh && !G.dead && v.hitT <= 0 && Math.abs(player.x - v.x) < v.d.len / 2 + 1 && Math.abs(player.z - v.z) < 2.3) { v.hitT = 0.6; hurtPlayer(60); Radio.sfx('thud'); }
  }
}
function updateTrainPlayer(v, dt) {
  const th = keys.KeyW || keys.ArrowUp, br = keys.KeyS || keys.ArrowDown, dir = Math.sin(v.h) > 0 ? 1 : -1, half = v.d.len / 2;
  if (th) v.speed += 6 * dt * (1 - Math.max(0, v.speed) / 48);
  if (br) v.speed -= (v.speed > 0.5 ? 14 : 4) * dt;
  if (!th && !br) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 0.8 * dt);
  if (keys.Space) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 30 * dt);
  v.speed = clamp(v.speed, -6, 46);
  v.x += dir * v.speed * dt;
  if (v.x - half < RAIL.x0) { v.x = RAIL.x0 + half; if (v.speed) toast('Hat sonu!', 1500); v.speed = 0; }
  if (v.x + half > RAIL.x1) { v.x = RAIL.x1 - half; if (v.speed) toast('Hat sonu!', 1500); v.speed = 0; }
  if (Math.abs(v.speed) > 3) trainRunOver(v);
}
function updateWorldVehicles(dt) {''')
rep("  const v = player.veh, d = v.d;\n  const th = (keys.KeyW || keys.ArrowUp) ? 1 : 0", "  const v = player.veh, d = v.d;\n  if (v.rail) { updateTrainPlayer(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }\n  const th = (keys.KeyW || keys.ArrowUp) ? 1 : 0")
rep("for (const v of vehicles) { const d = Math.hypot(v.x - x, v.z - z) - v.d.len * 0.3;", "for (const v of vehicles) { const d = v.rail ? Math.hypot(Math.max(0, Math.abs(x - v.x) - v.d.len / 2), z - v.z) - 1.6 : Math.hypot(v.x - x, v.z - z) - v.d.len * 0.3;")

# --- etkileşim
rep("  const hadDriver = !!v.ai; v.speed = v.ai ? v.speed : 0; v.ai = null; if (hadDriver) ejectDriver(v);\n  cam.dist = v.d.cam;",
    "  const hadDriver = !!(v.ai || v.autoRail); v.speed = (v.ai || v.rail) ? v.speed : 0; v.ai = null; v.autoRail = null; if (hadDriver) ejectDriver(v);\n  cam.dist = v.d.cam;\n  if (v.fly || v.rail) {\n    Radio.init(); Radio.set(0);\n    toast(v.rail ? (hadDriver ? '🚆 Treni kaçırdın!' : '🚆 Trene bindin') + ' — W gaz • S fren • Space acil fren • istasyonda dur' : v.type === 'plane' ? '✈ W/S gaz • ↓ burun yukarı (150 km/h üstünde kalkış) • A/D yatış • yumuşak in' : '🚁 Space yüksel • C/Shift alçal • W/S ileri-geri • A/D dön', 6500);\n    if (v.rail && hadDriver) addHeat(30);\n    return;\n  }")
rep("  const v = player.veh; if (!v) return;\n  const lx = Math.cos(v.h)", "  const v = player.veh; if (!v) return;\n  if (v.fly && (v.alt > 1.5 || Math.abs(v.speed) > 8)) { toast('Havadayken veya hızlıyken inemezsin!', 1800); return; }\n  if (v.rail && Math.abs(v.speed) > 3) { toast('Tren hareket halinde — önce dur', 1800); return; }\n  const lx = Math.cos(v.h)")
rep("const v = player.veh; tx = v.x; tz = v.z; ty = 1.6; td = v.d.cam;", "const v = player.veh; tx = v.x; tz = v.z; ty = (v.rail ? 4 : 1.6) + (v.alt || 0); td = v.d.cam;")

# --- harita: raylar
rep("  for (const l of LANDMARK_DOTS) { mctx.fillStyle = l.color;", "  mctx.strokeStyle = '#6d6d6d'; mctx.lineWidth = 6; mctx.beginPath(); mctx.moveTo(RAIL.x0, -620); mctx.lineTo(RAIL.x1, -620); mctx.stroke();\n  for (const l of LANDMARK_DOTS) { mctx.fillStyle = l.color;")
rep("  g.restore(); return c;\n}", "  g.strokeStyle = '#3a3a3a'; g.lineWidth = 2; g.setLineDash([6, 3]); g.beginPath(); g.moveTo(bmx(RAIL.x0), bmz(-620)); g.lineTo(bmx(RAIL.x1), bmz(-620)); g.stroke(); g.setLineDash([]);\n  g.restore(); return c;\n}")

# --- trenleri yerleştir
rep("buildTraffic();\nbuildPeds();", "buildTraffic();\nspawnSpecials();\nbuildPeds();")
rep("/* ================= GÖREV SİSTEMİ ================= */", r'''function spawnSpecials() {
  const tA = spawnVehicle('train', -620, RAIL.zs[0], -Math.PI / 2); tA.rail = true; tA.autoRail = { dir: -1, ti: 2, dwell: 25 };
  const tB = spawnVehicle('train', -3300, RAIL.zs[1], Math.PI / 2); tB.rail = true; tB.autoRail = { dir: 1, ti: 1, dwell: 0 };
  if (typeof spawnAircraft === 'function') spawnAircraft();
}

/* ================= GÖREV SİSTEMİ ================= */''')
open(p,'w',encoding='utf-8').write(s)
print('ok')
