import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, '')
  const apiTarget = env.DEV_API_PROXY_TARGET || 'http://localhost:4000'
  // The mock API and mock sign-in are bundled everywhere except production builds of live mode
  // (`npm run build`), so a real deployment ships no mock code.
  const mockCode = mode !== 'production' || env.VITE_API_MODE === 'mock'

  return {
    plugins: [react()],
    define: { __MOCK_CODE__: JSON.stringify(mockCode) },
    server: {
      // The React app calls /api/...; in development Vite forwards those to the Express server,
      // so there is no CORS setup to do locally.
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/health': { target: apiTarget, changeOrigin: true },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      // Tests run against the in-browser mock API, so they need no server, MySQL or Firebase.
      env: { VITE_API_MODE: 'mock' },
      restoreMocks: true,
    },
  }
})
