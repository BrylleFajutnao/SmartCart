import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import styles from './HomePage.module.css'

/** Desktop "All Categories" button with its drop-down list. */
export function CategoryMenu({ categories }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={styles.dCategoryMenu} ref={root}>
      <button
        type="button"
        className={styles.dAllCategories}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="menu" size={24} />
        All Categories
      </button>
      {open ? (
        <ul id={listId} className={styles.dCategoryList}>
          <li>
            <Link to="/shop" onClick={() => setOpen(false)}>
              All products
            </Link>
          </li>
          {categories.map((category) => (
            <li key={category.slug}>
              <Link to={`/shop?category=${category.slug}`} onClick={() => setOpen(false)}>
                <Icon name={category.icon} size={18} />
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
