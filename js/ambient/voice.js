/* Резонанс 2.0 — семейство voice: голоса без слов, настроенные на текущий тон. Всё синтезируется на месте.
 *
 * Модель «источник — фильтр» (как у Клатта):
 *   источник  — OscillatorNode с PeriodicWave «голосовой щели» (гармоники с наклоном −6…−8 дБ/окт), дрожание высоты
 *               (jitter: шум ниже ~30 Гц → detune), медленный дрейф и вибрато, «придыхание» (шум выше 1,8 кГц);
 *   тракт     — каскад из четырёх резонаторов (BiquadFilter lowpass с добротностью = F/BW, в дБ) + носовой «нуль»
 *               (peaking с отрицательным усилением). В каскаде относительные уровни формант получаются сами,
 *               как в настоящем тракте; гласная меняется автоматизацией частот и добротностей (A → O → U → M).
 *   Каргыраа  — удвоение периода: генератор на f/2 с чётными гармониками (= обычный голос на f) + второй, синхронный,
 *               с нечётными (субгармоники), его громкость = глубина «рыка».
 *   Сыгыт     — узкий пик (Q ≈ 30) на одной из гармоник основы, медленно переходит между гармониками.
 *
 * События (циклы «А-У-М», вдохи, слоги, смены гласной) — только автоматизация параметров, расписанная наперёд
 * (H с) таймером раз в 2 с. Новых узлов во время звучания не создаётся: число узлов постоянно.
 * Высота: setBase(hz) переносит тон приложения октавами в удобный для голоса диапазон (RANGE). */

export const FAMILY = 'voice';
export const WORKLET = './worklets/voice.js';
export const DEFAULT_BASE = 136.1;
/** Диапазоны основного тона голосов [lo, hi): тон приложения переносится сюда октавами */
export const RANGE = {om:[95, 190], monks:[62, 124], choir:[110, 220], hum:[95, 190]};
const H = 30;            // секунд автоматизации наперёд (экран погашен — таймеры редки)
const TICK_MS = 10000;   // 2.0.1: раз в 10 с (наперёд расписано H = 30 с); на паузе контекста — не будим вовсе

/** Перенос октавами в [lo, hi); неверная частота → 136,1 Гц */
export function fold(hz, lo, hi) {
  let f = +hz;
  if (!Number.isFinite(f) || f < 16 || f > 20000) f = DEFAULT_BASE;
  while (f >= hi) f /= 2;
  while (f < lo) f *= 2;
  return f;
}
const cents = c => Math.pow(2, c / 1200);
function prng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ гласные
// Частоты/полосы/уровни формант F1–F3 — Csound, Appendix D (bass, tenor, alto); a — уровень пика относительно F1, дБ
// (у bass a/u, tenor a, alto a поправлено на 4–10 дБ: соседние пики каскада поднимают/срезают друг друга — сверено замером).
// lp — «губы»: общий срез сверху (у «м» рот закрыт), z/zf — носовой нуль (антирезонанс) у «м».
const VW = {
  bass:  {a:{f:[600, 1040, 2250], b:[60, 70, 110], a:[0, -3, -5], lp:4200}, o:{f:[400, 750, 2400], b:[40, 80, 100], a:[0, -11, -21], lp:3300},
          u:{f:[350, 600, 2400], b:[40, 80, 100], a:[0, -30, -40], lp:2600},
          m:{f:[265, 1050, 2200], b:[70, 200, 260], a:[0, -27, -30], lp:900, z:-14, zf:1300}},
  tenor: {a:{f:[650, 1080, 2650], b:[80, 90, 120], a:[0, -11, -7], lp:4600}, o:{f:[400, 800, 2600], b:[70, 80, 100], a:[0, -10, -12], lp:3600},
          u:{f:[350, 600, 2700], b:[40, 60, 100], a:[0, -20, -17], lp:3000}},
  alto:  {a:{f:[800, 1150, 2800], b:[80, 90, 120], a:[0, 1, -20], lp:5000}, o:{f:[450, 800, 2830], b:[70, 80, 100], a:[0, -9, -16], lp:4000},
          u:{f:[325, 700, 2530], b:[50, 60, 170], a:[0, -12, -30], lp:3200}}
};
const lerp = (x, y, k) => x + (y - x) * k;
const mix = (v1, v2, x) => ({f:v1.f.map((f, i) => lerp(f, v2.f[i], x)), b:v1.b.map((b, i) => lerp(b, v2.b[i], x)), a:v1.a.map((a, i) => lerp(a, v2.a[i], x)),
  lp:Math.exp(lerp(Math.log(v1.lp), Math.log(v2.lp), x)), z:lerp(v1.z || 0, v2.z || 0, x), zf:lerp(v1.zf || 1300, v2.zf || 1300, x)});

const G1 = 18;   // выраженность F1 над «полом» источника, дБ
const lpDb = (f, fc) => { const r = f / fc; return -10 * Math.log10((1 - r * r) ** 2 + 2 * r * r); };   // 2-й порядок, Q = 1/√2
/** k-rate: коэффициенты фильтров раз в блок (2,9 мс) — вдвое дешевле при автоматизации; ступеньки не слышны
 *  (разница с a-rate выше 4 кГц — ниже −80 дБ, см. docs/sounds-voice.md) */
export const TUNE = {kRate:true};
const kr = p => { if (TUNE.kRate) try { p.automationRate = 'k-rate'; } catch (e) {} return p; };
/** Тракт: F1–F3 — пиковые фильтры (peaking) каскадом, носовой нуль, «губы» (lowpass). Усиление пиков подобрано так,
 *  чтобы на выходе уровни формант были как в таблице при наклоне источника tilt. */
function tract(ctx, nodes, tilt, noZ) {   // noZ — без носового нуля (гласные без «м» или облегчённый режим)
  const mk = type => { const b = ctx.createBiquadFilter(); b.type = type; [b.frequency, b.Q, b.gain, b.detune].forEach(kr); nodes.push(b); return b; };
  const r = [mk('peaking'), mk('peaking'), mk('peaking')], z = noZ ? null : mk('peaking'), lp = mk('lowpass');
  [...r, z, lp].filter(Boolean).reduce((x, y) => (x.connect(y), y));
  lp.Q.value = 0; if (z) { z.Q.value = 1.4; z.gain.value = 0; }
  return {inp:r[0], out:lp, r, z, lp, tilt};
}
/** Гласная v (k — длина тракта, bw — расширение полос), плавно с постоянной tau; tau 0 — сразу */
function vowel(B, v, t, tau, k = 1, bw = 1.6) {
  const set = (p, x) => tau > 0 ? p.setTargetAtTime(x, t, tau) : p.setValueAtTime(x, t);
  const F1 = v.f[0] * k, lp = v.lp * k;
  B.r.forEach((rz, i) => {
    const f = v.f[i] * k, g = i ? v.a[i] + G1 + 6.02 * B.tilt * Math.log2(f / F1) - lpDb(f, lp) + lpDb(F1, lp) : G1;
    set(rz.frequency, f); set(rz.Q, Math.max(.7, f / (v.b[i] * bw))); set(rz.gain, Math.max(-12, Math.min(36, g)));
  });
  set(B.lp.frequency, lp);
  if (B.z) { set(B.z.gain, v.z || 0); set(B.z.frequency, (v.zf || 1300) * k); }
}

// ------------------------------------------------------------------ источник
const WAVES = new WeakMap();
/** PeriodicWave голосовой щели. tilt — показатель спада гармоник (1 ≈ −6 дБ/окт); par: 0 — все гармоники на f;
 *  на f/2: 2 — только чётные (= обычный голос), 1 — только нечётные (субгармоники каргыраа), 3 — все, нечётные × sub;
 *  ph — разброс фаз 0…1 (0 — когерентный импульс) */
function glottal(ctx, tilt, par = 0, ph = 0, seed = 7, sub = .3) {
  let c = WAVES.get(ctx); if (!c) WAVES.set(ctx, c = new Map());
  const key = [tilt, par, ph, seed, sub].join('|');
  if (c.has(key)) return c.get(key);
  const R = prng(seed), N = par ? 160 : 80, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
  for (let k = 1; k <= N; k++) {
    const odd = k % 2 === 1;
    if (par === 2 && odd) continue;
    if (par === 1 && !odd) continue;
    const n = par ? k / 2 : k;                                    // номер гармоники в единицах f
    let a = Math.pow(Math.max(n, 1), -tilt) * (1 + (R() - .5) * .25);   // ±1 дБ неровности
    if (par && odd) a *= n < 1 ? .8 : 1;                          // субгармоника f/2 — не громче основного тона
    if (par === 3 && odd) a *= sub;
    const p = ph * (R() * 2 - 1) * Math.PI;
    re[k] = a * Math.sin(p); im[k] = a * Math.cos(p);
  }
  const w = ctx.createPeriodicWave(re, im, {disableNormalization:true});
  c.set(key, w); return w;
}
const NB = new WeakMap();
function noiseBuf(ctx) {
  let b = NB.get(ctx);
  if (!b) { const len = Math.floor(ctx.sampleRate * 3.3); b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    let s = 0x2545F491, p = 0; for (let i = 0; i < len; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const x = (s >>> 0) * 4.656612873e-10 - 1; d[i] = (x - p) * .5; p = x; }
    NB.set(ctx, b); }
  return b;
}
/** «Живость» голосов: придыхание (asp — уровни) и модуляция высоты (mods — {jit, vib, vibHz}, центы).
 *  AudioWorklet — один узел на звук. Запасной путь (o.worklet === false или модуль не загружен): придыхание —
 *  сумма двух проигрываний 3,3-с буфера на несоизмеримых скоростях (не «голая» петля), вибрато — LFO, без jitter.
 *  → {asp(i), mod(j)}: [node, outputIndex] | null */
function life(ctx, o, R, t0, nodes, asp, mods) {
  if (o.worklet !== false && typeof AudioWorkletNode !== 'undefined' && asp.length + mods.length) {
    try {
      const w = new AudioWorkletNode(ctx, 'rez-voice-noise', {numberOfInputs:0, numberOfOutputs:asp.length + mods.length,
        outputChannelCount:Array(asp.length + mods.length).fill(1), processorOptions:{seed:(R() * 4294967295) >>> 0, asp, mods}});
      nodes.push(w);
      return {asp:i => [w, i], mod:j => [w, asp.length + j]};
    } catch (e) { /* модуль не загружен → запасной путь */ }
  }
  const b = noiseBuf(ctx);
  return {
    asp(i) {
      const g = ctx.createGain(); g.gain.value = asp[i] * Math.SQRT1_2; nodes.push(g);
      for (const r of [1 + .031 * i, .8909 * (1 + .017 * i)]) {
        const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = r; s.connect(g);
        s.start(t0, R() * b.duration); nodes.push(s);
      }
      return [g, 0];
    },
    mod(j) {   // без шума: вибрато + медленное «плавание» из двух LFO с несоизмеримыми частотами
      const m = mods[j], g = ctx.createGain(); nodes.push(g);
      const add = (hz, depth) => { const L = ctx.createOscillator(), lg = ctx.createGain(); L.frequency.value = hz; lg.gain.value = depth;
        L.connect(lg); lg.connect(g); L.start(t0); nodes.push(L, lg); };
      if (m.vib) add(m.vibHz || 5, m.vib);
      const wob = m.wob != null ? m.wob : 5; if (wob) { add(.7 + R() * .6, wob); add(1.9 + R() * 1.1, wob * .6); }
      return [g, 0];
    }
  };
}
/** Голос-источник: генератор(ы) → env (GainNode); придыхание и модуляция высоты — из life() */
function source(ctx, nodes, t0, {f, wave, waveB, bAmt = 0, asp, mod}) {
  const env = ctx.createGain(); env.gain.value = 0; nodes.push(env);
  const osc = []; let bg = null;
  const A = ctx.createOscillator(); A.setPeriodicWave(wave); osc.push(A); A.connect(env);
  if (waveB) { const B = ctx.createOscillator(); B.setPeriodicWave(waveB); osc.push(B);
    bg = ctx.createGain(); bg.gain.value = bAmt; B.connect(bg); bg.connect(env); nodes.push(bg); }
  for (const x of osc) { kr(x.frequency); kr(x.detune); x.frequency.value = f; x.start(t0); nodes.push(x);
    if (mod) mod[0].connect(x.detune, mod[1]); }
  if (asp) asp[0].connect(env, asp[1]);
  return {env, osc, bg};
}
function panner(ctx, p, nodes) { const n = ctx.createStereoPanner(); n.pan.value = p; nodes.push(n); return n; }
/** Скромные ранние отражения: 2 отвода — левый и правый (через ChannelMerger, без панорамы) */
function early(ctx, inp, dest, nodes, taps) {
  const m = ctx.createChannelMerger(2); m.connect(dest); nodes.push(m);
  taps.forEach(([dt, g], i) => { const d = ctx.createDelay(.2); d.delayTime.value = dt; const gg = ctx.createGain(); gg.gain.value = g;
    inp.connect(d); d.connect(gg); gg.connect(m, 0, i % 2); nodes.push(d, gg); });
}
const retuneAll = (voices, f, t, tau) => { for (const v of voices) for (const x of v.s.osc) { x.frequency.cancelScheduledValues(t); x.frequency.setTargetAtTime(f * v.ratio / (v.kar ? 2 : 1), t, tau); } };

// ------------------------------------------------------------------ общий каркас голоса
function frame(ctx, out, o, name, level, build) {
  const nodes = [], t0 = ctx.currentTime + .02, R = prng((Math.random() * 4294967295) >>> 0);
  const offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  const st = {live:o.live !== false, lite:!!o.lite, f:fold(o.base, ...RANGE[name]), stopped:false};
  const lv = typeof level === 'function' ? level(st) : level;
  const outG = ctx.createGain(); outG.gain.setValueAtTime(0, t0); outG.gain.linearRampToValueAtTime(lv, t0 + 2.4);
  outG.connect(out); nodes.push(outG);
  const S = build({ctx, o, st, R, t0, nodes, outG});   // → {tracks:[{next, step(t)->next, reset?(t)}], retune(f, t)}
  const tick = () => {
    if (st.stopped) return;
    const until = (offline ? ctx.length / ctx.sampleRate + 1 : ctx.currentTime + H);
    for (const tr of S.tracks) { let n = 0; while (tr.next < until && n++ < 400) tr.next = tr.step(tr.next); }
  };
  tick();
  // таймер — только пока контекст звучит: пауза (suspend) его снимает, продолжение — ставит снова
  let timer = 0;
  const arm = () => { if (!offline && !timer && !st.stopped && ctx.state === 'running') timer = setInterval(tick, TICK_MS); };
  const disarm = () => { if (timer) { clearInterval(timer); timer = 0; } };
  const onState = () => { if (ctx.state === 'running') { tick(); arm(); } else disarm(); };
  if (!offline && ctx.addEventListener) ctx.addEventListener('statechange', onState);
  arm();
  let endAt = 0;
  const V = {
    nodes, freed:false, base:st.f,
    setLive(on, t = ctx.currentTime) { st.live = !!on; for (const tr of S.tracks) if (tr.reset) tr.reset(Math.max(t, ctx.currentTime)); tick(); },
    setBase(hz, t = ctx.currentTime) {
      t = Math.max(t, ctx.currentTime); const f = fold(hz, ...RANGE[name]); if (Math.abs(f / st.f - 1) < 1e-6) return;
      st.f = f; V.base = f; S.retune(f, t); for (const tr of S.tracks) if (tr.reset) tr.reset(t); tick();
    },
    stop(t = ctx.currentTime) {
      if (endAt) return endAt;
      t = Math.max(t, ctx.currentTime); st.stopped = true; disarm(); if (!offline && ctx.removeEventListener) ctx.removeEventListener('statechange', onState);
      const g = outG.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
      g.linearRampToValueAtTime(0, t + 1.6);
      endAt = t + 1.7;
      const src = nodes.filter(n => n.stop);
      let left = src.length;
      const free = () => { if (V.freed) return; V.freed = true;
        for (const n of nodes) { try { n.disconnect(); } catch (e) {} if (n.port) { try { n.port.postMessage(0); } catch (e) {} } } };
      for (const s of src) { s.onended = () => { if (--left <= 0) free(); }; try { s.stop(endAt); } catch (e) { left--; } }
      if (!src.length) free();
      return endAt;
    }
  };
  return V;
}

// ------------------------------------------------------------------ Ом: циклы «А-У-М»; ведущий голос и пара — вразнобой
function makeOm(ctx, out, o) {
  return frame(ctx, out, o, 'om', st => st.lite ? .054 : .049, ({ctx, st, R, t0, nodes, outG}) => {
    const nV = st.lite ? 2 : 3;
    const L = life(ctx, o, R, t0, nodes, Array(nV).fill(.022), Array.from({length:nV}, () => ({jit:4, vib:4 + R() * 3, vibHz:4.6 + R() * 1.2})));
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(outG); nodes.push(bus);
    if (!st.lite) early(ctx, bus, outG, nodes, [[.029, .2], [.047, .17]]);
    const wave = glottal(ctx, 1.12, 0, .15, 11);
    // два тракта: ведущий (голос 0) и пара (голоса 1–2 поют «вместе», вступают и снимают чуть вразнобой)
    const groups = [{B:tract(ctx, nodes, 1.12, st.lite), k:1, v:[], pan:.12}, {B:tract(ctx, nodes, 1.12, st.lite), k:1.03, v:[], pan:-.22}];
    groups.forEach(g => { const p = panner(ctx, g.pan, nodes); g.B.out.connect(p); p.connect(bus); vowel(g.B, VW.bass.a, t0, 0, g.k); });
    const voices = [];
    for (let i = 0; i < nV; i++) {
      const ratio = i === 2 && st.f >= 120 ? .5 : cents([0, 7, -6][i]);
      const s = source(ctx, nodes, t0, {f:st.f * ratio, wave, asp:L.asp(i), mod:L.mod(i)});
      const g = groups[i ? 1 : 0]; s.env.connect(g.B.inp);
      const v = {s, ratio, lvl:[1, .8, ratio < .8 ? .85 : .7][i]}; voices.push(v); g.v.push(v);
    }
    const M = mix(VW.bass.m, VW.bass.u, .15);
    const tracks = groups.map((G, gi) => ({next:t0 + .3 + (gi ? 3 + R() * 3 : 0), step(T) {
      const live = st.live, D = live ? 8 + R() * 6 : 11, gap = live ? 1.8 + R() * 2.2 : 3, k = G.k * (live ? 1 + (R() - .5) * .03 : 1);
      const t1 = T + D * (.13 + .05 * R()), t2 = T + D * (.25 + .05 * R()), t3 = T + D * (.40 + .08 * R()), tr = T + D - .7;
      vowel(G.B, VW.bass.a, T - .05, .01, k);
      vowel(G.B, mix(VW.bass.a, VW.bass.o, .9), t1, .28, k);
      vowel(G.B, mix(VW.bass.o, VW.bass.u, .7), t2, .25, k);
      vowel(G.B, M, t3, .11, k);
      G.v.forEach((v, j) => {
        const e = v.s.env.gain, pk = v.lvl * (live ? .85 + R() * .3 : 1), mPk = pk * 1.25;
        const on = T + (j ? .1 + R() * .45 : 0), off = tr + (j ? (R() - .6) * .7 : 0);
        e.setValueAtTime(0, on); e.setTargetAtTime(pk, on, .09);
        e.setTargetAtTime(mPk, t3, .15);
        for (let t = on + .8; t < off - .6; t += .5 + R() * .7) {     // мерцание громкости (shimmer)
          const base = t < t3 ? pk : mPk * (1 - .3 * (t - t3) / (off - t3));
          e.setTargetAtTime(base * (1 + (R() - .5) * .14), t, .2);
        }
        e.setTargetAtTime(0, off, .2);
        const d0 = live ? (R() - .5) * 10 : 0;
        for (const x of v.s.osc) { const d = x.detune; d.setValueAtTime(-30 - R() * 20, on); d.setTargetAtTime(d0, on, .1);
          d.setTargetAtTime(d0 + (R() - .5) * 6, T + D * .45, 1.2); d.setTargetAtTime(d0 - 10 - R() * 8, off - 1, .7); }
      });
      return T + D + gap;
    }}));
    return {tracks, retune(f, t) { retuneAll(voices, f, t, .5); }};
  });
}

// ------------------------------------------------------------------ Гул монахов: низкий дрон + каргыраа + сыгыт
function makeMonks(ctx, out, o) {
  return frame(ctx, out, o, 'monks', st => st.lite ? .048 : .041, ({ctx, st, R, t0, nodes, outG}) => {
    const nV = st.lite ? 3 : 4;
    const L = life(ctx, o, R, t0, nodes, [.02], Array.from({length:nV}, () => ({jit:3, vib:0})));   // придыхание — одно на унисон (гул не смолкает)
    // унисон в моно (тракт и сыгыт считают один канал — вдвое дешевле), ширину дают ранние отражения и пространство приложения
    const art = ctx.createGain(); art.gain.value = 1; art.channelCount = 1; art.channelCountMode = 'explicit'; nodes.push(art);   // общая артикуляция (слоги)
    const B = tract(ctx, nodes, .95, st.lite); art.connect(B.inp);
    { const [nd, k] = L.asp(0); nd.connect(art, k); }
    const sy = ctx.createBiquadFilter(); sy.type = 'peaking'; [sy.frequency, sy.Q, sy.gain, sy.detune].forEach(kr);
    sy.Q.value = 30; sy.gain.value = 0; sy.frequency.value = st.f * 10; nodes.push(sy);
    B.out.connect(sy); sy.connect(outG);
    early(ctx, sy, outG, nodes, [[.037, .22], [.059, .2]]);
    vowel(B, VW.bass.o, t0, 0, .97);
    const wA = glottal(ctx, .95, 2, 0, 21), wB = glottal(ctx, .95, 1, 0, 22), wK = glottal(ctx, .95, 3, 0, 24, .3), w0 = glottal(ctx, .95, 0, 0, 23);
    const voices = [];
    for (let i = 0; i < nV; i++) {
      // голос 0 — каргыраа с меняющейся глубиной (2 генератора), 1 — с постоянной (одна волна), 2–3 — обычные
      const kar = i < 2, ratio = cents([0, 6, -5, 10][i]);
      const s = source(ctx, nodes, t0, {f:st.f * ratio / (kar ? 2 : 1), wave:i === 0 ? wA : i === 1 ? wK : w0, waveB:i === 0 ? wB : null, bAmt:.45,
        mod:L.mod(i)});
      s.env.connect(art);
      const lv = [1, .85, .8, .6][i]; s.env.gain.setValueAtTime(0, t0); s.env.gain.setTargetAtTime(lv, t0 + i * .4, .6);
      voices.push({s, kar, ratio, lv});
    }
    const tracks = [];
    // вдохи по кругу: не больше одного голоса молчит одновременно — гул не прерывается
    let who = 0;
    tracks.push({next:t0 + 6 + R() * 3, step(T) {
      const v = voices[who % nV]; who += 1 + (R() < .3 ? 1 : 0);
      const gap = 1.3 + R() * 1.0, e = v.s.env.gain;
      e.setTargetAtTime(0, T, .12); e.setTargetAtTime(v.lv * (.9 + R() * .2), T + gap, .3);
      for (const x of v.s.osc) { const d = x.detune; d.setTargetAtTime(-25, T + gap - .05, .02); d.setTargetAtTime((R() - .5) * 8, T + gap + .05, .25); }
      return T + gap + 2.2 + R() * 3.5;
    }});
    // слоги без слов: смена гласной + лёгкий провал громкости у всех (в унисон, как поют монахи)
    const SYL = [VW.bass.o, VW.bass.u, mix(VW.bass.o, VW.bass.a, .35), mix(VW.bass.u, VW.bass.o, .5), mix(VW.bass.m, VW.bass.u, .3)];
    tracks.push({next:t0 + 2, step(T) {
      if (!st.live) { vowel(B, VW.bass.o, T, .5, .97); return T + 8; }
      const v = SYL[R() < .1 ? 4 : Math.floor(R() * 4)], g = art.gain;
      vowel(B, v, T, .09, .95 + R() * .05);
      g.setTargetAtTime(.72 + R() * .12, T - .06, .05); g.setTargetAtTime(1, T + .08, .12);
      return T + 1.6 + R() * 1.9;
    }});
    // глубина каргыраа и медленный дрейф высоты
    tracks.push({next:t0, step(T) {
      for (const v of voices) {
        if (v.s.bg) v.s.bg.gain.setTargetAtTime(st.live ? .2 + R() * .5 : .4, T, 1.6);
        for (const x of v.s.osc) x.detune.setTargetAtTime(st.live ? (R() - .5) * 8 : 0, T + R() * 2, 2);
      }
      return T + 4 + R() * 5;
    }, reset(t) { this.next = t; }});
    // сыгыт: усиленная гармоника основы в полосе 650–1600 Гц, переходы по соседним гармоникам
    let h = 0;
    tracks.push({next:t0 + 3, step(T) {
      const f = st.f, lo = Math.ceil(650 / f), hi = Math.floor(1600 / f);
      if (!st.live) { h = Math.min(hi, Math.max(lo, h || Math.round((lo + hi) / 2))); sy.frequency.setTargetAtTime(h * f, T, .4); sy.gain.setTargetAtTime(9, T, 1.5); return T + 20; }
      h = h && R() < .7 ? Math.min(hi, Math.max(lo, h + (R() < .5 ? -1 : 1) * (R() < .7 ? 1 : 2))) : lo + Math.floor(R() * (hi - lo + 1));
      sy.frequency.setTargetAtTime(h * f, T, .3 + R() * .5);
      sy.gain.setTargetAtTime(R() < .25 ? 2 : 8 + R() * 8, T, .8 + R());
      return T + 3.5 + R() * 6.5;
    }, reset(t) { sy.frequency.cancelScheduledValues(t); sy.gain.cancelScheduledValues(t); this.next = t; }});
    return {tracks, retune(f, t) { retuneAll(voices, f, t, .5); }};
  });
}

// ------------------------------------------------------------------ Хор: «а-а / о-о / у-у», 5–8 голосов, аккорд на тоне
export const CHOIR = {third:false};   // большая терция выключена (только тоника, квинта, октава)
function makeChoir(ctx, out, o) {
  return frame(ctx, out, o, 'choir', st => st.lite ? .077 : .053, ({ctx, st, R, t0, nodes, outG}) => {
    const parts = st.lite ? [[1, 0], [1, 0], [1.5, 0], [2, 1], [2, 1]]
      : [[1, 0], [1, 0], [1, 0], [1.5, 0], [1.5, 0], [2, 1], [2, 1], [2, 1]];
    if (CHOIR.third) parts.push([1.25, 0]);
    const L = life(ctx, o, R, t0, nodes, [.03], parts.map(() => ({jit:2.5, vib:10 + R() * 12, vibHz:4.4 + R() * 1.6})));
    const male = tract(ctx, nodes, 1.25, true), fem = tract(ctx, nodes, 1.35, true);   // у хора нет «м»
    const pm = panner(ctx, -.3, nodes), pf = panner(ctx, .3, nodes);
    male.out.connect(pm); fem.out.connect(pf); pm.connect(outG); pf.connect(outG);
    vowel(male, VW.tenor.a, t0, 0, 1, 2); vowel(fem, VW.alto.a, t0, 0, 1, 2);
    { const [nd, k] = L.asp(0); nd.connect(male.inp, k); nd.connect(fem.inp, k); }   // придыхание хора — общее
    const voices = parts.map(([r, fe], i) => {
      const ratio = r * cents((R() - .5) * 24), wave = glottal(ctx, fe ? 1.35 : 1.25, 0, 1, 31 + i);
      const s = source(ctx, nodes, t0, {f:st.f * ratio, wave, mod:L.mod(i)});
      s.env.connect(fe ? fem.inp : male.inp);
      const lv = (fe ? .6 : .7) * (.8 + R() * .4);
      s.env.gain.setValueAtTime(0, t0); s.env.gain.setTargetAtTime(lv, t0 + R() * 1.5, 1.2 + R() * 1.2);   // мягкая атака
      return {s, ratio, lv};
    });
    const tracks = [];
    let who = Math.floor(R() * voices.length);
    tracks.push({next:t0 + 7, step(T) {    // дыхание по кругу: аккорд не прерывается
      const v = voices[who++ % voices.length], gap = .7 + R() * .8, e = v.s.env.gain;
      e.setTargetAtTime(0, T, .25); e.setTargetAtTime(v.lv * (.85 + R() * .3), T + gap, .5);
      return T + 2 + R() * 2.6;
    }});
    tracks.push({next:t0, step(T) {        // медленный дрейф строя каждого голоса
      for (const v of voices) for (const x of v.s.osc) x.detune.setTargetAtTime(st.live ? (R() - .5) * 14 : 0, T + R() * 3, 2.5);
      return T + 3 + R() * 4;
    }, reset(t) { this.next = t; }});
    const VM = [VW.tenor.a, VW.tenor.o, VW.tenor.u, mix(VW.tenor.a, VW.tenor.o, .5)], VF = [VW.alto.a, VW.alto.o, VW.alto.u, mix(VW.alto.a, VW.alto.o, .5)];
    tracks.push({next:t0 + 10, step(T) {   // гласная хора: а-а → о-о → у-у, медленно
      if (!st.live) { vowel(male, VM[0], T, 2, 1, 2); vowel(fem, VF[0], T, 2, 1, 2); return T + 30; }
      const cur = R() < .45 ? 0 : 1 + Math.floor(R() * 3), tau = 2.5 + R() * 3;
      vowel(male, VM[cur], T, tau, 1, 2); vowel(fem, VF[cur], T + R() * 1.5, tau, 1, 2);
      return T + 12 + R() * 18;
    }, reset(t) { this.next = t; }});
    return {tracks, retune(f, t) { retuneAll(voices, f, t, .8); }};
  });
}

// ------------------------------------------------------------------ Гудение: «м-м-м» на выдохе 5–6 с, вдох 3–4 с тишины
function makeHum(ctx, out, o) {
  return frame(ctx, out, o, 'hum', .046, ({ctx, st, R, t0, nodes, outG}) => {
    const nV = 2;
    const L = life(ctx, o, R, t0, nodes, st.lite ? [] : [.008], [{jit:4, vib:0}, {jit:5, vib:0}]);
    const B = tract(ctx, nodes, 1.2, false); B.out.connect(outG);
    vowel(B, VW.bass.m, t0, 0);
    const wave = glottal(ctx, 1.2, 0, .1, 41), voices = [];
    for (let i = 0; i < nV; i++) {
      const ratio = cents(i ? -7 : 0);
      const s = source(ctx, nodes, t0, {f:st.f * ratio, wave, asp:!i && !st.lite ? L.asp(0) : null, mod:L.mod(i)});
      s.env.connect(B.inp);
      voices.push({s, ratio, lv:i ? .38 : 1});
    }
    const tracks = [{next:t0 + .4, step(T) {
      const live = st.live, E = live ? 5 + R() * 1 : 5.5, gap = live ? 3 + R() * 1 : 3.5;
      // носовой оттенок цикла: «м» ⇄ ближе к «н»
      const v = live ? mix(VW.bass.m, {f:[290, 1400, 2400], b:[80, 260, 300], a:[0, -26, -30], lp:1100, z:-12, zf:1800}, R() * .6) : VW.bass.m;
      vowel(B, v, T - .2, .05, live ? .97 + R() * .06 : 1);
      voices.forEach((x, i) => {
        const on = T + (i ? .15 + R() * .5 : 0), off = T + E - (i ? .3 + R() * .6 : 0) - .35, pk = x.lv * (live ? .9 + R() * .2 : 1), e = x.s.env.gain;
        e.setValueAtTime(0, on); e.setTargetAtTime(pk, on, .1);
        e.setTargetAtTime(pk * 1.06, on + .8, .8);                          // чуть набирает
        e.setTargetAtTime(pk * .78, on + E * .55, 1.4);                     // к концу выдоха воздуха меньше
        e.setTargetAtTime(0, off, .14);
        for (const o2 of x.s.osc) { const d = o2.detune, d0 = live ? (R() - .5) * 8 : 0;
          d.setValueAtTime(-22 - R() * 12, on); d.setTargetAtTime(d0, on, .12); d.setTargetAtTime(d0 - 8 - R() * 6, off - 1.2, .8); }
      });
      return T + E + gap;
    }}];
    return {tracks, retune(f, t) { retuneAll(voices, f, t, .5); }};
  });
}

/** Для тестов: таблицы и строительные блоки */
export const _lab = () => ({VW, mix, tract, vowel, glottal});
const sv = d => d;   // иконки 24×24, штрих (stroke=currentColor), без заливки
export const SOUNDS = [
  {id:'voice.om', cpu:2, vol:50, live:true, make:makeOm,
   icon:sv('<path d="M5 12a7 7 0 0 1 14 0"/><path d="M5 12q3.5 3 7 0t7 0"/><path d="M12 19v2"/><path d="M9 21h6"/>')},
  // beta: каргыраа (удвоение периода) и сыгыт — грубые приближения горлового пения; на слух не сверено → за переключателем
  {id:'voice.monks', cpu:2, vol:45, live:true, beta:true, make:makeMonks,
   icon:sv('<path d="M3 15q4.5-3 9 0t9 0"/><path d="M3 19q4.5-2 9 0t9 0"/><path d="M12 4a3 3 0 0 1 3 3v4H9V7a3 3 0 0 1 3-3z"/>')},
  {id:'voice.choir', cpu:2, vol:39, live:true, make:makeChoir,
   icon:sv('<circle cx="6" cy="9" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="18" cy="9" r="2"/><path d="M3 17q3-4 6 0"/><path d="M9 15q3-4 6 0"/><path d="M15 17q3-4 6 0"/>')},
  {id:'voice.hum', cpu:1, vol:64, live:true, make:makeHum,
   icon:sv('<path d="M8 12h8"/><path d="M4 9q-1.5 3 0 6"/><path d="M20 9q1.5 3 0 6"/><path d="M7 6q5-3 10 0"/><path d="M7 18q5 3 10 0"/>')}
];
