/* Резонанс 2.0 — семейство «air»: ветер, буря за окном, листва, камин, костёр, сверчки, летняя ночь.
 * Весь звук считается в AudioWorklet ./worklets/air.js (xorshift, без записей). Здесь — только граф из 2–3 узлов:
 *   AudioWorkletNode(stereo) → GainNode (плавный вход/выход) → out (слот ядра).
 * Нет AudioWorklet (o.worklet === false или узел не создаётся) → тот же генератор на главном потоке один раз
 * считает 96 с (lite: 64 с) кусками в паузах, шов петли сглажен кроссфейдом 2 с. */

export const FAMILY = 'air';
export const WORKLET = './worklets/air.js';
const PROC = 'amb-air';

// 24×24 stroke icons (stroke=currentColor, no fill — как остальные иконки)
const IC = {
  wind:'<path d="M3 9h11a3 3 0 1 0-3-3"/><path d="M3 13h15a3 3 0 1 1-3 3"/><path d="M3 17h7"/>',
  storm:'<path d="M3 8h12a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h8"/><path d="M2.5 20.5h19"/>',
  leaves:'<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l8-8"/>',
  fire:'<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-4 3.5-6 4-10 2.5 2 4 4 4.5 6.5 1-1 1.5-2 1.6-3.2 1.8 1.8 2.9 4.2 2.9 6.7 0 3.4-2.5 6-6.5 6z"/><path d="M3 21h18"/>',
  campfire:'<path d="M12 16c-2.2 0-3.5-1.4-3.5-3.3 0-2.2 2-3.3 2.2-5.7 1.4 1.1 2.2 2.2 2.5 3.6.6-.6.8-1.1.9-1.8 1 1 1.4 2.3 1.4 3.9 0 1.9-1.3 3.3-3.5 3.3z"/><path d="M4 20l16-3M4 17l16 3"/>',
  crickets:'<path d="M6 15c2-4 7-6 12-5"/><path d="M8 14l-2 5M12 12.5l-1 6M16 11l1 7"/><path d="M18 10l3-5M17 10.5l1.5-6"/>',
  frogs:'<path d="M5 14c0-3.5 3-6 7-6s7 2.5 7 6c0 2.5-3 4-7 4s-7-1.5-7-4z"/><path d="M8.5 8.5a2 2 0 1 1 1.5-3M15.5 8.5a2 2 0 1 0-1.5-3M9 14c1.8 1.2 4.2 1.2 6 0"/>',
  night:'<path d="M17 4.5a7 7 0 1 0 2.5 12A6 6 0 0 1 17 4.5z"/><path d="M3 20c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/>',
};

export const SOUNDS = [
  {id:'air.wind',       icon:IC.wind,     cpu:1, vol:50},
  {id:'air.wind-storm', icon:IC.storm,    cpu:1, vol:48},
  {id:'air.leaves',     icon:IC.leaves,   cpu:2, vol:49},
  {id:'air.fire',       icon:IC.fire,     cpu:1, vol:50},
  {id:'air.campfire',   icon:IC.campfire, cpu:2, vol:50},
  {id:'air.crickets',   icon:IC.crickets, cpu:1, vol:46},
  {id:'air.night',      icon:IC.night,    cpu:1, vol:48},
  {id:'air.frogs',      icon:IC.frogs,    cpu:1, vol:46, synth:'night'},   // 2.1: только запись (rec.js), запасной — «Летняя ночь»
].map(s => ({...s, live:true, make(ctx, out, o) { return makeVoice(ctx, out, o || {}, s.synth || s.id.slice(4)); }}));

let modP = null;   // fallback: the worklet file is also a normal ES module exporting makeGen()
const loadGen = () => modP || (modP = import(new URL(WORKLET, import.meta.url).href));

function makeVoice(ctx, out, o, kind) {
  const t0 = ctx.currentTime, g = ctx.createGain(), live = o.live !== false;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 2.5); g.connect(out);
  const seed = (Math.random() * 4294967295 >>> 0) || 1;
  let src = null, fb = false, freed = false, endAt = Infinity;
  try {
    if (o.worklet !== false && typeof AudioWorkletNode !== 'undefined')
      src = new AudioWorkletNode(ctx, PROC, {numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2], processorOptions:{kind, seed, lite:!!o.lite}});
  } catch (e) { src = null; }
  const V = {nodes:[g], kind, fallback:false, freed:false,
    setLive(on, t) { if (src && src.parameters) src.parameters.get('live').setTargetAtTime(on ? 1 : 0, Math.max(t || 0, ctx.currentTime), 4); },
    stop(t) {
      t = Math.max(t == null ? ctx.currentTime : t, ctx.currentTime);
      if (endAt < Infinity) return endAt;
      const p = g.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
      p.linearRampToValueAtTime(0, t + 1.5);
      endAt = t + 1.6;
      if (src && src.port) src.port.postMessage({stopAt:endAt + .05});
      const sn = ctx.createConstantSource(); sn.offset.value = 0; sn.connect(g); sn.onended = free; sn.start(t); sn.stop(endAt);
      V.nodes.push(sn);
      return endAt;
    }};
  function free() {
    if (freed) return; freed = true; V.freed = true;
    if (src && src.port) src.port.postMessage({stop:true});
    for (const n of V.nodes) { try { if (n.stop && n !== src && n.buffer) n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }
    V.nodes.length = 0;
  }
  if (src) {
    src.parameters.get('live').value = live ? 1 : 0;
    src.connect(g); V.nodes.unshift(src);
    V.ready = Promise.resolve();
  } else {
    V.fallback = true;
    V.ready = renderFallback(ctx, kind, seed, !!o.lite).then(buf => {
      if (freed) return;
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration;
      s.connect(g); s.start(Math.max(ctx.currentTime, t0)); V.nodes.unshift(s); src = null;
    }).catch(() => {});
  }
  return V;
}

/** Один раз: 96 с (lite 64 с) + 2 с на кроссфейд шва, кусками по 4 с между которыми отдаём поток. */
async function renderFallback(ctx, kind, seed, lite) {
  const {makeGen} = await loadGen();
  const sr = ctx.sampleRate, sec = lite ? 64 : 96, X = 2 * sr, len = sec * sr, total = len + X;
  const gen = makeGen(kind, sr, seed, lite), L = new Float32Array(total), R = new Float32Array(total), bl = new Float32Array(128), br = new Float32Array(128);
  for (let i = 0; i < total;) {
    const stop = Math.min(total, i + 4 * sr);
    for (; i < stop; i += 128) { const n = Math.min(128, total - i); gen.render(bl, br, n, 1); L.set(bl.subarray(0, n), i); R.set(br.subarray(0, n), i); }
    await new Promise(r => setTimeout(r, 0));
  }
  const buf = ctx.createBuffer(2, len, sr);
  for (const [c, d] of [[0, L], [1, R]]) {
    const o = buf.getChannelData(c); o.set(d.subarray(0, len));
    for (let j = 0; j < X; j++) { const a = Math.sin(Math.PI / 2 * j / X); o[j] = o[j] * a + d[len + j] * Math.cos(Math.PI / 2 * j / X); }
  }
  return buf;
}
