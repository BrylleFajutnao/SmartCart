'use strict';

const knex = require('knex');
const { buildConfig } = require('../db/config');

/** The app's single connection pool. */
const db = knex(buildConfig());

const RETRYABLE_CODES = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);

/** Export these to your metrics system. A steady stream of retries means lock contention. */
const metrics = { transactionRetries: 0 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `work(trx)` in a transaction: commit when it resolves, rollback when it throws.
 *
 * InnoDB aborts a transaction on deadlock (and a statement on lock-wait timeout). Both are safe to
 * retry from the top, so the whole transaction is re-run up to `retries` times with jittered
 * backoff. `work` must therefore have no side effects outside the database (no emails, no queue
 * jobs): do those after this returns.
 */
async function withTransaction(work, { retries = 3 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.transaction(work);
    } catch (err) {
      if (!RETRYABLE_CODES.has(err.code) || attempt >= retries) throw err;
      metrics.transactionRetries += 1;
      await sleep(10 * 2 ** attempt + Math.floor(Math.random() * 25));
    }
  }
}

module.exports = { db, withTransaction, metrics };
