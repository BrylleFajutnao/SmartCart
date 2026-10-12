import styles from './Pill.module.css'

/** Small status label. tone: navy | gold | green | beige | info | red | outline */
export function Pill({ tone = 'beige', children, className = '' }) {
  return <span className={`${styles.pill} ${styles[tone]} ${className}`}>{children}</span>
}
