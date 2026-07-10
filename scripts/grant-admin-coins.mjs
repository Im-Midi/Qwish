// 一次性脚本：给所有 role==='admin' 的用户 +1000 金币（NG 2026-06-01）。
// 走项目 store 层（mutateDb 自动 load→改→save，MySQL/JSON 双轨一致 + normalize + 持久化）。
// 用法（在项目根目录 D:\pet-paradise\pet-paradise 下）：
//   node scripts/grant-admin-coins.mjs
// 可选改发放额度：node scripts/grant-admin-coins.mjs 500
import 'dotenv/config';
import { mutateDb } from '../server/store/index.mjs';

const AMOUNT = Math.max(0, Math.floor(Number(process.argv[2]) || 10000));

const result = await mutateDb(async (db) => {
  const admins = (db.users || []).filter(u => u && u.role === 'admin');
  const changed = [];
  for (const u of admins) {
    const before = Number(u.coins) || 0;
    u.coins = before + AMOUNT;
    db.audit = Array.isArray(db.audit) ? db.audit : [];
    db.audit.push({
      at: new Date().toISOString(),
      type: 'admin-coin-grant-script',
      userId: u.id,
      amount: AMOUNT,
      before,
      after: u.coins,
    });
    changed.push({ id: u.id, username: u.username, before, after: u.coins });
  }
  return { count: admins.length, amount: AMOUNT, changed };
});

console.log(`\n✅ 已给 ${result.count} 个 admin 用户各 +${result.amount} 金币：`);
for (const c of result.changed) {
  console.log(`   #${c.id} ${c.username || ''}  ${c.before} → ${c.after}`);
}
if (result.count === 0) console.log('   （未找到 role=admin 的用户）');
console.log('\n注意：若服务器正在运行，它内存里的用户副本不含本次改动；重启服务器后生效（或让 admin 重新登录拉取）。\n');
process.exit(0);
