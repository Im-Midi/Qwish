#!/usr/bin/env node
// scripts/audit-questions-mysql.mjs
// v1.3.44 韩明 2026-05-24：扫 MySQL `questions` 表 + 按 SUBJECT_HINTS 规则列出跨学科错位脏行。
// 与 server/index.mjs:183 SUBJECT_HINTS 完全对齐（来源单一真值），减少 v1.3.39 嗅探层运行时 warn 刷屏。
//
// 用法：
//   node scripts/audit-questions-mysql.mjs                  # 全表扫描
//   node scripts/audit-questions-mysql.mjs --subject=math   # 只扫 math
//   node scripts/audit-questions-mysql.mjs --limit=500      # 限制最大检查行数
//   node scripts/audit-questions-mysql.mjs --json           # JSON 输出（machine-readable）
//
// 输出：每条脏行打印 id / requested_subject / detected_subject / prompt 前 60 字。
// 末尾汇总：每个 subject 的脏行数 + 总数 + 建议（call clean script）。

import 'dotenv/config';

const args = process.argv.slice(2);
const flag = (name, dflt = null) => {
  const hit = args.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : (args.includes(`--${name}`) ? true : dflt);
};
const subjectFilter = flag('subject', null);
const limit = Number(flag('limit', 50000));
const jsonMode = !!flag('json', false);

// 与 server/index.mjs SUBJECT_HINTS 保持一致（单一真值；改后两边同步）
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
    `SELECT id, subject, grade, difficulty, prompt FROM questions ${where} LIMIT ${Math.max(1, Math.min(100000, limit))}`,
    params
  );

  const dirty = [];
  const cleanCount = {};
  for (const r of rows) {
    const requested = String(r.subject || '').toLowerCase();
    const detected = detectSubject(r.prompt);
    cleanCount[requested] = (cleanCount[requested] || 0) + 1;
    if (detected && detected !== requested) {
      dirty.push({
        id: r.id,
        requested,
        detected,
        grade: r.grade,
        difficulty: r.difficulty,
        promptPreview: String(r.prompt || '').slice(0, 60),
      });
    }
  }

  if (jsonMode) {
    console.log(JSON.stringify({
      scannedRows: rows.length,
      dirtyCount: dirty.length,
      bySubject: cleanCount,
      dirty,
    }, null, 2));
  } else {
    console.log(`\n=== Pet Paradise MySQL questions audit ===`);
    console.log(`扫描行数：${rows.length}`);
    console.log(`脏行总数：${dirty.length}\n`);
    if (dirty.length) {
      console.log('id\trequested→detected\tprompt 前 60 字');
      console.log('-'.repeat(80));
      for (const d of dirty) {
        console.log(`${d.id}\t${d.requested}→${d.detected}\t${d.promptPreview}`);
      }
      const bySubj = dirty.reduce((acc, d) => {
        acc[d.requested] = (acc[d.requested] || 0) + 1;
        return acc;
      }, {});
      console.log('\n按 requested_subject 汇总脏行：');
      for (const [s, n] of Object.entries(bySubj).sort((a, b) => b[1] - a[1])) {
        console.log(`  ${s}: ${n}`);
      }
      console.log('\n下一步建议：');
      console.log('  node scripts/clean-questions-mysql.mjs --dry-run  # 默认 dry-run 仅打印拟删除');
      console.log('  node scripts/clean-questions-mysql.mjs --apply    # 真正 DELETE（先自动备份到 backup_questions_<ts>）');
    } else {
      console.log('✓ 全部行 subject 字段与 prompt 内容一致，无脏行。');
    }
  }
  await conn.end();
  process.exit(dirty.length > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('[audit-questions-mysql] FATAL:', err.message);
  console.error(err.stack);
  process.exit(2);
});
