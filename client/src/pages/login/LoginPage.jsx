import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { authErrorMessage } from '../../auth/authErrors'
import { Screen } from '../../components/layout/Screen'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Note } from '../../components/ui/Note'
import { PageLoader } from '../../components/ui/States'
import { API_MODE } from '../../lib/config'
import { safeNext } from '../../lib/navigation'
import styles from './LoginPage.module.css'
import logo from '../../assets/smartcartLOGO.png'

/**
 * Sign in / create account (flowchart F2, Firebase Auth). The Figma "Login Page" frame is
 * empty, so this follows the other screens: white page and beige fields on mobile, a card on
 * the linen background on desktop.
 */
export function LoginPage({ mode }) {
  const signup = mode === 'signup'
  const { status, signIn, signUp, resetPassword } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), '/')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)

  if (status === 'loading') return <PageLoader label="Checking your sign-in" />
  if (status === 'signedIn' && !busy) return <Navigate to={next} replace />

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }))
  const otherMode = `${signup ? '/login' : '/signup'}${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`

  const submit = async (event) => {
    event.preventDefault()
    setError(null)
    setInfo(null)
    setBusy(true)
    try {
      if (signup) await signUp({ name: form.name, email: form.email, password: form.password })
      else await signIn(form.email, form.password)
      navigate(next, { replace: true })
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const forgot = async () => {
    setError(null)
    setInfo(null)
    if (!form.email.trim()) {
      setError('Enter your email first, then tap “Forgot password?” again.')
      return
    }
    try {
      await resetPassword(form.email)
      setInfo(`If ${form.email.trim()} has an account, a reset link is on its way.`)
    } catch (err) {
      setError(authErrorMessage(err))
    }
  }

  return (
    <Screen title={signup ? 'Create account' : 'Sign in'} titleAs="p" back="/" desktopTitle={false} width="narrow">
      <div className={styles.card}>
        <p className={styles.brand}>
          <img src={logo} alt="" className={styles.brandImg} />
          Smartcart
        </p>
        <h1 className={styles.title}>{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p className={styles.sub}>
          {signup ? 'Shop faster and track every order.' : 'Sign in to check out and track your orders.'}
        </p>

        {API_MODE === 'mock' ? (
          <Note tone="info" className={styles.mock}>
            Mock mode: {signup ? 'any email and a 6+ character password work.' : 'create an account first, or use one you made here.'}
          </Note>
        ) : null}

        <form className={styles.form} onSubmit={submit} noValidate>
          {signup ? <Field label="Full name" name="name" autoComplete="name" value={form.name} onChange={set('name')} /> : null}
          <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} required />
          <div className={styles.passwordField}>
            <Field
              label="Password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={form.password}
              onChange={set('password')}
              hint={signup ? 'At least 6 characters.' : undefined}
              required
            />
            <button
              type="button"
              className={styles.show}
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {!signup ? (
            <button type="button" className={styles.forgot} onClick={forgot}>
              Forgot password?
            </button>
          ) : null}

          {error ? (
            <Note tone="danger" role="alert">
              {error}
            </Note>
          ) : null}
          {info ? (
            <Note tone="success" role="status">
              {info}
            </Note>
          ) : null}

          <Button type="submit" block loading={busy}>
            {signup ? 'Create account' : 'Sign in'}
          </Button>
        </form>

        <p className={styles.switch}>
          {signup ? 'Already have an account?' : 'New to Smartcart?'} <Link to={otherMode}>{signup ? 'Sign in' : 'Create an account'}</Link>
        </p>
      </div>
    </Screen>
  )
}
