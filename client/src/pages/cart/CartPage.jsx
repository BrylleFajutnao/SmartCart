import { Link } from 'react-router'
import { useCart } from '../../cart/cart-context'
import { useCartStock, useCartSummary } from '../../cart/useCartSummary'
import { Screen } from '../../components/layout/Screen'
import { ProductImage } from '../../components/product/ProductBits'
import { Button } from '../../components/ui/Button'
import { Card, Row, Rows } from '../../components/ui/Card'
import { Note } from '../../components/ui/Note'
import { QuantityStepper } from '../../components/ui/QuantityStepper'
import { EmptyState } from '../../components/ui/States'
import { formatMoney } from '../../lib/money'
import styles from './CartPage.module.css'

const peso = (cents) => formatMoney(cents)
/** Whole pesos where the design shows them (₱1,899), centavos when there are any. */
const pesoShort = (cents) => (cents % 100 === 0 ? formatMoney(cents).replace(/\.00$/, '') : formatMoney(cents))

function StockLine({ available, quantity }) {
  if (available === undefined) return null
  if (available < 0) return <p className={`${styles.stock} ${styles.short}`}>No longer available</p>
  if (available === 0) return <p className={`${styles.stock} ${styles.short}`}>Out of stock</p>
  if (available < quantity) return <p className={`${styles.stock} ${styles.short}`}>Only {available} left</p>
  return <p className={`${styles.stock} only-desktop`}>In stock</p>
}

export function CartPage() {
  const cart = useCart()
  const summary = useCartSummary()
  const stock = useCartStock(cart.items)

  if (cart.items.length === 0) {
    return (
      <Screen title="Shopping Cart" back="/">
        <EmptyState
          title="Your cart is empty"
          text="Browse the shop and add something you like."
          action={
            <Button to="/shop" size="md">
              Start shopping
            </Button>
          }
        />
      </Screen>
    )
  }

  const blocked = cart.items.some((item) => {
    const available = stock.get(item.productId)
    return available !== undefined && available < item.quantity
  })

  const checkoutButton = (
    <Button to={blocked ? undefined : '/checkout'} block disabled={blocked} aria-disabled={blocked || undefined}>
      Checkout
    </Button>
  )

  return (
    <Screen title="Shopping Cart" back="/" bottomBar={checkoutButton}>
      <div className={styles.columns}>
        <div className={styles.items}>
          <ul className={styles.list}>
            {cart.items.map((item) => {
              const available = stock.get(item.productId)
              const line = summary.lines.find((l) => l.productId === item.productId)
              const lineTotal = line ? line.grossCents : item.priceCents * item.quantity
              return (
                <li key={item.productId} className={styles.item}>
                  <Link to={`/products/${item.productId}`} className={styles.image} tabIndex={-1} aria-hidden="true">
                    <ProductImage product={item} variant="line" />
                  </Link>
                  <div className={styles.info}>
                    <h2 className={styles.name}>
                      <Link to={`/products/${item.productId}`}>{item.name}</Link>
                    </h2>
                    <p className={styles.each}>{pesoShort(item.priceCents)} each</p>
                    <StockLine available={available} quantity={item.quantity} />
                    <div className="only-mobile">
                      <QuantityStepper
                        value={item.quantity}
                        onChange={(q) => cart.setQuantity(item.productId, q, available > 0 ? available : undefined)}
                        max={available > 0 ? available : item.quantity}
                        label={`Quantity of ${item.name}`}
                      />
                    </div>
                  </div>
                  <div className={`${styles.stepperDesktop} only-desktop`}>
                    <QuantityStepper
                      value={item.quantity}
                      onChange={(q) => cart.setQuantity(item.productId, q, available > 0 ? available : undefined)}
                      max={available > 0 ? available : item.quantity}
                      label={`Quantity of ${item.name}`}
                    />
                  </div>
                  <div className={styles.right}>
                    <p className={styles.lineTotal}>{pesoShort(lineTotal)}</p>
                    <button type="button" className={styles.remove} onClick={() => cart.remove(item.productId)}>
                      Remove<span className="visually-hidden"> {item.name}</span>
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {summary.notices.map((notice) => (
            <Note key={notice} className={styles.notice}>
              {notice}
            </Note>
          ))}
        </div>

        <Card title={<><span className="only-mobile">Order Total</span><span className="only-desktop">Order Summary</span></>} className={styles.summary}>
          <Rows>
            <Row label="Subtotal" value={peso(summary.subtotalCents)} />
            {summary.discounts.map((discount) => (
              <Row key={discount.code} label={discount.label} value={`−${peso(discount.amountCents)}`} tone="success" />
            ))}
            <Row label="Total" value={peso(summary.totalCents)} total />
          </Rows>
          {!summary.quoted ? <p className={styles.estimate}>Shipping and any discounts are worked out at checkout.</p> : null}
          {summary.hints.map((hint) => (
            <Note key={hint} tone="info" className={`${styles.hint} only-desktop`}>
              {hint}
            </Note>
          ))}
          {blocked ? (
            <Note tone="danger" className={styles.hint} role="alert">
              Some items have less stock than you asked for. Lower the quantity to continue.
            </Note>
          ) : null}
          <div className={`${styles.checkout} only-desktop`}>{checkoutButton}</div>
        </Card>
      </div>
    </Screen>
  )
}
