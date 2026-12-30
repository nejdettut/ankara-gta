/* ================= v0.6: TREN, SİMGE YAPILAR, HAVALİMANI, AĞAÇ/LAMBA ================= */
const SUPPRESS = [];
let RAILR = null;
const _rp = {};
function railPos(s, o) {
  const R = RAILR, n = R.cum.length; s = clamp(s, 0, R.len);
  let lo = 0, hi = n - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (R.cum[m] <= s) lo = m; else hi = m; }
  const ax = R.pts[lo * 2], az = R.pts[lo * 2 + 1], bx = R.pts[lo * 2 + 2], bz = R.pts[lo * 2 + 3], sl = R.cum[lo + 1] - R.cum[lo] || 1, t = (s - R.cum[lo]) / sl;
  o.x = ax + (bx - ax) * t; o.z = az + (bz - az) * t; o.tx = (bx - ax) / sl; o.tz = (bz - az) / sl; return o;
}
function railSet(v) { railPos(v.rs, _rp); v.x = _rp.x; v.z = _rp.z; v.h = Math.atan2(_rp.tx * v.rdir, _rp.tz * v.rdir); }
function setupRail(R) {
  const pts = R.pts, n = pts.length / 2; R.cum = new Float32Array(n);
  for (let i = 1; i < n; i++) R.cum[i] = R.cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  R.len = R.cum[n - 1]; RAILR = R;
  const o = {};
  for (const st of R.stations) {
    railPos(st.s, o); const yaw = Math.atan2(o.tx, o.tz);
    for (const side of [-1, 1]) {
      const g = new T.Group(); g.position.set(st.x, 0, st.z); g.rotation.y = yaw;
      bx(g, 4.2, 1.1, 80, 0xb8b4a8, side * 5.2, 0, 0); bx(g, 5.4, 0.3, 66, 0x3e6a99, side * 5.2, 5, 0);
      for (let i = -3; i <= 3; i++) bx(g, 0.3, 4, 0.3, 0x55595e, side * 5.2, 1.1, i * 10);
      scene.add(g);
    }
    label(st.n + ' İstasyonu', st.x, 26, st.z, 100, '#a5d6ff'); LANDMARK_DOTS.push({ name: st.n + ' İst.', x: st.x, z: st.z, color: '#a5d6ff' });
  }
  const ST = R.stations;
  const mk = (ti, dir, dwell) => {
    railPos(ST[ti].s, o); const v = spawnVehicle('train', o.x, o.z, 0); v.rail = true; v.rs = ST[ti].s; v.rdir = dir; v.autoRail = { ti, dir, dwell }; railSet(v); return v;
  };
  mk(2, 1, 900); mk(1, -1, 20); mk(3, -1, 40);
}
function trainRunOver(v) {
  const half = v.d.len / 2, sh = Math.sin(v.h), ch = Math.cos(v.h);
  const loc = (x, z) => { const dx = x - v.x, dz = z - v.z; return [dx * sh + dz * ch, dx * ch - dz * sh]; };
  for (const p of peds) if (p.state !== 'dead') { const [a, l] = loc(p.x, p.z); if (Math.abs(a) < half && Math.abs(l) < 2.4) hurtPed(p, 100, Math.sign(l) || 1, 0); }
  for (const c of cops) if (c.state !== 'dead') { const [a, l] = loc(c.x, c.z); if (Math.abs(a) < half && Math.abs(l) < 2.4) hurtCop(c, 100, Math.sign(l) || 1, 0); }
  for (const o of vehicles) if (o !== v && !o.rail && !o.fly && o !== player.veh) {
    const [a, l] = loc(o.x, o.z); if (Math.abs(a) < half && Math.abs(l) < 3.4) { if (o.ai) relocateAI(o); else { o.x += ch * 12 * (Math.sign(l) || 1); o.z -= sh * 12 * (Math.sign(l) || 1); o.speed = 0; } Radio.sfx('thud'); }
  }
}
function updateTrainAuto(v, dt) {
  const a = v.autoRail, ST = RAILR.stations;
  if (!a) { if (Math.abs(v.speed) > 0.05) { v.speed *= Math.max(0, 1 - 0.4 * dt); v.rs = clamp(v.rs + v.rdir * v.speed * dt, 0, RAILR.len); railSet(v); } return; }
  if (a.dwell > 0) {
    a.dwell -= dt; v.speed = 0;
    if (a.dwell <= 0) { a.ti += a.dir; if (a.ti < 0 || a.ti >= ST.length) { a.dir = -a.dir; a.ti += 2 * a.dir; } v.rdir = a.dir; railSet(v); }
    return;
  }
  const tgt = ST[a.ti].s, rem = (tgt - v.rs) * a.dir, target = Math.min(24, Math.sqrt(2 * 3.2 * Math.max(rem - 1, 0)) + 0.8);
  v.speed += clamp(target - v.speed, -3.5 * dt, 2.2 * dt); v.rs += a.dir * v.speed * dt;
  if (rem < 0.8 && v.speed < 1.5) { v.rs = tgt; v.speed = 0; a.dwell = 12; }
  railSet(v);
  v.hitT = (v.hitT || 0) - dt;
  if (v.speed > 3) {
    trainRunOver(v);
    if (!player.veh && !G.dead && v.hitT <= 0) { const dx = player.x - v.x, dz = player.z - v.z, al = dx * Math.sin(v.h) + dz * Math.cos(v.h), la = dx * Math.cos(v.h) - dz * Math.sin(v.h); if (Math.abs(al) < v.d.len / 2 + 1 && Math.abs(la) < 2.3) { v.hitT = 0.6; hurtPlayer(60); Radio.sfx('thud'); } }
  }
}
function updateTrainPlayer(v, dt) {
  const th = keys.KeyW || keys.ArrowUp, br = keys.KeyS || keys.ArrowDown, half = v.d.len / 2;
  if (th) v.speed += 6 * dt * (1 - Math.max(0, v.speed) / 48);
  if (br) v.speed -= (v.speed > 0.5 ? 14 : 4) * dt;
  if (!th && !br) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 0.8 * dt);
  if (keys.Space) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 30 * dt);
  v.speed = clamp(v.speed, -6, 46);
  v.rs += v.rdir * v.speed * dt;
  if (v.rs < half || v.rs > RAILR.len - half) { v.rs = clamp(v.rs, half, RAILR.len - half); if (v.speed) toast('Hat sonu!', 1500); v.speed = 0; }
  railSet(v);
  if (Math.abs(v.speed) > 3) trainRunOver(v);
}

/* ---- gerçek konumlarda simge yapılar ---- */
function suppress(x, z, r) { SUPPRESS.push({ x, z, r }); }
function suppressRect(x0, x1, z0, z1) { SUPPRESS.push({ x0, x1, z0, z1 }); }
function buildRealLandmarks() {
  // Kocatepe Camii
  { const X = P.kocatepe.x, Z = P.kocatepe.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 56, 10, 56, 0xe9e2d0, 0, 0, 0);
    const dome = new T.Mesh(new T.SphereGeometry(17, 24, 12, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); dome.position.y = 10; g.add(dome);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const hd = new T.Mesh(new T.SphereGeometry(8, 14, 8, 0, TAU, 0, Math.PI / 2), mat(0x86a3ab)); hd.position.set(sx * 22, 10, sz * 22); g.add(hd);
      cyl(g, 1.5, 1.8, 62, 0xf3efe4, sx * 34, 0, sz * 34, 12); cyl(g, 2.6, 2.6, 1, 0xd9d3c3, sx * 34, 40, sz * 34, 12);
      const tip = new T.Mesh(new T.ConeGeometry(2, 9, 12), mat(0x8a8d92)); tip.position.set(sx * 34, 66, sz * 34); g.add(tip); colCirc(X + sx * 34, Z + sz * 34, 2.6);
    }
    scene.add(g); colBox(X - 28, X + 28, Z - 28, Z + 28); suppress(X, Z, 62); landmark('Kocatepe Camii', X, Z, 90, 80); }
  // Anıtkabir
  { const X = P.anit.x, Z = P.anit.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 150, 0.4, 190, 0xe3dcc8, 0, 0, 0); bx(g, 46, 16, 60, 0xe9e1cb, 0, 0.4, 0); bx(g, 50, 3, 64, 0xdad2bc, 0, 16.4, 0);
    for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) cyl(g, 1.1, 1.1, 16, 0xf1ead6, sx * 24, 0.4, -27 + i * 9, 10);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bx(g, 12, 26, 12, 0xe3dcc8, sx * 62, 0.4, sz * 82);
      const cap = new T.Mesh(new T.ConeGeometry(9, 8, 4), mat(0xb4a98f)); cap.position.set(sx * 62, 30.4, sz * 82); cap.rotation.y = Math.PI / 4; g.add(cap);
      colBox(X + sx * 62 - 6, X + sx * 62 + 6, Z + sz * 82 - 6, Z + sz * 82 + 6);
    }
    scene.add(g); colBox(X - 24, X + 24, Z - 30, Z + 30); suppress(X, Z, 120); landmark('Anıtkabir', X, Z, 55, 90, '#ff8a80'); }
  // Atakule
  { const X = P.atakule.x, Z = P.atakule.z, g = new T.Group(); g.position.set(X, 0, Z);
    cyl(g, 4, 5.4, 92, 0xd9d4ca, 0, 0, 0, 16); cyl(g, 16, 14, 9, 0xbfd6e0, 0, 90, 0, 20); cyl(g, 9, 9, 8, 0xdad6cc, 0, 99, 0, 16);
    const sp = new T.Mesh(new T.ConeGeometry(1.4, 22, 8), mat(0xaaaaaa)); sp.position.y = 118; g.add(sp);
    scene.add(g); colCirc(X, Z, 6, 125); suppress(X, Z, 14); landmark('Atakule', X, Z, 140, 70, '#ffd54a'); }
  // Ankara Kalesi
  { const X = P.kale.x, Z = P.kale.z, g = new T.Group(); g.position.set(X, 0, Z); g.scale.set(0.8, 0.8, 0.8);
    const hill = new T.Mesh(new T.CylinderGeometry(78, 90, 5, 28), mat(0x9b8f6f)); hill.position.y = 2.5; g.add(hill);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; const w = bx(g, 36, 15, 4, 0xb9a98a, Math.cos(a) * 74, 5, Math.sin(a) * 74); w.rotation.y = -a + Math.PI / 2; }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2; cyl(g, 7, 8, 24, 0xa89a7c, Math.cos(a) * 76, 5, Math.sin(a) * 76, 12);
      const cap = new T.Mesh(new T.ConeGeometry(8, 7, 12), mat(0x7a5b43)); cap.position.set(Math.cos(a) * 76, 32.5, Math.sin(a) * 76); g.add(cap); }
    bx(g, 34, 26, 34, 0xb09f80, 0, 5, 0);
    scene.add(g); colCirc(X, Z, 55, 25); suppress(X, Z, 72); landmark('Ankara Kalesi', X, Z, 60, 90, '#ffd54a'); }
  // Güvenlik Anıtı
  { const X = P.guvenpark.x, Z = P.guvenpark.z, g = new T.Group(); g.position.set(X, 0, Z);
    bx(g, 7, 4, 7, 0xd8d0bd, 0, 0, 0); cyl(g, 1.2, 1.5, 15, 0xcfc6b0, 0, 4, 0, 10);
    const f = new T.Mesh(new T.SphereGeometry(1.4, 8, 6), mat(0x8a6d3b)); f.position.y = 20.5; g.add(f); scene.add(g); landmark('Güvenpark', X, Z, 34, 60, '#8ee08e'); }
  // Gençlik Parkı dönme dolabı
  { const X = P.genclik.x + 40, Z = P.genclik.z + 40, g = new T.Group(); g.position.set(X, 0, Z);
    ferris = new T.Group(); ferris.position.y = 19; g.add(ferris);
    ferris.add(new T.Mesh(new T.TorusGeometry(16, 0.5, 6, 32), mat(0xe05b5b)));
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const sp = new T.Mesh(new T.BoxGeometry(32, 0.25, 0.25), mat(0xcccccc)); sp.rotation.z = a; ferris.add(sp);
      const cab = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), mat(i % 2 ? 0xffd54a : 0x4aa3ff)); cab.position.set(Math.cos(a) * 16, Math.sin(a) * 16, 0); ferris.add(cab); }
    bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, -1.5); bx(g, 1.2, 19, 1.2, 0x888888, 0, 0, 1.5); scene.add(g); colBox(X - 3, X + 3, Z - 3, Z + 3); }
  landmark('Gençlik Parkı', P.genclik.x, P.genclik.z, 42, 70, '#8ee08e');
  for (const k of ['ulus', 'kugulu', 'tunali', 'hacettepe', 'tbmm', 'gar']) landmark(P[k].n, P[k].x, P[k].z, 40, 70, '#ffd54a');
  for (const d of DISTR) label(d.n, d.x, 110, d.z, 300, '#ffffff');
  // Etimesgut (Güvercinlik) havalimanı
  { const cx = -10200, rz = -1560, az = -1625;
    const tex = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#2f3237'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e8e0';
      for (let x = 90; x < w - 90; x += 56) g.fillRect(x, h / 2 - 2, 30, 4);
      for (let i = 0; i < 8; i++) { g.fillRect(14, 8 + i * 6, 56, 3); g.fillRect(w - 70, 8 + i * 6, 56, 3); }
    });
    const rw = new T.Mesh(new T.PlaneGeometry(2200, 60), new T.MeshBasicMaterial({ map: tex, depthWrite: false }));
    rw.rotation.x = -Math.PI / 2; rw.position.set(cx, 0.12, rz); rw.renderOrder = 30; scene.add(rw);
    const ap = new T.Mesh(new T.PlaneGeometry(420, 80), new T.MeshBasicMaterial({ color: 0x55585e, depthWrite: false }));
    ap.rotation.x = -Math.PI / 2; ap.position.set(cx, 0.12, az); ap.renderOrder = 30; scene.add(ap);
    const g = new T.Group(); g.position.set(cx, 0, az - 70);
    bx(g, 150, 14, 50, 0xdfe6ec, 0, 0, 0); bx(g, 154, 2, 54, 0x6e7a86, 0, 14, 0); bx(g, 148, 6, 1, 0x4a6580, 0, 5, 25.2);
    cyl(g, 3, 4, 46, 0xd9dde2, 100, 0, -20, 12); cyl(g, 8, 6, 8, 0x4a6580, 100, 46, -20, 12);
    scene.add(g); colBox(cx - 75, cx + 75, az - 95, az - 45); colCirc(cx + 100, az - 90, 6);
    suppressRect(cx - 1150, cx + 1150, az - 105, rz + 60);
    landmark('Etimesgut Havalimanı', cx, az - 70, 90, 130, '#82b1ff');
    for (const x of [cx - 160, cx + 160]) setupFly(spawnVehicle('plane', x, az, Math.PI / 2));
    const tx2 = canvasTex(128, 128, (g2) => { g2.fillStyle = '#3d4147'; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = '#f4f4f0'; g2.lineWidth = 8; g2.strokeRect(10, 10, 108, 108); g2.lineWidth = 12; g2.beginPath(); g2.moveTo(40, 34); g2.lineTo(40, 94); g2.moveTo(88, 34); g2.lineTo(88, 94); g2.moveTo(40, 64); g2.lineTo(88, 64); g2.stroke(); });
    const hx = P.helipad.x, hz = P.helipad.z;
    const pad = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshBasicMaterial({ map: tx2, depthWrite: false }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(hx, 0.16, hz); pad.renderOrder = 31; scene.add(pad);
    setupFly(spawnVehicle('heli', hx, hz, 0)); label('Helikopter Pisti', hx, 40, hz, 70, '#82b1ff'); LANDMARK_DOTS.push({ name: 'Helikopter pisti', x: hx, z: hz, color: '#82b1ff' }); }
}
function spawnRealSpecials() { buildRealLandmarks(); }

/* ---- ağaç & lamba örnekleri ---- */
let TREE_G = null;
function addTileDeco(t) {
  if (!TREE_G) {
    TREE_G = { crown: new T.IcosahedronGeometry(3.2, 0), trunk: new T.CylinderGeometry(0.35, 0.45, 4, 6), cm: new T.MeshLambertMaterial({ color: 0xffffff }), tm: mat(0x6b4f32),
      pole: new T.CylinderGeometry(0.12, 0.16, 7, 6), head: new T.BoxGeometry(1.4, 0.25, 0.5), pm: mat(0x55595e), hm: new T.MeshBasicMaterial({ color: 0xfff2c0 }) };
  }
  const spots = t.trees.slice(), lamps = [];
  for (const w of t.ways) {
    if (!w.drive || w.len < 30) continue;
    if (w.c >= 4 && w.c <= 7 && w.w >= 6) for (let s = rr(8, 30); s < w.len - 8; s += rr(22, 36)) for (const side of [-1, 1]) if (rand() < 0.5) { const o = {}; wayPoint(w, s, 1, side * (w.w / 2 + 3), o); spots.push([o.x, o.z]); }
    if (w.c >= 2 && w.c <= 5) for (let s = 10, k = 0; s < w.len - 8; s += 42, k++) { const side = k % 2 ? 1 : -1, o = {}; wayPoint(w, s, 1, side * (w.w / 2 + 2.6), o); lamps.push([o.x, o.z, o.h + (side > 0 ? Math.PI / 2 : -Math.PI / 2)]); }
  }
  const keep = [];
  for (const p of spots) { if (keep.length >= 700) break; const q = { x: p[0], z: p[1] }; if (!pushOut(q, 1.2)) keep.push(p); }
  const m = new T.Matrix4(), col = new T.Color();
  if (keep.length) {
    const crown = new T.InstancedMesh(TREE_G.crown, TREE_G.cm, keep.length), trunk = new T.InstancedMesh(TREE_G.trunk, TREE_G.tm, keep.length);
    keep.forEach((p, i) => { const s = rr(0.8, 1.35); m.makeScale(s, s, s).setPosition(p[0], 5.2 * s, p[1]); crown.setMatrixAt(i, m); col.setHSL(rr(0.22, 0.3), rr(0.35, 0.5), rr(0.28, 0.4)); crown.setColorAt(i, col); m.makeScale(s, s, s).setPosition(p[0], 2 * s, p[1]); trunk.setMatrixAt(i, m); });
    crown.castShadow = true; crown.frustumCulled = false; trunk.frustumCulled = false; t.group.add(crown, trunk);
  }
  if (lamps.length) {
    const pole = new T.InstancedMesh(TREE_G.pole, TREE_G.pm, lamps.length), head = new T.InstancedMesh(TREE_G.head, TREE_G.hm, lamps.length), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(1, 1, 1), ps = new T.Vector3();
    lamps.forEach((l, i) => { ps.set(l[0], 3.5, l[1]); m.compose(ps, q.identity(), sc); pole.setMatrixAt(i, m); e.set(0, l[2], 0); q.setFromEuler(e); ps.set(l[0], 7, l[1]); m.compose(ps, q, sc); head.setMatrixAt(i, m); });
    pole.frustumCulled = false; head.frustumCulled = false; t.group.add(pole, head);
  }
}
