import { getIdToken } from '../auth/authClient'
import { API_MODE, API_URL } from '../lib/config'
import { ApiError } from './errors'

let transportPromise = null

/** window.fetch in live mode; the in-browser fake API in mock mode. */
function getTransport() {
  if (!transportPromise) {
    transportPromise =
      __MOCK_CODE__ && API_MODE === 'mock'
        ? import('../mocks/mockServer.js').then((m) => m.mockFetch)
        : Promise.resolve((input, init) => globalThis.fetch(input, init))
  }
  return transportPromise
}

async function parseBody(res) {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * Calls the SmartCart API and returns the parsed JSON body.
 * `auth: true` sends the Firebase ID token; a 401 is retried once with a freshly minted token
 * (covers clock skew and tokens that expired a moment ago).
 * Rejects with ApiError (see errors.js), or the AbortError if `signal` aborts.
 */
export async function request(path, { method = 'GET', body, auth = false, idempotencyKey, signal } = {}) {
  const transport = await getTransport()

  for (let attempt = 0; ; attempt += 1) {
    const headers = { accept: 'application/json' }
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey
    if (auth) {
      const token = await getIdToken(attempt > 0)
      if (!token) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Please sign in to continue.' })
      headers.authorization = `Bearer ${token}`
    }

    let res
    try {
      res = await transport(API_URL + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      })
    } catch (err) {
      if (err?.name === 'AbortError') throw err
      throw new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Cannot reach the server. Check your connection and try again.',
      })
    }

    if (res.status === 401 && auth && attempt === 0) continue

    const data = await parseBody(res)
    if (res.ok) return data
    const error = data?.error
    throw new ApiError({
      status: res.status,
      code: error?.code ?? `HTTP_${res.status}`,
      message: error?.message ?? `Request failed (${res.status})`,
      details: error?.details,
    })
  }
}
