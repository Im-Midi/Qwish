// 张策 PM 第 22 轮 - NG 切 MySQL 后登录失败，重置密码工具
// 用法 1：列出所有 MySQL 用户
//   node scripts/reset-mysql-password.mjs --list
//
// 用法 2：按 ID 重置密码（最直接）
//   node scripts/reset-mysql-password.mjs --id 1 --password 12345678
//
// 用法 3：按 phone 或 username 重置
//   node scripts/reset-mysql-password.mjs --phone 13800138000 --password newpass
//   node scripts/reset-mysql-password.mjs --username admin --password newpass
//
// 用法 4：测试某用户的密码是否匹配
//   node scripts/reset-mysql-password.mjs --id 1 --test mypassword
import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true;
}

const conn = await mysql.createConnection(config);
try {
  if (args.list) {
    const [rows] = await conn.execute('SELECT id, username, phone, role, disabled, LENGTH(password_hash) AS pwd_len, LEFT(password_hash, 7) AS hash_prefix FROM users ORDER BY id');
    console.log('===== MySQL users 表 (共 ' + rows.length + ' 个) =====');
    console.log(JSON.stringify(rows, null, 2));
    if (rows.length === 0) {
      console.log('\n⚠️ users 表为空。请先：npm run mysql:migrate:db');
    } else {
      console.log('\n下一步：用 --id 选一个账号重置密码：');
      console.log('  node scripts/reset-mysql-password.mjs --id ' + rows[0].id + ' --password 12345678');
    }
  } else if (args.test) {
    if (!args.id && !args.phone && !args.username) { console.error('需 --id/--phone/--username 之一'); process.exit(1); }
    let row;
    if (args.id) [[row]] = await conn.execute('SELECT id, username, phone, password_hash FROM users WHERE id=?', [Number(args.id)]);
    else if (args.phone) [[row]] = await conn.execute('SELECT id, username, phone, password_hash FROM users WHERE phone=?', [String(args.phone)]);
    else [[row]] = await conn.execute('SELECT id, username, phone, password_hash FROM users WHERE username=?', [String(args.username).toLowerCase()]);
    if (!row) { console.error('用户不存在'); process.exit(1); }
    const ok = await bcrypt.compare(String(args.test), row.password_hash || '');
    console.log(ok ? '✓ 密码 MATCH，登录应该能成功' : '❌ 密码不对，hash 不匹配');
    console.log('  user:', { id: row.id, username: row.username, phone: row.phone });
  } else if (args.password) {
    const hash = await bcrypt.hash(String(args.password), 10);
    let where, params;
    if (args.id) { where = 'id=?'; params = [Number(args.id), hash]; }
    else if (args.phone) { where = 'phone=?'; params = [String(args.phone), hash]; }
    else if (args.username) { where = 'username=?'; params = [String(args.username).toLowerCase(), hash]; }
    else { console.error('需 --id/--phone/--username 之一'); process.exit(1); }
    const [result] = await conn.execute(`UPDATE users SET password_hash=? WHERE ${where}`, [hash, ...params.slice(0, 1)]);
    if (result.affectedRows === 0) {
      console.error('❌ 没有用户匹配。请先 --list 看真实账号');
    } else {
      console.log('✓ 密码已重置！现在可以用以下登录：');
      if (args.id) {
        const [[u]] = await conn.execute('SELECT id, username, phone FROM users WHERE id=?', [Number(args.id)]);
        console.log('  phone:', u.phone, ' / username:', u.username, ' / password:', args.password);
      } else {
        console.log('  ' + (args.phone ? 'phone' : 'username') + ':', args.phone || args.username, ' / password:', args.password);
      }
    }
  } else {
    console.log('用法：');
    console.log('  node scripts/reset-mysql-password.mjs --list                     # 列出所有账号');
    console.log('  node scripts/reset-mysql-password.mjs --id 1 --password 12345678  # 重置 ID=1 密码');
    console.log('  node scripts/reset-mysql-password.mjs --phone 13800138000 --password 12345678');
    console.log('  node scripts/reset-mysql-password.mjs --id 1 --test 12345678      # 测试密码');
  }
} catch (err) {
  console.error('错误:', err.message);
} finally {
  await conn.end();
}
