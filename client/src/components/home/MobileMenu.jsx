import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { Icon } from '../Icon'
import styles from './MobileMenu.module.css'

/** Slide-in menu behind the mobile hamburger (native <dialog>: focus trap and Esc for free). */
export function MobileMenu({ open, onClose, categories }) {
  const dialog = useRef(null)
  const { status } = useAuth()

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal?.()
    if (!open && el.open) el.close?.()
  }, [open])

  const link = (to, label) => (
    <li>
      <Link to={to} className={styles.link} onClick={onClose}>
        {label}
      </Link>
    </li>
  )

  return (
    <dialog
      ref={dialog}
      className={styles.menu}
      aria-label="Menu"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className={styles.panel}>
        <div className={styles.head}>
          <span className={styles.brand}>Smartcart</span>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close menu">
            <Icon name="close" size={22} />
          </button>
        </div>
        <nav aria-label="Menu">
          <ul className={styles.list}>
            {link('/shop', 'Shop all')}
            {link('/shop?deals=1', 'Deals')}
            {link('/shop?wishlist=1', 'Wishlist')}
            {link('/orders', 'Track orders')}
            {status === 'signedIn' ? link('/profile', 'Profile') : link('/login', 'Sign in')}
          </ul>
          {categories.length > 0 ? (
            <>
              <h2 className={styles.heading}>Categories</h2>
              <ul className={styles.list}>
                {categories.map((category) => (
                  <li key={category.slug}>
                    <Link to={`/shop?category=${category.slug}`} className={styles.link} onClick={onClose}>
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </nav>
      </div>
    </dialog>
  )
}
