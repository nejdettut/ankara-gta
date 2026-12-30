p='/home/claude/ankara-game/src/game.js'
s=open(p,encoding='utf-8').read()
def rep(o,n,c=1):
    global s
    assert s.count(o)==c,(s.count(o),o[:80]); s=s.replace(o,n)

rep("VT.train = {", "VT.plane = { len: 36, wid: 34, max: 100, acc: 14, wb: 12, circ: [-8, 0, 8], cr: 3, cam: 42, name: 'Uçak', fly: true };\nVT.heli = { len: 12, wid: 3, max: 45, acc: 10, wb: 6, circ: [0], cr: 2.6, cam: 26, name: 'Helikopter', fly: true };\nVT.train = {")

rep("function makePlaneModel() { return new T.Group(); }\nfunction makeHeliModel() { return new T.Group(); }\n", r'''function makePlaneModel() {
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
''')

rep("buildRail();\nbuildCity();", "buildRail();\nreserveRect(-405, -355, -1905, -1855);\nbuildCity();")

# --- hava aracı fiziği
rep("function updateWorldVehicles(dt) {", r'''function airHit(x, z, r, alt) {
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
function spawnAircraft() {
  for (const [x, z] of [[1650, -2610], [1950, -2610]]) setupFly(spawnVehicle('plane', x, z, Math.PI / 2));
  const tex = canvasTex(128, 128, (g) => { g.fillStyle = '#3d4147'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#f4f4f0'; g.lineWidth = 8; g.strokeRect(10, 10, 108, 108); g.lineWidth = 12; g.beginPath(); g.moveTo(40, 34); g.lineTo(40, 94); g.moveTo(88, 34); g.lineTo(88, 94); g.moveTo(40, 64); g.lineTo(88, 64); g.stroke(); });
  const pad = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshBasicMaterial({ map: tex, depthWrite: false }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(-380, 0.14, -1880); pad.renderOrder = 8; scene.add(pad);
  setupFly(spawnVehicle('heli', -380, -1880, 0));
  label('Helikopter Pisti', -380, 40, -1880, 70, '#82b1ff'); LANDMARK_DOTS.push({ name: 'Helikopter pisti', x: -380, z: -1880, color: '#82b1ff' });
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
function updateWorldVehicles(dt) {''')

rep("  if (v.rail) { updateTrainPlayer(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }",
    "  if (v.rail) { updateTrainPlayer(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }\n  if (v.fly) { updateAircraft(v, dt); player.x = v.x; player.z = v.z; player.h = v.h; return; }")
rep("    if (near) { v.model.position.set(v.x, 0, v.z); v.model.rotation.y = v.h; if (v === player.veh) v.model.rotation.z = -v.steer * v.speed * 0.0025; }",
    "    if (near || v.up) {\n      v.model.visible = true; v.model.position.set(v.x, v.alt || 0, v.z); v.model.rotation.y = v.h;\n      if (v.fly) { v.model.rotation.x = v.type === 'plane' ? -(v.pitch || 0) : (v.pitch || 0); v.model.rotation.z = v.roll || 0; if (v.rotor && v === player.veh) v.rotor.rotation.y += dt * 28; }\n      else if (v === player.veh) v.model.rotation.z = -v.steer * v.speed * 0.0025;\n    }")

# HUD ve görev mantığı
rep("$('speed').textContent = player.veh ? Math.round(Math.abs(player.veh.speed) * 3.6) + ' km/h' : '';",
    "$('speed').textContent = player.veh ? Math.round(Math.abs(player.veh.speed) * 3.6) + ' km/h' + (player.veh.fly ? '  ↑' + Math.round(player.veh.alt) + ' m' : '') : '';")
rep(": 'Bir araca') + ' bin (E)", ": s.need === 'train' ? 'Trene' : s.need === 'plane' ? 'Uçağa' : s.need === 'heli' ? 'Helikoptere' : 'Bir araca') + ' bin (E)")
rep("  if (d < s.r && needOk(s.need) && spd < 3) {", "  const alt = player.veh && player.veh.fly ? player.veh.alt : 0;\n  if (d < s.r && needOk(s.need) && (s.alt ? alt >= s.alt : (spd < 3 && (!s.ground || alt < 2)))) {")

# --- yeni görevler
rep("/* ================= OYUN DURUMU ================= */", r'''Object.assign(P, {
  garRay: { x: -600, z: -620, n: 'Ankara Garı (peron)' }, etimesgutRay: { x: -2800, z: -620, n: 'Etimesgut İstasyonu' }, sincanRay: { x: -3950, z: -620, n: 'Sincan İstasyonu' },
  havalimani: { x: 1800, z: -2470, n: 'Esenboğa Havalimanı' }, apron: { x: 1800, z: -2610, n: 'Esenboğa apronu' }, pist: { x: 1750, z: -2750, n: 'Esenboğa pisti' },
  helipad: { x: -380, z: -1880, n: 'Helikopter pisti' }, atakuleKon: { x: -340, z: 960, n: 'Atakule önü' }, kizilayHava: { x: 0, z: 0, n: 'Kızılay (havada)' },
});
CHARS.find(c => c.id === 'murat').missions.push({ title: 'Hattı Kaçır', reward: 420, steps: [
  S('garRay', 'Ankara Garı’ndaki banliyö trenine bin (E)', { need: 'train', wait: 0.5, r: 70 }),
  S('etimesgutRay', 'Treni Etimesgut İstasyonu’nda durdur', { need: 'train', wait: 2, r: 30, limit: 240 }),
  S('sincanRay', 'Treni Sincan İstasyonu’na götür ve durdur', { need: 'train', wait: 2, r: 30, limit: 240 })] });
CHARS.find(c => c.id === 'burak').missions.push({ title: 'Havalimanı Transferi', reward: 380, steps: [
  S('kizilay', 'Kızılay’da yolcuyu al', { need: 'taxi', wait: 2 }),
  S('havalimani', 'Yolcuyu Esenboğa Havalimanı’nda indir', { need: 'taxi', wait: 2, r: 30, limit: 210 })] });
CHARS.find(c => c.id === 'robot').missions.push({ title: 'Gökyüzü Zaman Turu', reward: 600, steps: [
  S('apron', 'Esenboğa’daki uçağa bin (E)', { need: 'plane', wait: 0.5, r: 80 }),
  S('kizilayHava', 'Kızılay üzerinde 90 m yüksekliğe çık', { need: 'plane', alt: 90, r: 450, wait: 1 }),
  S('pist', 'Esenboğa pistine geri dön ve in', { need: 'plane', wait: 2, r: 120, ground: true })] });
CHARS.find(c => c.id === 'selin').missions.push({ title: 'Helikopterle Teslimat', reward: 500, steps: [
  S('helipad', 'Etlik helikopter pistindeki helikoptere bin (E)', { need: 'heli', wait: 0.5, r: 30 }),
  S('atakuleKon', 'Paketi Atakule önüne indir: helikopterle kon', { need: 'heli', wait: 2, r: 45, ground: true, limit: 300 })] });

/* ================= OYUN DURUMU ================= */''')
open(p,'w',encoding='utf-8').write(s)
print('ok')
