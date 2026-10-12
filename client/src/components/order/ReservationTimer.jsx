import { useEffect, useState } from 'react'

const pad = (n) => String(n).padStart(2, '0')

/** "14:59" left on an unpaid order's stock hold (orders.reservation_expires_at). */
export function ReservationTimer({ expiresAt, onExpire, className = '' }) {
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(expiresAt) - Date.now()))

  useEffect(() => {
    const timer = setInterval(() => {
      const ms = Math.max(0, Date.parse(expiresAt) - Date.now())
      setLeft(ms)
      if (ms === 0) {
        clearInterval(timer)
        onExpire?.()
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [expiresAt, onExpire])

  const total = Math.ceil(left / 1000)
  return (
    <span className={className}>
      <time dateTime={`PT${total}S`}>
        {pad(Math.floor(total / 60))}:{pad(total % 60)}
      </time>
    </span>
  )
}
