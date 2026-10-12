import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { api } from '../api/endpoints'
import { getAuthClient } from '../auth/authClient'
import { mockDb } from '../mocks/mockServer'
import { orderNumber } from '../orders/format'
import { renderApp, signInAs } from './renderApp'

const first = (elements) => elements[0]

describe('sign-in', () => {
  test('signed-out visitors are sent to sign in, then back to where they were going', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/orders')

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?next=%2Forders')

    await user.click(screen.getByRole('link', { name: 'Create an account' }))
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Full name'), 'Alex Cruz')
    await user.type(screen.getByLabelText('Email'), 'alex.cruz@email.com')
    await user.type(screen.getByLabelText('Password'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'))
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
  })

  test('a wrong password gets a plain message', async () => {
    const user = userEvent.setup()
    await signInAs()
    await (await getAuthClient()).signOut()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'alex.cruz@email.com')
    await user.type(screen.getByLabelText('Password'), 'not-it')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
  })

  test('an off-site "next" link is ignored after sign-in', async () => {
    const user = userEvent.setup()
    await signInAs()
    await (await getAuthClient()).signOut()
    const { router } = renderApp('/login?next=https://evil.example/steal')

    await user.type(await screen.findByLabelText('Email'), 'alex.cruz@email.com')
    await user.type(screen.getByLabelText('Password'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('my orders', () => {
  async function placeOrders() {
    await signInAs()
    const pending = await api.checkout({ items: [{ productId: 7, quantity: 1 }], idempotencyKey: 'a', delivery: 'express' })
    const paid = await api.checkout({ items: [{ productId: 9, quantity: 2 }], idempotencyKey: 'b' })
    await api.payOrder(paid.order.id, { cardLast4: '4242' })
    const cancelled = await api.checkout({ items: [{ productId: 2, quantity: 1 }], idempotencyKey: 'c' })
    await api.cancelOrder(cancelled.order.id)
    return { pending: pending.order, paid: paid.order, cancelled: cancelled.order }
  }

  test('orders are grouped in the design tabs, with counts', async () => {
    const user = userEvent.setup()
    const { pending, paid } = await placeOrders()
    renderApp('/orders')

    const panel = await screen.findByRole('tabpanel')
    expect(first(await within(panel).findAllByText('Water Bottle ×2'))).toBeInTheDocument()
    expect(within(panel).getAllByText(orderNumber(paid))).not.toHaveLength(0)
    expect(screen.getByRole('tab', { name: /^Processing/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent.replace(/\u00a0/g, ' '))).toEqual([
      'Pending (1)',
      'Processing (1)',
      'Completed (0)',
      'Failed / Cancelled (1)',
    ])

    await user.click(screen.getByRole('tab', { name: /^Pending/ }))
    expect(first(within(screen.getByRole('tabpanel')).getAllByText(orderNumber(pending)))).toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel')).getAllByText(/High priority/)).not.toHaveLength(0)

    await user.click(screen.getByRole('tab', { name: /^Failed/ }))
    expect(first(within(screen.getByRole('tabpanel')).getAllByText('Paperback Novel ×1'))).toBeInTheDocument()
  })

  test('cancelling takes a second tap and puts the stock back', async () => {
    const user = userEvent.setup()
    await signInAs()
    const { order } = await api.checkout({ items: [{ productId: 1, quantity: 2 }], idempotencyKey: 'x' })
    expect((await api.getStock(1)).available).toBe(3)
    renderApp(`/orders/${order.id}`)

    expect(await screen.findByRole('heading', { level: 1, name: `Order ${orderNumber(order)}` })).toBeInTheDocument()
    await user.click(first(screen.getAllByRole('button', { name: 'Cancel Order' })))
    const confirm = first(screen.getAllByRole('group', { name: 'Confirm cancellation' }))
    expect(confirm).toHaveTextContent('Cancel this order? Its items go back on sale.')
    await user.click(within(confirm).getByRole('button', { name: 'Yes, cancel' }))

    await waitFor(() => expect(mockDb().orders[0].status).toBe('cancelled'))
    expect((await api.getStock(1)).available).toBe(5)
    await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Cancel Order' })).toHaveLength(0))
    expect(first(screen.getAllByText('Cancelled'))).toBeInTheDocument()
  })
})
