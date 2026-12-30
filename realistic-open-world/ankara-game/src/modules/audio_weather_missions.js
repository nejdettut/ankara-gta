/* Ankara Gerçek Harita — Audio, Weather, Side Missions & Persistence Module
 * Exposes: window.AnkaraModules.Gameplay
 * Compatible with Three.js r128 (classic script, ES2020, zero external assets).
 */
(function () {
  'use strict';

  const root = (window.AnkaraModules = window.AnkaraModules || {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;

  /* ================= KOORDİNAT YARDIMCISI ================= */
  const LAT0 = 39.9208, LON0 = 32.8541, KZ = 110574.0;
  const KX = 111320.0 * Math.cos((LAT0 * Math.PI) / 180);
  const defaultLL = (lat, lon) => ({ x: (lon - LON0) * KX, z: (LAT0 - lat) * KZ });

  /* ================= 1. 3D WEB AUDIO ENGINE ================= */
  const RADIO_NAMES = [
    'Radyo kapalı',
    'Ankara Oyun Havası FM',
    'Pop FM',
    'Anadolu Rock FM',
    'Gece Chill FM',
  ];

  function createAudioEngine(Radio) {
    const R = Radio || {};
    const volumes = { master: 0.78, radio: 0.45, sfx: 0.75 };

    let ctx = null;
    let compressor = null;
    let slowMoFilter = null;
    let slowMoScale = 1.0;
    let masterGain = null;
    let radioGain = null;
    let sfxGain = null;
    let ambGain = null;
    let engineGain = null;
    let nbuf = null;

    // Continuous synthesis handles (created once on init, zero per-frame GC)
    let engOsc1 = null, engOsc2 = null, engFilter = null, engSubGain = null;
    let engLfo = null, engLfoGain = null, engNoiseSrc = null, engNoiseFilter = null, engNoiseGain = null;
    let screechFilter = null, screechGain = null;
    let nitroNoiseSrc = null, nitroFilter = null, nitroNoiseGain = null;
    let nitroOsc = null, nitroLp = null, nitroSubGain = null, nitroGain = null;
    let rainFilter = null, rainGain = null, rainLowGain = null;
    let windFilter = null, windGain = null;
    let windGustFilter = null, windGustGain = null;
    let cityGain = null, murmurFilter = null, murmurGain = null, snowGain = null;
    let disposed = false;
    let gestureBound = false;

    // Scratch / scheduling timers
    let birdTimer = 2.0;
    let thunderTimer = 11.0;
    let windPhaseT = 0.0;
    let clackTimer = 0.0;
    let clackPhase = 0;
    let footstepAccum = 0.0;
    let lastStrideSign = 1;
    let lastVehType = '';
    let lastSirenT = 0;
    let sirenAlt = false;

    // Smooth values to avoid clicking
    let curEngGain = 0;
    let curScreech = 0;
    let curNitroGain = 0;
    let nitroSpool = 0;
    let lastNitroActive = false;
    let manualNitroActive = false;
    let curRainGain = 0;
    let curWindGain = 0;
    let curWindGustGain = 0;
    let curCityGain = 0;
    let curMurmurGain = 0;
    let curSnowGain = 0;
    let onThunderCallback = null;

    function createNoiseBuffer(ac, seconds) {
      const len = Math.max(1, Math.floor(ac.sampleRate * (seconds || 2)));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      // Warm pink-ish tinted white noise for richer rain/wind/engine hiss
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.05;
        b1 = 0.985 * b1 + w * 0.09;
        b2 = 0.950 * b2 + w * 0.14;
        d[i] = clamp(w * 0.65 + (b0 + b1 + b2) * 0.55, -1, 1);
      }
      return buf;
    }

    function createDistortionCurve(amount) {
      const n = 256;
      const curve = new Float32Array(n);
      const k = amount || 22;
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((Math.PI + k) * x) / (Math.PI + k * Math.abs(x));
      }
      return curve;
    }

    function safeSetParam(param, val, tc) {
      if (!param || !ctx || !isFinite(val)) return;
      try {
        param.setTargetAtTime(val, ctx.currentTime, tc || 0.04);
      } catch (e) {
        try { param.value = val; } catch (_) {}
      }
    }

    function applyVolumeGains() {
      if (!ctx) return;
      safeSetParam(masterGain.gain, volumes.master, 0.03);
      safeSetParam(radioGain.gain, volumes.radio * 0.42, 0.03);
      safeSetParam(sfxGain.gain, volumes.sfx * 0.75, 0.03);
      safeSetParam(ambGain.gain, volumes.sfx * 0.65, 0.05);
    }

    function bindGestureResume() {
      if (gestureBound || typeof window === 'undefined') return;
      gestureBound = true;
      const resume = () => {
        try {
          if (!ctx) initAudio();
          if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        } catch (e) {}
      };
      window.addEventListener('pointerdown', resume, { passive: true, once: false });
      window.addEventListener('keydown', resume, { passive: true, once: false });
    }

    function initContinuousNodes() {
      if (!ctx || !nbuf) return;
      try {
        // --- Engine Bus ---
        engineGain = ctx.createGain();
        engineGain.gain.value = 0;
        engineGain.connect(sfxGain);

        engFilter = ctx.createBiquadFilter();
        engFilter.type = 'lowpass';
        engFilter.frequency.value = 280;
        engFilter.Q.value = 1.6;
        engFilter.connect(engineGain);

        engSubGain = ctx.createGain();
        engSubGain.gain.value = 0.5;
        engSubGain.connect(engFilter);

        engOsc1 = ctx.createOscillator();
        engOsc1.type = 'sawtooth';
        engOsc1.frequency.value = 60;
        engOsc1.connect(engSubGain);
        engOsc1.start();

        engOsc2 = ctx.createOscillator();
        engOsc2.type = 'triangle';
        engOsc2.frequency.value = 120;
        const osc2G = ctx.createGain();
        osc2G.gain.value = 0.32;
        engOsc2.connect(osc2G);
        osc2G.connect(engFilter);
        engOsc2.start();

        // Rotor / Diesel modulation LFO
        engLfo = ctx.createOscillator();
        engLfo.type = 'sine';
        engLfo.frequency.value = 14;
        engLfoGain = ctx.createGain();
        engLfoGain.gain.value = 0;
        engLfo.connect(engLfoGain);
        engLfoGain.connect(engSubGain.gain);
        engLfo.start();

        // Engine noise layer (jet roar / exhaust / rotor chop)
        engNoiseSrc = ctx.createBufferSource();
        engNoiseSrc.buffer = nbuf;
        engNoiseSrc.loop = true;
        engNoiseFilter = ctx.createBiquadFilter();
        engNoiseFilter.type = 'bandpass';
        engNoiseFilter.frequency.value = 420;
        engNoiseFilter.Q.value = 0.9;
        engNoiseGain = ctx.createGain();
        engNoiseGain.gain.value = 0;
        engNoiseSrc.connect(engNoiseFilter);
        engNoiseFilter.connect(engNoiseGain);
        engNoiseGain.connect(engineGain);
        engNoiseSrc.start();

        // --- Tire Screech ---
        const scSrc = ctx.createBufferSource();
        scSrc.buffer = nbuf;
        scSrc.loop = true;
        screechFilter = ctx.createBiquadFilter();
        screechFilter.type = 'bandpass';
        screechFilter.frequency.value = 1650;
        screechFilter.Q.value = 9.0;
        screechGain = ctx.createGain();
        screechGain.gain.value = 0;
        scSrc.connect(screechFilter);
        screechFilter.connect(screechGain);
        screechGain.connect(sfxGain);
        scSrc.start();

        // --- Nitro / Turbo Boost Bus (Continuous filtered turbine hiss + low-end rumble) ---
        nitroGain = ctx.createGain();
        nitroGain.gain.value = 0;
        nitroGain.connect(sfxGain);

        nitroNoiseSrc = ctx.createBufferSource();
        nitroNoiseSrc.buffer = nbuf;
        nitroNoiseSrc.loop = true;
        nitroFilter = ctx.createBiquadFilter();
        nitroFilter.type = 'bandpass';
        nitroFilter.frequency.value = 1200;
        nitroFilter.Q.value = 1.6;
        nitroNoiseGain = ctx.createGain();
        nitroNoiseGain.gain.value = 0.72;
        nitroNoiseSrc.connect(nitroFilter);
        nitroFilter.connect(nitroNoiseGain);
        nitroNoiseGain.connect(nitroGain);
        nitroNoiseSrc.start();

        nitroOsc = ctx.createOscillator();
        nitroOsc.type = 'sawtooth';
        nitroOsc.frequency.value = 82;
        nitroLp = ctx.createBiquadFilter();
        nitroLp.type = 'lowpass';
        nitroLp.frequency.value = 320;
        nitroLp.Q.value = 2.2;
        nitroSubGain = ctx.createGain();
        nitroSubGain.gain.value = 0.36;
        nitroOsc.connect(nitroLp);
        nitroLp.connect(nitroSubGain);
        nitroSubGain.connect(nitroGain);
        nitroOsc.start();

        // --- Weather: Rain (dual-layer crisp patter + deep hiss) ---
        const rnSrc = ctx.createBufferSource();
        rnSrc.buffer = nbuf;
        rnSrc.loop = true;
        rainFilter = ctx.createBiquadFilter();
        rainFilter.type = 'bandpass';
        rainFilter.frequency.value = 2800;
        rainFilter.Q.value = 0.45;
        rainGain = ctx.createGain();
        rainGain.gain.value = 0;
        rnSrc.connect(rainFilter);
        rainFilter.connect(rainGain);
        rainGain.connect(ambGain);
        rnSrc.start();

        const rnlSrc = ctx.createBufferSource();
        rnlSrc.buffer = nbuf;
        rnlSrc.loop = true;
        const rnlF = ctx.createBiquadFilter();
        rnlF.type = 'lowpass';
        rnlF.frequency.value = 600;
        rainLowGain = ctx.createGain();
        rainLowGain.gain.value = 0;
        rnlSrc.connect(rnlF);
        rnlF.connect(rainLowGain);
        rainLowGain.connect(ambGain);
        rnlSrc.start();

        // --- Weather: Layered Dynamic Wind Engine ---
        // Channel 1: Wind Body (deep natural outdoor breeze & road-speed rush, 220-480 Hz, Q = 1.4)
        const wnSrc = ctx.createBufferSource();
        wnSrc.buffer = nbuf;
        wnSrc.loop = true;
        windFilter = ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 260;
        windFilter.Q.value = 1.4;
        windGain = ctx.createGain();
        windGain.gain.value = 0;
        wnSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(ambGain);
        wnSrc.start(0, 0.13);

        // Channel 2: Wind Gust / Whistle (organic hilltop/high-speed breeze gusts, 650-1350 Hz, Q = 3.2)
        const wnGustSrc = ctx.createBufferSource();
        wnGustSrc.buffer = nbuf;
        wnGustSrc.loop = true;
        windGustFilter = ctx.createBiquadFilter();
        windGustFilter.type = 'bandpass';
        windGustFilter.frequency.value = 780;
        windGustFilter.Q.value = 3.2;
        windGustGain = ctx.createGain();
        windGustGain.gain.value = 0;
        wnGustSrc.connect(windGustFilter);
        windGustFilter.connect(windGustGain);
        windGustGain.connect(ambGain);
        wnGustSrc.start(0, 0.77);

        // --- City Ambience Hum & Subtle Kızılay Pedestrian/City Murmur ---
        const ctSrc = ctx.createBufferSource();
        ctSrc.buffer = nbuf;
        ctSrc.loop = true;
        const ctF = ctx.createBiquadFilter();
        ctF.type = 'lowpass';
        ctF.frequency.value = 185;
        cityGain = ctx.createGain();
        cityGain.gain.value = 0;
        ctSrc.connect(ctF);
        ctF.connect(cityGain);
        cityGain.connect(ambGain);
        ctSrc.start(0, 0.31);

        const mmSrc = ctx.createBufferSource();
        mmSrc.buffer = nbuf;
        mmSrc.loop = true;
        murmurFilter = ctx.createBiquadFilter();
        murmurFilter.type = 'bandpass';
        murmurFilter.frequency.value = 470;
        murmurFilter.Q.value = 0.9;
        murmurGain = ctx.createGain();
        murmurGain.gain.value = 0;
        mmSrc.connect(murmurFilter);
        murmurFilter.connect(murmurGain);
        murmurGain.connect(ambGain);
        mmSrc.start(0, 1.15);

        // --- Snow Soft Hush ---
        const snSrc = ctx.createBufferSource();
        snSrc.buffer = nbuf;
        snSrc.loop = true;
        const snF = ctx.createBiquadFilter();
        snF.type = 'bandpass';
        snF.frequency.value = 950;
        snF.Q.value = 0.6;
        snowGain = ctx.createGain();
        snowGain.gain.value = 0;
        snSrc.connect(snF);
        snF.connect(snowGain);
        snowGain.connect(ambGain);
        snSrc.start();
      } catch (e) {
        console.warn('Ankara Audio continuous init warning:', e);
      }
    }

    function initAudio() {
      if (disposed) return null;
      if (ctx) {
        if (ctx.state === 'suspended') {
          try { ctx.resume().catch(() => {}); } catch (e) {}
        }
        return ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = volumes.master;

        slowMoFilter = ctx.createBiquadFilter();
        slowMoFilter.type = 'lowpass';
        slowMoFilter.frequency.value = 22000;
        slowMoFilter.Q.value = 0.72;
        masterGain.connect(slowMoFilter);

        if (typeof ctx.createDynamicsCompressor === 'function') {
          compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -16;
          compressor.knee.value = 18;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.01;
          compressor.release.value = 0.16;
          slowMoFilter.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          slowMoFilter.connect(ctx.destination);
        }
        if (slowMoScale < 0.999) setSlowMo(slowMoScale);

        radioGain = ctx.createGain();
        radioGain.gain.value = volumes.radio * 0.42;
        radioGain.connect(masterGain);

        sfxGain = ctx.createGain();
        sfxGain.gain.value = volumes.sfx * 0.75;
        sfxGain.connect(masterGain);

        ambGain = ctx.createGain();
        ambGain.gain.value = volumes.sfx * 0.65;
        ambGain.connect(masterGain);

        nbuf = createNoiseBuffer(ctx, 2.0);
        const rockCurve = createDistortionCurve(28);
        R._rockCurve = rockCurve;

        // Expose compatible references on Radio
        R.ctx = ctx;
        R.nbuf = nbuf;
        R.master = radioGain;

        initContinuousNodes();
      } catch (e) {
        console.warn('Ankara Audio init failed:', e);
        ctx = null;
      }
      return ctx;
    }

    // Helper: create optional StereoPanner for 3D spatial sound
    function connectSpatial(node, dest, pan, distGain) {
      let tail = node;
      if (distGain !== undefined) {
        const dg = ctx.createGain();
        dg.gain.value = clamp(distGain, 0, 1.5);
        tail.connect(dg);
        tail = dg;
      }
      if (pan !== undefined && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        tail.connect(p);
        tail = p;
      }
      tail.connect(dest);
    }

    function synthTone(dest, f, t, d, type, g, o) {
      if (!ctx || !dest) return;
      try {
        const osc = ctx.createOscillator();
        const gn = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, f), t);
        if (o && o.endF) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.endF), t + d);
        }
        let node = osc;
        if (o && o.dist && R._rockCurve && typeof ctx.createWaveShaper === 'function') {
          const ws = ctx.createWaveShaper();
          ws.curve = R._rockCurve;
          node.connect(ws);
          node = ws;
        }
        if (o && o.lp) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = o.lp;
          node.connect(lp);
          node = lp;
        }
        if (o && o.bp) {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = o.bp;
          bp.Q.value = o.q || 2.4;
          node.connect(bp);
          node = bp;
        }
        if (o && o.vib) {
          const l = ctx.createOscillator();
          const lg = ctx.createGain();
          l.frequency.value = o.vibHz || 5.8;
          lg.gain.value = f * (o.vibDepth || 0.012);
          l.connect(lg);
          lg.connect(osc.frequency);
          l.start(t);
          l.stop(t + d + 0.05);
        }
        const atk = (o && o.atk) || 0.012;
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(Math.max(0.0002, g), t + atk);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + 0.01, d));
        node.connect(gn);
        if (o && (o.pan !== undefined || o.distGain !== undefined)) {
          connectSpatial(gn, dest, o.pan, o.distGain);
        } else {
          gn.connect(dest);
        }
        osc.start(t);
        osc.stop(t + d + 0.06);
      } catch (e) {}
    }

    function synthNoise(dest, t, d, g, filterType, freq, q, pan) {
      if (!ctx || !nbuf || !dest) return;
      try {
        const s = ctx.createBufferSource();
        s.buffer = nbuf;
        const offset = Math.random() * Math.max(0.1, nbuf.duration - 0.5);
        const f = ctx.createBiquadFilter();
        f.type = filterType || 'highpass';
        f.frequency.value = freq || 1800;
        f.Q.value = q || 1.0;
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(Math.max(0.0002, g), t + 0.006);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, d));
        s.connect(f);
        f.connect(gn);
        if (pan !== undefined) connectSpatial(gn, dest, pan, 1);
        else gn.connect(dest);
        s.start(t, offset);
        s.stop(t + d + 0.04);
      } catch (e) {}
    }

    function synthKick(dest, t, g) {
      if (!ctx || !dest) return;
      try {
        const o = ctx.createOscillator();
        const gn = ctx.createGain();
        o.frequency.setValueAtTime(148, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
        gn.gain.setValueAtTime(Math.max(0.0002, g), t);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(gn);
        gn.connect(dest);
        o.start(t);
        o.stop(t + 0.24);
      } catch (e) {}
    }

    function playDoor(kind) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (kind === 'close') {
        synthNoise(sfxGain, t, 0.04, 0.35, 'bandpass', 1650, 2.5);
        synthKick(sfxGain, t + 0.045, 0.72);
        synthNoise(sfxGain, t + 0.045, 0.09, 0.32, 'lowpass', 380, 1.0);
      } else {
        synthNoise(sfxGain, t, 0.035, 0.38, 'bandpass', 2400, 3.0);
        synthTone(sfxGain, 210, t + 0.03, 0.09, 'triangle', 0.18, { endF: 85 });
        synthNoise(sfxGain, t + 0.06, 0.08, 0.22, 'lowpass', 520, 1.0);
      }
    }

    function playMetalCrunch(intensity) {
      if (!ensureActiveCtx()) return;
      const k = clamp(intensity === undefined ? 0.75 : intensity, 0.15, 1.0);
      const t = ctx.currentTime;
      const det = 0.97 + Math.random() * 0.06;
      // Resonant metallic scrape/clang: 420 Hz / 1180 Hz / 2650 Hz inharmonic partials + crunch noise
      synthTone(sfxGain, 420 * det, t, 0.28 + 0.12 * k, 'triangle', 0.24 * k, { endF: 310 * det, atk: 0.004, bp: 520, q: 3.2 });
      synthTone(sfxGain, 1180 * det, t + 0.006, 0.24 + 0.1 * k, 'square', 0.13 * k, { endF: 940 * det, atk: 0.003, bp: 1250, q: 4.0 });
      synthTone(sfxGain, 2650 * det, t + 0.01, 0.2 + 0.09 * k, 'sine', 0.11 * k, { endF: 2150 * det, atk: 0.003 });
      synthNoise(sfxGain, t, 0.18 + 0.14 * k, 0.48 * k, 'bandpass', 1550, 1.9);
      synthNoise(sfxGain, t + 0.02, 0.16 + 0.12 * k, 0.3 * k, 'highpass', 3200, 1.4);
    }

    function playCrash(intensity) {
      if (!ctx) return;
      const k = clamp(intensity === undefined ? 0.7 : intensity, 0.15, 1.0);
      const t = ctx.currentTime;
      synthKick(sfxGain, t, 0.9 * k);
      synthNoise(sfxGain, t, 0.24 + 0.2 * k, 0.75 * k, 'lowpass', 540 + 480 * k, 0.9);
      synthNoise(sfxGain, t + 0.015, 0.18 + 0.18 * k, 0.52 * k, 'bandpass', 1900, 1.8);
      playMetalCrunch(k * 0.85);
      if (k > 0.45) {
        // Glass shard shimmer + chassis body impact
        synthNoise(sfxGain, t + 0.06, 0.22, 0.28 * k, 'highpass', 3600, 1.5);
        synthTone(sfxGain, 180 + Math.random() * 90, t, 0.18, 'sawtooth', 0.15 * k, { endF: 52 });
      }
    }

    function playWin() {
      if (!ctx) return;
      const t = ctx.currentTime;
      // Warm uplifting golden Ankara major-9th arpeggio
      const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
      for (let i = 0; i < notes.length; i++) {
        synthTone(sfxGain, notes[i], t + i * 0.085, i === notes.length - 1 ? 0.65 : 0.34, 'triangle', 0.22 - i * 0.015);
        synthTone(sfxGain, notes[i] * 0.5, t + i * 0.085, 0.32, 'sine', 0.09);
      }
    }

    function playRefuel() {
      if (!ctx) return;
      const t = ctx.currentTime;
      synthNoise(sfxGain, t, 0.03, 0.42, 'bandpass', 3100, 4.0);
      synthTone(sfxGain, 880, t + 0.05, 0.08, 'sine', 0.14);
      synthTone(sfxGain, 1180, t + 0.13, 0.11, 'sine', 0.12);
    }

    function playFootstep(surface, sprint) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const g = sprint ? 0.28 : 0.18;
      if (surface === 'grass') {
        synthNoise(sfxGain, t, 0.075, g * 0.9, 'bandpass', 780 + Math.random() * 260, 0.9);
      } else if (surface === 'rain' || surface === 'wet') {
        synthNoise(sfxGain, t, 0.095, g * 1.15, 'bandpass', 2400 + Math.random() * 700, 1.3);
        synthNoise(sfxGain, t, 0.05, g * 0.6, 'lowpass', 320, 0.8);
      } else {
        // Crisp asphalt heel-toe tap
        synthNoise(sfxGain, t, 0.045, g * 0.85, 'bandpass', 1250 + Math.random() * 340, 1.8);
        synthTone(sfxGain, 115 + Math.random() * 24, t, 0.045, 'triangle', g * 0.45, { endF: 52 });
      }
    }

    function playBirdChirp(pan, dist) {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      const d = Number.isFinite(dist) ? Math.max(0, dist) : 12;
      const atten = clamp(18 / (18 + d), 0.15, 1.0);
      const p = pan !== undefined ? clamp(pan, -1, 1) : (Math.random() * 1.5 - 0.75);
      const species = Math.random();
      if (species < 0.28) {
        // Soft Ankara park dove / pigeon coo ("coo-COOO-coo")
        const base = 420 + Math.random() * 90;
        synthTone(ambGain, base, t, 0.16, 'sine', 0.026 * atten, { endF: base * 1.12, vib: true, vibHz: 18, vibDepth: 0.018, pan: p });
        synthTone(ambGain, base * 1.18, t + 0.19, 0.24, 'sine', 0.032 * atten, { endF: base * 0.96, vib: true, vibHz: 16, vibDepth: 0.022, pan: p });
        synthTone(ambGain, base * 0.94, t + 0.46, 0.14, 'sine', 0.022 * atten, { endF: base * 0.88, pan: p });
      } else if (species < 0.65) {
        // Lively urban Ankara sparrow double/triple chirp
        const base = 2400 + Math.random() * 1150;
        const count = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < count; i++) {
          const dt = i * (0.085 + Math.random() * 0.055);
          synthTone(ambGain, base + (i % 2) * 420, t + dt, 0.07, 'sine', 0.038 * atten, {
            endF: base - 260 + (i % 2) * 720,
            atk: 0.006,
            pan: p,
          });
        }
      } else {
        // Melodic Ankara park songbird trill (Kuğulu / Güvenpark / Gençlik Parkı feel)
        const base = 2750 + Math.random() * 900;
        const notes = [1.0, 1.18, 1.06, 1.32, 1.12];
        for (let i = 0; i < notes.length; i++) {
          const nt = t + i * 0.072;
          synthTone(ambGain, base * notes[i], nt, 0.068, 'sine', 0.03 * atten, {
            endF: base * notes[i] * (i % 2 === 0 ? 1.09 : 0.92),
            atk: 0.008,
            pan: p,
          });
        }
      }
    }

    function playPigeonScatter(dist) {
      if (!ensureActiveCtx() || !nbuf) return;
      const t = ctx.currentTime;
      const d = Number.isFinite(dist) ? Math.max(0, dist) : 6;
      const atten = clamp(14 / (14 + d), 0.08, 1.0);
      const pan = Math.random() * 1.4 - 0.7;
      const beats = 6 + Math.floor(Math.random() * 4); // 6-9 rapid wing-beats
      // Subtle startled liftoff coo
      synthTone(sfxGain, 480 + Math.random() * 60, t + 0.015, 0.13, 'sine', 0.045 * atten, {
        endF: 610,
        vib: true,
        vibHz: 22,
        vibDepth: 0.025,
        pan,
      });
      for (let i = 0; i < beats; i++) {
        const u = i / Math.max(1, beats - 1);
        const bt = t + u * 0.43 + (Math.random() - 0.5) * 0.016;
        const env = 1.0 - u * 0.34;
        const fNoise = 920 + u * 580 + Math.random() * 190;
        const fThump = 112 + u * 52;
        const beatPan = clamp(pan + (u - 0.3) * (pan >= 0 ? 0.35 : -0.35), -1, 1);
        // Fluttering feather puff
        synthNoise(sfxGain, bt, 0.056, 0.24 * atten * env, 'bandpass', fNoise, 1.5, beatPan);
        // Soft low wing-beat air thump
        synthTone(sfxGain, fThump, bt, 0.046, 'triangle', 0.11 * atten * env, {
          endF: Math.max(45, fThump * 0.56),
          atk: 0.004,
          pan: beatPan,
        });
      }
    }

    function playAnimalSound(kind, dist) {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      const d = Number.isFinite(dist) ? Math.max(0, dist) : 8;
      const atten = clamp(16 / (16 + d), 0.06, 1.0);
      const pan = Math.random() * 1.3 - 0.65;

      if (kind === 'cat') {
        // Gentle, unmistakable Ankara street cat meow: 580 -> 790 -> 460 Hz formant glide over 0.42 s
        const pitchScale = 0.94 + Math.random() * 0.14;
        const dur = 0.42;
        try {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'triangle';
          osc2.type = 'sawtooth';
          osc1.frequency.setValueAtTime(580 * pitchScale, t);
          osc1.frequency.exponentialRampToValueAtTime(790 * pitchScale, t + 0.15);
          osc1.frequency.exponentialRampToValueAtTime(460 * pitchScale, t + dur);
          osc2.frequency.setValueAtTime(580 * pitchScale * 1.004, t);
          osc2.frequency.exponentialRampToValueAtTime(790 * pitchScale * 1.004, t + 0.15);
          osc2.frequency.exponentialRampToValueAtTime(460 * pitchScale * 1.004, t + dur);

          const mix1 = ctx.createGain();
          mix1.gain.value = 0.72;
          const mix2 = ctx.createGain();
          mix2.gain.value = 0.28;

          const formant = ctx.createBiquadFilter();
          formant.type = 'bandpass';
          formant.Q.value = 3.1;
          formant.frequency.setValueAtTime(1120 * pitchScale, t);
          formant.frequency.exponentialRampToValueAtTime(1680 * pitchScale, t + 0.16);
          formant.frequency.exponentialRampToValueAtTime(880 * pitchScale, t + dur);

          const gn = ctx.createGain();
          gn.gain.setValueAtTime(0.0001, t);
          gn.gain.linearRampToValueAtTime(0.24 * atten, t + 0.065);
          gn.gain.linearRampToValueAtTime(0.19 * atten, t + 0.22);
          gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);

          osc1.connect(mix1); mix1.connect(formant);
          osc2.connect(mix2); mix2.connect(formant);
          formant.connect(gn);
          connectSpatial(gn, sfxGain, pan, 1.0);

          osc1.start(t); osc2.start(t);
          osc1.stop(t + dur + 0.04); osc2.stop(t + dur + 0.04);
          // Tiny breathy vocal onset
          synthNoise(sfxGain, t + 0.01, 0.09, 0.045 * atten, 'bandpass', 1850, 2.2, pan);
        } catch (e) {}
      } else if (kind === 'dog') {
        // Realistic distant double bark/woof: two crisp low-mid formants 240 -> 130 Hz staggered 0.19 s apart
        const pitchScale = 0.92 + Math.random() * 0.16;
        for (let b = 0; b < 2; b++) {
          const bt = t + b * 0.19;
          const bScale = b === 0 ? 1.0 : 0.88;
          // Primary resonant bark formant
          synthTone(sfxGain, 240 * pitchScale * (b === 0 ? 1.0 : 0.96), bt, 0.135, 'sawtooth', 0.26 * atten * bScale, {
            endF: 130 * pitchScale,
            bp: 560 * pitchScale,
            q: 2.5,
            atk: 0.008,
            pan,
          });
          // Chest woof body
          synthTone(sfxGain, 168 * pitchScale, bt, 0.12, 'triangle', 0.18 * atten * bScale, {
            endF: 88 * pitchScale,
            lp: 420,
            atk: 0.007,
            pan,
          });
          // Crisp breathy bark attack burst
          synthNoise(sfxGain, bt, 0.078, 0.16 * atten * bScale, 'bandpass', 920 * pitchScale, 1.6, pan);
        }
      }
    }

    function playTrafficWhoosh(speed, dist) {
      if (!ensureActiveCtx() || !nbuf) return;
      const t = ctx.currentTime;
      const spd = Number.isFinite(speed) ? Math.abs(speed) : 18;
      const d = Number.isFinite(dist) ? Math.max(0, dist) : 6;
      const spdFactor = clamp((spd - 3) / 28, 0.22, 1.3);
      const distFactor = clamp(12 / (12 + d), 0.08, 1.0);
      const peakG = clamp(0.28 * spdFactor * distFactor, 0.02, 0.38);
      const dur = 0.55;
      try {
        const src = ctx.createBufferSource();
        src.buffer = nbuf;
        const offset = Math.random() * Math.max(0.1, nbuf.duration - 0.65);

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.45;
        bp.frequency.setValueAtTime(950, t);
        bp.frequency.exponentialRampToValueAtTime(260, t + dur);

        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(peakG, t + 0.18);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        src.connect(bp);
        bp.connect(gn);
        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          const dir = Math.random() < 0.5 ? 1 : -1;
          panner.pan.setValueAtTime(-0.55 * dir, t);
          panner.pan.linearRampToValueAtTime(0.55 * dir, t + dur);
          gn.connect(panner);
          panner.connect(sfxGain);
        } else {
          gn.connect(sfxGain);
        }
        src.start(t, offset);
        src.stop(t + dur + 0.04);

        // Soft tire-on-asphalt Doppler pass-by rumble
        synthTone(sfxGain, 148 * clamp(0.75 + spdFactor * 0.4, 0.7, 1.35), t + 0.03, 0.46, 'triangle', 0.065 * spdFactor * distFactor, {
          endF: 68,
          lp: 260,
          atk: 0.12,
        });
      } catch (e) {}
    }

    function playTrafficHorn(dist) {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      const d = Number.isFinite(dist) ? Math.max(0, dist) : 12;
      const atten = clamp(20 / (20 + d), 0.06, 1.0);
      const pan = Math.random() * 1.4 - 0.7;
      const det = 0.985 + Math.random() * 0.03;
      const honks = Math.random() < 0.65 ? 2 : 1;
      for (let i = 0; i < honks; i++) {
        const ht = t + i * 0.24;
        const dur = honks === 2 ? (i === 0 ? 0.15 : 0.22) : 0.32;
        synthTone(sfxGain, 415 * det, ht, dur, 'sawtooth', 0.115 * atten, { lp: 1320, atk: 0.012, pan });
        synthTone(sfxGain, 523 * det * 1.005, ht, dur, 'sawtooth', 0.095 * atten, { lp: 1320, atk: 0.012, pan });
      }
    }

    function playTreeCrash(intensity) {
      if (!ensureActiveCtx()) return;
      const k = clamp(intensity === undefined ? 0.75 : intensity, 0.15, 1.0);
      const t = ctx.currentTime;
      // 1. Deep heavy woody trunk thump (110 -> 42 Hz punch)
      synthTone(sfxGain, 110, t, 0.24, 'sine', 0.72 * k, { endF: 42, atk: 0.005 });
      synthTone(sfxGain, 128, t, 0.18, 'triangle', 0.34 * k, { endF: 48, lp: 240, atk: 0.004 });
      // 2. Resonant hollow wood knock (280 Hz)
      synthTone(sfxGain, 280, t + 0.006, 0.17, 'triangle', 0.35 * k, { endF: 172, bp: 290, q: 4.2, atk: 0.004 });
      synthNoise(sfxGain, t, 0.14, 0.42 * k, 'lowpass', 420, 1.1);
      // 3. Crisp snapping twig crackles
      for (let i = 0; i < 4; i++) {
        const ct = t + 0.015 + i * 0.042 + Math.random() * 0.022;
        synthNoise(sfxGain, ct, 0.032, (0.34 - i * 0.05) * k, 'bandpass', 2400 + i * 360 + Math.random() * 400, 2.6, Math.random() * 0.8 - 0.4);
      }
      // 4. 0.65 s rustling leaf shower
      if (nbuf) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = nbuf;
          const offset = Math.random() * Math.max(0.1, nbuf.duration - 0.75);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1950, t + 0.04);
          bp.frequency.exponentialRampToValueAtTime(1150, t + 0.69);
          bp.Q.value = 0.85;
          const gn = ctx.createGain();
          gn.gain.setValueAtTime(0.0001, t + 0.04);
          gn.gain.linearRampToValueAtTime(0.36 * k, t + 0.13);
          gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.69);
          src.connect(bp); bp.connect(gn); gn.connect(sfxGain);
          src.start(t + 0.04, offset);
          src.stop(t + 0.73);
        } catch (e) {}
      }
      synthNoise(sfxGain, t + 0.08, 0.52, 0.16 * k, 'highpass', 3600, 0.9);
    }

    function playPoleSnap(intensity) {
      if (!ensureActiveCtx()) return;
      const k = clamp(intensity === undefined ? 0.8 : intensity, 0.15, 1.0);
      const t = ctx.currentTime;
      const det = 0.98 + Math.random() * 0.04;
      // 1. Sharp hollow steel pipe clang (640 Hz + 1480 Hz + 2890 Hz metallic ringing decay)
      synthTone(sfxGain, 640 * det, t, 0.54, 'triangle', 0.28 * k, { endF: 612 * det, bp: 650, q: 6.2, atk: 0.003 });
      synthTone(sfxGain, 1480 * det, t + 0.003, 0.44, 'square', 0.14 * k, { endF: 1425 * det, bp: 1500, q: 7.0, atk: 0.003 });
      synthTone(sfxGain, 2890 * det, t + 0.005, 0.36, 'sine', 0.12 * k, { endF: 2790 * det, atk: 0.003 });
      // 2. Low shear snap
      synthKick(sfxGain, t, 0.72 * k);
      synthNoise(sfxGain, t, 0.075, 0.52 * k, 'bandpass', 2100, 2.1);
      // 3. Brief metallic rattle as pole shears & bounces
      synthTone(sfxGain, 980 * det, t + 0.14, 0.12, 'triangle', 0.095 * k, { endF: 920 * det, bp: 1020, q: 5.0, atk: 0.003 });
      synthNoise(sfxGain, t + 0.14, 0.055, 0.18 * k, 'bandpass', 2600, 2.8);
      synthTone(sfxGain, 1620 * det, t + 0.25, 0.11, 'sine', 0.07 * k, { endF: 1510 * det, atk: 0.003 });
      synthNoise(sfxGain, t + 0.25, 0.045, 0.12 * k, 'highpass', 3200, 1.8);
    }

    function triggerThunder(distance01) {
      if (typeof onThunderCallback === 'function') {
        try { onThunderCallback(distance01); } catch (e) {}
      }
      if (!ctx) return;
      const d = clamp(distance01 === undefined ? Math.random() : distance01, 0, 1);
      const t = ctx.currentTime + d * 0.9;
      const pan = Math.random() * 1.4 - 0.7;
      const g = lerp(0.85, 0.3, d);
      // Initial distant crack + rolling multi-peak rumble
      synthNoise(ambGain, t, 0.35, g * 0.55, 'bandpass', 620 - d * 280, 0.7, pan);
      synthNoise(ambGain, t + 0.05, 2.2 + d * 1.6, g * 0.85, 'lowpass', 210 - d * 70, 0.8, pan);
      synthNoise(ambGain, t + 0.65, 2.6 + d * 1.8, g * 0.58, 'lowpass', 145, 0.9, -pan * 0.4);
    }

    function playRailClack(speed) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const k = clamp(Math.abs(speed) / 28, 0.25, 1);
      // Iconic double railway joint "da-dum"
      synthNoise(sfxGain, t, 0.05, 0.26 * k, 'bandpass', 620, 1.5);
      synthNoise(sfxGain, t + 0.14, 0.055, 0.22 * k, 'bandpass', 520, 1.5);
      synthKick(sfxGain, t, 0.18 * k);
    }

    function ensureActiveCtx() {
      if (!ctx) initAudio();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        try { ctx.resume().catch(() => {}); } catch (e) {}
      }
      return true;
    }

    function playExhaustPop() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // Punchy turbo ignition backfire thump + exhaust crackle
      synthKick(sfxGain, t, 0.85);
      synthNoise(sfxGain, t, 0.14, 0.58, 'bandpass', 680, 1.4);
      synthNoise(sfxGain, t + 0.025, 0.18, 0.36, 'highpass', 2400, 1.2);
      synthTone(sfxGain, 165, t, 0.32, 'sawtooth', 0.14, { endF: 440, lp: 950 });
    }

    function playBlowOff() {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      // Classic turbo blow-off valve flutter dump
      synthNoise(sfxGain, t, 0.085, 0.24, 'bandpass', 2800, 2.2);
      synthNoise(sfxGain, t + 0.075, 0.075, 0.18, 'bandpass', 2150, 2.4);
      synthNoise(sfxGain, t + 0.14, 0.09, 0.11, 'bandpass', 1550, 2.0);
    }

    function playNitro(active) {
      const on = !!active;
      const wasActive = manualNitroActive || lastNitroActive;
      manualNitroActive = on;
      if (on && !wasActive) {
        playExhaustPop();
        lastNitroActive = true;
      } else if (!on && wasActive) {
        playBlowOff();
        lastNitroActive = false;
      }
      if (ctx && nitroGain) {
        const tgt = on ? 0.46 : 0;
        curNitroGain = tgt;
        safeSetParam(nitroGain.gain, tgt, on ? 0.04 : 0.09);
      }
    }

    function playSpray() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // Pay'n'Spray pressurized aerosol paint hiss (3 sweeping stereo-panned passes)
      const passes = [
        { dt: 0.0, d: 0.26, f: 3400, pan: -0.45, g: 0.34 },
        { dt: 0.28, d: 0.28, f: 4100, pan: 0.45, g: 0.36 },
        { dt: 0.58, d: 0.34, f: 3600, pan: 0.0, g: 0.30 },
      ];
      for (let i = 0; i < passes.length; i++) {
        const p = passes[i];
        synthNoise(sfxGain, t + p.dt, p.d, p.g, 'bandpass', p.f, 0.9, p.pan);
        synthNoise(sfxGain, t + p.dt, p.d, p.g * 0.48, 'highpass', 5200, 0.8, p.pan);
      }
      // Pneumatic repair ratchet wrench clicks + zip
      for (let i = 0; i < 4; i++) {
        const rt = t + 0.12 + i * 0.085;
        synthNoise(sfxGain, rt, 0.032, 0.28, 'bandpass', 2200 + i * 160, 4.5);
        synthTone(sfxGain, 540 + i * 35, rt, 0.035, 'square', 0.09, { endF: 280, lp: 1800 });
      }
      // Clean glossy completion chime
      synthTone(sfxGain, 659.25, t + 0.78, 0.32, 'triangle', 0.14);
      synthTone(sfxGain, 987.77, t + 0.86, 0.38, 'triangle', 0.13);
      synthTone(sfxGain, 1318.51, t + 0.94, 0.48, 'sine', 0.12);
    }

    function playRadar() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // Mechanical DSLR camera shutter double-snap
      synthNoise(sfxGain, t, 0.022, 0.62, 'highpass', 3600, 1.8);
      synthTone(sfxGain, 420, t, 0.025, 'square', 0.16, { endF: 140, lp: 1400 });
      synthNoise(sfxGain, t + 0.044, 0.024, 0.44, 'bandpass', 2400, 2.2);
      // Capacitor strobe recharge whisper
      synthTone(sfxGain, 1800, t + 0.06, 0.28, 'sine', 0.035, { endF: 4200 });
      // Crisp radar alert double-beep
      synthTone(sfxGain, 1580, t + 0.11, 0.095, 'triangle', 0.19);
      synthTone(sfxGain, 2140, t + 0.22, 0.15, 'triangle', 0.21);
    }

    function playWasted() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // Deep dramatic GTA WASTED low-pass drop boom & descending dark minor-9th chord
      synthTone(sfxGain, 118, t, 1.9, 'sine', 0.52, { endF: 33, atk: 0.015 });
      synthNoise(sfxGain, t, 1.15, 0.48, 'lowpass', 240, 1.1);
      const chord = [146.83, 174.61, 220.0, 261.63, 329.63]; // Dm9 dark dramatic voicings
      for (let i = 0; i < chord.length; i++) {
        const f = chord[i];
        synthTone(sfxGain, f, t + i * 0.035, 2.15, 'sawtooth', 0.11, {
          endF: f * 0.84,
          lp: 460 + i * 95,
          atk: 0.08,
        });
        synthTone(sfxGain, f * 0.5, t + i * 0.035, 2.3, 'triangle', 0.12, {
          endF: f * 0.42,
          lp: 320,
          atk: 0.06,
        });
      }
      // Subtle low metallic tail sweep
      synthNoise(sfxGain, t + 0.2, 2.2, 0.18, 'lowpass', 190, 2.2);
    }

    function playMissionPassed() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // Uplifting triumphant GTA brass/synth fanfare chord
      synthTone(sfxGain, 261.63, t, 0.14, 'sawtooth', 0.11, { lp: 1200 });
      synthTone(sfxGain, 329.63, t + 0.1, 0.14, 'sawtooth', 0.11, { lp: 1400 });
      synthTone(sfxGain, 392.0, t + 0.2, 0.18, 'sawtooth', 0.12, { lp: 1650 });
      // Wide lush major-9th brass stab + bell shimmer
      const stabT = t + 0.32;
      const brass = [130.81, 261.63, 329.63, 392.0, 493.88, 587.33];
      for (let i = 0; i < brass.length; i++) {
        synthTone(sfxGain, brass[i], stabT, 1.55, 'sawtooth', i === 0 ? 0.14 : 0.095, {
          lp: 1550 + i * 240,
          atk: 0.045,
          vib: i >= 2,
          vibHz: 4.5,
          vibDepth: 0.004,
        });
        synthTone(sfxGain, brass[i] * 1.004, stabT, 1.45, 'triangle', 0.075, { atk: 0.05 });
      }
      // Sparkling Lydian/major-9 top bell arpeggio
      const bells = [783.99, 987.77, 1174.66, 1318.51];
      for (let i = 0; i < bells.length; i++) {
        synthTone(sfxGain, bells[i], stabT + 0.06 + i * 0.085, 0.95, 'sine', 0.11, { atk: 0.01 });
      }
      synthKick(sfxGain, stabT, 0.62);
    }

    function playBusted() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // 1. Dramatic police siren Doppler pitch-drop
      synthTone(sfxGain, 980, t, 0.42, 'sine', 0.15, { endF: 320, atk: 0.01, lp: 1800 });
      synthTone(sfxGain, 730, t + 0.14, 0.44, 'triangle', 0.11, { endF: 230, atk: 0.015, lp: 1400 });
      // 2. Metallic jail-door slam + steel bar resonance + lock bolt click
      const slamT = t + 0.36;
      synthKick(sfxGain, slamT, 0.95);
      synthNoise(sfxGain, slamT, 0.18, 0.65, 'lowpass', 480, 1.0);
      synthTone(sfxGain, 415, slamT, 0.45, 'triangle', 0.22, { endF: 365, atk: 0.004, bp: 460, q: 5.0 });
      synthTone(sfxGain, 1140, slamT + 0.005, 0.38, 'square', 0.12, { endF: 1020, atk: 0.003, bp: 1200, q: 6.0 });
      synthTone(sfxGain, 2520, slamT + 0.008, 0.32, 'sine', 0.09, { endF: 2260, atk: 0.003 });
      synthNoise(sfxGain, slamT + 0.17, 0.04, 0.34, 'bandpass', 2800, 4.2);
      // 3. Dark low brass chord (Cm moody GTA V busted sting)
      const brassT = t + 0.32;
      const chord = [65.41, 98.0, 130.81, 155.56, 196.0];
      for (let i = 0; i < chord.length; i++) {
        const f = chord[i];
        synthTone(sfxGain, f, brassT + i * 0.025, 2.25, 'sawtooth', i === 0 ? 0.16 : 0.1, {
          endF: f * 0.93,
          lp: 380 + i * 95,
          atk: 0.06,
        });
        synthTone(sfxGain, f * 0.5, brassT + i * 0.025, 2.35, 'triangle', 0.09, {
          endF: f * 0.46,
          lp: 260,
          atk: 0.05,
        });
      }
    }

    function playBackfire(intensity) {
      if (!ensureActiveCtx()) return;
      const k = clamp(intensity === undefined ? 0.8 : intensity, 0.2, 1.2);
      const t = ctx.currentTime;
      // Sharp double-pop exhaust crackle (bandpass noise burst + low punch thump)
      synthKick(sfxGain, t, 0.72 * k);
      synthNoise(sfxGain, t, 0.085, 0.58 * k, 'bandpass', 880, 1.8);
      synthNoise(sfxGain, t + 0.012, 0.075, 0.32 * k, 'highpass', 2600, 1.3);
      const t2 = t + 0.085 + Math.random() * 0.045;
      synthKick(sfxGain, t2, 0.56 * k);
      synthNoise(sfxGain, t2, 0.095, 0.52 * k, 'bandpass', 1120, 2.0);
      synthNoise(sfxGain, t2 + 0.015, 0.11, 0.26 * k, 'highpass', 2900, 1.2);
    }

    function playTurboBOV() {
      if (!ensureActiveCtx() || !nbuf) return;
      const t = ctx.currentTime;
      // Crisp high-frequency fluttered turbo blow-off valve hiss (3.2 kHz -> 1.4 kHz modulated noise decay)
      try {
        const src = ctx.createBufferSource();
        src.buffer = nbuf;
        const offset = Math.random() * Math.max(0.1, nbuf.duration - 0.5);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.6;
        bp.frequency.setValueAtTime(3200, t);
        bp.frequency.exponentialRampToValueAtTime(1400, t + 0.36);

        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.32, t + 0.012);
        // Flutter pulses
        gn.gain.linearRampToValueAtTime(0.1, t + 0.055);
        gn.gain.linearRampToValueAtTime(0.25, t + 0.088);
        gn.gain.linearRampToValueAtTime(0.07, t + 0.135);
        gn.gain.linearRampToValueAtTime(0.17, t + 0.172);
        gn.gain.linearRampToValueAtTime(0.04, t + 0.23);
        gn.gain.linearRampToValueAtTime(0.09, t + 0.27);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

        src.connect(bp);
        bp.connect(gn);
        gn.connect(sfxGain);
        src.start(t, offset);
        src.stop(t + 0.42);
      } catch (e) {}
    }

    function playPoliceRadioSquelch() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      // 1. Opening 2.2 kHz bandpass static burst (0.06s)
      synthNoise(sfxGain, t, 0.06, 0.26, 'bandpass', 2200, 2.8);
      // 2. Dual-tone roger beep (1220 Hz -> 920 Hz)
      synthTone(sfxGain, 1220, t + 0.065, 0.055, 'sine', 0.14, { atk: 0.004 });
      synthTone(sfxGain, 920, t + 0.125, 0.072, 'sine', 0.13, { atk: 0.004 });
      // 3. Brief muffled police voice formant + radio carrier hiss
      synthNoise(sfxGain, t + 0.21, 0.34, 0.065, 'bandpass', 2050, 2.2);
      synthTone(sfxGain, 168, t + 0.22, 0.095, 'sawtooth', 0.09, { endF: 192, bp: 1180, q: 4.6, atk: 0.008 });
      synthTone(sfxGain, 198, t + 0.33, 0.085, 'sawtooth', 0.085, { endF: 154, bp: 1560, q: 4.8, atk: 0.008 });
      synthTone(sfxGain, 162, t + 0.43, 0.105, 'sawtooth', 0.08, { endF: 138, bp: 1320, q: 4.5, atk: 0.008 });
      // 4. Tail squelch click
      synthNoise(sfxGain, t + 0.56, 0.048, 0.24, 'bandpass', 2350, 3.2);
      synthTone(sfxGain, 880, t + 0.56, 0.024, 'triangle', 0.06, { endF: 440, atk: 0.003 });
    }

    function playWheelOpen(on) {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      if (on) {
        synthTone(sfxGain, 320, t, 0.11, 'sine', 0.11, { endF: 580, atk: 0.01 });
        synthNoise(sfxGain, t, 0.08, 0.075, 'bandpass', 1800, 1.8);
      } else {
        synthTone(sfxGain, 540, t, 0.09, 'sine', 0.1, { endF: 290, atk: 0.006 });
        synthTone(sfxGain, 1320, t + 0.015, 0.032, 'triangle', 0.055, { endF: 840, atk: 0.003 });
      }
    }

    function playWheelTick() {
      if (!ensureActiveCtx()) return;
      const t = ctx.currentTime;
      synthTone(sfxGain, 980, t, 0.028, 'sine', 0.09, { endF: 620, atk: 0.003 });
      synthNoise(sfxGain, t, 0.016, 0.06, 'bandpass', 3400, 3.0);
    }

    function setSlowMo(scale) {
      const s = clamp(Number.isFinite(+scale) ? +scale : 1.0, 0.05, 1.0);
      slowMoScale = s;
      if (!ctx || !slowMoFilter) return;
      let freq;
      if (s <= 0.22) {
        freq = lerp(950, 1400, clamp((s - 0.05) / 0.17, 0, 1));
      } else {
        const u = clamp((s - 0.22) / (1.0 - 0.22), 0, 1);
        freq = 1400 * Math.pow(22000 / 1400, u * u * 0.65 + u * 0.35);
      }
      safeSetParam(slowMoFilter.frequency, clamp(freq, 950, 22000), 0.055);
    }

    function playHorn(vehType) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (vehType === 'bus' || vehType === 'van') {
        synthTone(sfxGain, 175, t, 0.48, 'sawtooth', 0.15, { lp: 680 });
        synthTone(sfxGain, 220, t, 0.48, 'sawtooth', 0.14, { lp: 680 });
      } else if (vehType === 'train') {
        synthTone(sfxGain, 260, t, 0.75, 'sawtooth', 0.16, { lp: 920 });
        synthTone(sfxGain, 328, t, 0.75, 'sawtooth', 0.13, { lp: 920 });
      } else if (vehType === 'dolmus' || vehType === 'taxi') {
        synthTone(sfxGain, 440, t, 0.18, 'square', 0.1, { lp: 1500 });
        synthTone(sfxGain, 554, t + 0.22, 0.22, 'square', 0.1, { lp: 1500 });
      } else {
        synthTone(sfxGain, 392, t, 0.34, 'square', 0.11, { lp: 1300 });
        synthTone(sfxGain, 494, t, 0.34, 'square', 0.09, { lp: 1300 });
      }
    }

    function computeNearestPoliceSpatial(state) {
      if (!state || !state.camera) return null;
      const camPos = state.camera.position;
      const camYaw = state.camYaw !== undefined ? state.camYaw : 0;
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);
      let bestD2 = Infinity;
      let bestDx = 0, bestDz = 0;

      const cops = state.cops;
      if (cops && cops.length) {
        for (let i = 0; i < cops.length; i++) {
          const c = cops[i];
          if (!c || c.state === 'dead') continue;
          const dx = c.x - camPos.x;
          const dz = c.z - camPos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; bestDx = dx; bestDz = dz; }
        }
      }
      const vehs = state.vehicles;
      if (vehs && vehs.length) {
        for (let i = 0; i < vehs.length; i++) {
          const v = vehs[i];
          if (!v || v.type !== 'police') continue;
          if (!v.siren && !(state.stars > 0)) continue;
          const dx = v.x - camPos.x;
          const dz = v.z - camPos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; bestDx = dx; bestDz = dz; }
        }
      }
      if (!isFinite(bestD2)) return null;
      const d = Math.sqrt(bestD2);
      const pan = d > 0.1 ? clamp((bestDx * rightX + bestDz * rightZ) / d, -1, 1) : 0;
      const gain = clamp(18 / (18 + d), 0.04, 1.0);
      return { dist: d, pan, gain };
    }

    // ---- 5 Procedural Radio Stations ----
    function playOyunHavasi(step, t, dur) {
      // 9/8 Karşılama rhythm in Hicaz scale (authentic Ankara feel)
      const hz = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33];
      const mel = [0,0,1,2, 2,3,2,1,0,  1,1,2,3, 4,4,3,2,1,  4,4,5,4, 3,3,2,1,2,  3,2,1,0, 1,0,0,-1,-1];
      const i = step % 9;
      if (i === 0 || i === 4) synthKick(radioGain, t, 0.85);
      else if (i === 2 || i === 6 || i === 8) synthNoise(radioGain, t, 0.065, 0.32, 'highpass', 2500);
      else synthNoise(radioGain, t, 0.03, 0.1, 'highpass', 6000);
      if (i === 0) synthTone(radioGain, 146.83, t, dur * 7.5, 'triangle', 0.17);
      if (i === 4) synthTone(radioGain, 220.0, t, dur * 3.5, 'triangle', 0.11);
      const n = mel[step % 36];
      if (n >= 0) synthTone(radioGain, hz[n], t, dur * 0.92, 'sawtooth', 0.13, { bp: 1450, q: 2.5, vib: true });
    }

    function playPop(step, t, dur) {
      const i = step % 16;
      const bar = Math.floor(step / 16) % 4;
      const roots = [110, 87.31, 130.81, 98];
      const root = roots[bar];
      if (i % 8 === 0) synthKick(radioGain, t, 0.78);
      if (i === 4 || i === 12) synthNoise(radioGain, t, 0.1, 0.36, 'highpass', 1800);
      if (i % 2 === 0) synthNoise(radioGain, t, 0.03, 0.11, 'highpass', 7200);
      if (i % 4 === 0 || i === 6 || i === 14) synthTone(radioGain, root, t, dur * 1.5, 'triangle', 0.2);
      const sc = [1, 1.2, 1.335, 1.5, 1.78, 2];
      const pat = [0, 2, 3, 5, 3, 2, 4, 3, 0, 2, 3, 5, 4, 3, 2, 1];
      synthTone(radioGain, root * 4 * sc[pat[i] % 6], t, dur * 0.78, 'square', 0.052, { lp: 2200 });
    }

    function playAnadoluRock(step, t, dur) {
      // Driving 4/4 rock drumbeat + phrygian/hicaz distorted guitar riff + deep bass
      const i = step % 16;
      const bar = Math.floor(step / 16) % 4;
      const bassRoots = [82.41, 87.31, 110.0, 98.0]; // E2, F2, A2, G2
      const riffHz = [164.81, 174.61, 207.65, 220.0, 246.94, 261.63, 293.66, 329.63];
      const riff = [0, 0, 2, 3, 2, 1, 0, -1, 4, 3, 2, 1, 2, 1, 0, -1];
      if (i === 0 || i === 6 || i === 8 || i === 10) synthKick(radioGain, t, 0.88);
      if (i === 4 || i === 12) synthNoise(radioGain, t, 0.13, 0.44, 'bandpass', 1450, 1.1);
      if (i % 2 === 0) synthNoise(radioGain, t, 0.04, 0.16, 'highpass', 5800);
      // Bassline
      if (i % 2 === 0) synthTone(radioGain, bassRoots[bar], t, dur * 1.4, 'sawtooth', 0.18, { lp: 420 });
      // Crunchy Anadolu Rock guitar
      const n = riff[i];
      if (n >= 0) {
        const oct = bar === 2 ? 1.5 : 1.0;
        synthTone(radioGain, riffHz[n] * oct, t, dur * 1.35, 'sawtooth', 0.1, {
          dist: true,
          lp: 1650,
          vib: i === 4 || i === 8,
        });
      }
      // Subtle saz/organ high accent on beat 1 of bar
      if (i === 0) synthTone(radioGain, bassRoots[bar] * 4, t, dur * 3.8, 'triangle', 0.08, { bp: 1800, vib: true });
    }

    function playGeceChill(step, t, dur) {
      // Nocturnal warm lo-fi electric piano + sub pulse + vinyl dust
      const i = step % 16;
      const bar = Math.floor(step / 16) % 4;
      const chords = [
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [196.0, 246.94, 293.66, 349.23], // G7
        [164.81, 196.0, 246.94, 293.66], // Em7
      ];
      const ch = chords[bar];
      if (i === 0) {
        for (let k = 0; k < ch.length; k++) {
          synthTone(radioGain, ch[k], t + k * 0.025, dur * 14.5, 'sine', 0.075, { atk: 0.06, vib: true, vibHz: 2.2, vibDepth: 0.004 });
        }
        synthTone(radioGain, ch[0] * 0.5, t, dur * 11, 'triangle', 0.14, { atk: 0.04, lp: 280 });
      }
      if (i === 8) {
        synthTone(radioGain, ch[2] * 2, t, dur * 4.5, 'triangle', 0.045, { atk: 0.03, lp: 1200 });
      }
      if (i === 0 || i === 10) synthKick(radioGain, t, 0.36);
      if (i === 4 || i === 12) synthNoise(radioGain, t, 0.055, 0.09, 'bandpass', 2200, 3.0);
      if (Math.random() < 0.25) synthNoise(radioGain, t + Math.random() * dur, 0.015, 0.025, 'highpass', 5500);
    }

    // ---- Upgrade Radio Object In-Place (100% backwards compatible) ----
    R.names = RADIO_NAMES.slice();
    if (typeof R.st !== 'number') R.st = 0;
    R.step = R.step || 0;
    R.nextT = R.nextT || 0;
    R.timer = R.timer || null;

    R.init = function () {
      initAudio();
      bindGestureResume();
    };

    R.set = function (n) {
      const idx = ((n | 0) % RADIO_NAMES.length + RADIO_NAMES.length) % RADIO_NAMES.length;
      R.st = idx;
      const el = document.getElementById('radio');
      if (el) el.textContent = '📻 ' + RADIO_NAMES[idx];
      if (R.timer) { clearInterval(R.timer); R.timer = null; }
      if (!ctx || idx === 0) return;
      R.step = 0;
      R.nextT = ctx.currentTime + 0.08;
      R.timer = setInterval(() => R.tick(), 50);
    };

    R.stop = function () {
      if (R.timer) { clearInterval(R.timer); R.timer = null; }
    };

    R.resumeIfNeeded = function () {
      if (R.st && !R.timer && ctx && ctx.state === 'running') {
        R.nextT = ctx.currentTime + 0.08;
        R.timer = setInterval(() => R.tick(), 50);
      }
    };

    R.tick = function () {
      if (!ctx || !R.st) return;
      const st = R.st;
      const dur = st === 1 ? 0.15 : st === 2 ? 0.125 : st === 3 ? 0.132 : 0.22;
      while (R.nextT < ctx.currentTime + 0.25) {
        if (st === 1) playOyunHavasi(R.step, R.nextT, dur);
        else if (st === 2) playPop(R.step, R.nextT, dur);
        else if (st === 3) playAnadoluRock(R.step, R.nextT, dur);
        else if (st === 4) playGeceChill(R.step, R.nextT, dur);
        R.nextT += dur;
        R.step++;
      }
    };

    R.tone = function (f, t, d, type, g, o) {
      synthTone(radioGain || sfxGain, f, t, d, type, g, o);
    };
    R.noise = function (t, d, g, hp) {
      synthNoise(sfxGain || radioGain, t, d, g, 'highpass', hp);
    };
    R.kick = function (t, g) {
      synthKick(sfxGain || radioGain, t, g);
    };
    R.horn = function (vehType) {
      if (!ctx) initAudio();
      playHorn(vehType || lastVehType);
    };

    R.sfx = function (k, a) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (k === 'punch') { synthNoise(sfxGain, t, 0.09, 0.55, 'highpass', 300); synthKick(sfxGain, t, 0.8); }
      else if (k === 'hurt') { synthTone(sfxGain, 175, t, 0.22, 'sawtooth', 0.18, { endF: 85 }); synthNoise(sfxGain, t, 0.12, 0.35, 'highpass', 500); }
      else if (k === 'swing') { synthNoise(sfxGain, t, 0.11, 0.14, 'bandpass', 2800, 1.4); }
      else if (k === 'siren') {
        const isObj = a && typeof a === 'object';
        const alt = isObj ? !!a.alt : !!a;
        const pan = isObj ? a.pan : 0;
        const dg = isObj ? a.gain : 0.45;
        synthTone(sfxGain, alt ? 720 : 980, t, 0.52, 'sine', 0.09, {
          endF: alt ? 960 : 740,
          pan,
          distGain: dg,
        });
      }
      else if (k === 'thud') { synthKick(sfxGain, t, 0.95); synthNoise(sfxGain, t, 0.2, 0.58, 'lowpass', 280); }
      else if (k === 'door') { playDoor(a); }
      else if (k === 'crash') { playCrash(a); }
      else if (k === 'win') { playWin(); }
      else if (k === 'refuel') { playRefuel(); }
      else if (k === 'step') { playFootstep(a && a.surface, a && a.sprint); }
      else if (k === 'thunder') { triggerThunder(typeof a === 'number' ? a : 0.4); }
      else if (k === 'nitro') { playNitro(a !== false); }
      else if (k === 'nitro_pop') { playExhaustPop(); }
      else if (k === 'spray') { playSpray(); }
      else if (k === 'radar') { playRadar(); }
      else if (k === 'wasted') { playWasted(); }
      else if (k === 'busted') { playBusted(); }
      else if (k === 'backfire') { playBackfire(a); }
      else if (k === 'bov') { playTurboBOV(); }
      else if (k === 'crunch') { playMetalCrunch(a); }
      else if (k === 'police_radio') { playPoliceRadioSquelch(); }
      else if (k === 'wheel_tick') { playWheelTick(); }
      else if (k === 'wheel_open') { playWheelOpen(a !== false); }
      else if (k === 'mission_passed' || k === 'missionPassed') { playMissionPassed(); }
      else if (k === 'pigeon_scatter') { playPigeonScatter(a); }
      else if (k === 'cat') { playAnimalSound('cat', a); }
      else if (k === 'dog') { playAnimalSound('dog', a); }
      else if (k === 'traffic_whoosh') {
        if (a && typeof a === 'object') playTrafficWhoosh(a.speed, a.dist);
        else playTrafficWhoosh(a, undefined);
      }
      else if (k === 'traffic_horn') { playTrafficHorn(a); }
      else if (k === 'tree_crash') { playTreeCrash(a); }
      else if (k === 'pole_snap') { playPoleSnap(a); }
      else if (k === 'ui') { synthTone(sfxGain, a === 'back' ? 380 : 620, t, 0.045, 'sine', 0.06); }
    };

    // ---- Per-Frame Spatial Soundscape Update (Zero GC) ----
    function update(dt, state) {
      if (!ctx || ctx.state !== 'running' || !state) return;
      const d = Math.min(0.05, dt || 0.016);
      const isPlay = state.G ? state.G.state === 'play' : true;
      const ug = !!(state.ug || (state.player && state.player.ug));
      const veh = state.veh || (state.player && state.player.veh) || null;
      const atm = state.ATM || {};
      const rain = clamp(atm.rain !== undefined ? atm.rain : (state.rain || 0), 0, 1);
      const snow = clamp(atm.snow !== undefined ? atm.snow : (state.snow || 0), 0, 1);
      const fog = clamp(atm.fogFactor !== undefined ? atm.fogFactor : (state.fog || 0), 0, 1);
      const night = clamp(atm.night || 0, 0, 1);

      // --- 1. Vehicle Dynamic Engine Synth ---
      if (isPlay && veh) {
        const type = veh.type || 'sedan';
        lastVehType = type;
        const speed = Math.abs(veh.speed || 0);
        const maxSp = (veh.d && veh.d.max) || 38;
        const ratio = clamp(speed / maxSp, 0, 1.35);
        const thr = veh.thr !== undefined ? clamp(veh.thr, 0, 1) : (state.throttle || clamp(ratio + 0.12, 0, 1));
        const alt = veh.alt || 0;

        let targetEng = 0.24 + ratio * 0.26;
        let f1 = 55 + ratio * 125 + thr * 18;
        let f2 = f1 * 2;
        let filterF = 240 + ratio * 650;
        let lfoHz = 0, lfoAmp = 0;
        let noiseF = 420, noiseAmp = 0.02 + ratio * 0.06;

        if (type === 'sport') {
          if (engOsc1.type !== 'sawtooth') engOsc1.type = 'sawtooth';
          f1 = 72 + ((ratio * 4.5) % 1) * 140 + ratio * 120;
          f2 = f1 * 1.5;
          filterF = 450 + ratio * 1450;
          targetEng = 0.28 + ratio * 0.34;
          noiseF = 900 + ratio * 900;
          noiseAmp = 0.05 + ratio * 0.09;
        } else if (type === 'bus' || type === 'van' || type === 'dolmus') {
          if (engOsc1.type !== 'sawtooth') engOsc1.type = 'sawtooth';
          f1 = 36 + ratio * 58;
          f2 = f1 * 2.0;
          filterF = 180 + ratio * 310;
          lfoHz = 11 + ratio * 18;
          lfoAmp = 0.26;
          targetEng = 0.3 + ratio * 0.24;
          noiseF = 260 + ratio * 220;
          noiseAmp = 0.05 + ratio * 0.07;
        } else if (type === 'heli') {
          f1 = 68 + thr * 34;
          f2 = 210 + ratio * 90;
          filterF = 360 + ratio * 380;
          lfoHz = 14 + (alt > 0.3 ? 4.5 : 0) + ratio * 3;
          lfoAmp = 0.72;
          targetEng = 0.38 + (alt > 0.3 ? 0.16 : 0);
          noiseF = 185 + ratio * 140;
          noiseAmp = 0.16 + ratio * 0.1;
        } else if (type === 'plane') {
          f1 = 120 + thr * 280 + ratio * 120;
          f2 = f1 * 2.4;
          filterF = 600 + thr * 1800;
          lfoHz = 0; lfoAmp = 0;
          targetEng = 0.26 + thr * 0.32;
          noiseF = 480 + thr * 1100;
          noiseAmp = 0.24 + thr * 0.36;
        } else if (type === 'train') {
          // Electric traction hum + rhythmic rail clack
          f1 = 62 + ratio * 140;
          f2 = 186 + ratio * 240;
          filterF = 320 + ratio * 500;
          targetEng = 0.18 + ratio * 0.2;
          noiseF = 310 + ratio * 420;
          noiseAmp = 0.06 + ratio * 0.18;
          if (speed > 2) {
            clackTimer -= d;
            if (clackTimer <= 0) {
              playRailClack(speed);
              clackPhase = (clackPhase + 1) % 2;
              clackTimer = clamp(16 / Math.max(speed, 2), 0.38, 1.8) * (clackPhase === 0 ? 1.0 : 0.92);
            }
          }
        } else {
          // Sedan / Taxi / Hatch / SUV / Police smooth purr
          f1 = 50 + ((ratio * 3.8) % 1) * 78 + ratio * 85;
          f2 = f1 * 2;
          filterF = 240 + ratio * 600;
          targetEng = 0.2 + ratio * 0.22;
        }

        // --- Nitro / Turbo Boost Audio Juice ---
        const boostActive = !!(state.boosting === true || veh.boosting === true || manualNitroActive);
        if (boostActive && !lastNitroActive) {
          playExhaustPop();
        } else if (!boostActive && lastNitroActive) {
          playBlowOff();
        }
        lastNitroActive = boostActive;
        nitroSpool = clamp(nitroSpool + (boostActive ? d * 3.8 : -d * 2.5), 0, 1);
        const nitroTarget = boostActive ? (0.38 + nitroSpool * 0.24) : 0;
        curNitroGain = lerp(curNitroGain, nitroTarget, clamp(d * (boostActive ? 12 : 9), 0, 1));
        if (nitroGain) {
          safeSetParam(nitroGain.gain, curNitroGain, 0.035);
          safeSetParam(nitroFilter.frequency, 1150 + nitroSpool * 2150 + ratio * 420, 0.04);
          safeSetParam(nitroOsc.frequency, 78 + nitroSpool * 120 + ratio * 48, 0.04);
          safeSetParam(nitroLp.frequency, 280 + nitroSpool * 440, 0.04);
        }
        if (boostActive) {
          targetEng += 0.12;
          f1 *= 1.15;
          filterF += 480;
        }

        curEngGain = lerp(curEngGain, targetEng, clamp(d * 6, 0, 1));
        safeSetParam(engineGain.gain, curEngGain, 0.04);
        safeSetParam(engOsc1.frequency, f1, 0.04);
        safeSetParam(engOsc2.frequency, f2, 0.04);
        safeSetParam(engFilter.frequency, filterF, 0.05);
        safeSetParam(engLfo.frequency, Math.max(0.5, lfoHz), 0.06);
        safeSetParam(engLfoGain.gain, lfoAmp, 0.06);
        safeSetParam(engNoiseFilter.frequency, noiseF, 0.06);
        safeSetParam(engNoiseGain.gain, noiseAmp, 0.05);

        // Tire screech on drift / hard braking / sharp high-speed turn
        let screechT = 0;
        if (!veh.fly && !veh.rail && speed > 7) {
          const steerAbs = Math.abs(veh.steer || 0);
          if (state.drifting) screechT = clamp(0.24 * (speed / 24), 0.08, 0.32);
          else if (state.braking && speed > 11) screechT = clamp(0.18 * (speed / 25), 0.05, 0.24);
          else if (steerAbs > 0.42 && speed > 16) screechT = clamp((steerAbs - 0.35) * 0.25, 0, 0.16);
        }
        curScreech = lerp(curScreech, screechT, clamp(d * 10, 0, 1));
        safeSetParam(screechGain.gain, curScreech, 0.03);
      } else {
        curEngGain = lerp(curEngGain, 0, clamp(d * 8, 0, 1));
        curScreech = lerp(curScreech, 0, clamp(d * 12, 0, 1));
        curNitroGain = lerp(curNitroGain, 0, clamp(d * 11, 0, 1));
        nitroSpool = Math.max(0, nitroSpool - d * 3.0);
        lastNitroActive = false;
        manualNitroActive = false;
        safeSetParam(engineGain.gain, curEngGain, 0.05);
        safeSetParam(screechGain.gain, curScreech, 0.03);
        if (nitroGain) safeSetParam(nitroGain.gain, curNitroGain, 0.04);
      }

      // --- 2. Footsteps (synced to stride / speed) ---
      const p = state.player;
      if (isPlay && p && !veh && p.onFoot && (p.jy || 0) <= 0.01) {
        const sp = Math.hypot(p.vx || 0, p.vz || 0);
        if (sp > 0.9) {
          const sprint = sp > 5.8;
          const stride = p.stride || 0;
          const sgn = Math.sin(stride) >= 0 ? 1 : -1;
          footstepAccum += d;
          if (sgn !== lastStrideSign && footstepAccum > (sprint ? 0.18 : 0.28)) {
            footstepAccum = 0;
            const surf = rain > 0.35 && !ug ? 'wet' : (state.surface || 'asphalt');
            playFootstep(surf, sprint);
          }
          lastStrideSign = sgn;
        }
      }

      // --- 3. 3D Positional Police Siren ---
      const starsVal = state.stars !== undefined ? state.stars : (state.G ? Math.min(5, Math.ceil((state.G.heat || 0) / 20)) : 0);
      if (isPlay && starsVal > 0 && state.camera) {
        lastSirenT -= d;
        if (lastSirenT <= 0) {
          lastSirenT = 0.56;
          sirenAlt = !sirenAlt;
          const sp = computeNearestPoliceSpatial({
            camera: state.camera,
            camYaw: state.cam ? state.cam.yaw : 0,
            cops: state.cops,
            vehicles: state.vehicles,
            stars: starsVal,
          });
          if (sp) {
            synthTone(sfxGain, sirenAlt ? 690 : 980, ctx.currentTime, 0.54, 'sine', 0.11, {
              endF: sirenAlt ? 990 : 690,
              pan: sp.pan,
              distGain: sp.gain,
            });
          }
        }
      }

      // --- 4. City Ambience, Dynamic Layered Wind & Weather Audio ---
      windPhaseT += d;
      const outdoor = isPlay && !ug;
      const flyAlt = veh && veh.fly ? Math.max(0, veh.alt || 0) : 0;
      const terrainAlt = Math.max(0, state.altitude || 0);
      const totalAlt = terrainAlt + flyAlt;
      const spd = state.speed !== undefined
        ? Math.abs(state.speed || 0)
        : (veh ? Math.abs(veh.speed || 0) : (p ? Math.hypot(p.vx || 0, p.vz || 0) : 0));

      const elevationFactor = clamp(totalAlt / 35, 0, 1);
      const weatherWind = clamp(0.22 + rain * 0.55 + snow * 0.45 + fog * 0.15, 0.2, 1.0);
      const windLevel = state.wind !== undefined ? Math.max(weatherWind, clamp(state.wind, 0, 1.25)) : weatherWind;
      const speedWind = clamp(spd / 42, 0, 1.0);
      const gustWave = 0.5 + 0.5 * (Math.sin(windPhaseT * 0.41) * Math.sin(windPhaseT * 0.17));
      const gustEnv = clamp(0.32 + 0.68 * gustWave, 0, 1);

      const windBodyTarget = outdoor
        ? clamp((0.02 + windLevel * 0.055 + elevationFactor * 0.052 + speedWind * 0.115) * (0.78 + 0.22 * gustEnv), 0, 0.26)
        : 0;
      const windBodyFreq = clamp(220 + windLevel * 72 + elevationFactor * 52 + speedWind * 128 + gustWave * 28, 220, 480);

      const windGustTarget = outdoor
        ? clamp((windLevel * 0.024 + elevationFactor * 0.034 + speedWind * 0.058) * Math.pow(gustEnv, 1.3), 0, 0.13)
        : 0;
      const windGustFreq = clamp(650 + windLevel * 185 + elevationFactor * 195 + speedWind * 240 + gustWave * 155, 650, 1350);

      // Subtle Kızılay pedestrian/city murmur (stronger in central Ankara & daytime, quiet at night/underground)
      const pxPos = p ? (p.x || 0) : 0;
      const pzPos = p ? (p.z || 0) : 0;
      const kizProx = clamp(1.0 - Math.hypot(pxPos, pzPos) / 950, 0.22, 1.0);
      const murmurTarget = outdoor ? (0.024 * kizProx * (1 - night * 0.55) * (1 - rain * 0.35)) : 0;

      curCityGain = lerp(curCityGain, outdoor ? (0.045 * (1 - night * 0.38)) : (isPlay ? 0.015 : 0.01), clamp(d * 3, 0, 1));
      curMurmurGain = lerp(curMurmurGain, murmurTarget, clamp(d * 2.5, 0, 1));
      curRainGain = lerp(curRainGain, outdoor ? rain * 0.12 : rain * 0.012, clamp(d * 4, 0, 1));
      curSnowGain = lerp(curSnowGain, outdoor ? snow * 0.055 : 0, clamp(d * 3, 0, 1));
      curWindGain = lerp(curWindGain, windBodyTarget, clamp(d * 3.5, 0, 1));
      curWindGustGain = lerp(curWindGustGain, windGustTarget, clamp(d * 3.0, 0, 1));

      safeSetParam(cityGain.gain, curCityGain, 0.08);
      if (murmurGain && murmurFilter) {
        safeSetParam(murmurGain.gain, curMurmurGain, 0.1);
        safeSetParam(murmurFilter.frequency, 470 + Math.sin(windPhaseT * 0.63) * 85, 0.12);
      }
      safeSetParam(rainGain.gain, curRainGain, 0.06);
      safeSetParam(rainLowGain.gain, curRainGain * 0.65, 0.06);
      safeSetParam(snowGain.gain, curSnowGain, 0.08);
      safeSetParam(windGain.gain, curWindGain, 0.08);
      safeSetParam(windFilter.frequency, windBodyFreq, 0.09);
      if (windGustGain && windGustFilter) {
        safeSetParam(windGustGain.gain, curWindGustGain, 0.1);
        safeSetParam(windGustFilter.frequency, windGustFreq, 0.11);
      }

      // Daytime birds (clear/cloudy, outdoors, daytime only)
      if (outdoor && night < 0.38 && rain < 0.2 && snow < 0.2) {
        birdTimer -= d;
        if (birdTimer <= 0) {
          playBirdChirp(undefined, 8 + Math.random() * 18);
          birdTimer = 2.6 + Math.random() * 5.2;
        }
      }

      // Distant thunder during heavy rainstorms
      if (outdoor && rain > 0.62) {
        thunderTimer -= d;
        if (thunderTimer <= 0) {
          triggerThunder(Math.random() * 0.85);
          thunderTimer = 11.0 + Math.random() * 14.0;
        }
      }
    }

    function setVolumes(v) {
      if (!v) return volumes;
      if (v.master !== undefined) volumes.master = clamp(+v.master, 0, 1);
      if (v.radio !== undefined) volumes.radio = clamp(+v.radio, 0, 1);
      if (v.sfx !== undefined) volumes.sfx = clamp(+v.sfx, 0, 1);
      applyVolumeGains();
      return Object.assign({}, volumes);
    }

    function getVolumes() {
      return Object.assign({}, volumes);
    }

    function dispose() {
      disposed = true;
      R.stop();
      if (ctx) {
        try { ctx.close(); } catch (e) {}
        ctx = null;
      }
    }

    return {
      init: initAudio,
      update,
      setVolumes,
      getVolumes,
      triggerThunder,
      setThunderCallback(fn) { onThunderCallback = fn; },
      playDoor,
      playCrash,
      playWin,
      playRefuel,
      playFootstep,
      playNitro,
      playSpray,
      playRadar,
      playWasted,
      playBusted,
      playBackfire,
      playTurboBOV,
      playMetalCrunch,
      playPoliceRadioSquelch,
      playWheelOpen,
      playWheelTick,
      setSlowMo,
      playMissionPassed,
      playBirdChirp,
      playPigeonScatter,
      playAnimalSound,
      playTrafficWhoosh,
      playTrafficHorn,
      playTreeCrash,
      playPoleSnap,
      horn: playHorn,
      playHorn,
      setStation: R.set,
      getStation: () => R.st,
      stationNames: RADIO_NAMES.slice(),
      triggerSfx: R.sfx,
      dispose,
    };
  }

  /* ================= 2. 5-STATE WEATHER ENGINE ================= */
  const WEATHER_STATES = ['clear', 'cloudy', 'rain', 'fog', 'snow'];
  const WEATHER_LABELS = ['Açık', 'Bulutlu', 'Yağmurlu', 'Sisli', 'Karlı'];
  const WEATHER_ICONS = ['☀', '☁', '🌧', '🌫', '❄'];

  function createWeatherSystem(T, scene, ATM, opts) {
    const o = opts || {};
    const A = ATM || { tod: 10.2, rain: 0, rainT: 0, wet: 0, auto: 200, night: 0 };
    if (A.weather === undefined) A.weather = 'clear';
    if (A.snow === undefined) A.snow = 0;
    if (A.fogFactor === undefined) A.fogFactor = 0;
    if (A.cloudCover === undefined) A.cloudCover = 0;
    if (A.lightning === undefined) A.lightning = 0;

    let stateIdx = 0;
    let targetRain = 0, targetSnow = 0, targetFog = 0, targetCloud = 0;
    let lightningTimer = 10.0;
    let lightningFlash = 0;
    let onChange = o.onChange || null;
    let onThunder = o.onThunder || null;

    // Reusable scratch color to avoid per-frame allocations
    const _fogCol = T ? new T.Color() : null;
    const _snowFogCol = T ? new T.Color(0xc8d2de) : null;
    const _denseFogCol = T ? new T.Color(0xadb6be) : null;
    const _flashCol = T ? new T.Color(0xeef5ff) : null;

    // GPU-animated Snow Particle System (Three.js r128 Points + ShaderMaterial)
    let snowPoints = null;
    let snowMat = null;
    let snowGeo = null;
    const SNOW_N = 2800;
    if (T && scene) {
      try {
        snowGeo = new T.BufferGeometry();
        const pos = new Float32Array(SNOW_N * 3);
        const seed = new Float32Array(SNOW_N * 2);
        for (let i = 0; i < SNOW_N; i++) {
          pos[i * 3] = Math.random();
          pos[i * 3 + 1] = Math.random();
          pos[i * 3 + 2] = Math.random();
          seed[i * 2] = Math.random() * TAU;
          seed[i * 2 + 1] = 0.65 + Math.random() * 0.95;
        }
        snowGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
        snowGeo.setAttribute('aSeed', new T.BufferAttribute(seed, 2));

        snowMat = new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          fog: false,
          uniforms: {
            uT: { value: 0 },
            uCam: { value: new T.Vector3() },
            uA: { value: 0 },
            uCol: { value: new T.Color(0xf4f8ff) },
          },
          vertexShader: [
            'attribute vec2 aSeed;',
            'uniform float uT;',
            'uniform vec3 uCam;',
            'varying float vAlpha;',
            'void main() {',
            '  vec3 S = vec3(74.0, 42.0, 74.0);',
            '  vec3 p = position * S;',
            '  float ph = aSeed.x;',
            '  float sz = aSeed.y;',
            '  p.y = mod(p.y - uT * (2.6 + sz * 1.4), S.y);',
            '  p.x += sin(uT * 0.9 + ph) * 1.85;',
            '  p.z += cos(uT * 0.72 + ph * 1.3) * 1.65;',
            '  p.xz = mod(p.xz - uCam.xz + S.xz * 0.5, S.xz) - S.xz * 0.5 + uCam.xz;',
            '  p.y += max(uCam.y - 16.0, 0.0);',
            '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
            '  float dist = max(-mv.z, 1.0);',
            '  gl_PointSize = clamp((135.0 * sz) / dist, 1.8, 9.0);',
            '  vAlpha = smoothstep(55.0, 8.0, dist) * (0.55 + 0.45 * fract(ph));',
            '  gl_Position = projectionMatrix * mv;',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform float uA;',
            'uniform vec3 uCol;',
            'varying float vAlpha;',
            'void main() {',
            '  vec2 c = gl_PointCoord - vec2(0.5);',
            '  float r2 = dot(c, c);',
            '  if (r2 > 0.25) discard;',
            '  float soft = smoothstep(0.25, 0.04, r2);',
            '  gl_FragColor = vec4(uCol, soft * vAlpha * uA * 0.85);',
            '}',
          ].join('\n'),
        });

        snowPoints = new T.Points(snowGeo, snowMat);
        snowPoints.frustumCulled = false;
        snowPoints.renderOrder = 52;
        snowPoints.visible = false;
        scene.add(snowPoints);
      } catch (e) {
        console.warn('Snow system warning:', e);
      }
    }

    function applyTargetsForState(idx, rainOverride) {
      stateIdx = ((idx % WEATHER_STATES.length) + WEATHER_STATES.length) % WEATHER_STATES.length;
      const mode = WEATHER_STATES[stateIdx];
      A.weather = mode;
      A.weatherLabel = WEATHER_LABELS[stateIdx];
      A.weatherIcon = WEATHER_ICONS[stateIdx];

      if (mode === 'clear') {
        targetRain = 0; targetSnow = 0; targetFog = 0; targetCloud = 0;
      } else if (mode === 'cloudy') {
        targetRain = 0; targetSnow = 0; targetFog = 0.14; targetCloud = 0.62;
      } else if (mode === 'rain') {
        targetRain = rainOverride !== undefined ? clamp(rainOverride, 0.2, 1) : 1;
        targetSnow = 0; targetFog = 0.28; targetCloud = 0.92;
      } else if (mode === 'fog') {
        targetRain = 0; targetSnow = 0; targetFog = 1; targetCloud = 0.72;
      } else if (mode === 'snow') {
        targetRain = 0; targetSnow = 1; targetFog = 0.45; targetCloud = 0.82;
      }
      A.rainT = targetRain;
    }

    function setWeather(mode, setOpts) {
      let idx = -1;
      if (typeof mode === 'number') {
        idx = clamp(mode | 0, 0, WEATHER_STATES.length - 1);
      } else if (typeof mode === 'string') {
        const m = mode.toLowerCase().trim();
        idx = WEATHER_STATES.indexOf(m);
        if (idx < 0) {
          idx = WEATHER_LABELS.findIndex((lbl) => lbl.toLowerCase() === m);
        }
      }
      if (idx < 0) return getWeather();
      const instant = setOpts && setOpts.instant;
      const rainOv = setOpts && setOpts.intensity;
      applyTargetsForState(idx, rainOv);
      if (!setOpts || setOpts.manual !== false) {
        A.auto = 1e9;
      }
      if (instant) {
        A.rain = targetRain;
        A.snow = targetSnow;
        A.fogFactor = targetFog;
        A.cloudCover = targetCloud;
        A.wet = Math.max(A.wet || 0, targetRain * 0.75);
      }
      const info = getWeather();
      if (typeof onChange === 'function') {
        try { onChange(info); } catch (e) {}
      }
      return info;
    }

    function cycleWeather() {
      return setWeather((stateIdx + 1) % WEATHER_STATES.length, { manual: true });
    }

    function setRainLegacy(v) {
      if (v > 0) return setWeather('rain', { intensity: v, manual: true });
      return setWeather('clear', { manual: true });
    }

    function triggerLightning() {
      lightningFlash = 1.0;
      A.lightning = 1.0;
      if (typeof onThunder === 'function') {
        try { onThunder(0.25 + Math.random() * 0.55); } catch (e) {}
      }
    }

    function getWeather() {
      return {
        id: WEATHER_STATES[stateIdx],
        index: stateIdx,
        label: WEATHER_LABELS[stateIdx],
        icon: WEATHER_ICONS[stateIdx],
        rain: A.rain,
        snow: A.snow,
        fogFactor: A.fogFactor,
        cloudCover: A.cloudCover,
        lightning: A.lightning,
      };
    }

    function update(dt, camera, player, G) {
      const d = Math.min(0.05, dt || 0.016);
      const t = (G && G.time) || 0;

      // Smooth transitions
      A.rain = lerp(A.rain || 0, targetRain, clamp(d * 0.65, 0, 1));
      A.snow = lerp(A.snow || 0, targetSnow, clamp(d * 0.6, 0, 1));
      A.fogFactor = lerp(A.fogFactor || 0, targetFog, clamp(d * 0.5, 0, 1));
      A.cloudCover = lerp(A.cloudCover || 0, targetCloud, clamp(d * 0.55, 0, 1));
      if (A.rain < 0.002 && targetRain === 0) A.rain = 0;
      if (A.snow < 0.002 && targetSnow === 0) A.snow = 0;
      if (A.fogFactor < 0.002 && targetFog === 0) A.fogFactor = 0;

      // Lightning pulse decay with slight double-flicker feel
      if (lightningFlash > 0) {
        lightningFlash = Math.max(0, lightningFlash - d * 2.8);
        const flicker = lightningFlash > 0.55 ? 1.0 : (lightningFlash > 0.35 ? 0.32 : lightningFlash * 1.4);
        A.lightning = clamp(flicker, 0, 1);
      } else {
        A.lightning = 0;
      }

      const ug = !!(player && player.ug);
      if (WEATHER_STATES[stateIdx] === 'rain' && A.rain > 0.65 && !ug) {
        lightningTimer -= d;
        if (lightningTimer <= 0) {
          triggerLightning();
          lightningTimer = 10 + Math.random() * 14;
        }
      }

      // Snow particles
      if (snowPoints && snowMat) {
        const showSnow = A.snow > 0.02 && !ug;
        snowPoints.visible = showSnow;
        if (showSnow && camera) {
          snowMat.uniforms.uT.value = t;
          snowMat.uniforms.uCam.value.copy(camera.position);
          snowMat.uniforms.uA.value = A.snow;
          const bright = 0.5 + 0.5 * (1 - (A.night || 0));
          snowMat.uniforms.uCol.value.setRGB(0.95 * bright, 0.97 * bright, 1.0 * bright);
        }
      }

      // Adjust scene.fog smoothly (never override underground metro fog!)
      if (scene && scene.fog && !ug) {
        const night = clamp(A.night || 0, 0, 1);
        const baseNear = 260 - 110 * night;
        const baseFar = 1150 - 380 * night;
        const mode = WEATHER_STATES[stateIdx];

        let tgtNear = baseNear;
        let tgtFar = baseFar;
        if (mode === 'cloudy' || A.cloudCover > 0.05) {
          tgtNear = lerp(tgtNear, 190 - 60 * night, A.cloudCover * 0.7);
          tgtFar = lerp(tgtFar, 840 - 200 * night, A.cloudCover * 0.7);
        }
        if (A.rain > 0.05) {
          tgtNear = lerp(tgtNear, 72, A.rain);
          tgtFar = lerp(tgtFar, 510, A.rain);
        }
        if (A.snow > 0.05) {
          tgtNear = lerp(tgtNear, 52, A.snow);
          tgtFar = lerp(tgtFar, 410, A.snow);
          if (_fogCol && _snowFogCol) {
            _fogCol.copy(scene.fog.color).lerp(_snowFogCol, A.snow * 0.45 * (1 - night * 0.75));
            scene.fog.color.copy(_fogCol);
            if (scene.background && scene.background.copy) scene.background.copy(_fogCol);
          }
        }
        if (A.fogFactor > 0.2 && mode === 'fog') {
          const ff = clamp((A.fogFactor - 0.15) / 0.85, 0, 1);
          tgtNear = lerp(tgtNear, 28, ff);
          tgtFar = lerp(tgtFar, 240, ff);
          if (_fogCol && _denseFogCol) {
            _fogCol.copy(scene.fog.color).lerp(_denseFogCol, ff * 0.55 * (1 - night * 0.7));
            scene.fog.color.copy(_fogCol);
            if (scene.background && scene.background.copy) scene.background.copy(_fogCol);
          }
        }
        if (A.lightning > 0.05 && _flashCol) {
          scene.fog.color.lerp(_flashCol, A.lightning * 0.38);
          if (scene.background && scene.background.copy) scene.background.copy(scene.fog.color);
        }
        scene.fog.near = lerp(scene.fog.near, tgtNear, clamp(d * 2.5, 0, 1));
        scene.fog.far = lerp(scene.fog.far, tgtFar, clamp(d * 2.5, 0, 1));
      }
    }

    function dispose() {
      if (snowPoints && scene) scene.remove(snowPoints);
      if (snowGeo) snowGeo.dispose();
      if (snowMat) snowMat.dispose();
    }

    return {
      STATES: WEATHER_STATES.slice(),
      LABELS: WEATHER_LABELS.slice(),
      ICONS: WEATHER_ICONS.slice(),
      setWeather,
      cycleWeather,
      getWeather,
      setRainLegacy,
      triggerLightning,
      setOnChange(fn) { onChange = fn; },
      setOnThunder(fn) { onThunder = fn; },
      update,
      dispose,
    };
  }

  /* ================= 3. 8 ANKARA OPEN-WORLD SIDE MISSIONS ================= */
  function buildSideMissions(P, LL) {
    const ll = typeof LL === 'function' ? LL : defaultLL;
    const p = P || {};
    const pt = (key, fallbackLat, fallbackLon, name) => {
      const ref = p[key];
      if (ref && ref.x !== undefined && ref.z !== undefined) {
        return {
          x: ref.vx !== undefined ? ref.vx : ref.x,
          z: ref.vz !== undefined ? ref.vz : ref.z,
          name: ref.n || name,
          fact: ref.fact || null,
        };
      }
      const c = ll(fallbackLat, fallbackLon);
      return { x: c.x, z: c.z, name, fact: null };
    };
    const geo = (lat, lon, name, fact) => {
      const c = ll(lat, lon);
      return { x: c.x, z: c.z, name, fact: fact || null };
    };
    const step = (loc, text, opts) =>
      Object.assign(
        {
          x: loc.x,
          z: loc.z,
          name: loc.name,
          fact: loc.fact,
          text,
          need: 'any',
          r: 18,
          wait: 2,
        },
        opts || {}
      );

    const ulus = pt('ulus', 39.9425, 32.8545, 'Ulus Meydanı');
    const haciBayram = geo(39.9442, 32.8579, 'Hacı Bayram Camii', 'Hacı Bayram Camii 1427–1428 yıllarında inşa edilmiştir.');
    const kale = pt('kale', 39.9410, 32.8644, 'Ankara Kalesi');
    const kizilay = pt('kizilay', 39.9208, 32.8541, 'Kızılay Meydanı');
    const sogutozu = geo(39.9108, 32.8098, 'Söğütözü Plaza');
    const odtu = geo(39.8980, 32.7836, 'ODTÜ Kapısı', 'ODTÜ Kampüsü 1956’da kurulmuş dev bir yeşil alandır.');
    const sihhiye = pt('durakSih', 39.9265, 32.8545, 'Sıhhiye');
    const tbmm = pt('tbmm', 39.9118, 32.8509, 'TBMM');
    const kugulu = pt('kugulu', 39.9018, 32.8602, 'Kuğulu Park');
    const gar = pt('gar', 39.9362, 32.8434, 'Ankara Garı');
    const atakule = pt('atakule', 39.8862, 32.8559, 'Atakule');
    const etimesgut = pt('havalimani', 39.9365, 32.7350, 'Etimesgut Havalimanı');
    const tunali = pt('tunali', 39.9112, 32.8622, 'Tunalı Hilmi Caddesi');
    const kocatepe = pt('kocatepe', 39.9170, 32.8599, 'Kocatepe Camii');
    const anitkabir = pt('anit', 39.9253, 32.8369, 'Anıtkabir');
    const bahceli7 = geo(39.9196, 32.8235, 'Bahçelievler 7. Cadde', '7. Cadde (Aşkabat Caddesi) Ankara’nın en ünlü yürüyüş caddesidir.');
    const milliKutup = geo(39.9163, 32.8281, 'Milli Kütüphane', 'Milli Kütüphane 1948 yılında hizmete açılmıştır.');
    const genclik = pt('genclik', 39.9364, 32.8487, 'Gençlik Parkı');

    return [
      {
        id: 'side_hacibayram_kale',
        title: 'Hacı Bayram & Kale Keşfi',
        type: 'Keşif',
        reward: 250,
        timed: false,
        icon: '🕌',
        desc: 'Ulus’tan başlayıp Hacı Bayram Camii ve Ankara Kalesi’ni keşfet.',
        steps: [
          step(ulus, 'Ulus Meydanı’ndan rotaya başla', { wait: 1.5, say: 'Tarihi Ankara turu başlıyor!' }),
          step(haciBayram, 'Hacı Bayram Camii’ne uğra', { wait: 2.5, r: 22, say: 'Hacı Bayram atmosferi harika.' }),
          step(kale, 'Ankara Kalesi’ne çık ve manzarayı izle', { wait: 3, r: 24, say: 'Tüm Ankara ayaklarının altında!' }),
        ],
      },
      {
        id: 'side_sogutozu_kurye',
        title: 'Söğütözü Acil Kurye',
        type: 'Araç Teslimatı',
        reward: 340,
        timed: true,
        icon: '📦',
        desc: 'Kızılay’dan acil paketi al, zamanında Söğütözü Plaza ve ODTÜ’ye teslim et.',
        steps: [
          step(kizilay, 'Kızılay’dan acil paketi teslim al', { need: 'veh', wait: 1.5, say: 'Paket alındı, süre başladı!' }),
          step(sogutozu, 'Söğütözü Plaza’ya ulaştır (4 dk)', { need: 'veh', wait: 2, r: 30, limit: 240, say: 'İlk imza tamam!' }),
          step(odtu, 'ODTÜ A1 Kapısı’na son teslimat (4 dk)', { need: 'veh', wait: 2, r: 32, limit: 240, say: 'Zamanında teslim edildi!' }),
        ],
      },
      {
        id: 'side_ataturk_hiz',
        title: 'Atatürk Bulvarı Hız Testi',
        type: 'Zamanlı Yarış',
        reward: 400,
        timed: true,
        icon: '🏁',
        desc: 'Ulus’tan Kuğulu Park’a uzanan tarihi bulvar kontrol noktalarından hızla geç.',
        steps: [
          step(ulus, 'Ulus başlangıç kapısından geç', { need: 'veh', wait: 0.5, r: 26, say: 'Başla! Gazı kökle!' }),
          step(sihhiye, 'Sıhhiye kontrol noktası (75 sn)', { need: 'veh', wait: 0.3, r: 28, limit: 75 }),
          step(kizilay, 'Kızılay kontrol noktası (65 sn)', { need: 'veh', wait: 0.3, r: 28, limit: 65 }),
          step(tbmm, 'TBMM önünden geç (75 sn)', { need: 'veh', wait: 0.3, r: 30, limit: 75 }),
          step(kugulu, 'Kuğulu Park finiş çizgisi! (80 sn)', { need: 'veh', wait: 0.5, r: 30, limit: 80, say: 'Harika derece!' }),
        ],
      },
      {
        id: 'side_tbmm_protokol',
        title: 'TBMM Protokol Transferi',
        type: 'Özel Lokasyon',
        reward: 320,
        timed: false,
        icon: '🏛',
        desc: 'Resmî heyeti Ankara Garı’ndan TBMM’ye ve ardından Çankaya/Atakule’ye ulaştır.',
        steps: [
          step(gar, 'Ankara Garı’nda protokol heyetini al', { need: 'veh', wait: 2, r: 24, say: 'Heyet araca bindi.' }),
          step(tbmm, 'TBMM kapısında dur', { need: 'veh', wait: 2.5, r: 24, say: 'Kısa toplantı tamamlandı.' }),
          step(atakule, 'Çankaya / Atakule’ye bırak', { need: 'veh', wait: 2.5, r: 26, say: 'Güvenli protokol transferi!' }),
        ],
      },
      {
        id: 'side_etimesgut_ekspres',
        title: 'Etimesgut Ekspres Teslimat',
        type: 'Yolculuk',
        reward: 480,
        timed: false,
        icon: '✈',
        desc: 'Söğütözü’nden yükü alıp batı koridoru boyunca Etimesgut Havalimanı’na taşı.',
        steps: [
          step(sogutozu, 'Söğütözü’nden uçuş kargosunu yükle', { need: 'veh', wait: 2, r: 30, say: 'Kargo yüklendi, rota Etimesgut!' }),
          step(etimesgut, 'Etimesgut Havalimanı’na teslim et', { need: 'veh', wait: 2.5, r: 45, say: 'Kargo uçağa yetişti!' }),
        ],
      },
      {
        id: 'side_tunali_gece',
        title: 'Tunalı & Kocatepe Gece Turu',
        type: 'Keşif',
        reward: 280,
        timed: false,
        icon: '🌙',
        desc: 'Ankara’nın ışıklı akşam rotasında Tunalı, Kuğulu ve Kocatepe’yi gez.',
        steps: [
          step(tunali, 'Tunalı Hilmi Caddesi’nde başla', { wait: 2, r: 22 }),
          step(kugulu, 'Kuğulu Park’ta mola ver', { wait: 2.5, r: 22, say: 'Kuğular ışıldıyor.' }),
          step(kocatepe, 'Kocatepe Camii önünde turu bitir', { wait: 2.5, r: 26, say: 'Gece manzarası muhteşem.' }),
        ],
      },
      {
        id: 'side_bahceli_7cadde',
        title: 'Bahçelievler 7. Cadde Gezisi',
        type: 'Keşif',
        reward: 260,
        timed: false,
        icon: '☕',
        desc: 'Anıtkabir’den Bahçelievler 7. Cadde’ye ve Milli Kütüphane’ye keyifli gezi.',
        steps: [
          step(anitkabir, 'Anıtkabir’den yürüyüşe/sürüşe başla', { wait: 2, r: 26 }),
          step(bahceli7, 'Bahçelievler 7. Cadde’ye uğra', { wait: 2.5, r: 26, say: '7. Cadde her zamanki gibi canlı.' }),
          step(milliKutup, 'Milli Kütüphane önünde tamamla', { wait: 2, r: 28, say: 'Bilgi ve tarih rotası tamam!' }),
        ],
      },
      {
        id: 'side_emniyet_kacis',
        title: 'Emniyetten Kaçış',
        type: 'Takip',
        reward: 550,
        timed: true,
        icon: '🚨',
        startHeat: 38, // triggers 2★ wanted level!
        desc: '2★ aranma seviyesi başlar! Polisten kurtul veya Gençlik Parkı’na ulaş!',
        steps: [
          step(genclik, '2★ polisten kaç ve Gençlik Parkı’na ulaş! (İstersen izini kaybettir)', {
            wait: 1.5,
            r: 34,
            limit: 210,
            winOnClearHeat: true,
            say: 'Nefes kesici bir kaçıştı!',
          }),
        ],
      },
    ];
  }

  const SIDE_MISSIONS = buildSideMissions(null, defaultLL);

  // Side Mission Runtime Runner
  let sideCtx = null;
  let activeSide = null; // { mission, si, wait, stepT }

  function setSideMissionContext(ctx) {
    sideCtx = ctx || sideCtx;
  }

  function applySideBeacon(ctx) {
    if (!activeSide) return;
    const s = activeSide.mission.steps[activeSide.si];
    const b = (ctx && ctx.beacon) || (sideCtx && sideCtx.beacon);
    if (b && s) {
      b.position.set(s.x, 0, s.z);
      b.scale.set(s.r * 0.95, 1, s.r * 0.95);
      b.visible = true;
      if (b.userData && b.userData.beam) b.userData.beam.scale.set(1, 1, 1);
    }
  }

  function startSideMission(idxOrId, ctx) {
    const c = ctx || sideCtx || {};
    if (ctx) sideCtx = ctx;
    const list = (c.missions) || SIDE_MISSIONS;
    let m = null;
    if (typeof idxOrId === 'number') m = list[idxOrId];
    else m = list.find((it) => it.id === idxOrId);
    if (!m) return false;

    activeSide = {
      mission: m,
      si: 0,
      wait: 0,
      stepT: 0,
    };

    if (m.startHeat && typeof c.addHeat === 'function') {
      c.addHeat(m.startHeat);
    }
    if (m.startHeat && typeof c.spawnCop === 'function') {
      c.spawnCop();
      c.spawnCop();
    }
    applySideBeacon(c);
    if (typeof c.toast === 'function') {
      c.toast(m.icon + ' Ek Görev: ' + m.title + ' (' + m.reward + ' ₺)', 4200);
    }
    if (typeof c.onStart === 'function') {
      try { c.onStart(m); } catch (e) {}
    }
    return true;
  }

  function cancelSideMission(ctx) {
    if (!activeSide) return false;
    activeSide = null;
    const c = ctx || sideCtx || {};
    if (typeof c.onCancel === 'function') {
      try { c.onCancel(); } catch (e) {}
    }
    return true;
  }

  function updateSideMission(dt, ctx) {
    if (!activeSide) return false;
    const c = ctx || sideCtx;
    if (!c || !c.player) return true;
    const m = activeSide.mission;
    const s = m.steps[activeSide.si];
    if (!s) { activeSide = null; return false; }

    activeSide.stepT += dt;
    if (c.beacon && c.beacon.userData && c.beacon.userData.ring) {
      const t = (c.G && c.G.time) || 0;
      c.beacon.userData.ring.scale.setScalar(1 + Math.sin(t * 4.5) * 0.05);
    }

    if (s.limit && activeSide.stepT > s.limit) {
      if (c.toast) c.toast('⏱ Süre doldu! Ek görev baştan başlıyor.', 3600);
      startSideMission(m.id, c);
      return true;
    }

    const px = c.player.veh ? c.player.veh.x : c.player.x;
    const pz = c.player.veh ? c.player.veh.z : c.player.z;
    const dist = Math.hypot(px - s.x, pz - s.z);
    const spd = c.player.veh ? Math.abs(c.player.veh.speed || 0) : 0;
    const ride = c.player.veh ? c.player.veh.type : 'foot';
    const needOk = s.need === 'any' || (s.need === 'veh' ? ride !== 'foot' : ride === s.need);

    // Special escape win: losing cops after at least 10 seconds
    const heat = c.G ? (c.G.heat || 0) : 0;
    const escaped = s.winOnClearHeat && activeSide.stepT > 10 && heat <= 0.1;

    const reached = dist < s.r && needOk && (s.limit && s.wait <= 0.5 ? true : spd < 5.5);
    if (escaped) {
      activeSide.wait = s.wait;
    } else if (reached) {
      activeSide.wait += dt;
    } else {
      activeSide.wait = Math.max(0, activeSide.wait - dt * 2);
    }

    if (activeSide.wait >= s.wait) {
      if (s.say && c.toast) c.toast(s.say, 3600);
      if (s.fact && c.toast) c.toast('📖 Biliyor muydun? ' + s.fact, 5500);
      activeSide.si++;
      activeSide.wait = 0;
      activeSide.stepT = 0;
      if (activeSide.si >= m.steps.length) {
        const completed = m;
        activeSide = null;
        if (c.G) c.G.money = (c.G.money || 0) + completed.reward;
        SaveManager.markSideComplete(completed.id);
        if (c.sfx) c.sfx('win');
        if (window.AnkaraModules && window.AnkaraModules.UI && window.AnkaraModules.UI.showBanner) {
          window.AnkaraModules.UI.showBanner({ kind: 'passed', title: 'YAN GÖREV TAMAMLANDI', subtitle: completed.title, reward: completed.reward });
        }
        if (c.toast) c.toast('✅ Ek Görev Tamamlandı: ' + completed.title + ' +' + completed.reward + ' ₺', 5000);
        if (c.beacon) c.beacon.visible = false;
        if (typeof c.onComplete === 'function') {
          try { c.onComplete(completed); } catch (e) {}
        }
      } else {
        applySideBeacon(c);
      }
    }
    return true;
  }

  function getSideMissionHUD(ctx) {
    if (!activeSide) return null;
    const c = ctx || sideCtx || {};
    const m = activeSide.mission;
    const s = m.steps[activeSide.si];
    if (!s) return null;
    const px = c.player ? (c.player.veh ? c.player.veh.x : c.player.x) : 0;
    const pz = c.player ? (c.player.veh ? c.player.veh.z : c.player.z) : 0;
    const d = Math.round(Math.hypot(px - s.x, pz - s.z));
    const needVeh = s.need === 'veh' && !(c.player && c.player.veh);
    return {
      title: m.icon + ' ' + m.title + '  (' + (activeSide.si + 1) + '/' + m.steps.length + ')',
      stepText: (needVeh ? '➡ Bir araca bin (E) — ' : '') + s.text,
      distText: s.name + ' • ' + d + ' m' + (s.limit ? '  ⏱ ' + Math.max(0, Math.ceil(s.limit - activeSide.stepT)) + ' sn' : ''),
      progress: s.wait ? clamp((activeSide.wait / s.wait) * 100, 0, 100) : 0,
      reward: m.reward,
      type: m.type,
      timeLeft: s.limit ? Math.max(0, Math.ceil(s.limit - activeSide.stepT)) : null,
    };
  }

  /* ================= 4. PERSISTENCE (SaveManager) ================= */
  const SAVE_KEY = 'ankara_save_v1';
  const SETTINGS_KEY = 'ankara_settings_v1';

  const DEFAULT_KEYBINDS = {
    interact: 'KeyE',
    radio: 'KeyR',
    horn: 'KeyF',
    jump: 'Space',
    punch: 'KeyJ',
    kick: 'KeyK',
    map: 'KeyM',
    time: 'KeyT',
    weather: 'KeyY',
    graphics: 'KeyG',
    camera: 'KeyV',
    help: 'KeyH',
  };

  const DEFAULT_SETTINGS = {
    graphicsQuality: 2, // 0: Düşük, 1: Orta, 2: Yüksek, 3: Ultra
    volumes: { master: 0.78, radio: 0.45, sfx: 0.75 },
    trafficDensity: 1.0,
    pedDensity: 1.0,
    weather: 'clear',
    tod: 10.2,
    keybinds: Object.assign({}, DEFAULT_KEYBINDS),
  };

  function safeStorageGet(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, val);
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeStorageRemove(key) {
    try {
      if (window.localStorage) window.localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  function sanitizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const v = s.volumes && typeof s.volumes === 'object' ? s.volumes : {};
    const kb = s.keybinds && typeof s.keybinds === 'object' ? s.keybinds : {};
    const cleanKb = Object.assign({}, DEFAULT_KEYBINDS);
    for (const k of Object.keys(DEFAULT_KEYBINDS)) {
      if (typeof kb[k] === 'string' && kb[k].length >= 1 && kb[k].length <= 24) {
        cleanKb[k] = kb[k];
      }
    }
    const w = typeof s.weather === 'string' && WEATHER_STATES.includes(s.weather) ? s.weather : DEFAULT_SETTINGS.weather;
    return {
      graphicsQuality: clamp(Number.isFinite(+s.graphicsQuality) ? Math.round(+s.graphicsQuality) : DEFAULT_SETTINGS.graphicsQuality, 0, 3),
      volumes: {
        master: clamp(Number.isFinite(+v.master) ? +v.master : DEFAULT_SETTINGS.volumes.master, 0, 1),
        radio: clamp(Number.isFinite(+v.radio) ? +v.radio : DEFAULT_SETTINGS.volumes.radio, 0, 1),
        sfx: clamp(Number.isFinite(+v.sfx) ? +v.sfx : DEFAULT_SETTINGS.volumes.sfx, 0, 1),
      },
      trafficDensity: clamp(Number.isFinite(+s.trafficDensity) ? +s.trafficDensity : 1.0, 0.25, 1.5),
      pedDensity: clamp(Number.isFinite(+s.pedDensity) ? +s.pedDensity : 1.0, 0.25, 1.5),
      weather: w,
      tod: Number.isFinite(+s.tod) ? (((+s.tod) % 24) + 24) % 24 : DEFAULT_SETTINGS.tod,
      keybinds: cleanKb,
    };
  }

  function sanitizeSave(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const pos = raw.pos && typeof raw.pos === 'object' ? raw.pos : {};
    const px = Number.isFinite(+pos.x) ? +pos.x : 0;
    const pz = Number.isFinite(+pos.z) ? +pos.z : 0;
    const ph = Number.isFinite(+pos.h) ? +pos.h : 0;
    const uniqueArr = (arr) => (Array.isArray(arr) ? Array.from(new Set(arr.filter((x) => typeof x === 'string' && x.length < 120))) : []);

    return {
      v: 1,
      updatedAt: Number.isFinite(+raw.updatedAt) ? +raw.updatedAt : Date.now(),
      charIndex: clamp(Number.isFinite(+raw.charIndex) ? Math.round(+raw.charIndex) : 0, 0, 20),
      charId: typeof raw.charId === 'string' ? raw.charId : '',
      pos: { x: px, z: pz, h: ph },
      money: Math.max(0, Number.isFinite(+raw.money) ? Math.round(+raw.money) : 0),
      completedStory: uniqueArr(raw.completedStory),
      completedSide: uniqueArr(raw.completedSide),
      discoveredDistricts: uniqueArr(raw.discoveredDistricts),
      vehicleType: typeof raw.vehicleType === 'string' && raw.vehicleType ? raw.vehicleType : null,
      time: Number.isFinite(+raw.time) ? (((+raw.time) % 24) + 24) % 24 : 10.2,
      weather: typeof raw.weather === 'string' && WEATHER_STATES.includes(raw.weather) ? raw.weather : 'clear',
      settings: sanitizeSettings(raw.settings),
    };
  }

  const SaveManager = {
    KEY: SAVE_KEY,
    DEFAULT_KEYBINDS,
    getSettings() {
      try {
        const sRaw = safeStorageGet(SETTINGS_KEY);
        if (sRaw) return sanitizeSettings(JSON.parse(sRaw));
        const save = this.load();
        if (save && save.settings) return sanitizeSettings(save.settings);
      } catch (e) {}
      return sanitizeSettings(DEFAULT_SETTINGS);
    },
    saveSettings(partial) {
      const cur = this.getSettings();
      const next = sanitizeSettings({
        graphicsQuality: partial && partial.graphicsQuality !== undefined ? partial.graphicsQuality : cur.graphicsQuality,
        volumes: Object.assign({}, cur.volumes, (partial && partial.volumes) || {}),
        trafficDensity: partial && partial.trafficDensity !== undefined ? partial.trafficDensity : cur.trafficDensity,
        pedDensity: partial && partial.pedDensity !== undefined ? partial.pedDensity : cur.pedDensity,
        weather: partial && partial.weather !== undefined ? partial.weather : cur.weather,
        tod: partial && partial.tod !== undefined ? partial.tod : cur.tod,
        keybinds: Object.assign({}, cur.keybinds, (partial && partial.keybinds) || {}),
      });
      safeStorageSet(SETTINGS_KEY, JSON.stringify(next));
      // Mirror settings inside main save if one exists
      const existing = this.load();
      if (existing) {
        existing.settings = next;
        safeStorageSet(SAVE_KEY, JSON.stringify(existing));
      }
      return next;
    },
    load() {
      try {
        const raw = safeStorageGet(SAVE_KEY);
        if (!raw) return null;
        return sanitizeSave(JSON.parse(raw));
      } catch (e) {
        return null;
      }
    },
    hasSave() {
      return this.load() !== null;
    },
    save(ctx) {
      try {
        const c = ctx || {};
        const prev = this.load() || {
          completedStory: [],
          completedSide: [],
          discoveredDistricts: [],
        };
        const p = c.player || {};
        const v = p.veh || null;
        const g = c.G || {};
        const atm = c.ATM || {};
        const settings = c.settings ? sanitizeSettings(c.settings) : this.getSettings();
        const mergeUniq = (a, b) => Array.from(new Set([].concat(a || [], b || []).filter((x) => typeof x === 'string')));

        let charIndex = 0;
        if (typeof c.charIndex === 'number') charIndex = c.charIndex;
        else if (c.CHARS && p.ch) {
          const fi = c.CHARS.indexOf(p.ch);
          if (fi >= 0) charIndex = fi;
        }

        const payload = {
          v: 1,
          updatedAt: Date.now(),
          charIndex,
          charId: (p.ch && p.ch.id) || c.charId || '',
          pos: {
            x: Math.round(((v ? v.x : p.x) || 0) * 10) / 10,
            z: Math.round(((v ? v.z : p.z) || 0) * 10) / 10,
            h: Math.round((((v ? v.h : p.h) || 0) * 1000)) / 1000,
          },
          money: Math.max(0, Math.round(g.money !== undefined ? g.money : (c.money || 0))),
          completedStory: mergeUniq(prev.completedStory, c.completedStory),
          completedSide: mergeUniq(prev.completedSide, c.completedSide),
          discoveredDistricts: mergeUniq(prev.discoveredDistricts, c.discoveredDistricts),
          vehicleType: c.vehicleType !== undefined ? c.vehicleType : (v ? v.type : null),
          time: Number.isFinite(+atm.tod) ? (((+atm.tod) % 24) + 24) % 24 : settings.tod,
          weather: typeof atm.weather === 'string' && WEATHER_STATES.includes(atm.weather) ? atm.weather : settings.weather,
          settings,
        };
        const ok = safeStorageSet(SAVE_KEY, JSON.stringify(payload));
        return ok ? payload : null;
      } catch (e) {
        return null;
      }
    },
    markStoryComplete(id) {
      if (!id) return;
      const s = this.load();
      if (!s) return;
      if (!s.completedStory.includes(id)) {
        s.completedStory.push(id);
        s.updatedAt = Date.now();
        safeStorageSet(SAVE_KEY, JSON.stringify(s));
      }
    },
    markSideComplete(id) {
      if (!id) return;
      const s = this.load();
      if (!s) return;
      if (!s.completedSide.includes(id)) {
        s.completedSide.push(id);
        s.updatedAt = Date.now();
        safeStorageSet(SAVE_KEY, JSON.stringify(s));
      }
    },
    markDistrictDiscovered(name) {
      if (!name) return false;
      const s = this.load();
      if (!s) return false;
      if (!s.discoveredDistricts.includes(name)) {
        s.discoveredDistricts.push(name);
        s.updatedAt = Date.now();
        safeStorageSet(SAVE_KEY, JSON.stringify(s));
        return true;
      }
      return false;
    },
    clear(includeSettings) {
      safeStorageRemove(SAVE_KEY);
      if (includeSettings) safeStorageRemove(SETTINGS_KEY);
    },
  };

  /* ================= 5. SPEED CAMERA RADAR CHECKER ================= */
  const SPEED_CAM_THRESHOLD_MS = 28; // 28 m/s ≈ 100.8 km/h (> 100 km/h)
  const SPEED_CAM_HEAT_KMH = 135;
  const SPEED_CAM_BONUS = 120;
  const SPEED_CAM_COOLDOWN = 12.0;
  const SPEED_CAM_RADIUS = 26.0;

  function triggerRadarFlashFallback() {
    try {
      if (root.UI && typeof root.UI.triggerFlash === 'function') {
        root.UI.triggerFlash('radar');
        return;
      }
      if (typeof document === 'undefined') return;
      const el = document.getElementById('fxflash');
      if (!el) return;
      el.classList.remove('fx-radar', 'fx-spray', 'fx-hit', 'fx-passed');
      void el.offsetWidth;
      el.classList.add('fx-radar');
      if (el._fxTimer) clearTimeout(el._fxTimer);
      el._fxTimer = setTimeout(() => {
        el.classList.remove('fx-radar');
        el._fxTimer = null;
      }, 460);
    } catch (e) {}
  }

  function createSpeedCameraSystem(defaultCtx) {
    const cooldowns = new Map();
    let bestSpeedKmh = 0;
    let triggerCount = 0;

    function checkSpeedCameras(v, dt, cameras, ctx) {
      const d = Math.min(0.25, Math.max(0, Number.isFinite(+dt) ? +dt : 0.016));

      // Decrement active per-camera cooldowns (zero GC on empty map)
      if (cooldowns.size > 0) {
        for (const [k, rem] of cooldowns.entries()) {
          const next = rem - d;
          if (next <= 0) cooldowns.delete(k);
          else cooldowns.set(k, next);
        }
      }

      if (!v || !cameras || !cameras.length) return null;
      if (v.fly && (v.alt || 0) > 15) return null;

      const speedMs = Math.abs(v.speed || 0);
      if (speedMs <= SPEED_CAM_THRESHOLD_MS) return null;

      const vx = v.x || 0;
      const vz = v.z || 0;
      const c = ctx || defaultCtx || {};

      for (let i = 0; i < cameras.length; i++) {
        const cam = cameras[i];
        if (!cam) continue;
        const cx = cam.x !== undefined ? cam.x : (cam.position ? cam.position.x : NaN);
        const cz = cam.z !== undefined ? cam.z : (cam.position ? cam.position.z : NaN);
        if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;

        const rad = cam.radius || cam.r || SPEED_CAM_RADIUS;
        const dx = vx - cx;
        const dz = vz - cz;
        if (dx * dx + dz * dz > rad * rad) continue;

        const key = cam.id !== undefined ? cam.id : (cx + '|' + cz);
        if (cooldowns.has(key)) continue;

        cooldowns.set(key, SPEED_CAM_COOLDOWN);
        const kmh = Math.round(speedMs * 3.6);
        const isRecord = kmh > bestSpeedKmh;
        if (isRecord) bestSpeedKmh = kmh;
        triggerCount++;

        const bonus = SPEED_CAM_BONUS;
        const heatAdded = kmh > SPEED_CAM_HEAT_KMH ? 12 : 0;

        // 1. White strobe radar flash pulse
        if (typeof c.flash === 'function') {
          try { c.flash('radar'); } catch (e) {}
        } else {
          triggerRadarFlashFallback();
        }

        // 2. Shutter + alert beep audio
        try {
          if (c.audio && typeof c.audio.playRadar === 'function') c.audio.playRadar();
          else if (typeof c.playRadar === 'function') c.playRadar();
          else if (typeof c.sfx === 'function') c.sfx('radar');
        } catch (e) {}

        // 3. Award speed bonus money
        if (c.G) {
          c.G.money = (c.G.money || 0) + bonus;
        }

        // 4. Add +12 wanted heat if exceeding 135 km/h
        if (heatAdded > 0) {
          try {
            if (typeof c.addHeat === 'function') c.addHeat(heatAdded);
            else if (c.G) c.G.heat = Math.min(100, (c.G.heat || 0) + heatAdded);
          } catch (e) {}
        }

        // 5. Speed record toast
        const msg =
          '📸 HIZ RADARI! ' +
          kmh +
          ' km/h — +' +
          bonus +
          ' ₺ Hız Bonusu!' +
          (heatAdded ? ' 🚨 +' + heatAdded + ' Aranma' : '');
        if (typeof c.toast === 'function') {
          try { c.toast(msg, 3600); } catch (e) {}
        }

        return {
          triggered: true,
          camera: cam,
          kmh,
          bonus,
          heatAdded,
          isRecord,
          bestSpeedKmh,
          triggerCount,
        };
      }
      return null;
    }

    function reset() {
      cooldowns.clear();
      bestSpeedKmh = 0;
      triggerCount = 0;
    }

    function getCooldown(camOrKey) {
      if (camOrKey === undefined || camOrKey === null) return 0;
      if (typeof camOrKey === 'object') {
        const cx = camOrKey.x !== undefined ? camOrKey.x : (camOrKey.position ? camOrKey.position.x : 0);
        const cz = camOrKey.z !== undefined ? camOrKey.z : (camOrKey.position ? camOrKey.position.z : 0);
        const key = camOrKey.id !== undefined ? camOrKey.id : (cx + '|' + cz);
        return cooldowns.get(key) || 0;
      }
      return cooldowns.get(camOrKey) || 0;
    }

    return {
      checkSpeedCameras,
      reset,
      getCooldown,
      getBestSpeed: () => bestSpeedKmh,
      getTriggerCount: () => triggerCount,
      THRESHOLD_MS: SPEED_CAM_THRESHOLD_MS,
      HEAT_KMH: SPEED_CAM_HEAT_KMH,
      COOLDOWN_SEC: SPEED_CAM_COOLDOWN,
      BONUS_TL: SPEED_CAM_BONUS,
    };
  }

  const defaultSpeedCameraSystem = createSpeedCameraSystem();

  /* ================= EXPORTS ================= */
  root.Gameplay = {
    // Audio
    createAudioEngine,
    RADIO_NAMES,
    // Weather
    createWeatherSystem,
    WEATHER_STATES,
    WEATHER_LABELS,
    WEATHER_ICONS,
    // Side Missions
    SIDE_MISSIONS,
    getSideMissions: buildSideMissions,
    setSideMissionContext,
    startSideMission,
    cancelSideMission,
    updateSideMission,
    getSideMissionHUD,
    isSideMissionActive: () => activeSide !== null,
    getActiveSideMission: () => (activeSide ? activeSide.mission : null),
    // Speed Cameras
    createSpeedCameraSystem,
    checkSpeedCameras: (v, dt, cameras, ctx) => defaultSpeedCameraSystem.checkSpeedCameras(v, dt, cameras, ctx),
    // Persistence
    SaveManager,
    DEFAULT_KEYBINDS,
  };
})();
