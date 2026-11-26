'use strict';

const path = require('path');
const express = require('express');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const serviceAccount = require('../serviceAccountKey.json');
const createApiRouter = require('./routes');
const { createRequireAuth } = require('./middleware/auth');

initializeApp({ credential: cert(serviceAccount) });

const requireAuth = createRequireAuth((token) => getAuth().verifyIdToken(token));

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api', createApiRouter({ requireAuth }));

// Turn thrown errors into JSON responses
app.use((err, req, res, next) => {
  const status = err.status ?? err.statusCode ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));