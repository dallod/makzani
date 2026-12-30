/**
 * مخزن حالة صغير مع اشتراكات وتنظيف.
 * لا يُستخدم لتخزين بيانات العمل (تلك في IndexedDB) بل لحالة الواجهة المشتركة:
 * العربة، حالة الاتصال، الإعدادات المحمّلة، وحالة Service Worker.
 */

export function createStore(initialState = {}) {
  let state = { ...initialState };
  const listeners = new Set();

  function get() {
    return state;
  }

  function set(patch) {
    const next = typeof patch === 'function' ? patch(state) : patch;
    const changed = Object.keys(next).some((key) => state[key] !== next[key]);
    if (!changed) return state;

    state = { ...state, ...next };
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch (error) {
        console.error('[store] فشل مستمع:', error);
      }
    }
    return state;
  }

  /** يشترك في التغييرات ويرجع دالة إلغاء الاشتراك */
  function subscribe(listener, { immediate = false } = {}) {
    listeners.add(listener);
    if (immediate) listener(state);
    return () => listeners.delete(listener);
  }

  return { get, set, subscribe, get size() { return listeners.size; } };
}

/* ------------------------------------------------------------------ */
/* الحالة العامة للتطبيق                                                */
/* ------------------------------------------------------------------ */

export const appState = createStore({
  online: navigator.onLine,
  settings: null,
  updateAvailable: false,
  swStatus: 'unknown',      // 'unknown' | 'active' | 'unsupported' | 'insecure' | 'failed'
  cacheVersion: null,
  storage: null,            // { usage, quota, persisted }
  suspendedCount: 0,
  sidebarOpen: false,
  dataVersion: 0,           // يزداد بعد أي تغيير بيانات ليعيد رسم الشاشات المفتوحة
});

/** يعلن أن البيانات تغيّرت، فتُحدّث الشاشات المشتركة نفسها */
export function notifyDataChanged() {
  appState.set((state) => ({ dataVersion: state.dataVersion + 1 }));
}
