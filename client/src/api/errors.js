/**
 * Every failed API call rejects with an ApiError carrying the server's error shape
 * ({ error: { code, message, details } }, see docs/API.md). `status` is 0 when the server
 * could not be reached at all.
 */
export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    if (details !== undefined) this.details = details
  }
}

export const isApiError = (err, code) => err instanceof ApiError && (code === undefined || err.code === code)

/** 4xx means the request itself is wrong: retrying it unchanged won't help. */
export const isClientError = (err) => err instanceof ApiError && err.status >= 400 && err.status < 500

/**
 * The API doesn't have this endpoint (yet): the Express 404 handler answers
 * "No route for METHOD /path". The UI uses this to fall back gracefully in live mode.
 */
export const isMissingEndpoint = (err) =>
  err instanceof ApiError && err.status === 404 && /^No route for /.test(err.message)
