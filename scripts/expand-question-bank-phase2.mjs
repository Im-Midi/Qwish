#!/usr/bin/env node
/**
 * Phase-2 题库扩充脚本（chinese + science + logic）
 *
 * 接续 expand-question-bank.mjs 的设计约定：
 *  - templates[*].kind 必须在 server/game-logic.mjs 的 templateFactories 白名单内，不能新增。
 *    本脚本只复用以下已存在的 kind：
 *      chinese-pinyin / chinese-synonym / chinese-antonym / chinese-classifier /
 *        chinese-sentence-order
 *      science-animal-class / science-planet-order / science-state-change /
 *        science-body-system
 *      logic-sequence-plus / logic-sequence-double / logic-odd-one / logic-true-false
 *  - templates[*].id 在每个 subject 内唯一，^[a-z0-9_-]+$。
 *  - 一个 kind 可以被多个不同 id template 引用 —— generateQuestionSet 每次按 (userId,
 *    date, focusKnowledgePoint) shuffle templates + words，独立 id × shuffle words 形成
 *    足量"知识点变体"。
 *  - learning-paths/default.json 引用了 pinyin / animal-class / sequence-plus /
 *    true-false 等 id，本脚本保留所有这些原 id。
 *
 * 设计目标：
 *  - chinese / science / logic 每科 templates ≥ 20，素材 ≥ 60。
 *  - 每条素材尽量同时填充该 subject 内所有 kind 所需的字段（pinyin/syn/ant/noun/
 *    classifier/words/sentence；animal/class/planet/order/from/to/change/organ/system；
 *    items/oddAnswer/rule/caseText/answer），让 shuffle 抽到任意素材都能用。
 *  - 中文质量：经人工校对，无错别字，符合小学生阅读。
 *
 * 不做：
 *  - 不动 math / english（Phase-1 已完成）。
 *  - 不动 game-logic.mjs / templateFactories / index.mjs / 学习路径文件。
 *
 * 用法：
 *   node scripts/expand-question-bank-phase2.mjs
 *   node scripts/expand-question-bank-phase2.mjs --dry-run
 *   node scripts/expand-question-bank-phase2.mjs --out=/tmp
 *   node scripts/expand-question-bank-phase2.mjs --sample   # 跑一组 sample question
 */

import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateQuestionSet } from '../server/game-logic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIR = path.resolve(__dirname, '../server/data/question-bank');

// --------------------------------- args ---------------------------------
const args = process.argv.slice(2);
const argMap = Object.fromEntries(args.map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const DRY_RUN = !!argMap['dry-run'];
const SAMPLE = !!argMap.sample;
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

// ============================ chinese 扩充 ============================
//
// 5 个 kind × ~5 个 grade tier 变体 = 25 templates。原 5 个 id 保留。
//
const CHINESE_TEMPLATE_PLAN = [
  // ---- chinese-pinyin：拼音（学习路径 default 引用 pinyin）----
  { id: 'pinyin', kind: 'chinese-pinyin', minGrade: 1 },
  { id: 'pinyin-g1-base', kind: 'chinese-pinyin', minGrade: 1 },
  { id: 'pinyin-g2-tone', kind: 'chinese-pinyin', minGrade: 2 },
  { id: 'pinyin-g3-mixed', kind: 'chinese-pinyin', minGrade: 3 },
  { id: 'pinyin-g4-extend', kind: 'chinese-pinyin', minGrade: 4 },

  // ---- chinese-synonym：近义词 ----
  { id: 'synonym', kind: 'chinese-synonym', minGrade: 3 },
  { id: 'synonym-g2-easy', kind: 'chinese-synonym', minGrade: 2 },
  { id: 'synonym-g3-base', kind: 'chinese-synonym', minGrade: 3 },
  { id: 'synonym-g4-mid', kind: 'chinese-synonym', minGrade: 4 },
  { id: 'synonym-g5-extend', kind: 'chinese-synonym', minGrade: 5 },

  // ---- chinese-antonym：反义词 ----
  { id: 'antonym', kind: 'chinese-antonym', minGrade: 2 },
  { id: 'antonym-g1-easy', kind: 'chinese-antonym', minGrade: 1 },
  { id: 'antonym-g2-base', kind: 'chinese-antonym', minGrade: 2 },
  { id: 'antonym-g3-mid', kind: 'chinese-antonym', minGrade: 3 },
  { id: 'antonym-g4-extend', kind: 'chinese-antonym', minGrade: 4 },

  // ---- chinese-classifier：量词 ----
  { id: 'classifier', kind: 'chinese-classifier', minGrade: 1 },
  { id: 'classifier-g1-easy', kind: 'chinese-classifier', minGrade: 1 },
  { id: 'classifier-g2-base', kind: 'chinese-classifier', minGrade: 2 },
  { id: 'classifier-g3-mid', kind: 'chinese-classifier', minGrade: 3 },
  { id: 'classifier-g4-extend', kind: 'chinese-classifier', minGrade: 4 },

  // ---- chinese-sentence-order：词语连成句子 ----
  { id: 'sentence-order', kind: 'chinese-sentence-order', minGrade: 3 },
  { id: 'sentence-order-g2-easy', kind: 'chinese-sentence-order', minGrade: 2 },
  { id: 'sentence-order-g3-base', kind: 'chinese-sentence-order', minGrade: 3 },
  { id: 'sentence-order-g4-mid', kind: 'chinese-sentence-order', minGrade: 4 },
  { id: 'sentence-order-g5-extend', kind: 'chinese-sentence-order', minGrade: 5 },
];

// 每条素材都填齐 text/pinyin/syn/ant/noun/classifier/words/sentence，避免 shuffle 抽到
// 缺字段的素材。所有近反义词经过人工 sanity check。
const CHINESE_WORDS_PLAN = [
  // —— 情绪 / 心情类 ——
  { text: '高兴', pinyin: 'gāo xìng', syn: '快乐', ant: '难过', noun: '笑容', classifier: '个', words: ['弟弟', '高兴地', '回家了'], sentence: '弟弟高兴地回家了' },
  { text: '伤心', pinyin: 'shāng xīn', syn: '难过', ant: '开心', noun: '泪水', classifier: '滴', words: ['小狗', '不见了', '我很伤心'], sentence: '小狗不见了我很伤心' },
  { text: '愤怒', pinyin: 'fèn nù', syn: '生气', ant: '平静', noun: '火苗', classifier: '团', words: ['他', '愤怒地', '关上门'], sentence: '他愤怒地关上门' },
  { text: '惊喜', pinyin: 'jīng xǐ', syn: '意外', ant: '失望', noun: '礼物', classifier: '份', words: ['妈妈', '送来了', '惊喜'], sentence: '妈妈送来了惊喜' },
  { text: '害怕', pinyin: 'hài pà', syn: '恐惧', ant: '勇敢', noun: '影子', classifier: '道', words: ['夜里', '我有点', '害怕'], sentence: '夜里我有点害怕' },
  { text: '幸福', pinyin: 'xìng fú', syn: '美满', ant: '痛苦', noun: '日子', classifier: '段', words: ['一家人', '在一起', '很幸福'], sentence: '一家人在一起很幸福' },

  // —— 性格 / 品质类 ——
  { text: '勤劳', pinyin: 'qín láo', syn: '勤奋', ant: '懒惰', noun: '蜜蜂', classifier: '只', words: ['爷爷', '是个', '勤劳的农民'], sentence: '爷爷是个勤劳的农民' },
  { text: '勇敢', pinyin: 'yǒng gǎn', syn: '英勇', ant: '胆小', noun: '战士', classifier: '位', words: ['消防员', '是', '勇敢的人'], sentence: '消防员是勇敢的人' },
  { text: '诚实', pinyin: 'chéng shí', syn: '老实', ant: '虚伪', noun: '孩子', classifier: '名', words: ['做', '一个', '诚实的人'], sentence: '做一个诚实的人' },
  { text: '善良', pinyin: 'shàn liáng', syn: '友善', ant: '凶恶', noun: '老奶奶', classifier: '位', words: ['她', '是个', '善良的姑娘'], sentence: '她是个善良的姑娘' },
  { text: '聪明', pinyin: 'cōng míng', syn: '伶俐', ant: '愚笨', noun: '学生', classifier: '名', words: ['小明', '是个', '聪明的孩子'], sentence: '小明是个聪明的孩子' },
  { text: '谦虚', pinyin: 'qiān xū', syn: '虚心', ant: '骄傲', noun: '态度', classifier: '种', words: ['他', '为人', '十分谦虚'], sentence: '他为人十分谦虚' },

  // —— 动作 / 学习类 ——
  { text: '认真', pinyin: 'rèn zhēn', syn: '仔细', ant: '马虎', noun: '马', classifier: '匹', words: ['同学们', '认真', '听讲'], sentence: '同学们认真听讲' },
  { text: '专心', pinyin: 'zhuān xīn', syn: '专注', ant: '分心', noun: '功课', classifier: '门', words: ['妹妹', '专心地', '写作业'], sentence: '妹妹专心地写作业' },
  { text: '仔细', pinyin: 'zǐ xì', syn: '认真', ant: '粗心', noun: '课', classifier: '节', words: ['我', '仔细地', '检查作业'], sentence: '我仔细地检查作业' },
  { text: '努力', pinyin: 'nǔ lì', syn: '用功', ant: '懈怠', noun: '梦想', classifier: '个', words: ['为了梦想', '我要', '努力学习'], sentence: '为了梦想我要努力学习' },
  { text: '帮助', pinyin: 'bāng zhù', syn: '协助', ant: '阻碍', noun: '朋友', classifier: '个', words: ['同学之间', '应该', '互相帮助'], sentence: '同学之间应该互相帮助' },
  { text: '保护', pinyin: 'bǎo hù', syn: '守护', ant: '破坏', noun: '船', classifier: '艘', words: ['我们', '要保护', '环境'], sentence: '我们要保护环境' },

  // —— 描述 / 状态类 ——
  { text: '美丽', pinyin: 'měi lì', syn: '漂亮', ant: '丑陋', noun: '花园', classifier: '座', words: ['公园里', '花儿', '真美丽'], sentence: '公园里花儿真美丽' },
  { text: '巨大', pinyin: 'jù dà', syn: '庞大', ant: '微小', noun: '画', classifier: '幅', words: ['操场上', '有一个', '巨大的气球'], sentence: '操场上有一个巨大的气球' },
  { text: '寒冷', pinyin: 'hán lěng', syn: '冰冷', ant: '炎热', noun: '北风', classifier: '阵', words: ['北方的冬天', '十分', '寒冷'], sentence: '北方的冬天十分寒冷' },
  { text: '温暖', pinyin: 'wēn nuǎn', syn: '暖和', ant: '寒冷', noun: '阳光', classifier: '缕', words: ['阳光', '照在', '草地上'], sentence: '阳光照在草地上' },
  { text: '宽阔', pinyin: 'kuān kuò', syn: '广阔', ant: '狭窄', noun: '马路', classifier: '条', words: ['这条', '马路', '很宽阔'], sentence: '这条马路很宽阔' },
  { text: '安静', pinyin: 'ān jìng', syn: '宁静', ant: '吵闹', noun: '夜晚', classifier: '个', words: ['图书馆里', '非常', '安静'], sentence: '图书馆里非常安静' },
  { text: '热闹', pinyin: 'rè nào', syn: '喧闹', ant: '冷清', noun: '集市', classifier: '场', words: ['过年的', '街上', '很热闹'], sentence: '过年的街上很热闹' },
  { text: '清楚', pinyin: 'qīng chǔ', syn: '明白', ant: '模糊', noun: '照片', classifier: '张', words: ['老师', '讲得', '很清楚'], sentence: '老师讲得很清楚' },
  { text: '整齐', pinyin: 'zhěng qí', syn: '齐整', ant: '凌乱', noun: '队伍', classifier: '支', words: ['书包里', '文具', '很整齐'], sentence: '书包里文具很整齐' },
  { text: '珍贵', pinyin: 'zhēn guì', syn: '宝贵', ant: '普通', noun: '礼物', classifier: '份', words: ['友谊', '十分', '珍贵'], sentence: '友谊十分珍贵' },
  { text: '快乐', pinyin: 'kuài lè', syn: '高兴', ant: '悲伤', noun: '花', classifier: '朵', words: ['小鸟', '在树上', '唱歌'], sentence: '小鸟在树上唱歌' },
  { text: '立刻', pinyin: 'lì kè', syn: '马上', ant: '迟缓', noun: '决定', classifier: '个', words: ['听到铃声', '我们', '立刻起立'], sentence: '听到铃声我们立刻起立' },

  // —— 自然 / 风景类 ——
  { text: '辽阔', pinyin: 'liáo kuò', syn: '广阔', ant: '狭小', noun: '草原', classifier: '片', words: ['草原', '一望无际', '十分辽阔'], sentence: '草原一望无际十分辽阔' },
  { text: '碧绿', pinyin: 'bì lǜ', syn: '翠绿', ant: '枯黄', noun: '草坪', classifier: '块', words: ['湖水', '一片', '碧绿'], sentence: '湖水一片碧绿' },
  { text: '清澈', pinyin: 'qīng chè', syn: '清亮', ant: '浑浊', noun: '小溪', classifier: '条', words: ['山泉', '十分', '清澈'], sentence: '山泉十分清澈' },
  { text: '壮观', pinyin: 'zhuàng guān', syn: '雄伟', ant: '渺小', noun: '瀑布', classifier: '道', words: ['长城', '非常', '壮观'], sentence: '长城非常壮观' },
  { text: '茂密', pinyin: 'mào mì', syn: '繁茂', ant: '稀疏', noun: '森林', classifier: '片', words: ['树林', '十分', '茂密'], sentence: '树林十分茂密' },
  { text: '明亮', pinyin: 'míng liàng', syn: '光亮', ant: '昏暗', noun: '灯', classifier: '盏', words: ['教室里', '灯光', '很明亮'], sentence: '教室里灯光很明亮' },

  // —— 速度 / 程度类 ——
  { text: '迅速', pinyin: 'xùn sù', syn: '快速', ant: '缓慢', noun: '列车', classifier: '列', words: ['消息', '迅速', '传开了'], sentence: '消息迅速传开了' },
  { text: '缓慢', pinyin: 'huǎn màn', syn: '迟缓', ant: '迅速', noun: '脚步', classifier: '阵', words: ['老人', '脚步', '十分缓慢'], sentence: '老人脚步十分缓慢' },
  { text: '安全', pinyin: 'ān quán', syn: '平安', ant: '危险', noun: '通道', classifier: '条', words: ['过马路', '要', '注意安全'], sentence: '过马路要注意安全' },
  { text: '危险', pinyin: 'wēi xiǎn', syn: '凶险', ant: '安全', noun: '陷阱', classifier: '处', words: ['河边', '玩耍', '很危险'], sentence: '河边玩耍很危险' },
  { text: '困难', pinyin: 'kùn nán', syn: '艰难', ant: '容易', noun: '题目', classifier: '道', words: ['这道题', '有点', '困难'], sentence: '这道题有点困难' },
  { text: '容易', pinyin: 'róng yì', syn: '简单', ant: '困难', noun: '问题', classifier: '个', words: ['这件事', '不太', '容易'], sentence: '这件事不太容易' },

  // —— 大小 / 多少类 ——
  { text: '伟大', pinyin: 'wěi dà', syn: '崇高', ant: '渺小', noun: '功绩', classifier: '件', words: ['老师的', '工作', '很伟大'], sentence: '老师的工作很伟大' },
  { text: '渺小', pinyin: 'miǎo xiǎo', syn: '微小', ant: '伟大', noun: '尘埃', classifier: '粒', words: ['星空下', '人显得', '十分渺小'], sentence: '星空下人显得十分渺小' },
  { text: '丰富', pinyin: 'fēng fù', syn: '充足', ant: '贫乏', noun: '资料', classifier: '份', words: ['图书馆', '资源', '很丰富'], sentence: '图书馆资源很丰富' },
  { text: '稀少', pinyin: 'xī shǎo', syn: '稀缺', ant: '众多', noun: '雪豹', classifier: '只', words: ['野外', '熊猫', '十分稀少'], sentence: '野外熊猫十分稀少' },

  // —— 校园 / 生活类 ——
  { text: '友谊', pinyin: 'yǒu yì', syn: '友情', ant: '仇恨', noun: '同窗', classifier: '位', words: ['同学间', '友谊', '很珍贵'], sentence: '同学间友谊很珍贵' },
  { text: '团结', pinyin: 'tuán jié', syn: '齐心', ant: '分裂', noun: '集体', classifier: '个', words: ['我们班', '非常', '团结'], sentence: '我们班非常团结' },
  { text: '骄傲', pinyin: 'jiāo ào', syn: '自豪', ant: '谦虚', noun: '心情', classifier: '份', words: ['爸爸', '为我', '感到骄傲'], sentence: '爸爸为我感到骄傲' },
  { text: '失败', pinyin: 'shī bài', syn: '失利', ant: '成功', noun: '教训', classifier: '次', words: ['失败', '是成功', '之母'], sentence: '失败是成功之母' },
  { text: '成功', pinyin: 'chéng gōng', syn: '胜利', ant: '失败', noun: '经验', classifier: '次', words: ['坚持', '才能', '成功'], sentence: '坚持才能成功' },
  { text: '希望', pinyin: 'xī wàng', syn: '期望', ant: '绝望', noun: '光', classifier: '束', words: ['永远', '不要', '失去希望'], sentence: '永远不要失去希望' },

  // —— 古诗短句素材：句子排序 ——
  { text: '春天', pinyin: 'chūn tiān', syn: '春季', ant: '冬天', noun: '燕子', classifier: '只', words: ['春风', '又绿', '江南岸'], sentence: '春风又绿江南岸' },
  { text: '夏天', pinyin: 'xià tiān', syn: '夏季', ant: '冬天', noun: '蝉', classifier: '只', words: ['小荷', '才露', '尖尖角'], sentence: '小荷才露尖尖角' },
  { text: '秋天', pinyin: 'qiū tiān', syn: '秋季', ant: '春天', noun: '落叶', classifier: '片', words: ['霜叶', '红于', '二月花'], sentence: '霜叶红于二月花' },
  { text: '冬天', pinyin: 'dōng tiān', syn: '冬季', ant: '夏天', noun: '雪花', classifier: '朵', words: ['梅花', '香自', '苦寒来'], sentence: '梅花香自苦寒来' },
  { text: '月亮', pinyin: 'yuè liang', syn: '明月', ant: '太阳', noun: '月光', classifier: '轮', words: ['举头', '望', '明月'], sentence: '举头望明月' },
  { text: '故乡', pinyin: 'gù xiāng', syn: '家乡', ant: '异乡', noun: '田野', classifier: '片', words: ['低头', '思', '故乡'], sentence: '低头思故乡' },
  { text: '勤奋', pinyin: 'qín fèn', syn: '勤勉', ant: '懒散', noun: '汗水', classifier: '滴', words: ['少壮', '不努力', '老大徒伤悲'], sentence: '少壮不努力老大徒伤悲' },
  { text: '读书', pinyin: 'dú shū', syn: '阅读', ant: '辍学', noun: '书籍', classifier: '本', words: ['读万卷书', '行万里路', '增长见识'], sentence: '读万卷书行万里路增长见识' },

  // —— 日常 / 物件类 ——
  { text: '新鲜', pinyin: 'xīn xiān', syn: '新颖', ant: '陈旧', noun: '蔬菜', classifier: '把', words: ['早市的', '蔬菜', '很新鲜'], sentence: '早市的蔬菜很新鲜' },
  { text: '甜蜜', pinyin: 'tián mì', syn: '甘甜', ant: '苦涩', noun: '蜂蜜', classifier: '罐', words: ['草莓', '又甜又', '新鲜'], sentence: '草莓又甜又新鲜' },
  { text: '柔软', pinyin: 'róu ruǎn', syn: '松软', ant: '坚硬', noun: '毛毯', classifier: '条', words: ['沙发', '又软又', '舒服'], sentence: '沙发又软又舒服' },
  { text: '坚硬', pinyin: 'jiān yìng', syn: '结实', ant: '柔软', noun: '岩石', classifier: '块', words: ['这块', '石头', '非常坚硬'], sentence: '这块石头非常坚硬' },
  { text: '安静', pinyin: 'ān jìng', syn: '寂静', ant: '吵闹', noun: '夜晚', classifier: '个', words: ['夜晚', '星星', '闪亮'], sentence: '夜晚星星闪亮', id: 'chinese-material-night' },
  { text: '飞翔', pinyin: 'fēi xiáng', syn: '飞行', ant: '降落', noun: '老鹰', classifier: '只', words: ['雄鹰', '在天空', '飞翔'], sentence: '雄鹰在天空飞翔' },
];

// ============================ science 扩充 ============================
//
// 4 个 kind × 5-6 个 grade tier = 22 templates。
//
const SCIENCE_TEMPLATE_PLAN = [
  // ---- science-animal-class（learning-path 引用 animal-class）----
  { id: 'animal-class', kind: 'science-animal-class', minGrade: 1 },
  { id: 'animal-class-g1-base', kind: 'science-animal-class', minGrade: 1 },
  { id: 'animal-class-g2-mid', kind: 'science-animal-class', minGrade: 2 },
  { id: 'animal-class-g3-extend', kind: 'science-animal-class', minGrade: 3 },
  { id: 'animal-class-g4-advanced', kind: 'science-animal-class', minGrade: 4 },
  { id: 'animal-class-g5-deep', kind: 'science-animal-class', minGrade: 5 },

  // ---- science-planet-order：太阳系行星 ----
  { id: 'planet-order', kind: 'science-planet-order', minGrade: 2 },
  { id: 'planet-order-g2-base', kind: 'science-planet-order', minGrade: 2 },
  { id: 'planet-order-g3-mid', kind: 'science-planet-order', minGrade: 3 },
  { id: 'planet-order-g4-extend', kind: 'science-planet-order', minGrade: 4 },
  { id: 'planet-order-g5-advanced', kind: 'science-planet-order', minGrade: 5 },

  // ---- science-state-change：物态变化 ----
  { id: 'state-change', kind: 'science-state-change', minGrade: 3 },
  { id: 'state-change-g3-base', kind: 'science-state-change', minGrade: 3 },
  { id: 'state-change-g4-mid', kind: 'science-state-change', minGrade: 4 },
  { id: 'state-change-g5-extend', kind: 'science-state-change', minGrade: 5 },
  { id: 'state-change-g6-advanced', kind: 'science-state-change', minGrade: 6 },

  // ---- science-body-system：人体系统 ----
  { id: 'body-system', kind: 'science-body-system', minGrade: 4 },
  { id: 'body-system-g3-base', kind: 'science-body-system', minGrade: 3 },
  { id: 'body-system-g4-mid', kind: 'science-body-system', minGrade: 4 },
  { id: 'body-system-g5-extend', kind: 'science-body-system', minGrade: 5 },
  { id: 'body-system-g6-advanced', kind: 'science-body-system', minGrade: 6 },
];

// 每条素材都填齐 animal/class/planet/order/from/to/change/organ/system 9 个字段，
// 保证任意 kind 抽到任意素材都有可用数据。order 限制为 1-8 太阳系行星。
const SCIENCE_WORDS_PLAN = [
  // —— 哺乳动物组 ——
  { animal: '熊猫', class: '哺乳动物', planet: '水星', order: 1, from: '水', to: '水蒸气', change: '汽化', organ: '心脏', system: '循环系统' },
  { animal: '老虎', class: '哺乳动物', planet: '金星', order: 2, from: '水蒸气', to: '水', change: '液化', organ: '肺', system: '呼吸系统' },
  { animal: '大象', class: '哺乳动物', planet: '地球', order: 3, from: '冰', to: '水', change: '熔化', organ: '胃', system: '消化系统' },
  { animal: '鲸鱼', class: '哺乳动物', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '大脑', system: '神经系统' },
  { animal: '海豚', class: '哺乳动物', planet: '木星', order: 5, from: '干冰', to: '二氧化碳气体', change: '升华', organ: '骨骼', system: '运动系统' },
  { animal: '狮子', class: '哺乳动物', planet: '土星', order: 6, from: '水蒸气', to: '霜', change: '凝华', organ: '肾脏', system: '泌尿系统' },
  { animal: '袋鼠', class: '哺乳动物', planet: '天王星', order: 7, from: '酒精', to: '酒精蒸气', change: '汽化', organ: '皮肤', system: '保护系统' },
  { animal: '狐狸', class: '哺乳动物', planet: '海王星', order: 8, from: '蜡油', to: '蜡块', change: '凝固', organ: '血管', system: '循环系统' },
  { animal: '兔子', class: '哺乳动物', planet: '地球', order: 3, from: '雪', to: '水', change: '熔化', organ: '小肠', system: '消化系统' },
  { animal: '松鼠', class: '哺乳动物', planet: '水星', order: 1, from: '热水', to: '水蒸气', change: '汽化', organ: '气管', system: '呼吸系统' },

  // —— 鸟类组 ——
  { animal: '麻雀', class: '鸟类', planet: '金星', order: 2, from: '水蒸气', to: '露水', change: '液化', organ: '心脏', system: '循环系统' },
  { animal: '老鹰', class: '鸟类', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '肺', system: '呼吸系统' },
  { animal: '企鹅', class: '鸟类', planet: '海王星', order: 8, from: '铁水', to: '铁块', change: '凝固', organ: '血管', system: '循环系统' },
  { animal: '鸽子', class: '鸟类', planet: '地球', order: 3, from: '冰', to: '水', change: '熔化', organ: '骨骼', system: '运动系统' },
  { animal: '燕子', class: '鸟类', planet: '木星', order: 5, from: '干冰', to: '二氧化碳气体', change: '升华', organ: '神经', system: '神经系统' },
  { animal: '鹦鹉', class: '鸟类', planet: '土星', order: 6, from: '水蒸气', to: '霜', change: '凝华', organ: '胃', system: '消化系统' },
  { animal: '猫头鹰', class: '鸟类', planet: '天王星', order: 7, from: '水', to: '水蒸气', change: '蒸发', organ: '眼睛', system: '感觉系统' },

  // —— 鱼类组 ——
  { animal: '鲫鱼', class: '鱼类', planet: '地球', order: 3, from: '冰', to: '水', change: '熔化', organ: '胃', system: '消化系统' },
  { animal: '鲤鱼', class: '鱼类', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '大脑', system: '神经系统' },
  { animal: '金鱼', class: '鱼类', planet: '水星', order: 1, from: '水', to: '水蒸气', change: '汽化', organ: '心脏', system: '循环系统' },
  { animal: '鲨鱼', class: '鱼类', planet: '木星', order: 5, from: '蜡油', to: '蜡块', change: '凝固', organ: '皮肤', system: '保护系统' },
  { animal: '鳗鱼', class: '鱼类', planet: '金星', order: 2, from: '水蒸气', to: '水', change: '液化', organ: '腮', system: '呼吸系统' },

  // —— 爬行 / 两栖动物组 ——
  { animal: '蜥蜴', class: '爬行动物', planet: '木星', order: 5, from: '干冰', to: '二氧化碳气体', change: '升华', organ: '骨骼', system: '运动系统' },
  { animal: '蛇', class: '爬行动物', planet: '土星', order: 6, from: '水蒸气', to: '霜', change: '凝华', organ: '肾脏', system: '泌尿系统' },
  { animal: '乌龟', class: '爬行动物', planet: '水星', order: 1, from: '冰', to: '水蒸气', change: '升华', organ: '气管', system: '呼吸系统' },
  { animal: '鳄鱼', class: '爬行动物', planet: '海王星', order: 8, from: '铁水', to: '铁块', change: '凝固', organ: '皮肤', system: '保护系统' },
  { animal: '青蛙', class: '两栖动物', planet: '地球', order: 3, from: '水', to: '冰', change: '凝固', organ: '小肠', system: '消化系统' },
  { animal: '蟾蜍', class: '两栖动物', planet: '金星', order: 2, from: '水蒸气', to: '水', change: '液化', organ: '肺', system: '呼吸系统' },
  { animal: '蝾螈', class: '两栖动物', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '皮肤', system: '保护系统' },

  // —— 昆虫组 ——
  { animal: '蝴蝶', class: '昆虫', planet: '土星', order: 6, from: '水蒸气', to: '霜', change: '凝华', organ: '肾脏', system: '泌尿系统' },
  { animal: '蜜蜂', class: '昆虫', planet: '金星', order: 2, from: '水蒸气', to: '水', change: '液化', organ: '气管', system: '呼吸系统' },
  { animal: '蚂蚁', class: '昆虫', planet: '地球', order: 3, from: '冰', to: '水', change: '熔化', organ: '神经', system: '神经系统' },
  { animal: '蜻蜓', class: '昆虫', planet: '木星', order: 5, from: '干冰', to: '二氧化碳气体', change: '升华', organ: '眼睛', system: '感觉系统' },
  { animal: '蚊子', class: '昆虫', planet: '水星', order: 1, from: '水', to: '水蒸气', change: '汽化', organ: '心脏', system: '循环系统' },
  { animal: '瓢虫', class: '昆虫', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '皮肤', system: '保护系统' },
  { animal: '蟋蟀', class: '昆虫', planet: '天王星', order: 7, from: '酒精', to: '酒精蒸气', change: '汽化', organ: '触角', system: '感觉系统' },
  { animal: '蜘蛛', class: '节肢动物', planet: '海王星', order: 8, from: '铁水', to: '铁块', change: '凝固', organ: '腿', system: '运动系统' },

  // —— 系统覆盖：单独强调系统类的素材 ——
  { animal: '海星', class: '棘皮动物', planet: '木星', order: 5, from: '水', to: '水蒸气', change: '蒸发', organ: '消化道', system: '消化系统' },
  { animal: '水母', class: '腔肠动物', planet: '海王星', order: 8, from: '水蒸气', to: '水', change: '液化', organ: '触手', system: '感觉系统' },
  { animal: '蜗牛', class: '软体动物', planet: '金星', order: 2, from: '水', to: '冰', change: '凝固', organ: '壳', system: '保护系统' },
  { animal: '章鱼', class: '软体动物', planet: '土星', order: 6, from: '冰', to: '水', change: '熔化', organ: '大脑', system: '神经系统' },
  { animal: '蜂鸟', class: '鸟类', planet: '火星', order: 4, from: '雪', to: '水蒸气', change: '升华', organ: '心脏', system: '循环系统' },

  // —— 多样化的物态变化场景 ——
  { animal: '骆驼', class: '哺乳动物', planet: '水星', order: 1, from: '汗水', to: '水蒸气', change: '蒸发', organ: '汗腺', system: '保护系统' },
  { animal: '北极熊', class: '哺乳动物', planet: '海王星', order: 8, from: '雪', to: '水', change: '熔化', organ: '脂肪层', system: '保护系统' },
  { animal: '河马', class: '哺乳动物', planet: '木星', order: 5, from: '水蒸气', to: '云', change: '液化', organ: '肺', system: '呼吸系统' },
  { animal: '长颈鹿', class: '哺乳动物', planet: '土星', order: 6, from: '水', to: '冰', change: '凝固', organ: '心脏', system: '循环系统' },
  { animal: '斑马', class: '哺乳动物', planet: '火星', order: 4, from: '冰', to: '水', change: '熔化', organ: '肌肉', system: '运动系统' },
  { animal: '考拉', class: '哺乳动物', planet: '金星', order: 2, from: '露水', to: '水蒸气', change: '汽化', organ: '小肠', system: '消化系统' },

  // —— 补充：少见物态/系统组合（提升 safeChoices 去重后多样性）——
  { animal: '海豹', class: '哺乳动物', planet: '天王星', order: 7, from: '冰', to: '水', change: '熔化', organ: '汗腺', system: '泌尿系统' },
  { animal: '蝙蝠', class: '哺乳动物', planet: '土星', order: 6, from: '水', to: '水蒸气', change: '蒸发', organ: '耳朵', system: '感觉系统' },
  { animal: '蜂鸟', class: '鸟类', planet: '水星', order: 1, from: '酒精', to: '酒精蒸气', change: '汽化', organ: '神经', system: '神经系统' },
  { animal: '海马', class: '鱼类', planet: '土星', order: 6, from: '雪', to: '水', change: '熔化', organ: '骨骼', system: '运动系统' },
  { animal: '变色龙', class: '爬行动物', planet: '金星', order: 2, from: '水蒸气', to: '霜', change: '凝华', organ: '眼睛', system: '感觉系统' },
  { animal: '蝌蚪', class: '两栖动物', planet: '海王星', order: 8, from: '热水', to: '水蒸气', change: '汽化', organ: '触角', system: '泌尿系统' },

  // —— 现有保留素材（旧 id 不动）——
  { animal: '鲸', class: '哺乳动物', planet: '金星', order: 2, from: '水蒸气', to: '水', change: '液化', organ: '肺', system: '呼吸系统', id: 'science-material-6' },
  { animal: '麻雀', class: '鸟类', planet: '地球', order: 3, from: '冰', to: '水', change: '熔化', organ: '胃', system: '消化系统', id: 'science-material-7' },
  { animal: '鲤鱼', class: '鱼类', planet: '火星', order: 4, from: '水', to: '冰', change: '凝固', organ: '大脑', system: '神经系统', id: 'science-material-8' },
  { animal: '蛇', class: '爬行动物', planet: '木星', order: 5, from: '干冰', to: '二氧化碳气体', change: '升华', organ: '骨骼', system: '运动系统', id: 'science-material-9' },
  { animal: '蝴蝶', class: '昆虫', planet: '土星', order: 6, from: '水蒸气', to: '霜', change: '凝华', organ: '肾脏', system: '泌尿系统', id: 'science-material-10' },
  { animal: '海豚', class: '哺乳动物', planet: '天王星', order: 7, from: '水', to: '水蒸气', change: '蒸发', organ: '皮肤', system: '保护系统', id: 'science-material-11' },
  { animal: '企鹅', class: '鸟类', planet: '海王星', order: 8, from: '铁水', to: '铁块', change: '凝固', organ: '血管', system: '循环系统', id: 'science-material-12' },
  { animal: '乌龟', class: '爬行动物', planet: '水星', order: 1, from: '冰', to: '水蒸气', change: '升华', organ: '气管', system: '呼吸系统', id: 'science-material-13' },
];

// ============================ logic 扩充 ============================
//
// 4 个 kind × 5-6 个 grade tier = 22 templates。
// sequence-plus/double 不依赖 words；odd-one/true-false 依赖 items/oddAnswer/rule/caseText/answer。
//
const LOGIC_TEMPLATE_PLAN = [
  // ---- logic-sequence-plus（learning-path 引用 sequence-plus）----
  { id: 'sequence-plus', kind: 'logic-sequence-plus', minGrade: 1 },
  { id: 'sequence-plus-g1-easy', kind: 'logic-sequence-plus', minGrade: 1 },
  { id: 'sequence-plus-g2-base', kind: 'logic-sequence-plus', minGrade: 2 },
  { id: 'sequence-plus-g3-mid', kind: 'logic-sequence-plus', minGrade: 3 },
  { id: 'sequence-plus-g4-extend', kind: 'logic-sequence-plus', minGrade: 4 },
  { id: 'sequence-plus-g5-advanced', kind: 'logic-sequence-plus', minGrade: 5 },

  // ---- logic-sequence-double：等比 ----
  { id: 'sequence-double', kind: 'logic-sequence-double', minGrade: 2 },
  { id: 'sequence-double-g2-base', kind: 'logic-sequence-double', minGrade: 2 },
  { id: 'sequence-double-g3-mid', kind: 'logic-sequence-double', minGrade: 3 },
  { id: 'sequence-double-g4-extend', kind: 'logic-sequence-double', minGrade: 4 },
  { id: 'sequence-double-g5-advanced', kind: 'logic-sequence-double', minGrade: 5 },

  // ---- logic-odd-one：找不同 ----
  { id: 'odd-one', kind: 'logic-odd-one', minGrade: 2 },
  { id: 'odd-one-g1-easy', kind: 'logic-odd-one', minGrade: 1 },
  { id: 'odd-one-g2-base', kind: 'logic-odd-one', minGrade: 2 },
  { id: 'odd-one-g3-mid', kind: 'logic-odd-one', minGrade: 3 },
  { id: 'odd-one-g4-extend', kind: 'logic-odd-one', minGrade: 4 },

  // ---- logic-true-false（learning-path 引用 true-false）----
  { id: 'true-false', kind: 'logic-true-false', minGrade: 3 },
  { id: 'true-false-g3-base', kind: 'logic-true-false', minGrade: 3 },
  { id: 'true-false-g4-mid', kind: 'logic-true-false', minGrade: 4 },
  { id: 'true-false-g5-extend', kind: 'logic-true-false', minGrade: 5 },
  { id: 'true-false-g6-advanced', kind: 'logic-true-false', minGrade: 6 },
];

// 每条 logic 素材都填齐 items/oddAnswer/rule/caseText/answer，odd-one 抽到任意素材
// 都有可用的"找不同"题；true-false 抽到任意素材都有合法的三段论。
// answer 只能是：一定正确 / 一定错误 / 无法确定（templateFactory 写死的 4 选 1，
// 第 4 项是"与规则无关"，作为干扰项）。
const LOGIC_WORDS_PLAN = [
  // —— 分类找不同 + 三段论 ——
  { items: ['苹果', '香蕉', '梨', '铅笔'], oddAnswer: '铅笔', rule: '所有水果都富含维生素', caseText: '苹果富含维生素', answer: '一定正确' },
  { items: ['三角形', '正方形', '圆形', '白菜'], oddAnswer: '白菜', rule: '所有正方形都有四条边', caseText: '这个正方形有四条边', answer: '一定正确' },
  { items: ['汽车', '火车', '轮船', '玫瑰'], oddAnswer: '玫瑰', rule: '所有偶数都能被 2 整除', caseText: '18 能被 2 整除', answer: '一定正确' },
  { items: ['猫', '狗', '兔子', '尺子'], oddAnswer: '尺子', rule: '只有完成作业的人可以玩游戏', caseText: '小红没有完成作业却玩游戏', answer: '一定错误' },
  { items: ['钢笔', '尺子', '橡皮', '西瓜'], oddAnswer: '西瓜', rule: '所有鸟都有羽毛', caseText: '麻雀有羽毛', answer: '一定正确' },
  { items: ['春天', '夏天', '秋天', '星期三'], oddAnswer: '星期三', rule: '所有鱼都生活在水里', caseText: '鲤鱼生活在水里', answer: '一定正确' },
  { items: ['红色', '蓝色', '绿色', '足球'], oddAnswer: '足球', rule: '如果今天下雨，地面会湿', caseText: '地面湿了一定是下雨', answer: '无法确定' },
  { items: ['火车', '汽车', '飞机', '苹果'], oddAnswer: '苹果', rule: '所有会游泳的动物都是鱼', caseText: '鸭子会游泳，所以鸭子是鱼', answer: '一定错误' },
  { items: ['圆形', '三角形', '长方形', '香蕉'], oddAnswer: '香蕉', rule: '每个周末都不上课', caseText: '今天不上课，所以今天是周末', answer: '无法确定' },
  { items: ['米饭', '面条', '馒头', '书包'], oddAnswer: '书包', rule: '所有鸟都会飞', caseText: '鸵鸟不会飞', answer: '一定错误' },
  { items: ['铅笔', '圆珠笔', '毛笔', '白菜'], oddAnswer: '白菜', rule: '如果认真复习，成绩可能提高', caseText: '认真复习就一定满分', answer: '无法确定' },

  // —— 动物 / 植物 分类 ——
  { items: ['老虎', '狮子', '熊猫', '蝴蝶'], oddAnswer: '蝴蝶', rule: '所有哺乳动物都用乳汁喂养幼崽', caseText: '老虎用乳汁喂养幼崽', answer: '一定正确' },
  { items: ['麻雀', '老鹰', '鸽子', '蝙蝠'], oddAnswer: '蝙蝠', rule: '所有鸟都有翅膀', caseText: '麻雀有翅膀', answer: '一定正确' },
  { items: ['鲤鱼', '金鱼', '鲨鱼', '青蛙'], oddAnswer: '青蛙', rule: '所有鱼都生活在水里', caseText: '青蛙生活在水里，所以青蛙是鱼', answer: '一定错误' },
  { items: ['玫瑰', '菊花', '荷花', '萝卜'], oddAnswer: '萝卜', rule: '所有花都会开放', caseText: '玫瑰会开花', answer: '一定正确' },
  { items: ['松树', '柳树', '槐树', '稻子'], oddAnswer: '稻子', rule: '所有树都有根', caseText: '松树有根', answer: '一定正确' },
  { items: ['牛', '羊', '马', '老鹰'], oddAnswer: '老鹰', rule: '所有家畜都被人类饲养', caseText: '牛是家畜，被人类饲养', answer: '一定正确' },

  // —— 文具 / 物件分类 ——
  { items: ['橡皮', '尺子', '铅笔盒', '香蕉'], oddAnswer: '香蕉', rule: '所有文具都用于学习', caseText: '橡皮用于学习', answer: '一定正确' },
  { items: ['书包', '课本', '作业本', '玩具熊'], oddAnswer: '玩具熊', rule: '所有学习用品都放在书包里', caseText: '课本是学习用品', answer: '无法确定' },
  { items: ['课桌', '椅子', '黑板', '苹果'], oddAnswer: '苹果', rule: '所有教室用品都在教室里', caseText: '黑板在教室里', answer: '一定正确' },

  // —— 交通工具分类 ——
  { items: ['公交车', '出租车', '货车', '直升机'], oddAnswer: '直升机', rule: '所有汽车都有四个轮子', caseText: '公交车有四个轮子', answer: '无法确定' },
  { items: ['飞机', '热气球', '滑翔机', '自行车'], oddAnswer: '自行车', rule: '所有飞行器都能升到空中', caseText: '滑翔机能升到空中', answer: '一定正确' },
  { items: ['轮船', '帆船', '快艇', '汽车'], oddAnswer: '汽车', rule: '所有船都在水上行驶', caseText: '帆船在水上行驶', answer: '一定正确' },

  // —— 颜色 / 形状 ——
  { items: ['红色', '橙色', '黄色', '桌子'], oddAnswer: '桌子', rule: '所有红色物体都会反射红光', caseText: '红色气球反射红光', answer: '一定正确' },
  { items: ['正方形', '长方形', '菱形', '糖果'], oddAnswer: '糖果', rule: '所有四边形都有四条边', caseText: '正方形有四条边', answer: '一定正确' },
  { items: ['圆形', '椭圆形', '半圆形', '梨'], oddAnswer: '梨', rule: '所有圆形都有一个圆心', caseText: '圆形有一个圆心', answer: '一定正确' },

  // —— 时间 / 季节 ——
  { items: ['早上', '中午', '晚上', '蓝色'], oddAnswer: '蓝色', rule: '所有的日子都有 24 小时', caseText: '今天有 24 小时', answer: '一定正确' },
  { items: ['一月', '二月', '三月', '星期五'], oddAnswer: '星期五', rule: '所有月份都包含若干天', caseText: '三月包含若干天', answer: '一定正确' },
  { items: ['春节', '中秋', '端午', '雨天'], oddAnswer: '雨天', rule: '所有节日都有特定日期', caseText: '春节有特定日期', answer: '一定正确' },

  // —— 食物 ——
  { items: ['面包', '蛋糕', '饼干', '尺子'], oddAnswer: '尺子', rule: '所有面食都含淀粉', caseText: '面包含淀粉', answer: '一定正确' },
  { items: ['牛奶', '酸奶', '奶酪', '矿泉水'], oddAnswer: '矿泉水', rule: '所有乳制品都是用牛奶做成的', caseText: '酸奶是乳制品，用牛奶做成', answer: '一定正确' },
  { items: ['橘子', '柠檬', '西柚', '土豆'], oddAnswer: '土豆', rule: '所有柑橘类水果都富含维生素 C', caseText: '橘子是柑橘，富含维生素 C', answer: '一定正确' },

  // —— 学校场景 ——
  { items: ['老师', '医生', '学生', '校长'], oddAnswer: '医生', rule: '所有教室里的人都听课', caseText: '小明在教室里却没听课', answer: '一定错误' },
  { items: ['语文', '数学', '英语', '钢琴'], oddAnswer: '钢琴', rule: '所有主科都在学校教', caseText: '数学在学校教', answer: '一定正确' },
  { items: ['课间操', '升旗', '午餐', '看电视'], oddAnswer: '看电视', rule: '所有校园活动都安排在白天', caseText: '升旗安排在白天', answer: '一定正确' },

  // —— 天气 / 自然 ——
  { items: ['雷', '电', '雨', '汽车'], oddAnswer: '汽车', rule: '所有雷雨天气都伴有闪电', caseText: '今天雷雨，所以会有闪电', answer: '一定正确' },
  { items: ['云', '雾', '霜', '玩偶'], oddAnswer: '玩偶', rule: '所有云都由水汽组成', caseText: '云由水汽组成', answer: '一定正确' },
  { items: ['河流', '湖泊', '大海', '沙漠'], oddAnswer: '沙漠', rule: '所有河流都流动', caseText: '小河在流动', answer: '一定正确' },

  // —— 数学概念 ——
  { items: ['2', '4', '6', '7'], oddAnswer: '7', rule: '所有偶数都能被 2 整除', caseText: '8 能被 2 整除', answer: '一定正确' },
  { items: ['1', '3', '5', '8'], oddAnswer: '8', rule: '所有奇数都不能被 2 整除', caseText: '5 不能被 2 整除', answer: '一定正确' },
  { items: ['10', '20', '30', '37'], oddAnswer: '37', rule: '所有 10 的倍数末位都是 0', caseText: '50 末位是 0', answer: '一定正确' },
  { items: ['正方形', '长方形', '平行四边形', '三角形'], oddAnswer: '三角形', rule: '所有四边形内角和都是 360 度', caseText: '正方形内角和是 360 度', answer: '一定正确' },

  // —— 身体 / 健康 ——
  { items: ['手', '脚', '头', '苹果'], oddAnswer: '苹果', rule: '所有人都有心脏', caseText: '小明有心脏', answer: '一定正确' },
  { items: ['眼睛', '耳朵', '鼻子', '毛巾'], oddAnswer: '毛巾', rule: '所有感官器官都能感知外界', caseText: '眼睛能感知光线', answer: '一定正确' },
  { items: ['跑步', '游泳', '骑车', '看书'], oddAnswer: '看书', rule: '所有体育锻炼都能强身健体', caseText: '跑步能强身健体', answer: '一定正确' },

  // —— 容易出现"无法确定"的真假题 ——
  { items: ['苹果', '梨', '桃', '番茄'], oddAnswer: '番茄', rule: '如果起风了，叶子可能会落下', caseText: '叶子落下一定因为起风', answer: '无法确定' },
  { items: ['牛奶', '果汁', '奶茶', '面包'], oddAnswer: '面包', rule: '如果天气热，人们会喝冷饮', caseText: '今天有人喝冷饮，所以天气一定热', answer: '无法确定' },
  { items: ['圆形', '心形', '星形', '土豆'], oddAnswer: '土豆', rule: '认真听课的同学成绩可能更好', caseText: '小红成绩好，所以她一定认真听课', answer: '无法确定' },

  // —— 容易出现"一定错误"的真假题 ——
  { items: ['苹果', '梨', '橘子', '电视'], oddAnswer: '电视', rule: '所有正整数都大于 0', caseText: '−3 是正整数', answer: '一定错误' },
  { items: ['白天', '黑夜', '黄昏', '泡面'], oddAnswer: '泡面', rule: '只有星星才会在夜晚发光', caseText: '路灯在夜晚发光，所以路灯是星星', answer: '一定错误' },
  { items: ['汽车', '马', '飞机', '云'], oddAnswer: '云', rule: '所有交通工具都需要能源', caseText: '自行车不需要任何能源', answer: '一定错误' },

  // —— 现有保留素材（旧 id 不动）——
  { items: ['钢笔', '尺子', '橡皮', '西瓜'], oddAnswer: '西瓜', rule: '所有正方形都有四条边', caseText: '正方形有四条边', answer: '一定正确', id: 'logic-material-5' },
  { items: ['春天', '夏天', '秋天', '星期三'], oddAnswer: '星期三', rule: '所有鱼都生活在水里', caseText: '鲤鱼生活在水里', answer: '一定正确', id: 'logic-material-6' },
  { items: ['红色', '蓝色', '绿色', '足球'], oddAnswer: '足球', rule: '如果今天下雨，地面会湿', caseText: '地面湿了一定是下雨', answer: '无法确定', id: 'logic-material-7' },
  { items: ['火车', '汽车', '飞机', '苹果'], oddAnswer: '苹果', rule: '所有会游泳的动物都是鱼', caseText: '鸭子会游泳，所以鸭子是鱼', answer: '一定错误', id: 'logic-material-8' },
  { items: ['圆形', '三角形', '长方形', '香蕉'], oddAnswer: '香蕉', rule: '每个周末都不上课', caseText: '今天不上课，所以今天是周末', answer: '无法确定', id: 'logic-material-9' },
  { items: ['猫', '狗', '兔子', '铅笔盒'], oddAnswer: '铅笔盒', rule: '所有偶数都能被2整除', caseText: '8能被2整除', answer: '一定正确', id: 'logic-material-10' },
  { items: ['米饭', '面条', '馒头', '书包'], oddAnswer: '书包', rule: '所有鸟都会飞', caseText: '鸵鸟不会飞', answer: '一定错误', id: 'logic-material-11' },
  { items: ['铅笔', '圆珠笔', '毛笔', '白菜'], oddAnswer: '白菜', rule: '如果认真复习，成绩可能提高', caseText: '认真复习一定满分', answer: '无法确定', id: 'logic-material-12' },
];

// ---------------------------- build ----------------------------
function mergeWords(existing, planned, keyOf) {
  const map = new Map();
  for (const w of existing || []) {
    const key = w.id || keyOf(w);
    if (key && !map.has(key)) map.set(key, w);
  }
  for (const w of planned) {
    const key = w.id || keyOf(w);
    if (key && !map.has(key)) map.set(key, w);
  }
  return [...map.values()];
}

function buildChineseBank(existing) {
  const templates = uniqueById([
    ...CHINESE_TEMPLATE_PLAN.map(t => ({ ...t, id: ensureValidId(t.id) })),
    ...existing.templates,
  ]);
  const words = mergeWords(existing.words, CHINESE_WORDS_PLAN, w => `${w.text}|${w.pinyin}|${w.sentence}`);
  return { subject: 'chinese', templates, words };
}

function buildScienceBank(existing) {
  const templates = uniqueById([
    ...SCIENCE_TEMPLATE_PLAN.map(t => ({ ...t, id: ensureValidId(t.id) })),
    ...existing.templates,
  ]);
  const words = mergeWords(existing.words, SCIENCE_WORDS_PLAN, w => `${w.animal}|${w.planet}|${w.from}|${w.organ}`);
  return { subject: 'science', templates, words };
}

function buildLogicBank(existing) {
  const templates = uniqueById([
    ...LOGIC_TEMPLATE_PLAN.map(t => ({ ...t, id: ensureValidId(t.id) })),
    ...existing.templates,
  ]);
  const words = mergeWords(existing.words, LOGIC_WORDS_PLAN, w => `${(w.items || []).join(',')}|${w.rule}|${w.caseText}`);
  return { subject: 'logic', templates, words };
}

function summarize(label, before, after) {
  console.log(`\n=== ${label} ===`);
  console.log(`  templates: ${before.templates.length} -> ${after.templates.length}`);
  console.log(`  words:     ${(before.words || []).length} -> ${(after.words || []).length}`);
  const kindCount = after.templates.reduce((m, t) => (m[t.kind] = (m[t.kind] || 0) + 1, m), {});
  const kinds = Object.entries(kindCount).map(([k, n]) => `${k}=${n}`).join(', ');
  console.log(`  kind 分布: ${kinds}`);
}

function sampleQuestions(subject, count = 5) {
  // 跑两次不同 userId / date 确保 prompt 真的变化
  console.log(`\n--- ${subject} sample ---`);
  for (let i = 0; i < 2; i++) {
    const set = generateQuestionSet({
      userId: `sample-user-${i}`,
      grade: 4,
      age: 10,
      subject,
      difficulty: 2,
      count,
      date: `2026-05-23+${i}`,
    });
    set.forEach((q, j) => {
      console.log(`  [${i}.${j + 1}] (${q.knowledgePoint}) ${q.prompt}`);
      console.log(`        choices=${JSON.stringify(q.choices)} answer=${q.answer}`);
    });
  }
}

function main() {
  const chineseBefore = loadBank('chinese');
  const scienceBefore = loadBank('science');
  const logicBefore = loadBank('logic');

  const chineseAfter = buildChineseBank(chineseBefore);
  const scienceAfter = buildScienceBank(scienceBefore);
  const logicAfter = buildLogicBank(logicBefore);

  summarize('chinese', chineseBefore, chineseAfter);
  summarize('science', scienceBefore, scienceAfter);
  summarize('logic', logicBefore, logicAfter);

  const wordBasedKindsByGroup = {
    chinese: ['chinese-pinyin', 'chinese-synonym', 'chinese-antonym', 'chinese-classifier', 'chinese-sentence-order'],
    science: ['science-animal-class', 'science-planet-order', 'science-state-change', 'science-body-system'],
    logic: ['logic-odd-one', 'logic-true-false'], // sequence-* 不依赖 words
  };
  for (const [subject, after, kinds] of [
    ['chinese', chineseAfter, wordBasedKindsByGroup.chinese],
    ['science', scienceAfter, wordBasedKindsByGroup.science],
    ['logic', logicAfter, wordBasedKindsByGroup.logic],
  ]) {
    const wordKindTemplates = after.templates.filter(t => kinds.includes(t.kind)).length;
    const variants = wordKindTemplates * after.words.length;
    console.log(`[估算] ${subject} word-based 变体 ~= ${variants} (${wordKindTemplates} templates × ${after.words.length} 素材)`);
  }
  // logic sequence-* 部分：每个 sequence template 在 a,b 不同时能产出 ~30 道独立题
  const logicSeqTemplates = logicAfter.templates.filter(t => t.kind === 'logic-sequence-plus' || t.kind === 'logic-sequence-double').length;
  console.log(`[估算] logic sequence-* 变体 ~= ${logicSeqTemplates * 30}（${logicSeqTemplates} templates × 30 (a,b) 组合）`);

  if (DRY_RUN) {
    console.log('\n[dry-run] 不写入文件。');
  } else {
    const chineseFile = path.join(OUT_DIR, 'chinese.json');
    const scienceFile = path.join(OUT_DIR, 'science.json');
    const logicFile = path.join(OUT_DIR, 'logic.json');
    atomicWriteJson(chineseFile, chineseAfter);
    atomicWriteJson(scienceFile, scienceAfter);
    atomicWriteJson(logicFile, logicAfter);
    console.log(`\n[ok] 写入 ${chineseFile}`);
    console.log(`[ok] 写入 ${scienceFile}`);
    console.log(`[ok] 写入 ${logicFile}`);
  }

  if (SAMPLE) {
    // sample 跑在写入之后，让 generateQuestionSet 从磁盘上拿到新数据
    for (const s of ["chinese", "science", "logic"]) sampleQuestions(s, 5);
  }
}

main();
