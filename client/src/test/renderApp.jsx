import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { AuthProvider } from '../auth/AuthProvider'
import { getAuthClient } from '../auth/authClient'
import { CartProvider, CART_STORAGE_KEY } from '../cart/CartProvider'
import { SAMPLE_PRODUCTS } from '../mocks/seed'
import { PrefsProvider } from '../prefs/PrefsProvider'
import { routes } from '../routes'

/** Sign a mock user in before rendering (the mock auth client is shared with the app). */
export async function signInAs({ name = 'Alex Cruz', email = 'alex.cruz@email.com' } = {}) {
  const auth = await getAuthClient()
  return auth.signUp({ name, email, password: 'secret123' })
}

/** A product from the mock catalog as the API returns it (ids follow SAMPLE_PRODUCTS, from 1). */
export function sampleProduct(id) {
  const { sku, name, priceCents } = SAMPLE_PRODUCTS[id - 1]
  return { id, sku, name, priceCents }
}

/**
 * Text of the value next to a summary row label ("Total" -> "₱5,490.13"). jsdom has no CSS, so
 * mobile-only and desktop-only copies both exist: this reads the first one.
 */
export function rowValue(label, container = document.body) {
  const dt = [...container.querySelectorAll('dt')].find((el) => el.textContent.trim() === label)
  if (!dt) throw new Error(`No summary row labelled "${label}"`)
  return dt.nextElementSibling.textContent.trim()
}

/** Put lines in the saved cart, as if added earlier: [{ product, quantity }]. */
export function seedCart(lines) {
  const items = lines.map(({ product, quantity }) => ({
    productId: product.id,
    sku: product.sku,
    name: product.name,
    imageUrl: null,
    priceCents: product.priceCents,
    currency: 'PHP',
    quantity,
  }))
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items }))
}

/** The whole app (real routes and providers) at `path`, against the mock API. */
export function renderApp(path = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PrefsProvider>
          <CartProvider>
            <RouterProvider router={router} />
          </CartProvider>
        </PrefsProvider>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { ...utils, router, queryClient }
}
