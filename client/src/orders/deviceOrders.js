import { readJson, writeJson } from '../lib/storage'

/*
 * Order ids placed from this browser, per user. The live API has no "list my orders" endpoint
 * yet, so My Orders falls back to fetching these one by one (GET /api/orders/:id). Once
 * GET /api/orders exists this is no longer used for display.
 */
const KEY = 'smartcart.deviceOrders.v1'
const MAX_PER_USER = 50

export function rememberOrder(uid, orderId) {
  if (!uid || !orderId) return
  const all = readJson(KEY, {})
  const ids = (Array.isArray(all[uid]) ? all[uid] : []).filter((id) => id !== orderId)
  all[uid] = [orderId, ...ids].slice(0, MAX_PER_USER)
  writeJson(KEY, all)
}

export function deviceOrderIds(uid) {
  const ids = readJson(KEY, {})[uid]
  return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
}

export function forgetOrders(uid, orderIds) {
  const all = readJson(KEY, {})
  if (!Array.isArray(all[uid])) return
  all[uid] = all[uid].filter((id) => !orderIds.includes(id))
  writeJson(KEY, all)
}
