/* Резонанс 2.0 — семья звуков `noise`: цвета шума и «машины» (вентилятор, кондиционер, самолёт, поезд,
 * «ш-ш-ш», сердцебиение). Всё синтезируется на лету.
 *
 * Signal path of every voice:
 *   rz-noise AudioWorklet (worklets/noise.js: white / Kellet pink / brown / blue per channel + events)
 *     → a few BiquadFilters / slow LFOs (recipe below) → vg (level × fade) → out (slot gain owned by core)
 * Without AudioWorklet (o.worklet false): the same generator code pre-renders mono buffers of 61–67 s
 * (cached per context; loop seam crossfaded), played as two sources half a buffer apart for L/R.
 * Energy: no JS timers at all; events (clacks, heartbeats, shush) are generated inside the worklet.
 * Levels: every recipe is calibrated to RMS −20 dBFS (stereo, 30 s) at slot gain 1 — see tests/amb-noise.mjs.
 */
import { Gen } from './worklets/noise.js';

export const FAMILY = 'noise';
export const WORKLET = './worklets/noise.js';

const rand = (a, b) => a + Math.random() * (b - a);
const db = x => Math.pow(10, x / 20);
const FADE_IN = 2.2, FADE_OUT = 1.6;

// ------------------------------------------------------------------ fallback buffers (no AudioWorklet)
const CACHE = new WeakMap();
/** mono buffers, one per generator output, ≥ 61 s; loop seam crossfaded over 0.5 s.
 *  Events with a beat (heart) — a whole number of beats so the rhythm continues across the seam. */
function fallbackBufs(ctx, spec) {
  let c = CACHE.get(ctx); if (!c) CACHE.set(ctx, c = new Map());
  const key = JSON.stringify([spec.colors, spec.ev || '']);
  if (c.has(key)) return c.get(key);
  const sr = ctx.sampleRate, bpm = 64;
  let secs = spec.ev ? 67.13 : 61.37;
  if (spec.ev === 'heart') { const p = 60 / bpm; secs = Math.round(64 / p) * p; }
  const N = Math.round(secs * sr), X = Math.round(.5 * sr), nOut = spec.colors.length + (spec.ev ? 1 : 0);
  const g = new Gen({colors: spec.colors, ev: spec.ev, ch: 1, sr, seed: 0x5EED + key.length, live: false, fixed: true, bpm});
  const data = Array.from({length: nOut}, () => new Float32Array(N + X)), blk = Array.from({length: nOut}, () => [new Float32Array(128)]);
  for (let i = 0; i < N + X; i += 128) {
    const n = Math.min(128, N + X - i);
    g.fill(blk, 128, 0);
    for (let k = 0; k < nOut; k++) data[k].set(blk[k][0].subarray(0, n), i);
  }
  const bufs = data.map((d, k) => {
    const ev = spec.ev && k === nOut - 1;   // deterministic beats: linear crossfade; noise: equal power
    for (let i = 0; i < X; i++) { const f = i / X; const a = ev ? f : Math.sin(f * Math.PI / 2), b = ev ? 1 - f : Math.cos(f * Math.PI / 2); d[i] = d[i] * a + d[N + i] * b; }
    const b = ctx.createBuffer(1, N, sr); b.copyToChannel(d.subarray(0, N), 0); return b;
  });
  c.set(key, bufs); return bufs;
}

// ------------------------------------------------------------------ voice skeleton
/** Builds the generator (worklet or fallback), runs recipe(ctx, taps, vg, o, R), returns the Voice.
 *  taps[k] = {n: node, i: outputIndex}; R collects nodes / LFO sources / live hooks. */
function voice(ctx, out, o, spec, recipe) {
  const t0 = ctx.currentTime + .02, nodes = [], srcs = [], liveHooks = [];
  const R = {nodes, srcs, live: liveHooks, t0,
    add(...ns) { nodes.push(...ns); return ns[0]; },
    /** slow LFO (sine) → gain(depth) → param; depth follows "living" on/off when liveOnly */
    lfo(freq, depth, param, liveOnly = true) {
      const os = ctx.createOscillator(), g = ctx.createGain(); os.frequency.value = freq;
      g.gain.value = liveOnly && !o.live ? 0 : depth; os.connect(g); g.connect(param); os.start(t0);
      nodes.push(os, g); srcs.push(os); if (liveOnly) liveHooks.push((on, t) => g.gain.setTargetAtTime(on ? depth : 0, t, 1.5));
      return os;
    },
    biq(type, f, q = .707, gain = 0) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; nodes.push(b); return b; },
    gain(v) { const g = ctx.createGain(); g.gain.value = v; nodes.push(g); return g; },
    /** steady hum: ONE oscillator, harmonics in a PeriodicWave (amps[k] = harmonic k+1), level g → dest */
    hum(f, amps, g, dest) {
      const os = ctx.createOscillator(), re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1);
      amps.forEach((a, k) => { im[k + 1] = a; }); os.setPeriodicWave(ctx.createPeriodicWave(re, im, {disableNormalization: true}));
      os.frequency.value = f; const gg = ctx.createGain(); gg.gain.value = g; os.connect(gg); gg.connect(dest); os.start(t0);
      nodes.push(os, gg); srcs.push(os); return os;
    },
    chain(from, ...ns) { let p = from; for (const n of ns) { link(p, n); p = n; } return p; },
  };
  const vg = ctx.createGain(); nodes.push(vg);
  vg.gain.value = 0;   // default gain is 1: silent until the fade starts
  vg.gain.setValueAtTime(0, t0); vg.gain.linearRampToValueAtTime(spec.lvl, t0 + FADE_IN);
  vg.connect(out);
  const ch = o.lite ? 1 : 2, nCol = spec.colors.length, nOut = nCol + (spec.ev ? 1 : 0);
  let wk = null, taps, driftG = null;
  if (o.worklet !== false) {
    wk = new AudioWorkletNode(ctx, 'rz-noise', {numberOfInputs: 0, numberOfOutputs: nOut,
      outputChannelCount: Array.from({length: nOut}, (_, k) => k < nCol ? ch : 1),
      processorOptions: {colors: spec.colors, ch, ev: spec.ev || null, share: spec.share ?? .2, tiltMax: spec.tiltMax ?? .2,
        seed: (Math.random() * 4294967296) >>> 0, live: !!o.live}});
    wk.parameters.get('live').setValueAtTime(o.live ? 1 : 0, 0);
    nodes.push(wk);
    taps = Array.from({length: nOut}, (_, i) => ({n: wk, i}));
  } else {
    const bufs = fallbackBufs(ctx, spec);
    // living drift without the worklet: two slow incommensurate sines on a gain (≈ ±1 dB), no tilt
    driftG = ctx.createGain(); nodes.push(driftG);
    driftG.connect(vg); R.lfo(.0211, .06, driftG.gain); R.lfo(.0337, .05, driftG.gain);
    const off = rand(0, 1);
    taps = bufs.map((b, k) => {
      const mk = at => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(t0, (at * b.duration) % b.duration); nodes.push(s); srcs.push(s); return s; };
      const isEv = spec.ev && k === nOut - 1;
      if (ch === 1 || spec.ev || isEv) return {n: mk(off), i: 0};      // event voices: all layers in sync, mono
      const L = mk(off), Rr = mk(off + .5), m = ctx.createChannelMerger(2); nodes.push(m);
      L.connect(m, 0, 0); Rr.connect(m, 0, 1);
      const x = .1, xl = ctx.createGain(), xr = ctx.createGain(); xl.gain.value = xr.gain.value = x; nodes.push(xl, xr);
      L.connect(xl); xl.connect(m, 0, 1); Rr.connect(xr); xr.connect(m, 0, 0);   // shared centre, corr ≈ 0.2 after the merge
      return {n: m, i: 0};
    });
  }
  const sink = driftG || vg;
  recipe(ctx, taps, sink, o, R);
  // sentinel: its 'ended' event (also in OfflineAudioContext) is the moment everything is released
  const sent = ctx.createConstantSource(); sent.offset.value = 0; sent.start(t0); sent.connect(vg); nodes.push(sent);
  let ended = false;
  const V = {
    nodes, freed: false, workletDone: false, end: Infinity,
    setLive(on, t = ctx.currentTime) { if (wk) wk.parameters.get('live').setValueAtTime(on ? 1 : 0, t); liveHooks.forEach(h => h(on, t)); },
    stop(t = ctx.currentTime) {
      if (ended) return V.end; ended = true;
      t = Math.max(t, ctx.currentTime);
      const p = vg.gain; if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); }
      p.setTargetAtTime(0, t, FADE_OUT / 5); p.setValueAtTime(0, t + FADE_OUT);
      const end = V.end = t + FADE_OUT + .05;
      srcs.forEach(s => { try { s.stop(end); } catch (e) {} });
      if (wk) wk.parameters.get('on').setValueAtTime(0, end);
      sent.stop(end);
      sent.onended = () => { nodes.forEach(n => { try { n.disconnect(); } catch (e) {} }); V.freed = true; };
      return end;
    },
  };
  if (wk) wk.port.onmessage = e => { if (e.data === 'done') V.workletDone = true; };
  return V;
}
const link = (a, b) => { if (a && a.n) a.n.connect(b, a.i); else a.connect(b); };

// ------------------------------------------------------------------ recipes
const direct = (ctx, T, vg) => link(T[0], vg);

/** icons: 24×24, stroke = currentColor, no fill (like the app's own icons) */
const IC = {
  white: '<path d="M2 12h2l1-4 1.5 8 1.5-10 1.5 12 1.5-9 1.5 7 1.5-10 1.5 11 1.5-8 1.5 6 1-3h2"/>',
  soft: '<path d="M2 12h2l1.5-3 2 6 2-7 2 8 2-6 2 5 2-6 1.5 3h3"/><path d="M4 19h16" opacity=".5"/>',
  pink: '<path d="M2 12c1-3 2-3 3 0s2 4 3 0 2-5 3 0 2 4 3 0 2-3 3 0 2 3 3 0h2"/>',
  brown: '<path d="M2 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0h2"/>',
  deep: '<path d="M2 11c2.5-4 5-4 7 0s5 4 7 0 4-4 6-1"/><path d="M4 17c3-1.5 5-1.5 8 0s5 1.5 8 0"/>',
  grey: '<path d="M3 6v12M21 6v12"/><path d="M6 12l1.5-4 1.5 8 1.5-6 1.5 4 1.5-5 1.5 7 1.5-4 1 0"/>',
  green: '<path d="M2 18c3 0 5-1 6-4s2-8 4-8 3 5 4 8 3 4 6 4"/>',
  blue: '<path d="M2 12h3l.7-3 .7 6 .7-7 .7 8 .7-6 .7 5 .7-7 .7 8 .7-6 .7 5 .7-6 .7 7 .7-5 .7 4h3"/>',
  fan: '<circle cx="12" cy="12" r="1.5"/><path d="M12 10.5C10 6 11 3 14 3.5s2 4-2 7M13.3 12.8c4.5 1.5 6.5 4 4.5 6s-4.5-.5-5.8-4.7M10.7 12.7c-3.3 3.5-6.4 4-7.2 1.3s2.4-4 7.2-2.8"/>',
  ac: '<rect x="2.5" y="5" width="19" height="9" rx="2"/><path d="M6 11h12M7 17.5c0 1.5-1 2-1 2M12 17.5v2.5M17 17.5c0 1.5 1 2 1 2"/>',
  plane: '<path d="M21 12c0-1-1-1.6-2-1.6h-4.5L10 3H8l2.5 7.4H6L4 8H2.5l1.2 4-1.2 4H4l2-2.4h4.5L8 21h2l4.5-7.6H19c1 0 2-.6 2-1.4z"/>',
  train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M9 13.5h.01M15 13.5h.01M8 17l-2.5 4M16 17l2.5 4"/>',
  shush: '<path d="M4 12c0-4 2-5 4-5M4 12c0 4 2 5 4 5"/><path d="M11 9c1.5 0 2.5 1.3 2.5 3s-1 3-2.5 3M15.5 7c2.5 1 4 3 4 5s-1.5 4-4 5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M5 12.5h3.5l1.5-2.5 2 5 1.5-2.5H19"/>',
};

/* lvl values: measured with tests/amb-noise.mjs (RMS −20 dBFS over 30 s at slot gain 1, live on) */
const DEFS = [
  // ---- colours -------------------------------------------------------------------------------------------------
  {name: 'white', icon: IC.white, cpu: 1, vol: 50, spec: {colors: ['white'], tiltMax: .1, lvl: .387},
    recipe: direct},   // true white: no filter at all
  {name: 'white-soft', icon: IC.soft, cpu: 1, vol: 50, spec: {colors: ['white'], tiltMax: .25, lvl: .99},
    recipe(ctx, T, vg, o, R) {
      // white with the hiss taken off: flat up to ~1 kHz, then a gentle ≈ −3 dB/oct slope (two stacked shelves),
      // a small dip where the ear is most sensitive (3–5 kHz) and a soft top above ~12 kHz
      const a = R.biq('highshelf', 1600, .707, -4.5), b = R.biq('highshelf', 6000, .707, -6), lp = R.biq('lowpass', 13000, .5);
      if (o.lite) R.chain(T[0], a, b, lp, vg);
      else R.chain(T[0], a, R.biq('peaking', 4000, .9, -2), b, lp, vg);
    }},
  {name: 'pink', icon: IC.pink, cpu: 1, vol: 50, spec: {colors: ['pink'], tiltMax: .2, lvl: .41}, recipe: direct},
  {name: 'brown', icon: IC.brown, cpu: 1, vol: 50, spec: {colors: ['brown'], tiltMax: .2, lvl: .39}, recipe: direct},
  {name: 'brown-deep', icon: IC.deep, cpu: 1, vol: 51, spec: {colors: ['brown'], tiltMax: .3, lvl: .38},
    recipe(ctx, T, vg, o, R) {   // "smoothed brown": brown → 2nd-order low-pass 420 Hz (−18 dB/oct above)
      R.chain(T[0], R.biq('lowpass', 420, .6), vg);   // (no LFO on the cutoff: a modulated biquad costs ×3 CPU)
    }},
  {name: 'grey', icon: IC.grey, cpu: 1, vol: 50, spec: {colors: ['white'], tiltMax: .15, lvl: .475},
    recipe(ctx, T, vg, o, R) {   // ≈ inverse equal-loudness: lows up, dip where the ear is most sensitive, highs level
      R.chain(T[0], R.biq('lowshelf', 260, .707, 13), R.biq('peaking', 3500, .7, -8), R.biq('lowpass', 15000, .5), vg);
    }},
  {name: 'green', icon: IC.green, cpu: 1, vol: 50, spec: {colors: ['pink'], tiltMax: .1, lvl: .357},
    recipe(ctx, T, vg, o, R) {   // pink centred on ~500 Hz (there is no standard "green"; this is the common app sound)
      R.chain(T[0], R.biq('highpass', 70, .6), R.biq('peaking', 500, .7, 8), R.biq('lowpass', 3200, .5), vg);
    }},
  {name: 'blue', icon: IC.blue, cpu: 1, vol: 47, spec: {colors: ['blue'], tiltMax: .1, lvl: .454},
    recipe(ctx, T, vg, o, R) { R.chain(T[0], R.biq('lowpass', 17000, .5), vg); }},
  // ---- machines ------------------------------------------------------------------------------------------------
  {name: 'fan', icon: IC.fan, cpu: 2, vol: 48, spec: {colors: ['pink', 'brown'], tiltMax: .15, lvl: .306},
    recipe(ctx, T, vg, o, R) {
      // airflow (pink LP 1.5 kHz) + low body (brown LP 160 Hz); blades: ~11 Hz pulse (sharp-ish wave) on the air
      // and on an "edge" band 750 Hz; blade rate drifts slowly ±3 %; faint motor hum 100/200 Hz
      const air = R.gain(.85), am = R.gain(.07);
      R.chain(T[0], R.biq('lowpass', 1500, .6), air, vg);
      R.chain(T[1], R.biq('lowpass', 160, .7), R.gain(.8), vg);
      const blade = ctx.createOscillator(); R.add(blade); R.srcs.push(blade);
      blade.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, .35, .12])));
      blade.frequency.value = rand(10.5, 11.5); blade.connect(am); am.connect(air.gain); blade.start(R.t0);
      R.lfo(.023, .25, blade.frequency); R.lfo(.0137, .18, blade.frequency);
      if (!o.lite) {
        const edge = R.gain(.3), eam = R.gain(.22); R.chain(T[0], R.biq('bandpass', 750, 1.1), edge, vg);
        blade.connect(eam); eam.connect(edge.gain);
        R.hum(100 * rand(.997, 1.003), [1, .5], .006, vg);
      }
    }},
  {name: 'ac', icon: IC.ac, cpu: 2, vol: 55, spec: {colors: ['pink', 'brown'], tiltMax: .3, lvl: .293},
    recipe(ctx, T, vg, o, R) {
      // steady airflow (pink LP 2.8 kHz with a 250 Hz body), low duct rumble, compressor hum 50/100/150 Hz (one
      // oscillator with a 3-harmonic wave); slow change of the airflow = the worklet's living tilt
      R.chain(T[0], R.biq('lowpass', 2800, .5), R.biq('peaking', 250, .8, 4), vg);
      R.chain(T[1], R.biq('lowpass', 200, .7), R.gain(.55), vg);
      R.hum(50, o.lite ? [0, 1] : [1, 1, .4], .012, vg);
    }},
  {name: 'airplane', icon: IC.plane, cpu: 2, vol: 49, spec: {colors: ['brown', 'pink'], tiltMax: .3, lvl: .362},
    recipe(ctx, T, vg, o, R) {
      // cabin rumble: brown LP 650 Hz with a hump at 170 Hz; air hiss: pink 400–2600 Hz; engines: two detuned
      // tones ~112 Hz beating at ~0.45 Hz (+ 1.5× partial); the brightness wanders with the worklet's living tilt
      R.chain(T[0], R.biq('lowpass', 650, .5), R.biq('peaking', 170, .8, 5), vg);
      R.chain(T[1], R.biq('lowpass', 2600, .6), ...(o.lite ? [] : [R.biq('highpass', 400, .6)]), R.gain(.2), vg);
      R.hum(56, [0, 1, .5], .01, vg); if (!o.lite) R.hum(112.45, [1], .01, vg);
    }},
  {name: 'train', icon: IC.train, cpu: 2, vol: 49, beta: true, spec: {colors: ['brown', 'pink'], ev: 'train', tiltMax: .1, lvl: .339},
    recipe(ctx, T, vg, o, R) {
      // rumble (brown LP 260) + rolling noise (pink LP 1.8 k) with a slow sway; rail-joint clack pairs from the worklet
      const sway = R.gain(1); sway.connect(vg);
      R.chain(T[0], R.biq('lowpass', 260, .7), sway);
      R.chain(T[1], R.biq('lowpass', 1800, .6), R.gain(.3), sway);
      R.lfo(.19, .05, sway.gain); R.lfo(.083, .04, sway.gain);
      R.chain(T[2], R.biq('peaking', 2200, 1, 5), R.biq('lowpass', 6000, .6), R.gain(.38), vg);
    }},
  {name: 'shush', icon: IC.shush, cpu: 1, vol: 45, spec: {colors: ['pink'], ev: 'shush', tiltMax: .1, lvl: .655},
    recipe(ctx, T, vg, o, R) {
      // rhythmic "shhh" (band 1.5–6 kHz) over a quiet soft bed so the gaps are not dead silent
      R.chain(T[0], R.biq('lowpass', 3000, .6), R.gain(.12), vg);
      R.chain(T[1], R.biq('bandpass', 3000, .55), ...(o.lite ? [] : [R.biq('highshelf', 6500, .707, -5)]), R.gain(o.lite ? .82 : 1), vg);   // lite: no shelf → −1.7 dB to match
    }},
  {name: 'heartbeat', icon: IC.heart, cpu: 1, vol: 46, spec: {colors: ['brown'], ev: 'heart', tiltMax: 0, lvl: .54},
    recipe(ctx, T, vg, o, R) {
      // womb "whoosh": brown, muffled (LP 380 Hz ×2), swelling with each beat (done in the worklet);
      // lub-dub ~64 bpm (60–68 with living drift), harmonics so a phone speaker still carries it
      R.chain(T[0], R.biq('lowpass', 380, .6), ...(o.lite ? [] : [R.biq('lowpass', 520, .6)]), R.gain(.7), vg);
      R.chain(T[1], R.biq('lowpass', 420, .7), R.gain(.78), vg);
    }},
];

export const SOUNDS = DEFS.map(d => ({
  id: 'noise.' + d.name, icon: d.icon, cpu: d.cpu, vol: d.vol, live: true, ...(d.beta ? {beta: true} : {}),
  make(ctx, out, o = {}) { return voice(ctx, out, {live: o.live !== false, lite: !!o.lite, worklet: o.worklet !== false}, d.spec, d.recipe); },
}));
/** internal: recipe table for tests (levels) */
export const _DEFS = DEFS;
