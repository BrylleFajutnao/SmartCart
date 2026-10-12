import { createContext, use } from 'react'

export const CartContext = createContext(null)

/**
 * { items, count, subtotalCents, add(product, quantity, max), setQuantity(productId, quantity, max),
 *   remove(productId), clear(), applyShortages(shortages), removeProducts(productIds) }
 */
export function useCart() {
  const cart = use(CartContext)
  if (!cart) throw new Error('useCart must be used inside <CartProvider>')
  return cart
}
