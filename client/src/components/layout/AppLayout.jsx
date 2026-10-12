import { Outlet, ScrollRestoration, useMatches } from 'react-router'
import { DesktopNavbar } from './DesktopNavbar'
import { MobileTabBar } from './MobileTabBar'
import styles from './AppLayout.module.css'

/**
 * Chrome around every page. Routes opt in through `handle`:
 *   { desktopNavbar: false }  page draws its own desktop header (Home)
 *   { tabBar: true }          show the mobile bottom tab bar (top-level screens)
 */
export function AppLayout() {
  const matches = useMatches()
  const handle = Object.assign({}, ...matches.map((match) => match.handle ?? {}))
  const showNavbar = handle.desktopNavbar !== false
  const showTabBar = handle.tabBar === true

  return (
    <div className={`${styles.app} ${showTabBar ? styles.withTabBar : ''}`}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      {showNavbar ? <DesktopNavbar /> : null}
      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
      {showTabBar ? <MobileTabBar /> : null}
      <ScrollRestoration />
    </div>
  )
}
