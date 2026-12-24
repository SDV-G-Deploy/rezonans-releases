/* Проверка обновлений: файл latest.json в публичном репозитории релизов.
 * Формат: {"versionCode":N,"versionName":"1.2.x","url":"https://…/Rezonans.apk","notes":"…"}
 * Когда: при каждом запуске приложения (это один маленький запрос) и при возвращении в приложение,
 * если с последней удачной проверки прошло больше 6 часов. Время пишется только после удачного ответа. */
import { S, save } from './state.js';
import { appInfo } from './native.js';

export const LATEST_URL = 'https://raw.githubusercontent.com/SDV-G-Deploy/rezonans-releases/main/latest.json';
export const RESUME_GAP = 6 * 3600 * 1000;
// Startup, resume and manual checks can overlap. A started-earlier request
// cannot replace a result from a newer successful check.
let issued = 0, accepted = 0, available = null;
export const currentUpdate = () => available;

/** manual: по кнопке. minAge: не проверять, если удачная проверка была меньше minAge мс назад (0 — проверять всегда).
 *  show(j) — показать шторку. → {status: 'skip' | 'noapp' | 'store' | 'fail' | 'latest' | 'new'}. Никогда не бросает.
 *  'store' (1.9) — сборка для Google Play: проверки нет, сети нет. */
export async function checkUpdates(manual, show, minAge = 0) {
  try {
    const now = Date.now(), last = +S.updAt || 0;
    // время из будущего (часы переводили назад) — не верим ему
    if (!manual && minAge > 0 && last <= now && now - last < minAge) return {status:'skip'};
    const me = await appInfo();
    if (!me) return {status:'noapp'};
    if (me.channel === 'play') return {status:'store', me};   // 1.9: сборку из Google Play обновляет магазин — к GitHub не ходим
    const id = ++issued;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const to = setTimeout(() => ctl && ctl.abort(), 10000);
    let j;
    try {
      const r = await fetch(LATEST_URL + '?t=' + Math.floor(now / 60000), {cache:'no-store', signal:ctl ? ctl.signal : undefined});
      if (!r.ok) return {status:'fail'};
      j = await r.json();
    } finally { clearTimeout(to); }
    const vc = +(j && j.versionCode);
    if (!Number.isFinite(vc) || typeof j.url !== 'string' || !/^https:\/\//.test(j.url)) return {status:'fail'};
    if (id < accepted) return {status:'skip'};
    accepted = id; available = vc > me.versionCode ? j : null;
    S.updAt = Date.now(); save();
    if (available) { show(j); return {status:'new', latest:j, me}; }
    return {status:'latest', me};
  } catch (e) { return {status:'fail'}; }
}
