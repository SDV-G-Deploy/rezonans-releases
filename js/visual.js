/* Картинки: чаша (живая волна по краю, из анализатора движка), мини-чаша для мини-плеера, линейка частоты. */
import { E } from './engine.js';
import { t as tr } from './i18n/index.js';
import { fmt } from './state.js';

const buf = new Float32Array(2048);
const RM = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => RM.matches;
export const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
/** 1.7: until — до какого момента (performance.now) рисовать живое кольцо без включённого звука: чаша первого запуска */
export const VIS = {until:0};
const live = () => (!!E.mode && !E.paused) || (!!E.ac && performance.now() < VIS.until);

function fit(cv) {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return null;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  return {g, w, h};
}
/** Снимок звука → коэффициент для волны по краю (0 — тишина) */
function wave(R, amt) {
  let peak = 0;
  if (reduced()) { buf.fill(0); return 0; }   // «меньше движения»: чаша без бегущей волны
  if (E.an && live()) { E.an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i += 4) peak = Math.max(peak, Math.abs(buf[i])); } else buf.fill(0);
  return peak > .0005 ? Math.min(1 / peak, 40) * R * amt : 0;
}
function ring(g, cx, cy, R, dk, k, lw, N) {
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    // перекрёстное смешивание двух соседних отрезков: конец волны сходится с началом без ступеньки
    const a = i / N * Math.PI * 2 - Math.PI / 2, j = Math.min(1023, Math.floor(i / N * 1024)), w = j / 1024;
    const v = (buf[j] * w + buf[j + 1024] * (1 - w)) * k, r = R + v;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath(); g.lineWidth = lw; g.stroke();
}
const GR = new WeakMap();   // градиент меди: один на холст / размер / тему, а не новый в каждом кадре
function copper(g, cx, cy, R, dk) {
  const key = cx + '|' + cy + '|' + R + '|' + dk, c = GR.get(g);
  if (c && c.key === key) return c.gr;
  const gr = g.createRadialGradient(cx - R * .3, cy - R * .4, R * .2, cx, cy, R * 1.1);
  gr.addColorStop(0, dk ? '#f0b58a' : '#e3a57a'); gr.addColorStop(.6, dk ? '#b9703f' : '#b0612f'); gr.addColorStop(1, dk ? '#5e3519' : '#6d3816');
  GR.set(g, {key, gr});
  return gr;
}

let ph = 0;
/** Что рисуется поверх чаши (ставит интерфейс): breath() → 0…1 размер кольца дыхания или null; ripples — следы
 *  нажатий «Играть на чаше» [{x, y, at, v}] в координатах холста; rub — 0…1 «пение» под пальцем, rubA — угол пальца */
export const OV = {breath:null, ripples:[], rub:0, rubA:0, play:false};
/** Геометрия большой чаши в CSS-пикселях холста (для нажатий) */
export const bowlGeom = cv => { const w = cv.clientWidth, h = cv.clientHeight; return {cx:w / 2, cy:h / 2, R:Math.min(w, h) * .34}; };
export const overlayBusy = () => OV.breath != null || OV.ripples.length > 0 || OV.rub > .01;
/** Большая чаша полного плеера */
/** Расстояние от центра чаши до ближайшей кнопки в углах (.bw), минус зазор; запоминается по размеру и языку */
const BTN = new WeakMap();
function btnGap(cv, w, h) {
  const k = w + 'x' + h + document.documentElement.lang, c = BTN.get(cv); if (c && c.k === k) return c.v;
  const r = cv.getBoundingClientRect(), cx = r.left + w / 2, cy = r.top + h / 2; let v = Infinity;
  for (const b of cv.parentElement ? cv.parentElement.querySelectorAll('.bw') : []) {
    const q = b.getBoundingClientRect(); if (!q.width) continue;
    v = Math.min(v, Math.hypot(Math.max(q.left - cx, 0, cx - q.right), Math.max(q.top - cy, 0, cy - q.bottom)) - 5);
  }
  BTN.set(cv, {k, v}); return v;
}
export function drawBowl(cv) {
  const f = fit(cv); if (!f) return;
  const {g, w, h} = f, dk = isDark(), cx = w / 2, cy = h / 2, R = Math.min(w, h) * .34, cu = dk ? '227,154,105' : '169,89,42', on = live();
  const tl = dk ? '108,194,185' : '31,109,103', br = OV.breath ? OV.breath() : null;
  if (br != null) {
    // дыхание: мягкий круг вокруг чаши растёт на вдохе и сжимается на выдохе (вместо кругов-отголосков)
    // не выходит за холст и не заходит на кнопки «Дыхание» / «Играть на чаше» по углам (на узком экране кнопка с длинной
    // подписью ближе к чаше): размах дыхания сжимается, но не пропадает
    const rmax = Math.max(R * 1.16, Math.min(R * 1.48, Math.min(w, h) / 2 - 2, btnGap(cv, w, h)));
    const r = R * 1.06 + (rmax - R * 1.06) * br;
    const gr = g.createRadialGradient(cx, cy, R * .9, cx, cy, r);
    gr.addColorStop(0, `rgba(${tl},0)`); gr.addColorStop(1, `rgba(${tl},${dk ? .22 : .16})`);
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = `rgba(${tl},${dk ? .85 : .75})`; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  } else {
    // круги-отголоски: на паузе и при «меньше движения» стоят на месте
    if (on && !reduced()) ph += .004;
    for (let i = 0; i < 3; i++) {
      const p = (ph + i / 3) % 1, r = R * (1.1 + p * .42);
      g.strokeStyle = `rgba(${cu},${(on ? .26 : .1) * (1 - p)})`; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    }
  }
  g.lineWidth = R * .12; g.strokeStyle = copper(g, cx, cy, R, dk); g.beginPath(); g.arc(cx, cy, R * .93, 0, 7); g.stroke();
  g.lineWidth = 1; g.strokeStyle = `rgba(255,255,255,${dk ? .25 : .5})`; g.beginPath(); g.arc(cx, cy, R * .93 - R * .06, Math.PI * 1.1, Math.PI * 1.75); g.stroke();
  g.fillStyle = dk ? 'rgba(0,0,0,.16)' : 'rgba(16,40,42,.04)'; g.beginPath(); g.arc(cx, cy, R * .87, 0, 7); g.fill();
  if (OV.play) {   // «Играть на чаше»: пунктир по краю — куда вести пальцем
    g.save(); g.setLineDash([3, 7]); g.strokeStyle = `rgba(${cu},${dk ? .55 : .5})`; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, R * 1.2, 0, 7); g.stroke(); g.restore();
  }
  if (OV.rub > .01) {   // поющая чаша: светится край, ярче при быстром движении
    g.save(); g.lineCap = 'round'; g.shadowColor = `rgba(${tl},.8)`; g.shadowBlur = 6 + 14 * OV.rub;
    g.strokeStyle = `rgba(${tl},${Math.min(.95, .35 + .6 * OV.rub)})`; g.lineWidth = 2 + 5 * OV.rub;
    g.beginPath(); g.arc(cx, cy, R * 1.06, OV.rubA - .5 - OV.rub, OV.rubA + .15); g.stroke();
    g.fillStyle = `rgba(${tl},.9)`; g.beginPath(); g.arc(cx + Math.cos(OV.rubA) * R * 1.06, cy + Math.sin(OV.rubA) * R * 1.06, 4 + 3 * OV.rub, 0, 7); g.fill(); g.restore();
  }
  const now = performance.now();
  OV.ripples = OV.ripples.filter(rp => now - rp.at < 900);
  for (const rp of OV.ripples) {
    const p = (now - rp.at) / 900;
    g.strokeStyle = `rgba(${cu},${(1 - p) * (.4 + .5 * rp.v)})`; g.lineWidth = 2;
    g.beginPath(); g.arc(rp.x, rp.y, 6 + p * R * .7, 0, 7); g.stroke();
  }
  const k = wave(R, .09);
  g.strokeStyle = dk ? 'rgba(229,238,234,.9)' : 'rgba(16,40,42,.85)';
  if (k || on) ring(g, cx, cy, R * 1.06, dk, k, 1.8, 240);
}
/** Мини-чаша мини-плеера */
export function drawMini(cv) {
  const f = fit(cv); if (!f) return;
  const {g, w, h} = f, dk = isDark(), cx = w / 2, cy = h / 2, R = Math.min(w, h) * .36;
  g.lineWidth = Math.max(3, R * .2); g.strokeStyle = copper(g, cx, cy, R, dk); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  const k = wave(R, .13);
  if (k) { g.strokeStyle = dk ? 'rgba(229,238,234,.9)' : 'rgba(16,40,42,.85)'; ring(g, cx, cy, R * 1.04, dk, k, 1.2, 90); }
}

/** Горизонтальная линейка частоты. get() → текущее значение; set(v, live) — во время перетаскивания;
 *  end() — палец отпущен. Шаг 0,1 Гц, 1 деление = 1 Гц (px пикселей), подписи каждые 10 Гц. */
export class Ruler {
  constructor(el, {get, set, end, min = 1, max = 20000, px = 9}) {
    Object.assign(this, {el, get, set, end, min, max, px});
    this.cv = el.querySelector('canvas'); this.drag = null;
    el.setAttribute('role', 'slider'); el.tabIndex = 0;
    el.setAttribute('aria-valuemin', min); el.setAttribute('aria-valuemax', max);
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', e => this.up(e));
    el.addEventListener('keydown', e => {
      const d = {ArrowLeft: -.1, ArrowDown: -.1, ArrowRight: .1, ArrowUp: .1, PageDown: -10, PageUp: 10}[e.key];
      if (d == null) return; e.preventDefault();
      this.set(this.snap(this.get() + d * (e.shiftKey ? 10 : 1)), false); this.end && this.end(); this.draw();
    });
  }
  snap(v) { return Math.min(this.max, Math.max(this.min, Math.round(v * 10) / 10)); }
  down(e) {
    if (e.button > 0) return;
    this.el.setPointerCapture(e.pointerId);
    this.drag = {x: e.clientX, t: performance.now(), v: this.get(), moved: 0};
    this.el.classList.add('active');
  }
  move(e) {
    const d = this.drag; if (!d) return;
    const now = performance.now(), dx = e.clientX - d.x, dt = Math.max(1, now - d.t), speed = Math.abs(dx) / dt;
    d.moved += Math.abs(dx); d.x = e.clientX; d.t = now;
    const accel = speed > .5 ? Math.min(10, 1 + (speed - .5) * 7) : 1;   // быстрый взмах — крупные шаги
    d.v = Math.min(this.max, Math.max(this.min, d.v - dx / this.px * accel));
    const v = this.snap(d.v);
    if (v !== this.get()) { this.set(v, true); this.draw(v); }
  }
  up() {
    const d = this.drag; if (!d) return;
    this.drag = null; this.el.classList.remove('active');
    if (d.moved > 2 && this.end) this.end();
  }
  draw(v = this.get()) {
    const cv = this.cv, f = fit(cv); if (!f) return;
    const {g, w, h} = f, px = this.px, ink = getComputedStyle(this.el).color;
    this.el.setAttribute('aria-valuenow', v); this.el.setAttribute('aria-valuetext', tr('unit.hz', {f:fmt(v)}));
    g.strokeStyle = ink; g.fillStyle = ink; g.font = '500 11px Jost, sans-serif'; g.textAlign = 'center';
    const span = w / px / 2 + 1, a = Math.max(this.min, Math.floor(v - span)), z = Math.min(this.max, Math.ceil(v + span)), base = h - 20;
    for (let fq = a; fq <= z; fq++) {
      const x = w / 2 + (fq - v) * px, maj = fq % 10 === 0, mid = fq % 5 === 0;
      const L = maj ? base * .62 : mid ? base * .42 : base * .26;
      g.globalAlpha = maj ? .75 : mid ? .42 : .22; g.lineWidth = maj ? 1.5 : 1;
      g.beginPath(); g.moveTo(x, (base - L) / 2 + 4); g.lineTo(x, (base + L) / 2 + 4); g.stroke();
      if (maj) { g.globalAlpha = .62; g.fillText(String(fq), x, h - 5); }
    }
    g.globalAlpha = 1;
  }
}
