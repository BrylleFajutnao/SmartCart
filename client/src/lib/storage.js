/**
 * localStorage that never throws: private windows, blocked site data and full quotas all make
 * the real API throw. Reads fall back to `fallback`; failed writes are ignored.
 */
export function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable: the app keeps working, the data just isn't remembered.
  }
}

export function removeKey(key) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
}
