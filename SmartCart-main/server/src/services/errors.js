'use strict';

/**
 * Errors thrown on purpose. The error middleware sends `code`, `message` and `details` to the
 * client with `httpStatus`. Anything else (driver errors, CHECK violations) is a bug: 500.
 */
class SmartCartError extends Error {
  constructor(message, { code, httpStatus, details } = {}) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.httpStatus = httpStatus;
    if (details !== undefined) this.details = details;
  }
}

class ValidationError extends SmartCartError {
  constructor(message, details) {
    super(message, { code: 'VALIDATION_FAILED', httpStatus: 400, details });
  }
}

class UnauthorizedError extends SmartCartError {
  constructor(message = 'Sign in required', details) {
    super(message, { code: 'UNAUTHENTICATED', httpStatus: 401, details });
  }
}

class ForbiddenError extends SmartCartError {
  constructor(message = 'You do not have access to this resource') {
    super(message, { code: 'FORBIDDEN', httpStatus: 403 });
  }
}

class NotFoundError extends SmartCartError {
  constructor(message) {
    super(message, { code: 'NOT_FOUND', httpStatus: 404 });
  }
}

class ConflictError extends SmartCartError {
  constructor(message, code = 'CONFLICT', details) {
    super(message, { code, httpStatus: 409, details });
  }
}

class OutOfStockError extends SmartCartError {
  /** @param {Array<{productId: number, sku: string, requested: number, available: number}>} shortages */
  constructor(shortages) {
    super('Not enough stock for one or more items', {
      code: 'OUT_OF_STOCK',
      httpStatus: 409,
      details: shortages,
    });
  }
}

class ProductUnavailableError extends SmartCartError {
  constructor(productIds) {
    super('One or more products are unavailable', {
      code: 'PRODUCT_UNAVAILABLE',
      httpStatus: 409,
      details: { productIds },
    });
  }
}

class InvalidOrderStateError extends SmartCartError {
  constructor(order, action) {
    super(`Cannot ${action} an order that is ${order.status}`, {
      code: 'INVALID_ORDER_STATE',
      httpStatus: 409,
      details: { status: order.status, action },
    });
  }
}

module.exports = {
  SmartCartError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  OutOfStockError,
  ProductUnavailableError,
  InvalidOrderStateError,
};
