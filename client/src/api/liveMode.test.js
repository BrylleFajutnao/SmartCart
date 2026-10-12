import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

/*
 * Live mode against today's Express API: the endpoints the design needs but the server doesn't
 * have yet answer 404 "No route for METHOD /path" (server/src/middleware/error-handler.js).
 * These tests check the client falls back instead of breaking.
 */
const auth = vi.hoisted(() => ({ getIdToken: null }))

vi.mock('../lib/config', async (importOriginal) => ({ ...(await importOriginal()), API_MODE: 'live', API_URL: '' }))
vi.mock('../auth/authClient', () => ({
  getIdToken: (...args) => auth.getIdToken(...args),
  getAuthClient: async () => {
    throw new Error('not used in these tests')
  },
  resetAuthClient: () => {},
}))

import { features } from '../lib/features'
import { encodeMockToken } from '../mocks/mockAuth'
import { mockFetch } from '../mocks/mockServer'
import { deviceOrderIds, rememberOrder } from '../orders/deviceOrders'
import { api } from './endpoints'
import { ApiError, isMissingEndpoint } from './errors'

const USER = { uid: 'live-user-1', email: 'alex.cruz@email.com', displayName: 'Alex Cruz' }

const NOT_IN_EXPRESS_YET = [
  ['POST', /^\/api\/checkout\/quote$/],
  ['GET', /^\/api\/orders$/],
  ['POST', /^\/api\/orders\/[^/]+\/pay$/],
  ['POST', /^\/api\/newsletter$/],
]

/** The Express API as it is today: the mock server minus the design-only endpoints. */
function expressToday(input, init = {}) {
  const url = new URL(input, 'http://localhost')
  const method = (init.method ?? 'GET').toUpperCase()
  if (NOT_IN_EXPRESS_YET.some(([m, path]) => m === method && path.test(url.pathname))) {
    const body = { error: { code: 'NOT_FOUND', message: `No route for ${method} ${url.pathname}` } }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 404, headers: { 'content-type': 'application/json' } }))
  }
  return mockFetch(input, init)
}

let fetchMock

beforeEach(() => {
  auth.getIdToken = vi.fn(async () => encodeMockToken(USER))
  fetchMock = vi.fn(expressToday)
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('live mode fallbacks', () => {
  test('uses window.fetch with the Firebase token, not the mock transport', async () => {
    await api.getMe()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/users/me')
    expect(init.headers.authorization).toBe(`Bearer ${encodeMockToken(USER)}`)
  })

  test('quote resolves null, so the cart shows the plain subtotal; asked once per page load', async () => {
    await expect(api.quote({ items: [{ productId: 1, quantity: 1 }] })).resolves.toBeNull()
    await expect(api.quote({ items: [{ productId: 1, quantity: 2 }] })).resolves.toBeNull()
    const quoteCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/checkout/quote')
    expect(quoteCalls).toHaveLength(1)
  })

  test('My Orders falls back to orders placed from this browser and forgets ones that are gone', async () => {
    const { order } = await api.checkout({ items: [{ productId: 1, quantity: 1 }], idempotencyKey: 'live-1' })
    const gone = '00000000-0000-4000-8000-000000000000'
    rememberOrder(USER.uid, gone)
    rememberOrder(USER.uid, order.id)

    const result = await api.listOrders({ uid: USER.uid })
    expect(result.source).toBe('device')
    expect(result.items.map((o) => o.id)).toEqual([order.id])
    expect(deviceOrderIds(USER.uid)).toEqual([order.id])
  })

  test('payments stay switched off until the API has POST /api/orders/:id/pay', async () => {
    expect(features.payments).toBe(false)
    const { order } = await api.checkout({ items: [{ productId: 1, quantity: 1 }], idempotencyKey: 'live-2' })
    const err = await api.payOrder(order.id, { cardLast4: '4242' }).catch((e) => e)
    expect(isMissingEndpoint(err)).toBe(true)
  })

  test('a real 404 is not mistaken for a missing endpoint', async () => {
    const err = await api.getProduct(999).catch((e) => e)
    expect(err).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Product not found' })
    expect(isMissingEndpoint(err)).toBe(false)
  })
})

describe('transport errors', () => {
  test('retries a 401 once with a refreshed token', async () => {
    fetchMock.mockImplementationOnce(async () =>
      new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Invalid or expired ID token' } }), { status: 401 }),
    )
    await expect(api.getMe()).resolves.toMatchObject({ email: USER.email })
    expect(auth.getIdToken.mock.calls).toEqual([[false], [true]])
  })

  test('signed out: fails before calling the server', async () => {
    auth.getIdToken = vi.fn(async () => null)
    await expect(api.getMe()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('server unreachable becomes NETWORK_ERROR with status 0', async () => {
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('Failed to fetch')
    })
    const err = await api.listProducts().catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })

  test('a non-JSON error page still gives a useful error', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('<h1>Bad gateway</h1>', { status: 502 }))
    await expect(api.listProducts()).rejects.toMatchObject({ status: 502, code: 'HTTP_502' })
  })
})
