/* «Играть на чаше»: живая чаша поверх звучащего (чистый тон или микс). Нажатие — удар (сила и яркость — от места
 * и силы нажатия), медленное движение пальцем по кругу у края — чаша поёт, громче при более быстром движении.
 * Звук идёт в общий выход (и в эхо зала), не зависит от слоёв микса и не сохраняется. Удары — живой синтез
 * (15 генераторов, сразу, без ожидания буферов), не больше HAND.max одновременно: старший затихает за 0,3 с. */
import { E, hold, glideTo, mixGain, init, setRoom } from './engine.js';
import { VIS } from './visual.js';
import { S } from './state.js';
import * as I from './instruments.js';

export const HAND = {max:4, strikeG:2.4 * .45, rubG:1.8 * .45, idle:6};
const H = {ctx:null, bus:null, strikes:[], rub:null, rg:null, level:0, f:0, idleT:0, stats:{taps:0, rubs:0}};
export const handState = () => ({level:H.level, strikes:H.strikes.filter(s => s.end > (E.ac ? E.ac.currentTime : 0)).length, rubbing:!!H.rub, ...H.stats});
/** Можно играть: звук включён и не на паузе */
export const handReady = () => !!E.ac && !!E.mode && !E.paused;
function bus() {
  if (H.bus && H.ctx === E.ac) return H.bus;
  const ac = E.ac; H.ctx = ac;
  H.bus = ac.createGain(); H.bus.gain.value = 1; H.bus.connect(E.out);
  const s = ac.createGain(); s.gain.value = .8; H.bus.connect(s); s.connect(E.rv.send);
  H.strikes = []; H.rub = null; return H.bus;
}
const lvl = () => E.mode === 'mix' ? Math.min(1.2, mixGain()) : .8;
/** Удар: f — частота (переносится в 160–520 Гц), v — сила 0…1, h — высота удара (0 — у края, ярче), pan −1…1 */
export function handStrike(f, v, h = .5, pan = 0) {
  if (!handReady()) return false;
  const ac = E.ac, t = ac.currentTime + .005, vg = ac.createGain();
  vg.gain.value = HAND.strikeG * lvl(); vg.connect(bus());
  const cap = I.capture(() => I.strikeBowl(ac, vg, I.fold(f, 160, 520), t, {velocity:Math.max(.15, Math.min(1, v)), h, pan, mallet:'felt', modes:S.lite ? 4 : 0}));
  const p = {vg, nodes:cap.nodes, end:cap.end, t};
  let left = p.nodes.length;
  p.nodes.forEach(n => { n.onended = () => { if (--left <= 0) { try { vg.disconnect(); } catch (e) {} } }; });
  H.strikes = H.strikes.filter(s => s.end > t);
  while (H.strikes.length >= HAND.max) {   // самый старый затихает за 0,3 с
    const o = H.strikes.shift(); hold(o.vg.gain, t); o.vg.gain.linearRampToValueAtTime(0, t + .3);
    o.nodes.forEach(n => { try { n.stop(t + .32); } catch (e) {} }); o.end = t + .32;
  }
  H.strikes.push(p); H.stats.taps++;
  return true;
}
/** 1.7, первый запуск: удар по чаше, когда ещё ничего не звучит. Создаёт звук (нужно касание пользователя),
 *  включает эхо комнаты; чаша звучит сама по себе, без микса и без уведомления. → true, если ударили */
export function freeStrike(f, v, h = .5, pan = 0) {
  if (E.mode) return handStrike(f, v, h, pan);
  init(); if (E.rv.cur === 'dry' && !S.lite) setRoom('room');
  const ac = E.ac, t = ac.currentTime + .005, vg = ac.createGain();
  vg.gain.value = HAND.strikeG * .8; vg.connect(bus());
  const cap = I.capture(() => I.strikeBowl(ac, vg, I.fold(f, 160, 520), t, {velocity:Math.max(.15, Math.min(1, v)), h, pan, mallet:'felt', modes:S.lite ? 4 : 0}));
  let left = cap.nodes.length;
  cap.nodes.forEach(n => { n.onended = () => { if (--left <= 0) { try { vg.disconnect(); } catch (e) {} } }; });
  H.strikes = H.strikes.filter(s => s.end > t); H.strikes.push({vg, nodes:cap.nodes, end:cap.end, t}); H.stats.taps++;
  VIS.until = performance.now() + 9000;   // кольцо чаши живёт от звука, пока она звенит
  return true;
}
/** Пение по краю: level 0…1 (от скорости движения пальца). 0 — чаша затихает, через HAND.idle с «дрон» убирается */
export function handRub(level, f) {
  if (!handReady()) { if (H.rub) handStop(); return false; }
  const ac = E.ac, now = ac.currentTime, fr = I.fold(f, 160, 520);
  level = Math.max(0, Math.min(1, level));
  if (!H.rub && level > .02) {
    H.rg = ac.createGain(); H.rg.gain.value = 0; H.rg.connect(bus());
    H.rub = I.rubDrone(ac, H.rg, fr, now + .01, {pressure:.6, swell:.4, lite:false}); H.f = fr; H.stats.rubs++;
  }
  if (!H.rub) return false;
  if (Math.abs(H.f - fr) > 1e-6) { H.rub.setFreq(fr, now, .05); H.f = fr; }
  const p = H.rg.gain; hold(p, now);
  // нарастание — быстрее (трение «раскачивает» чашу за доли секунды), затихание — как у настоящей чаши, медленно
  glideTo(p, HAND.rubG * lvl() * level, now, level > H.level ? .25 : 1.2);
  H.level = level;
  clearTimeout(H.idleT);
  if (level <= .02) H.idleT = setTimeout(() => { if (H.level <= .02) handStop(); }, HAND.idle * 1000);
  return true;
}
/** Убрать поющую чашу (плавно) */
export function handStop() {
  clearTimeout(H.idleT);
  if (!H.rub || !E.ac) { H.rub = null; H.level = 0; return; }
  const r = H.rub, g = H.rg; H.rub = null; H.level = 0;
  const end = r.release(E.ac.currentTime, 2);
  setTimeout(() => { try { g.disconnect(); } catch (e) {} }, (end - E.ac.currentTime) * 1000 + 200);
}
/** Частота поменялась (линейка, перекат) — поющая чаша следует за ней */
export function handFreq(f) { if (H.rub && E.ac) { const fr = I.fold(f, 160, 520); if (Math.abs(fr - H.f) > 1e-6) { H.rub.setFreq(fr, E.ac.currentTime, .3); H.f = fr; } } }
