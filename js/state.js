/* Данные и сохранение. Схема 2 (1.2–1.4): основная частота + слои. 1.3–1.4 добавили только поля со значениями по умолчанию.
 * migrate() приводит любые сохранённые или импортированные данные к допустимым значениям (частоты 1…20 000 Гц,
 * интервалы и ритмы — из наборов интерфейса, строки — ограниченной длины), чтобы испорченные данные не роняли звук. */

import { t, hzNum, detectPrimary, setLang, resolve, loadLang } from './i18n/index.js';

/* 1.9: подписи — в словарях (i18n/en.js, ru.js); здесь только id. Форма данных прежняя ([id, подпись], {n, d}),
   но подпись — геттер: она берётся из словаря текущего языка в момент чтения, поэтому смена языка на лету
   ничего не перестраивает. */
const lz = key => ({get: () => t(key), enumerable: true, configurable: true});
/** [id, подпись по ключу] */
const pair = (id, key) => Object.defineProperty([id], 1, lz(key));
/** {id: подпись по ключу prefix + id} */
const labels = (ids, prefix) => Object.defineProperties({}, Object.fromEntries(ids.map(id => [id, lz(prefix + id)])));

/** Частоты списка и их традиционные подписи (ключ freq.<частота>; у 111 Гц подписи нет) */
export const F = [174, 285, 396, 417, 432, 528, 639, 741, 852, 963, 888, 111, 136.1, 40, 440].map(f => f === 111 ? [f, ''] : pair(f, 'freq.' + f));

/* Сцены: base + слои + пространство (room). 1.9: всё, что запоминается для сцены (S.sceneTimer, sceneEvo, sceneLive,
   sceneTilt), и текущая сцена (S.sceneId) хранятся по постоянному id, а не по индексу. Индекс в SC остаётся
   только в рантайме (S.scene — вычисляемое поле), новые сцены всё равно добавляем в конец; порядок на экране задаёт ORDER и раздел tod.
   id — постоянное имя сцены для ссылок извне (виджет: rezonans://scene/<id>) и для данных; его не меняем никогда.
   n, d — название и описание из словаря (scene.<id>, scene.<id>.d).
   timer — таймер по умолчанию (мин), его можно поменять, тогда он запоминается для сцены.
   evo — «Бесконечный режим» по умолчанию, breath — дыхание при запуске сцены (узор из BREATH),
   live — «Звучание тона» по умолчанию (1.6; без поля — «Волна»), его можно поменять, тогда он запоминается для сцены. */
export const SC = [
  {id:'harmony-432', base:432, room:'room', tod:'day',
    L:{tone1:{on:1,vol:40},bowl:{on:1,vol:66,ev:12,tim:'felt'},chimes:{on:1,vol:45,ev:1,tim:'metal'}}},
  {id:'bright-morning', base:528, room:'room', tod:'morning', timer:10,
    L:{tone1:{on:1,vol:35},tone2:{on:1,vol:18,f:888},bowl:{on:1,vol:70,ev:16,tim:'crystal'},chimes:{on:1,vol:55,ev:2,tim:'zaphir'}}},
  {id:'deep-sleep', base:174, room:'room', tod:'sleep', timer:30,
    L:{tone1:{on:1,vol:30},bin:{on:1,vol:35,beat:2},bowl:{on:1,vol:40,ev:36,tim:'rub'}}, A:[{id:'water.shore',vol:33}]},
  {id:'reset-417', base:417, room:'room', tod:'day',
    L:{tone1:{on:1,vol:35},bowl:{on:1,vol:70,ev:12,tim:'suede'},fork:{on:1,vol:50,ev:30},bell:{on:1,vol:70,ev:40,tim:'church'}}},
  {id:'temple', base:136.1, room:'temple', tod:'evening', live:'wide',
    L:{tone1:{on:1,vol:30},body:{on:1,vol:35},bell:{on:1,vol:65,ev:25,tim:'temple'},bowl:{on:1,vol:60,ev:16,tim:'wood'},chimes:{on:1,vol:35,ev:1,tim:'koshi'}}},
  {id:'clarity', base:741, room:'forest', tod:'morning', timer:10,
    L:{tone1:{on:1,vol:28},bin:{on:1,vol:45,beat:10},fork:{on:1,vol:70,ev:20}}, A:[{id:'water.rain',vol:45}]},
  {id:'sound-bath', base:432, room:'temple', tod:'evening',
    L:{bowl:{on:1,vol:47,ev:8,tim:'felt'},bell:{on:1,vol:60,ev:30,tim:'temple'},chimes:{on:1,vol:45,ev:2,tim:'koshi'},body:{on:1,vol:30}}},
  {id:'warm-night', base:136.1, room:'room', tod:'sleep', timer:30,
    L:{tone1:{on:1,vol:40},body:{on:1,vol:30},bowl:{on:1,vol:60,ev:36,tim:'felt'}}, A:[{id:'water.shore',vol:40}]},
  // 1.5
  {id:'gong-meditation', base:136.1, room:'temple', tod:'evening', evo:1,
    L:{tone1:{on:1,vol:22},gong:{on:1,vol:76,ev:60,tim:'wind',roll:1,hit:'norm'},bowl:{on:1,vol:90,ev:24,tim:'large'}}},   // 1.6: большая чаша тише (g 1,1) — громкости слоёв выше (сцена около −23 LUFS)
  {id:'chakras', base:396, room:'room', tod:'day', evo:1,
    L:{tone1:{on:1,vol:24},bowl:{on:1,vol:60,ev:16,tim:'felt',set:'chakra',n:7,pat:'cascade'}}},
  {id:'morning-breath', base:528, room:'forest', tod:'morning', timer:10, breath:'55',
    L:{tone1:{on:1,vol:30},bowl:{on:1,vol:74,ev:10,tim:'small',set:'penta',n:3,pat:'random'}}, A:[{id:'water.rain',vol:29}]},
  {id:'deep-gong', base:136.1, room:'room', tod:'sleep', timer:45, evo:1,
    L:{tone1:{on:1,vol:30},gong:{on:1,vol:60,ev:90,tim:'tamtam',roll:0,hit:'soft'},body:{on:1,vol:28}}, A:[{id:'water.shore',vol:45}]},
  // 2.0 «Конструктор звуков»: сцены на новых звуках (A — слоты звуков, id из www/js/ambient/*; без тона — L пустой)
  {id:'white-noise', base:432, room:'dry', tod:'day', L:{}, A:[{id:'noise.white',vol:55}]},
  {id:'rain-roof', base:174, room:'room', tod:'sleep', timer:45,
    L:{bowl:{on:1,vol:34,ev:36,tim:'felt'}}, A:[{id:'water.rain-roof',vol:60}]},
  {id:'sea-night', base:136.1, room:'room', tod:'sleep', timer:45,
    L:{tone1:{on:1,vol:20},body:{on:1,vol:24}}, A:[{id:'water.shore',vol:60},{id:'air.crickets',vol:22}]},
  {id:'fireplace', base:432, room:'room', tod:'evening',
    L:{}, A:[{id:'air.fire',vol:60},{id:'air.wind',vol:18}]},
  {id:'forest-morning', base:528, room:'forest', tod:'morning', timer:15,
    L:{chimes:{on:1,vol:22,ev:4,tim:'koshi'}}, A:[{id:'birds.dawn',vol:55},{id:'water.stream',vol:30}]},
  {id:'om', base:136.1, room:'temple', tod:'evening', live:'wide',
    L:{tone1:{on:1,vol:22},bowl:{on:1,vol:55,ev:24,tim:'large'}}, A:[{id:'voice.om',vol:60}]}
];
for (const s of SC) Object.defineProperties(s, {n: lz('scene.' + s.id), d: lz('scene.' + s.id + '.d')});
/** Сцена по постоянному id → индекс в SC или -1 */
export const sceneIndex = id => SC.findIndex(s => s.id === String(id));
export const SCENE_IDS = SC.map(s => s.id);
/** «432 Гц» по языку (десятичный разделитель — тоже) */
export const hz = f => t('unit.hz', {f: fmt(f)});
/** 1.7: одно описание сцены везде (карточка, подсказка, «Продолжить», мини-плеер): «432 Гц · тон, чаша и лёгкий перезвон» */
export const sceneDesc = i => SC[i] ? (Object.values(SC[i].L).some(v => v && v.on) ? hz(SC[i].base) + ' · ' + SC[i].d : SC[i].d) : '';   // 2.0: сцена только из звуков — без частоты
/** Разделы «Слушать» по времени суток и порядок сцен на экране (и для «Далее / Назад» в шторке) */
export const TOD = ['morning', 'day', 'evening', 'sleep'].map(id => pair(id, 'tod.' + id));
/** 1.7: разделы на экране — с текущего времени суток по кругу (ночью «Сон» первым) */
export const todOrder = tod => { const i = Math.max(0, TOD.findIndex(a => a[0] === tod)); return [...TOD.slice(i), ...TOD.slice(0, i)]; };
/** Приветствие по часу: 5–12 утро, 12–17 день, 17–23 вечер, 23–5 ночь */
export const greetOf = h => t(h >= 5 && h < 12 ? 'greet.morning' : h >= 12 && h < 17 ? 'greet.day' : h >= 17 && h < 23 ? 'greet.evening' : 'greet.night');
export const ORDER = TOD.flatMap(([id]) => SC.map((s, i) => s.tod === id ? i : -1).filter(i => i >= 0));
/** Время суток по часу: 5–11 утро, 11–17 перерыв, 17–22 вечер, 22–5 сон */
export const todOf = h => h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'sleep';

/** Слои: [id, название, короткое описание] (layer.<id>, layer.<id>.d) */
export const LM = ['tone1', 'tone2', 'body', 'bowl', 'bell', 'gong', 'chimes', 'fork', 'bin']   // 2.0: слой «Фон» (noise) заменён слотами звуков (S.amb)
  .map(k => Object.defineProperty(pair(k, 'layer.' + k), 2, lz('layer.' + k + '.d')));
/** Одна фраза «зачем это» для листа слоя (layer.<id>.why) */
export const WHY = Object.defineProperties({}, Object.fromEntries(LM.map(([k]) => [k, lz('layer.' + k + '.why')])));
/** «Звучание тона» (1.6, living.js): id в коде flat | wave | wide */
export const LIVE_IDS = ['flat', 'wave', 'wide'];
export const LIVE = LIVE_IDS.map(id => pair(id, 'live.' + id));
export const LIVE_SUB = labels(LIVE_IDS, 'live.sub.');
export const LIVE_WORD = labels(LIVE_IDS, 'live.word.');
/** id ранних сборок 1.6 → нынешние; чего нет — d */
const normLive = (v, d) => LIVE_IDS.includes(v) ? v : ({breath:'wave', harm:'wide'})[v] || d;
/** «Звучание тона» сцены i: своё (если меняли) или по умолчанию */
export const sceneLiveOf = (s, i) => (SC[i] && s.sceneLive && s.sceneLive[SC[i].id]) || (SC[i] && SC[i].live) || 'wave';
export const STRIKE_LAYERS = ['bowl', 'bell', 'gong', 'chimes', 'fork'];
export const MAX = {tone1:.3,tone2:.22,body:.5,bowl:.9,bell:.8,gong:.8,chimes:.5,fork:.6,bin:.25};
/** Звук слоя: [id, подпись] (timbre.<слой>.<id>) */
export const TIMBRES = Object.fromEntries(Object.entries({
  bowl: ['felt', 'suede', 'wood', 'rub', 'crystal', 'small', 'large'],
  bell: ['temple', 'church'],
  gong: ['wind', 'tamtam', 'planet', 'chau'],
  chimes: ['metal', 'koshi', 'zaphir']
}).map(([k, ids]) => [k, ids.map(id => pair(id, 'timbre.' + k + '.' + id))]));
/** Допустимые значения «как часто» — те же, что в листах слоёв; импорт и старые данные приводятся к ним */
export const EV = {bowl:[6,8,12,16,24,36], bell:[15,25,30,40,60], gong:[20,30,45,60,90,120], chimes:[1,2,4], fork:[10,20,30,60]};
/** Набор чаш: ступени от основы (чистый строй). «Чакровый» — до мажор C D E F G A B, гармонический — 1, 3/2, 2, 5/2… */
export const BOWL_SETS = {
  penta: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4],
  chakra: [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 15 / 8],
  harm: [1, 3 / 2, 2, 5 / 2, 3, 7 / 2, 4]
};
export const SET_IDS = ['one', 'penta', 'chakra', 'harm'];
export const PATTERNS = ['round', 'random', 'cascade'];
/** Дыхание: фазы [вид, секунды]; in — вдох, hold — задержка, out — выдох. Порядок на экране — BREATH_IDS
 *  (ключи-числа объект сам сортирует по возрастанию). n, sub — из словаря (breath.<id>, breath.<id>.sub) */
export const BREATH_IDS = ['44', '478', '4444', '55'];
export const BREATH = {
  '44': {ph:[['in',4],['out',4]]},
  '478': {ph:[['in',4],['hold',7],['out',8]]},
  '4444': {ph:[['in',4],['hold',4],['out',4],['hold',4]]},
  '55': {ph:[['in',5],['out',5]]}
};
for (const id of BREATH_IDS) Object.defineProperties(BREATH[id], {n: lz('breath.' + id), sub: lz('breath.' + id + '.sub')});
export const BEATS = [2,6,10,16,40];
export const ROOMS = ['dry', 'room', 'temple', 'forest'].map(id => pair(id, 'room.' + id));
/** Таймеры (мин); подпись — durLong(): «Выключен», «10 минут», «1,5 часа» */
export const TIMERS = [0, 10, 15, 20, 30, 45, 60, 90, 120].map(m => Object.defineProperty([m], 1, {get: () => m ? durLong(m) : t('timer.offLong'), enumerable: true}));
const TIMER_IDS = TIMERS.map(t => t[0]);
/** Длительность коротко: «30 мин», «1 ч», «1,5 ч» */
export const durShort = m => m >= 60 ? t('dur.h', {n: m / 60}) : t('dur.min', {n: m});
/** Длительность полностью: «30 минут», «1 час», «1,5 часа» */
export const durLong = m => m >= 60 ? t('dur.hLong', {n: m / 60}) : t('dur.minLong', {n: m});

/** Частота числом по языку: 432, 136,1 (ru) / 136.1 (en); без разрядов */
export const fmt = f => hzNum(f);
/** Подпись частоты; у частот без трактовки (111 Гц) — просто «111 Гц» */
export const nameOf = f => { const x = F.find(a => Math.abs(a[0] - f) < .05); return x ? (x[1] || hz(x[0])) : t('freq.custom'); };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const clone = o => JSON.parse(JSON.stringify(o));
/** Дата YYYY-MM-DD по местному времени (для истории прослушивания) */
export const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/* ---------- схема ---------- */
export const SCHEMA = 3;   // 2.0: слоты звуков S.amb вместо слоя «Фон» (L.noise) — migrate() переносит
// 1.9: копия данных в памяти приложения (импорт здесь, а не в начале файла: ES-импорты всплывают)
import { backupOn, backupRead, backupReadPrev, backupSave, BACKUP } from './native.js';
export const KEY = 'rezonans.v2';
export const KEY_V1 = 'rezonans.v1';   // данные 1.0–1.1: не трогаем, чтобы можно было откатиться
/** Пределы: импорт и сохранение не должны переполнить localStorage (~5 МБ) */
export const LIMITS = {mixes:200, favs:100, wave:20, name:40, id:64, histDays:120};
/** Предохранитель для уже сохранённых данных (не для импорта): только против явно испорченных огромных массивов,
 *  пределы импорта LIMITS к своим данным пользователя не применяются */
const KEEP_MAX = {mixes:5000, favs:2000};

export const DEF_L = () => ({
  tone1:{on:1,vol:40,live:'wave'}, tone2:{on:0,vol:20,f:639}, body:{on:0,vol:35},
  bowl:{on:1,vol:70,ev:12,tim:'felt',set:'one',n:5,pat:'round'}, bell:{on:0,vol:50,ev:25,tim:'temple'},
  gong:{on:0,vol:55,ev:60,tim:'wind',roll:0,hit:'norm'}, chimes:{on:1,vol:22,ev:1,tim:'metal'},
  fork:{on:0,vol:40,ev:20}, bin:{on:0,vol:30,beat:6}});
const DEF_WAVE = () => ({on:false, list:[432,528,639], hold:60, glide:8});
/* 1.8: «Тихая ночь», мастер «Чтобы звук не обрывался» и журнал веб-версии (reliability.js) — раньше в 'rezonans.rel';
   отделка (polish/*) — раньше в 'rezonans.polish'. Теперь в общем состоянии: попадают в экспорт и проходят migrate(). */
export const NIGHT_TIMERS = [30, 45, 60, 90];
export const NIGHT_AUTO = [0, 30, 60, 180];   // ночной экран сам: секунды без касаний; 0 — выкл
export const DEF_REL = () => ({night:{on:false, max:50, timer:45}, wiz:{shown:0, samsungOk:0, doneAt:0},
  longDone:false, pending:false, seenUpTo:0, web:[], webId:1});
export const DEF_POLISH = () => ({dial:false, nightAuto:60, nightHint:0, mixOthers:false});
/** «Характер» −1…1, шаг 0,05; 0 — как задумано */
export const normTilt = v => { v = +v; return Number.isFinite(v) ? Math.max(-1, Math.min(1, Math.round(v * 20) / 20)) || 0 : 0; };
/** 1.9: текущая сцена хранится по id (S.sceneId; '' — свой микс). S.scene — вычисляемый индекс в SC (-1 — свой микс):
 *  код и тесты по-прежнему работают с индексом. Поле перечислимое, поэтому индекс попадает и в сохранённый JSON —
 *  откат на 1.8 найдёт сцену по старому полю scene. */
function withScene(o) {
  return Object.defineProperty(o, 'scene', {enumerable:true, configurable:true,
    get() { return this.sceneId ? sceneIndex(this.sceneId) : -1; },
    set(i) { this.sceneId = SC[+i] && Number.isInteger(+i) ? SC[+i].id : ''; }});
}
/** 1.9: что запоминается для сцены — по id. Старые данные (ключ — индекс в SC) переносятся; чужие ключи — прочь.
 *  ok(v) — годится ли значение, norm(v) — привести */
export function normSceneMap(src, ok = () => true, norm = v => v) {
  const out = {};
  if (!isObj(src)) return out;
  for (const k of Object.keys(src).slice(0, 400)) {
    const id = sceneIndex(k) >= 0 ? k : /^\d+$/.test(k) && +k < SC.length ? SC[+k].id : null;
    if (!id || !ok(src[k])) continue;
    if (sceneIndex(k) < 0 && id in out) continue;   // и индекс, и id одной сцены — id важнее
    out[id] = norm(src[k]);
  }
  return out;
}
export function DEF() { return withScene({
  schema:SCHEMA,
  out:'hp', outAsked:false, vib:false, space:true, soft:true, timer:0, view:'listen', last:'mix',
  pure:{f:432,wave:'sine',bin:false,beat:7,vol:50,body:false,timer:0,live:'wave'},
  base:432, sceneId:SC[0].id, mixName:'', mixId:'', room:'room', roomDef:'room', mvol:80,
  L:DEF_L(),
  wave:DEF_WAVE(),
  lite:false, liteAuto:false, updAt:0, coach:false, batAsked:false,
  sceneTimer:{}, hist:{}, played:false,
  evo:false, evoGlide:false, sceneEvo:{}, breath:{pat:'55', cue:false, vib:false},
  sceneLive:{}, liveCard:0,
  rel:DEF_REL(), polish:DEF_POLISH(), tilt:0, sceneTilt:{},   // 1.8: tilt — «Характер» своего несохранённого микса, sceneTilt — по сценам
  intro:0, simple:false, haptic:true,   // 1.7: intro — первый запуск (1 — идёт, 2 — пройден; 0 — обновились с 1.6 и раньше), simple — простой плеер, haptic — отклик касанием   // liveCard: 1 — показать разовую карточку «Новое: звучание тона» (обновились с 1.5), 2 — показана
  savedAt:0,   // 1.9: отметка каждого сохранения, где что-то изменилось (мс, только растёт): из localStorage и копии в памяти приложения при запуске берётся более новое (load)
  dataAt:0,   // 1.9: когда в последний раз менялись миксы или избранное (мс): копия старше удаления его не вернёт (load)
  lang:'', langNote:0,   // 1.9: lang — язык интерфейса ('' — как в телефоне), langNote: 1 — один раз сказать, что язык сменился
  amb:[], ambBeta:true,   // 2.0: слоты звуков [{id, vol, on, live}] и «показывать экспериментальные звуки»
  favs:[432,528], mixes:[] }); }

const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (v, d, a, b) => { v = (v === null || v === '' || typeof v === 'boolean') ? NaN : +v; return Number.isFinite(v) ? (a != null ? clamp(v, a, b) : v) : d; };
const oneOf = (v, list, d) => list.includes(v) ? v : d;
const str = (v, n, d = '') => typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' && Number.isFinite(v) ? String(v).slice(0, n) : d;
const bool = (v, d) => typeof v === 'boolean' ? v : v === 1 || v === 0 ? !!v : d;
/** ближайшее из допустимых значений */
const snap = (v, list, d) => { v = +v; if (!Number.isFinite(v)) return d; return list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a); };
/** частота: 1…20 000 Гц, шаг 0,1; мусор → d */
export const normF = (v, d) => { const f = num(v, NaN); return f >= 1 && f <= 20000 ? Math.round(f * 10) / 10 : d; };
const normTimer = (v, d = 0) => oneOf(+v, TIMER_IDS, d);
/** язык: '' (как в телефоне) или код из LANGS (словаря может ещё не быть — тогда английский, а выбор сохранится) */
const LANG_CODES = ['en', 'ru', 'es', 'pt-BR', 'fr', 'de', 'zh-Hans', 'hi', 'ar', 'id', 'ja', 'en-XA', 'ar-XB'];
const normLang = v => LANG_CODES.includes(v) ? v : '';

/** Слои из любой версии (v1 без tim/fork) → полный набор v2; значения — только из тех, что есть в интерфейсе.
 *  Миксы до 1.6 (без «Звучания тона») звучат как раньше — «Ровный» */
export function normL(src) {
  const d = DEF_L(), s = isObj(src) ? src : {};
  for (const k in d) {
    const x = isObj(s[k]) ? s[k] : {}, def = DEF_L()[k];
    const o = d[k] = {...def};
    o.on = (x.on === undefined ? def.on : x.on) ? 1 : 0;   // нет поля — как по умолчанию (так было и в 1.3)
    o.vol = Math.round(num(x.vol, def.vol, 0, 100));
    if (EV[k]) o.ev = snap(x.ev ?? def.ev, EV[k], def.ev);
    if (TIMBRES[k]) o.tim = oneOf(x.tim, TIMBRES[k].map(a => a[0]), def.tim || TIMBRES[k][0][0]);
    if (k === 'tone1') o.live = normLive(x.live, 'flat');
    if (k === 'tone2') o.f = normF(x.f, 639);
    if (k === 'bin') o.beat = snap(x.beat ?? def.beat, BEATS, def.beat);
    if (k === 'bowl') { o.set = oneOf(x.set, SET_IDS, 'one'); o.n = Math.round(num(x.n, def.n, 3, 7)); o.pat = oneOf(x.pat, PATTERNS, 'round'); }
    if (k === 'gong') { o.roll = x.roll ? 1 : 0; o.hit = oneOf(x.hit, ['soft', 'norm'], 'norm'); }
  }
  return d;
}
/* ---------- 2.0: слоты звуков ----------
   S.amb, mix.amb: [{id:'water.rain', vol:0…100, on:0|1, live:true}] — до AMB_MAX, id без повторов.
   id проверяется только по виду «семейство.имя» (www/js/ambient/catalog.js FAMILIES): звук скрытого или ещё не
   загруженного семейства не выбрасывается — он молчит, а данные человека остаются. */
export const AMB_MAX = 6;
export const AMB_FAMS = ['noise', 'water', 'air', 'birds', 'voice'];
const AMB_ID = /^(noise|water|air|birds|voice)\.[a-z0-9-]{1,32}$/;
/** слой «Фон» до 2.0 → звук 2.0 */
export const AMB_LEGACY = {ocean:'water.shore', rain:'water.rain', pink:'noise.pink'};
/** обратно, для отката на 1.9 (сохранённый JSON несёт и L.noise): звук 2.0 → ближайший «Фон» 1.9 */
const AMB_BACK = id => AMB_LEGACY.ocean === id || /^water\.(sea|surf|shore)|^noise\.(brown|fan|ac|airplane|train|heartbeat)/.test(id) ? 'ocean'
  : /^water\./.test(id) ? 'rain' : /^noise\./.test(id) ? 'pink' : '';
export function normAmb(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const x of a.slice(0, 50)) {
    if (!isObj(x) || typeof x.id !== 'string' || !AMB_ID.test(x.id) || out.some(o => o.id === x.id)) continue;
    out.push({id:x.id, vol:Math.round(num(x.vol, 50, 0, 100)), on:(x.on === undefined ? 1 : x.on) ? 1 : 0, live:bool(x.live, true)});
    if (out.length >= AMB_MAX) break;
  }
  return out;
}
/** «Фон» 1.x ({on, vol, type}) → слот 2.0 или null. Выключенный фон по умолчанию (океан, 40 %) не переносится —
 *  иначе в каждом старом миксе появился бы молчащий «Берег»; выключенный, но настроенный — переносится выключенным */
export function ambFromNoise(n) {
  if (!isObj(n)) return null;
  const type = oneOf(n.type, ['ocean', 'rain', 'pink'], 'ocean'), vol = Math.round(num(n.vol, 40, 0, 100)), on = n.on ? 1 : 0;
  if (!on && type === 'ocean' && vol === 40) return null;
  return {id:AMB_LEGACY[type], vol:toAmbVol(vol, type), on, live:true};
}
/** Тот «Фон», который увидит 1.9 после отката (persist / экспорт): первый слот, похожий на океан, дождь или шум */
export function noiseOf(amb) {
  for (const x of Array.isArray(amb) ? amb : []) { const type = AMB_BACK(x.id); if (type) return {on:x.on ? 1 : 0, vol:toNoiseVol(x.vol, type), type}; }
  return {on:0, vol:40, type:'ocean'};
}
/* 2.0.1: звуки 2.0 на той же громкости громче «Фона» 1.9 (анализатор после ограничителя, 55 %, окна по 50 с:
   дождь +6,5 дБ, розовый +3,4 дБ, океан → берег около +7 дБ; у берега каждая волна своя — разброс замера ±1,5 дБ).
   Громкость слоя — квадрат: дБ = 40·lg(k). Перенос умножает громкость на k (звучит как в 1.9), зеркало для отката делит обратно. */
export const AMB_LEGACY_K = {ocean:.66, rain:.69, pink:.82};
const toAmbVol = (v, type) => Math.round(clamp(v * AMB_LEGACY_K[type], 0, 100));
const toNoiseVol = (v, type) => Math.round(clamp(v / AMB_LEGACY_K[type], 0, 100));
const sameNoise = (a, b) => a.on === b.on && a.vol === b.vol && a.type === b.type;
/** Слоты из сохранённых данных (состояние или микс). Данные 2.0 (есть amb) — как есть; если рядом лежит L.noise и он не
 *  совпадает с тем, что 2.0 писала для отката, — его поменяла 1.9 (откат и возврат): это изменение переносим.
 *  Данные до 2.0 — из слоя «Фон». */
export function ambOf(o) {
  const n = isObj(o) && isObj(o.L) && isObj(o.L.noise) ? o.L.noise : null;
  if (!isObj(o) || !Array.isArray(o.amb)) { const x = ambFromNoise(n); return x ? [x] : []; }
  let amb = normAmb(o.amb);
  if (n) {
    const was = noiseOf(amb), now = {on:n.on ? 1 : 0, vol:Math.round(num(n.vol, 40, 0, 100)), type:oneOf(n.type, ['ocean', 'rain', 'pink'], 'ocean')};
    if (!sameNoise(was, now)) {
      const i = amb.findIndex(x => AMB_BACK(x.id)), x = ambFromNoise(now);
      if (i >= 0 && AMB_BACK(amb[i].id) === now.type) amb[i] = {...amb[i], on:now.on, vol:toAmbVol(now.vol, now.type)};   // тот же вид фона — тот же звук 2.0
      else if (i >= 0) amb[i] = x || {...amb[i], on:0}; else if (x) amb.push(x);
      amb = normAmb(amb);
    }
  }
  return amb;
}
/** L с «Фоном» для 1.9 (только в сохранённом JSON и экспорте; в S его нет) */
export const withNoise = (L, amb) => ({...L, noise:noiseOf(amb)});

const ROOM_IDS = ROOMS.map(r => r[0]);
/** Перекат: только реальные частоты, без повторов, не больше LIMITS.wave */
export function normWave(w) {
  w = isObj(w) ? w : {};
  const list = Array.isArray(w.list) ? [...new Set(w.list.map(v => normF(v, 0)).filter(Boolean))].slice(0, LIMITS.wave) : null;
  return {on:bool(w.on, false), list:list && list.length ? list : [432,528,639], hold:Math.round(num(w.hold, 60, 15, 300)), glide:Math.round(num(w.glide, 8, 1, 30))};
}
/** основа микса: вне 1…20 000 Гц — к ближайшей границе, мусор / 0 / отрицательная — 432 (микс не теряется) */
const normBase = v => { const f = num(v, NaN); return f > 0 ? normF(clamp(f, 1, 20000), 432) : 432; };
/** 1.9: миксы без имени при запуске получают имя по умолчанию ещё до того, как выбран язык (load → migrate раньше
 *  setLang): такой микс помечен неперечислимым _unnamed, имя переписывается на нужном языке сразу после setLang */
/** timerDef — таймер для миксов без своего поля (данные ≤ 1.3: тогда таймер был общий) */
export function normMix(m, i = 0, timerDef = 0) {
  if (!isObj(m)) return null;
  const o = {
    id: str(m.id, LIMITS.id) || (Date.now() + '-' + i), name: str(m.name, LIMITS.name).trim() || t('mix.defaultName'),
    base: normBase(m.base), L: normL(m.L), wave: normWave(m.wave),
    space: m.space !== false, room: oneOf(m.room, ROOM_IDS, 'room'), mvol: Math.round(num(m.mvol, 80, 0, 100)),
    timer: m.timer === undefined ? timerDef : normTimer(m.timer), evo: bool(m.evo, false),
    tilt: normTilt(m.tilt),   // 1.8: «Характер: мягче ↔ ярче»
    amb: ambOf(m)   // 2.0: слоты звуков (данные до 2.0 — из слоя «Фон»)
  };
  if (!str(m.name, LIMITS.name).trim()) Object.defineProperty(o, '_unnamed', {value:true, configurable:true});
  return o;
}
const normFavs = (a, max = LIMITS.favs) => Array.isArray(a) ? [...new Set(a.map(v => normF(v, 0)).filter(Boolean))].slice(0, max) : [];
/** история: {YYYY-MM-DD: минуты}, только последние LIMITS.histDays дней */
function normHist(h) {
  const out = {};
  if (!isObj(h)) return out;
  const keys = Object.keys(h).filter(k => /^\d{4}-\d\d-\d\d$/.test(k)).sort().slice(-LIMITS.histDays);
  for (const k of keys) { const m = num(h[k], 0, 0, 1440); if (m > 0) out[k] = Math.round(m * 10) / 10; }
  return out;
}

const ts = v => num(v, 0, 0, 9e15);
const REL_KINDS = ['processDeath', 'serviceKilled', 'rendererGone', 'activityDestroyed', 'fgsRefused', 'osSuspend', 'gap'];
/** 1.8: настройки «Тихой ночи» (то, что переносится на другой телефон) */
export function normNight(n) {
  n = isObj(n) ? n : {};
  return {on:bool(n.on, false), max:Math.round(num(n.max, 50, 10, 100)), timer:oneOf(+n.timer, NIGHT_TIMERS, 45)};
}
export function normRel(r) {
  r = isObj(r) ? r : {};
  const d = DEF_REL(), w = isObj(r.wiz) ? r.wiz : {};
  d.night = normNight(r.night);
  d.wiz = {shown:ts(w.shown), samsungOk:ts(w.samsungOk), doneAt:ts(w.doneAt)};
  d.longDone = bool(r.longDone, false); d.pending = bool(r.pending, false); d.seenUpTo = ts(r.seenUpTo);
  d.web = Array.isArray(r.web) ? r.web.filter(e => isObj(e) && REL_KINDS.includes(e.kind)).slice(-30)
    .map(e => ({id:ts(e.id), kind:e.kind, at:ts(e.at), start:0, detail:str(e.detail, 80), user:false, seen:bool(e.seen, false)})) : [];
  d.webId = Math.max(1, Math.round(num(r.webId, 1, 1, 9e15)));
  return d;
}
export function normPolish(p) {
  p = isObj(p) ? p : {};
  return {dial:bool(p.dial, false), nightAuto:oneOf(+p.nightAuto, NIGHT_AUTO, 60), nightHint:Math.round(num(p.nightHint, 0, 0, 9)), mixOthers:bool(p.mixOthers, false)};
}

/** Любые сохранённые данные (v1 или v2, в т.ч. испорченные) → корректное состояние v2 */
export function migrate(s) {
  const d = DEF();
  if (!isObj(s)) return d;
  const p = isObj(s.pure) ? s.pure : {};
  d.out = s.out === 'spk' ? 'spk' : 'hp';
  d.outAsked = bool(s.outAsked, false);
  d.vib = bool(s.vib, false);
  d.space = s.space !== false;
  d.soft = bool(s.soft, true);
  d.timer = normTimer(s.timer);
  // 1.3: вкладки «Слушать / Частоты / Моё» вместо «Частоты / Микшер / Моё»
  d.view = {pure:'freq', mix:'listen', freq:'freq', mine:'mine', listen:'listen'}[s.view] || 'listen';
  d.last = s.last === 'pure' ? 'pure' : 'mix';
  // Данные ≤ 1.3: таймер был один на всё (S.timer), своих таймеров у тона, миксов и сцен не было.
  // Переносим его везде, иначе обновление молча выключило бы таймер сна и звук играл бы всю ночь.
  const legacy = p.timer === undefined && !isObj(s.sceneTimer), oldTimer = legacy ? d.timer : 0;
  d.pure = {f:normF(p.f, 432), wave:oneOf(p.wave, ['sine', 'triangle'], 'sine'), bin:bool(p.bin, false), beat:Math.round(num(p.beat, 7, 1, 40) * 2) / 2,
    vol:Math.round(num(p.vol, 50, 0, 100)), body:bool(p.body, false), timer:legacy ? oldTimer : normTimer(p.timer),
    live:normLive(p.live, 'flat')};   // у кого чистый тон уже был — «Ровный», как раньше; новым — «Волна» (DEF)
  d.base = normF(s.base, 432);
  // 1.9: сцена по id (sceneId); данные до 1.9 — по индексу (scene): -1 — свой микс, мусор — первая сцена
  if (typeof s.sceneId === 'string' && (s.sceneId === '' || sceneIndex(s.sceneId) >= 0)) d.sceneId = s.sceneId;
  else d.scene = Number.isInteger(+s.scene) && +s.scene >= -1 && +s.scene < SC.length && s.scene !== null && s.scene !== '' && typeof s.scene !== 'boolean' ? +s.scene : 0;
  d.mixName = str(s.mixName, LIMITS.name);
  d.mixId = str(s.mixId, LIMITS.id);
  d.room = oneOf(s.room, ROOM_IDS, 'room');
  d.roomDef = oneOf(s.roomDef, ROOM_IDS, 'room');
  d.mvol = Math.round(num(s.mvol, 80, 0, 100));
  d.L = normL(s.L);
  // 1.6: состояние без «Звучания тона» — обновились с 1.5 и раньше. Свой несохранённый микс — «Ровный»,
  // встроенная сцена — её звучание (сцены меняются у всех открыто, через «Что нового»); один раз — карточка в плеере
  const fresh16 = !(isObj(s.L) && isObj(s.L.tone1) && 'live' in s.L.tone1) && !('live' in p);
  if (fresh16 && d.scene >= 0) d.L.tone1.live = sceneLiveOf({}, d.scene);
  d.sceneLive = normSceneMap(s.sceneLive, v => LIVE_IDS.includes(normLive(v)), v => normLive(v));
  d.liveCard = fresh16 ? 1 : [0, 1, 2].includes(s.liveCard) ? s.liveCard : 0;
  d.wave = normWave(s.wave);
  d.lite = bool(s.lite, false); d.liteAuto = d.lite && bool(s.liteAuto, false);
  d.updAt = num(s.updAt, 0, 0, 1e15);
  d.coach = bool(s.coach, false);
  d.batAsked = bool(s.batAsked, false);
  d.played = bool(s.played, false);
  // 1.7: у кого данные уже были (обновились с 1.6 и раньше), первого запуска и простого плеера нет
  d.intro = [0, 1, 2].includes(s.intro) ? s.intro : 0;
  d.rel = normRel(s.rel); d.polish = normPolish(s.polish); d.tilt = normTilt(s.tilt);
  d.sceneTilt = normSceneMap(s.sceneTilt, v => !!normTilt(v), normTilt);
  d.simple = bool(s.simple, false);
  d.haptic = bool(s.haptic, true);
  d.sceneTimer = normSceneMap(s.sceneTimer, () => true, v => normTimer(v));
  if (legacy && oldTimer) SC.forEach(sc => { d.sceneTimer[sc.id] = oldTimer; });
  d.hist = normHist(s.hist);
  d.evo = bool(s.evo, false); d.evoGlide = bool(s.evoGlide, false);
  d.sceneEvo = normSceneMap(s.sceneEvo, v => typeof v === 'boolean');
  const b = isObj(s.breath) ? s.breath : {};
  d.breath = {pat:oneOf(b.pat, Object.keys(BREATH), '55'), cue:bool(b.cue, false), vib:bool(b.vib, false)};
  // 1.9: язык. Кто пользовался приложением до 1.9 (только по-русски), остаётся с русским, если телефон по-русски или
  // на языке, которого у нас пока нет. Если телефон на языке, который теперь есть (английский), — как в телефоне,
  // и один раз — подсказка по-русски с кнопкой «Русский» (ui.js langNoteToast). Подробно — docs/i18n.md.
  if ('lang' in s) { d.lang = normLang(s.lang); d.langNote = s.langNote === 1 ? 1 : 0; }
  else if (!('schema' in s || 'favs' in s || 'mixes' in s || 'pure' in s || 'base' in s)) { d.lang = ''; d.langNote = 0; }   // не данные 1.0–1.8 ({}, мусор) — как новый
  else {
    const sys = detectPrimary();                  // основной язык телефона, если он у нас есть; иначе null (не en-US, который дописывает WebView)
    d.lang = sys ? '' : 'ru';                     // ru → как в телефоне (ru); нашего языка нет → закрепляем русский
    d.langNote = sys && sys !== 'ru' ? 1 : 0;     // телефон, например, по-английски → английский и подсказка
  }
  d.dataAt = ts(s.dataAt); d.savedAt = ts(s.savedAt);
  d.favs = normFavs(s.favs, KEEP_MAX.favs);
  d.mixes = Array.isArray(s.mixes) ? s.mixes.slice(0, KEEP_MAX.mixes).map((m, i) => normMix(m, i, oldTimer)).filter(Boolean) : [];
  d.amb = ambOf(s); d.ambBeta = bool(s.ambBeta, true);
  return d;
}

/** 1.8: заготовки 1.8 хранили настройки в своих ключах — переносим в общее состояние (один раз: когда в нём их ещё нет).
 *  Старые ключи не стираем (откат на заготовку не теряет настроек). */
export const KEY_REL = 'rezonans.rel', KEY_POLISH = 'rezonans.polish';
function absorb18(raw) {
  const get = k => { try { const j = JSON.parse(localStorage.getItem(k)); return isObj(j) ? j : null; } catch (e) { return null; } };
  if (!('rel' in raw)) { const r = get(KEY_REL); if (r) raw.rel = r; }
  if (!('polish' in raw)) {
    const p = get(KEY_POLISH); if (!p) return;
    raw.polish = p;
    const t = isObj(p.tilt) ? p.tilt : {}, mixes = Array.isArray(raw.mixes) ? raw.mixes : [];
    for (const k of Object.keys(t).slice(0, 400)) {
      const v = normTilt(t[k]); if (!v) continue;
      if (k === 'custom') { if (!('tilt' in raw)) raw.tilt = v; }
      else if (k.startsWith('scene:')) { const id = k.slice(6); if (sceneIndex(id) >= 0) { if (!isObj(raw.sceneTilt)) raw.sceneTilt = {}; if (!(id in raw.sceneTilt)) raw.sceneTilt[id] = v; } }
      else if (k.startsWith('mix:')) { const m = mixes.find(x => isObj(x) && String(x.id) === k.slice(4)); if (m && !('tilt' in m)) m.tilt = v; }
    }
  }
}
/** 1.9: есть ли в сырых данных то, что жалко потерять: хоть один микс или избранное сверх стандартного (432, 528).
 *  Данные без этого («{}», схема без миксов, испорченное, но читаемое) — «пустые»: такие не затирают копию в памяти
 *  приложения, а сами восстанавливаются из неё (load). */
const DEF_FAVS = DEF().favs;
export const hasUserData = o => isObj(o) && ((Array.isArray(o.mixes) && o.mixes.some(isObj))
  || (Array.isArray(o.favs) && normFavs(o.favs).some(f => !DEF_FAVS.includes(f))));
/** Копия из памяти приложения. Основная, если это настоящее сохранённое состояние (есть schema) — даже без миксов:
 *  человек мог удалить их сам, и предыдущая копия (BackupStore: rezonans-backup.prev.json) не должна их воскресить.
 *  Предыдущая — только если основной нет, она не читается или это не состояние. → объект или null */
function nativeCopy() {
  const parse = s => { if (!s) return null; try { const j = JSON.parse(s); return isObj(j) ? j : null; } catch (e) { return null; } };
  const main = parse(backupRead());
  if (main && 'schema' in main) return main;
  const prev = parse(backupReadPrev());
  return hasUserData(prev) ? prev : main || prev;
}
export function load() {
  let raw = null, from = 'none';
  try { raw = JSON.parse(localStorage.getItem(KEY)); if (raw) from = 'v2'; } catch (e) {}
  if (!raw) try { raw = JSON.parse(localStorage.getItem(KEY_V1)); if (raw) from = 'v1'; } catch (e) {}
  // 1.9: localStorage пуст, испорчен или «пустой» (hasUserData), а в памяти приложения есть копия (native.js →
  // BackupStore.java) — берём её. «Пустой» localStorage уступает только копии с данными: иначе всё как было
  // Удаление новее копии (dataAt в localStorage позже, чем в копии) — не восстанавливаем: человек удалил сам.
  // Из копии берём данные, а язык, выбранный уже после неё (поле lang в localStorage), оставляем — docs/backup.md
  // Оба читаются и оба — состояния 1.9 с отметкой savedAt: берём более новое целиком. localStorage WebView записывает на
  // диск лениво (секунды): если процесс убили, он бывает старше копии (добавленный микс, удаление) — тогда главнее копия
  const real = o => isObj(o) && 'schema' in o;
  let copy, got = false;
  const getCopy = () => got ? copy : (got = true, copy = nativeCopy());
  if (real(raw) && ts(raw.savedAt) > 0 && backupOn()) {
    const b = getCopy();
    if (real(b) && ts(b.savedAt) > ts(raw.savedAt)) { raw = b; from = 'backup'; }
  }
  if (from !== 'backup' && !hasUserData(raw)) {
    let b = getCopy();
    if (b && (!isObj(raw) || hasUserData(b) && !(ts(raw.dataAt) > ts(b.dataAt)))) {
      if (isObj(raw) && 'lang' in raw) b = {...b, lang:raw.lang, langNote:raw.langNote};
      raw = b; from = 'backup';
    }
  }
  if (isObj(raw)) absorb18(raw);
  const d = migrate(raw);
  // 1.7: совсем новый пользователь — знакомство («Коснитесь чаши») и простой плеер.
  // window.__rezNoFirst — только для тестов в браузере: чистый профиль без знакомства, как в 1.6
  // копия на диске есть, но не прочиталась (BACKUP.broken) — человек не новый, знакомство не показываем
  if (from === 'none' && !window.__rezNoFirst && !BACKUP.broken) { d.intro = 1; d.simple = true; }
  if (from === 'v1' || from === 'backup') try { localStorage.setItem(KEY, persist(d)); } catch (e) {}
  d._from = from;
  return d;
}

/* 1.9: откат на 1.8. 1.8 читает настройки сцен только по номерам (ключи-id выбрасывает), поэтому в сохранённом JSON
   рядом с каждым id лежит тот же ключ номером: {"deep-sleep": 45, "2": 45}. 1.9 при чтении берёт id (normSceneMap),
   номер нужен только 1.8. В S (в памяти) — только id. */
export const SCENE_MAPS = ['sceneTimer', 'sceneEvo', 'sceneLive', 'sceneTilt'];
export function withIndexKeys(m) {
  const out = {};
  if (!isObj(m)) return out;
  for (const k of Object.keys(m)) { out[k] = m[k]; const i = sceneIndex(k); if (i >= 0) out[i] = m[k]; }
  return out;
}
/** Состояние → JSON для localStorage и копии в памяти приложения (с ключами-номерами для 1.8) */
export function persist(s = S) {
  const o = {...s};
  for (const k of SCENE_MAPS) o[k] = withIndexKeys(s[k]);
  // 2.0 → откат на 1.9: «Фон» (L.noise) из слотов — у состояния и у каждого микса; 2.0 при чтении берёт amb (ambOf)
  if (isObj(s.L)) o.L = withNoise(s.L, s.amb);
  if (Array.isArray(s.mixes)) o.mixes = s.mixes.map(m => isObj(m) && isObj(m.L) ? {...m, L:withNoise(m.L, m.amb)} : m);
  return JSON.stringify(o);
}

export const S = load();
// 1.9: язык интерфейса — до первой отрисовки. Словари, кроме английского, грузятся по требованию (i18n/index.js
// loadLang): модули, которые импортируют state.js, ждут этот await, поэтому первый кадр уже на нужном языке.
// Подсказка «теперь на языке телефона» (langNote) пишется по-русски — нужен и русский словарь.
await Promise.all([loadLang(resolve(S.lang)), S.langNote === 1 ? loadLang('ru') : null]);
setLang(resolve(S.lang));
// имена миксов без имени — уже на языке интерфейса (миграция шла по-английски, словарь ещё не был загружен)
for (const m of S.mixes) if (m._unnamed) { m.name = t('mix.defaultName'); delete m._unnamed; }
export const loadedFrom = S._from; delete S._from;
// 1.9: копия в памяти приложения — сразу после запуска (у тех, кто обновился с 1.8, её ещё нет); чистый профиль не пишем
if (loadedFrom !== 'none' && backupOn()) try { backupSave(persist(S)); } catch (e) {}
/** Что делать, если сохранить не удалось (мало места): ставит интерфейс */
export const saveHooks = {fail() {}};
export function save() { clearTimeout(save.t); save.pending = true; save.t = setTimeout(saveNow, 300); }
/** → true, если записано */
/* 1.9: миксы и избранное изменились — отметка времени (S.dataAt); их не осталось (удалили последний микс, сброс) —
   копия в памяти приложения пишется сразу, без паузы BACKUP.delay: старая копия с миксами не переживёт удаления */
let dataSig = JSON.stringify([S.favs, S.mixes]), dataHad = hasUserData(S);
/** JSON без отметки savedAt: если ничего не изменилось, отметка не растёт (и копия повторно не пишется) */
const body = () => { const at = S.savedAt; S.savedAt = 0; try { return persist(S); } finally { S.savedAt = at; } };
let lastBody = body();
export function saveNow() {
  clearTimeout(save.t); save.pending = false;
  const sig = JSON.stringify([S.favs, S.mixes]), next = () => Math.max(Date.now(), ts(S.savedAt) + 1);   // монотонно: часы могли перевести назад
  // данные изменились: dataAt = та же монотонная отметка, что и savedAt (по часам удаление могло оказаться «старше» копии)
  const dataChanged = sig !== dataSig;
  if (dataChanged) { dataSig = sig; S.savedAt = next(); S.dataAt = S.savedAt; }
  let j;
  try { j = body(); } catch (e) { try { saveHooks.fail(e); } catch (er) {} return false; }
  if (j !== lastBody) { if (!dataChanged) S.savedAt = next(); lastBody = j; }
  j = j.replace('"savedAt":0', '"savedAt":' + S.savedAt);   // ключ верхнего уровня (в строках кавычки экранированы)
  const had = dataHad; dataHad = hasUserData(S);
  // 1.9: копия — даже если localStorage не принял (нет места): иначе она отстала бы от того, что человек видит
  try { backupSave(j, had && !dataHad); } catch (e) {}
  try { localStorage.setItem(KEY, j); return true; }
  catch (e) { try { saveHooks.fail(e); } catch (er) {} return false; }
}
// уход приложения в фон (native.js): отложенное сохранение — сейчас, до записи копии
BACKUP.beforeFlush = () => { if (save.pending) saveNow(); };

/* ---------- экспорт / импорт ---------- */
export function exportText() {
  // 1.8: и настройки, которые человек выбирал сам («Тихая ночь», отделка); служебное (мастер, журнал) — нет: оно про этот телефон
  const p = S.polish, settings = {night:clone(S.rel.night), polish:{dial:p.dial, nightAuto:p.nightAuto, mixOthers:p.mixOthers}, sceneTilt:withIndexKeys(S.sceneTilt)};   // 1.9: и номерами — для импорта в 1.8
  const mixes = S.mixes.map(m => ({...m, L:withNoise(m.L, m.amb)}));   // 2.0: и «Фон» — для импорта в 1.9
  return JSON.stringify({app:'rezonans', schema:SCHEMA, exported:new Date().toISOString(), favs:S.favs, mixes, settings}, null, 1);
}
/** → {favs, mixes, skipped} добавлено / не поместилось; бросает Error с понятным текстом */
export function importText(text) {
  let j;
  try { j = JSON.parse(String(text).trim()); } catch (e) { throw new Error(t('import.err.unreadable')); }
  if (!isObj(j) || (!Array.isArray(j.favs) && !Array.isArray(j.mixes) && !isObj(j.settings))) throw new Error(t('import.err.empty'));
  let nf = 0, nm = 0, skipped = 0;
  const favs = Array.isArray(j.favs) ? j.favs.slice(0, 10000) : [];
  for (const f of normFavs(favs.length > LIMITS.favs * 4 ? favs.slice(0, LIMITS.favs * 4) : favs)) {
    if (S.favs.includes(f)) continue;
    if (S.favs.length >= LIMITS.favs) { skipped++; continue; }
    S.favs.push(f); nf++;
  }
  const src = Array.isArray(j.mixes) ? j.mixes : [];
  for (let i = 0; i < src.length; i++) {
    const m = normMix(src[i], i); if (!m) continue;
    const same = S.mixes.find(x => x.id === m.id);
    if (same && JSON.stringify(same) === JSON.stringify(m)) continue;
    if (S.mixes.length >= LIMITS.mixes) { skipped++; continue; }
    if (same) m.id = m.id.slice(0, LIMITS.id - 6) + '-' + Math.random().toString(36).slice(2, 7);
    S.mixes.push(m); nm++;
  }
  // 1.8: настройки из файла (если есть) — заменяют свои; применяет интерфейс (importHooks.settings)
  let settings = false;
  const st = isObj(j.settings) ? j.settings : null, was = st && JSON.stringify([S.rel.night, S.polish, S.sceneTilt]);
  if (st) {
    if (isObj(st.night)) S.rel.night = normNight(st.night);
    if (isObj(st.polish)) { const p = normPolish({...S.polish, ...st.polish, nightHint:S.polish.nightHint}); Object.assign(S.polish, p); }
    if (isObj(st.sceneTilt)) { const tl = normSceneMap(st.sceneTilt, v => !!normTilt(v), normTilt); for (const k in S.sceneTilt) delete S.sceneTilt[k]; Object.assign(S.sceneTilt, tl); }
    settings = JSON.stringify([S.rel.night, S.polish, S.sceneTilt]) !== was;
  }
  if ((nf || nm || settings) && !saveNow()) {   // не влезло в память телефона: откатываем, чтобы не потерять остальное
    S.favs.splice(S.favs.length - nf, nf); S.mixes.splice(S.mixes.length - nm, nm);
    if (settings) { const [n, p, tl] = JSON.parse(was); S.rel.night = n; Object.assign(S.polish, p); for (const k in S.sceneTilt) delete S.sceneTilt[k]; Object.assign(S.sceneTilt, tl); }
    saveNow();
    throw new Error(t('save.err.space'));
  }
  return {favs:nf, mixes:nm, skipped, settings};
}
