// 张策 PM 一次性脚本（2026-05-24）：
// NG 申请重置 3 个账号密码 → 全部改为 6330055
// 目标：admin（username）/ 15579001118（phone）/ 13320000790（phone）
//
// 用法：
//   node scripts/reset-3-passwords-2026-05-24.mjs
//
// 干完即可删除（一次性工具）。
//
// 同时尝试改 MySQL（DATA_STORE=mysql 主用）+ JSON db.json（备份）两边，
// 任一处失败不阻塞另一处。

import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TARGETS = [
  { kind: 'username', value: 'admin' },
  { kind: 'phone', value: '15579001118' },
  { kind: 'phone', value: '13320000790' },
];
const NEW_PASSWORD = '6330055';

console.log('=========================================');
console.log('  批量重置 3 账号密码 → 6330055');
console.log('  目标：admin / 15579001118 / 13320000790');
console.log('=========================================\n');

// 共享 hash（同密码同一个 hash 即可；bcrypt 每次生成 salt 不同但都能 compare）
// 不过为了 audit log 不同账号有不同 hash，分别生成更稳。

// ---------- MySQL 部分 ----------
const mysqlConfig = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

let mysqlResults = [];
try {
  const conn = await mysql.createConnection(mysqlConfig);
  console.log('[MySQL] 连接成功 →', mysqlConfig.host + ':' + mysqlConfig.port + '/' + mysqlConfig.database);
  for (const t of TARGETS) {
    const hash = await bcrypt.hash(NEW_PASSWORD, 10);
    const where = t.kind === 'username' ? 'username=?' : 'phone=?';
    const param = t.kind === 'username' ? String(t.value).toLowerCase() : String(t.value);
    try {
      const [result] = await conn.execute(`UPDATE users SET password_hash=? WHERE ${where}`, [hash, param]);
      if (result.affectedRows > 0) {
        const [[u]] = await conn.execute(`SELECT id, username, phone FROM users WHERE ${where}`, [param]);
        console.log(`  ✓ [MySQL] ${t.kind}=${t.value} 已重置（id=${u.id}, username=${u.username || '-'}, phone=${u.phone || '-'}）`);
        mysqlResults.push({ ...t, status: 'ok', id: u.id });
      } else {
        console.log(`  ⚠ [MySQL] ${t.kind}=${t.value} 没找到，跳过`);
        mysqlResults.push({ ...t, status: 'not-found' });
      }
    } catch (e) {
      console.log(`  ❌ [MySQL] ${t.kind}=${t.value} 失败：${e.message}`);
      mysqlResults.push({ ...t, status: 'error', error: e.message });
    }
  }
  await conn.end();
} catch (err) {
  console.log('[MySQL] 跳过（连不上 / 未启用 MySQL 模式）：' + err.message);
}

// ---------- JSON db.json 部分（备份兜底）----------
const DB_JSON = path.join(__dirname, '..', 'server', 'data', 'db.json');
let jsonResults = [];
if (existsSync(DB_JSON)) {
  try {
    const raw = readFileSync(DB_JSON, 'utf8');
    const db = JSON.parse(raw);
    if (Array.isArray(db.users)) {
      let mutated = false;
      for (const t of TARGETS) {
        const u = db.users.find(u => {
          if (t.kind === 'username') return String(u.username || '').toLowerCase() === String(t.value).toLowerCase();
          if (t.kind === 'phone') return String(u.phone || '') === String(t.value);
          return false;
        });
        if (u) {
          u.passwordHash = await bcrypt.hash(NEW_PASSWORD, 10);
          mutated = true;
          console.log(`  ✓ [JSON] ${t.kind}=${t.value} 已重置（id=${u.id}, username=${u.username || '-'}, phone=${u.phone || '-'}）`);
          jsonResults.push({ ...t, status: 'ok', id: u.id });
        } else {
          console.log(`  ⚠ [JSON] ${t.kind}=${t.value} 没找到，跳过`);
          jsonResults.push({ ...t, status: 'not-found' });
        }
      }
      if (mutated) {
        // 备份 + 写回
        const bakPath = DB_JSON + '.bak-before-reset-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_' + Date.now().toString(36);
        writeFileSync(bakPath, raw);
        writeFileSync(DB_JSON, JSON.stringify(db, null, 2));
        console.log(`  [JSON] 已写回 ${DB_JSON}（原文件备份到 ${path.basename(bakPath)}）`);
      }
    } else {
      console.log('[JSON] db.json 没有 users 数组，跳过');
    }
  } catch (e) {
    console.log('[JSON] 处理失败：' + e.message);
  }
} else {
  console.log('[JSON] db.json 不存在，跳过');
}

console.log('\n=========================================');
console.log('  汇总');
console.log('=========================================');
console.log('MySQL:', mysqlResults.map(r => `${r.value}=${r.status}`).join(' | ') || '未执行');
console.log('JSON :', jsonResults.map(r => `${r.value}=${r.status}`).join(' | ') || '未执行');
console.log('\n现在用以下登录：');
TARGETS.forEach(t => {
  console.log(`  ${t.kind}: ${t.value}  /  密码: ${NEW_PASSWORD}`);
});
console.log('\n⚠️ 本脚本是一次性工具，跑完可删（不删也无妨，再跑无害）。');
