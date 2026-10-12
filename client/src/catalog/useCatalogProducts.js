import { useMemo } from 'react'
import { useCatalog } from '../api/queries'
import { categoriesOf } from './categories'

/** The loaded catalog as a flat list, plus its categories. */
export function useCatalogProducts() {
  const query = useCatalog()
  const products = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
  const categories = useMemo(() => categoriesOf(products), [products])
  return { ...query, products, categories }
}
