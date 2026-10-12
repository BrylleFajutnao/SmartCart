import { createContext, use } from 'react'

export const PrefsContext = createContext(null)

/**
 * Per-browser preferences (none of these exist in the API yet):
 * { theme, setTheme, orderNotifications, setOrderNotifications, wishlist, toggleWishlist,
 *   isWishlisted, savedDetails(uid), saveDetails(uid, details) }
 */
export function usePrefs() {
  const prefs = use(PrefsContext)
  if (!prefs) throw new Error('usePrefs must be used inside <PrefsProvider>')
  return prefs
}
