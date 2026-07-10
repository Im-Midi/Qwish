// server/store/persistence/invite-bindings.mjs
//
// v1.5.0 陆衡（NG 代理系统）：invite_bindings 表 hydrate + persist
//
// 背景：谁邀请谁。一级直推。invitee_user_id PK 防多重绑定。
// 注册时使用 invite_code 触发；后端校验 invitee != inviter。
//
// 模式（与 agents / cities / invite-codes 同构）：
//   - registerHydrator：boot 时 SELECT * FROM invite_bindings → db.inviteBindings[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 invite_bindings 表 → ER_NO_SUCH_TABLE 降级。
//
// 字段映射（db.inviteBindings[].* ↔ invite_bindings.*）：
//   inviteeUserId   ↔ invitee_user_id   (PK)
//   inviterUserId   ↔ inviter_user_id
//   boundAt         ↔ bound_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toIso(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v;
  if (v.toISOString) return v.toISOString();
  return null;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT invitee_user_id, inviter_user_id, bound_at FROM invite_bindings ORDER BY bound_at`
    );
    db.inviteBindings = rows.map(r => ({
      inviteeUserId: Number(r.invitee_user_id),
      inviterUserId: Number(r.inviter_user_id),
      boundAt: toIso(r.bound_at),
    }));
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.inviteBindings = db.inviteBindings || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.inviteBindings) ? db.inviteBindings : [];
  const keepIds = list.map(b => Number(b.inviteeUserId)).filter(Number.isFinite);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM invite_bindings WHERE invitee_user_id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM invite_bindings');
  }
  for (const b of list) {
    if (!Number.isFinite(Number(b.inviteeUserId)) || !Number.isFinite(Number(b.inviterUserId))) continue;
    await conn.execute(
      `INSERT INTO invite_bindings (invitee_user_id, inviter_user_id, bound_at)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         inviter_user_id=VALUES(inviter_user_id),
         bound_at=VALUES(bound_at)`,
      [
        Number(b.inviteeUserId),
        Number(b.inviterUserId),
        b.boundAt ? new Date(b.boundAt) : new Date(),
      ]
    );
  }
});
