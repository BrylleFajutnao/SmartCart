import { useId, useState } from 'react'
import { useSubscribe } from '../../api/queries'
import { isMissingEndpoint } from '../../api/errors'
import { Icon } from '../../components/Icon'
import styles from './HomePage.module.css'

/** "Stay in the Loop" panel. Live API has no newsletter endpoint yet; the form says so. */
export function Newsletter() {
  const [email, setEmail] = useState('')
  const subscribe = useSubscribe()
  const inputId = useId()
  const messageId = useId()

  let message = null
  if (subscribe.isSuccess) message = 'You’re on the list. Watch your inbox for deals.'
  else if (subscribe.error) {
    message = isMissingEndpoint(subscribe.error)
      ? 'Newsletter sign-up isn’t available yet.'
      : subscribe.error.message
  }

  return (
    <section className={styles.dNewsletter} aria-labelledby={`${inputId}-title`}>
      <span className={styles.dMailCircle} aria-hidden="true">
        <Icon name="mail" size={56} strokeWidth={1.5} />
      </span>
      <div className={styles.dNewsletterText}>
        <h2 id={`${inputId}-title`} className={styles.dNewsletterTitle}>
          Stay in the Loop
        </h2>
        <p>Get exclusive deals, new arrivals and style inspiration straight to your inbox.</p>
      </div>
      <div className={styles.dNewsletterForm}>
        <form
          className={styles.dSubscribe}
          onSubmit={(event) => {
            event.preventDefault()
            subscribe.mutate(email.trim())
          }}
        >
          <label htmlFor={inputId} className="visually-hidden">
            Email address
          </label>
          <input
            id={inputId}
            type="email"
            required
            autoComplete="email"
            placeholder="Enter your email address"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-describedby={message ? messageId : undefined}
          />
          <button type="submit" disabled={subscribe.isPending}>
            {subscribe.isPending ? 'Subscribing…' : 'Subscribe'}
          </button>
        </form>
        {message ? (
          <p id={messageId} className={styles.dNewsletterMessage} role="status">
            {message}
          </p>
        ) : (
          <p className={styles.dPrivacy}>
            <Icon name="shield" size={14} />
            We respect your privacy. Unsubscribe anytime.
          </p>
        )}
      </div>
    </section>
  )
}
