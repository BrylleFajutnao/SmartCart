'use strict';

module.exports = {
  ...require('./db'),
  ...require('./errors'),
  ...require('./users'),
  ...require('./products'),
  ...require('./orders'),
  ...require('./priority'),
};
