import '@fontsource-variable/inter'
import './styles/tokens.css'
import './styles/global.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { createQueryClient } from './api/queries'
import { AuthProvider } from './auth/AuthProvider'
import { CartProvider } from './cart/CartProvider'
import { PrefsProvider } from './prefs/PrefsProvider'
import { routes } from './routes'

const queryClient = createQueryClient()
const router = createBrowserRouter(routes)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PrefsProvider>
          <CartProvider>
            <RouterProvider router={router} />
          </CartProvider>
        </PrefsProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
