import re
p='src/game.js'; s=open(p,encoding='utf-8').read()
def between(s,a,b,new):
    i=s.index(a); j=s.index(b,i); return s[:i]+new+s[j:]
# --- AI
s=between(s,'/* ---- trafik yapay zekâsı ---- */','/* ================= İNSANLAR',r'''/* ---- trafik yapay zekâsı ---- */
const _wp = {};
function aiPlace(v) {
  const a = v.ai, off = a.w.oneway ? a.lane : Math.min(a.w.w * 0.25, 3.4);
  wayPoint(a.w, a.s, a.dir, off, _wp); return _wp;
}
function aiAttach(v, w, s, dir) {
  v.ai = { w, s, prev: s, dir: w.oneway ? 1 : dir, k: rr(0.8, 1.1), lane: rr(1, Math.max(1.2, w.w * 0.3)) };
  const p = aiPlace(v); v.x = p.x; v.z = p.z; v.h = p.h;
}
let relocBudget = 0;
function relocateAI(v) {
  if (relocBudget <= 0 || !DRIVE.length) return; relocBudget--;
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  for (let k = 0; k < 18; k++) {
    const w = pick(DRIVE); if (w.c > 6 && rand() < 0.6) continue;
    const s = rr(0, w.len), dir = rand() < 0.5 ? 1 : -1;
    aiAttach(v, w, s, dir);
    const d = Math.hypot(v.x - px, v.z - pz);
    if (d > 120 && d < 650) { v.speed = 6; return; }
  }
  v.ai.w = null; v.x = 1e7;
}
function aiTurn(a, k) {
  const cand = NIDX.get(a.w.pts[k * 2] + ',' + a.w.pts[k * 2 + 1]); if (!cand) return false;
  const opts = cand.filter(e => e.w !== a.w && e.w.drive);
  if (!opts.length) return false;
  const e = pick(opts), n = e.w.pts.length / 2;
  let dir = e.i === 0 ? 1 : e.i === n - 1 ? -1 : (rand() < 0.5 ? 1 : -1);
  if (e.w.oneway) { if (e.i === n - 1) return false; dir = 1; }
  a.w = e.w; a.s = e.w.cum[e.i]; a.prev = a.s; a.dir = dir; a.s += dir * 0.3; a.lane = rr(1, Math.max(1.2, e.w.w * 0.3)); return true;
}
function updateAI(v, dt) {
  const a = v.ai; if (!a.w) return;
  const fx = Math.sin(v.h), fz = Math.cos(v.h);
  let block = false;
  for (const o of vehicles) {
    if (o === v) continue;
    const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 900) continue; const d = dx * fx + dz * fz;
    if (d > 0 && d < 8 + v.speed * 0.9) { if (Math.abs(dx * fz - dz * fx) < 2.6) { block = true; break; } }
  }
  if (!block && player.onFoot) {
    const dx = player.x - v.x, dz = player.z - v.z, d = dx * fx + dz * fz;
    if (d > 0 && d < 8 && Math.abs(dx * fz - dz * fx) < 2.5) block = true;
  }
  const w = a.w, tgt = (w.kind === 'ring' ? 24 : w.kind === 'arterial' ? 15 : 9) * a.k;
  v.speed += clamp((block ? 0 : tgt) - v.speed, -22 * dt, 5 * dt);
  a.prev = a.s; a.s += a.dir * Math.max(v.speed, 0) * dt;
  const P = w.cum;
  for (let k = 1; k < P.length - 1; k++) {
    const c = P[k];
    if (a.dir > 0 ? (a.prev < c && a.s >= c) : (a.prev > c && a.s <= c)) { if (rand() < 0.3 && aiTurn(a, k)) break; }
  }
  const W = a.w;
  if (a.s > W.len || a.s < 0) {
    const endK = a.s > W.len ? W.cum.length - 1 : 0;
    if (!aiTurn(a, endK)) { if (W.oneway) { v.ai.w = null; v.x = 1e7; return; } a.s = clamp(a.s, 0, W.len); a.dir *= -1; }
  }
  const p = aiPlace(v), k = Math.min(1, 6 * dt);
  if (Math.hypot(p.x - v.x, p.z - v.z) > 30) { v.x = p.x; v.z = p.z; v.h = p.h; return; }
  v.x += (p.x - v.x) * k; v.z += (p.z - v.z) * k; v.h += angDiff(v.h, p.h) * Math.min(1, 5 * dt);
}

''')
# --- peds
s=between(s,'function buildPeds() {','function updatePeds(dt) {',r'''function walkPoint(cx, cz, rmin, rmax) {
  if (!WALK.length) return null;
  for (let k = 0; k < 30; k++) {
    const w = pick(WALK), s = rr(0, w.len), o = {}, side = rand() < 0.5 ? 1 : -1;
    wayPoint(w, s, 1, w.c >= 10 ? 0 : side * (w.w / 2 + 2.3), o);
    const d = Math.hypot(o.x - cx, o.z - cz); if (d < rmin || d > rmax) continue;
    const q = { x: o.x, z: o.z }; if (pushOut(q, 0.5)) continue;
    return { x: o.x, z: o.z, h: o.h + (rand() < 0.5 ? 0 : Math.PI), w };
  }
  return null;
}
function buildPeds() {
  const shirts = [0xc0392b, 0x2980b9, 0x27ae60, 0x8e44ad, 0xf39c12, 0x34495e, 0xecf0f1, 0xd35400];
  const skins = [0xf1c9a5, 0xe0ac82, 0xc68642, 0x8d5524];
  for (let i = 0; i < 140; i++) {
    const g = makePerson(pick(shirts), pick([0x2c3e50, 0x34495e, 0x1b1b1b, 0x5d6d7e]), pick(skins), pick([0x1b1b1b, 0x3b2a1a, 0x6b4a2b, 0x9aa0a6]));
    g.position.set(1e7, 0, 0); g.visible = false; scene.add(g);
    peds.push({ g, x: 1e7, z: 0, h: 0, sp: rr(1.1, 1.7), flee: 0, t: rand() * 10, road: null, hp: 100, state: 'walk', downT: 0 });
  }
}
function relocatePed(p) {
  if (pedBudget <= 0) return; pedBudget--;
  const q = walkPoint(player.x, player.z, 25, 300); if (!q) { p.x = 1e7; return; }
  p.x = q.x; p.z = q.z; p.road = q.w; p.flee = 0; p.hp = 100; p.state = 'walk'; p.g.rotation.x = 0; p.h = q.h; p.g.position.set(q.x, 0, q.z);
}
let pedBudget = 0;
''')
# --- traffic
s=between(s,'function buildTraffic() {','function spawnSpecials() {',r'''function buildTraffic() {
  for (let i = 0; i < 70; i++) {
    const t = rand();
    const type = t < 0.62 ? 'sedan' : t < 0.78 ? 'taxi' : t < 0.9 ? 'dolmus' : 'bus';
    const v = spawnVehicle(type, 1e7, 0, 0);
    v.ai = { w: null, s: 0, prev: 0, dir: 1, k: 1, lane: 1 };
  }
}

''')
s=between(s,'function spawnSpecials() {','/* ================= GÖREV SİSTEMİ',r'''function spawnSpecials() {
  if (typeof spawnRealSpecials === 'function') spawnRealSpecials();
}

''')
s=s.replace("if (v.ai && (v.x - player.x) ** 2 + (v.z - player.z) ** 2 > 850 * 850) relocateAI(v);","if (v.ai && (!v.ai.w || (v.x - player.x) ** 2 + (v.z - player.z) ** 2 > 800 * 800)) relocateAI(v);")
s=s.replace("function updateWorldVehicles(dt) {\n","function updateWorldVehicles(dt) {\n  relocBudget = 4; pedBudget = 8;\n")
# --- cops
s=between(s,'function spawnCop() {','function removeCop(i)',r'''function spawnCop() {
  const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
  const q = walkPoint(px, pz, 45, 140); if (!q) return;
  const g = makePerson(0x1e3a8a, 0x111827, pick(COPSKIN), 0x111111); g.position.set(q.x, 0, q.z); scene.add(g);
  cops.push({ g, x: q.x, z: q.z, h: 0, hp: 100, state: 'chase', t: rand() * 5, atkT: 0, atk: null, downT: 0, stun: 0 });
}
''')
open(p,'w',encoding='utf-8').write(s)
