/* «Вместе с музыкой и подкастами»: когда звучит другое приложение, Резонанс становится тише, а не встаёт на паузу.
 * Сторона JS: настройка, уровень приглушения и сообщение оболочке. Само поведение аудиофокуса — в PlaybackService
 * (нужное изменение Java описано в docs/prep18-polish.md, раздел 6). Старая оболочка метод не знает — nat() молча
 * ничего не делает, приложение ведёт себя как в 1.6 (пауза). */
import { E, DUCK, duck } from '../engine.js';
import { NATIVE, nat } from '../native.js';
import { P, savePolish } from './store.js';

export const MIX_DUCK = .35;     // −9 дБ: тон и чаши слышны под речью подкаста, но не спорят с ней
export const BASE_DUCK = .25;    // как в 1.6 (кратковременное приглушение навигатором и т. п.)
export const mixOn = () => P.mixOthers;
const apply = () => { DUCK.level = P.mixOthers ? MIX_DUCK : BASE_DUCK; if (E.ducked) duck(true); };
/** Сообщить оболочке (вызывать при запуске и при смене настройки); она хранит значение сама */
export const sendMix = () => nat('audioMix', {mixWithOthers:P.mixOthers, duckLevel:MIX_DUCK});
/** после импорта настроек (state.js importText) */
export function reloadMix() { apply(); if (NATIVE) sendMix(); }
export function setMix(on) { P.mixOthers = !!on; savePolish(); apply(); sendMix(); }
export function initMix(hooks) {
  apply(); if (NATIVE) sendMix();
  // то же поле — и в каждом 'start' (сервис мог быть убит и создан заново, а плагин — ещё не получить audioMix)
  const m0 = hooks.meta; hooks.meta = () => ({...m0(), mixWithOthers:P.mixOthers});
}
