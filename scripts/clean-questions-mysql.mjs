#!/usr/bin/env node
// scripts/clean-questions-mysql.mjs
// v1.3.44 韩明 2026-05-24：安全 DELETE 跨学科错位脏行。
// 强制行为：
//   - 默认 --dry-run，只打印拟删除行，不实际删
//   - --apply 真删，先把要删的行 INSERT 到 backup_questions_<ts> 表（同结构 + audit_at + reason 字段）
//   - 永远跳过 LIMIT 安全阀（最多删 5000 行，再多让人工切片）
//
// 用法：
//   node scripts/clean-questions-mysql.mjs                # dry-run
//   node scripts/clean-questions-mysql.mjs --dry-run     # 显式 dry-run
//   node scripts/clean-questions-mysql.mjs --apply       # 真删（自动备份）
//   node scripts/clean-questions-mysql.mjs --apply --subject=english

import 'dotenv/config';

const args = process.argv.slice(2);
const flag = (name, dflt = null) => {
  const hit = args.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : (args.includes(`--${name}`) ? true : dflt);
};
const apply = !!flag('apply', false);
const dryRun = !apply; // 双保险，未传 --apply 时永远 dry-run
const subjectFilter = flag('subject', null);
const MAX_DELETE = 5000;

const SUBJECT_HINTS = {
  math: /计算[：:]|小明|苹果|糖果|平均分给|长方形|正方形|周长|面积是多少|分数|小数|百分比|方程|×|÷|＋/,
  chinese: /古诗|拼音|偏旁|笔画|多音字|成语|近义词|反义词|文言|诗句|对偶|课文|句子.*意思|《[^》]+》/,
  english: /[A-Za-z]{3,}|英文|英语|单词|sentence|please|how|in english|translate|complete the/i,
  science: /光合|蒸发|凝固|生物|动物|植物|细胞|器官|元素|化学|物理|磁性|电流|能量|沸点|熔点/,
  logic: /推理|前提.*结论|演绎|归纳|矛盾|逻辑|序列.*下一项|因果关系|条件.*则/,
  history: /朝代|公元前|战争|皇帝|王朝|.*世纪|.*年代发生|起义|变法|条约/,
  geography: /大洲|海洋|气候|经度|纬度|首都|地形|山脉|河流|平原|盆地|沙漠|高原/,
};

function detectSubject(prompt) {
  const txt = String(prompt || '');
  for (const [s, re] of Object.entries(SUBJECT_HINTS)) {
    if (re.test(txt)) return s;
  }
  return null;
}

async function main() {
  console.log(`\n=== Pet Paradise MySQL questions clean ===`);
  console.log(`模式：${dryRun ? 'DRY-RUN（不写库）' : 'APPLY（真删 + 自动备份）'}`);
  if (subjectFilter) console.log(`subject 过滤：${subjectFilter}`);

  const mysqlMod = await import('mysql2/promise');
  const conn = await mysqlMod.default.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  });

  const where = subjectFilter ? 'WHERE subject = ?' : '';
  const params = subjectFilter ? [subjectFilter] : [];
  const [rows] = await conn.execute(
    `SELECT id, subject, grade, difficulty, prompt, choices, answer FROM questions ${where} LIMIT ${MAX_DELETE * 4}`,
    params
  );

  const dirty = [];
  for (const r of rows) {
    const requested = String(r.subject || '').toLowerCase();
    const detected = detectSubject(r.prompt);
    if (detected && detected !== requested) {
      dirty.push({
        id: r.id,
        requested,
        detected,
        grade: r.grade,
        difficulty: r.difficulty,
        prompt: r.prompt,
        choices: r.choices,
        answer: r.answer,
      });
    }
  }

  console.log(`\n扫描 ${rows.length} 行，发现脏行 ${dirty.length} 条。`);
  if (!dirty.length) {
    console.log('✓ 无需清理。');
    await conn.end();
    return;
  }

  if (dirty.length > MAX_DELETE) {
    console.error(`脏行 ${dirty.length} 超过安全阀 ${MAX_DELETE}，拒绝整批清理。请加 --subject 切片。`);
    await conn.end();
    process.exit(3);
  }

  console.log('\n拟删除行（前 20）：');
  for (const d of dirty.slice(0, 20)) {
    console.log(`  #${d.id} ${d.requested}→${d.detected}  ${String(d.prompt).slice(0, 60)}`);
  }
  if (dirty.length > 20) console.log(`  ... 还有 ${dirty.length - 20} 行`);

  if (dryRun) {
    console.log('\nDRY-RUN 完成。要真删请加 --apply');
    await conn.end();
    return;
  }

  // ==== 真删流程 ====
  const ts = new Date().toISOString().replace(/[^\d]/g, '').slice(0, 14);
  const backupTable = `backup_questions_${ts}`;
  console.log(`\n[1/3] 创建备份表 ${backupTable} …`);
  await conn.execute(`CREATE TABLE \`${backupTable}\` LIKE questions`);
  await conn.execute(
    `ALTER TABLE \`${backupTable}\`
       ADD COLUMN _audit_at DATETIME NULL,
       ADD COLUMN _audit_reason VARCHAR(64) NULL`
  );

  console.log(`[2/3] 备份 ${dirty.length} 行 → ${backupTable} …`);
  const ids = dirty.map(d => d.id);
  // 批量 INSERT … SELECT
  const placeholders = ids.map(() => '?').join(',');
  await conn.execute(
    `INSERT INTO \`${backupTable}\` (id, subject, grade, difficulty, prompt, choices, answer, _audit_at, _audit_reason)
     SELECT id, subject, grade, difficulty, prompt, choices, answer, NOW(), 'cross-subject-detected'
       FROM questions WHERE id IN (${placeholders})`,
    ids
  );

  console.log(`[3/3] 执行 DELETE …`);
  const [delRes] = await conn.execute(
    `DELETE FROM questions WHERE id IN (${placeholders})`,
    ids
  );
  console.log(`✓ 已删除 ${delRes.affectedRows} 行。备份保留在 ${backupTable}（含 _audit_at / _audit_reason 列）。`);
  console.log(`回滚方法：INSERT INTO questions (id,subject,grade,difficulty,prompt,choices,answer) SELECT id,subject,grade,difficulty,prompt,choices,answer FROM \`${backupTable}\`;`);
  await conn.end();
}

main().catch(err => {
  console.error('[clean-questions-mysql] FATAL:', err.message);
  console.error(err.stack);
  process.exit(2);
});
