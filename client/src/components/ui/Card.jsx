import { useId } from 'react'
import styles from './Card.module.css'

/** Outlined panel used on every screen ("Order Total", "Customer Information", ...). */
export function Card({ title, action, as: Tag = 'section', className = '', children, ...rest }) {
  const titleId = useId()
  return (
    <Tag className={`${styles.card} ${className}`} aria-labelledby={title ? titleId : undefined} {...rest}>
      {title ? (
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </Tag>
  )
}

/** Label / value lines inside a card (Subtotal ... ₱6,295.00). */
export function Rows({ children, className = '' }) {
  return <dl className={`${styles.rows} ${className}`}>{children}</dl>
}

/**
 * tone: default | success (discounts, green) ; total: bigger value for the final line.
 * `value` may be a node (e.g. a status pill).
 */
export function Row({ label, value, tone = 'default', total = false, strong = false, className = '' }) {
  const rowClass = [styles.row, total ? styles.total : '', className].join(' ')
  const valueClass = [styles.value, styles[tone], strong ? styles.strong : ''].join(' ')
  return (
    <div className={rowClass}>
      <dt className={styles.label}>{label}</dt>
      <dd className={valueClass}>{value}</dd>
    </div>
  )
}
