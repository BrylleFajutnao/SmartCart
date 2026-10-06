'use strict';

const path = require('node:path');

// Load .env from the project root when present. Real environment variables always win.
try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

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
 * Knex config shared by the CLI (knexfile.js), the app (src/db.js) and the tests.
 */
function buildConfig({ database = process.env.DB_NAME } = {}) {
  for (const name of ['DB_USER', 'DB_PASSWORD']) {
    if (process.env[name] === undefined) {
      throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    }
  }
  if (!database) throw new Error('Missing DB_NAME. Copy .env.example to .env and fill it in.');

  const lockWaitTimeoutSec = positiveIntFromEnv('DB_LOCK_WAIT_TIMEOUT_SEC', 10);

  return {
    client: 'mysql2',
    connection: {
      host: process.env.DB_HOST || '127.0.0.1',
      port: positiveIntFromEnv('DB_PORT', 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database,
      timezone: 'Z', // JS Date <-> DATETIME is always UTC
      supportBigNumbers: true, // BIGINT comes back as a number while it is a safe integer
      typeCast: castTinyIntToBoolean,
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
