/* Резонанс 2.0 — семейство «Вода»: генератор дождя, моря, ручья, реки и водопада (AudioWorklet).
 *
 * Один процессор 'rz-water' на звук; всё считается здесь, без отдельных узлов Web Audio на каждую каплю.
 * Тот же класс WaterDSP основной поток использует для запасного пути (нет AudioWorklet): один раз
 * рассчитывает длинный буфер (≥ 61 с) и играет его по кругу с медленно плывущей скоростью.
 *
 * Слои (все по выбору пресета):
 *  bed   — постоянная «подложка»: белый/розовый/коричневый шум (xorshift32), ФНЧ (SVF), ФВЧ, независимые L/R
 *  pat   — поле мелких ударов (пуассоновские импульсы, амплитуда логнормальная) → полосовой фильтр: «шелест» дождя,
 *          пена волн, перекат воды по камням
 *  drop  — крупные капли: импульс → полосовой «корпус» удара + иногда пузырёк (затухающий синус с растущей
 *          высотой, по van den Doel 2005: d = 0.13f + 0.0072f^1.5)
 *  modal — резонаторы поверхности (крыша, ткань палатки, стекло): 2-полюсные моды, возбуждаются ударами
 *  waves — отдельные волны со случайным периодом: медленный подъём, разбивание (ярче), откат с шипением пены
 *  thunder — далёкий гром: коричневый шум за ФНЧ 80–250 Гц, несколько «раскатов» с мягкой атакой (без треска)
 *  emit  — источники пузырьков (места ручья, струйки по стеклу, капель с карниза) с «бурлением» (быстрый случайный
 *          процесс → скопления пузырьков)
 * Огибающие и коэффициенты фильтров — раз в блок (128 отсчётов), звук — по отсчётам.
 * «Живой» режим: медленный дрейф интенсивности (процесс Орнштейна–Уленбека, τ ≈ 30 с): громкость ±1,5 дБ,
 * частота капель/волн ±30 %. Выключен → дрейф плавно уходит к среднему.
 */
const PI = Math.PI;
const rr = (a, b, u) => a + (b - a) * u;

/* ---------------------------------------------------------------- пресеты */
// Баланс слоёв внутри пресета; итоговое усиление каждого звука — в таблице OUT ниже.
export const PRESETS = {
  rain: {
    bed: {w:.15, p:1, b:.5, lp:2600, q:.6, hp:140, g:.30},
    pat: {rate:1500, fc:2000, q:.9, lp:4200, g:.32, sig:.75},
    drop: {rate:22, fc:950, q:1.3, g:4, sig:.6, bub:.05, bf:[900, 2300], bg:.05, dk:.8},
    bubLP: 4500, drift: {db:1.5, rate:.3},
  },
  'rain-light': {
    bed: {w:.1, p:1, b:.4, lp:2100, q:.6, hp:180, g:.16},
    pat: {rate:380, fc:2300, q:1, lp:4500, g:.34, sig:.7},
    drop: {rate:11, fc:1400, q:1.8, g:4, sig:.5, bub:.04, bf:[1100, 2600], bg:.05, dk:.8},
    bubLP: 4500, drift: {db:1.5, rate:.35},
  },
  'rain-heavy': {
    bed: {w:.2, p:1, b:.8, lp:3300, q:.6, hp:90, g:.42},
    pat: {rate:4200, fc:1800, q:.8, lp:4000, g:.24, sig:.7},
    drop: {rate:55, fc:650, q:1.1, g:3, sig:.6, bub:.05, bf:[700, 2000], bg:.045, dk:.8},
    bubLP: 4000, drift: {db:1.5, rate:.3},
  },
  storm: {
    bed: {w:.15, p:1, b:.8, lp:3000, q:.6, hp:90, g:.38},
    pat: {rate:3200, fc:1800, q:.8, lp:4000, g:.24, sig:.7},
    drop: {rate:40, fc:700, q:1.1, g:3, sig:.6, bub:.05, bf:[700, 2000], bg:.045, dk:.8},
    bubLP: 4000, drift: {db:2, rate:.4},
    thunder: {first:[9, 20], every:[35, 95], g:.35, lp:[90, 210]},
  },
  // крыша чердака (не жесть: глухие удары, без «звона банок»); снаружи шум приглушён; иногда капает с карниза
  'rain-roof': {
    bed: {w:0, p:1, b:.8, lp:1800, q:.6, hp:70, g:.30},
    pat: {rate:1900, fc:1700, q:.8, lp:3000, g:.25, sig:.7},
    drop: {rate:34, fc:420, q:1.4, g:.35, sig:.45, bub:0},
    modal: {f:[210, 290, 400, 540, 730, 980, 1350, 1900], t60:[.07, .065, .06, .055, .05, .045, .04, .03],
      a:[.55, .65, .8, .75, .6, .42, .22, .1], g:.0045, mp:.35, md:1},
    emit: [{pan:.8, f:[850, 1250], rate:1.1, burst:.25, g:.035, dk:.35, xi:[.02, .06], drip:1}],
    bubLP: 3000, drift: {db:1.5, rate:.3},
  },
  // палатка: мягкие удары по ткани (низкие моды 85–320 Гц) + лёгкий тик; дождь снаружи глухой
  'rain-tent': {
    bed: {w:0, p:1, b:.8, lp:1100, q:.6, hp:70, g:.34},
    pat: {rate:900, fc:1900, q:1, lp:3200, g:.4, sig:.7},
    drop: {rate:30, fc:1500, q:1.2, g:1.2, sig:.4, bub:0},
    modal: {f:[160, 225, 310, 430, 590, 800], t60:[.055, .05, .045, .04, .035, .03], a:[.7, .85, .85, .7, .5, .35], g:.0035, mp:.25, md:1},
    bubLP: 2500, drift: {db:1.5, rate:.3},
  },
  // окно: снаружи дождь глухой; по стеклу — короткие стеклянные тики и иногда стекающие струйки
  'rain-window': {
    bed: {w:0, p:1, b:.7, lp:1500, q:.6, hp:80, g:.30},
    pat: {rate:700, fc:2600, q:1, lp:4500, g:.05, sig:.8},
    // стекло: у каждой капли свой короткий «тик» (затухающий синус 1,8–4,2 кГц, 10–25 мс) — не постоянные моды
    drop: {rate:13, fc:2600, q:1.4, lp:3200, g:6.5, sig:.28, bub:0, tick:{f:[1800, 3800], g:.12, dk:.3}},
    riv: {every:[4, 13], dur:[1.2, 3.5], rate:22, f:[1500, 2900], g:.2, dk:.45},
    bubLP: 4200, drift: {db:1.5, rate:.3},
  },
  // берег: отдельные волны (период 6–12 с), разбивание, откат с шипением пены
  shore: {
    bed: {w:0, p:.6, b:1, lp:520, q:.6, hp:40, g:.16},
    waves: {per:[6, 12], rise:[1.8, 3.6], fall:[1.6, 3.2], sig:.3, body:.9, bright:1500, lp0:520,
      wash:{g:1, rate:2600, fc:2500, q:.7, lp:3600, tw:[1.4, 2.6]}, boom:0},
    pat: {rate:0, fc:2500, q:.7, lp:3600, g:.24, sig:.6},
    drift: {db:1.5, rate:.25},
  },
  // спокойное море: частые маленькие всплески у камней, редкие «плюх»
  'sea-calm': {
    bed: {w:0, p:1, b:.5, lp:600, q:.6, hp:60, g:.14},
    waves: {per:[1.4, 4.8], rise:[.35, .9], fall:[.5, 1.2], sig:.45, body:.8, bright:1400, lp0:600,
      wash:{g:.7, rate:1100, fc:2400, q:.8, lp:4200, tw:[.4, .9]}, boom:0, plop:.55},
    pat: {rate:0, fc:2400, q:.8, lp:4200, g:.18, sig:.6},
    plop: {f:[170, 420], g:.15, dk:.55},
    bubLP: 1800, drift: {db:1.5, rate:.25},
  },
  // далёкое море из комнаты: те же волны, но за стеной (ФНЧ), узкая стереобаза
  'sea-room': {
    bed: {w:0, p:.4, b:1, lp:300, q:.6, hp:35, g:.20},
    waves: {per:[6, 12], rise:[2, 3.8], fall:[1.8, 3.4], sig:.22, body:.75, base:1, bright:330, lp0:340,
      wash:{g:.55, rate:2200, fc:900, q:.6, lp:1100, tw:[1.6, 2.8]}, boom:0},
    pat: {rate:0, fc:900, q:.6, lp:1100, g:.30, sig:.8},
    width:.35, drift: {db:1.5, rate:.25},
  },
  // скалистый прибой: крупнее, глухой удар при разбивании, больше брызг, волны перекрываются
  surf: {
    bed: {w:.05, p:1, b:1, lp:900, q:.6, hp:35, g:.22},
    waves: {per:[7, 13], rise:[1.4, 2.8], fall:[2.2, 4], sig:.35, body:1, bright:2400, lp0:800,
      wash:{g:1.3, rate:4200, fc:2400, q:.6, lp:4000, tw:[2, 3.6]}, boom:1},
    pat: {rate:0, fc:2400, q:.6, lp:4000, g:.24, sig:.6},
    drift: {db:1.5, rate:.25},
  },
  // ручей: тихий поток + 4 «места» с пузырьками разной высоты, бурление скоплениями
  stream: {
    bed: {w:.1, p:1, b:.3, lp:2300, q:.7, hp:260, g:.10},
    pat: {rate:900, fc:1900, q:.7, lp:4000, g:.10, sig:.7},
    emit: [
      {pan:.25, f:[520, 950], rate:38, burst:1.2, g:.05, dk:.5, xi:[.04, .14]},
      {pan:.6, f:[850, 1600], rate:55, burst:1.3, g:.04, dk:.5, xi:[.04, .14]},
      {pan:.82, f:[1300, 2400], rate:45, burst:1.2, g:.03, dk:.55, xi:[.04, .14]},
      {pan:.45, f:[300, 600], rate:12, burst:1, g:.05, dk:.45, xi:[.03, .1]},
    ],
    bubLP: 4500, drift: {db:1.2, rate:.3},
  },
  river: {
    bed: {w:.05, p:1, b:.8, lp:1700, q:.6, hp:45, g:.40},
    pat: {rate:600, fc:1300, q:.6, lp:2800, g:.35, sig:.7},
    emit: [
      {pan:.3, f:[220, 520], rate:9, burst:1, g:.05, dk:.5, xi:[.03, .1]},
      {pan:.72, f:[300, 700], rate:9, burst:1, g:.045, dk:.5, xi:[.03, .1]},
    ],
    surge: {db:1, tau:4},
    bubLP: 2500, drift: {db:1.2, rate:.3},
  },
  waterfall: {
    bed: {w:.2, p:1, b:.7, lp:2400, q:.55, hp:70, g:.40},
    pat: {rate:3000, fc:1400, q:.5, lp:3500, g:.08, sig:.6},
    surge: {db:1.2, tau:3},
    drift: {db:1, rate:.2},
  },
};

// итоговое усиление: RMS −20 dBFS (среднее по 6 зёрнам × 60 с, «живой» режим; как пересчитать — docs/sounds-water.md)
export const OUT = {
  rain:1.912,
  'rain-light':4.109,
  'rain-heavy':1.147,
  storm:1.278,
  'rain-roof':1.08,
  'rain-tent':1.113,
  'rain-window':2.131,
  shore:3.707,
  'sea-calm':5.196,
  'sea-room':3.931,
  surf:1.915,
  stream:4.43,
  river:1.317,
  waterfall:1.397,
};

/* ---------------------------------------------------------------- генератор */
const NV_FULL = 28, NV_LITE = 12, MAXW = 6, MAXL = 6;

export class WaterDSP {
  /** kind — имя пресета; sr — частота дискретизации; seed — зерно xorshift; lite — облегчённый режим; live — дрейф */
  constructor(kind, sr, seed, lite, live, gain, opt) {
    let P = PRESETS[kind]; if (!P) throw new Error('water: unknown ' + kind);
    // запасной путь «Грозы»: дождь без грома (круговой буфер) и гром отдельно (разовые буферы)
    if (opt && opt.noThunder) P = {...P, thunder:null};
    if (opt && opt.thunderOnly) P = {...P, bed:{...P.bed, g:0}, pat:null, drop:null, thunder:{...P.thunder, first:[.2, .3], every:[1e6, 1e6]}};
    this.P = P; this.sr = sr; this.s = (seed >>> 0) || 0x9e3779b9; this.lite = !!lite; this.live = live ? 1 : 0;
    this.liveAmt = this.live; this.n = 0; this.ended = false;
    this.outG = (gain == null ? 1 : gain) * (OUT[kind] || 1);
    // счётчики событий (для тестов)
    this.st = {drops:0, pats:0, bubbles:0, lost:0, waves:0, thunder:0, riv:0};
    const lite2 = this.lite ? .6 : 1;
    this.rateK = lite2;   // облегчённый: меньше событий
    // дрейф
    this.dx = this.gauss() * .7; this.sx = [0, 0];
    this.levCur = 1;
    // подложка: состояние на канал [b0,b1,b2,br, ic1,ic2, hp]
    this.bs = new Float64Array(14); this.bc = new Float64Array(4); this.bedG = [P.bed.g, P.bed.g];
    this.hpC = 1 - Math.exp(-2 * PI * P.bed.hp / sr);
    this.lpCur = P.bed.lp; this.svf(this.bc, 0, P.bed.lp, P.bed.q);
    // шины ударов
    this.bpL = new Float32Array(128); this.bpR = new Float32Array(128); this.bdL = new Float32Array(128); this.bdR = new Float32Array(128);
    this.bbL = new Float32Array(128); this.bbR = new Float32Array(128);
    this.pc = new Float64Array(4); this.pSt = new Float64Array(6);   // pat: BP (SVF) + 1-pole LP на канал
    this.dc = new Float64Array(4); this.dSt = new Float64Array(6);
    const pat = P.pat;
    if (pat) { this.svf(this.pc, 0, pat.fc, pat.q); this.pLP = 1 - Math.exp(-2 * PI * pat.lp / sr); }
    if (P.drop) { this.svf(this.dc, 0, P.drop.fc, P.drop.q); this.dLP = 1 - Math.exp(-2 * PI * (P.drop.lp || 4500) / sr); }
    this.cd = [this.expI(1), this.expI(1), this.expI(1)];   // отсчётов до следующего события: pat L, pat R, drop
    // моды поверхности
    const M = P.modal;
    if (M) {
      const k = this.lite ? Math.ceil(M.f.length / 2) : M.f.length;
      this.mN = k; this.mc = new Float64Array(k * 2 * 3); this.ms = new Float64Array(k * 2 * 2);
      for (let ch = 0; ch < 2; ch++) for (let i = 0; i < k; i++) {
        const f = M.f[i] * (ch ? 1.035 : .97) * (1 + .02 * (this.rnd() - .5)), w = 2 * PI * f / sr, r = Math.exp(-6.9078 / (M.t60[i] * sr)), j = (ch * k + i) * 3;
        this.mc[j] = 2 * r * Math.cos(w); this.mc[j + 1] = -r * r; this.mc[j + 2] = M.a[i] * Math.sin(w) * M.g * 40 * Math.sqrt(M.f.length / k);   // облегчённый: меньше мод, та же громкость
      }
    }
    // пузырьки
    const NV = this.lite ? NV_LITE : NV_FULL; this.NV = NV;
    this.vx = new Float64Array(NV); this.vy = new Float64Array(NV); this.ve = new Float64Array(NV); this.vk = new Float64Array(NV);
    this.vr = new Float64Array(NV); this.vl = new Float64Array(NV); this.vR = new Float64Array(NV); this.vn = new Int32Array(NV); this.vo = new Int32Array(NV);
    this.bubC = 1 - Math.exp(-2 * PI * (P.bubLP || 4000) / sr); this.bubS = [0, 0];
    // источники пузырьков
    this.em = (P.emit || []).map(e => ({...e, gs:0, next:this.drip(e, true)}));
    this.riv = []; this.rivNext = P.riv ? rr(1.5, 5, this.rnd()) : 1e9;
    // волны
    this.W = []; this.wNext = P.waves ? rr(.2, 1.5, this.rnd()) : 1e9; this.wSt = {L:0, R:0, B:0, wL:0, wR:0, boom:0};
    this.wc = new Float64Array(4); this.lastWave = -1e9;
    // гром
    this.Th = []; this.thNext = P.thunder ? rr(P.thunder.first[0], P.thunder.first[1], this.rnd()) : 1e9;
    this.ths = new Float64Array(6); this.thc = new Float64Array(4); this.thG = 0;
    // выход: ФВЧ 25 Гц от постоянной составляющей
    this.dcC = 1 - Math.exp(-2 * PI * 25 / sr); this.dcS = [0, 0];
    this.width = P.width == null ? 1 : P.width;
    this.nPat = 1; this.nDrop = 1; this.nBub = 0;
    this.dbgE = null;   // {bed, pat, drop, modal, bub, th} — суммы энергий для настройки
  }
  /* --- случайность */
  rnd() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s >>> 0) / 4294967296; }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2; }
  expI(rate) { return rate > 0 ? -Math.log(1 - this.rnd()) / rate * this.sr : 1e12; }
  /** коэффициенты TPT SVF: a1,a2,a3,k */
  svf(o, i, fc, q) { const sr = this.sr, g = Math.tan(PI * Math.min(fc, sr * .45) / sr), k = 1 / q, a1 = 1 / (1 + g * (g + k)); o[i] = a1; o[i + 1] = g * a1; o[i + 2] = g * g * a1; o[i + 3] = k; }
  /** «Живой» режим вкл/выкл (переход ~4 с) */
  setLive(on) { this.live = on ? 1 : 0; }
  /** следующий момент капели с карниза (почти ровный, с уходом) — или null для обычного источника */
  drip(e, first) { return e.drip ? (first ? rr(2, 6, this.rnd()) : 0) : 0; }

  /* --- пузырёк: f Гц, амплитуда, коэффициент затухания, подъём высоты, панорама 0..1, смещение в блоке */
  bubble(f, a, dk, xi, pan, off) {
    const NV = this.NV, vn = this.vn; let v = -1;
    for (let i = 0; i < NV; i++) if (vn[i] <= 0) { v = i; break; }
    if (v < 0) { this.st.lost++; return; }
    const sr = this.sr; f = Math.min(f, sr * .4);
    const d = dk * (.13 * f + .0072 * Math.pow(f, 1.5));
    this.vx[v] = 0; this.vy[v] = a; this.ve[v] = 2 * Math.sin(PI * f / sr); this.vk[v] = Math.exp(xi * d / sr);
    this.vr[v] = Math.exp(-d / sr); vn[v] = Math.ceil(6.9 / d * sr); this.vo[v] = off;
    this.vl[v] = Math.cos(pan * PI / 2); this.vR[v] = Math.sin(pan * PI / 2); this.st.bubbles++; this.nBub++;
  }

  /* --- управление раз в блок */
  ctrl(n) {
    const P = this.P, sr = this.sr, dt = n / sr, t = this.n / sr;
    // живой дрейф (ОУ, τ 30 с) и его плавное включение/выключение
    this.liveAmt += (this.live - this.liveAmt) * Math.min(1, dt / 4);
    this.dx += -this.dx * dt / 30 + Math.sqrt(2 * dt / 30) * this.gauss();
    const D = Math.max(-2, Math.min(2, this.dx)) * this.liveAmt, dr = P.drift || {db:1, rate:.3};
    this.D = D; this.rateMul = Math.exp(D * dr.rate) * this.rateK;
    // громкость дрейфует мягко; частота событий — сильнее, но громкость от неё почти не зависит (компенсация)
    let lev = Math.pow(10, D * dr.db * .5 / 20) * Math.exp(-D * dr.rate * (dr.comp == null ? .4 : dr.comp));
    // волны → уровни подложки, яркость, пена
    let bL = 1, bR = 1, lp = P.bed.lp;
    if (P.waves) {
      const Wp = P.waves;
      while (t >= this.wNext) this.newWave(this.wNext);
      let sL = 0, sR = 0, sB = 0, wL = 0, wR = 0, boom = 0;
      for (let i = this.W.length - 1; i >= 0; i--) {
        const w = this.W[i], u = t - w.t0;
        if (u > w.tr + 7 * w.tf) { this.W.splice(i, 1); continue; }
        if (u < 0) continue;
        const body = u < w.tr ? Math.pow(Math.sin(PI / 2 * u / w.tr), 2) : Math.exp(-(u - w.tr) / w.tf);
        const pk = Math.exp(-Math.abs(u - w.tr) / (w.tr * .35));
        const uw = u - w.tr * .8, wash = uw > 0 ? (1 - Math.exp(-uw / (.25 + .25 * w.tr))) * Math.exp(-uw / w.tw) : 0;   // пена нарастает мягко
        const p = w.p0 + (w.p1 - w.p0) * Math.min(1, u / (w.tr + 3 * w.tf)), gl = Math.cos(p * PI / 2), gr = Math.sin(p * PI / 2);
        const b = w.A * body * Wp.body;
        sL += b * gl * 1.41; sR += b * gr * 1.41; sB += w.A * (.4 * body + .6 * pk);
        const ws = w.A * wash * Wp.wash.g; wL += ws * gl * 1.41; wR += ws * gr * 1.41;
        if (Wp.boom) boom += w.A * Wp.boom * Math.exp(-Math.abs(u - w.tr) / .45);
        if (w.plop && u >= w.tr * .9) { w.plop = 0; const pl = P.plop, k = this.rnd() < .5 ? 1 : 2;
          for (let j = 0; j < k; j++) this.bubble(rr(pl.f[0], pl.f[1], this.rnd()), pl.g * w.A * (.6 + .4 * this.rnd()), pl.dk, .02, p, Math.floor(this.rnd() * n)); }
      }
      const wb = Wp.base || .7; bL = wb + sL * .75; bR = wb + sR * .75; lp = Wp.lp0 + Wp.bright * Math.min(1.6, sB);
      this.wSt.wL = wL; this.wSt.wR = wR; this.wSt.boom = boom;
      this.wSt.L = sL; this.wSt.R = sR;
    }
    // медленные приливы реки/водопада (всегда, это фактура, а не «живость»)
    if (P.surge) {
      const S = P.surge, k = dt / S.tau, q = Math.sqrt(2 * k);
      this.sx[0] += -this.sx[0] * k + q * this.gauss(); this.sx[1] += -this.sx[1] * k + q * this.gauss();
      const c = (this.sx[0] + this.sx[1]) * .5;
      bL *= Math.pow(10, S.db * (.6 * c + .4 * this.sx[0]) * .5 / 20); bR *= Math.pow(10, S.db * (.6 * c + .4 * this.sx[1]) * .5 / 20);
    }
    if (Math.abs(lp - this.lpCur) > 1) { this.lpCur = lp; this.svf(this.bc, 0, lp, P.bed.q); }
    this.bedTL = P.bed.g * bL; this.bedTR = P.bed.g * bR;
    this.lev = lev;
    // гром
    if (P.thunder) {
      while (t >= this.thNext) this.newThunder(this.thNext);
      let e = 0, u0 = 1e9;
      for (let i = this.Th.length - 1; i >= 0; i--) {
        const T = this.Th[i], u = t - T.t0; if (u > T.end) { this.Th.splice(i, 1); continue; }
        if (u < 0) continue; u0 = Math.min(u0, u);
        for (const L of T.lobes) { const v = u - L.t; if (v <= 0) continue; e += T.A * L.a * (v < L.ta ? Math.pow(Math.sin(PI / 2 * v / L.ta), 2) : Math.exp(-(v - L.ta) / L.tau)); }
      }
      this.thT = Math.min(e, 1.4) * P.thunder.g;
      if (u0 < 1e9) { const T = this.Th[0]; this.svf(this.thc, 0, T.lp * (.55 + .45 * Math.exp(-u0 / 5)), .7); }
    }
  }
  newWave(t0) {
    const Wp = this.P.waves, rm = this.rateMul;
    const A = Math.min(1.8, Math.exp(Wp.sig * this.gauss() + this.D * .12));
    const tr = rr(Wp.rise[0], Wp.rise[1], this.rnd()), tf = rr(Wp.fall[0], Wp.fall[1], this.rnd());
    const p0 = rr(.15, .85, this.rnd()), p1 = Math.max(0, Math.min(1, p0 + (this.rnd() - .5) * .5));
    if (this.W.length < MAXW) this.W.push({t0, tr, tf, A, p0, p1, tw:rr(Wp.wash.tw[0], Wp.wash.tw[1], this.rnd()), plop:Wp.plop && this.rnd() < Wp.plop ? 1 : 0});
    this.st.waves++;
    // интервал: случайный, «живость» чуть учащает/урежает
    this.wNext = t0 + rr(Wp.per[0], Wp.per[1], this.rnd()) / Math.pow(rm / this.rateK, .5);
  }
  newThunder(t0) {
    const T = this.P.thunder, K = this.lite ? 3 : 3 + Math.floor(this.rnd() * 3), lobes = [];
    let tmax = 0;
    for (let i = 0; i < K; i++) { const L = {t:i === 0 ? 0 : rr(.3, 3.5, this.rnd()), ta:rr(.5, 1.4, this.rnd()), tau:rr(1.2, 3.5, this.rnd()), a:i === 0 ? 1 : rr(.35, .9, this.rnd())};
      lobes.push(L); tmax = Math.max(tmax, L.t + L.ta + 7 * L.tau); }
    // далёкий: громкость логнормальная, но с потолком (не пугает)
    const A = Math.min(1, .55 * Math.exp(.35 * this.gauss()));
    this.Th.push({t0, A, lobes, end:tmax, lp:rr(T.lp[0], T.lp[1], this.rnd()), pan:rr(.25, .75, this.rnd())});
    this.st.thunder++;
    this.thNext = t0 + rr(T.every[0], T.every[1], this.rnd());
  }

  /* --- события блока: удары в шины, пузырьки */
  events(n) {
    const P = this.P, sr = this.sr, t = this.n / sr, rm = this.rateMul;
    const bpL = this.bpL, bpR = this.bpR, bdL = this.bdL, bdR = this.bdR;
    if (this.nPat) { bpL.fill(0, 0, n); bpR.fill(0, 0, n); } if (this.nDrop) { bdL.fill(0, 0, n); bdR.fill(0, 0, n); }
    this.nPat = 0; this.nDrop = 0;
    // мелкие удары / пена: два независимых поля (L, R)
    const pat = P.pat;
    if (pat) {
      let rL, rR;
      if (P.waves) { rL = P.waves.wash.rate * this.wSt.wL * this.rateK; rR = P.waves.wash.rate * this.wSt.wR * this.rateK; }
      else rL = rR = pat.rate * rm;
      const sig = pat.sig, g = pat.g;
      for (let ch = 0; ch < 2; ch++) {
        const rate = ch ? rR : rL, bus = ch ? bpR : bpL; let c = this.cd[ch];
        if (rate <= 0) { this.cd[ch] = this.expI(1); continue; }
        if (c > 1e11) c = this.expI(rate);
        while (c < n) { const a = g * Math.min(3, Math.exp(sig * this.gauss())); bus[c | 0] += this.rnd() < .5 ? -a : a; this.st.pats++; this.nPat++; c += this.expI(rate); }
        this.cd[ch] = c - n;
      }
    }
    // крупные капли
    const dp = P.drop;
    if (dp) {
      let c = this.cd[2]; const rate = dp.rate * rm;
      while (c < n) {
        const i = c | 0, a = dp.g * Math.min(2.2, Math.exp(dp.sig * this.gauss())), p = this.rnd(), s = this.rnd() < .5 ? -1 : 1;
        bdL[i] += s * a * Math.cos(p * PI / 2); bdR[i] += s * a * Math.sin(p * PI / 2); this.st.drops++; this.nDrop++;
        if (dp.tick) this.bubble(Math.exp(rr(Math.log(dp.tick.f[0]), Math.log(dp.tick.f[1]), this.rnd())), dp.tick.g * a / dp.g, dp.tick.dk, 0, p, i);
        if (dp.bub && this.rnd() < dp.bub) this.bubble(Math.exp(rr(Math.log(dp.bf[0]), Math.log(dp.bf[1]), this.rnd())), dp.bg * a / dp.g, dp.dk, rr(.03, .1, this.rnd()), p, i);
        c += this.expI(rate);
      }
      this.cd[2] = c - n;
    }
    // источники пузырьков (ручей, река, капель с карниза)
    const dt = n / sr;
    for (const e of this.em) {
      if (e.drip) {   // капель: почти ровный шаг 0,6–1,6 с, иногда пауза
        if (t >= e.next) { this.bubble(rr(e.f[0], e.f[1], this.rnd()), e.g * (.6 + .4 * this.rnd()), e.dk, rr(e.xi[0], e.xi[1], this.rnd()), e.pan, Math.floor(this.rnd() * n));
          e.next = t + (this.rnd() < .12 ? rr(4, 12, this.rnd()) : rr(.6, 1.6, this.rnd()) / e.rate); }
        continue;
      }
      // бурление: быстрый ОУ (τ 0,18 с) → частота логнормальная (скопления)
      e.gs += -e.gs * dt / .18 + Math.sqrt(2 * dt / .18) * this.gauss();
      const rate = e.rate * rm * Math.exp(e.burst * e.gs - e.burst * e.burst / 2);
      let k = rate * dt;   // ожидаемое число в блоке (< 1 обычно): пуассон
      while (k > 0) { if (this.rnd() < Math.min(1, k)) {
        const f = Math.exp(rr(Math.log(e.f[0]), Math.log(e.f[1]), this.rnd()));
        this.bubble(f, e.g * Math.min(2, Math.exp(.4 * this.gauss())) * Math.sqrt(700 / f), e.dk, rr(e.xi[0], e.xi[1], this.rnd()), Math.max(0, Math.min(1, e.pan + (this.rnd() - .5) * .12)), Math.floor(this.rnd() * n)); }
        k -= 1; }
    }
    // струйки по стеклу: появляются раз в 4–13 с, стекают 1–3 с, высота понемногу падает
    if (P.riv) {
      const R = P.riv;
      if (t >= this.rivNext) { this.riv.push({t0:t, dur:rr(R.dur[0], R.dur[1], this.rnd()), pan:rr(.1, .9, this.rnd()), f:rr(R.f[0], R.f[1], this.rnd())}); this.st.riv++;
        this.rivNext = t + rr(R.every[0], R.every[1], this.rnd()) / (rm / this.rateK); }
      for (let i = this.riv.length - 1; i >= 0; i--) {
        const r = this.riv[i], u = (t - r.t0) / r.dur; if (u > 1) { this.riv.splice(i, 1); continue; }
        const env = Math.sin(PI * u), k = R.rate * dt * env * this.rateK;
        if (this.rnd() < k) this.bubble(r.f * (1 - .25 * u) * (.85 + .3 * this.rnd()), R.g * (.5 + .5 * this.rnd()), R.dk, rr(.05, .15, this.rnd()), r.pan, Math.floor(this.rnd() * n));
      }
    }
  }

  /* --- звук: n отсчётов в L[off..], R[off..]. Слои — отдельными короткими проходами (лучше для JIT),
   *     неактивный слой (нет событий, фильтр затих) пропускается целиком */
  block(L, R, off, n) {
    this.ctrl(n); this.events(n);
    const P = this.P, E = this.dbgE;
    // 1. подложка → L, R
    {
      const bs = this.bs, bc = this.bc, a1 = bc[0], a2 = bc[1], a3 = bc[2];
      const B = P.bed, cw = B.w, cp = B.p * .11, cb = B.b * .9, hpC = this.hpC;
      const g0L = this.bedG[0], g0R = this.bedG[1], dgL = (this.bedTL - g0L) / n, dgR = (this.bedTR - g0R) / n;
      let s = this.s, gL = g0L, gR = g0R;
      let b0L = bs[0], b1L = bs[1], b2L = bs[2], brL = bs[3], i1L = bs[4], i2L = bs[5], hL = bs[6];
      let b0R = bs[7], b1R = bs[8], b2R = bs[9], brR = bs[10], i1R = bs[11], i2R = bs[12], hR = bs[13];
      for (let i = 0; i < n; i++) {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5; let w = s / 2147483648;
        b0L = .99765 * b0L + w * .0990460; b1L = .963 * b1L + w * .2965164; b2L = .57 * b2L + w * 1.0526913; brL = .9985 * brL + w * .03;
        let x = cw * w + cp * (b0L + b1L + b2L + w * .1848) + cb * brL;
        let v3 = x - i2L, v1 = a1 * i1L + a2 * v3, v2 = i2L + a2 * i1L + a3 * v3; i1L = 2 * v1 - i1L; i2L = 2 * v2 - i2L;
        hL += hpC * (v2 - hL); L[off + i] = (v2 - hL) * gL;
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5; w = s / 2147483648;
        b0R = .99765 * b0R + w * .0990460; b1R = .963 * b1R + w * .2965164; b2R = .57 * b2R + w * 1.0526913; brR = .9985 * brR + w * .03;
        x = cw * w + cp * (b0R + b1R + b2R + w * .1848) + cb * brR;
        v3 = x - i2R; v1 = a1 * i1R + a2 * v3; v2 = i2R + a2 * i1R + a3 * v3; i1R = 2 * v1 - i1R; i2R = 2 * v2 - i2R;
        hR += hpC * (v2 - hR); R[off + i] = (v2 - hR) * gR;
        gL += dgL; gR += dgR;
      }
      this.s = s; this.bedG[0] = this.bedTL; this.bedG[1] = this.bedTR;
      bs[0] = b0L; bs[1] = b1L; bs[2] = b2L; bs[3] = brL; bs[4] = i1L; bs[5] = i2L; bs[6] = hL;
      bs[7] = b0R; bs[8] = b1R; bs[9] = b2R; bs[10] = brR; bs[11] = i1R; bs[12] = i2R; bs[13] = hR;
      if (E) for (let i = 0; i < n; i++) E.bed += L[off + i] * L[off + i];
    }
    // 2. мелкие удары / пена → полосовой → ФНЧ
    const pS = this.pSt;
    if (P.pat && (this.nPat > 0 || Math.abs(pS[2]) + Math.abs(pS[5]) + Math.abs(pS[1]) + Math.abs(pS[4]) > 1e-7)) {
      const pc = this.pc, pa1 = pc[0], pa2 = pc[1], pa3 = pc[2], pk = pc[3], pLP = this.pLP, bpL = this.bpL, bpR = this.bpR;
      let p1L = pS[0], p2L = pS[1], plL = pS[2], p1R = pS[3], p2R = pS[4], plR = pS[5], e = 0;
      for (let i = 0; i < n; i++) {
        let v3 = bpL[i] - p2L, v1 = pa1 * p1L + pa2 * v3, v2 = p2L + pa2 * p1L + pa3 * v3; p1L = 2 * v1 - p1L; p2L = 2 * v2 - p2L; plL += pLP * (pk * v1 - plL);
        v3 = bpR[i] - p2R; v1 = pa1 * p1R + pa2 * v3; v2 = p2R + pa2 * p1R + pa3 * v3; p1R = 2 * v1 - p1R; p2R = 2 * v2 - p2R; plR += pLP * (pk * v1 - plR);
        L[off + i] += plL; R[off + i] += plR; e += plL * plL;
      }
      pS[0] = p1L; pS[1] = p2L; pS[2] = plL; pS[3] = p1R; pS[4] = p2R; pS[5] = plR;
      if (E) E.pat += e;
    } else pS.fill(0);
    // 3. крупные капли → «корпус» (если нет мод поверхности)
    const dS = this.dSt;
    if (P.drop && !P.modal && (this.nDrop > 0 || Math.abs(dS[0]) + Math.abs(dS[1]) + Math.abs(dS[2]) + Math.abs(dS[3]) + Math.abs(dS[4]) + Math.abs(dS[5]) > 1e-7)) {
      // полосовой «корпус» + ФНЧ 1-го порядка (без резкого фронта: иначе межотсчётные пики)
      const dc = this.dc, da1 = dc[0], da2 = dc[1], da3 = dc[2], dk = dc[3], bdL = this.bdL, bdR = this.bdR, c = this.dLP;
      let d1L = dS[0], d2L = dS[1], d1R = dS[2], d2R = dS[3], yL = dS[4], yR = dS[5], e = 0;
      for (let i = 0; i < n; i++) {
        let v3 = bdL[i] - d2L, v1 = da1 * d1L + da2 * v3, v2 = d2L + da2 * d1L + da3 * v3; d1L = 2 * v1 - d1L; d2L = 2 * v2 - d2L;
        yL += c * (dk * v1 - yL);
        v3 = bdR[i] - d2R; v1 = da1 * d1R + da2 * v3; v2 = d2R + da2 * d1R + da3 * v3; d1R = 2 * v1 - d1R; d2R = 2 * v2 - d2R;
        yR += c * (dk * v1 - yR);
        L[off + i] += yL; R[off + i] += yR; e += yL * yL;
      }
      dS[0] = d1L; dS[1] = d2L; dS[2] = d1R; dS[3] = d2R; dS[4] = yL; dS[5] = yR;
      if (E) E.drop += e;
    } else dS.fill(0);
    // 4. моды поверхности (крыша, палатка, стекло) — вход: мелкие удары · mp + капли · md
    if (P.modal) {
      const M = P.modal, mN = this.mN, mc = this.mc, ms = this.ms, mp = M.mp, md = M.md, pre = E ? L.slice(off, off + n) : null;
      for (let ch = 0; ch < 2; ch++) {
        const bp = ch ? this.bpR : this.bpL, bd = ch ? this.bdR : this.bdL, O = ch ? R : L, j0 = ch * mN;
        for (let m = 0; m < mN; m++) {
          const j = (j0 + m) * 3, q = (j0 + m) * 2, c1 = mc[j], c2 = mc[j + 1], cb = mc[j + 2];
          let y1 = ms[q], y2 = ms[q + 1];
          for (let i = 0; i < n; i++) { const y = c1 * y1 + c2 * y2 + cb * (bp[i] * mp + bd[i] * md); y2 = y1; y1 = y; O[off + i] += y; }
          if (Math.abs(y1) + Math.abs(y2) < 1e-15) { y1 = 0; y2 = 0; }   // без денормалов
          ms[q] = y1; ms[q + 1] = y2;
        }
      }
      if (E) for (let i = 0; i < n; i++) { const d = L[off + i] - pre[i]; E.modal += d * d; }
    }
    // 5. пузырьки → шина → ФНЧ
    const bS = this.bubS;
    if (this.nBub > 0 || Math.abs(bS[0]) + Math.abs(bS[1]) > 1e-7) {
      const bbL = this.bbL, bbR = this.bbR; bbL.fill(0, 0, n); bbR.fill(0, 0, n);
      const NV = this.NV, vn = this.vn; let act = 0;
      for (let v = 0; v < NV; v++) {
        if (vn[v] <= 0) continue;
        let x = this.vx[v], y = this.vy[v], e = this.ve[v]; const k = this.vk[v], r = this.vr[v], gl = this.vl[v], gr = this.vR[v];
        const i0 = this.vo[v], m = Math.min(n, i0 + vn[v]);
        for (let i = i0; i < m; i++) { x += e * y; y -= e * x; x *= r; y *= r; e *= k; bbL[i] += x * gl; bbR[i] += x * gr; }
        if (e > 1.2) vn[v] = 0; else vn[v] -= m - i0;
        if (vn[v] > 0) act++;
        this.vo[v] = 0; this.vx[v] = x; this.vy[v] = y; this.ve[v] = e;
      }
      this.nBub = act;
      const c = this.bubC; let sL = bS[0], sR = bS[1], e = 0;
      for (let i = 0; i < n; i++) { sL += c * (bbL[i] - sL); sR += c * (bbR[i] - sR); L[off + i] += sL; R[off + i] += sR; e += sL * sL; }
      bS[0] = Math.abs(sL) < 1e-12 ? 0 : sL; bS[1] = Math.abs(sR) < 1e-12 ? 0 : sR;
      if (E) E.bub += e;
    }
    // 6. гром
    if (P.thunder && (this.thT > 0 || this.thG > 0)) {
      const ths = this.ths, thc = this.thc, t1 = thc[0], t2 = thc[1], t3 = thc[2], dth = (this.thT - this.thG) / n;
      const T0 = this.Th[0], pan = T0 ? T0.pan : .5, gl = Math.cos(pan * PI / 2) * 1.2, gr = Math.sin(pan * PI / 2) * 1.2;
      let s = this.s, tb = ths[0], ti1 = ths[1], ti2 = ths[2], g = this.thG, e = 0;
      for (let i = 0; i < n; i++) {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5; tb = .998 * tb + (s / 2147483648) * .06;
        const v3 = tb - ti2, v1 = t1 * ti1 + t2 * v3, v2 = ti2 + t2 * ti1 + t3 * v3; ti1 = 2 * v1 - ti1; ti2 = 2 * v2 - ti2;
        const th = v2 * g; g += dth; L[off + i] += th * gl; R[off + i] += th * gr; e += th * th * gl * gl;
      }
      this.s = s; ths[0] = tb; ths[1] = ti1; ths[2] = ti2; this.thG = this.thT;
      if (E) E.th += e;
    }
    // 7. ширина, громкость, ФВЧ 25 Гц, мягкий ограничитель (до 0,38 линейно, потолок 0,55 = −5,2 dBFS:
    //    запас на межотсчётные пики, истинный пик ≤ −3 dBFS)
    {
      const wd = this.width, og = this.outG, lv0 = this.levCur, dlv = (this.lev - lv0) / n, dcC = this.dcC, dcS = this.dcS;
      let lv = lv0, dsL = dcS[0], dsR = dcS[1];
      for (let i = 0; i < n; i++) {
        let oL = L[off + i], oR = R[off + i];
        if (wd !== 1) { const mi = (oL + oR) * .5, si = (oL - oR) * .5 * wd; oL = mi + si; oR = mi - si; }
        const gg = og * lv; lv += dlv; oL *= gg; oR *= gg;
        dsL += dcC * (oL - dsL); dsR += dcC * (oR - dsR); oL -= dsL; oR -= dsR;
        let a = oL < 0 ? -oL : oL; if (a > .38) { a = .38 + .17 * Math.tanh((a - .38) / .17); oL = oL < 0 ? -a : a; }
        a = oR < 0 ? -oR : oR; if (a > .38) { a = .38 + .17 * Math.tanh((a - .38) / .17); oR = oR < 0 ? -a : a; }
        L[off + i] = oL; R[off + i] = oR;
      }
      dcS[0] = dsL; dcS[1] = dsR; this.levCur = this.lev;
    }
    this.n += n;
  }
  /** запасной путь: целый буфер (L, R — Float32Array одной длины) */
  fill(L, R) { for (let o = 0; o < L.length; o += 128) this.block(L, R, o, Math.min(128, L.length - o)); }
}

/* ---------------------------------------------------------------- процессор */
if (typeof registerProcessor === 'function') {
  try {
    registerProcessor('rz-water', class extends AudioWorkletProcessor {
      constructor(opt) {
        super(); const o = opt.processorOptions || {};
        this.d = new WaterDSP(o.kind, sampleRate, o.seed, o.lite, o.live, o.gain);
        this.end = 1e12; this.statAt = o.stats ? currentTime + 5 : Infinity;   // 2.0.1: периодические счётчики — только с флагом теста
        this.port.onmessage = ev => { const m = ev.data || {};
          if ('live' in m) this.d.setLive(m.live);
          if ('end' in m) this.end = m.end;
          if (m.stats) this.port.postMessage({stats:this.d.st, t:currentTime}); };
      }
      process(inp, out) {
        const o = out[0]; if (!o || !o[0]) return true;
        if (currentTime >= this.end) { this.port.postMessage({ended:true, stats:this.d.st}); return false; }
        const L = o[0], R = o[1] || o[0];
        this.d.block(L, R, 0, L.length);
        if (currentTime >= this.statAt) { this.statAt = currentTime + 5; this.port.postMessage({stats:this.d.st, t:currentTime}); }
        return true;
      }
    });
  } catch (e) { /* уже зарегистрирован */ }
}
