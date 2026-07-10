#!/usr/bin/env node
// v1.5.2 陆衡（Sprint B-1 P0）：把 public/data/china-regions.json 灌进 cities 表（首次幂等）
// 用法：npm run seed:cities
//
// 读 public/data/china-regions.json（4 级树 province → city → district → county）
// 扁平化为 INSERT IGNORE 行（region_code UNIQUE 保证幂等，重跑不重复）
// 默认 agent_id=null（首次 seed），后续 admin 新增代理时再 UPDATE 锁

import 'dotenv/config';
import mysql from 'mysql2/promise';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REGIONS_JSON = path.join(__dirname, '..', '..', 'public', 'data', 'china-regions.json');

export function flattenRegionTree(tree) {
  const flat = [];
  function walk(node, level, parentCode) {
    if (!node) return;
    const nodeLevel = Number.isFinite(Number(node.level)) ? Number(node.level) : level;
    const nodeParent = node.parent != null ? String(node.parent) : parentCode;
    if (node.code && node.name) {
      flat.push({ code: String(node.code), name: String(node.name), level: nodeLevel, parentCode: nodeParent });
    }
    const children = Array.isArray(node.children) ? node.children : [];
    for (const c of children) walk(c, nodeLevel + 1, String(node.code || parentCode || ''));
  }
  // 支持两种 JSON 形态：① 顶层是数组 ② 顶层 { provinces: [...] }
  const roots = Array.isArray(tree) ? tree : (tree.provinces || tree.regions || []);
  for (const r of roots) walk(r, 1, null);
  return flat;
}

export function mysqlConfigFromEnv(env = process.env) {
  return {
    host: env.MYSQL_HOST || '127.0.0.1',
    port: Number(env.MYSQL_PORT || 3306),
    user: env.MYSQL_USER || 'pet_paradise',
    password: env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: env.MYSQL_DATABASE || 'pet_paradise_dev',
  };
}

export async function seedCitiesFromRegions(conn, flatRows) {
  if (!conn || typeof conn.execute !== 'function' || typeof conn.query !== 'function') {
    throw new Error('seedCitiesFromRegions requires a mysql connection');
  }
  const flat = Array.isArray(flatRows) ? flatRows : [];
  let attempted = 0;
  let affectedRows = 0;
  let changedRows = 0;
  for (const r of flat) {
    if (!r?.code || !r?.name) continue;
    const [result] = await conn.execute(
      `INSERT INTO cities (region_code, name, level, parent_code)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         level=VALUES(level),
         parent_code=VALUES(parent_code)`,
      [String(r.code), String(r.name), Number(r.level || 0), r.parentCode ? String(r.parentCode) : null]
    );
    attempted += 1;
    affectedRows += Number(result?.affectedRows || 0);
    changedRows += Number(result?.changedRows || 0);
  }
  const [cnt] = await conn.query('SELECT COUNT(*) AS n FROM cities');
  const tableRows = Number(cnt?.[0]?.n || 0);
  return { ok: true, attempted, affectedRows, changedRows, tableRows };
}

async function main() {
  if (!fs.existsSync(REGIONS_JSON)) {
    console.error(`[seed:cities] regions json not found: ${REGIONS_JSON}`);
    process.exit(2);
  }
  const tree = JSON.parse(fs.readFileSync(REGIONS_JSON, 'utf8'));
  const flat = flattenRegionTree(tree);
  console.log(`[seed:cities] parsed ${flat.length} rows from ${REGIONS_JSON}`);

  const conn = await mysql.createConnection(mysqlConfigFromEnv());
  try {
    const result = await seedCitiesFromRegions(conn, flat);
    console.log(`[seed:cities] DONE. Tried ${result.attempted} / affected ${result.affectedRows} / changed ${result.changedRows} / Table now has ${result.tableRows} rows`);
  } finally { await conn.end(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch(e => { console.error(e); process.exit(1); });
}
