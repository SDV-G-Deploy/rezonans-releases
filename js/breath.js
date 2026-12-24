/* «Дыхание»: ведущий ритм дыхания поверх плеера. Часы — performance.now(): фазы считаются от момента старта, а не
 * накоплением задержек таймеров, поэтому ошибка не копится (смена фазы — в пределах нескольких мс). Звуковая
 * подсказка — очень тихий удар маленькой чаши в начале вдоха и выдоха; её расписание — по часам звука на 20 с
 * вперёд, так что при погашенном экране (таймеры раз в секунду) она не опаздывает; время ставится с поправкой на
 * задержку вывода звука (clockMap), чтобы удар звучал вместе с кольцом. Вибрация — короткий толчок.
 * При «Волне» и «Объёмном» гид ведёт и громкость тона: вдох +2 дБ, задержка держит, выдох −2 дБ (living.js). */
import { BREATH } from './state.js';
import { t as tr } from './i18n/index.js';
import { E, clockMap } from './engine.js';
import { GUIDE, guideSyncAll } from './living.js';
import * as I from './instruments.js';

export const BR = {on:false, pat:'55', t0:0, key:-1, tm:0, cue:false, vib:false, onPhase:null, cues:[], cueUntil:0, withSound:false, log:[]};
const cycleOf = pat => BREATH[pat].ph.reduce((a, p) => a + p[1], 0);
/** Фаза в момент ms от старта → {i, kind, dur, p (0…1), left (с), n (номер фазы с начала)} */
export function phaseAt(pat, ms) {
  const ph = BREATH[pat].ph, cyc = cycleOf(pat), s = Math.max(0, ms) / 1000, k = Math.floor(s / cyc);
  let x = s - k * cyc;
  for (let i = 0; i < ph.length; i++) {
    if (x < ph[i][1] || i === ph.length - 1) return {i, kind:ph[i][0], dur:ph[i][1], p:Math.min(1, x / ph[i][1]), left:Math.max(0, ph[i][1] - x), n:k * ph.length + i, prev:ph[(i + ph.length - 1) % ph.length][0]};
    x -= ph[i][1];
  }
}
/** Размер кольца 0…1: вдох — растёт, выдох — сжимается, задержка — держит (плавно, синусом) */
export function ringAt(pat, ms) {
  const q = phaseAt(pat, ms), e = .5 - .5 * Math.cos(Math.PI * q.p);
  if (q.kind === 'in') return e;
  if (q.kind === 'out') return 1 - e;
  return q.prev === 'in' ? 1 : 0;
}
/** Названия фаз — из словаря (breath.ph.*) */
export const WORD = Object.defineProperties({}, Object.fromEntries(['in', 'hold', 'out'].map(k => [k, {get: () => tr('breath.ph.' + k), enumerable:true}])));
export function startBreath(pat, o = {}) {
  stopBreath();
  Object.assign(BR, {on:true, pat:BREATH[pat] ? pat : '55', t0:performance.now(), key:-1, cue:!!o.cue, vib:!!o.vib, withSound:!!E.mode, cueUntil:0, log:[]});
  GUIDE.ring = ms => ringAt(BR.pat, ms - BR.t0); GUIDE.on = true;
  loop();
}
export function stopBreath() {
  BR.on = false; clearTimeout(BR.tm);
  if (GUIDE.on) { GUIDE.on = false; guideSyncAll(); }   // громкость тона — снова своей волной
  const t = E.ac ? E.ac.currentTime : 0;
  BR.cues.forEach(c => { if (c.t > t) c.nodes.forEach(n => { try { n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }); });
  BR.cues = [];
}
/** Подсказка звуком включена / выключена на ходу (выключили — уже расписанные удары снимаем) */
export function setCue(on) {
  BR.cue = !!on; BR.cueUntil = 0;
  if (on) return;
  const t = E.ac ? E.ac.currentTime : 0;
  BR.cues.forEach(c => { if (c.t > t) c.nodes.forEach(n => { try { n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }); });
  BR.cues = [];
}
function loop() {
  clearTimeout(BR.tm); if (!BR.on) return;
  const now = performance.now(), el = now - BR.t0, q = phaseAt(BR.pat, el);
  if (q.n !== BR.key) {
    BR.key = q.n; BR.log.push({n:q.n, kind:q.kind, at:now});
    if (BR.log.length > 64) BR.log.shift();
    if (BR.onPhase) try { BR.onPhase(q); } catch (e) {}
  }
  if (BR.cue) scheduleCues(el);
  if (E.ac && E.mode && !E.paused && E.ac.state === 'running') guideSyncAll();
  if (E.mode) BR.withSound = true;
  // будим себя ровно к следующей смене фазы (но не реже 4 раз в секунду — для обратного отсчёта)
  BR.tm = setTimeout(loop, Math.max(1, Math.min(q.left * 1000 + 1, 250)));
}
/** Расписать тихие удары на 20 с вперёд по часам звука (начало вдоха — выше, выдоха — ниже, задержка — без звука) */
function scheduleCues(el) {
  if (!E.ac || !E.mode || E.paused || E.ac.state !== 'running') { if (BR.cues.length) { setCue(false); BR.cue = true; } return; }   // пауза: часы звука стоят — расписанное снимаем
  const ac = E.ac, ph = BREATH[BR.pat].ph, cyc = cycleOf(BR.pat) * 1000, at = ac.currentTime, map = clockMap(ac);
  BR.cues = BR.cues.filter(c => c.t > at - 30);
  let from = Math.max(BR.cueUntil, el + 30);
  const to = el + 20000;
  // начала фаз в интервале (from, to]
  for (let k = Math.floor(from / cyc); k * cyc <= to; k++) {
    let s = k * cyc;
    for (const [kind, d] of ph) {
      if (s > from && s <= to && kind !== 'hold') {
        const t = map.toAudio(BR.t0 + s);   // слышно ровно в начале фазы (задержка вывода учтена)
        if (t > at + .01) cue(kind, t);
      }
      s += d * 1000;
    }
  }
  BR.cueUntil = to;
}
let cueBus = null;
function cue(kind, t) {
  const ac = E.ac;
  if (!cueBus || cueBus.context !== ac) { cueBus = ac.createGain(); cueBus.gain.value = .5; cueBus.connect(E.out); }
  const f = I.fold(cueF(), kind === 'in' ? 520 : 260, kind === 'in' ? 1040 : 520);
  const cap = I.capture(() => I.strikeBowl(ac, cueBus, f, t, {velocity:.3, mallet:'suede', modes:3, pan:0, decay:5, gain:.6}));
  BR.cues.push({t, kind, nodes:cap.nodes});
}
let cueF = () => 432;
/** откуда брать частоту подсказки (ставит интерфейс: текущая частота) */
export const setCueFreq = fn => { cueF = fn; };
