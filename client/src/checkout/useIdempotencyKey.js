import { useCallback, useState } from 'react'
import { newId } from '../lib/ids'

/**
 * One Idempotency-Key per checkout attempt. It stays the same while `signature` (the cart's
 * products and quantities) is unchanged, so retrying after a network error can never create a
 * second order; it changes as soon as the cart does. Call renew() after an order is placed.
 */
export function useIdempotencyKey(signature) {
  const [state, setState] = useState(() => ({ signature, key: newId() }))
  if (state.signature !== signature) setState({ signature, key: newId() })
  const renew = useCallback(() => setState({ signature, key: newId() }), [signature])
  return [state.signature === signature ? state.key : null, renew]
}
