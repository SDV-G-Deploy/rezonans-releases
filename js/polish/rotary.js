/* Тактильный диск частоты — замена линейке. Вращать пальцем: оборот = 90 Гц, шаг 1 Гц; возле заметных частот
 * (111, 136,1, 174 … 963, 432, 440) диск «защёлкивается» с коротким щелчком вибрации. Удержание без движения
 * (или кнопка «Точно») — точный режим: оборот = 10 Гц, шаг 0,1 Гц, без защёлок. Клавиатура: ↑/↓ ±1 Гц,
 * ←/→ ±0,1 Гц, PageUp/PageDown ±10 Гц. get() → значение; set(v, live) — во время вращения; end() — палец отпущен.
 * Перерисовка — только по событиям (без requestAnimationFrame): поворот ставится одним transform. */
import { NATIVE, CAN_VIB, nat } from '../native.js';
import { S, fmt } from '../state.js';
import { t } from '../i18n/index.js';

export const DETENTS = [111, 136.1, 174, 285, 396, 417, 432, 440, 528, 639, 741, 852, 888, 963];
const HZ_TURN = {coarse:90, fine:10}, ZONE = 1.5, LONG_MS = 450;
const wrap = a => a > 180 ? a - 360 : a < -180 ? a + 360 : a;
/** короткий «щелчок»: в оболочке — через мост (VibrationEffect, 10 мс), в браузере — navigator.vibrate.
 *  1.7: только если включён «Отклик касанием» (S.haptic) — та же настройка, что у удара по чаше и ▶ */
export function tick(strong) {
  if (!CAN_VIB || !S.haptic) return;
  if (NATIVE) nat('vibrate', {timings:[0, strong ? 16 : 9], amplitudes:[0, strong ? 140 : 70]});
  else try { navigator.vibrate(strong ? 14 : 8); } catch (e) {}
}
const KNURL = Array.from({length:72}, (_, i) => { const a = i * 5 * Math.PI / 180, r1 = i % 6 ? 80 : 76, r2 = 87;
  return `M${(100 + Math.sin(a) * r1).toFixed(1)} ${(100 - Math.cos(a) * r1).toFixed(1)}L${(100 + Math.sin(a) * r2).toFixed(1)} ${(100 - Math.cos(a) * r2).toFixed(1)}`; }).join('');

const fineLabel = () => t('dial.fine', {hz:t('unit.hz', {f:fmt(.1)})});
export class Rotary {
  constructor(host, {get, set, end, center = null, name = () => '', min = 1, max = 20000, size = 'big', label = 'dial.discAria'}) {
    Object.assign(this, {host, get, set, end, onCenter:center, name, min, max, label});   // label — ключ словаря (1.9)
    this.fine = false; this.sticky = false; this.ang = get() * 360 / HZ_TURN.coarse; this.drag = null; this.snapN = null;
    host.classList.add('rot-wrap', 'rot-' + size);
    host.innerHTML = `<div class="rot" role="slider" tabindex="0" aria-label="${t(label)}" aria-valuemin="${min}" aria-valuemax="${max}">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle class="rot-track" cx="100" cy="100" r="95"/>
        <g class="rot-knob"><circle class="rot-face" cx="100" cy="100" r="88"/><path class="rot-knurl" d="${KNURL}"/><circle class="rot-grip" cx="100" cy="27" r="5"/></g>
        <path class="rot-ptr" d="M100 1l6 9h-12z"/>
      </svg>
      <div class="rot-read"><b class="rot-v"></b><small>${t('unit.hzShort')}</small><span class="rot-n"></span><i class="rot-m"></i></div>
    </div>
    <button class="rot-fine" type="button" aria-pressed="false">${fineLabel()}</button>`;
    this.el = host.querySelector('.rot'); this.knob = host.querySelector('.rot-knob');
    this.fb = host.querySelector('.rot-fine');
    this.fb.onclick = () => { this.sticky = !this.sticky; this.setFine(this.sticky); };
    const el = this.el;
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', e => this.up(e));
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('keydown', e => {
      const d = {ArrowUp:1, ArrowDown:-1, ArrowRight:.1, ArrowLeft:-.1, PageUp:10, PageDown:-10}[e.key];
      if (d == null) return; e.preventDefault();
      const v = this.clamp(Math.round((this.get() + d) * 10) / 10);
      this.set(v, false); this.end && this.end(); this.draw(v, true);
    });
    this.draw();
  }
  clamp(v) { return Math.min(this.max, Math.max(this.min, v)); }
  /** 1.9: смена языка — подписи и число в текущем формате */
  relabel() {
    this.el.setAttribute('aria-label', t(this.label));
    this.host.querySelector('.rot-read small').textContent = t('unit.hzShort');
    this.fb.textContent = fineLabel();
    this.host.querySelector('.rot-m').textContent = this.fine ? t('dial.fineOn') : '';
    this.draw(this.get(), !this.drag);
  }
  setFine(on) {
    this.fine = on; this.fb.setAttribute('aria-pressed', on);
    this.host.classList.toggle('fine', on);
    this.host.querySelector('.rot-m').textContent = on ? t('dial.fineOn') : '';
  }
  center() { const r = this.el.getBoundingClientRect(); return {x:r.left + r.width / 2, y:r.top + r.height / 2, R:r.width / 2}; }
  angleOf(e, c) { return Math.atan2(e.clientX - c.x, c.y - e.clientY) * 180 / Math.PI; }
  down(e) {
    if (e.button > 0) return;
    const c = this.center(), dist = Math.hypot(e.clientX - c.x, e.clientY - c.y);
    try { this.el.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault();
    this.drag = {c, a:this.angleOf(e, c), raw:this.get(), x:e.clientX, y:e.clientY, moved:0, mid:dist < c.R * .45, t:performance.now()};
    this.snapN = DETENTS.find(n => Math.abs(n - this.get()) < .05) ?? null;
    this.host.classList.add('active');
    clearTimeout(this.lp);
    this.lp = setTimeout(() => { if (this.drag && this.drag.moved < 6 && !this.fine) { this.setFine(true); this.drag.lpFine = true; tick(true); } }, LONG_MS);
  }
  move(e) {
    const d = this.drag; if (!d) return;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
    if (d.moved < 6 || (d.mid && Math.hypot(e.clientX - d.c.x, e.clientY - d.c.y) < d.c.R * .2)) return;   // дрожь пальца и центр (там угол скачет) не крутят
    const a = this.angleOf(e, d.c), da = wrap(a - d.a); d.a = a;
    clearTimeout(this.lp);
    this.ang += da;
    d.raw = this.clamp(d.raw + da / 360 * (this.fine ? HZ_TURN.fine : HZ_TURN.coarse));
    let v;
    if (this.fine) v = Math.round(d.raw * 10) / 10;
    else {
      const n = DETENTS.find(x => Math.abs(x - d.raw) < ZONE);
      if (n != null && n !== this.snapN) { tick(false); this.host.classList.remove('detent'); void this.host.offsetWidth; this.host.classList.add('detent'); }
      this.snapN = n ?? null;
      v = n ?? Math.round(d.raw);
    }
    v = this.clamp(v);
    if (v !== this.get()) this.set(v, true);
    this.draw(v);
  }
  up() {
    const d = this.drag; if (!d) return;
    clearTimeout(this.lp); this.drag = null; this.host.classList.remove('active');
    if (d.lpFine && !this.sticky) this.setFine(false);
    if (d.moved >= 6 && this.end) this.end();
    else if (d.mid && !d.lpFine && this.onCenter && performance.now() - d.t < 400) this.onCenter();   // касание в центр — ввести точно
  }
  /** v — значение; sync — подогнать поворот диска под значение (смена извне: кнопки, ввод, список) */
  draw(v = this.get(), sync = !this.drag) {
    if (sync) this.ang = v * 360 / HZ_TURN.coarse;
    this.knob.style.transform = `rotate(${(this.ang % 360).toFixed(2)}deg)`;
    const hzt = t('unit.hz', {f:fmt(v)});
    this.host.querySelector('.rot-v').textContent = fmt(v);
    const n = this.name(v); this.host.querySelector('.rot-n').textContent = n;
    this.el.setAttribute('aria-valuenow', v); this.el.setAttribute('aria-valuetext', n ? hzt + ', ' + n : hzt);
    this.host.classList.toggle('on-detent', DETENTS.some(x => Math.abs(x - v) < .05));
  }
}
