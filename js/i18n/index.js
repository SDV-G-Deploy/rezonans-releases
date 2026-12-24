/* 1.9 «Фундамент»: языки интерфейса.
 *
 *  t(key, params)   — строка из словаря текущего языка → английского (en — эталон, в нём есть все ключи) → сам ключ.
 *                     Параметры {name} подставляются; числа форматируются по языку (num()).
 *                     Значение-объект {one, few, many, other, …} — формы множественного числа: выбираются через
 *                     Intl.PluralRules по params.n.
 *  num / hzNum / hm / dayMonth — числа, частота (десятичный разделитель языка, без разрядов), время и дата через Intl.
 *  parseNum         — разобрать число, введённое человеком, по правилам языка (неоднозначное — NaN).
 *  detect()         — языки системы (sysLocales: список Android, иначе navigator.languages) → поддерживаемый язык или
 *                     null; detectPrimary() — только основной; resolve(pref) — '' = как в телефоне, иначе выбранный
 *                     вручную (S.lang, state.js); нет словаря → en.
 *  loadLang(code)   — загрузить словарь (dynamic import; статически импортирован только en).
 *  setLang(code)    — сменить язык на лету на загруженный (ui.js applyLang перерисовывает интерфейс без перезагрузки).
 *
 *  Как добавить язык — docs/i18n.md. Словарь — файл <код>.js и строка в LANGS ниже; язык сразу появляется
 *  в настройках. Псевдоязыки для проверки вёрстки (en-XA — с ударениями
 *  и на 40 % длиннее, ar-XB — справа налево) включаются флагом отладки: localStorage 'rezonans.pseudo' = '1'
 *  или адрес с ?pseudo=1. */
import en from './en.js';
import { NATIVE } from '../native.js';

/** Все языки (порядок — как в списке настроек). dir — направление письма, name — имя на своём языке (= 'lang.name'
 *  словаря; check:i18n сверяет). Словари, кроме английского, грузятся по требованию (loadLang): при запуске — только
 *  язык интерфейса, остальные — когда их выбирают в настройках. Имена не по-латински — через \u, чтобы кириллица
 *  жила только в ru.js (check:i18n). */
export const LANGS = [
  {code:'en', name:'English'}, {code:'ru', name:'\u0420\u0443\u0441\u0441\u043a\u0438\u0439'}, {code:'es', name:'Español'},
  {code:'pt-BR', name:'Português (Brasil)'}, {code:'fr', name:'Français'}, {code:'de', name:'Deutsch'},
  {code:'zh-Hans', name:'简体中文'}, {code:'hi', name:'हिन्दी'}, {code:'ar', name:'العربية', dir:'rtl'}, {code:'id', name:'Bahasa Indonesia'}, {code:'ja', name:'日本語'}];
/** Языки, у которых есть словарь www/js/i18n/<код>.js. Новый язык: файл словаря и строка в LANGS выше */
const CODES = LANGS.map(l => l.code);
/** Загруженные словари */
const DICTS = {en};
/** Языки для Intl, если код словаря Intl не годится (zh-Hans годится, pt-BR тоже) */
const INTL = {'en-XA':'en', 'ar-XB':'ar'};

/* ---------- псевдоязыки (только для отладки вёрстки) ---------- */
const pseudoOn = () => {
  try { if (window.__rezPseudo || /[?&]pseudo=1\b/.test(location.search) || localStorage.getItem('rezonans.pseudo') === '1') return true; } catch (e) {}
  return false;
};
const ACC = {a:'á',b:'ƀ',c:'ç',d:'ð',e:'é',f:'ƒ',g:'ĝ',h:'ĥ',i:'í',j:'ĵ',k:'ķ',l:'ļ',m:'ɱ',n:'ñ',o:'ó',p:'þ',q:'ǫ',r:'ŕ',s:'š',t:'ţ',u:'ú',v:'ṽ',w:'ŵ',x:'ẋ',y:'ý',z:'ž',
  A:'Á',B:'Ɓ',C:'Ç',D:'Ð',E:'É',F:'Ƒ',G:'Ĝ',H:'Ĥ',I:'Í',J:'Ĵ',K:'Ķ',L:'Ļ',M:'Ṁ',N:'Ñ',O:'Ó',P:'Þ',Q:'Ǫ',R:'Ŕ',S:'Š',T:'Ţ',U:'Ú',V:'Ṽ',W:'Ŵ',X:'Ẋ',Y:'Ý',Z:'Ž'};
const PAD = ' one two three four five six seven eight nine ten';
/** Текст → псевдо: буквы с ударениями, плюс ~40 % длины; {параметры} и <теги> не трогаем */
function pseudoText(s, rtl) {
  const parts = String(s).split(/(\{\w+\}|<[^>]+>|&\w+;)/);
  let out = '', len = 0;
  for (const p of parts) {
    if (/^(\{\w+\}|<[^>]+>|&\w+;)$/.test(p)) { out += p; continue; }
    len += p.length; out += rtl ? p : p.replace(/[A-Za-z]/g, c => ACC[c] || c);
  }
  const extra = Math.ceil(len * .4);
  const pad = extra > 0 ? PAD.repeat(Math.ceil(extra / PAD.length) + 1).slice(0, extra) : '';
  return rtl ? '‫' + out + pad + '‬' : '[' + out + pad + ']';
}
const pseudoCache = {};
function pseudoDict(code) {
  if (pseudoCache[code]) return pseudoCache[code];
  const rtl = code === 'ar-XB', d = {};
  for (const k in en) {
    const v = en[k];
    if (k === 'lang.name') d[k] = rtl ? 'RTL pseudo (ar-XB)' : 'Pseudo (en-XA)';
    else if (typeof v === 'string') d[k] = pseudoText(v, rtl);
    else { const o = {}; for (const c in v) o[c] = pseudoText(v[c], rtl); d[k] = o; }
  }
  return pseudoCache[code] = d;
}

/* ---------- какие языки есть ---------- */
/** → [{code, name, dir}] — языки со словарём (и псевдо при флаге отладки), имена на своём языке */
export function available() {
  const out = LANGS.map(l => ({code:l.code, name:l.name, dir:l.dir || 'ltr'}));
  if (pseudoOn()) out.push({code:'en-XA', name:'Pseudo (en-XA)', dir:'ltr'}, {code:'ar-XB', name:'RTL pseudo (ar-XB)', dir:'rtl'});
  return out;
}
const isPseudo = code => code === 'en-XA' || code === 'ar-XB';
const has = code => CODES.includes(code) || (isPseudo(code) && pseudoOn());
const dictOf = code => DICTS[code] || (isPseudo(code) ? pseudoDict(code) : en);
/** Загружен ли словарь (псевдоязыки строятся из английского — всегда) */
export const loaded = code => !!DICTS[code] || isPseudo(code);
const loading = {};
/** Загрузить словарь языка (dynamic import). → Promise<код>; нет такого языка или файл не загрузился — 'en'. Не бросает */
export function loadLang(code) {
  if (!has(code)) return Promise.resolve('en');
  if (loaded(code)) return Promise.resolve(code);
  return loading[code] || (loading[code] = import('./' + code + '.js')
    .then(m => { DICTS[code] = m.default; return code; })
    .catch(() => { delete loading[code]; return 'en'; }));
}
export const dirOf = code => code === 'ar-XB' ? 'rtl' : ((LANGS.find(l => l.code === code) || {}).dir || 'ltr');

/** Тег языка (например, 'pt-PT', 'zh-TW', 'ru-RU') → код словаря или null */
export function match(tag) {
  const lc = String(tag || '').trim().replace(/_/g, '-').toLowerCase().replace(/^in(?=-|$)/, 'id'); if (!lc) return null;   // in-ID — старый код индонезийского (Android)
  const codes = CODES;
  const exact = codes.find(c => c.toLowerCase() === lc); if (exact) return exact;
  const base = lc.split('-')[0];
  if (base === 'zh') return /hant|-tw|-hk|-mo/.test(lc) ? null : (has('zh-Hans') ? 'zh-Hans' : null);   // традиционное письмо — не упрощённое
  return codes.find(c => c.toLowerCase().split('-')[0] === base) || null;   // pt-PT → pt-BR, en-GB → en, ru-BY → ru
}
/** Языки системы по порядку. В приложении — список Android (window.RezonansBackup.locales(), BackupStore.Js): в WebView
 *  navigator.languages — не он, WebView дописывает в конец свой «en-US» (сербский телефон → ['sr-RS', 'en-US']).
 *  Старая оболочка без locales() — navigator.languages без этого хвостового en-US. Браузер — navigator.languages. */
export function sysLocales() {
  try {
    const b = NATIVE && window.RezonansBackup;
    if (b && typeof b.locales === 'function') { const l = String(b.locales() || '').split(',').map(x => x.trim()).filter(Boolean); if (l.length) return l; }
  } catch (e) {}
  let l;
  try { l = (navigator.languages && navigator.languages.length ? [...navigator.languages] : [navigator.language]).filter(Boolean); } catch (e) { l = []; }
  if (NATIVE && l.length > 1 && /^en-US$/i.test(l[l.length - 1])) l.pop();   // приписка WebView, а не выбор человека
  return l;
}
/** Язык телефона → код словаря или null (такого языка у нас нет). list — по умолчанию sysLocales() */
export function detect(list) {
  for (const tag of list || sysLocales()) { const c = match(tag); if (c) return c; }
  return null;
}
/** Основной язык системы (первый в списке) → код словаря или null: перенос с 1.8 (state.js migrate) */
export const detectPrimary = () => detect(sysLocales().slice(0, 1));
/** Настройка S.lang → язык интерфейса: '' — как в телефоне (нет словаря — английский), иначе выбранный */
export const resolve = pref => pref && has(pref) ? pref : (detect() || 'en');

/* ---------- текущий язык ---------- */
let cur = 'en', D = en, PR = null, NF = {}, DF = null;
export const lang = () => cur;
/** Тег для Intl (pt-BR, zh-Hans…) */
export const intlTag = () => INTL[cur] || cur;
/** Сменить язык. Словарь должен быть уже загружен (loadLang); не загружен — английский */
export function setLang(code) {
  cur = has(code) && loaded(code) ? code : 'en'; D = dictOf(cur); NF = {}; DF = null;
  try { PR = new Intl.PluralRules(intlTag()); } catch (e) { PR = new Intl.PluralRules('en'); }
  return cur;
}
setLang('en');

const nf = (k, o) => NF[k] || (NF[k] = new Intl.NumberFormat(intlTag(), o));
/** Число по правилам языка: 1,5 / 1.5; max — знаков после запятой */
export const num = (x, max = 1) => Number.isFinite(+x) ? nf('n' + max, {maximumFractionDigits:max}).format(+x) : String(x);
/** Частота и другие «технические» числа: десятичный разделитель языка, без разрядов (20000, 136,1) */
export const hzNum = x => Number.isFinite(+x) ? nf('hz', {maximumFractionDigits:1, useGrouping:false}).format(Math.round(+x * 10) / 10) : String(x);
/** «03:12» (24 часа — как в 1.8) / «3:12 AM» (12 часов — без нуля впереди) */
function timeFmt() {
  if (DF) return DF;
  let h12 = false;
  try { h12 = /h1[12]/.test(new Intl.DateTimeFormat(intlTag(), {hour:'numeric'}).resolvedOptions().hourCycle || ''); } catch (e) {}
  return DF = new Intl.DateTimeFormat(intlTag(), {hour:h12 ? 'numeric' : '2-digit', minute:'2-digit'});
}
export const hm = t => { try { return timeFmt().format(new Date(t)); } catch (e) { return ''; } };
/** «12 ноября» / «November 12» */
export const dayMonth = t => { try { return new Intl.DateTimeFormat(intlTag(), {day:'numeric', month:'long'}).format(new Date(t)); } catch (e) { return ''; } };

/** Две фразы подряд: «A. B» — в китайском и японском «A。B» (без пробела), в хинди «A। B» (danda). Фраза a — без точки в конце, b может быть пустой */
const SENT = {zh:'。', ja:'。', hi:'। '};
export const sentJoin = (a, b) => b ? a + (SENT[cur.split('-')[0]] ?? '. ') + b : a;

/** Подставить параметры: {n} → число по языку, строки как есть */
const fill = (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => p[k] == null ? m : typeof p[k] === 'number' ? num(p[k], 2) : String(p[k])) : s;
function pick(v, p, pr) {
  if (typeof v === 'string') return v;
  const n = p && Number.isFinite(+p.n) ? +p.n : 0;
  return v[pr.select(n)] ?? v.other ?? '';
}
/** Строка по ключу. params.n выбирает форму множественного числа. Нет ключа → английский → сам ключ */
export function t(key, p) {
  let v = D[key], pr = PR;
  if (v == null) { v = en[key]; pr = EN_PR; }
  if (v == null) return key;
  return fill(pick(v, p, pr), p);
}
const EN_PR = new Intl.PluralRules('en');
/** Строка из словаря конкретного языка (например, подсказка на русском, пока интерфейс по-английски) */
export function tIn(code, key, p) {
  const d = dictOf(code), v = d[key] ?? en[key]; if (v == null) return key;
  let pr; try { pr = new Intl.PluralRules(INTL[code] || code); } catch (e) { pr = EN_PR; }
  return fill(pick(v, p, pr), p);
}
/** Есть ли ключ (в текущем языке или в английском) */
export const hasKey = key => D[key] != null || en[key] != null;

/** Десятичный разделитель языка: ',' (ru, de, fr, es, pt-BR, id) или '.' (en, zh, ja, hi; ar — «٫», для разбора — '.') */
export function decimalSep(code = intlTag()) {
  try { const p = new Intl.NumberFormat(INTL[code] || code).formatToParts(1.1).find(x => x.type === 'decimal'); return p && p.value === ',' ? ',' : '.'; } catch (e) { return '.'; }
}
/** Единицы, которые можно писать после частоты (без учёта регистра, с точкой или без): Hz, Гц, герц… и подпись
 *  unit.hzShort словарей. Кириллица — через \u (check:i18n). Всё остальное после числа — NaN: «2 kHz», «1,5 кГц»,
 *  «2k» — не 2 Гц (было бы в 1000 раз меньше задуманного). */
const UNITS = ['hz', 'hertz', '\u0433\u0446', '\u0433\u0435\u0440\u0446', '\u0433\u0435\u0440\u0446\u0430', '\u0433\u0435\u0440\u0446\u0435\u0432',
  'هرتز', 'هيرتز', 'हर्ट्ज़', 'हर्ट्ज', 'ヘルツ', '赫兹', '赫', 'hertzios'];
const unitOk = (u, code) => {
  u = u.toLowerCase();
  if (UNITS.includes(u)) return true;
  return [D, en, DICTS[code]].some(d => d && typeof d['unit.hzShort'] === 'string' && d['unit.hzShort'].toLowerCase() === u);
};
/** Десятичный знак основного языка телефона (null — не узнать) */
const phoneDec = () => { const p = sysLocales()[0]; return p ? decimalSep(p) : null; };
/** Число, введённое человеком, по правилам языка code (по умолчанию — текущего) → число или NaN.
 *  - Десятичный разделитель языка — всегда десятичный. Второй знак (точка в ru/de, запятая в en) — тоже десятичный,
 *    если он один и разрядами быть не может: «136.1» по-русски = 136,1, «136,1» по-английски = 136.1 (в языках с точкой
 *    запятая-десятичный — только с одной цифрой после: «10,00», «1,0000» — NaN).
 *  - Разряды — только правильными группами по 3 цифры (в hi ещё 2: 1,00,000): «1,000» (en), «1.000,5» (de),
 *    «20 000» (fr, ru). Разряды пробелом, «'» и арабским «٬» — в любом языке.
 *  - Неоднозначно — NaN (интерфейс покажет ошибку), но не тихое «в 1000 раз больше»: в любом языке «1,000», «20.000»,
 *    «4,320» (один разделитель и ровно 3 цифры — разряды или десятичные?); «1,000.5» по-немецки, «1.000,5» по-английски.
 *  - phone — язык телефона (по умолчанию, когда code не задан, — основной язык системы). Если его десятичный знак не
 *    такой, как у языка интерфейса (английский интерфейс на сербском телефоне, es на es-MX), «один разделитель и ровно
 *    3 цифры после» («4,320», «4.320») — NaN: человек мог иметь в виду и 4,32, и 4320.
 *  - Можно: единицу после числа (UNITS: «432 Гц», «432Hz», «432 هرتز»), разделитель в конце («432,»), знак, показатель
 *    («4.32e2»), арабские, персидские, деванагари и полноширинные цифры (NFKC), арабский десятичный «٫». */
export function parseNum(s, code, phone) {
  const ui = !(typeof code === 'string' && code);
  code = ui ? cur : code;   // не строка (например, индекс из .map) — текущий язык
  const dec = decimalSep(code), grp = dec === ',' ? '.' : ',';
  const pdec = typeof phone === 'string' && phone ? decimalSep(phone) : ui ? phoneDec() : null;
  s = String(s == null ? '' : s).normalize('NFKC')
    .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0)
    .replace(/[०-९]/g, c => c.charCodeAt(0) - 0x966)
    .replace(/٫/g, dec).trim();
  let neg = false;
  const sg = s.match(/^([-−‐–+])\s*/); if (sg) { neg = sg[1] !== '+'; s = s.slice(sg[0].length); }
  const um = s.match(/^(.*?\d[.,]?)\s*([\p{L}\p{M}]+)\.?$/u);              // единица: «432 Гц», «432Hz», «432 Hz.»
  if (um) { if (!unitOk(um[2], code)) return NaN; s = um[1]; }             // «2 kHz», «2k» — NaN
  let exp = 0;
  const em = s.match(/^(.*\d)[eE]([-+]?\d{1,3})$/); if (em) { s = em[1]; exp = +em[2]; }
  s = s.replace(/[.,]$/, '');                                                // «432,» / «432.»
  s = s.replace(/[\s'’٬]+/g, 'G');                                          // явные разряды: пробел, ', ٬
  if (!/^[\dG.,]*\d[\dG.,]*$/.test(s) || /^G|G$|[G.,]{2}/.test(s)) return NaN;
  // «1,000», «20.000», «4,320» — один разделитель и ровно 3 цифры после: разряды или десятичные — не понять (частота
  // точна до 0,1 Гц, 3 знака после запятой никто не пишет), в любом языке — NaN, а не тихо в 1000 раз меньше или больше
  if (/^\d{1,3}[.,]\d{3}$/.test(s)) return NaN;
  if (pdec && pdec !== dec && /^\d+[.,]\d{3}$/.test(s)) return NaN;           // язык телефона и интерфейса пишут по-разному
  const nDec = s.split(dec).length - 1, nGrp = s.split(grp).length - 1, gx = s.includes('G');
  if (nDec > 1) return NaN;
  let int = s, frac = '';
  if (nDec === 1) [int, frac] = s.split(dec);
  if (/[G.,]/.test(frac)) return NaN;                                        // разряды после десятичного: «1,000.5» по-немецки
  if (/[G.,]/.test(int)) {
    const g = int.replace(/[.,]/g, 'G');
    const ok = /^\d{1,3}(G\d{3})+$/.test(g) || code.split('-')[0] === 'hi' && /^\d{1,2}(G\d{2})*G\d{3}$/.test(g);
    if (nDec === 0 && nGrp === 1 && !gx) {
      const [a, b] = int.split(grp);
      if (!ok) { if (dec === '.' && b.length !== 1) return NaN; int = a; frac = b; }   // «136.1» по-русски, «136,1» по-английски
      else if (dec === ',') return NaN;                                      // «1.000» по-немецки: 1 или 1000? — не угадываем
      else int = a + b;                                                      // «1,000» по-английски
    } else if (ok) int = g.replace(/G/g, '');
    else return NaN;
  }
  if (!int && !frac) return NaN;
  const v = parseFloat((int || '0') + '.' + (frac || '0')) * Math.pow(10, exp);
  return Number.isFinite(v) ? (neg ? -v : v) : NaN;
}

/* ---------- статичная разметка (index.html) ---------- */
/** Перевести элементы с data-i18n (текст), data-i18n-aria (aria-label), data-i18n-title (title) */
export function translateDom(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  root.querySelectorAll('[data-i18n-title]').forEach(el => { el.setAttribute('title', t(el.dataset.i18nTitle)); });
}
/** <html lang dir> */
export function applyDocLang() {
  const h = document.documentElement;
  h.lang = cur === 'en-XA' ? 'en' : cur === 'ar-XB' ? 'ar' : cur;
  h.dir = dirOf(cur);
}
