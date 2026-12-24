/* «Тишина»: всё плавно затихает за 3 с (кривая «косинус» — без ступеньки в конце) и встаёт на паузу.
 * Повторное нажатие во время затихания — отмена (звук возвращается за полсекунды).
 * Пауза после затихания — обычная pause() движка: «Играть» продолжает с того же места с мягким нарастанием. */
import { E, hold, pause, outLevel } from '../engine.js';

export const HUSH_S = 3;
export const H = {on:false, tok:0, onChange() {}};
const CURVE = (() => { const n = 64, c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = .5 + .5 * Math.cos(Math.PI * i / (n - 1)); return c; })();

export const canHush = () => !!E.mode && !E.paused && !!E.ac;
/** → true, если затихание началось (false — нечего глушить или это была отмена) */
export function hush() {
  if (H.on) { cancelHush(); return false; }
  if (!canHush()) return false;
  const ac = E.ac, g = E.out.gain, t = ac.currentTime, v = g.value, tok = ++H.tok;
  hold(g, t);
  const c = CURVE.map(x => x * v); c[c.length - 1] = 0;
  try { g.setValueCurveAtTime(c, t + .01, HUSH_S); } catch (e) { g.linearRampToValueAtTime(0, t + HUSH_S); }
  H.on = true; H.onChange(true);
  setTimeout(() => {
    if (tok !== H.tok || !H.on) return;
    H.on = false;
    if (E.mode && !E.paused) pause();   // pause() ещё 0,25 с ведёт общий выход к нулю — он уже там
    H.onChange(false);
  }, HUSH_S * 1000 + 60);
  return true;
}
export function cancelHush() {
  if (!H.on) return;
  H.on = false; H.tok++;
  if (E.ac && E.mode && !E.paused) { const t = E.ac.currentTime; hold(E.out.gain, t); E.out.gain.linearRampToValueAtTime(outLevel(), t + .5); }
  H.onChange(false);
}
/** Вызывать из хука интерфейса: пауза / стоп другим путём во время затихания — затихание забыто
 *  (иначе после «Пауза → Играть» отложенная пауза сработала бы на уже продолженном звуке) */
export function syncHush() { if (H.on && (E.paused || !E.mode)) { H.on = false; H.tok++; H.onChange(false); } }
