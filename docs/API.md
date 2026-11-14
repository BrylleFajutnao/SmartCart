# SmartCart API

Base URL in development: `http://localhost:4000`. JSON in and out. Money is integer minor units (`99900` = PHP 999.00). Timestamps are ISO 8601 in UTC. Schema and concurrency design: [SCHEMA.md](SCHEMA.md).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | none | API and database status |
| GET | `/api/users/me` | signed in | Profile mapped from the Firebase UID |
| GET | `/api/products` | none | Catalog page |
| GET | `/api/products/:id` | none | Product detail |
| GET | `/api/stock/:productId` | none | Live availability |
| POST | `/api/stock/:productId/adjust` | staff, admin | Restock or write off |
| POST | `/api/orders/checkout` | signed in | Reserve stock and create the order (one transaction) |
| GET | `/api/orders/:id` | owner, staff, admin | Order detail |
| POST | `/api/orders/:id/cancel` | owner, staff, admin | Cancel and release stock |

## Authentication

Send `Authorization: Bearer <Firebase ID token>`. In React: `await auth.currentUser.getIdToken()` (the Firebase SDK refreshes it for you). The server verifies the token with Firebase Admin, then maps the UID to a `users` row, created on the first request. Role and VIP status always come from MySQL, never from the client.

- `401 UNAUTHENTICATED`: no token, or Firebase rejected it. `details.reason` says why, e.g. `id-token-expired`: get a fresh token and retry.
- `403 FORBIDDEN`: wrong role, or the account was disabled (`users.deleted_at`).

## Errors

Every error has the same shape:

```json
{ "error": { "code": "OUT_OF_STOCK", "message": "Not enough stock for one or more items", "details": [] } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Bad input (message says which field) |
| 400 | `MALFORMED_JSON` | Body is not valid JSON |
| 401 | `UNAUTHENTICATED` | Missing, invalid or expired token |
| 403 | `FORBIDDEN` | Role not allowed, or account disabled |
| 404 | `NOT_FOUND` | No such resource, or not yours (orders) |
| 409 | `OUT_OF_STOCK` | `details`: `[{ productId, sku, requested, available }]` |
| 409 | `PRODUCT_UNAVAILABLE` | `details.productIds`: missing or inactive products |
| 409 | `INVALID_ORDER_STATE` | e.g. cancelling a fulfilled order; `details: { status, action }` |
| 409 | `STOCK_BELOW_RESERVED` | Adjustment would drop stock below what orders hold |
| 500 | `INTERNAL` | Server fault (details are logged, not returned) |

## Users

### `GET /api/users/me`

```json
{
  "user": {
    "firebaseUid": "ynTZcZwA9XPqi8qf1KRTYPDVgNfe",
    "email": "tester@example.com",
    "displayName": null,
    "role": "customer",
    "vipTier": "none",
    "vipActive": false,
    "vipExpiresAt": null,
    "createdAt": "2026-10-06T14:00:51.021Z"
  }
}
```

`email` and `displayName` follow the Firebase token. `vipActive` is false once `vipExpiresAt` has passed, even if `vipTier` is still set.

## Products and stock

### `GET /api/products?limit=24&cursor=<nextCursor>`

`limit` 1 to 100 (default 24). Newest first, active products only. `nextCursor: null` means last page.

```json
{
  "items": [
    {
      "id": 6,
      "sku": "SC-TOTE-LTD",
      "name": "Limited Edition Tote",
      "description": null,
      "imageUrl": null,
      "priceCents": 99900,
      "currency": "PHP",
      "available": 5,
      "inStock": true
    }
  ],
  "nextCursor": 5
}
```

### `GET /api/products/:id`

`{ "product": { ...same fields } }`. 404 if it doesn't exist or is inactive.

### `GET /api/stock/:productId`

```json
{ "stock": { "productId": 6, "sku": "SC-TOTE-LTD", "available": 5, "inStock": true, "updatedAt": "2026-10-06T14:00:37.577Z" } }
```

Read from MySQL on every call (`Cache-Control: no-store`). It is for display; checkout re-checks under a row lock.

### `POST /api/stock/:productId/adjust` (staff, admin)

Body `{ "delta": 10 }` to restock, `{ "delta": -2 }` to write off. The response also includes `onHand` and `reserved`. `409 STOCK_BELOW_RESERVED` if `onHand` would fall below `reserved`.

## Orders

### `POST /api/orders/checkout`

Headers: `Authorization`, and `Idempotency-Key` (recommended): a new UUID for each checkout attempt, reused only when retrying that same attempt.

```json
{ "items": [{ "productId": 6, "quantity": 2 }] }
```

Only products and quantities are read from the body. Prices, discounts and shipping are computed by the server; anything else sent is ignored. Duplicate products are merged; at most 100 products and 1,000 units per product.

`201 Created` (`Location: /api/orders/<id>`). A repeated `Idempotency-Key` returns the same order with `200` and `"replayed": true`, without reserving again.

```json
{
  "order": {
    "id": "c2ef975a-c0a8-4f78-9269-0fc6e528e054",
    "status": "pending",
    "currency": "PHP",
    "subtotalCents": 199800,
    "discountCents": 0,
    "shippingCents": 0,
    "taxCents": 0,
    "totalCents": 199800,
    "appliedDiscounts": [],
    "reservationExpiresAt": "2026-10-06T14:16:09.313Z",
    "createdAt": "2026-10-06T14:01:09.313Z",
    "confirmedAt": null,
    "fulfilledAt": null,
    "cancelledAt": null,
    "items": [
      {
        "productId": 6,
        "sku": "SC-TOTE-LTD",
        "name": "Limited Edition Tote",
        "unitPriceCents": 99900,
        "quantity": 2,
        "discountCents": 0,
        "lineTotalCents": 199800
      }
    ]
  },
  "replayed": false
}
```

The stock stays reserved until `reservationExpiresAt` (15 minutes by default). If the order isn't confirmed by then (payment, flowchart step C2), it becomes `expired` and the stock is released automatically.

Out of stock (show "only 5 left"):

```json
{ "error": { "code": "OUT_OF_STOCK", "message": "Not enough stock for one or more items", "details": [{ "productId": 6, "sku": "SC-TOTE-LTD", "requested": 9, "available": 5 }] } }
```

### `GET /api/orders/:id`

`:id` is the order `id` returned by checkout (a UUID). `{ "order": { ...same shape } }`. Customers see only their own orders; anyone else's returns 404. Staff and admins see all.

### `POST /api/orders/:id/cancel`

Releases the reserved stock immediately and returns `{ "order": ... }` with `status: "cancelled"`. Customers can cancel while the order is `pending` or `queued`; staff and admins also while `processing`. Already cancelled or expired: `200` with the order unchanged. Fulfilled: `409 INVALID_ORDER_STATE`.

## Order statuses

| Status | Meaning | Holds stock |
|---|---|---|
| `pending` | Created at checkout, waiting for payment, until `reservationExpiresAt` | yes |
| `queued` | Paid, waiting in the fulfillment queue | yes |
| `processing` | A worker is preparing it | yes |
| `fulfilled` | Shipped; stock deducted for good | no |
| `cancelled` | Cancelled by the customer or staff | no |
| `expired` | Not paid in time | no |
