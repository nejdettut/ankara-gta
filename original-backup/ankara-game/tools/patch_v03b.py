p='/home/claude/ankara-game/src/game.js'
s=open(p,encoding='utf-8').read()
def rep(o,n,c=1):
    global s
    assert s.count(o)==c,(s.count(o),o[:80]); s=s.replace(o,n)

# --- kavşak parçalarını tek mesh'te birleştir (çizim çağrısı azalt)
a=s.index("  const asph = new T.MeshLambertMaterial({ color: 0x34353a")
b=s.index("})();",a)
s=s[:a]+r'''  { const pos = [], nor = [], yy = 0.13;
    for (const I of INTERS) {
      const x0 = I.x - I.v.w / 2, x1 = I.x + I.v.w / 2, z0 = I.z - I.h.w / 2, z1 = I.z + I.h.w / 2;
      pos.push(x0, yy, z1, x1, yy, z1, x1, yy, z0, x0, yy, z1, x1, yy, z0, x0, yy, z0);
      for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x34353a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.renderOrder = 300; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
'''+s[b:]

# --- model ve veri alanları
rep("const g = new T.Group(); g.userData.legs = []; g.userData.arms = [];", "const g = new T.Group(); g.rotation.order = 'YXZ'; g.userData.legs = []; g.userData.arms = [];")
rep("vx: 0, vz: 0 };\nconst G = {", "vx: 0, vz: 0, hp: 100, jy: 0, jv: 0, atk: null, punchHand: 0, hurtT: 0 };\nconst G = {")
rep("era: false, time: 0 };", "era: false, time: 0, heat: 0, heatIdle: 0, dead: false, deadT: 0, lastStars: 0, copT: 0, sirenT: 0 };")
rep("sp: rr(1.1, 1.7), flee: 0, t: rand() * 10, road: r });", "sp: rr(1.1, 1.7), flee: 0, t: rand() * 10, road: r, hp: 100, state: 'walk', downT: 0 });")
rep("p.x = x; p.z = z; p.road = r; p.flee = 0;", "p.x = x; p.z = z; p.road = r; p.flee = 0; p.hp = 100; p.state = 'walk'; p.g.rotation.x = 0;")
rep("    const near = d2p < 300 * 300;\n    p.g.visible = near;\n    if (!near) continue;",
    "    if (p.state === 'dead') { p.downT -= dt; p.g.visible = d2p < 300 * 300; if (p.downT < 0) relocatePed(p); continue; }\n    const near = d2p < 300 * 300;\n    p.g.visible = near;\n    if (!near) continue;")
rep("    L[0].rotation.x = sw; L[1].rotation.x = -sw;\n  }\n}", "    L[0].rotation.x = sw; L[1].rotation.x = -sw;\n    { const A = p.g.userData.arms; A[0].rotation.x = -sw * 0.8; A[1].rotation.x = sw * 0.8; }\n  }\n}")
rep("v.model.visible = near;", "v.model.visible = near;") if False else None
rep("near = dx * dx + dz * dz < 900 * 900;", "near = dx * dx + dz * dz < 650 * 650;")

# --- ses efektleri
a=s.index("  horn() { if (!this.ctx) return;"); b=s.index("\n",a)+1
s=s[:b]+r'''  sfx(k, a) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (k === 'punch') { this.noise(t, 0.09, 0.55, 300); this.kick(t, 0.8); }
    else if (k === 'hurt') { this.tone(170, t, 0.22, 'sawtooth', 0.16); this.noise(t, 0.12, 0.35, 500); }
    else if (k === 'swing') this.noise(t, 0.12, 0.14, 3000);
    else if (k === 'siren') this.tone(a ? 740 : 960, t, 0.5, 'sine', 0.05);
    else if (k === 'thud') { this.kick(t, 1.0); this.noise(t, 0.2, 0.6, 200); }
  },
'''+s[b:]

# --- dövüş modülü
combat=r'''/* ================= DÖVÜŞ & ARANMA ================= */
const cops = [];
const stars = () => Math.min(5, Math.ceil(G.heat / 20));
function addHeat(n) { G.heat = Math.min(100, G.heat + n); G.heatIdle = 0; }
function hurtPlayer(n) { if (G.dead || n <= 0) return; player.hp -= n; player.hurtT = 0; Radio.sfx('hurt'); }
function animateFighter(m, sw, atk) {
  const L = m.userData.legs, A = m.userData.arms;
  L[0].rotation.x = sw; L[1].rotation.x = -sw; A[0].rotation.x = -sw * 0.8; A[1].rotation.x = sw * 0.8; A[0].rotation.z = 0; A[1].rotation.z = 0;
  if (atk) {
    const k = Math.sin(Math.PI * clamp(atk.t / atk.dur, 0, 1));
    if (atk.kind === 'punch') { A[atk.hand].rotation.x = -1.6 * k; A[atk.hand].rotation.z = (atk.hand ? 0.18 : -0.18) * k; A[1 - atk.hand].rotation.x = 0.6 * k; }
    else L[atk.hand].rotation.x = -1.5 * k;
  }
}
function startAttack(kind) {
  if (player.atk || G.dead || player.veh || G.state !== 'play') return;
  player.atk = { kind, t: 0, dur: kind === 'kick' ? 0.5 : 0.36, hit: false, hand: kind === 'kick' ? 1 : player.punchHand };
  if (kind === 'punch') player.punchHand = 1 - player.punchHand;
  Radio.init(); Radio.sfx('swing');
}
function jump() { if (G.dead || player.veh || player.jy > 0) return; player.jv = 8.5; player.jy = 0.01; }
function hurtPed(p, dmg, fx, fz) {
  p.hp -= dmg; p.flee = 4; p.h = Math.atan2(fx, fz) + rr(-0.6, 0.6); p.x += fx * 0.6; p.z += fz * 0.6;
  if (p.hp <= 0) {
    p.state = 'dead'; p.downT = 14; p.g.rotation.x = -Math.PI / 2; p.g.position.set(p.x, 0.18, p.z);
    const cash = Math.round(rr(20, 90)); G.money += cash; toast('💵 +' + cash + ' ₺', 1400); addHeat(18);
  } else addHeat(7);
}
function hurtCop(c, dmg, fx, fz) {
  c.hp -= dmg; c.stun = 0.5; c.x += fx * 0.7; c.z += fz * 0.7; addHeat(22);
  if (c.hp <= 0) { c.state = 'dead'; c.downT = 6; c.g.rotation.x = -Math.PI / 2; c.g.position.set(c.x, 0.18, c.z); addHeat(15); toast('Bir polisi indirdin!', 1800); }
}
function updateAttack(dt) {
  const a = player.atk; if (!a) return; a.t += dt;
  if (!a.hit && a.t > a.dur * 0.4) {
    a.hit = true;
    const fx = Math.sin(player.h), fz = Math.cos(player.h), rng = a.kind === 'kick' ? 2.3 : 1.9, dmg = a.kind === 'kick' ? 50 : 34;
    let hits = 0;
    for (const p of peds) { if (p.state === 'dead') continue; const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (d < rng && (dx * fx + dz * fz) / (d || 1) > 0.3) { hurtPed(p, dmg, fx, fz); hits++; } }
    for (const c of cops) { if (c.state === 'dead') continue; const dx = c.x - player.x, dz = c.z - player.z, d = Math.hypot(dx, dz); if (d < rng && (dx * fx + dz * fz) / (d || 1) > 0.3) { hurtCop(c, dmg, fx, fz); hits++; } }
    if (hits) Radio.sfx('punch');
    for (const p of peds) if (p.state !== 'dead' && Math.hypot(p.x - player.x, p.z - player.z) < 14) { p.flee = Math.max(p.flee, 3); if (p.flee < 4) p.h = Math.atan2(p.x - player.x, p.z - player.z); }
  }
  if (a.t >= a.dur) player.atk = null;
}
function runOver(v) {
  if (Math.abs(v.speed) < 5) return;
  const fx = Math.sin(v.h), fz = Math.cos(v.h), dmg = Math.abs(v.speed) > 10 ? 100 : 60, sg = Math.sign(v.speed);
  const inside = (o) => { const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 50) return false; return Math.abs(dx * fx + dz * fz) < v.d.len / 2 + 0.6 && Math.abs(dx * fz - dz * fx) < v.d.wid / 2 + 0.6; };
  let n = 0;
  for (const p of peds) if (p.state !== 'dead' && inside(p)) { hurtPed(p, dmg, fx * sg, fz * sg); n++; }
  for (const c of cops) if (c.state !== 'dead' && inside(c)) { hurtCop(c, dmg, fx * sg, fz * sg); n++; }
  if (n) Radio.sfx('thud');
}
function ejectDriver(v) {
  const g = makePerson(pick([0xc0392b, 0x2980b9, 0x27ae60, 0xd35400]), 0x2c3e50, 0xe0ac82, 0x1b1b1b); scene.add(g);
  const lx = Math.cos(v.h), lz = -Math.sin(v.h), x = v.x + lx * (v.d.wid / 2 + 1), z = v.z + lz * (v.d.wid / 2 + 1);
  g.position.set(x, 0, z);
  peds.push({ g, x, z, h: v.h + Math.PI / 2, sp: 1.4, flee: 6, t: 0, road: null, hp: 100, state: 'walk', downT: 0 });
  toast('😱 Sürücüyü araçtan attın!', 2500); addHeat(14); Radio.sfx('thud');
}
const COPSKIN = [0xf1c9a5, 0xe0ac82, 0xc68642];
function spawnCop() {
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  const rds = ROADS.filter(r => r.kind !== 'ring');
  for (let k = 0; k < 24; k++) {
    const r = pick(rds), perp = r.horiz ? Math.abs(pz - r.z0) : Math.abs(px - r.x0);
    if (perp > 120) continue;
    const sp = clamp((r.horiz ? px : pz) + rr(-130, 130), r.smin + 10, r.smax - 10), side = rand() < 0.5 ? -1 : 1;
    const x = r.horiz ? sp : r.x0 + side * (r.w / 2 + 2.2), z = r.horiz ? r.z0 + side * (r.w / 2 + 2.2) : sp;
    const d = Math.hypot(x - px, z - pz); if (d < 45 || d > 140) continue;
    const g = makePerson(0x1e3a8a, 0x111827, pick(COPSKIN), 0x111111); g.position.set(x, 0, z); scene.add(g);
    cops.push({ g, x, z, h: 0, hp: 100, state: 'chase', t: rand() * 5, atkT: 0, atk: null, downT: 0, stun: 0 }); return;
  }
}
function removeCop(i) { scene.remove(cops[i].g); cops.splice(i, 1); }
function clearCops() { while (cops.length) removeCop(cops.length - 1); }
function updateCops(dt) {
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z, st = stars();
  for (let i = cops.length - 1; i >= 0; i--) {
    const c = cops[i], dx = px - c.x, dz = pz - c.z, d = Math.hypot(dx, dz);
    if (c.state === 'dead') { c.downT -= dt; if (c.downT < 0) removeCop(i); continue; }
    if (d > 360 || (st === 0 && G.heatIdle > 6 && d > 30)) { removeCop(i); continue; }
    c.t += dt;
    let sp = 5.4 + st * 0.5; if (c.stun > 0) { c.stun -= dt; sp = 0; }
    if (d > 1.5) {
      c.h = Math.atan2(dx, dz);
      const q = { x: c.x + Math.sin(c.h) * sp * dt, z: c.z + Math.cos(c.h) * sp * dt }; pushOut(q, 0.5); c.x = q.x; c.z = q.z;
    } else if (!c.atk) { c.atkT -= dt; if (c.atkT <= 0 && !G.dead) { c.atk = { t: 0, dur: 0.4, hand: rand() < 0.5 ? 1 : 0, kind: 'punch', hit: false }; c.atkT = 0.9; } }
    if (c.atk) {
      c.atk.t += dt;
      if (!c.atk.hit && c.atk.t > 0.16) { c.atk.hit = true; if (d < 2.4 && !G.dead) hurtPlayer(player.veh ? 3 : 6 + st * 1.5); }
      if (c.atk.t >= c.atk.dur) c.atk = null;
    }
    animateFighter(c.g, d > 1.5 && sp > 0 ? Math.sin(c.t * sp * 4) * 0.6 : 0, c.atk);
    c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
  }
}
function resetCombat() {
  player.hp = 100; player.atk = null; player.jy = 0; player.jv = 0; player.hurtT = 99;
  G.heat = 0; G.heatIdle = 0; G.lastStars = 0; G.dead = false; G.copT = 0;
  clearCops(); const d = $('dead'); if (d) d.classList.add('hidden');
}
function die() {
  G.dead = true; G.deadT = 3.4; player.atk = null; if (player.veh) player.veh.speed = 0;
  $('dead').classList.remove('hidden'); Radio.sfx('thud');
}
function respawn() {
  if (player.veh) exitVehicle();
  const h = P.hacettepe; player.x = h.x; player.z = h.z; player.vx = player.vz = 0;
  const q = { x: player.x, z: player.z }; pushOut(q, 0.6); player.x = q.x; player.z = q.z;
  const fee = Math.min(G.money, 200); G.money -= fee;
  resetCombat(); toast('🏥 Hastanede ayıldın. Masraf: −' + fee + ' ₺', 4000);
  startMission(G.mi);
}
function updateCombat(dt) {
  if (G.dead) { G.deadT -= dt; if (G.deadT <= 0) respawn(); return; }
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  G.heatIdle += dt; player.hurtT += dt;
  if (player.hurtT > 8 && player.hp < 100) player.hp = Math.min(100, player.hp + 4 * dt);
  const near = cops.some(c => c.state !== 'dead' && Math.hypot(c.x - px, c.z - pz) < 22);
  if (G.heat > 0 && G.heatIdle > 8 && !near) G.heat = Math.max(0, G.heat - 3 * dt);
  const st = stars(), alive = cops.reduce((a, c) => a + (c.state !== 'dead' ? 1 : 0), 0);
  G.copT -= dt; if (alive < st * 2 && G.copT <= 0) { spawnCop(); G.copT = 1.8; }
  if (st !== G.lastStars) { if (st > G.lastStars) toast('🚨 Aranma seviyesi: ' + '★'.repeat(st), 2500); else if (st === 0) toast('✅ Polisten kurtuldun', 2500); G.lastStars = st; }
  if (st > 0) { G.sirenT -= dt; if (G.sirenT <= 0) { G.sirenT = 0.55; G.sirenAlt = !G.sirenAlt; Radio.sfx('siren', G.sirenAlt); } }
  updateAttack(dt); updateCops(dt);
  if (player.hp <= 0) die();
}

/* ================= GİRDİ ================= */'''
rep("/* ================= GİRDİ ================= */", combat)

# --- girdi
rep("  if (G.state !== 'play') return;\n  keys[e.code] = true;", "  if (G.state !== 'play' || G.dead) return;\n  keys[e.code] = true;")
rep("  if (e.code === 'KeyF') Radio.horn();", "  if (e.code === 'KeyF') Radio.horn();\n  if (e.code === 'Space' && !e.repeat) jump();\n  if (e.code === 'KeyJ' && !e.repeat) startAttack('punch');\n  if (e.code === 'KeyK' && !e.repeat) startAttack('kick');")
rep("canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });\nwindow.addEventListener('pointerup', () => { dragging = false; });",
    "let downX = 0, downY = 0;\ncanvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; downX = lastX; downY = lastY; });\nwindow.addEventListener('pointerup', (e) => {\n  if (dragging && G.state === 'play' && !bigOpen && !player.veh && Math.hypot(e.clientX - downX, e.clientY - downY) < 6) startAttack(e.button === 2 ? 'kick' : 'punch');\n  dragging = false;\n});\ncanvas.addEventListener('contextmenu', (e) => e.preventDefault());")

# --- etkileşim: sürücü indirme
rep("  v.speed = v.ai ? v.speed : 0; v.ai = null;\n  cam.dist = v.d.cam;", "  const hadDriver = !!v.ai; v.speed = v.ai ? v.speed : 0; v.ai = null; if (hadDriver) ejectDriver(v);\n  cam.dist = v.d.cam;")

# --- yürüme: zıplama, saldırı animasyonu
rep("const sp = (keys.ShiftLeft || keys.ShiftRight) ? run : base;", "const sp = ((keys.ShiftLeft || keys.ShiftRight) ? run : base) * (player.atk ? 0.5 : 1);")
rep("  Lg[0].rotation.x = sw; Lg[1].rotation.x = -sw;\n  player.y = player.ch.robot ? 0.5 + Math.sin(G.time * 3) * 0.1 : 0;",
    "  animateFighter(player.model, sw, player.atk);\n  if (player.jy > 0) { player.jv -= 24 * dt; player.jy = Math.max(0, player.jy + player.jv * dt); if (player.jy === 0) player.jv = 0; }\n  player.y = (player.ch.robot ? 0.5 + Math.sin(G.time * 3) * 0.1 : 0) + player.jy;")

# --- sürüş: çarpma hasarı, ezme
rep("  if (vehPush(v)) v.speed *= 0.55;\n  if (vehVsVeh(v)) v.speed *= 0.8;", "  if (vehPush(v)) { if (Math.abs(v.speed) > 14) hurtPlayer((Math.abs(v.speed) - 14) * 1.1); v.speed *= 0.55; }\n  if (vehVsVeh(v)) v.speed *= 0.8;\n  runOver(v);")

# --- HUD
rep("$('money').textContent = G.money.toLocaleString('tr-TR') + ' ₺';", "$('money').textContent = G.money.toLocaleString('tr-TR') + ' ₺';\n  $('hp').style.width = Math.max(0, player.hp) + '%'; { const st = stars(); $('stars').textContent = st ? '★'.repeat(st) + '☆'.repeat(5 - st) : ''; }")

# --- döngü
rep("    if (player.veh) updateDriving(dt); else updateOnFoot(dt);\n    updateWorldVehicles(dt); updatePeds(dt); updateMission(dt); updateCamera(dt); updateHUD(dt);",
    "    if (!G.dead) { if (player.veh) updateDriving(dt); else updateOnFoot(dt); }\n    updateWorldVehicles(dt); updatePeds(dt); updateMission(dt); updateCombat(dt); updateCamera(dt); updateHUD(dt);")
rep("  G.money = 0; setEra(false);", "  G.money = 0; setEra(false); resetCombat();")
rep("  if (bigOpen) toggleBig();\n", "  if (bigOpen) toggleBig();\n  clearCops();\n")
rep("window.__ankara = { step,", "window.__ankara = { cops, peds, startAttack, jump, addHeat, hurtPlayer, spawnCop, step,")
open(p,'w',encoding='utf-8').write(s)

t=open('/home/claude/ankara-game/src/template.html',encoding='utf-8').read()
def trep(o,n):
    global t
    assert t.count(o)==1,o[:60]; t=t.replace(o,n)
trep('<div id="bl" class="panel"><div id="money">0 ₺</div></div>','<div id="bl" class="panel"><div id="stars"></div><div id="money">0 ₺</div><div id="hpw"><div id="hp"></div></div></div>')
trep("#bigmap{position:fixed","#stars{color:#ffd54a;font-size:18px;letter-spacing:2px;min-height:22px}\n#hpw{height:8px;background:rgba(255,255,255,.18);border-radius:4px;margin-top:6px;overflow:hidden;width:150px}\n#hp{height:100%;width:100%;background:#e53935;transition:width .15s}\n#dead{position:fixed;inset:0;z-index:25;background:rgba(90,0,0,.55);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;pointer-events:none}\n#dead div{font-size:clamp(46px,9vw,110px);font-weight:900;letter-spacing:.2em;color:#ff5252;text-shadow:0 4px 18px #000}\n#dead small{font-size:16px;opacity:.9}\n#bigmap{position:fixed")
trep('<div id="bigmap" class="hidden">','<div id="dead" class="hidden"><div>ÖLDÜN</div><small>Hastaneye kaldırılıyorsun… −₺200</small></div>\n<div id="bigmap" class="hidden">')
trep("<kbd>Space</kbd> el freni","<kbd>Space</kbd> el freni / zıpla &nbsp; <kbd>J</kbd> / sol tık yumruk &nbsp; <kbd>K</kbd> / sağ tık tekme")
open('/home/claude/ankara-game/src/template.html','w',encoding='utf-8').write(t)
print('ok')
