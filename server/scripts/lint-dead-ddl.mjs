#!/usr/bin/env node
// v1.4.27 柯林（NG P0 治本 backlog C-4 · 第 23 坑预防）：dead DDL 自动检测
//
// 用途：grep extended-schema.mjs 的 DDL_XXX 常量列表 + 真实表名（CREATE TABLE IF NOT EXISTS xxx），
//      然后 grep persistence/*.mjs 看每张表是否有对应 hydrator/persister 引用。
//      差集自动列出 — 让 PM 第一时间发现新 DDL 没 persister 的 dead DDL 现象。
//
// 用法：npm run verify:dead-ddl
//
// 退出码：
//   0 = 所有 DDL 都有 persister 配对
//   1 = 发现 dead DDL（CI 应失败）
//   2 = 脚本本身异常（路径不存在等）
//
// 背景（第 23 坑）：建表 ≠ 持久化。DDL+hydrator+persister+migrate 4 件齐才算真持久化。
//   v1.4.0/v1.4.1/v1.4.22 共 3 次复发；v1.4.27 入坑册并 ship 此脚本治本。

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, '..', '..');
const SCHEMA_PATH = join(REPO_ROOT, 'server', 'store', 'extended-schema.mjs');
const PERSISTENCE_DIR = join(REPO_ROOT, 'server', 'store', 'persistence');

function fail(code, msg) {
  console.error(msg);
  process.exit(code);
}

if (!existsSync(SCHEMA_PATH)) fail(2, `[lint-dead-ddl] schema not found: ${SCHEMA_PATH}`);
if (!existsSync(PERSISTENCE_DIR)) fail(2, `[lint-dead-ddl] persistence dir not found: ${PERSISTENCE_DIR}`);

console.log('[lint-dead-ddl] scanning...');

// 1) 解析 extended-schema.mjs 找所有 DDL_XXX 常量 + 表名
const schemaSrc = readFileSync(SCHEMA_PATH, 'utf8');
const ddlConstants = [];
// match `export const DDL_FOO = `...CREATE TABLE IF NOT EXISTS foo_bar (... )` ;`
const ddlRe = /export\s+const\s+(DDL_[A-Z_]+)\s*=\s*`([^`]+)`/g;
let m;
while ((m = ddlRe.exec(schemaSrc)) !== null) {
  const constName = m[1];
  const body = m[2];
  const tableMatch = body.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/i);
  if (tableMatch) {
    ddlConstants.push({ constName, tableName: tableMatch[1] });
  } else {
    ddlConstants.push({ constName, tableName: null });
  }
}

if (!ddlConstants.length) fail(2, '[lint-dead-ddl] no DDL constants found — schema may be malformed');

// 2) verify ALL_DDL 数组是否含全部 DDL_*
const allDdlMatch = schemaSrc.match(/(?:export\s+const\s+)?ALL_DDL\s*=\s*\[([\s\S]*?)\]/);
const allDdlIncluded = new Set();
if (allDdlMatch) {
  const arrBody = allDdlMatch[1];
  for (const { constName } of ddlConstants) {
    if (arrBody.includes(constName)) allDdlIncluded.add(constName);
  }
}

// 3) 扫 persistence/*.mjs 看每张表是否有 select/insert 引用
const persistenceFiles = readdirSync(PERSISTENCE_DIR).filter(f => f.endsWith('.mjs') && f !== 'index.mjs');
const tableMentioned = new Map(); // tableName → [fileNames]

for (const f of persistenceFiles) {
  const src = readFileSync(join(PERSISTENCE_DIR, f), 'utf8');
  for (const { tableName } of ddlConstants) {
    if (!tableName) continue;
    // 严格匹配 SQL 操作（避免子串误匹配，如 'orders' 出现在 'order_by'）
    const re = new RegExp(`\\b(FROM|INTO|UPDATE|TABLE|DELETE\\s+FROM)\\s+${tableName}\\b`, 'i');
    if (re.test(src)) {
      const list = tableMentioned.get(tableName) || [];
      list.push(f);
      tableMentioned.set(tableName, list);
    }
  }
}

// 4) 报表
const reportLines = [];
const deadDdl = [];
const orphanAllDdl = [];

reportLines.push('━━━ DDL 持久化 audit 报告 ━━━\n');
reportLines.push(`扫描时间：${new Date().toISOString()}`);
reportLines.push(`DDL 常量总数：${ddlConstants.length}`);
reportLines.push(`persistence 模块数：${persistenceFiles.length}\n`);

reportLines.push('| DDL 常量 | 表名 | ALL_DDL 包含 | persister 引用 | 状态 |');
reportLines.push('|---|---|---|---|---|');

for (const { constName, tableName } of ddlConstants) {
  const inAllDdl = allDdlIncluded.has(constName);
  const refFiles = tableName ? (tableMentioned.get(tableName) || []) : [];
  const refLabel = refFiles.length ? refFiles.join(', ') : '[X] 无';
  let status = '[OK]';
  if (!inAllDdl) {
    status = '[WARN] ALL_DDL 漏';
    orphanAllDdl.push(constName);
  }
  if (!refFiles.length) {
    status = '[DEAD DDL]';
    deadDdl.push({ constName, tableName });
  }
  reportLines.push(`| ${constName} | ${tableName || '(无法解析)'} | ${inAllDdl ? 'Y' : 'N'} | ${refLabel} | ${status} |`);
}

reportLines.push('');
console.log(reportLines.join('\n'));

if (deadDdl.length || orphanAllDdl.length) {
  console.error('\n━━━ [X] 检测到问题 ━━━');
  if (deadDdl.length) {
    console.error(`\n[DEAD DDL] (${deadDdl.length}) — 有 DDL 但无 persister 引用：`);
    deadDdl.forEach(d => console.error(`  - ${d.constName} (table: ${d.tableName})`));
    console.error('  修法：在 persistence/<name>.mjs 写 hydrator/persister 引用此表，并 register');
  }
  if (orphanAllDdl.length) {
    console.error(`\n[WARN] ALL_DDL 漏 (${orphanAllDdl.length}) — DDL 定义但未加入 ALL_DDL 数组：`);
    orphanAllDdl.forEach(c => console.error(`  - ${c}`));
    console.error('  修法：在 extended-schema.mjs ALL_DDL 数组追加');
  }
  process.exit(1);
}

console.log('\n[OK] 全部 DDL 都有 persister 配对，无 dead DDL');
process.exit(0);
