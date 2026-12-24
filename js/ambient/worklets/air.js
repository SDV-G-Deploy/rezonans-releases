/* Резонанс 2.0 — семейство «air»: ветер, листва, огонь, сверчки, ночь. Всё синтезируется здесь, в AudioWorklet.
 * Один процессор 'amb-air', вид звука — processorOptions.kind. Случайность — xorshift32 с зерном (не Math.random).
 * Энергия: без выделений памяти в process(), пулы событий — типизированные массивы, коэффициенты фильтров — раз в блок.
 * Тот же файл импортируется на главном потоке как запасной путь (нет AudioWorklet → заранее считанный длинный буфер),
 * поэтому глобальные sampleRate/currentTime используются только внутри класса процессора.
 * Ideas after A. Farnell, "Designing Sound" (wind, fire, insects) — re-implemented, no code copied. */

const TAU = Math.PI * 2;

export class Rng {
  constructor(seed) { this.s = (seed >>> 0) || 0x9e3779b9; }
  u() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; }
  n() { return this.u() * 2 - 1; }
  g() { return (this.u() + this.u() + this.u() - 1.5) * 2; }   // ≈ N(0,1)
  r(a, b) { return a + (b - a) * this.u(); }
}
/** Ornstein–Uhlenbeck: плавная случайность без периода (вместо синусных LFO, которые слышны как «машина»). */
class OU {
  constructor(rng, tau, sd) { this.r = rng; this.tau = tau; this.sd = sd; this.x = rng.g() * sd * .5; }
  step(dt) { const a = dt / this.tau; this.x += -this.x * a + this.sd * Math.sqrt(2 * a) * this.r.g(); return this.x; }
}
/** TPT state-variable filter (Zavalishin). set() раз в блок. */
class SVF {
  constructor() { this.a1 = 1; this.a2 = 0; this.a3 = 0; this.k = 1; this.i1 = 0; this.i2 = 0; }
  set(fc, q, sr) { const g = Math.tan(Math.PI * Math.min(fc, sr * .45) / sr); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  bp(x) { const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3; this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; return v1 * this.k; }
  lp(x) { const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3; this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; return v2; }
}
const onePole = (fc, sr) => 1 - Math.exp(-TAU * fc / sr);

/** Маленькая FDN-реверберация (4 линии, затухание в петле): «расстояние» для сверчков и лягушек. */
class Verb {
  constructor(sr, rt, damp) {
    const ms = [29.7, 37.1, 41.1, 43.7];
    this.len = ms.map(m => Math.round(m * sr / 1000));
    this.buf = this.len.map(l => new Float32Array(l)); this.p = [0, 0, 0, 0];
    this.g = this.len.map(l => Math.pow(10, -3 * l / (rt * sr)));
    this.lp = [0, 0, 0, 0]; this.c = onePole(damp, sr);
    this.ap = [Math.round(.0051 * sr), Math.round(.0017 * sr)].map(l => ({b:new Float32Array(l), p:0}));
  }
  /** in: mono send; returns via this.oL/oR */
  tick(x) {
    for (const a of this.ap) { const d = a.b[a.p], v = x + .6 * d; a.b[a.p] = v; x = d - .6 * v; if (++a.p >= a.b.length) a.p = 0; }
    const b = this.buf, p = this.p, l = this.lp, c = this.c;
    const y0 = b[0][p[0]], y1 = b[1][p[1]], y2 = b[2][p[2]], y3 = b[3][p[3]];
    l[0] += c * (y0 - l[0]); l[1] += c * (y1 - l[1]); l[2] += c * (y2 - l[2]); l[3] += c * (y3 - l[3]);
    const s = .5, h0 = (l[0] + l[1] + l[2] + l[3]) * s, h1 = (l[0] - l[1] + l[2] - l[3]) * s, h2 = (l[0] + l[1] - l[2] - l[3]) * s, h3 = (l[0] - l[1] - l[2] + l[3]) * s;
    b[0][p[0]] = x + h0 * this.g[0]; b[1][p[1]] = x + h1 * this.g[1]; b[2][p[2]] = h2 * this.g[2]; b[3][p[3]] = h3 * this.g[3];
    for (let i = 0; i < 4; i++) if (++p[i] >= this.len[i]) p[i] = 0;
    this.oL = y0 - y2; this.oR = y1 - y3;
  }
}

// ---------------------------------------------------------------- wind (Farnell-style gusts + whistles)
class Wind {
  constructor(sr, rng, P, lite) {
    this.P = P; this.sr = sr; this.r = rng; this.lite = lite;
    this.macro = new OU(rng, 50, P.macroSd); this.G = new OU(rng, P.gTau, 1); this.F = new OU(rng, .6, 1);
    this.side = [new OU(rng, 2.5, 1), new OU(rng, 2.5, 1)];
    this.ch = [0, 1].map(() => ({bed:new SVF(), w1:new SVF(), w2:new SVF(), r1:0, r2:0, x1:0, x2:0, a:0, aw1:0, aw2:0}));
    this.wf = P.wh ? [P.wh[0] * rng.r(.92, 1.08), P.wh[1] * rng.r(.92, 1.08)] : null;
    this.cr = onePole(P.rumbleFc, sr); this.cw = P.win ? onePole(P.win, sr) : 0;
    this.ref = Math.pow(P.mean, 1.5); this.slow = [this.ref, this.ref]; this.speed = P.mean;
  }
  render(L, R, n, live) {
    const P = this.P, sr = this.sr, dt = n / sr, r = this.r;
    const m = this.macro.step(dt) * live, G = this.G.step(dt), F = this.F.step(dt);
    const gust = Math.exp(.6 * G) - 1.2;
    let avg = 0;
    for (let c = 0; c < 2; c++) {
      const C = this.ch[c], s = this.side[c].step(dt);
      let w = P.mean * (1 + m) + P.gust * (gust + .4 * s) + P.flut * F;
      w = w < .06 ? .06 : w > 1 ? 1 + (w - 1) * .3 : w; avg += w * .5;
      C.bed.set(P.lo + (P.hi - P.lo) * w, P.q, sr);
      // slow level keeper (τ 12 s): gusts stay audible within seconds, but 30-s loudness stays even
      const pw = Math.pow(w, 1.5); this.slow[c] += (pw - this.slow[c]) * dt / 12;
      const nk = Math.pow(this.ref / Math.max(.02, this.slow[c]), .8);
      const a = P.bed * pw * nk, ar = P.rumble * w * nk, da = (a - C.a) / n;
      let aw1 = 0, aw2 = 0;
      if (this.wf) {
        const e = w - P.whTh, ew = e > 0 ? e * e * P.whA * 4 * nk : 0;
        aw1 = ew; aw2 = ew * .6;
        C.w1.set(this.wf[0] * (.75 + .5 * w), P.wq, sr); C.w2.set(this.wf[1] * (.75 + .5 * w), P.wq * .8, sr);
      }
      const d1 = (aw1 - C.aw1) / n, d2 = (aw2 - C.aw2) / n, out = c ? R : L, cr = this.cr, cw = this.cw;
      let A = C.a, W1 = C.aw1, W2 = C.aw2, r1 = C.r1, r2 = C.r2, x1 = C.x1, x2 = C.x2;
      const whist = this.wf && (W1 > 1e-5 || aw1 > 1e-5);
      for (let i = 0; i < n; i++) {
        const x = r.n();
        r1 += cr * (x - r1); r2 += cr * (r1 - r2);
        let v = C.bed.bp(x) * A + r2 * ar * 3;
        if (whist) v += C.w1.bp(x) * W1 + C.w2.bp(r.n()) * W2;
        if (cw) { x1 += cw * (v - x1); x2 += cw * (x1 - x2); v = x2; }
        out[i] += v; A += da; W1 += d1; W2 += d2;
      }
      C.a = a; C.aw1 = aw1; C.aw2 = aw2; C.r1 = r1; C.r2 = r2; C.x1 = x1; C.x2 = x2;
    }
    this.speed = avg;
  }
}

// ---------------------------------------------------------------- leaves: rustle grains driven by the breeze
class Rustle {
  constructor(sr, rng, P, lite) {
    this.P = P; this.sr = sr; this.r = rng; const N = this.N = lite ? 14 : 24;
    this.e = new Float32Array(N); this.amp = new Float32Array(N); this.att = new Float32Array(N); this.dec = new Float32Array(N);
    this.up = new Uint8Array(N); this.on = new Uint8Array(N); this.del = new Int32Array(N); this.gl = new Float32Array(N); this.gr = new Float32Array(N); this.band = new Uint8Array(N);
    this.f = [new SVF(), new SVF(), new SVF(), new SVF()];   // bright L/R, mid L/R
    this.lc = onePole(6000, sr); this.oL = 0; this.oR = 0;
    this.cb = new OU(rng, 6, .12); this.cm = new OU(rng, 6, .12);
    this.next = 0; this.count = 0;
  }
  spawn(off) {
    const N = this.N, r = this.r; let k = -1;
    for (let i = 0; i < N; i++) if (!this.on[i]) { k = i; break; }
    if (k < 0) return;
    let a = Math.exp(.5 * r.g()); if (a > 1.6) a = 1.6;
    const atk = r.r(.001, .006) * this.sr, tau = r.r(.006, .035) * (.7 + .3 * a);
    this.amp[k] = a; this.e[k] = 0; this.att[k] = a / atk; this.dec[k] = Math.exp(-1 / (tau * this.sr));
    this.up[k] = 1; this.on[k] = 1; this.del[k] = off;
    const p = r.r(-.9, .9); this.gl[k] = Math.sqrt(.5 * (1 - p)); this.gr[k] = Math.sqrt(.5 * (1 + p)); this.band[k] = r.u() < .55 ? 0 : 1;
    this.count++;
  }
  render(L, R, n, w) {
    const P = this.P, sr = this.sr, r = this.r, dt = n / sr;
    const fb = P.fb * Math.exp(this.cb.step(dt)), fm = P.fm * Math.exp(this.cm.step(dt));
    this.f[0].set(fb, .9, sr); this.f[1].set(fb, .9, sr); this.f[2].set(fm, 1.1, sr); this.f[3].set(fm, 1.1, sr);
    const rate = P.rate * w * w * (1 + w);
    if (rate > .5) {
      this.next -= n;
      while (this.next <= 0) { this.spawn(Math.max(0, n + this.next)); this.next += -Math.log(1 - r.u()) * sr / rate; }
    }
    const N = this.N, e = this.e, on = this.on, up = this.up, del = this.del, amp = this.amp, att = this.att, dec = this.dec, gl = this.gl, gr = this.gr, band = this.band;
    const f0 = this.f[0], f1 = this.f[1], f2 = this.f[2], f3 = this.f[3], A = P.amp, lc = this.lc; let oL = this.oL, oR = this.oR;
    for (let i = 0; i < n; i++) {
      let lb = 0, rb = 0, lm = 0, rm = 0;
      for (let k = 0; k < N; k++) {
        if (!on[k]) continue;
        if (del[k] > 0) { del[k]--; continue; }
        let v = e[k];
        if (up[k]) { v += att[k]; if (v >= amp[k]) { v = amp[k]; up[k] = 0; } } else { v *= dec[k]; if (v < 1e-4) { on[k] = 0; v = 0; } }
        e[k] = v;
        if (band[k]) { lm += v * gl[k]; rm += v * gr[k]; } else { lb += v * gl[k]; rb += v * gr[k]; }
      }
      oL += lc * ((f0.bp(r.n()) * lb + f2.bp(r.n()) * lm) - oL); oR += lc * ((f1.bp(r.n()) * rb + f3.bp(r.n()) * rm) - oR);
      L[i] += oL * A; R[i] += oR * A;
    }
    this.oL = oL; this.oR = oR;
  }
}

// ---------------------------------------------------------------- fire: lapping roar + crackles/pops + hiss
class Fire {
  constructor(sr, rng, P, lite) {
    this.P = P; this.sr = sr; this.r = rng; this.lite = lite; const N = this.N = lite ? 6 : 14;
    this.e = new Float32Array(N); this.dec = new Float32Array(N); this.att = new Float32Array(N); this.pk = new Float32Array(N); this.up = new Uint8Array(N);
    this.on = new Uint8Array(N); this.del = new Int32Array(N); this.hpa = new Float32Array(N); this.hx = new Float32Array(N); this.hy = new Float32Array(N);
    this.pop = new Uint8Array(N); this.b1 = new Float32Array(N); this.b2 = new Float32Array(N); this.y1 = new Float32Array(N); this.y2 = new Float32Array(N); this.bn = new Float32Array(N);
    this.gl = new Float32Array(N); this.gr = new Float32Array(N);
    this.act = new OU(rng, 9, .35); this.lap = [new OU(rng, P.lapTau, 1), new OU(rng, P.lapTau, 1)]; this.lapC = new OU(rng, P.lapTau * 3, 1);
    this.ch = [0, 1].map(() => ({mid:new SVF(), l1:0, l2:0, h1:0, hx:0, a:0}));
    this.cr = onePole(P.roarFc, sr); this.ch3 = Math.exp(-TAU * 2500 / sr);
    this.nextC = sr * .3; this.nextP = sr * 2; this.burst = 0; this.burstGap = 0;
    this.hiss = 0; this.hissLen = 0; this.hissPos = 0; this.nextH = sr * rng.r(3, 10); this.hf = new OU(rng, .05, 1);
    this.cnt = {crackle:0, pop:0, hiss:0};
    if (P.room && !lite) { this.dl = new Float32Array(2048); this.dr = new Float32Array(2048); this.dp = 0; this.tl = Math.round(.011 * sr); this.tr = Math.round(.017 * sr); this.rl = 0; this.rr = 0; this.rc = onePole(2500, sr); }
    this.lo = P.lpOut ? onePole(P.lpOut, sr) : 0; this.oL = 0; this.oR = 0;
  }
  voice(off, big) {
    const N = this.N, r = this.r, sr = this.sr; let k = -1;
    for (let i = 0; i < N; i++) if (!this.on[i]) { k = i; break; }
    if (k < 0) return;
    let a = Math.exp(.8 * r.g()); if (a > 2.5) a = 2.5;
    const tau = big ? r.r(.006, .02) : .0005 * (.6 + .5 * a) * r.r(.7, 1.6);
    this.pk[k] = (big ? .9 : .55) * a * this.P.crackAmp; this.e[k] = 0; this.up[k] = 1;
    this.att[k] = this.pk[k] / ((big ? .0012 : .00025) * sr); this.dec[k] = Math.exp(-1 / (tau * sr));
    this.hpa[k] = Math.exp(-TAU * r.r(700, 4500) / sr); this.hx[k] = 0; this.hy[k] = 0;
    this.pop[k] = big ? 1 : 0;
    if (big) { const f = r.r(350, 1300), rad = Math.exp(-f / (sr * r.r(.9, 2.2))); this.b1[k] = 2 * rad * Math.cos(TAU * f / sr); this.b2[k] = -rad * rad; this.bn[k] = (1 - rad) * 2 * Math.sin(TAU * f / sr) * .9; this.y1[k] = 0; this.y2[k] = 0; }
    const p = r.r(-1, 1) * this.P.width; this.gl[k] = Math.sqrt(.5 * (1 - p)); this.gr[k] = Math.sqrt(.5 * (1 + p));
    this.on[k] = 1; this.del[k] = off;
    if (big) this.cnt.pop++; else this.cnt.crackle++;
  }
  render(L, R, n, live) {
    const P = this.P, sr = this.sr, r = this.r, dt = n / sr;
    const act = Math.exp(this.act.step(dt) * live);
    // events (sample-accurate inside the block)
    const rate = P.crack * act;
    this.nextC -= n;
    while (this.nextC <= 0) {
      const off = Math.max(0, n + this.nextC);
      this.voice(off, false);
      if (this.burst > 0) { this.burst--; this.nextC += sr * r.r(.004, .06); }
      else { if (r.u() < .35) this.burst = 1 + (r.u() * 5 | 0); this.nextC += -Math.log(1 - r.u()) * sr / rate; }
    }
    this.nextP -= n;
    while (this.nextP <= 0) { this.voice(Math.max(0, n + this.nextP), true); this.nextP += -Math.log(1 - r.u()) * sr / (P.pop * act); }
    // hiss envelope
    this.nextH -= n;
    if (this.hissLen === 0 && this.nextH <= 0 && P.hiss > 0) { this.hissLen = r.r(1.5, 5) * sr; this.hissPos = 0; this.hissA = P.hiss * r.r(.4, 1); this.cnt.hiss++; }
    let hA = 0;
    if (this.hissLen) {
      const x = this.hissPos / this.hissLen, s = Math.sin(Math.PI * x);
      hA = this.hissA * s * s * Math.max(0, 1 + .6 * this.hf.step(dt));
      this.hissPos += n; if (this.hissPos >= this.hissLen) { this.hissLen = 0; this.nextH = r.r(8, 25) * sr; }
    }
    const lc = this.lapC.step(dt);
    for (let c = 0; c < 2; c++) {
      const C = this.ch[c], out = c ? R : L, lp = .6 * this.lap[c].step(dt) + .8 * lc;   // log-normal lapping, ≈ ±3 dB
      const a = P.roar * Math.exp(.33 * lp) * (.7 + .3 * act), da = (a - C.a) / n;
      C.mid.set(P.midFc * (1 + .15 * lc), .7, sr);
      let A = C.a, l1 = C.l1, l2 = C.l2, h1 = C.h1, hx = C.hx; const cr = this.cr, h3 = this.ch3, mid = P.mid;
      for (let i = 0; i < n; i++) {
        const x = r.n();
        l1 += cr * (x - l1); l2 += cr * (l1 - l2);
        let v = (l2 * 4 + C.mid.bp(x) * mid) * A;
        if (hA) { const y = r.n(); h1 = h3 * (h1 + y - hx); hx = y; v += h1 * hA; }
        out[i] += v; A += da;
      }
      C.a = a; C.l1 = l1; C.l2 = l2; C.h1 = h1; C.hx = hx;
    }
    // crackle voices
    const N = this.N, on = this.on;
    for (let k = 0; k < N; k++) {
      if (!on[k]) continue;
      let e = this.e[k], d = this.del[k], up = this.up[k], hx = this.hx[k], hy = this.hy[k], y1 = this.y1[k], y2 = this.y2[k];
      const pk = this.pk[k], at = this.att[k], dc = this.dec[k], ha = this.hpa[k], gl = this.gl[k], gr = this.gr[k], big = this.pop[k], b1 = this.b1[k], b2 = this.b2[k];
      for (let i = 0; i < n; i++) {
        if (d > 0) { d--; continue; }
        if (up) { e += at; if (e >= pk) { e = pk; up = 0; } } else e *= dc;
        const x = r.n() * e;
        hy = ha * (hy + x - hx); hx = x;
        let v = hy;
        if (big) { const y = b1 * y1 + b2 * y2 + x * this.bn[k]; y2 = y1; y1 = y; v = v * .4 + y * .35; }
        L[i] += v * gl; R[i] += v * gr;
        if (!up && e < 1e-4) { on[k] = 0; break; }
      }
      this.e[k] = e; this.del[k] = d; this.up[k] = up; this.hx[k] = hx; this.hy[k] = hy; this.y1[k] = y1; this.y2[k] = y2;
    }
    // room (fireplace): two early reflections, cross-fed and darker; then a gentle overall low-pass
    if (this.dl) {
      const dl = this.dl, dr = this.dr, M = 2047, tl = this.tl, tr = this.tr, rc = this.rc; let p = this.dp, rl = this.rl, rr = this.rr;
      for (let i = 0; i < n; i++) {
        dl[p] = L[i]; dr[p] = R[i];
        rl += rc * (dr[(p - tr) & M] - rl); rr += rc * (dl[(p - tl) & M] - rr);
        L[i] += rl * .3; R[i] += rr * .3; p = (p + 1) & M;
      }
      this.dp = p; this.rl = rl; this.rr = rr;
    }
    if (this.lo) { const c = this.lo; let a = this.oL, b = this.oR; for (let i = 0; i < n; i++) { a += c * (L[i] - a); b += c * (R[i] - b); L[i] = a; R[i] = b; } this.oL = a; this.oR = b; }
  }
}

// ---------------------------------------------------------------- crickets: AM pulse trains on a ~3–5 kHz carrier
class Crickets {
  constructor(sr, rng, P, lite) {
    this.P = P; this.sr = sr; this.r = rng;
    const n = lite ? Math.max(1, Math.ceil(P.n / 2)) : P.n;
    this.temp = new OU(rng, 70, .05);
    this.I = [];
    for (let i = 0; i < n; i++) {
      const tree = i < P.tree;
      const d = rng.r(P.dist[0], P.dist[1]), p = rng.r(-.85, .85);
      const g = P.amp / (1 + 3 * d) * (tree ? .45 : 1);   // tree-cricket trills are steady: keep them under the chirpers
      this.I.push({
        tree, f: tree ? rng.r(2600, 3300) : rng.r(4200, 5100), gl: g * Math.sqrt(.5 * (1 - p)), gr: g * Math.sqrt(.5 * (1 + p)), send: .2 + .6 * d,
        pd: (tree ? rng.r(.009, .013) : rng.r(.014, .02)) * sr, pp: (tree ? rng.r(.019, .026) : rng.r(.034, .044)) * sr,
        np: tree ? 0 : 3 + (rng.u() * 3 | 0), cp: rng.r(.38, .7) * sr, rate: rng.r(.95, 1.05),
        // state
        st: 0, cnt: rng.r(0, 3) * sr | 0, pos: 0, k: 0, bout: rng.r(8, 40) * sr, y1: 0, y2: 0, c: 0,
      });
    }
    this.chirps = 0; this.fac = 1;
  }
  startPulse(I) {
    const w = TAU * I.f * this.fac * (I.tree ? 1 : 1 - .006 * I.k) * (1 + .004 * this.r.g()) / this.sr;   // field-cricket pulses sag a little within a chirp
    I.c = 2 * Math.cos(w); I.y1 = 0; I.y2 = -Math.sin(w); I.pos = 0;
  }
  /** adds into L/R and into send S (mono) */
  render(L, R, S, n, live) {
    const sr = this.sr, r = this.r;
    this.fac = 1 + this.temp.step(n / sr) * live;   // «температура»: темп и чуть высота
    const tf = this.fac * this.fac;
    for (const I of this.I) {
      let i = 0;
      while (i < n) {
        if (I.st === 0) {   // silent: waiting for next chirp / bout
          const span = Math.min(n - i, I.cnt); I.cnt -= span; i += span; I.bout -= span;
          if (I.cnt > 0) break;
          if (I.bout <= 0) { I.st = 0; I.cnt = r.r(2, 14) * sr | 0; I.bout = r.r(10, 50) * sr; continue; }
          I.st = 1; I.k = 0; this.startPulse(I); if (!I.tree) this.chirps++;
          if (I.tree) { I.trill = r.r(2, 8) * sr / tf | 0; this.chirps++; }
        } else if (I.st === 1) {   // in a pulse
          const len = I.pd, end = Math.min(n, i + Math.ceil(len - I.pos));
          let y1 = I.y1, y2 = I.y2, pos = I.pos; const c = I.c, gl = I.gl, gr = I.gr, s = I.send, inv = 1 / len;
          for (; i < end; i++) {
            const y = c * y1 - y2; y2 = y1; y1 = y;
            const x = pos * inv, w = 4 * x * (1 - x), v = (y - .12 * y * y * y) * w * w;
            L[i] += v * gl; R[i] += v * gr; S[i] += v * s * (gl + gr); pos++;
          }
          I.y1 = y1; I.y2 = y2; I.pos = pos;
          if (pos >= len - 1e-9 || pos >= len) {
            I.k++;
            const gap = (I.pp - I.pd) / tf;
            if (I.tree) {
              I.trill -= I.pp / tf;
              if (I.trill > 0) { I.st = 2; I.cnt = gap | 0; }
              else { I.st = 0; I.cnt = r.r(2, 9) * sr | 0; }
            } else if (I.k < I.np) { I.st = 2; I.cnt = gap | 0; }
            else { I.st = 0; I.cnt = Math.max(0, (I.cp * I.rate / tf - I.np * I.pp) * (1 + .04 * r.g())) | 0; }
          }
        } else {   // gap between pulses
          const span = Math.min(n - i, I.cnt); I.cnt -= span; i += span;
          if (I.cnt <= 0) { I.st = 1; this.startPulse(I); }
        }
      }
    }
  }
}

// ---------------------------------------------------------------- frogs: glottal-ish pulse trains through two formants
class Frogs {
  constructor(sr, rng, P, lite) {
    this.P = P; this.sr = sr; this.r = rng; const n = lite ? 2 : P.n;
    this.F = [];
    for (let i = 0; i < n; i++) {
      const low = i === n - 1 && n > 2, d = rng.r(.35, .95), p = rng.r(-.8, .8), g = P.amp / (1 + 2.5 * d);
      this.F.push({low, f0: low ? rng.r(85, 120) : rng.r(150, 240), F1: low ? rng.r(230, 330) : rng.r(600, 1000), F2: low ? rng.r(700, 900) : rng.r(1500, 2300),
        gl: g * Math.sqrt(.5 * (1 - p)), gr: g * Math.sqrt(.5 * (1 + p)), send: .3 + .6 * d,
        s1: new SVF(), s2: new SVF(), ph: 0, ex: 0, on: 0, pos: 0, len: 0, left: 0, wait: rng.r(2, 12) * sr | 0, am: rng.r(18, 32)});
    }
    this.busy = 0; this.croaks = 0;
  }
  render(L, R, S, n, live) {
    const sr = this.sr, r = this.r;
    for (const F of this.F) {
      if (!F.on) {
        F.wait -= n;
        if (F.wait > 0) continue;
        if (F.left === 0) {   // new call bout — chorus etiquette: don't start over another frog
          if (this.busy > 0 && r.u() < .8) { F.wait = r.r(.3, 1.2) * sr | 0; continue; }
          F.left = F.low ? 1 + (r.u() * 2 | 0) : 2 + (r.u() * 4 | 0);
        }
        F.on = 1; this.busy++; F.pos = 0; F.len = (F.low ? r.r(.35, .6) : r.r(.12, .26)) * sr; F.amp = r.r(.6, 1); F.left--; this.croaks++;
        const k = r.r(.95, 1.05); F.s1.set(F.F1 * k, 7, sr); F.s2.set(F.F2 * k, 9, sr); F.fk = r.r(.95, 1.06);
      }
      let i = Math.max(0, F.wait + n < n ? F.wait + n : 0); F.wait = 0;
      const len = F.len, gl = F.gl, gr = F.gr, s = F.send, AM = TAU * F.am / sr;
      for (; i < n; i++) {
        const x = F.pos / len;
        if (x >= 1) { F.on = 0; this.busy--; F.wait = F.left ? r.r(.25, .6) * sr | 0 : r.r(4, 16) * sr / (1 + .3 * live) | 0; if (!F.left) F.left = 0; break; }
        const f = F.f0 * F.fk * (1 + .08 * Math.sin(Math.PI * x) - .05 * x);
        F.ph += f / sr; let imp = 0; if (F.ph >= 1) { F.ph -= 1; imp = 1; }
        F.ex = F.ex * .6 + imp + .05 * r.n();
        const env = Math.min(1, x * 12) * Math.min(1, (1 - x) * 6), am = F.low ? 1 : .55 + .45 * Math.sin(AM * F.pos);
        const v = (F.s1.bp(F.ex) + .55 * F.s2.bp(F.ex)) * env * am * F.amp;
        L[i] += v * gl; R[i] += v * gr; S[i] += v * s * (gl + gr); F.pos++;
      }
    }
  }
}

// ---------------------------------------------------------------- presets
const WIND = {
  wind:   {mean:.5,  gust:.2,  flut:.05, gTau:4,  lo:260, hi:1150, q:.9, bed:1,   rumble:.45, rumbleFc:140, wh:[640, 1010], wq:24, whA:.9, whTh:.55, win:0,    macroSd:.12},
  storm:  {mean:.66, gust:.26, flut:.07, gTau:5,  lo:170, hi:820,  q:.8, bed:1,   rumble:.9,  rumbleFc:105, wh:[360, 540],  wq:12, whA:.7, whTh:.62, win:1300, macroSd:.1},
  breeze: {mean:.34, gust:.2,  flut:.06, gTau:3.5,lo:320, hi:900,  q:.7, bed:.45, rumble:.15, rumbleFc:160, wh:null, win:0, macroSd:.15},
  camp:   {mean:.26, gust:.14, flut:.04, gTau:5,  lo:220, hi:700,  q:.7, bed:.4,  rumble:.25, rumbleFc:150, wh:null, win:0, macroSd:.15},
  night:  {mean:.22, gust:.1,  flut:.03, gTau:6,  lo:160, hi:420,  q:.6, bed:.5,  rumble:.5,  rumbleFc:120, wh:null, win:900, macroSd:.15},
};
const FIRE = {
  fire: {roar:1,   roarFc:170, mid:.5, midFc:520, lapTau:.09, crack:5.5, crackAmp:.4,   pop:.22, hiss:.06,  width:.45, room:1, lpOut:7500},
  camp: {roar:.6,  roarFc:220, mid:.6, midFc:680, lapTau:.08, crack:4.5, crackAmp:.4,   pop:.14, hiss:.04,  width:.8,  room:0, lpOut:9500},
};
const CRICK = {
  crickets: {n:7, tree:2, dist:[.25, .9], amp:.14},
  night:    {n:5, tree:2, dist:[.35, .95], amp:.11},
  camp:     {n:2, tree:1, dist:[.85, 1],  amp:.03},
};
// per-kind output gain: calibrated so 30-s RMS ≈ −20 dBFS at slot gain 1 (tests/amb-air.mjs)
export const GAIN = {wind:1.73, 'wind-storm':1.44, leaves:2.05, fire:0.501, campfire:0.737, crickets:5.3, night:6.77};
export const GAIN_LITE = {wind:1.73, 'wind-storm':1.44, leaves:2.3, fire:0.522, campfire:0.728, crickets:6.57, night:7.68};

export function makeGen(kind, sr, seed, lite) {
  const r = new Rng(seed), parts = {};
  if (kind === 'wind') parts.wind = new Wind(sr, r, WIND.wind, lite);
  if (kind === 'wind-storm') parts.wind = new Wind(sr, r, WIND.storm, lite);
  if (kind === 'leaves') { parts.wind = new Wind(sr, r, WIND.breeze, lite); parts.rustle = new Rustle(sr, r, {rate:300, amp:.3, fb:3300, fm:1400}, lite); }
  if (kind === 'fire') parts.fire = new Fire(sr, r, FIRE.fire, lite);
  if (kind === 'campfire') { parts.fire = new Fire(sr, r, FIRE.camp, lite); parts.wind = new Wind(sr, r, WIND.camp, lite); parts.crick = new Crickets(sr, r, CRICK.camp, lite); }
  if (kind === 'crickets') { parts.crick = new Crickets(sr, r, CRICK.crickets, lite); parts.wind = new Wind(sr, r, WIND.night, lite); }
  if (kind === 'night') { parts.crick = new Crickets(sr, r, CRICK.night, lite); parts.frogs = new Frogs(sr, r, {n:4, amp:.5}, lite); parts.wind = new Wind(sr, r, WIND.night, lite); }
  if (parts.crick || parts.frogs) { parts.verb = lite ? null : new Verb(sr, 1.3, 3500); parts.S = new Float32Array(128); }
  return {
    kind, parts, gain:(lite ? GAIN_LITE[kind] : GAIN[kind]) || 1, agc:new Agc(sr), limited:0,
    stats() { return {crackles:parts.fire ? parts.fire.cnt.crackle : 0, pops:parts.fire ? parts.fire.cnt.pop : 0, hiss:parts.fire ? parts.fire.cnt.hiss : 0,
      chirps:parts.crick ? parts.crick.chirps : 0, croaks:parts.frogs ? parts.frogs.croaks : 0, grains:parts.rustle ? parts.rustle.count : 0}; },
    /** fills L/R (length n ≤ 128) */
    render(L, R, n, live) {
      L.fill(0, 0, n); R.fill(0, 0, n);
      if (parts.wind) parts.wind.render(L, R, n, live);
      if (parts.rustle) parts.rustle.render(L, R, n, parts.wind.speed);
      if (parts.fire) parts.fire.render(L, R, n, live);
      if (parts.S) {
        const S = parts.S; S.fill(0, 0, n);
        if (parts.crick) parts.crick.render(L, R, S, n, live);
        if (parts.frogs) parts.frogs.render(L, R, S, n, live);
        const V = parts.verb;
        if (V) for (let i = 0; i < n; i++) { V.tick(S[i] * .35); L[i] += V.oL; R[i] += V.oR; }
      }
      this.agc.run(L, R, n, this.gain);
      this.limited += limit(L, R, n);
    },
  };
}
/** Slow level keeper on the output (τ 10 s, 85 % of the deviation from −20 dBFS, ±6 dB around the calibrated gain):
 *  gusts, crackle bursts and bird phrases stay alive within seconds, but every 30-s stretch lands near the contract level. */
export class Agc {
  constructor(sr) { this.sr = sr; this.ps = -1; this.k = -1; }
  run(L, R, n, gb) {
    let s = 0; for (let i = 0; i < n; i++) s += L[i] * L[i] + R[i] * R[i];
    const p = s / (2 * n), dt = n / this.sr;
    if (this.ps < 0) { this.ps = .01 / (gb * gb); this.k = gb; }
    this.ps += (p - this.ps) * dt / 10;
    const err = -20 - 10 * Math.log10(this.ps * gb * gb + 1e-12), c = Math.max(-6, Math.min(6, .85 * err));
    const kt = gb * Math.pow(10, c / 20), k0 = this.k, k1 = k0 + (kt - k0) * dt / 2, dk = (k1 - k0) / n;
    let k = k0; for (let i = 0; i < n; i++) { L[i] *= k; R[i] *= k; k += dk; }
    this.k = k1;
  }
}
/** soft limiter: linear below 0.45, smooth knee to ≤ 0.6 (−4.4 dBFS sample peak, so inter-sample peaks stay < −3) */
export function limit(L, R, n) {
  let hit = 0;
  for (let c = 0; c < 2; c++) { const d = c ? R : L;
    for (let i = 0; i < n; i++) { let x = d[i]; const a = x < 0 ? -x : x; if (a > .45) { const y = .45 + .15 * Math.tanh((a - .45) / .15); x = x < 0 ? -y : y; hit++; } d[i] = x; } }
  return hit;
}

if (typeof AudioWorkletProcessor !== 'undefined') {
  class AirProc extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{name:'live', defaultValue:1, minValue:0, maxValue:1, automationRate:'k-rate'}]; }
    constructor(opt) {
      super();
      const o = opt.processorOptions || {};
      this.gen = makeGen(o.kind, sampleRate, o.seed || 1, !!o.lite);
      this.stopAt = Infinity; this.dead = false;
      this.port.onmessage = (e) => { const m = e.data || {};
        if (m.stopAt != null) this.stopAt = m.stopAt;
        if (m.stop) this.dead = true;
        if (m.q === 'stats') this.port.postMessage({stats:this.gen.stats()}); };
    }
    process(inputs, outputs, params) {
      if (this.dead || currentTime >= this.stopAt) return false;
      const o = outputs[0], L = o[0], R = o[1] || o[0];
      this.gen.render(L, R, L.length, params.live[0]);
      return true;
    }
  }
  registerProcessor('amb-air', AirProc);
}
