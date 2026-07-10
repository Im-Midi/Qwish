// 张策 PM 第 21 轮 - NG 切到 MySQL 模式后登录"账号或密码错误"，debug 工具
// 用法：node scripts/verify-mysql-users.mjs
// 输出：MySQL users 表里所有账号摘要 + password_hash 长度（不暴露 hash 内容）
import 'dotenv/config';
import mysql from 'mysql2/promise';

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

const conn = await mysql.createConnection(config);
try {
  const [users] = await conn.execute(
    'SELECT id, username, phone, role, school_id, disabled, LENGTH(password_hash) AS pwd_len, LEFT(password_hash, 10) AS pwd_prefix, created_at FROM users ORDER BY id'
  );
  console.log('===== MySQL users 表 =====');
  console.log(JSON.stringify({ count: users.length, users }, null, 2));
  if (users.length === 0) {
    console.log('\n⚠️ users 表为空！migrate-db-json-mysql 没把用户迁过来。');
    console.log('   原因：MySQL 模式启动后，登录依赖 users 表，但表里没数据所以全部"账号或密码错误"。');
    console.log('   修复：检查 db.json 是否有用户 → 重跑 npm run mysql:migrate:db');
  } else {
    const noPwd = users.filter(u => !u.pwd_len || u.pwd_len < 20);
    if (noPwd.length) {
      console.log('\n⚠️ 有 ' + noPwd.length + ' 个账号 password_hash 缺失/异常（正常 bcrypt hash 长度 60）：');
      console.log(JSON.stringify(noPwd, null, 2));
    } else {
      console.log('\n✓ ' + users.length + ' 个账号 password_hash 都有正常长度（bcrypt 60 字符）');
      console.log('  → 登录失败可能是输入手机号/用户名错或密码记错。');
      console.log('  → 试试用 phone 字段精确登录（看上面 phone 列实际是什么）');
    }
  }
  // 检查 db.json 也有几个用户对比
  try {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const dbJson = JSON.parse(await fs.readFile(path.join(ROOT, 'server/data/db.json'), 'utf8'));
    console.log('\n===== 对比 db.json users =====');
    console.log('  db.json count:', (dbJson.users || []).length);
    console.log('  db.json sample (first 3, phone+username only):',
      (dbJson.users || []).slice(0, 3).map(u => ({ id: u.id, username: u.username, phone: u.phone, role: u.role })));
  } catch (err) {
    console.warn('\n[warn] 读 db.json 失败:', err.message);
  }
} catch (err) {
  console.error('查询失败:', err.message);
  console.error('  请确认 .env 里 MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE 正确');
} finally {
  await conn.end();
}
