import { describe, expect, test } from 'vitest'
import {
  MAX_LINES,
  MAX_QUANTITY,
  cartCount,
  cartReducer,
  cartSignature,
  cartSubtotalCents,
  emptyCart,
  sanitizeCart,
} from './cartReducer'

const mug = { id: 1, sku: 'MUG', name: 'Mug', imageUrl: null, priceCents: 29900, currency: 'PHP' }
const tote = { id: 6, sku: 'TOTE', name: 'Tote', imageUrl: null, priceCents: 99900, currency: 'PHP' }

const run = (...actions) => actions.reduce(cartReducer, emptyCart)

describe('cartReducer', () => {
  test('adds lines, merges repeats and totals them', () => {
    const cart = run(
      { type: 'add', product: mug, quantity: 2 },
      { type: 'add', product: tote },
      { type: 'add', product: mug, quantity: 1 },
    )
    expect(cart.items.map((i) => [i.productId, i.quantity])).toEqual([[1, 3], [6, 1]])
    expect(cartCount(cart)).toBe(4)
    expect(cartSubtotalCents(cart)).toBe(3 * 29900 + 99900)
    expect(cartSignature(cart.items)).toBe('1x3,6x1')
  })

  test('never asks for more than the available stock or the API limit', () => {
    expect(run({ type: 'add', product: tote, quantity: 9, max: 5 }).items[0].quantity).toBe(5)
    expect(run({ type: 'add', product: mug, quantity: 5000 }).items[0].quantity).toBe(MAX_QUANTITY)
    expect(run({ type: 'add', product: tote, quantity: 1, max: 0 }).items).toEqual([])
  })

  test('setQuantity updates, and 0 removes the line', () => {
    let cart = run({ type: 'add', product: mug, quantity: 2 })
    cart = cartReducer(cart, { type: 'setQuantity', productId: 1, quantity: 7 })
    expect(cart.items[0].quantity).toBe(7)
    cart = cartReducer(cart, { type: 'setQuantity', productId: 1, quantity: 0 })
    expect(cart.items).toEqual([])
  })

  test('applyShortages lowers lines to what is left and drops sold-out ones', () => {
    const cart = run(
      { type: 'add', product: mug, quantity: 4 },
      { type: 'add', product: tote, quantity: 2 },
      {
        type: 'applyShortages',
        shortages: [
          { productId: 1, available: 3 },
          { productId: 6, available: 0 },
        ],
      },
    )
    expect(cart.items.map((i) => [i.productId, i.quantity])).toEqual([[1, 3]])
  })

  test('removeProducts drops unavailable products', () => {
    const cart = run(
      { type: 'add', product: mug },
      { type: 'add', product: tote },
      { type: 'removeProducts', productIds: [6] },
    )
    expect(cart.items.map((i) => i.productId)).toEqual([1])
  })

  test('caps the number of different products', () => {
    const actions = Array.from({ length: MAX_LINES + 5 }, (_, i) => ({ type: 'add', product: { ...mug, id: i + 1 } }))
    expect(run(...actions).items).toHaveLength(MAX_LINES)
  })
})

describe('sanitizeCart', () => {
  test('keeps valid lines and drops junk from storage', () => {
    const cart = sanitizeCart({
      items: [
        { productId: 1, name: 'Mug', priceCents: 29900, quantity: 2, sku: 'MUG' },
        { productId: 1, name: 'Duplicate', priceCents: 1, quantity: 1 },
        { productId: -3, name: 'Bad id', priceCents: 1, quantity: 1 },
        { productId: 4, name: 'No quantity', priceCents: 1, quantity: 0 },
        { productId: 5, name: 'Bad price', priceCents: '12', quantity: 1 },
        null,
      ],
    })
    expect(cart.items).toEqual([
      { productId: 1, sku: 'MUG', name: 'Mug', imageUrl: null, priceCents: 29900, currency: 'PHP', quantity: 2 },
    ])
    expect(sanitizeCart('not a cart')).toEqual(emptyCart)
    expect(sanitizeCart(null)).toEqual(emptyCart)
  })
})
