'use strict';

const express = require('express');
const { listProducts, getProductById, serializeProduct } = require('../services/products.service');
const { NotFoundError } = require('../services/errors');
const { parseQueryInt } = require('../services/validate');

module.exports = function productsRoutes() {
  const router = express.Router();

  // GET /api/products?limit=24&cursor=<nextCursor>: active products, newest first.
  router.get('/', async (req, res) => {
    const { items, nextCursor } = await listProducts({
      limit: parseQueryInt(req.query.limit, 'limit', { min: 1, max: 100, fallback: 24 }),
      cursor: req.query.cursor ?? null,
    });
    res.json({ items: items.map(serializeProduct), nextCursor });
  });

  // GET /api/products/:id: product detail. Inactive products look like missing ones.
  router.get('/:id', async (req, res) => {
    const product = await getProductById(req.params.id);
    if (!product || !product.is_active) throw new NotFoundError('Product not found');
    res.json({ product: serializeProduct(product) });
  });

  return router;
};
