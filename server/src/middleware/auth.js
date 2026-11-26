'use strict';

const { UnauthorizedError, ForbiddenError } = require('../services/errors');
const { upsertUserFromFirebase } = require('../services/users.service');

const BEARER = /^Bearer\s+(\S+)$/i;

/** Firebase rejected the token itself (expired, malformed, revoked...), as opposed to a server fault. */
function isTokenError(err) {
  return typeof err?.code === 'string' && err.code.startsWith('auth/') && err.code !== 'auth/internal-error';
}

/**
 * Builds the middleware that requires `Authorization: Bearer <Firebase ID token>`.
 * On success: req.auth = decoded token claims, req.user = the MySQL users row (created on first
 * sign-in), so routes get the role and VIP status from MySQL, not from the client.
 *
 * @param {(idToken: string) => Promise<{ uid: string, email?: string, name?: string }>} verifyIdToken
 *   Firebase Admin's verifier in the app; tests inject a stub.
 */
function createRequireAuth(verifyIdToken) {
  return async function requireAuth(req, res, next) {
    try {
      const match = BEARER.exec(req.get('authorization') ?? '');
      if (!match) {
        throw new UnauthorizedError('Missing "Authorization: Bearer <Firebase ID token>" header');
      }

      let decoded;
      try {
        decoded = await verifyIdToken(match[1]);
      } catch (err) {
        if (!isTokenError(err)) throw err; // misconfiguration or outage: let it surface as a 500
        throw new UnauthorizedError('Invalid or expired ID token', { reason: err.code.slice('auth/'.length) });
      }

      const user = await upsertUserFromFirebase(decoded);
      if (user.deleted_at) throw new ForbiddenError('This account has been disabled');

      req.auth = decoded;
      req.user = user;
      next();
    } catch (err) {
      next(err); // hand every failure to Express's error handler
    }
  };
}

/** Use after requireAuth: allow only the given MySQL roles. */
function requireRole(...roles) {
  return function checkRole(req, res, next) {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError(`Requires role: ${roles.join(' or ')}`));
    }
    next();
  };
}

module.exports = { createRequireAuth, requireRole };