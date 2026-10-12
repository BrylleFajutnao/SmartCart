import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '../../api/queries'
import { useAuth } from '../../auth/auth-context'
import { Screen } from '../../components/layout/Screen'
import { Button } from '../../components/ui/Button'
import { Card, Row, Rows } from '../../components/ui/Card'
import { Pill } from '../../components/ui/Pill'
import { Toggle } from '../../components/ui/Toggle'
import { features } from '../../lib/features'
import { usePrefs } from '../../prefs/prefs-context'
import styles from './ProfilePage.module.css'

const VIP_LABEL = { silver: 'Silver member', gold: 'Gold member', platinum: 'Platinum member' }

export function ProfilePage() {
  const { user, signOut } = useAuth()
  const me = useMe()
  const prefs = usePrefs()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)

  const profile = me.data
  const saved = prefs.savedDetails(user.uid)
  const name = profile?.displayName || user.displayName || saved?.fullName || 'SmartCart shopper'
  const email = profile?.email || user.email || ''
  const initial = name.trim().charAt(0).toUpperCase()
  const vip = profile?.vipActive ? VIP_LABEL[profile.vipTier] : null

  const logout = async () => {
    setSigningOut(true)
    try {
      await signOut()
      queryClient.removeQueries({ queryKey: ['orders'] })
      navigate('/', { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  const logoutButton = (
    <Button variant="danger" block onClick={logout} loading={signingOut}>
      Logout
    </Button>
  )

  const notifications = (
    <div className={styles.toggleRow}>
      <span id="notif-label">Order notifications</span>
      <Toggle checked={prefs.orderNotifications} onChange={prefs.setOrderNotifications} label="Order notifications" />
    </div>
  )
  const darkMode = (
    <div className={styles.toggleRow}>
      <span>Dark mode</span>
      <Toggle checked={prefs.theme === 'dark'} onChange={(on) => prefs.setTheme(on ? 'dark' : 'light')} label="Dark mode" />
    </div>
  )
  const savedAddress = <Row label="Saved address" value={saved?.address || 'Not saved yet'} strong />
  const paymentMethod = <Row label="Payment method" value={features.payments ? 'Stripe (test card)' : 'Not set up'} strong />

  return (
    <Screen title="Profile" desktopTitle="My Account">
      <div className={styles.columns}>
        <div className={styles.left}>
          <Card className={styles.userCard} aria-label="User Information">
            <h2 className={`${styles.cardTitle} only-desktop`}>User Information</h2>
            <div className={styles.user}>
              <span className={styles.avatar} aria-hidden="true">
                {initial}
              </span>
              <p className={styles.name}>{name}</p>
              <p className={styles.email}>{email}</p>
              {vip ? <Pill tone="gold">{vip}</Pill> : null}
              {profile && profile.role !== 'customer' ? <Pill tone="navy">{profile.role === 'admin' ? 'Admin' : 'Staff'}</Pill> : null}
            </div>
          </Card>
          <div className="only-desktop">{logoutButton}</div>
        </div>

        <Card title="Account Settings" className={styles.settings}>
          {/* Mobile order follows the mobile frame; desktop shows the full details list. */}
          <div className="only-mobile">
            <div className={styles.stack}>
              {notifications}
              {darkMode}
              <Rows>
                {savedAddress}
                {paymentMethod}
              </Rows>
            </div>
          </div>
          <div className="only-desktop">
            <div className={styles.stack}>
              <Rows>
                <Row label="Full name" value={name} strong />
                <Row label="Email" value={email || '-'} strong />
                <Row label="Phone" value={saved?.phone || 'Not saved yet'} strong />
                {savedAddress}
                {paymentMethod}
              </Rows>
              {notifications}
              {darkMode}
            </div>
          </div>
        </Card>
      </div>

      <div className={`${styles.mobileLogout} only-mobile`}>{logoutButton}</div>
    </Screen>
  )
}
