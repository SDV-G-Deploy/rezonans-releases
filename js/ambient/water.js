/* Резонанс 2.0 — семейство «Вода» (дождь, море, ручей, река, водопад). Всё синтезируется на телефоне.
 * Звук считает AudioWorklet 'rz-water' (./worklets/water.js): один узел на звук + усилитель для плавных входа/выхода.
 * Без AudioWorklet (addModule не удался) — тот же генератор WaterDSP один раз рассчитывает длинный буфер
 * (61–67 с, 22 кГц) и играет его по кругу с медленно плывущей скоростью (±0,4 %); гром «Грозы» тогда — отдельные
 * разовые буферы в случайные моменты (иначе один и тот же раскат повторялся бы на каждом круге).
 * API — контракт r9: SOUNDS[i].make(ctx, out, o) → {setLive, stop, nodes}.
 */
import { WaterDSP } from './worklets/water.js';

export const FAMILY = 'water';
export const WORKLET = './worklets/water.js';

const FADE_IN = 2, FADE_OUT = 1.5, FB_SR = 22050;
let seedN = 0;
const newSeed = () => ((Math.random() * 4294967296) ^ Math.imul(++seedN, 0x9e3779b9)) >>> 0 || 1;

/** Запасной путь: длинный буфер, рассчитанный тем же генератором */
function renderBuffer(ctx, kind, o, sec, opt) {
  const sr = Math.min(ctx.sampleRate, FB_SR), n = Math.round(sec * sr), b = ctx.createBuffer(2, n, sr);
  const d = new WaterDSP(kind, sr, newSeed(), !!o.lite, o.live !== false, 1, opt);
  const L = b.getChannelData(0), R = b.getChannelData(1);
  d.fill(L, R);
  // на другой частоте дискретизации баланс слоёв чуть другой — выравниваем громкость (RMS −20 dBFS) и пики
  if (!(opt && opt.thunderOnly)) {
    let q = 0; for (let i = 0; i < n; i++) q += L[i] * L[i] + R[i] * R[i];
    const k = .1 / Math.sqrt(q / 2 / n + 1e-20);
    for (const c of [L, R]) for (let i = 0; i < n; i++) { let x = c[i] * k, a = x < 0 ? -x : x; if (a > .38) { a = .38 + .17 * Math.tanh((a - .38) / .17); x = x < 0 ? -a : a; } c[i] = x; }
  }  else { const f = Math.round(3 * sr); for (const c of [L, R]) for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f; }   // хвост раската — без обрыва
  return b;
}

function make(kind, ctx, out, o = {}) {
  const t0 = ctx.currentTime, g = ctx.createGain(), nodes = [g];
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + FADE_IN);
  g.connect(out);
  let src = null, port = null, timers = [], done = false, stopped = false;
  if (o.worklet !== false && typeof AudioWorkletNode !== 'undefined') {
    try {
      src = new AudioWorkletNode(ctx, 'rz-water', {numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2],
        processorOptions:{kind, seed:newSeed(), lite:!!o.lite, live:o.live !== false, stats:!!globalThis.__rezAmbStats}});   // 2.0.1: счётчики раз в 5 с — только для тестов
      port = src.port;
    } catch (e) { src = null; }
  }
  const voice = {nodes, kind, worklet:!!src, done:false, stats:null};
  if (src) {
    port.onmessage = ev => { const m = ev.data || {}; if (m.stats) voice.stats = m.stats; if (m.ended) free(); };
    src.connect(g); nodes.unshift(src);
  } else {
    // запасной путь: буфер ≥ 61 с; скорость плывёт (два копии одного места не совпадают)
    const storm = kind === 'storm';
    const buf = renderBuffer(ctx, kind, o, o.lite ? 61 : 67, storm ? {noThunder:true} : null);
    const s = ctx.createBufferSource(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    s.buffer = buf; s.loop = true; lfo.frequency.value = .011 + Math.random() * .006; lg.gain.value = .004;
    lfo.connect(lg); lg.connect(s.playbackRate); s.connect(g);
    s.start(t0, Math.random() * buf.duration); lfo.start(t0);
    nodes.unshift(s, lfo, lg); src = s;
    if (storm) {   // далёкий гром — разовые буферы раз в 35–95 с (таймер раз в десятки секунд)
      const th = [0, 1].map(() => renderBuffer(ctx, kind, o, 16, {thunderOnly:true}));
      const shot = () => { if (stopped) return;
        const b = ctx.createBufferSource(); b.buffer = th[Math.random() < .5 ? 0 : 1]; b.playbackRate.value = .85 + Math.random() * .25;
        b.connect(g); b.start(); nodes.push(b); b.onended = () => { try { b.disconnect(); } catch (e) {} const i = nodes.indexOf(b); if (i >= 0) nodes.splice(i, 1); };
        timers.push(setTimeout(shot, (35 + Math.random() * 60) * 1000)); };
      timers.push(setTimeout(shot, (9 + Math.random() * 11) * 1000));
    }
  }
  function free() {
    if (done) return; done = voice.done = true;
    timers.forEach(clearTimeout); timers = [];
    for (const n of nodes) { try { if (n.stop) n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }
    if (port) port.onmessage = null;
  }
  voice.setLive = (on) => { if (port) port.postMessage({live:!!on}); };   // буфер запасного пути уже рассчитан
  voice.stop = (t) => {
    const now = ctx.currentTime; t = Math.max(t || now, now);
    const end = t + FADE_OUT;
    if (stopped) return voice.end; stopped = true;
    const p = g.gain;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
    p.linearRampToValueAtTime(0, end);
    voice.end = end + .05;
    if (port) port.postMessage({end:voice.end});
    else { try { src.stop(voice.end); } catch (e) {} src.onended = free; }
    timers.forEach(clearTimeout); timers = [];
    // страховка: если сообщение/ended не придёт — отключить по таймеру
    timers.push(setTimeout(free, Math.max(0, voice.end - now + .5) * 1000));
    return voice.end;
  };
  return voice;
}

const I = {
  cloud: 'M7 14.5h10a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.8 6.6 4 4 0 0 0 7 14.5z',
};
const S = (name, icon, cpu, vol, extra) => ({id:'water.' + name, icon, cpu, vol, live:true, ...extra, make:(ctx, out, o) => make(extra && extra.synth || name, ctx, out, o)});

export const SOUNDS = [
  S('rain', `<path d="${I.cloud}"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/>`, 2, 50),
  S('rain-light', `<path d="${I.cloud}"/><path d="M10 17.5l-.7 1.8M14.5 18.5l-.7 1.8"/>`, 2, 50),
  S('rain-heavy', `<path d="${I.cloud}"/><path d="M6.5 17l-1.2 3.5M9.5 17l-1.2 3.5M12.5 17l-1.2 3.5M15.5 17l-1.2 3.5M18.5 17l-1.2 3.5"/>`, 2, 52),
  S('storm', `<path d="${I.cloud}"/><path d="M12.5 15l-2 3.2h3l-2 3.3M8 17l-1 2.5M17 17l-1 2.5"/>`, 2, 52),
  S('rain-roof', `<path d="M3 14l9-7 9 7M6 12v8h12v-8"/><path d="M8 2.5v2M12 1.5v2M16 2.5v2"/>`, 2, 50),
  S('rain-tent', `<path d="M3 20L12 6l9 14zM12 6v14M9.5 20l2.5-4.5 2.5 4.5"/><path d="M7 2.5v1.8M12 1.5v1.8M17 2.5v1.8"/>`, 2, 50),
  S('rain-window', `<path d="M5 3.5h14v17H5zM12 3.5v17M5 12h14"/><path d="M8.5 6v2M15.5 14.5v3M8 15c0 1.5.5 2.5.5 3.5"/>`, 2, 50),
  S('rain-leaves', `<path d="M6 20c0-7 4-11 12-12-1 8-5 12-12 12zM6 20l7-7"/><path d="M7 2.5v2M11 1.5v2M15 2.5v2"/>`, 1, 50, {synth:'rain'}),   // 2.1: только записи (rec.js)
  S('rain-car', `<path d="M3 17v-3.5l2-1 2-4h8l3 4 3 1V17zM7 17v2M17 17v2"/><path d="M8 2.5v2M12 1.5v2M16 2.5v2"/>`, 1, 50, {synth:'rain-heavy'}),
  S('shore', `<path d="M2 14c2.5-3 5-3 7 0s4.5 3 7 0 4.5-3 6 0"/><path d="M2 19c3 1 6-1 10 0s7 1 10 0"/>`, 1, 55),
  S('sea-calm', `<path d="M3 12c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M5 16.5c1.2-.8 2.4-.8 3.6 0s2.4.8 3.6 0 2.4-.8 3.6 0"/>`, 1, 50),
  S('sea-room', `<path d="M4 4h16v16H4z"/><path d="M7 14c1.7-1.5 3.3-1.5 5 0s3.3 1.5 5 0"/>`, 1, 43),
  S('surf', `<path d="M2 18c3 0 4.5-2 5.5-5 1.5-4.5 5-7 9.5-6-2.5 1-3.5 3-2.5 5s3.5 2 5.5 0"/><path d="M2 21.5h20"/>`, 1, 52),
  S('stream', `<path d="M6 3c3 3-3 6 0 9s-2 6 1 9M14 3c3 3-3 6 0 9s-2 6 1 9"/><path d="M18.5 9.5h.01M19.5 16h.01"/>`, 2, 45),
  S('river', `<path d="M2 8c3-2 6 2 10 0s7-2 10 0M2 13c3-2 6 2 10 0s7-2 10 0M2 18c3-2 6 2 10 0s7-2 10 0"/>`, 1, 50),
  S('waterfall', `<path d="M4 3h16M8 3v11M12 3v13M16 3v11"/><path d="M3 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/>`, 1, 50),
];
