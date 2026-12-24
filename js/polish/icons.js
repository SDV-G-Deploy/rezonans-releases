/* Живые значки слоёв. Каждый значок — несколько HTML-слоёв со своим маленьким SVG; движутся только слои
 * (CSS transform / opacity — это делает композитор, без JS в каждом кадре). Размах движения задаёт настоящий уровень
 * слоя: раз в 150 мс читаем короткий снимок с анализатора на шине слоя (E.X.g[k]) и ставим --lv (0…1) и класс .act.
 * Пока плеер закрыт, экран погашен, включён ночной экран или «меньше движения» — опроса нет, значки стоят
 * (их CSS-анимации выключены селекторами в polish.css), анализаторы отключены от графа. */
import { E } from '../engine.js';
import { S, LM } from '../state.js';

const sv = (p, vb = '0 0 24 24', extra = '') => `<svg viewBox="${vb}" preserveAspectRatio="none" aria-hidden="true"${extra}>${p}</svg>`;
/** синусоида на 48 единиц (4 периода по 12) — для бесшовной прокрутки на половину ширины */
const sine = (amp = 4.5, y = 12, per = 12) => { let d = `M0 ${y}`; for (let x = 0; x < 48; x += per) d += ` q${per / 4} ${-amp * 2} ${per / 2} 0 q${per / 4} ${amp * 2} ${per / 2} 0`; return `<path d="${d}"/>`; };
const lay = (cls, inner) => `<span class="l-lp ${cls}">${inner}</span>`;
const scroll = (cls, path) => lay('l-sc ' + cls, `<span class="l-lw">${sv(path, '0 0 48 24')}</span>`);

const ICONS = {
  tone1: () => lay('l-amp', lay('l-breathe', scroll('l-s1', sine(4.5)))),
  tone2: () => lay('l-amp', scroll('l-s1', sine(3.6, 10)) + scroll('l-s2 l-dim', sine(2.6, 15.5, 16))),
  body: () => lay('l-amp', lay('l-pulse', scroll('l-s3', sine(5, 12, 24)))),
  bowl: () => lay('l-st', sv('<path d="M3 13h18a9 6.5 0 0 1-18 0z"/><path d="M8 21h8"/>')) +
    lay('l-ampo', lay('l-ripple l-r1', sv('<path d="M7 9.5q5-3.2 10 0"/>')) + lay('l-ripple l-r2', sv('<path d="M7 9.5q5-3.2 10 0"/>'))),
  bell: () => lay('l-swing', sv('<path d="M12 2.5v1.5"/><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21.5h4"/>')),
  chimes: () => lay('l-st', sv('<path d="M4 3h16"/>')) +
    lay('l-tube l-t1', sv('<path d="M7 3v8"/><circle cx="7" cy="13" r="1.6"/>')) +
    lay('l-tube l-t2', sv('<path d="M12 3v12"/><circle cx="12" cy="17" r="1.6"/>')) +
    lay('l-tube l-t3', sv('<path d="M17 3v6"/><circle cx="17" cy="11" r="1.6"/>')),
  fork: () => lay('l-st', sv('<path d="M12 13.5V21.5"/>')) + lay('l-tine', sv('<path d="M8.5 2.5v7.5a3.5 3.5 0 0 0 7 0V2.5"/>')) +
    lay('l-ampo', lay('l-hum', sv('<path d="M4.5 5.5q-1.5 2.5 0 5M19.5 5.5q1.5 2.5 0 5"/>'))),
  gong: () => lay('l-st', sv('<path d="M3 3.5h18"/><path d="M7 3.5v3M17 3.5v3"/><circle cx="12" cy="13.5" r="7"/>')) +
    lay('l-shim', sv('<circle cx="12" cy="13.5" r="4.6" stroke-dasharray="2.2 2.6"/>')) + lay('l-ampo', lay('l-glow', sv('<circle cx="12" cy="13.5" r="2.2"/>'))),
  bin: () => lay('l-amp', scroll('l-s1', sine(2.8, 8)) + scroll('l-s1r l-dim', sine(2.8, 16))),
};
/** Разметка живого значка слоя k (внутри .ico плитки) или '' — тогда остаётся прежний статичный значок */
export const layerIcon = k => ICONS[k] ? `<span class="lic" data-k="${k}">${ICONS[k]()}</span>` : '';

/* ---------- уровень слоёв ---------- */
const AN = new Map();   // k → {an, g}: анализатор на шине слоя (подключён, только пока идёт опрос)
const BUF = new Float32Array(256);
const LV = {};          // сглаженный уровень
let timer = 0, X0 = null;
export const ICON_STAT = {polls:0, analysers:0};
function detach() { for (const {an, g} of AN.values()) try { g.disconnect(an); } catch (e) {} AN.clear(); ICON_STAT.analysers = 0; X0 = null; }
function poll() {
  ICON_STAT.polls++;
  const X = E.X; if (!X || !E.ac) { detach(); return; }
  if (X !== X0) { detach(); X0 = X; }
  for (const [k] of LM) {
    const el = document.querySelector(`#tiles .lic[data-k=${k}]`); if (!el) continue;
    if (!S.L[k].on) { if (AN.has(k)) { const a = AN.get(k); try { a.g.disconnect(a.an); } catch (e) {} AN.delete(k); } el.classList.remove('act'); continue; }
    let a = AN.get(k);
    if (!a) { const an = E.ac.createAnalyser(); an.fftSize = 256; X.g[k].connect(an); a = {an, g:X.g[k]}; AN.set(k, a); }
    a.an.getFloatTimeDomainData(BUF);
    let s = 0; for (let i = 0; i < BUF.length; i++) s += BUF[i] * BUF[i];
    const db = 10 * Math.log10(s / BUF.length + 1e-12), raw = Math.max(0, Math.min(1, (db + 54) / 36));
    const v = LV[k] = Math.max(raw, (LV[k] || 0) * .8);   // быстро вверх, плавно вниз (хвост чаши)
    el.style.setProperty('--lv', v.toFixed(2));
    el.classList.toggle('act', v > .04);
  }
  ICON_STAT.analysers = AN.size;
}
/** Включить / выключить опрос уровней (решает index.js по видимости) */
export function levels(on) {
  if (on && !timer) { timer = setInterval(poll, 150); poll(); }
  else if (!on && timer) { clearInterval(timer); timer = 0; detach(); document.querySelectorAll('#tiles .lic.act').forEach(el => el.classList.remove('act')); }
}
export const levelsOn = () => !!timer;
