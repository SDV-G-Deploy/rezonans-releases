/* Мост к Android (RezonansPlugin.java) через Capacitor. В браузере всё молча ничего не делает. */

const cap = window.Capacitor;
export const NATIVE = !!(cap && typeof cap.nativePromise === 'function' && (!cap.getPlatform || cap.getPlatform() !== 'web'));
export const CAN_VIB = NATIVE || 'vibrate' in navigator;

/** 1.7: короткий отклик касанием (удар по чаше, ▶) — едва заметный толчок 12 мс, не «вибрация в такт» */
export function hapticTap() {
  if (NATIVE) { nat('vibrate', {timings:[0, 12], amplitudes:[0, 90]}); return; }
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
}
/** Вызов метода плагина. Ошибки (в т.ч. «метод не найден» в старой оболочке) → undefined */
export const nat = (m, o) => NATIVE ? Promise.resolve(cap.nativePromise('Rezonans', m, o || {})).catch(() => {}) : Promise.resolve();

/** Команды из шторки, с экрана блокировки, от гарнитуры и аудиофокуса.
 *  onRemote({action, reason}); onStop() — старое событие 'stopRequested' (дублирует action:'stop'). */
export function listen(onRemote, onStop) {
  if (!NATIVE || typeof cap.addListener !== 'function') return;
  try { cap.addListener('Rezonans', 'remote', onRemote); } catch (e) {}
  if (onStop) try { cap.addListener('Rezonans', 'stopRequested', onStop); } catch (e) {}
}

/** Плагин @capacitor/app установлен в оболочке? (список плагинов натив передаёт в PluginHeaders) */
const hasApp = () => {
  const h = cap && cap.PluginHeaders;
  return Array.isArray(h) ? h.some(x => x && x.name === 'App') : !!(cap && cap.Plugins && cap.Plugins.App);
};
/** Кнопка «Назад» Android. Пока слушатель есть, плагин App сам ничего не делает — всё решает handler().
 *  → true, если слушатель поставлен. */
export function onBack(handler) {
  if (!NATIVE || typeof cap.addListener !== 'function' || !hasApp()) return false;
  try { cap.addListener('App', 'backButton', handler); return true; } catch (e) { return false; }
}
/** Свернуть приложение (как кнопка «Домой»), звук продолжает играть */
export const minimize = () => NATIVE ? Promise.resolve(cap.nativePromise('App', 'minimizeApp', {})).catch(() => {}) : Promise.resolve();

/** Версия установленного приложения → {versionCode, versionName, channel} или null (браузер / старая оболочка).
 *  1.9: channel — канал сборки (Gradle flavor): 'github' (APK с самообновлением) или 'play' (Google Play: обновляет
 *  магазин). Оболочка до 1.9 поля не присылает — это всегда APK с GitHub. */
const chan = c => c === 'play' ? 'play' : 'github';
export async function appInfo() {
  if (!NATIVE) { const w = window.__rezAppInfo; return w ? {...w, channel:chan(w.channel)} : null; }   // __rezAppInfo — только для тестов в браузере
  const r = await nat('appInfo');
  return r && Number.isFinite(+r.versionCode) ? {versionCode:+r.versionCode, versionName:String(r.versionName || ''), channel:chan(r.channel)} : null;
}

/** Виджет на рабочем столе: {title, subtitle, playing, scenes:[{id,name}] (до 3)}. Старая оболочка без метода — молча ничего. */
export const widgetUpdate = ({title, subtitle, playing, scenes} = {}) => NATIVE
  ? Promise.resolve(cap.nativePromise('Rezonans', 'widgetUpdate', {title, subtitle, playing, scenes})).catch(() => {})
  : Promise.resolve();

/** Ссылки rezonans://… (виджет на главном экране): событие 'appUrlOpen' плагина @capacitor/app, пока приложение
 *  живо, и getLaunchUrl() при холодном запуске. Одна и та же ссылка дважды за 2 с — один раз (при холодном старте её
 *  присылают и событие, и getLaunchUrl). Ссылку запуска Capacitor помнит, пока жив процесс, и отдаёт её снова после
 *  перезагрузки WebView — поэтому обработанная ссылка запуска и время последней ссылки хранятся в sessionStorage
 *  (переживает перезагрузку страницы, но не смерть процесса; повтор из «Недавних» отсекает MainActivity).
 *  → true, если слушатель поставлен. */
const SEEN = 'rezonans.url';
const seen = () => { try { return JSON.parse(sessionStorage.getItem(SEEN)) || {}; } catch (e) { return {}; } };
const mark = o => { try { sessionStorage.setItem(SEEN, JSON.stringify({...seen(), ...o})); } catch (e) {} };
export function onAppUrl(handler) {
  if (!NATIVE || typeof cap.addListener !== 'function' || !hasApp()) return false;
  const go = (url, launch) => {
    url = String(url || ''); if (!url) return;
    const s = seen(), now = Date.now();
    if (launch && s.launch === url) return;                      // ссылка запуска уже обработана в этом процессе
    if (url === s.last && now - (s.at || 0) < 2000) return;      // то же самое дважды подряд
    mark(launch ? {launch:url, last:url, at:now} : {last:url, at:now});
    try { handler(url); } catch (e) {}
  };
  try { cap.addListener('App', 'appUrlOpen', e => go(e && e.url, false)); } catch (e) { return false; }
  Promise.resolve(cap.nativePromise('App', 'getLaunchUrl', {})).then(r => go(r && r.url, true)).catch(() => {});
  return true;
}

/* ---------- 1.9: копия данных в памяти приложения (BackupStore.java) ----------
 * localStorage 'rezonans.v2' — единственная копия миксов, а он живёт внутри WebView. Каждое удачное сохранение
 * (state.js → saveNow) зеркалируется в files/rezonans-backup.json: не чаще раза в BACKUP.delay мс и сразу, когда
 * приложение уходит в фон. Этот файл берёт резервная копия Android (облако, перенос на новый телефон).
 * Восстановление — синхронно при запуске (state.js → load): window.RezonansBackup.read() (и readPrev() — предыдущая
 * копия, если основная не читается), его ставит плагин до загрузки страницы. Нет интерфейса (браузер, старая оболочка) — нет и записи: иначе пустое состояние затёрло бы хорошую копию,
 * которую просто не удалось прочитать. */
/** delay — пауза записи; beforeFlush — state.js: дописать отложенное сохранение состояния до записи копии (уход в фон);
 *  broken — копия на диске есть, но не прочиталась (ошибка чтения): в этом запуске её не перезаписываем */
export const BACKUP = {delay: 2000, beforeFlush: null, broken: false};
const bk = () => { try { const b = window.RezonansBackup; return b && typeof b.read === 'function' ? b : null; } catch (e) { return null; } };
/** Есть ли копия на стороне Android (только в приложении с оболочкой 1.9+) */
export const backupOn = () => NATIVE && !!bk();
/** → строка JSON или '' (нет копии / браузер). Синхронно, не бросает. */
export function backupRead() {
  const b = backupOn() ? bk() : null; if (!b) return '';
  let v = '';
  try { v = b.read(); v = typeof v === 'string' ? v : ''; } catch (e) { v = ''; }
  // пусто, а файл есть (exists(), оболочка 1.9) — это ошибка чтения, а не «копии нет»: не затирать её чистым состоянием
  if (!v) try { if (typeof b.exists === 'function' && b.exists()) BACKUP.broken = true; } catch (e) {}
  return v;
}
/** Предыдущая копия (rezonans-backup.prev.json): если основная не читается. Оболочка без readPrev() — ''. */
export function backupReadPrev() {
  const b = backupOn() ? bk() : null; if (!b || typeof b.readPrev !== 'function') return '';
  try { const v = b.readPrev(); return typeof v === 'string' ? v : ''; } catch (e) { return ''; }
}
let bkT = 0, bkNext = '', bkLast = '';
/** Запомнить json для записи (последний выигрывает). now — записать сразу. → Promise */
export function backupSave(json, now) {
  if (!backupOn() || BACKUP.broken || typeof json !== 'string' || json[0] !== '{') return Promise.resolve();
  if (json === bkLast && !bkNext) return Promise.resolve();
  bkNext = json; clearTimeout(bkT);
  if (now) return backupFlush();
  bkT = setTimeout(backupFlush, BACKUP.delay);
  return Promise.resolve();
}
/** Записать отложенное сейчас (уход в фон). → Promise */
export function backupFlush() {
  clearTimeout(bkT);
  const j = bkNext; bkNext = '';
  if (!j || j === bkLast) return Promise.resolve();
  bkLast = j;
  return nat('backupSave', {json: j}).then(r => { if (!(r && r.bytes > 0) && bkLast === j) bkLast = ''; });   // не вышло — следующее сохранение повторит
}
if (NATIVE) {
  // уход в фон: сначала отложенное сохранение (удалили микс → «Домой» → систему закрыли), потом копия — сразу
  const hide = () => { if (BACKUP.beforeFlush) try { BACKUP.beforeFlush(); } catch (e) {} backupFlush(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', hide);
}
