'use strict';

const express = require('express');
const {
  checkout,
  findOrderForViewer,
  cancelOrderForViewer,
  serializeOrder,
} = require('../services/orders.service');
const { NotFoundError } = require('../services/errors');

module.exports = function ordersRoutes({ requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  // POST /api/orders/checkout
  // Body: { items: [{ productId, quantity }] }. Prices, discounts and shipping are server-side.
  // Header Idempotency-Key (recommended): a new UUID per checkout attempt. Retrying with the
  // same key returns the same order (200, replayed: true) instead of reserving stock twice.
  router.post('/checkout', async (req, res) => {
    const { order, replayed } = await checkout({
      user: req.user,
      items: req.body?.items,
      idempotencyKey: req.get('idempotency-key') ?? null,
    });
    res
      .status(replayed ? 200 : 201)
      .location(`/api/orders/${order.public_id}`)
      .json({ order: serializeOrder(order), replayed });
  });

  // GET /api/orders/:id (the order's public UUID): owner, staff or admin.
  router.get('/:id', async (req, res) => {
    const order = await findOrderForViewer(req.params.id, req.user);
    if (!order) throw new NotFoundError('Order not found');
    res.json({ order: serializeOrder(order) });
  });

  // POST /api/orders/:id/cancel: releases the reserved stock right away.
  router.post('/:id/cancel', async (req, res) => {
    const { order } = await cancelOrderForViewer(req.params.id, req.user);
    res.json({ order: serializeOrder(order) });
  });

  return router;
};
