import { categorySlug } from '../lib/product'

/** The category tiles in the desktop Home design, in that order, with their icon names. */
const KNOWN = ['Electronics', 'Fashion', 'Home & Living', 'Beauty', 'Sports', 'Toys & Kids', 'School', 'Books']
const ICONS = {
  electronics: 'electronics',
  fashion: 'fashion',
  'home-living': 'home-living',
  beauty: 'beauty',
  sports: 'sports',
  'toys-kids': 'toys-kids',
  school: 'school',
  books: 'books',
}

/**
 * Categories present in the catalog. Empty in live mode until products have a category, in
 * which case the category sections hide themselves.
 */
export function categoriesOf(products) {
  const names = [...new Set(products.map((p) => p.category).filter(Boolean))]
  names.sort((a, b) => {
    const ia = KNOWN.indexOf(a)
    const ib = KNOWN.indexOf(b)
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    return a.localeCompare(b)
  })
  return names.map((name) => {
    const slug = categorySlug(name)
    return { name, slug, icon: ICONS[slug] ?? 'items' }
  })
}
