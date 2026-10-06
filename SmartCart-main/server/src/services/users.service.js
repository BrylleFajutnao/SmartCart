'use strict';

const { db } = require('../db/knex');
const { ValidationError, NotFoundError } = require('./errors');
const { toPositiveId } = require('./validate');

const ROLES = Object.freeze(['customer', 'staff', 'admin']);
const STAFF_ROLES = Object.freeze(['staff', 'admin']);
const VIP_TIERS = Object.freeze(['none', 'silver', 'gold', 'platinum']);

async function getUserById(userId) {
  const id = toPositiveId(userId, 'userId');
  return (await db('users').where({ id }).first()) ?? null;
}

/**
 * Map a verified Firebase ID token to a users row, creating the row on first sight.
 * The auth middleware calls this on every authenticated request.
 *
 * It reads first, so the steady state (user exists, nothing changed) never writes and never
 * burns AUTO_INCREMENT values. Two first requests racing each other are fine: the unique key
 * on firebase_uid turns the second insert into a no-op.
 * Soft-deleted users are returned too: the middleware refuses them.
 *
 * @param {{ uid: string, email?: string, name?: string }} decodedToken
 */
async function upsertUserFromFirebase(decodedToken) {
  const uid = decodedToken?.uid;
  if (typeof uid !== 'string' || uid.length === 0 || uid.length > 128) {
    throw new ValidationError('Invalid Firebase UID');
  }
  const email = typeof decodedToken.email === 'string' ? decodedToken.email.slice(0, 320) : null;
  const displayName = typeof decodedToken.name === 'string' ? decodedToken.name.slice(0, 255) : null;

  const existing = await db('users').where({ firebase_uid: uid }).first();
  if (existing) {
    const patch = {};
    if (email !== null && email !== existing.email) patch.email = email;
    if (displayName !== null && displayName !== existing.display_name) patch.display_name = displayName;
    if (Object.keys(patch).length === 0) return existing;
    await db('users').where({ id: existing.id }).update(patch);
    return db('users').where({ id: existing.id }).first();
  }

  await db.raw(
    'INSERT INTO users (firebase_uid, email, display_name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = id',
    [uid, email, displayName],
  );
  return db('users').where({ firebase_uid: uid }).first();
}

async function setUserRole(userId, role) {
  const id = toPositiveId(userId, 'userId');
  if (!ROLES.includes(role)) throw new ValidationError(`role must be one of: ${ROLES.join(', ')}`);
  const matched = await db('users').where({ id }).update({ role });
  if (matched === 0) throw new NotFoundError('User not found');
  return getUserById(id);
}

/**
 * @param {number} userId
 * @param {{ tier: 'none'|'silver'|'gold'|'platinum', expiresAt?: Date|null }} vip
 */
async function setVipStatus(userId, { tier, expiresAt = null }) {
  const id = toPositiveId(userId, 'userId');
  if (!VIP_TIERS.includes(tier)) throw new ValidationError(`tier must be one of: ${VIP_TIERS.join(', ')}`);
  if (expiresAt !== null && !(expiresAt instanceof Date && !Number.isNaN(expiresAt.getTime()))) {
    throw new ValidationError('expiresAt must be a valid Date or null');
  }
  const matched = await db('users').where({ id }).update({
    vip_tier: tier,
    vip_expires_at: tier === 'none' ? null : expiresAt,
  });
  if (matched === 0) throw new NotFoundError('User not found');
  return getUserById(id);
}

/** The tier that counts right now: an expired VIP is a regular customer. */
function effectiveVipTier(user, now = new Date()) {
  if (!user || !user.vip_tier || user.vip_tier === 'none') return 'none';
  if (user.vip_expires_at && new Date(user.vip_expires_at).getTime() <= now.getTime()) return 'none';
  return user.vip_tier;
}

const isStaff = (user) => STAFF_ROLES.includes(user?.role);

/** JSON shape for the React app. The numeric id never leaves the server. */
function serializeUser(user, now = new Date()) {
  return {
    firebaseUid: user.firebase_uid,
    email: user.email,
    displayName: user.display_name,
    role: user.role,
    vipTier: user.vip_tier,
    vipActive: effectiveVipTier(user, now) !== 'none',
    vipExpiresAt: user.vip_expires_at,
    createdAt: user.created_at,
  };
}

module.exports = {
  ROLES,
  STAFF_ROLES,
  VIP_TIERS,
  getUserById,
  upsertUserFromFirebase,
  setUserRole,
  setVipStatus,
  effectiveVipTier,
  isStaff,
  serializeUser,
};
