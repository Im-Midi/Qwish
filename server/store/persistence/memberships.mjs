// server/store/persistence/memberships.mjs
// v1.4.0 陆衡：user_memberships 真表 hydrate/persist
//
// 背景（NG 反馈根因）：
//   v1.3.x 里 admin 给用户加 VIP / 用户充值都是写 u.profile.membership / u.membership 到
//   users.meta JSON 列。一旦 MySQL 实例缺 users.meta 列（第 11 坑 fallback 警告）或
//   切换 store 模式，membership 数据 100% 蒸发 —— NG 现场看到的"重启就没了"就是这个。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * hydrate：从 user_memberships 表读 → 挂回 db.users[i].membership /
//     db.users[i].profile.membership（双挂兼容现有读路径）
//   * persist：把 db.users[i].membership 写回 user_memberships 表（UPSERT）
//   * 仍保留 users.meta JSON 里的 membership 副本（saveDb upsertUser 一并写），
//     作为回滚兜底；以 user_memberships 表为权威源（hydrate 时覆盖 meta 值）。
//
// 表 DDL：DDL_USER_MEMBERSHIPS 已在 server/store/extended-schema.mjs，
//        ensureExtendedSchemaOnce 在 loadMysqlDb 首次跑时自动建表，本模块不再重建。
//
// 兼容 / 容错：
//   * 缺表 → 整个 mysql-store 框架 try/catch 包了 hydrator/persister，不阻塞 boot
//     （第 11 坑教训）
//   * history 列可能被旧版写成 string 或 null，做一道 parse 兜底
//   * 老 DB 行 expires_at 可能是 Date / string 两种，都收

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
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

registerHydrator(async (conn, db) => {
  const [rows] = await conn.query(
    'SELECT user_id, tier, expires_at, auto_renew, purchased_at, history, updated_at FROM user_memberships'
  );
  const byUser = new Map();
  for (const r of rows) {
    byUser.set(Number(r.user_id), {
      tier: r.tier || 'free',
      expiresAt: toIsoOrNull(r.expires_at),
      autoRenew: !!r.auto_renew,
      purchasedAt: toIsoOrNull(r.purchased_at),
      history: parseHistory(r.history),
      updatedAt: toIsoOrNull(r.updated_at),
    });
  }
  for (const u of db.users || []) {
    const m = byUser.get(Number(u.id));
    if (m) {
      u.membership = m;
      if (!u.profile || typeof u.profile !== 'object') u.profile = {};
      u.profile.membership = m;
    }
  }
});

registerPersister(async (conn, db) => {
  for (const u of db.users || []) {
    const m = u.membership || u.profile?.membership;
    if (!m || !m.tier) continue;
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
  }
});
