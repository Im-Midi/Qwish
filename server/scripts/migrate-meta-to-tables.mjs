// server/scripts/migrate-meta-to-tables.mjs
// v1.4.0 陆衡：一次性把 users.meta.membership / users.profile.membership 等
// JSON 副本灌进对应独立表（user_memberships 为主，其他表由各 Agent 补 case）。
//
// 用法（NG 现场）：
//   cd D:\pet-paradise\pet-paradise
//   node server/scripts/migrate-meta-to-tables.mjs
//
// 幂等：ON DUPLICATE KEY UPDATE，重复跑无副作用。
// 不依赖任何新增 npm 包（mysql2 / dotenv 在 package.json 已有）。
//
// 退出码：0 成功；1 异常。
//
// 注意：脚本只直接连 MySQL（不经过 store/loadDb），避开 hydrator 链路，纯做
// JSON → 表的迁移补全。运行前确保 user_memberships 表已建（首次 boot 会建）。

import 'dotenv/config';
import mysql from 'mysql2/promise';

function safeParse(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch { return null; }
  }
  return null;
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  });
  try {
    // 嗅探 users 表实际列（第 11 坑：meta 列在老 DB 可能不存在）
    let hasMeta = false, hasProfile = false;
    try {
      const [cols] = await conn.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'`
      );
      const names = new Set(cols.map(c => c.COLUMN_NAME));
      hasMeta = names.has('meta');
      hasProfile = names.has('profile');
    } catch (e) {
      console.warn('[migrate-meta-to-tables] column probe failed (non-fatal):', e.message);
    }

    const selectCols = ['id'];
    if (hasProfile) selectCols.push('profile');
    if (hasMeta) selectCols.push('meta');
    if (!hasProfile && !hasMeta) {
      console.warn('[migrate-meta-to-tables] users 表既无 profile 也无 meta 列 —— 无 JSON 副本可迁，退出');
      return;
    }

    const [users] = await conn.query(`SELECT ${selectCols.join(', ')} FROM users`);
    let memCount = 0, skipMeta = 0;
    for (const u of users) {
      const meta = hasMeta ? safeParse(u.meta) : null;
      const profile = hasProfile ? safeParse(u.profile) : null;
      if (!meta && !profile) { skipMeta++; continue; }
      // 优先 profile.membership（admin grant 写这里），否则回退到 meta.membership
      const m = (profile && profile.membership) || (meta && meta.membership);
      if (m && m.tier) {
        await conn.execute(
          `INSERT INTO user_memberships (user_id, tier, expires_at, auto_renew, purchased_at, history, updated_at)
           VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))
           ON DUPLICATE KEY UPDATE
             tier=VALUES(tier),
             expires_at=VALUES(expires_at),
             auto_renew=VALUES(auto_renew),
             purchased_at=VALUES(purchased_at),
             history=VALUES(history),
             updated_at=CURRENT_TIMESTAMP(3)`,
          [
            Number(u.id),
            String(m.tier || 'free').toLowerCase(),
            m.expiresAt ? new Date(m.expiresAt) : null,
            m.autoRenew ? 1 : 0,
            m.purchasedAt ? new Date(m.purchasedAt) : null,
            JSON.stringify(Array.isArray(m.history) ? m.history.slice(-50) : []),
          ]
        );
        memCount++;
      }
    }
    console.log(`[migrate-meta-to-tables] memberships migrated: ${memCount}, users skipped (no meta/profile): ${skipMeta}, total users: ${users.length}`);
  } finally {
    await conn.end();
  }
}

main().catch(e => {
  console.error('[migrate-meta-to-tables] FAILED:', e);
  process.exit(1);
});
