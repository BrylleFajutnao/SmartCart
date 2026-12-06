import { Link, NavLink, useLocation } from 'react-router'
import { useCart } from '../../cart/cart-context'
import logo from '../../assets/smartcartLOGO.png'
import styles from './DesktopNavbar.module.css'

const linkClass = ({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`

/** Navy bar on every desktop screen except Home ("Smartcart  Shop  Cart  My Orders  Profile"). */
export function DesktopNavbar() {
  const { count } = useCart()
  const { pathname } = useLocation()
  // Product pages belong to the Shop section (the design highlights Shop there).
  const shopClass = ({ isActive }) => linkClass({ isActive: isActive || pathname.startsWith('/products/') })
  return (
    <header className={`${styles.navbar} only-desktop`}>
      <div className={styles.inner}>
        <Link to="/" className={styles.logo}>
          <img src={logo} alt="" className={styles.logoImg} />
          Smartcart
        </Link>
        <nav aria-label="Main">
          <ul className={styles.links}>
            <li>
              <NavLink to="/shop" className={shopClass}>
                Shop
              </NavLink>
            </li>
            <li>
              <NavLink to="/cart" className={linkClass}>
                Cart
                {count > 0 ? (
                  <>
                    <span className={styles.badge} aria-hidden="true">
                      {count}
                    </span>
                    <span className="visually-hidden">, {count} items</span>
                  </>
                ) : null}
              </NavLink>
            </li>
            <li>
              <NavLink to="/orders" className={linkClass}>
                My Orders
              </NavLink>
            </li>
            <li>
              <NavLink to="/profile" className={linkClass}>
                Profile
              </NavLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  )
}
