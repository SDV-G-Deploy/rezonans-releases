/* «Звучание тона» (1.6): пространство вокруг основной частоты.
 * Основной генератор (X.t1 в миксе, P.oL/P.oR в чистом тоне) по частоте не трогаем никогда: заявленная частота
 * звучит точно. Вокруг него — «ореол»:
 *   flat — «Ровный»: один тон без изменений, как до 1.6 (ни одного лишнего генератора);
 *   wave — «Волна»: громкость тона плавно колышется (≈11,1 с, ±1,2 дБ) и изредка проходит длинная волна (≈67 с);
 *   wide — «Объёмный»: волна + тихие натуральные обертоны (2f, 3f, 4f, ½f) со своими несоизмеримыми периодами,
 *          созвучие квинта ⇄ кварта (перетекают за ~4 минуты) и «двойник» на 0,1 Гц выше основы (биения раз в 10 с).
 * Обертоны настроены в точных отношениях (2:1, 3:2) к основе и идут за ней при перекате, смене основы и линейке;
 * дрейфа частоты нет ни у основы, ни у обертонов.
 * Подавление (генератор просто не создаётся): чаша включена → нет 3f; второй тон или бинауральный ритм, или основа
 * ниже 250 Гц → нет пары квинта/кварта; бинауральный ритм → нет ½f и двойника; обертон выше 2400 или ниже 55 Гц → нет.
 * Всё — автоматизация Web Audio (LFO на AudioParam), без JS на каждый такт: на паузе всё замирает и продолжается
 * с того же места. Гид дыхания, таймер сна и облегчённый режим управляют ореолом тоже только автоматизацией. */
import { hold, clockMap } from './engine.js';

export const LIVE_IDS = ['flat', 'wave', 'wide'];
export const WAVE = {hz:1 / 11.1, depth:.14};      // ±1,2 дБ
export const SWELL = {hz:1 / 67.3, depth:.07};
/** Обертоны: r — отношение к основе, a — уровень, p — период появления/ухода (с), ph — начальная фаза (0 — из тишины) */
export const PARTIALS = [
  {id:'2', r:2,  a:.30, p:13.7, ph:.25},
  {id:'3', r:3,  a:.15, p:17.9, ph:0},
  {id:'4', r:4,  a:.07, p:23.3, ph:.6},
  {id:'h', r:.5, a:.26, p:29.1, ph:0},
  {id:'p', r:1.5, a:.11, p:263, ph:0, pair:4 / 3}   // квинта ⇄ кварта
];
export const TWIN = {d:.1, a:.07};
export const CAP = 2400, LO = 55, PAIR_MIN = 250;
export const GUIDE_DB = 2;                         // гид дыхания: вдох +2 дБ, выдох −2 дБ
const PURE_TRIM = {flat:1, wave:.92, wide:.82};    // чистый тон на 100 % — в линейной зоне ограничителя (< 0,8)
const XFADE = 2;                                   // смена режима: перекрёстное затухание, с

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Высокие тоны в живых режимах чуть тише: 1 до 500 Гц, 0,75 от 900 Гц, между — плавно */
export const tilt = (mode, f) => mode === 'flat' ? 1 : 1 - .25 * smooth(500, 900, f);
/** Уровень обертона (отношение r) при основе f: от 450 до 750 Гц верхние плавно уходят к a/r, нижний — к 1,4·a */
export function partialAmp(a, r, f) {
  const pf = f * r;
  if (pf > CAP || pf < LO) return 0;
  const k = smooth(450, 750, f);
  return r > 1 ? a / (1 + k * (r - 1)) : a * (1 + .4 * k);
}
/** Какие части ореола звучат: o = {mode, lite, evo, bowl, tone2, bin} */
export function plan(f, o = {}) {
  const mode = LIVE_IDS.includes(o.mode) ? o.mode : 'flat', lite = !!o.lite;
  const p = {mode, wave:mode !== 'flat', swell:mode !== 'flat' && !lite && !o.evo, twin:false, parts:[]};
  if (mode !== 'wide') return p;
  p.twin = !lite && !o.bin;
  for (const P of lite ? PARTIALS.slice(0, 1) : PARTIALS) {
    if (P.id === '3' && o.bowl) continue;
    if (P.id === 'h' && o.bin) continue;
    if (P.id === 'p' && (o.tone2 || o.bin || f < PAIR_MIN)) continue;
    if ([P.r, P.pair].filter(Boolean).some(r => f * r > CAP || f * r < LO)) continue;
    p.parts.push(P.id);
  }
  return p;
}
export const sigOf = p => [p.mode, +p.wave, +p.swell, +p.twin, p.parts.join('')].join('|');
/** Сколько генераторов (с LFO) у ореола по плану */
export const oscCount = p => +p.wave + +p.swell + +p.twin + p.parts.reduce((a, id) => a + (id === 'p' ? 3 : 2), 0);
/** Выравнивание: средняя мощность ореола ≈ мощности ровного тона (обертон в среднем звучит наполовину: E[g²] = 3/8) */
function norm(p, f) {
  if (p.mode !== 'wide') return 1;
  let pw = 1 + (p.twin ? TWIN.a * TWIN.a : 0);
  for (const id of p.parts) { const P = PARTIALS.find(x => x.id === id);
    for (const r of [P.r, P.pair].filter(Boolean)) pw += partialAmp(P.a, r, f) ** 2 * .375; }
  return 1 / Math.sqrt(pw);
}
/** Синус-LFO с начальной фазой: phase 0 — начинается с минимума (обертон вырастает из тишины) */
function lfo(ac, hz, phase, t) {
  const o = ac.createOscillator(), a = 2 * Math.PI * (phase - .25);
  o.setPeriodicWave(ac.createPeriodicWave(new Float32Array([0, Math.sin(a)]), new Float32Array([0, Math.cos(a)]), {disableNormalization:true}));
  o.frequency.value = hz; o.start(t); return o;
}
const sine = (ac, f, t) => { const o = ac.createOscillator(); o.frequency.value = f; o.start(t); return o; };

/** Гид дыхания: ring(perfMs) → 0…1 (кольцо), on — гид идёт и звук звучит. Ставит breath.js */
export const GUIDE = {on:false, ring:null};
const HALOS = new Set();

/**
 * Ореол вокруг основного тона. input — узел, куда подключён основной генератор; out — куда идёт результат.
 * opts: {mode, lite, evo, bowl, tone2, bin, pure, fadeIn (с, линейно), still (для замеров: без LFO и плавного входа),
 *        fsrc — «тень» частоты основы (ConstantSource с теми же событиями, что у основного генератора): обертоны берут
 *        частоту fsrc × r, двойник — fsrc + 0,1 Гц. Отношения точны всегда — и на переходах, и сразу после пересборки
 *        (без fsrc — своя автоматизация частоты, для отдельного ореола в замерах)}.
 * → {mode, sig, n, nodes, setFreq(f, at, tau, cancel), arc(endAt, total), guideSync(), guideOff(), release(dur), kill(), cur()}
 */
export function halo(input, out, f, opts = {}) {
  const ac = input.context, t = ac.currentTime, still = !!opts.still;
  const p = plan(f, opts), mode = p.mode;
  const trim = opts.pure ? PURE_TRIM[mode] : 1, lvl = nf => norm(p, nf) * tilt(mode, nf) * trim;
  const h = {mode, sig:sigOf(p), plan:p, nodes:[], n:0, lite:!!opts.lite, guideUntil:0, dead:false};
  // input → mix (уровень) → wv (волна) → master (длинная волна) → gG (гид) → xf (переход) → out
  const mix = ac.createGain(), wv = ac.createGain(), master = ac.createGain(), gG = ac.createGain(), xf = ac.createGain();
  mix.gain.value = lvl(f);
  if (opts.fadeIn) { xf.gain.value = 0; xf.gain.setValueAtTime(0, t); xf.gain.linearRampToValueAtTime(1, t + opts.fadeIn); }
  input.connect(mix); mix.connect(wv); wv.connect(master); master.connect(gG); gG.connect(xf); xf.connect(out);
  const gains = {};   // глубины: bd — волна (гид → 0), bda — волна (таймер → 0), sd/sda — длинная волна, pb — обертоны и двойник (таймер → 0)
  const mk = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  if (p.wave) {
    const bl = lfo(ac, WAVE.hz, .25, t); gains.bda = mk(1, wv.gain); gains.bd = mk(still ? 0 : WAVE.depth, gains.bda);
    bl.connect(gains.bd); h.nodes.push(bl);
  }
  if (p.swell) {
    const sw = lfo(ac, SWELL.hz, .25, t); gains.sda = mk(1, master.gain); gains.sd = mk(still ? 0 : SWELL.depth, gains.sda);
    sw.connect(gains.sd); h.nodes.push(sw);
  }
  const parts = [], F = opts.fsrc || null, fx = [];
  /** частота генератора: от «тени» основы (×r, +off) или своя */
  const drive = (o, r, off) => { if (!F) return; o.frequency.value = off; if (r === 1) F.connect(o.frequency); else { const k = mk(r, o.frequency); F.connect(k); fx.push(k); } };
  if (p.twin || p.parts.length) gains.pb = mk(1, mix);
  if (p.twin) {
    const tw = sine(ac, f + TWIN.d, t); gains.tg = mk(0); drive(tw, 1, TWIN.d);
    if (still) gains.tg.gain.value = TWIN.a; else gains.tg.gain.setTargetAtTime(TWIN.a, t + 2, 3);
    tw.connect(gains.tg); gains.tg.connect(gains.pb); h.nodes.push(tw);
    parts.push({o:tw, twin:true});
  }
  for (const id of p.parts) {
    const P = PARTIALS.find(x => x.id === id), l = lfo(ac, 1 / P.p, P.ph, t); h.nodes.push(l);
    for (const [r, sign] of P.pair ? [[P.r, 1], [P.pair, -1]] : [[P.r, 1]]) {
      const o = sine(ac, f * r, t), cap = mk(0), g = mk(.5), d = mk(still ? 0 : .5 * sign, g.gain), a = partialAmp(P.a, r, f);
      drive(o, r, 0);
      if (still) cap.gain.value = a; else cap.gain.setTargetAtTime(a, t, 4);   // обертоны вплывают за несколько секунд
      l.connect(d); o.connect(cap); cap.connect(g); g.connect(gains.pb);       // 0…1 (пара — в противофазе)
      h.nodes.push(o); parts.push({o, r, a:P.a, cap});
    }
  }
  h.n = h.nodes.length;
  let cur = f;
  /** Новая основа с момента at (tau — постоянная времени, как у основного генератора: отношения точны и во время перехода).
   *  cancel — ручная смена частоты: отменяем расписанные наперёд переходы переката */
  h.setFreq = (nf, at, tau, cancel) => {
    if (!(nf > 0) || h.dead) return; cur = nf;
    if (cancel) { hold(mix.gain, at); for (const q of parts) { if (!F) hold(q.o.frequency, at); if (q.cap) hold(q.cap.gain, at); } }
    for (const q of parts) {
      if (!F) q.o.frequency.setTargetAtTime(q.twin ? nf + TWIN.d : nf * q.r, at, Math.max(tau, .01));
      if (q.cap) q.cap.gain.setTargetAtTime(partialAmp(q.a, q.r, nf), at, Math.max(tau, .3));
    }
    mix.gain.setTargetAtTime(lvl(nf), at, Math.max(tau, .3));
  };
  /** Таймер сна (endAt — время звука, total — длительность, с): ≥ 20 мин — с последней трети обертоны и двойник
   *  уходят (τ = 20 с), за max(120 с, 10 %) до конца волна затихает. Без таймера — всё как обычно */
  h.arc = (endAt, total) => {
    if (h.dead) return; const now = ac.currentTime;
    for (const k of ['pb', 'bda', 'sda']) if (gains[k]) { hold(gains[k].gain, now); gains[k].gain.setTargetAtTime(1, now, .5); }
    if (!(endAt > now) || !(total >= 20 * 60)) return;
    const p3 = Math.max(now, endAt - total / 3), pw = Math.max(now, endAt - Math.max(120, total * .1));
    if (gains.pb) gains.pb.gain.setTargetAtTime(0, p3, 20);
    for (const k of ['bda', 'sda']) if (gains[k]) gains[k].gain.setTargetAtTime(0, pw, 8);
  };
  /** Гид дыхания: волна, длинная волна и двойник → 0 за 2 с; громкость по фазам — по часам звука на 20 с вперёд */
  h.guideSync = (reset) => {
    if (h.dead || mode === 'flat') return;
    const now = ac.currentTime;
    if (!GUIDE.on || !GUIDE.ring) { if (h.guideUntil) h.guideOff(); return; }
    const map = clockMap(ac), val = at => Math.pow(10, (-GUIDE_DB + 2 * GUIDE_DB * GUIDE.ring(map.toPerf(at))) / 20);
    if (!h.guideUntil || reset) {
      const fresh = !h.guideUntil;
      if (fresh) for (const k of ['bd', 'sd', 'tg']) if (gains[k]) { hold(gains[k].gain, now); gains[k].gain.setTargetAtTime(0, now, .5); }
      hold(gG.gain, now);
      h.guideUntil = now + (fresh ? 1.5 : .4);   // мягкий вход: без скачка громкости
      gG.gain.linearRampToValueAtTime(val(h.guideUntil), h.guideUntil);
    }
    const to = now + 20, step = .2;
    for (let at = h.guideUntil + step; at <= to; at += step) { gG.gain.linearRampToValueAtTime(val(at), at); h.guideUntil = at; }
  };
  h.guideOff = () => {
    if (h.dead || !h.guideUntil) return; const now = ac.currentTime;
    hold(gG.gain, now); gG.gain.setTargetAtTime(1, now, .3); h.guideUntil = 0;
    const back = {bd:WAVE.depth, sd:SWELL.depth, tg:TWIN.a};
    for (const k in back) if (gains[k]) { hold(gains[k].gain, now); gains[k].gain.setTargetAtTime(still ? 0 : back[k], now, .5); }
  };
  /** Отключить от графа (по окончании по часам звука) */
  const cleanup = () => {
    if (h.done) return; h.done = true; HALOS.delete(h);
    try { input.disconnect(mix); } catch (e) {}
    try { xf.disconnect(); } catch (e) {}
    h.nodes.forEach(o => { try { o.disconnect(); } catch (e) {} });
    if (F) { for (const k of fx) try { F.disconnect(k); } catch (e) {} for (const q of parts) if (q.twin) try { F.disconnect(q.o.frequency); } catch (e) {} }
    if (h.onGone) try { h.onGone(h); } catch (e) {}
  };
  /** Плавно увести ореол (смена режима): линейно до нуля за dur с, остановка и отключение — по часам звука (onended) */
  h.release = (dur = XFADE) => {
    if (h.dead) return; h.dead = true;
    const now = ac.currentTime, end = now + dur;
    hold(xf.gain, now); xf.gain.linearRampToValueAtTime(0, end);
    h.nodes.forEach(o => { try { o.stop(end + .05); } catch (e) {} });
    const tm = ac.createConstantSource(); tm.offset.value = 0; tm.connect(xf);   // часы конца жизни (молчит, генератором не считается)
    tm.onended = cleanup; tm.start(now); tm.stop(end + .06); h.timer = tm;
  };
  /** Уходящий ореол, если пришёл ещё один переход: погасить за 50 мс */
  h.kill = () => {
    const now = ac.currentTime;
    if (!h.dead) h.release(.05);
    hold(xf.gain, now); xf.gain.linearRampToValueAtTime(0, now + .05);
    h.nodes.forEach(o => { try { o.stop(now + .06); } catch (e) {} });
    if (h.timer) try { h.timer.stop(now + .07); } catch (e) {}
  };
  /** Граф остановлен целиком (стоп): больше не трогаем */
  h.drop = () => { h.dead = true; HALOS.delete(h); };
  h.gens = parts.map(q => ({o:q.o, r:q.twin ? 1 : q.r, twin:!!q.twin}));   // для замеров
  h.cur = () => cur; h.mix = mix; h.out = xf; h.gG = gG; h.gains = gains;
  HALOS.add(h);
  if (GUIDE.on) h.guideSync();
  return h;
}
/** Все живые ореолы: расписать гид (reset — после паузы: часы звука стояли, кольцо шло) */
export function guideSyncAll(reset) { for (const h of HALOS) if (!h.dead) h.guideSync(reset); }
