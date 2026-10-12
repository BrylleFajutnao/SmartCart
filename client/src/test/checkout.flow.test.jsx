import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { api } from '../api/endpoints'
import { CART_STORAGE_KEY } from '../cart/CartProvider'
import { mockDb, setMockStock } from '../mocks/mockServer'
import { renderApp, rowValue, sampleProduct, seedCart, signInAs } from './renderApp'

/*
 * Whole-app flows against the in-browser mock API: real routes, providers, queries and pages.
 * jsdom has no CSS, so mobile and desktop copies of a button both exist; tests use the first.
 */
const BACKPACK = sampleProduct(10) // ₱1,299
const BLOCKS = sampleProduct(4) // ₱1,199
const TOTE = sampleProduct(1) // ₱999, 5 in stock
const EARBUDS = sampleProduct(13) // ₱1,899

/** The Figma cart: ₱6,295 with a bulk line (3 backpacks) and the 10% cart discount. */
const designCart = () =>
  seedCart([
    { product: BACKPACK, quantity: 3 },
    { product: BLOCKS, quantity: 2 },
  ])

const first = (elements) => elements[0]

async function fillDeliveryDetails(user) {
  // Name and email come from the account; phone and address are new.
  expect(await screen.findByLabelText('Full name')).toHaveValue('Alex Cruz')
  expect(screen.getByLabelText('Email')).toHaveValue('alex.cruz@email.com')
  await user.type(screen.getByLabelText('Phone'), '0917 123 4567')
  await user.type(screen.getByLabelText('Delivery address'), '123 Rizal St, Makati City')
}

describe('cart', () => {
  test('shows the quoted discounts, the bulk notice and the total', async () => {
    designCart()
    renderApp('/cart')

    expect(await screen.findByText('Bulk discount applied: 5% off Travel Backpack (3+ items)')).toBeInTheDocument()
    expect(rowValue('Subtotal')).toBe('₱6,295.00')
    expect(rowValue('Bulk discount (5%)')).toBe('−₱194.85')
    expect(rowValue('Cart discount (10%)')).toBe('−₱610.02')
    expect(rowValue('Total')).toBe('₱5,490.13')
  })

  test('blocks checkout when a line asks for more than is in stock', async () => {
    seedCart([{ product: TOTE, quantity: 4 }])
    setMockStock(1, 2)
    renderApp('/cart')

    expect(await screen.findByText('Only 2 left')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Lower the quantity to continue')
    expect(first(screen.getAllByRole('button', { name: 'Checkout' }))).toBeDisabled()
  })
})

describe('checkout to payment', () => {
  test('Express checkout reserves stock, saves the order details and opens payment', async () => {
    const user = userEvent.setup()
    await signInAs()
    designCart()
    const { router } = renderApp('/checkout')

    await fillDeliveryDetails(user)
    const express = await screen.findByRole('radio', { name: /^Express/ })
    await waitFor(() => expect(express).toBeEnabled())
    await user.click(express)
    await waitFor(() => expect(rowValue('Final total')).toBe('₱5,640.13'))
    expect(rowValue('Discounts')).toBe('−₱804.87')
    expect(rowValue('Express shipping')).toBe('₱150.00')

    await user.click(first(screen.getAllByRole('button', { name: 'Proceed to Payment' })))

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/orders\/[0-9a-f-]{36}\/pay$/))
    const [order] = mockDb().orders
    expect(order).toMatchObject({
      status: 'pending',
      delivery: 'express',
      priority: 'high',
      totalCents: 564013,
      customer: {
        fullName: 'Alex Cruz',
        phone: '0917 123 4567',
        email: 'alex.cruz@email.com',
        address: '123 Rizal St, Makati City',
      },
    })
    expect((await api.getStock(BACKPACK.id)).available).toBe(25 - 3)
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)).items).toEqual([])
    expect(await screen.findAllByRole('button', { name: 'Pay ₱5,640.13' })).not.toHaveLength(0)
  })

  test('missing details are flagged before anything is reserved', async () => {
    const user = userEvent.setup()
    await signInAs()
    designCart()
    renderApp('/checkout')

    await screen.findByLabelText('Phone')
    await user.click(first(screen.getAllByRole('button', { name: 'Proceed to Payment' })))

    expect(await screen.findByText('Enter a phone number for the courier.')).toBeInTheDocument()
    expect(screen.getByText('Enter your street, town and province.')).toBeInTheDocument()
    expect(screen.getByLabelText('Phone')).toHaveFocus()
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true')
    expect(mockDb().orders).toHaveLength(0)
  })

  test('stock that runs out mid-checkout is explained, and the cart is fixed in one tap', async () => {
    const user = userEvent.setup()
    await signInAs()
    seedCart([{ product: TOTE, quantity: 3 }])
    const { router } = renderApp('/checkout')
    await fillDeliveryDetails(user)

    setMockStock(TOTE.id, 2) // someone else bought some meanwhile
    await user.click(first(screen.getAllByRole('button', { name: 'Proceed to Payment' })))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not enough stock for some items (Limited Edition Tote: 2 left).')
    expect(mockDb().orders).toHaveLength(0)

    await user.click(within(alert).getByRole('button', { name: 'Update my cart' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/cart'))
    const stepper = first(await screen.findAllByRole('group', { name: 'Quantity of Limited Edition Tote' }))
    expect(within(stepper).getByText('2')).toBeInTheDocument()
  })
})

describe('payment', () => {
  test('a declined card shows why; the test card goes through to the confirmation', async () => {
    const user = userEvent.setup()
    await signInAs()
    const { order } = await api.checkout({
      items: [{ productId: EARBUDS.id, quantity: 1 }],
      idempotencyKey: 'pay-1',
      customer: { fullName: 'Alex Cruz', phone: '09171234567', email: 'alex.cruz@email.com', address: '123 Rizal St' },
    })
    const { router } = renderApp(`/orders/${order.id}/pay`)

    const number = await screen.findByLabelText('Card number')
    expect(number).toHaveValue('4242 4242 4242 4242') // sandbox test card, as in the design
    await user.clear(number)
    await user.type(number, '4000000000000002')
    expect(number).toHaveValue('4000 0000 0000 0002')
    await user.click(first(screen.getAllByRole('button', { name: 'Pay ₱1,899.00' })))

    expect(first(await screen.findAllByRole('alert'))).toHaveTextContent('Your card was declined. Try another card.')
    expect(mockDb().orders[0].status).toBe('pending')

    await user.clear(number)
    await user.type(number, '4242424242424242')
    await user.click(first(screen.getAllByRole('button', { name: 'Pay ₱1,899.00' })))

    expect(await screen.findByRole('heading', { level: 1, name: 'Thank you, Alex!' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/orders/${order.id}/confirmed`)
    expect(rowValue('Payment status')).toBe('Paid')
    expect(rowValue('Order status')).toBe('Processing')
    expect(mockDb().orders[0].status).toBe('queued')
  })

  test('an invalid card is caught before it is sent', async () => {
    const user = userEvent.setup()
    await signInAs()
    const { order } = await api.checkout({ items: [{ productId: EARBUDS.id, quantity: 1 }], idempotencyKey: 'pay-2' })
    renderApp(`/orders/${order.id}/pay`)

    const number = await screen.findByLabelText('Card number')
    await user.clear(number)
    await user.type(number, '4242424242424241')
    await user.click(first(screen.getAllByRole('button', { name: 'Pay ₱1,899.00' })))

    expect(await screen.findByText('Enter a valid card number.')).toBeInTheDocument()
    expect(mockDb().orders[0].status).toBe('pending')
  })
})
