import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useQuote, queryKeys } from '../api/queries'
import { api } from '../api/endpoints'
import { useCart } from './cart-context'

/**
 * What the cart and checkout screens show: the server's quote when the API can price a cart
 * (discounts, delivery, totals), otherwise a plain subtotal from the cart's own prices.
 * `quoted` tells the screen which one it got.
 */
export function useCartSummary(delivery) {
  const { items, subtotalCents } = useCart()
  const quote = useQuote(items, delivery)
  const data = quote.data

  return useMemo(() => {
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
    if (data) {
      return {
        quoted: true,
        loading: quote.isFetching,
        itemCount,
        subtotalCents: data.subtotalCents,
        discounts: data.discounts ?? [],
        discountCents: data.discountCents ?? 0,
        delivery: data.delivery ?? null,
        shippingCents: data.shippingCents ?? 0,
        totalCents: data.totalCents,
        notices: data.notices ?? [],
        hints: data.hints ?? [],
        lines: data.lines ?? [],
        shortages: data.shortages ?? [],
      }
    }
    return {
      quoted: false,
      loading: quote.isPending && items.length > 0,
      itemCount,
      subtotalCents,
      discounts: [],
      discountCents: 0,
      delivery: null,
      shippingCents: null,
      totalCents: subtotalCents,
      notices: [],
      hints: [],
      lines: [],
      shortages: [],
      error: quote.error,
    }
  }, [data, items, subtotalCents, quote.isFetching, quote.isPending, quote.error])
}

/** Live stock for every product in the cart (one request each, cached for a few seconds). */
export function useCartStock(items) {
  const results = useQueries({
    queries: items.map((item) => ({
      queryKey: queryKeys.stock(item.productId),
      queryFn: ({ signal }) => api.getStock(item.productId, { signal }),
      staleTime: 10_000,
      retry: false,
    })),
  })
  const available = new Map()
  items.forEach((item, i) => {
    const result = results[i]
    if (result?.data) available.set(item.productId, result.data.available)
    else if (result?.error?.code === 'NOT_FOUND') available.set(item.productId, -1) // removed from the shop
  })
  return available
}
