// server/scripts/cron-expire-vip.mjs
// v1.4.0 韩明：每次执行扫一次 user_memberships，过期就降为 free + 写 audit
//
// 背景：
//   NG 现场反馈 "VIP 设了重启就没"。v1.4 把 VIP 数据迁到 user_memberships 真表后，
//   还需要一个定时收割任务，把 expires_at < NOW() 的非 free 用户自动降级，
//   并往 audit_events 留痕。
//
// 用法：
//   node server/scripts/cron-expire-vip.mjs
//
// 建议触发频率（粒度 5 分钟即可）：
//   Linux crontab：   `*/5 * * * * cd /path/to/pet-paradise && node server/scripts/cron-expire-vip.mjs >> /var/log/pet-paradise-cron.log 2>&1`
//   Windows 计划任务： 触发器 = "每 5 分钟"，操作 = `node server\\scripts\\cron-expire-vip.mjs`
//                    （工作目录为项目根；建议输出重定向到 logs\\cron-expire-vip.log）
//   pm2 cron mode：   pm2 start server/scripts/cron-expire-vip.mjs --cron "*/5 * * * *" --no-autorestart
//
// 注意（窗口期）：
//   此脚本绕过 mysql-store 的 hydrator / persister，直接 SQL UPDATE 真表。
//   server 进程下一次 loadMysqlDb（重启 / 任意非 user_memberships 全表 reload）时
//   会重新 hydrate 看到新 tier=free；但中间已经在 server 内存里的 db.users[i].membership
//   会有最长 ~5 min 窗口期不一致 —— 业务可接受。
//   如果要立即生效，可在 server/index.mjs 加 setInterval 内置 cron（v1.5 增量）。
//
// 容错：
//   * 表不存在（mysql-store ensureExtendedSchema 还没跑过）→ 输出友好提示 + 退出 0
//   * 单行 UPDATE 失败不影响其他行（每行独立 try/catch）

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

function parseHistory(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j : [];
    } catch { return []; }
  }
  return [];
}

async function main() {
  const conn = await mysql.createConnection(getMysqlConfig());
  let downgradedCount = 0;
  let failedCount = 0;
  try {
    // 找出已过期但 tier 还不是 free 的用户
    let expired;
    try {
      const [rows] = await conn.query(
        `SELECT user_id, tier, expires_at, history FROM user_memberships
         WHERE tier <> 'free' AND expires_at IS NOT NULL AND expires_at < NOW()`
      );
      expired = rows;
    } catch (e) {
      if (e && e.code === 'ER_NO_SUCH_TABLE') {
        console.warn(`[cron-expire-vip] user_memberships table missing (ensureExtendedSchema not yet run?), skip. ${new Date().toISOString()}`);
        return;
      }
      throw e;
    }

    if (!expired.length) {
      console.log(`[cron-expire-vip] no expired VIP, ok at ${new Date().toISOString()}`);
      return;
    }

    for (const row of expired) {
      try {
        // history 追加一条 cron-auto-expire 事件（保留最近 50 条）
        const history = parseHistory(row.history);
        history.push({
          tier: 'free',
          expiresAt: null,
          grantedByAdmin: null,
          grantedAt: new Date().toISOString(),
          reason: `cron expired (was ${row.tier})`,
          mode: 'cron-auto-expire',
        });

        await conn.execute(
          `UPDATE user_memberships
           SET tier='free',
               expires_at=NULL,
               auto_renew=0,
               history=CAST(? AS JSON),
               updated_at=CURRENT_TIMESTAMP(3)
           WHERE user_id = ?`,
          [JSON.stringify(history.slice(-50)), row.user_id]
        );

        // audit_events 追加（表字段：event_type / actor_user_id / target_user_id /
        //                      school_id / entity_type / entity_id / payload / created_at）
        try {
          await conn.execute(
            `INSERT INTO audit_events (event_type, actor_user_id, target_user_id, school_id, entity_type, entity_id, payload, created_at)
             VALUES ('membership.expired', NULL, ?, NULL, 'user_memberships', ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))`,
            [
              row.user_id,
              String(row.user_id),
              JSON.stringify({
                prevTier: row.tier,
                expiredAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : (row.expires_at || null),
                source: 'cron-expire-vip',
              }),
            ]
          );
        } catch (auditErr) {
          // audit 写失败不阻塞主降级流程（audit 表缺失或 payload schema 兼容问题）
          console.warn(`[cron-expire-vip] audit insert failed for user ${row.user_id}:`, auditErr.message);
        }

        downgradedCount++;
      } catch (rowErr) {
        failedCount++;
        console.error(`[cron-expire-vip] failed to expire user ${row.user_id}:`, rowErr.message);
      }
    }

    console.log(
      `[cron-expire-vip] expired ${downgradedCount} VIP → free (failed=${failedCount}) at ${new Date().toISOString()}`
    );
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('[cron-expire-vip] fatal:', e);
  process.exit(1);
});
