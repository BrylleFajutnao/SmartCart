import { describe, expect, test } from 'vitest'
import { priceCart } from './pricing'

const backpack = { productId: 10, name: 'Travel Backpack', unitPriceCents: 129900 }
const blocks = { productId: 4, name: 'Building Blocks Set', unitPriceCents: 119900 }
const tote = { productId: 1, name: 'Limited Edition Tote', unitPriceCents: 99900 }

describe('mock pricing (the rules the Figma design shows)', () => {
  test('reproduces the design total: ₱6,295.00 - ₱194.85 - ₱610.02 + ₱150.00 = ₱5,640.13', () => {
    const quote = priceCart([{ ...backpack, quantity: 3 }, { ...blocks, quantity: 2 }], 'express')
    expect(quote.subtotalCents).toBe(629500)
    expect(quote.discounts).toEqual([
      { code: 'BULK_5', label: 'Bulk discount (5%)', amountCents: 19485 },
      { code: 'CART_10', label: 'Cart discount (10%)', amountCents: 61002 },
    ])
    expect(quote.shippingCents).toBe(15000)
    expect(quote.totalCents).toBe(564013)
    expect(quote.priority).toBe('high')
    expect(quote.itemCount).toBe(5)
    expect(quote.notices).toEqual(['Bulk discount applied: 5% off Travel Backpack (3+ items)'])
  })

  test('bulk discount only applies to lines with 3 or more', () => {
    const quote = priceCart([{ ...tote, quantity: 2 }, { ...backpack, quantity: 3 }])
    expect(quote.lines.map((l) => l.discountCents)).toEqual([0, 19485])
    expect(quote.lines[1].lineTotalCents).toBe(389700 - 19485)
  })

  test('cart discount needs ₱5,000 after bulk discounts', () => {
    // ₱5,196 gross, ₱4,936.20 after the 5% bulk discount: no cart discount.
    const quote = priceCart([{ ...backpack, quantity: 4 }])
    expect(quote.subtotalCents).toBe(519600)
    expect(quote.discounts.map((d) => d.code)).toEqual(['BULK_5'])
    expect(quote.hints).toEqual(['Spend ₱5,000+ for 10% off your cart'])
  })

  test('standard delivery is free and normal priority; unknown options fall back to it', () => {
    expect(priceCart([{ ...tote, quantity: 1 }])).toMatchObject({ shippingCents: 0, priority: 'normal', totalCents: 99900 })
    expect(priceCart([{ ...tote, quantity: 1 }], 'drone').delivery.selected).toBe('standard')
  })
})
