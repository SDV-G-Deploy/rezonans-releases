/* 2.2: микс ссылкой. Весь микс лежит в самой ссылке после # — на сервер он не уходит и нигде не хранится.
 * Формат (менять нельзя: старые ссылки должны открываться всегда): #mix=1.<base64url(JSON)>
 *   1 — версия формата; JSON: {n имя, c id сцены, b основа Гц, a [[id звука, громкость, живой 0|1]…],
 *   l {включённый слой: его поля}, r помещение, v громкость, w волна, e бесконечный, t характер, s простор 0}.
 * Чужим данным не верим: длина ограничена, всё проходит через normMix (state.js), текст выводится только через esc(). */
import { normMix, normL, sceneIndex, clone } from './state.js';

export const SHARE_URL = 'https://sdv-g-deploy.github.io/rezonans-releases/';
export const SHARE_MAX = 6000;
const enc = s => btoa(Array.from(new TextEncoder().encode(s), c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = s => new TextDecoder('utf-8', {fatal:true}).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

/** Микс (как в S.mixes) → ссылка; '' — в нём ничего не включено. Выключенные слои и таймер не передаются. */
export function shareLink(m, scene = '') {
  const o = {}, L1 = normL(m.L), l = {};
  for (const k in L1) if (L1[k].on) l[k] = L1[k];   // все поля, даже обычные: умолчания в новых версиях могут стать другими
  const a = (m.amb || []).filter(x => x.on).map(x => [x.id, x.vol, x.live ? 1 : 0]);
  if (!a.length && !Object.keys(l).length) return '';
  if (m.name) o.n = m.name; if (scene) o.c = scene;
  o.b = m.base; if (a.length) o.a = a; if (Object.keys(l).length) o.l = l;
  if (m.room && m.room !== 'room') o.r = m.room; o.v = m.mvol;
  if (m.wave && m.wave.on) o.w = m.wave; if (m.evo) o.e = 1; if (m.tilt) o.t = m.tilt; if (m.space === false) o.s = 0;
  return SHARE_URL + '#mix=1.' + enc(JSON.stringify(o));
}
/** Есть ли в тексте ссылка на микс (хеш страницы, вставленный текст, rezonans://mix/…) */
export const hasShare = s => /(?:#mix=|rezonans:\/\/mix\/)/i.test(String(s || '').slice(0, 20000));
/** → {mix, scene} | {err:'bad' | 'new'}: 'new' — ссылка из более новой версии приложения */
export function readShare(s) {
  const m = /(?:#mix=|rezonans:\/\/mix\/)(\d{1,3})\.([A-Za-z0-9_-]+)/i.exec(String(s || '').slice(0, 20000));
  if (!m) return {err:'bad'};
  if (+m[1] > 1) return {err:'new'};
  if (m[2].length > SHARE_MAX) return {err:'bad'};
  try {
    const o = JSON.parse(dec(m[2])); if (!o || typeof o !== 'object' || Array.isArray(o)) return {err:'bad'};
    const amb = (Array.isArray(o.a) ? o.a : []).slice(0, 6).filter(Array.isArray).map(x => ({id:x[0], vol:x[1], on:1, live:!!x[2]}));
    const name = typeof o.n === 'string' ? o.n.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
    const L = {}, src = o.l && typeof o.l === 'object' ? o.l : {};
    for (const k in normL({})) L[k] = Object.prototype.hasOwnProperty.call(src, k) ? src[k] : {on:0};   // чего нет в ссылке — выключено
    const mix = normMix({name:name || '-', base:o.b, L, wave:o.w, space:o.s !== 0, room:o.r, mvol:o.v, timer:0, evo:!!o.e, tilt:o.t, amb});
    if (!name) mix.name = '';
    if (!mix.amb.length && !Object.values(mix.L).some(x => x && x.on)) return {err:'bad'};
    mix.mvol = Math.min(mix.mvol, 90);   // чужая ссылка не должна оглушить
    return {mix:clone(mix), scene:typeof o.c === 'string' && sceneIndex(o.c) >= 0 ? o.c : ''};
  } catch (e) { return {err:'bad'}; }
}
