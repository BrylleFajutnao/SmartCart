'use strict';

const express = require('express');
const { getStock, adjustStock, serializeStock } = require('../services/stock.service');
const { NotFoundError } = require('../services/errors');
const { requireRole } = require('../middleware/auth');

module.exports = function stockRoutes({ requireAuth }) {
  const router = express.Router();

  // GET /api/stock/:productId: real-time availability, read from MySQL on every call.
  router.get('/:productId', async (req, res) => {
    const stock = await getStock(req.params.productId);
    if (!stock || !stock.is_active) throw new NotFoundError('Product not found');
    res.set('Cache-Control', 'no-store').json({ stock: serializeStock(stock) });
  });

  // POST /api/stock/:productId/adjust  { delta: 10 } restock, { delta: -2 } write off.
  // Staff/admin only. Refused (409) if it would drop below what open orders have reserved.
  router.post('/:productId/adjust', requireAuth, requireRole('staff', 'admin'), async (req, res) => {
    const stock = await adjustStock(req.params.productId, req.body?.delta);
    res.json({ stock: serializeStock(stock, { includeCounts: true }) });
  });

  return router;
};
