/* 2.2: веб-версия (window.__rezWeb ставит scripts/build-web.mjs в index.html; в приложении и в тестах с www/ её нет).
 * Установка как приложение, работа без сети (sw.js), кнопки пульта / наушников (Media Session). */
import { NATIVE } from './native.js';

export const WEB = !NATIVE && !!window.__rezWeb;
let ask = null;
if (WEB) window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; });
export const canInstall = () => !!ask;
export const isIosWeb = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Окно установки браузера → true, если человек согласился */
export async function install() {
  const p = ask; if (!p) return false; ask = null;
  try { await p.prompt(); return (await p.userChoice).outcome === 'accepted'; } catch (e) { return false; }
}
/** Звук — «воспроизведение», а не «эффект»: на iPhone слышен и с выключенным звонком (Safari 16.4+) */
export function audioSession() { if (!NATIVE) try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} }
/** Пульт: название и кнопки на экране блокировки, если браузер их показывает */
export function mediaSession({title, artist, playing}) {
  if (NATIVE || !('mediaSession' in navigator)) return;
  try {
    if (!title) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; return; }
    const m = navigator.mediaSession.metadata;
    if (!m || m.title !== title || m.artist !== artist) navigator.mediaSession.metadata = new MediaMetadata({title, artist, artwork:WEB ? [{src:new URL('icon-512.png', document.baseURI).href, sizes:'512x512', type:'image/png'}] : []});
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  } catch (e) {}
}
export function mediaKeys(h) {
  if (NATIVE || !('mediaSession' in navigator)) return;
  for (const [k, f] of Object.entries(h)) try { navigator.mediaSession.setActionHandler(k, f); } catch (e) {}
}
/** Попросить браузер не вычищать миксы вместе с кэшем */
export function keepData() { if (WEB) try { navigator.storage.persist().catch(() => {}); } catch (e) {} }
export function startWeb() {
  if (!WEB || !('serviceWorker' in navigator)) return;
  const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
  if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
}
