'use strict';

/**
 * users: one row per Firebase account.
 * Firebase owns identity (sign-in, passwords, email verification). MySQL owns what the app
 * decides about the person: role, VIP status, and the link from orders to a customer.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('users', (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.comment('App users keyed by Firebase UID. Firebase owns identity; MySQL owns role and VIP status.');

    t.bigIncrements('id');
    t.string('firebase_uid', 128).notNullable().collate('utf8mb4_bin')
      .comment('Firebase Auth UID (case-sensitive)');
    t.string('email', 320).nullable()
      .comment('Mirror of the Firebase email. Not unique: Firebase is the source of truth');
    t.string('display_name', 255).nullable();
    t.enu('role', ['customer', 'staff', 'admin']).notNullable().defaultTo('customer');
    t.enu('vip_tier', ['none', 'silver', 'gold', 'platinum']).notNullable().defaultTo('none');
    t.datetime('vip_expires_at', { precision: 3 }).nullable()
      .comment('NULL = no expiry. The tier only counts while this is in the future');
    t.datetime('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
    t.datetime('updated_at', { precision: 3 }).notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'));
    t.datetime('deleted_at', { precision: 3 }).nullable()
      .comment('Soft delete. Rows are kept because orders reference them');

    t.unique(['firebase_uid'], { indexName: 'uq_users_firebase_uid' });
    t.index(['email'], 'idx_users_email');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('users');
};
