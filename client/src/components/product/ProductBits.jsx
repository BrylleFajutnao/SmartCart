import { useEffect, useState } from 'react'
import { formatMoney } from '../../lib/money'
import { discountPercent } from '../../lib/product'
import { Icon } from '../Icon'
import styles from './ProductBits.module.css'

/**
 * Photos in public/images/products, matched by SKU because product ids differ between the
 * MySQL seed and mock mode. Products without an entry (or an imageUrl) show the placeholder.
 */
const IMAGE_BY_SKU = {
  'SC-TOTE-LTD': 1,
  'SC-BOOK-NOVEL': 2,
  'SC-NOTE-SET': 3,
  'SC-BLOCKS-500': 4,
  'SC-YOGA-MAT': 5,
  'SC-SERUM-C': 6,
  'SC-LAMP-DESK': 7,
  'SC-WATCH-S2': 8,
  'SC-BOTTLE-750': 9,
  'SC-BACKPACK': 10,
  'SC-OVERSHIRT': 11,
  'SC-SNEAKER-01': 12,
  'SC-ANC-HEADPHONES': 13,
  'SC-EARBUDS-01': 14,
}

const photoFor = (product) =>
  product.imageUrl || (IMAGE_BY_SKU[product.sku] ? `/images/products/${IMAGE_BY_SKU[product.sku]}.jpg` : null)

/** Product photo, or the design's placeholder when there's no image. */
export function ProductImage({ product, variant = 'card', className = '' }) {
  const src = photoFor(product)
  // Remember which photo failed, so a different product's photo gets its own try.
  const [failedSrc, setFailedSrc] = useState(null)
  const failed = failedSrc === src

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={product.name}
        loading={variant === 'detail' ? 'eager' : 'lazy'}
        onError={() => setFailedSrc(src)}
        className={`${styles.photo} ${className}`}
      />
    )
  }

  return (
    <div className={`${styles.placeholder} ${styles[`placeholder-${variant}`]} ${className}`} aria-hidden="true">
      {variant === 'line' ? (
        <span className={styles.imgLabel}>IMG</span>
      ) : (
        <Icon name="image" size={variant === 'detail' ? 72 : 44} strokeWidth={1} className={variant === 'detail' ? 'only-mobile' : ''} />
      )}
      {variant === 'detail' ? <span className={styles.detailLabel}>Product image</span> : null}
    </div>
  )
}

export function DiscountBadge({ product, tone = 'gold', className = '' }) {
  const percent = discountPercent(product)
  if (!percent) return null
  return (
    <span className={`${styles.badge} ${styles[`badge-${tone}`]} ${className}`}>
      <span className="visually-hidden">Save </span>-{percent}%
    </span>
  )
}

/** Product page shows whole pesos (₱3,199), cards show centavos (₱6,295.00), as in the design. */
const money = (cents, currency, size) => {
  const text = formatMoney(cents, currency)
  return size === 'detail' && cents % 100 === 0 ? text.replace(/\.00$/, '') : text
}

/** Sale price with the original price struck through. */
export function Price({ product, size = 'card', className = '' }) {
  const sale = product.compareAtCents && product.compareAtCents > product.priceCents
  return (
    <p className={`${styles.price} ${styles[`price-${size}`]} ${className}`}>
      <span className={styles.now}>
        {sale ? <span className="visually-hidden">Now </span> : null}
        {money(product.priceCents, product.currency, size)}
      </span>
      {sale ? (
        <s className={styles.was}>
          <span className="visually-hidden">Was </span>
          {money(product.compareAtCents, product.currency, size)}
        </s>
      ) : null}
    </p>
  )
}

export function Rating({ rating, className = '' }) {
  if (!rating) return null
  return (
    <p className={`${styles.rating} ${className}`}>
      <Icon name="star" size={12} fill="currentColor" strokeWidth={0} className={styles.star} />
      <span>
        {rating.average.toFixed(1)} <span className={styles.count}>({rating.count})</span>
        <span className="visually-hidden"> reviews</span>
      </span>
    </p>
  )
}

/** "12 in stock" chip (product page). */
export function StockChip({ available, className = '' }) {
  const text = available <= 0 ? 'Out of stock' : `${available} in stock`
  return (
    <p className={`${styles.stock} ${available <= 0 ? styles.out : ''} ${className}`} role="status">
      <span className={styles.dot} aria-hidden="true" />
      {text}
    </p>
  )
}

function remaining(endsAt) {
  return Math.max(0, Date.parse(endsAt) - Date.now())
}

const pad = (n) => String(n).padStart(2, '0')

/** "Ends in 02:15:30" sale timer. */
export function Countdown({ endsAt, className = '' }) {
  const [ms, setMs] = useState(() => remaining(endsAt))
  useEffect(() => {
    const timer = setInterval(() => setMs(remaining(endsAt)), 1000)
    return () => clearInterval(timer)
  }, [endsAt])
  if (ms <= 0) return null
  const total = Math.floor(ms / 1000)
  const text = `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
  return (
    <span className={`${styles.deal} ${className}`}>
      Ends in <time dateTime={new Date(endsAt).toISOString()}>{text}</time>
    </span>
  )
}
