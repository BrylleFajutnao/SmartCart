'use strict';

// Used by the Knex CLI (npm run db:migrate, db:rollback, db:seed). The app uses src/db/knex.js.
module.exports = require('./src/db/config').buildConfig();
