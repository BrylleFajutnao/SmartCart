import { QueryClient, keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context'
import { STOCK_POLL_MS } from '../lib/config'
import { rememberOrder } from '../orders/deviceOrders'
import { api } from './endpoints'
import { isApiError, isClientError } from './errors'

const ACTIVE_ORDER_STATUSES = ['pending', 'queued', 'processing']

export const queryKeys = {
  catalog: ['products', 'catalog'],
  product: (productId) => ['products', 'detail', String(productId)],
  stock: (productId) => ['stock', String(productId)],
  quote: (items, delivery) => ['quote', items.map((i) => `${i.productId}x${i.quantity}`).join(','), delivery ?? null],
  me: (uid) => ['me', uid],
  orders: (uid) => ['orders', 'list', uid],
  order: (orderId) => ['orders', 'detail', orderId],
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // 4xx won't get better by retrying; network blips and 5xx get two more tries.
        retry: (failureCount, error) => !isClientError(error) && failureCount < 2,
      },
      mutations: { retry: false },
    },
  })
}

/**
 * The catalog, 100 products per page (data.pages[n].items). Search, categories and filters run
 * in the browser, the same in live and mock mode, until the API gets search parameters.
 */
export function useCatalog() {
  return useInfiniteQuery({
    queryKey: queryKeys.catalog,
    queryFn: ({ pageParam, signal }) => api.listProducts({ limit: 100, cursor: pageParam, signal }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  })
}

export function useProduct(productId) {
  return useQuery({
    queryKey: queryKeys.product(productId),
    queryFn: ({ signal }) => api.getProduct(productId, { signal }),
  })
}

/** Live availability: re-checked every few seconds while the page is visible. */
export function useStock(productId, { live = true } = {}) {
  return useQuery({
    queryKey: queryKeys.stock(productId),
    queryFn: ({ signal }) => api.getStock(productId, { signal }),
    staleTime: 0,
    refetchInterval: live ? STOCK_POLL_MS : false,
  })
}

/**
 * Server-side price preview for the cart (discounts, delivery, totals). data is null when the
 * API can't quote yet; callers then show the plain subtotal.
 */
export function useQuote(items, delivery) {
  return useQuery({
    queryKey: queryKeys.quote(items, delivery),
    queryFn: ({ signal }) => api.quote({ items, delivery, signal }),
    enabled: items.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
}

/** The signed-in user's profile from MySQL (role, VIP tier). */
export function useMe() {
  const { status, user } = useAuth()
  return useQuery({
    queryKey: queryKeys.me(user?.uid ?? null),
    queryFn: ({ signal }) => api.getMe({ signal }),
    enabled: status === 'signedIn',
  })
}

/** My Orders. data: { items, source: 'api' | 'device' } */
export function useOrders() {
  const { status, user } = useAuth()
  return useQuery({
    queryKey: queryKeys.orders(user?.uid ?? null),
    queryFn: ({ signal }) => api.listOrders({ uid: user.uid, signal }),
    enabled: status === 'signedIn',
    refetchInterval: (query) =>
      query.state.data?.items.some((o) => ACTIVE_ORDER_STATUSES.includes(o.status)) ? 15_000 : false,
  })
}

/** Order detail; refreshed while it is still moving through the queue. */
export function useOrder(orderId) {
  return useQuery({
    queryKey: queryKeys.order(orderId),
    queryFn: ({ signal }) => api.getOrder(orderId, { signal }),
    refetchInterval: (query) => (ACTIVE_ORDER_STATUSES.includes(query.state.data?.status) ? 15_000 : false),
  })
}

function refreshStock(queryClient) {
  queryClient.invalidateQueries({ queryKey: ['stock'] })
  queryClient.invalidateQueries({ queryKey: ['products'] })
}

function storeOrder(queryClient, order) {
  queryClient.setQueryData(queryKeys.order(order.id), order)
  queryClient.invalidateQueries({ queryKey: ['orders', 'list'] })
}

/** mutate({ items, idempotencyKey, customer, delivery }) -> { order, replayed } */
export function useCheckout() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: api.checkout,
    onSuccess: ({ order }) => {
      rememberOrder(user?.uid, order.id)
      storeOrder(queryClient, order)
      refreshStock(queryClient)
    },
    onError: (error) => {
      if (isApiError(error, 'OUT_OF_STOCK') || isApiError(error, 'PRODUCT_UNAVAILABLE')) refreshStock(queryClient)
    },
  })
}

/** mutate({ orderId, cardLast4 }) -> paid order */
export function usePayOrder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orderId, cardLast4 }) => api.payOrder(orderId, { cardLast4 }),
    onSuccess: (order) => storeOrder(queryClient, order),
  })
}

/** mutate(orderId) -> cancelled order */
export function useCancelOrder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.cancelOrder,
    onSuccess: (order) => {
      storeOrder(queryClient, order)
      refreshStock(queryClient)
    },
  })
}

export function useSubscribe() {
  return useMutation({ mutationFn: api.subscribe })
}
