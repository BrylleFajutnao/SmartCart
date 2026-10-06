'use strict';

// Used by the Knex CLI (npm run db:migrate, db:rollback, db:seed). The app uses src/db.js.
module.exports = require('./db/config').buildConfig();
