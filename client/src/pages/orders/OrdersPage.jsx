import { Link, useNavigate, useSearchParams } from 'react-router'
import { useOrders } from '../../api/queries'
import { Screen } from '../../components/layout/Screen'
import { StatusPill } from '../../components/order/OrderParts'
import { Button } from '../../components/ui/Button'
import { Note } from '../../components/ui/Note'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { formatMoney } from '../../lib/money'
import { ORDER_TABS, deliveryInfo, itemsSummary, orderNumber, orderStatus, placedLabel } from '../../orders/format'
import styles from './OrdersPage.module.css'

const total = (order) => formatMoney(order.totalCents, order.currency).replace(/\.00$/, '')

/** "Switch tabs to see Pending, Completed and Cancelled orders." for whichever tab is open. */
function otherTabsHint(current) {
  const names = ORDER_TABS.filter((t) => t.id !== current).map((t) => (t.id === 'closed' ? 'Cancelled' : t.label))
  return `Switch tabs to see ${names.slice(0, -1).join(', ')} and ${names.at(-1)} orders.`
}

function meta(order) {
  const delivery = deliveryInfo(order)
  return [placedLabel(order.createdAt), delivery ? `${delivery.priority === 'High' ? 'High' : 'Normal'} priority` : null]
    .filter(Boolean)
    .join(' · ')
}

export function OrdersPage() {
  const orders = useOrders()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const items = orders.data?.items ?? []
  const counts = Object.fromEntries(ORDER_TABS.map((tab) => [tab.id, items.filter((o) => orderStatus(o).tab === tab.id).length]))
  // Open on the tab the URL asks for, else the first one with orders (Processing in the design).
  const requested = ORDER_TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : null
  const tab = requested ?? (['processing', 'pending', 'completed', 'closed'].find((id) => counts[id] > 0) || 'processing')
  const visible = items.filter((o) => orderStatus(o).tab === tab)

  return (
    <Screen title="My Orders">
      <div className={styles.tabs} role="tablist" aria-label="Order status">
        {ORDER_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="orders-panel"
            className={styles.tab}
            onClick={() => setParams({ tab: t.id }, { replace: true })}
          >
            {t.label}
            <span className="only-desktop">&nbsp;({counts[t.id]})</span>
          </button>
        ))}
      </div>

      <div id="orders-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
        {orders.isPending ? (
          <PageLoader label="Loading your orders" />
        ) : orders.error ? (
          <ErrorState title="Couldn't load your orders" error={orders.error} onRetry={() => orders.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No orders yet"
            text="When you check out, your orders show up here."
            action={
              <Button to="/shop" size="md">
                Start shopping
              </Button>
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState title={`No ${ORDER_TABS.find((t) => t.id === tab).label.toLowerCase()} orders`} text="Switch tabs to see your other orders." />
        ) : (
          <>
            {/* Mobile: cards */}
            <ul className={`${styles.cards} only-mobile`}>
              {visible.map((order) => (
                <li key={order.id}>
                  <Link to={`/orders/${order.id}`} className={styles.card}>
                    <span className={styles.cardTop}>
                      <span className={styles.number}>{orderNumber(order)}</span>
                      <StatusPill order={order} />
                    </span>
                    <span className={styles.summary}>{itemsSummary(order)}</span>
                    <span className={styles.cardBottom}>
                      <span className={styles.meta}>{meta(order)}</span>
                      <span className={styles.total}>{total(order)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {/* Desktop: table */}
            <table className={`${styles.table} only-desktop`}>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Items</th>
                  <th scope="col">Placed</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Status</th>
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order) => (
                  <tr key={order.id} onClick={() => navigate(`/orders/${order.id}`)}>
                    <td className={styles.orderCell}>
                      <Link to={`/orders/${order.id}`}>{orderNumber(order)}</Link>
                    </td>
                    <td className={styles.itemsCell}>{itemsSummary(order)}</td>
                    <td>{placedLabel(order.createdAt)}</td>
                    <td>{deliveryInfo(order)?.priority ?? '-'}</td>
                    <td>
                      <StatusPill order={order} />
                    </td>
                    <td className={styles.totalCell}>{total(order)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {orders.data?.source === 'device' && items.length > 0 ? (
        <Note tone="info" className={styles.note}>
          Showing orders placed from this browser.
        </Note>
      ) : null}
      {items.length > 0 ? (
        <p className={`${styles.footnote} only-desktop`}>{otherTabsHint(tab)}</p>
      ) : null}
    </Screen>
  )
}
