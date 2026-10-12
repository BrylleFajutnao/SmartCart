/** "-20%" when the product has a higher compare-at price (design field, mock data only for now). */
export function discountPercent(product) {
  if (!product.compareAtCents || product.compareAtCents <= product.priceCents) return 0
  return Math.round((1 - product.priceCents / product.compareAtCents) * 100)
}

/** Simple, accent-insensitive search over the fields people type. */
export function matchesSearch(product, query) {
  const q = normalize(query)
  if (!q) return true
  const haystack = normalize([product.name, product.subtitle, product.category, product.sku].filter(Boolean).join(' '))
  return q.split(/\s+/).every((word) => haystack.includes(word))
}

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
}

/** URL-friendly id for a category name ("Home & Living" -> "home-living"). */
export function categorySlug(name) {
  return normalize(name)
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
