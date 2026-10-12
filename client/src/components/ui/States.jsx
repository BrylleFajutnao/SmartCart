import { Button } from './Button'
import styles from './States.module.css'

export function Spinner({ label = 'Loading' }) {
  return (
    <span className={styles.spinner} role="status">
      <span className="visually-hidden">{label}</span>
    </span>
  )
}

/** Centered spinner while a page's data loads. */
export function PageLoader({ label = 'Loading' }) {
  return (
    <div className={styles.center}>
      <Spinner label={label} />
    </div>
  )
}

/** Something failed: say what, and offer a retry when there is one. */
export function ErrorState({ title = 'Something went wrong', error, onRetry }) {
  return (
    <div className={styles.state} role="alert">
      <h2 className={styles.title}>{title}</h2>
      {error?.message ? <p className={styles.text}>{error.message}</p> : null}
      {onRetry ? (
        <Button size="md" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

/** Nothing to show yet (empty cart, no orders). */
export function EmptyState({ title, text, action }) {
  return (
    <div className={styles.state}>
      <h2 className={styles.title}>{title}</h2>
      {text ? <p className={styles.text}>{text}</p> : null}
      {action}
    </div>
  )
}
