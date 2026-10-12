import { NavLink } from 'react-router'
import { useCart } from '../../cart/cart-context'
import { Icon } from '../Icon'
import styles from './MobileTabBar.module.css'

const TABS = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/shop', label: 'Shop', icon: 'items' },
  { to: '/cart', label: 'Cart', icon: 'cart' },
  { to: '/orders', label: 'Orders', icon: 'clipboard' },
  { to: '/profile', label: 'Profile', icon: 'profile' },
]

/**
 * Bottom navigation on mobile top-level screens. The design has two versions (icons on Home,
 * dot + label on My Orders); this combines them: icon, label, and the navy active state.
 */
export function MobileTabBar() {
  const { count } = useCart()
  return (
    <nav className={`${styles.bar} only-mobile`} aria-label="Main">
      <ul className={styles.list}>
        {TABS.map((tab) => (
          <li key={tab.to}>
            <NavLink to={tab.to} end={tab.end} className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ''}`}>
              <span className={styles.iconWrap}>
                <Icon name={tab.icon} size={24} />
                {tab.to === '/cart' && count > 0 ? (
                  <span className={styles.badge} aria-hidden="true">
                    {count > 99 ? '99+' : count}
                  </span>
                ) : null}
              </span>
              <span className={styles.label}>
                {tab.label}
                {tab.to === '/cart' && count > 0 ? <span className="visually-hidden">, {count} items</span> : null}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
