import { Icon } from '../Icon'
import styles from './QuantityStepper.module.css'

/**
 * − 1 + control. size "compact" for cart lines, "large" for the product page.
 * `max` is the stock currently available (the + button stops there).
 */
export function QuantityStepper({ value, onChange, min = 1, max = Infinity, size = 'compact', label = 'Quantity', disabled }) {
  const canDecrease = !disabled && value > min
  const canIncrease = !disabled && value < max
  return (
    <div className={`${styles.stepper} ${styles[size]}`} role="group" aria-label={label}>
      <button
        type="button"
        className={`${styles.step} ${styles.minus}`}
        onClick={() => onChange(value - 1)}
        disabled={!canDecrease}
        aria-label={`Decrease ${label.toLowerCase()}`}
      >
        <Icon name="minus" size={size === 'large' ? 18 : 14} strokeWidth={2.5} />
      </button>
      <output className={styles.value} aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className={`${styles.step} ${styles.plus}`}
        onClick={() => onChange(value + 1)}
        disabled={!canIncrease}
        aria-label={`Increase ${label.toLowerCase()}`}
      >
        <Icon name="plus" size={size === 'large' ? 18 : 14} strokeWidth={2.5} />
      </button>
    </div>
  )
}
