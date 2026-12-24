/* 2.0 «Конструктор звуков»: реестр семейств звуков (www/js/ambient/<семейство>.js — договор: research r9-contract).
 * Каждое семейство — ES-модуль {FAMILY, WORKLET, SOUNDS}. Модули грузятся динамически и по одному: если какой-то не
 * загрузился или не прошёл проверку, его семейство просто скрыто (остальные работают), а слоты микса с его звуками
 * молчат, но не теряются (данные человека не трогаем). Подписи — в словарях: snd.<id>, snd.<id>.d (scripts/merge-amb-i18n.mjs). */

import { RECORDED } from './manifest.js';
import { makeRec } from './rec.js';

/** Порядок семейств на экране (вкладки листа «Звуки») */
export const FAMILIES = ['noise', 'water', 'air', 'birds', 'voice'];
/** Значки вкладок семейств (24×24, обводка как у слоёв) */
export const FAM_ICON = {
  noise: '<path d="M3 12h1.5l1.5-5 2 10 2-12 2 14 2-11 2 8 1.5-4H21"/>',
  water: '<path d="M12 3.5c3 4 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.2 2.5-6 5.5-10z"/>',
  air: '<path d="M3 9h11a3 3 0 1 0-3-3"/><path d="M3 14h15a3 3 0 1 1-3 3"/><path d="M3 19h6"/>',
  birds: '<path d="M3 13c3-3.5 6-3.5 9 0 3-3.5 6-3.5 9 0"/><path d="M8 7c1.5-1.6 3-1.6 4.5 0"/>',
  voice: '<path d="M12 3.5v17"/><path d="M8 7.5v9M16 7.5v9M4 10.5v3M20 10.5v3"/>'
};
/** Быстрый старт на «Слушать»: один звук — одно касание (сцена с тем же id звука, если такая есть) */
export const QUICK = ['noise.white', 'water.rain', 'water.shore', 'air.fire', 'voice.om'];
/** Сколько пространства (общий реверб) у семейства; шум — сухой */
export const SEND = {noise:0, water:.12, air:.12, birds:.2, voice:.45};
export const famOf = id => String(id).split('.')[0];

/** Загруженный каталог. fams — только загрузившиеся семейства (в порядке FAMILIES); failed — id семейств с ошибкой */
export const CAT = {fams:[], byId:new Map(), failed:[], done:false};

const ID = /^[a-z]+\.[a-z0-9-]{1,32}$/;
/** звук годится, если у него есть id своего семейства и make() */
const valid = (s, fam) => s && typeof s === 'object' && ID.test(s.id) && famOf(s.id) === fam && typeof s.make === 'function';

/** 2.1: синтез, который не звучит как настоящий: в списке его нет, но в старых миксах он продолжает играть */
export const HIDDEN = new Set(['air.leaves', 'birds.cuckoo', 'voice.monks', 'voice.hum']);
/** 2.1: у звука есть настоящая запись — играет она; прежний синтез остаётся запасным, если куски не прочитались */
const madeOf = s => { const d = RECORDED[s.id]; return d ? {rec:true, synth:s.make, make:(ctx, out, o) => makeRec(d, ctx, out, o, (c, g, q) => s.make(c, g, {...q, worklet:false}))} : {rec:false, make:s.make}; };

/** Загрузить одно семейство. imp — для тестов (подменить импорт) */
export async function loadFamily(fam, imp = f => import(`./${f}.js`)) {
  try {
    const m = await imp(fam);
    if (!m || m.FAMILY !== fam || !Array.isArray(m.SOUNDS)) throw new Error('bad module ' + fam);
    const sounds = m.SOUNDS.filter(s => valid(s, fam)).map(s => ({
      id:s.id, icon:typeof s.icon === 'string' ? s.icon : '', cpu:Math.min(3, Math.max(1, +s.cpu || 1)),
      vol:Math.round(Math.min(100, Math.max(0, Number.isFinite(+s.vol) ? +s.vol : 50))), live:s.live !== false, beta:!!s.beta && !RECORDED[s.id], hidden:HIDDEN.has(s.id), stub:!!m.STUB, ...madeOf(s)}));
    if (!sounds.length) throw new Error('no sounds in ' + fam);
    const worklet = m.WORKLET ? new URL(m.WORKLET, import.meta.url).href : null;
    const rec = {id:fam, worklet, sounds, stub:!!m.STUB};
    CAT.fams = [...CAT.fams.filter(f => f.id !== fam), rec].sort((a, b) => FAMILIES.indexOf(a.id) - FAMILIES.indexOf(b.id));
    for (const s of sounds) CAT.byId.set(s.id, {...s, fam:rec});
    CAT.failed = CAT.failed.filter(f => f !== fam);
    return rec;
  } catch (e) {
    if (!CAT.failed.includes(fam)) CAT.failed.push(fam);
    try { console.warn('ambient: family', fam, 'is hidden:', e && e.message); } catch (er) {}
    return null;
  }
}
/** Все семейства; обещание выполняется всегда (ошибки — в CAT.failed) */
export const ready = Promise.all(FAMILIES.map(f => loadFamily(f))).then(() => { CAT.done = true; return CAT; });
/** Звук по id (или undefined, пока каталог не загружен / семейство скрыто) */
export const soundOf = id => CAT.byId.get(id);
/** Звуки семейства для листа «Звуки»; beta — только если включено в настройках */
export const soundsOf = (fam, beta) => ((CAT.fams.find(f => f.id === fam) || {}).sounds || []).filter(s => !s.hidden && (beta || !s.beta));
