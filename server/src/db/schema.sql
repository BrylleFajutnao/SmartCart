-- SmartCart core schema for MySQL 8.0.16+ (8.4 LTS recommended).
-- Generated with mysqldump from the Knex migrations in src/db/migrations. Reference only:
-- create and change the schema with `npm run db:migrate` so Knex tracks what has run.
-- Tables are in foreign-key order: users, products, inventory, orders, order_items.

CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `firebase_uid` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'Firebase Auth UID (case-sensitive)',
  `email` varchar(320) DEFAULT NULL COMMENT 'Mirror of the Firebase email. Not unique: Firebase is the source of truth',
  `display_name` varchar(255) DEFAULT NULL,
  `role` enum('customer','staff','admin') NOT NULL DEFAULT 'customer',
  `vip_tier` enum('none','silver','gold','platinum') NOT NULL DEFAULT 'none',
  `vip_expires_at` datetime(3) DEFAULT NULL COMMENT 'NULL = no expiry. The tier only counts while this is in the future',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL COMMENT 'Soft delete. Rows are kept because orders reference them',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_firebase_uid` (`firebase_uid`),
  KEY `idx_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='App users keyed by Firebase UID. Firebase owns identity; MySQL owns role and VIP status.';
CREATE TABLE `products` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `sku` varchar(64) NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` mediumtext,
  `image_url` varchar(1024) DEFAULT NULL,
  `price_cents` int NOT NULL COMMENT 'Current unit price in minor units (centavos for PHP)',
  `is_active` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'Hide from the catalog without deleting. Products that appear in orders cannot be deleted',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_sku` (`sku`),
  KEY `idx_products_active` (`is_active`),
  CONSTRAINT `chk_products_price_nonneg` CHECK ((`price_cents` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Catalog items. Stock lives in inventory, not here.';
CREATE TABLE `inventory` (
  `product_id` bigint unsigned NOT NULL,
  `on_hand` int NOT NULL DEFAULT '0' COMMENT 'Physical units in stock',
  `reserved` int NOT NULL DEFAULT '0' COMMENT 'Units held by pending, queued and processing orders',
  `available` int GENERATED ALWAYS AS ((`on_hand` - `reserved`)) VIRTUAL COMMENT 'on_hand - reserved: what checkout can still sell',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`product_id`),
  CONSTRAINT `fk_inventory_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `chk_inventory_on_hand_nonneg` CHECK ((`on_hand` >= 0)),
  CONSTRAINT `chk_inventory_reserved_lte_on_hand` CHECK ((`reserved` <= `on_hand`)),
  CONSTRAINT `chk_inventory_reserved_nonneg` CHECK ((`reserved` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Stock per product. Checkout locks these rows with SELECT ... FOR UPDATE.';
CREATE TABLE `orders` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'Random UUID shown to clients instead of the numeric id',
  `user_id` bigint unsigned NOT NULL,
  `idempotency_key` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'Client-supplied per checkout attempt; a retried request returns the same order',
  `status` enum('pending','queued','processing','fulfilled','cancelled','expired') NOT NULL DEFAULT 'pending' COMMENT 'Fulfillment lifecycle. pending, queued and processing hold reserved stock',
  `currency` char(3) NOT NULL,
  `subtotal_cents` bigint NOT NULL COMMENT 'Sum of order_items.line_total_cents',
  `discount_cents` bigint NOT NULL DEFAULT '0' COMMENT 'Order-level discounts',
  `shipping_cents` bigint NOT NULL DEFAULT '0',
  `tax_cents` bigint NOT NULL DEFAULT '0' COMMENT 'Tax added on top of prices. Leave 0 if prices are tax-inclusive',
  `total_cents` bigint NOT NULL,
  `applied_discounts` json DEFAULT NULL COMMENT 'Snapshot of the discount rules applied at checkout',
  `priority_score` int NOT NULL DEFAULT '0' COMMENT 'Higher = processed sooner. Mapped to a BullMQ priority in src/services/priority.js',
  `reservation_expires_at` datetime(3) DEFAULT NULL COMMENT 'When an unpaid hold is released. Set while pending, cleared on confirm',
  `confirmed_at` datetime(3) DEFAULT NULL,
  `processing_started_at` datetime(3) DEFAULT NULL,
  `fulfilled_at` datetime(3) DEFAULT NULL,
  `cancelled_at` datetime(3) DEFAULT NULL COMMENT 'Set for cancelled and expired orders',
  `cancel_reason` varchar(255) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_public_id` (`public_id`),
  UNIQUE KEY `uq_orders_user_idempotency` (`user_id`,`idempotency_key`),
  KEY `idx_orders_user_created` (`user_id`,`created_at`),
  KEY `idx_orders_status_expiry` (`status`,`reservation_expires_at`),
  KEY `idx_orders_queue` (`status`,`priority_score` DESC,`created_at`),
  CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_orders_amounts_nonneg` CHECK (((`subtotal_cents` >= 0) and (`discount_cents` >= 0) and (`shipping_cents` >= 0) and (`tax_cents` >= 0))),
  CONSTRAINT `chk_orders_discount_lte_subtotal` CHECK ((`discount_cents` <= `subtotal_cents`)),
  CONSTRAINT `chk_orders_pending_has_expiry` CHECK (((`status` <> _utf8mb4'pending') or (`reservation_expires_at` is not null))),
  CONSTRAINT `chk_orders_total_formula` CHECK ((`total_cents` = (((`subtotal_cents` - `discount_cents`) + `shipping_cents`) + `tax_cents`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Order headers: pricing summary, queue priority and fulfillment status.';
CREATE TABLE `order_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id` bigint unsigned NOT NULL,
  `product_id` bigint unsigned NOT NULL,
  `sku` varchar(64) NOT NULL COMMENT 'Snapshot at checkout',
  `product_name` varchar(255) NOT NULL COMMENT 'Snapshot at checkout',
  `unit_price_cents` int NOT NULL COMMENT 'Snapshot of products.price_cents at checkout',
  `quantity` int NOT NULL,
  `discount_cents` bigint NOT NULL DEFAULT '0' COMMENT 'Line-level discounts',
  `line_total_cents` bigint NOT NULL COMMENT 'unit_price_cents * quantity - discount_cents',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_order_items_order_product` (`order_id`,`product_id`),
  KEY `idx_order_items_product` (`product_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_order_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_order_items_amounts_nonneg` CHECK (((`unit_price_cents` >= 0) and (`discount_cents` >= 0))),
  CONSTRAINT `chk_order_items_discount_lte_gross` CHECK ((`discount_cents` <= (`unit_price_cents` * `quantity`))),
  CONSTRAINT `chk_order_items_quantity_pos` CHECK ((`quantity` > 0)),
  CONSTRAINT `chk_order_items_total_formula` CHECK ((`line_total_cents` = ((`unit_price_cents` * `quantity`) - `discount_cents`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Order lines. Lines of active orders are the reservations summed in inventory.reserved.';
