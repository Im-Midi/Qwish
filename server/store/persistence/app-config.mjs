// server/store/persistence/app-config.mjs
//
// v1.7.2 陆衡：app_config KV 表 schemaInit + hydrate + persist
//
// 背景（dead DDL 第 23 坑预防）：
//   件2（DeepSeek 每日上限可配）v1.7.2 引入 db.config.deepseekDailyLimit（标量，默认 200），
//   admin PATCH /api/admin/deepseek/daily-limit 写它，knowledge-ladder.mjs getDailyLimit() 读它。
//   但 db.config 在 mysql-store.mjs 从未落库 —— DATA_STORE=mysql 下重启即丢，admin 改的上限白改。
//   本模块为治本：通用 KV 表 app_config（key PK, value JSON），把 db.config 的标量键持久化。
//
// 设计：KV 表（非数组型）。
//   - hydrator：SELECT * FROM app_config → 灌回 db.config[key]（JSON.parse value）
//   - persister：遍历 db.config 的**标量键**（number/string/boolean/null）UPSERT；
//     嵌套对象 / 数组键跳过（那些应有各自专属表，不混进 KV）。
//   - 当前实测 db.config 标量键：deepseekDailyLimit（grep server/ 仅此一处写 db.config.*）。
//     通用 KV 设计保证将来新增标量配置无需再改本模块。
//
// 第 11 坑（缺表 fallback）：缺表 ER_NO_SUCH_TABLE → 静默降级，不阻塞 boot。
//
// 字段映射：
//   config_key  ↔ db.config 的键名 (VARCHAR PK)
//   config_value ↔ JSON.stringify(标量值) (TEXT)

import { registerHydrator, registerPersister, registerSchemaInit } from '../mysql-store.mjs';

const DDL_APP_CONFIG = `CREATE TABLE IF NOT EXISTS app_config (
  config_key VARCHAR(128) NOT NULL PRIMARY KEY,
  config_value TEXT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 标量 = number / string / boolean / null。对象 / 数组不入 KV（应走专属表）。
function isScalar(v) {
  return v === null || ['number', 'string', 'boolean'].includes(typeof v);
}

registerSchemaInit(async (conn) => {
  await conn.query(DDL_APP_CONFIG);
});

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query('SELECT config_key, config_value FROM app_config');
    if (!db.config || typeof db.config !== 'object') db.config = {};
    for (const r of rows) {
      if (!r || r.config_key == null) continue;
      let val = null;
      if (r.config_value != null) {
        try { val = JSON.parse(r.config_value); }
        catch { val = r.config_value; } // 老行非 JSON → 原样字符串兜底
      }
      db.config[r.config_key] = val;
    }
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      if (!db.config || typeof db.config !== 'object') db.config = {};
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const config = (db.config && typeof db.config === 'object') ? db.config : {};
  // 只持久化标量键；嵌套对象/数组跳过（避免误把别的子结构塞进 KV）。
  const keepKeys = [];
  for (const [k, v] of Object.entries(config)) {
    if (!isScalar(v)) continue;
    keepKeys.push(k);
    await conn.execute(
      `INSERT INTO app_config (config_key, config_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE config_value=VALUES(config_value)`,
      [String(k).slice(0, 128), JSON.stringify(v)]
    );
  }
  // KEEP-set DELETE：清掉内存里已不存在的标量配置键
  if (keepKeys.length) {
    const placeholders = keepKeys.map(() => '?').join(',');
    await conn.query(`DELETE FROM app_config WHERE config_key NOT IN (${placeholders})`, keepKeys);
  } else {
    await conn.query('DELETE FROM app_config');
  }
});
