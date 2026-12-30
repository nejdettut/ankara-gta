/* ==========================================================================
   ANKARA GERÇEK HARİTA — v3.0 Gameplay Depth Module
   Module: src/modules/world_gameplay_v3.js
   Provides (window.AnkaraModules.WorldV3):
     1. AdvancedPolice: 3★+ Roadblocks, 4★–5★ Police Helicopter w/ Spotlight,
        and YAKALANDIN (BUSTED) arrest tension + Ankara Emniyet respawn
     2. InteractiveSpots: Cafes/Büfe (HP/Stamina heal) & Ankara Wardrobe Outfits
     3. GarageEconomy: Vehicle ownership/purchasing + persistent Engine/Brake/
        Nitro/Armor upgrades (saved in localStorage)
     4. StreetEvents: 3 Ankara Street Races (w/ 3D checkpoints + AI rival) &
        Dynamic Roadside Breakdown Assistance events
   ========================================================================== */
(function () {
  'use strict';

  const root = window;
  root.AnkaraModules = root.AnkaraModules || {};

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const gH = (x, z) => (typeof root.groundHeight === 'function' ? root.groundHeight(x, z) : 0);

  /* ========================================================================
     1. PERSISTENT ECONOMY, WARDROBE & GARAGE UPGRADES
     ======================================================================== */
  const ECON_KEY = 'ankara_gta_v3_econ';
  const FREE_VEHICLES = ['sedan', 'hatch', 'hatchback', 'taxi', 'van'];
  const VEHICLE_PRICES = {
    sedan: 0, hatch: 0, hatchback: 0, taxi: 0, van: 0,
    dolmus: 900, suv: 1200, bus: 2000, sport: 2500, police: 3200
  };
  const UPGRADE_DEFS = [
    { id: 'engine', name: 'Motor & Turbo', icon: '⚡', desc: '+%10 son hız ve +%12 ivme / seviye', prices: [350, 800, 1500] },
    { id: 'brakes', name: 'Fren & Süspansiyon', icon: '🛞', desc: '+%14 fren gücü ve +%8 yol tutuş / seviye', prices: [300, 700, 1300] },
    { id: 'nitro',  name: 'Nitro Sistemi', icon: '🔥', desc: '+%25 nitro kapasitesi & dolum hızı / seviye', prices: [400, 900, 1600] },
    { id: 'armor',  name: 'Zırh & Şasi', icon: '🛡️', desc: '+%35 araç dayanıklılığı & darbe emilimi', prices: [350, 850, 1500] },
  ];
  const OUTFITS = [
    { id: 'default',  name: 'Varsayılan',        top: null,     pants: 0x2c3e50, icon: '👕' },
    { id: 'sport',    name: 'Ankara Spor',       top: 0x0ea5e9, pants: 0x1e293b, icon: '🏃' },
    { id: 'suit',     name: 'Takım Elbise',      top: 0x1f2937, pants: 0x111827, icon: '🤵' },
    { id: 'night',    name: 'Gece Siyahı',       top: 0x0f172a, pants: 0x090d16, icon: '🕶️' },
    { id: 'agucu',    name: 'Ankaragücü',        top: 0xfacc15, pants: 0x1d4ed8, icon: '💛' },
    { id: 'gbirligi', name: 'Gençlerbirliği',    top: 0xdc2626, pants: 0x111827, icon: '❤️' },
  ];

  const GarageEconomy = {
    data: null,

    load() {
      if (this.data) return this.data;
      const def = {
        owned: ['sedan', 'hatch', 'hatchback', 'taxi', 'van'],
        upgrades: { engine: 0, brakes: 0, nitro: 0, armor: 0 },
        outfit: 'default',
        racesWon: [],
        freeUnlockAll: false,
      };
      try {
        const raw = localStorage.getItem(ECON_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.data = Object.assign({}, def, parsed, {
            upgrades: Object.assign({}, def.upgrades, parsed.upgrades || {}),
            owned: Array.from(new Set(def.owned.concat(parsed.owned || []))),
          });
          return this.data;
        }
      } catch (e) { /* ignore */ }
      this.data = def;
      return this.data;
    },

    save() {
      try { localStorage.setItem(ECON_KEY, JSON.stringify(this.load())); } catch (e) { /* ignore */ }
    },

    isOwned(typeId) {
      const d = this.load();
      if (d.freeUnlockAll || (VEHICLE_PRICES[typeId] || 0) <= 0) return true;
      return d.owned.includes(typeId);
    },

    getPrice(typeId) { return VEHICLE_PRICES[typeId] || 0; },

    buyVehicle(typeId, G) {
      const price = this.getPrice(typeId);
      if (this.isOwned(typeId)) return { ok: true, already: true };
      if (!G || (G.money || 0) < price) return { ok: false, need: price };
      G.money -= price;
      const d = this.load();
      if (!d.owned.includes(typeId)) d.owned.push(typeId);
      this.save();
      return { ok: true, price };
    },

    getUpgradeLevel(id) {
      return clamp(this.load().upgrades[id] || 0, 0, 3);
    },

    buyUpgrade(id, G) {
      const def = UPGRADE_DEFS.find(u => u.id === id);
      if (!def) return { ok: false };
      const cur = this.getUpgradeLevel(id);
      if (cur >= 3) return { ok: false, maxed: true };
      const price = def.prices[cur];
      if (!G || (G.money || 0) < price) return { ok: false, need: price };
      G.money -= price;
      this.load().upgrades[id] = cur + 1;
      this.save();
      return { ok: true, level: cur + 1, price };
    },

    unlockAllFree() {
      const d = this.load();
      d.freeUnlockAll = true;
      for (const k of Object.keys(VEHICLE_PRICES)) if (!d.owned.includes(k)) d.owned.push(k);
      this.save();
    },

    getPhysicsMultipliers() {
      const u = this.load().upgrades;
      return {
        speedMul: 1 + (u.engine || 0) * 0.10,
        accMul:   1 + (u.engine || 0) * 0.12,
        brakeMul: 1 + (u.brakes || 0) * 0.14,
        gripMul:  1 + (u.brakes || 0) * 0.08,
        nitroCap: 100 + (u.nitro || 0) * 25,
        nitroRegenMul: 1 + (u.nitro || 0) * 0.25,
        armorMul: 1 + (u.armor || 0) * 0.35,
      };
    },

    applyOutfit(player, outfitId) {
      const d = this.load();
      if (outfitId) { d.outfit = outfitId; this.save(); }
      const def = OUTFITS.find(o => o.id === d.outfit) || OUTFITS[0];
      if (!player || !player.model) return def;
      const topCol = def.top !== null ? def.top : (player.ch ? player.ch.col : 0x2980b9);
      const pantsCol = def.pants;
      player.model.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.color) return;
        const nm = (o.name || '').toLowerCase();
        if (nm.includes('torso') || nm.includes('jacket') || nm.includes('shirt') || nm.includes('chest') || nm.includes('arm')) {
          if (o.material.clone && !o.userData._outfitCloned) { o.material = o.material.clone(); o.userData._outfitCloned = true; }
          o.material.color.setHex(topCol);
        } else if (nm.includes('leg') || nm.includes('pant') || nm.includes('pelvis') || nm.includes('hip')) {
          if (o.material.clone && !o.userData._outfitCloned) { o.material = o.material.clone(); o.userData._outfitCloned = true; }
          o.material.color.setHex(pantsCol);
        }
      });
      // Fallback: tint first torso/limb meshes if unnamed
      let tagged = false;
      player.model.traverse(o => { if (o.userData && o.userData._outfitCloned) tagged = true; });
      if (!tagged && player.model.children && player.model.children.length > 0) {
        const ud = player.model.userData || {};
        if (ud.torso && ud.torso.material && ud.torso.material.color) ud.torso.material.color.setHex(topCol);
        if (ud.body && ud.body.material && ud.body.material.color) ud.body.material.color.setHex(topCol);
        if (ud.arms) ud.arms.forEach(a => a.traverse(m => { if (m.isMesh && m.material && m.material.color && m.position.y > -0.25) m.material.color.setHex(topCol); }));
        if (ud.legs) ud.legs.forEach(l => l.traverse(m => { if (m.isMesh && m.material && m.material.color) m.material.color.setHex(pantsCol); }));
      }
      return def;
    }
  };

  /* ========================================================================
     2. ADVANCED POLICE AI: 3★ ROADBLOCKS, 4★–5★ HELICOPTER, BUSTED MECHANIC
     ======================================================================== */
  const AdvancedPolice = {
    roadblocks: [],   // { group, cars[], x, z }
    heli: null,       // { group, rotor, tailRotor, spotCone, spotPool, redGlow, blueGlow, x, y, z, h, soundNode }
    bustedMeter: 0,
    bustedEl: null,
    rbTimer: 0,
    heliActive: false,

    ensureBustedBar() {
      if (this.bustedEl) return this.bustedEl;
      const hud = document.getElementById('hud');
      if (!hud) return null;
      const el = document.createElement('div');
      el.id = 'bustedMeter';
      el.className = 'panel hidden';
      el.style.cssText = 'position:absolute;left:50%;top:112px;transform:translateX(-50%);padding:8px 16px;min-width:260px;text-align:center;border:1.5px solid rgba(96,165,250,.75);background:rgba(10,18,36,.88)';
      el.innerHTML = '<div style="font-size:12.5px;font-weight:900;letter-spacing:.12em;color:#93c5fd;margin-bottom:5px">🚔 POLİS ETRAFINI SARDI — KAÇ!</div><div style="height:7px;background:rgba(255,255,255,.14);border-radius:99px;overflow:hidden"><div id="bustedFill" style="height:100%;width:0%;background:linear-gradient(90deg,#3b82f6,#ef4444);transition:width .08s"></div></div>';
      hud.appendChild(el);
      this.bustedEl = el;
      return el;
    },

    buildHelicopter(T, scene) {
      if (this.heli) return this.heli;
      const g = new T.Group();
      g.name = 'AnkaraPoliceHeli';
      const darkBlue = new T.MeshStandardMaterial({ color: 0x0f2557, metalness: 0.45, roughness: 0.35 });
      const white = new T.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.25, roughness: 0.4 });
      const glass = new T.MeshStandardMaterial({ color: 0x0b1622, metalness: 0.85, roughness: 0.12, transparent: true, opacity: 0.78 });
      const metal = new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });

      const body = new T.Mesh(new T.BoxGeometry(2.2, 1.85, 5.2), darkBlue);
      body.position.set(0, 0.2, 0);
      g.add(body);
      const stripe = new T.Mesh(new T.BoxGeometry(2.26, 0.42, 4.6), white);
      stripe.position.set(0, 0.12, -0.1);
      g.add(stripe);
      const nose = new T.Mesh(new T.BoxGeometry(1.9, 1.35, 1.6), glass);
      nose.position.set(0, 0.05, 2.9);
      nose.rotation.x = 0.28;
      g.add(nose);
      const boom = new T.Mesh(new T.BoxGeometry(0.45, 0.55, 5.2), darkBlue);
      boom.position.set(0, 0.45, -4.8);
      g.add(boom);
      const fin = new T.Mesh(new T.BoxGeometry(0.18, 1.8, 0.9), white);
      fin.position.set(0, 0.95, -7.2);
      g.add(fin);

      // Skids
      for (const sx of [-1.15, 1.15]) {
        const skid = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 4.6, 6), metal);
        skid.rotation.x = Math.PI / 2;
        skid.position.set(sx, -1.15, 0.3);
        g.add(skid);
      }

      // Main rotor
      const rotor = new T.Group();
      rotor.position.set(0, 1.45, 0);
      const b1 = new T.Mesh(new T.BoxGeometry(10.5, 0.06, 0.34), metal);
      const b2 = new T.Mesh(new T.BoxGeometry(0.34, 0.06, 10.5), metal);
      rotor.add(b1, b2);
      g.add(rotor);

      // Tail rotor
      const tailRotor = new T.Group();
      tailRotor.position.set(0.24, 0.95, -7.2);
      const tb = new T.Mesh(new T.BoxGeometry(0.06, 1.8, 0.16), metal);
      tailRotor.add(tb);
      g.add(tailRotor);

      // Red/Blue strobes
      const redMat = new T.MeshBasicMaterial({ color: 0xff2222 });
      const blueMat = new T.MeshBasicMaterial({ color: 0x3b82f6 });
      const redL = new T.Mesh(new T.SphereGeometry(0.22, 8, 6), redMat);
      redL.position.set(1.15, -0.4, 0.6);
      const blueL = new T.Mesh(new T.SphereGeometry(0.22, 8, 6), blueMat);
      blueL.position.set(-1.15, -0.4, 0.6);
      g.add(redL, blueL);

      // Volumetric Searchlight Cone pointing down
      const coneGeo = new T.ConeGeometry(9.5, 58, 20, 1, true);
      coneGeo.translate(0, -29, 0);
      const coneMat = new T.MeshBasicMaterial({
        color: 0xe6f2ff, transparent: true, opacity: 0.16,
        blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false
      });
      const spotCone = new T.Mesh(coneGeo, coneMat);
      spotCone.position.set(0, -0.8, 2.2);
      g.add(spotCone);

      // Ground spotlight circle
      const poolGeo = new T.CircleGeometry(10.5, 24);
      poolGeo.rotateX(-Math.PI / 2);
      const poolMat = new T.MeshBasicMaterial({
        color: 0xdbeafe, transparent: true, opacity: 0.34,
        blending: T.AdditiveBlending, depthWrite: false
      });
      const spotPool = new T.Mesh(poolGeo, poolMat);
      spotPool.renderOrder = 38;
      scene.add(spotPool);

      scene.add(g);
      this.heli = { group: g, rotor, tailRotor, spotCone, spotPool, redL, blueL, x: 0, y: 60, z: 0, h: 0, orbitA: 0 };
      return this.heli;
    },

    spawnRoadblock(ctx) {
      const { T, scene, player, DRIVE, wayPoint, spawnVehicle, vehicles, spawnCop } = ctx;
      if (!DRIVE || !DRIVE.length || this.roadblocks.length >= 2) return;
      const px = player.veh ? player.veh.x : player.x;
      const pz = player.veh ? player.veh.z : player.z;
      const ph = player.veh ? player.veh.h : player.h;
      const fwdX = Math.sin(ph), fwdZ = Math.cos(ph);

      // Scan road segments to reliably find a road 85-270m ahead of the player
      let best = null, bestScore = 1e9;
      const wp = {};
      const stride = Math.max(1, Math.floor(DRIVE.length / 400));
      for (let i = 0; i < DRIVE.length; i += stride) {
        const w = DRIVE[i];
        if (!w || w.len < 22) continue;
        wayPoint(w, w.len * 0.5, 1, 0, wp);
        const dx = wp.x - px, dz = wp.z - pz;
        const dist = Math.hypot(dx, dz);
        if (dist < 85 || dist > 270) continue;
        const dot = (dx * fwdX + dz * fwdZ) / (dist || 1);
        if (dot < 0.15) continue;
        const score = Math.abs(dist - 155) - dot * 75;
        if (score < bestScore) { bestScore = score; best = { x: wp.x, z: wp.z, h: wp.h, w: w.w || 9 }; }
      }
      if (!best) return;

      const rbGrp = new T.Group();
      const gy = gH(best.x, best.z);
      rbGrp.position.set(best.x, gy, best.z);
      rbGrp.rotation.y = best.h;

      const redMat = new T.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
      const whtMat = new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
      const coneMat = new T.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.4 });
      const halfW = clamp((best.w || 9) * 0.42, 3.0, 6.0);

      // Striped police barriers across the lane
      for (const sx of [-halfW * 0.45, halfW * 0.45]) {
        const bar = new T.Mesh(new T.BoxGeometry(2.4, 0.95, 0.25), redMat);
        bar.position.set(sx, 0.55, 0);
        const stripe = new T.Mesh(new T.BoxGeometry(1.1, 0.96, 0.27), whtMat);
        stripe.position.set(sx, 0.55, 0);
        rbGrp.add(bar, stripe);
      }
      for (let c = -2; c <= 2; c++) {
        const cone = new T.Mesh(new T.ConeGeometry(0.24, 0.72, 8), coneMat);
        cone.position.set(c * (halfW * 0.45), 0.36, -2.6);
        rbGrp.add(cone);
      }
      scene.add(rbGrp);

      // Spawn 2 angled barricade police cruisers
      const cars = [];
      const cs = Math.cos(best.h), sn = Math.sin(best.h);
      for (const side of [-1, 1]) {
        const lx = side * (halfW * 0.65);
        const lz = 2.4;
        const cx = best.x + lx * cs + lz * sn;
        const cz = best.z - lx * sn + lz * cs;
        const v = spawnVehicle('police', cx, cz, best.h + side * 1.15, { color: 0x102555 });
        v.isPoliceCruiser = true;
        v.isRoadblockCar = true;
        v.sirenActive = true;
        if (v.model && v.model.userData) v.model.userData.sirenState = 1;
        cars.push(v);
      }
      if (spawnCop) { spawnCop(); }
      this.roadblocks.push({ group: rbGrp, cars, x: best.x, z: best.z });
      if (ctx.toast) ctx.toast('🚧 Polis ileride yol barikatı kurdu!', 2600);
    },

    clear(ctx) {
      const scene = ctx && ctx.scene;
      const vehicles = ctx && ctx.vehicles;
      for (const rb of this.roadblocks) {
        if (scene && rb.group) scene.remove(rb.group);
        for (const c of rb.cars) {
          if (ctx && ctx.player && ctx.player.veh === c) { c.isRoadblockCar = false; continue; }
          if (scene && c.model) scene.remove(c.model);
          if (vehicles) { const ix = vehicles.indexOf(c); if (ix >= 0) vehicles.splice(ix, 1); }
        }
      }
      this.roadblocks = [];
      if (this.heli) {
        this.heli.group.visible = false;
        this.heli.spotPool.visible = false;
      }
      this.heliActive = false;
      this.bustedMeter = 0;
      if (this.bustedEl) this.bustedEl.classList.add('hidden');
    },

    update(dt, ctx) {
      const { T, scene, player, stars, cops, policeCars, G, ATM, onBusted } = ctx;
      const st = stars ? stars() : 0;
      const px = player.veh ? player.veh.x : player.x;
      const pz = player.veh ? player.veh.z : player.z;
      const py = gH(px, pz) + (player.veh ? (player.veh.alt || 0) : player.jy || 0);

      if (st <= 0 || G.dead || player.ug) {
        if (this.roadblocks.length || this.heliActive || this.bustedMeter > 0) this.clear(ctx);
        return;
      }

      // 1) 3★+ Roadblocks
      if (st >= 3) {
        this.rbTimer -= dt;
        if (this.rbTimer <= 0 && this.roadblocks.length < 2) {
          this.spawnRoadblock(ctx);
          this.rbTimer = 14;
        }
        for (let i = this.roadblocks.length - 1; i >= 0; i--) {
          const rb = this.roadblocks[i];
          if (Math.hypot(rb.x - px, rb.z - pz) > 360) {
            scene.remove(rb.group);
            for (const c of rb.cars) {
              if (player.veh === c) { c.isRoadblockCar = false; continue; }
              scene.remove(c.model);
              const ix = ctx.vehicles.indexOf(c); if (ix >= 0) ctx.vehicles.splice(ix, 1);
            }
            this.roadblocks.splice(i, 1);
          }
        }
      }

      // 2) 4★–5★ Police Helicopter w/ Sweeping Searchlight
      if (st >= 4) {
        const h = this.buildHelicopter(T, scene);
        if (!this.heliActive) {
          this.heliActive = true;
          h.x = px - 140; h.z = pz - 140; h.y = py + 58;
          h.group.visible = true; h.spotPool.visible = true;
          if (ctx.toast) ctx.toast('🚁 Ankara Emniyet Polis Helikopteri takibe katıldı!', 3200);
        }
        h.orbitA += dt * (st >= 5 ? 0.52 : 0.36);
        const rad = st >= 5 ? 28 : 42;
        const tx = px + Math.cos(h.orbitA) * rad;
        const tz = pz + Math.sin(h.orbitA) * rad;
        const ty = Math.max(py + 46, gH(tx, tz) + 46);
        h.x += (tx - h.x) * Math.min(1, dt * 1.9);
        h.z += (tz - h.z) * Math.min(1, dt * 1.9);
        h.y += (ty - h.y) * Math.min(1, dt * 2.2);
        h.h = Math.atan2(px - h.x, pz - h.z);
        h.group.position.set(h.x, h.y, h.z);
        h.group.rotation.set(0.10, h.h, Math.sin(h.orbitA) * 0.14);
        h.rotor.rotation.y += dt * 32;
        h.tailRotor.rotation.x += dt * 48;
        const flash = Math.floor(G.time * 9) % 2 === 0;
        h.redL.visible = flash;
        h.blueL.visible = !flash;
        // Aim spotlight cone toward player
        const sdx = px - h.x, sdz = pz - h.z, sdy = (py - h.y);
        const horiz = Math.hypot(sdx, sdz) || 1;
        h.spotCone.rotation.x = clamp(Math.atan2(horiz, Math.abs(sdy)), -0.75, 0.75);
        const nightBoost = 0.20 + (ATM ? ATM.night * 0.36 : 0.15);
        h.spotCone.material.opacity = nightBoost * 0.6;
        h.spotPool.material.opacity = nightBoost;
        h.spotPool.position.set(px + Math.sin(G.time * 1.7) * 2.5, gH(px, pz) + 0.25, pz + Math.cos(G.time * 1.3) * 2.5);
      } else if (this.heliActive && this.heli) {
        this.heliActive = false;
        this.heli.group.visible = false;
        this.heli.spotPool.visible = false;
      }

      // 3) YAKALANDIN (BUSTED) Mechanic
      const speed = player.veh ? Math.abs(player.veh.speed || 0) : Math.hypot(player.vx || 0, player.vz || 0);
      let nearThreat = false;
      if (cops) {
        for (let i = 0; i < cops.length; i++) {
          const c = cops[i];
          if (c.state !== 'dead' && Math.hypot(c.x - px, c.z - pz) < 6.8) { nearThreat = true; break; }
        }
      }
      if (!nearThreat && policeCars) {
        for (let i = 0; i < policeCars.length; i++) {
          const pc = policeCars[i];
          if (Math.hypot(pc.x - px, pc.z - pz) < 9.5 && Math.abs(pc.speed || 0) < 5) { nearThreat = true; break; }
        }
      }
      const cornered = nearThreat && speed < 3.6 && !(player.veh && player.veh.fly && player.veh.alt > 2);
      if (cornered) {
        this.bustedMeter = Math.min(1, this.bustedMeter + dt / 2.8);
      } else {
        this.bustedMeter = Math.max(0, this.bustedMeter - dt * 0.65);
      }
      const el = this.ensureBustedBar();
      if (el) {
        if (this.bustedMeter > 0.04) {
          el.classList.remove('hidden');
          const fill = document.getElementById('bustedFill');
          if (fill) fill.style.width = Math.round(this.bustedMeter * 100) + '%';
        } else {
          el.classList.add('hidden');
        }
      }
      if (this.bustedMeter >= 1 && typeof onBusted === 'function') {
        this.bustedMeter = 0;
        if (el) el.classList.add('hidden');
        onBusted(st);
      }
    }
  };

  /* ========================================================================
     3. INTERACTIVE ANKARA SPOTS (CAFES / BÜFE HEAL & BOUTIQUE WARDROBE)
     ======================================================================== */
  const InteractiveSpots = {
    spots: [],
    group: null,

    init(T, scene, LL) {
      if (this.group) return;
      this.group = new T.Group();
      this.group.name = 'AnkaraInteractiveSpots';
      const defs = [
        { id: 'cafe_kizilay', kind: 'cafe', name: 'Kızılay Simit & Çay',  lat: 39.9203, lon: 32.8555, price: 25 },
        { id: 'cafe_tunali',  kind: 'cafe', name: 'Tunalı Kafe & Kahve',  lat: 39.9052, lon: 32.8602, price: 30 },
        { id: 'cafe_ulus',    kind: 'cafe', name: 'Ulus Döner & Ayran',   lat: 39.9418, lon: 32.8552, price: 25 },
        { id: 'cafe_bahceli', kind: 'cafe', name: '7. Cadde Pastanesi',   lat: 39.9181, lon: 32.8260, price: 30 },
        { id: 'cafe_cankaya', kind: 'cafe', name: 'Atakule Seyir Kafe',   lat: 39.8862, lon: 32.8565, price: 35 },
        { id: 'shop_kizilay', kind: 'wardrobe', name: 'Kızılay Giyim & Stil', lat: 39.9219, lon: 32.8528, price: 0 },
        { id: 'shop_tunali',  kind: 'wardrobe', name: 'Tunalı Butik',         lat: 39.9036, lon: 32.8614, price: 0 },
      ];
      const ringGeo = new T.RingGeometry(1.5, 2.2, 24);
      ringGeo.rotateX(-Math.PI / 2);
      for (const d of defs) {
        const pt = LL(d.lat, d.lon);
        const gy = gH(pt.x, pt.z);
        const col = d.kind === 'cafe' ? 0x34d399 : 0xa78bfa;
        const mat = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, side: T.DoubleSide, depthWrite: false });
        const ring = new T.Mesh(ringGeo, mat);
        ring.position.set(pt.x, gy + 0.25, pt.z);
        ring.renderOrder = 39;
        this.group.add(ring);
        this.spots.push(Object.assign({}, d, { x: pt.x, z: pt.z, ring }));
      }
      scene.add(this.group);
    },

    findNearest(x, z, maxDist) {
      let best = null, bd = maxDist || 5.5;
      for (const s of this.spots) {
        const d = Math.hypot(s.x - x, s.z - z);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    },

    getPrompt(player) {
      if (player.veh || player.ug) return '';
      const s = this.findNearest(player.x, player.z, 5.2);
      if (!s) return '';
      if (s.kind === 'cafe') return 'E  ☕ ' + s.name + ' (Can yenile • ' + s.price + ' ₺)';
      return 'E  👕 ' + s.name + ' (Kıyafet değiştir)';
    },

    tryInteract(player, G, toast, sfx) {
      if (player.veh || player.ug) return false;
      const s = this.findNearest(player.x, player.z, 5.2);
      if (!s) return false;
      if (s.kind === 'cafe') {
        if (player.hp >= 99 && (player.stamina || 100) >= 98) {
          toast('☕ Canın ve enerjin zaten tam!', 1800);
          return true;
        }
        const cost = Math.min(G.money || 0, s.price);
        G.money = Math.max(0, (G.money || 0) - cost);
        player.hp = 100;
        player.stamina = 100;
        if (sfx) sfx('win');
        toast('☕ ' + s.name + ': Çay & simit iyi geldi! Can + Enerji %100' + (cost ? ' (−' + cost + ' ₺)' : ' (İkram!)'), 2800);
        return true;
      }
      if (s.kind === 'wardrobe') {
        const d = GarageEconomy.load();
        const curIdx = Math.max(0, OUTFITS.findIndex(o => o.id === d.outfit));
        const next = OUTFITS[(curIdx + 1) % OUTFITS.length];
        GarageEconomy.applyOutfit(player, next.id);
        if (sfx) sfx('win');
        toast(next.icon + ' Kıyafet değiştirildi: ' + next.name, 2200);
        return true;
      }
      return false;
    },

    update(time) {
      for (let i = 0; i < this.spots.length; i++) {
        const s = this.spots[i];
        const gy = gH(s.x, s.z);
        s.ring.position.y = gy + 0.25;
        const sc = 0.94 + Math.sin(time * 3.2 + i) * 0.08;
        s.ring.scale.set(sc, 1, sc);
      }
    }
  };

  /* ========================================================================
     4. STREET RACES & DYNAMIC ROADSIDE BREAKDOWN EVENTS
     ======================================================================== */
  const STREET_RACES = [
    {
      id: 'race_ataturk',
      name: 'Atatürk Bulvarı Sprint',
      desc: 'Kızılay’dan Kavaklıdere ve Atakule’ye tam gaz sokak yarışı!',
      reward: 750,
      limit: 125,
      pts: [
        [39.9205, 32.8542], [39.9145, 32.8555], [39.9070, 32.8588],
        [39.8980, 32.8582], [39.8868, 32.8562]
      ]
    },
    {
      id: 'race_eskisehir',
      name: 'Eskişehir Yolu Drag',
      desc: 'Söğütözü’nden ODTÜ ve Bilkent kavşağına yüksek hızlı düzlük yarışı.',
      reward: 950,
      limit: 145,
      pts: [
        [39.9110, 32.8050], [39.9055, 32.7850], [39.8965, 32.7680],
        [39.8860, 32.7520], [39.8740, 32.7420]
      ]
    },
    {
      id: 'race_kale',
      name: 'Ulus & Kale Tırmanışı',
      desc: 'Gençlik Parkı’ndan Ulus’a ve Ankara Kalesi eteklerine teknik tırmanış.',
      reward: 800,
      limit: 115,
      pts: [
        [39.9365, 32.8510], [39.9415, 32.8545], [39.9408, 32.8615], [39.9412, 32.8655]
      ]
    }
  ];

  const StreetEvents = {
    activeRace: null,
    gateMesh: null,
    rivalCar: null,
    breakdown: null,
    breakdownCooldown: 55,

    getRaces() { return STREET_RACES; },

    ensureGate(T, scene) {
      if (this.gateMesh) return this.gateMesh;
      const g = new T.Group();
      const ring = new T.Mesh(
        new T.TorusGeometry(6.2, 0.36, 10, 32),
        new T.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
      );
      ring.position.y = 4.6;
      const pillarGeo = new T.CylinderGeometry(0.25, 0.35, 22, 8);
      const pillarMat = new T.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.25, depthWrite: false });
      const beam = new T.Mesh(pillarGeo, pillarMat);
      beam.position.y = 11;
      g.add(ring, beam);
      g.visible = false;
      scene.add(g);
      this.gateMesh = g;
      return g;
    },

    startRace(raceId, ctx) {
      const def = STREET_RACES.find(r => r.id === raceId) || STREET_RACES[0];
      const { T, scene, LL, player, nearestSeg, tp, spawnVehicle, toast, beacon } = ctx;
      this.stopRace(ctx);
      const pts = def.pts.map(p => LL(p[0], p[1]));
      const startPt = pts[0], nextPt = pts[1];
      const h = Math.atan2(nextPt.x - startPt.x, nextPt.z - startPt.z);

      // Snap start to nearest road if available
      const seg = nearestSeg ? nearestSeg(startPt.x, startPt.z, 120, 8) : null;
      const sx = seg ? seg.px : startPt.x, sz = seg ? seg.pz : startPt.z;
      if (!player.veh) {
        const v = spawnVehicle('sport', sx, sz, h, { owner: player.ch ? player.ch.id : 'deniz', color: 0xef4444 });
        v._fromGarage = true;
        player.veh = v; player.onFoot = false; if (player.model) player.model.visible = false;
      } else {
        player.veh.x = sx; player.veh.z = sz; player.veh.h = h; player.veh.speed = 0;
      }
      if (tp) tp(sx, sz);

      // Spawn AI Rival car next to player
      const rx = sx + Math.cos(h) * 3.6, rz = sz - Math.sin(h) * 3.6;
      const rival = spawnVehicle('sport', rx, rz, h, { color: 0x06b6d4 });
      rival._isRaceRival = true;
      rival.speed = 0;
      this.rivalCar = rival;

      this.activeRace = {
        def, pts, cpIndex: 1, rivalCp: 1, elapsed: 0, countdown: 3.0, started: false
      };
      const gate = this.ensureGate(T, scene);
      gate.visible = true;
      const cp = pts[1];
      gate.position.set(cp.x, gH(cp.x, cp.z), cp.z);
      if (beacon) { beacon.visible = true; beacon.position.set(cp.x, gH(cp.x, cp.z), cp.z); }
      if (toast) toast('🏁 ' + def.name + ' başlıyor! 3... 2... 1...', 3000);
      return true;
    },

    stopRace(ctx) {
      if (this.gateMesh) this.gateMesh.visible = false;
      if (this.rivalCar && ctx && ctx.scene) {
        ctx.scene.remove(this.rivalCar.model);
        if (ctx.vehicles) {
          const ix = ctx.vehicles.indexOf(this.rivalCar);
          if (ix >= 0) ctx.vehicles.splice(ix, 1);
        }
      }
      this.rivalCar = null;
      this.activeRace = null;
    },

    spawnBreakdown(ctx) {
      const { T, scene, player, DRIVE, wayPoint, spawnVehicle, toast } = ctx;
      if (this.breakdown || !DRIVE || !DRIVE.length) return;
      const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
      const wp = {};
      for (let tries = 0; tries < 30; tries++) {
        const w = DRIVE[Math.floor(Math.random() * DRIVE.length)];
        if (!w || w.len < 30) continue;
        wayPoint(w, w.len * 0.5, 1, (w.w || 8) * 0.32, wp);
        const d = Math.hypot(wp.x - px, wp.z - pz);
        if (d > 110 && d < 260) {
          const car = spawnVehicle('sedan', wp.x, wp.z, wp.h, { color: 0xf59e0b });
          car._isBreakdown = true;
          car.hp = 22;
          const marker = new T.Mesh(
            new T.RingGeometry(2.6, 3.3, 20).rotateX(-Math.PI / 2),
            new T.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78, side: T.DoubleSide, depthWrite: false })
          );
          marker.position.set(wp.x, gH(wp.x, wp.z) + 0.25, wp.z);
          scene.add(marker);
          this.breakdown = { car, marker, x: wp.x, z: wp.z, ttl: 80 };
          if (toast) toast('🔧 Yakında arıza yapmış bir araç var! Yardım ederek 220 ₺ kazanabilirsin.', 3600);
          return;
        }
      }
    },

    clearBreakdown(ctx) {
      if (!this.breakdown) return;
      if (ctx && ctx.scene) {
        ctx.scene.remove(this.breakdown.marker);
        if (this.breakdown.car !== (ctx.player && ctx.player.veh)) {
          ctx.scene.remove(this.breakdown.car.model);
          if (ctx.vehicles) {
            const ix = ctx.vehicles.indexOf(this.breakdown.car);
            if (ix >= 0) ctx.vehicles.splice(ix, 1);
          }
        }
      }
      this.breakdown = null;
    },

    getPrompt(player) {
      if (this.breakdown && !player.ug) {
        const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
        if (Math.hypot(this.breakdown.x - px, this.breakdown.z - pz) < 9.0) {
          return 'E  🔧 Arızalı araca yardım et (+220 ₺)';
        }
      }
      return '';
    },

    tryInteract(ctx) {
      if (!this.breakdown) return false;
      const { player, G, toast, sfx } = ctx;
      const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
      if (Math.hypot(this.breakdown.x - px, this.breakdown.z - pz) < 9.0) {
        G.money = (G.money || 0) + 220;
        if (sfx) sfx('win');
        if (toast) toast('🔧 Arızalı aracı tamir ettin! +220 ₺ ödül kazandın!', 3200);
        this.clearBreakdown(ctx);
        this.breakdownCooldown = 95;
        return true;
      }
      return false;
    },

    update(dt, ctx) {
      const { player, G, toast, sfx, beacon } = ctx;

      // Active Street Race update
      if (this.activeRace) {
        const r = this.activeRace;
        const px = player.veh ? player.veh.x : player.x, pz = player.veh ? player.veh.z : player.z;
        if (!r.started) {
          const prev = Math.ceil(r.countdown);
          r.countdown -= dt;
          if (player.veh) player.veh.speed *= 0.2;
          const cur = Math.ceil(r.countdown);
          if (cur !== prev && cur > 0 && toast) toast('🏁 ' + cur + '...', 900);
          if (r.countdown <= 0) {
            r.started = true;
            if (toast) toast('🚀 BAŞLA! Kontrol noktalarından geç!', 1800);
          }
          return true;
        }
        r.elapsed += dt;
        const cp = r.pts[r.cpIndex];
        if (this.gateMesh) {
          this.gateMesh.visible = true;
          this.gateMesh.position.set(cp.x, gH(cp.x, cp.z), cp.z);
          this.gateMesh.rotation.y += dt * 1.4;
        }
        if (beacon) { beacon.visible = true; beacon.position.set(cp.x, gH(cp.x, cp.z), cp.z); }

        // Move AI rival smoothly toward checkpoints
        if (this.rivalCar) {
          const rv = this.rivalCar;
          const rcp = r.pts[Math.min(r.rivalCp, r.pts.length - 1)];
          const dx = rcp.x - rv.x, dz = rcp.z - rv.z, dist = Math.hypot(dx, dz);
          rv.h = Math.atan2(dx, dz);
          rv.speed = Math.min(34, rv.speed + 12 * dt);
          rv.x += Math.sin(rv.h) * rv.speed * dt;
          rv.z += Math.cos(rv.h) * rv.speed * dt;
          if (dist < 16 && r.rivalCp < r.pts.length - 1) r.rivalCp++;
        }

        // Check player checkpoint hit
        if (Math.hypot(cp.x - px, cp.z - pz) < 22) {
          r.cpIndex++;
          if (sfx) sfx('win');
          if (r.cpIndex >= r.pts.length) {
            const rivalWon = this.rivalCar && r.rivalCp >= r.pts.length - 1 && Math.hypot(r.pts[r.pts.length - 1].x - this.rivalCar.x, r.pts[r.pts.length - 1].z - this.rivalCar.z) < 18;
            const prize = rivalWon ? Math.round(r.def.reward * 0.5) : r.def.reward;
            G.money = (G.money || 0) + prize;
            const ed = GarageEconomy.load();
            if (!ed.racesWon.includes(r.def.id)) { ed.racesWon.push(r.def.id); GarageEconomy.save(); }
            if (toast) toast((rivalWon ? '🥈 Yarışı 2. bitirdin! +' : '🏆 YARIŞI KAZANDIN! +') + prize + ' ₺ (' + r.elapsed.toFixed(1) + ' sn)', 4500);
            this.stopRace(ctx);
            return false;
          } else if (toast) {
            toast('⚡ Kontrol Noktası ' + r.cpIndex + '/' + (r.pts.length - 1), 1400);
          }
        }
        if (r.elapsed > r.def.limit) {
          if (toast) toast('⏱️ Yarış süresi doldu!', 2800);
          this.stopRace(ctx);
          return false;
        }
        return true;
      }

      // Dynamic Roadside Breakdown Event
      if (this.breakdown) {
        this.breakdown.ttl -= dt;
        const sc = 0.9 + Math.sin(G.time * 4) * 0.12;
        this.breakdown.marker.scale.set(sc, 1, sc);
        if (this.breakdown.ttl <= 0) {
          this.clearBreakdown(ctx);
          this.breakdownCooldown = 75;
        }
      } else if (G.state === 'play' && !player.ug) {
        this.breakdownCooldown -= dt;
        if (this.breakdownCooldown <= 0) {
          this.spawnBreakdown(ctx);
          this.breakdownCooldown = 90;
        }
      }
      return false;
    }
  };

  root.AnkaraModules.WorldV3 = {
    GarageEconomy,
    UPGRADE_DEFS,
    OUTFITS,
    VEHICLE_PRICES,
    AdvancedPolice,
    InteractiveSpots,
    StreetEvents,
    STREET_RACES,
  };
})();
