'use strict';

/**
 * Sample catalog for local development and frontend work.
 * Adds products whose SKU is missing and never touches existing rows or stock, so it is safe to
 * re-run (resetting stock could break reserved <= on_hand for open orders).
 * Users are not seeded: they are created on first sign-in through upsertUserFromFirebase().
 */
// The Figma catalog (same SKUs, prices and photos as mock mode, client/src/mocks/seed.js).
// Photos live in client/public/images/products. Limited Edition Tote has low stock on purpose:
// handy for trying out concurrent checkouts.
const SAMPLE_PRODUCTS = [
  {
    sku: 'SC-TOTE-LTD',
    name: 'Limited Edition Tote',
    description: 'Heavy canvas tote with a reinforced base and inside pocket. Only a handful made.',
    image_url: '/images/products/1.jpg',
    price_cents: 99900,
    stock: 5,
  },
  {
    sku: 'SC-BOOK-NOVEL',
    name: 'Paperback Novel',
    description:
      'This season\u2019s most talked-about novel in a light, travel-friendly paperback.',
    image_url: '/images/products/2.jpg',
    price_cents: 45000,
    stock: 70,
  },
  {
    sku: 'SC-NOTE-SET',
    name: 'Hardcover Notebook Set',
    description: 'Three dotted A5 notebooks with lay-flat binding and 120 gsm paper.',
    image_url: '/images/products/3.jpg',
    price_cents: 29900,
    stock: 120,
  },
  {
    sku: 'SC-BLOCKS-500',
    name: 'Building Blocks Set',
    description: 'Five hundred bricks in 12 colours, with ideas for 30 builds. Ages 6 and up.',
    image_url: '/images/products/4.jpg',
    price_cents: 119900,
    stock: 22,
  },
  {
    sku: 'SC-YOGA-MAT',
    name: 'Yoga Mat',
    description: 'Cushioned 6 mm mat with a non-slip surface on both sides and a carry strap.',
    image_url: '/images/products/5.jpg',
    price_cents: 89900,
    stock: 35,
  },
  {
    sku: 'SC-SERUM-C',
    name: 'Vitamin C Serum',
    description: 'Brightening serum with 15% vitamin C and hyaluronic acid. Fragrance free.',
    image_url: '/images/products/6.jpg',
    price_cents: 69900,
    stock: 48,
  },
  {
    sku: 'SC-LAMP-DESK',
    name: 'Desk Lamp',
    description: 'Adjustable LED desk lamp with three colour temperatures and a USB charging port.',
    image_url: '/images/products/7.jpg',
    price_cents: 94900,
    stock: 30,
  },
  {
    sku: 'SC-WATCH-S2',
    name: 'Smart Watch',
    description:
      'Heart-rate, sleep and step tracking with a 7-day battery and phone notifications.',
    image_url: '/images/products/8.jpg',
    price_cents: 364900,
    stock: 18,
  },
  {
    sku: 'SC-BOTTLE-750',
    name: 'Water Bottle',
    description: 'Double-wall stainless steel keeps drinks cold for 24 hours or hot for 12.',
    image_url: '/images/products/9.jpg',
    price_cents: 49900,
    stock: 60,
  },
  {
    sku: 'SC-BACKPACK',
    name: 'Travel Backpack',
    description:
      'Water-resistant 28 L backpack with a padded 16-inch laptop sleeve and luggage strap.',
    image_url: '/images/products/10.jpg',
    price_cents: 129900,
    stock: 25,
  },
  {
    sku: 'SC-OVERSHIRT',
    name: 'Linen Overshirt',
    description: 'Breathable linen-cotton overshirt with two chest pockets. Relaxed fit.',
    image_url: '/images/products/11.jpg',
    price_cents: 149500,
    stock: 40,
  },
  {
    sku: 'SC-SNEAKER-01',
    name: 'Air Classic Sneakers',
    description:
      'Low-top leather sneakers with a cushioned sole. A classic that goes with everything.',
    image_url: '/images/products/12.jpg',
    price_cents: 629500,
    stock: 14,
  },
  {
    sku: 'SC-EARBUDS-01',
    name: 'Wireless Earbuds',
    description: 'True wireless earbuds with 30 hours of total playtime and a pocket-size case.',
    image_url: '/images/products/14.jpg',
    price_cents: 189900,
    stock: 40,
  },
  {
    sku: 'SC-ANC-HEADPHONES',
    name: 'Wireless Noise-Cancelling Headphones',
    description:
      'Premium over-ear headphones with active noise cancellation, 30-hour battery life, and soft memory-foam cushions for all-day comfort.',
    image_url: '/images/products/13.jpg',
    price_cents: 319900,
    stock: 12,
  },
];

exports.seed = async function seed(knex) {
  if (process.env.NODE_ENV === 'production') {
    console.log('Skipping the sample catalog: NODE_ENV is production.');
    return;
  }

  const existing = new Set(
    (await knex('products').select('sku')).map((row) => row.sku.toUpperCase()),
  );
  let added = 0;

  for (const { stock, ...product } of SAMPLE_PRODUCTS) {
    if (existing.has(product.sku.toUpperCase())) continue;
    await knex.transaction(async (trx) => {
      const [productId] = await trx('products').insert(product);
      await trx('inventory').insert({ product_id: productId, on_hand: stock });
    });
    added += 1;
  }

  console.log(`Sample catalog: ${added} added, ${SAMPLE_PRODUCTS.length - added} already present.`);
};
