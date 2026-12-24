/* «Премиальная отделка» (заготовка 1.8): живые значки слоёв, ночной экран, «Тишина», диск частоты,
 * «мягче ↔ ярче», «вместе с музыкой». Подключение к ui.js — несколько строк (см. docs/prep18-polish.md):
 *   initPolish(api) в конце startUi(); layerIcon(k) в tileHtml(); polishFreq() в freqUi();
 *   nightActive() в frame(); polishSettingsHtml() / polishSettingsClick(b) в settingsSheet(). */
import { E, hooks } from '../engine.js';
import { S, nameOf } from '../state.js';
import { t } from '../i18n/index.js';
import { NATIVE } from '../native.js';
import { WEB } from '../web.js';
import { hm, sentJoin } from '../i18n/index.js';
import { isOpen } from '../layers.js';
import { reduced } from '../visual.js';
import { P, savePolish, NIGHT_AUTO_OPTS } from './store.js';
import { layerIcon, levels, levelsOn, ICON_STAT } from './icons.js';
import { H, hush, syncHush, canHush } from './hush.js';
import { openNight, closeNight, nightActive, paint as nightPaint, initNight, nightNewPlay, autoCheck, N, nightLang } from './night.js';
import { Rotary } from './rotary.js';
import { syncTilt, setTilt, tiltOf, tiltKey, tiltWord, tiltState } from './character.js';
import { initMix, setMix, mixOn, reloadMix } from './mixwith.js';

export { layerIcon, nightActive, tiltOf };
const $ = s => document.querySelector(s);
const sv = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  hush: '<path d="M4 9.5h3l4-3.5v12l-4-3.5H4z"/><path d="M15 9.5c1.6 1.6 1.6 3.4 0 5" opacity=".55"/><path d="M17.5 7.5c2.6 2.6 2.6 6.4 0 9" opacity=".3"/>',
  moon: '<path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z"/>'
};
let A = {}, D1 = null, D2 = null, lastG = null, lastKey = '';

function inject() {
  // «Тишина» и «Ночь» — по бокам большой кнопки
  const row = $('.playrow'), big = $('#npPlay');
  const hb = document.createElement('button'); hb.className = 'side'; hb.id = 'hushBtn'; hb.setAttribute('aria-label', t('hush.aria'));
  hb.innerHTML = sv(I.hush) + `<span>${t('hush.btn')}</span>`;
  const nb = document.createElement('button'); nb.className = 'side'; nb.id = 'nightBtn'; nb.setAttribute('aria-label', t('nightScr.aria'));
  nb.innerHTML = sv(I.moon) + `<span data-i18n="nightScr.btn">${t('nightScr.btn')}</span>`; nb.dataset.i18nAria = 'nightScr.aria';
  row.insertBefore(hb, big); row.appendChild(nb); row.classList.add('pr3');
  hb.onclick = () => { if (H.on) hush(); else if (hush()) A.toast(t('hush.toast')); paintHush(); };
  nb.onclick = () => openNight(false);
  // «Характер» — не под плитками (1.8, слияние с 1.7: плеер 1.7 занимает 390×844 почти без запаса), а в меню «⋯»
  // плеера микса: строка tiltMenuHtml() → лист openTilt()
  // диск: переключатель «Линейка / Диск» в «Частотах» и место для диска (там и в плеере чистого тона)
  const seg = document.createElement('span'); seg.className = 'seg rot-sw'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', t('dial.aria')); seg.dataset.i18nAria = 'dial.aria';
  seg.innerHTML = `<button data-dm="0" data-i18n="dial.ruler">${t('dial.ruler')}</button><button data-dm="1" data-i18n="dial.disc">${t('dial.disc')}</button>`;
  $('#ruler1').before(seg);
  seg.onclick = e => { const b = e.target.closest('[data-dm]'); if (!b) return; P.dial = b.dataset.dm === '1'; savePolish(); paintDial(); };
  const h1 = document.createElement('div'); h1.id = 'rot1'; $('#ruler1').after(h1);
  const h2 = document.createElement('div'); h2.id = 'rot2'; $('#npPure').prepend(h2);
  const cfg = {get:A.getF, set:v => A.setF(v), end:() => A.endF(), name:f => { const n = nameOf(f); return n === t('freq.custom') ? '' : n; }};
  D1 = new Rotary(h1, {...cfg, size:'big', center:() => $('#dval').click()});
  D2 = new Rotary(h2, {...cfg, size:'small', label:'dial.pureAria', center:() => $('#npVal').click()});
}

function paintHush() {
  const b = $('#hushBtn'); if (!b) return;
  b.disabled = !H.on && !canHush(); b.setAttribute('aria-pressed', H.on);
  b.querySelector('span').textContent = t(H.on ? 'common.cancel' : 'hush.btn');
  b.setAttribute('aria-label', t(H.on ? 'hush.cancelAria' : 'hush.aria'));
}
/* ---------- «Характер»: строка меню «⋯» и свой лист ---------- */
const TILT_IC = '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>';
/** строка в меню «⋯» плеера микса (ui.js moreSheet) */
export const tiltMenuHtml = () => `<button class="mrow" data-m="tilt">${sv(TILT_IC)}<div><b>${t('tilt.menu')}</b><small>${t('tilt.menuSub')} · ${t('tilt.now', {v:`<span id="tiltMenuV">${tiltWord(tiltOf())}</span>`})}</small></div></button>`;
export function openTilt() {
  A.sheet(`${A.head(t('tilt.title'), t('tilt.sub'))}
    <div class="tilt"><label for="tiltIn"><span>${t('tilt.nowCap')}</span><b id="tiltV"></b></label>
    <div class="tilt-r"><span aria-hidden="true">${t('tilt.softer')}</span><input type="range" id="tiltIn" min="-100" max="100" step="5" aria-describedby="tiltNote"><span aria-hidden="true">${t('tilt.brighter')}</span></div></div>
    <p class="hint" id="tiltNote">${t('tilt.note')}</p>
    <div class="acts"><button type="button" class="btn ghost" data-tilt0>${t('tilt.reset')}</button><button type="button" class="btn" data-close>${t('common.done')}</button></div>`, {name:'tilt',
    input: e => { if (e.target.id !== 'tiltIn') return; setTilt(+e.target.value / 100); paintTilt(); },
    click: e => { if (e.target.closest('[data-tilt0]')) { setTilt(0); paintTilt(); } }});
  const ti = $('#tiltIn'); if (ti) ti.ondblclick = () => { setTilt(0); paintTilt(); };
  paintTilt();
}
function paintTilt() {
  const v = tiltOf(), ti = $('#tiltIn'); if (!ti) return;
  if (document.activeElement !== ti || +ti.value !== Math.round(v * 100)) ti.value = Math.round(v * 100);
  $('#tiltV').textContent = tiltWord(v);
  ti.setAttribute('aria-valuetext', tiltWord(v));
}
function paintDial() {
  document.body.classList.toggle('dialmode', P.dial);
  document.querySelectorAll('.rot-sw [data-dm]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.dm === '1') === P.dial));
  if (P.dial) { if (S.view === 'freq') D1.draw(); if (isOpen('np') && A.curMode() === 'pure') D2.draw(); }
}
/** Значки «живые» только пока видны: плеер открыт, микс звучит, экран не погашен и не ночной, движение разрешено */
function gateLevels() {
  const want = isOpen('np') && E.mode === 'mix' && !E.paused && !document.hidden && !nightActive() && !reduced();
  if (want !== levelsOn()) levels(want);
}
function onUi() {
  syncHush(); paintHush();
  const g = E.X || E.P, key = A.curMode() + '|' + tiltKey();   // новый граф звука или другая сцена / микс = новый запуск:
  if (g && (g !== lastG || key !== lastKey)) nightNewPlay();    // ночной экран снова может открыться сам
  lastG = g; lastKey = key;
  document.body.classList.toggle('np-pure', A.curMode() === 'pure');
  syncTilt(); paintTilt();
  paintDial(); nightPaint(); gateLevels();
}
/** Хук ui.js: настройки пришли из импорта */
export const polishReload = () => { reloadMix(); if (D1) onUi(); };
/** Хук ui.js: сменились сцена / микс (applyPreset) */
export const polishUi = () => { if (D1) onUi(); };
export function polishFreq() { if (!D1) return; if (!D1.drag && S.view === 'freq') D1.draw(); if (!D2.drag && isOpen('np')) D2.draw(); }

/* ---------- настройки ---------- */
export function polishSettingsHtml() {
  const chip = ([v, l]) => `<button class="chip" data-pz="na" data-v="${v}" aria-pressed="${P.nightAuto === v}">${l}</button>`;
  const at = h => hm(new Date(2000, 0, 1, h));
  return `<div class="fld sep"><span>${t('nightScr.auto')}</span><div class="chips">${NIGHT_AUTO_OPTS().map(chip).join('')}</div></div>
    <p class="hint">${t('nightScr.autoHint', {from:at(22), to:at(5)})}</p>
    ${WEB ? '' : `<div class="opt"><div><b>${t('mixwith.title')}</b><small>${sentJoin(t('mixwith.sub'), NATIVE ? '' : t('mixwith.androidOnly'))}</small></div><button class="sw" data-pz="mix" aria-pressed="${mixOn()}" aria-label="${t('mixwith.title')}"></button></div>`}`;
}
/** → true, если нажатие обработано здесь */
export function polishSettingsClick(b) {
  const z = b && b.dataset.pz; if (!z) return false;
  if (z === 'na') { P.nightAuto = +b.dataset.v; savePolish(); document.querySelectorAll('[data-pz=na]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (z === 'mix') { setMix(!P.mixOthers); b.setAttribute('aria-pressed', P.mixOthers); }
  return true;
}

/** api: {getF, setF(v), endF(), togglePlay(), toast(msg), curMode(), sheet, head, blocked() — сейчас знакомство 1.7: ночной экран сам не открывается} */
export function initPolish(api) {
  A = api; inject();
  const u0 = hooks.ui; hooks.ui = () => { u0(); onUi(); };
  initMix(hooks);
  initNight({togglePlay:api.togglePlay, changed:() => { gateLevels(); hooks.ui(); }, blocked:api.blocked || (() => false)});
  H.onChange = () => { paintHush(); nightPaint(); };
  document.addEventListener('visibilitychange', gateLevels);
  // открытие / закрытие плеера не всегда проходит через hooks.ui
  new MutationObserver(() => { gateLevels(); onUiSoon(); }).observe($('#np'), {attributes:true, attributeFilter:['class']});
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', gateLevels);
  onUi();
  // для тестов и отладки
  window.__rezPolish = {P, H, N, ICON_STAT, tiltState, tiltKey, hush, openNight, closeNight, autoCheck, levelsOn, D1:() => D1, D2:() => D2};
}
/** 1.9: смена языка — подписи кнопок, переключателя и дисков, ночной экран */
export function polishLang() {
  if (!D1) return;
  paintHush(); D1.relabel(); D2.relabel(); nightLang();
}
let soonT = 0;
const onUiSoon = () => { if (!soonT) soonT = setTimeout(() => { soonT = 0; onUi(); }, 0); };
