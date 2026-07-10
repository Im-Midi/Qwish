// server/data/subject-taxonomy.mjs
// ============================================================
// 学科分类「单一真相」（NG 2026-05-29 拍板，学科细分 B 方案）
// 后端权威源。前端 public/app.js 顶部有一份逐字镜像（保持同步，第 20 坑）。
//
// 设计：
//   - 每个学科有唯一 key（英文，代码用）+ label（中文，展示用）+ baseSubject（映射到已有 7 题库做出题，
//     没有专属题库的新学科先复用最接近的 base，DeepSeek 出题时按真实 label 出，逐步积累自有题库）。
//   - 按学段（小学/初中/高中/大学）列出该学段开放的学科 key。
//   - grade 1-6 小学 / 7-9 初中 / 10-12 高中 / 13-16 大学。
//
// 用途：
//   1) 副本 + 天梯按用户年级只显示该学段学科（小学不出现物理化学）。
//   2) 出题按 baseSubject 走现有题库引擎；DeepSeek 出题 prompt 用真实 label + 年级 + 年龄。
//   3) 前端学科选择器按年级过滤。
// ============================================================

// 学段划分（按 grade）
export function gradeStage(grade) {
  const g = Number(grade) || 1;
  if (g <= 6) return 'primary';     // 小学 1-6
  if (g <= 9) return 'junior';      // 初中 7-9
  if (g <= 12) return 'senior';     // 高中 10-12
  return 'college';                 // 大学及以上 13-16
}

// 全部学科定义：key → { label, baseSubject }
// baseSubject ∈ 现有 7 题库引擎: math/chinese/english/science/logic/history/geography
// （新学科暂借最接近的 base 出题，DeepSeek 按 label 真实出题并入库，逐步建自有题库）
export const SUBJECT_DEFS = Object.freeze({
  // ---- 通用基础（多学段共用）----
  chinese:        { label: '语文',     base: 'chinese' },
  math:           { label: '数学',     base: 'math' },
  english:        { label: '英语',     base: 'english' },
  // ---- 小学专属 ----
  ethics:         { label: '道德与法治', base: 'logic' },
  science:        { label: '科学',     base: 'science' },
  pe:             { label: '体育与健康', base: 'science' },
  it_primary:     { label: '信息科技',  base: 'logic' },
  // ---- 初中 ----
  history:        { label: '历史',     base: 'history' },
  geography:      { label: '地理',     base: 'geography' },
  physics:        { label: '物理',     base: 'science' },
  chemistry:      { label: '化学',     base: 'science' },
  biology:        { label: '生物',     base: 'science' },
  politics:       { label: '政治',     base: 'logic' },
  geometry:       { label: '几何',     base: 'math' },
  // ---- 高中专属（语数英历地物化生与初中共用 key）----
  japanese:       { label: '日语',     base: 'english' },
  russian:        { label: '俄语',     base: 'english' },
  german:         { label: '德语',     base: 'english' },
  french:         { label: '法语',     base: 'english' },
  spanish:        { label: '西班牙语',  base: 'english' },
  ideology:       { label: '思想政治',  base: 'logic' },
  biology_senior: { label: '生物学',   base: 'science' },
  it:             { label: '信息技术',  base: 'logic' },
  general_tech:   { label: '通用技术',  base: 'science' },
  music:          { label: '音乐',     base: 'logic' },
  art:            { label: '美术',     base: 'logic' },
  // ---- 大学 ----
  philosophy:     { label: '哲学',     base: 'logic' },
  economics:      { label: '经济学',   base: 'math' },
  law:            { label: '法学',     base: 'logic' },
  pedagogy:       { label: '教育学',   base: 'logic' },
  literature:     { label: '文学',     base: 'chinese' },
  historiography: { label: '历史学',   base: 'history' },
  natural_science:{ label: '理学',     base: 'science' },
  engineering:    { label: '工学',     base: 'math' },
  agronomy:       { label: '农学',     base: 'science' },
  medicine:       { label: '医学',     base: 'science' },
  management:     { label: '管理学',   base: 'logic' },
  art_studies:    { label: '艺术学',   base: 'logic' },
  military:       { label: '军事学',   base: 'logic' },
  interdisciplinary:{ label: '交叉学科', base: 'logic' },
});

// 各学段开放的学科 key（顺序即展示顺序）
export const STAGE_SUBJECTS = Object.freeze({
  primary: ['chinese', 'math', 'english', 'ethics', 'science', 'pe', 'it_primary'],
  junior:  ['chinese', 'math', 'english', 'history', 'geography', 'physics', 'chemistry', 'biology', 'politics', 'geometry'],
  senior:  ['chinese', 'math', 'english', 'japanese', 'russian', 'german', 'french', 'spanish', 'ideology', 'history', 'geography', 'physics', 'chemistry', 'biology_senior', 'it', 'general_tech', 'music', 'art'],
  college: ['philosophy', 'economics', 'law', 'pedagogy', 'literature', 'historiography', 'natural_science', 'engineering', 'agronomy', 'medicine', 'management', 'art_studies', 'military', 'interdisciplinary'],
});

// 按用户年级返回该学段开放的学科列表 [{ key, label, base }]
export function subjectsForGrade(grade) {
  const stage = gradeStage(grade);
  return (STAGE_SUBJECTS[stage] || STAGE_SUBJECTS.primary).map(key => ({
    key, label: SUBJECT_DEFS[key]?.label || key, base: SUBJECT_DEFS[key]?.base || 'math',
  }));
}

// 学科 key → 中文 label
export function subjectLabelOf(key) {
  return SUBJECT_DEFS[key]?.label || key;
}

// 学科 key → 出题用 base 题库（现有 7 引擎之一）
// 注意：未定义的 key 返回 null（不再兜底 'math'），配合 index.mjs mysqlQuestionSet
//   「无 base 映射 → 走 DeepSeek/天梯兜底，不串数学题」的出题治本(a)。
export function subjectBaseOf(key) {
  return SUBJECT_DEFS[key]?.base || null;
}

// 校验某学科是否对某年级开放（防越级）
export function isSubjectAllowedForGrade(key, grade) {
  const stage = gradeStage(grade);
  return (STAGE_SUBJECTS[stage] || []).includes(key);
}

export default { gradeStage, SUBJECT_DEFS, STAGE_SUBJECTS, subjectsForGrade, subjectLabelOf, subjectBaseOf, isSubjectAllowedForGrade };
