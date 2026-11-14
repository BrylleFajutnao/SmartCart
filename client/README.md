# SmartCart client

React app for SmartCart, built from the Figma file
[Smartcart](https://www.figma.com/design/rJxIRkq9Yo9TMPFzngggqk/Smartcart) (mobile 440 px and
desktop 1440 px frames) and wired to the Express API in `server/` ([docs/API.md](../docs/API.md)).

Vite 8, React 19, React Router 8, TanStack Query 5, Firebase Auth, CSS Modules with design tokens.
No UI framework: the components in `src/components/ui` follow the Figma styles directly.

## Run it

Needs Node.js 24.15+ (Firebase 13, React Router 8 and jsdom require it).

```bash
cd client
npm install
npm run dev:mock      # http://localhost:5173, sample data, nothing else to start
```

Mock mode runs the whole design in the browser: an in-browser copy of the API with the Figma
products, a fake sign-in (any email, 6+ character password), discounts, Express delivery and a
Stripe-style payment step. Card `4242 4242 4242 4242` pays, `4000 0000 0000 0002` is declined.
Paid orders move from Processing to Completed on their own within a few minutes, so every My Orders
tab fills up. Data lives in this browser's localStorage: clear site data to start over.

### Live mode (Express + MySQL + Firebase Auth)

1. Start the API as in [server/README.md](../server/README.md) (`npm run dev` on port 4000).
2. `cp .env.example .env.local` and fill in the Firebase web app config. The Firebase project must
   be the one in `server/.env` (`FIREBASE_PROJECT_ID`).
3. `npm run dev`. Vite forwards `/api` to the server, so there is no CORS to set up locally.

Without a Firebase project you can use the Auth emulator (`firebase.json` in this folder):

```bash
npx firebase-tools emulators:start --only auth --project demo-smartcart
```

Then use `FIREBASE_PROJECT_ID=demo-smartcart` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` in
`server/.env`, and `VITE_FIREBASE_PROJECT_ID=demo-smartcart` and
`VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` in `client/.env.local`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:mock` | Dev server, live or mock mode |
| `npm test` | 62 Vitest tests, no server needed (see Tests) |
| `npm run lint` | ESLint |
| `npm run build` | Production build of live mode (`dist/`). Mock code is left out of it. |
| `npm run build:mock` | Static build of mock mode, for sharing a clickable demo |
| `npm run preview` | Serve the last build |

For production, set `VITE_API_URL` to the API origin and add the site's origin to
`CORS_ORIGINS` in `server/.env`.

## Screens

| Route | Screen | Sign-in |
| --- | --- | --- |
| `/` | Home: search, banner carousel, categories, featured products, newsletter | |
| `/shop` | Product list with search, categories, deals and wishlist filters | |
| `/products/:id` | Product details with live stock (re-checked every 5 s) | |
| `/cart` | Shopping cart: discounts, stock warnings | |
| `/login`, `/signup` | Sign in, create account, password reset | |
| `/checkout` | Customer details, Standard or Express delivery, order summary | yes |
| `/orders/:id/pay` | Payment, with the 15-minute stock hold counting down | yes |
| `/orders/:id/confirmed` | Order confirmed | yes |
| `/orders` | My Orders: Pending, Processing, Completed, Failed / Cancelled | yes |
| `/orders/:id` | Order details, fulfillment progress, cancel | yes |
| `/profile` | Account, settings (order notifications, dark mode), logout | yes |

Every screen has a mobile and a desktop layout (switch at 960 px) and a dark theme (Profile >
Dark mode).

## What works in live mode today, and what waits for the API

Checkout is the real thing in both modes: `POST /api/orders/checkout` reserves stock atomically,
with an `Idempotency-Key` per attempt, so a retry after a network error can never reserve twice.
Out-of-stock and removed products come back as clear messages with a one-tap fix.

The design also shows things the API doesn't have yet. Mock mode implements them with the exact
request and response shapes the client expects (`src/mocks/mockServer.js` is the reference), and
live mode falls back without errors:

| Design feature | API needed | Live mode until then |
| --- | --- | --- |
| Bulk and cart discounts, delivery options (C1, C3) | `POST /api/checkout/quote` | Plain subtotal, "worked out at checkout"; Express shown as "Coming soon" |
| Customer details and Standard/Express on the order (C3) | `customer`, `delivery` in the checkout body, returned with `priority` on orders | Customer details are sent and ignored; delivery and priority rows are hidden |
| Payment (C2) | `POST /api/orders/:id/pay` (Stripe) | Payment page explains it isn't connected; the hold expires after 15 minutes |
| Order history | `GET /api/orders` | Orders placed from this browser, fetched one by one |
| Categories, sale prices, ratings, sale countdown | `category`, `compareAtCents`, `rating`, `subtitle`, `saleEndsAt`, `promotion` on products | Hidden |
| Newsletter | `POST /api/newsletter` | "Isn't available yet" |

Missing endpoints are detected from the server's own 404 (`No route for METHOD /path`) and asked
once per page load. Payment can't be probed safely, so it has a switch: set `payments` to `true`
in `src/lib/features.js` when the Stripe endpoint ships. Then replace the card inputs on the
payment page with Stripe Elements: card numbers must go to Stripe, never to SmartCart.

## Code map

```
src/
  api/         HTTP client, one function per endpoint, TanStack Query hooks
  auth/        Firebase Auth adapter, AuthProvider, RequireAuth
  cart/        cart state (saved in localStorage, synced across tabs), quote and stock hooks
  checkout/    idempotency key per checkout attempt
  components/  ui/ kit, layout (navbar, mobile tab bar, Screen frame), product, order, Icon
  lib/         config, feature switches, money and storage helpers
  mocks/       mock API, mock sign-in and pricing rules (mock mode and tests)
  orders/      order labels and statuses, orders placed from this browser
  pages/       one folder per screen
  prefs/       theme, notifications, wishlist, saved delivery details
  styles/      design tokens from Figma (colours, type, radii, dark theme) and global CSS
  test/        whole-app flow tests and their helpers
```

Prices are integer centavos everywhere and formatted with `Intl` (`₱5,640.13`). The server is
the source of truth for totals: the cart's own math is only used when there is no quote, and
Checkout then calls it an estimated total.

## Tests

`npm test` runs in jsdom against the mock API, so it needs no server, MySQL or Firebase:

- whole-app flows: cart discounts, Express checkout to payment, declined then accepted card,
  stock running out mid-checkout, sign-in redirects, My Orders tabs, cancelling an order, product
  stock limits, shop search
- live mode against a stand-in for today's Express API: every fallback in the table above,
  401 retry with a fresh token, network errors
- units: pricing (the Figma total ₱6,295.00 - ₱194.85 - ₱610.02 + ₱150.00 = ₱5,640.13), cart
  reducer, form validation, card checks, order labels, idempotency keys

## Notes on the design

Built from the Figma frames for Home, Product Details, Shopping Cart, Checkout, Payment, Order
Confirmed, My Orders, Order Details and Profile. Differences, all on purpose:

- **Icons are stand-ins.** The Figma icon SVGs couldn't be exported from this environment, so
  `src/components/Icon.jsx` maps each Figma icon name to the closest Lucide icon. See below to
  swap in the originals.
- **One button colour.** Main buttons use the navy from the mobile frames on desktop too (the
  desktop frames mix in a bright blue #2563EB, and a blue navbar on Order Confirmed).
- **One mobile tab bar** (icons with labels) on Home, Shop, My Orders and Profile. The frames use a
  different bar on each of these screens.
- **Readable text.** Home's mobile product cards use 10 px text or larger where the frame has 5 to 8 px.
- **Added for completeness:** Email on mobile Checkout, Name on card on mobile Payment, Discounts and Shipping lines in the Items card so the total adds up, wishlist hearts on
  desktop cards, real copy where the frames have placeholder bars.
- **Fixed labels:** the heart opens the Wishlist and the person icon opens the Account (swapped in
  the frame). In stock is shown in green.
- **Not in Figma:** Shop and Login (the Login frame is empty) follow the same styles. Brands and
  Deals in the desktop menu open the Shop.
- My Orders, Order Details and Profile on desktop were built from the Figma layer data rather
  than compared against screenshots (the Figma plan's monthly API limit ran out). Worth a quick
  look against the frames.

### Swapping in the Figma icons

1. In Figma, export the icon layers (`24 / basic / ...`) as SVG into `client/figma-icons/`.
2. Turn them into React components that take their colour from the text:
   `npx @svgr/cli --icon --replace-attr-values "#1F2A44=currentColor" --out-dir src/components/icons figma-icons`
3. In `src/components/Icon.jsx`, import each component and use it in `ICONS` in place of the
   Lucide one (`cart: CartIcon`). `Icon` passes `width`, `height`, `className` and the ARIA
   attributes, so nothing else changes.
