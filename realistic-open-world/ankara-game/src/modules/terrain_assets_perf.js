/* ==========================================================================
   ANKARA GERÇEK HARİTA — v3.0 WorldTech Module
   Module: src/modules/terrain_assets_perf.js
   Provides (window.AnkaraModules.WorldTech):
     1. DEM Terrain Elevation Engine (real Ankara hills: Kale, Çankaya, Dikmen,
        Keçiören, Anıttepe, Mamak, Gölbaşı + flat airport/lake/Kızılay masks)
        + global window.groundHeight(x, z) & window.groundNormal(x, z)
     2. Dependency-free Three.js r128 GLTF / GLB 2.0 Model Loader & Registry
     3. Inline Blob Web Worker Tile Pre-Compiler (TileWorkerPool)
     4. Adaptive Resolution Scaling (PerformanceManager / DRS)
     5. Distant Skyline Low-LOD Impostor Ring (HorizonSkyline)
   ========================================================================== */
(function () {
  'use strict';

  const root = window;
  root.AnkaraModules = root.AnkaraModules || {};

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* ========================================================================
     1. ANKARA DEM TOPOGRAPHIC ELEVATION ENGINE
     Origin (0,0) = Kızılay (39.9208, 32.8541), real Ankara elevation ~855m.
     x = East (+), z = South (+). Heights scaled to realistic drivable grades.
     ======================================================================== */
  const DEM_HILLS = [
    // { x, z, amp (m), rx, rz } — calibrated to real Ankara topography
    { name: 'Dikmen Tepesi',     x: -1650, z:  3600, amp: 52, rx: 2400, rz: 2100 },
    { name: 'Çankaya / Atakule', x:  1420, z:  3150, amp: 44, rx: 2100, rz: 1900 },
    { name: 'Ankara Kalesi',     x:  1020, z: -2420, amp: 36, rx: 950,  rz: 900  },
    { name: 'Keçiören / Etlik',  x:   650, z: -7800, amp: 38, rx: 3200, rz: 2800 },
    { name: 'Anıttepe',          x: -1470, z:  -500, amp: 14, rx: 820,  rz: 760  },
    { name: 'Mamak Sırtları',    x:  5200, z:  -650, amp: 32, rx: 2800, rz: 2500 },
    { name: 'Oran / Yıldız',     x:  1100, z:  6400, amp: 48, rx: 2800, rz: 2400 },
    { name: 'ODTÜ / Bilkent',    x: -6900, z:  4600, amp: 24, rx: 2900, rz: 2400 },
    { name: 'Pursaklar Sırtı',   x:  4200, z: -12800, amp: 30, rx: 3600, rz: 3000 },
    { name: 'İncek Tepeleri',    x: -7200, z: 12200, amp: 34, rx: 3800, rz: 3200 },
    { name: 'Gölbaşı Sırtları',  x:  1200, z: 15500, amp: 22, rx: 4200, rz: 3200 },
    { name: 'Yenimahalle Batı',  x: -4400, z: -5200, amp: 16, rx: 2200, rz: 1800 },
    // Gentle valleys (negative offset)
    { name: 'AOÇ / Etimesgut Ovası', x: -10200, z: -1560, amp: -12, rx: 3800, rz: 2600 },
  ];

  // Flatness masks (runways, lakes, Kızılay core, main rail stations stay smooth/level)
  const DEM_FLATS = [
    { x: 0,      z: 0,      rIn: 480,  rOut: 1100, targetY: 0 },    // Kızılay & Güvenpark core
    { x: -10200, z: -1560,  rIn: 1400, rOut: 2200, targetY: 0 },    // Etimesgut Airport runway & apron
    { x: 11800,  z: -22800, rIn: 2400, rOut: 3600, targetY: 0 },    // Esenboğa Airport runway
    { x: -450,   z: -1650,  rIn: 360,  rOut: 750,  targetY: 0 },    // Gençlik Parkı & Ankara Garı
    { x: -3400,  z: 15800,  rIn: 1900, rOut: 3200, targetY: 0 },    // Mogan Gölü flat water surface
    { x: 3500,   z: 10800,  rIn: 1100, rOut: 2000, targetY: 0 },    // Eymir Gölü flat water surface
  ];

  const DEM = {
    enabled: true,
    scale: 1.0,
    terrainMesh: null,
    terrainGeo: null,
    skirtMesh: null,

    height(x, z) {
      if (!this.enabled) return 0;
      let h = 0;
      for (let i = 0; i < DEM_HILLS.length; i++) {
        const p = DEM_HILLS[i];
        const dx = (x - p.x) / p.rx;
        const dz = (z - p.z) / p.rz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 9.0) {
          h += p.amp * Math.exp(-d2);
        }
      }
      // Subtle natural rolling micro-undulation outside core
      h += Math.sin(x * 0.00045 + 0.7) * Math.cos(z * 0.00042 - 0.3) * 2.2;
      h *= this.scale;

      // Apply smooth flattening masks for runways, lakes, and Kızılay basin
      for (let i = 0; i < DEM_FLATS.length; i++) {
        const f = DEM_FLATS[i];
        const d = Math.hypot(x - f.x, z - f.z);
        if (d < f.rOut) {
          const w = smoothstep(f.rIn, f.rOut, d);
          h = f.targetY + (h - f.targetY) * w;
        }
      }
      return h;
    },

    normal(x, z, out) {
      const res = out || { x: 0, y: 1, z: 0 };
      if (!this.enabled) { res.x = 0; res.y = 1; res.z = 0; return res; }
      const eps = 3.0;
      const hx0 = this.height(x - eps, z);
      const hx1 = this.height(x + eps, z);
      const hz0 = this.height(x, z - eps);
      const hz1 = this.height(x, z + eps);
      const gx = (hx1 - hx0) / (2 * eps);
      const gz = (hz1 - hz0) / (2 * eps);
      const inv = 1 / Math.hypot(gx, 1, gz);
      res.x = -gx * inv;
      res.y = inv;
      res.z = -gz * inv;
      return res;
    },

    buildTerrainMesh(T, scene, mat) {
      if (this.terrainMesh) {
        scene.remove(this.terrainMesh);
        if (this.terrainGeo) this.terrainGeo.dispose();
      }
      if (this.skirtMesh) {
        scene.remove(this.skirtMesh);
        if (this.skirtMesh.geometry) this.skirtMesh.geometry.dispose();
      }
      // High-res tessellated DEM mesh covering 56km x 56km around Ankara
      const size = 56000;
      const segs = 260;
      const geo = new T.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        pos.setY(i, this.height(vx, vz) - 0.38);
      }
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, mat);
      mesh.name = 'AnkaraDEMTerrain';
      mesh.receiveShadow = true;
      mesh.renderOrder = -30;
      scene.add(mesh);
      this.terrainGeo = geo;
      this.terrainMesh = mesh;

      // Distant flat steppe skirt beyond 56km out to 140km
      const skirtGeo = new T.RingGeometry(27500, 75000, 48, 1);
      skirtGeo.rotateX(-Math.PI / 2);
      const skirt = new T.Mesh(skirtGeo, mat);
      skirt.position.y = -0.55;
      skirt.renderOrder = -31;
      scene.add(skirt);
      this.skirtMesh = skirt;
      return mesh;
    },

    refreshMesh() {
      if (!this.terrainGeo) return;
      const pos = this.terrainGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        pos.setY(i, this.height(vx, vz) - 0.38);
      }
      pos.needsUpdate = true;
      this.terrainGeo.computeVertexNormals();
    },

    setEnabled(on, onRebuildTiles) {
      const next = !!on;
      if (this.enabled === next) return;
      this.enabled = next;
      this.refreshMesh();
      if (typeof onRebuildTiles === 'function') onRebuildTiles();
    }
  };

  // Expose global helpers so every module can query elevation cheaply
  root.groundHeight = (x, z) => DEM.height(x, z);
  root.groundNormal = (x, z, out) => DEM.normal(x, z, out);

  /* ========================================================================
     2. GLTF / GLB 2.0 MODEL LOADER & ASSET REGISTRY (Three.js r128)
     Zero external dependencies; supports binary .glb and JSON .gltf!
     Procedural models remain automatic fallback when no custom GLB is loaded.
     ======================================================================== */
  const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const COMP_ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

  function decodeBase64Uri(uri) {
    const idx = uri.indexOf(',');
    const b64 = idx >= 0 ? uri.slice(idx + 1) : uri;
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr.buffer;
  }

  function readAccessor(gltf, buffers, accIndex) {
    const acc = gltf.accessors[accIndex];
    const bv = gltf.bufferViews[acc.bufferView];
    const buf = buffers[bv.buffer || 0];
    const Ctor = COMP_ARRAYS[acc.componentType] || Float32Array;
    const elemSize = COMP_SIZES[acc.componentType] || 4;
    const numComp = TYPE_COUNTS[acc.type] || 1;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || 0;
    if (!stride || stride === elemSize * numComp) {
      return { array: new Ctor(buf, byteOffset, acc.count * numComp), itemSize: numComp, normalized: !!acc.normalized };
    }
    // De-interleave strided buffer view
    const out = new Ctor(acc.count * numComp);
    const view = new DataView(buf);
    for (let i = 0; i < acc.count; i++) {
      const base = byteOffset + i * stride;
      for (let c = 0; c < numComp; c++) {
        const off = base + c * elemSize;
        if (acc.componentType === 5126) out[i * numComp + c] = view.getFloat32(off, true);
        else if (acc.componentType === 5123) out[i * numComp + c] = view.getUint16(off, true);
        else if (acc.componentType === 5125) out[i * numComp + c] = view.getUint32(off, true);
        else if (acc.componentType === 5121) out[i * numComp + c] = view.getUint8(off);
        else if (acc.componentType === 5122) out[i * numComp + c] = view.getInt16(off, true);
        else out[i * numComp + c] = view.getInt8(off);
      }
    }
    return { array: out, itemSize: numComp, normalized: !!acc.normalized };
  }

  async function parseGLTFPayload(T, json, binChunk, baseUrl) {
    const buffers = [];
    const gltfBuffers = json.buffers || [];
    for (let i = 0; i < gltfBuffers.length; i++) {
      const b = gltfBuffers[i];
      if (!b.uri && i === 0 && binChunk) {
        buffers.push(binChunk);
      } else if (b.uri && b.uri.startsWith('data:')) {
        buffers.push(decodeBase64Uri(b.uri));
      } else if (b.uri) {
        const u = new URL(b.uri, baseUrl || location.href).href;
        const r = await fetch(u);
        buffers.push(await r.arrayBuffer());
      } else {
        buffers.push(new ArrayBuffer(b.byteLength || 0));
      }
    }

    // Load embedded / referenced textures
    const textures = [];
    const images = json.images || [];
    const gltfTex = json.textures || [];
    for (let i = 0; i < gltfTex.length; i++) {
      const imgDef = images[gltfTex[i].source];
      if (!imgDef) { textures.push(null); continue; }
      let imgUrl = null;
      let revoke = false;
      if (imgDef.bufferView !== undefined) {
        const bv = json.bufferViews[imgDef.bufferView];
        const slice = new Uint8Array(buffers[bv.buffer || 0], bv.byteOffset || 0, bv.byteLength);
        const blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
        imgUrl = URL.createObjectURL(blob);
        revoke = true;
      } else if (imgDef.uri) {
        imgUrl = imgDef.uri.startsWith('data:') ? imgDef.uri : new URL(imgDef.uri, baseUrl || location.href).href;
      }
      if (imgUrl) {
        const tex = new T.TextureLoader().load(imgUrl, () => { if (revoke) URL.revokeObjectURL(imgUrl); });
        tex.flipY = false;
        tex.encoding = T.sRGBEncoding;
        textures.push(tex);
      } else {
        textures.push(null);
      }
    }

    // Build PBR materials
    const materials = (json.materials || []).map((md) => {
      const pbr = md.pbrMetallicRoughness || {};
      const bf = pbr.baseColorFactor || [1, 1, 1, 1];
      const opts = {
        color: new T.Color(bf[0], bf[1], bf[2]),
        metalness: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.2,
        roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.65,
        side: md.doubleSided ? T.DoubleSide : T.FrontSide,
      };
      if (bf[3] < 0.99 || md.alphaMode === 'BLEND') { opts.transparent = true; opts.opacity = bf[3]; }
      if (pbr.baseColorTexture && textures[pbr.baseColorTexture.index]) opts.map = textures[pbr.baseColorTexture.index];
      if (md.emissiveFactor) opts.emissive = new T.Color(md.emissiveFactor[0], md.emissiveFactor[1], md.emissiveFactor[2]);
      return new T.MeshStandardMaterial(opts);
    });
    const defaultMat = new T.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.6, metalness: 0.15 });

    // Build nodes
    const nodes = json.nodes || [];
    const builtNodes = nodes.map((nd, idx) => {
      let obj;
      if (nd.mesh !== undefined && json.meshes && json.meshes[nd.mesh]) {
        const mdef = json.meshes[nd.mesh];
        const grp = new T.Group();
        grp.name = nd.name || mdef.name || ('mesh_' + idx);
        for (const prim of (mdef.primitives || [])) {
          const geo = new T.BufferGeometry();
          const attrs = prim.attributes || {};
          if (attrs.POSITION !== undefined) {
            const a = readAccessor(json, buffers, attrs.POSITION);
            geo.setAttribute('position', new T.BufferAttribute(a.array, a.itemSize, a.normalized));
          }
          if (attrs.NORMAL !== undefined) {
            const a = readAccessor(json, buffers, attrs.NORMAL);
            geo.setAttribute('normal', new T.BufferAttribute(a.array, a.itemSize, a.normalized));
          }
          if (attrs.TEXCOORD_0 !== undefined) {
            const a = readAccessor(json, buffers, attrs.TEXCOORD_0);
            geo.setAttribute('uv', new T.BufferAttribute(a.array, a.itemSize, a.normalized));
          }
          if (attrs.COLOR_0 !== undefined) {
            const a = readAccessor(json, buffers, attrs.COLOR_0);
            geo.setAttribute('color', new T.BufferAttribute(a.array, a.itemSize, a.normalized));
          }
          if (prim.indices !== undefined) {
            const idxAcc = readAccessor(json, buffers, prim.indices);
            geo.setIndex(new T.BufferAttribute(idxAcc.array, 1));
          }
          if (!geo.attributes.normal) geo.computeVertexNormals();
          geo.computeBoundingBox();
          geo.computeBoundingSphere();
          const mat = (prim.material !== undefined && materials[prim.material]) ? materials[prim.material] : defaultMat;
          const mesh = new T.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          grp.add(mesh);
        }
        obj = grp;
      } else {
        obj = new T.Group();
        obj.name = nd.name || ('node_' + idx);
      }
      if (nd.matrix) {
        obj.applyMatrix4(new T.Matrix4().fromArray(nd.matrix));
      } else {
        if (nd.translation) obj.position.fromArray(nd.translation);
        if (nd.rotation) obj.quaternion.fromArray(nd.rotation);
        if (nd.scale) obj.scale.fromArray(nd.scale);
      }
      return obj;
    });

    for (let i = 0; i < nodes.length; i++) {
      const ch = nodes[i].children || [];
      for (const ci of ch) if (builtNodes[ci]) builtNodes[i].add(builtNodes[ci]);
    }

    const rootGroup = new T.Group();
    const scDef = (json.scenes && json.scenes[json.scene || 0]) || null;
    const roots = scDef && scDef.nodes ? scDef.nodes : builtNodes.map((_, i) => i).filter(i => !nodes.some(n => (n.children || []).includes(i)));
    for (const ri of roots) if (builtNodes[ri]) rootGroup.add(builtNodes[ri]);

    // Build AnimationClips if present
    const clips = [];
    for (const anim of (json.animations || [])) {
      const tracks = [];
      for (const ch of (anim.channels || [])) {
        const samp = anim.samplers && anim.samplers[ch.sampler];
        if (!samp || !ch.target || ch.target.node === undefined) continue;
        const targetNode = builtNodes[ch.target.node];
        if (!targetNode) continue;
        const times = readAccessor(json, buffers, samp.input).array;
        const vals = readAccessor(json, buffers, samp.output).array;
        const path = ch.target.path;
        if (path === 'translation') tracks.push(new T.VectorKeyframeTrack(targetNode.name + '.position', times, vals));
        else if (path === 'scale') tracks.push(new T.VectorKeyframeTrack(targetNode.name + '.scale', times, vals));
        else if (path === 'rotation') tracks.push(new T.QuaternionKeyframeTrack(targetNode.name + '.quaternion', times, vals));
      }
      if (tracks.length) clips.push(new T.AnimationClip(anim.name || 'clip', -1, tracks));
    }

    return { scene: rootGroup, animations: clips, json };
  }

  const GLTFManager = {
    cache: new Map(),
    mixers: [],

    async parseArrayBuffer(T, buffer, baseUrl) {
      const dv = new DataView(buffer);
      const magic = dv.getUint32(0, true);
      if (magic === 0x46546C67) {
        // Binary GLB 2.0
        const version = dv.getUint32(4, true);
        if (version !== 2) throw new Error('Unsupported GLB version: ' + version);
        let offset = 12;
        let jsonObj = null;
        let binChunk = null;
        while (offset < buffer.byteLength) {
          const chunkLen = dv.getUint32(offset, true);
          const chunkType = dv.getUint32(offset + 4, true);
          const chunkStart = offset + 8;
          if (chunkType === 0x4E4F534A) { // JSON
            const txt = new TextDecoder('utf-8').decode(new Uint8Array(buffer, chunkStart, chunkLen));
            jsonObj = JSON.parse(txt);
          } else if (chunkType === 0x004E4942) { // BIN
            binChunk = buffer.slice(chunkStart, chunkStart + chunkLen);
          }
          offset = chunkStart + chunkLen;
        }
        if (!jsonObj) throw new Error('GLB missing JSON chunk');
        return parseGLTFPayload(T, jsonObj, binChunk, baseUrl);
      }
      // Plain JSON .gltf
      const txt = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
      return parseGLTFPayload(T, JSON.parse(txt), null, baseUrl);
    },

    async load(T, url, slotName) {
      const r = await fetch(url);
      if (!r.ok) throw new Error('GLTF fetch failed (' + r.status + '): ' + url);
      const buf = await r.arrayBuffer();
      const parsed = await this.parseArrayBuffer(T, buf, url);
      if (slotName) this.cache.set(slotName, parsed);
      return parsed;
    },

    hasSlot(slotName) { return this.cache.has(slotName); },

    cloneSlot(slotName) {
      const entry = this.cache.get(slotName);
      if (!entry) return null;
      return entry.scene.clone(true);
    },

    // Creates a valid minimal binary GLB 2.0 cube buffer (used for self-tests / custom assets)
    createSampleGLB() {
      const pos = new Float32Array([
        -0.5, 0, -0.5,  0.5, 0, -0.5,  0.5, 1, -0.5, -0.5, 1, -0.5,
        -0.5, 0,  0.5,  0.5, 0,  0.5,  0.5, 1,  0.5, -0.5, 1,  0.5,
      ]);
      const idx = new Uint16Array([
        0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,4,5, 0,5,1, 2,6,7, 2,7,3, 0,3,7, 0,7,4, 1,5,6, 1,6,2
      ]);
      const binLen = pos.byteLength + idx.byteLength;
      const binPad = (4 - (binLen % 4)) % 4;
      const binBuf = new Uint8Array(binLen + binPad);
      binBuf.set(new Uint8Array(pos.buffer), 0);
      binBuf.set(new Uint8Array(idx.buffer), pos.byteLength);

      const gltf = {
        asset: { version: '2.0', generator: 'AnkaraWorldTech' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, name: 'SampleProp' }],
        materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.95, 0.78, 0.25, 1], metallicFactor: 0.3, roughnessFactor: 0.45 } }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
        buffers: [{ byteLength: binBuf.byteLength }],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
          { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3' },
          { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
        ]
      };
      const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
      const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
      const jsonChunkLen = jsonBytes.byteLength + jsonPad;
      const totalLen = 12 + 8 + jsonChunkLen + 8 + binBuf.byteLength;
      const out = new ArrayBuffer(totalLen);
      const dv = new DataView(out);
      const u8 = new Uint8Array(out);
      dv.setUint32(0, 0x46546C67, true); // glTF
      dv.setUint32(4, 2, true);
      dv.setUint32(8, totalLen, true);
      dv.setUint32(12, jsonChunkLen, true);
      dv.setUint32(16, 0x4E4F534A, true); // JSON
      u8.set(jsonBytes, 20);
      for (let i = 0; i < jsonPad; i++) u8[20 + jsonBytes.byteLength + i] = 0x20;
      const binOff = 20 + jsonChunkLen;
      dv.setUint32(binOff, binBuf.byteLength, true);
      dv.setUint32(binOff + 4, 0x004E4942, true); // BIN
      u8.set(binBuf, binOff + 8);
      return out;
    },

    updateMixers(dt) {
      for (let i = 0; i < this.mixers.length; i++) this.mixers[i].update(dt);
    }
  };

  /* ========================================================================
     3. WEB WORKER TILE PRE-COMPILER (Inline Blob Pool)
     Offloads polygon triangulation, building filtering & tree point scatter
     off the main thread so driving at 200+ km/h stays stutter-free.
     ======================================================================== */
  const WORKER_SRC = `
    function polyArea(P) {
      var a = 0, n = P.length / 2;
      for (var i = 0, j = n - 1; i < n; j = i++) a += P[j*2]*P[i*2+1] - P[i*2]*P[j*2+1];
      return a * 0.5;
    }
    function inPoly(x, z, R) {
      var ins = false, n = R.length / 2;
      for (var i = 0, j = n - 1; i < n; j = i++) {
        var xi = R[i*2], zi = R[i*2+1], xj = R[j*2], zj = R[j*2+1];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi) ins = !ins;
      }
      return ins;
    }
    // Fast ear-clipping triangulator for simple 2D polygons (flat [x0,z0,...])
    function triangulateFlat(ring) {
      var n = ring.length / 2;
      if (n < 3) return null;
      if (n === 3) return [0, 1, 2];
      var idx = [];
      var ccw = polyArea(ring) >= 0;
      for (var i = 0; i < n; i++) idx.push(ccw ? i : (n - 1 - i));
      var out = [], guard = n * 4;
      while (idx.length > 3 && guard-- > 0) {
        var earFound = false;
        var m = idx.length;
        for (var i = 0; i < m; i++) {
          var a = idx[(i + m - 1) % m], b = idx[i], c = idx[(i + 1) % m];
          var ax = ring[a*2], az = ring[a*2+1], bx = ring[b*2], bz = ring[b*2+1], cx = ring[c*2], cz = ring[c*2+1];
          var cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
          if (cross <= 1e-6) continue;
          var anyInside = false;
          for (var k = 0; k < m; k++) {
            var p = idx[k];
            if (p === a || p === b || p === c) continue;
            var px = ring[p*2], pz = ring[p*2+1];
            var c1 = (bx - ax)*(pz - az) - (bz - az)*(px - ax);
            var c2 = (cx - bx)*(pz - bz) - (cz - bz)*(px - bx);
            var c3 = (ax - cx)*(pz - cz) - (az - cz)*(px - cx);
            if (c1 >= 0 && c2 >= 0 && c3 >= 0) { anyInside = true; break; }
          }
          if (!anyInside) {
            out.push(a, b, c);
            idx.splice(i, 1);
            earFound = true;
            break;
          }
        }
        if (!earFound) break;
      }
      if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
      return out.length >= 3 ? out : null;
    }
    function mulberry32(seed) {
      var a = seed | 0;
      return function() {
        a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    self.onmessage = function(ev) {
      var msg = ev.data;
      var D = msg.data, SUP = msg.suppress || [];
      var rng = mulberry32((msg.ti * 73856093) ^ (msg.tj * 19349663) ^ 1337);
      // Pre-triangulate areas + scatter trees/benches
      var areas = (D.a || []).slice().sort(function(a, b) {
        return Math.abs(polyArea(b.slice(1))) - Math.abs(polyArea(a.slice(1)));
      });
      var preAreas = [];
      var trees = [];
      var benches = [];
      for (var ai = 0; ai < areas.length; ai++) {
        var a = areas[ai], k = a[0], P = a.slice(1), n0 = P.length / 2;
        if (n0 < 4) continue;
        var ring = P.slice(0, (n0 - 1) * 2);
        var tri = triangulateFlat(ring);
        if (!tri) continue;
        preAreas.push({ k: k, ring: ring, tri: tri });
        if (k === 2 || k === 3) {
          var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (var i = 0; i < ring.length; i += 2) {
            if (ring[i] < x0) x0 = ring[i]; if (ring[i] > x1) x1 = ring[i];
            if (ring[i+1] < z0) z0 = ring[i+1]; if (ring[i+1] > z1) z1 = ring[i+1];
          }
          var area = Math.abs(polyArea(ring));
          var cnt = Math.min(180, Math.floor(area / (k === 2 ? 360 : 660)));
          for (var q = 0, tries = 0; q < cnt && tries < cnt * 4; tries++) {
            var x = x0 + (x1 - x0) * rng(), z = z0 + (z1 - z0) * rng();
            if (inPoly(x, z, ring)) { trees.push([x, z]); q++; }
          }
          if (k === 2 && area > 900) {
            var bCnt = Math.min(12, Math.floor(area / 1600));
            var rn = ring.length / 2;
            for (var q2 = 0, tries2 = 0; q2 < bCnt && tries2 < bCnt * 6; tries2++) {
              var idx = Math.floor(rng() * rn), idx1 = (idx + 1) % rn;
              var p0x = ring[idx*2], p0z = ring[idx*2+1], p1x = ring[idx1*2], p1z = ring[idx1*2+1];
              var dx = p1x - p0x, dz = p1z - p0z, el = Math.hypot(dx, dz);
              if (el < 8) continue;
              var f = 0.2 + rng() * 0.6, bx = p0x + dx * f, bz = p0z + dz * f;
              var nx = -dz / el, nz = dx / el;
              var ox = bx + nx * 2.2, oz = bz + nz * 2.2;
              if (!inPoly(ox, oz, ring)) { ox = bx - nx * 2.2; oz = bz - nz * 2.2; if (!inPoly(ox, oz, ring)) continue; }
              benches.push([ox, oz, Math.atan2(dx, dz)]); q2++;
            }
          }
        }
      }
      // Pre-filter buildings against road segments & suppress zones + pre-triangulate roofs
      var rsg = [];
      var roads = D.r || [];
      for (var ri = 0; ri < roads.length; ri++) {
        var r = roads[ri], c = r[0], fl = r[2];
        if (c > 8 || (fl & 6)) continue;
        for (var pi = 5; pi < r.length - 2; pi += 2) rsg.push(r[pi], r[pi+1], r[pi+2], r[pi+3]);
      }
      var preBuildings = [];
      var blds = D.b || [];
      for (var bi = 0; bi < blds.length; bi++) {
        var b = blds[bi], h = Math.max(3, b[0]), cat = b[1], P = b.slice(2), n0 = P.length / 2;
        if (n0 < 4) continue;
        var bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
        for (var i = 0; i < n0; i++) {
          var px = P[i*2], pz = P[i*2+1];
          if (px < bx0) bx0 = px; if (px > bx1) bx1 = px;
          if (pz < bz0) bz0 = pz; if (pz > bz1) bz1 = pz;
        }
        var span = false;
        for (var k = 0; k < rsg.length && !span; k += 4) {
          var ax = rsg[k], az = rsg[k+1], cx = rsg[k+2], cz = rsg[k+3];
          if (Math.max(ax, cx) < bx0 || Math.min(ax, cx) > bx1 || Math.max(az, cz) < bz0 || Math.min(az, cz) > bz1) continue;
          if (inPoly(ax + (cx - ax) * 0.25, az + (cz - az) * 0.25, P) ||
              inPoly(ax + (cx - ax) * 0.50, az + (cz - az) * 0.50, P) ||
              inPoly(ax + (cx - ax) * 0.75, az + (cz - az) * 0.75, P)) span = true;
        }
        if (span) continue;
        var bcx = (bx0 + bx1) * 0.5, bcz = (bz0 + bz1) * 0.5, sup = false;
        for (var s = 0; s < SUP.length; s++) {
          var q = SUP[s];
          if (q.r ? (bcx - q.x)*(bcx - q.x) + (bcz - q.z)*(bcz - q.z) < q.r*q.r : (bcx > q.x0 && bcx < q.x1 && bcz > q.z0 && bcz < q.z1)) { sup = true; break; }
        }
        if (sup) continue;
        var ring = P.slice(0, (n0 - 1) * 2);
        if (polyArea(ring) < 0) {
          var r2 = [];
          for (var i = ring.length / 2 - 1; i >= 0; i--) r2.push(ring[i*2], ring[i*2+1]);
          ring = r2;
        }
        if (ring.length < 6) continue;
        var roofTri = triangulateFlat(ring);
        preBuildings.push({ h: h, cat: cat, ring: ring, tri: roofTri, x0: bx0, x1: bx1, z0: bz0, z1: bz1, cx: bcx, cz: bcz });
      }
      self.postMessage({ id: msg.id, preAreas: preAreas, trees: trees, benches: benches, preBuildings: preBuildings });
    };
  `;

  const TileWorkerPool = {
    workers: [],
    pending: new Map(),
    nextId: 1,
    rrIdx: 0,
    enabled: true,
    compiledCount: 0,

    init(poolSize) {
      if (this.workers.length || typeof Worker === 'undefined' || typeof Blob === 'undefined') return this.workers.length > 0;
      try {
        const blob = new Blob([WORKER_SRC], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const n = Math.max(1, Math.min(poolSize || 2, navigator.hardwareConcurrency ? Math.min(2, navigator.hardwareConcurrency) : 2));
        for (let i = 0; i < n; i++) {
          const w = new Worker(url);
          w.onmessage = (ev) => {
            const d = ev.data;
            const p = this.pending.get(d.id);
            if (p) {
              this.pending.delete(d.id);
              this.compiledCount++;
              p.resolve(d);
            }
          };
          w.onerror = () => { /* graceful fallback */ };
          this.workers.push(w);
        }
        return true;
      } catch (e) {
        this.enabled = false;
        return false;
      }
    },

    precompileTile(tile, suppressList) {
      if (!this.enabled) return Promise.resolve(null);
      if (!this.workers.length) this.init(2);
      if (!this.workers.length) return Promise.resolve(null);
      const id = this.nextId++;
      const w = this.workers[(this.rrIdx++) % this.workers.length];
      return new Promise((resolve) => {
        this.pending.set(id, { resolve });
        try {
          w.postMessage({ id, ti: tile.i, tj: tile.j, data: tile.data, suppress: suppressList || [] });
        } catch (e) {
          this.pending.delete(id);
          resolve(null);
        }
      });
    }
  };

  /* ========================================================================
     4. ADAPTIVE RESOLUTION SCALING (PerformanceManager / DRS)
     ======================================================================== */
  const PerformanceManager = {
    enabled: true,
    targetFps: 45,
    minScale: 0.62,
    maxScale: 1.0,
    scale: 1.0,
    basePixelRatio: 1.5,
    emaDt: 0.0167,
    lowTime: 0,
    highTime: 0,
    lastAdjust: 0,
    renderer: null,
    composer: null,

    attach(renderer, composer, baseDpr) {
      this.renderer = renderer;
      this.composer = composer || null;
      if (typeof baseDpr === 'number' && baseDpr > 0) this.basePixelRatio = baseDpr;
      this.applyDpr();
    },

    setBasePixelRatio(baseDpr, composer) {
      this.basePixelRatio = baseDpr || 1.25;
      if (composer !== undefined) this.composer = composer;
      this.scale = 1.0;
      this.lowTime = 0;
      this.highTime = 0;
      this.applyDpr();
    },

    setEnabled(on) {
      this.enabled = !!on;
      if (!this.enabled) {
        this.scale = 1.0;
        this.applyDpr();
      }
    },

    applyDpr() {
      if (!this.renderer) return;
      const target = Math.max(0.55, Math.min(2.0, this.basePixelRatio * this.scale));
      if (Math.abs(this.renderer.getPixelRatio() - target) > 0.03) {
        this.renderer.setPixelRatio(target);
        const w = window.innerWidth, h = window.innerHeight;
        this.renderer.setSize(w, h, false);
        if (this.composer) {
          if (this.composer.setPixelRatio) this.composer.setPixelRatio(target);
          this.composer.setSize(w, h);
        }
      }
    },

    update(dt) {
      if (dt <= 0 || dt > 0.5) return;
      this.emaDt += (dt - this.emaDt) * 0.08;
      if (!this.enabled || !this.renderer) return;
      const fps = 1 / Math.max(0.001, this.emaDt);
      if (fps < this.targetFps - 4) {
        this.lowTime += dt;
        this.highTime = 0;
        if (this.lowTime > 1.4 && this.scale > this.minScale + 0.01) {
          this.scale = Math.max(this.minScale, this.scale - 0.08);
          this.lowTime = 0;
          this.applyDpr();
        }
      } else if (fps > this.targetFps + 9) {
        this.highTime += dt;
        this.lowTime = 0;
        if (this.highTime > 2.8 && this.scale < this.maxScale - 0.01) {
          this.scale = Math.min(this.maxScale, this.scale + 0.06);
          this.highTime = 0;
          this.applyDpr();
        }
      } else {
        this.lowTime = Math.max(0, this.lowTime - dt * 0.5);
        this.highTime = Math.max(0, this.highTime - dt * 0.5);
      }
    },

    getStats() {
      const fps = Math.round(1 / Math.max(0.001, this.emaDt));
      return {
        fps,
        avgMs: +(this.emaDt * 1000).toFixed(1),
        dpr: +(this.renderer ? this.renderer.getPixelRatio() : this.basePixelRatio).toFixed(2),
        drsPct: Math.round(this.scale * 100),
        enabled: this.enabled
      };
    }
  };

  /* ========================================================================
     5. DISTANT SKYLINE / LOW-LOD IMPOSTOR RING (HorizonSkyline)
     Single InstancedMesh showing 2–12 km Ankara district horizon silhouettes
     without overlapping loaded high-detail tiles.
     ======================================================================== */
  const HorizonSkyline = {
    mesh: null,
    items: [],
    updateTimer: 0,

    build(T, scene, tileIdx) {
      if (this.mesh) {
        scene.remove(this.mesh);
        if (this.mesh.geometry) this.mesh.geometry.dispose();
        if (this.mesh.material) this.mesh.material.dispose();
        this.mesh = null;
      }
      this.items = [];
      if (!tileIdx) return;

      const entries = Object.entries(tileIdx);
      const blocks = [];
      for (let e = 0; e < entries.length; e++) {
        const key = entries[e][0];
        const info = entries[e][1];
        const bCount = Array.isArray(info) ? (info[0] || 0) : 0;
        if (bCount < 12) continue;
        const parts = key.split(',');
        const ti = parseInt(parts[0], 10), tj = parseInt(parts[1], 10);
        const cx = (ti + 0.5) * 1000, cz = (tj + 0.5) * 1000;
        // 3 to 7 silhouette massing blocks per populated tile
        const nClusters = Math.min(7, Math.max(2, Math.floor(Math.sqrt(bCount) * 0.35)));
        let seed = ((ti * 73856093) ^ (tj * 19349663)) | 0;
        const rng = () => {
          seed = (seed + 0x6D2B79F5) | 0;
          let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        for (let k = 0; k < nClusters; k++) {
          const bx = cx + (rng() - 0.5) * 840;
          const bz = cz + (rng() - 0.5) * 840;
          const w = 48 + rng() * 95;
          const d = 48 + rng() * 95;
          const densityBoost = clamp(bCount / 220, 0.4, 2.2);
          const h = (14 + rng() * 34) * densityBoost;
          const yaw = rng() * Math.PI;
          const tone = 0.55 + rng() * 0.25;
          blocks.push({ key, ti, tj, x: bx, z: bz, w, h, d, yaw, tone });
        }
      }
      if (!blocks.length) return;

      const geo = new T.BoxGeometry(1, 1, 1);
      const mat = new T.MeshLambertMaterial({ color: 0xbac4ce, fog: true });
      const inst = new T.InstancedMesh(geo, mat, blocks.length);
      inst.name = 'AnkaraHorizonSkyline';
      inst.frustumCulled = false;
      inst.castShadow = false;
      inst.receiveShadow = false;

      const m = new T.Matrix4();
      const q = new T.Quaternion();
      const eu = new T.Euler();
      const p = new T.Vector3();
      const s = new T.Vector3();
      const col = new T.Color();
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const gy = DEM.height(b.x, b.z);
        eu.set(0, b.yaw, 0);
        q.setFromEuler(eu);
        p.set(b.x, gy + b.h * 0.5, b.z);
        s.set(b.w, b.h, b.d);
        m.compose(p, q, s);
        inst.setMatrixAt(i, m);
        col.setRGB(b.tone * 0.94, b.tone * 0.93, b.tone * 0.98);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      scene.add(inst);
      this.mesh = inst;
      this.items = blocks;
    },

    update(dt, T, tilesMap, px, pz, night) {
      if (!this.mesh || !this.items.length) return;
      this.updateTimer -= dt;
      if (this.updateTimer > 0) return;
      this.updateTimer = 0.6;
      if (this.mesh.material) {
        const n = clamp(night || 0, 0, 1);
        this.mesh.material.color.setRGB(
          0.74 * (1 - n * 0.72) + n * 0.14,
          0.77 * (1 - n * 0.72) + n * 0.16,
          0.82 * (1 - n * 0.68) + n * 0.24
        );
      }
      const m = new T.Matrix4(), q = new T.Quaternion(), eu = new T.Euler(), p = new T.Vector3(), s = new T.Vector3();
      let dirty = false;
      for (let i = 0; i < this.items.length; i++) {
        const b = this.items[i];
        const loaded = tilesMap && tilesMap.has(b.key) && tilesMap.get(b.key).state === 'built';
        const dist = Math.hypot(b.x - px, b.z - pz);
        const show = !loaded && dist > 850 && dist < 13500;
        if (b._shown !== show || b._demVer !== DEM.enabled) {
          b._shown = show;
          b._demVer = DEM.enabled;
          dirty = true;
          if (show) {
            const gy = DEM.height(b.x, b.z);
            eu.set(0, b.yaw, 0); q.setFromEuler(eu);
            p.set(b.x, gy + b.h * 0.5, b.z);
            s.set(b.w, b.h, b.d);
          } else {
            p.set(0, -500, 0);
            s.set(0.001, 0.001, 0.001);
          }
          m.compose(p, q, s);
          this.mesh.setMatrixAt(i, m);
        }
      }
      if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  root.AnkaraModules.WorldTech = {
    DEM,
    GLTFManager,
    TileWorkerPool,
    PerformanceManager,
    HorizonSkyline,
  };
})();
