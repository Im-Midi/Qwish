// server/scripts/cron-agent-expire.mjs
//
// v1.5.1 林墨（NG: 取消 cron 依赖）：本脚本已改为"可选" — 主链路走 inline 懒触发
// （server/routes/commission-lazy-check.mjs::ensureAgentExpiryChecked）。
// NG 不在宝塔加计划任务也能正常工作 — 代理每次访问 /api/agent/me 时自动检测到期 +
// 写 expired + audit。
// 此脚本保留作 admin 手工触发兜底（用户长期不登录、城市需主动释放的边角场景用）。
//
// v1.5.0 林墨（NG 代理系统）：代理身份到期降级 cron
//
// 背景：
//   agents.licensed_until 是代理合约到期日（默认 licensed_at + 1 年）。
//   到期未续费 → status='active' → 'expired'，cities.agent_id 释放（NULL），
//   不再参与新订单的城市分佣（旧 pending 分佣不受影响 — 那笔订单付款时人还是代理）。
//
// 用法：
//   node server/scripts/cron-agent-expire.mjs
//
// 建议触发频率：每天 1:30（settle 之后 30min）
//   Linux crontab：    30 1 * * * cd /path/to/pet-paradise && node server/scripts/cron-agent-expire.mjs >> /var/log/pet-paradise-cron.log 2>&1
//   宝塔定时任务：     频率"每日 1:30"，命令 `node server/scripts/cron-agent-expire.mjs`
//   Windows 计划任务： 触发器"每天 01:30"，操作 `node server\scripts\cron-agent-expire.mjs`
//
// 容错：
//   - 缺表（agents / cities）→ 安静退出 0
//   - 单行降级失败不阻塞其他行

import 'dotenv/config';
import mysql from 'mysql2/promise';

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
  let expiredCount = 0;
  let failedCount = 0;
  try {
    let expired;
    try {
      const [rows] = await conn.query(
        `SELECT id, user_id, title, licensed_until
         FROM agents
         WHERE status='active' AND licensed_until IS NOT NULL AND licensed_until < NOW()`
      );
      expired = rows;
    } catch (e) {
      if (e && e.code === 'ER_NO_SUCH_TABLE') {
        console.warn(`[cron-agent-expire] agents table missing, skip. ${new Date().toISOString()}`);
        return;
      }
      throw e;
    }

    if (!expired.length) {
      console.log(`[cron-agent-expire] no expired agents, ok at ${new Date().toISOString()}`);
      return;
    }

    for (const row of expired) {
      try {
        // 1) agents.status → expired
        await conn.execute(
          `UPDATE agents SET status='expired', updated_at=CURRENT_TIMESTAMP(3) WHERE id=?`,
          [row.id]
        );
        // 2) cities.agent_id 释放（该代理锁定的所有城市行）
        await conn.execute(
          `UPDATE cities SET agent_id=NULL WHERE agent_id=?`,
          [row.id]
        );

        // 3) 站内信通知代理（user_feedbacks 表是用户→平台，这里需要 inbox 表 —
        //    若无 inbox 表，先 audit_events + 留 TODO 给沈喆补；本轮先 audit）
        try {
          await conn.execute(
            `INSERT INTO audit_events (event_type, target_user_id, entity_type, entity_id, payload, created_at)
             VALUES ('agent.expired', ?, 'agents', ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))`,
            [
              row.user_id,
              String(row.id),
              JSON.stringify({
                title: row.title,
                licensedUntil: row.licensed_until instanceof Date
                  ? row.licensed_until.toISOString() : String(row.licensed_until),
                inboxMessage: `您的代理身份（${row.title || '代理'}）已于 ${row.licensed_until} 到期，请联系管理员续费`,
              }),
            ]
          );
        } catch (auditErr) {
          console.warn(`[cron-agent-expire] audit insert failed for agent ${row.id}:`, auditErr.message);
        }

        expiredCount++;
      } catch (rowErr) {
        failedCount++;
        console.error(`[cron-agent-expire] failed agent ${row.id}:`, rowErr.message);
      }
    }

    console.log(
      `[cron-agent-expire] expired ${expiredCount} agents → expired (failed=${failedCount}) at ${new Date().toISOString()}`
    );
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('[cron-agent-expire] fatal:', e);
  process.exit(1);
});
