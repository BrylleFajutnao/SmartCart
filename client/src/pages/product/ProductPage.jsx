import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useProduct, useStock } from '../../api/queries'
import { isApiError } from '../../api/errors'
import { useAddToCart } from '../../cart/useAddToCart'
import { useCart } from '../../cart/cart-context'
import { Icon } from '../../components/Icon'
import { Screen } from '../../components/layout/Screen'
import { Countdown, DiscountBadge, Price, ProductImage, StockChip } from '../../components/product/ProductBits'
import { Button, IconButton } from '../../components/ui/Button'
import { Note } from '../../components/ui/Note'
import { QuantityStepper } from '../../components/ui/QuantityStepper'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { categorySlug } from '../../lib/product'
import styles from './ProductPage.module.css'

function CartShortcut() {
  const { count } = useCart()
  return (
    <span className={styles.cartShortcut}>
      <IconButton icon="cart" tone="blue" to="/cart" label={count > 0 ? `Cart, ${count} items` : 'Cart'} />
      {count > 0 ? (
        <span className={styles.cartBadge} aria-hidden="true">
          {count}
        </span>
      ) : null}
    </span>
  )
}

export function ProductPage() {
  const { productId } = useParams()
  const product = useProduct(productId)
  const stock = useStock(productId, { live: product.isSuccess })
  const { add, justAdded, inCart } = useAddToCart()
  const [quantity, setQuantity] = useState(1)

  if (product.isPending) {
    return (
      <Screen title="Product Details" back="/shop" desktopTitle={false}>
        <PageLoader label="Loading product" />
      </Screen>
    )
  }
  if (product.error) {
    return (
      <Screen title="Product Details" back="/shop" desktopTitle={false}>
        {isApiError(product.error, 'NOT_FOUND') || isApiError(product.error, 'VALIDATION_FAILED') ? (
          <EmptyState
            title="This product isn’t available"
            text="It may have been removed from the shop."
            action={
              <Button to="/shop" size="md">
                Browse the shop
              </Button>
            }
          />
        ) : (
          <ErrorState title="Couldn't load this product" error={product.error} onRetry={() => product.refetch()} />
        )}
      </Screen>
    )
  }

  const item = product.data
  // Live stock (polled) beats the snapshot that came with the product.
  const available = stock.data?.available ?? item.available
  const live = { ...item, available, inStock: available > 0 }
  const already = inCart(item.id)
  const canAdd = Math.max(0, available - already)
  const qty = Math.min(quantity, Math.max(canAdd, 1))
  const added = justAdded === item.id
  const disabled = canAdd === 0

  const addToCart = () => {
    add(live, qty)
    setQuantity(1)
  }

  const label = available <= 0 ? 'Out of stock' : canAdd === 0 ? 'All in your cart' : added ? 'Added to cart' : 'Add to Cart'

  const stepper = (
    <QuantityStepper value={qty} onChange={setQuantity} max={Math.max(canAdd, 1)} size="large" label="Quantity" disabled={disabled} />
  )

  return (
    <Screen
      title="Product Details"
      titleAs="p"
      back="/shop"
      backTone="blue"
      desktopTitle={false}
      action={<CartShortcut />}
      bottomBar={
        <>
          {stepper}
          <Button variant="cart" icon={added ? 'check' : 'cart'} block onClick={addToCart} disabled={disabled}>
            {label}
          </Button>
        </>
      }
    >
      <nav className={`${styles.breadcrumb} only-desktop`} aria-label="Breadcrumb">
        <ol>
          <li>
            <Link to="/shop">Shop</Link>
          </li>
          {item.category ? (
            <li>
              <Link to={`/shop?category=${categorySlug(item.category)}`}>{item.category}</Link>
            </li>
          ) : null}
          <li aria-current="page">{item.name}</li>
        </ol>
      </nav>

      <div className={styles.layout}>
        <div className={styles.media}>
          <ProductImage product={item} variant="detail" />
          <DiscountBadge product={item} className={styles.badge} />
        </div>

        <div className={styles.details}>
          <h1 className={styles.name}>{item.name}</h1>
          <div className={styles.priceRow}>
            <Price product={item} size="detail" />
            {item.saleEndsAt ? <Countdown endsAt={item.saleEndsAt} /> : null}
          </div>
          <StockChip available={available} className={styles.stock} />
          {already > 0 ? (
            <p className={styles.inCart}>
              <Icon name="cart" size={14} /> {already} in your cart · <Link to="/cart">View cart</Link>
            </p>
          ) : null}

          {item.description ? (
            <section className={styles.description} aria-labelledby="description-title">
              <h2 id="description-title">Description</h2>
              <p>{item.description}</p>
            </section>
          ) : null}

          {item.promotion ? (
            <Note tone="info" className={styles.note}>
              {item.promotion}
            </Note>
          ) : null}

          <div className="only-desktop">
            <p className={styles.quantityLabel} id="quantity-label">
              Quantity
            </p>
            <div className={styles.addRow}>
              {stepper}
              <Button block onClick={addToCart} disabled={disabled} icon={added ? 'check' : undefined}>
                {label}
              </Button>
            </div>
          </div>
          <p className="visually-hidden" role="status">
            {added ? `${item.name} added to your cart` : ''}
          </p>
        </div>
      </div>
    </Screen>
  )
}
