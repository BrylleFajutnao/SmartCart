'use strict';

const path = require('node:path');
const express = require('express');
const cors = require('cors');
const { db } = require('./db/knex');
const createApiRouter = require('./routes');
const { createRequireAuth } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/error-handler');
const { requestLogger } = require('./middleware/request-logger');
const firebase = require('./services/firebase');

function corsOptions() {
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  // Unset: any origin may call the API (fine for local development, not for production).
  return origins.length > 0 ? { origin: origins } : {};
}

/**
 * Builds the Express app without starting it (src/index.js listens; tests use it directly).
 * @param {object} [options]
 * @param {(idToken: string) => Promise<object>} [options.verifyIdToken] Firebase by default
 * @param {boolean} [options.logRequests]
 */
function createApp({
  verifyIdToken = firebase.verifyIdToken,
  logRequests = process.env.NODE_ENV !== 'test',
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors(corsOptions()));
  app.use(express.json({ limit: '100kb' }));
  if (logRequests) app.use(requestLogger);

  app.get('/health', async (req, res) => {
    try {
      await db.raw('SELECT 1');
      res.json({ status: 'ok', db: 'up' });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'down' });
    }
  });

  // Auth test page: http://localhost:4000/ signs in with Firebase and shows the ID token.
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api', createApiRouter({ requireAuth: createRequireAuth(verifyIdToken) }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
