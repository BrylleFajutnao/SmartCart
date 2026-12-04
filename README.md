# SmartCart

SmartCart is an e-commerce web app with real-time stock reservation. Customers browse a catalog, add items to a cart and check out; checkout reserves stock atomically in MySQL so two shoppers can never buy the same last item.

| Part | Stack |
| --- | --- |
| Frontend (`client/`) | React 19, Vite 8, React Router 8, TanStack Query 5, CSS Modules. UI built from the [Figma design](https://www.figma.com/design/rJxIRkq9Yo9TMPFzngggqk/Smartcart), mobile and desktop |
| Backend (`server/`) | Node.js, Express 5, Knex |
| Database | MySQL 8.4 in Docker |
| Sign-in | Firebase Authentication |

![SmartCart flowchart](smartcart_flowchart.jpg)

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [Get the code](#get-the-code)
- [Run it locally](#run-it-locally)
- [Firebase sign-in](#firebase-sign-in)
- [Mock mode (no backend)](#mock-mode-no-backend)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [How it works](#how-it-works)
- [Status and next steps](#status-and-next-steps)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

## Features

- **Shop:** home page with banner, categories and featured products; product list with search; product details with live stock.
- **Cart:** saved in the browser, synced across tabs, warns when stock runs short.
- **Checkout:** delivery details and Standard or Express delivery; stock is reserved for 15 minutes while the customer pays.
- **Orders:** My Orders with Pending, Processing, Completed and Cancelled tabs; order details with progress and cancel.
- **Account:** sign up, sign in, password reset, profile, dark mode.
- **Safe checkout:** row locks plus a database CHECK prevent overselling; an idempotency key per attempt stops double orders on retry; expired holds are released automatically.

## Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 24 LTS (24.15 or newer) | `.nvmrc` is included: `nvm use` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | current | runs MySQL; must be running before `docker compose up` |
| [Git](https://git-scm.com) | any recent | |
| Firebase project | optional | or use the local Auth emulator, see [Firebase sign-in](#firebase-sign-in) |

## Get the code

**Clone (first time):**

```bash
git clone https://github.com/BrylleFajutnao/SmartCart.git
cd SmartCart
git checkout schema-outline
```

**Update an existing copy:**

```bash
git checkout schema-outline
git pull origin schema-outline
```

After pulling, run `npm install` in `server/` and `client/` and `npm run db:migrate` in `server/` in case dependencies or tables changed.

**From a zip** (Windows PowerShell; adjust the paths):

```powershell
cd D:\VsCode-Programs
Rename-Item SmartCart SmartCart-old                     # keep the old copy until the new one works
Expand-Archive "$HOME\Downloads\SmartCart.zip" -DestinationPath .
cd SmartCart
copy ..\SmartCart-old\server\.env server\.env           # keep your settings, if you had them
copy ..\SmartCart-old\client\.env.local client\.env.local
git status
git pull --rebase origin schema-outline                 # take in teammates' changes
git push origin schema-outline
```

## Run it locally

Use two terminals. Commands are the same on Windows, macOS and Linux, except `cp` is `copy` in PowerShell.

**Terminal 1: database and API**

```bash
cd server
cp .env.example .env          # then set DB_PASSWORD and DB_ROOT_PASSWORD
docker compose up -d          # starts MySQL 8.4
docker compose ps             # wait until STATUS shows "healthy"
npm install
npm run db:migrate            # creates the tables
npm run db:seed               # adds 14 sample products (the Figma catalog)
npm run dev                   # API on http://localhost:4000
```

Check it: open http://localhost:4000/health, which should show `{"status":"ok","db":"up"}`.

**Terminal 2: frontend**

```bash
cd client
cp .env.example .env.local    # Firebase settings, see below
npm install
npm run dev                   # open http://localhost:5173
```

In development, Vite forwards `/api` calls to port 4000, so no CORS setup is needed.

## Firebase sign-in

The app needs Firebase to sign users in. Use one of these:

**A. The team project (`smartcart-9e38f`)**

`client/.env.example` and `server/.env.example` already hold its settings, so copying them (as in [Run it locally](#run-it-locally)) is enough. Email/Password sign-in must be enabled in that project (Firebase console > Authentication > Sign-in method); only project members can open its console.

**Test account:** create one from the command line, no console access needed:

```bash
cd server
npm run -s dev:token -- --email tester@smartcart.test --password "SmartCart#Test2026" --signup
```

Then sign in with it at http://localhost:5173/login. To make it an admin, run in MySQL: `UPDATE users SET role = 'admin' WHERE email = 'tester@smartcart.test';` (after its first sign-in).

Optional: put a service account key at `server/serviceAccountKey.json` (Project settings > Service accounts > Generate new private key). The API works without it; never commit it (it is in `.gitignore`).

**B. The local Auth emulator (no account needed)**

```bash
cd client
npx firebase-tools emulators:start --only auth --project demo-smartcart
```

Then set:

| File | Settings |
| --- | --- |
| `server/.env` | `FIREBASE_PROJECT_ID=demo-smartcart` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` |
| `client/.env.local` | `VITE_FIREBASE_PROJECT_ID=demo-smartcart` and `VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` |

Restart the API and the frontend after changing these files. Never use the emulator settings in production.

## Mock mode (no backend)

To see every screen without Docker, MySQL or Firebase:

```bash
cd client
npm install
npm run dev:mock
```

It uses sample data and a fake sign-in (any email, password of 6+ characters). Pay with card `4242 4242 4242 4242`; `4000 0000 0000 0002` shows a declined card.

## Scripts

**server/**

| Command | What it does |
| --- | --- |
| `npm run dev` | API with auto-restart on file changes |
| `npm start` | API without auto-restart |
| `npm test` | 30 integration tests (needs MySQL and the `smartcart_test` database) |
| `npm run db:migrate` / `db:rollback` / `db:status` | manage tables |
| `npm run db:seed` | sample products |
| `npm run db:reset` | drop, migrate and seed the dev database |
| `docker compose up -d` / `stop` / `down -v` | start, stop, or delete the MySQL container (`-v` also deletes data) |

**client/**

| Command | What it does |
| --- | --- |
| `npm run dev` | frontend against the API |
| `npm run dev:mock` | frontend with sample data, no backend |
| `npm test` | 62 tests, no backend needed |
| `npm run lint` | ESLint |
| `npm run build` | production build in `client/dist/` |
| `npm run preview` | serve the production build |

## Project structure

```
SmartCart/
├── client/                 React frontend
│   ├── src/
│   │   ├── api/            API calls and data hooks
│   │   ├── auth/           Firebase sign-in
│   │   ├── cart/           cart state, stock and price checks
│   │   ├── components/     UI kit, layout, product and order parts
│   │   ├── mocks/          sample data for mock mode and tests
│   │   ├── pages/          one folder per screen
│   │   └── styles/         design tokens from Figma
│   └── README.md           frontend details, design notes
├── server/                 Express API
│   ├── src/
│   │   ├── db/             Knex config, migrations, seeds, schema.sql
│   │   ├── routes/         HTTP endpoints
│   │   ├── services/       checkout, stock, orders, users, discounts
│   │   └── middleware/     auth, logging, errors
│   ├── test/               integration tests
│   ├── docker-compose.yml  MySQL 8.4
│   └── README.md           backend details
├── docs/
│   ├── API.md              every endpoint, request and response
│   └── SCHEMA.md           tables, ERD, order lifecycle, concurrency
└── smartcart_flowchart.jpg
```

## How it works

```
Browser (React)  --/api-->  Express API  -->  MySQL (Docker)
      |                         |
      +---- Firebase Auth ------+  (the API checks each Firebase ID token)
```

1. The customer signs in with Firebase; the frontend sends the ID token with each API call.
2. `POST /api/orders/checkout` locks the stock rows, checks availability, reserves the items and creates a `pending` order in one transaction.
3. The order holds the stock for 15 minutes. A background sweeper releases holds that were never paid.
4. Cancelling an order releases its stock at once.

Full details: [docs/API.md](docs/API.md) and [docs/SCHEMA.md](docs/SCHEMA.md).

## Status and next steps

Working end to end today: sign-in, catalog, live stock, cart, checkout with stock reservation, order details and cancel.

The Figma design also shows features the API doesn't serve yet. The frontend already handles them (they work fully in mock mode) and falls back cleanly against the real API:

| Feature | Endpoint the API needs |
| --- | --- |
| Bulk and cart discounts, delivery options | `POST /api/checkout/quote` |
| Customer details and Express priority on orders | `customer` and `delivery` in the checkout request |
| Online payment (Stripe) | `POST /api/orders/:id/pay` |
| Order history across devices | `GET /api/orders` |
| Categories, sale prices, ratings | extra product fields |
| Newsletter | `POST /api/newsletter` |

The exact request and response shapes are in [client/README.md](client/README.md#what-works-in-live-mode-today-and-what-waits-for-the-api).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `docker compose up` fails | Start Docker Desktop and wait until it says it is running. |
| Port 3306 already in use | Another MySQL (often XAMPP) is running. Stop it, or set `DB_PORT=3307` in `server/.env` and run `docker compose up -d` again. |
| `Access denied for user 'smartcart'` | The password was changed after the container was first created. Run `docker compose down -v` then `docker compose up -d` (this deletes the database data), then migrate and seed again. |
| `/health` shows `"db":"down"` | MySQL is not ready yet (`docker compose ps` should say healthy), or `server/.env` doesn't match it. |
| Blank page when opening `index.html` | Don't open the file directly. Run `npm run dev` in `client/` and open http://localhost:5173. |
| Sign-in fails or "auth/invalid-api-key" | Check `client/.env.local`, then restart `npm run dev`. With the emulator, make sure it is running. |
| `OPERATION_NOT_ALLOWED` when creating an account | Email/Password sign-in is off: enable it in Firebase console > Authentication > Sign-in method. |
| Can't see the project in the Firebase console | Only members see it. The owner adds you under Project settings > Users and permissions. |
| API returns 401 for every request | `FIREBASE_PROJECT_ID` in `server/.env` must match the frontend's project. |
| `npm warn EBADENGINE` | Your Node.js is too old. Install Node 24 LTS. |

## Contributing

1. Update first: `git pull origin schema-outline`.
2. Make your change on a branch: `git checkout -b feature/short-name`.
3. Run the tests: `npm test` in `server/` and `client/`, and `npm run lint` in `client/`.
4. Commit and push: `git push origin feature/short-name`, then open a pull request into `schema-outline`.

Never commit `.env` or `.env.local` files; they hold passwords and keys and are already in `.gitignore`.

## License

MIT, see [LICENSE](LICENSE).
