import { Link } from 'react-router'
import { useAddToCart } from '../../cart/useAddToCart'
import { usePrefs } from '../../prefs/prefs-context'
import { Icon } from '../Icon'
import { DiscountBadge, Price, ProductImage, Rating } from './ProductBits'
import styles from './ProductCard.module.css'

/**
 * Product tile. Mobile follows the Home "Featured Products" card (grey tile, In stock,
 * "Add to Cart" pill); desktop follows "Top Picks For You" (white card, -20% badge, round cart
 * button). The whole card links to the product; the buttons sit above that link.
 */
export function ProductCard({ product }) {
  const { add, justAdded, inCart } = useAddToCart()
  const { isWishlisted, toggleWishlist } = usePrefs()
  const wished = isWishlisted(product.id)
  const soldOut = !product.inStock
  const atLimit = !soldOut && inCart(product.id) >= product.available
  const added = justAdded === product.id
  const addLabel = soldOut ? 'Sold out' : atLimit ? 'All in cart' : added ? 'Added' : 'Add to Cart'

  return (
    <article className={styles.card}>
      <div className={styles.media}>
        <ProductImage product={product} />
        <DiscountBadge product={product} tone="red" className={`${styles.badge} only-desktop`} />
        <button
          type="button"
          className={`${styles.heart} ${wished ? styles.wished : ''}`}
          aria-pressed={wished}
          aria-label={`${wished ? 'Remove from' : 'Add to'} wishlist: ${product.name}`}
          onClick={() => toggleWishlist(product.id)}
        >
          <Icon name="heart" size={16} fill={wished ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className={styles.body}>
        <h3 className={styles.name}>
          <Link to={`/products/${product.id}`} className={styles.link}>
            {product.name}
          </Link>
        </h3>
        {product.subtitle ? <p className={styles.subtitle}>{product.subtitle}</p> : null}
        <Price product={product} className={styles.price} />
        <div className={styles.meta}>
          <Rating rating={product.rating} />
          <button
            type="button"
            className={`${styles.roundCart} only-desktop`}
            onClick={() => add(product)}
            disabled={soldOut || atLimit}
            aria-label={`${addLabel}: ${product.name}`}
            title={addLabel}
          >
            <Icon name={added ? 'check' : 'cart'} size={15} />
          </button>
        </div>
        <p className={`${styles.stock} ${soldOut ? styles.soldOut : ''} only-mobile`}>
          <span className={styles.dot} aria-hidden="true" />
          {soldOut ? 'Sold out' : 'In stock'}
        </p>
        <button
          type="button"
          className={`${styles.addPill} only-mobile`}
          onClick={() => add(product)}
          disabled={soldOut || atLimit}
          aria-label={`${addLabel}: ${product.name}`}
        >
          <Icon name={added ? 'check' : 'cart'} size={11} />
          <span>{addLabel}</span>
        </button>
      </div>
    </article>
  )
}
