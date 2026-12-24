/* Микс: граф слоёв и расписание ударов наперёд (LOOK секунд) + бюджет полифонии и лёгкий режим. */
import { S, save, MAX, STRIKE_LAYERS, BOWL_SETS } from './state.js';
import { t as tr } from './i18n/index.js';
import * as I from './instruments.js';
import { E, hooks, init, stop, started, fadeIn, osc, sub, binC, binOn, hold, holdTo, glideTo, setRoom, SEND, vibrate, swapHalo, pureLive } from './engine.js';
import { halo, plan as livePlan, sigOf } from './living.js';
import { ambSync, ambBase, ambHooks } from './amb.js';

// Секунд звука, расписанных наперёд в фоне. Скрытая, но звучащая страница получает таймеры не реже раза в секунду
// (Chrome не включает «интенсивный» троттлинг, пока страница издаёт звук), так что 30 с — запас в 30 раз.
// Каждый ждущий (ещё не начавшийся) узел ест процессор аудиопотока: 70 с удваивали нагрузку при выключенном экране.
export const LOOK = 30;
export const LOOK_VISIBLE = 12;    // пока экран включён, таймеры надёжны — строим меньше узлов наперёд (каждый ждущий узел ест процессор)
export const horizon = () => document.hidden ? LOOK : LOOK_VISIBLE;
// base — постоянные генераторы микса (тоны, фон, LFO); колокольчики — готовые буферы, у них свой лимит
export const BUDGET = {osc:160, strikes:6, chimes:10, set:7, big:3, base:11, cut:.3};   // big — одновременно звучащих больших чаш (хвост до минуты: при частых ударах сумма упиралась в ограничитель)   // гонг с разогревом — один голос из 8–13 готовых буферов
const RUB = {lo:160, hi:520, gain:1.8};   // пение по краю: постоянный «дрон», а не повторяющиеся удары
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
const lognorm = sg => Math.exp(sg * gauss() - sg * sg / 2);   // среднее = 1

export const lv = k => (S.L[k].on && !(k === 'bin' && !binOn())) ? (S.L[k].vol / 100) ** 2 * MAX[k] : 0;

/* ---------- «Бесконечный режим» ----------
   Громкость каждого слоя медленно плывёт вокруг заданной: сумма трёх медленных синусоид с несоизмеримыми периодами
   (197, 241, 313 с × свой множитель слоя, рисунок не повторяется) и быстрой 8–20 с, веса 0,35 + 0,3 + 0,2 + 0,15 = 1, поэтому множитель строго в пределах 1 ± a (a = 0,29 — в пределах
   ±3 дБ, у тонов 0,2) и никогда не выше максимума слоя (MAX). Громкость основного тона при «Волне» и «Объёмном»
   ведёт только ореол (living.js), бесконечный режим её не трогает. Плотность ударов так же плывёт в пределах ±30 %.
   Частота основного тона не плывёт никогда (EVO.drift = 0: узел dg остаётся, но молчит) — она всегда точная.
   Ещё в этом режиме: вокруг тона то появляется, то уходит тихий гармонический «дрон» — квинта и октава (при
   «Объёмном» его заменяют обертоны ореола), изредка случаются внеплановые тихие удары, а у сессии есть дуга:
   первые 5 минут дрон и плотность нарастают, середина — полнее, за 5 минут до конца таймера снова стихают.
   Повтора нет: периоды несоизмеримы и свои у каждого слоя. */
export const EVO = {amp:{tone1:.2, tone2:.2, body:.2, bin:.2}, ampDef:.29, dens:.3, every:2, drift:0, harm:.22, arcS:300, eventMin:90, eventMax:300};
const newEvo = () => { const o = {s:{}, last:-1, gNext:0, away:false, evNext:0, hp:rand(70, 150), hph:rand(0, 6.28)};
  // три медленные составляющие с несоизмеримыми периодами (197, 241, 313 с × свой множитель слоя 0,9…1,25) и быстрая 8–20 с
  for (const k of Object.keys(MAX)) { const u = rand(.9, 1.25);
    o.s[k] = {p1:197 * u, p2:241 * u, p4:313 * u, p3:rand(8, 20), ph1:rand(0, 6.28), ph2:rand(0, 6.28), ph4:rand(0, 6.28), ph3:rand(0, 6.28), pd:rand(150, 330), phd:rand(0, 6.28)}; }
  return o; };
/** дуга сессии 0…1: нарастает первые EVO.arcS с, перед концом таймера — снова вниз */
export function evoArc(t) {
  const X = E.X; if (!X) return 1;
  let a = Math.min(1, (t - X.t0) / EVO.arcS);
  if (E.endAt) a = Math.min(a, Math.max(0, (E.endAt - 60 - t) / EVO.arcS));
  return Math.max(0, a);
}
/** множитель громкости слоя k в момент t (1, если режим выключен) */
export function evoMul(k, t) {
  const X = E.X; if (!S.evo || !X || !X.evo) return 1;
  if (k === 'tone1' && liveMode() !== 'flat') return 1;   // громкостью тона владеет ореол
  const s = X.evo.s[k], a = EVO.amp[k] ?? EVO.ampDef;
  return 1 + a * (.35 * Math.sin(6.2832 * t / s.p1 + s.ph1) + .3 * Math.sin(6.2832 * t / s.p2 + s.ph2) + .2 * Math.sin(6.2832 * t / s.p4 + s.ph4) + .15 * Math.sin(6.2832 * t / s.p3 + s.ph3));
}
/** множитель плотности ударов слоя k (> 1 — чаще) */
export function evoDens(k, t) {
  const X = E.X; if (!S.evo || !X || !X.evo) return 1;
  const s = X.evo.s[k]; return (1 + EVO.dens * Math.sin(6.2832 * t / s.pd + s.phd)) * (.88 + .12 * evoArc(t));   // середина сессии — чуть плотнее
}
/** громкость слоя с учётом «Бесконечного режима» */
export const gl = (k, t) => { const v = lv(k), m = evoMul(k, t); return m > 1 ? Math.min(v * m, Math.max(v, MAX[k])) : v * m; };

/* Тембры. Частота — основная частота микса, перенесённая на целое число октав в удобный инструменту диапазон.
   g — выравнивание громкости между тембрами (подобрано по офлайн-рендеру). */
const tb = (g, lo, hi, exact, setLo) => ({g, lo, hi, setLo, exact, play:(c, d, f, t, o) => exact(c, d, I.fold(f, lo, hi), t, o)});
const bowlT = extra => (c, d, f, t, o) => I.strikeBowl(c, d, f, t, {...o, ...extra});
const gongT = type => (c, d, f, t, o) => o.roll ? I.gongRoll(c, d, f, t, {...o, type}) : I.gong(c, d, f, t, {...o, type});
/* play(…, f) — f основная частота микса (переносится на октавы в диапазон lo…hi); exact(…, f) — ровно f (набор чаш).
   setLo — нижняя граница основы набора чаш: основа набора — в setLo…2·setLo, остальные чаши — ступени над ней. */
const TIMBRE = {
  bowl: {
    felt:    tb(2.4, 160, 520, bowlT({mallet:'felt'}), 160),
    suede:   tb(2.3, 160, 520, bowlT({mallet:'suede'}), 160),
    wood:    tb(2.0, 160, 520, bowlT({mallet:'wood'}), 160),
    crystal: tb(2.2, 200, 600, (c, d, f, t, o) => I.crystalBowl(c, d, f, t, o), 200),
    // маленькая высокая: замша, ярче, звенит короче; большая глубокая: фетр, сильные медленные биения, до минуты
    small:   tb(1.9, 520, 1100, bowlT({mallet:'suede', amps:[1, .6, .36, .2, .1, .05, .025], beat:1.3}), 400),
    // большая: g 1,1 (было 2,5) — низкая чаша с долгими биениями: на 100 % слоя и микса (эхо храма, удар каждые 6 с) пики почти не заходят
    // в мягкую зону ограничителя (> 0,8 — меньше 0,01 % сэмплов); по громкости она теперь тише остальных чаш на тех же процентах
    large:   tb(1.1, 90, 200, (c, d, f, t, o) => I.strikeBowl(c, d, f, t, {mallet:'felt', amps:[1, .62, .4, .22, .12, .06, .03], beat:1.6,
               decay:Math.min(60, Math.max(35, 50 * Math.sqrt(120 / f))), ...o}), 90)
  },
  bell: {
    temple:  tb(1.1, 70, 140, (c, d, f, t, o) => I.templeBell(c, d, f, t, o)),
    church:  tb(1.3, 180, 360, (c, d, f, t, o) => I.churchBell(c, d, f, t, o))
  },
  // g — как у храмового бонсё (около −21 LUFS на удар силой 0,75). Планетарный — ровно в основу (136,1 Гц остаётся 136,1); остальные — на октаву ниже/выше, где гонг звучит естественно
  gong: {
    wind:    tb(2.2, 70, 160, gongT('wind')),
    tamtam:  tb(1.9, 45, 90, gongT('tamtam')),
    planet:  tb(2.5, 70, 140, gongT('planet')),
    chau:    tb(2.6, 60, 130, gongT('chau'))
  },
  fork: {
    fork:    tb(.85, 120, 1100, (c, d, f, t, o) => I.tuningFork(c, d, f, t, o))
  }
};
/** частоты чаш набора от основной частоты f (для тестов и подписи) */
export function setFreqs(f, tim = S.L.bowl.tim, set = S.L.bowl.set, n = S.L.bowl.n) {
  const T = TIMBRE.bowl[tim] || TIMBRE.bowl.felt, R = BOWL_SETS[set];
  if (!R) return [I.fold(f, T.lo, T.hi)];
  const lo = T.setLo || T.lo, root = I.fold(f, lo, lo * 2);
  return R.slice(0, Math.max(3, Math.min(7, n))).map(r => root * r);
}
const isSet = () => S.L.bowl.set !== 'one' && S.L.bowl.tim !== 'rub' && !!BOWL_SETS[S.L.bowl.set];
export const CHIME = {   // колокольчики: лад от основной частоты
  metal:  {lo:500, hi:1000, scale:'pentatonic', g:1.3},
  koshi:  {lo:400, hi:800,  scale:'aria', g:1.2},
  zaphir: {lo:300, hi:600,  scale:'terra', g:.85}
};
const LITE_MODES = {bowl:4, bell:5, gong:5, chimes:3, fork:4};

/* Готовые буферы (колокольчики и удары) — общий бюджет памяти MEM.mb.
   Нужные сейчас наборы (включённые слои × текущая частота и частоты переката) не вытесняются: иначе тяжёлое
   сочетание (например, «Храм» + камертон) по кругу выбрасывало и заново считало одни и те же наборы.
   Сначала уходят ненужные (давно не звучавшие — первыми). Если и нужные не помещаются, у слоёв с самым низким
   приоритетом (камертон, затем колокол, затем чаша) готовые удары отключаются: они играют живым синтезом,
   пока не поменяется набор слоёв. Колокольчики без буферов не звучат — их не отключаем. */
/** Бюджет памяти готовых буферов, МБ (тесты могут уменьшить) */
export const MEM = {mb:56};
const BANK = new Map(), SBANK = new Map();
const NOBANK_ORDER = ['fork', 'bell', 'bowl', 'gong'];   // гонг — последним: живой синтез гонга самый тяжёлый
const NB = {sig:'', off:new Set()};
const BSTAT = {renders:0, evictions:0};
const fkey = f => f.toFixed(3) + '|' + (S.lite ? 1 : 0);
/** Сочетание, под которое подобраны отключения: слои, тембры, лёгкий режим, перекат */
const comboSig = () => STRIKE_LAYERS.map(k => S.L[k].on ? k + (S.L[k].tim || '') + vkey(k) : '').join(',') + '|' + (S.lite ? 1 : 0) + '|' + (S.wave.on ? S.wave.list.join(',') : '');
function syncCombo() { const sig = comboSig(); if (sig !== NB.sig) { NB.sig = sig; NB.off.clear(); } }
/** вариант набора буферов слоя: набор чаш (s), разогрев гонга (r) и сила гонга */
function vkey(k) {
  if (k === 'bowl') return isSet() ? '~s' : '';
  if (k === 'gong') return '~' + (S.L.gong.roll ? 'r' : '') + S.L.gong.hit;
  return '';
}
/** точные частоты буферов слоя k при основе f */
function bankFreqs(k, f) {
  if (k === 'bowl' && isSet()) return setFreqs(f);
  const T = TIMBRE[k][k === 'fork' ? 'fork' : S.L[k].tim]; return T ? [I.fold(f, T.lo, T.hi)] : [];
}
/** ключ набора → слой: что нужно включённым слоям на текущей частоте и частотах переката */
function wanted() {
  const w = new Map(), fs = new Set([S.base]);
  if (E.X) { const e = entryAt(E.ac.currentTime); if (!e.evo) fs.add(e.f); }   // уход основы играет буферы основы (excursion)
  if (S.wave.on && S.wave.list.length > 1) S.wave.list.forEach(f => fs.add(f));
  for (const k of STRIKE_LAYERS) {
    const L = S.L[k]; if (!L.on || (k === 'bowl' && L.tim === 'rub')) continue;
    for (const f of fs) {
      if (k === 'chimes') { w.set('C' + L.tim + '|' + fkey(f), k); continue; }
      for (const fx of bankFreqs(k, f)) w.set('S' + k + '|' + (k === 'fork' ? 'fork' : L.tim) + vkey(k) + '|' + fkey(fx), k);
    }
  }
  return w;
}
function trimMem(keep) {
  const lim = MEM.mb * 1048576;
  const all = () => [...BANK.entries()].map(([key, b]) => ({m:BANK, key, id:'C' + key, b})).concat([...SBANK.entries()].map(([key, b]) => ({m:SBANK, key, id:'S' + key, b})));
  let tot = all().reduce((a, e) => a + (e.b.bytes || 0), 0);
  if (tot <= lim) return;
  syncCombo();
  const want = wanted(), drop = e => { e.m.delete(e.key); tot -= e.b.bytes || 0; BSTAT.evictions++; };
  // 1. ненужные сейчас наборы, давно не звучавшие — первыми
  for (const e of all().filter(e => e.b !== keep && e.b.bytes > 0 && !want.has(e.id)).sort((x, y) => x.b.used - y.b.used)) { if (tot <= lim) return; drop(e); }
  // 2. нужные не помещаются: слои с низким приоритетом — на живой синтез (их наборы, в том числе недосчитанные, уходят)
  for (const k of NOBANK_ORDER) {
    if (tot <= lim) return;
    const mine = all().filter(e => e.m === SBANK && want.get(e.id) === k);
    if (!mine.length) continue;
    NB.off.add(k);
    all().filter(e => e.m === SBANK && e.key.startsWith(k + '|')).forEach(drop);
  }
  // 3. остались одни колокольчики (очень длинный перекат): давно не звучавшие наборы
  for (const e of all().filter(e => e.b !== keep && e.b.bytes > 0).sort((x, y) => x.b.used - y.b.used)) { if (tot <= lim) return; drop(e); }
}
export const bankInfo = () => { const mb = m => +([...m.values()].reduce((a, b) => a + (b.bytes || 0), 0) / 1048576).toFixed(1);
  return {chimeSets:BANK.size, strikeSets:SBANK.size, chimeMB:mb(BANK), strikeMB:mb(SBANK), maxMB:MEM.mb, ...BSTAT, live:[...NB.off],
    pending:[...BANK.values()].filter(b => !b.bufs).length + [...SBANK.values()].filter(b => b.bufs.length < b.want && performance.now() - b.at < 15000).length}; };
/** Копия первых n отсчётов (большой буфер офлайн-рендера освобождается), плавный хвост fadeS секунд */
function trimBuf(ac, d, n, sr, fadeS) {
  const fadeN = Math.min(n, Math.floor(sr * fadeS)), out = ac.createBuffer(1, n, sr), o = out.getChannelData(0);
  o.set(d.subarray(0, n));
  for (let i = n - fadeN; i < n; i++) o[i] *= (n - i) / fadeN;
  return out;
}

/* Колокольчики: каждая трубка лада считается один раз в буфер (OfflineAudioContext), удар = один BufferSource.
   Ключ — тембр + частота + лёгкий режим; при перекате частот наборы остаются в памяти (в пределах MEM.mb). */
const CHIME_MAX_S = 10;   // было 7: хвост металлических трубок обрезался на −34 дБ
export function chimeTubes(kind, f) {
  const C = CHIME[kind] || CHIME.metal, base = I.fold(f, C.lo, C.hi);
  return I.SCALES[C.scale].map(r => base * r);
}
function chimeBank(kind, f) {
  const key = kind + '|' + fkey(f);
  let b = BANK.get(key);
  if (b) { b.used = performance.now(); return b.bufs; }
  b = {bufs:null, bytes:0, used:performance.now()}; BANK.set(key, b); BSTAT.renders++;
  const sr = E.ac.sampleRate, lite = S.lite, ac = E.ac;
  // каждая трубка — отдельной задачей: сборка графа заметно ест главный поток, а «Далее» в шторке должно отвечать сразу
  const one = fq => new Promise(r => setTimeout(r, 0)).then(() => {
    if (BANK.get(key) !== b) throw new Error('evicted');
    const len = Math.ceil(sr * CHIME_MAX_S), oc = new OfflineAudioContext(1, len, sr);
    const {end} = I.capture(() => I.chimeHit(oc, oc.destination, fq, 0, 1, kind, {modes:lite ? LITE_MODES.chimes : 0}));
    const n = Math.min(len, Math.ceil(sr * (end + .05)));
    return oc.startRendering().then(buf => trimBuf(ac, buf.getChannelData(0), n, sr, .4));
  });
  Promise.all(chimeTubes(kind, f).map(one))
    .then(bufs => { b.bufs = bufs; b.bytes = bufs.reduce((a, x) => a + x.length * 4, 0); trimMem(b); if (E.X && E.ac === ac) tick(E.ac.currentTime); })
    .catch(() => { if (BANK.get(key) === b) BANK.delete(key); });
  return null;
}

/* Удары чаш, колоколов и камертона — тоже заранее в буферы: 2–3 варианта на тембр + частоту (у каждого свой угол
   и высота удара и своя сила), удар = один BufferSource вместо 15–40 узлов. «Паспорт» чаши (частоты мод, расщепление)
   у вариантов общий — с живым синтезом это одна и та же чаша. Сила удара — громкостью, панорама — при игре.
   Пока буферы считаются (по одному варианту за задачу, без блокировки интерфейса), удар играет живой синтез.
   cap — длина буфера (с); если хвост длиннее, последние 3 с плавно уводятся в ноль (там уже ниже −45 дБ). */
const SB = {bowl:{vel:[.62, .75, .88], h:[.5, .15, .85], cap:42}, bell:{vel:[.8, .9], cap:50}, fork:{vel:[.7, .85], cap:16},
  gong:{vel:[.62, .85], cap:48}};
const SB_TIM = {crystal:{vel:[.68, .84], h:[.3, .7], cap:60},   // кварц звенит до минуты: два варианта, чтобы уложиться в память
  large:{vel:[.66, .84], h:[.4, .7], cap:50}, small:{vel:[.66, .84], h:[.3, .7], cap:30}};
/* Набор чаш: 3–7 чаш, у каждой своя частота — по одному варианту (силу удара даёт громкость), 20 с с плавным хвостом
   4 с: семь чаш — около 27 МБ вместо 40, остаётся место для переката и других слоёв.
   Гонг: мягкий удар — свои тёмные варианты; разогрев — ещё тихий вариант 0,22 на 30 с для мягких ударов серии. */
const SB_VAR = {'~s':{vel:[.72], h:[.5], cap:20}, '~soft':{vel:[.4, .52], cap:48}, '~rnorm':{vel:[.22, .62, .85], cap:[30, 48, 48]}, '~rsoft':{vel:[.22, .45], cap:[30, 48]}};
const VEL_GAIN = {bowl:1, bell:1, gong:1, fork:0};   // у камертона сила меняет только призвук, не громкость
/** fx — точная частота (уже перенесённая в диапазон тембра) */
function strikeBank(k, tim, fx, T) {
  const vk = vkey(k), key = k + '|' + tim + vk + '|' + fkey(fx);
  let b = SBANK.get(key);
  if (b) { b.used = performance.now(); return b.bufs.length ? b : null; }
  syncCombo(); if (NB.off.has(k)) return null;   // этому слою в нынешнем сочетании буферы не по карману памяти
  b = {bufs:[], bytes:0, used:performance.now(), last:-1, at:performance.now()}; SBANK.set(key, b); BSTAT.renders++;
  const ac = E.ac, sr = ac.sampleRate, lite = S.lite, C = SB_VAR[vk] || SB_TIM[tim] || SB[k], modes = lite ? LITE_MODES[k] : 0;
  b.want = C.vel.length;
  const one = i => new Promise(r => setTimeout(r, 0)).then(() => {
    if (SBANK.get(key) !== b) throw new Error('evicted');
    const velocity = C.vel[i], cap = Array.isArray(C.cap) ? C.cap[i] : C.cap, len = Math.ceil(sr * cap), oc = new OfflineAudioContext(1, len, sr);
    const end = T.exact(oc, oc.destination, fx, 0, {modes, lite, pan:0, velocity, h:C.h ? C.h[i] : undefined, theta:k === 'gong' ? .7 + i : undefined});
    const n = Math.min(len, Math.ceil(sr * (end + .05)));
    return oc.startRendering().then(buf => {
      if (SBANK.get(key) !== b) throw new Error('evicted');
      const out = trimBuf(ac, buf.getChannelData(0), n, sr, n === len ? (vk === '~s' ? 4 : 3) : .4);
      b.bufs.push({buf:out, velocity}); b.bufs.sort((x, y) => x.velocity - y.velocity);
      b.bytes += n * 4; trimMem(b);
    });
  });
  C.vel.reduce((p, _, i) => p.then(() => one(i)), Promise.resolve()).catch(() => { if (SBANK.get(key) === b && !b.bufs.length) SBANK.delete(key); });
  return null;
}
/** буферы слоя k ещё считаются (для гонга: подождать их, а не играть тяжёлый живой синтез) */
const bankPending = (k, tim, fx) => { const b = SBANK.get(k + '|' + tim + vkey(k) + '|' + fkey(fx)); return !!b && b.bufs.length < b.want && performance.now() - b.at < 15000; };
/** Вариант буфера, ближайший по силе удара; тот же, что в прошлый раз, — только если другого нет */
function pickVariant(b, v) {
  const order = b.bufs.map((x, i) => i).sort((i, j) => Math.abs(b.bufs[i].velocity - v) - Math.abs(b.bufs[j].velocity - v));
  const i = order[0] === b.last && order.length > 1 ? order[1] : order[0];
  b.last = i; return b.bufs[i];
}
export const gainTable = {TIMBRE, CHIME, pickSet};   // для тестов

/* ---------- граф микса ---------- */
/** o.fade — своё нарастание, с (2.0: быстрый звук с «Слушать» слышен сразу, без 6 с мягкого старта) */
export function startMix(o = {}) {
  const wasPaused = E.paused; init(); const restart = !!E.mode; if (restart) stop(false, true, wasPaused);
  const ac = E.ac;
  if (S.wave.on && S.wave.list.length) S.base = S.wave.list[0];
  const t = ac.currentTime, bus = ac.createGain(), fade = restart ? fadeIn(true, false) : o.fade > 0 ? o.fade : fadeIn(restart, false);
  bus.gain.value = 0;   // hold() читает .value: до первого такта звука там было бы 1 по умолчанию
  bus.gain.setValueAtTime(0, t); bus.gain.linearRampToValueAtTime(1, t + fade); bus.connect(E.out);
  const g = {}, sends = [];
  for (const k in S.L) {
    g[k] = ac.createGain(); g[k].gain.value = lv(k); g[k].connect(bus);   // «Бесконечный режим» подхватит первый такт
    if (SEND[k]) { const s = ac.createGain(); s.gain.value = SEND[k]; g[k].connect(s); s.connect(E.rv.send); sends.push(s); }
  }
  E.rv.wet.connect(bus);
  const t1 = osc(S.base), t2 = osc(S.L.tone2.f), ob = osc(sub(S.base));
  t2.connect(g.tone2); ob.connect(g.body);
  // «Бесконечный режим»: узел дрейфа тона (EVO.drift = 0 — частота не плывёт) и гармонический дрон (квинта .45 + октава .55)
  // f0 — «тень» частоты основного тона: те же события автоматизации, что у t1 (значения совпадают);
  // обертоны ореола получают частоту f0 × r — отношения точны в любой момент, и на переходах, и после пересборки
  const f0 = ac.createConstantSource(); f0.offset.value = S.base; f0.start();
  const dl = osc(1 / rand(60, 180)), dg = ac.createGain(); dg.gain.value = 0; dl.connect(dg); dg.connect(t1.frequency); dg.connect(f0.offset);
  const h5 = osc(S.base * 1.5), h8 = osc(S.base * 2), hg = ac.createGain(), h5g = ac.createGain(), h8g = ac.createGain();
  hg.gain.value = 0; h5g.gain.value = .45; h8g.gain.value = .55; h5.connect(h5g); h8.connect(h8g); h5g.connect(hg); h8g.connect(hg); hg.connect(g.tone1);
  const m = ac.createChannelMerger(2), c = binC(S.base), bl = osc(c), br = osc(c + S.L.bin.beat);
  bl.connect(m, 0, 0); br.connect(m, 0, 1); m.connect(g.bin);
  // 2.0: слоя «Фон» больше нет — шум, вода и остальное звучат слотами (amb.js, ambSync ниже)
  E.X = {t0:t, fadeEnd:t + fade, bus, g, sends, t1, f0, t2, ob, bl, br, dg, hg, h5, h8, h5g, src:[t1, f0, t2, ob, bl, br, dl, h5, h8], pending:[],
       timeline:[{t, f:S.base}], next:{bowl:t + .4, bell:t + 4, gong:t + 5, chimes:t + 2, fork:t + 6}, rub:null, evo:newEvo(), bset:{i:-1, run:0, dir:1}, groll:0,
       gust:{p:rand(3, 6), ph:rand(0, 6.28)}, stats:{voices:0, cuts:0, banked:0}, waveNext:t + S.wave.hold, widx:0, soft:0, live:null, liveOld:null};
  // «Звучание тона»: основной генератор идёт в слой через ореол (при «Ровном» — просто несколько gain-узлов)
  E.X.live = halo(t1, g.tone1, S.base, {...liveOpts(S.base), fsrc:f0}); E.X.src.push(...E.X.live.nodes);
  setRoom(S.room); E.mode = 'mix'; S.last = 'mix'; save();
  ambSync();
  W.wall = 0; W.bad = 0;
  if (S.evo) evoVoices(t);
  syncRub();
  started(); tick(t);
}
/* ---------- «Звучание тона» основного тона (living.js) ---------- */
/** Выключенный основной тон не тратит генераторы на ореол */
export const liveMode = () => S.L.tone1.on ? S.L.tone1.live : 'flat';
/** Что слышно рядом с тоном — от этого зависит, какие обертоны создаются */
export const liveOpts = f => ({mode:liveMode(), lite:S.lite, evo:!!S.evo, bowl:!!S.L.bowl.on, tone2:!!S.L.tone2.on, bin:!!(S.L.bin.on && binOn())});
const LT = {t:0};
/** Частота основного генератора в момент t — по расписанию (переходы setTarget: f + (f0 − f)·e^(−(t − at)/tau)).
 *  Точнее, чем .value (оно обновляется с запаздыванием): новый ореол во время перехода начинается ровно в такт */
export function t1At(t) {
  const X = E.X; let v = X.timeline[0].from ?? X.timeline[0].f, prev = v;
  for (const e of X.timeline) {
    if (e.at != null) { if (e.at > t) break; v = t - e.at >= GLIDE_DONE * e.tau ? e.f : e.f + (prev - e.f) * Math.exp(-(t - e.at) / e.tau); prev = e.f; }
    else if (e.t <= t) { v = prev = e.f; } else break;
  }
  return v;
}
/** Переход setTarget движок (Chrome) считает законченным через 10 постоянных времени: значение ровно равно цели */
const GLIDE_DONE = 10;
/** основа сейчас в переходе (перекат или уход «Бесконечного режима»)? */
const gliding = t => E.X.timeline.some(e => e.at != null && e.at <= t + .05 && t < e.at + 5 * e.tau);
/** Пересобрать ореол, если изменился режим или состав (плавный переход 2 с; уходящий — не больше одного).
 *  auto — из такта расписания: состав поменялся из-за частоты — ждём конца перехода основы */
export function syncLive(auto) {
  clearTimeout(LT.t); LT.t = 0;
  const X = E.X; if (!X) return false;
  const now = E.ac.currentTime, f = freqAt(now), o = liveOpts(f), want = sigOf(livePlan(f, o));
  if (want === X.live.sig || (auto && want.split('|')[0] === X.live.mode && gliding(now))) return false;
  swapHalo(X, X.t1, X.g.tone1, t1At(now), o);
  // перекат и смена основы уже расписаны наперёд для основного тона — повторяем их и для нового ореола
  // (новый ореол начат с точной частоты основы сейчас; дальше — к нынешней цели и по всем будущим переходам)
  let cur = null; for (const e of X.timeline) if ((e.at ?? e.t) <= now) cur = e;
  if (cur) X.live.setFreq(cur.f, now, cur.at != null ? cur.tau : .03);
  X.timeline.forEach(e => { if (e.at != null && e.at > now) X.live.setFreq(e.f, e.at, e.tau); });
  if (S.evo) { hold(X.hg.gain, now); glideTo(X.hg.gain, harmLevel(now), now, 1); }
  return true;
}
/** Смена режима из интерфейса: через 300 мс тишины (30 нажатий за секунду — один переход) */
export function liveSoon() { clearTimeout(LT.t); LT.t = setTimeout(() => { LT.t = 0; if (E.X) syncLive(); if (E.P) pureLive(); }, 300); }
/** Пение по краю: включить / выключить / пересобрать постоянный слой под текущие настройки */
export function syncRub(glide = .3) {
  const X = E.X; if (!X) return;
  const now = E.ac.currentTime, L = S.L.bowl, want = !!(L.on && L.tim === 'rub');
  const f = I.fold(freqAt(now), RUB.lo, RUB.hi), key = (S.lite ? 'l' : 'f') + (S.space ? 's' : '');
  if (X.rub && (!want || X.rub.key !== key)) {
    const old = X.rub; old.release(now, want ? 2 : 3); X.rub = null;
    // отпущенный «дрон» остановится сам (release ставит stop) — убираем его из списка постоянных генераторов
    const gone = new Set(old.nodes); X.src = X.src.filter(n => !gone.has(n));
    old.nodes[0].onended = () => { try { old.vg.disconnect(); } catch (e) {} };   // конец жизни: отключаем от графа
  }
  if (want && !X.rub) {
    const vg = E.ac.createGain(); vg.gain.value = RUB.gain; vg.connect(X.g.bowl);
    X.rub = I.rubDrone(E.ac, vg, f, now + .02, {lite:S.lite, pan:S.space ? rand(-.25, .25) : 0, swell:X.rub === null && now - X.t0 < 1 ? 2.5 : 1.6});
    X.rub.key = key; X.rub.f = f; X.rub.vg = vg;
    X.src.push(...X.rub.nodes);
  } else if (want && Math.abs(X.rub.f - f) > 1e-6) { X.rub.setFreq(f, now, Math.max(glide / 4, .02)); X.rub.f = f; }
}
export const applyL = (k, tau = .4) => { if (E.X) { const t = E.ac.currentTime; glideTo(E.X.g[k].gain, gl(k, t), t, tau); if (!LT.t) syncLive(); } };
/** «Бесконечный режим»: громкости слоёв — к плывущим значениям (каждые EVO.every с; hold не даёт копиться событиям) */
function evoTick(now) {
  const X = E.X; if (!S.evo || now - X.evo.last < EVO.every) return;
  X.evo.last = now;
  for (const k in S.L) { if (!lv(k)) continue; const p = X.g[k].gain; hold(p, now); glideTo(p, gl(k, now + EVO.every), now, EVO.every * .6); }
  hold(X.hg.gain, now); glideTo(X.hg.gain, harmLevel(now + EVO.every), now, EVO.every);
  hold(X.h5g.gain, now); glideTo(X.h5g.gain, fifthOk(now) ? .45 : 0, now, 1);
}
/** тихий гармонический дрон (квинта + октава к основному тону): то появляется, то уходит, полнее в середине сессии.
 *  При «Объёмном» его заменяют обертоны ореола (иначе две октавы в одной частоте) */
export const harmLevel = t => { const X = E.X; if (!S.evo || !X || (X.live && X.live.mode === 'wide')) return 0; const Ev = X.evo;
  return EVO.harm * evoArc(t) * (.5 + .5 * Math.sin(6.2832 * t / Ev.hp + Ev.hph)); };
/** квинта дрона — по тем же правилам, что пара квинта/кварта ореола: не со вторым тоном, бинауралом и не ниже 250 Гц */
const fifthOk = t => !(S.L.tone2.on || (S.L.bin.on && binOn()) || freqAt(t) < 250);
/** «Бесконечный режим»: дрейф тона и дрон включить / выключить (плавно) */
function evoVoices(now) {
  const X = E.X; hold(X.dg.gain, now); glideTo(X.dg.gain, S.evo ? EVO.drift : 0, now, 3);
  hold(X.hg.gain, now); glideTo(X.hg.gain, harmLevel(now), now, 2);
  hold(X.h5g.gain, now); glideTo(X.h5g.gain, fifthOk(now) ? .45 : 0, now, 1);
}
/** внеплановые тихие удары: раз в 1,5–5 минут — одним из включённых слоёв ударов */
function evoEvents(now, H) {
  const X = E.X, Ev = X.evo; if (!S.evo) { Ev.evNext = 0; return; }
  if (!Ev.evNext) Ev.evNext = now + rand(EVO.eventMin, EVO.eventMax);
  while (Ev.evNext < H) {
    const t = Ev.evNext, ks = ['bowl', 'bell', 'chimes', 'fork'].filter(k => S.L[k].on && !(k === 'bowl' && S.L.bowl.tim === 'rub'));
    Ev.evNext = t + rand(EVO.eventMin, EVO.eventMax);
    if (!ks.length) continue;
    const k = ks[Math.floor(Math.random() * ks.length)];
    if (k === 'bowl') X.soft = 1;   // тихий удар
    strike(k, Math.max(t, now + .05)); X.stats.events = (X.stats.events || 0) + 1;
  }
}
/** включили / выключили «Бесконечный режим» */
export function evoChanged() {
  const X = E.X; if (!X) return;
  const now = E.ac.currentTime; X.evo.last = -1;
  for (const k in S.L) { const p = X.g[k].gain; hold(p, now); glideTo(p, gl(k, now), now, 1.5); }
  syncLive();   // длинная волна ореола в бесконечном режиме выключена
  evoVoices(now);
  if (X.evo.away && !(S.evo && S.evoGlide)) { X.evo.away = false; glideBase(S.base, now + .05, 8, true); }
  X.evo.gNext = 0;
  rebuildFuture();
}
/** Плавно перевести основу (тоны, ореол, бинауральный ритм, пение по краю, удары) на f с момента t за glide с.
 *  evo — уход «Бесконечного режима» к родственной частоте: удары играют готовые буферы основы со сдвигом высоты */
function glideBase(f, t, glide, evo) {
  const X = E.X, tau = Math.max(glide / 4, .05), c = binC(f);
  glideTo(X.t1.frequency, f, t, tau); glideTo(X.f0.offset, f, t, tau); glideTo(X.ob.frequency, sub(f), t, tau);
  glideTo(X.bl.frequency, c, t, tau); glideTo(X.br.frequency, c + S.L.bin.beat, t, tau);
  glideTo(X.h5.frequency, f * 1.5, t, tau); glideTo(X.h8.frequency, f * 2, t, tau);
  X.live.setFreq(f, t, tau);   // уровни обертонов под новую основу (частоту они берут из f0)
  if (X.rub) { X.rub.f = I.fold(f, RUB.lo, RUB.hi); X.rub.setFreq(X.rub.f, t, tau); }
  ambBase(f, t);   // 2.0: голоса (Ом, хор) — за основой
  X.timeline.push({t:t + glide * .5, f, evo:!!evo, at:t, tau});
}
/** родственные частоты для редкой смены основы: кварта, квинта, терция вверх и вниз, в пределах 60…1000 Гц */
export const relatedFreqs = f => [4 / 3, 3 / 2, 5 / 4, 3 / 4, 2 / 3, 4 / 5].map(r => Math.round(f * r * 10) / 10).filter(x => x >= 60 && x <= 1000);
/** запись расписания частоты, действующая в момент t: {f, evo} */
const entryAt = t => { const X = E.X; let r = X.timeline[0]; for (const e of X.timeline) { if (e.t <= t) r = e; else break; } return r; };
export const freqAt = t => E.X ? entryAt(t).f : S.base;
/** Уход основы в «Бесконечном режиме» (не перекат, не линейка): удар — готовый буфер основы, высота — playbackRate.
 *  Сдвиг сводится к ±полоктавы (октавный эквивалент цели), чтобы тембр почти не менялся; память не растёт. */
function excursion(t) {
  const e = entryAt(t); if (!e.evo || Math.abs(e.f - S.base) < 1e-6) return null;
  let r = e.f / S.base; while (r > Math.SQRT2) r /= 2; while (r < Math.SQRT1_2) r *= 2;
  return r;
}

/* ---------- голоса ---------- */
const active = (p, at) => !p.dead && p.t <= at + 1e-4 && p.stopAt > at;
/** примерный уровень голоса в момент at (для выбора, кого приглушить) */
function level(p, at) {
  const base = p.peak * (lv(p.k) + 1e-6);
  if (at <= p.sus) return base;
  return base * Math.pow(10, -3 * (at - p.sus) / Math.max(.5, p.end - p.sus));
}
/** приглушить голос за 0,3 с начиная с at и остановить его генераторы */
function cut(p, at, dur = BUDGET.cut) {
  const g = p.vg.gain;
  hold(g, at); g.setValueAtTime(p.g0, at); g.linearRampToValueAtTime(0, at + dur);
  p.nodes.forEach(n => { try { n.stop(at + dur + .02); } catch (e) {} });
  p.stopAt = at + dur + .02; p.cutAt = at;
}
/** Бюджет полифонии: не больше BUDGET.strikes звучащих ударов (чаша, колокол, камертон), BUDGET.chimes
 *  колокольчиков и BUDGET.osc генераторов. Лишнее — самый тихий (при равенстве — самый старый) голос,
 *  он затихает за 0,3 с. Проверяем в момент нового удара и в каждый следующий момент начала удара,
 *  на который он накладывается (слои могут перерасписываться не по порядку). */
function enforce(nv) {
  const X = E.X;
  const times = [nv.t, ...X.pending.filter(q => !q.dead && q.t > nv.t && q.t < nv.stopAt).map(q => q.t)].sort((a, b) => a - b);
  for (const at of times) {
    const all = X.pending.filter(p => active(p, at) && !(p.cutAt != null && p.cutAt <= at));
    let n = all.reduce((a, p) => a + p.n, 0) + BUDGET.base + liveN(X) + (X.rub ? X.rub.n : 0);
    const victim = list => {
      let vi = 0, best = Infinity;
      list.forEach((p, i) => { const l = level(p, at); if (l < best - 1e-9 || (Math.abs(l - best) <= 1e-9 && p.t < list[vi].t)) { best = l; vi = i; } });
      return list.splice(vi, 1)[0];
    };
    for (const pool of ['strikes', 'chimes', 'set', 'big']) {
      const list = all.filter(p => pool === 'big' ? p.big : p.pool === pool);
      while (list.length > BUDGET[pool]) { const v = victim(list); all.splice(all.indexOf(v), 1); cut(v, at); n -= v.n; X.stats.cuts++; }
    }
    while (all.length && n > BUDGET.osc) { const v = victim(all); cut(v, at); n -= v.n; X.stats.cuts++; }
  }
}
/** генераторы ореола: нынешний + уходящий (не больше одного) */
const liveN = X => (X.live ? X.live.n : 0) + (X.liveOld ? X.liveOld.n : 0);
function retire(p) {
  if (p.gone) return; p.gone = p.dead = true; clearTimeout(p.vib);
  p.nodes.forEach(o => { try { o.disconnect(); } catch (e) {} });
  try { p.vg.disconnect(); } catch (e) {}
}

const acNow = () => E.ac.currentTime;
/** Набор чаш: следующая чаша по узору. round — по кругу, random — случайная (не та же), cascade — ряд сверху вниз,
 *  потом снизу вверх (без повтора крайней), между рядами пауза */
function pickSet(n, pat) {
  const B = E.X.bset;
  if (pat === 'round') B.i = (B.i + 1) % n;
  else if (pat === 'random') { let j = Math.floor(Math.random() * n); if (n > 1 && j === B.i) j = (j + 1 + Math.floor(Math.random() * (n - 1))) % n; B.i = j; }
  else {   // каскад: ряд сверху вниз, затем обратно — крайняя чаша на развороте не повторяется (6…0, 1…6, 5…0)
    if (B.run <= 0) { B.dir = -B.dir; B.run = B.i < 0 ? n : n - 1; if (B.i < 0) B.i = B.dir < 0 ? n : -1; }
    B.i += B.dir; B.run--;
  }
  B.i = Math.max(0, Math.min(B.i, n - 1)); return B.i;
}
function strike(k, t) {
  const X = E.X, ac = E.ac, L = S.L[k], lite = S.lite, xr = excursion(t), f = xr ? S.base : freqAt(t);   // xr — сдвиг высоты готового буфера
  const o = {modes:lite ? LITE_MODES[k] : 0, lite};
  let play, g0, peak = 1, sus = t, vibOn = false; const extra = [];
  if (k === 'chimes') {
    const bufs = chimeBank(L.tim, f), rate = xr || 1; if (!bufs) return false;
    const i = Math.floor(Math.random() * bufs.length), wind = {1:.3, 2:.5, 4:.8}[L.ev] || .5;
    const gust = .5 + .5 * Math.sin(6.283 * t / X.gust.p + X.gust.ph);
    const vel = Math.min(1, Math.max(.1, rand(.25, .75) + .3 * gust * wind));
    const pan = S.space ? -.8 + 1.6 * i / Math.max(1, bufs.length - 1) + rand(-.1, .1) : 0;
    g0 = I.CHIME_GAIN[L.tim] * (CHIME[L.tim] || CHIME.metal).g; peak = .6 * vel;
    play = (c, d) => {
      const dd = pan && c.createStereoPanner ? (() => { const p = c.createStereoPanner(); p.pan.value = pan; p.connect(d); return p; })() : d;
      const hit = (tt, v) => { const s = c.createBufferSource(), g = c.createGain(), dur = bufs[i].duration / rate; s.buffer = bufs[i]; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(dd); s.start(tt); s.stop(tt + dur + .01); extra.push(s); return tt + dur; };
      let e = hit(t, vel);
      if (Math.random() < .2) e = Math.max(e, hit(t + rand(.03, .09), vel * .35));   // язычок отскочил
      return e;
    };
  } else {
    const tim = k === 'fork' ? 'fork' : L.tim, T = TIMBRE[k][tim] || Object.values(TIMBRE[k])[0];
    g0 = T.g;
    const spread = {bowl:.7, bell:.5, gong:.35, fork:.4}[k];
    o.pan = S.space ? rand(-spread, spread) * (tim === 'rub' ? .4 : 1) : 0;
    // сила удара: нормальное распределение (у чаши ±0,12 вокруг 0,75 ≈ ±1,5 дБ; повтор во «фразе» — тихий)
    o.velocity = k === 'bell' ? Math.min(.97, Math.max(.6, .85 + .07 * gauss()))
      : k === 'gong' ? (L.hit === 'soft' ? Math.min(.52, Math.max(.36, .45 + .05 * gauss())) : Math.min(.9, Math.max(.58, .75 + .08 * gauss())))
      : (k === 'bowl' && X.soft ? rand(.35, .5) : Math.min(.95, Math.max(.45, .75 + .12 * gauss())));
    if (tim === 'rub') return true;   // пение по краю звучит постоянным слоем (syncRub), ударов нет
    let fx = I.fold(f, T.lo, T.hi);
    if (k === 'bowl' && isSet()) {   // набор чаш: какая чаша — по узору; панорама — по месту чаши в ряду
      const fs = setFreqs(f), i = pickSet(fs.length, L.pat);
      fx = fs[i];
      // готовим заранее следующую ещё не посчитанную чашу набора (по одной за удар — без всплеска нагрузки)
      const miss = fs.find(x => x !== fx && !SBANK.has('bowl|' + L.tim + vkey('bowl') + '|' + fkey(x)));
      if (miss) strikeBank('bowl', L.tim, miss, T);
      if (S.space) o.pan = -.6 + 1.2 * i / Math.max(1, fs.length - 1) + rand(-.08, .08);
      o.velocity = L.pat === 'cascade' ? rand(.5, .66) : rand(.55, .8);
    }
    // гонг с разогревом: первый раз — всегда, потом примерно каждый третий

    vibOn = S.vib && (k === 'bowl' || k === 'bell' || k === 'gong');
    let bank = strikeBank(k, tim, fx, T);
    if (bank && k === 'gong' && L.roll && (bank.bufs[0].velocity > .3 || bank.bufs.length < 2)) bank = null;   // для разогрева нужны и тихий, и основной вариант
    if (!bank && k === 'gong' && !NB.off.has('gong') && bankPending(k, tim, fx) && t < acNow() + 6) return false;   // подождём буферы: живой гонг тяжёл
    const roll = k === 'gong' && L.roll && (X.groll++ === 0 || Math.random() < .35);   // после ожидания буферов: первый гонг — всегда с разогревом
    if (bank) {
      const main = k === 'gong' && L.roll ? {...bank, bufs:bank.bufs.filter(x => x.velocity > .3)} : bank;
      const vb = pickVariant(main, o.velocity), pan = o.pan; bank.last = main.last;
      if (VEL_GAIN[k]) g0 *= (.3 + .7 * o.velocity) / (.3 + .7 * vb.velocity);   // громкость как у живого синтеза при этой силе
      X.stats.banked++;
      const plan = roll ? I.gongRollPlan(o.velocity) : [{dt:0, v:o.velocity}], soft = bank.bufs[0];
      play = (c, d) => {
        let dd = d; if (pan && c.createStereoPanner) { dd = c.createStereoPanner(); dd.pan.value = pan; dd.connect(d); }
        let e = t;
        plan.forEach((h, j) => {
          const last = j === plan.length - 1, B = last ? vb : soft, s = c.createBufferSource(), rate = xr || 1, dur = B.buf.duration / rate; s.buffer = B.buf; s.playbackRate.value = rate;
          let out = dd;
          if (!last) { const g = c.createGain(); g.gain.value = (.3 + .7 * h.v) / (.3 + .7 * soft.velocity) * (.3 + .7 * vb.velocity) / (.3 + .7 * o.velocity); g.connect(dd); out = g; }   // vg уже умножен на силу основного удара
          s.connect(out); s.start(t + h.dt); s.stop(t + h.dt + dur + .01); extra.push(s);
          e = Math.max(e, t + h.dt + dur);
        });
        return e;
      };
    } else {
      // живой синтез: гонг без готовых буферов — облегчённый (иначе ~70 генераторов на удар)
      const ol = k === 'gong' ? {...o, lite:true, modes:LITE_MODES.gong, roll} : o, fz = fx * (xr || 1);   // уход основы: сразу в нужной высоте
      play = (c, d) => T.exact(c, d, fz, t, ol);
    }
  }
  const vg = ac.createGain(); vg.gain.value = g0; vg.connect(X.g[k]);
  const cap = I.capture(() => play(ac, vg)), end = cap.end, nodes = cap.nodes.concat(extra);
  if (!nodes.length) { vg.disconnect(); return true; }
  // набор чаш — свой пул (BUDGET.set): каскад из 7 готовых чаш (по 1 узлу) звучит целиком и не вытесняет гонг и колокол
  const p = {t, k, end, stopAt:end, sus, nodes, n:nodes.length, vg, g0, peak, vibOn, vib:0, dead:false, big:k === 'bowl' && L.tim === 'large', pool:k === 'chimes' ? 'chimes' : k === 'bowl' && isSet() ? 'set' : 'strikes'};
  X.pending.push(p); X.stats.voices++;
  enforce(p);
  // конец жизни: когда все генераторы голоса отыграли — отключаем его от графа
  let left = nodes.length;
  nodes.forEach(nd => { nd.onended = () => { if (--left <= 0) retire(p); }; });
  if (vibOn && !E.paused) p.vib = setTimeout(() => vibrate(k), Math.max(0, (t - ac.currentTime) * 1000));
  return true;
}
const iv = (k, t) => {
  const L = S.L[k];
  // Живой игрок: интервалы логнормальные (у чаши σ 0,22 → разброс ≈22 % вместо 8,7 % у равномерного ±15 %),
  // иногда — «фраза»: тихий повтор через 2,5–4 с (X.soft — пометка для силы следующего удара).
  if (k === 'bowl') {
    if (L.tim === 'rub') return 5;
    const X = E.X;
    if (isSet()) {   // каскад: чаши ряда через 1,5–2,3 с, между рядами — долгая пауза
      if (L.pat === 'cascade') return X.bset.run > 0 ? rand(1.5, 2.3) : L.ev * 1.8 * lognorm(.2);
      return L.ev * lognorm(.22);
    }
    if (!X.soft && Math.random() < .12) { X.soft = 1; return rand(2.5, 4); }
    X.soft = 0; return L.ev * lognorm(.22);
  }
  if (k === 'bell' || k === 'fork' || k === 'gong') return L.ev * lognorm(k === 'gong' ? .15 : .12);
  // колокольчики: пуассоновский поток с порывами ветра; ev 1/2/4 — редко/средне/часто
  const X = E.X, gust = .5 + .5 * Math.sin(6.283 * t / X.gust.p + X.gust.ph);
  const rate = (L.ev / 3.2) * (.4 + 1.2 * gust);
  return Math.min(12, .08 - Math.log(1 - Math.random()) / rate);
};

/** Убрать будущие (ещё не начавшиеся) удары слоя k (или всех). → {k: самое раннее отменённое время} */
export function cancelPending(k) {
  const X = E.X; if (!X) return {};
  const now = E.ac.currentTime, first = {};
  X.pending = X.pending.filter(p => {
    if (!p.dead && p.t > now + .05 && (!k || p.k === k)) {
      first[p.k] = Math.min(first[p.k] ?? Infinity, p.t);
      clearTimeout(p.vib); p.dead = true;
      p.nodes.forEach(o => { try { o.stop(); } catch (e) {} try { o.disconnect(); } catch (e) {} });
      try { p.vg.disconnect(); } catch (e) {}
      return false;
    }
    if (p.stopAt < now - 1) { retire(p); return false; }   // жёсткий конец жизни, если onended не пришёл
    return !p.dead;
  });
  return first;
}
/** Пересобрать уже расписанное будущее с теми же моментами ударов (лёгкий режим, смена «ванны») */
export function rebuildFuture(k) {
  const X = E.X; if (!X) return;
  const first = cancelPending(k);
  for (const kk in first) X.next[kk] = Math.min(X.next[kk], first[kk]);
  tick(E.ac.currentTime);
}
/** Удары слоя k заново, начиная почти сразу (после смены тембра / интервала / включения) */
export function restartLayer(k, delay = 1) {
  const X = E.X; if (!X) return;
  if (k === 'bowl') syncRub();
  cancelPending(k); X.next[k] = E.ac.currentTime + delay; tick(E.ac.currentTime);
}
/* перестроить расписание после ручного изменения частоты */
export function resched(glide = .15) {
  const X = E.X; if (!X) return; const now = E.ac.currentTime, tau = Math.max(glide / 4, .02), c = binC(S.base);
  cancelPending();
  const v1 = X.t1.frequency.value;
  X.timeline = [{t:now, f:S.base, at:now, tau, from:v1}];   // from — откуда пойдёт переход (hold читает то же .value)
  holdTo(X.f0.offset, now, v1); glideTo(X.f0.offset, S.base, now, tau);
  for (const [o, v] of [[X.t1, S.base], [X.ob, sub(S.base)], [X.bl, c], [X.br, c + S.L.bin.beat], [X.t2, S.L.tone2.f], [X.h5, S.base * 1.5], [X.h8, S.base * 2]]) { hold(o.frequency, now); glideTo(o.frequency, v, now, tau); }
  X.live.setFreq(S.base, now, tau, true);
  ambBase(S.base, now);
  X.evo.evNext = 0;
  X.next = {bowl:now + .3, bell:now + (S.L.bell.on ? 1.5 : 0), gong:now + (S.L.gong.on ? 2 : 0), chimes:now + .6, fork:now + (S.L.fork.on ? 2.5 : 0)};
  X.bset.run = 0; X.evo.away = false; X.evo.gNext = 0;
  X.widx = Math.max(0, S.wave.list.indexOf(S.base));
  X.waveNext = now + S.wave.hold;
  syncRub(glide);
  tick(now);
}

/* ---------- лёгкий режим ---------- */
// Если аудиопоток не успевает считать, включаем лёгкий режим сами. Где браузер отдаёт счётчик провалов звука
// (AudioContext.playbackStats в новых версиях Chrome), смотрим прямо на него: он копится и при погашенном экране.
// Иначе — старый способ: звук отстаёт от часов стены.
const W = {wall:0, audio:0, bad:0, ue:0, ud:0, off:false};
export const lagWatch = W;
const pstats = () => { try { const p = E.ac.playbackStats; return p && typeof p.underrunEvents === 'number' ? p : null; } catch (e) { return null; } };
function watch(now) {
  if (W.off || S.lite || E.paused || E.ac.state !== 'running') { W.wall = 0; return; }   // W.off — только тесты: медленная машина CI не включает лёгкий режим сама
  const w = performance.now() / 1000, ps = pstats();
  if (!W.wall) { W.wall = w; W.audio = now; if (ps) { W.ue = ps.underrunEvents; W.ud = +ps.underrunDuration || 0; } return; }
  const dw = w - W.wall; if (dw < 8) return;
  const lag = dw - (now - W.audio);
  W.wall = w; W.audio = now;
  let bad;
  if (ps) {
    const de = ps.underrunEvents - W.ue, dd = (+ps.underrunDuration || 0) - W.ud;
    W.ue = ps.underrunEvents; W.ud = +ps.underrunDuration || 0;
    bad = de >= 6 || dd > .15;          // за окно 8+ с: заметные на слух провалы, а не единичный
  } else {
    if (dw > 30) return;               // таймеры спали (экран погашен) — замер ненадёжен
    bad = lag > .35;
  }
  if (bad) { if (++W.bad >= 2) setLite(true, true); } else W.bad = 0;
}
export function setLite(on, auto) {
  if (S.lite === !!on) return;
  S.lite = !!on; S.liteAuto = !!(on && auto); save();
  setRoom(S.room);
  if (E.X) { syncRub(); syncLive(); rebuildFuture(); ambSync(); }   // 2.0: звуки пересоздаются в лёгком варианте (o.lite)
  if (E.P) pureLive();
  hooks.settings();
  if (auto) hooks.toast(tr('toast.liteAuto'));
}

/* ---------- расписание ---------- */
export function tick(now) {
  const X = E.X; if (!X) return;
  watch(now);
  const H = now + horizon(), wait = new Set();
  // удары всех слоёв по порядку времени — так бюджет видит всё, что уже звучит
  for (let guard = 0; guard < 3000; guard++) {
    let k = null, tmin = H;
    for (const kk of STRIKE_LAYERS) if (!wait.has(kk) && X.next[kk] < tmin) { tmin = X.next[kk]; k = kk; }
    if (!k) break;
    const t = Math.max(X.next[k], now + .02);
    if (S.L[k].on && strike(k, t) === false) { wait.add(k); continue; }   // буферы колокольчиков ещё считаются
    X.next[k] = t + iv(k, t) / evoDens(k, t);
  }
  const Wv = S.wave, waveOn = Wv.on && Wv.list.length > 1;
  if (waveOn) {
    while (X.waveNext < H) {
      X.widx = (X.widx + 1) % Wv.list.length;
      glideBase(Wv.list[X.widx], X.waveNext, Wv.glide);
      X.waveNext += Wv.hold;
    }
  }
  evoTick(now);
  evoEvents(now, H);
  // «Бесконечный режим» + «иногда менять основу»: раз в 4–9 минут — на 2–4 минуты к родственной частоте и обратно
  if (S.evo && S.evoGlide && !waveOn) {
    const Ev = X.evo;
    if (!Ev.gNext) Ev.gNext = now + rand(240, 420);
    while (Ev.gNext < H) {
      const t = Ev.gNext, rel = relatedFreqs(S.base);
      if (Ev.away || !rel.length) { if (Ev.away) glideBase(S.base, t, 20, true); Ev.away = false; Ev.gNext = t + rand(240, 540); }
      else { glideBase(rel[Math.floor(Math.random() * rel.length)], t, 20, true); Ev.away = true; Ev.gNext = t + rand(120, 240); }
    }
  }
  if (!LT.t) syncLive(true);   // состав ореола: основа ушла ниже 250 Гц, обертон за 2400 Гц, включили чашу…
  cancelPending('__none__');   // только чистка отыгравшего
  hooks.freqChanged(freqAt(now));
}

/** Сейчас звучит: голосов, генераторов (для тестов и отладки) */
export function voiceStats(at) {
  const X = E.X; if (!X) return {strikes:0, osc:0};
  at = at ?? E.ac.currentTime;
  const act = X.pending.filter(p => active(p, at) && (p.cutAt == null || p.cutAt > at));   // затихающие за 0,3 с не считаем
  return {strikes:act.filter(p => p.pool === 'strikes').length, chimes:act.filter(p => p.pool === 'chimes').length, set:act.filter(p => p.pool === 'set').length,
    osc:act.reduce((a, p) => a + p.n, 0) + BUDGET.base + liveN(X) + (X.rub ? X.rub.n : 0), live:liveN(X), pending:X.pending.length, ...X.stats};
}

// 2.0: голоса звуков (amb.js) при создании берут точную основу сейчас (с перекатом и уходами «Бесконечного режима»)
ambHooks.base = () => E.X && E.ac ? freqAt(E.ac.currentTime) : S.base;
