'use strict';

const { createAppletRegistry } = require('./applets/registry');

function createRegistry(pool) {
  const appletRegistry = createAppletRegistry(pool);
  return {
    lookupApplet: (wallet, appletCode) => appletRegistry.lookup(wallet, appletCode),

    async observe(wallet, balance) {
      if (balance.verified !== true) return null;
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();

        if (balance.eligible === true) {
          await db.execute(
            "INSERT INTO wallets(wallet_address,amok_status,verified_at) VALUES (?,'eligible',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE amok_status='eligible',verified_at=UTC_TIMESTAMP()",
            [wallet]
          );

          await db.execute(
            "INSERT INTO applet_permissions(wallet_address,applet_id) SELECT wallet_address,1 FROM wallets WHERE wallet_address=? AND account_status='active' AND amok_status='eligible' ON DUPLICATE KEY UPDATE applet_id=applet_permissions.applet_id",
            [wallet]
          );
        } else {
          await db.execute(
            "UPDATE wallets SET amok_status='ineligible',verified_at=UTC_TIMESTAMP() WHERE wallet_address=?",
            [wallet]
          );
        }

        const [rows] = await db.execute(
          "SELECT w.account_status,w.amok_status,p.permission_status FROM wallets w LEFT JOIN applet_permissions p ON p.wallet_address=w.wallet_address AND p.applet_id=1 WHERE w.wallet_address=?",
          [wallet]
        );

        await db.commit();
        return {
          recorded: rows.length === 1,
          ...(rows[0] || {})
        };
      } catch (e) {
        await db.rollback();
        throw e;
      } finally {
        db.release();
      }
    },

    close: () => pool.end()
  };
}

function fromEnvironment() {
  if (process.env.IDEMPOTENT_MYSQL !== '1') return null;

  if (!process.env.IDEMPOTENT_DB_PASSWORD)
    throw Error('DB_PASSWORD_REQUIRED');

  const port = Number(process.env.IDEMPOTENT_DB_PORT || 3306);

  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('INVALID_DB_PORT');

  const pool = require('mysql2/promise').createPool({
    host: '127.0.0.1',
    port,
    user: 'idempotent_app',
    database: 'd9_supabase',
    password: process.env.IDEMPOTENT_DB_PASSWORD,
    connectionLimit: 4,
    connectTimeout: 5000
  });

  return createRegistry(pool);
}

module.exports = { createRegistry, fromEnvironment };
