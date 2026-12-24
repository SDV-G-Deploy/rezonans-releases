/* Резонанс 2.0 — семейство voice: «живость» голосов в аудиопотоке (без JS на главном потоке).
 * Выходы (все моно), processorOptions = {asp:[уровень…], mods:[{jit, vib, vibHz}…], seed}:
 *   0 … asp.length−1           — придыхание: белый шум (xorshift32) с подъёмом +6 дБ/окт (первая разность), × уровень;
 *   asp.length … +mods.length−1 — модуляция высоты в центах для OscillatorNode.detune (k-rate: одно значение на блок
 *                                 128 отсчётов): дрожание (jitter, шум ниже ~25 Гц, СКО = jit) + вибрато vib центов
 *                                 с медленно «плывущими» глубиной и частотой + «плавание» wob центов (шум ниже ~2,5 Гц:
 *                                 именно оно, а не быстрый jitter, расфазирует обертоны — без него голос «как из петли»).
 * Период xorshift32 — 2^32 − 1 (≈ 27 ч при 44,1 кГц): повторов нет. Сообщение в port → процессор завершается. */
class VoiceNoise extends AudioWorkletProcessor {
  constructor(opt) {
    super();
    const P = (opt && opt.processorOptions) || {};
    this.s = ((P.seed || (Math.random() * 4294967295)) >>> 0) || 0x9e3779b9;
    this.asp = (P.asp || []).map(a => ({a, prev:0}));
    const r = () => this.rnd() * .5 + .5;
    this.mods = (P.mods || []).map(m => ({jit:m.jit || 0, wob:m.wob != null ? m.wob : 5, vib:m.vib || 0, hz:m.vibHz || 5, y:0, w1:0, w2:0,
      ph:r() * 6.283, wph:r() * 6.283, wr:.05 + r() * .06}));
    this.alive = true;
    this.port.onmessage = () => { this.alive = false; };
  }
  rnd() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s >>> 0) * 4.656612873e-10 - 1; }
  process(_in, outs) {
    const nA = this.asp.length, br = 128 / sampleRate, a = 1 - Math.exp(-2 * Math.PI * 25 * br), k = 1 / (.577 * Math.sqrt(a / (2 - a)));
    const b = 1 - Math.exp(-2 * Math.PI * 2.5 * br), kb = 1 / (1.047 * Math.pow(b / (2 - b), .75));   // СКО 2-го порядка (проверено численно)
    for (let i = 0; i < nA && i < outs.length; i++) {
      const d = outs[i][0], A = this.asp[i]; if (!d) continue;
      let s = this.s, p = A.prev; const g = A.a * .5;
      for (let j = 0; j < d.length; j++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const x = (s >>> 0) * 4.656612873e-10 - 1; d[j] = (x - p) * g; p = x; }
      this.s = s; A.prev = p;
    }
    for (let i = 0; i < this.mods.length && nA + i < outs.length; i++) {
      const d = outs[nA + i][0], m = this.mods[i]; if (!d) continue;
      m.y += a * (this.rnd() - m.y);
      m.w1 += b * (this.rnd() - m.w1); m.w2 += b * (m.w1 - m.w2);   // «плавание» высоты ~2,5 Гц (2-й порядок)
      m.wph += 6.283 * m.wr * br;                              // медленное «дыхание» вибрато (≈ 10–20 с)
      const w = Math.sin(m.wph);
      m.ph += 6.283 * m.hz * (1 + .05 * w) * br;
      if (m.ph > 6.283) m.ph -= 6.283;
      d.fill(m.jit * k * m.y + m.wob * kb * m.w2 + m.vib * (1 + .35 * w) * Math.sin(m.ph));
    }
    return this.alive;
  }
}
registerProcessor('rez-voice-noise', VoiceNoise);
