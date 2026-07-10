// server/scripts/verify-v14-persistence.mjs
// v1.4.0 柯林：6+ 张新表持久化端到端 verify
//
// 用法（NG 现场）：
//   cd D:\pet-paradise\pet-paradise
//   node server/scripts/verify-v14-persistence.mjs
//
// 检查项：
//   1. 表是否存在（ER_NO_SUCH_TABLE → fail，提示跑 setup-mysql 或先 boot 一次 server）
//   2. 行数（0 不一定是 fail，但 user_memberships=0 是异常 — 至少应有 admin 用户）
//   3. user_memberships 表中是否真有非 free 行（NG grant 测试用例）
//   4. prompt_templates 详情（v1.4 沈喆新加，验 v1.3.55 ephemeral → 真表的迁移）
//
// 第 11 坑：脚本对每张表单独 try/catch，缺表也不阻塞后续检查（NG 现场可能 5 路 Agent
//          只落了部分模块，部分表还没建，这时也要能跑完看到剩余表状态）。
// 第 18 坑：本脚本只在 Windows 跑（NG 现场），无需考虑 sandbox 滞后。

import 'dotenv/config';
import mysql from 'mysql2/promise';

const TABLES = [
  'user_memberships',                  // 陆衡
  'user_knowledge_ladder_progress',    // 林墨
  'equipment_items_templates',         // 韩明
  'user_equipment_inventory',          // 韩明
  'pet_equipment_slots',               // 韩明
  'classes',                           // 林墨
  'prompt_templates',                  // 沈喆 v1.4 新加
  'orders',                            // v1.4.1 柯林：hotfix orders 真表（第 23 坑第 2 次复发）
  // v1.4.7 陆衡（audit 2）：第 23 坑第 3 次复发治本 — payment_providers DDL+hydrator+persister
  // 都已落（barrel 'payment-providers' 已注册），verify 必须也补上，否则 admin PATCH 真凭证
  // 重启即丢这种回归没人能在 NG 现场跑前发现
  'payment_providers',                 // v1.4.6 陆衡新落
];

function fmt(n, w = 6) {
  return String(n).padStart(w);
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  });
  let failCount = 0;
  let warnCount = 0;
  try {
    console.log(`\n=== v1.4.0 persistence verify @ ${new Date().toISOString()} ===\n`);

    // ---- 1. 表存在 + 行数 ----
    console.log('-- 表行数 --');
    for (const t of TABLES) {
      try {
        const [rows] = await conn.query(`SELECT COUNT(*) AS n FROM \`${t}\``);
        const n = Number(rows[0]?.n || 0);
        const tag = n === 0 ? '[WARN]' : '  OK  ';
        if (n === 0) warnCount++;
        console.log(`  ${tag} ${fmt(n)} rows  ${t}`);
      } catch (e) {
        if (e.code === 'ER_NO_SUCH_TABLE') {
          console.log(`  [FAIL] ${t}: TABLE NOT EXISTS (run \`node server/scripts/setup-mysql.mjs\` 或先 \`npm start\` 一次触发 ensureExtendedSchema)`);
          failCount++;
        } else {
          console.log(`  [ERROR] ${t}: ${e.message}`);
          failCount++;
        }
      }
    }

    // ---- 2. user_memberships 非 free 详情（NG VIP 重启不丢测试） ----
    console.log('\n-- active VIP（user_memberships tier <> "free"）--');
    try {
      const [vips] = await conn.query(
        "SELECT user_id, tier, expires_at, auto_renew, updated_at FROM user_memberships WHERE tier <> 'free' ORDER BY expires_at"
      );
      if (vips.length === 0) {
        console.log('  [INFO] 没有非 free 行（NG 还没在 admin grant VIP，或 migrate 还没跑）');
      } else {
        console.log(`  共 ${vips.length} 行非 free`);
        const now = Date.now();
        for (const v of vips) {
          const exp = v.expires_at ? new Date(v.expires_at).toISOString() : 'no-expiry';
          const expTs = v.expires_at ? new Date(v.expires_at).getTime() : Infinity;
          let status;
          if (!Number.isFinite(expTs)) {
            status = 'no-expiry';
          } else if (expTs < now) {
            status = 'EXPIRED!（cron-expire-vip 该跑了）';
          } else {
            const days = Math.round((expTs - now) / 86400000);
            status = `${days}d left`;
          }
          console.log(
            `    user_id=${v.user_id} tier=${v.tier} expires=${exp} autoRenew=${v.auto_renew ? 1 : 0} updated=${v.updated_at} (${status})`
          );
        }
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') {
        console.log('  [SKIP] user_memberships 表不存在');
      } else {
        console.log(`  [ERROR] active VIP 查询失败: ${e.message}`);
      }
    }

    // ---- 3. prompt_templates 详情（v1.4 沈喆新加） ----
    console.log('\n-- prompt_templates 列表 --');
    try {
      const [tpls] = await conn.query(
        "SELECT id, scenario, subject, age_bucket, is_global, LENGTH(template) AS template_len, version, updated_at FROM prompt_templates ORDER BY scenario, subject, age_bucket"
      );
      if (tpls.length === 0) {
        console.log('  [WARN] prompt_templates 0 行（v1.4 沈喆默认 seed 应至少有 1 行 default-knowledge-ladder-all-all）');
        warnCount++;
      } else {
        console.log(`  共 ${tpls.length} 行`);
        for (const t of tpls) {
          console.log(
            `    ${String(t.id).padEnd(46)} ${String(t.scenario).padEnd(20)} subj=${String(t.subject || 'GLOBAL').padEnd(10)} age=${String(t.age_bucket || 'ALL').padEnd(10)} v=${t.version} global=${t.is_global ? 1 : 0} len=${t.template_len} updated=${t.updated_at}`
          );
        }
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') {
        console.log('  [SKIP] prompt_templates 表不存在（沈喆模块未落完？）');
      } else {
        console.log(`  [ERROR] prompt_templates 查询失败: ${e.message}`);
      }
    }

    // ---- 3b. orders 详情（v1.4.1 柯林：本次 hotfix 新增，NG 反映"前台买会员后台不见"）----
    console.log('\n-- orders 详情（v1.4.1 hotfix 第 23 坑第 2 次复发治本）--');
    try {
      const [recent] = await conn.query(
        `SELECT id, user_id, product_type, product_id, amount, currency, status, payment_provider, created_at
         FROM orders ORDER BY created_at DESC LIMIT 10`
      );
      const [pending] = await conn.query(
        `SELECT id, user_id, product_id, amount, created_at FROM orders WHERE status='pending' ORDER BY created_at`
      );
      console.log(`  orders recent 10 (${recent.length} rows):`);
      for (const o of recent) {
        console.log(`    ${o.id}  user=${o.user_id}  type=${o.product_type}/${o.product_id}  ${o.amount} ${o.currency}  status=${o.status}  provider=${o.payment_provider}  created=${o.created_at}`);
      }
      console.log(`\n  pending orders (${pending.length} 待 admin 审核):`);
      if (pending.length === 0) {
        console.log('    [INFO] 没有 pending 订单（NG 还没买过会员，或 STUB_AUTO_PAID 已开 / admin 已审核）');
      } else {
        for (const o of pending) {
          console.log(`    ${o.id}  user=${o.user_id}  ${o.product_id}  ${o.amount}  created=${o.created_at}`);
        }
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') {
        console.log('  [FAIL] orders 表不存在（陆衡 DDL 未落或 ensureExtendedSchema 未触发；先 `npm start` 一次）');
        failCount++;
      } else {
        console.log(`  [ERROR] orders 查询失败: ${e.message}`);
        failCount++;
      }
    }

    // ---- 4. equipment 三表抽样（韩明 v1.4 新落） ----
    console.log('\n-- equipment 三表抽样 --');
    try {
      const [tpls] = await conn.query(
        "SELECT quality, COUNT(*) AS n FROM equipment_items_templates GROUP BY quality ORDER BY quality"
      );
      if (tpls.length === 0) {
        console.log('  [WARN] equipment_items_templates 0 行（v1.3.x seed 11 档品质应有 ~45 行）');
        warnCount++;
      } else {
        console.log('  equipment_items_templates by quality:');
        for (const r of tpls) console.log(`    quality=${r.quality}: ${r.n} rows`);
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') console.log('  [SKIP] equipment_items_templates 不存在');
      else console.log(`  [ERROR] ${e.message}`);
    }

    try {
      const [inv] = await conn.query(
        "SELECT user_id, COUNT(*) AS n FROM user_equipment_inventory GROUP BY user_id ORDER BY n DESC LIMIT 5"
      );
      if (inv.length > 0) {
        console.log('  user_equipment_inventory top 5 users:');
        for (const r of inv) console.log(`    user_id=${r.user_id}: ${r.n} items`);
      }
    } catch (e) {
      if (e.code !== 'ER_NO_SUCH_TABLE') console.log(`  [ERROR] inventory: ${e.message}`);
    }

    try {
      const [slots] = await conn.query(
        "SELECT pet_id, COUNT(*) AS n FROM pet_equipment_slots WHERE equipped_item_id IS NOT NULL GROUP BY pet_id ORDER BY n DESC LIMIT 5"
      );
      if (slots.length > 0) {
        console.log('  pet_equipment_slots top 5 pets with equipped items:');
        for (const r of slots) console.log(`    pet_id=${r.pet_id}: ${r.n} equipped`);
      }
    } catch (e) {
      if (e.code !== 'ER_NO_SUCH_TABLE') console.log(`  [ERROR] slots: ${e.message}`);
    }

    // ---- 5. classes + ladder progress 抽样（林墨） ----
    console.log('\n-- classes + ladder 抽样 --');
    try {
      const [classes] = await conn.query(
        'SELECT id, class_name, owner_admin_id, student_count, updated_at FROM classes ORDER BY id LIMIT 10'
      );
      if (classes.length === 0) {
        console.log('  [INFO] classes 0 行（v1.3.x admin 班级 CRUD 应至少有 1 行）');
      } else {
        for (const c of classes) {
          console.log(
            `    class_id=${c.id} name=${c.class_name} owner_admin=${c.owner_admin_id} students=${c.student_count} updated=${c.updated_at}`
          );
        }
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') console.log('  [SKIP] classes 表不存在（林墨模块未落完？）');
      else console.log(`  [ERROR] classes: ${e.message}`);
    }

    try {
      const [prog] = await conn.query(
        'SELECT user_id, COUNT(*) AS subjects, MAX(updated_at) AS last FROM user_knowledge_ladder_progress GROUP BY user_id ORDER BY subjects DESC LIMIT 5'
      );
      if (prog.length > 0) {
        console.log('  user_knowledge_ladder_progress top 5 users:');
        for (const r of prog) console.log(`    user_id=${r.user_id}: ${r.subjects} 学科 last=${r.last}`);
      } else {
        console.log('  [INFO] user_knowledge_ladder_progress 0 行（用户还没刷天梯，或林墨 persister 未落）');
      }
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE') console.log('  [SKIP] user_knowledge_ladder_progress 表不存在');
      else console.log(`  [ERROR] ladder: ${e.message}`);
    }

    // ---- 总结 ----
    console.log(`\n=== verify done — ${failCount} FAIL, ${warnCount} WARN ===\n`);
    if (failCount > 0) {
      console.log('修复建议：');
      console.log('  1. 跑 `npm start` 一次让 ensureExtendedSchemaOnce 建表');
      console.log('  2. 跑 `node server/scripts/migrate-meta-to-tables.mjs` 灌历史数据');
      console.log('  3. 看 docs/V1_4_0_DB_MIGRATION_GUIDE.md 完整 NG 操作手册');
    }
    process.exit(failCount > 0 ? 1 : 0);
  } finally {
    try { await conn.end(); } catch {}
  }
}

main().catch(e => {
  console.error('\n[verify-v14-persistence] 致命错误:', e && e.message ? e.message : e);
  if (e && e.code === 'ECONNREFUSED') {
    console.error('  → MySQL 没在跑？检查 .env MYSQL_HOST/PORT 或 `net start MySQL80`');
  } else if (e && e.code === 'ER_ACCESS_DENIED_ERROR') {
    console.error('  → MySQL 账号密码不对？检查 .env MYSQL_USER/PASSWORD');
  } else if (e && e.code === 'ER_BAD_DB_ERROR') {
    console.error('  → 库不存在？先跑 `node server/scripts/setup-mysql.mjs`');
  }
  process.exit(1);
});
