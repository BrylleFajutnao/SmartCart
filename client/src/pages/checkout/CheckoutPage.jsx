import { useId, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useCheckout } from '../../api/queries'
import { isApiError } from '../../api/errors'
import { useAuth } from '../../auth/auth-context'
import { useCart } from '../../cart/cart-context'
import { cartSignature } from '../../cart/cartReducer'
import { useCartSummary } from '../../cart/useCartSummary'
import { useIdempotencyKey } from '../../checkout/useIdempotencyKey'
import { Screen } from '../../components/layout/Screen'
import { Button } from '../../components/ui/Button'
import { Card, Row, Rows } from '../../components/ui/Card'
import { Field } from '../../components/ui/Field'
import { Note } from '../../components/ui/Note'
import { Pill } from '../../components/ui/Pill'
import { formatMoney } from '../../lib/money'
import { usePrefs } from '../../prefs/prefs-context'
import { validateDetails } from './validateDetails'
import styles from './CheckoutPage.module.css'

const FORM_ID = 'checkout-form'
const pesoShort = (cents) => (cents % 100 === 0 ? formatMoney(cents).replace(/\.00$/, '') : formatMoney(cents))

/** Shown when the API can't quote delivery options yet (live mode today). */
const FALLBACK_OPTIONS = [
  { id: 'standard', label: 'Standard', description: 'Normal queue · 2–3 days', feeCents: 0, priority: 'normal' },
  { id: 'express', label: 'Express', description: 'High-priority queue · within 24 hrs', feeCents: 15000, priority: 'high', unavailable: true },
]

function CheckoutError({ error, items, onFixCart, onRemove }) {
  if (isApiError(error, 'OUT_OF_STOCK')) {
    const nameOf = (s) => items.find((item) => item.productId === s.productId)?.name ?? s.sku
    const list = error.details.map((s) => `${nameOf(s)}: ${s.available} left`).join(', ')
    return (
      <Note tone="danger" role="alert" className={styles.error}>
        Not enough stock for some items ({list}).{' '}
        <button type="button" className={styles.inlineAction} onClick={onFixCart}>
          Update my cart
        </button>
      </Note>
    )
  }
  if (isApiError(error, 'PRODUCT_UNAVAILABLE')) {
    return (
      <Note tone="danger" role="alert" className={styles.error}>
        Some products are no longer available.{' '}
        <button type="button" className={styles.inlineAction} onClick={() => onRemove(error.details.productIds)}>
          Remove them
        </button>
      </Note>
    )
  }
  const message = isApiError(error, 'NETWORK_ERROR')
    ? 'Couldn’t reach the server. Try again: you won’t be charged twice and your stock won’t be reserved twice.'
    : error.message
  return (
    <Note tone="danger" role="alert" className={styles.error}>
      {message}
    </Note>
  )
}

export function CheckoutPage() {
  const cart = useCart()
  const { user } = useAuth()
  const prefs = usePrefs()
  const navigate = useNavigate()
  const formRef = useRef(null)
  const deliveryName = useId()
  const saved = prefs.savedDetails(user.uid)

  const [details, setDetails] = useState(() => ({
    fullName: saved?.fullName ?? user.displayName ?? '',
    phone: saved?.phone ?? '',
    email: saved?.email ?? user.email ?? '',
    address: saved?.address ?? '',
  }))
  const [errors, setErrors] = useState({})
  const [delivery, setDelivery] = useState('standard')
  const summary = useCartSummary(delivery)
  const checkout = useCheckout()
  const [idempotencyKey] = useIdempotencyKey(`${cartSignature(cart.items)}|${delivery}`)

  if (cart.items.length === 0 && !checkout.isSuccess) return <Navigate to="/cart" replace />

  // While the quote is loading we don't know yet whether Express exists: keep it unselectable,
  // but only say "Coming soon" once the API has answered without delivery options.
  const quoting = !summary.quoted && summary.loading
  const options = summary.delivery?.options ?? FALLBACK_OPTIONS
  const selected = options.find((o) => o.id === delivery) ?? options[0]

  const change = (field) => (event) => {
    setDetails((prev) => ({ ...prev, [field]: event.target.value }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const submit = (event) => {
    event.preventDefault()
    const found = validateDetails(details)
    setErrors(found)
    const firstInvalid = Object.keys(found)[0]
    if (firstInvalid) {
      formRef.current?.querySelector(`[name="${firstInvalid}"]`)?.focus()
      return
    }
    const customer = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.trim()]))
    prefs.saveDetails(user.uid, customer)
    checkout.mutate(
      { items: cart.items, idempotencyKey, customer, delivery: summary.quoted ? delivery : undefined },
      {
        onSuccess: ({ order }) => {
          navigate(`/orders/${order.id}/pay`, { replace: true })
          cart.clear()
        },
      },
    )
  }

  const proceed = (
    <Button type="submit" form={FORM_ID} block loading={checkout.isPending}>
      Proceed to Payment
    </Button>
  )

  const shippingRow =
    summary.shippingCents === null ? (
      <Row label="Shipping" value="Confirmed on the next step" />
    ) : (
      <Row
        label={`${selected.label} shipping`}
        value={summary.shippingCents === 0 ? 'Free' : formatMoney(summary.shippingCents)}
      />
    )

  return (
    <Screen title="Checkout" back="/cart" bottomBar={proceed}>
      <form id={FORM_ID} ref={formRef} className={styles.columns} onSubmit={submit} noValidate>
        <div className={styles.left}>
          <Card title="Customer Information">
            <div className={styles.fields}>
              <Field
                label="Full name"
                name="fullName"
                autoComplete="name"
                value={details.fullName}
                onChange={change('fullName')}
                error={errors.fullName}
                className={styles.half}
              />
              <Field
                label="Phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                value={details.phone}
                onChange={change('phone')}
                error={errors.phone}
                className={styles.half}
              />
              <Field
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                value={details.email}
                onChange={change('email')}
                error={errors.email}
              />
              <Field
                label="Delivery address"
                name="address"
                autoComplete="street-address"
                value={details.address}
                onChange={change('address')}
                error={errors.address}
              />
            </div>
          </Card>

          <Card title="Delivery & Priority" as="fieldset" className={styles.fieldset}>
            <div className={styles.options} role="radiogroup" aria-label="Delivery">
              {options.map((option) => (
                <label
                  key={option.id}
                  className={`${styles.option} ${delivery === option.id ? styles.selected : ''} ${option.unavailable && !quoting ? styles.unavailable : ''}`}
                >
                  <input
                    type="radio"
                    name={deliveryName}
                    value={option.id}
                    checked={delivery === option.id}
                    disabled={option.unavailable}
                    onChange={() => setDelivery(option.id)}
                    className="visually-hidden"
                  />
                  <span className={styles.optionHead}>
                    <span className={styles.optionLabel}>{option.label}</span>
                    {option.unavailable && quoting ? null : option.unavailable ? (
                      <Pill tone="beige">Coming soon</Pill>
                    ) : option.priority === 'high' ? (
                      <Pill tone="gold" className="only-desktop">
                        High priority
                      </Pill>
                    ) : null}
                  </span>
                  <span className={styles.optionText}>{option.description}</span>
                  <span className={styles.optionFee}>{option.feeCents === 0 ? 'Free' : pesoShort(option.feeCents)}</span>
                </label>
              ))}
            </div>
          </Card>
        </div>

        <Card title="Order Summary" className={styles.summary}>
          <Rows>
            {cart.items.map((item) => (
              <Row
                key={item.productId}
                className="only-desktop"
                label={`${item.name} ×${item.quantity}`}
                value={pesoShort(item.priceCents * item.quantity)}
              />
            ))}
            <Row
              className="only-mobile"
              label={`Subtotal (${summary.itemCount} ${summary.itemCount === 1 ? 'item' : 'items'})`}
              value={formatMoney(summary.subtotalCents)}
            />
            {summary.discountCents > 0 ? (
              <Row label="Discounts" value={`−${formatMoney(summary.discountCents)}`} tone="success" />
            ) : null}
            {shippingRow}
            <Row
              label={summary.quoted || quoting ? 'Final total' : 'Estimated total'}
              value={formatMoney(summary.totalCents)}
              total
            />
          </Rows>
          {checkout.error ? (
            <CheckoutError
              error={checkout.error}
              items={cart.items}
              onFixCart={() => {
                cart.applyShortages(checkout.error.details)
                navigate('/cart')
              }}
              onRemove={(ids) => {
                cart.removeProducts(ids)
                checkout.reset()
              }}
            />
          ) : null}
          <div className={`${styles.cta} only-desktop`}>{proceed}</div>
          <p className={styles.reserve}>Your items are reserved for 15 minutes while you pay.</p>
        </Card>
      </form>
    </Screen>
  )
}
