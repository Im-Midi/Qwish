// server/store/persistence/payment-providers.mjs
// v1.4.6 陆衡（全员 debug）：payment_providers 真表 hydrate/persist
//
// 背景（陆衡 audit 发现 — 第 23 坑 dead DDL 第 3 次复发）：
//   v1.3.45 韩明落了 store/payment-providers.mjs，提供 ensureProvidersSeeded(db) +
//   publicProvidersView + mergeProviderConfig 一整套逻辑，admin-orders.mjs 路由
//   `/api/admin/payment-providers` 也接通。但唯独缺持久化：
//     - 既无 DDL（extended-schema.mjs ALL_DDL 无此表）
//     - 也无 hydrator（mysql-store.mjs loadDb 后 db.paymentProviders=undefined）
//     - 也无 persister（saveMysqlDb 不写）
//   只靠每次 admin 路由 registerAdminOrdersRoutes line 108 mutateDb(ensureProvidersSeeded)
//   往 db.paymentProviders 默认 seed 3 个 enabled=false 行，admin PATCH 改的真凭证
//   全部活在 saveMysqlDb 没人接的回收站里 —— server 重启就丢。
//   v1.4.1 orders 真表上线 + 真 SDK 接入后，payment-callbacks.mjs 调 getProviderRawConfig
//   会返回 enabled:false / config:{} —— 真支付直接断。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * hydrate：从 payment_providers 表读 → 覆盖 db.paymentProviders 数组
//             （以表为权威源；缺表/缺行时静默 — 之后 ensureProvidersSeeded 走默认 seed）
//   * persist：把 db.paymentProviders 数组 UPSERT 回表
//
// 表 DDL：DDL_PAYMENT_PROVIDERS 已在 server/store/extended-schema.mjs，
//        ensureExtendedSchemaOnce 在 loadMysqlDb 首次跑时自动建表。
//
// 兼容 / 容错（第 11 坑：缺表/缺列必须 fallback，不阻塞 boot）：
//   * 表不存在 → hydrator 留 db.paymentProviders 为旧值（route 端 ensureProvidersSeeded 兜底）
//   * config 列旧版本可能写成 string 或 null → parse 兜底
//   * persister 缺表静默退化，单行错误也不阻塞其它行

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

function parseConfig(raw) {
  if (raw == null) return {};
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return j && typeof j === 'object' ? j : {};
    } catch { return {}; }
  }
  return {};
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      'SELECT id, type, display_name, enabled, sandbox_mode, config, updated_at FROM payment_providers'
    );
    if (rows.length === 0) return; // 让 ensureProvidersSeeded 走默认 seed
    db.paymentProviders = rows.map(r => ({
      id: r.id,
      type: r.type,
      displayName: r.display_name || '',
      enabled: !!r.enabled,
      sandboxMode: !!r.sandbox_mode,
      config: parseConfig(r.config),
      updatedAt: toIsoOrNull(r.updated_at),
    }));
  } catch (e) {
    if (e && (e.code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(e.message || ''))) return;
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.paymentProviders) ? db.paymentProviders : [];
  for (const p of list) {
    if (!p || !p.id) continue;
    try {
      await conn.execute(
        `INSERT INTO payment_providers (id, type, display_name, enabled, sandbox_mode, config, updated_at)
         VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE
           type=VALUES(type),
           display_name=VALUES(display_name),
           enabled=VALUES(enabled),
           sandbox_mode=VALUES(sandbox_mode),
           config=VALUES(config),
           updated_at=CURRENT_TIMESTAMP(3)`,
        [
          String(p.id).slice(0, 32),
          String(p.type || p.id).slice(0, 32),
          String(p.displayName || '').slice(0, 60),
          p.enabled ? 1 : 0,
          p.sandboxMode ? 1 : 0,
          JSON.stringify(p.config || {}),
        ]
      );
    } catch (e) {
      if (e && (e.code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(e.message || ''))) {
        console.warn('[persistence/payment-providers] 表不存在，跳过 persist（等下次 ensureExtendedSchema 建表）');
        return;
      }
      console.warn(`[persistence/payment-providers] persist 单行失败 id=${p.id}: ${e.message}`);
    }
  }
});
