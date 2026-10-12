'use strict';

const { effectiveVipTier } = require('./users.service');

/*
 * Queue priority.
 *
 * orders.priority_score: higher = more urgent (easy to reason about and to sort in SQL).
 * BullMQ is the opposite: 1 is the most urgent and 2,097,151 the least. Priority 0 means
 * "no priority", and BullMQ runs those jobs BEFORE every prioritized job, so order jobs must
 * never use it. toBullmqPriority() converts and never returns 0. Jobs with equal priority run
 * in the order they were added.
 */
const BULLMQ_MAX_PRIORITY = 2_097_151;
const BULLMQ_BASE = 1_000_000;

// Starting point only: tune these with the business (order value, shipping speed, ...).
const VIP_TIER_SCORE = Object.freeze({ none: 0, silver: 100, gold: 200, platinum: 300 });

/** Score stored on the order at checkout. */
function computePriorityScore({ user, now = new Date() }) {
  return VIP_TIER_SCORE[effectiveVipTier(user, now)] ?? 0;
}

function toBullmqPriority(priorityScore) {
  return Math.min(BULLMQ_MAX_PRIORITY, Math.max(1, BULLMQ_BASE - Math.trunc(priorityScore)));
}

/**
 * Deterministic BullMQ jobId, so adding the same order twice is a no-op while the job exists.
 * BullMQ rejects purely numeric custom ids and ids containing ":".
 */
function orderJobId(orderId) {
  return `order-${orderId}`;
}

module.exports = { VIP_TIER_SCORE, computePriorityScore, toBullmqPriority, orderJobId };
