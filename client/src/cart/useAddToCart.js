import { useCallback, useEffect, useRef, useState } from 'react'
import { useCart } from './cart-context'

/**
 * Add a product and briefly report it: `justAdded` is true for ~1.5 s so the button can say
 * "Added". `max` is the stock available right now, so the cart never asks for more.
 */
export function useAddToCart() {
  const cart = useCart()
  const [justAdded, setJustAdded] = useState(null)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const add = useCallback(
    (product, quantity = 1) => {
      cart.add(product, quantity, product.available)
      setJustAdded(product.id)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setJustAdded(null), 1500)
    },
    [cart],
  )

  return { add, justAdded, inCart: (productId) => cart.items.find((item) => item.productId === productId)?.quantity ?? 0 }
}
