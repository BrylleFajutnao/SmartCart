import styles from './Note.module.css'

/**
 * One-line banner ("Bulk discount applied ...", "Stripe Sandbox (test mode) ...").
 * tone: tint (beige) | info (light blue) | success | danger
 */
export function Note({ tone = 'tint', children, className = '', role }) {
  return (
    <p className={`${styles.note} ${styles[tone]} ${className}`} role={role}>
      {children}
    </p>
  )
}
