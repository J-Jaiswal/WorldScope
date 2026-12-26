'use strict';

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Simple bounded in-memory TTL cache for ranked tab results.
 */
function createTTLCache(ttlMs = DEFAULT_TTL_MS) {
  const store = new Map();

  return {
    get(key, nowMs = Date.now()) {
      const entry = store.get(key);
      if (!entry) return null;
      if (nowMs >= entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },

    set(key, value, nowMs = Date.now()) {
      store.set(key, {
        value,
        expiresAt: nowMs + ttlMs,
      });
    },

    clear() {
      store.clear();
    },

    size() {
      return store.size;
    },
  };
}

module.exports = {
  DEFAULT_TTL_MS,
  createTTLCache,
};
