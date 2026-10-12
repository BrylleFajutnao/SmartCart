import { useEffect, useMemo, useReducer } from 'react'
import { readJson, writeJson } from '../lib/storage'
import { CartContext } from './cart-context'
import { cartCount, cartReducer, cartSubtotalCents, sanitizeCart } from './cartReducer'

export const CART_STORAGE_KEY = 'smartcart.cart.v1'

export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, null, () => sanitizeCart(readJson(CART_STORAGE_KEY, null)))

  useEffect(() => {
    writeJson(CART_STORAGE_KEY, state)
  }, [state])

  // Keep several open tabs in step.
  useEffect(() => {
    function onStorage(event) {
      if (event.key !== CART_STORAGE_KEY) return
      let next = null
      try {
        next = JSON.parse(event.newValue)
      } catch {
        // ignore malformed data
      }
      dispatch({ type: 'replace', state: next })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const value = useMemo(
    () => ({
      items: state.items,
      count: cartCount(state),
      subtotalCents: cartSubtotalCents(state),
      add: (product, quantity = 1, max) => dispatch({ type: 'add', product, quantity, max }),
      setQuantity: (productId, quantity, max) => dispatch({ type: 'setQuantity', productId, quantity, max }),
      remove: (productId) => dispatch({ type: 'remove', productId }),
      clear: () => dispatch({ type: 'clear' }),
      applyShortages: (shortages) => dispatch({ type: 'applyShortages', shortages }),
      removeProducts: (productIds) => dispatch({ type: 'removeProducts', productIds }),
    }),
    [state],
  )

  return <CartContext value={value}>{children}</CartContext>
}
