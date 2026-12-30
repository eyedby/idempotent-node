'use strict';

function createAppletRegistry(pool) {
  return {
    async lookup(wallet, appletCode) {
      const [rows] = await pool.execute(
        "SELECT w.account_status,w.amok_status,a.applet_code,a.enabled AS applet_enabled,p.permission_status FROM wallets w CROSS JOIN applets a LEFT JOIN applet_permissions p ON p.wallet_address=w.wallet_address AND p.applet_id=a.applet_id WHERE w.wallet_address=? AND a.applet_code=?",
        [wallet, appletCode]
      );
      if (rows.length !== 1) return null;
      return {
        ...rows[0],
        applet_enabled: rows[0].applet_enabled === 1
      };
    }
  };
}

module.exports = { createAppletRegistry };
