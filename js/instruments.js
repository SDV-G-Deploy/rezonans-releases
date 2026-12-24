/* Резонанс — инструменты на модальном синтезе (из soundlab), ES-модуль.
 * Every instrument: fn(ctx, dest, f, t, opts) -> returns end time (s).
 *   ctx  : AudioContext | OfflineAudioContext
 *   dest : AudioNode to connect into
 *   f    : fundamental in Hz (exact: the fundamental mode is never detuned; no octave folding inside)
 *   t    : start time (ctx.currentTime based)
 * Common opts: modes (max number of modes, for the light mode), lite (fewer extra partials).
 *
 * Model: each vibration mode = sine with exponential decay (T60 per mode).
 * Axisymmetric shells (bowls, bells) have degenerate mode PAIRS split by
 * a fraction of a Hz..few Hz -> beating around the exact mode frequency.
 * Mallet = 2nd-order low-pass weighting of modes + short filtered noise burst.
 *
 * capture(fn) collects every source node an instrument creates, so the app can
 * count oscillators, cut a voice short and disconnect it at the end of its life.
 */

const LN1000 = 6.907755; // T60 -> time constant: tau = T60 / ln(1000)
const rand = (a, b) => a + Math.random() * (b - a);
const jit = (x, p) => x * (1 + (Math.random() * 2 - 1) * p);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- tables
// Tibetan bowl, 934 g / 180 mm, measured (csounds.com modalFreqs, J. Bower)
const BOWL_RATIOS = [1, 2.77828, 5.18099, 8.16289, 11.66063, 15.63801, 19.99];
// Wine glass (same table) - used as stand-in for quartz crystal bowls
const GLASS_RATIOS = [1, 2.32, 4.25, 6.63, 9.38];
// Free-free bar / tube (Euler-Bernoulli): wind-chime tubes, koshi rods
const TUBE_RATIOS = [1, 2.756, 5.404, 8.933, 13.345];
// Western church bell, ratios to prime (Hibbert): hum, prime, tierce, quint, nominal, superquint, octave nominal
const CHURCH_RATIOS = [0.5, 1, 1.2, 1.5, 2, 2.5, 2.67, 3, 4, 4.2];   // + дециме 2,5, ундециме 2,67 и 4,2 (Hibbert): без них — «орган + терция»
// Free circular plate (Rossing) - gong base
const PLATE_RATIOS = [1, 1.73, 2.33, 3.91, 4.11, 6.30, 6.71, 7.34, 8.95];

// ---------------------------------------------------------------- node capture
let SINK = null;
const track = (n) => { if (SINK) SINK.push(n); return n; };
/** Runs fn(), returns {end, nodes} - every AudioScheduledSourceNode the instrument started. */
export function capture(fn) {
  const prev = SINK, nodes = []; SINK = nodes;
  let end;
  try { end = fn(); } finally { SINK = prev; }
  return { end, nodes };
}

// ---------------------------------------------------------------- utils
const cache = new WeakMap();
function noiseBuf(ctx) {
  let c = cache.get(ctx);
  if (!c) { c = {}; cache.set(ctx, c); }
  if (!c.noise) {
    const len = ctx.sampleRate * 3, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    c.noise = b;
  }
  return c.noise;
}
/** Шум по кругу без слышимого периода: две копии 3-секундного буфера с несоизмеримыми скоростями (белый шум при
 *  растяжении остаётся белым). Один источник повторялся точь-в-точь каждые 3 с — после узкой полосы (Q 25) это
 *  слышно как одинаковый «шорох» трения каждые 3 с. → [источники] */
function loopNoise(ctx, dest, t, add = track) {
  return [1, 0.8909].map(r => {
    const n = add(ctx.createBufferSource()), g = ctx.createGain(), b = noiseBuf(ctx);
    n.buffer = b; n.loop = true; n.playbackRate.value = r; g.gain.value = Math.SQRT1_2;
    n.connect(g); g.connect(dest); n.start(t, rand(0, b.duration)); return n;
  });
}
function panTo(ctx, dest, pan) {
  if (!pan || !ctx.createStereoPanner) return dest;
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(dest); return p;
}
// mallet transfer: 2nd-order lowpass magnitude at frequency fk
const malletW = (fk, fc) => 1 / Math.sqrt(1 + Math.pow(fk / fc, 4));
const lim = (arr, o) => (o && o.modes ? arr.slice(0, o.modes) : arr);

/** One decaying mode. opts: attack, rise (delayed build-up s), glide (rel. pitch offset at t), glideT */
function mode(ctx, dest, t, f, amp, t60, o = {}) {
  if (!(f > 20) || f >= ctx.sampleRate * 0.45 || !(amp > 1e-5)) return t;
  const osc = track(ctx.createOscillator()), g = ctx.createGain();
  const att = o.attack != null ? o.attack : 0.0015;
  if (o.glide) {
    osc.frequency.setValueAtTime(f * (1 + o.glide), t);
    osc.frequency.setTargetAtTime(f, t, o.glideT || 0.3);
  } else osc.frequency.value = f;
  g.gain.setValueAtTime(0, t);
  let decayStart;
  if (o.rise) { // nonlinear energy transfer: mode builds up, then decays
    g.gain.setTargetAtTime(amp, t, o.rise / 3);
    decayStart = t + o.rise;
  } else {
    g.gain.linearRampToValueAtTime(amp, t + att);
    decayStart = t + att;
  }
  g.gain.setTargetAtTime(0, decayStart, t60 / LN1000);
  osc.connect(g); g.connect(dest);
  const end = decayStart + t60 * 1.05;
  osc.start(t); osc.stop(end);
  return end;
}

/** Degenerate mode pair -> beating. theta = strike angle, n = circumferential order */
function modePair(ctx, dest, t, f, amp, t60, split, theta, n, o) {
  const c = Math.cos(n * theta), a1 = c * c, a2 = 1 - a1;
  const e1 = mode(ctx, dest, t, f - split / 2, amp * (0.15 + 0.85 * a1), t60, o);
  const e2 = mode(ctx, dest, t, f + split / 2, amp * (0.15 + 0.85 * a2), t60 * (o.t60b || rand(0.85, 1.1)), o);
  return Math.max(e1, e2);
}

/** Contact noise of the mallet. */
function contact(ctx, dest, t, amp, fc, dur, hp) {
  const s = track(ctx.createBufferSource()), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf(ctx);
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fc, ctx.sampleRate * 0.45); lp.Q.value = 0.7;
  let last = lp;
  if (hp) { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp; lp.connect(h); last = h; }
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(amp, t + Math.min(0.002, dur / 4));
  g.gain.setTargetAtTime(0, t + dur / 4, dur / 3);
  s.connect(lp); last.connect(g); g.connect(dest);
  s.start(t, rand(0, 2)); s.stop(t + dur * 3 + 0.05);
  return t + dur * 3;
}

export const MALLETS = {
  // fcMul: mallet low-pass cutoff relative to f; dur: contact time
  felt:    { fcMul: 3.0, dur: 0.012, noise: 0.03 },
  suede:   { fcMul: 3.5, dur: 0.010, noise: 0.03 },
  leather: { fcMul: 5.0, dur: 0.008, noise: 0.05 },
  rubber:  { fcMul: 4.0, dur: 0.010, noise: 0.04 },
  wood:    { fcMul: 11,  dur: 0.003, noise: 0.12 },
  metal:   { fcMul: 30,  dur: 0.0012, noise: 0.10 },
};

// ---------------------------------------------------------------- reverb
/** Synthetic stereo impulse response: early reflections + noise tail with
 *  frequency-dependent decay. p.seconds caps the length; the last 8 % fade out. */
export function makeImpulse(ctx, p = {}) {
  const sr = ctx.sampleRate, T60 = p.t60 || 3, len = Math.max(1, Math.floor(sr * (p.seconds || T60 * 1.1)));
  const pre = Math.floor(sr * (p.predelay || 0.02)), fadeFrom = Math.floor(len * 0.92);
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let y = 0, y2 = 0;
    const k = LN1000 / T60;
    for (let i = pre; i < len; i++) {
      const tt = (i - pre) / sr;
      const c = (p.bright || 0.6) * Math.exp(-tt * (p.damping || 1.5)) + 0.03;
      const x = (Math.random() * 2 - 1);
      y += c * (x - y); y2 += c * (y - y2);
      const fadeIn = Math.min(1, tt / 0.012), fadeOut = i > fadeFrom ? (len - i) / (len - fadeFrom) : 1;
      d[i] = y2 * Math.exp(-k * tt) * fadeIn * fadeOut;
    }
    const er = p.early || [[0.011, .55], [0.019, .4], [0.029, .35], [0.041, .28], [0.057, .2], [0.073, .15]];
    er.forEach(([dt, a]) => {
      const j = pre + Math.floor(sr * dt * rand(0.85, 1.15));
      if (j < len) d[j] += a * (Math.random() < .5 ? -1 : 1) * 0.6;
    });
    let e = 0; for (let i = 0; i < len; i++) e += d[i] * d[i];
    const n = 1 / Math.sqrt(e || 1); for (let i = 0; i < len; i++) d[i] *= n;
  }
  return ir;
}

// ---------------------------------------------------------------- bowls
/** «Паспорт» чаши: отклонения частот мод, расщепление пар и разброс T60 — свои у каждой чаши, но ОДНИ И ТЕ ЖЕ
 *  от удара к удару (раньше каждый удар был «новой чашей»: повторный удар по звучащей чаше давал вторую
 *  систему биений с другим расщеплением). Ключ — частота + таблица мод. Кэш общий для всех контекстов:
 *  заранее посчитанные удары (OfflineAudioContext) и живой синтез звучат как одна и та же чаша. */
const IDS = new Map();
function identity(f, ratios, beat) {
  const key = f.toFixed(3) + '|' + ratios[1] + '|' + beat;
  let id = IDS.get(key);
  if (!id) {
    id = ratios.map(r => ({ fr: r === 1 ? 1 : jit(1, 0.0015), sp: rand(0.0006, 0.0035) * beat, tm: jit(1, 0.1), tm2: rand(0.85, 1.1) }));
    IDS.set(key, id); if (IDS.size > 24) IDS.delete(IDS.keys().next().value);
  }
  return id;
}

/** Struck Tibetan singing bowl. opts: mallet, velocity 0..1, decay (T60 of fundamental), pan, ratios, modes, h (strike height 0..1) */
export function strikeBowl(ctx, dest, f, t, o = {}) {
  const v = o.velocity != null ? o.velocity : 0.8, m = MALLETS[o.mallet || 'felt'];
  const ratios = lim(o.ratios || BOWL_RATIOS, o);
  const amps = o.amps || [1, 0.55, 0.32, 0.17, 0.09, 0.05, 0.025];
  // T60 основной моды: было 30·√(220/f) [8..45] (21 с на 432 Гц) — реальные чаши звучат 30–60 с
  const T0 = o.decay || clamp(40 * Math.pow(220 / f, 0.5), 12, 55);
  const fc = f * m.fcMul * (0.6 + 0.8 * v);
  const theta = o.theta != null ? o.theta : rand(0, Math.PI);
  // высота удара: у края (h→0) верхние моды сильнее, ниже по стенке — темнее (до ±3,5 дБ на 4-й моде)
  const h = o.h != null ? o.h : Math.random(), tilt = 1.15 - 0.3 * h;
  const id = identity(f, o.ratios || BOWL_RATIOS, o.beat || 1);
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.22 * (0.3 + 0.7 * v);
  out.connect(panTo(ctx, dest, o.pan != null ? o.pan : rand(-.25, .25)));
  let end = t;
  ratios.forEach((r, i) => {
    const P = id[i], fk = f * r * P.fr;
    const a = amps[i] * malletW(fk, fc) * Math.pow(tilt, Math.min(i, 3)) * jit(1, 0.08);
    const t60 = Math.max(0.6, T0 * Math.pow(1 / r, 0.8)) * P.tm;
    end = Math.max(end, modePair(ctx, out, t, fk, a, t60, fk * P.sp, theta, i + 2, { attack: m.dur * 0.6, t60b: P.tm2 }));
  });
  contact(ctx, out, t, m.noise * v, fc * 1.5, m.dur, f * 0.8);
  return end;
}

/** Rubbed ("singing") bowl: slow build-up of mode 1 by stick-slip friction, AM wobble from
 *  the rotating pattern, lock-in harmonics, friction noise. opts: duration, rotation, pressure, tap */
export function rubBowl(ctx, dest, f, t, o = {}) {
  const dur = o.duration || 12, rot = o.rotation || 0.7, pr = o.pressure != null ? o.pressure : 0.6;
  const ratios = o.ratios || BOWL_RATIOS;
  const T0 = o.decay || clamp(30 * Math.pow(220 / f, 0.5), 8, 45);
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.2;
  out.connect(panTo(ctx, dest, o.pan || 0));
  const tEnd = t + dur;
  const am = ctx.createGain(); am.gain.value = 1; am.connect(out);
  const lfo = track(ctx.createOscillator()), lfoG = ctx.createGain();
  lfo.frequency.value = (o.wobble || rot * 2) * jit(1, .08); lfoG.gain.value = 0.22 + 0.15 * pr;
  lfo.connect(lfoG); lfoG.connect(am.gain); lfo.start(t); lfo.stop(tEnd + T0);
  const env = (target, tc, relT60) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.setTargetAtTime(target, t + 0.05, tc);
    g.gain.setTargetAtTime(0, tEnd, relT60 / LN1000);
    return g;
  };
  const tc = o.swell || dur * 0.22;
  let parts = [ // [freq, amp, ringT60]
    [f, 1, T0],
    [f * 2, 0.07 + 0.08 * pr, T0 * .4],     // lock-in harmonics (Inacio et al.)
    [f * 3, 0.02 + 0.04 * pr, T0 * .25],
    [f * ratios[1], 0.05, T0 * .3],          // second bowl mode, weakly excited
  ];
  if (o.lite) parts = parts.slice(0, 2);
  const split = f * rand(0.0008, 0.0025);
  parts.forEach(([fk, a, rt], i) => {
    const g = env(a, tc * (1 + i * 0.4), rt); g.connect(am);
    [-split / 2, split / 2].forEach((dt, j) => {
      if (fk + dt >= ctx.sampleRate * .45) return;
      const osc = track(ctx.createOscillator());
      osc.frequency.value = fk + dt * (i + 1);
      const og = ctx.createGain(); og.gain.value = j ? 0.45 : 0.55;
      if (!o.lite) { // tiny pitch drift, like changing stick pressure
        const dr = track(ctx.createOscillator()), dg = ctx.createGain();
        dr.frequency.value = rand(0.05, 0.15); dg.gain.value = fk * 0.0006;
        dr.connect(dg); dg.connect(osc.frequency); dr.start(t); dr.stop(tEnd + rt);
      }
      osc.connect(og); og.connect(g); osc.start(t); osc.stop(tEnd + rt * 1.05);
    });
  });
  const nm = ctx.createGain();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 25;
  const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = Math.min(3500, ctx.sampleRate * .4); hp.Q.value = .8;
  const gb = ctx.createGain(), gh = ctx.createGain();
  [gb, gh].forEach((g, i) => {
    const lvl = i ? 0.004 * pr : 0.05 * pr;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.4);
    g.gain.setValueAtTime(lvl, tEnd - 0.2); g.gain.linearRampToValueAtTime(0, tEnd);
  });
  nm.connect(bp); bp.connect(gb); gb.connect(am);
  nm.connect(hp); hp.connect(gh); gh.connect(am);
  loopNoise(ctx, nm, t).forEach(n => n.stop(tEnd + 0.1));
  let end = tEnd + T0 * 1.05;
  if (o.tap !== false) end = Math.max(end, strikeBowl(ctx, dest, f, t, { velocity: 0.35, mallet: 'leather', gain: o.gain, pan: o.pan || 0, modes: o.modes }));
  return end;
}

/** Continuous rubbed bowl as a persistent drone (no re-triggering, so no beating between copies).
 *  Same model as rubBowl: mode 1 + lock-in harmonics + weak 2nd bowl mode, AM wobble from the rotating
 *  pattern, slow "pressure" swell, friction noise. Returns {nodes, n, setFreq(f, t, tau), release(t, dur) -> end}.
 *  The fundamental is exactly f (the pair is split symmetrically around it). opts: pressure, gain, pan, lite */
export function rubDrone(ctx, dest, f, t, o = {}) {
  const pr = o.pressure != null ? o.pressure : 0.55, nodes = [];
  const add = (n) => { nodes.push(n); track(n); return n; };
  const out = ctx.createGain(); out.gain.value = 0;
  out.gain.setValueAtTime(0, t); out.gain.setTargetAtTime((o.gain || 1) * 0.2, t + 0.05, o.swell || 2.2);
  out.connect(panTo(ctx, dest, o.pan || 0));
  const am = ctx.createGain(); am.gain.value = 1; am.connect(out);
  const lfo = add(ctx.createOscillator()), lfoG = ctx.createGain();
  lfo.frequency.value = 1.4 * jit(1, .08); lfoG.gain.value = 0.2 + 0.12 * pr;
  lfo.connect(lfoG); lfoG.connect(am.gain); lfo.start(t);
  // рука не крутит стик как мотор: скорость вращения плывёт ±18 % за 25–40 с (было ровно 1,4 Гц часами)
  const rd = add(ctx.createOscillator()), rdG = ctx.createGain();
  rd.frequency.value = rand(0.025, 0.04); rdG.gain.value = lfo.frequency.value * 0.18;
  rd.connect(rdG); rdG.connect(lfo.frequency); rd.start(t);
  // slow change of stick pressure / speed: +-18 % level over ~10-20 s
  const slow = add(ctx.createOscillator()), slowG = ctx.createGain();
  slow.frequency.value = rand(0.05, 0.09); slowG.gain.value = 0.18; slow.connect(slowG); slowG.connect(am.gain); slow.start(t);
  let parts = [[1, 1], [2, 0.07 + 0.08 * pr], [3, 0.02 + 0.04 * pr], [BOWL_RATIOS[1], 0.05]];
  if (o.lite) parts = parts.slice(0, 2);
  const split = f * rand(0.0008, 0.0025), oscs = [];
  // дрейф высоты от меняющегося нажима (±0,06 %): одна чаша, один стик → один общий LFO на все обертоны
  // (было по LFO на каждый генератор: 8 лишних генераторов, ~1/3 нагрузки «дрона»)
  let dr = null;
  if (!o.lite) { dr = add(ctx.createOscillator()); dr.frequency.value = rand(0.05, 0.15); dr.start(t); }
  parts.forEach(([r, a], i) => {
    const g = ctx.createGain(); g.gain.value = a; g.connect(am);
    [-0.5, 0.5].forEach((sg, j) => {
      const osc = add(ctx.createOscillator()), og = ctx.createGain();
      const off = sg * split * (i + 1);
      osc.frequency.value = f * r + off; og.gain.value = j ? 0.3 : 0.7;   // трение «запирает» одну из пары: биения мягче, чем при ударе
      if (dr) {
        const dg = ctx.createGain(); dg.gain.value = f * r * 0.0006;
        dr.connect(dg); dg.connect(osc.frequency); oscs.push({osc, r, off, dg});
      } else oscs.push({osc, r, off, dg:null});
      osc.connect(og); og.connect(g); osc.start(t);
    });
  });
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 25;
  const gb = ctx.createGain(); gb.gain.value = 0.05 * pr;
  loopNoise(ctx, bp, t, add); bp.connect(gb); gb.connect(am);
  const setFreq = (f2, t2, tau) => {
    oscs.forEach(({osc, r, off, dg}) => { osc.frequency.setTargetAtTime(f2 * r + off * f2 / f, t2, tau); if (dg) dg.gain.setTargetAtTime(f2 * r * 0.0006, t2, tau); });
    bp.frequency.setTargetAtTime(f2, t2, tau);
  };
  const release = (t2, dur = 3) => {
    if (out.gain.cancelAndHoldAtTime) out.gain.cancelAndHoldAtTime(t2); else { out.gain.cancelScheduledValues(t2); }
    out.gain.setTargetAtTime(0, t2, dur / 5);
    nodes.forEach(x => { try { x.stop(t2 + dur + 0.1); } catch (e) {} });
    return t2 + dur + 0.1;
  };
  return { nodes, n: nodes.length, out, setFreq, release };
}

/** Quartz crystal bowl: very pure, long sustain, weak upper modes. opts.rub -> rubbed */
export function crystalBowl(ctx, dest, f, t, o = {}) {
  if (o.rub) return rubBowl(ctx, dest, f, t, Object.assign({ ratios: GLASS_RATIOS, decay: o.decay || 40, wobble: 0.35, pressure: .4 }, o));
  return strikeBowl(ctx, dest, f, t, Object.assign({
    mallet: 'suede', ratios: GLASS_RATIOS, amps: [1, 0.12, 0.045, 0.02, 0.008],
    decay: o.decay || clamp(70 * Math.pow(260 / f, 0.4), 30, 90), beat: 0.35,   // кварц звенит долго: было 45·(260/f)^0,4 [15..60]
  }, o));
}

// ---------------------------------------------------------------- bells
/** Western church bell (minor-third bell) - Hibbert partial ratios. f = prime (exact). */
export function churchBell(ctx, dest, f, t, o = {}) {
  const v = o.velocity != null ? o.velocity : 0.9;
  const amps = [0.55, 0.5, 0.9, 0.12, 0.8, 0.22, 0.18, 0.35, 0.2, 0.1];
  const T0 = o.decay || clamp(40 * Math.pow(200 / f, 0.6), 10, 70); // hum T60
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.14 * (0.3 + 0.7 * v);
  out.connect(panTo(ctx, dest, o.pan || 0));
  const theta = rand(0, Math.PI), fc = f * 40 * (0.5 + v);
  let end = t;
  lim(CHURCH_RATIOS, o).forEach((r, i) => {
    const fk = r === 1 ? f : f * r * jit(1, 0.002);
    const t60 = Math.max(0.8, T0 * Math.pow(0.5 / r, 0.9)) * jit(1, .1);
    end = Math.max(end, modePair(ctx, out, t, fk, amps[i] * malletW(fk, fc) * jit(1, .1), t60, fk * rand(0.0005, 0.002), theta, i + 2, {}));
  });
  const clang = o.lite ? 2 : 8;
  for (let k = 0; k < clang; k++) mode(ctx, out, t, f * rand(4.5, 14), rand(0.03, 0.08) * v, rand(0.15, 0.6));
  contact(ctx, out, t, 0.12 * v, 9000, 0.002, 1500);
  return end;
}

/** Asian temple bell (bonsho-style): wooden log strike, strong low hum with slow beating, very long decay. */
export function templeBell(ctx, dest, f, t, o = {}) {
  const v = o.velocity != null ? o.velocity : 0.85;
  const ratios = lim(o.ratios || [1, 1.98, 2.62, 3.3, 4.12, 5.08, 6.2, 7.4], o);
  // моды 2,62 / 3,3 / 4,12 ярче (были 0,45 / 0,32 / 0,22): основной гул 70–140 Гц телефонный динамик не воспроизводит,
  // так бонсё слышнее на телефоне (+2 дБ в полосе выше 300 Гц) при почти той же общей громкости (+0,4 LU)
  const amps = o.amps || [1, 0.6, 0.6, 0.45, 0.3, 0.14, 0.08, 0.05];
  const T0 = o.decay || clamp(55 * Math.pow(120 / f, 0.4), 20, 80);
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.17 * (0.3 + 0.7 * v);
  out.connect(panTo(ctx, dest, o.pan || 0));
  const fc = f * 6 * (0.6 + 0.6 * v), theta = rand(0, Math.PI);
  let end = t;
  ratios.forEach((r, i) => {
    const fk = r === 1 ? f : f * r * jit(1, .002);
    const t60 = Math.max(1.5, T0 * Math.pow(1 / r, 1.0)) * jit(1, .1);
    end = Math.max(end, modePair(ctx, out, t, fk, amps[i] * malletW(fk, fc), t60, rand(0.3, 1.6) * Math.sqrt(r), theta, i + 2, { attack: 0.006 }));
  });
  contact(ctx, out, t, 0.25 * v, f * 5, 0.03, 0);
  mode(ctx, out, t, f * 0.5, 0.3 * v, 0.6, { attack: 0.004 }); // body thump
  return end;
}

/** Tuning fork: near-pure sine at exactly f + "clang" mode ~6.27x that dies within ~0.3 s */
export function tuningFork(ctx, dest, f, t, o = {}) {
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.3;
  out.connect(panTo(ctx, dest, o.pan || 0));
  const T = o.decay || 14;
  const end = mode(ctx, out, t, f, 1, T, { attack: 0.003 });
  mode(ctx, out, t, f * 2, 0.015, T * .3);
  mode(ctx, out, t, f * 6.27 * jit(1, .005), 0.25 * (o.velocity || .8), 0.35, { attack: 0.0008 });
  if (!o.lite) mode(ctx, out, t, f * 17.6 * jit(1, .01), 0.06, 0.08, { attack: 0.0005 });
  contact(ctx, out, t, 0.03, 6000, 0.002, 800);
  return end;
}

// ---------------------------------------------------------------- gongs
/* Гонг — тонкая металлическая пластина. Модель: (1) низкие моды пластины парами с биениями (основная — ровно f);
 * (2) «расцвет»: удар большой силы перекачивает энергию в высокие моды не сразу, а за 0,3–2,5 с — облако из
 * десятков высоких мод с задержанным нарастанием, его уровень ∝ силе² (нелинейность, как у настоящего гонга);
 * (3) мерцание — шум в трёх плывущих полосах, тоже ∝ силе²; (4) субгармоника f/2 — низкий гул, который у больших
 * гонгов нарастает после удара; (5) мягкая колотушка: фильтр мод + глухой контактный шум.
 * Типы: ветровой (плоский, яркий, много мерцания), там-там (тёмный, медленный сильный расцвет), планетарный
 * (ясная основная ровно в f + почти гармонические обертоны), чау (тон «съезжает» вниз после удара). */
export const GONG = {
  wind:   {ratios: PLATE_RATIOS, amps: [1, .8, .7, .55, .5, .35, .3, .25, .18], T0: 45, bloom: [0.3, 1.2], N: 34, rmax: 60, sh: 1, sub: .1, fc: 5, glide: -0.003, glideT: 1.2},
  tamtam: {ratios: [1, 1.52, 2.03, 2.48, 3.12, 3.6, 4.33, 5.1, 5.9], amps: [1, .85, .7, .6, .5, .4, .3, .22, .16], T0: 55, bloom: [0.8, 2.5], N: 40, rmax: 70, sh: .7, sub: .16, fc: 3.5, glide: 0, glideT: 1},
  planet: {ratios: [1, 2, 2.76, 3, 4.07, 5.2, 6.1, 7.3], amps: [1, .5, .3, .35, .22, .15, .1, .07], T0: 50, bloom: [0.3, 1.0], N: 22, rmax: 40, sh: .45, sub: .08, fc: 4.5, glide: 0, glideT: 1},
  chau:   {ratios: [1, 1.73, 2.33, 3.2, 3.91, 5.0, 6.3], amps: [1, .75, .6, .45, .35, .25, .15], T0: 42, bloom: [0.4, 1.4], N: 28, rmax: 50, sh: .8, sub: .06, fc: 5.5, glide: 0.03, glideT: 0.6},
};
/** Gong strike. opts: type, velocity 0..1, decay (T0 override), pan, lite, modes, density (bloom modes). → end time */
export function gong(ctx, dest, f, t, o = {}) {
  const v = o.velocity != null ? o.velocity : 0.8, type = GONG[o.type] ? o.type : 'wind', G = GONG[type];
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * 0.09 * (0.3 + 0.7 * v);
  out.connect(panTo(ctx, dest, o.pan || 0));
  const T0 = o.decay || G.T0, nl = v * v;
  const fc = f * G.fc * (0.5 + v), theta = o.theta != null ? o.theta : rand(0, Math.PI);
  let end = t;
  // (1) низкие моды пластины: основная — ровно f (пара расщеплена симметрично), у чау высота съезжает вниз к f
  lim(G.ratios, o).forEach((r, i) => {
    const fk = r === 1 ? f : f * r * jit(1, .006);
    const a = G.amps[i] * malletW(fk, fc) * jit(1, .12);
    const t60 = Math.max(2.5, T0 * Math.pow(1 / r, .45)) * (r === 1 ? 1 : jit(1, .12));
    const glide = G.glide ? G.glide * (G.glide > 0 ? v : 1) * (i < 4 ? 1 : .5) : 0;
    // у планетарного основная пара расщеплена едва-едва (0,02 %): он настроен в частоту, пик спектра — ровно f
    const split = type === 'planet' && r === 1 ? fk * 0.0002 : fk * rand(0.0008, 0.003);
    end = Math.max(end, modePair(ctx, out, t, fk, a, t60, split, theta, i + 2,
      { attack: 0.006 + 0.01 * (1 - v), glide, glideT: G.glideT }));
  });
  // (4) субгармоника: мягкий низкий гул, нарастает за ~1,5 с
  if (G.sub && nl > .1 && f / 2 > 20) mode(ctx, out, t, f / 2, G.sub * nl, T0 * .7, { rise: 1.5 });
  // (2) расцвет высоких мод — задержанное нарастание, уровень ∝ сила²; тихие удары (разогрев) его почти не дают
  if (nl > .05) {
    const N = o.lite ? 6 : (o.density || G.N);
    for (let k = 0; k < N; k++) {
      const r = 5 + Math.pow(Math.random(), 1.6) * G.rmax, fk = f * r;
      if (fk > 14000) continue;
      end = Math.max(end, mode(ctx, out, t, fk, nl * rand(0.05, 0.15) / Math.pow(r / 5, 0.5), rand(0.45, 0.85) * T0 * Math.pow(5 / r, 0.35),
        { rise: rand(G.bloom[0], G.bloom[1]) }));
    }
  }
  // (3) мерцание: шум в плывущих полосах 2–8 кГц
  if (!o.lite && nl > .1 && G.sh) {
    const n = track(ctx.createBufferSource()); n.buffer = noiseBuf(ctx); n.loop = true;
    const sh = ctx.createGain(), shT = T0 * 0.45;
    sh.gain.setValueAtTime(0, t); sh.gain.setTargetAtTime(0.022 * nl * G.sh, t + .1, (G.bloom[0] + G.bloom[1]) / 3);
    sh.gain.setTargetAtTime(0, t + G.bloom[1] + .5, shT / LN1000);
    [2200, 4300, 7600].forEach((fb) => {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.value = Math.min(fb, ctx.sampleRate * .4);
      const l = track(ctx.createOscillator()), lg = ctx.createGain(); l.frequency.value = rand(0.07, 0.25); lg.gain.value = Math.min(fb, ctx.sampleRate * .4) * 0.15;
      l.connect(lg); lg.connect(bp.frequency); l.start(t); l.stop(t + shT);
      n.connect(bp); bp.connect(sh);
    });
    sh.connect(out); n.start(t, rand(0, 2)); n.stop(t + shT);
  }
  // (5) мягкая колотушка: глухой «тук»
  contact(ctx, out, t, 0.12 * v, f * 4, 0.025, 0);
  return end;
}

/** Разогрев (классический приём гонговой медитации): серия мягких ударов колотушкой с нарастанием, в конце —
 *  обычный удар силой v. → [{dt, v}] от начала разогрева; последний элемент — основной удар.
 *  rnd — генератор случайных чисел (для тестов можно подставить свой). */
export function gongRollPlan(v = 0.75, rnd = Math.random) {
  const n = 7 + Math.floor(rnd() * 5), plan = [];
  let dt = 0;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);                                   // 0 → 1: громче и чаще
    plan.push({dt, v: 0.1 + 0.28 * x * x + 0.03 * rnd()});
    dt += 0.95 - 0.45 * x + 0.1 * rnd();
  }
  plan.push({dt: dt + 0.3, v});
  return plan;
}
/** Разогрев живым синтезом (если готовых буферов нет): тихие удары — облегчённые. → end */
export function gongRoll(ctx, dest, f, t, o = {}) {
  const plan = o.plan || gongRollPlan(o.velocity != null ? o.velocity : 0.75);
  let end = t;
  plan.forEach((h, i) => {
    const main = i === plan.length - 1;
    end = Math.max(end, gong(ctx, dest, f, t + h.dt, {...o, velocity: h.v, lite: o.lite || !main, modes: main ? o.modes : 4}));
  });
  return end;
}

// ---------------------------------------------------------------- chimes
export const SCALES = {
  pentatonic: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2],
  // Аккорды Koshi (8 трубок, ноты производителя), чистый строй от тоники = основной частоты:
  // Terra G C E F G C E G — до мажор с квинтой внизу; Aqua A D F G A D F A — ре минор с квинтой внизу;
  // Aria A C E A B C E B — ля минор с ноной; Ignis G B D G B D G A — соль мажор с ноной
  terra: [3 / 4, 1, 5 / 4, 4 / 3, 3 / 2, 2, 5 / 2, 3],
  aqua:  [3 / 4, 1, 6 / 5, 4 / 3, 3 / 2, 2, 12 / 5, 3],
  aria:  [1, 6 / 5, 3 / 2, 2, 9 / 4, 12 / 5, 3, 9 / 2],
  ignis: [1, 5 / 4, 3 / 2, 2, 5 / 2, 3, 4, 9 / 2],
};
export const CHIME_GAIN = { koshi: 0.14, zaphir: 0.2, metal: 0.13 };

/** One tube/rod hit. kind: 'metal' (aluminium tube) | 'koshi' (rods in bamboo resonator) | 'zaphir' */
export function chimeHit(ctx, dest, f, t, v, kind, o = {}) {
  const K = {
    // metal: T60 ≤ 9,5 с — хвост до −60 дБ помещается в буфер банка (10 с)
    metal:  { t60: Math.min(9.5, 9 * Math.pow(800 / f, 0.5)), amps: [1, .55, .25, .1, .04], fc: 14000, noise: .05, hp: 2000, split: .004 },
    koshi:  { t60: 4.5, amps: [1, .25, .07, .02, 0], fc: 5000, noise: .02, hp: 800, split: .002 },
    zaphir: { t60: 6.5, amps: [1, .45, .18, .07, .02], fc: 8000, noise: .03, hp: 1500, split: .003 },
  }[kind] || {};
  const pos = Math.random();
  let end = t;
  lim(TUBE_RATIOS, o).forEach((r, i) => {
    const fk = f * r; if (!K.amps[i]) return;
    const shape = 0.35 + 0.65 * Math.abs(Math.sin((i + 1) * Math.PI * (0.2 + 0.6 * pos)));
    const a = K.amps[i] * shape * malletW(fk, K.fc) * v;
    end = Math.max(end, modePair(ctx, dest, t, fk, a, Math.max(.3, K.t60 * Math.pow(1 / r, .7)) * jit(1, .15), fk * rand(.0005, K.split), rand(0, Math.PI), 1, { attack: kind === 'koshi' ? 0.004 : 0.0008 }));
  });
  contact(ctx, dest, t, K.noise * v, 9000, 0.0015, K.hp);
  return end;
}

/** Wind chimes: Poisson-distributed strikes with gusts (used by the offline tests). */
export function windChimes(ctx, dest, f, t, o = {}) {
  const dur = o.duration || 10, wind = o.wind != null ? o.wind : 0.5, kind = o.kind || 'metal';
  const sc = Array.isArray(o.scale) ? o.scale : SCALES[o.scale || (kind === 'metal' ? 'pentatonic' : 'aria')];
  const out = ctx.createGain(); out.gain.value = (o.gain || 1) * (CHIME_GAIN[kind] || 0.13);
  out.connect(dest);
  const tubes = sc.map((r, i) => ({ f: r === 1 ? f : f * r * jit(1, .002), pan: -0.8 + 1.6 * (i / Math.max(1, sc.length - 1)) + rand(-.1, .1) }));
  const outs = tubes.map(tb => panTo(ctx, out, tb.pan));
  const gustP = rand(3, 6), gustPh = rand(0, 6.28);
  let tt = t + rand(0, 0.2), last = -1, end = t;
  while (tt < t + dur) {
    const gust = 0.5 + 0.5 * Math.sin(6.283 * (tt - t) / gustP + gustPh);
    const rate = 0.4 + wind * (1 + 5 * gust) * (kind === 'koshi' ? 1.5 : 1);
    let i = Math.floor(Math.random() * tubes.length);
    if (i === last && Math.random() < .6) i = (i + 1 + Math.floor(Math.random() * (tubes.length - 1))) % tubes.length;
    last = i;
    const vel = clamp(rand(0.25, 0.75) + 0.3 * gust * wind, 0.1, 1);
    end = Math.max(end, chimeHit(ctx, outs[i], tubes[i].f, tt, vel, kind, o));
    if (Math.random() < .2) chimeHit(ctx, outs[i], tubes[i].f, tt + rand(.03, .09), vel * .35, kind, o);
    tt += -Math.log(1 - Math.random()) / rate;
  }
  return end;
}

/** Octave folding: same pitch class, exact ratio 2^n */
export const fold = (f, lo, hi) => { if (!(f > 0) || !Number.isFinite(f)) return lo; while (f > hi) f /= 2; while (f < lo) f *= 2; return f; };

export const tables = { BOWL_RATIOS, GLASS_RATIOS, TUBE_RATIOS, CHURCH_RATIOS, PLATE_RATIOS };
