import { expect, test } from 'vitest'
import { deliveryInfo, firstName, orderNumber, orderStatus, orderTotals, paymentStatus, placedLabel } from './format'

test('order numbers are SC- plus the start of the UUID', () => {
  expect(orderNumber({ id: '1f2a44c6-a75e-4e8d-9c8f-000000000000' })).toBe('SC-1F2A44')
})

test('API statuses map to the design tabs', () => {
  expect(['pending', 'queued', 'processing', 'fulfilled', 'cancelled', 'expired'].map((s) => orderStatus({ status: s }).tab)).toEqual([
    'pending',
    'processing',
    'processing',
    'completed',
    'closed',
    'closed',
  ])
  expect(orderStatus({ status: 'queued' }).label).toBe('Processing')
})

test('payment status follows confirmedAt', () => {
  expect(paymentStatus({ status: 'pending', confirmedAt: null }).label).toBe('Not paid')
  expect(paymentStatus({ status: 'queued', confirmedAt: '2026-10-12T00:00:00Z' }).label).toBe('Paid')
  expect(paymentStatus({ status: 'cancelled', confirmedAt: '2026-10-12T00:00:00Z' }).label).toBe('Refunded')
})

test('delivery rows are left out when the API does not send delivery (live mode today)', () => {
  expect(deliveryInfo({ delivery: 'express' })).toMatchObject({ label: 'Express', priority: 'High' })
  expect(deliveryInfo({})).toBeNull()
})

test('totals add line and order discounts together', () => {
  const order = {
    items: [
      { unitPriceCents: 129900, quantity: 3, discountCents: 19485 },
      { unitPriceCents: 119900, quantity: 2, discountCents: 0 },
    ],
    discountCents: 61002,
    shippingCents: 15000,
    totalCents: 564013,
  }
  expect(orderTotals(order)).toEqual({
    grossCents: 629500,
    discountCents: 80487,
    shippingCents: 15000,
    taxCents: 0,
    totalCents: 564013,
  })
})

test('placed labels', () => {
  const now = new Date(2026, 9, 12, 15, 0)
  expect(placedLabel(new Date(2026, 9, 12, 14, 59), now)).toBe('Just now')
  expect(placedLabel(new Date(2026, 9, 12, 14, 48), now)).toBe('12 min ago')
  expect(placedLabel(new Date(2026, 9, 12, 9, 0), now)).toBe('Today')
  expect(placedLabel(new Date(2026, 9, 11, 20, 0), now)).toBe('Yesterday')
  expect(placedLabel(new Date(2026, 9, 3, 20, 0), now)).toBe('Oct 3, 2026')
})

test('first name for the thank-you heading', () => {
  expect(firstName('  Alex Cruz ', 'Someone')).toBe('Alex')
  expect(firstName('', null, 'Ana')).toBe('Ana')
  expect(firstName(undefined, '')).toBeNull()
})
