import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './Carousel.module.css'

/**
 * Swipeable banner with dots (Home). Advances every few seconds unless the user is pointing at
 * it, focused inside it, the tab is hidden, or they asked for reduced motion.
 */
export function Carousel({ slides, label, intervalMs = 6000, className = '', slideClassName = '' }) {
  const track = useRef(null)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const goTo = useCallback((next) => {
    const el = track.current
    if (!el) return
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }, [])

  const onScroll = () => {
    const el = track.current
    if (el && el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (paused || reduced || slides.length < 2) return undefined
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') goTo((index + 1) % slides.length)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [paused, index, slides.length, intervalMs, goTo])

  return (
    <section
      className={`${styles.carousel} ${className}`}
      aria-roledescription="carousel"
      aria-label={label}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div ref={track} className={styles.track} onScroll={onScroll}>
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className={`${styles.slide} ${slideClassName}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            aria-hidden={i !== index}
            inert={i !== index ? true : undefined}
          >
            {slide.content}
          </div>
        ))}
      </div>
      <div className={styles.dots}>
        {slides.map((slide, i) => (
          <button
            key={slide.id}
            type="button"
            className={`${styles.dot} ${i === index ? styles.current : ''}`}
            aria-label={`Show slide ${i + 1}`}
            aria-current={i === index ? 'true' : undefined}
            onClick={() => goTo(i)}
          />
        ))}
      </div>
    </section>
  )
}
