/* Резонанс 2.0 — семейство «birds»: стилизованные синтезированные птицы (никаких записей). AudioWorklet 'amb-birds'.
 * Каждая птица — особь вида со своими чертами (высота, репертуар мотивов), местом (панорама, расстояние → громкость,
 * низкие частоты, доля реверберации) и грамматикой песни. Песня — очередь слогов; слог — синус с контуром высоты,
 * вибрато/трелью (ЧМ+АМ одной фазой), огибающей и 2-й гармоникой. Птицы не перебивают друг друга (как в природе).
 * Фон — тихий воздух леса. Всё на xorshift-зерне; выделение памяти только при начале новой песни (раз в секунды).
 * Viды «по мотивам» (blackbird-ish, robin-ish, willow-warbler-ish, chiffchaff-ish, great-tit-ish, collared-dove-ish,
 * cuckoo, woodpecker drum) — это стилизация, не копия видов. */

const TAU = Math.PI * 2;

export class Rng {
  constructor(seed) { this.s = (seed >>> 0) || 0x9e3779b9; }
  u() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; }
  n() { return this.u() * 2 - 1; }
  g() { return (this.u() + this.u() + this.u() - 1.5) * 2; }
  r(a, b) { return a + (b - a) * this.u(); }
  i(a, b) { return a + Math.floor(this.u() * (b - a + 1)); }
  pick(a) { return a[Math.floor(this.u() * a.length)]; }
}
class OU {
  constructor(rng, tau, sd) { this.r = rng; this.tau = tau; this.sd = sd; this.x = rng.g() * sd * .5; }
  step(dt) { const a = dt / this.tau; this.x += -this.x * a + this.sd * Math.sqrt(2 * a) * this.r.g(); return this.x; }
}
class SVF {
  constructor() { this.a1 = 1; this.a2 = 0; this.a3 = 0; this.k = 1; this.i1 = 0; this.i2 = 0; }
  set(fc, q, sr) { const g = Math.tan(Math.PI * Math.min(fc, sr * .45) / sr); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  bp(x) { const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3; this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; return v1 * this.k; }
  lp(x) { const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3; this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; return v2; }
}
const onePole = (fc, sr) => 1 - Math.exp(-TAU * fc / sr);

/** FDN reverb, 4 lines + 2 input allpasses, damping in the loop: the forest around the birds. */
class Verb {
  constructor(sr, rt, damp) {
    const ms = [31.3, 37.9, 43.1, 49.7];
    this.len = ms.map(m => Math.round(m * sr / 1000)); this.buf = this.len.map(l => new Float32Array(l)); this.p = [0, 0, 0, 0];
    this.g = this.len.map(l => Math.pow(10, -3 * l / (rt * sr))); this.lp = [0, 0, 0, 0]; this.c = onePole(damp, sr);
    this.ap = [.0063, .0021, .0011].map(s => ({b:new Float32Array(Math.round(s * sr)), p:0}));
    this.oL = 0; this.oR = 0;
  }
  tick(xl, xr) {
    let x = xl + xr;
    for (const a of this.ap) { const d = a.b[a.p], v = x + .6 * d; a.b[a.p] = v; x = d - .6 * v; if (++a.p >= a.b.length) a.p = 0; }
    const b = this.buf, p = this.p, l = this.lp, c = this.c;
    const y0 = b[0][p[0]], y1 = b[1][p[1]], y2 = b[2][p[2]], y3 = b[3][p[3]];
    l[0] += c * (y0 - l[0]); l[1] += c * (y1 - l[1]); l[2] += c * (y2 - l[2]); l[3] += c * (y3 - l[3]);
    const h0 = (l[0] + l[1] + l[2] + l[3]) * .5, h1 = (l[0] - l[1] + l[2] - l[3]) * .5, h2 = (l[0] + l[1] - l[2] - l[3]) * .5, h3 = (l[0] - l[1] - l[2] + l[3]) * .5;
    b[0][p[0]] = x + xl * .3 + h0 * this.g[0]; b[1][p[1]] = x + xr * .3 + h1 * this.g[1]; b[2][p[2]] = h2 * this.g[2]; b[3][p[3]] = h3 * this.g[3];
    for (let i = 0; i < 4; i++) if (++p[i] >= this.len[i]) p[i] = 0;
    this.oL = y0 + .6 * y2; this.oR = y1 + .6 * y3;
  }
}

// ---------------------------------------------------------------- syllables
/** note: {gap (s before), dur, f0, f1, cv (−1…1 contour curvature), bend (arch +/dip −, relative), atk (0…1),
 *  vib, vibR, tr (trill Hz), trD (FM depth per element), am (AM depth per element), harm, amp, br (breath noise), knock} */
const N = (o) => Object.assign({gap:.03, dur:.15, f0:2000, f1:2000, cv:0, bend:0, atk:.2, vib:0, vibR:6, tr:0, trD:0, am:0, harm:.06, amp:1, br:0, knock:0}, o);

const SCALE = [1, 1.122, 1.26, 1.335, 1.498, 1.682, 1.888, 2, 2.245];
const SP = {
  // fluting, low-mid, melodic motifs from a personal repertoire + a soft squeaky twitter at the end
  blackbird: {
    init(b, r) {
      b.base = r.r(1450, 1900); b.motifs = []; b.last = -1; b.rest = [2.8, 6.5];
      for (let m = 0; m < 6; m++) {
        const n = r.i(3, 6), notes = []; let d = r.i(1, 5);
        for (let k = 0; k < n; k++) {
          d = Math.max(0, Math.min(SCALE.length - 1, d + r.pick([-3, -2, -1, -1, 1, 1, 2, 3]))) ;
          const f = b.base * SCALE[d] * r.r(.985, 1.015), sh = r.pick(['flat', 'up', 'down', 'arch', 'arch', 'dip']);
          const f1 = sh === 'up' ? f * r.r(1.06, 1.22) : sh === 'down' ? f * r.r(.8, .93) : f * r.r(.97, 1.03);
          notes.push({deg:d, f0:f, f1, bend:sh === 'arch' ? r.r(.04, .12) : sh === 'dip' ? -r.r(.04, .08) : 0, cv:r.r(-.6, .6),
            dur:r.r(.11, .3), gap:r.r(.02, .08), amp:r.r(.6, 1), atk:r.r(.12, .3), vib:r.r(.002, .008), vibR:r.r(5, 9)});
        }
        b.motifs.push(notes);
      }
    },
    song(b, r) {
      let m; do m = r.i(0, b.motifs.length - 1); while (m === b.last && b.motifs.length > 1); b.last = m;
      const out = b.motifs[m].map((x, k) => N({...x, gap:k ? x.gap * r.r(.8, 1.25) : 0, dur:x.dur * r.r(.9, 1.1), amp:x.amp * r.r(.85, 1.1), harm:.07}));
      if (r.u() < .25) { const k = r.i(0, out.length - 1), q = r.pick([.89, 1.12, 1.19]); out[k].f0 *= q; out[k].f1 *= q; }   // variation
      if (r.u() < .6) {   // soft twitter coda
        const k = r.i(2, 6);
        for (let i = 0; i < k; i++) {
          const f = r.r(4300, 6800);
          out.push(i === k - 1 && r.u() < .3 ? N({gap:r.r(.015, .04), dur:r.r(.12, .2), f0:r.r(4800, 5800), f1:r.r(4500, 5600), tr:r.r(32, 48), trD:.18, am:.9, amp:.2, harm:.08})
            : N({gap:r.r(.012, .04), dur:r.r(.025, .06), f0:f, f1:f * r.r(.6, 1.35), cv:r.r(-.8, .8), amp:r.r(.16, .32), atk:.25, harm:.1}));
        }
      }
      return out;
    },
  },
  // thin, high, varied: whistles with steep glides, short trills, sudden pitch jumps; rarely repeats a phrase
  robin: {
    init(b, r) { b.rest = [2.5, 7]; b.lo = r.r(2600, 3200); b.hi = r.r(6000, 7200); },
    song(b, r) {
      const n = r.i(6, 12), out = [];
      for (let i = 0; i < n; i++) {
        const t = r.u(), f = r.r(b.lo, b.hi), gap = i ? r.r(.02, .09) : 0, amp = r.r(.4, .85) * (i < 2 ? .7 : 1);
        if (t < .55) out.push(N({gap, dur:r.r(.06, .22), f0:f, f1:f * r.r(.7, 1.4), bend:r.r(-.08, .12), cv:r.r(-.7, .7), amp, atk:r.r(.1, .3), vib:r.r(0, .01), vibR:r.r(20, 40), harm:.04}));
        else if (t < .8) out.push(N({gap, dur:r.r(.15, .38), f0:Math.min(f, 5800), f1:Math.min(f, 5800) * r.r(.88, 1.1), tr:r.r(16, 30), trD:r.r(.1, .25), am:.85, amp:amp * .8, harm:.05}));
        else { out.push(N({gap, dur:r.r(.025, .04), f0:f, f1:f * .75, amp:amp * .7})); out.push(N({gap:r.r(.02, .04), dur:r.r(.025, .04), f0:f * r.r(.9, 1.1), f1:f * .72, amp:amp * .7})); }
      }
      return out;
    },
  },
  // a soft descending cascade that swells and fades (willow-warbler-ish)
  warbler: {
    init(b, r) { b.rest = [5, 12]; b.top = r.r(4700, 5500); b.bot = r.r(2900, 3400); },
    song(b, r) {
      const n = r.i(9, 14), out = [];
      for (let i = 0; i < n; i++) {
        const x = i / (n - 1), fk = b.top * Math.pow(b.bot / b.top, x) * (1 + .02 * r.g());
        out.push(N({gap:i ? r.r(.035, .06) * (1 + .5 * x) : 0, dur:r.r(.07, .11) * (1 + .3 * x), f0:fk * 1.08, f1:fk * .93, cv:.3, bend:r.r(-.02, .04),
          amp:(i < 3 ? .45 + .2 * i : 1 - .3 * x) * r.r(.9, 1.05), atk:.25, harm:.05}));
      }
      return out;
    },
  },
  // two notes in an irregular see-saw (chiffchaff-ish)
  chiffchaff: {
    init(b, r) { b.rest = [5, 14]; b.hi = r.r(5200, 5900); b.lo = r.r(4200, 4700); },
    song(b, r) {
      const n = r.i(6, 14), out = []; let hi = r.u() < .5;
      for (let i = 0; i < n; i++) {
        const f = (hi ? b.hi : b.lo) * r.r(.98, 1.02), dur = r.r(.06, .085);
        out.push(N({gap:i ? r.r(.3, .45) - dur : 0, dur, f0:f * 1.12, f1:f * .86, cv:.4, amp:r.r(.75, 1), atk:.2, harm:.04}));
        if (r.u() < .7) hi = !hi;
      }
      return out;
    },
  },
  // "tea-cher tea-cher" two-note motif (great-tit-ish)
  tit: {
    init(b, r) { b.rest = [6, 14]; b.hi = r.r(5400, 6600); b.lo = r.r(3800, 4500); b.three = r.u() < .3; },
    song(b, r) {
      const n = r.i(3, 7), per = r.r(.3, .38), out = [];
      for (let i = 0; i < n; i++) {
        out.push(N({gap:i ? per - .2 : 0, dur:.07, f0:b.hi * 1.03, f1:b.hi * .95, amp:.8, atk:.15, harm:.05}));
        out.push(N({gap:.03, dur:.1, f0:b.lo, f1:b.lo * .98, amp:.9, atk:.2, harm:.05}));
        if (b.three) out.push(N({gap:.02, dur:.05, f0:b.lo * .9, f1:b.lo * .86, amp:.6}));
      }
      return out;
    },
  },
  // soft hooting three-note phrase, repeated (collared-dove-ish): low, breathy, calm
  dove: {
    init(b, r) { b.rest = [14, 38]; b.f = r.r(470, 560); },
    song(b, r) {
      const n = r.i(3, 6), f = b.f, out = [];
      for (let i = 0; i < n; i++) {
        const k = r.r(.98, 1.02);
        out.push(N({gap:i ? r.r(.6, .9) : 0, dur:r.r(.24, .3), f0:f * .97 * k, f1:f * k, atk:.35, harm:.32, br:.05, amp:.8}));
        out.push(N({gap:r.r(.07, .1), dur:r.r(.46, .56), f0:f * 1.1 * k, f1:f * 1.07 * k, bend:.02, atk:.3, harm:.32, br:.05, amp:1}));
        out.push(N({gap:r.r(.1, .14), dur:r.r(.3, .36), f0:f * .95 * k, f1:f * .9 * k, atk:.2, harm:.3, br:.05, amp:.75}));
      }
      return out;
    },
  },
  // "cu-ckoo": falling third, repeated at ~1 s, then a long pause
  cuckoo: {
    init(b, r) { b.rest = [14, 40]; b.f = r.r(640, 760); b.third = r.u() < .5 ? .8 : .84; },
    song(b, r) {
      const n = r.i(6, 16), out = [], per = r.r(.88, 1.02);
      for (let i = 0; i < n; i++) {
        const f = b.f * r.r(.99, 1.01), d1 = r.r(.15, .19), g = r.r(.09, .13), d2 = r.r(.25, .31);
        const st = i > 2 && r.u() < .06, lead = i ? per - d1 - g - d2 : 0;
        if (st) out.push(N({gap:lead, dur:d1 * .8, f0:f, f1:f * .97, atk:.2, harm:.16, br:.03, amp:.7}));   // rare "cu-cu-ckoo"
        out.push(N({gap:st ? g : lead, dur:d1, f0:f, f1:f * .97, atk:.2, harm:.16, br:.03, amp:.85}));
        out.push(N({gap:g, dur:d2, f0:f * b.third, f1:f * b.third * .965, atk:.15, harm:.16, br:.03, amp:1}));
      }
      return out;
    },
  },
  // distant drumming: a quick, slightly accelerating, fading roll of knocks
  woodpecker: {
    init(b, r) { b.rest = [45, 120]; b.f = r.r(700, 1000); },
    song(b, r) {
      const n = r.i(12, 20), rate = r.r(15, 19), out = [];
      for (let i = 0; i < n; i++) { const x = i / n; out.push(N({gap:i ? 1 / (rate * (1 + .15 * x)) - .03 : 0, dur:.03, f0:b.f * r.r(.97, 1.03), f1:b.f * .9, knock:1, harm:.5, amp:.9 - .45 * x})); }
      return out;
    },
  },
};

class Bird {
  constructor(eng, sp, d, pan, sr, r) {
    this.sp = SP[sp]; this.name = sp; this.sr = sr; this.r = r; this.sp.init(this, r);
    const g = .32 / (1 + 2.6 * d);
    this.gl = g * Math.sqrt(.5 * (1 - pan)); this.gr = g * Math.sqrt(.5 * (1 + pan)); this.send = .25 + .9 * d;
    this.lc = onePole(9000 - 6800 * d, sr); this.lz = 0;
    this.q = null; this.qi = 0; this.st = 0; this.cnt = Math.round(r.r(.5, 8) * sr); this.pos = 0; this.len = 1;
    this.ph = 0; this.vph = 0; this.te = 0; this.cur = null;
  }
}

const SCENES = {
  dawn:    {birds:[['blackbird', .3, -.4], ['robin', .45, .5], ['warbler', .5, -.7], ['chiffchaff', .65, .75], ['blackbird', .78, .25], ['tit', .4, -.15], ['dove', .85, .6]],
            lite:4, dens:1.35, maxSim:3, rt:1.6, bed:{lp:520, a1:.55, bp:1700, a2:.2}},
  forest:  {birds:[['chiffchaff', .45, -.5], ['warbler', .55, .6], ['blackbird', .8, -.15], ['dove', .7, .35], ['tit', .6, -.75], ['woodpecker', .88, .8], ['robin', .72, .1]],
            lite:4, dens:1, maxSim:2, rt:2, bed:{lp:480, a1:.55, bp:2000, a2:.35}},
  cuckoo:  {birds:[['cuckoo', .55, .3], ['warbler', .85, -.6], ['dove', .9, -.2], ['chiffchaff', .8, .75], ['cuckoo', .97, -.8]],
            lite:3, dens:1, maxSim:2, rt:2.2, bed:{lp:480, a1:.55, bp:1800, a2:.25}},
  evening: {birds:[['blackbird', .45, -.3], ['robin', .8, .55], ['dove', .75, .2], ['blackbird', .95, .7]],
            lite:3, dens:.42, maxSim:1, rt:2.4, bed:{lp:380, a1:.6, bp:1300, a2:.12}},
};

class Birds {
  constructor(sr, rng, scene, lite) {
    const S = this.S = SCENES[scene]; this.sr = sr; this.r = rng;
    const list = lite ? S.birds.slice(0, S.lite) : S.birds;
    this.B = list.map(([sp, d, pan]) => new Bird(this, sp, d * rng.r(.92, 1.05), Math.max(-.9, Math.min(.9, pan + rng.r(-.15, .15))), sr, rng));
    this.act = new OU(rng, 60, .25); this.singing = 0; this.songs = 0; this.notes = 0;
    this.verb = new Verb(sr, S.rt, 4200);
    const b = S.bed; this.bed = [0, 1].map(() => ({lp:new SVF(), bp:new SVF()})); this.bed.forEach(c => { c.lp.set(b.lp, .6, sr); c.bp.set(b.bp, .5, sr); });   // bp field = a soft low-pass «air» band (no hiss)
    this.breeze = new OU(rng, 6, .5); this.bz = 1;
    this.dL = new Float32Array(128); this.dR = new Float32Array(128); this.sL = new Float32Array(128); this.sR = new Float32Array(128);
  }
  startSong(B) {
    B.q = B.sp.song(B, this.r); B.qi = 0; this.songs++; this.singing++; B.singing = true;
    B.cur = B.q[0]; B.st = 1; B.pos = 0; B.len = Math.max(16, Math.round(B.cur.dur * this.sr)); B.vph = this.r.u(); B.te = 0;
  }
  render(L, R, n, live) {
    const sr = this.sr, r = this.r, dt = n / sr, S = this.S;
    const act = Math.exp(this.act.step(dt) * live) * S.dens;
    const dL = this.dL, dR = this.dR, sL = this.sL, sR = this.sR; dL.fill(0); dR.fill(0); sL.fill(0); sR.fill(0);
    for (const B of this.B) {
      let i = 0;
      while (i < n) {
        if (B.st === 0) {   // resting between songs
          const span = Math.min(n - i, B.cnt); B.cnt -= span; i += span;
          if (B.cnt > 0) break;
          if (this.singing >= S.maxSim || (this.singing && r.u() < .6)) { B.cnt = Math.round(r.r(.4, 1.6) * sr); continue; }   // wait for a gap in the chorus
          this.startSong(B);
        } else if (B.st === 2) {   // gap before the next note
          const span = Math.min(n - i, B.cnt); B.cnt -= span; i += span;
          if (B.cnt <= 0) { B.st = 1; B.pos = 0; }
        } else {   // sounding a note
          const c = B.cur, len = B.len, inv = 1 / len, end = Math.min(n, i + (len - B.pos));
          const df = c.f1 - c.f0, atk = c.atk, ia = 1 / atk, ir = 1 / (1 - atk), vibW = c.vibR / sr, trW = c.tr / sr, h = c.harm, br = c.br, A = c.amp, lc = B.lc;
          let pos = B.pos, ph = B.ph, vph = B.vph, te = B.te, lz = B.lz;
          const gl = B.gl, gr = B.gr, sd = B.send;
          for (; i < end; i++, pos++) {
            const p = pos * inv;
            let f = c.f0 + df * (p + c.cv * p * (1 - p));
            if (c.bend) f *= 1 + c.bend * 4 * p * (1 - p);
            let e;
            if (c.knock) e = (p < .05 ? p * 20 : 1) * Math.pow(1 - p, 4);
            else if (p < atk) { const u = p * ia; e = u * u * (3 - 2 * u); } else { const u = (p - atk) * ir; e = 1 - u * u * (3 - 2 * u); }
            if (c.vib) { vph += vibW; if (vph >= 1) vph -= 1; const v = vph < .5 ? 16 * vph * (.5 - vph) : -16 * (vph - .5) * (1 - vph); f *= 1 + c.vib * v; }
            if (c.tr) { te += trW; if (te >= 1) te -= 1; f *= 1 + c.trD * (1 - 2 * te); const w = 4 * te * (1 - te); e *= 1 - c.am + c.am * w * w; }
            ph += f / sr; if (ph >= 1) ph -= 1;
            const s = Math.sin(TAU * ph);
            let x = (s + (h ? 2 * h * s * Math.cos(TAU * ph) : 0)) * e * A;
            if (br) x += br * r.n() * e;
            lz += lc * (x - lz);
            dL[i] += lz * gl; dR[i] += lz * gr; sL[i] += lz * gl * sd; sR[i] += lz * gr * sd;
          }
          B.pos = pos; B.ph = ph; B.vph = vph; B.te = te; B.lz = lz;
          if (pos >= len) {
            this.notes++;
            if (++B.qi < B.q.length) { B.cur = B.q[B.qi]; B.len = Math.max(16, Math.round(B.cur.dur * sr)); B.st = 2; B.cnt = Math.max(0, Math.round(B.cur.gap * sr)); if (B.cur.tr) B.te = 0; }
            else { B.st = 0; B.singing = false; this.singing--; B.q = null; B.lz *= 0; B.cnt = Math.round(r.r(B.rest[0], B.rest[1]) * sr / act); }
          }
        }
      }
    }
    // bed: quiet forest air (a darker body + a faint leafy band that breathes with the breeze)
    const bz = Math.max(.25, 1 + .6 * this.breeze.step(dt)), b = S.bed, dbz = (bz - this.bz) / n; let z = this.bz;
    const c0 = this.bed[0], c1 = this.bed[1], V = this.verb;
    for (let i = 0; i < n; i++, z += dbz) {
      V.tick(sL[i], sR[i]);
      L[i] = dL[i] + V.oL * .55 + (c0.lp.lp(r.n()) * b.a1 + c0.bp.lp(r.n()) * b.a2 * z) * BED;
      R[i] = dR[i] + V.oR * .55 + (c1.lp.lp(r.n()) * b.a1 + c1.bp.lp(r.n()) * b.a2 * z) * BED;
    }
    this.bz = bz;
  }
}

const BED = 1;   // bed share: keeps the crest factor low enough that near songs never hit the limiter
export const GAIN = {dawn:1.5, forest:1.26, cuckoo:1.32, evening:1.89};
export const GAIN_LITE = {dawn:1.67, forest:1.29, cuckoo:1.44, evening:1.96};

export function makeGen(kind, sr, seed, lite) {
  const r = new Rng(seed), B = new Birds(sr, r, kind, lite);
  return {
    kind, B, gain:(lite ? GAIN_LITE[kind] : GAIN[kind]) || 1, agc:new Agc(sr, 20, .5), limited:0,
    stats() { return {songs:B.songs, notes:B.notes}; },
    render(L, R, n, live) { B.render(L, R, n, live); this.agc.run(L, R, n, this.gain); this.limited += limit(L, R, n); },
  };
}
/** slow level keeper (here gentle: τ 20 s, half of the deviation, ±6 dB) so the quiet bed does not «breathe» between songs */
export class Agc {
  constructor(sr, tau = 10, k = .85) { this.sr = sr; this.tau = tau; this.kk = k; this.ps = -1; this.k = -1; }
  run(L, R, n, gb) {
    let s = 0; for (let i = 0; i < n; i++) s += L[i] * L[i] + R[i] * R[i];
    const p = s / (2 * n), dt = n / this.sr;
    if (this.ps < 0) { this.ps = .01 / (gb * gb); this.k = gb; }
    this.ps += (p - this.ps) * dt / this.tau;
    const err = -20 - 10 * Math.log10(this.ps * gb * gb + 1e-12), c = Math.max(-6, Math.min(6, this.kk * err));
    const kt = gb * Math.pow(10, c / 20), k0 = this.k, k1 = k0 + (kt - k0) * dt / 2, dk = (k1 - k0) / n;
    let k = k0; for (let i = 0; i < n; i++) { L[i] *= k; R[i] *= k; k += dk; }
    this.k = k1;
  }
}
export function limit(L, R, n) {
  let hit = 0;
  for (let c = 0; c < 2; c++) { const d = c ? R : L;
    for (let i = 0; i < n; i++) { let x = d[i]; const a = x < 0 ? -x : x; if (a > .45) { const y = .45 + .15 * Math.tanh((a - .45) / .15); x = x < 0 ? -y : y; hit++; } d[i] = x; } }
  return hit;
}

if (typeof AudioWorkletProcessor !== 'undefined') {
  class BirdsProc extends AudioWorkletProcessor {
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
  registerProcessor('amb-birds', BirdsProc);
}
