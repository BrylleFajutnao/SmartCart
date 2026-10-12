import { Link } from 'react-router'
import { Icon } from '../Icon'
import styles from './Button.module.css'

/**
 * variant: primary (navy) | cart (navy with gold label, "Add to Cart") | danger (red outline)
 *          | secondary (outlined) | link (text only)
 * size: lg (52px, bottom bars) | md (44px) | sm (32px)
 * Pass `to` to render a router link styled as a button.
 */
export function Button({
  variant = 'primary',
  size = 'lg',
  block = false,
  icon,
  loading = false,
  to,
  className = '',
  children,
  type = 'button',
  disabled,
  ...rest
}) {
  const classes = [styles.button, styles[variant], styles[size], block ? styles.block : '', className]
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      {loading ? <span className={styles.spinner} aria-hidden="true" /> : icon ? <Icon name={icon} size={20} /> : null}
      <span>{children}</span>
    </>
  )

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {content}
      </Link>
    )
  }
  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  )
}

/** Round icon-only button (back arrow, cart shortcut). `label` is required for screen readers. */
export function IconButton({ icon, label, tone = 'soft', to, className = '', size = 40, ...rest }) {
  const classes = [styles.iconButton, styles[`icon-${tone}`], className].filter(Boolean).join(' ')
  const style = { width: size, height: size }
  if (to) {
    return (
      <Link to={to} className={classes} style={style} aria-label={label} {...rest}>
        <Icon name={icon} size={22} />
      </Link>
    )
  }
  return (
    <button type="button" className={classes} style={style} aria-label={label} {...rest}>
      <Icon name={icon} size={22} />
    </button>
  )
}
