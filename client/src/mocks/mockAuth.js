import { newId } from '../lib/ids'
import { readJson, removeKey, writeJson } from '../lib/storage'

/*
 * Fake sign-in for VITE_API_MODE=mock: same methods and error codes as the Firebase adapter,
 * no network. Accounts live in this browser's localStorage. Development only: passwords are
 * stored in plain text.
 */
const USERS_KEY = 'smartcart.mock.users'
const SESSION_KEY = 'smartcart.mock.session'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const authError = (code, message) => Object.assign(new Error(message), { code })
const toUser = (record) => ({ uid: record.uid, email: record.email, displayName: record.displayName })

const toBase64Url = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const fromBase64Url = (value) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
  )

/** The mock "ID token": the user's claims, base64url-encoded. The mock API decodes it. */
export function encodeMockToken(user) {
  return `mock.${toBase64Url(JSON.stringify({ uid: user.uid, email: user.email, name: user.displayName }))}`
}

/** -> { uid, email, name } or null if the token is not a mock token. */
export function decodeMockToken(token) {
  if (typeof token !== 'string' || !token.startsWith('mock.')) return null
  try {
    const claims = JSON.parse(fromBase64Url(token.slice(5)))
    return typeof claims?.uid === 'string' && claims.uid ? claims : null
  } catch {
    return null
  }
}

let defaults = { persist: true, delayMs: 250 }

/** Tests: configureMockAuth({ persist: false, delayMs: 0 }) before the client is created. */
export function configureMockAuth(options) {
  defaults = { ...defaults, ...options }
}

export function createMockAuth({ persist = defaults.persist, delayMs = defaults.delayMs } = {}) {
  const users = persist ? readJson(USERS_KEY, {}) : {}
  const sessionKey = persist ? readJson(SESSION_KEY, null) : null
  let current = (sessionKey && users[sessionKey]) || null
  const listeners = new Set()

  const pause = () => new Promise((resolve) => setTimeout(resolve, delayMs))
  const snapshot = () => (current ? toUser(current) : null)
  const emit = () => listeners.forEach((listener) => listener(snapshot()))
  const save = () => {
    if (!persist) return
    writeJson(USERS_KEY, users)
    if (current) writeJson(SESSION_KEY, current.email.toLowerCase())
    else removeKey(SESSION_KEY)
  }

  function checkEmail(email) {
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      throw authError('auth/invalid-email', 'Invalid email')
    }
    return email.trim()
  }

  return {
    onChange(callback) {
      listeners.add(callback)
      queueMicrotask(() => callback(snapshot()))
      return () => listeners.delete(callback)
    },

    async signIn(email, password) {
      await pause()
      const address = checkEmail(email)
      if (!password) throw authError('auth/missing-password', 'Missing password')
      const record = users[address.toLowerCase()]
      if (!record || record.password !== password) throw authError('auth/invalid-credential', 'Invalid credential')
      current = record
      save()
      emit()
      return toUser(record)
    },

    async signUp({ name, email, password }) {
      await pause()
      const address = checkEmail(email)
      if (typeof password !== 'string' || password.length < 6) throw authError('auth/weak-password', 'Weak password')
      const key = address.toLowerCase()
      if (users[key]) throw authError('auth/email-already-in-use', 'Email already in use')
      const record = {
        uid: newId().replaceAll('-', '').slice(0, 28),
        email: address,
        password,
        displayName: name?.trim() || null,
      }
      users[key] = record
      current = record
      save()
      emit()
      return toUser(record)
    },

    async resetPassword(email) {
      await pause()
      checkEmail(email)
    },

    async signOut() {
      current = null
      save()
      emit()
    },

    async getIdToken() {
      return current ? encodeMockToken(current) : null
    },
  }
}
