/* Резонанс 2.0 — генератор шумов (AudioWorklet + тот же код для запасных буферов на главном потоке).
 *
 * One processor 'rz-noise' = one voice of the `noise` family. It makes, per channel, from ONE white stream:
 *   white  — xorshift128, uniform, flat;
 *   pink   — Paul Kellet "refined" filter (−3 dB/oct, ±0.05 dB above ~9 Hz);
 *   brown  — leaky integrator (corner ~9 Hz) + 1-pole DC blocker (~14 Hz): −6 dB/oct, no drift, no speaker pumping;
 *   blue   — first difference of pink (+3 dB/oct).
 * Stereo: L = √(1−s)·uL + √s·uC (uC common) → L/R correlation = s (slight shared centre, no "hole in the middle").
 * Optional event generator (mono, own PRNG): 'train' (rail-joint clack pairs), 'heart' (lub-dub + womb swell),
 * 'shush' (rhythmic "shhh").
 * "Living" drift (param live, k-rate): random walk, new target every 20–60 s, raised-cosine glide:
 * gain ±1 dB and a gentle high tilt (1-pole LP crossfade, ≤ tiltMax). Never faster than 0.2 dB/s → no pumping.
 * Param on: automate to 0 at the voice's end time → processor returns false (frees itself).
 *
 * The same Gen class is imported by ../noise.js to pre-render long (≥ 60 s) buffers when AudioWorklet is missing.
 * Cost: ~10–25 float ops / sample / channel; no allocation in process().
 */

// internal level of each colour ≈ RMS 0.25 (−12 dBFS) with uniform white in (measured in Node, 48 kHz & 44.1 kHz)
const NORM = {white: .433, pink: 1.2875, brown: 1.605, blue: 1.684};
const TAU = 6.283185307179586;

export class Gen {
  /** o: {colors:['white'|'pink'|'brown'|'blue'], ch:1|2, share:0–1, seed, ev:null|'train'|'heart'|'shush',
   *      tiltMax:0–.4, sr, fixed:bool (events without drift/jitter in period — for whole-beat fallback loops), bpm} */
  constructor(o) {
    const sr = this.sr = o.sr || 48000;
    this.cols = (o.colors || ['white']).map(c => ['white', 'pink', 'brown', 'blue'].indexOf(c));
    this.ch = o.ch === 1 ? 1 : 2; this.ev = o.ev || null; this.fixed = !!o.fixed;
    const share = this.ch === 1 ? 0 : (o.share ?? .2);
    this.a = Math.sqrt(1 - share); this.b = Math.sqrt(share);
    // independent streams L, R, C, events, drift: xorshift128 (period 2^128 − 1), each state hashed from the seed.
    // Not xorshift32: all its seeds lie on ONE cycle of 2^32, two streams can land seconds apart → a faint echo
    // (seen once: corr 0.4 at 7.8 s). Not consecutive states either (= the same noise shifted by a sample).
    const mix = k => { let z = ((o.seed >>> 0) + Math.imul(k + 1, 0x9E3779B9)) | 0;
      z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B); z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35); z ^= z >>> 16; return z || 1; };
    this.r = new Int32Array(20); for (let k = 0; k < 20; k++) this.r[k] = mix(k);
    this.st = [];                                               // per channel × output: 8 floats of filter state
    for (let c = 0; c < this.ch; c++) this.st.push(this.cols.map(() => new Float64Array(10)));
    // brown: leaky integrator pole and DC blocker pole from the sample rate
    this.bR = 1 - TAU * 9 / sr; this.bK = Math.sqrt(1 - this.bR * this.bR) * .25 / .577 * 1.0; this.dR = 1 - TAU * 14 / sr;
    this.tA = Math.exp(-TAU * 1500 / sr);                       // tilt low-pass 1.5 kHz
    this.tiltMax = o.tiltMax ?? .2;
    // drift walk
    this.m = o.live === false ? 0 : 1; this.mK = 1 - Math.exp(-128 / (sr * 3));
    this.w0 = 0; this.w1 = 0; this.t0 = 0; this.t1 = 0; this.wt = 0; this.wT = 1; this.gPrev = 1; this.tiltPrev = 0;
    this.one = new Float32Array(1); this.U = new Float32Array(128);
    this.W = new Float32Array(128); this.C = new Float32Array(128); this.E = new Float32Array(128); this.S = new Float32Array(128);
    this.n = 0;   // absolute sample counter
    // events
    this.bpm = o.bpm || 64; this.q = []; this.v = []; this.lpE = 0; this.next = Math.round(sr * (.6 + this.rnd01() * .8));
    this.sw = 0; this.swT = 0;                                   // heart: womb swell
    this.sh = {ph: 3, t: 0, len: 1, A: 0, k: .3, cnt: 0};      // shush state machine (ph 3 = gap)
    this.rf = () => this.rnd01(); this.dg = 0; this.dt = 0;
    this.walk();
  }
  /** drop finished event voices in place (no new array per block) */
  prune(keep) { const v = this.v; let k = 0; for (let j = 0; j < v.length; j++) if (keep(v[j])) v[k++] = v[j]; v.length = k; }
  rnd01() { this.rand(4, this.one, 1); return this.one[0] * .5 + .5; }
  /** fill A[0..n) with uniform [-1, 1) from stream k (xorshift128, Marsaglia 2003) */
  rand(k, A, n) {
    const r = this.r, j = k * 4; let x = r[j], y = r[j + 1], z = r[j + 2], w = r[j + 3];
    for (let i = 0; i < n; i++) { const t = x ^ (x << 11); x = y; y = z; z = w; w = w ^ (w >>> 19) ^ t ^ (t >>> 8); A[i] = w * 4.656612873077393e-10; }
    r[j] = x; r[j + 1] = y; r[j + 2] = z; r[j + 3] = w;
  }
  walk() { this.w0 = this.w1; this.t0 = this.t1; this.w1 = this.rnd01() * 2 - 1; this.t1 = this.rnd01(); this.wt = 0; this.wT = 20 + 40 * this.rnd01(); }
  /** drift value now: [-1, 1] (gain) and [0, 1] (tilt), already scaled by the live amount */
  driftNow() { const k = .5 - .5 * Math.cos(Math.PI * Math.min(1, this.wt / this.wT));
    this.dg = (this.w0 + (this.w1 - this.w0) * k) * this.m; this.dt = (this.t0 + (this.t1 - this.t0) * k) * this.m; }

  /** outs[k][c]: Float32Array(n), k = colour outputs then (if ev) the event output; n ≤ 128 */
  fill(outs, n, live = 1) {
    const sr = this.sr;
    this.m += ((live > .5 ? 1 : 0) - this.m) * this.mK;
    this.wt += n / sr; if (this.wt >= this.wT) this.walk();
    this.driftNow(); const dg = this.dg, dt = this.dt;
    const g1 = Math.pow(10, dg / 20), tl1 = dt * this.tiltMax, g0 = this.gPrev, tl0 = this.tiltPrev;
    this.gPrev = g1; this.tiltPrev = tl1;
    const E = this.E;                                             // per-sample multiplier for colours (heart swell)
    if (this.ev) this.events(outs[this.cols.length], n, dg); else E.fill(1, 0, n);
    const C = this.C, W = this.W, a = this.a, b = this.b;
    if (this.ch === 2) this.rand(2, C, n);
    const inv = 1 / n, tA = this.tA;
    for (let c = 0; c < this.ch; c++) {
      this.rand(c, W, n);
      if (this.ch === 2) for (let i = 0; i < n; i++) W[i] = a * W[i] + b * C[i];
      for (let k = 0; k < this.cols.length; k++) {
        const o = outs[k][c], s = this.st[c][k], col = this.cols[k];
        if (col === 0) { const g = NORM.white; for (let i = 0; i < n; i++) o[i] = W[i] * g; }
        else if (col === 1 || col === 3) {
          let b0 = s[0], b1 = s[1], b2 = s[2], b3 = s[3], b4 = s[4], b5 = s[5], b6 = s[6], pv = s[7];
          const g = NORM.pink, NBL = NORM.blue;
          for (let i = 0; i < n; i++) {
            const w = W[i];
            b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852;
            b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898;
            const p = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11 * g; b6 = w * .115926;
            if (col === 1) o[i] = p; else { o[i] = (p - pv) * NBL; pv = p; }
          }
          s[0] = b0; s[1] = b1; s[2] = b2; s[3] = b3; s[4] = b4; s[5] = b5; s[6] = b6; s[7] = pv;
        } else {   // brown
          let y = s[0], yp = s[1], z = s[2]; const R = this.bR, K = this.bK, D = this.dR, NB = NORM.brown;
          for (let i = 0; i < n; i++) { y = R * y + K * W[i]; z = y - yp + D * z; yp = y; o[i] = z * NB; }
          s[0] = y; s[1] = yp; s[2] = z;
        }
        // drift gain + tilt (+ heart swell), ramped across the block
        let lp = s[9];
        for (let i = 0; i < n; i++) {
          const f = i * inv, g = (g0 + (g1 - g0) * f) * E[i], tl = tl0 + (tl1 - tl0) * f, v = o[i];
          lp = v + tA * (lp - v); o[i] = (v + tl * (lp - v)) * g;
        }
        s[9] = lp;
      }
    }
    this.n += n;
  }

  /** mono event signal into eo[0] (copied to eo[1]); fills this.E (colour multiplier) */
  events(eo, n, dg) {
    const sr = this.sr, o = eo[0], E = this.E, ev = this.ev, rf = this.rf;
    const U = this.U; this.rand(3, U, n);   // this block's noise for the events
    const drift = this.fixed ? 0 : dg;
    if (ev === 'train') {
      // timetable: rail joints every 25 m; per joint the front bogie (2 axles, 2.6 m) then the rear one (17.8 m later)
      while (this.next < this.n + n + sr) {
        const J = this.next, v = 21 * (1 + .05 * drift) * (1 + (rf() - .5) * .03), ax = 2.6 / v * sr, rear = 17.8 / v * sr * (1 + (rf() - .5) * .02);
        const A = .8 + rf() * .35, B = .55 + rf() * .3;
        this.q.push([J, A], [J + ax, A * (.75 + rf() * .2)], [J + rear, A * B], [J + rear + ax, A * B * (.7 + rf() * .25)]);
        this.next = J + 25 / v * sr;
        if (rf() < 1 / 45) this.next += sr * (6 + rf() * 10);   // a stretch of welded rail: only rumble
      }
      const dT = Math.exp(-1 / (.04 * sr)), lpK = Math.exp(-TAU * 900 / sr);
      let lpE = this.lpE, nq = this.q.length ? this.q[0][0] - this.n : 1e9;   // next clack, in samples from block start
      const v = this.v;
      for (let i = 0; i < n; i++) {
        while (i >= nq) { const [, amp] = this.q.shift(); nq = this.q.length ? this.q[0][0] - this.n : 1e9;
          if (v.length < 6) { const w = TAU * (80 + rf() * 25) / sr; v.push({e: amp, et: amp * .9, s: 0, c: 1, cr: Math.cos(w), sr: Math.sin(w), d: Math.exp(-1 / ((.009 + rf() * .012) * sr))}); } }
        const w = U[i]; lpE = w + lpK * (lpE - w);
        if (!v.length) { o[i] = 0; continue; }   // between clacks: nothing to compute
        const hp = w - lpE; let y = 0;
        for (let j = 0; j < v.length; j++) { const c = v[j], s1 = c.s * c.cr + c.c * c.sr; c.c = c.c * c.cr - c.s * c.sr; c.s = s1;   // rotation: no sin() per sample
          y += c.e * hp + c.et * s1; c.e *= c.d; c.et *= dT; }
        o[i] = y;
      }
      E.fill(1, 0, n);
      for (let j = 0; j < this.v.length; j++) { const c = this.v[j], m = 1 / Math.hypot(c.s, c.c); c.s *= m; c.c *= m; }
      this.lpE = lpE; this.prune(c => c.et > 1e-4);
    } else if (ev === 'heart') {
      const per = 60 / (this.bpm * (1 + .05 * drift)) * sr;
      while (this.next < this.n + n + sr) {
        const B = this.next, j = this.fixed ? 1 : 1 + (rf() - .5) * .03;
        this.q.push([B, 0], [B + .3 * Math.sqrt(per / sr / .94) * sr, 1]);
        this.next = B + per * j;
      }
      const sA = Math.exp(-1 / (.07 * sr)), sD = Math.exp(-1 / (.42 * sr)), dA = Math.exp(-1 / (.006 * sr));
      let sw = this.sw, swT = this.swT, nq = this.q.length ? this.q[0][0] - this.n : 1e9;
      for (let i = 0; i < n; i++) {
        while (i >= nq) {
          const [, k] = this.q.shift(); nq = this.q.length ? this.q[0][0] - this.n : 1e9; const lub = k === 0, amp = (lub ? 1 : .62) * (this.fixed ? 1 : .9 + rf() * .15);
          this.v.push({A: amp, ea: 1, eb: 1, da: Math.exp(-1 / ((lub ? .075 : .05) * sr)), s: 0, c: 1, f: lub ? 82 : 98, f1: lub ? 44 : 56, dfb: Math.exp(-n / (.045 * sr))});
          if (lub) swT = 1;
        }
        let y = 0;
        for (let j = 0; j < this.v.length; j++) {
          const c = this.v[j];
          if (c.cr === undefined || i === 0) { const w = TAU * c.f / sr; c.cr = Math.cos(w); c.sr = Math.sin(w); }   // pitch glide at block rate
          const s1 = c.s * c.cr + c.c * c.sr, c1 = c.c * c.cr - c.s * c.sr; c.s = s1; c.c = c1;
          y += c.A * (c.ea - c.eb) * (s1 + .7 * s1 * c1 + .12 * s1 * (3 - 4 * s1 * s1));
          c.ea *= c.da; c.eb *= dA;
        }
        swT *= sD; sw += (swT - sw) * (1 - sA);
        o[i] = y * .9; E[i] = .55 + .75 * sw;
      }
      for (let j = 0; j < this.v.length; j++) { const c = this.v[j], m = 1 / Math.hypot(c.s, c.c); c.s *= m; c.c *= m; c.f = c.f1 + (c.f - c.f1) * c.dfb; }
      this.sw = sw; this.swT = swT; this.prune(c => c.ea > 1e-4);
    } else {   // shush: attack 90 ms → hold → release 140 ms → gap; every 6–11 "shhh" a breath
      const S = this.sh, lpK = Math.exp(-TAU * 1200 / sr);
      let lpE = this.lpE;
      for (let i = 0; i < n; i++) {
        if (S.t >= S.len) {
          S.ph = (S.ph + 1) % 4; S.t = 0;
          if (S.ph === 0) { S.len = .09 * sr; S.A = .75 + rf() * .25; S.k = .15 + rf() * .35; }
          else if (S.ph === 1) S.len = (.4 + rf() * .45) * sr;
          else if (S.ph === 2) S.len = .14 * sr;
          else { S.cnt++; const breath = S.cnt % (6 + Math.floor(rf() * 6)) === 0; S.len = (breath ? .6 + rf() * .6 : .12 + rf() * .14) * sr; }
        }
        const f = S.t / S.len, env = S.ph === 0 ? .5 - .5 * Math.cos(Math.PI * f) : S.ph === 1 ? 1 - .12 * f : S.ph === 2 ? (1 - f) * (1 - f) * .88 : 0;
        S.t++;
        const w = U[i]; lpE = w + lpK * (lpE - w);
        o[i] = (w - S.k * lpE) * env * S.A;
      }
      E.fill(1, 0, n);
      this.lpE = lpE;
    }
    if (eo[1]) eo[1].set(o.subarray(0, n));
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('rz-noise', class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [{name: 'live', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate'},
              {name: 'on', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate'}];
    }
    constructor(op) { super(); this.g = new Gen({...op.processorOptions, sr: sampleRate}); this.done = false; }
    process(_, outs, p) {
      if (p.on[0] < .5) { if (!this.done) { this.done = true; this.port.postMessage('done'); } return false; }
      this.g.fill(outs, outs[0][0].length, p.live[0]);
      return true;
    }
  });
}
