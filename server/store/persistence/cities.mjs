// server/store/persistence/cities.mjs
//
// v1.5.0 陆衡（NG 代理系统）：cities 表 hydrate + persist
//
// 背景：4 级行政区划（省/市/区/县）。林墨 china-regions.json 一次性 seed。
// admin 派工签约代理时把 cities.agent_id 设为 agent.id —— 1 region 独家锁。
//
// 模式（与 agents / orders 同构）：
//   - registerHydrator：boot 时 SELECT * FROM cities → db.cities[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 注：cities 表行数大（全国 3000+ 县区），seed 阶段一次性写入；运行时主要 mutate agent_id 字段。
//
// 第 11 坑（缺表 fallback）：MySQL 缺 cities 表 → ER_NO_SUCH_TABLE 安静降级，db.cities=[]。
//
// 字段映射（db.cities[].* ↔ cities.*）：
//   id           ↔ id          (AUTO_INCREMENT PK)
//   regionCode   ↔ region_code (UNIQUE，GB/T 2260-2007)
//   name         ↔ name
//   level        ↔ level       (1省/2市/3区/4县)
//   parentCode   ↔ parent_code
//   agentId      ↔ agent_id    (弱引用 agents.id；1:1 独家锁)
//   createdAt    ↔ created_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toNum(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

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
      `SELECT id, region_code, name, level, parent_code, agent_id, created_at FROM cities ORDER BY region_code`
    );
    db.cities = rows.map(r => ({
      id: Number(r.id),
      regionCode: r.region_code,
      name: r.name || '',
      level: Number(r.level || 0),
      parentCode: r.parent_code || null,
      agentId: toNum(r.agent_id),
      createdAt: toIso(r.created_at),
    }));
    db.nextCityId = (db.cities || []).reduce((m, c) => Math.max(m, Number(c.id) || 0), 0) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.cities = db.cities || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  // v1.5.2 陆衡（Sprint B-1 P0 footgun 修）：
  // 旧实现 KEEP-set DELETE 极危险 —— 若 db.cities 空 / 极少（hydrator 失败 / 初次 boot 没 seed），
  // 会一键清掉 cities 表 3000 行 seed（灾难）。
  // 改为：先查库内行数，三层 safety check，仅在"明显安全"时才执行 DELETE，UPSERT 永远执行。
  const list = Array.isArray(db.cities) ? db.cities : [];
  const keepCodes = list.map(c => String(c.regionCode || '')).filter(Boolean);

  // 先查库内行数，决定是否安全执行 KEEP-set DELETE
  let existingN = 0;
  try {
    const [existCount] = await conn.query('SELECT COUNT(*) AS n FROM cities');
    existingN = Number(existCount[0]?.n || 0);
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { existingN = 0; }
    else { throw e; }
  }

  // 三层 safety：任何一条命中 → 跳过 DELETE（保护现有 seed 数据）
  //   1. list 空 + 库有数据 → 极可能 hydrator 失败 / 内存树没装载，不能清
  //   2. list < 10 行 + 库 ≥ 100 行 → 防 seed 一键清（典型场景：boot 早期，cities 还没 hydrate 完）
  //   3. list 大幅缩水（< 库的 80%）→ 防业务 bug 大批量丢数据（正常 admin 操作只动 agent_id，不会缩 20%）
  const skipDelete =
    (keepCodes.length === 0 && existingN > 0) ||
    (keepCodes.length < 10 && existingN > 100) ||
    (existingN > 0 && keepCodes.length / existingN < 0.8);

  if (!skipDelete && keepCodes.length) {
    const placeholders = keepCodes.map(() => '?').join(',');
    await conn.query(`DELETE FROM cities WHERE region_code NOT IN (${placeholders})`, keepCodes);
  } else if (skipDelete) {
    // 不抛错也不静默，留 warning 方便 ops 排查（若运行时反复打印 → 说明 hydrator/seed 有 bug）
    console.warn(`[cities persister] SKIP DELETE for safety. list=${keepCodes.length} db=${existingN}`);
  }
  // 永远跑 UPSERT（即使 skip DELETE，新增/改名/agentId 变化仍要落库）
  for (const c of list) {
    if (!c || !c.regionCode) continue;
    await conn.execute(
      `INSERT INTO cities (region_code, name, level, parent_code, agent_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         level=VALUES(level),
         parent_code=VALUES(parent_code),
         agent_id=VALUES(agent_id)`,
      [
        String(c.regionCode).slice(0, 20),
        String(c.name || '').slice(0, 60),
        Number(c.level || 0),
        c.parentCode ? String(c.parentCode).slice(0, 20) : null,
        toNum(c.agentId),
        c.createdAt ? new Date(c.createdAt) : new Date(),
      ]
    );
  }
});
