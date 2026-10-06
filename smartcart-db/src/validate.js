'use strict';

const { ValidationError } = require('./errors');

/** Accepts a positive integer or a digit string (e.g. req.params.id). */
function toPositiveId(value, name = 'id') {
  const n = typeof value === 'string' && /^\d{1,15}$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new ValidationError(`${name} must be a positive integer`);
  }
  return n;
}

function assertNonNegativeInt(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(`${name} must be a non-negative integer`);
  }
  return value;
}

function assertString(value, name, { min = 1, max }) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) {
    throw new ValidationError(`${name} must be a string of ${min}-${max} characters`);
  }
  return value;
}

module.exports = { toPositiveId, assertNonNegativeInt, assertString };
