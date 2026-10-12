import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useCatalogProducts } from '../../catalog/useCatalogProducts'
import { Icon } from '../../components/Icon'
import { Screen } from '../../components/layout/Screen'
import { ProductCard } from '../../components/product/ProductCard'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { categorySlug, discountPercent, matchesSearch } from '../../lib/product'
import { usePrefs } from '../../prefs/prefs-context'
import styles from './ShopPage.module.css'

/**
 * Product list (flowchart F3). Not a Figma frame: built from the Home cards and the app's
 * other screens. Search, categories, deals and wishlist filter the loaded catalog in the browser.
 */
export function ShopPage() {
  const [params, setParams] = useSearchParams()
  const { products, categories, isPending, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCatalogProducts()
  const { wishlist } = usePrefs()

  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const deals = params.get('deals') === '1'
  const wishlistOnly = params.get('wishlist') === '1'

  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const results = useMemo(
    () =>
      products.filter(
        (p) =>
          matchesSearch(p, q) &&
          (!category || categorySlug(p.category ?? '') === category) &&
          (!deals || discountPercent(p) > 0) &&
          (!wishlistOnly || wishlist.includes(p.id)),
      ),
    [products, q, category, deals, wishlistOnly, wishlist],
  )

  const title = wishlistOnly ? 'Wishlist' : deals ? 'Deals' : 'Shop'
  const filtered = Boolean(q || category || deals || wishlistOnly)

  return (
    <Screen title={title}>
      <form className={styles.search} role="search" onSubmit={(event) => event.preventDefault()}>
        <Icon name="search" size={18} className={styles.searchIcon} />
        <label htmlFor="shop-search" className="visually-hidden">
          Search products
        </label>
        <input
          id="shop-search"
          type="search"
          placeholder="Search products, brands and more..."
          value={q}
          onChange={(event) => update({ q: event.target.value })}
          enterKeyHint="search"
        />
      </form>

      <div className={styles.chips} role="group" aria-label="Filters">
        <button type="button" className={styles.chip} aria-pressed={!category && !deals && !wishlistOnly} onClick={() => update({ category: '', deals: '', wishlist: '' })}>
          All
        </button>
        <button type="button" className={styles.chip} aria-pressed={deals} onClick={() => update({ deals: deals ? '' : '1' })}>
          Deals
        </button>
        <button type="button" className={styles.chip} aria-pressed={wishlistOnly} onClick={() => update({ wishlist: wishlistOnly ? '' : '1' })}>
          <Icon name="heart" size={14} /> Wishlist
        </button>
        {categories.map((c) => (
          <button
            key={c.slug}
            type="button"
            className={styles.chip}
            aria-pressed={category === c.slug}
            onClick={() => update({ category: category === c.slug ? '' : c.slug })}
          >
            {c.name}
          </button>
        ))}
      </div>

      {isPending ? (
        <PageLoader label="Loading products" />
      ) : error ? (
        <ErrorState title="Couldn't load products" error={error} onRetry={() => refetch()} />
      ) : results.length === 0 ? (
        <EmptyState
          title={wishlistOnly && wishlist.length === 0 ? 'Your wishlist is empty' : 'No products match'}
          text={wishlistOnly && wishlist.length === 0 ? 'Tap the heart on any product to save it here.' : 'Try another search or clear the filters.'}
          action={
            filtered ? (
              <Button size="md" variant="secondary" onClick={() => setParams({}, { replace: true })}>
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <p className={styles.count} aria-live="polite">
            {results.length} {results.length === 1 ? 'product' : 'products'}
          </p>
          <ul className={styles.grid}>
            {results.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        </>
      )}

      {hasNextPage ? (
        <div className={styles.more}>
          <Button variant="secondary" size="md" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
            Load more products
          </Button>
        </div>
      ) : null}

      {!isPending && !error && products.length > 0 && !filtered ? (
        <p className={styles.footnote}>
          Looking for something you bought? <Link to="/orders">Track your orders</Link>
        </p>
      ) : null}
    </Screen>
  )
}
