// storage-shim.js
// Drop-in replacement for chrome.storage.local using localStorage
// Matches the chrome.storage.local API shape: get, set, remove, onChanged

const listeners = [];

export const storage = {
  get(keys, callback) {
    const result = {};
    const keyList = Array.isArray(keys)
      ? keys
      : typeof keys === "string"
      ? [keys]
      : Object.keys(keys || {});
    keyList.forEach((k) => {
      const val = localStorage.getItem(`jotto_${k}`);
      if (val !== null) {
        try { result[k] = JSON.parse(val); } catch { result[k] = val; }
      }
    });
    if (callback) callback(result);
  },

  set(obj, callback) {
    const changes = {};
    Object.entries(obj).forEach(([k, v]) => {
      const oldRaw = localStorage.getItem(`jotto_${k}`);
      const oldValue = oldRaw !== null ? JSON.parse(oldRaw) : undefined;
      localStorage.setItem(`jotto_${k}`, JSON.stringify(v));
      changes[k] = { oldValue, newValue: v };
    });
    if (callback) callback();
    if (Object.keys(changes).length > 0) {
      listeners.forEach((fn) => fn(changes, "local"));
    }
  },

  remove(keys, callback) {
    const keyList = Array.isArray(keys) ? keys : [keys];
    keyList.forEach((k) => localStorage.removeItem(`jotto_${k}`));
    if (callback) callback();
  },

  onChanged: {
    addListener(fn) { listeners.push(fn); },
    removeListener(fn) {
      const idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    },
  },
};
