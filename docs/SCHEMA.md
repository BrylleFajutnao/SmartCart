# SmartCart core schema

MySQL 8 (InnoDB, utf8mb4). Five tables: the four requested entities plus `order_items`, which an order needs to record what was bought and which is where stock reservations live. Full DDL: [`server/src/db/schema.sql`](../server/src/db/schema.sql) (generated from the migrations).

## 1. ERD

```mermaid
erDiagram
    users ||--o{ orders : places
    orders ||--|{ order_items : contains
    products ||--o{ order_items : "appears in"
    products ||--|| inventory : "stocked as"

    users {
        bigint id PK
        varchar firebase_uid UK "case-sensitive"
        varchar email
        enum role "customer, staff, admin"
        enum vip_tier "none, silver, gold, platinum"
        datetime vip_expires_at
        datetime deleted_at
    }
    products {
        bigint id PK
        varchar sku UK
        varchar name
        int price_cents
        boolean is_active
    }
    inventory {
        bigint product_id PK, FK
        int on_hand
        int reserved
        int available "generated: on_hand - reserved"
    }
    orders {
        bigint id PK
        char public_id UK
        bigint user_id FK
        varchar idempotency_key "unique per user"
        enum status
        bigint subtotal_cents
        bigint discount_cents
        bigint total_cents
        int priority_score
        datetime reservation_expires_at
    }
    order_items {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        int unit_price_cents "snapshot"
        int quantity
        bigint line_total_cents
    }
```

Plain text: `users 1---N orders 1---N order_items N---1 products 1---1 inventory`

| Relationship | Foreign key | On delete | Why |
|---|---|---|---|
| user places orders | `orders.user_id` -> `users.id` | RESTRICT | Order history is a financial record; users are soft-deleted (`deleted_at`) |
| order has lines | `order_items.order_id` -> `orders.id` | RESTRICT | Orders are cancelled, never deleted (deleting an active order would strand its reserved stock) |
| product appears in lines | `order_items.product_id` -> `products.id` | RESTRICT | Ordered products are deactivated (`is_active = 0`), not deleted |
| product has stock row | `inventory.product_id` -> `products.id` | CASCADE | A never-ordered product can be deleted together with its stock row |

## 2. Tables

All money columns are integer minor units (`49900` = PHP 499.00). All `DATETIME(3)` columns are UTC with millisecond precision. Every table has `created_at`/`updated_at` (inventory: `updated_at` only).

### users
Firebase owns identity; MySQL owns role, VIP status and the link from orders to a customer.

| Column | Type | Notes |
|---|---|---|
| `id` | BIGINT UNSIGNED PK | internal only |
| `firebase_uid` | VARCHAR(128) `utf8mb4_bin` | UNIQUE. Binary collation: Firebase UIDs are case-sensitive |
| `email`, `display_name` | VARCHAR | mirrors of the token, refreshed on sign-in; email is not unique |
| `role` | ENUM customer, staff, admin | default customer |
| `vip_tier` / `vip_expires_at` | ENUM / DATETIME | tier counts only while `vip_expires_at` is NULL or in the future |
| `deleted_at` | DATETIME | soft delete |

Indexes: `uq_users_firebase_uid` (auth lookup on every request), `idx_users_email` (admin search).

### products
Catalog only. **No stock column on purpose**: stock lives in `inventory`, so there is one source of truth and checkout locks never block catalog edits. The "base stock" is the `initialStock` passed to `createProduct()`, which writes `inventory.on_hand` in the same transaction.

| Column | Type | Notes |
|---|---|---|
| `sku` | VARCHAR(64) | UNIQUE, case-insensitive (`SC-1` and `sc-1` collide) |
| `name`, `description`, `image_url` | VARCHAR / MEDIUMTEXT / VARCHAR | |
| `price_cents` | INT | CHECK >= 0. Current price; orders keep their own snapshot |
| `is_active` | BOOLEAN | hide without deleting |

Indexes: `uq_products_sku`, `idx_products_active` (InnoDB appends the PK, so it serves `WHERE is_active = 1 ORDER BY id DESC` for catalog paging).

### inventory (1:1 with products)

| Column | Type | Notes |
|---|---|---|
| `product_id` | BIGINT UNSIGNED PK, FK | the row checkout locks |
| `on_hand` | INT | physical units |
| `reserved` | INT | units held by `pending`, `queued`, `processing` orders |
| `available` | INT, generated | `on_hand - reserved` |

CHECKs: `on_hand >= 0`, `reserved >= 0`, **`reserved <= on_hand`** (the database's own no-oversell rule).

### orders

| Group | Columns | Notes |
|---|---|---|
| Identity | `id`, `public_id` CHAR(36) ascii, `user_id`, `idempotency_key` | clients only ever see `public_id` (random UUID); `(user_id, idempotency_key)` is UNIQUE |
| Status | `status` ENUM | pending, queued, processing, fulfilled, cancelled, expired (section 3) |
| Pricing summary | `currency`, `subtotal_cents`, `discount_cents`, `shipping_cents`, `tax_cents`, `total_cents`, `applied_discounts` JSON | subtotal = sum of line totals; `discount_cents` = order-level discounts; JSON = snapshot of the rules applied |
| Queue | `priority_score` INT | higher = sooner; set at checkout from the user's effective VIP tier |
| Lifecycle | `reservation_expires_at`, `confirmed_at`, `processing_started_at`, `fulfilled_at`, `cancelled_at`, `cancel_reason` | `cancelled_at` is also set for expired orders |

CHECKs: amounts >= 0, `discount_cents <= subtotal_cents`, `total = subtotal - discount + shipping + tax`, and a `pending` order must have `reservation_expires_at` (no hold without an end).

| Index | Serves |
|---|---|
| `uq_orders_public_id` | order page / API lookups |
| `uq_orders_user_idempotency` | at most one order per checkout attempt |
| `idx_orders_user_created` | "My orders", newest first |
| `idx_orders_status_expiry` | expiry sweeper (`status = 'pending' AND reservation_expires_at <= now`), covering |
| `idx_orders_queue` `(status, priority_score DESC, created_at)` | queue view and Redis rebuild, no filesort |

### order_items
One line per product per order (`UNIQUE (order_id, product_id)`; duplicate cart lines are merged). `sku`, `product_name` and `unit_price_cents` are snapshots taken under the checkout lock. CHECKs: `quantity > 0`, discounts within the gross amount, `line_total = unit_price * quantity - discount`. Extra index: `idx_order_items_product`.

Every hot query above was checked with `EXPLAIN` on 100,000 orders: each uses its intended index, none needs a filesort.

## 3. Order lifecycle and what it does to stock

```mermaid
stateDiagram-v2
    [*] --> pending: placeOrder
    pending --> queued: confirmOrder
    pending --> expired: expireStaleReservations
    pending --> cancelled: cancelOrder
    queued --> processing: startProcessing
    queued --> cancelled: cancelOrder
    processing --> fulfilled: fulfillOrder
    processing --> cancelled: cancelOrder
```

| Transition | Function (`server/src/services/orders.service.js`) | Effect on `inventory` |
|---|---|---|
| checkout -> pending | `placeOrder` | `reserved += qty` |
| pending -> queued | `confirmOrder` | none: the hold becomes firm, expiry cleared |
| queued -> processing | `startProcessing` | none |
| processing -> fulfilled | `fulfillOrder` | `on_hand -= qty`, `reserved -= qty` |
| active -> cancelled | `cancelOrder` | `reserved -= qty` |
| pending -> expired | `expireStaleReservations` | `reserved -= qty` |

The reservation records are the `order_items` rows of active orders; `inventory.reserved` is their running total, kept in the same transaction. `findReservationDrift()` verifies the two agree (one consistent read, safe to run any time).

## 4. Concurrency and logic notes

**Three guards against overselling**, each enough on its own:

1. **Row lock.** Checkout runs `SELECT ... FOR UPDATE` on the inventory rows. InnoDB holds that exclusive lock until commit, so concurrent checkouts of the same product run the check-and-reserve step one at a time, each seeing the previous reservation. Locking reads always see the latest committed row, even under the default REPEATABLE READ.
2. **Conditional write.** `UPDATE inventory SET reserved = reserved + ? WHERE product_id = ? AND on_hand - reserved >= ?` must affect exactly one row.
3. **CHECK constraint.** `reserved <= on_hand` rejects any oversell from any code path (admin scripts, other services, future bugs) with error 3819.

Tested: 60 concurrent checkouts for 10 units give exactly 10 orders and `reserved = 10`. With guards 1 and 2 deleted in a scratch copy, the CHECK alone still stopped at 10.

**Atomic checkout.** Stock reservation, order header and lines commit or roll back together. An out-of-stock line, a bad discount result or a crash leaves no partial order and no orphaned reservation.

**No deadlocks by design.** Every write path takes locks in one global order: products (shared, ascending id), then the order row, then inventory (exclusive, ascending product id). Cart lines are merged and sorted first, so carts `[A, B]` and `[B, A]` lock identically (tested with 40 concurrent mirrored carts: zero deadlocks). Products are read `FOR SHARE` first so the charged price can't change mid-checkout and the later foreign-key checks need no new lock. Code that writes a product and its stock together must follow the same order. Safety net: `withTransaction()` retries the whole transaction on deadlock (1213) or lock-wait timeout (1205) and counts it in `metrics.transactionRetries`; each connection sets `innodb_lock_wait_timeout = 10` instead of InnoDB's 50 s.

**Idempotent checkout.** The client sends an `Idempotency-Key` (a fresh UUID per checkout attempt). `UNIQUE (user_id, idempotency_key)` allows one order; a duplicate submitted at the same moment waits for the first and gets the same order back (`replayed: true`).

**Exactly-once status changes.** Each transition locks the order row first, then checks the status, so duplicate payment webhooks, BullMQ job retries and a payment racing the sweeper can't release or deduct stock twice.

**Holds expire.** A `pending` order holds stock until `reservation_expires_at` (DB clock, default 15 min). Run `expireStaleReservations()` every minute: it finds candidates through `idx_orders_status_expiry` without locks, then re-checks each order under its row lock. A payment that lands after the deadline but before the sweeper still wins, because its stock is still reserved.

**UTC everywhere.** Each pooled connection runs `SET time_zone = '+00:00'` and mysql2 uses `timezone: 'Z'`. Without that, `NOW()` follows the server's zone (the test server ran at +08:00) and expiry checks drift by hours.

**MySQL is the source of truth, Redis only dispatches.** After `confirmOrder()` commits, add the BullMQ job with `jobId: orderJobId(id)` and `priority: toBullmqPriority(priority_score)`. BullMQ ignores a jobId it already holds, so re-adding everything from `listQueuedOrders()` on a timer heals a crash between commit and enqueue or a Redis flush. BullMQ runs priority `0` before all prioritized jobs and `1` is its most urgent value, hence the mapping (it never returns 0).

**Throughput ceiling.** Checkouts of one hot SKU serialize on one row: roughly hundreds per second at a few ms of lock time. For flash sales beyond that, add a Redis admission counter in front of checkout and keep MySQL as the authority.

## 5. Likely next tables

`discount_rules` (and categories they target), `payments`, an `inventory_movements` ledger for restocks and write-offs, returns (fulfilled -> returned, restocking `on_hand`), and multi-warehouse stock (inventory key becomes `(product_id, warehouse_id)`).
