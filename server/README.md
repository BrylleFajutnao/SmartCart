# SmartCart server

Express 5, MySQL 8 (Knex) and Firebase Admin. Endpoints: [docs/API.md](../docs/API.md). Schema, ERD and the stock-reservation design: [docs/SCHEMA.md](../docs/SCHEMA.md).

## Setup

Needs Node.js 24.15+ and MySQL 8.0.16+ (8.4 LTS recommended; `docker-compose.yml` runs it).

```bash
cd server
cp .env.example .env      # DB passwords, FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY
docker compose up -d      # MySQL 8.4 on DB_PORT (skip if you already run MySQL 8)
npm install
npm run db:migrate
npm run db:seed           # 14 sample products (the Figma catalog)
npm run dev               # http://localhost:4000
```

Using your own MySQL instead of Docker:

```sql
CREATE DATABASE smartcart      CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE smartcart_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'smartcart'@'%' IDENTIFIED BY 'change_me';
GRANT ALL PRIVILEGES ON smartcart.*      TO 'smartcart'@'%';
GRANT ALL PRIVILEGES ON smartcart_test.* TO 'smartcart'@'%';
```

XAMPP ships MariaDB, which this schema does not target.

## Testing before the React app exists

**Automated:** `npm test` runs 30 integration tests against `smartcart_test`: every endpoint over HTTP (Firebase stubbed), plus checkout concurrency, the order lifecycle and the database guards.

**By hand:** get a real Firebase ID token, then call the API. In the Firebase console enable Authentication > Sign-in method > Email/Password, and put the Web API key (Project settings > General) in `FIREBASE_WEB_API_KEY`.

```bash
# --signup the first time only
TOKEN=$(node scripts/dev-token.js --email tester@example.com --password secret123 --signup)

curl localhost:4000/api/users/me -H "Authorization: Bearer $TOKEN"
curl localhost:4000/api/products
curl localhost:4000/api/stock/6
curl -X POST localhost:4000/api/orders/checkout \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"items":[{"productId":6,"quantity":2}]}'
```

PowerShell:

```powershell
$TOKEN = node scripts/dev-token.js --email tester@example.com --password secret123
$auth = @{ Authorization = "Bearer $TOKEN" }
Invoke-RestMethod http://localhost:4000/api/users/me -Headers $auth
Invoke-RestMethod http://localhost:4000/api/orders/checkout -Method Post -ContentType 'application/json' `
  -Headers ($auth + @{ 'Idempotency-Key' = [guid]::NewGuid().ToString() }) `
  -Body '{"items":[{"productId":6,"quantity":2}]}'
```

Make yourself an admin (to use `POST /api/stock/:productId/adjust`) after your first request:

```sql
UPDATE users SET role = 'admin' WHERE email = 'tester@example.com';
```

**Offline, no Firebase project:** run the Auth emulator (`npx firebase-tools emulators:start --only auth --project demo-smartcart`) and set `FIREBASE_PROJECT_ID=demo-smartcart` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` in `.env`. `dev-token.js` and the server then both use the emulator. The server refuses to start with the emulator variable set when `NODE_ENV=production`.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` / `npm start` | API with / without auto-restart |
| `npm test` | integration tests (the test DB name must end in `_test`) |
| `npm run db:migrate` / `db:rollback` / `db:status` | Knex migrations |
| `npm run db:seed` | sample catalog (skips existing SKUs, never touches stock) |
| `npm run db:reset` | drop, migrate, seed (refuses when `NODE_ENV=production`) |
| `node scripts/dev-token.js` | Firebase ID token for manual testing |

## Layout

```
src/index.js       starts the server, the reservation sweeper and graceful shutdown
src/app.js         Express app: CORS, JSON, /health, /api routes, errors (tests build it directly)
src/db/            Knex config, pool + withTransaction(), migrations, seeds, schema.sql
src/middleware/    auth.js (Firebase token -> req.user, requireRole), error-handler.js, request-logger.js
src/routes/        users, products, orders, stock: parse the request, call a service, shape the JSON
src/services/      the logic: checkout and order lifecycle, stock, catalog, users, priority,
                   discounts (C1 hook), Firebase, reservation sweeper
test/              api.test.js (HTTP), services.test.js (stock and concurrency), helpers.js
```

## Hooks for the next flowchart steps

- **C1 Discounts:** implement `applyDiscounts()` in `src/services/discounts.service.js`; checkout already calls it with the locked prices and stores what it returns.
- **C2 Payment:** on a successful Stripe webhook call `confirmOrder(orderId)` (pending to queued; duplicate webhooks are harmless).
- **B2/C3 Queue:** after confirming, add the BullMQ job with `jobId: orderJobId(order.id)` and `priority: toBullmqPriority(order.priority_score)`. Then move the expiry sweep into a repeatable job and set `RESERVATION_SWEEP_INTERVAL_SEC=0`.
