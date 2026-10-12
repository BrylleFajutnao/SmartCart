import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { resetAuthClient } from '../auth/authClient'
import { configureMockAuth } from '../mocks/mockAuth'
import { configureMockServer, resetMockServer } from '../mocks/mockServer'

// Tests use the in-browser mock API and sign-in: instant and nothing saved between tests.
// workerSpeed 0: paid orders stay "queued" instead of moving on by the clock.
configureMockServer({ persist: false, latencyMs: 0, workerSpeed: 0 })
configureMockAuth({ persist: false, delayMs: 0 })

// jsdom doesn't implement scrolling; React Router's ScrollRestoration calls it.
window.scrollTo = () => {}
Element.prototype.scrollTo = function scrollTo() {}

beforeEach(() => {
  resetMockServer()
  resetAuthClient()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
})
