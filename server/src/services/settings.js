'use strict';

require('../db/config'); // loads server/.env

function intFromEnv(name, fallback, { min }) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${name} must be an integer >= ${min}, got "${raw}"`);
  }
  return value;
}

const STORE_CURRENCY = (process.env.STORE_CURRENCY || 'PHP').trim().toUpperCase();
if (!/^[A-Z]{3}$/.test(STORE_CURRENCY)) {
  throw new Error(`STORE_CURRENCY must be a 3-letter ISO 4217 code, got "${STORE_CURRENCY}"`);
}

module.exports = {
  STORE_CURRENCY,
  /** Flat shipping fee in minor units, decided by the server (never by the client). */
  SHIPPING_FEE_CENTS: intFromEnv('SHIPPING_FEE_CENTS', 0, { min: 0 }),
  RESERVATION_HOLD_SECONDS: intFromEnv('RESERVATION_HOLD_SECONDS', 900, { min: 1 }),
  /** 0 disables the in-process sweeper (e.g. when a BullMQ repeatable job does it instead). */
  RESERVATION_SWEEP_INTERVAL_SEC: intFromEnv('RESERVATION_SWEEP_INTERVAL_SEC', 60, { min: 0 }),
};
