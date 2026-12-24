/* Резонанс — точка входа (ES-модули без сборщика). */
import { listen, onBack, onAppUrl } from './native.js';
import { stop } from './engine.js';
import { startUi, onRemote, showUpdate, sheetOpen, backPressed, openUrl, openShared } from './ui.js';
import { startWeb } from './web.js';
import { hasShare } from './share.js';
import { checkUpdates, currentUpdate, RESUME_GAP } from './update.js';
import { showIntro, introOpen } from './first.js';

startUi();
startWeb();
/** 2.2: открыли ссылку на микс — сначала он, без знакомства (оно покажется в следующий раз). Хеш убираем: перезагрузка не спросит снова */
function fromHash() {
  const h = location.hash; if (!hasShare(h)) return false;
  history.replaceState(history.state, '', location.pathname + location.search);
  return openShared(h);
}
window.addEventListener('hashchange', fromHash);
if (!fromHash()) showIntro();   // 1.7: только при самом первом запуске — «Коснитесь чаши»
listen(onRemote, () => stop(true));
onBack(backPressed);
onAppUrl(openUrl);   // виджет: rezonans://resume, rezonans://scene/<id>
// обновления: тихо при каждом запуске и при возвращении, если давно не проверяли; без сети ничего не показываем
// A successful fetch starts the six-hour cooldown. If a dialog is in use, keep
// the result until it can be displayed instead of silently losing the offer.
let pending = null;
const sheet = document.getElementById('sheet'), first = document.getElementById('first');
const watch = new MutationObserver(deliver);
function deliver() {
  if (!pending) return;
  // A successful manual check can resolve to a different release, or none.
  // A failed check does not invalidate the earlier verified offer.
  if (pending !== currentUpdate() || (sheetOpen() && sheet.dataset.name === 'update')) {
    pending = null; watch.disconnect(); return;
  }
  if (document.hidden || sheetOpen() || introOpen() || !first.hidden || document.body.classList.contains('night')) return;   // ночной экран: предложение подождёт
  const j = pending; pending = null; watch.disconnect();
  showUpdate(j);
}
function offer(j) {
  pending = j;
  watch.observe(sheet, {attributes:true, attributeFilter:['inert','data-name']});
  watch.observe(first, {attributes:true, attributeFilter:['hidden']});
  watch.observe(document.body, {attributes:true, attributeFilter:['class']});
  deliver();
}
const upd = minAge => checkUpdates(false, offer, minAge);
setTimeout(() => upd(0), 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { deliver(); upd(RESUME_GAP); } });
