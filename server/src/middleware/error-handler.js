'use strict';

const { SmartCartError } = require('../services/errors');

/** Unknown route: JSON 404 instead of Express's HTML page. */
function notFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` },
  });
}

/**
 * Every error ends here. Errors the services throw on purpose carry a safe code and status;
 * body-parser errors become 4xx; anything else is logged and hidden behind a generic 500.
 * Express recognises error middleware by its four parameters.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof SmartCartError) {
    const error = { code: err.code, message: err.message };
    if (err.details !== undefined) error.details = err.details;
    return res.status(err.httpStatus).json({ error });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' } });
  }
  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: err.message } });
  }

  console.error(`${req.method} ${req.originalUrl} failed:`, err);
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
}

module.exports = { notFound, errorHandler };
