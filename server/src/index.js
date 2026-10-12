const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const { createApp } = require('./app');
const { db } = require('./db/knex');
const { firebaseAuth } = require('./services/firebase');
const { startReservationSweeper } = require('./services/reservation-sweeper');

// Fail at boot, not on the first signed-in request, if Firebase isn't configured.
firebaseAuth();
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.warn(`Firebase Auth emulator mode: ID tokens are checked against ${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
}

const app = createApp();
const PORT = process.env.PORT || 4000;

const server = app.listen(PORT, (err) => {
  if (err) {
    console.error(`Could not start on port ${PORT}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Server running on port ${PORT}`);
});

const stopSweeper = startReservationSweeper();

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  stopSweeper();
  server.close(() => {
    db.destroy().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
