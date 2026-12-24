/* «Характер: мягче ↔ ярче» для микса. Наклон АЧХ двумя пологими полками на шине микса (E.X.bus → полки → E.out):
 * ярче — верх (от ~2,8 кГц) до +4,5 дБ, низ (до ~220 Гц) до −2 дБ; мягче — наоборот (верх до −6 дБ, низ до +2 дБ).
 * Высота звука не меняется: фильтр меняет только громкость обертонов, а не частоты. Эхо зала идёт через шину —
 * наклоняется вместе со звуком. При 0 фильтров в графе нет вовсе (звук бит в бит как в 1.6).
 * Значение хранится у самой сцены / микса (1.8): S.sceneTilt[id сцены] (1.9; раньше — индекс), mix.tilt сохранённого микса (входит в
 * экспорт), S.tilt — свой несохранённый микс. */
import { E, glideTo } from '../engine.js';
import { S, SC, save } from '../state.js';
import { clampT } from './store.js';
import { t } from '../i18n/index.js';

const HI = {f:2800, up:4.5, down:6}, LO = {f:220, up:2, down:2};
export const tiltKey = () => S.scene >= 0 && SC[S.scene] ? 'scene:' + SC[S.scene].id : S.mixId ? 'mix:' + S.mixId : 'custom';
const curMix = () => !(S.scene >= 0 && SC[S.scene]) && S.mixId ? S.mixes.find(m => m.id === S.mixId) : null;
/** «Характер» того, что выбрано сейчас (key — только для совместимости с тестами заготовки: 'scene:<id>' | 'mix:<id>' | 'custom') */
export function tiltOf(key = tiltKey()) {
  if (key.startsWith('scene:')) { const id = key.slice(6); return SC.some(s => s.id === id) ? S.sceneTilt[id] || 0 : 0; }   // 1.9: по id сцены
  if (key.startsWith('mix:')) { const m = S.mixes.find(x => x.id === key.slice(4)); return m ? m.tilt || 0 : 0; }
  return S.tilt || 0;
}
const dbs = v => v >= 0 ? {hi:HI.up * v, lo:-LO.down * v} : {hi:HI.down * v, lo:-LO.up * v};

function wire(X) {
  const ac = E.ac, ls = ac.createBiquadFilter(), hs = ac.createBiquadFilter();
  ls.type = 'lowshelf'; ls.frequency.value = LO.f; hs.type = 'highshelf'; hs.frequency.value = HI.f;
  const d = dbs(tiltOf()); ls.gain.value = d.lo; hs.gain.value = d.hi;
  // в одном такте JS: отключение и подключение применяются движком звука вместе — без щелчка
  try { X.bus.disconnect(E.out); } catch (e) {}
  X.bus.connect(ls); ls.connect(hs); hs.connect(E.out);
  X.tilt = {ls, hs};
}
/** Привести граф в соответствие: вызывать после каждой смены микса / сцены и при движении ползунка */
export function syncTilt(glide = .25) {
  const X = E.X; if (!X || !E.ac) return;
  const v = tiltOf();
  if (!X.tilt) { if (v) wire(X); return; }
  const d = dbs(v), t = E.ac.currentTime;
  glideTo(X.tilt.ls.gain, d.lo, t, glide); glideTo(X.tilt.hs.gain, d.hi, t, glide);
}
export function setTilt(v) {
  v = clampT(v);
  if (S.scene >= 0 && SC[S.scene]) { const id = SC[S.scene].id; if (v) S.sceneTilt[id] = v; else delete S.sceneTilt[id]; }
  else { const m = curMix(); if (m) m.tilt = v; }
  S.tilt = v;   // и как «текущее»: «Сохранить микс» берёт его в новый микс
  save(); syncTilt(.08);
}
export const tiltWord = v => !v ? t('tilt.asIs') : t(v < 0 ? 'tilt.softerBy' : 'tilt.brighterBy', {p:Math.round(Math.abs(v) * 100)});
/** Для тестов: текущие усиления полок (дБ) или null */
export const tiltState = () => E.X && E.X.tilt ? {lo:E.X.tilt.ls.gain.value, hi:E.X.tilt.hs.gain.value} : null;
