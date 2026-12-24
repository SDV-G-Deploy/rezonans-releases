/* Звуковой движок: AudioContext, общий выход, компрессор, общее пространство (реверб),
 * чистый тон, пауза / продолжение / приглушение, таймер сна. Микс расписывает scheduler.js. */
import { S, save } from './state.js';
import { NATIVE, nat } from './native.js';
import { audioSession } from './web.js';
import { makeImpulse } from './instruments.js';
import { tick as mixTick } from './scheduler.js';
import { halo, sigOf, plan, guideSyncAll } from './living.js';

/* Общее состояние движка. mode: null | 'pure' | 'mix'; P — граф чистого тона, X — граф микса */
/* cap — потолок громкости после лимитера (1.8, «Тихая ночь», reliability.js); ceil — его значение (1 = без потолка) */
export const E = {ac:null, out:null, an:null, cap:null, ceil:1, rv:null, mode:null, P:null, X:null, endAt:0, paused:false, ducked:false, osPaused:false};
/** Мягкий старт: нарастание при запуске (с) и при продолжении после паузы */
export const FADE = {soft:6, plain:1.5, pure:.3, restart:1.2, resume:1.5};
/* Обратные вызовы интерфейса (ставит main.js) — чтобы движок не зависел от DOM */
export const hooks = {ui() {}, timerUi() {}, tickUi() {}, meta: () => ({}), batteryHint() {}, toast() {}, freqChanged() {}, settings() {}, listened() {}, beforeArm() {}, resumed() {}, untilOver: () => false, untilSec: () => 0, timerEnded() {}};

/* Заморозить параметр в момент t. ВАЖНО: всегда ставим явную точку setValueAtTime(v, t) со значением, прочитанным
   ДО отмены, — иначе следующий linearRampToValueAtTime стартует от ПРЕДЫДУЩЕГО события (например, setValueAtTime(1, 0)
   при старте), и рампа «пауза за 0,25 с» оказывается рампой длиной во всё время прослушивания: громкость падает
   скачком (щелчок). .value — значение последнего посчитанного такта: у только что созданного узла это начальное
   значение, поэтому шины создаются с gain.value = 0. Для t в будущем вызывающий код сразу ставит своё значение (cut). */
export const hold = (p, t) => holdTo(p, t, p.value);
/** то же, но со значением v (одно и то же для основного генератора и его «тени» X.f0 — см. living.js) */
export const holdTo = (p, t, v) => {
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
};
export const glideTo = (p, v, t, tau) => p.setTargetAtTime(v, t, Math.max(tau, .01));
/** Часы звука ↔ часы экрана: toPerf(at) — когда звук, расписанный на время at, будет СЛЫШЕН (мс performance.now,
 *  с учётом задержки вывода); toAudio(ms) — на какое время звука ставить, чтобы услышать в момент ms */
export function clockMap(ac = E.ac) {
  let ts = null; try { ts = ac.getOutputTimestamp && ac.getOutputTimestamp(); } catch (e) {}
  let c0, p0;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0 && ac.state === 'running') { c0 = ts.contextTime; p0 = ts.performanceTime; }
  else { c0 = ac.currentTime - (ac.outputLatency || ac.baseLatency || 0); p0 = performance.now(); }
  return {toPerf: at => p0 + (at - c0) * 1000, toAudio: ms => c0 + (ms - p0) / 1000};
}
export const osc = (f, type) => { const o = E.ac.createOscillator(); o.type = type || 'sine'; o.frequency.value = f; o.start(); return o; };
// перенос на целые октавы в диапазон; мусор (0, минус, NaN, бесконечность) не должен зациклить поток
export const sub = f => { if (!(f > 0) || !Number.isFinite(f)) return 55; while (f > 80) f /= 2; while (f < 40) f *= 2; return f; };
export const binC = f => { if (!(f > 0) || !Number.isFinite(f)) return 200; while (f > 450) f /= 2; while (f < 100) f *= 2; return f; };
export const binOn = () => S.out === 'hp';
/** Уровень приглушения при чужом звуке (1.8: «Вместе с музыкой» ставит свой, см. polish/mixwith.js) */
export const DUCK = {level:.25};
export const outLevel = () => E.ducked ? DUCK.level : 1;
export const pv = () => (S.pure.vol / 100) ** 2 * .45;
/** Общая громкость микса: 80 → как в 1.1, 100 → +4 дБ */
export const mixGain = () => Math.min(1.6, (S.mvol / 80) ** 2);

/* Страховка от цифрового клиппинга после компрессора: до 0,8 — строго линейно (чистый тон не искажается),
   выше — мягкое скругление, никогда не больше 0,96. */
export const SAFETY = (() => { const n = 4097, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a <= .8 ? a : .8 + .2 * Math.tanh((a - .8) / .2)); }
  return c; })();

export function init() {
  if (!E.ac) create();
  else if (E.ac.state !== 'running') E.ac.resume();
  // после паузы общий выход мог остаться на нуле
  E.paused = false; const t = E.ac.currentTime; hold(E.out.gain, t); E.out.gain.setValueAtTime(outLevel(), t);
}
function create() {
  audioSession();
  const ac = E.ac = new (window.AudioContext || window.webkitAudioContext)({latencyHint:'playback'});
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -6; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = .005; comp.release.value = .25;
  E.out = ac.createGain(); E.an = ac.createAnalyser(); E.an.fftSize = 2048;
  const lim = ac.createWaveShaper(); lim.curve = SAFETY; lim.oversample = 'none';
  // анализатор (картинка) — до потолка: в «Тихой ночи» чаша на экране не становится вялой
  E.cap = ac.createGain(); E.cap.gain.value = E.ceil;
  E.out.connect(comp); comp.connect(lim); lim.connect(E.an); E.an.connect(E.cap); E.cap.connect(ac.destination);
  // общее пространство: один ConvolverNode на всё приложение; слои шлют в rv.send
  E.rv = {send:ac.createGain(), wet:ac.createGain(), conv:null, cur:'dry', irs:new Map(), tok:0};
  E.rv.wet.gain.value = 0;
  // Система может сама приостановить звук (другое приложение, экономия энергии) — показываем это как паузу,
  // чтобы первое нажатие «Играть» продолжало, а не ставило на паузу уже молчащий звук.
  ac.onstatechange = () => {
    if ((ac.state === 'suspended' || ac.state === 'interrupted') && E.mode && !E.paused) {   // interrupted — iPhone: звонок, другой звук
      E.paused = E.osPaused = true;
      const t = ac.currentTime; hold(E.out.gain, t); E.out.gain.setValueAtTime(0, t);
      nat('update', {playing:false}); wake(false); hooks.ui();
    } else if (ac.state === 'running' && E.osPaused && E.paused && E.mode) {
      E.osPaused = false; resume(true);
    }
  };
}
/* ---------- пространство ---------- */
// Импульсы не длиннее 3 с (храм укорочен по T60, чтобы хвост успевал затихнуть). mix — уровень «мокрого» сигнала.
export const ROOM_P = {
  room:   {t60:1.1, damping:2.5, bright:.7, predelay:.008, seconds:1.3, mix:.22},
  temple: {t60:3.0, damping:.9, bright:.45, predelay:.045, seconds:3.0, mix:.38,
           early:[[0.031,.5],[0.047,.45],[0.069,.4],[0.093,.33],[0.121,.28],[0.162,.2]]},
  forest: {t60:.9, damping:4, bright:.9, predelay:.03, seconds:1.1, mix:.13}
};
/** Сколько каждого слоя уходит в пространство (тоны почти сухие, бинауральный ритм и фон — сухие) */
export const SEND = {tone1:.12, tone2:.12, body:0, bowl:1, bell:1, gong:1, chimes:.9, fork:.7, bin:0};   // 2.0: звуки (S.amb) — своё пространство по семейству (ambient/catalog.js)
const wetLevel = name => Math.sin(ROOM_P[name].mix * Math.PI / 2) * .9;
export function irFor(name) {
  const rv = E.rv;
  if (!rv.irs.has(name)) rv.irs.set(name, makeImpulse(E.ac, ROOM_P[name]));   // считаем один раз
  return rv.irs.get(name);
}
/** Переключить пространство (с плавным переходом). В лёгком режиме — всегда сухо. */
export function setRoom(name) {
  if (!E.ac) return;
  const rv = E.rv, want = (!S.lite && ROOM_P[name]) ? name : 'dry';
  if (want === rv.cur) return;
  const tok = ++rv.tok, t = E.ac.currentTime, instant = E.paused || E.ac.state !== 'running' || !rv.conv;
  hold(rv.wet.gain, t); rv.wet.gain.linearRampToValueAtTime(0, t + .25);
  rv.cur = want;
  const swap = () => {
    if (tok !== rv.tok) return;
    if (rv.conv) { try { rv.send.disconnect(rv.conv); } catch (e) {} try { rv.conv.disconnect(); } catch (e) {} rv.conv = null; }
    if (want === 'dry') { hold(rv.wet.gain, E.ac.currentTime); rv.wet.gain.setValueAtTime(0, E.ac.currentTime); return; }
    const c = E.ac.createConvolver(); c.normalize = false; c.buffer = irFor(want);
    rv.send.connect(c); c.connect(rv.wet); rv.conv = c;
    const t2 = E.ac.currentTime; hold(rv.wet.gain, t2); rv.wet.gain.setValueAtTime(0, t2); rv.wet.gain.linearRampToValueAtTime(wetLevel(want), t2 + .4);
  };
  if (instant) swap(); else setTimeout(swap, 300);
}

/* ---------- старт / стоп ---------- */
/** fromNative: команда пришла из Android (уведомление / сервис уже останавливается) — не отвечаем 'stop'.
 *  restart: внутренняя пересборка (смена «тон ↔ микс») — сервис не трогаем, следом придёт 'start'. */
export function stop(fromNative, restart, wasPaused) {
  const {ac} = E;
  if (!restart) E.ducked = false;   // приглушение — состояние аудиофокуса, после настоящего стопа его нет
  if (!ac || !E.mode) return;
  // На паузе контекст заморожен, а общий выход уже на нуле: рампа не пойдёт, глушим старый граф сразу.
  // wasPaused — из пересборки «тон ↔ микс»: init() уже снял паузу и поднял общий выход, а старый граф
  // не должен успеть прозвучать на полной громкости (щелчок).
  const t = ac.currentTime, quick = wasPaused ?? E.paused;
  for (const s of [E.P, E.X]) {
    if (!s) continue;
    for (const h of [s.live, s.liveOld]) if (h) h.drop();
    if (s.ambStop) s.ambStop(t, quick);   // 2.0: слоты звуков (amb.js) — голоса затихают и отключаются
    hold(s.bus.gain, t);
    if (quick) s.bus.gain.setValueAtTime(0, t); else s.bus.gain.linearRampToValueAtTime(0, t + .5);
    setTimeout(() => {
      s.src.forEach(o => { try { o.stop(); } catch (e) {} });
      if (s.ns) try { s.ns.stop(); } catch (e) {}
      (s.pending || []).forEach(p => { clearTimeout(p.vib); p.dead = true; p.nodes.forEach(o => { try { o.stop(); } catch (e) {} try { o.disconnect(); } catch (e) {} }); try { p.vg.disconnect(); } catch (e) {} });
      if (s.sends) s.sends.forEach(g => { try { g.disconnect(); } catch (e) {} });
      if (s === E.X || s.sends) try { E.rv.wet.disconnect(s.bus); } catch (e) {}
      s.bus.disconnect();
    }, quick ? 0 : 600);
  }
  E.P = E.X = null; E.mode = null; E.endAt = 0; E.paused = E.osPaused = false;
  if (restart) return;
  if (!fromNative) nat('stop');
  wake(false); hooks.ui();
}
let wl = null;
export async function wake(on) {
  if (NATIVE) return;
  try { if (on && 'wakeLock' in navigator && !wl) { const w = wl = await navigator.wakeLock.request('screen'); w.addEventListener('release', () => { if (wl === w) wl = null; }); } else if (!on && wl) { await wl.release(); wl = null; } } catch (e) {}
}
/** Длительность нарастания при запуске: restart — смена режима на ходу */
export const fadeIn = (restart, pure) => restart ? FADE.restart : S.soft ? FADE.soft : pure ? FADE.pure : FADE.plain;
export function started() {
  if (!S.played) { S.played = true; save(); }   // для карточки «Продолжить»
  armTimer(); wake(true); hooks.ui();
  nat('start', hooks.meta());
  if (NATIVE && !S.batAsked) setTimeout(hooks.batteryHint, 2500);
}

/* ---------- пауза / пульт ---------- */
// Пауза = плавно увести общий выход в ноль и заморозить AudioContext (suspend).
// currentTime при этом стоит, поэтому всё, что расписано наперёд (удары на LOOK секунд,
// перекаты частот, таймер сна), после resume() продолжается ровно с того же места.
export function pause() {
  const {ac} = E;
  if (!E.mode || E.paused || !ac) return;
  E.paused = true; E.osPaused = false;
  const t = ac.currentTime; hold(E.out.gain, t); E.out.gain.linearRampToValueAtTime(0, t + .25);
  if (E.X) E.X.pending.forEach(p => { clearTimeout(p.vib); p.vib = 0; });   // вибрация по стене часов, её тоже на паузу
  setTimeout(() => { if (E.paused && ac.state === 'running') ac.suspend(); }, 320);
  nat('update', {playing:false});
  wake(false); hooks.ui();
}
/** auto — звук возвращает система (кончился звонок, будильник), а не человек: если «до 07:00» уже прошло, не играем */
export async function resume(auto) {
  if (!E.mode || !E.paused) return;
  if (auto === true && hooks.untilOver()) { stop(); hooks.timerEnded(); return; }
  E.paused = E.osPaused = false;
  try { await E.ac.resume(); } catch (e) {}
  if (E.paused || !E.mode) return;   // пока ждали, снова нажали паузу или стоп
  const t = E.ac.currentTime; hold(E.out.gain, t); E.out.gain.setValueAtTime(0, t); E.out.gain.linearRampToValueAtTime(outLevel(), t + FADE.resume);
  if (E.X && S.vib) E.X.pending.forEach(p => { if (p.vibOn && !p.dead && p.t > t && !p.vib) p.vib = setTimeout(() => vibrate(p.k), (p.t - t) * 1000); });
  nat('update', {...hooks.meta(), playing:true});
  hooks.resumed();
  guideSyncAll(true);   // часы звука стояли, а кольцо дыхания шло: громкость по фазам — заново
  wake(true); hooks.ui(); tick();
}
/** Потолок громкости (множитель после лимитера, 0…1). Без AudioContext — запомнится и встанет при создании. */
export function setCeiling(v, tau = .5) {
  E.ceil = Math.min(1, Math.max(0, +v || 0));
  if (!E.cap) return;
  const t = E.ac.currentTime;
  if (tau <= 0) { hold(E.cap.gain, t); E.cap.gain.setValueAtTime(E.ceil, t); } else { hold(E.cap.gain, t); glideTo(E.cap.gain, E.ceil, t, tau); }
}
export function duck(on) {
  E.ducked = on;
  if (E.ac && E.mode && !E.paused) { const t = E.ac.currentTime; hold(E.out.gain, t); glideTo(E.out.gain, outLevel(), t, .15); }
}

/* ---------- чистый тон ---------- */
export function startPure() {
  const wasPaused = E.paused; init(); const restart = !!E.mode; if (restart) stop(false, true, wasPaused);
  const ac = E.ac, t = ac.currentTime, bus = ac.createGain(), fade = fadeIn(restart, true);
  bus.gain.value = 0;   // hold() читает .value: до первого такта звука там было бы 1 по умолчанию
  bus.gain.setValueAtTime(0, t); bus.gain.linearRampToValueAtTime(pv(), t + fade);
  const m = ac.createChannelMerger(2), p = S.pure;
  const oL = osc(p.f, p.wave), oR = osc(p.f + (p.bin && binOn() ? p.beat : 0), p.wave);
  oL.connect(m, 0, 0); oR.connect(m, 0, 1);
  // f0 — «тень» частоты основного тона (те же события автоматизации, что у oL): обертоны ореола берут частоту из неё ×r
  const f0 = ac.createConstantSource(); f0.offset.value = p.f; f0.start();
  const live = halo(m, bus, p.f, {...pureOpts(), fsrc:f0});   // «Звучание тона» вокруг точной частоты (living.js)
  const ob = osc(sub(p.f)), gb = ac.createGain(); gb.gain.value = p.body ? .7 : 0; ob.connect(gb); gb.connect(bus);
  bus.connect(E.out);
  E.P = {bus, oL, oR, ob, gb, m, f0, live, liveOld:null, src:[oL, oR, ob, f0, ...live.nodes], fadeEnd:t + fade}; E.mode = 'pure'; S.last = 'pure'; save();
  started();
}
const pureOpts = () => ({mode:S.pure.live, lite:S.lite, pure:true, bin:!!(S.pure.bin && binOn())});
/** Сменить ореол на ходу: новый вплывает, прежний уходит (линейно, XFADE), уходящий — не больше одного */
export function swapHalo(G, input, out, f, opts) {
  if (G.liveOld) { G.liveOld.kill(); G.liveOld = null; }
  const old = G.live;
  G.live = halo(input, out, f, {...opts, fsrc:G.f0, fadeIn:2});
  old.release(2); G.liveOld = old;
  old.onGone = h => { if (G.liveOld === h) G.liveOld = null; };
  const gone = new Set(old.nodes); G.src = G.src.filter(n => !gone.has(n)); G.src.push(...G.live.nodes);
  if (E.endAt) G.live.arc(E.endAt, S.timer * 60);
}
export function pureLive() {
  const P = E.P; if (!P) return; const t = E.ac.currentTime, p = S.pure;
  glideTo(P.oL.frequency, p.f, t, .02); glideTo(P.f0.offset, p.f, t, .02); glideTo(P.oR.frequency, p.f + (p.bin && binOn() ? p.beat : 0), t, .02);
  glideTo(P.ob.frequency, sub(p.f), t, .05); glideTo(P.gb.gain, p.body ? .7 : 0, t, .2);
  P.oL.type = P.oR.type = p.wave;
  if (sigOf(plan(p.f, pureOpts())) !== P.live.sig) swapHalo(P, P.m, P.bus, p.f, pureOpts());
  else P.live.setFreq(p.f, t, .02, true);
}

export function vibrate(k) {
  const pat = k === 'bowl'
    ? {timings:[0,140,220,320,480,640], amplitudes:[0,255,180,120,70,35]}
    : {timings:[0,90,180,320,560,800], amplitudes:[0,255,210,150,90,45]};
  if (NATIVE) nat('vibrate', pat); else if (navigator.vibrate) try { navigator.vibrate([pat.timings[1] + pat.timings[2]]); } catch (e) {}
}

/* ---------- таймер сна и общий цикл ---------- */
export function armTimer() {
  const us = +hooks.untilSec() || 0;   // 2.0: таймер «до 07:00» — секунды до этого времени сейчас (ui.js)
  if (us > 0) S.timer = Math.max(1, Math.ceil(us / 60));
  hooks.beforeArm();   // 1.8 «Тихая ночь»: без таймера не играем (reliability.js)
  const s = E.P || E.X; E.endAt = 0;
  if (!s) { hooks.timerUi(); return; }
  const now = E.ac.currentTime, target = s === E.P ? pv() : mixGain();
  hold(s.bus.gain, now);
  if (s.fadeEnd > now + .05) s.bus.gain.linearRampToValueAtTime(target, s.fadeEnd);   // мягкий старт ещё идёт: не обрываем
  else glideTo(s.bus.gain, target, now, .15);
  if (S.timer) { E.endAt = now + (us > 0 ? us : S.timer * 60); s.bus.gain.setTargetAtTime(0, Math.max(now + .5, E.endAt - 50), 12); }
  if (s.live) s.live.arc(E.endAt, S.timer * 60);   // «Звучание тона» к концу долгого таймера затихает
  hooks.timerUi();
}
/* Сколько реально звучало (по часам AudioContext: на паузе и во сне они стоят) → hooks.listened(секунды) */
let heard = {at:-1, acc:0};
function countHeard(now) {
  if (E.paused || E.ac.state !== 'running') { heard.at = -1; return; }
  if (heard.at >= 0 && now > heard.at) heard.acc += Math.min(now - heard.at, 120);
  heard.at = now;
  if (heard.acc >= 30) { const s = heard.acc; heard.acc = 0; hooks.listened(s); }
}
export function tick() {
  if (!E.mode || !E.ac) { if (heard.acc > 0) { hooks.listened(heard.acc); heard.acc = 0; } heard.at = -1; return; }
  const now = E.ac.currentTime;
  countHeard(now);
  if (E.X) mixTick(now);
  if (E.endAt) {
    if (E.endAt - now <= 0) { stop(); hooks.timerEnded(); return; }   // 2.0.1: таймер «до 07:00» — разовый, после срабатывания снимается
    hooks.tickUi(E.endAt - now);
  }
}
setInterval(tick, 250);
// при уходе в фон сразу дорасписываем звук на LOOK секунд вперёд (таймеры в фоне могут спать)
document.addEventListener('visibilitychange', () => { tick(); if (!document.hidden && E.mode && !NATIVE) { wl = null; wake(true); } });
