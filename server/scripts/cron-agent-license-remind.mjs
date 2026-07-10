// server/scripts/cron-agent-license-remind.mjs
//
// v1.5.1 林墨（NG: 取消 cron 依赖）：本脚本已改为"可选" — 主链路走 inline 懒触发
// （server/routes/commission-lazy-check.mjs::ensureAgentExpiryChecked 返回 daysToExpire）。
// NG 不在宝塔加计划任务也能正常工作 — 代理每次访问 /api/agent/me 时拿到
// daysToExpire + expireBannerLevel（ok/notice/warn/critical/expired），前端
// renderAgentDashView 据此显示警示 banner。
// 此脚本保留作 admin 手工触发兜底（需主动 push 站内信、用户长期不登录的边角场景用）。
//
// v1.5.0 林墨（NG 代理系统）：代理到期提醒 cron
//
// 背景：
//   代理身份到期前 30d / 7d / 1d 三个节点发提醒站内信（让代理有时间续费），
//   避免到期日才发现。同一节点只发 1 次（用 audit_events 去重）。
//
// 用法：
//   node server/scripts/cron-agent-license-remind.mjs
//
// 建议触发频率：每天 9:00（白天发提醒效果好）
//   Linux crontab：    0 9 * * * cd /path/to/pet-paradise && node server/scripts/cron-agent-license-remind.mjs >> /var/log/pet-paradise-cron.log 2>&1
//   宝塔定时任务：     频率"每日 9:00"，命令 `node server/scripts/cron-agent-license-remind.mjs`
//   Windows 计划任务： 触发器"每天 09:00"，操作 `node server\scripts\cron-agent-license-remind.mjs`
//
// 去重：
//   audit_events.event_type='agent.license.remind' + payload.daysLeft 标节点。
//   同一 agent + 同一 daysLeft 24h 内不重发。
//
// 容错：
//   - 缺表（agents）→ 安静退出 0
//   - 单行失败不阻塞其他行

import 'dotenv/config';
import mysql from 'mysql2/promise';

// 提醒节点（剩余天数）
const REMIND_DAYS = [30, 7, 1];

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
  let remindedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  try {
    // 对每个提醒节点扫一次：licensed_until 在 (now+N-1d, now+N+1d) 内的 active 代理
    for (const days of REMIND_DAYS) {
      let due;
      try {
        const [rows] = await conn.query(
          `SELECT id, user_id, title, licensed_until
           FROM agents
           WHERE status='active'
             AND licensed_until IS NOT NULL
             AND licensed_until BETWEEN (NOW() + INTERVAL ? DAY) AND (NOW() + INTERVAL ? DAY)`,
          [days, days + 1]
        );
        due = rows;
      } catch (e) {
        if (e && e.code === 'ER_NO_SUCH_TABLE') {
          console.warn(`[cron-agent-license-remind] agents table missing, skip. ${new Date().toISOString()}`);
          return;
        }
        throw e;
      }

      for (const row of due) {
        try {
          // 去重：查 24h 内同 agent + 同 daysLeft 是否已发
          const [dupRows] = await conn.query(
            `SELECT id FROM audit_events
             WHERE event_type='agent.license.remind'
               AND entity_id=?
               AND created_at > (NOW() - INTERVAL 24 HOUR)
               AND JSON_EXTRACT(payload, '$.daysLeft') = ?
             LIMIT 1`,
            [String(row.id), days]
          );
          if (dupRows.length > 0) {
            skippedCount++;
            continue;
          }

          await conn.execute(
            `INSERT INTO audit_events (event_type, target_user_id, entity_type, entity_id, payload, created_at)
             VALUES ('agent.license.remind', ?, 'agents', ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))`,
            [
              row.user_id,
              String(row.id),
              JSON.stringify({
                daysLeft: days,
                title: row.title,
                licensedUntil: row.licensed_until instanceof Date
                  ? row.licensed_until.toISOString() : String(row.licensed_until),
                inboxMessage: `提醒：您的代理身份（${row.title || '代理'}）还剩 ${days} 天到期（${row.licensed_until}），请提前续费`,
              }),
            ]
          );
          remindedCount++;
        } catch (rowErr) {
          failedCount++;
          console.error(`[cron-agent-license-remind] failed agent ${row.id} days=${days}:`, rowErr.message);
        }
      }
    }

    console.log(
      `[cron-agent-license-remind] reminded ${remindedCount} agents (skipped=${skippedCount}, failed=${failedCount}) at ${new Date().toISOString()}`
    );
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('[cron-agent-license-remind] fatal:', e);
  process.exit(1);
});
