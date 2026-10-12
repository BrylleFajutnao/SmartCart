import { RequireAuth } from './auth/RequireAuth'
import { AppLayout } from './components/layout/AppLayout'
import { RouteError } from './pages/RouteError'
import { CartPage } from './pages/cart/CartPage'
import { CheckoutPage } from './pages/checkout/CheckoutPage'
import { HomePage } from './pages/home/HomePage'
import { LoginPage } from './pages/login/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrderConfirmationPage } from './pages/orders/OrderConfirmationPage'
import { OrderDetailsPage } from './pages/orders/OrderDetailsPage'
import { OrdersPage } from './pages/orders/OrdersPage'
import { PaymentPage } from './pages/payment/PaymentPage'
import { ProductPage } from './pages/product/ProductPage'
import { ProfilePage } from './pages/profile/ProfilePage'
import { ShopPage } from './pages/shop/ShopPage'

/**
 * Route table. `handle` tells AppLayout which chrome a page wants (see AppLayout.jsx).
 * Screens behind RequireAuth send signed-out visitors to /login and back afterwards.
 */
export const routes = [
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <HomePage />, handle: { desktopNavbar: false, tabBar: true } },
      { path: '/shop', element: <ShopPage />, handle: { tabBar: true } },
      { path: '/products/:productId', element: <ProductPage /> },
      { path: '/cart', element: <CartPage /> },
      { path: '/login', element: <LoginPage mode="signin" /> },
      { path: '/signup', element: <LoginPage mode="signup" /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/checkout', element: <CheckoutPage /> },
          { path: '/orders', element: <OrdersPage />, handle: { tabBar: true } },
          { path: '/orders/:orderId', element: <OrderDetailsPage /> },
          { path: '/orders/:orderId/pay', element: <PaymentPage /> },
          { path: '/orders/:orderId/confirmed', element: <OrderConfirmationPage /> },
          { path: '/profile', element: <ProfilePage />, handle: { tabBar: true } },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
