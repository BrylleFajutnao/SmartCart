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

/** Optional integer query parameter (?limit=24). Missing: fallback. Invalid: 400. */
function parseQueryInt(value, name, { min, max, fallback }) {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^-?\d{1,15}$/.test(value)) {
    throw new ValidationError(`${name} must be an integer`);
  }
  const n = Number(value);
  if (n < min || n > max) throw new ValidationError(`${name} must be between ${min} and ${max}`);
  return n;
}

module.exports = { toPositiveId, assertNonNegativeInt, assertString, parseQueryInt };
