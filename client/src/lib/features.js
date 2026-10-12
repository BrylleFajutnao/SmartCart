import { API_MODE } from './config'

/*
 * Design features whose API doesn't exist yet. Safe read-only endpoints (price quotes, order
 * list, newsletter) are detected automatically: the UI falls back when the server answers
 * "No route". Payment can't be probed without side effects, so it is switched here.
 * When the Stripe step (flowchart C2) adds POST /api/orders/:id/pay, set payments to true.
 */
export const features = {
  payments: API_MODE === 'mock',
}
