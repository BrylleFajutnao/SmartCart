import { useNavigate } from 'react-router'
import { IconButton } from '../ui/Button'
import styles from './Screen.module.css'

/**
 * Page frame for every screen except Home.
 * Mobile: top bar (round back button, centered title, optional action) and an optional sticky
 * bottom bar for the main button. Desktop: page title under the navbar; the page shows its main
 * button inline (usually inside the summary card), so `bottomBar` is mobile only.
 *
 * back: path to go to when there is no history to go back to (e.g. opened from a link).
 * titleAs: tag for the mobile title; use "p" when the page has its own <h1> (product name).
 */
export function Screen({
  title,
  desktopTitle = title,
  titleAs: TitleTag = 'h1',
  back,
  backTone = 'soft',
  action,
  bottomBar,
  children,
  className = '',
  width = 'default',
}) {
  const navigate = useNavigate()
  const goBack = () => {
    const canGoBack = (window.history.state?.idx ?? 0) > 0
    if (canGoBack) navigate(-1)
    else navigate(back, { replace: true })
  }

  return (
    <div className={`${styles.screen} ${styles[width]} ${bottomBar ? styles.withBottomBar : ''} ${className}`}>
      <div className={`${styles.topBar} only-mobile`}>
        {back ? <IconButton icon="arrow-left" label="Back" tone={backTone} onClick={goBack} /> : <span />}
        <TitleTag className={styles.mobileTitle}>{title}</TitleTag>
        {action ?? <span />}
      </div>
      {desktopTitle ? <h1 className={`${styles.desktopTitle} only-desktop`}>{desktopTitle}</h1> : null}
      {children}
      {bottomBar ? <div className={`${styles.bottomBar} only-mobile`}>{bottomBar}</div> : null}
    </div>
  )
}
