/* 2.0 «Конструктор звуков»: слоты звуков (шум, вода, воздух и огонь, птицы, голоса) в миксе рядом со слоями 1.x.
 *
 * S.amb = [{id, vol, on, live}] — до AMB.max слотов. Каждый включённый слот в графе микса:
 *   голос звука (make() модуля семейства) → GainNode слота (громкость) → шина микса E.X.bus
 *   (общая громкость микса, мягкий старт, таймер, «Тихая ночь», приглушение — всё уже на шине и после неё)
 *   + посыл в общее пространство (реверб) — по семейству (catalog.js SEND; шум сухой, в лёгком режиме — без посыла).
 * Выключенный слот в графе не живёт: голос останавливается (stop) и отключается — ноль нагрузки.
 * Ворклеты семейств грузятся один раз на AudioContext (addModule), не загрузились — make() получает worklet:false.
 * Своих таймеров здесь нет: всё расписание — внутри модулей семейств (договор r9: пачки ≥ 0,5 с, таймеры ≤ 4 Гц). */
import { S } from './state.js';
import { E, hold, glideTo } from './engine.js';
import { CAT, ready, soundOf, famOf, SEND } from './ambient/catalog.js';

/** max — слотов в миксе; gain — громкость слота на 100 % (звук семейства на gain 1 — около −20 dBFS RMS) */
export const AMB = {max:6, gain:1.6, stat:{made:0, stopped:0, worklets:0, wfail:0, errors:0}};
/** громкость 0…100 → множитель (как у слоёв: квадрат — ровнее на слух) */
export const ambLevel = s => s && s.on ? (s.vol / 100) ** 2 * AMB.gain : 0;
/** Частота основы сейчас (голоса подстраиваются под тон); scheduler.js ставит точную (с перекатом) */
export const ambHooks = {base: () => S.base};

const WL = new WeakMap();   // AudioContext → Map(url → Promise<bool>)
/** Загрузить ворклет семейства (один раз на контекст) → true / false */
export function worklet(ac, url) {
  if (!url) return Promise.resolve(false);
  let m = WL.get(ac); if (!m) WL.set(ac, m = new Map());
  if (!m.has(url)) {
    const p = ac.audioWorklet && ac.audioWorklet.addModule ? ac.audioWorklet.addModule(url) : Promise.reject(new Error('no audioWorklet'));
    m.set(url, p.then(() => { AMB.stat.worklets++; return true; }, () => { AMB.stat.wfail++; return false; }));
  }
  return m.get(url);
}

/** Привести граф слотов к S.amb (добавить, убрать, громкость, «живой»). tau — постоянная времени громкости, с */
export function ambSync(tau = .25) {
  const X = E.X; if (!X || !E.ac) return;
  if (!X.amb) { X.amb = new Map(); X.ambStop = stopAll; }
  const now = E.ac.currentTime, want = new Map(S.amb.filter(s => s.on).map(s => [s.id, s]));
  for (const R of [...X.amb.values()]) if (!want.has(R.id) || R.lite !== !!S.lite) drop(X, R);
  for (const [id, s] of want) {
    const R = X.amb.get(id);
    if (!R) { add(X, s); continue; }
    hold(R.g.gain, now); glideTo(R.g.gain, ambLevel(s), now, tau);
    if (R.live !== !!s.live) { R.live = !!s.live; if (R.v && R.v.setLive) try { R.v.setLive(R.live, now); } catch (e) {} }
  }
}
function add(X, s) {
  const ac = E.ac, now = ac.currentTime, g = ac.createGain();
  g.gain.value = 0; g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(ambLevel(s), now + .05);   // нарастание — внутри звука (1,5–3 с)
  g.connect(X.bus);
  let sg = null;
  const send = SEND[famOf(s.id)] || 0;
  if (send && !S.lite) { sg = ac.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(E.rv.send); }
  const R = {id:s.id, g, sg, v:null, live:!!s.live, lite:!!S.lite, gone:false, missing:false};
  X.amb.set(s.id, R);
  const go = () => {
    if (R.gone || E.X !== X) return;
    const snd = soundOf(R.id); if (!snd) { R.missing = true; return; }   // семейство скрыто: слот молчит, но остаётся в миксе
    (snd.rec ? Promise.resolve(false) : worklet(ac, snd.fam.worklet)).then(ok => {
      if (R.gone || E.X !== X) return;
      try { R.v = snd.make(ac, g, {live:R.live, lite:R.lite, base:ambHooks.base(), worklet:ok}); AMB.stat.made++; }
      catch (e) { AMB.stat.errors++; R.err = String(e && e.message || e); try { console.warn('ambient: make failed', R.id, e); } catch (er) {} }
    });
  };
  if (CAT.done) go(); else ready.then(go);
  return R;
}
/** Убрать слот из графа: голос затихает (stop), потом всё отключается */
function drop(X, R, at, quick) {
  R.gone = true; X.amb.delete(R.id);
  const now = at ?? E.ac.currentTime; let end = now + .05;
  if (R.v) { try { end = Math.max(end, +R.v.stop(now) || now + 2); } catch (e) { end = now + 2; } }
  if (quick) { hold(R.g.gain, now); R.g.gain.setValueAtTime(0, now); }
  AMB.stat.stopped++;
  setTimeout(() => {
    for (const n of [R.g, R.sg, ...(R.v && Array.isArray(R.v.nodes) ? R.v.nodes : [])]) if (n) try { n.disconnect(); } catch (e) {}
  }, quick ? 50 : Math.min(4000, Math.max(0, (end - now) * 1000) + 150));
}
/** Микс останавливается (engine.stop): все слоты — прочь */
function stopAll(t, quick) { const X = this && this.amb ? this : E.X; if (!X || !X.amb) return; for (const R of [...X.amb.values()]) drop(X, R, t, quick); }
/** Голоса подстраиваются под основу тона (смена частоты, перекат, «Бесконечный режим») */
export function ambBase(f, t) {
  const X = E.X; if (!X || !X.amb) return;
  for (const R of X.amb.values()) if (R.v && R.v.setBase) try { R.v.setBase(f, t ?? E.ac.currentTime); } catch (e) {}
}
/** Для тестов и замеров: сколько слотов в графе, сколько голосов создано, узлов */
export function ambStat() {
  const X = E.X, list = X && X.amb ? [...X.amb.values()] : [];
  return {slots:list.length, voices:list.filter(R => R.v).length, missing:list.filter(R => R.missing).length,
    nodes:list.reduce((a, R) => a + (R.v && Array.isArray(R.v.nodes) ? R.v.nodes.length : 0), 0), ids:list.map(R => R.id), ...AMB.stat};
}
