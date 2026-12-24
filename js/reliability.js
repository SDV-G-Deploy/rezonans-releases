/* «Играет до утра» (1.8): звук не должен обрываться ночью.
 *
 *  1. Мастер «Чтобы звук не обрывался» — 2–3 шага: работа в фоне без ограничений, на Samsung — список
 *     «Приложения, которые никогда не спят», итог. Показывается один раз после первого долгого прослушивания,
 *     из карточки «Ночью звук прерывался…» и из настроек.
 *  2. Журнал перерывов: натив (ReliabilityJournal.java) замечает смерть процесса, остановку сервиса, падение
 *     движка WebView; здесь — то, что видно только из JS: система приостановила AudioContext (> 10 с) и
 *     «замирание» (часы звука стояли, хотя должны были идти). Всё хранится только на телефоне.
 *  3. «Тихая ночь» (ночной / детский режим): потолок громкости после лимитера (E.cap), нарастание не короче 10 с,
 *     таймер обязателен. На экране — без децибел.
 *
 * Подключение (ui.js): initReliability({sheet, closeSheet, head, toast, sheetName}) в конце startUi();
 * relSettingsHtml() / relSettingsClick(btn) / relSettingsInput(el) — в лист настроек; relCard() — в renderListen();
 * nightOn() — в timerSheet (убрать «Без таймера»). Хранится в общем состоянии S.rel (схема 2; до слияния с 1.7 —
 * отдельный ключ 'rezonans.rel', его переносит state.js). «Тихая ночь» входит в экспорт / импорт. */
import { NATIVE, nat, appInfo } from './native.js';
import { WEB } from './web.js';
import { E, FADE, hooks, setCeiling, armTimer } from './engine.js';
import { S, save as saveS, NIGHT_TIMERS, durShort } from './state.js';
import { t, hm as hmL, dayMonth } from './i18n/index.js';

/** Сколько должно прозвучать за одно прослушивание, чтобы предложить мастер (с) */
export const LONG_SESSION = 20 * 60;
/** Потолок громкости «Тихой ночи»: ползунок 10…100 → −21,6…0 дБ; по умолчанию 50 → −12 дБ */
export const NIGHT = {minDb: -24, def: 50, min: 10, fadeIn: 10, resume: 4, timers: NIGHT_TIMERS, timerDef: 45};
/** Перерывы, о которых стоит сказать (остальные — действия самого человека) */
const SHOWN = ['processDeath', 'serviceKilled', 'rendererGone', 'activityDestroyed', 'fgsRefused', 'osSuspend', 'gap'];
const CARD_DAYS = 3;

const num = (v, d, a, b) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;
/** Всё своё — в S.rel (state.js normRel): night {on, max, timer}, wiz, longDone, pending, seenUpTo, web, webId */
export const R = S.rel;
const save = () => saveS();

/* ================= «Тихая ночь» ================= */
const FADE0 = {...FADE};
export const nightOn = () => R.night.on;
/** ползунок → множитель громкости (после лимитера, поэтому это настоящий потолок) */
export const ceilOf = v => 10 ** ((NIGHT.minDb * (1 - num(v, NIGHT.def, NIGHT.min, 100) / 100)) / 20);
export function applyNight(tau = 1.2) {
  const on = R.night.on;
  // нарастание не короче 10 с при любом запуске (и с выключенным «Мягким стартом»); смену режима на ходу не трогаем
  FADE.soft = on ? Math.max(FADE0.soft, NIGHT.fadeIn) : FADE0.soft;
  FADE.plain = on ? Math.max(FADE0.plain, NIGHT.fadeIn) : FADE0.plain;
  FADE.pure = on ? Math.max(FADE0.pure, NIGHT.fadeIn) : FADE0.pure;
  FADE.resume = on ? Math.max(FADE0.resume, NIGHT.resume) : FADE0.resume;
  setCeiling(on ? ceilOf(R.night.max) : 1, tau);
}
export function setNight(on) { R.night.on = !!on; save(); applyNight(); if (on && E.mode && !(S.timer > 0)) armTimer(); }   // armTimer → hooks.beforeArm ставит таймер
export function setNightMax(v) { R.night.max = Math.round(num(v, NIGHT.def, NIGHT.min, 100)); save(); if (R.night.on) applyNight(.3); }
export function setNightTimer(v) { if (NIGHT.timers.includes(+v)) { R.night.timer = +v; save(); } }
/** hooks.beforeArm (engine.armTimer): в «Тихой ночи» без таймера не играем */
function needTimer() { if (R.night.on && !(S.timer > 0)) S.timer = R.night.timer; }

/* ================= состояние телефона ================= */
/** → {sdk, samsung, oneUi, ignoring, bucket, bucketName, backgroundRestricted, powerSave, notifications,
 *     canNeverSleeping, canRequestExemption} или null (браузер / старая оболочка без метода) */
export async function status() {
  if (!NATIVE) return null;
  const r = await nat('reliabilityStatus');
  if (!(r && typeof r.ignoring === 'boolean')) return null;
  // 1.9: сборка для Google Play — без системного окна исключения, только экраны настроек (натив и так скажет false)
  if (r.channel === 'play' || (await appInfo() || {}).channel === 'play') r.canRequestExemption = false;
  return r;
}
/** Что мешает (по порядку шагов). На Samsung список «никогда не спят» не прочитать — верим ответу человека. */
export function issues(st) {
  if (!st) return [];
  const out = [];
  if (!st.ignoring || st.backgroundRestricted || st.bucket >= 45) out.push('bg');
  if (st.samsung && !R.wiz.samsungOk) out.push('never');
  if (st.powerSave) out.push('powerSave');
  return out;
}

/* ================= журнал перерывов ================= */
export async function journal() {
  if (!NATIVE) return R.web.slice();
  const r = await nat('journal');
  return r && Array.isArray(r.events) ? r.events : [];
}
/** Перерыв, замеченный в JS. В браузере — в S.rel.web (для проверки без телефона). */
export async function report(kind, at = Date.now(), detail = '') {
  if (NATIVE) { const r = await nat('journalAdd', {kind, at: Math.round(at), detail}); return !!(r && r.added); }
  R.web.push({id: R.webId++, kind, at: Math.round(at), start: 0, detail, user: false, seen: false});
  R.web = R.web.slice(-30); save(); return true;
}
export async function ack(upTo) {
  R.seenUpTo = Math.max(R.seenUpTo, upTo || 0); save();
  if (NATIVE) await nat('journalAck', {upTo});
  else R.web.forEach(e => { if (e.id <= upTo) e.seen = true; });
}
const unseen = evs => evs.filter(e => e && SHOWN.includes(e.kind) && !e.user && !e.seen && e.id > R.seenUpTo
  && Date.now() - e.at < CARD_DAYS * 864e5);
const crashy = e => e.kind === 'processDeath' && /^(crash|crashNative|anr|initFailure)\//.test(e.detail || '');

const hm = at => hmL(at);   // 1.9: время по языку (Intl)
/** 'night' | 'today' | 'yesterday' | 'date' */
function whenKind(at, now = Date.now()) {
  const d = new Date(at), n = new Date(now), h = d.getHours();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 864e5);
  if ((h < 6 || h >= 22) && now - at < 20 * 36e5) return 'night';
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return 'date';
}
/** «Ночью», «Сегодня», «Вчера», «12 ноября»; mid — внутри предложения («…последний раз — ночью в 03:12») */
export function whenWord(at, now = Date.now(), mid = false) {
  const k = whenKind(at, now);
  return k === 'date' ? dayMonth(at) : t('rel.when.' + k + (mid ? '.mid' : ''));
}
/** Человеческое «что случилось» для журнала */
export function whatText(e) {
  const r = String(e.detail || '').split('/')[0];
  switch (e.kind) {
    case 'processDeath':
      return t(r === 'lowMemory' ? 'rel.what.lowMemory'
        : r === 'freezer' ? 'rel.what.freezer'
        : crashy(e) ? 'rel.what.crash'
        : r === 'excessiveResources' ? 'rel.what.excessive'
        : 'rel.what.killed');
    case 'serviceKilled': return t('rel.what.serviceKilled');
    case 'rendererGone': return t('rel.what.rendererGone');
    case 'activityDestroyed': return t('rel.what.activityDestroyed');
    case 'fgsRefused': return t('rel.what.fgsRefused');
    case 'osSuspend': return t('rel.what.osSuspend');
    case 'gap': { const m = Math.round((parseInt(String(e.detail).replace(/\D/g, ''), 10) || 0) / 60); return m >= 1 ? t('rel.what.gap', {d:durShort(m)}) : t('rel.what.gapShort'); }
    default: return t('rel.what.other');
  }
}
/** Карточка на «Слушать»: {html, id} или null */
export async function cardInfo() {
  if (WEB) return null;   // 2.2: советы карточки — про настройки Android
  const list = unseen(await journal());
  if (!list.length) return null;
  const last = list[list.length - 1], n = list.length;
  const lead = n > 1 ? t('rel.card.many', {n, when:whenWord(last.at, Date.now(), true), time:hm(last.at)})
    : t('rel.card.one', {when:whenWord(last.at), time:hm(last.at)});
  const fix = !crashy(last);
  return {id: last.id, fix, small: t('rel.card.small'), title: fix ? t('rel.card.fix', {lead}) : lead,
    sub: t(fix ? 'rel.card.sub' : 'rel.card.subCrash')};
}

/* ================= мастер ================= */
let UI = null;          // {sheet, closeSheet, head, toast, sheetName}
let wizFrom = '', wizAck = 0, lastOpened = '';
/* Названия пунктов Samsung One UI (rel.step.never.*) — как в меню телефона на языке человека; в другой версии One UI
   они могут немного отличаться (docs/i18n.md: переводчикам — брать точные названия из One UI своего языка) */
const STEP_TXT = {
  bg: st => ({t: t('rel.step.bg'),
    d: t(st.canRequestExemption ? 'rel.step.bg.dialog' : 'rel.step.bg.settings'),
    btn: t('rel.step.bg.btn'), target: st.canRequestExemption && !st.backgroundRestricted ? 'exemption' : 'appBattery'}),
  never: st => ({t: t('rel.step.never'),
    d: t(lastOpened === 'neverSleeping' ? 'rel.step.never.opened' : 'rel.step.never.how'),
    btn: t('rel.step.never.btn'), target: 'neverSleeping'}),
  powerSave: () => ({t: t('rel.step.power'),
    d: t('rel.step.power.d'),
    btn: '', target: ''})
};
function wizHtml(st) {
  const all = ['bg', ...(st.samsung ? ['never'] : [])], open = issues(st);
  const steps = all.map((k, i) => {
    const x = STEP_TXT[k](st), done = !open.includes(k);
    const act = done ? `<span class="rel-ok">${t('common.done')}</span>`
      : `<button class="btn" data-rel-go="${x.target}">${x.btn}</button>`
        + (k === 'never' ? `<button class="btn ghost" data-rel-ok="never">${t('rel.step.never.ok')}</button>` : '');
    return `<li class="rel-step${done ? ' done' : ''}"><b>${t('rel.step.n', {n:i + 1, title:x.t})}</b><p class="hint">${done ? '' : x.d}</p>${act}</li>`;
  }).join('');
  const ps = open.includes('powerSave') ? `<div class="rel-ps"><b>${STEP_TXT.powerSave().t}</b><p class="hint">${STEP_TXT.powerSave().d}</p></div>` : '';
  const left = open.filter(k => k !== 'powerSave').length;
  const fin = left || open.includes('powerSave') ? '' : `<p class="hint rel-fin">${t('rel.wiz.fin')}</p>`;
  return `${UI.head(t('bat.title'), t('rel.wiz.sub'))}
    <ol class="rel-steps">${steps}</ol>${ps}${fin}
    <button class="btn ${left ? 'ghost' : ''}" data-rel-close>${t(left ? 'common.notNow' : 'common.ok')}</button>`;
}
/** from: 'auto' | 'card' | 'settings'. ackId — карточка, которую закрыть, когда всё сделано. */
export async function wizard(from = 'settings', ackId = 0) {
  if (!UI) return;
  const st = await status();
  if (!st) { UI.toast(t('rel.androidOnly')); return; }
  wizFrom = from; wizAck = ackId; lastOpened = '';
  R.wiz.shown = Date.now(); R.pending = false; save();
  if (!S.batAsked) { S.batAsked = true; saveS(); }   // старая подсказка 1.4–1.7 больше не нужна
  UI.sheet(wizHtml(st), {name: 'reliab', click: wizClick});
}
async function wizClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-rel-close')) { if (wizAck) await ack(wizAck); UI.closeSheet(); relCardRefresh(); return; }
  if (b.dataset.relOk === 'never') { R.wiz.samsungOk = Date.now(); save(); return rerender(); }
  const tg = b.dataset.relGo; if (!tg) return;
  const r = await nat('openReliabilitySettings', {target: tg});
  lastOpened = (r && r.opened) || '';
  if (!lastOpened) UI.toast(t('rel.openFail'));
  // Список «никогда не спят» не прочитать: спросим, когда человек вернётся (rerender по возвращении)
}
async function rerender() {
  if (!UI || UI.sheetName() !== 'reliab') return;
  const st = await status(); if (!st || UI.sheetName() !== 'reliab') return;
  UI.sheet(wizHtml(st), {name: 'reliab', click: wizClick});
  if (!issues(st).filter(k => k !== 'powerSave').length) { R.wiz.doneAt = Date.now(); save(); if (wizAck) ack(wizAck); }
}

/* ================= карточка «Ночью звук прерывался…» ================= */
let cardId = 0;
function cardEl() {
  let el = document.getElementById('relCard');
  if (!el) {
    const cont = document.getElementById('cont'); if (!cont || !cont.parentNode) return null;
    el = document.createElement('div'); el.id = 'relCard'; el.className = 'top-card'; el.hidden = true;
    cont.parentNode.insertBefore(el, cont);
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.rc === 'fix') wizard('card', cardId);
      else { ack(cardId); el.hidden = true; }
    });
  }
  return el;
}
/** 1.7: карточка «Нравится?» (#likeCard в простом плеере) и эта никогда не видны вместе: пока видна та — эта ждёт
 *  (ui.js зовёт relCardRefresh(), когда «Нравится?» закрыли), а «Нравится?» не появляется, пока видна эта */
export const relCardShown = () => { const el = document.getElementById('relCard'); return !!el && !el.hidden; };
const likeShownNow = () => { const l = document.getElementById('likeCard'); return !!l && !l.hidden; };
export async function relCardRefresh() {
  const el = cardEl(); if (!el) return;
  const c = await cardInfo();
  if (!c || likeShownNow()) { el.hidden = true; el.innerHTML = ''; cardId = 0; return; }
  cardId = c.id;
  el.innerHTML = `<div class="wide rel-card" role="status"><span class="t"><small>${c.small}</small><b>${c.title}</b><i>${c.sub}</i>
    <span class="acts">${c.fix ? `<button class="btn" data-rc="fix">${t('rel.card.fixBtn')}</button>` : ''}<button class="btn ghost" data-rc="hide">${t(c.fix ? 'rel.card.hide' : 'common.gotIt')}</button></span></span></div>`;
  el.hidden = false;
}

/* ================= настройки ================= */
let setSt = null;
export function relSettingsHtml() {
  const n = R.night;
  const rel = NATIVE ? `<div class="opt"><div><b>${t('bat.title')}</b><small id="relSt">${setSt ? relStText(setSt) : t('common.checking')}</small></div><button class="pill" data-rel="wiz">${t('common.check')}</button></div>` : '';
  return `${rel}
    <div class="opt"><div><b>${t('night.title')}</b><small>${t('night.sub')}</small></div><button class="sw" data-rel="night" aria-pressed="${n.on}" aria-label="${t('night.title')}"></button></div>
    <div class="rel-night"${n.on ? '' : ' hidden'}>
      <div class="fld"><label for="relMax">${t('night.max')} <b id="relMaxV">${maxWord(n.max)}</b></label><input type="range" id="relMax" min="${NIGHT.min}" max="100" step="5" value="${n.max}"></div>
      <div class="fld"><span>${t('night.timer')}</span><div class="chips">${NIGHT.timers.map(m => `<button class="chip" data-rel-tm="${m}" aria-pressed="${m === n.timer}">${durShort(m)}</button>`).join('')}</div></div>
    </div>
    <details class="rel-log"><summary>${t('rel.log')}</summary><ul id="relLog"><li class="hint">…</li></ul></details>`;
}
const relStText = st => t(issues(st).filter(k => k !== 'powerSave').length ? 'rel.st.fix' : 'rel.st.ok');
const maxWord = v => t('night.lvl.' + (v <= 25 ? 1 : v <= 45 ? 2 : v <= 70 ? 3 : v < 100 ? 4 : 5));
/** после вставки html: дочитать статус и журнал */
export async function relSettingsFill() {
  if (NATIVE) { setSt = await status(); const el = document.getElementById('relSt'); if (el) el.textContent = setSt ? relStText(setSt) : t('rel.st.na'); }
  const ul = document.getElementById('relLog'); if (!ul) return;
  const ev = (await journal()).filter(e => SHOWN.includes(e.kind) && !e.user).slice(-10).reverse();
  ul.innerHTML = ev.length ? ev.map(e => `<li><b>${t('rel.log.when', {when:whenWord(e.at), time:hm(e.at)})}</b> — ${whatText(e)}</li>`).join('')
    : `<li class="hint">${t('rel.log.none')}</li>`;
}
/** клик в листе настроек; → true, если кнопка наша */
export function relSettingsClick(b) {
  const k = b.dataset.rel, tm = b.dataset.relTm;
  if (k === 'wiz') { wizard('settings'); return true; }
  if (k === 'night') {
    setNight(!R.night.on); b.setAttribute('aria-pressed', String(R.night.on));
    const box = document.querySelector('.rel-night'); if (box) box.hidden = !R.night.on;
    UI && UI.toast(t(R.night.on ? 'night.toastOn' : 'night.toastOff'));
    return true;
  }
  if (tm) { setNightTimer(tm); document.querySelectorAll('[data-rel-tm]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return true; }
  return false;
}
/** input в листе настроек (ползунок); → true, если наш */
export function relSettingsInput(el) {
  if (el.id !== 'relMax') return false;
  setNightMax(el.value); const v = document.getElementById('relMaxV'); if (v) v.textContent = maxWord(R.night.max);
  return true;
}

/* ================= детекторы в JS ================= */
let watchedAc = null, susAt = 0, susT = 0, last = null, sessSec = 0;
const SUSPEND_MS = 10000;   // короче — это не перерыв, движок сам продолжит
function onState() {
  const ac = watchedAc; if (!ac) return;
  if ((ac.state === 'suspended' || ac.state === 'interrupted') && E.mode && E.osPaused) {
    if (susT) return;
    susAt = Date.now();
    susT = setTimeout(() => { susT = 0; if (E.mode && E.osPaused && E.ac === ac && ac.state !== 'running') report('osSuspend', susAt, 'state:' + ac.state); }, SUSPEND_MS);
  } else if (ac.state === 'running') { clearTimeout(susT); susT = 0; }
}
/** Часы звука против часов стены: если звук «играл», а AudioContext.currentTime почти не шёл — звук замирал
 *  (рендерер заморожен системой). Таймеры в фоне спят до минуты — поэтому порог в минутах, а не секундах. */
function sample() {
  const ac = E.ac;
  if (ac && ac !== watchedAc) { watchedAc = ac; ac.addEventListener('statechange', onState); }
  if (!ac || !E.mode || E.paused || ac.state !== 'running') { last = null; if (!E.mode) sessSec = 0; return; }
  const now = Date.now(), t = ac.currentTime;
  if (last) {
    const dw = (now - last.w) / 1000, da = t - last.a;
    if (dw > 90 && da < dw * .5 && dw - da > 60) report('gap', last.w + Math.max(0, da) * 1000, 'lost' + Math.round(dw - da) + 's');
  }
  last = {w: now, a: t};
}
function listenedTap(sec) {
  sessSec += sec;
  if (NATIVE && !R.longDone && sessSec >= LONG_SESSION) { R.longDone = true; R.pending = true; save(); }
}
/** Показать мастер, если он ждёт (после первого долгого прослушивания) и человек сейчас в приложении.
 *  1.7: не в запуске со знакомством «Первое касание» — подождёт следующего входа */
let mwBusy = false;
async function maybeWizard() {
  if (!R.pending || !UI || document.hidden || UI.sheetName() || mwBusy || (UI.introBusy && UI.introBusy())) return;
  if (document.body.classList.contains('night')) return;   // ночной экран (polish/night.js): не будим
  if (E.mode && !E.paused) return;        // не мешаем, пока звучит: дождёмся паузы, стопа или следующего входа
  mwBusy = true;
  try {
    const st = await status();
    if (!st || !issues(st).filter(k => k !== 'powerSave').length) { R.pending = false; save(); return; }
    if (!UI.sheetName() && !document.hidden && !(UI.introBusy && UI.introBusy())) await wizard('auto');
  } finally { mwBusy = false; }
}

/** ui.js: в конце startUi(). api: {sheet, closeSheet, head, toast, sheetName: () => имя открытого листа или ''} */
export function initReliability(api) {
  UI = api;
  applyNight(0);
  const prevL = hooks.listened, prevUi = hooks.ui;
  hooks.listened = s => { prevL(s); listenedTap(s); };
  hooks.ui = () => { prevUi(); if (!E.mode) setTimeout(maybeWizard, 1500); };
  hooks.beforeArm = needTimer;
  hooks.batteryHint = () => {};          // заменено мастером
  setInterval(sample, 15000);
  document.addEventListener('visibilitychange', () => {
    sample();
    if (document.hidden) return;
    rerender(); relCardRefresh(); setTimeout(maybeWizard, 800);
  });
  relCardRefresh(); setTimeout(maybeWizard, 2000);
}
