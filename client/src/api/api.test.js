import { describe, expect, test } from 'vitest'
import { getAuthClient } from '../auth/authClient'
import { api } from './endpoints'
import { ApiError } from './errors'

/*
 * The real HTTP client (src/api/client.js) against the in-browser mock API, which follows
 * docs/API.md. The same calls work unchanged against the Express server in live mode.
 */
async function signUp(name = 'Ana') {
  const auth = await getAuthClient()
  return auth.signUp({ name, email: `${name.toLowerCase()}@example.test`, password: 'secret123' })
}

const rejectsWith = (promise, fields) => expect(promise).rejects.toMatchObject(fields)

describe('catalog and stock', () => {
  test('pages through products newest first', async () => {
    const first = await api.listProducts({ limit: 4 })
    expect(first.items.map((p) => p.sku)).toEqual(['SC-ANC-HEADPHONES', 'SC-EARBUDS-01', 'SC-SNEAKER-01', 'SC-OVERSHIRT'])
    expect(first.nextCursor).toBe(11)

    const ids = first.items.map((p) => p.id)
    let cursor = first.nextCursor
    while (cursor !== null) {
      const page = await api.listProducts({ limit: 4, cursor })
      ids.push(...page.items.map((p) => p.id))
      cursor = page.nextCursor
    }
    expect(ids).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
  })

  test('products have the live API fields, plus design-only extras in mock mode', async () => {
    const tote = await api.getProduct(1)
    // Fields the Express API returns today (docs/API.md)
    expect(tote).toMatchObject({
      id: 1,
      sku: 'SC-TOTE-LTD',
      name: 'Limited Edition Tote',
      imageUrl: null,
      priceCents: 99900,
      currency: 'PHP',
      available: 5,
      inStock: true,
    })
    // Extras the design needs; the UI hides them when the live API leaves them out
    const headphones = await api.getProduct(14)
    expect(headphones).toMatchObject({ category: 'Electronics', compareAtCents: 399900, rating: { average: 4.8 } })
    expect(Date.parse(headphones.saleEndsAt)).toBeGreaterThan(Date.now())
  })

  test('maps API errors to ApiError with the server code', async () => {
    await rejectsWith(api.listProducts({ limit: 0 }), { status: 400, code: 'VALIDATION_FAILED' })
    await rejectsWith(api.getProduct(999), { status: 404, code: 'NOT_FOUND', message: 'Product not found' })
    await expect(api.getStock('abc')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('signed-in calls', () => {
  test('refuse to run without a user', async () => {
    await rejectsWith(api.getMe(), { status: 401, code: 'UNAUTHENTICATED' })
  })

  test('profile comes from the token on first sign-in', async () => {
    await signUp('Ana')
    expect(await api.getMe()).toMatchObject({ email: 'ana@example.test', displayName: 'Ana', role: 'customer' })
  })

  test('checkout reserves stock, replays the same key, and cancel releases it', async () => {
    await signUp()
    const { order, replayed } = await api.checkout({
      items: [{ productId: 1, quantity: 2 }],
      idempotencyKey: 'attempt-1',
    })
    expect(replayed).toBe(false)
    expect(order).toMatchObject({ status: 'pending', subtotalCents: 199800, totalCents: 199800 })
    expect((await api.getStock(1)).available).toBe(3)

    const retry = await api.checkout({ items: [{ productId: 1, quantity: 2 }], idempotencyKey: 'attempt-1' })
    expect(retry.replayed).toBe(true)
    expect(retry.order.id).toBe(order.id)
    expect((await api.getStock(1)).available).toBe(3)

    expect((await api.getOrder(order.id)).items).toEqual([
      expect.objectContaining({ productId: 1, quantity: 2, unitPriceCents: 99900, lineTotalCents: 199800 }),
    ])

    const cancelled = await api.cancelOrder(order.id)
    expect(cancelled.status).toBe('cancelled')
    expect((await api.getStock(1)).available).toBe(5)
  })

  test('out of stock lists what is left', async () => {
    await signUp()
    await rejectsWith(api.checkout({ items: [{ productId: 1, quantity: 9 }], idempotencyKey: 'k' }), {
      status: 409,
      code: 'OUT_OF_STOCK',
      details: [{ productId: 1, sku: 'SC-TOTE-LTD', requested: 9, available: 5 }],
    })
  })

  test("other people's orders look missing", async () => {
    await signUp('Ana')
    const { order } = await api.checkout({ items: [{ productId: 1, quantity: 1 }], idempotencyKey: 'a' })
    await (await getAuthClient()).signOut()
    await signUp('Ben')
    await rejectsWith(api.getOrder(order.id), { status: 404, code: 'NOT_FOUND' })
  })
})
