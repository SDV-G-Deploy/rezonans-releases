/* Интерфейс 1.5–1.7: вкладки «Слушать / Частоты / Моё», мини-плеер, полный плеер с плитками слоёв, листы. */
import { S, save, saveNow, saveHooks, F, SC, LM, WHY, EV, BEATS, TOD, ORDER, todOf, todOrder, greetOf, sceneDesc, TIMBRES, ROOMS, BREATH, BREATH_IDS, sceneIndex, LIVE, LIVE_SUB, LIVE_WORD, sceneLiveOf, fmt, hz, nameOf, durShort, durLong, clamp, esc, clone, dayKey, exportText, importText, normF, normMix, normAmb, AMB_MAX } from './state.js';
import { t, tIn, lang, setLang, loadLang, loaded, resolve, available, translateDom, applyDocLang, parseNum, num, sentJoin, hm, hasKey } from './i18n/index.js';
import { SHARE_URL, shareLink, hasShare, readShare } from './share.js';
import { WEB, canInstall, install, isIosWeb, mediaSession, mediaKeys, keepData } from './web.js';
import { NATIVE, CAN_VIB, nat, appInfo, minimize, widgetUpdate, hapticTap } from './native.js';
import { E, hooks, stop, pause, resume, duck, startPure, pureLive, armTimer, setRoom, mixGain, glideTo, binOn, binC, sub, hold, holdTo, vibrate, pv, FADE } from './engine.js';
import { startMix, applyL, freqAt, resched, restartLayer, rebuildFuture, setLite, syncRub, evoChanged, setFreqs, liveSoon } from './scheduler.js';
import { handStrike, handRub, handStop, handFreq, handReady } from './hand.js';
import { BR, startBreath, stopBreath, setCue, phaseAt, ringAt, WORD, setCueFreq } from './breath.js';
import { checkUpdates } from './update.js';
import { initReliability, relSettingsHtml, relSettingsClick, relSettingsInput, relSettingsFill, nightOn, applyNight, relCardShown, relCardRefresh } from './reliability.js';
import { initLayers, openLayer, closeLayer, isOpen, topLayer, dragToClose } from './layers.js';
import { Ruler, drawBowl, drawMini, reduced, OV, bowlGeom, overlayBusy } from './visual.js';
import { ambSync, ambBase } from './amb.js';   // 2.0: слоты звуков
import { CREDITS } from './ambient/manifest.js';
import { CAT, ready as ambReady, soundOf, soundsOf, FAM_ICON, QUICK, famOf } from './ambient/catalog.js';
import { initPolish, layerIcon, nightActive, polishFreq, polishUi, polishSettingsHtml, polishSettingsClick, polishReload, tiltOf, tiltMenuHtml, openTilt, polishLang } from './polish/index.js';   // 1.8: отделка

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const pressed = (el, v) => el && el.setAttribute('aria-pressed', !!v);
const near = (a, b) => Math.abs(a - b) < .05;
/** Подпись частоты в плеере: у традиционных трактовок — пометка «традиционно», это не обещание действия */
const npLabel = f => OV.play ? t('np.playHint') : curMode() === 'mix' && !tonalOn() ? '' : tradLabel(f);   // 2.0: микс из одних звуков — без «традиционно: …»
/** Подпись частоты под числом; у частот списка без трактовки (111 Гц) — пусто, а не то же «111 Гц» второй раз */
const labelOf = f => { const n = nameOf(f); return n === hz(f) ? '' : n; };
const tradLabel = f => { const x = F.find(a => near(a[0], f)); return x && x[1] && x[0] !== 40 && x[0] !== 440 ? t('freq.trad', {name:x[1]}) : labelOf(f); };

/* ---------- оформление ---------- */
const ART = [
  'radial-gradient(90% 90% at 80% 10%,#e39a69 0,transparent 55%),radial-gradient(80% 80% at 10% 100%,#1f6d67,transparent 60%),#173234',
  'radial-gradient(70% 80% at 20% 15%,#f2c27d,transparent 60%),radial-gradient(90% 90% at 90% 90%,#b0612f,transparent 60%),#3a2618',
  'radial-gradient(80% 70% at 70% 20%,#2a4f7a,transparent 60%),radial-gradient(90% 90% at 0% 100%,#0e3b3a,transparent 60%),#0a1620',
  'radial-gradient(80% 80% at 20% 20%,#6cc2b9,transparent 60%),radial-gradient(70% 70% at 100% 100%,#b0612f,transparent 60%),#16393a',
  'radial-gradient(70% 70% at 50% 0%,#d98a4e,transparent 60%),radial-gradient(100% 70% at 50% 110%,#4b2a17,transparent 60%),#2a1a12',
  'radial-gradient(80% 80% at 85% 20%,#cfe5df,transparent 55%),radial-gradient(80% 80% at 10% 90%,#2f7f78,transparent 60%),#244a4a',
  'radial-gradient(60% 60% at 30% 30%,#e7a472,transparent 60%),radial-gradient(60% 60% at 75% 75%,#6cc2b9,transparent 60%),#1a2d2e',
  // 1.5: гонг — бронза и золото; чакры — медь, бирюза и сумеречный фиолет; глубокий гонг — бронза в ночи; дыхание — рассвет
  'radial-gradient(70% 70% at 30% 25%,#d2a85c,transparent 60%),radial-gradient(90% 90% at 85% 95%,#6b3a17,transparent 60%),#22160d',
  'radial-gradient(60% 60% at 15% 20%,#d98a4e,transparent 60%),radial-gradient(60% 60% at 85% 35%,#6cc2b9,transparent 60%),radial-gradient(70% 70% at 45% 105%,#5d4c8e,transparent 60%),#1a2130',
  'radial-gradient(70% 70% at 70% 20%,#a8763c,transparent 55%),radial-gradient(90% 90% at 10% 100%,#132f45,transparent 60%),#0a121b',
  'radial-gradient(80% 70% at 50% 0%,#f1c98f,transparent 60%),radial-gradient(90% 80% at 20% 100%,#4f9b92,transparent 60%),#233d3d'];
// сцены → картинка (по смыслу: сон — ночная синева, храм — тёплая медь)
const SCENE_ART = [1, 3, 2, 5, 4, 6, 0, 2, 7, 8, 10, 9, 5, 2, 9, 4, 10, 7];   // 2.0: белый шум, дождь по крыше, ночь у моря, камин, лесное утро, Ом
const artOfScene = i => ART[SCENE_ART[i] ?? i % ART.length];
const artOfId = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ART[h % ART.length]; };

const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  tone1: '<path d="M2 12c2-6 4-6 5 0s3 6 5 0 3-6 5 0 3 6 5 0"/>',
  tone2: '<path d="M2 10c2-4 4-4 5 0s3 4 5 0 3-4 5 0 3 4 5 0"/><path d="M2 16c2-3 4-3 5 0s3 3 5 0 3-3 5 0 3 3 5 0" opacity=".6"/>',
  body: '<path d="M3 12h2l2-5 3 10 3-12 3 9 2-2h3"/>',
  bowl: '<path d="M3 11h18a9 7 0 0 1-18 0z"/><path d="M8 20h8"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',
  chimes: '<path d="M4 3h16M7 3v8M12 3v12M17 3v6"/><circle cx="7" cy="13" r="1.6"/><circle cx="12" cy="17" r="1.6"/><circle cx="17" cy="11" r="1.6"/>',
  fork: '<path d="M8.5 3v7a3.5 3.5 0 0 0 7 0V3"/><path d="M12 13.5V21"/>',
  bin: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6"/>',
  sounds: '<path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0" opacity=".6"/>',
  bolt: '<path d="M13 2.5 5.5 13.5H12l-1 8 7.5-11H12z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  spk: '<rect x="5.5" y="2.5" width="13" height="19" rx="3"/><circle cx="12" cy="14.5" r="3.6"/><circle cx="12" cy="7" r="1.3"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  vib: '<path d="M8 4h8v16H8z"/><path d="M4 9v6M20 9v6"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  gong: '<path d="M3 3.5h18"/><path d="M7 3.5v3M17 3.5v3"/><circle cx="12" cy="13.5" r="7"/><circle cx="12" cy="13.5" r="2.4"/>',
  breath: '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="6.6" opacity=".7"/><circle cx="12" cy="12" r="9.8" opacity=".4"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3.2 16a1.6 1.6 0 0 1 2.4-2.1L8 16"/>',
  chev: '<path d="M9.5 6l6 6-6 6"/>',
  inf: '<path d="M12 12c-2-2.6-3.6-4-5.4-4a4 4 0 0 0 0 8c1.8 0 3.4-1.4 5.4-4zm0 0c2 2.6 3.6 4 5.4 4a4 4 0 0 0 0-8c-1.8 0-3.4 1.4-5.4 4z"/>'
};
// короткие имена слоёв на плитках
// 1.7: без жаргона — «Второй тон», «Ритм для наушников» (что это — в листе слоя)
const TILE = Object.defineProperties({}, Object.fromEntries(LM.map(([k]) => [k, {get: () => t('tile.' + k), enumerable:true}])));
const NL = LM.length;   // слоёв всего
/* 1.9: подписи — из словаря в момент отрисовки (смена языка на лету): поэтому функции, а не константы */
const BEAT = () => BEATS.map(b => [b, t('beat.' + b, {hz:hz(b)})]);
const secs = v => v >= 60 ? durShort(v / 60) : t('dur.s', {n:v});
const evOpts = k => EV[k].map(v => [v, secs(v)]);
const beatWord = b => t('beat.word.' + (b < 4 ? 'delta' : b < 8 ? 'theta' : b < 13 ? 'alpha' : b < 30 ? 'beta' : 'gamma'));
const opt = (prefix, ids) => ids.map(v => [v, t(prefix + v)]);
/** настройки слоя в листе: [параметр, заголовок, варианты] */
const OPTS = k => ({
  tone2: [['f', t('opt.tone2.f'), F.filter(a => a[0] >= 100).map(([f]) => [f, hz(f)])]],
  bowl: [['tim', t('opt.sound'), TIMBRES.bowl], ['set', t('opt.bowl.set'), opt('opt.bowl.set.', ['one', 'penta', 'chakra', 'harm'])],
    ['n', t('opt.bowl.n'), [3,4,5,6,7].map(n => [n, String(n)])], ['pat', t('opt.bowl.pat'), opt('opt.bowl.pat.', ['round', 'random', 'cascade'])],
    ['ev', t('opt.every'), evOpts('bowl')]],
  bell: [['tim', t('opt.sound'), TIMBRES.bell], ['ev', t('opt.every'), evOpts('bell')]],
  gong: [['tim', t('opt.sound'), TIMBRES.gong], ['hit', t('opt.gong.hit'), opt('opt.gong.hit.', ['soft', 'norm'])], ['roll', t('opt.gong.roll'), opt('opt.gong.roll.', [0, 1])],
    ['ev', t('opt.every'), evOpts('gong')]],
  chimes: [['tim', t('opt.sound'), TIMBRES.chimes], ['ev', t('opt.chimes.ev'), opt('opt.chimes.ev.', [1, 2, 4])]],
  fork: [['ev', t('opt.every'), evOpts('fork')]],
  bin: [['beat', t('opt.bin.beat'), BEAT()]]
})[k];
const TIMER_CHIPS = () => [[0, t('timer.none')], ...[10, 15, 20, 30, 45, 60, 90, 120].map(m => [m, durShort(m)])];

/** 2.0: название звука (snd.<id>); семейство ещё не загружено или скрыто — общее «Звук» */
export const sndName = id => hasKey('snd.' + id) ? t('snd.' + id) : t('amb.unknown');
/** включённые звуки микса → названия (до n штук) */
const ambOn = amb => (Array.isArray(amb) ? amb : []).filter(x => x.on);
/** «174 Гц · берег · дельта» — коротко, из чего состоит микс. 2.0: микс без тонов и чаш — только названия звуков */
export function summary(base, L, amb) {
  const on = k => L[k] && L[k].on, w = k => t('sum.' + k), snd = ambOn(amb).map(x => sndName(x.id));
  const tonal = LM.some(([k]) => on(k) && !(k === 'bin' && !binOn()));
  if (!tonal) return snd.length ? snd.slice(0, 2).join(' · ') : t('amb.silent');
  const parts = [t('unit.hz', {f:fmt(base) + (L.tone2 && L.tone2.on ? ' + ' + fmt(L.tone2.f) : '')}), ...snd.slice(0, 1)];
  if (on('gong')) parts.push(w(L.gong.tim === 'tamtam' ? 'tamtam' : 'gong'));
  if (on('bin')) parts.push(beatWord(L.bin.beat));
  if (on('bell')) parts.push(w(L.bell.tim === 'temple' ? 'bonsho' : 'bell'));
  if (on('bowl')) parts.push(w(L.bowl.set && L.bowl.set !== 'one' && L.bowl.tim !== 'rub' ? 'bowlSet' : ({rub:'rub', crystal:'crystal', wood:'bowl', large:'large'})[L.bowl.tim] || 'bowl'));
  if (on('chimes')) parts.push(w('chimes'));
  if (on('fork')) parts.push(w('fork'));
  if (on('body')) parts.push(w('body'));
  if (parts.length === 1 && on('tone1')) parts.push(w('pure'));
  // не больше трёх частей и ~23 знаков: на узком экране плитка держит одну строку
  let s = parts[0] || '';
  for (const x of parts.slice(1, 3)) { if ((s + ' · ' + x).length > 23) break; s += ' · ' + x; }
  return s;
}

/* ---------- режимы ---------- */
export function curMode() { return E.mode || (S.last === 'mix' ? 'mix' : 'pure'); }
const isLive = () => !!E.mode && !E.paused;
let sharedName = '';   // 2.2: имя микса, открытого по ссылке (до сохранения или правки)
function sceneName() {
  if (sharedName) return sharedName;
  if (S.scene >= 0 && SC[S.scene]) return SC[S.scene].n;
  // 2.1: несохранённый микс из одних звуков называется по тому, что звучит сейчас (и на текущем языке)
  if (!S.mixId && !tonalOn()) { const on = S.amb.filter(x => x.on).map(x => sndName(x.id)); if (on.length) return on.slice(0, 2).join(' · ') + (on.length > 2 ? ' +' + (on.length - 2) : ''); }
  return S.mixName || '';
}
const sid = i => SC[i].id;   // 1.9: всё, что запоминается для сцены, — по её постоянному id
const mixF = () => E.X ? freqAt(E.ac.currentTime) : S.base;
const curF = () => curMode() === 'pure' ? S.pure.f : mixF();
/** вкладка «Частоты» всегда про чистый тон: основу микса меняет только линейка в полном плеере */
const dialF = () => S.pure.f;
const layersOn = () => LM.filter(([k]) => S.L[k].on && !(k === 'bin' && !binOn())).length;
/** 2.0: сколько всего звучит в миксе — слои и звуки (мини-плеер) */
const partsOn = () => layersOn() + ambOn(S.amb).length;
/** в миксе звучит что-то тональное (тон, чаши…) — тогда частота в подписях к месту */
const tonalOn = () => layersOn() > 0;
/** подпись микса из одних звуков; если она совпадает с названием («Дождь · Дождь») — семейство звука («Вода») */
const ambSub = name => { const s = summary(S.base, S.L, S.amb), x = ambOn(S.amb)[0]; return s === name.replace(/ \+\d+$/, '') && x ? t('fam.' + famOf(x.id)) : s; };
const binDis = k => k === 'bin' && !binOn();

/* ---------- пульт: шторка, экран блокировки, гарнитура ---------- */
// «Далее/Назад»: в миксе листает сцены, в чистом тоне — частоты из списка
export function step(d) {
  if (curMode() === 'mix') {
    // по порядку на экране: Утро → Перерыв → Вечер → Сон
    const pos = ORDER.indexOf(S.scene), cur = pos >= 0 ? pos : (d > 0 ? -1 : 0), i = ORDER[(cur + d + ORDER.length) % ORDER.length];
    applyScene(i);
    if (E.mode !== 'mix') startMix();
  } else {
    const L = F.map(a => a[0]), f = S.pure.f;
    let j = L.findIndex(x => near(x, f));
    if (j >= 0) j = (j + d + L.length) % L.length;
    else if (d > 0) { j = L.findIndex(x => x > f); if (j < 0) j = 0; }
    else { j = -1; L.forEach((x, k) => { if (x < f) j = k; }); if (j < 0) j = L.length - 1; }
    setPF(L[j]);
    if (E.mode !== 'pure') { useTimer(S.pure.timer); startPure(); }
  }
  if (E.paused) resume(); else natMeta();
}
export function onRemote(e) {
  const a = e && e.action, why = e && e.reason;
  if (a === 'pause') {
    pause();
    if (why === 'focusDenied') toast(t('toast.focusDenied'));
    else if (why === 'noisy') toast(t('toast.noisy'));
  }
  else if (a === 'play') { if (E.paused) resume(why === 'focus'); else if (!E.mode) { if (why !== 'focus') startCur(); } else nat('update', {playing:true}); }
  else if (a === 'stop') stop(true);
  else if (a === 'next') step(1);
  else if (a === 'prev') step(-1);
  else if (a === 'duck') duck(true);
  else if (a === 'unduck') duck(false);
}
/** Главная кнопка: играть → пауза → продолжить. Стоп — в меню плеера и в уведомлении. */
export function togglePlay() {
  if (E.paused) resume();
  else if (E.mode) pause();
  else {
    dropOldUntil(); const p = miniPick(), u = untilHM;
    if (p >= 0) { playScene(p); if (u) setUntil(u); }   // 2.1: «до 07:00», выбранное до самого первого запуска
    else startCur();
  }
}
/** 1.7: короткий отклик касанием на ▶ и удар по чаше (выключается в настройках) */
export const buzz = () => { if (S.haptic && CAN_VIB) hapticTap(); };
const tapPlay = () => { buzz(); togglePlay(); };
/** Запустить то, что выбрано сейчас (последний режим), со своим таймером */
function startCur() {
  dropOldUntil();
  if (curMode() === 'mix') {
    if (!untilHM) useTimer(presetTimer()); startMix();   // 2.1: «до 07:00», выбранное до запуска, не теряется
    const sc = S.scene >= 0 && SC[S.scene];   // сцена с дыханием («Утреннее дыхание») включает его и при «Продолжить»
    if (sc && sc.breath && !BR.on) { S.breath.pat = sc.breath; startBreath(sc.breath, S.breath); BR.auto = true; breathUi(); }
  }
  else { if (!untilHM) useTimer(S.pure.timer); startPure(); }
}

// Samsung усыпляет фоновые приложения: один раз предлагаем снять ограничения батареи
export function batteryHint() {
  if (!E.mode || S.batAsked || introSession) return;   // 1.7: не в первые минуты знакомства — спросим в следующий раз
  nat('batteryStatus').then(r => {
    if (!r || r.ignoring) return;
    S.batAsked = true; save();
    sheet(`${head(t('bat.title'), t('bat.sub'))}
      <p class="hint">${t('bat.hint')}</p>
      <button class="btn" data-b="allow">${t('bat.allow')}</button><button class="btn ghost" data-b="app">${t('bat.app')}</button><button class="btn ghost" data-b="no">${t('common.notNow')}</button>`, {click: e => {
      const b = e.target.closest('[data-b]'); if (!b) return;
      if (b.dataset.b === 'allow') nat('requestBatteryExemption');
      else if (b.dataset.b === 'app') nat('openAppSettings');
      closeSheet();
    }});
  });
}

/* ---------- метаданные для шторки / экрана блокировки ---------- */
export function meta() {
  if (curMode() === 'pure') { const f = S.pure.f; return {title: hz(f), text: t('pure.title') + (S.pure.bin && binOn() ? ' · ' + t('np.s.bin') : ''), art: fmt(f)}; }
  const f = mixF();
  if (!tonalOn()) { const title = sceneName() || t('mix.custom'); return {title, text: ambSub(title), art: ''}; }   // 2.0: только звуки — без частоты
  return {title: sceneName() || t('mix.custom'), text: hz(f) + (S.wave.on ? ' · ' + t('np.s.wave') : ''), art: fmt(f)};
}
const webMeta = () => { if (NATIVE) return; const m = E.mode ? meta() : {}; mediaSession({title:m.title, artist:m.text, playing:isLive()}); };
export const natMeta = () => { if (E.mode) nat('update', meta()); webMeta(); };
let natT = 0;
/* Не чаще раза в 1,5 с, но последнее изменение доходит всегда (раньше после перетаскивания линейки в шторке
   могла остаться прежняя частота: последнее обновление попадало в «слишком рано» и терялось). */
let natTm = 0;
const natSoon = () => {
  if (!E.mode || natTm) return;
  const wait = 1500 - (Date.now() - natT);
  if (wait <= 0) { natT = Date.now(); natMeta(); return; }
  natTm = setTimeout(() => { natTm = 0; natT = Date.now(); natMeta(); }, wait);
};

/* ---------- частота ---------- */
export function setPF(f) {
  f = clamp(Math.round(f * 10) / 10, 1, 20000); if (!Number.isFinite(f)) return;
  S.pure.f = f; pureLive(); save();
  freqUi(); if (E.mode === 'pure') natMeta();
}
/** Основная частота микса. live — во время перетаскивания линейки: только тоны, без перерасписания ударов */
export function setBase(f, live) {
  f = clamp(Math.round(f * 10) / 10, 1, 20000); if (!Number.isFinite(f)) return;
  S.base = f;
  const X = E.X;
  if (X && live) {
    const t = E.ac.currentTime, c = binC(f);
    holdTo(X.f0.offset, t, X.t1.frequency.value); glideTo(X.f0.offset, f, t, .03);   // «тень» основы для ореола — тем же переходом
    for (const [o, v] of [[X.t1, f], [X.ob, sub(f)], [X.bl, c], [X.br, c + S.L.bin.beat], [X.h5, f * 1.5], [X.h8, f * 2]]) { hold(o.frequency, t); glideTo(o.frequency, v, t, .03); }
    X.live.setFreq(f, t, .03, true);   // обертоны ореола — за основой, в тех же отношениях
    X.timeline.push({t, f});
  } else if (X) resched(live === false ? .3 : 2);
  save(); freqUi(); natSoon();
}
/** Нажали частоту в списке — всегда чистый тон на этой частоте (сцену или микс она не переписывает) */
export function playFreq(f) {
  setPF(f);
  if (E.mode !== 'pure') { useTimer(S.pure.timer); startPure(); } else if (E.paused) resume();
  ui();
}
function stepFreq(d) { setPF(S.pure.f + d); }

/* ---------- таймер: свой у каждой сцены, микса и у чистого тона ---------- */
const sceneTimer = i => S.sceneTimer[sid(i)] ?? SC[i].timer ?? 0;
/** таймер выбранной сцены / микса (для своего несохранённого микса — текущий) */
function presetTimer() {
  if (S.scene >= 0 && SC[S.scene]) return sceneTimer(S.scene);
  const m = S.mixes.find(x => x.id === S.mixId); return m ? m.timer || 0 : S.timer;
}
/** поставить таймер текущему звуку (если играет — отсчёт заново) */
function useTimer(v) {
  untilHM = '';   // таймер «до 07:00» — разовый: любой другой выбор его снимает
  v = +v || 0; if (S.timer === v) return;
  S.timer = v; save();
  if (E.mode) armTimer(); else timerUi();
}
/** выбрали таймер в листе: запоминаем его для того, что сейчас выбрано */
function setCtxTimer(v) {
  if (curMode() === 'pure') S.pure.timer = v;
  else if (S.scene >= 0 && SC[S.scene]) S.sceneTimer[sid(S.scene)] = v;
  else { const m = S.mixes.find(x => x.id === S.mixId); if (m) m.timer = v; }
  S.timer = -1; useTimer(v);
}
const timerWord = v => v ? durShort(v) : '';
/* 2.0: таймер «до времени» (до 07:00). Разовый (на эту ночь), сцене и миксу не запоминается. Секунды до ближайшего такого
   времени считает engine.armTimer через hooks.untilSec — и при запуске звука позже, чем выбрали */
let untilHM = '', untilAt = 0;   // untilAt — момент (Date.now), когда звук должен закончиться
export const untilNow = () => untilHM;
const untilOver = () => !!untilHM && Date.now() >= untilAt - 1000;
/** время «до 07:00» уже прошло (остановили раньше, стояли на паузе) — на завтра оно не переносится */
function dropOldUntil() { if (untilOver()) { untilHM = ''; S.timer = 0; save(); } }
/** 'HH:MM' → секунды до ближайшего такого времени (сегодня или завтра; не меньше минуты) */
export function untilSec(hmStr, now = new Date()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hmStr || '')); if (!m || +m[1] > 23 || +m[2] > 59) return 0;
  const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0);
  if (d - now < 60000) d.setDate(d.getDate() + 1);
  return Math.round((d - now) / 1000);
}
/** «07:00» по языку (в 12-часовых языках — «7:00 AM»): время, выбранное человеком, а не «сейчас + секунды» */
const untilLabel = () => { const [h, m] = untilHM.split(':'); const d = new Date(); d.setHours(+h, +m, 0, 0); return hm(d); };
export function setUntil(hmStr) {
  if (!untilSec(hmStr)) return false;
  untilHM = hmStr; untilAt = Date.now() + untilSec(hmStr) * 1000; S.timer = Math.max(1, Math.ceil(untilSec(hmStr) / 60)); save();
  if (E.mode) armTimer(); else timerUi();
  return true;
}

/* ---------- сцены и миксы ---------- */
/** Применить набор слоёв. x: {room, mvol, id} — пространство, громкость и id сохранённого микса */
function applyPreset(base, L, name, sceneIdx, x = {}) {
  sharedName = '';
  for (const k in S.L) Object.assign(S.L[k], {on:0}, NEW_DEF[k], clone(L[k] || {}));
  // в динамике телефона низкие тоны не слышны — глубокий бас; микс только из звуков (шум, дождь) его не получает
  if (S.out === 'spk' && !(L.body) && Object.values(L).some(v => v && v.on)) S.L.body = {...S.L.body, on:1, vol:35};
  S.amb = normAmb(clone(x.amb || []));   // 2.0: слоты звуков сцены / микса
  S.scene = sceneIdx; S.mixName = name || ''; S.mixId = x.id || ''; S.base = base;
  if (sceneIdx >= 0 || x.id) S.tilt = tiltOf();   // 1.8: «Характер» сцены / микса становится текущим
  if (x.room) S.room = x.room;
  if (x.mvol != null) S.mvol = x.mvol;
  if (x.timer != null) useTimer(x.timer);
  if (E.X) {
    for (const k in S.L) applyL(k, 1.2);
    ambSync(1.2);
    setRoom(S.room); glideTo(E.X.bus.gain, mixGain(), E.ac.currentTime, .3);
    resched(4);
  }
  save(); if (E.mode === 'mix') natMeta();
  renderAll(); polishUi();   // 1.8: «Характер» своей сцены / микса
}
const sceneEvo = i => S.sceneEvo[sid(i)] ?? !!SC[i].evo;
export function applyScene(i) {
  const s = SC[i]; S.wave.on = false; setEvoQuiet(sceneEvo(i));
  const L = {...s.L, tone1:{...(s.L.tone1 || {on:0}), live:sceneLiveOf(S, i)}};   // «Звучание тона» сцены: своё или по умолчанию
  applyPreset(s.base, L, '', i, {room:s.room, mvol:80, timer:sceneTimer(i), amb:s.A});
  // сцена с дыханием включает его сама; сцена без него выключает дыхание, которое включила прошлая сцена
  if (s.breath) { S.breath.pat = s.breath; save(); startBreath(s.breath, S.breath); BR.auto = true; breathUi(); }
  else if (BR.on && BR.auto) { stopBreath(); breathUi(); }
}
function applyMix(m) {
  S.wave = {...S.wave, ...clone(m.wave || {})}; S.space = m.space !== false; setEvoQuiet(!!m.evo);
  applyPreset(m.base, m.L, m.name, -1, {room:m.room || 'room', mvol:m.mvol ?? 80, id:m.id, timer:m.timer || 0, amb:m.amb});
}
/* ---------- «Бесконечный режим»: свой у каждой сцены и микса ---------- */
function setEvoQuiet(on) { if (S.evo === !!on) return; S.evo = !!on; evoChanged(); }
function setEvo(on) {
  S.evo = !!on;
  if (S.scene >= 0 && SC[S.scene]) S.sceneEvo[sid(S.scene)] = S.evo;
  else { const m = S.mixes.find(x => x.id === S.mixId); if (m) m.evo = S.evo; }
  save(); evoChanged(); renderNp();
  toast(t(S.evo ? 'toast.evoOn' : 'toast.evoOff'));
}
const BASIC = {tone1:{on:1,vol:40}, bowl:{on:1,vol:70,ev:12,tim:'felt'}};
/* поля 1.5–1.6: сцена или микс без них — значения по умолчанию, а не оставшиеся от прошлой сцены (набор чаш, разогрев);
   новый микс звучит «Волной» (у сохранённых миксов поле есть всегда: старые при загрузке получили «Ровный») */
const NEW_DEF = {tone1:{live:'wave'}, bowl:{set:'one', n:5, pat:'round'}, gong:{roll:0, hit:'norm'}};
/* ---------- «Звучание тона»: своё у каждой сцены и микса ---------- */
function setLive(v) {
  if (!LIVE.some(a => a[0] === v)) return;
  S.L.tone1.live = v;
  if (S.scene >= 0 && SC[S.scene]) S.sceneLive[sid(S.scene)] = v;
  else { const m = S.mixes.find(x => x.id === S.mixId); if (m) m.L.tone1.live = v; }
  save(); liveSoon(); paintTile('tone1'); liveCardUi();
}
const liveName = v => (LIVE.find(a => a[0] === v) || LIVE[0])[1];
/** Разовая карточка для тех, кто обновился: в плеере своего микса с ровным тоном */
const liveCardOn = () => S.liveCard === 1 && curMode() === 'mix' && S.scene < 0 && !!S.L.tone1.on && S.L.tone1.live === 'flat';
function liveCardUi() {
  $('#liveCard').hidden = !(liveCardOn() && S.coach && $('#coach').hidden);
}
function liveCardAct(listen) {
  S.liveCard = 2; save(); $('#liveCard').hidden = true;
  if (!listen) return;
  setLive('wave');
  toast(t('live.toastSet', {name:liveName('wave')}), {label:t('common.undo'), fn: () => { setLive('flat'); toast(t('live.toastBack', {name:liveName('flat')})); }});
}
/** Нажали карточку сцены: та же сцена, что звучит, — пауза / продолжить (1.7: раньше открывался плеер) */
function playScene(i) {
  if (S.scene === i && E.mode === 'mix') { togglePlay(); return; }
  applyScene(i);
  if (E.mode !== 'mix') startMix(); else if (E.paused) resume();
}
/** 1.7, знакомство: сцена i с таймером tm (запоминается для сцены) — звук вплывает поверх звенящей чаши; простой плеер */
export function startIntroScene(i, tm) {
  if (tm != null) S.sceneTimer[sid(i)] = tm;
  applyScene(i);
  if (E.mode !== 'mix') startMix(); else if (E.paused) resume();
  resetHome(); renderAll(); openPlayer();
}
function playMix(id) {
  const m = S.mixes.find(x => x.id === id); if (!m) return;
  if (S.mixId === id && S.scene < 0 && E.mode === 'mix') { togglePlay(); return; }
  applyMix(m);
  if (E.mode !== 'mix') startMix(); else if (E.paused) resume();
}
function newMix() {
  const base = E.mode === 'pure' ? S.pure.f : S.base;
  S.wave.on = false;
  applyPreset(base, BASIC, '', -1, {room:S.roomDef, mvol:80, timer:0});
  if (E.mode !== 'mix') startMix(); else if (E.paused) resume();
  openPlayer();
}
function resetLayers() {
  if (S.scene >= 0) applyScene(S.scene);
  else { const m = S.mixes.find(x => x.id === S.mixId); if (m) applyMix(m); else applyPreset(S.base, BASIC, S.mixName, -1, {id:S.mixId}); }
  toast(t('toast.reset'));
}

/* ---------- слои ---------- */
function toggleLayer(k) {
  if (binDis(k)) { toast(t('toast.binHp')); return; }
  S.L[k].on = S.L[k].on ? 0 : 1; applyL(k);
  if (E.X && E.X.next[k] !== undefined && S.L[k].on) restartLayer(k, .2);
  if (k === 'bowl') syncRub();
  save(); paintTile(k); mixUi(); npTitle(); ambOnlyUi(); natMeta();
}
function setLayerVol(k, v) { S.L[k].vol = clamp(Math.round(v), 0, 100); applyL(k, .08); paintTile(k); }
function setLayerOpt(k, p, v) {
  if (k === 'tone1' && p === 'live') { setLive(v); return; }
  S.L[k][p] = ['type', 'tim', 'set', 'pat', 'hit'].includes(p) ? v : +v; save();
  const X = E.X;
  if (X) {
    const t = E.ac.currentTime;
    if (k === 'tone2') glideTo(X.t2.frequency, S.L.tone2.f, t, .5);
    if (k === 'bin') glideTo(X.br.frequency, binC(freqAt(t)) + S.L.bin.beat, t, .5);
    if (X.next[k] !== undefined) restartLayer(k, p === 'tim' ? .3 : 1);
  }
  mixUi();
}

/* ---------- 2.0: звуки (слоты S.amb) — конструктор ---------- */
const slotOf = id => S.amb.find(x => x.id === id);
const sndIcon = id => { const s = soundOf(id); return s && s.icon ? s.icon : FAM_ICON[famOf(id)] || IC.sounds; };
const sndDesc = id => hasKey('snd.' + id + '.d') ? t('snd.' + id + '.d') : '';
/** что-то поменялось в слотах: граф, сохранение, отрисовка */
function ambChanged(tau) { ambSync(tau); save(); renderAmb(); mixUi(); npTitle(); natMeta(); }
/** Добавить звук в микс → true; больше AMB_MAX — нельзя (сообщение) */
function ambAdd(id) {
  if (slotOf(id)) { const x = slotOf(id); if (!x.on) { x.on = 1; ambChanged(); } return true; }
  if (S.amb.length >= AMB_MAX) { toast(t('amb.full', {n:AMB_MAX})); return false; }
  const s = soundOf(id); sharedName = '';
  S.amb.push({id, vol:s ? s.vol : 50, on:1, live:s ? s.live : true}); ambChanged(); buzz();
  return true;
}
function ambRemove(id) { if (!slotOf(id)) return; sharedName = ''; S.amb = S.amb.filter(x => x.id !== id); ambChanged(); buzz(); }
function ambToggle(id) { const x = slotOf(id); if (!x) return; x.on = x.on ? 0 : 1; ambChanged(); }
function ambVol(id, v) {
  const x = slotOf(id); if (!x) return;
  x.vol = clamp(Math.round(v), 0, 100); if (!x.on) { x.on = 1; ambSync(); }
  ambSync(.08); paintAmb(id);
}
function ambLiveSet(id, on) { const x = slotOf(id); if (!x) return; x.live = !!on; ambChanged(); }
/** Только этот звук — новый микс без тонов (быстрый старт на «Слушать», выбор звука, когда ничего не звучит) */
function soundOnly(id) {
  const s = soundOf(id);
  S.wave.on = false; setEvoQuiet(false);
  // 2.1: таймер прошлой сцены или микса новому звуку не достаётся; «до 07:00» и таймер своего несохранённого микса остаются
  dropOldUntil();
  const keep = untilHM || (curMode() === 'mix' && S.scene < 0 && !S.mixId);
  applyPreset(S.base, {}, '', -1, {room:'room', mvol:S.mvol, timer:keep ? null : 0, amb:[{id, vol:s ? s.vol : 50, live:s ? s.live : true}]});
  if (E.mode !== 'mix') startMix({fade:FADE.plain}); else if (E.paused) resume();   // мягко, но звук слышен сразу (в «Тихой ночи» FADE.plain длиннее)
  buzz();
}
/** Быстрый звук с «Слушать»: микс звучит — добавить / убрать; иначе — звучит только он */
function quickSound(id) {
  if (E.mode === 'mix' && !E.paused) { const x = slotOf(id); if (x && x.on) { if (tonalOn() || S.amb.some(a => a.on && a.id !== id)) ambRemove(id); else { stop(); buzz(); } } else ambAdd(id); }   // 2.1: выключили последний звук — стоп (он остаётся в миксе, ▶ вернёт его)
  else soundOnly(id);
  renderListen();
}
const ambAria = x => x.on ? t('tile.aria.vol', {name:sndName(x.id), v:x.vol}) : sndName(x.id);
function ambTileHtml(x) {
  return `<div class="at${x.on ? ' on' : ''}" data-a="${esc(x.id)}"><span class="lvl" style="height:${x.on ? x.vol : 0}%"></span>
    <button class="tsw" role="switch" aria-checked="${!!x.on}" aria-label="${esc(ambAria(x))}"><span class="ico">${svg(sndIcon(x.id))}</span><b>${esc(sndName(x.id))}</b></button>
    <span class="pct" aria-hidden="true">${x.vol}</span>${x.live ? `<span class="lv" aria-hidden="true">${svg(IC.bolt)}</span>` : ''}
    <button class="tmore" data-amore="${esc(x.id)}" aria-label="${esc(t('tile.moreAria', {name:sndName(x.id)}))}">${svg(IC.more)}</button></div>`;
}
let layOpen = false;   // 2.0.1: в миксе из одних звуков слои развёрнуты кнопкой
function ambOnlyUi() {
  const ambOnly = curMode() === 'mix' && !tonalOn(), np = $('#np');
  np.classList.toggle('amb-only', ambOnly); if (!ambOnly) layOpen = false;
  np.classList.toggle('lay-open', layOpen);
}
/** Полоса звуков в плеере: «+ Звуки n/6», потом слоты */
function renderAmb() {
  const row = $('#ambRow'); if (!row) return;
  row.innerHTML = `<button class="at add" id="ambAdd" aria-label="${esc(t('amb.add') + ', ' + t('amb.count', {n:S.amb.length, max:AMB_MAX}))}"><span class="ico">${svg(IC.plus)}</span><span class="t"><b>${t('amb.title')}</b><small>${t('amb.count', {n:S.amb.length, max:AMB_MAX})}</small></span></button>`
    + S.amb.map(ambTileHtml).join('');
}
function paintAmb(id) {
  const x = slotOf(id), el = $(`#ambRow .at[data-a="${id}"]`); if (!x || !el) return;
  el.classList.toggle('on', !!x.on); el.querySelector('.lvl').style.height = (x.on ? x.vol : 0) + '%';
  el.querySelector('.pct').textContent = x.vol;
  const b = el.querySelector('.tsw'); b.setAttribute('aria-checked', !!x.on); b.setAttribute('aria-label', ambAria(x));
}
/** Полоса звуков: тап — вкл/выкл, тянуть вверх/вниз — громкость, удержание или «⋯» — лист звука, «+» — выбор звуков */
function ambPointer() {
  const box = $('#ambRow');
  box.addEventListener('pointerdown', e => {
    const el = e.target.closest('.at[data-a]'); if (!el || e.button > 0 || e.target.closest('.tmore')) return;
    const id = el.dataset.a, x = slotOf(id); if (!x) return;
    const y0 = e.clientY, x0 = e.clientX, v0 = x.vol; let mode = 'tap';
    const lp = setTimeout(() => { if (mode === 'tap') { mode = 'long'; slotSheet(id); } }, 480);
    const mv = ev => {
      const dy = y0 - ev.clientY, dx = ev.clientX - x0;
      if (mode === 'tap' && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { clearTimeout(lp); mode = 'none'; return; }   // листают полосу
      if (mode === 'tap' && Math.abs(dy) > 8) { clearTimeout(lp); mode = 'drag'; el.classList.add('drag'); try { el.setPointerCapture(ev.pointerId); } catch (er) {} }
      if (mode === 'drag') { const v = clamp(Math.round(v0 + dy / 1.2), 0, 100); if (v !== x.vol) ambVol(id, v); }
    };
    const up = ev => {
      clearTimeout(lp);
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.classList.remove('drag');
      if (mode === 'tap' && ev.type === 'pointerup') ambToggle(id);
      if (mode === 'drag') { save(); mixUi(); renderAmb(); }
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  box.addEventListener('click', e => {
    if (e.target.closest('#ambAdd')) { soundsSheet('np'); return; }
    const m = e.target.closest('[data-amore]'); if (m) { slotSheet(m.dataset.amore); return; }
    const b = e.target.closest('.tsw'); if (b && e.detail === 0) ambToggle(b.closest('.at').dataset.a);   // клавиатура
  });
  box.addEventListener('keydown', e => {
    const b = e.target.closest('.at[data-a] .tsw'); if (!b) return; const id = b.closest('.at').dataset.a, x = slotOf(id);
    const d = {ArrowUp: 5, ArrowDown: -5}[e.key];
    if (d && x && x.on) { e.preventDefault(); ambVol(id, x.vol + d); save(); }
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); slotSheet(id); }
  });
  box.addEventListener('contextmenu', e => e.preventDefault());
}
/** Лист звука: громкость, «Живой звук», убрать */
function slotSheet(id) {
  const x = slotOf(id); if (!x) return;
  sheet(`<div class="sh-h"><span class="ico">${svg(sndIcon(id))}</span><div class="sh-t"><h3>${esc(sndName(id))}</h3><small>${esc(sndDesc(id) || t('fam.' + famOf(id)))}</small></div>${swBtn('data-amb-on', x.on, t('layer.onAria'))}</div>
    <div class="fld"><label for="ambVol">${t('common.volume')} <b id="ambVolV">${x.vol}%</b></label><input type="range" id="ambVol" min="0" max="100" value="${x.vol}"></div>
    <div class="opt"><div><b>${svg(IC.bolt)} ${t('amb.live')}</b><small>${t('amb.liveSub')}</small></div>${swBtn('data-amb-live', x.live, t('amb.live'))}</div>
    ${soundOf(id) ? '' : `<p class="hint">${t('amb.missing')}</p>`}
    <div class="pair2"><button class="btn ghost" data-amb-rm>${t('amb.remove')}</button><button class="btn" data-close>${t('common.done')}</button></div>`, {name:'amb:' + id,
    click: e => {
      const b = e.target.closest('button'); if (!b) return;
      if (!slotOf(id) && !b.hasAttribute('data-close')) { closeSheet(); return; }   // микс сменили из уведомления, пока лист открыт
      if (b.hasAttribute('data-amb-on')) { ambToggle(id); pressed(b, slotOf(id).on); }
      else if (b.hasAttribute('data-amb-live')) { ambLiveSet(id, !slotOf(id).live); pressed(b, slotOf(id).live); }
      else if (b.hasAttribute('data-amb-rm')) { const name = sndName(id); ambRemove(id); closeSheet(); toast(t('amb.removed', {name})); }
    },
    input: e => { if (e.target.id !== 'ambVol' || !slotOf(id)) return; ambVol(id, +e.target.value); $('#ambVolV').textContent = slotOf(id).vol + '%'; pressed($('[data-amb-on]'), true); },
    change: () => { save(); renderAmb(); mixUi(); }});
}
/** Громкость всего микса (S.mvol, она же в листе «Эхо помещения») */
function setMvol(v) {
  S.mvol = clamp(Math.round(+v), 0, 100);
  const X = E.X;
  if (X) {
    const now = E.ac.currentTime, g = X.bus.gain;
    // мягкий старт ещё идёт: нарастание — к новой громкости (иначе рампа старта увела бы к прежней), затухание таймера — заново
    if (X.fadeEnd > now + .05) { hold(g, now); g.linearRampToValueAtTime(mixGain(), X.fadeEnd); if (E.endAt) g.setTargetAtTime(0, Math.max(now + .5, E.endAt - 50), 12); }
    else glideTo(g, mixGain(), now, .05);
  }
  save();
}
const mvolFld = id => `<div class="fld"><label for="${id}">${t('mix.master')} <b id="${id}V">${S.mvol}%</b></label><input type="range" id="${id}" min="0" max="100" value="${S.mvol}"></div>`;
/** «Очистить всё»: все слои выключены, звуки убраны (с «Вернуть») */
function clearAll() {
  const was = {L:clone(S.L), amb:clone(S.amb)};
  for (const k in S.L) S.L[k].on = 0;
  S.amb = [];
  for (const k in S.L) applyL(k, .3);
  syncRub(); ambSync(); save(); renderNp(); mixUi(); natMeta();
  toast(t('mix.cleared'), {label:t('common.undo'), fn: () => {
    for (const k in S.L) Object.assign(S.L[k], was.L[k]);
    S.amb = was.amb;
    for (const k in S.L) { applyL(k, .3); if (E.X && E.X.next[k] !== undefined && S.L[k].on) restartLayer(k, .2); }
    syncRub(); ambSync(); save(); renderNp(); mixUi(); natMeta();
  }});
}
/** Лист «Звуки»: семейства вкладками, плитки звуков (тап — в микс / из микса), счётчик, громкость микса, «Очистить всё».
 *  from: 'np' — из плеера (меняем микс, ничего не запускаем); 'listen' — с главной (тишина → звучит только выбранный) */
let ambFam = 'noise';
export function soundsSheet(from = 'np') {
  const fams = CAT.fams;
  if (!fams.some(f => f.id === ambFam) && fams.length) ambFam = fams[0].id;
  const tabs = fams.map(f => `<button role="tab" data-fam="${f.id}" aria-selected="${f.id === ambFam}">${svg(FAM_ICON[f.id] || IC.sounds)}<span>${t('fam.' + f.id)}</span></button>`).join('');
  const list = soundsOf(ambFam, S.ambBeta).map(s => `<button class="snd" data-snd="${esc(s.id)}" aria-pressed="${!!(slotOf(s.id) && slotOf(s.id).on)}">${svg(s.icon || FAM_ICON[ambFam])}<b>${esc(sndName(s.id))}${s.beta ? ` <i class="beta">${t('amb.betaTag')}</i>` : ''}</b><small>${esc(sndDesc(s.id))}</small></button>`).join('');
  const body = !CAT.done ? `<p class="hint">…</p>` : fams.length ? `<div class="famtabs" role="tablist" aria-label="${esc(t('amb.title'))}">${tabs}</div><div class="sgrid" role="tabpanel">${list}</div>` : `<p class="hint">${t('amb.none')}</p>`;
  sheet(`${head(t('amb.title'), `<span id="ambCnt">${t('amb.countLong', {n:S.amb.length, max:AMB_MAX})}</span>`, IC.sounds)}${body}
    ${mvolFld('ambMv')}
    <div class="pair2"><button class="btn ghost" data-clear${E.mode === 'mix' || from === 'np' ? '' : ' hidden'}>${t('mix.clear')}</button><button class="btn" data-close>${t('common.done')}</button></div>`, {name:'sounds',
    click: e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.fam) { ambFam = b.dataset.fam; soundsSheet(from); return; }
      if (b.hasAttribute('data-clear')) { closeSheet(); clearAll(); return; }
      const id = b.dataset.snd; if (!id) return;
      const x = slotOf(id);
      if (from === 'listen' && E.mode !== 'mix') soundOnly(id);
      else if (x && x.on) ambRemove(id); else ambAdd(id);
      $$('#sheetBody [data-snd]').forEach(el => pressed(el, !!(slotOf(el.dataset.snd) && slotOf(el.dataset.snd).on)));
      const c = $('#ambCnt'); if (c) c.textContent = t('amb.countLong', {n:S.amb.length, max:AMB_MAX});
      renderListen();
    },
    input: e => { if (e.target.id !== 'ambMv') return; setMvol(e.target.value); $('#ambMvV').textContent = S.mvol + '%'; }});
  if (!CAT.done) ambReady.then(() => { if ($('#sheet').dataset.name === 'sounds') soundsSheet(from); });
  // 2.0.1: выбранная вкладка видна и на 360 px («Птицы», «Голоса» уходили за край)
  const sel = $('#sheetBody .famtabs [aria-selected=true]'), bar = sel && sel.parentElement;
  if (sel) { const a = sel.offsetLeft - bar.offsetLeft, b = a + sel.offsetWidth; if (b > bar.scrollLeft + bar.clientWidth || a < bar.scrollLeft) sel.scrollIntoView({inline:'nearest', block:'nearest'}); }
}
/** «Слушать»: строка быстрых звуков (Белый шум, Дождь, Море, Огонь, Ом) и «Все звуки» */
function renderQuick() {
  const box = $('#qsnd'); if (!box) return;
  const mixOn = E.mode === 'mix' && !E.paused, ids = QUICK.filter(id => soundOf(id));
  $('#qsWrap').hidden = !CAT.done || !CAT.fams.length;
  box.innerHTML = ids.map(id => `<button class="qs" data-q="${esc(id)}" aria-pressed="${!!(mixOn && slotOf(id) && slotOf(id).on)}">${svg(sndIcon(id))}<span>${esc(sndName(id))}</span></button>`).join('')
    + `<button class="qs all" data-q="*">${svg(IC.plus)}<span>${t('amb.all')}</span></button>`;
}

/* ---------- вывод звука ---------- */
export function setOut(o, quiet) {
  S.outAsked = true;
  if (S.out === o) { save(); renderHeader(); return; }
  S.out = o;
  if (o === 'spk' && !S.L.body.on) S.L.body.on = 1;
  pureLive(); for (const k in S.L) applyL(k); save();
  renderAll();
  if (!quiet) toast(t(o === 'spk' ? 'toast.outSpk' : 'toast.outHp'));
}
const OUT_TXT = {get hp() { return t('out.hp.txt'); }, get spk() { return t('out.spk.txt'); }};
/** Первое нажатие на значок вывода — спрашиваем, дальше — просто переключаем */
function outTap() {
  if (S.outAsked) { setOut(S.out === 'hp' ? 'spk' : 'hp'); return; }
  sheet(`${head(t('out.ask'), t('out.askSub'))}
    <div class="menu">${[['hp', t('out.hp'), IC.bin], ['spk', t('out.spk'), IC.spk]].map(([v, l, ic]) =>
      `<button class="mrow" data-out="${v}" aria-pressed="${S.out === v}">${svg(ic)}<div><b>${l}</b><small>${OUT_TXT[v]}</small></div></button>`).join('')}</div>`, {name:'out',
    click: e => { const b = e.target.closest('[data-out]'); if (!b) return; closeSheet(); setOut(b.dataset.out); }});
}

/* ================= отрисовка ================= */
function renderHeader() {
  const hp = S.out === 'hp', b = $('#outBtn');
  // 1.7: пока не спросили, «Наушники» не выбраны молча — значок спрашивает
  b.innerHTML = svg(hp ? IC.bin : IC.spk) + `<span>${t(!S.outAsked ? 'out.btn.ask' : hp ? 'out.btn.hp' : 'out.btn.spk')}</span>`;
  b.setAttribute('aria-label', t(!S.outAsked ? 'out.aria.ask' : hp ? 'out.aria.hp' : 'out.aria.spk'));
}
/** «Сейчас звучит» на самой карточке: значок поверх (position:absolute — карточка не меняет размер) */
const eq = () => `<span class="eq${E.paused ? ' paused' : ''}" aria-hidden="true"><i></i><i></i><i></i><em>${t(E.paused ? 'eq.paused' : 'eq.playing')}</em></span>`;
const scTile = (i, mixOn) => {
  const s = SC[i], cur = mixOn && S.scene === i;
  return `<button class="sc" style="--art:${artOfScene(i)}" data-i="${i}" aria-current="${cur}" aria-label="${esc(cur ? t(E.paused ? 'sc.aria.paused' : 'sc.aria.playing', {name:s.n}) : s.n)}">${cur ? eq() : ''}<b>${esc(s.n)}</b><small>${esc(sceneDesc(i))}</small></button>`;
};
const TOD_NOW = tod => t('todNow.' + tod);
/** Что было в последний раз: для карточки «Продолжить» */
function lastInfo() {
  if (S.last === 'pure') { const f = S.pure.f; return {name:hz(f), sub:[t('pure.word'), labelOf(f)].filter(Boolean).join(' · '), art:ART[5]}; }
  const name = sceneName() || t('mix.custom');
  return {name, sub:S.scene >= 0 ? sceneDesc(S.scene) : tonalOn() ? summary(S.base, S.L, S.amb) : ambSub(name), art:S.scene >= 0 ? artOfScene(S.scene) : artOfId(S.mixId || name)};
}
/* 1.7: главная не прыгает. Место под «Продолжить» решается один раз при открытии (уже слушали — есть), а не появляется
   сверху от первого нажатия; подсказка по времени суток выбирается один раз и не подменяется другой сценой. */
let contSlot = null, suggI = -1, suggTod = '';
/** пересчитать «Продолжить» и подсказку при следующей отрисовке (после знакомства) */
export function resetHome() { contSlot = null; suggTod = ''; }
const homeTod = () => todOf(new Date().getHours());
function pickSugg(tod) {
  if (contSlot === null) contSlot = !!S.played;
  if (suggTod === tod) return suggI;
  suggTod = tod;
  const pick = ORDER.filter(i => SC[i].tod === tod);
  return suggI = pick.find(i => !(contSlot && S.last === 'mix' && S.scene === i)) ?? pick[0];
}
/** До первого звука мини-плеер предлагает ту же сцену, что подсказка (а не «Гармонию 432» по умолчанию) */
const miniPick = () => !S.played && !E.mode && S.last === 'mix' && S.scene === 0 && !S.mixId ? pickSugg(homeTod()) : -1;
function renderListen() {
  const mixOn = E.mode === 'mix', h = new Date().getHours(), tod = todOf(h), sg = pickSugg(tod);
  // «Продолжить»: последний звук, если уже что-то слушали (место под него есть с самого открытия)
  const li = contSlot ? lastInfo() : null, cont = $('#cont');
  cont.hidden = $('#greet').hidden = !li;
  if (li) {
    $('#greet').textContent = greetOf(h);
    const live = !!E.mode, st = t(E.paused ? 'st.paused' : live ? 'st.playing' : 'st.continue');
    cont.innerHTML = `<button class="wide lg" id="contBtn" style="--art:${li.art}" aria-label="${esc(t('st.aria', {st, name:li.name}))}"><span class="art"></span><span class="t"><small>${st}</small><b>${esc(li.name)}</b><i>${esc(li.sub)}</i></span><span class="go" aria-hidden="true">${svg(live && !E.paused ? IC.pause : IC.play)}</span></button>`;
  }
  $('#myWrap').hidden = !S.mixes.length;
  $('#myScenes').innerHTML = S.mixes.slice(0, 4).map(m => {
    const cur = mixOn && S.scene < 0 && S.mixId === m.id;
    return `<button class="sc" style="--art:${artOfId(m.id)}" data-id="${esc(m.id)}" aria-current="${cur}">${cur ? eq() : ''}<b>${esc(m.name)}</b><small>${esc(summary(m.base, m.L, m.amb))}${m.timer ? ' · ' + timerWord(m.timer) : ''}</small></button>`;
  }).join('');
  // подсказка по времени суток: сама становится «Сейчас звучит»; при «Продолжить» сверху — без второй ▶ (стрелка)
  const sgCur = mixOn && S.scene === sg, quiet = !!li && !sgCur;
  const sgSt = sgCur ? t(E.paused ? 'st.paused' : 'st.playing') : TOD_NOW(tod);
  $('#sugg').innerHTML = `<button class="wide sugg${quiet ? ' quiet' : ''}" data-i="${sg}" style="--art:${artOfScene(sg)}" aria-current="${sgCur}" aria-label="${esc(t(sgCur ? (E.paused ? 'sugg.aria.paused' : 'sugg.aria.playing') : 'st.aria', {st:sgSt, name:SC[sg].n}))}"><span class="art"></span><span class="t"><small>${sgSt}</small><b>${esc(SC[sg].n)}</b><i>${esc(sceneDesc(sg))}</i></span><span class="go" aria-hidden="true">${svg(sgCur && !E.paused ? IC.pause : quiet ? IC.chev : IC.play)}</span></button>`;
  // разделы — с текущего времени суток («сейчас» первым)
  $('#scenes').innerHTML = todOrder(tod).map(([td, title]) => `<h3 class="tod${td === tod ? ' now' : ''}">${title}${td === tod ? `<span>${t('tod.now')}</span>` : ''}</h3><div class="scenes">${ORDER.filter(i => SC[i].tod === td).map(i => scTile(i, mixOn)).join('')}</div>`).join('')
    + `<button class="sc add" id="addMix"><span class="plus" aria-hidden="true">+</span><span><b>${t('mix.custom')}</b><small>${t('mix.addSub', {n:NL})}</small></span></button>`;
  renderQuick();
  const f = dialF();
  $('#qfreq').innerHTML = F.map(([fq, n]) => `<button class="fq" data-f="${fq}" aria-pressed="${E.mode === 'pure' && near(fq, f)}"><b>${hz(fq)}</b><small${n ? '' : ' aria-hidden="true"'}>${n ? esc(n) : '&nbsp;'}</small></button>`).join('');
}
function renderFreq() {
  const f = dialF(), p = S.pure;
  $('#dctx').textContent = E.mode === 'mix' ? t('pure.word') + ' · ' + t('freq.ctxMix') : t('pure.word');
  $('#dfv').textContent = fmt(f);
  $('#dfl').textContent = labelOf(f); $('#v-freq .proof').textContent = t(f < 20 ? 'freq.proofLow' : 'freq.proof');
  pressed($('#favBtn'), S.favs.includes(f)); $('#favBtn').setAttribute('aria-label', t(S.favs.includes(f) ? 'fav.remove' : 'fav.add'));
  $('#dwarn').textContent = f < 150 ? t(S.out === 'hp' ? 'freq.warn.lowHp' : 'freq.warn.lowSpk', {hz:hz(150)})
    : f > 1500 ? t('freq.warn.high') : '';
  $$('#pwave button').forEach(b => pressed(b, b.dataset.w === p.wave));
  $$('#plive button').forEach(b => pressed(b, b.dataset.l === p.live)); $('#pliveNote').textContent = LIVE_SUB[p.live];
  pressed($('#pbody'), p.body); pressed($('#pbin'), p.bin && binOn());
  const off = !binOn();
  $('#pbin').disabled = off; $('#pbinRow').classList.toggle('dis', off);
  $('#pbinNote').textContent = t(off ? 'pure.binOff' : 'pure.binNote');
  $('#pbeatRow').hidden = off || !p.bin;
  $('#pbeat').value = p.beat; $('#pbv').textContent = hz(p.beat);
  const act = E.mode === 'pure' ? f : NaN;
  $('#flist').innerHTML = F.map(([fq, n]) => `<div class="row${near(fq, act) ? ' cur' : ''}"><button class="rmain" data-f="${fq}" aria-current="${near(fq, act)}"><span class="num">${fmt(fq)}</span>${n ? `<span class="t">${esc(n)}</span>` : ''}</button><button class="star" data-star="${fq}" aria-pressed="${S.favs.includes(fq)}" aria-label="${t(S.favs.includes(fq) ? 'fav.removeAria' : 'fav.addAria', {hz:hz(fq)})}">${svg(IC.star)}</button></div>`).join('');
  R1 && R1.draw();
}
let mineTab = 'mixes';
/** «На этой неделе: 1 ч 20 мин · 5 дней подряд» — спокойно, только если уже что-то слушали */
export function weekStat(now = new Date()) {
  const h = S.hist, day = d => h[dayKey(d)] || 0;
  const mon = new Date(now); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
  // до конца сегодняшнего дня: дни считаются от полудня, и с полуночи до полудня сегодняшний день раньше выпадал
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  let min = 0; for (const d = new Date(mon); d <= end; d.setDate(d.getDate() + 1)) min += day(d);
  let streak = 0; const d = new Date(now); d.setHours(12, 0, 0, 0);
  if (day(d) < 1) d.setDate(d.getDate() - 1);   // сегодня ещё не слушали — серия не прервана
  while (day(d) >= 1 && streak < 400) { streak++; d.setDate(d.getDate() - 1); }
  min = Math.floor(min);
  if (min < 1) return '';
  const hh = Math.floor(min / 60), mm = min % 60;
  return t('stat.week', {time: hh ? (mm ? t('dur.hm', {h:hh, m:mm}) : t('dur.h', {n:hh})) : t('dur.min', {n:mm})}) + (streak >= 2 ? ' · ' + t('stat.streak', {n:streak}) : '');
}
function renderMine() {
  const st = weekStat(); $('#mineStat').hidden = !st; $('#mineStat').textContent = st;
  $$('.seg2 button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === mineTab));
  $('#mineMixes').hidden = mineTab !== 'mixes'; $('#mineFavs').hidden = mineTab !== 'favs';
  const mixOn = E.mode === 'mix';
  $('#mineMixes').innerHTML = S.mixes.length ? '<div class="list">' + S.mixes.map(m => {
    const cur = mixOn && S.scene < 0 && S.mixId === m.id, n = LM.filter(([k]) => m.L[k] && m.L[k].on).length + ambOn(m.amb).length;
    return `<div class="row mix${cur ? ' cur' : ''}" data-id="${esc(m.id)}"><span class="art" style="--art:${artOfId(m.id)}"></span><span class="t"><b>${esc(m.name)}</b>${esc(summary(m.base, m.L, m.amb))}<br>${t('mix.layers', {n})}${m.timer ? ' · ' + t('mix.timer', {d:timerWord(m.timer)}) : ''}</span>
      <button class="go" data-a="play" aria-label="${esc(t(cur && isLive() ? 'aria.pauseName' : 'aria.playName', {name:m.name}))}">${svg(cur && isLive() ? IC.pause : IC.play)}</button>
      <button class="del" data-a="del" aria-label="${esc(t('aria.deleteName', {name:m.name}))}">${svg(IC.trash)}<span>${t('common.delete')}</span></button></div>`;
  }).join('') + '</div>' : `<div class="empty"><b>${t('mine.emptyMixes')}</b><p>${t('mine.emptyMixesP')}</p></div>`;
  const pf = E.mode === 'pure' ? S.pure.f : NaN;
  $('#mineFavs').innerHTML = S.favs.length ? '<div class="list">' + S.favs.map(f => `<div class="row${near(f, pf) ? ' cur' : ''}"><button class="rmain" data-f="${f}"><span class="num">${fmt(f)}</span><span class="t">${esc(nameOf(f) === hz(f) ? '' : nameOf(f))}</span></button><button class="go" data-f="${f}" aria-label="${esc(t('fav.playAria', {hz:hz(f)}))}">${svg(IC.play)}</button><button class="star" data-star="${f}" aria-pressed="true" aria-label="${esc(t('fav.removeAria', {hz:hz(f)}))}">${svg(IC.star)}</button></div>`).join('') + '</div><p class="fine">' + DISCLAIMER() + '</p>'
    : `<div class="empty"><b>${t('mine.emptyFavs')}</b><p>${t('mine.emptyFavsP')}</p></div>`;
}
/** «пауза · » перед подписью мини-плеера */
const pz = () => E.paused ? t('eq.paused') + ' · ' : '';
function renderMini() {
  const m = curMode(), f = curF();
  if (S.played || E.mode) widgetSync();
  const pick = miniPick();
  if (pick >= 0) { $('#mT').textContent = SC[pick].n; $('#mS').textContent = sceneDesc(pick); }
  else if (m === 'pure') { $('#mT').textContent = nameOf(f) === t('freq.custom') ? hz(f) : nameOf(f); $('#mS').textContent = pz() + hz(f) + ' · ' + t('pure.word'); }
  else if (S.scene >= 0 && SC[S.scene]) { $('#mT').textContent = SC[S.scene].n; $('#mS').textContent = pz() + sceneDesc(S.scene); }
  else { const n = partsOn(); $('#mT').textContent = sceneName() || t('mix.custom'); $('#mS').textContent = pz() + (tonalOn() ? hz(f) + ' · ' + t('mix.layersSp', {n}) : ambSub($('#mT').textContent)); }
  // 1.7: при «Продолжить» на главной до запуска главная кнопка ▶ — одна; у мини-плеера она тихая (контур)
  $('#miniPlay').classList.toggle('quiet', !E.mode && !!contSlot && S.view === 'listen');
  timerUi();
}
function renderPlay() {
  const on = isLive();
  for (const id of ['#miniPlay', '#npPlay']) { const b = $(id); b.classList.toggle('on', on); b.setAttribute('aria-label', t(on ? 'aria.pause' : E.paused ? 'aria.resume' : 'aria.play')); }
  document.body.classList.toggle('live', on); webMeta();
}
/** только имя в полном плеере: остальное на перетаскивании не трогаем — иначе жест обрывается */
function npTitle() { $('#npName').textContent = curMode() === 'pure' ? t('pure.title') : sceneName() || t('mix.custom'); }
function renderNp() {
  const m = curMode(), f = curF();
  npTitle();
  $('#npKind').textContent = t(E.paused ? 'np.kind.paused' : E.mode ? 'st.playing' : 'np.kind.ready');
  $('#npF').textContent = fmt(f);
  $('#npL').textContent = npLabel(f);
  $('#npS').textContent = m === 'mix' ? [S.wave.on ? t('np.s.wave') : '', S.evo ? t('np.s.evo') : ''].filter(Boolean).join(' · ') : S.pure.bin && binOn() ? t('np.s.bin') : '';
  const simple = isSimple();
  $('#np').classList.toggle('simple', simple); $('#npSimple').hidden = !simple;
  // 2.0.1: микс из одних звуков — звуки сверху, пустая сетка слоёв свёрнута (кнопка «Тоны и чаши»), частота приглушена
  ambOnlyUi();
  $('#npMix').hidden = m !== 'mix' || simple; $('#npPure').hidden = m !== 'pure';
  proofUi(f);
  $('#cWave').hidden = $('#cSpace').hidden = m !== 'mix';
  pressed($('#cWave'), S.wave.on); pressed($('#cSpace'), S.room !== 'dry' && !S.lite);
  $('#wvLbl').textContent = t(S.wave.on ? 'np.wave.on' : 'common.off');
  $('#spLbl').textContent = S.lite ? t('common.off') : t('room.short.' + (ROOMS.some(r => r[0] === S.room) ? S.room : ROOMS[0][0]));
  if (m === 'pure') {
    const fav = S.favs.includes(S.pure.f);
    $('#cSave').innerHTML = svg(IC.star) + `<span class="l" id="saveLbl">${t(fav ? 'fav.in' : 'fav.add')}</span><small>${t('np.save.freq')}</small>`; pressed($('#cSave'), fav);
    $('#pvol').value = S.pure.vol; $('#pvv').textContent = S.pure.vol + '%';
    const p = S.pure;
    $('#npPureChips').innerHTML = `<div class="np-live">${liveBlock(p.live, false, 'data-pl')}</div><span class="seg"><button data-pw="sine" aria-pressed="${p.wave === 'sine'}">${t('pure.sine')}</button><button data-pw="triangle" aria-pressed="${p.wave === 'triangle'}">${t('pure.triangle')}</button></span>
      <span class="chips"><button class="chip" data-pt="body" aria-pressed="${!!p.body}">${t('layer.body')}</button><button class="chip" data-pt="bin" aria-pressed="${!!(p.bin && binOn())}"${binOn() ? '' : ' disabled'}>${t('pure.bin')}</button></span>`;
  } else {
    $('#cSave').innerHTML = svg(IC.heart) + `<span class="l" id="saveLbl">${t('common.save')}</span><small>${t('np.save.toMine')}</small>`; $('#cSave').removeAttribute('aria-pressed');
    renderTiles(); renderAmb();
  }
  timerUi(); liveCardUi();
  if (isOpen('np')) R2.draw();
}
/* 1.7: простой плеер — чаша, название, таймер, пауза и одна строка о точной частоте; слои — по «Настроить звук» */
const isSimple = () => S.simple && curMode() === 'mix';
function proofUi(f = curF()) {
  if (!isSimple()) return;
  if (!tonalOn()) { $('#npProof').textContent = summary(S.base, S.L, S.amb); return; }   // 2.0: только звуки — без «настроено на 432 Гц»
  $('#npProof').textContent = t(S.L.tone1.on ? (f < 20 ? 'np.proofLow' : 'np.proof') : 'np.proofBowls', {hz:hz(f)});   // ниже 20 Гц тюнер не поможет
}
/** «Настроить звук»: полный плеер (запоминается), подсказка про плитки — только теперь */
function openFull() {
  S.simple = false; save(); hideLike(); renderNp(); requestAnimationFrame(() => R2.draw()); maybeCoach();
}
let likeShown = false;
const LIKE_MS = 20000;
/** через ~20 с в простом плеере — мягкая карточка «Нравится? Сохранить · Таймер» (один раз за запуск) */
function likeLater() { clearTimeout(likeLater.t); if (!likeShown) likeLater.t = setTimeout(likeCheck, LIKE_MS); }
function likeCheck() {
  if (likeShown || !isOpen('np') || !isSimple()) return;
  if (!isLive() || relCardShown()) { likeLater(); return; }   // 1.8: не вместе с карточкой «Звук прерывался»
  likeShown = true; $('#likeCard').hidden = false;
}
function hideLike() { clearTimeout(likeLater.t); const was = !$('#likeCard').hidden; $('#likeCard').hidden = true; if (was) relCardRefresh(); }
function tileHtml(k) {
  const L = S.L[k], dis = binDis(k), on = !!L.on && !dis;
  return `<div class="tile${on ? ' on' : ''}${dis ? ' dis' : ''}" data-k="${k}">
    <span class="lvl" style="height:${on ? L.vol : 0}%"></span>
    <button class="tsw" role="switch" aria-checked="${on}" aria-label="${esc(tileAria(k, on, dis))}"><span class="ico">${layerIcon(k) || svg(IC[k])}</span><b>${TILE[k]}</b>${tsub(k) ? `<small class="tsub">${tsub(k)}</small>` : ''}</button>
    <span class="pct" aria-hidden="true">${dis ? t('tile.hpOnly') : L.vol}</span>
    <button class="tmore" data-more="${k}" aria-label="${esc(t('tile.moreAria', {name:TILE[k]}))}">${svg(IC.more)}</button></div>`;
}
/** подзаголовок плитки: у основного тона — «432 Гц · волна» */
const tsub = k => k === 'tone1' && S.L.tone1.on ? hz(mixF()) + ' · ' + LIVE_WORD[S.L.tone1.live] : '';
/** «Чаша, громкость 70%» / «Ритм для наушников, только в наушниках» (+ подзаголовок) */
const tileAria = (k, on, dis) => [dis ? t('tile.aria.hp', {name:TILE[k]}) : on ? t('tile.aria.vol', {name:TILE[k], v:S.L[k].vol}) : TILE[k], tsub(k)].filter(Boolean).join(', ');
const layCount = () => t('layers.count', {n:layersOn(), total:NL});
function renderTiles() { $('#tiles').innerHTML = LM.map(([k]) => tileHtml(k)).join(''); $('#layCount').textContent = layCount(); }
function paintTile(k) {
  const el = $(`#tiles .tile[data-k=${k}]`); if (!el) return;
  const L = S.L[k], dis = binDis(k), on = !!L.on && !dis;
  el.classList.toggle('on', on); el.querySelector('.lvl').style.height = (on ? L.vol : 0) + '%';
  el.querySelector('.pct').textContent = dis ? t('tile.hpOnly') : L.vol;
  const b = el.querySelector('.tsw'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', tileAria(k, on, dis));
  if (k === 'tone1') { let s = b.querySelector('.tsub'); const v = tsub(k);
    if (v && !s) { s = document.createElement('small'); s.className = 'tsub'; b.appendChild(s); }
    if (s) { if (v) s.textContent = v; else s.remove(); } }
  $('#layCount').textContent = layCount();
}
/** всё, что зависит от частоты (вызывается и из движка при перекате) */
function freqUi() {
  const f = curF(); handFreq(f);
  if (isOpen('np')) { $('#npF').textContent = fmt(f); $('#npL').textContent = npLabel(f); proofUi(f); if (!R2.drag) R2.draw(); }
  renderMini();
  if (S.view === 'freq') { if (!R1.drag) renderFreq(); else { $('#dfv').textContent = fmt(dialF()); $('#dfl').textContent = labelOf(dialF()); $('#v-freq .proof').textContent = t(dialF() < 20 ? 'freq.proofLow' : 'freq.proof'); } }
  if (S.view === 'listen') $$('#qfreq .fq').forEach(b => pressed(b, !!E.mode && near(+b.dataset.f, dialF())));
  polishFreq();
}
function mixUi() { renderMini(); if (S.view === 'listen') renderListen(); if (S.view === 'mine') renderMine(); }
function renderAll() {
  renderHeader(); renderListen(); renderFreq(); renderMine(); renderMini(); renderPlay(); renderNp();
}
let shownF = 0;
export function freqChanged(fn) { if (fn === shownF) return; shownF = fn; freqUi(); natSoon(); }
export function ui() {
  if (BR.on && BR.withSound && !E.mode) { stopBreath(); breathUi(); }   // дыхание длится, пока звучит звук (и таймер)
  if (!E.mode && OV.rub) { handStop(); OV.rub = 0; }
  renderPlay(); renderMini(); renderNp();
  if (S.view === 'listen') renderListen(); else if (S.view === 'freq') renderFreq(); else renderMine();
  kick();
}
const mmss = s => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
/** подпись таймера: «выкл», «30 мин» или сколько осталось */
const tmText = left => untilHM && S.timer ? t('timer.untilLbl', {time:untilLabel()}) : S.timer ? t('dur.min', {n:left > 0 ? Math.ceil(left / 60) : S.timer}) : t('common.off');
export function timerUi() {
  const left = E.endAt && E.ac ? E.endAt - E.ac.currentTime : 0;
  $('#cTimer').classList.toggle('on', !!S.timer); pressed($('#cTimer'), !!S.timer);
  $('#tmLbl').textContent = tmText(left);
  $('#npTm').hidden = !S.timer && !isSimple(); $('#npTm').textContent = untilHM && S.timer ? tmText(left) : left > 0 ? t('np.tm.left', {d:tmText(left)}) : t('np.tm', {d:S.timer ? timerWord(S.timer) : t('common.off')});
  $('#mTm').hidden = !(left > 0); if (left > 0) $('#mTm').textContent = mmss(left);
}
export function tickUi(left) {
  const tx = mmss(left); if ($('#mTm').textContent !== tx) { $('#mTm').textContent = tx; $('#mTm').hidden = false; }
  const m = tmText(left); if ($('#tmLbl').textContent !== m) { $('#tmLbl').textContent = m; $('#npTm').textContent = untilHM ? m : t('np.tm.left', {d:m}); }
}
/** Короткое сообщение; act = {label, fn} — кнопка в нём (например, «Вернуть»), тогда оно висит дольше */
/** Короткое сообщение внизу. act: {label, fn} — кнопка; act.sticky — висит, пока не закроют (× или кнопка), а другие
 *  сообщения показываются поверх и потом возвращают его; act.lang / act.dir — текст на другом языке (подсказка по-русски
 *  на арабском телефоне — слева направо) */
export function toast(msg, act) {
  const el = $('#toast'); el.textContent = msg; el.classList.toggle('act', !!act);
  el.removeAttribute('lang'); el.removeAttribute('dir');
  if (act && act.lang) { el.lang = act.lang; el.dir = act.dir || 'auto'; }
  const hide = () => { el.classList.remove('show'); if (act && act.sticky) toast.sticky = null; else if (toast.sticky) setTimeout(() => toast.sticky && toast(...toast.sticky), 300); };
  if (act) { const b = document.createElement('button'); b.textContent = act.label; b.onclick = () => { hide(); act.fn(); }; el.append(' ', b); }
  if (act && act.sticky) {
    toast.sticky = [msg, act];
    const x = document.createElement('button'); x.className = 'tx'; x.textContent = '×'; x.setAttribute('aria-label', act.close || t('common.close')); x.onclick = hide; el.append(x);
  }
  el.classList.add('show');
  clearTimeout(toast.t);
  if (!(act && act.sticky)) toast.t = setTimeout(() => { el.classList.remove('show'); if (toast.sticky) setTimeout(() => toast.sticky && toast(...toast.sticky), 300); }, act ? 6000 : 2600);
}

/* ================= листы ================= */
let sheetH = {}, sheetTok = 0;
const head = (title, sub, icon) => `<div class="sh-h">${icon ? `<span class="ico">${svg(icon)}</span>` : ''}<div class="sh-t"><h3>${title}</h3>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
export const sheetOpen = () => isOpen('sheet');
/** Открыть лист (или заменить содержимое открытого). h: {click, input, change, name} */
export function sheet(html, h = {}) {
  const el = $('#sheet'); sheetTok++;
  $('#sheetBody').innerHTML = html; sheetH = h; el.dataset.name = h.name || '';
  if (!isOpen('sheet')) {
    sheetBack = document.activeElement;
    $('#scrim').hidden = false; el.inert = false; $('#app').inert = true; $('#np').inert = true;
    requestAnimationFrame(() => { $('#scrim').classList.add('open'); el.classList.add('open'); });
    openLayer('sheet', sheetDomClose);
    el.focus({preventScroll:true});
  }
}
let sheetBack = null;
function sheetDomClose() {
  const el = $('#sheet'), tok = ++sheetTok;
  el.classList.remove('open'); $('#scrim').classList.remove('open'); el.inert = true; sheetH = {};
  const np = isOpen('np'); $('#np').inert = !np; $('#app').inert = np;
  if (sheetBack && sheetBack.isConnected && !sheetBack.closest('[inert]')) sheetBack.focus({preventScroll:true}); sheetBack = null;
  setTimeout(() => { if (tok !== sheetTok) return; $('#scrim').hidden = true; $('#sheetBody').innerHTML = ''; el.dataset.name = ''; }, 320);
}
export function closeSheet() { closeLayer('sheet'); }
const chips = (list, cur, attr) => `<div class="chips">${list.map(([v, l]) => `<button class="chip" ${attr}="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(l)}</button>`).join('')}</div>`;
const swBtn = (id, on, label, dis) => `<button class="sw" ${id} aria-pressed="${!!on}" aria-label="${label}"${dis ? ' disabled' : ''}></button>`;

function layerSheet(k) {
  const L = S.L[k], [, name, desc] = LM.find(a => a[0] === k), dis = binDis(k);
  let html = `<div class="sh-h"><span class="ico">${svg(IC[k])}</span><div class="sh-t"><h3>${name}</h3><small>${dis ? t('layer.hpOnly') : desc}</small></div>${swBtn('data-lay-on', L.on && !dis, t('layer.onAria'), dis)}</div>
    <p class="why">${WHY[k]}</p>
    <div class="fld"><label for="layVol">${t('common.volume')} <b id="layVolV">${L.vol}%</b></label><input type="range" id="layVol" min="0" max="100" value="${L.vol}"></div>`;
  for (const [p, title, list] of OPTS(k) || []) {
    if (p === 'ev' && k === 'bowl' && L.tim === 'rub') { html += `<p class="hint">${t('layer.rubHint')}</p>`; continue; }
    if (k === 'bowl' && L.tim === 'rub' && (p === 'set' || p === 'n' || p === 'pat')) continue;
    if (k === 'bowl' && L.set === 'one' && (p === 'n' || p === 'pat')) continue;
    html += `<div class="fld"><span>${title}</span>${chips(list, L[p], `data-opt="${p}" data-v`)}</div>`;
    if (k === 'bowl' && p === 'set' && L.set !== 'one') html += `<p class="hint">${t('layer.setHint', {hz:hz(setFreqs(S.base).map(f => fmt(f)).join(' · '))})}</p>`;
    if (k === 'gong' && p === 'tim') html += `<p class="hint">${gongHint()}</p>`;
  }
  if (k === 'tone1') html += liveBlock(L.live, !L.on, 'data-opt="live" data-v') + `<p class="hint">${t('layer.tone1Hint', {hz:hz(S.base)})}</p>`;
  if (k === 'body') html += `<p class="hint">${t('layer.bodyHint')}</p>`;
  html += `<button class="btn" data-close>${t('common.done')}</button>`;
  sheet(html, {name:'layer:' + k,
    click: e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-lay-on')) { toggleLayer(k); pressed(b, S.L[k].on); if (k === 'tone1') layerSheet(k); }
      else if (b.dataset.opt) { setLayerOpt(k, b.dataset.opt, b.dataset.v); layerSheet(k); }
    },
    input: e => { if (e.target.id !== 'layVol') return; if (!S.L[k].on && !dis) { toggleLayer(k); pressed($('[data-lay-on]'), true); } setLayerVol(k, +e.target.value); $('#layVolV').textContent = S.L[k].vol + '%'; },
    change: () => save()});
}
const LIVE_HINT = v => t('live.hint.' + v);
/** «Звучание тона»: сегмент из трёх и подпись выбранного (off — тон выключен, контрол неактивен) */
function liveBlock(cur, off, attr) {
  return `<div class="fld live"><span>${t('live.title')}</span><span class="seg seg3" role="group" aria-label="${t('live.title')}">${LIVE.map(([v, l]) =>
    `<button ${attr}="${v}" aria-pressed="${cur === v}"${off ? ' disabled' : ''}>${l}</button>`).join('')}</span></div>
    <p class="hint live-sub">${off ? t('live.off') : LIVE_HINT(cur)}</p>`;
}
/** что слышно в гонге выбранного типа на текущей основе */
const PLANET = [[136.1, 'earth'], [126.22, 'sun'], [210.42, 'moon'], [172.06, 'platonic']];
function gongHint() {
  const tim = S.L.gong.tim, f = S.base;
  // где реально звучит гонг: основа, перенесённая на целые октавы в диапазон тембра (как в scheduler.js)
  const R = {wind:[70, 160], tamtam:[45, 90], planet:[70, 140], chau:[60, 130]}[tim] || [70, 160];
  let x = f, n = 0; while (x > R[1]) { x /= 2; n++; } while (x < R[0]) { x *= 2; n--; }
  const oct = n === 0 ? t('gong.oct.same') : t(n > 0 ? 'gong.oct.below' : 'gong.oct.above', {n:Math.abs(n), hz:hz(x)});
  if (tim === 'planet') { const p = PLANET.find(q => Math.abs(q[0] - f) < .05);
    return n === 0 ? (p ? t('gong.planet.sameNamed', {hz:hz(f), name:t('gong.planet.' + p[1])}) : t('gong.planet.same', {hz:hz(f)})) : t('gong.planet', {oct}); }
  return ['wind', 'tamtam', 'chau'].includes(tim) ? t('gong.hint.' + tim, {hz:hz(x)}) : '';
}
const UNTIL_CHIPS = ['06:00', '07:00', '08:00'];
function timerSheet() {
  const left = E.endAt && E.ac ? E.endAt - E.ac.currentTime : 0;
  const what = curMode() === 'pure' ? t('timer.forPure') : S.scene >= 0 ? t('timer.forScene', {name:esc(sceneName())}) : S.mixId ? t('timer.forMix', {name:esc(sceneName())}) : '';
  // 1.8 «Тихая ночь»: таймер обязателен — без «Без таймера»
  const night = nightOn(), list = night ? TIMER_CHIPS().filter(c => c[0]) : TIMER_CHIPS();
  const tday = h => { const d = new Date(); const [a, b] = h.split(':'); d.setHours(+a, +b, 0, 0); return hm(d); };
  sheet(`${head(t('timer.title'), [left > 0 ? t('timer.left', {t:mmss(left)}) : '', sentJoin(t('timer.fade'), what ? t('timer.remember', {what}) : '')].filter(Boolean).join(sp()))}${chips(list, untilHM ? -1 : S.timer, 'data-tm')}${night ? `<p class="hint">${t('timer.night')}</p>` : ''}
    <div class="fld until"><span>${t('timer.until')}</span><div class="chips">${UNTIL_CHIPS.map(h => `<button class="chip" data-until="${h}" aria-pressed="${untilHM === h}"><bdi>${esc(tday(h))}</bdi></button>`).join('')}
      <span class="until-own"><input type="time" id="untilIn" step="60" value="${esc(untilHM && !UNTIL_CHIPS.includes(untilHM) ? untilHM : '23:30')}" aria-label="${esc(t('timer.until'))}"><button class="chip" data-until="own" aria-pressed="${!!untilHM && !UNTIL_CHIPS.includes(untilHM)}">${t('timer.untilSet')}</button></span></div></div>`, {name:'timer',
    click: e => {
      const u = e.target.closest('[data-until]');
      if (u) {
        const v = u.dataset.until === 'own' ? ($('#untilIn') || {}).value : u.dataset.until;
        if (!setUntil(v)) return;
        closeSheet(); renderListen(); toast(t('timer.untilToast', {time:untilLabel()})); return;
      }
      const b = e.target.closest('[data-tm]'); if (!b) return;
      setCtxTimer(+b.dataset.tm); closeSheet(); renderListen();
      toast(S.timer ? t('timer.toast', {d:durLong(S.timer)}) : t('timer.toastOff'));
    }});
}
function waveSheet() {
  const W = S.wave;
  sheet(`<div class="sh-h"><div class="sh-t"><h3>${t('wave.title')}</h3><small>${t('wave.sub')}</small></div>${swBtn('data-wsw', W.on, t('wave.title'))}</div>
    <div class="fld"><span>${t('wave.list')}</span>${`<div class="chips">${F.filter(a => a[0] >= 100).map(([f]) => `<button class="chip" data-wf="${f}" aria-pressed="${W.list.includes(f)}">${fmt(f)}</button>`).join('')}</div>`}</div>
    <div class="fld"><label for="whold">${t('wave.hold')} <b id="whv">${t('dur.s', {n:W.hold})}</b></label><input type="range" id="whold" min="15" max="300" step="5" value="${W.hold}"></div>
    <div class="fld"><label for="wgl">${t('wave.glide')} <b id="wgv">${t('dur.s', {n:W.glide})}</b></label><input type="range" id="wgl" min="1" max="30" value="${W.glide}"></div>
    <button class="btn" data-close>${t('common.done')}</button>`, {name:'wave',
    click: e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-wsw')) {
        W.on = !W.on; pressed(b, W.on); save();
        if (W.on && W.list.length) S.base = W.list[0];
        resched(W.on ? W.glide : 2); renderNp(); freqUi();
      } else if (b.dataset.wf) {
        const f = +b.dataset.wf, i = W.list.indexOf(f);
        if (i < 0 && W.list.length >= 20) return;
        i >= 0 ? W.list.splice(i, 1) : W.list.push(f); pressed(b, i < 0); save();
        if (E.X && W.on) resched(W.glide);
      }
    },
    input: e => {
      if (e.target.id === 'whold') { W.hold = +e.target.value; $('#whv').textContent = t('dur.s', {n:W.hold}); }
      if (e.target.id === 'wgl') { W.glide = +e.target.value; $('#wgv').textContent = t('dur.s', {n:W.glide}); }
      save();
    },
    change: e => { if (e.target.id === 'whold' && E.X && W.on) resched(W.glide); }});
}
function spaceSheet() {
  sheet(`${head(t('space.title'), t('space.sub'))}
    <div class="fld"><span>${t('space.room')}</span>${chips(ROOMS, S.room, 'data-room')}</div>
    ${S.lite && S.room !== 'dry' ? `<p class="hint">${t('space.lite')}</p>` : ''}
    <div class="opt"><div><b>${t('space.pan')}</b><small>${t('space.panSub')}</small></div>${swBtn('data-space', S.space, t('space.pan'))}</div>
    <div class="fld"><label for="mvol">${t('space.mvol')} <b id="mvv">${S.mvol}%</b></label><input type="range" id="mvol" min="0" max="100" value="${S.mvol}"></div>
    <button class="btn" data-close>${t('common.done')}</button>`, {name:'space',
    click: e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.room) { S.room = b.dataset.room; setRoom(S.room); save(); spaceSheet(); renderNp(); }
      else if (b.hasAttribute('data-space')) { S.space = !S.space; pressed(b, S.space); save(); rebuildFuture(); }
    },
    input: e => { if (e.target.id !== 'mvol') return; setMvol(e.target.value); $('#mvv').textContent = S.mvol + '%'; }});
}
function saveSheet() {
  const sc = S.scene >= 0 && SC[S.scene], myName = i => t('save.myMix', {n:i});
  let n = S.mixes.length + 1; while (S.mixes.some(m => m.name === myName(n))) n++;
  const def = sc ? sc.n + ' · ' + t('save.tod.' + todOf(new Date().getHours())) : sceneName() || myName(n);
  sheet(`${head(t('save.title'), t('save.sub'))}<form id="sf"><input class="txt" type="text" id="mn" maxlength="40" value="${esc(def)}" aria-label="${t('save.nameAria')}"><button class="btn" type="submit">${t('common.save')}</button></form>`, {name:'save'});
  $('#sf').onsubmit = e => {
    e.preventDefault(); const name = $('#mn').value.trim() || def, id = String(Date.now());
    if (S.mixes.length >= 200) { toast(t('save.full', {n:200})); return; }
    S.mixes.unshift({id, name, base:S.base, L:clone(S.L), wave:clone(S.wave), space:S.space, room:S.room, mvol:S.mvol, timer:untilHM ? 0 : Math.max(0, S.timer), evo:!!S.evo, tilt:tiltOf(), amb:clone(S.amb)});
    S.mixName = name; S.mixId = id; S.scene = -1;
    if (!saveNow()) { S.mixes.shift(); S.mixId = ''; saveNow(); return; }   // 1.9: и копия в памяти приложения — без несохранённого микса
    closeSheet(); renderAll(); toast(t('save.done', {name})); keepData();
  };
  setTimeout(() => { const i = $('#mn'); if (i && document.activeElement !== i) { i.focus(); i.select(); } }, 350);
}
/* ---------- 2.2: микс ссылкой ---------- */
const PRIVACY_URL = SHARE_URL + 'privacy.html';
const SHARE_IC = '<circle cx="6" cy="12" r="2.4"/><circle cx="17.5" cy="5.5" r="2.4"/><circle cx="17.5" cy="18.5" r="2.4"/><path d="M8.2 10.9l7.2-4.2M8.2 13.1l7.2 4.2"/>';
/** Поделиться тем, что собрано сейчас: системное окно «Поделиться», а где его нет — ссылка в буфер */
async function shareNow() {
  const sc = S.scene >= 0 && SC[S.scene], name = S.mixId || sc ? sceneName() : sharedName;
  const url = shareLink({name, base:S.base, L:S.L, wave:S.wave, space:S.space, room:S.room, mvol:S.mvol, evo:S.evo, tilt:tiltOf(), amb:S.amb}, sc ? sc.id : '');
  if (!url) { toast(t('share.empty')); return; }
  const title = sceneName() || t('mix.custom');
  if (NATIVE) { const r = await nat('share', {title, text:url}); if (r) return; }
  else if (navigator.share) { try { await navigator.share({title, url}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  sheet(`${head(t('share.title'), t('share.sub'))}<textarea id="shTxt" readonly rows="4" aria-label="${esc(t('share.title'))}">${esc(url)}</textarea><button class="btn" data-copy>${t('exp.copy')}</button>`, {name:'share',
    click: e => { if (e.target.closest('[data-copy]')) copyText(url, $('#shTxt')).then(ok => toast(t(ok ? 'exp.copied' : 'exp.copyFail'))); }});
}
/** Открыть микс из ссылки: сначала показываем, что внутри; звук — только по нажатию. → false, если это не ссылка на микс */
export function openShared(text) {
  if (!hasShare(text)) return false;
  const r = readShare(text);
  if (r.err) { sheet(`${head(t('shared.title'), t(r.err === 'new' ? 'shared.new' : 'shared.bad'))}<button class="btn" data-close>${t('common.done')}</button>`, {name:'shared'}); return true; }
  const m = r.mix, sc = r.scene ? SC[sceneIndex(r.scene)] : null, sounds = ambOn(m.amb).map(x => sndName(x.id));
  const parts = [...LM.filter(([k]) => m.L[k] && m.L[k].on && k !== 'bin').map(a => a[1]), ...sounds];
  const name = sc ? sc.n : m.name || (Object.values(m.L).some(x => x.on) ? t('mix.custom') : sounds.slice(0, 2).join(' · '));
  const start = () => {
    S.wave = {...S.wave, ...clone(m.wave)}; S.space = m.space !== false; setEvoQuiet(!!m.evo);
    applyPreset(m.base, m.L, '', -1, {room:m.room, mvol:m.mvol, timer:0, amb:m.amb});
    S.tilt = m.tilt; sharedName = name; S.mixName = name; save();
    if (E.mode !== 'mix') startMix({fade:FADE.plain}); else if (E.paused) resume();
    renderAll(); polishUi(); openPlayer();
  };
  sheet(`${head(t('shared.title'), t('shared.sub'))}<div class="shared"><b>${esc(name)}</b><p>${esc(parts.join(' · '))}</p></div>
    <button class="btn" data-sh="play">${t('shared.play')}</button><button class="btn ghost" data-sh="save">${t('shared.save')}</button>`, {name:'shared',
    click: e => {
      const b = e.target.closest('[data-sh]'); if (!b) return;
      if (b.dataset.sh === 'play') { buzz(); closeSheet(); start(); return; }
      if (S.mixes.length >= 200) { toast(t('save.full', {n:200})); return; }
      const id = String(Date.now()); S.mixes.unshift({...clone(m), id, name:name.slice(0, 40)});
      if (!saveNow()) { S.mixes.shift(); saveNow(); return; }
      closeSheet(); renderAll(); toast(t('save.done', {name})); keepData();
    }});
  return true;
}
function moreSheet() {
  const mix = curMode() === 'mix';
  sheet(`<div class="menu">
    ${E.mode ? `<button class="mrow" data-m="stop">${svg(IC.stop)}<div><b>${t('more.stop')}</b><small>${t('more.stopSub')}</small></div></button>` : ''}
    ${mix ? `<button class="mrow" data-m="share">${svg(SHARE_IC)}<div><b>${t('share.title')}</b><small>${t('share.sub')}</small></div></button>` : ''}
    ${mix && CAN_VIB ? `<div class="mrow">${svg(IC.vib)}<div><b>${t('vib.title')}</b><small>${t('more.vibSub')}</small></div>${swBtn('data-m="vib"', S.vib, t('vib.title'))}</div>` : ''}
    ${mix ? `<div class="mrow">${svg(IC.inf)}<div><b>${t('evo.title')}</b><small>${t('evo.sub')}</small></div>${swBtn('data-m="evo"', S.evo, t('evo.title'))}</div>` : ''}
    ${mix && S.evo ? `<div class="mrow sub"><span class="ico-sp" aria-hidden="true"></span><div><b>${t('evo.glide')}</b><small>${sentJoin(t('evo.glideSub'), S.wave.on ? t('evo.glideWave') : '')}</small></div>${swBtn('data-m="evoGlide"', S.evoGlide, t('evo.glide'))}</div>` : ''}
    ${mix ? tiltMenuHtml() : ''}
    ${mix ? `<div class="mrow mv">${svg(IC.sounds)}<div>${mvolFld('moreMv')}</div></div>
    <button class="mrow" data-m="clear">${svg(IC.trash)}<div><b>${t('mix.clear')}</b><small>${t('mix.clearSub')}</small></div></button>` : ''}
    ${mix ? `<div class="mrow">${svg(IC.bowl)}<div><b>${t('simple.title')}</b><small>${t('simple.sub')}</small></div>${swBtn('data-m="simple"', S.simple, t('simple.title'))}</div>` : ''}
    ${mix ? `<button class="mrow" data-m="reset">${svg(IC.reset)}<div><b>${t('reset.title')}</b><small>${S.scene >= 0 ? t('reset.scene', {name:esc(sceneName())}) : S.mixId ? t('reset.mix', {name:esc(sceneName())}) : t('reset.basic')}</small></div></button>` : ''}
    <button class="mrow" data-m="settings">${svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>')}<div><b>${t('set.title')}</b><small>${t('more.setSub')}</small></div></button>
    </div>`, {name:'more',
    input: e => { if (e.target.id !== 'moreMv') return; setMvol(e.target.value); $('#moreMvV').textContent = S.mvol + '%'; },
    click: e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      const m = b.dataset.m;
      if (m === 'stop') { closeSheet(); stop(); }
      else if (m === 'vib') toggleVib(b);
      else if (m === 'evo') { setEvo(!S.evo); moreSheet(); }
      else if (m === 'simple') { closeSheet(); if (S.simple) openFull(); else { S.simple = true; save(); $('#coach').hidden = true; renderNp(); } }
      else if (m === 'evoGlide') { S.evoGlide = !S.evoGlide; pressed(b, S.evoGlide); save(); evoChanged(); }
      else if (m === 'reset') { closeSheet(); resetLayers(); }
      else if (m === 'share') { closeSheet(); shareNow(); }
      else if (m === 'clear') { closeSheet(); clearAll(); }
      else if (m === 'tilt') openTilt();   // 1.8 «Характер»
      else if (m === 'settings') settingsSheet();
    }});
}
function toggleVib(b) {
  S.vib = !S.vib; pressed(b, S.vib); save();
  if (S.vib) { vibrate('bowl'); toast(t('toast.vibOn')); }
  if (E.X) rebuildFuture();
}
function freqInputSheet(mix) {
  const f = mix ? S.base : S.pure.f;
  sheet(`${head(t('fin.title'), t(mix ? 'fin.subMix' : 'fin.subPure', {min:fmt(1), max:t('unit.hz', {f:fmt(20000)})}))}<form id="ff"><input class="txt num" type="text" inputmode="decimal" id="fin" value="${fmt(f)}" aria-label="${t('fin.aria')}"><p class="warn" id="finErr"></p><button class="btn" type="submit">${t('common.done')}</button></form>`, {name:'freq'});
  $('#ff').onsubmit = e => {
    e.preventDefault();
    const v = parseNum($('#fin').value);
    if (!(v >= 1 && v <= 20000)) {
      // «20.000», «4,320» — тысячи или дробь, не угадываем; «2 kHz», «2k» — просим герцы; остальное — диапазон
      const raw = $('#fin').value, nan = Number.isNaN(v);
      $('#finErr').textContent = nan && /\d\s*[k\u043a]/i.test(raw) ? t('fin.errKhz', {a:fmt(2000)})
        : nan && /\d[.,٫]\d{3}(?!\d)/.test(raw) ? t('fin.errAmbig', {a:fmt(20000), b:num(4.32, 2)}) : t('fin.err', {min:fmt(1), max:fmt(20000)});
      return;
    }
    closeSheet(); if (mix) setBase(v, false); else setPF(v);
  };
  setTimeout(() => { const i = $('#fin'); if (i) { i.focus(); i.select(); } }, 350);
}

/* настройки */
/** 2.1: авторы записей природы и лицензии (CC BY требует имя, ссылку, лицензию и пометку об изменениях) */
const ccUrl = l => /^CC0/.test(l) ? 'https://creativecommons.org/publicdomain/zero/1.0/' : /^CC BY/.test(l) ? `https://creativecommons.org/licenses/by/${(/[\d.]+$/.exec(l) || ['3.0'])[0]}/` : '';
const recCredits = () => `<details class="how rec-cr"><summary>${t('rec.title')}</summary><p>${t('rec.sub')}</p><ul dir="ltr" lang="en">${CREDITS.map(c => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.title)}</a> — ${esc(c.author)}, ${ccUrl(c.licence) ? `<a href="${ccUrl(c.licence)}" target="_blank" rel="noopener">${esc(c.licence)}</a>` : esc(c.licence)}</li>`).join('')}</ul></details>`;
export const DISCLAIMER = () => t('disclaimer');
/** Между двумя законченными фразами: пробел, в китайском и японском — ничего (после «。» пробел не ставят) */
const sp = () => /^(zh|ja)/.test(lang()) ? '' : ' ';
const HOW = () => `<details><summary>${t('how.title')}</summary><ul>
  <li><b>${t('how.hp')}</b> — ${t('how.hpTxt')}</li>
  <li><b>${t('how.spk')}</b> — ${t('how.spkTxt')}</li>
  <li><b>${t('how.phone')}</b> — ${t('how.phoneTxt', {hz:t('unit.hz', {f:'\u2066150\u2060–\u2060250\u2069'}).replace(/ /g, '\u00a0')})}</li>
  <li>${t('how.exact')}</li>
  <li>${t('how.bt')}</li></ul></details>`;
export function settingsSheet() {
  sheet(`${head(t('set.title'))}
    ${langHtml()}
    <div class="fld"><span>${t('set.out')}</span>${chips([['hp', t('set.out.hp')], ['spk', t('set.out.spk')]], S.out, 'data-out')}</div>
    <p class="hint">${OUT_TXT[S.out]}</p>
    <div class="opt"><div><b>${t('set.soft')}</b><small>${t('set.softSub')}</small></div>${swBtn('data-s="soft"', S.soft, t('set.soft'))}</div>
    ${CAN_VIB ? `<div class="opt"><div><b>${t('set.haptic')}</b><small>${t('set.hapticSub')}</small></div>${swBtn('data-s="haptic"', S.haptic, t('set.haptic'))}</div>
    <div class="opt"><div><b>${t('vib.title')}</b><small>${t('set.vibSub')}</small></div>${swBtn('data-s="vib"', S.vib, t('vib.title'))}</div>` : ''}
    <div class="opt"><div><b>${t('set.lite')}</b><small>${sentJoin(t('set.liteSub'), S.lite && S.liteAuto ? t('set.liteAuto') : '')}</small></div>${swBtn('data-s="lite" id="liteSw"', S.lite, t('set.lite'))}</div>
    ${CAT.fams.some(f => f.sounds.some(x => x.beta && !x.hidden)) ? `<div class="opt"><div><b>${t('amb.beta')}</b><small>${t('amb.betaSub')}</small></div>${swBtn('data-s="ambBeta"', S.ambBeta, t('amb.beta'))}</div>` : ''}
    ${relSettingsHtml()}
    ${polishSettingsHtml()}
    <div class="fld sep"><span>${t('set.roomDef')}</span>${chips(ROOMS, S.roomDef, 'data-rd')}</div>
    ${WEB ? webInstallHtml() : `<div class="opt"><div><b>${t('set.upd')}</b><small id="verTxt">…</small></div><button class="pill" data-s="upd" id="updBtn">${t('common.check')}</button></div>`}
    <div class="opt"><div><b>${t('set.transfer')}</b><small>${t('set.transferSub')}</small></div><span class="pair"><button class="pill" data-s="exp" id="expBtn">${t('set.export')}</button><button class="pill" data-s="imp" id="impBtn">${t('set.import')}</button></span></div>
    ${HOW()}
    ${recCredits()}
    <p class="fine">${DISCLAIMER()}${sp()}${t('set.fine')} <a href="${PRIVACY_URL}" target="_blank" rel="noopener">${t('set.privacy')}</a></p>`, {name:'settings',
    input: e => { relSettingsInput(e.target); },
    click: async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (relSettingsClick(b)) return;   // 1.8: «Чтобы звук не обрывался», «Тихая ночь»
      if (polishSettingsClick(b)) return;
      if (b.dataset.lang != null) { setLanguage(b.dataset.lang); return; }   // 1.9
      if (b.dataset.out) { setOut(b.dataset.out); settingsSheet(); return; }
      if (b.dataset.rd) { S.roomDef = b.dataset.rd; save(); $$('[data-rd]').forEach(x => pressed(x, x === b)); return; }
      const s = b.dataset.s;
      if (s === 'vib') toggleVib(b);
      else if (s === 'haptic') { S.haptic = !S.haptic; pressed(b, S.haptic); save(); buzz(); }
      else if (s === 'soft') { S.soft = !S.soft; pressed(b, S.soft); save(); }
      else if (s === 'ambBeta') { S.ambBeta = !S.ambBeta; pressed(b, S.ambBeta); save(); }
      else if (s === 'lite') { setLite(!S.lite, false); toast(t(S.lite ? 'toast.liteOn' : 'toast.liteOff')); }
      else if (s === 'install') { if (await install()) settingsSheet(); }
      else if (s === 'exp') openExport();
      else if (s === 'imp') openImport();
      else if (s === 'upd') {
        b.disabled = true; b.textContent = t('common.checking');
        const r = await checkUpdates(true, showUpdate);
        if (b.isConnected) { b.disabled = false; b.textContent = t('common.check'); }
        if (r.status === 'latest') toast(t('upd.latest'));
        else if (r.status === 'noapp') toast(t('upd.noapp'));
        else if (r.status === 'fail') toast(t('upd.fail'));
        else if (r.status === 'store') { b.hidden = true; toast(t('upd.store')); }   // 1.9: Google Play обновляет сам
      }
    }});
  relSettingsFill();
  // 1.9: в сборке для Google Play кнопки «Проверить» нет — обновления приходят через магазин (строка — версия и это)
  appInfo().then(me => { const v = $('#verTxt'), u = $('#updBtn'); if (v) v.textContent = me ? sentJoin(t('upd.installed', {v:me.versionName}), me.channel === 'play' ? t('upd.store') : '') : t('upd.web'); if (u && me && me.channel === 'play') u.hidden = true; });
}
/* ---------- 1.9: язык ---------- */
/** Выбор языка: «Как в телефоне (English)» и языки, у которых есть словарь — каждый своим именем и шрифтом */
export const GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3C9.4 5.6 8.2 8.6 8.2 12s1.2 6.4 3.8 9"/>';
export function langHtml() {
  const list = available(), sysCode = resolve(''), sysName = (list.find(l => l.code === sysCode) || {}).name || sysCode;
  const chip = (code, label, own) => `<button class="chip" data-lang="${code}"${own ? ` lang="${own}" dir="auto"` : ''} aria-pressed="${(S.lang || '') === code}">${esc(label)}</button>`;
  return `<div class="fld"><span class="lang-h">${svg(GLOBE)}${t('set.lang')}</span><div class="chips">${chip('', t('set.lang.auto', {name:sysName}))}${list.map(l => chip(l.code, l.name, l.code)).join('')}</div></div>`;
}
/** Выбрали язык в настройках: '' — как в телефоне. Словарь грузится по требованию (loadLang), звук не трогаем.
 *  Пока грузится, выбрали другой — применится последний. Словарь не загрузился — прежний язык остаётся (и в оболочке
 *  тоже), короткое сообщение. → Promise */
let langShown = null;   // [S.lang, S.langNote] языка, который сейчас на экране (startUi, удачный setLanguage)
export async function setLanguage(code) {
  const was = langShown || [S.lang, S.langNote], want = S.lang = code || ''; S.langNote = 0;
  const got = await loadLang(resolve(want));
  if (S.lang !== want) return;
  if (got !== resolve(want)) {
    [S.lang, S.langNote] = was;   // тот, что на экране (выбрали X, потом Y, и Y не загрузился — не X, который не применялся)
    toast(t('lang.loadFail'));
    if ($('#sheet').dataset.name === 'settings') settingsSheet();
    return;
  }
  langShown = [S.lang, S.langNote];
  save();
  applyLang();
  if ($('#sheet').dataset.name === 'settings') settingsSheet();
}
/** Перевести всё, что уже на экране, без перезагрузки: статичную разметку, отрисованное JS, плеер, лист, виджет,
 *  уведомление и строки Android (кнопки уведомления, виджет) — их натив берёт из своих ресурсов на этом языке */
export function applyLang() {
  setLang(resolve(S.lang));
  applyDocLang(); translateDom();
  $('#ruler1').setAttribute('aria-label', t('freq.aria')); $('#ruler2').setAttribute('aria-label', t('freq.aria'));
  renderAll(); breathUi();
  $('#handBtn').setAttribute('aria-label', t(OV.play ? 'hand.ariaOn' : 'hand.aria')); if (OV.play) $('.bowl').setAttribute('aria-label', t('hand.bowlAria'));
  if (R1) R1.draw();
  langHooks.forEach(fn => { try { fn(); } catch (e) {} });   // polish, reliability, first (подписались сами)
  polishLang(); relCardRefresh(); langNoteCard();
  widgetLast = ''; widgetSync(); natMeta(); natLang();
}
/** Модули, у которых есть своя отрисованная разметка, подписываются на смену языка */
export const langHooks = [];
/** Сказать оболочке язык: кнопки уведомления, канал, виджет и т. п. берутся из values-<язык>/strings.xml */
const natLang = () => nat('setLang', {lang:lang() === 'en-XA' ? 'en' : lang() === 'ar-XB' ? 'ar' : lang()});
/** 1.9: обновились с русской версии, а телефон на другом языке, который теперь есть (английский): интерфейс как в
 *  телефоне, и один раз — подсказка по-русски с кнопкой «Русский» */
/** 1.9: обновились с русской версии, а телефон на другом языке, который теперь есть: интерфейс как в телефоне и
 *  подсказка по-русски с кнопкой «Русский» — небольшая плашка вверху «Слушать» (не закрывает плеер, листы и кнопки).
 *  Висит при каждом запуске, пока её не закроют × или «Русским»; потом больше не показывается */
function langNoteCard() {
  let el = $('#langNote');
  if (S.langNote === 1 && lang() === 'ru') { S.langNote = 0; save(); }
  const on = S.langNote === 1 && loaded('ru');   // русский словарь не загрузился — покажем в следующий раз
  if (!on) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'langNote'; el.className = 'lang-note'; el.lang = 'ru'; el.dir = 'ltr'; el.setAttribute('role', 'note');
    $('#v-listen').insertBefore(el, $('#greet'));
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      S.langNote = 0; save(); el.remove();
      if (b.dataset.ln === 'ru') setLanguage('ru');
    };
  }
  el.innerHTML = `<p>${esc(tIn('ru', 'lang.note', {name:t('lang.name')}))} <button data-ln="ru">${esc(tIn('ru', 'lang.name'))}</button></p><button class="ln-x" data-ln="x" aria-label="${esc(tIn('ru', 'common.close'))}">×</button>`;
}
export function renderSettings() {   // хук движка: лёгкий режим включился сам
  if ($('#sheet').dataset.name === 'settings') settingsSheet();
  if (isOpen('np')) renderNp();
}

/** 2.2: установка сайта как приложения (браузеры на Chrome — кнопкой, iPhone и остальные — подсказкой) */
const webInstallHtml = () => matchMedia('(display-mode: standalone)').matches ? '' : `<div class="opt"><div><b>${t('web.install')}</b><small>${t(canInstall() ? 'web.installSub' : isIosWeb() ? 'web.installIos' : 'web.installMenu')}</small></div>${canInstall() ? `<button class="pill" data-s="install">${t('web.installGo')}</button>` : ''}</div>`;
/* экспорт / импорт избранного и миксов */
async function copyText(txt, ta) {
  try { await navigator.clipboard.writeText(txt); return true; } catch (e) {}
  try { ta.focus(); ta.select(); if (document.execCommand('copy')) return true; } catch (e) {}
  return false;
}
/** Есть ли в тексте хоть что-то годное (частота, микс, настройки)? Нет — «В тексте нет избранного и миксов», а не «Всё это у вас уже есть» */
function importUseful(txt) {
  try { const j = JSON.parse(String(txt).trim());
    return (Array.isArray(j.favs) && j.favs.some(v => normF(v, 0))) || (Array.isArray(j.mixes) && j.mixes.some((m, i) => normMix(m, i))) || (!!j.settings && typeof j.settings === 'object');
  } catch (e) { return false; }
}
function openExport() {
  const txt = exportText(), share = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share;
  sheet(`${head(t('set.export'), t('exp.sub', {f:S.favs.length, m:S.mixes.length}))}
    <p class="hint">${t('exp.hint')}</p>
    <textarea id="exTxt" readonly rows="6" aria-label="${t('exp.aria')}">${esc(txt)}</textarea>
    <div class="acts"><button type="button" class="btn ghost" data-a="back">${t('common.back')}</button>${share ? `<button type="button" class="btn ghost" data-a="share">${t('exp.share')}</button>` : ''}<button type="button" class="btn" data-a="copy">${t('exp.copy')}</button></div>`, {name:'export',
    click: e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'back') settingsSheet();
      else if (b.dataset.a === 'copy') copyText(txt, $('#exTxt')).then(ok => toast(t(ok ? 'exp.copied' : 'exp.copyFail')));
      else if (b.dataset.a === 'share') Promise.resolve(share.share({title:t('exp.shareTitle'), text:txt})).catch(() => {});
    }});
}
function openImport() {
  sheet(`${head(t('set.import'), t('imp.sub'))}
    <textarea id="imTxt" rows="6" aria-label="${t('imp.aria')}" placeholder='{"app":"rezonans", …}'></textarea><p class="warn" id="imErr"></p>
    <div class="acts"><button type="button" class="btn ghost" data-a="back">${t('common.back')}</button><button type="button" class="btn" data-a="import">${t('imp.go')}</button></div>`, {name:'import',
    click: e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'back') return settingsSheet();
      try {
        if (!$('#imTxt').value.trim()) throw new Error(t('import.err.blank'));
        if (openShared($('#imTxt').value)) return;   // 2.2: вставили ссылку на микс
        const r = importText($('#imTxt').value);
        if (!r.favs && !r.mixes && !r.settings && !r.skipped && !importUseful($('#imTxt').value)) throw new Error(t('import.err.empty'));
        if (r.settings) { applyNight(.5); polishReload(); }   // 1.8: «Тихая ночь», ночной экран, диск, «Вместе с музыкой»
        closeSheet(); renderAll();
        const p = {f:t('imp.n.freq', {n:r.favs}), m:t('imp.n.mix', {n:r.mixes})};   // «0 миксов» не пишем: только то, что добавилось
        const done = r.favs && r.mixes ? t(r.settings ? 'imp.addedSet' : 'imp.added', p)
          : r.favs || r.mixes ? sentJoin(t(r.favs ? 'imp.addedF' : 'imp.addedM', p), r.settings ? t('imp.settings') : '') : t(r.settings ? 'imp.settings' : 'imp.nothing');
        toast(sentJoin(done, r.skipped ? t('imp.skipped', {n:r.skipped, m:200, f:100}) : ''));
      } catch (err) { $('#imErr').textContent = err.message; }
    }});
}
/* обновления */
export function showUpdate(j) {
  const notes = String(j.notes || '').trim();
  sheet(`${head(t('upd.available', {v:esc(j.versionName || j.versionCode)}))}${notes ? `<div class="notes">${esc(notes).replace(/\n/g, '<br>')}</div>` : ''}
    <p class="hint">${t('upd.hint')}</p>
    <div class="acts"><button type="button" class="btn ghost" data-a="later">${t('upd.later')}</button><a class="btn" href="${esc(j.url)}" target="_blank" rel="noopener" data-a="get">${t('upd.get')}</a></div>`, {name:'update',
    click: e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'later') closeSheet();
      else if (b.dataset.a === 'get') setTimeout(closeSheet, 300);
    }});
}

/* ================= полный плеер ================= */
export function openPlayer() {
  if (isOpen('np')) return;
  const np = $('#np'); np.inert = false; np.classList.add('open'); document.body.classList.add('np-open'); $('#app').inert = true;
  openLayer('np', playerDomClose);
  renderNp(); requestAnimationFrame(() => R2.draw());
  $('#npClose').focus({preventScroll:true});
  maybeCoach();
  if (isSimple()) likeLater();
  kick();
}
/** подсказка про плитки — один раз в жизни, сама исчезает через 6 с; в простом плеере плиток нет — и подсказки нет */
function maybeCoach() {
  if (!S.coach && curMode() === 'mix' && !isSimple()) setTimeout(() => {
    if (!isOpen('np') || curMode() !== 'mix' || S.coach || isSimple()) return;
    $('#coach').hidden = false; S.coach = true; save();
    clearTimeout(hideCoach.t); hideCoach.t = setTimeout(hideCoach, 6000);
  }, 450);
}
function playerDomClose() {
  if (OV.play) setPlayMode(false);
  const np = $('#np'); np.classList.remove('open'); np.inert = true; document.body.classList.remove('np-open'); $('#app').inert = false;
  $('#coach').hidden = true; $('#liveCard').hidden = true; hideLike();
  const t = $('#toast'); if (t.classList.contains('act')) t.classList.remove('show');   // «Вернуть» относится к плееру
  $('#miniOpen').focus({preventScroll:true});
}
export function closePlayer() { if (isOpen('sheet')) closeSheet(); closeLayer('np'); }
function hideCoach() { clearTimeout(hideCoach.t); if (!$('#coach').hidden || !S.coach) { $('#coach').hidden = true; S.coach = true; save(); } }

/* плитки: тап — вкл/выкл; тянуть вверх/вниз — громкость; удержание или «⋯» — лист слоя */
function tilesPointer() {
  const box = $('#tiles');
  box.addEventListener('pointerdown', e => {
    const t = e.target.closest('.tile'); if (!t || e.button > 0 || e.target.closest('.tmore')) return;
    e.preventDefault();
    const k = t.dataset.k, L = S.L[k], y0 = e.clientY, v0 = L.vol; let mode = 'tap';
    hideCoach();
    try { t.setPointerCapture(e.pointerId); } catch (er) {}
    const lp = setTimeout(() => { if (mode === 'tap') { mode = 'long'; if (navigator.vibrate) try { navigator.vibrate(12); } catch (er) {} layerSheet(k); } }, 480);
    const mv = ev => {
      const dy = y0 - ev.clientY;
      if (mode === 'tap' && Math.abs(dy) > 8) {
        clearTimeout(lp);
        if (binDis(k)) { mode = 'none'; return; }
        mode = 'drag'; t.classList.add('drag'); box.classList.add('dragging');
        if (!L.on) toggleLayer(k);
      }
      if (mode === 'drag') { const v = clamp(Math.round(v0 + dy / 1.2), 0, 100); if (v !== L.vol) setLayerVol(k, v); }
    };
    const up = ev => {
      clearTimeout(lp);
      t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up);
      t.classList.remove('drag'); box.classList.remove('dragging');
      if (mode === 'tap' && ev.type === 'pointerup') toggleLayer(k);
      if (mode === 'drag') { save(); mixUi(); }
    };
    t.addEventListener('pointermove', mv); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  });
  box.addEventListener('click', e => {
    const m = e.target.closest('.tmore'); if (m) { hideCoach(); layerSheet(m.dataset.more); return; }
    const b = e.target.closest('.tsw'); if (b && e.detail === 0) toggleLayer(b.closest('.tile').dataset.k);   // клавиатура (касание обработано выше)
  });
  box.addEventListener('keydown', e => {
    const b = e.target.closest('.tsw'); if (!b) return; const k = b.closest('.tile').dataset.k;
    const d = {ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5}[e.key];
    if (d && S.L[k].on) { e.preventDefault(); setLayerVol(k, S.L[k].vol + d); save(); }
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); layerSheet(k); }
  });
  box.addEventListener('contextmenu', e => e.preventDefault());
}

/* ================= анимация (только пока что-то видно и звучит) ================= */
// 30 кадров/с: волне чаши хватает, а экраны A-серии работают на 90–120 Гц — rAF вызывался бы в 3–4 раза чаще.
// Пока открыт полный плеер, мини-плеер под ним не виден — его не рисуем.
let raf = 0, cvBowl, cvMini, lastDraw = -1e9, force = true;
const FRAME_MS = 1000 / 30 - 4;
function frame(ts) {
  raf = 0;
  const hid = document.hidden || nightActive();   // под ночным экраном ничего не видно — не рисуем
  const ov = isOpen('np') && overlayBusy() && !hid;
  const on = (isLive() && !hid && !reduced()) || ov;
  if (!on || force || ts - lastDraw >= FRAME_MS) {
    force = false; lastDraw = ts;
    const np = isOpen('np');
    if (np) drawBowl(cvBowl);
    if (!np || !on) drawMini(cvMini);
  }
  if (ov && BR.on) breathTick();
  if (on) raf = requestAnimationFrame(frame);
}
function kick() { force = true; if (!raf) raf = requestAnimationFrame(frame); }

/* ================= дыхание ================= */
const PH_LONG = k => t('breath.ph.' + k);
/** кнопка «Дыхание» и надписи на чаше */
function breathUi() {
  const on = BR.on, b = $('#brBtn');
  pressed(b, on); b.setAttribute('aria-label', on ? t('breath.ariaOn', {name:BREATH[BR.pat].n}) : t('breath.aria'));
  $('#brRead').hidden = !on; $('.bowl').classList.toggle('breathing', on);
  // «меньше движения»: кольцо не течёт, а сразу встаёт в размер фазы (вдох — большое, выдох — малое)
  OV.breath = on ? () => { const ms = performance.now() - BR.t0; if (!reduced()) return ringAt(BR.pat, ms);
    const q = phaseAt(BR.pat, ms); return q.kind === 'in' ? 1 : q.kind === 'out' ? 0 : q.prev === 'in' ? 1 : 0; } : null;
  if (on) breathTick(true);
  kick();
}
/** надпись фазы и обратный отсчёт (каждый кадр, но DOM трогаем только при изменении) */
function breathTick(force) {
  const q = phaseAt(BR.pat, performance.now() - BR.t0), w = PH_LONG(q.kind), n = Math.max(1, Math.ceil(q.left - 1e-3));
  const sub = num(n) + ' · ' + BREATH[BR.pat].ph.map(x => num(x[1])).join('–');   // оставшиеся секунды фазы · узор (таймер — в плашке сверху)
  if (force || $('#brWord').textContent !== w) { $('#brWord').textContent = w; fitWord($('#brWord')); }
  if (force || $('#brSub').textContent !== sub) $('#brSub').textContent = sub;
}
/** слово фазы — в одну строку внутри медного кольца: длинное («Breathe in», «Einatmen») уменьшаем, пока не влезет */
/** Прямоугольник (по глифам) целиком внутри внутреннего края медного кольца? pad — запас сверху на надстрочные знаки */
function inRing(r, pad = 0) {
  const cv = $('#bowl'), c = cv.getBoundingClientRect(), G = bowlGeom(cv); if (!c.width || !r.width) return true;
  const ri = G.R * .87 - 3, cx = c.left + G.cx, cy = c.top + G.cy;
  const dx = Math.max(Math.abs(r.left - cx), Math.abs(r.right - cx)), dy = Math.max(Math.abs(r.top - pad - cy), Math.abs(r.bottom - cy));
  return dx * dx + dy * dy <= ri * ri;
}
/** Уменьшать шрифт слова, пока оно не влезет (не меньше min) → влезло ли */
function shrinkIn(el, min) {
  el.style.fontSize = ''; let fs = parseFloat(getComputedStyle(el).fontSize); const rg = document.createRange();
  for (let i = 0; i < 40; i++) {
    rg.selectNodeContents(el);
    if (inRing(rg.getBoundingClientRect(), fs * .12) && el.scrollWidth <= el.clientWidth + 1) return true;
    if (fs <= min) return false;
    fs -= 1; el.style.fontSize = fs + 'px';
  }
  return false;
}
/** Слово фазы — в одну строку внутри кольца (слово стоит выше центра, где хорда уже). Число частоты под ним остаётся,
 *  пока всё помещается; меньше места — без строки отсчёта; совсем маленькая чаша — только слово и отсчёт */
function fitWord(el) {
  const box = $('.bowl'), rect = els => els.map(x => x.getBoundingClientRect())
    .reduce((a, b) => ({left:Math.min(a.left, b.left), right:Math.max(a.right, b.right), top:Math.min(a.top, b.top), bottom:Math.max(a.bottom, b.bottom), width:1}));
  const rg = document.createRange(), sub = () => { rg.selectNodeContents($('#brSub')); return rg.getBoundingClientRect(); };
  // по порядку: всё; без строки отсчёта (частота важнее); без частоты; только слово
  for (const [cls, min] of [[[], 14], [['br-nosub'], 12], [['br-tight'], 12], [['br-tight', 'br-nosub'], 11]]) {
    box.classList.remove('br-tight', 'br-nosub'); box.classList.add(...cls);
    if (shrinkIn(el, min) && (cls.includes('br-nosub') || inRing(sub())) && (cls.includes('br-tight') || inRing(rect([$('#npF'), $('#npVal small')])))) return;
  }
}
function onPhase(q) {
  if (isOpen('np')) { breathTick(true); kick(); }
  if (BR.vib && CAN_VIB && q.kind !== 'hold') nat('vibrate', {timings:[0, 45], amplitudes:[0, q.kind === 'in' ? 110 : 70]}).then(() => {});
  if (BR.vib && CAN_VIB && !window.Capacitor && navigator.vibrate && q.kind !== 'hold') try { navigator.vibrate(q.kind === 'in' ? 40 : 25); } catch (e) {}
}
function breathSheet() {
  const b = S.breath, on = BR.on;
  sheet(`${head(t('breath.title'), t('breath.sub'), IC.breath)}
    <div class="menu">${BREATH_IDS.map(id => [id, BREATH[id]]).map(([id, p]) => `<button class="mrow" data-bp="${id}" aria-pressed="${b.pat === id}"><span class="bp" dir="ltr" aria-hidden="true">${p.ph.map(x => x[1]).join('·')}</span><div><b>${p.n}</b><small>${p.sub}</small></div></button>`).join('')}</div>
    <div class="opt"><div><b>${t('breath.cue')}</b><small>${t('breath.cueSub')}</small></div>${swBtn('data-bs="cue"', b.cue, t('breath.cue'))}</div>
    ${CAN_VIB ? `<div class="opt"><div><b>${t('breath.vib')}</b><small>${t('breath.vibSub')}</small></div>${swBtn('data-bs="vib"', b.vib, t('breath.vib'))}</div>` : ''}
    <p class="hint">${t(S.timer && E.mode ? 'breath.lastsTimer' : E.mode ? 'breath.lastsSound' : 'breath.lastsOff')}${sp()}${t('breath.easy')}</p>
    <button class="btn" data-bs="go">${t(on ? 'breath.stop' : 'breath.start')}</button>`, {name:'breath',
    click: e => {
      const x = e.target.closest('[data-bp], [data-bs]'); if (!x) return;
      if (x.dataset.bp) { S.breath.pat = x.dataset.bp; save(); if (BR.on) { startBreath(S.breath.pat, S.breath); breathUi(); } breathSheet(); return; }
      const a = x.dataset.bs;
      if (a === 'cue') { S.breath.cue = !S.breath.cue; pressed(x, S.breath.cue); save(); setCue(S.breath.cue); }
      else if (a === 'vib') { S.breath.vib = !S.breath.vib; pressed(x, S.breath.vib); save(); BR.vib = S.breath.vib; }
      else if (a === 'go') {
        if (BR.on) stopBreath(); else { startBreath(S.breath.pat, S.breath); BR.auto = false; }
        closeSheet(); breathUi();
      }
    }});
}

/* ================= «Играть на чаше» ================= */
function setPlayMode(on) {
  OV.play = !!on; const b = $('#handBtn'), box = $('.bowl');
  pressed(b, OV.play); box.classList.toggle('playing', OV.play);
  b.setAttribute('aria-label', t(OV.play ? 'hand.ariaOn' : 'hand.aria'));
  if (OV.play) { box.setAttribute('role', 'button'); box.tabIndex = 0; box.setAttribute('aria-label', t('hand.bowlAria')); }
  else { box.removeAttribute('role'); box.removeAttribute('tabindex'); box.removeAttribute('aria-label'); handStop(); OV.rub = 0; }
  $('#npL').textContent = npLabel(curF());
  if (OV.play && !handReady()) toast(t('hand.needSound'));
  kick();
}
const wrapA = a => a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;
function bowlPointer() {
  const box = $('.bowl'), cv = cvBowl;
  let P = null, idle = 0;
  const pos = e => { const r = cv.getBoundingClientRect(), G = bowlGeom(cv), x = e.clientX - r.left, y = e.clientY - r.top;
    return {x, y, G, d:Math.hypot(x - G.cx, y - G.cy) / G.R, a:Math.atan2(y - G.cy, x - G.cx)}; };
  const rubLevel = w => Math.pow(clamp((w - .35) / 4.5, 0, 1), .7);   // ~0,35 рад/с — тишина, ~1 оборот в 1,3 с — в полную силу
  const setRub = lvl => { OV.rub = lvl; handRub(lvl, curF()); kick(); };
  box.addEventListener('pointerdown', e => {
    if (!OV.play || e.button > 0 || e.target.closest('.bw')) return;
    e.preventDefault(); e.stopPropagation();
    try { box.setPointerCapture(e.pointerId); } catch (er) {}
    const q = pos(e), now = performance.now();
    P = {id:e.pointerId, x0:q.x, y0:q.y, t0:now, a:q.a, lt:now, w:0, moved:0, rub:false, pressure:e.pressure, type:e.pointerType};
    clearInterval(idle);
    idle = setInterval(() => {   // палец остановился — пение затихает
      if (!P || !P.rub) return;
      if (performance.now() - P.lt > 120) { P.w *= .75; setRub(rubLevel(P.w)); }
    }, 100);
  });
  box.addEventListener('pointermove', e => {
    if (!P || e.pointerId !== P.id) return;
    const q = pos(e), now = performance.now(), dt = Math.max(1, now - P.lt) / 1000;
    P.moved = Math.max(P.moved, Math.hypot(q.x - P.x0, q.y - P.y0));
    const da = wrapA(q.a - P.a), w = Math.abs(da) / dt * (q.d > .35 ? 1 : 0);   // у самого центра угол «скачет»
    P.a = q.a; P.lt = now;
    P.w += (w - P.w) * Math.min(1, dt / .25);   // сглаживание ~0,25 с
    if (!P.rub && P.moved > 14) P.rub = true;
    if (P.rub) { OV.rubA = q.a; setRub(rubLevel(P.w)); }
  });
  const up = e => {
    if (!P || e.pointerId !== P.id) return;
    clearInterval(idle);
    const q = pos(e), dt = performance.now() - P.t0;
    if (!P.rub && P.moved < 14 && dt < 700) tapAt(q, P);
    if (P.rub) setRub(0);
    P = null;
  };
  // палец ушёл без pointerup (системный жест, потеря захвата): без удара, пение затихает, таймер жеста — стоп
  const cancel = e => { if (!P || e.pointerId !== P.id) return; clearInterval(idle); if (P.rub) setRub(0); P = null; };
  // 1.7: «Сыграть на чаше» без поиска кнопки — касание чаши, пока звук идёт, включает игру и сразу ударяет
  box.addEventListener('click', e => {
    if (OV.play || !handReady() || e.target.closest('.bw, .fval')) return;
    setPlayMode(true); tapAt(pos(e), {pressure:0, type:'mouse'});
  });
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', cancel); box.addEventListener('lostpointercapture', cancel);
  box.addEventListener('keydown', e => {
    if (!OV.play || (e.key !== 'Enter' && e.key !== ' ') || e.target !== box) return;
    e.preventDefault(); const G = bowlGeom(cv); tapAt({x:G.cx + G.R * .9, y:G.cy, d:.9, G}, {pressure:0, type:'key'});
  });
}
/** удар по чаше: ближе к краю — громче и ярче; сильное нажатие (если экран его сообщает) — громче */
function tapAt(q, P) {
  if (!handReady()) { toast(t('hand.needSound')); return; }
  const d = clamp(q.d, 0, 1.2);
  let v = .3 + .55 * Math.min(1, d);
  if ((P.type === 'touch' || P.type === 'pen') && P.pressure > 0 && Math.abs(P.pressure - .5) > .01) v *= .7 + .6 * P.pressure;
  const pan = S.space ? clamp((q.x - q.G.cx) / q.G.R * .4, -.4, .4) : 0;
  handStrike(curF(), clamp(v, .15, 1), clamp(1 - d, 0, 1), pan); buzz();
  OV.ripples.push({x:q.x, y:q.y, at:performance.now(), v});
  kick();
}

/* ================= виджет на рабочем столе ================= */
/** Сцены на виджете 4×2 и заглушки виджета (morning / break / sleep, пока JS ничего не прислал) → наши id */
const WIDGET_SCENES = ['bright-morning', 'harmony-432', 'deep-sleep'];
const WIDGET_ALIAS = {morning:'bright-morning', break:'harmony-432', day:'harmony-432', evening:'temple', sleep:'deep-sleep'};
let widgetLast = '', widgetT = 0;
/** Обновить виджет (не чаще раза в 300 мс — быстрые «играть / пауза» и перетаскивание линейки сливаются в одно,
 *  и вызов не обгоняет 'start' сервису); только если что-то поменялось */
export function widgetSync() { if (!widgetT) widgetT = setTimeout(widgetNow, 300); }
function widgetNow() {
  widgetT = 0;
  const m = curMode(), f = curF(), live = isLive();
  const title = m === 'pure' ? hz(f) : sceneName() || t('mix.custom');
  const subtitle = !E.mode ? t('widget.idle') : (m === 'pure' ? t('pure.word') : tonalOn() ? hz(f) : ambSub(title)) + (E.paused ? ' · ' + t('eq.paused') : '') + (S.timer ? ' · ' + t('mix.timer', {d:timerWord(S.timer)}) : '');
  const scenes = WIDGET_SCENES.map(id => { const i = sceneIndex(id); return {id, name:SC[i].n.slice(0, 16)}; });
  const p = {title, subtitle, playing:live, scenes}, key = JSON.stringify(p);
  if (key === widgetLast) return;
  widgetLast = key; widgetUpdate(p);
}

/* ================= ссылки rezonans:// (виджет) ================= */
/** rezonans://resume — продолжить последнее (пауза → играть; ничего не звучит → то, что звучало последним);
 *  rezonans://scene/<id> — включить сцену по постоянному id (id из SC). → true, если ссылка понята */
export function openUrl(url) {
  const m = /^rezonans:\/\/([a-z-]+)\/?([^?#]*)/i.exec(String(url || '').trim()); if (!m) return false;
  const what = m[1].toLowerCase(); let arg = '';
  try { arg = decodeURIComponent(m[2] || '').replace(/\/+$/, ''); } catch (e) { arg = ''; }
  if (what === 'mix') return openShared(url);   // 2.2
  if (what === 'resume') { if (E.paused) resume(); else if (!E.mode) startCur(); return true; }
  if (what === 'scene') {
    // схема rezonans открыта всем приложениям: незнакомый id молча игнорируем
    const i = sceneIndex(WIDGET_ALIAS[arg.toLowerCase()] || arg);
    if (i < 0) return false;
    if (S.scene === i && E.mode === 'mix') { if (E.paused) resume(); }
    else { applyScene(i); useTimer(sceneTimer(i)); if (E.mode !== 'mix') startMix(); else if (E.paused) resume(); }
    natMeta(); return true;
  }
  return false;
}

/* ================= навигация ================= */
export function setView(v) {
  if (!['listen', 'freq', 'mine'].includes(v)) v = 'listen';
  S.view = v; save();
  for (const id of ['listen', 'freq', 'mine']) $('#v-' + id).hidden = id !== v;
  $$('.nav button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (v === 'listen') renderListen(); else if (v === 'freq') renderFreq(); else renderMine();
  renderMini();
  window.scrollTo(0, 0);
}

let R1, R2;
function bind() {
  $$('.nav button').forEach(b => b.onclick = () => setView(b.dataset.v));
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) setView(g.dataset.goto); });
  $('#outBtn').onclick = outTap;
  $('#setBtn').onclick = settingsSheet;

  // Слушать
  $('#scenes').onclick = e => { const b = e.target.closest('.sc'); if (!b) return; if (b.id === 'addMix') newMix(); else playScene(+b.dataset.i); };
  $('#sugg').onclick = e => { const b = e.target.closest('[data-i]'); if (b) playScene(+b.dataset.i); };
  $('#cont').onclick = e => { if (e.target.closest('#contBtn')) playLast(); };
  $('#myScenes').onclick = e => { const b = e.target.closest('.sc'); if (b) playMix(b.dataset.id); };
  $('#qfreq').onclick = e => { const b = e.target.closest('.fq'); if (b) playFreq(+b.dataset.f); };
  $('#qsnd').onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; if (b.dataset.q === '*') soundsSheet('listen'); else quickSound(b.dataset.q); };

  // Частоты
  $('#flist').onclick = e => {
    const s = e.target.closest('[data-star]'); if (s) return toggleFav(+s.dataset.star);
    const b = e.target.closest('[data-f]'); if (b) playFreq(+b.dataset.f);
  };
  $$('.st[data-d]').forEach(b => b.onclick = () => stepFreq(+b.dataset.d));
  $('#favBtn').onclick = () => toggleFav(dialF());
  $('#dval').onclick = () => freqInputSheet(false);
  $('#plive').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.pure.live = b.dataset.l; save(); liveSoon(); renderFreq(); if (isOpen('np')) renderNp(); };
  $('#liveCard').onclick = e => { const b = e.target.closest('[data-lc]'); if (b) liveCardAct(b.dataset.lc === 'go'); };
  $('#pwave').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.pure.wave = b.dataset.w; pureLive(); save(); renderFreq(); };
  $('#pbody').onclick = () => { S.pure.body = !S.pure.body; pureLive(); save(); renderFreq(); };
  $('#pbin').onclick = () => { S.pure.bin = !S.pure.bin; pureLive(); save(); renderFreq(); renderNp(); natMeta(); };
  $('#pbeat').oninput = e => { S.pure.beat = +e.target.value; $('#pbv').textContent = hz(S.pure.beat); pureLive(); save(); };

  // Моё
  $('.seg2').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { mineTab = b.dataset.m; renderMine(); } };
  $('#mineMixes').onclick = e => {
    const b = e.target.closest('[data-a]'), row = e.target.closest('.mix'); if (!row) return;
    const id = row.dataset.id;
    if (!b || b.dataset.a === 'play') { if (!b && e.target.closest('.del')) return; playMix(id); renderMine(); return; }
    if (b.dataset.a === 'del') {
      if (b.classList.contains('sure')) {
        const m = S.mixes.find(x => x.id === id);
        S.mixes = S.mixes.filter(x => x.id !== id); if (S.mixId === id) S.mixId = '';
        save(); renderMine(); renderListen(); toast(t('mix.deleted', {name:m ? m.name : ''}));
      } else {
        b.classList.add('sure'); b.setAttribute('aria-label', t('mix.deleteSure')); toast(t('mix.deleteSure'));
        setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.setAttribute('aria-label', t('common.delete')); } }, 3000);
      }
    }
  };
  $('#mineFavs').onclick = e => {
    const s = e.target.closest('[data-star]'); if (s) { toggleFav(+s.dataset.star); return; }
    const b = e.target.closest('[data-f]'); if (!b) return;
    playFreq(+b.dataset.f);
  };

  // мини-плеер
  $('#miniOpen').onclick = openPlayer;
  $('#miniPlay').onclick = tapPlay;

  // полный плеер
  $('#npClose').onclick = closePlayer;
  $('#npPlay').onclick = tapPlay;
  $('#npMore').onclick = moreSheet;
  $('#npVal').onclick = () => freqInputSheet(curMode() === 'mix');
  $('#cTimer').onclick = timerSheet;
  $('#npTm').onclick = timerSheet;
  $('#cWave').onclick = waveSheet;
  $('#cSpace').onclick = spaceSheet;
  $('#cSave').onclick = () => curMode() === 'pure' ? (toggleFav(S.pure.f), renderNp()) : saveSheet();
  $('#coachOk').onclick = hideCoach;
  $('#npFull').onclick = openFull;
  $('#likeCard').onclick = e => { const b = e.target.closest('[data-like]'); if (!b) return; const a = b.dataset.like; hideLike(); if (a === 'save') saveSheet(); else if (a === 'timer') timerSheet(); };
  $('#pvol').oninput = e => { S.pure.vol = +e.target.value; $('#pvv').textContent = S.pure.vol + '%'; if (E.P) glideTo(E.P.bus.gain, pv(), E.ac.currentTime, .05); save(); };
  $('#npPureChips').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.pl) { S.pure.live = b.dataset.pl; save(); liveSoon(); renderNp(); renderFreq(); return; }
    if (b.dataset.pw) S.pure.wave = b.dataset.pw; else if (b.dataset.pt) S.pure[b.dataset.pt] = !S.pure[b.dataset.pt];
    pureLive(); save(); renderNp(); natMeta();
  };
  tilesPointer();
  ambPointer();
  $('#layShow').onclick = () => { layOpen = true; $('#np').classList.add('lay-open'); };
  bowlPointer();
  $('#brBtn').onclick = breathSheet;
  $('#handBtn').onclick = () => setPlayMode(!OV.play);
  dragToClose($('#np'), t => !!t.closest('.np-top') && !t.closest('#npVal, .bw') && !(OV.play && t.closest('.bowl')), closePlayer);

  // лист
  const body = $('#sheetBody');
  body.addEventListener('click', e => { if (e.target.closest('[data-close]')) { closeSheet(); return; } if (sheetH.click) sheetH.click(e); });
  body.addEventListener('input', e => sheetH.input && sheetH.input(e));
  body.addEventListener('change', e => sheetH.change && sheetH.change(e));
  $('#scrim').onclick = closeSheet;
  dragToClose($('#sheet'), t => !!t.closest('.sh-top, .sh-h') && !t.closest('.sw, button'), closeSheet);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (isOpen('sheet')) closeSheet(); else if (isOpen('np')) closePlayer();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  addEventListener('resize', () => { R1.draw(); if (isOpen('np')) R2.draw(); kick(); });
}
function toggleFav(f) {
  const i = S.favs.indexOf(f);
  if (i >= 0) S.favs.splice(i, 1); else S.favs.push(f);
  save(); toast(i >= 0 ? t('fav.removed') : t('fav.added', {hz:hz(f)}));
  renderFreq(); renderMine(); if (isOpen('np')) renderNp();
}

/* ---------- старт интерфейса ---------- */
/** Кнопка «Назад» Android: закрыть верхний лист / плеер, затем вернуться на «Слушать», затем свернуть приложение */
export function backPressed() {
  if (topLayer()) { history.back(); return; }   // layers.js закроет верхний слой по popstate
  if (S.view !== 'listen') { setView('listen'); return; }
  minimize();
}
/** Сколько звучало: копим минуты по дням (только на телефоне, без уведомлений) */
function listened(sec) {
  const k = dayKey(), was = S.hist[k] || 0;
  S.hist[k] = Math.round((was + sec / 60) * 100) / 100;
  const keys = Object.keys(S.hist).sort(); while (keys.length > 120) delete S.hist[keys.shift()];
  save();
  if (S.view === 'mine' && Math.floor(was) !== Math.floor(S.hist[k])) renderMine();
}
/** «Продолжить»: то, что звучало последним */
function playLast() {
  if (E.mode) { if (E.paused) resume(); else openPlayer(); return; }
  startCur();
}
let saveFailAt = 0;
/** 1.7: в этом запуске было знакомство (просьбы про батарею — в следующий раз) */
let introSession = false;
export const markIntro = () => { introSession = true; };
export function startUi() {
  Object.assign(hooks, {ui, timerUi, tickUi, meta, batteryHint, toast, freqChanged, settings:renderSettings, listened, untilSec: () => { dropOldUntil(); return untilHM ? (untilAt - Date.now()) / 1000 : 0; }, untilOver,
    // 2.1: пауза не сдвигает «до 07:00»; если это время прошло на паузе и человек сам нажал ▶ — обычный таймер сцены
    resumed: () => { if (!untilHM) return; if (untilOver()) { dropOldUntil(); useTimer(curMode() === 'mix' ? presetTimer() : S.pure.timer); } armTimer(); },
    timerEnded: () => { if (!untilHM) return; untilHM = ''; S.timer = 0; save(); timerUi(); }});   // 2.0.1: «до 07:00» сработал — завтра сам не повторится
  mediaKeys({play:() => onRemote({action:'play'}), pause:() => onRemote({action:'pause'}), stop:() => onRemote({action:'stop'}), nexttrack:() => step(1), previoustrack:() => step(-1)});   // 2.2
  saveHooks.fail = () => { if (Date.now() - saveFailAt > 30000) { saveFailAt = Date.now(); toast(t('save.err.space')); } };
  cvBowl = $('#bowl'); cvMini = $('#miniCv');
  BR.onPhase = onPhase; setCueFreq(curF);
  R1 = new Ruler($('#ruler1'), {get: dialF, set: v => setPF(v), end: () => freqUi()});
  R2 = new Ruler($('#ruler2'), {get: curF, set: v => curMode() === 'mix' ? setBase(v, true) : setPF(v), end: () => { if (curMode() === 'mix') setBase(S.base, false); else freqUi(); }});
  $('#ruler1').setAttribute('aria-label', t('freq.aria')); $('#ruler2').setAttribute('aria-label', t('freq.aria'));
  bind();
  initLayers();
  langShown = [S.lang, S.langNote];
  // 1.9: язык уже выбран (state.js) — переводим разметку до первой отрисовки. До этого index.html скрыт (i18n-pending):
  // без английского «мигания» и без LTR у арабского; класс снимается, даже если перевод бросил исключение
  try { applyDocLang(); translateDom(); natLang(); } finally { document.documentElement.classList.remove('i18n-pending'); }
  renderAll(); setView(S.view);
  ambReady.then(() => { if (S.view === 'listen') renderListen(); if (isOpen('np')) renderNp(); });   // 2.0: каталог звуков загрузился
  langNoteCard();
  initPolish({getF: dialF, setF: v => setPF(v), endF: () => freqUi(), togglePlay, toast, curMode, sheet, head, blocked: () => introSession});
  kick();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { R1.draw(); kick(); });
  // 1.8 «Играет до утра»: мастер, карточка о перерывах, «Тихая ночь» (reliability.js)
  initReliability({sheet, closeSheet, head, toast, sheetName: () => isOpen('sheet') ? $('#sheet').dataset.name || 'sheet' : '', introBusy: () => introSession});
}
