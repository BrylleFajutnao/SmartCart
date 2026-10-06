'use strict';

require('../db/config'); // loads .env

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

const STORE_CURRENCY = (process.env.STORE_CURRENCY || 'PHP').trim().toUpperCase();
if (!/^[A-Z]{3}$/.test(STORE_CURRENCY)) {
  throw new Error(`STORE_CURRENCY must be a 3-letter ISO 4217 code, got "${STORE_CURRENCY}"`);
}

module.exports = {
  STORE_CURRENCY,
  RESERVATION_HOLD_SECONDS: positiveInt('RESERVATION_HOLD_SECONDS', 900),
};
