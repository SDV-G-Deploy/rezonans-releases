/* «Премиальная отделка» 1.8: настройки — в общем состоянии S.polish (схема 2, state.js normPolish; входят в экспорт).
 * До слияния с 1.7 они лежали в localStorage['rezonans.polish'] — state.js переносит их при первом запуске 1.8.
 * «Характер» хранится не здесь, а у самих сцен и миксов (S.sceneTilt, mix.tilt, S.tilt — см. character.js). */
import { S, save, NIGHT_AUTO, normTilt, durShort } from '../state.js';
import { t } from '../i18n/index.js';

/** [секунды, подпись] — функция: подпись на текущем языке */
export const NIGHT_AUTO_OPTS = () => NIGHT_AUTO.map(s => [s, !s ? t('common.offCap') : s < 60 ? t('dur.s', {n:s}) : durShort(s / 60)]);
/** {dial, nightAuto, nightHint, mixOthers} — тот же объект, что S.polish */
export const P = S.polish;
export function savePolish() { save(); }
export const clampT = normTilt;
