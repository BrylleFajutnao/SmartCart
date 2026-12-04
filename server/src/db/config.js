'use strict';

const path = require('node:path');

// server/.env. Real environment variables always win over the file.
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

function positiveIntFromEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

// mysql2 returns TINYINT(1) as 0/1. Turn it into a real boolean (products.is_active).
function castTinyIntToBoolean(field, next) {
  if (field.type === 'TINY' && field.length === 1) {
    const value = field.string();
    return value === null ? null : value === '1';
  }
  return next();
}

/**
 * Knex config shared by the CLI (knexfile.js), the app (src/db/knex.js) and the tests.
 */
function buildConfig({ database = process.env.DB_NAME } = {}) {
  for (const name of ['DB_USER', 'DB_PASSWORD']) {
    if (process.env[name] === undefined) {
      throw new Error(`Missing ${name}. Copy server/.env.example to server/.env and fill it in.`);
    }
  }
  if (!database) throw new Error('Missing DB_NAME. Copy server/.env.example to server/.env and fill it in.');

  const lockWaitTimeoutSec = positiveIntFromEnv('DB_LOCK_WAIT_TIMEOUT_SEC', 10);
  const host = process.env.DB_HOST || '127.0.0.1';
  // MySQL 8's default login (caching_sha2_password) needs the server's RSA key after every MySQL
  // restart. mysql2 3.26+ won't fetch it over plain TCP. On this machine (local MySQL or Docker's
  // port mapping) nobody sits in between, so allow it there; elsewhere use TLS (DB_SSL=true).
  const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(host);
  const ssl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined;

  return {
    client: 'mysql2',
    connection: {
      host,
      port: positiveIntFromEnv('DB_PORT', 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database,
      timezone: 'Z', // JS Date <-> DATETIME is always UTC
      supportBigNumbers: true, // BIGINT comes back as a number while it is a safe integer
      typeCast: castTinyIntToBoolean,
      ...(ssl ? { ssl } : { allowPublicKeyRetrieval: isLocal }),
    },
    pool: {
      min: 0,
      max: positiveIntFromEnv('DB_POOL_MAX', 10),
      // Every pooled connection: UTC for NOW()/CURRENT_TIMESTAMP, and fail fast on lock waits
      // (InnoDB's default is 50s, far too long for a checkout request).
      afterCreate(conn, done) {
        conn.query(
          `SET time_zone = '+00:00', innodb_lock_wait_timeout = ${lockWaitTimeoutSec}`,
          (err) => done(err, conn),
        );
      },
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.join(__dirname, 'seeds'),
    },
  };
}

module.exports = { buildConfig };
