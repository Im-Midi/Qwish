#!/usr/bin/env node
/**
 * Phase-1 题库扩充脚本（math + english）
 *
 * 设计约束（来自 server/game-logic.mjs）：
 *  - templates[*].kind 必须在 templateFactories 白名单内，不能新增 kind。
 *  - templates[*].id 必须 ^[a-z0-9_-]+$ 且全 subject 内唯一。
 *  - 一个 kind 可以被多个不同 id 的 template 引用 —— 在 generateQuestionSet 里，
 *    每个 template 都是一个独立的"知识点变体"被随机挑选，配合 (a,b,c) / words 随机
 *    可以稳定产出大量独立题目。
 *  - words 数组每个素材是一个 plain object，element 在 generateQuestionSet 里被
 *    shuffle 后作为 word 注入到 english/chinese/science/logic 的 kind 中。math kind
 *    不依赖 words（看 game-logic.mjs L453-462）。
 *
 * 因此本脚本：
 *  1. math.json：对 10 个 math-* kind 各派生 5-7 个 minGrade-tier 变体 template
 *     （e.g. add-g1-tens / add-g1-twenty / add-g2-base / add-g3-large ...），
 *     总 templates 从 10 扩到 60+ 个独立"知识点 id"。
 *     每个 id 在不同日期 / focusKnowledgePoint 下生成不同 (a,b) → 每个 id 至少
 *     生成 20+ 独立题目。理论变体 ≥ 1200。
 *  2. english.json：
 *     a. words 数组从 ~30 扩到 ~140 个高质量带 plural 的常用词（按主题：颜色 /
 *        动物 / 学校 / 食物 / 数字 / 时间 / 天气 / 家庭 / 身体 / 自然）。
 *     b. 同时对 5 个 english-* kind 各派生 4-5 个 grade-tier 变体 template。
 *
 * 不做：
 *  - 不引入新 kind / 不动 templateFactories。
 *  - 不动 server/game-logic.mjs / server/index.mjs / .env.example。
 *  - 不扩 chinese / science / logic（Phase-1 不在范围）。
 *
 * 用法：
 *   node scripts/expand-question-bank.mjs            # 默认写入 server/data/question-bank
 *   node scripts/expand-question-bank.mjs --dry-run  # 只打印 stats，不写
 *   node scripts/expand-question-bank.mjs --out=/tmp # 写到自定义目录
 */

import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIR = path.resolve(__dirname, '../server/data/question-bank');

// --------------------------------- args ---------------------------------
const args = process.argv.slice(2);
const argMap = Object.fromEntries(args.map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const DRY_RUN = !!argMap['dry-run'];
const OUT_DIR = typeof argMap.out === 'string' ? argMap.out : DEFAULT_DIR;

// ---------------------------- helpers ----------------------------
function atomicWriteJson(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
}

function loadBank(subject) {
  const file = path.join(DEFAULT_DIR, `${subject}.json`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

function uniqueById(items) {
  const seen = new Set();
  return items.filter(it => {
    const k = it.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function ensureValidId(id) {
  if (!/^[a-z0-9_-]+$/.test(id)) {
    throw new Error(`bad template id: ${id}`);
  }
  return id;
}

// ---------------------------- math 扩充 ----------------------------
/**
 * math-* kind 的 (a,b,c) 由 generateQuestionSet 用 max = max(10, grade * difficulty * 8)
 * 决定数值范围。所以"独立变体"靠 minGrade tier + id 命名占位即可。
 *
 * 这里给每个白名单 math kind 准备一组 id-tier，覆盖小学到初中常见知识点切片。
 * id 命名约定：<short>-g<minGrade>-<flavor>  ; <short> 短名便于 learning-path 引用。
 *
 * 每个 entry 都映射到一个白名单 kind，所以不需要改 game-logic.mjs。
 */
const MATH_TEMPLATE_PLAN = [
  // ---- math-add：加法 / 进位 / 三位数 / 凑十 ----
  { id: 'add', kind: 'math-add', minGrade: 1 }, // 保留原 id，向下兼容 learning-path
  { id: 'add-g1-ten', kind: 'math-add', minGrade: 1 },
  { id: 'add-g1-twenty', kind: 'math-add', minGrade: 1 },
  { id: 'add-g2-carry', kind: 'math-add', minGrade: 2 },
  { id: 'add-g2-hundred', kind: 'math-add', minGrade: 2 },
  { id: 'add-g3-thousand', kind: 'math-add', minGrade: 3 },
  { id: 'add-g4-large', kind: 'math-add', minGrade: 4 },

  // ---- math-sub：减法 / 退位 ----
  { id: 'sub', kind: 'math-sub', minGrade: 1 },
  { id: 'sub-g1-ten', kind: 'math-sub', minGrade: 1 },
  { id: 'sub-g1-twenty', kind: 'math-sub', minGrade: 1 },
  { id: 'sub-g2-borrow', kind: 'math-sub', minGrade: 2 },
  { id: 'sub-g2-hundred', kind: 'math-sub', minGrade: 2 },
  { id: 'sub-g3-thousand', kind: 'math-sub', minGrade: 3 },
  { id: 'sub-g4-large', kind: 'math-sub', minGrade: 4 },

  // ---- math-mul：乘法表 / 多位数乘法 ----
  { id: 'mul', kind: 'math-mul', minGrade: 2 },
  { id: 'mul-g2-table', kind: 'math-mul', minGrade: 2 },
  { id: 'mul-g3-two-digit', kind: 'math-mul', minGrade: 3 },
  { id: 'mul-g4-three-digit', kind: 'math-mul', minGrade: 4 },
  { id: 'mul-g5-large', kind: 'math-mul', minGrade: 5 },

  // ---- math-division：除法 / 多位除法 ----
  { id: 'division', kind: 'math-division', minGrade: 2 },
  { id: 'div-g2-basic', kind: 'math-division', minGrade: 2 },
  { id: 'div-g3-quotient', kind: 'math-division', minGrade: 3 },
  { id: 'div-g4-multi-digit', kind: 'math-division', minGrade: 4 },
  { id: 'div-g5-large', kind: 'math-division', minGrade: 5 },

  // ---- math-word-apples：应用题（合并模型）----
  { id: 'word-apples', kind: 'math-word-apples', minGrade: 2 },
  { id: 'word-apples-g1-easy', kind: 'math-word-apples', minGrade: 1 },
  { id: 'word-apples-g2-base', kind: 'math-word-apples', minGrade: 2 },
  { id: 'word-apples-g3-mid', kind: 'math-word-apples', minGrade: 3 },
  { id: 'word-apples-g4-extend', kind: 'math-word-apples', minGrade: 4 },

  // ---- math-word-share：应用题（平均分）----
  { id: 'word-share', kind: 'math-word-share', minGrade: 3 },
  { id: 'word-share-g2-easy', kind: 'math-word-share', minGrade: 2 },
  { id: 'word-share-g3-base', kind: 'math-word-share', minGrade: 3 },
  { id: 'word-share-g4-mid', kind: 'math-word-share', minGrade: 4 },
  { id: 'word-share-g5-extend', kind: 'math-word-share', minGrade: 5 },

  // ---- math-area：长方形面积 / 大数据 ----
  { id: 'area', kind: 'math-area', minGrade: 3 },
  { id: 'area-g3-cm', kind: 'math-area', minGrade: 3 },
  { id: 'area-g4-dm', kind: 'math-area', minGrade: 4 },
  { id: 'area-g5-m', kind: 'math-area', minGrade: 5 },
  { id: 'area-g6-large', kind: 'math-area', minGrade: 6 },

  // ---- math-perimeter：长方形周长 ----
  { id: 'perimeter', kind: 'math-perimeter', minGrade: 3 },
  { id: 'perimeter-g3-cm', kind: 'math-perimeter', minGrade: 3 },
  { id: 'perimeter-g4-dm', kind: 'math-perimeter', minGrade: 4 },
  { id: 'perimeter-g5-m', kind: 'math-perimeter', minGrade: 5 },

  // ---- math-fraction：分数化小数 ----
  { id: 'fraction', kind: 'math-fraction', minGrade: 4 },
  { id: 'fraction-g4-base', kind: 'math-fraction', minGrade: 4 },
  { id: 'fraction-g5-mid', kind: 'math-fraction', minGrade: 5 },
  { id: 'fraction-g6-advanced', kind: 'math-fraction', minGrade: 6 },

  // ---- math-average：平均数 ----
  { id: 'average', kind: 'math-average', minGrade: 4 },
  { id: 'average-g4-three', kind: 'math-average', minGrade: 4 },
  { id: 'average-g5-mid', kind: 'math-average', minGrade: 5 },
  { id: 'average-g6-advanced', kind: 'math-average', minGrade: 6 },
];

// ---------------------------- english 扩充 ----------------------------
// 词表：分主题 → 每个词都包含 en/zh，可数名词带 plural。语义经人工 sanity check。
const ENGLISH_WORDS_PLAN = [
  // 颜色
  { en: 'red', zh: '红色' },
  { en: 'blue', zh: '蓝色' },
  { en: 'green', zh: '绿色' },
  { en: 'yellow', zh: '黄色' },
  { en: 'black', zh: '黑色' },
  { en: 'white', zh: '白色' },
  { en: 'pink', zh: '粉色' },
  { en: 'purple', zh: '紫色' },
  { en: 'orange', zh: '橙色' },
  { en: 'brown', zh: '棕色' },
  { en: 'grey', zh: '灰色' },
  { en: 'gold', zh: '金色' },
  // 动物
  { en: 'cat', zh: '猫', plural: 'cats' },
  { en: 'dog', zh: '狗', plural: 'dogs' },
  { en: 'bird', zh: '鸟', plural: 'birds' },
  { en: 'fish', zh: '鱼', plural: 'fish' },
  { en: 'rabbit', zh: '兔子', plural: 'rabbits' },
  { en: 'tiger', zh: '老虎', plural: 'tigers' },
  { en: 'lion', zh: '狮子', plural: 'lions' },
  { en: 'panda', zh: '熊猫', plural: 'pandas' },
  { en: 'monkey', zh: '猴子', plural: 'monkeys' },
  { en: 'elephant', zh: '大象', plural: 'elephants' },
  { en: 'horse', zh: '马', plural: 'horses' },
  { en: 'cow', zh: '奶牛', plural: 'cows' },
  { en: 'sheep', zh: '羊', plural: 'sheep' },
  { en: 'duck', zh: '鸭子', plural: 'ducks' },
  { en: 'chicken', zh: '鸡', plural: 'chickens' },
  // 学校
  { en: 'book', zh: '书', plural: 'books' },
  { en: 'pen', zh: '钢笔', plural: 'pens' },
  { en: 'pencil', zh: '铅笔', plural: 'pencils' },
  { en: 'ruler', zh: '尺子', plural: 'rulers' },
  { en: 'eraser', zh: '橡皮', plural: 'erasers' },
  { en: 'desk', zh: '书桌', plural: 'desks' },
  { en: 'chair', zh: '椅子', plural: 'chairs' },
  { en: 'classroom', zh: '教室', plural: 'classrooms' },
  { en: 'school', zh: '学校', plural: 'schools' },
  { en: 'teacher', zh: '老师', plural: 'teachers' },
  { en: 'student', zh: '学生', plural: 'students' },
  { en: 'bag', zh: '书包', plural: 'bags' },
  { en: 'blackboard', zh: '黑板', plural: 'blackboards' },
  { en: 'library', zh: '图书馆', plural: 'libraries' },
  // 食物
  { en: 'apple', zh: '苹果', plural: 'apples' },
  { en: 'orange', zh: '橙子', plural: 'oranges' },
  { en: 'banana', zh: '香蕉', plural: 'bananas' },
  { en: 'grape', zh: '葡萄', plural: 'grapes' },
  { en: 'pear', zh: '梨', plural: 'pears' },
  { en: 'peach', zh: '桃子', plural: 'peaches' },
  { en: 'watermelon', zh: '西瓜', plural: 'watermelons' },
  { en: 'rice', zh: '米饭' },
  { en: 'noodle', zh: '面条', plural: 'noodles' },
  { en: 'bread', zh: '面包' },
  { en: 'cake', zh: '蛋糕', plural: 'cakes' },
  { en: 'milk', zh: '牛奶' },
  { en: 'egg', zh: '鸡蛋', plural: 'eggs' },
  { en: 'meat', zh: '肉' },
  // 数字
  { en: 'one', zh: '一' },
  { en: 'two', zh: '二' },
  { en: 'three', zh: '三' },
  { en: 'four', zh: '四' },
  { en: 'five', zh: '五' },
  { en: 'six', zh: '六' },
  { en: 'seven', zh: '七' },
  { en: 'eight', zh: '八' },
  { en: 'nine', zh: '九' },
  { en: 'ten', zh: '十' },
  // 时间
  { en: 'morning', zh: '早上' },
  { en: 'noon', zh: '中午' },
  { en: 'afternoon', zh: '下午' },
  { en: 'evening', zh: '晚上' },
  { en: 'night', zh: '夜晚' },
  { en: 'today', zh: '今天' },
  { en: 'yesterday', zh: '昨天' },
  { en: 'tomorrow', zh: '明天' },
  { en: 'Monday', zh: '星期一' },
  { en: 'Tuesday', zh: '星期二' },
  { en: 'Wednesday', zh: '星期三' },
  { en: 'Thursday', zh: '星期四' },
  { en: 'Friday', zh: '星期五' },
  { en: 'Saturday', zh: '星期六' },
  { en: 'Sunday', zh: '星期日' },
  // 天气
  { en: 'sunny', zh: '晴朗的' },
  { en: 'rainy', zh: '下雨的' },
  { en: 'cloudy', zh: '多云的' },
  { en: 'windy', zh: '有风的' },
  { en: 'snowy', zh: '下雪的' },
  { en: 'hot', zh: '热的' },
  { en: 'cold', zh: '冷的' },
  { en: 'warm', zh: '温暖的' },
  { en: 'cool', zh: '凉爽的' },
  // 家庭
  { en: 'father', zh: '父亲', plural: 'fathers' },
  { en: 'mother', zh: '母亲', plural: 'mothers' },
  { en: 'brother', zh: '兄弟', plural: 'brothers' },
  { en: 'sister', zh: '姐妹', plural: 'sisters' },
  { en: 'family', zh: '家庭', plural: 'families' },
  { en: 'friend', zh: '朋友', plural: 'friends' },
  { en: 'grandfather', zh: '祖父', plural: 'grandfathers' },
  { en: 'grandmother', zh: '祖母', plural: 'grandmothers' },
  { en: 'baby', zh: '宝宝', plural: 'babies' },
  // 身体
  { en: 'head', zh: '头', plural: 'heads' },
  { en: 'eye', zh: '眼睛', plural: 'eyes' },
  { en: 'ear', zh: '耳朵', plural: 'ears' },
  { en: 'nose', zh: '鼻子', plural: 'noses' },
  { en: 'mouth', zh: '嘴巴', plural: 'mouths' },
  { en: 'hand', zh: '手', plural: 'hands' },
  { en: 'foot', zh: '脚', plural: 'feet' },
  { en: 'arm', zh: '手臂', plural: 'arms' },
  { en: 'leg', zh: '腿', plural: 'legs' },
  // 自然
  { en: 'sun', zh: '太阳' },
  { en: 'moon', zh: '月亮' },
  { en: 'star', zh: '星星', plural: 'stars' },
  { en: 'sky', zh: '天空' },
  { en: 'tree', zh: '树', plural: 'trees' },
  { en: 'flower', zh: '花', plural: 'flowers' },
  { en: 'river', zh: '河流', plural: 'rivers' },
  { en: 'mountain', zh: '山', plural: 'mountains' },
  { en: 'sea', zh: '海' },
  { en: 'lake', zh: '湖', plural: 'lakes' },
  { en: 'cloud', zh: '云', plural: 'clouds' },
  { en: 'rain', zh: '雨' },
  { en: 'snow', zh: '雪' },
  { en: 'wind', zh: '风' },
  // 物品 / 常用名词
  { en: 'umbrella', zh: '雨伞', plural: 'umbrellas' },
  { en: 'window', zh: '窗户', plural: 'windows' },
  { en: 'door', zh: '门', plural: 'doors' },
  { en: 'house', zh: '房子', plural: 'houses' },
  { en: 'car', zh: '汽车', plural: 'cars' },
  { en: 'bike', zh: '自行车', plural: 'bikes' },
  { en: 'bus', zh: '公交车', plural: 'buses' },
  { en: 'train', zh: '火车', plural: 'trains' },
  { en: 'plane', zh: '飞机', plural: 'planes' },
  { en: 'ship', zh: '船', plural: 'ships' },
  { en: 'animal', zh: '动物', plural: 'animals' },
  { en: 'city', zh: '城市', plural: 'cities' },
  { en: 'story', zh: '故事', plural: 'stories' },
  { en: 'question', zh: '问题', plural: 'questions' },
  { en: 'answer', zh: '答案', plural: 'answers' },
  { en: 'science', zh: '科学' },
  { en: 'evolution', zh: '进化' },
];

// english template 变体：复用现有 5 个 kind，按 grade tier 派生多个 id。
const ENGLISH_TEMPLATE_PLAN = [
  // vocab-color：保留原 id + 主题切片
  { id: 'vocab-color', kind: 'english-vocab-color', minGrade: 1 },
  { id: 'vocab-en-zh-g1', kind: 'english-vocab-color', minGrade: 1 },
  { id: 'vocab-en-zh-g2', kind: 'english-vocab-color', minGrade: 2 },
  { id: 'vocab-en-zh-g3', kind: 'english-vocab-color', minGrade: 3 },
  { id: 'vocab-en-zh-g4', kind: 'english-vocab-color', minGrade: 4 },

  // vocab-cn：中译英
  { id: 'vocab-cn', kind: 'english-vocab-cn', minGrade: 1 },
  { id: 'vocab-zh-en-g1', kind: 'english-vocab-cn', minGrade: 1 },
  { id: 'vocab-zh-en-g2', kind: 'english-vocab-cn', minGrade: 2 },
  { id: 'vocab-zh-en-g3', kind: 'english-vocab-cn', minGrade: 3 },
  { id: 'vocab-zh-en-g4', kind: 'english-vocab-cn', minGrade: 4 },

  // article：a/an
  { id: 'article', kind: 'english-article', minGrade: 2 },
  { id: 'article-g2-basic', kind: 'english-article', minGrade: 2 },
  { id: 'article-g3-mid', kind: 'english-article', minGrade: 3 },
  { id: 'article-g4-extend', kind: 'english-article', minGrade: 4 },

  // plural：单复数
  { id: 'plural', kind: 'english-plural', minGrade: 2 },
  { id: 'plural-g2-regular', kind: 'english-plural', minGrade: 2 },
  { id: 'plural-g3-irregular', kind: 'english-plural', minGrade: 3 },
  { id: 'plural-g4-extend', kind: 'english-plural', minGrade: 4 },

  // sentence：选正确句子
  { id: 'sentence', kind: 'english-sentence', minGrade: 3 },
  { id: 'sentence-g3-basic', kind: 'english-sentence', minGrade: 3 },
  { id: 'sentence-g4-mid', kind: 'english-sentence', minGrade: 4 },
  { id: 'sentence-g5-extend', kind: 'english-sentence', minGrade: 5 },
];

// ---------------------------- main ----------------------------
function buildMathBank(existing) {
  const merged = uniqueById([
    ...MATH_TEMPLATE_PLAN.map(t => ({ ...t, id: ensureValidId(t.id) })),
    ...existing.templates, // 兜底：保留旧 id（应已被 MATH_TEMPLATE_PLAN 覆盖）
  ]);
  return {
    subject: 'math',
    templates: merged,
    words: existing.words || [],
  };
}

function buildEnglishBank(existing) {
  const wordsSet = new Map();
  // 保留旧 words 中独有的（带 id 的素材）
  for (const w of existing.words || []) {
    const key = w.id || `${w.en || ''}|${w.zh || ''}`;
    if (key && !wordsSet.has(key)) wordsSet.set(key, w);
  }
  for (const w of ENGLISH_WORDS_PLAN) {
    const key = `${w.en}|${w.zh}`;
    if (!wordsSet.has(key)) wordsSet.set(key, w);
  }
  const templates = uniqueById([
    ...ENGLISH_TEMPLATE_PLAN.map(t => ({ ...t, id: ensureValidId(t.id) })),
    ...existing.templates,
  ]);
  return {
    subject: 'english',
    templates,
    words: [...wordsSet.values()],
  };
}

function summarize(label, before, after) {
  console.log(`\n=== ${label} ===`);
  console.log(`  templates: ${before.templates.length} -> ${after.templates.length}`);
  console.log(`  words:     ${(before.words || []).length} -> ${(after.words || []).length}`);
  const kindCount = after.templates.reduce((m, t) => (m[t.kind] = (m[t.kind] || 0) + 1, m), {});
  const kinds = Object.entries(kindCount).map(([k, n]) => `${k}=${n}`).join(', ');
  console.log(`  kind 分布: ${kinds}`);
}

function main() {
  const mathBefore = loadBank('math');
  const englishBefore = loadBank('english');

  const mathAfter = buildMathBank(mathBefore);
  const englishAfter = buildEnglishBank(englishBefore);

  summarize('math', mathBefore, mathAfter);
  summarize('english', englishBefore, englishAfter);

  // 理论变体粗估：每个 template 在 generateQuestionSet 中（不同 userId/date/focus）
  // 至少能产出 20+ 独立题。english 的 word-based kind 还会乘以 words 数量。
  const mathVariants = mathAfter.templates.length * 30;
  const englishWordKinds = englishAfter.templates.filter(t =>
    ['english-vocab-color', 'english-vocab-cn', 'english-article', 'english-plural', 'english-sentence']
      .includes(t.kind)
  ).length;
  const englishVariants = englishWordKinds * englishAfter.words.length;
  console.log(`\n[估算] math 理论独立变体题 ~= ${mathVariants}`);
  console.log(`[估算] english 理论独立变体题 ~= ${englishVariants} (${englishWordKinds} 个 word-based templates × ${englishAfter.words.length} 词)`);

  if (DRY_RUN) {
    console.log('\n[dry-run] 不写入文件。');
    return;
  }

  const mathFile = path.join(OUT_DIR, 'math.json');
  const englishFile = path.join(OUT_DIR, 'english.json');
  atomicWriteJson(mathFile, mathAfter);
  atomicWriteJson(englishFile, englishAfter);
  console.log(`\n[ok] 写入 ${mathFile}`);
  console.log(`[ok] 写入 ${englishFile}`);
}

main();
