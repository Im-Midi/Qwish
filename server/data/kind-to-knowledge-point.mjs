// server/data/kind-to-knowledge-point.mjs
// P2 Go-Light（ADR-P2-knowledge-graph-2026-05-24 § 7 方案 A）：
// 将现存 28 个 templateFactory kind + P3 第一批 8 个 history/geo kind
// 映射到 knowledge-graph.json 的三层级 ID（subject.chapter.point）。
// 维护规则：
//   - 任何新加 kind 必须同步登记一条映射
//   - 找不到时 resolveKnowledgePoint 回落到 kind 本身（避免 generateQuestionSet 崩）
//   - v1.x 不强制 require；v2.0 起 validateQuestionBankData 会 require
//
// 注意：现有 36 个 fill / true-false / short-answer 变体（如 chinese-pinyin-fill）
// 是「同知识点不同题型」，统一映射到对应 single-choice kind 的同一个 knowledgePoint，
// 让错题本/掌握度按知识点聚类时不会因为题型不同被拆开。

export const kindToKnowledgePoint = {
  // ===== math（10 个 single-choice + 2 fill + 1 tf）=====
  'math-add':          'math.arithmetic.add',
  'math-sub':          'math.arithmetic.sub',
  'math-mul':          'math.arithmetic.mul',
  'math-division':     'math.arithmetic.division',
  'math-word-apples':  'math.application.add',
  'math-word-share':   'math.application.divide',
  'math-area':         'math.geometry.area',
  'math-perimeter':    'math.geometry.perimeter',
  'math-fraction':     'math.fraction-decimal.fraction',
  'math-average':      'math.fraction-decimal.average',
  'math-add-fill':     'math.arithmetic.add',
  'math-mul-fill':     'math.arithmetic.mul',
  'math-equation-tf':  'math.arithmetic.add',

  // ===== chinese（5 个 single-choice + 2 fill + 1 tf + 1 sa）=====
  'chinese-pinyin':         'chinese.pinyin.mixed',
  'chinese-synonym':        'chinese.vocabulary.synonym',
  'chinese-antonym':        'chinese.vocabulary.antonym',
  'chinese-classifier':     'chinese.vocabulary.classifier',
  'chinese-sentence-order': 'chinese.grammar.sentence-order',
  'chinese-pinyin-fill':    'chinese.pinyin.mixed',
  'chinese-synonym-fill':   'chinese.vocabulary.synonym',
  'chinese-pinyin-tf':      'chinese.pinyin.mixed',
  'chinese-sentence-sa':    'chinese.grammar.sentence-order',

  // ===== english（5 个 single-choice + 2 fill + 1 tf + 1 sa + 4 个 G7-G9）=====
  'english-vocab-color':    'english.vocabulary.color',
  'english-vocab-cn':       'english.vocabulary.cn',
  'english-article':        'english.grammar.article',
  'english-plural':         'english.grammar.plural',
  'english-sentence':       'english.grammar.sentence',
  'english-vocab-fill':     'english.vocabulary.cn',
  'english-plural-fill':    'english.grammar.plural',
  'english-vocab-tf':       'english.vocabulary.color',
  'english-sentence-sa':    'english.grammar.sentence',
  'english-vocab-g7':       'english.vocabulary.advanced',
  'english-tense-g7':       'english.grammar.tense',
  'english-cloze-g8':       'english.reading.cloze',
  'english-translation-g9': 'english.writing.translation',

  // ===== science（4 个 single-choice + 1 fill + 1 tf + 1 sa）=====
  'science-animal-class': 'science.biology.animal-class',
  'science-planet-order': 'science.astronomy.planet-order',
  'science-state-change': 'science.chemistry.state-change',
  'science-body-system':  'science.biology.body-system',
  'science-animal-fill':  'science.biology.animal-class',
  'science-planet-tf':    'science.astronomy.planet-order',
  'science-explain-sa':   'science.chemistry.state-change',

  // ===== logic（4 个 single-choice + 1 fill + 1 tf + 1 sa）=====
  'logic-sequence-plus':   'logic.pattern.sequence-plus',
  'logic-sequence-double': 'logic.pattern.sequence-double',
  'logic-odd-one':         'logic.classification.odd-one',
  'logic-true-false':      'logic.reasoning.true-false',
  'logic-sequence-fill':   'logic.pattern.sequence-plus',
  'logic-rule-tf':         'logic.reasoning.true-false',
  'logic-explain-sa':      'logic.classification.odd-one',

  // ===== history（P3 第一批 — 4 个 kind，章节由题库 template.knowledgePoint 显式覆盖）=====
  // 默认归 ancient；具体 modern-ch / world-modern 由 templates[].knowledgePoint 在题库 JSON 里覆盖。
  'history-event-year':     'history.ancient.event-year',
  'history-figure-dynasty': 'history.ancient.figure-dynasty',
  'history-event-order':    'history.ancient.event-order',
  'history-figure-deed':    'history.ancient.figure-deed',

  // ===== geography（P3 第一批 — 4 个 kind）=====
  'geo-country-capital':  'geography.world-country.capital',
  'geo-china-province':   'geography.china-province.abbr-capital',
  'geo-landform-locate':  'geography.landform.locate',
  'geo-climate-zone':     'geography.climate.zone',

  // ===== v1.2.0 题库大扩（4 Agent / 2026-05-24） — 新增 29 个 kind 映射 =====
  // 详见 docs/ADR-v1.2.0-question-bank-expansion-2026-05-24.md
  // --- science（6 个 G7+）---
  'science-physics-mechanics':   'science.physics.mechanics',
  'science-physics-electricity': 'science.physics.electricity',
  'science-chemistry-element':   'science.chemistry.element',
  'science-chemistry-equation':  'science.chemistry.equation',
  'science-biology-cell':        'science.biology.cell',
  'science-biology-genetics':    'science.biology.genetics',
  // --- history（6 个新 kind + 2 G7+ event-year 复用 + 1 sa）---
  'history-poem-author':         'history.literature.poem-author',
  'history-classic-translate':   'history.literature.classic-translate',
  'history-document-author':     'history.literature.document-author',
  'history-place-event':         'history.geography.place-event',
  'history-invention-era':       'history.science.invention-era',
  'history-world-event':         'history.world.modern-event',
  'history-modern-china-g7':     'history.modern-ch.event-year',
  'history-world-modern-g8':     'history.world-modern.event-year',
  'history-civilization-g9':     'history.analysis.civilization',
  // --- logic（4 个 G7+）---
  'logic-syllogism-g7':          'logic.advanced.syllogism',
  'logic-deduction-g8':          'logic.advanced.deduction',
  'logic-induction-g9':          'logic.advanced.induction',
  'logic-algorithm-g8':          'logic.computing.algorithm',
  // --- geography（6 个新 kind + 3 G7+ + 1 sa）---
  'geo-coordinates':             'geography.location.coordinates',
  'geo-river-flow':              'geography.physical.river-flow',
  'geo-resource-distribution':   'geography.economy.resource',
  'geo-population-rank':         'geography.demography.population',
  'geo-timezone':                'geography.location.timezone',
  'geo-map-region':              'geography.location.region',
  'geo-coordinates-g7':          'geography.location.coordinates',
  'geo-tectonic-g8':             'geography.physical.tectonic',
  'geo-economy-g8':              'geography.economy.industry',
  'geo-climate-g9':              'geography.analysis.climate',

  // ===== v1.3.1 真初中级 math（柯林 / 2026-05-24） =====
  // 详见 docs/ADR-math-g7-real-junior-templates-2026-05-24.md
  // 这 6 个 kind 在 game-logic.mjs templateFactories 真正实现了初中题面（算式生成，不复用小学 kind）。
  'math-fraction-g7':            'math.fraction-decimal.fraction',
  'math-equation-g7':            'math.algebra.linear-equation',
  'math-equation-system-g8':     'math.algebra.system-equation',
  'math-pythagoras-g8':          'math.geometry.pythagoras',
  'math-quadratic-g9':           'math.algebra.quadratic',
  'math-volume-g7':              'math.geometry.volume',
};

/**
 * 解析一个 templateFactory kind 对应的 knowledgePoint 三层级 ID。
 * 若映射缺失，回落到 kind 本身（保持 v1.x 软可选；v2.0 起 validate 会卡）。
 * @param {string} kind
 * @returns {string}
 */
export function resolveKnowledgePoint(kind) {
  return kindToKnowledgePoint[kind] || kind;
}
