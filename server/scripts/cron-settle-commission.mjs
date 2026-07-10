// server/scripts/cron-settle-commission.mjs
//
// v1.5.1 林墨（NG: 取消 cron 依赖）：本脚本已改为"可选" — 主链路走 inline 懒触发
// （server/routes/commission-lazy-check.mjs::ensurePendingCommissionSettled）。
// NG 不在宝塔加计划任务也能正常工作 — 用户每次访问 /api/wallet 或
// /api/agent/commission 时自动扫一次 7 天到期 pending → settled。
// 此脚本保留作 admin 手工触发兜底（用户长期不登录、需统一清算的边角场景用）。
//
// v1.5.0 林墨（NG 代理系统）：分佣到期结算 cron
//
// 背景：
//   commission_history.status='pending' + 7 天保护期，到期改 settled +
//   user_wallet.pending_cny → balance_cny。
//
//   NG 规则：created_at < NOW() - INTERVAL 7 DAY 的 pending 行全部 settle。
//
// 用法：
//   node server/scripts/cron-settle-commission.mjs
//
// 建议触发频率：每天 1:00（避开支付高峰期）
//   Linux crontab：    0 1 * * * cd /path/to/pet-paradise && node server/scripts/cron-settle-commission.mjs >> /var/log/pet-paradise-cron.log 2>&1
//   宝塔定时任务：     频率"每日 1:00"，命令 `node server/scripts/cron-settle-commission.mjs`
//   Windows 计划任务： 触发器"每天 01:00"，操作 `node server\scripts\cron-settle-commission.mjs`
//
// 容错：
//   - 缺表（commission_history / user_wallet）→ 安静退出 0
//   - 单行结算失败不阻塞其他行（每行独立 try/catch）
//   - 钱包行不存在 → 跳过该笔 + audit 报警（不应该发生 — 落账时同时建钱包）

import 'dotenv/config';
import mysql from 'mysql2/promise';

const PROTECTION_DAYS = Number(process.env.COMMISSION_PROTECTION_DAYS || 7);

function getMysqlConfig() {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  };
}

async function main() {
  const conn = await mysql.createConnection(getMysqlConfig());
  let settledCount = 0;
  let failedCount = 0;
  let totalAmount = 0;
  try {
    let pendings;
    try {
      const [rows] = await conn.query(
        `SELECT id, beneficiary_user_id, commission_cny, order_id
         FROM commission_history
         WHERE status='pending' AND created_at < (NOW() - INTERVAL ? DAY)`,
        [PROTECTION_DAYS]
      );
      pendings = rows;
    } catch (e) {
      if (e && e.code === 'ER_NO_SUCH_TABLE') {
        console.warn(`[cron-settle-commission] commission_history table missing, skip. ${new Date().toISOString()}`);
        return;
      }
      throw e;
    }

    if (!pendings.length) {
      console.log(`[cron-settle-commission] no pending-to-settle, ok at ${new Date().toISOString()}`);
      return;
    }

    for (const row of pendings) {
      try {
        const amt = parseFloat(row.commission_cny) || 0;
        if (amt <= 0) {
          // 0 元也标 settled，但不动钱包
          await conn.execute(
            `UPDATE commission_history SET status='settled', settled_at=NOW() WHERE id=?`,
            [row.id]
          );
          settledCount++;
          continue;
        }

        // 钱包行必须存在（落账时就建了）；不存在则 audit 报警
        const [wallets] = await conn.query(
          `SELECT user_id, balance_cny, pending_cny FROM user_wallet WHERE user_id=?`,
          [row.beneficiary_user_id]
        );
        if (!wallets.length) {
          console.warn(`[cron-settle-commission] wallet missing for user ${row.beneficiary_user_id} (row ${row.id})`);
          failedCount++;
          continue;
        }
        const w = wallets[0];
        const pending = parseFloat(w.pending_cny) || 0;
        const balance = parseFloat(w.balance_cny) || 0;
        const usableFromPending = Math.min(pending, amt);
        const newPending = Math.round((pending - usableFromPending) * 100) / 100;
        const newBalance = Math.round((balance + usableFromPending) * 100) / 100;

        await conn.execute(
          `UPDATE user_wallet
           SET pending_cny=?, balance_cny=?, updated_at=CURRENT_TIMESTAMP(3)
           WHERE user_id=?`,
          [newPending, newBalance, row.beneficiary_user_id]
        );
        await conn.execute(
          `UPDATE commission_history SET status='settled', settled_at=NOW() WHERE id=?`,
          [row.id]
        );

        // audit
        try {
          await conn.execute(
            `INSERT INTO audit_events (event_type, target_user_id, entity_type, entity_id, payload, created_at)
             VALUES ('commission.settled.cron', ?, 'commission_history', ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))`,
            [
              row.beneficiary_user_id,
              String(row.id),
              JSON.stringify({
                amountCny: amt,
                orderId: row.order_id,
                pendingBefore: pending, pendingAfter: newPending,
                balanceBefore: balance, balanceAfter: newBalance,
              }),
            ]
          );
        } catch (auditErr) {
          console.warn(`[cron-settle-commission] audit insert failed for row ${row.id}:`, auditErr.message);
        }

        settledCount++;
        totalAmount += amt;
      } catch (rowErr) {
        failedCount++;
        console.error(`[cron-settle-commission] failed row ${row.id}:`, rowErr.message);
      }
    }

    console.log(
      `[cron-settle-commission] settled ${settledCount} rows, total ¥${totalAmount.toFixed(2)} (failed=${failedCount}) at ${new Date().toISOString()}`
    );
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('[cron-settle-commission] fatal:', e);
  process.exit(1);
});
