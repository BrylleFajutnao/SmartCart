'use strict';

const { expireStaleReservations } = require('./orders.service');
const { RESERVATION_SWEEP_INTERVAL_SEC } = require('./settings');

/**
 * Releases unpaid holds on a timer inside the API process. Safe with several server instances
 * (each order is re-checked under its row lock). When BullMQ is in place (flowchart B2/C3), a
 * repeatable job can call expireStaleReservations() instead; then set
 * RESERVATION_SWEEP_INTERVAL_SEC=0.
 *
 * @returns {() => void} stops the timer
 */
function startReservationSweeper({ intervalSec = RESERVATION_SWEEP_INTERVAL_SEC, logger = console } = {}) {
  if (!intervalSec) return () => {};

  let running = false;
  async function sweep() {
    if (running) return; // previous run still going
    running = true;
    try {
      const expired = await expireStaleReservations();
      if (expired > 0) logger.info(`Released ${expired} expired reservation(s)`);
    } catch (err) {
      logger.error('Reservation sweep failed:', err);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(sweep, intervalSec * 1000);
  timer.unref();
  sweep();
  return () => clearInterval(timer);
}

module.exports = { startReservationSweeper };
