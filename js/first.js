/* 1.7 «Первое касание»: знакомство для совсем нового пользователя (S.intro === 1), до своей сцены — меньше 20 секунд.
 * 1) Приветствие по времени суток и большая медная чаша «Коснитесь чаши»: удар — живой синтез прямо в телефоне
 *    (hand.js), круги по кольцу и лёгкий отклик касанием.
 * 2) Пока чаша звенит — «Как вы слушаете?» (наушники / динамик или колонка; можно пропустить).
 * 3) «Что сейчас нужно?» — успокоиться, сосредоточиться, уснуть (подходящее по времени подсвечено) или просто частоты.
 *    Сцена вплывает поверх ещё звенящей чаши (без тишины), открывается простой плеер.
 * Без аккаунта, рекламы, пейвола и разрешений. Вопросы задаются один раз: после выбора S.intro = 2. */
import { S, save, SC, sceneIndex, sceneDesc, todOf, greetOf } from './state.js';
import { freeStrike } from './hand.js';
import { drawBowl, OV, bowlGeom } from './visual.js';
import { startIntroScene, setOut, setView, buzz, markIntro, langHooks, langHtml, setLanguage, GLOBE } from './ui.js';
import { t } from './i18n/index.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Что сейчас нужно → сцена и таймер по умолчанию (минуты; запоминается для сцены) */
export const NEEDS = [
  {id:'calm', scene:'harmony-432', timer:15},
  {id:'focus', scene:'clarity', timer:20},
  {id:'sleep', scene:'deep-sleep', timer:30}];
for (const n of NEEDS) Object.defineProperty(n, 'n', {get: () => t('need.' + n.id), enumerable:true});   // 1.9: подпись — из словаря
/** Что подсветить по времени суток: утро — фокус, день и вечер — покой, ночь — сон */
export const needOf = tod => ({morning:'focus', day:'calm', evening:'calm', sleep:'sleep'})[tod] || 'calm';
const BOWL_F = 432;          // первая чаша звучит на 432 Гц — то же число, что потом покажет плеер «Успокоиться»
const ASK_AFTER = 1100;      // «Как вы слушаете?» — пока чаша ещё звенит
/** Для тестов: моменты шагов (performance.now) */
export const FR = {open:false, step:0, t:{}, taps:0};
let raf = 0, cv = null, askT = 0;

const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  hp: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6"/>',
  spk: '<rect x="5.5" y="2.5" width="13" height="19" rx="3"/><circle cx="12" cy="14.5" r="3.6"/><circle cx="12" cy="7" r="1.3"/>',
  calm: '<path d="M3 12c3-4 6-4 9 0s6 4 9 0"/><path d="M3 17c3-3 6-3 9 0s6 3 9 0" opacity=".55"/>',
  focus: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  sleep: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  wave: '<path d="M2 12c2-6 4-6 5 0s3 6 5 0 3-6 5 0 3 6 5 0"/>'};

export const introOpen = () => FR.open;
/** 1.9: смена языка во время знакомства (на деле — только из тестов): перерисовать текущий шаг */
langHooks.push(() => {
  if (!FR.open) return;
  langChip();
  $('#fGreet').textContent = greetOf(new Date().getHours());
  if (FR.t.tap) $('#fCta').textContent = t('first.tapMore');
  const st = FR.step; FR.step = st - 1; if (st === 1) askOut(); else if (st === 2) askNeed(); FR.step = st;
});

/** Показать знакомство, если это первый запуск → true, если показали */
export function showIntro() {
  if (S.intro !== 1) return false;
  const el = $('#first'); cv = $('#fCv');
  FR.open = true; FR.step = 0; FR.t = {open:performance.now()}; markIntro();
  $('#fGreet').textContent = greetOf(new Date().getHours());
  el.hidden = false; el.dataset.step = '0'; $('#app').inert = true; document.body.classList.add('intro');
  $('#fStep').innerHTML = '';
  langChip(); langList(false);
  bind();
  loop();
  el.focus({preventScroll:true});   // фокус — на окне знакомства (обводка чаши только с клавиатуры)
  return true;
}

let bound = false;
function bind() {
  if (bound) return; bound = true;
  const box = $('#fBowl');
  box.addEventListener('pointerdown', e => {
    if (e.button > 0) return; e.preventDefault();
    const r = cv.getBoundingClientRect(), G = bowlGeom(cv), x = e.clientX - r.left, y = e.clientY - r.top;
    strike(x, y, Math.hypot(x - G.cx, y - G.cy) / G.R, G);
  });
  box.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault();
    const G = bowlGeom(cv); strike(G.cx + G.R * .9, G.cy, .9, G);
  });
  $('#fLang').addEventListener('click', () => langList($('#fLangs').hidden));
  $('#fLangs').addEventListener('click', e => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    setLanguage(b.dataset.lang); langList(false); $('#fLang').focus();
  });
  $('#fStep').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.out) { buzz(); setOut(b.dataset.out, true); FR.t.out = performance.now(); askNeed(); }
    else if (b.hasAttribute('data-skip')) { FR.t.out = performance.now(); askNeed(); }
    else if (b.dataset.need) choose(b.dataset.need);
    else if (b.hasAttribute('data-freq')) toFreq();
  });
}

/** 1.9: язык виден с первого экрана — кнопка «🌐 English» открывает тот же выбор, что в настройках */
function langChip() {
  const b = $('#fLang');
  b.innerHTML = `${svg(GLOBE)}<span>${esc(t('lang.name'))}</span>`;
  b.setAttribute('aria-label', `${t('set.lang')}: ${t('lang.name')}`);
}
function langList(open) {
  const box = $('#fLangs');
  box.innerHTML = open ? langHtml() : ''; box.hidden = !open;
  $('#fLang').setAttribute('aria-expanded', String(!!open));
}

/** Удар по чаше: ближе к краю — ярче и громче */
function strike(x, y, d, G) {
  const v = .45 + .45 * Math.min(1, d), pan = Math.max(-.4, Math.min(.4, (x - G.cx) / G.R * .4));
  if (!$('#fLangs').hidden) langList(false);
  freeStrike(BOWL_F, v, Math.max(0, 1 - d), pan);
  buzz();
  OV.ripples.push({x, y, at:performance.now(), v});
  FR.taps++;
  if (!FR.t.tap) {
    FR.t.tap = performance.now();
    $('#first').classList.add('struck');
    $('#fCta').textContent = t('first.tapMore');
    clearTimeout(askT); askT = setTimeout(askOut, ASK_AFTER);
  }
}

function setStep(n, html, label) {
  FR.step = n; $('#first').dataset.step = String(n);
  const st = $('#fStep');
  st.classList.remove('in'); st.innerHTML = html; st.setAttribute('aria-label', label);
  void st.offsetWidth; st.classList.add('in');
}
/** 2. Как вы слушаете? — пока чаша звенит */
function askOut() {
  if (FR.step >= 1 || !FR.open) return;
  FR.t.ask = performance.now();
  setStep(1, `<h2>${t('out.ask')}</h2>
    <div class="f-opts">
      <button class="f-opt" data-out="hp">${svg(IC.hp)}<span><b>${t('out.hp')}</b><small>${t('first.hpSub')}</small></span></button>
      <button class="f-opt" data-out="spk">${svg(IC.spk)}<span><b>${t('first.spk')}</b><small>${t('first.spkSub')}</small></span></button>
    </div>
    <button class="f-link" data-skip>${t('first.skip')}</button>`, t('out.ask'));
}
/** 3. Что сейчас нужно? */
function askNeed() {
  if (FR.step >= 2) return;
  const hl = needOf(todOf(new Date().getHours()));
  FR.t.need = performance.now();
  setStep(2, `<h2>${t('first.need')}</h2>
    <div class="f-opts">${NEEDS.map(n => { const i = sceneIndex(n.scene), on = n.id === hl;
      return `<button class="f-opt${on ? ' hl' : ''}" data-need="${n.id}" aria-label="${esc(t(on ? 'first.needAriaNow' : 'first.needAria', {need:n.n, name:SC[i].n, d:sceneDesc(i)}))}">${svg(IC[n.id])}<span><b>${n.n}${on ? `<em>${t('tod.now')}</em>` : ''}</b><small>${esc(SC[i].n)} · ${esc(SC[i].d)}</small></span></button>`; }).join('')}
    </div>
    <button class="f-link" data-freq>${svg(IC.wave)}${t('first.freq')}</button>`, t('first.need'));
}
/** Выбор: сцена вплывает поверх звенящей чаши (ещё один мягкий удар в основу сцены — без паузы), простой плеер */
function choose(id) {
  const n = NEEDS.find(x => x.id === id); if (!n) return;
  const i = sceneIndex(n.scene);
  buzz();
  S.intro = 2; save();
  freeStrike(SC[i].base, .4, .5, 0);
  FR.t.choose = performance.now();
  startIntroScene(i, n.timer);
  close();
}
/** «Просто послушать частоты» — вкладка «Частоты», без вопросов */
function toFreq() {
  S.intro = 2; save();
  setView('freq');
  close();
}
function close() {
  const el = $('#first');
  FR.open = false; el.classList.add('out');
  document.body.classList.remove('intro');
  if (!document.querySelector('#np').classList.contains('open')) $('#app').inert = false;
  setTimeout(() => { el.hidden = true; el.classList.remove('out', 'struck'); cancelAnimationFrame(raf); raf = 0; OV.ripples = []; }, 450);
}
function loop() {
  raf = 0;
  if (!FR.open && $('#first').hidden) return;
  if (!document.hidden) drawBowl(cv);
  raf = requestAnimationFrame(loop);
}
