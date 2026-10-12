'use strict';

const express = require('express');
const usersRoutes = require('./users.routes');
const productsRoutes = require('./products.routes');
const ordersRoutes = require('./orders.routes');
const stockRoutes = require('./stock.routes');

/** Everything under /api. `requireAuth` is injected so tests can swap the token verifier. */
module.exports = function createApiRouter({ requireAuth }) {
  const router = express.Router();
  router.use('/users', usersRoutes({ requireAuth }));
  router.use('/products', productsRoutes());
  router.use('/orders', ordersRoutes({ requireAuth }));
  router.use('/stock', stockRoutes({ requireAuth }));
  return router;
};
