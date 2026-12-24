/* Резонанс 2.1 — настоящие записи (вода, огонь, птицы, ветер) вместо синтеза, который не звучал как природа.
 * Запись заранее нарезана на куски (scripts/build-rec.py → www/snd/<звук>/NN.ogg, Opus) с запасом под стык. Здесь куски
 * идут внахлёст с равномощным кроссфейдом: «живой» — вразброс, не повторяя недавние, с лёгкой разницей громкости и
 * скорости; не «живой» — по порядку и ровно. Петли длиной в файл не слышно, а в памяти — только 2–4 куска, не вся запись.
 * Батарея: штатные BufferSource + Gain, без ворклета; один таймер на звук раз в несколько секунд, на паузе — ни одного.
 * Куски не загрузились — make() звука играет прежний синтез (fallback).
 * API — как у семейств: make(ctx, out, o) → {setLive, stop, nodes}. */

import { WEB } from '../web.js';

const FADE_IN = 1.5, FADE_OUT = 1.5;
const AHEAD = 30;          // с звука впереди: таймеры WebView при погашенном экране могут опаздывать
const BASE = new URL('../../snd/', import.meta.url).href;
export const REC = {stat:{chunks:0, fails:0, fallbacks:0}, base:BASE, noOpus:false};   // noOpus — браузер не умеет эти записи (Safari до 18.4): больше не качаем
const frozen = ctx => ctx.state === 'suspended' || ctx.state === 'interrupted';   // interrupted — звонок на iPhone
const WAIT = WEB ? 25000 : 8000, TRIES = WEB ? 4 : 2;   // сеть бывает медленной, файлы в приложении — нет

const N = 48, UP = new Float32Array(N), DOWN = new Float32Array(N);
for (let i = 0; i < N; i++) { const a = i / (N - 1) * Math.PI / 2; UP[i] = Math.sin(a); DOWN[i] = Math.cos(a); }

async function load(ctx, url) {
  let tm; const late = new Promise((_, no) => { tm = setTimeout(() => no(new Error('timeout')), WAIT); });   // зависшее чтение не должно остановить звук навсегда
  try { return await Promise.race([late, (async () => {
    const r = await fetch(url); if (!r.ok && r.status !== 0) throw new Error('http ' + r.status);
    const raw = await r.arrayBuffer(); let b;
    try { b = await ctx.decodeAudioData(raw); } catch (e) { if (WEB && !REC.stat.chunks) REC.noOpus = true; throw e; }
    REC.stat.chunks++; return b; })()]); }
  finally { clearTimeout(tm); }
}
const pad = i => String(i).padStart(2, '0');

/** Порядок кусков: live — случайный без недавних; иначе по кругу */
export function picker(n, rnd = Math.random) {
  const last = []; let seq = Math.floor(rnd() * n);
  return live => {
    let i;
    if (!live || n < 3) i = seq = (seq + 1) % n;
    else { const keep = Math.min(n - 2, Math.ceil(n * .6)); do i = Math.floor(rnd() * n); while (last.slice(-keep).includes(i)); seq = i; }
    last.push(i); if (last.length > n) last.shift();
    return i;
  };
}

/** def — запись из manifest.js: {dir, n, x (нахлёст, с), shots:{dir, n, every:[от, до], gain}} */
export function makeRec(def, ctx, out, o, fallback) {
  const t0 = ctx.currentTime, g = ctx.createGain(), nodes = [g], next = picker(def.n), nextShot = def.shots && picker(def.shots.n);
  g.gain.setValueAtTime(0, t0); g.connect(out);
  let live = o.live !== false, end = 0, first = true, stopped = false, timer = 0, busy = false, alt = null, fails = 0, shotAt = 0;
  const playing = new Set();
  const V = {nodes, rec:true, get fallback() { return !!alt; }, get end() { return end; }};

  function put(buf, at, x, k, rate) {
    const s = ctx.createBufferSource(), e = ctx.createGain(), d = buf.duration / rate;
    s.buffer = buf; s.playbackRate.value = rate; s.connect(e); e.connect(g);
    e.gain.value = 0;
    e.gain.setValueCurveAtTime(UP.map(v => v * k), at, x);
    e.gain.setValueCurveAtTime(DOWN.map(v => v * k), at + d - x, x);
    s.start(at); s.stop(at + d + .02); playing.add(s); nodes.push(s, e);
    s.onended = () => { playing.delete(s); for (const n of [s, e]) { try { n.disconnect(); } catch (er) {} const i = nodes.indexOf(n); if (i >= 0) nodes.splice(i, 1); } };
    return d;
  }
  async function fill() {
    if (busy || stopped || alt) return;
    if (REC.noOpus && fallback) { REC.stat.fallbacks++; alt = fallback(ctx, out, {...o, live}); return; }
    busy = true; clearTimeout(timer); timer = 0;
    try {
      while (!stopped && (first || end - ctx.currentTime < AHEAD)) {
        const buf = await load(ctx, BASE + def.dir + '/' + pad(next(live)) + '.ogg'); if (stopped) break;
        const x = first ? .05 : def.x, now = ctx.currentTime, at = first ? now + .02 : Math.max(end - def.x, now + .02);
        const k = live ? 10 ** ((Math.random() - .5) * 2.4 / 20) : 1, rate = live && def.vary !== 0 ? 1 + (Math.random() - .5) * .04 : 1;
        if (first) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + FADE_IN); shotAt = at + 6 + Math.random() * 10; }
        end = at + put(buf, at, Math.min(def.x, buf.duration / 3), k, rate); first = false; fails = 0;
        if (def.shots && shotAt < end) {   // редкие события поверх (далёкий гром)
          const sb = await load(ctx, BASE + def.shots.dir + '/' + pad(nextShot(true)) + '.ogg'); if (stopped) break;
          put(sb, Math.max(shotAt, ctx.currentTime + .05), .4, def.shots.gain * (.6 + Math.random() * .4), .9 + Math.random() * .15);
          const [a, b] = def.shots.every; shotAt += a + Math.random() * (b - a);
        }
      }
    } catch (e) {
      REC.stat.fails++;
      if (!stopped && (++fails >= TRIES || REC.noOpus) && fallback && (first || end < ctx.currentTime + 1)) { REC.stat.fallbacks++; alt = fallback(ctx, out, {...o, live}); }
    }
    busy = false; arm();
  }
  function arm() {
    if (stopped || alt || timer || frozen(ctx) || typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext) return;
    timer = setTimeout(() => { timer = 0; fill(); }, first ? 400 : Math.max(500, (end - ctx.currentTime - AHEAD + 6) * 1000));
  }
  const onState = () => { if (frozen(ctx)) { clearTimeout(timer); timer = 0; } else if (ctx.state === 'running') fill(); };
  if (ctx.addEventListener) ctx.addEventListener('statechange', onState);
  V.ready = fill();

  V.setLive = (on, t) => { live = !!on; if (alt && alt.setLive) alt.setLive(on, t); };
  V.stop = t => {
    const now = ctx.currentTime; t = Math.max(t ?? now, now);
    if (stopped) return V.ended; stopped = true; clearTimeout(timer); timer = 0;
    if (ctx.removeEventListener) ctx.removeEventListener('statechange', onState);
    const p = g.gain;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
    p.linearRampToValueAtTime(0, t + FADE_OUT);
    for (const s of playing) try { s.stop(t + FADE_OUT + .05); } catch (e) {}
    // на паузе часы стоят и onended не придёт — отпускаем куски сразу, иначе память растёт
    if (frozen(ctx)) { for (const s of playing) try { s.onended = null; s.disconnect(); s.buffer = null; } catch (e) {} playing.clear(); }
    V.ended = t + FADE_OUT + .05;
    if (alt) V.ended = Math.max(V.ended, alt.stop(t) || 0);
    return V.ended;
  };
  return V;
}
