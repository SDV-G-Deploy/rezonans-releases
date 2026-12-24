/* Резонанс 2.0 — семейство «birds»: рассвет, лес, кукушка, вечер. СТИЛИЗОВАННЫЕ синтезированные птицы:
 * без записей, поэтому узнаваемы как «птицы», но не как точные виды. Всё считается в AudioWorklet ./worklets/birds.js.
 * Граф: AudioWorkletNode(stereo) → GainNode (вход/выход) → out. Нет AudioWorklet → тот же генератор один раз
 * считает 96 с (lite 64 с) на главном потоке кусками, петля со сглаженным швом. */

export const FAMILY = 'birds';
export const WORKLET = './worklets/birds.js';
const PROC = 'amb-birds';

const IC = {
  dawn:'<path d="M3 18h18"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 6v3M5.6 9.6l2 2M18.4 9.6l-2 2"/>',
  forest:'<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>',
  cuckoo:'<path d="M4 13c2-4 6-6 10-5l3-2 1 3c2 1 3 3 3 5H9l-5 3z"/><path d="M15 10.5h.01"/>',
  evening:'<path d="M3 18h18"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M4 21h16"/><path d="M15 6c1-1.2 2.6-1.2 3.5 0M11 8c.8-1 2-1 2.8 0"/>',
};

// beta: true — stylized synthesis; pleasant as a backdrop but recognisably synthetic up close (see docs/sounds-air.md)
export const SOUNDS = [
  {id:'birds.dawn',    icon:IC.dawn,    cpu:2, vol:47, beta:true},
  {id:'birds.forest',  icon:IC.forest,  cpu:2, vol:48, beta:true},
  {id:'birds.cuckoo',  icon:IC.cuckoo,  cpu:1, vol:49},
  {id:'birds.evening', icon:IC.evening, cpu:1, vol:40, beta:true},
].map(s => ({...s, live:true, make(ctx, out, o) { return makeVoice(ctx, out, o || {}, s.id.slice(6)); }}));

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
