'use strict';

const express = require('express');
const { serializeUser } = require('../services/users.service');

module.exports = function usersRoutes({ requireAuth }) {
  const router = express.Router();

  // GET /api/users/me: profile of the signed-in user, mapped from the Firebase UID.
  // requireAuth creates the row on first sign-in and keeps email/name in sync with the token.
  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: serializeUser(req.user) });
  });

  return router;
};
