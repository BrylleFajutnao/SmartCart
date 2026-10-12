import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { setMockStock } from '../mocks/mockServer'
import { renderApp } from './renderApp'

const first = (elements) => elements[0]

describe('shop and product page', () => {
  test('search filters the catalog in the browser', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/shop')

    expect(await screen.findByRole('link', { name: 'Desk Lamp' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Smart Watch' })).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'lamp')
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Smart Watch' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Desk Lamp' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?q=lamp')
  })

  test('product page: live stock, quantity limit and add to cart', async () => {
    const user = userEvent.setup()
    renderApp('/products/1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Limited Edition Tote' })).toBeInTheDocument()
    expect(screen.getByText('5 in stock')).toBeInTheDocument()

    const stepper = first(screen.getAllByRole('group', { name: 'Quantity' }))
    const more = within(stepper).getByRole('button', { name: 'Increase quantity' })
    await user.click(more)
    await user.click(more)
    expect(within(stepper).getByText('3')).toBeInTheDocument()

    await user.click(first(screen.getAllByRole('button', { name: 'Add to Cart' })))
    expect(await screen.findByText('Limited Edition Tote added to your cart')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Cart, 3 items' })).toHaveLength(2) // top bar + navbar
    expect(screen.getByText(/3 in your cart/)).toBeInTheDocument()

    // Only 2 more can be added now, so + stops at 2.
    await user.click(more)
    await user.click(more)
    expect(within(stepper).getByText('2')).toBeInTheDocument()
    expect(more).toBeDisabled()
  })

  test('sold-out products cannot be added', async () => {
    setMockStock(1, 0)
    renderApp('/products/1')

    expect(await screen.findByText('Out of stock', { selector: 'p' })).toBeInTheDocument()
    expect(first(screen.getAllByRole('button', { name: 'Out of stock' }))).toBeDisabled()
  })

  test('unknown products get a friendly page', async () => {
    renderApp('/products/999')
    expect(await screen.findByText('This product isn’t available')).toBeInTheDocument()
  })
})
