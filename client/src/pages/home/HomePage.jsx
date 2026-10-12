import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { useCart } from '../../cart/cart-context'
import { useCatalogProducts } from '../../catalog/useCatalogProducts'
import { Icon } from '../../components/Icon'
import { Carousel } from '../../components/home/Carousel'
import { MobileMenu } from '../../components/home/MobileMenu'
import { ProductCard } from '../../components/product/ProductCard'
import { ErrorState, PageLoader } from '../../components/ui/States'
import { firstName } from '../../orders/format'
import { CategoryMenu } from './CategoryMenu'
import { Newsletter } from './Newsletter'
import styles from './HomePage.module.css'

const SLIDES = [
  {
    id: 'sale',
    eyebrow: 'Summer Sale',
    title: 'Up to 40% off',
    text: 'Electronics, fashion and more, while stocks last.',
    to: '/shop?deals=1',
    badge: true,
  },
  {
    id: 'express',
    eyebrow: 'Express delivery',
    title: 'Get it within 24 hours',
    text: 'Choose Express at checkout and your order jumps the queue.',
    to: '/shop',
  },
  {
    id: 'new',
    eyebrow: 'New arrivals',
    title: 'Fresh picks every week',
    text: 'Gadgets, home and beauty favourites, just in.',
    to: '/shop',
  },
]

const PROMOS = [
  { id: 'deals', title: 'Deals of the week', text: 'Marked-down favourites', to: '/shop?deals=1' },
  { id: 'wishlist', title: 'Your wishlist', text: 'Everything you saved with ♥', to: '/shop?wishlist=1' },
  { id: 'track', title: 'Track your orders', text: 'See where each order is', to: '/orders' },
]

function SearchForm({ className, inputClassName, buttonClassName, placeholder, iconSize }) {
  const navigate = useNavigate()
  const inputId = useId()
  const [query, setQuery] = useState('')
  return (
    <form
      role="search"
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        navigate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop')
      }}
    >
      <label className="visually-hidden" htmlFor={inputId}>
        Search products
      </label>
      <input
        id={inputId}
        type="search"
        className={inputClassName}
        placeholder={placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        enterKeyHint="search"
      />
      <button type="submit" className={buttonClassName} aria-label="Search">
        <Icon name="search" size={iconSize} />
      </button>
    </form>
  )
}

function SaleBadge() {
  return (
    <div className={styles.saleBadge} aria-hidden="true">
      <span className={styles.saleSummer}>SUMMER</span>
      <span className={styles.saleSale}>SALE</span>
      <span className={styles.saleUpTo}>UP TO</span>
      <span className={styles.salePercent}>40%</span>
      <span className={styles.saleOff}>OFF</span>
    </div>
  )
}

function slidesFor(variant) {
  return SLIDES.map((slide) => ({
    id: slide.id,
    content: (
      <div className={`${styles.slide} ${styles[`slide-${variant}`]}`}>
        <div className={styles.slideText}>
          <p className={styles.eyebrow}>{slide.eyebrow}</p>
          <h2 className={styles.slideTitle}>{slide.title}</h2>
          <p className={styles.slideBody}>{slide.text}</p>
          <Link to={slide.to} className={styles.shopNow}>
            Shop now <Icon name="arrow-right" size={variant === 'desktop' ? 22 : 16} />
          </Link>
        </div>
        {variant === 'desktop' && slide.badge ? <SaleBadge /> : null}
      </div>
    ),
  }))
}

export function HomePage() {
  const { status, user } = useAuth()
  const { count } = useCart()
  const { products, categories, isPending, error, refetch } = useCatalogProducts()
  const [menuOpen, setMenuOpen] = useState(false)
  const name = status === 'signedIn' ? firstName(user.displayName, user.email?.split('@')[0]) : null
  const initial = (user?.displayName || user?.email || '?').trim().charAt(0).toUpperCase()

  const catalog = isPending ? (
    <PageLoader label="Loading products" />
  ) : error ? (
    <ErrorState title="Couldn't load products" error={error} onRetry={() => refetch()} />
  ) : null

  return (
    <div className={styles.home}>
      {/* ---------------------------------------------------------------- mobile */}
      <div className="only-mobile">
        <header className={styles.mHeader}>
          <div className={styles.mTopRow}>
            <button type="button" className={styles.mIconButton} onClick={() => setMenuOpen(true)} aria-label="Open menu">
              <Icon name="menu" size={28} strokeWidth={2} />
            </button>
            <SearchForm
              className={styles.mSearch}
              inputClassName={styles.mSearchInput}
              buttonClassName={styles.mSearchButton}
              placeholder="Search Product..."
              iconSize={14}
            />
            <Link to="/orders" className={styles.mIconButton} aria-label="Order updates">
              <Icon name="bell" size={24} />
            </Link>
            <Link to={status === 'signedIn' ? '/profile' : '/login'} className={styles.mAvatar} aria-label={status === 'signedIn' ? 'Profile' : 'Sign in'}>
              {status === 'signedIn' ? initial : <Icon name="user" size={16} />}
            </Link>
          </div>
          <p className={styles.mGreeting}>Hello, {name ?? 'there'}!</p>
          <Carousel slides={slidesFor('mobile')} label="Promotions" className={styles.mCarousel} />
        </header>

        {categories.length > 0 ? (
          <section className={styles.mSection} aria-labelledby="m-categories">
            <div className={styles.mSectionHead}>
              <h2 id="m-categories" className={styles.mSectionTitle}>
                Categories
              </h2>
              <Link to="/shop" className={styles.mViewAll}>
                View all
              </Link>
            </div>
            <ul className={styles.mCategories}>
              {categories.map((category) => (
                <li key={category.slug}>
                  <Link to={`/shop?category=${category.slug}`} className={styles.mCategory}>
                    <span className={styles.mCategoryTile}>
                      <Icon name={category.icon} size={26} />
                    </span>
                    <span className={styles.mCategoryName}>{category.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className={styles.mSection} aria-labelledby="m-featured">
          <h2 id="m-featured" className={styles.mSectionTitle}>
            Featured Products
          </h2>
          {catalog ?? (
            <ul className={styles.mGrid}>
              {products.slice(0, 6).map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} categories={categories} />
      </div>

      {/* ---------------------------------------------------------------- desktop */}
      <div className="only-desktop">
        <p className={styles.dStrip}>Free Standard delivery on every order · Express delivery within 24 hours</p>
        <div className={styles.dContainer}>
          <header className={styles.dHeader}>
            <Link to="/" className={styles.dLogo} aria-label="Smartcart home">
              SMART
              <br />
              CART
            </Link>
            <SearchForm
              className={styles.dSearch}
              inputClassName={styles.dSearchInput}
              buttonClassName={styles.dSearchButton}
              placeholder="Search products, brands and more..."
              iconSize={24}
            />
            <nav className={styles.dIcons} aria-label="Account">
              <Link to="/shop?wishlist=1" className={styles.dIconLink}>
                <Icon name="heart" size={28} />
                <span>Wishlist</span>
              </Link>
              <Link to={status === 'signedIn' ? '/profile' : '/login'} className={styles.dIconLink}>
                <Icon name="user" size={28} />
                <span>{status === 'signedIn' ? 'Account' : 'Sign in'}</span>
              </Link>
              <Link to="/cart" className={styles.dIconLink}>
                <span className={styles.dCartIcon}>
                  <Icon name="cart" size={28} />
                  {count > 0 ? (
                    <span className={styles.dBadge} aria-hidden="true">
                      {count}
                    </span>
                  ) : null}
                </span>
                <span>
                  Cart{count > 0 ? <span className="visually-hidden">, {count} items</span> : null}
                </span>
              </Link>
            </nav>
          </header>

          <nav className={styles.dNav} aria-label="Shop">
            <CategoryMenu categories={categories} />
            <Link to="/shop">Shop</Link>
            <Link to="/shop?deals=1">Deals</Link>
            <Link to="/shop">Brands</Link>
            <Link to="/orders">Track Orders</Link>
          </nav>

          <Carousel slides={slidesFor('desktop')} label="Promotions" className={styles.dCarousel} />

          {categories.length > 0 ? (
            <section className={styles.dSection} aria-labelledby="d-categories">
              <h2 id="d-categories" className={styles.dSerifTitle}>
                Categories
              </h2>
              <ul className={styles.dCategories}>
                {categories.map((category) => (
                  <li key={category.slug}>
                    <Link to={`/shop?category=${category.slug}`} className={styles.dCategory}>
                      <span className={styles.dCategoryTile}>
                        <Icon name={category.icon} size={34} />
                      </span>
                      <span>{category.name}</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link to="/shop" className={styles.dCategory}>
                    <span className={styles.dCategoryTile}>
                      <Icon name="items" size={34} />
                    </span>
                    <span>View All</span>
                  </Link>
                </li>
              </ul>
            </section>
          ) : null}

          <section className={styles.dPicks} aria-labelledby="d-picks">
            <div className={styles.dPicksHead}>
              <h2 id="d-picks" className={styles.dSerifTitle}>
                Top Picks For You
              </h2>
              <Link to="/shop" className={styles.dSeeAll}>
                See All Details <Icon name="arrow-right" size={24} />
              </Link>
            </div>
            {catalog ?? (
              <ul className={styles.dGrid}>
                {products.slice(0, 7).map((product) => (
                  <li key={product.id}>
                    <ProductCard product={product} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ul className={styles.dPromos}>
            {PROMOS.map((promo) => (
              <li key={promo.id}>
                <Link to={promo.to} className={styles.dPromo}>
                  <span className={styles.dPromoTitle}>{promo.title}</span>
                  <span className={styles.dPromoText}>{promo.text}</span>
                </Link>
              </li>
            ))}
          </ul>

          <Newsletter />
        </div>
      </div>
    </div>
  )
}
