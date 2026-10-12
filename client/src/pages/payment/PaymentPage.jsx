import { useCallback, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useOrder, usePayOrder } from '../../api/queries'
import { isApiError } from '../../api/errors'
import { useAuth } from '../../auth/auth-context'
import { ReservationTimer } from '../../components/order/ReservationTimer'
import { Screen } from '../../components/layout/Screen'
import { Button } from '../../components/ui/Button'
import { Card, Row, Rows } from '../../components/ui/Card'
import { Field } from '../../components/ui/Field'
import { Note } from '../../components/ui/Note'
import { Pill } from '../../components/ui/Pill'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { features } from '../../lib/features'
import { formatMoney } from '../../lib/money'
import { usePrefs } from '../../prefs/prefs-context'
import { formatCardNumber, formatExpiry, validateCard } from './cardFormat'
import styles from './PaymentPage.module.css'

const FORM_ID = 'payment-form'

/**
 * Pay for a pending order. In mock mode this stands in for Stripe test mode (4242... succeeds,
 * 4000 0000 0000 0002 is declined). C2 replaces the card inputs with Stripe Elements so card
 * data never touches SmartCart; until then live mode explains that payment isn't connected.
 */
export function PaymentPage() {
  const { orderId } = useParams()
  const order = useOrder(orderId)
  const pay = usePayOrder()
  const navigate = useNavigate()
  const { user } = useAuth()
  const prefs = usePrefs()
  const [card, setCard] = useState(() => ({
    name: prefs.savedDetails(user.uid)?.fullName ?? user.displayName ?? '',
    // Sandbox test card, as in the design.
    number: features.payments ? '4242 4242 4242 4242' : '',
    expiry: features.payments ? '12 / 30' : '',
    cvc: features.payments ? '123' : '',
  }))
  const [errors, setErrors] = useState({})
  const refetch = order.refetch
  const onExpire = useCallback(() => refetch(), [refetch])

  if (order.isPending) {
    return (
      <Screen title="Payment" back="/orders">
        <PageLoader label="Loading your order" />
      </Screen>
    )
  }
  if (order.error) {
    return (
      <Screen title="Payment" back="/orders">
        {isApiError(order.error, 'NOT_FOUND') ? (
          <EmptyState title="Order not found" action={<Button to="/orders" size="md">My Orders</Button>} />
        ) : (
          <ErrorState title="Couldn't load your order" error={order.error} onRetry={() => refetch()} />
        )}
      </Screen>
    )
  }

  const o = order.data
  if (o.confirmedAt) return <Navigate to={`/orders/${o.id}/confirmed`} replace />
  if (o.status !== 'pending') {
    return (
      <Screen title="Payment" back={`/orders/${o.id}`}>
        <EmptyState
          title="This order is no longer waiting for payment"
          text={
            o.status === 'expired'
              ? 'The 15-minute hold ended before payment, so the items went back on sale.'
              : 'The order was cancelled, so there is nothing to pay.'
          }
          action={
            <Button to="/shop" size="md">
              Back to the shop
            </Button>
          }
        />
      </Screen>
    )
  }

  const amount = formatMoney(o.totalCents, o.currency)
  const set = (field, format = (v) => v) => (event) => {
    setCard((prev) => ({ ...prev, [field]: format(event.target.value) }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const submit = (event) => {
    event.preventDefault()
    if (!features.payments) return
    const found = validateCard(card)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    pay.mutate(
      { orderId: o.id, cardLast4: card.number.replace(/\D/g, '').slice(-4) },
      { onSuccess: (paid) => navigate(`/orders/${paid.id}/confirmed`, { replace: true }) },
    )
  }

  const payButton = (
    <Button type="submit" form={FORM_ID} block loading={pay.isPending} disabled={!features.payments}>
      Pay {amount}
    </Button>
  )

  const statusRow = <Row label="Payment status" value={<Pill tone="beige">Not paid</Pill>} />

  const reserved = (
    <p className={styles.reserved}>
      Items reserved for <ReservationTimer expiresAt={o.reservationExpiresAt} onExpire={onExpire} />
    </p>
  )

  const payError = pay.error ? (
    <Note tone="danger" role="alert" className={styles.error}>
      {isApiError(pay.error, 'INVALID_ORDER_STATE') ? 'This order can’t be paid any more. Refresh to see its status.' : pay.error.message}
    </Note>
  ) : null

  return (
    <Screen title="Payment" back={`/orders/${o.id}`} bottomBar={payButton}>
      {features.payments ? (
        <Note className={`${styles.sandbox} only-mobile`}>Stripe Sandbox (test mode) · No real charge</Note>
      ) : (
        <Note tone="info" className={styles.sandbox}>
          Online payment isn’t connected yet: it arrives with the Stripe step. Your items stay reserved for 15 minutes, then go back on sale.
        </Note>
      )}

      <form id={FORM_ID} className={styles.columns} onSubmit={submit} noValidate>
        <Card title="Payment Details">
          {features.payments ? (
            <Note className={`${styles.sandboxDesktop} only-desktop`}>
              Stripe Sandbox (test mode) · Use 4242 4242 4242 4242 · No real charge
            </Note>
          ) : null}
          <fieldset className={styles.fields} disabled={!features.payments || pay.isPending}>
            <legend className="visually-hidden">Card details</legend>
            <Field label="Name on card" name="name" autoComplete="cc-name" value={card.name} onChange={set('name')} error={errors.name} />
            <Field
              label="Card number"
              name="number"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="1234 1234 1234 1234"
              value={card.number}
              onChange={set('number', formatCardNumber)}
              error={errors.number}
            />
            <div className={styles.pair}>
              <Field
                label="Expiry"
                name="expiry"
                inputMode="numeric"
                autoComplete="cc-exp"
                placeholder="MM / YY"
                value={card.expiry}
                onChange={set('expiry', formatExpiry)}
                error={errors.expiry}
              />
              <Field
                label="CVC"
                name="cvc"
                inputMode="numeric"
                autoComplete="cc-csc"
                placeholder="123"
                maxLength={4}
                value={card.cvc}
                onChange={set('cvc', (v) => v.replace(/\D/g, '').slice(0, 4))}
                error={errors.cvc}
              />
            </div>
          </fieldset>
          <div className={`${styles.status} only-mobile`}>
            <Rows>{statusRow}</Rows>
            {reserved}
          </div>
          <div className="only-mobile">{payError}</div>
        </Card>

        <div className={`${styles.amountDue} only-mobile`}>
          <span>Amount due</span>
          <strong>{amount}</strong>
        </div>

        <Card title="Payment Summary" className={`${styles.summary} only-desktop`}>
          <Rows>
            <Row label="Order total" value={amount} total />
            {statusRow}
          </Rows>
          {reserved}
          {payError}
          <div className={styles.cta}>{payButton}</div>
          {features.payments ? <p className={styles.secure}>Payments are processed securely in Stripe test mode.</p> : null}
        </Card>
      </form>
    </Screen>
  )
}
