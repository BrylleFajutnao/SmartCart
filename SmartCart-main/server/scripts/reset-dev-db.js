'use strict';

// Drops every SmartCart table, re-runs all migrations and loads the sample catalog.
// Development only: refuses to run when NODE_ENV=production.
const knex = require('knex');
const { buildConfig } = require('../src/db/config');

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset the database: NODE_ENV is production.');
  }
  const config = buildConfig();
  const db = knex(config);
  try {
    console.log(`Resetting database "${config.connection.database}"...`);
    await db.migrate.rollback(undefined, true);
    const [, applied] = await db.migrate.latest();
    console.log(`Migrations applied: ${applied.length}`);
    await db.seed.run();
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
