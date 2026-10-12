import { useCallback, useEffect, useMemo, useState } from 'react'
import { readJson, writeJson } from '../lib/storage'
import { PrefsContext } from './prefs-context'

const KEY = 'smartcart.prefs.v1'
const DEFAULTS = { theme: 'light', orderNotifications: true, wishlist: [], details: {} }

function load() {
  const stored = readJson(KEY, {})
  return {
    theme: stored.theme === 'dark' ? 'dark' : 'light',
    orderNotifications: typeof stored.orderNotifications === 'boolean' ? stored.orderNotifications : true,
    wishlist: Array.isArray(stored.wishlist) ? stored.wishlist.filter(Number.isSafeInteger) : [],
    details: stored.details && typeof stored.details === 'object' ? stored.details : {},
  }
}

export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(() => ({ ...DEFAULTS, ...load() }))

  useEffect(() => {
    writeJson(KEY, prefs)
  }, [prefs])

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
  }, [prefs.theme])

  const update = useCallback((patch) => setPrefs((prev) => ({ ...prev, ...patch })), [])

  const value = useMemo(
    () => ({
      theme: prefs.theme,
      setTheme: (theme) => update({ theme }),
      orderNotifications: prefs.orderNotifications,
      setOrderNotifications: (orderNotifications) => update({ orderNotifications }),
      wishlist: prefs.wishlist,
      isWishlisted: (productId) => prefs.wishlist.includes(productId),
      toggleWishlist: (productId) =>
        setPrefs((prev) => ({
          ...prev,
          wishlist: prev.wishlist.includes(productId)
            ? prev.wishlist.filter((id) => id !== productId)
            : [...prev.wishlist, productId],
        })),
      /** Delivery details last used at checkout, prefilled next time and shown on Profile. */
      savedDetails: (uid) => (uid && prefs.details[uid]) || null,
      saveDetails: (uid, details) =>
        uid && setPrefs((prev) => ({ ...prev, details: { ...prev.details, [uid]: details } })),
    }),
    [prefs, update],
  )

  return <PrefsContext value={value}>{children}</PrefsContext>
}
