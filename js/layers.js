/* Слои поверх экрана (полный плеер, листы): кнопка «Назад», свайп вниз.
 *
 * Кнопка «Назад» Android приходит в WebView как переход назад по истории. Пока открыт хоть один слой,
 * в истории лежит ровно одна «сторожевая» запись: «Назад» снимает её (popstate) — мы закрываем верхний слой
 * и, если слои ещё остались, ставим сторожа снова. Когда последний слой закрыли из интерфейса, сторожа
 * убираем сами (history.back), чтобы следующее «Назад» вышло из приложения, а не уткнулось в пустую запись.
 * Известный край: два history.back() в одном такте (не от пользователя — нажатия «Назад» приходят по одному)
 * браузер выполняет оба сразу, второй уходит за сторожа. Игнорировать второй popstate бесполезно: переход
 * уже случился, поэтому отдельной защиты нет; два быстрых «Назад» с интервалом от ~50 мс работают (tests/indep 9.8). */
const stack = [];
let armed = false, consuming = false;

function sync() {
  if (consuming) return;                          // ждём popstate от собственного history.back()
  if (stack.length && !armed) { history.pushState({rz: 1}, ''); armed = true; }
  else if (!stack.length && armed) { consuming = true; armed = false; history.back(); }
}
addEventListener('popstate', () => {
  if (consuming) { consuming = false; sync(); return; }
  armed = false;                                  // сторожа сняла кнопка «Назад»
  const l = stack.pop();
  if (l) l.close();
  sync();
});

/** Вызвать один раз при старте: после перезагрузки страницы сторож мог остаться в истории */
export function initLayers() { armed = !!(history.state && history.state.rz); sync(); }
export function openLayer(id, close) { if (!stack.some(l => l.id === id)) { stack.push({id, close}); sync(); } }
/** Закрыть слой из интерфейса (кнопка, фон, свайп) → true, если он был открыт */
export function closeLayer(id) {
  const i = stack.findIndex(l => l.id === id); if (i < 0) return false;
  const [l] = stack.splice(i, 1); l.close(); sync(); return true;
}
export const isOpen = id => stack.some(l => l.id === id);
export const topLayer = () => stack.length ? stack[stack.length - 1].id : null;

/** Свайп вниз закрывает el. zone(target) → true, если с этого места можно тянуть. */
export function dragToClose(el, zone, close) {
  el.addEventListener('pointerdown', e => {
    if (e.button > 0 || !zone(e.target)) return;
    const y0 = e.clientY, t0 = performance.now(); let dy = 0, drag = false;
    const mv = ev => {
      dy = Math.max(0, ev.clientY - y0);
      if (!drag && dy > 10) { drag = true; el.classList.add('dragging'); }
      if (drag) el.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!drag) return;
      el.classList.remove('dragging'); el.style.transform = '';
      const fast = dy / Math.max(1, performance.now() - t0) > .7;
      if (dy > 110 || (fast && dy > 40)) close();
      // щелчок, который браузер пришлёт после перетаскивания, не должен нажать кнопку под пальцем
      const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
      addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true), 0);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
