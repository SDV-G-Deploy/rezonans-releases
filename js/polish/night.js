/* Ночной экран: чёрный во весь экран (OLED не светится), только тусклое дышащее кольцо и сколько осталось по таймеру.
 * Двойное касание — пауза / продолжить, свайп вниз (или «Назад») — выйти, удержание — «Тишина».
 * Сам включается, если звук идёт, экран не трогали N секунд и сейчас ночь (22:00–5:00) или играет сцена «Сна».
 * Пока он открыт, интерфейс под ним скрыт (visibility), анимация чаши и опрос значков остановлены; время обновляется
 * раз в секунду таймером, а не кадрами. Раз в минуту содержимое чуть смещается — от выгорания экрана. */
import { E } from '../engine.js';
import { S, SC, todOf } from '../state.js';
import { openLayer, closeLayer, isOpen } from '../layers.js';
import { P, savePolish } from './store.js';
import { hush, H } from './hush.js';
import { tick } from './rotary.js';
import { t } from '../i18n/index.js';

const $ = s => document.querySelector(s);
export const N = {cb:{togglePlay() {}, changed() {}, blocked:() => false}, lastInput:Date.now(), suppress:false, opens:0};
export const nightActive = () => document.body.classList.contains('night');
const mmss = s => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

function build() {
  const d = document.createElement('div');
  d.id = 'night'; d.className = 'night'; d.hidden = true;
  d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', t('nightScr.aria')); d.dataset.i18nAria = 'nightScr.aria';
  d.innerHTML = `<div class="nt-box"><div class="nt-ring" aria-hidden="true"><i></i></div>
    <div class="nt-time" id="ntTime"></div><div class="nt-state" id="ntState" aria-live="polite"></div></div>
    <p class="nt-hint" id="ntHint" data-i18n="nightScr.hint">${t('nightScr.hint')}</p>
    <p class="nt-bright" id="ntBright" data-i18n="nightScr.bright" hidden>${t('nightScr.bright')}</p>
    <div class="nt-acts"><button data-nt="play">${t('aria.pause')}</button><button data-nt="hush" data-i18n="hush.btn">${t('hush.btn')}</button><button data-nt="exit" data-i18n="nightScr.exit">${t('nightScr.exit')}</button></div>`;
  document.body.appendChild(d);
  gestures(d);
  d.querySelector('.nt-acts').onclick = e => { const b = e.target.closest('[data-nt]'); if (!b) return;
    const a = b.dataset.nt; if (a === 'play') { N.cb.togglePlay(); paint(); } else if (a === 'hush') doHush(); else closeNight(); };
  d.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNight(); } });
  return d;
}
const el = () => $('#night') || build();
let iv = 0, hintT = 0, stateT = 0, shift = 0;
function say(txt, ms = 2200) { const s = $('#ntState'); s.textContent = txt; s.classList.add('show'); clearTimeout(stateT); stateT = setTimeout(() => s.classList.remove('show'), ms); }
function showHint(ms = 3000) { const h = $('#ntHint'); h.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('show'), ms); }
function doHush() { if (hush()) { say(t('nightScr.hushing'), 3200); tick(true); } else if (!H.on) say(t(E.paused ? 'nightScr.already' : 'nightScr.back')); paint(); }

/** Перерисовать то, что зависит от состояния звука (вызывается из хука интерфейса и раз в секунду) */
export function paint() {
  const d = $('#night'); if (!d || d.hidden) return;
  const live = !!E.mode && !E.paused && !H.on;
  d.classList.toggle('live', live);
  const left = E.endAt && E.ac ? E.endAt - E.ac.currentTime : 0;
  const tm = $('#ntTime'), txt = !E.mode ? t('nightScr.ended') : left > 0 ? mmss(left) : '';
  if (tm.textContent !== txt) tm.textContent = txt;
  tm.setAttribute('aria-label', !E.mode ? txt : left > 0 ? t('nightScr.left', {n:Math.ceil(left / 60)}) : '');
  d.querySelector('[data-nt=play]').textContent = t(E.paused ? 'aria.resume' : 'aria.pause');
  d.querySelector('[data-nt=play]').disabled = !E.mode;
}
function everySecond() {
  if (document.hidden) return;
  paint();
  // от выгорания: раз в минуту сместить на несколько пикселей по кругу
  const m = Math.floor(Date.now() / 60000);
  if (m !== shift) { shift = m; const a = m * 2.4; $('#night .nt-box').style.translate = `${(Math.cos(a) * 6).toFixed(1)}px ${(Math.sin(a) * 10).toFixed(1)}px`; }
}
export function openNight(auto) {
  const d = el(); if (!d.hidden) return;
  d.hidden = false; document.body.classList.add('night'); N.opens++;
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) { d.dataset.tc = meta.content; meta.content = '#000000'; }
  openLayer('night', domClose);
  paint(); clearInterval(iv); iv = setInterval(everySecond, 1000);
  showHint(auto ? 4000 : 3000);
  const b = $('#ntBright'); b.hidden = P.nightHint >= 3;
  if (!b.hidden) { P.nightHint++; savePolish(); setTimeout(() => { b.hidden = true; }, 7000); }
  d.tabIndex = -1; d.focus({preventScroll:true});
  N.cb.changed(true);
}
function domClose() {
  const d = $('#night'); if (!d || d.hidden) return;
  d.hidden = true; document.body.classList.remove('night'); clearInterval(iv); iv = 0;
  const meta = document.querySelector('meta[name=theme-color]'); if (meta && d.dataset.tc) meta.content = d.dataset.tc;
  N.lastInput = Date.now(); N.suppress = true;   // вышли сами — до следующего запуска звука сам не откроется
  N.cb.changed(false);
}
export function closeNight() { if (!closeLayer('night')) domClose(); }

function gestures(d) {
  let st = null, lastTap = 0;
  d.addEventListener('pointerdown', e => {
    if (e.target.closest('.nt-acts button')) return;
    st = {y:e.clientY, x:e.clientX, t:performance.now(), long:false};
    try { d.setPointerCapture(e.pointerId); } catch (er) {}
    st.lp = setTimeout(() => { if (st && !st.moved) { st.long = true; doHush(); } }, 650);
  });
  d.addEventListener('pointermove', e => { if (!st) return; if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 12) { st.moved = true; clearTimeout(st.lp); } });
  const up = e => {
    if (!st) return; const s = st; st = null; clearTimeout(s.lp);
    if (s.long || e.type === 'pointercancel') return;
    const dy = e.clientY - s.y, dt = performance.now() - s.t;
    if (dy > 90 || (dy > 40 && dy / dt > .6)) { closeNight(); return; }
    if (s.moved) return;
    const now = performance.now();
    if (now - lastTap < 330) { lastTap = 0; N.cb.togglePlay(); say(t(E.paused ? 'aria.pause' : 'nightScr.playing')); paint(); }
    else { lastTap = now; showHint(); }
  };
  d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
  d.addEventListener('contextmenu', e => e.preventDefault());
}

/* ---------- сам по себе ---------- */
const sleepy = () => { const sc = S.scene >= 0 && SC[S.scene]; return (sc && sc.tod === 'sleep') || todOf(new Date().getHours()) === 'sleep'; };
/** Автотесты (navigator.webdriver) ночной экран сами не получают — иначе он закрыл бы плеер в чужих долгих прогонах;
 *  проверка самого автозапуска ставит window.__rezNightAuto = true */
const autoAllowed = () => !navigator.webdriver || window.__rezNightAuto === true;
export function autoCheck(now = Date.now()) {
  if (!P.nightAuto || nightActive() || N.suppress || document.hidden || !autoAllowed()) return false;
  if (N.cb.blocked() || document.body.classList.contains('intro')) return false;   // 1.7: не во время знакомства и не в его запуске
  if (!E.mode || E.paused || isOpen('sheet')) return false;
  if (!sleepy() || now - N.lastInput < P.nightAuto * 1000) return false;
  openNight(true); return true;
}
export function initNight(cb) {
  Object.assign(N.cb, cb);
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { N.lastInput = Date.now(); }, {capture:true, passive:true});
  setInterval(() => { if (!document.hidden) autoCheck(); }, 5000);
}
/** новый запуск звука: снова можно открываться самому */
/** 1.9: смена языка — перевести уже построенный ночной экран */
export function nightLang() {
  const d = $('#night'); if (!d) return;
  d.setAttribute('aria-label', t('nightScr.aria'));
  d.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  paint();
}
export const nightNewPlay = () => { N.suppress = false; N.lastInput = Date.now(); };
