import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  addQuestionBankItem,
  addLearningPathNode,
  buildLearningPath,
  completeLearningPathNode,
  getQuestionBankSubject,
  getLearningPathConfig,
  moveLearningPathNode,
  patchLearningPathNode,
  recordLearningPathChallengeAttempt,
  validateLearningPathConfig,
  validateQuestionBankData,
  normalizeQuestionBank,
} from '../server/game-logic.mjs';

async function withTempLearningPath(t, config) {
  const tmp = await mkdtemp(path.join(tmpdir(), 'pet-paradise-path-'));
  await mkdir(path.join(tmp), { recursive: true });
  await writeFile(path.join(tmp, 'default.json'), JSON.stringify(config, null, 2) + '\n');
  const old = process.env.PET_PARADISE_LEARNING_PATH_DIR;
  process.env.PET_PARADISE_LEARNING_PATH_DIR = tmp;
  t.after(async () => {
    if (old === undefined) delete process.env.PET_PARADISE_LEARNING_PATH_DIR;
    else process.env.PET_PARADISE_LEARNING_PATH_DIR = old;
    await rm(tmp, { recursive: true, force: true });
  });
  return tmp;
}

const customPathConfig = {
  id: 'default',
  title: '测试路径',
  nodes: [
    { id: 'math-add', order: 1, subject: 'math', knowledgePoint: 'add', title: 'JSON 加法', recommendedDifficulty: 1, reward: { exp: 7, item: 'exp-candy-s' } },
    { id: 'logic-sequence-plus', order: 2, subject: 'logic', knowledgePoint: 'sequence-plus', title: 'JSON 找规律', recommendedDifficulty: 2, reward: { exp: 9, item: 'exp-candy-m' } },
    { id: 'math-area', order: 3, subject: 'math', knowledgePoint: 'area', title: 'JSON 面积', recommendedDifficulty: 3, reward: { exp: 11, item: 'great-ball' } },
  ],
};

test('buildLearningPath reads JSON path config and keeps strict step-by-step unlocking', async t => {
  await withTempLearningPath(t, customPathConfig);
  const fresh = buildLearningPath({ profile: { grade: 4 }, learning: { totalAnswered: 0, sessions: [] }, pathProgress: {} });
  assert.deepEqual(fresh.nodes.map(n => n.id), ['math-add', 'logic-sequence-plus', 'math-area']);
  assert.deepEqual(fresh.nodes.map(n => n.status), ['available', 'locked', 'locked']);
  assert.equal(fresh.nodes[0].title, 'JSON 加法');
  assert.equal(fresh.nodes[0].recommendedDifficulty, 1);

  const afterFirst = buildLearningPath({ profile: { grade: 4 }, pathProgress: { 'math-add': { status: 'completed', claimed: true } } });
  assert.deepEqual(afterFirst.nodes.map(n => n.status), ['completed', 'available', 'locked']);
});

test('buildLearningPath returns chapter and falls back for legacy nodes without chapter', async t => {
  await withTempLearningPath(t, {
    id: 'default',
    title: '章节测试路径',
    nodes: [
      { ...customPathConfig.nodes[0], chapter: '新手村' },
      { ...customPathConfig.nodes[1] },
    ],
  });
  const pathData = buildLearningPath({ profile: { grade: 4 }, learning: { totalAnswered: 0, sessions: [] }, pathProgress: {} });
  assert.equal(pathData.nodes[0].chapter, '新手村');
  assert.equal(pathData.nodes[1].chapter, '逻辑');
});

test('learning path admin add and patch validate chapter and failed writes keep file unchanged', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const file = path.join(dir, 'default.json');
  const before = await readFile(file, 'utf8');
  const validNode = { id: 'math-mul', order: 4, subject: 'math', knowledgePoint: 'mul', title: '乘法挑战', recommendedDifficulty: 2, reward: { exp: 7, item: 'exp-candy-s' } };

  for (const chapter of ['', '   ', 'x'.repeat(41), 123]) {
    assert.throws(() => addLearningPathNode('default', { ...validNode, chapter }), /chapter/);
    assert.equal(await readFile(file, 'utf8'), before);
  }

  const added = addLearningPathNode('default', { ...validNode, chapter: '数学森林' });
  assert.equal(added.chapter, '数学森林');
  const afterAdd = await readFile(file, 'utf8');
  for (const chapter of ['', 'x'.repeat(41), null]) {
    assert.throws(() => patchLearningPathNode('default', 'math-mul', { chapter }), /chapter/);
    assert.equal(await readFile(file, 'utf8'), afterAdd);
  }
  const patched = patchLearningPathNode('default', 'math-mul', { chapter: '新手村' });
  assert.equal(patched.chapter, '新手村');
});

test('admin add and patch learning path order inserts position and normalizes persisted temp file only', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const file = path.join(dir, 'default.json');
  const realDefaultPath = path.resolve(import.meta.dirname, '../server/data/learning-paths/default.json');
  const realDefault = await readFile(realDefaultPath, 'utf8');

  const added = addLearningPathNode('default', { id: 'science-animal-class', order: 2, subject: 'science', knowledgePoint: 'animal-class', title: '新增动物分类', recommendedDifficulty: 2, reward: { exp: 13, item: 'poke-ball' } });
  assert.equal(added.order, 2);
  let tempJson = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(tempJson.nodes.map(n => [n.id, n.order]), [['math-add', 1], ['science-animal-class', 2], ['logic-sequence-plus', 3], ['math-area', 4]]);
  assert.equal(new Set(tempJson.nodes.map(n => n.order)).size, tempJson.nodes.length);

  const patched = patchLearningPathNode('default', 'math-add', { order: 10 });
  assert.equal(patched.order, 4);
  tempJson = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(tempJson.nodes.map(n => [n.id, n.order]), [['science-animal-class', 1], ['logic-sequence-plus', 2], ['math-area', 3], ['math-add', 4]]);
  assert.deepEqual(tempJson.nodes.map(n => n.order), [1, 2, 3, 4]);
  assert.equal(new Set(tempJson.nodes.map(n => n.order)).size, tempJson.nodes.length);
  assert.equal(await readFile(realDefaultPath, 'utf8'), realDefault);
});

test('admin move learning path nodes up and down normalizes order in temp file only', async t => {
  const dir = await withTempLearningPath(t, {
    ...customPathConfig,
    nodes: [
      { ...customPathConfig.nodes[0], order: 10, chapter: '新手村' },
      { ...customPathConfig.nodes[1], order: 20, chapter: '逻辑洞窟' },
      { ...customPathConfig.nodes[2], order: 30, chapter: '数学森林' },
    ],
  });
  const realDefaultPath = path.resolve(import.meta.dirname, '../server/data/learning-paths/default.json');
  const realDefault = await readFile(realDefaultPath, 'utf8');

  const movedUp = moveLearningPathNode('default', 'math-area', 'up');
  assert.deepEqual(movedUp.path.nodes.map(n => [n.id, n.order]), [['math-add', 1], ['math-area', 2], ['logic-sequence-plus', 3]]);
  const movedDown = moveLearningPathNode('default', 'math-add', 'down');
  assert.deepEqual(movedDown.path.nodes.map(n => [n.id, n.order]), [['math-area', 1], ['math-add', 2], ['logic-sequence-plus', 3]]);

  const tempJson = JSON.parse(await readFile(path.join(dir, 'default.json'), 'utf8'));
  assert.deepEqual(tempJson.nodes.map(n => n.order), [1, 2, 3]);
  assert.equal(new Set(tempJson.nodes.map(n => n.order)).size, 3);
  assert.equal(await readFile(realDefaultPath, 'utf8'), realDefault);
});

test('admin move learning path rejects bad direction and leaves file unchanged', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const file = path.join(dir, 'default.json');
  const before = await readFile(file, 'utf8');
  assert.throws(() => moveLearningPathNode('default', 'math-add', 'sideways'), /direction/);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('learning path schema rejects bad nodes and failed writes keep file unchanged', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const file = path.join(dir, 'default.json');
  const before = await readFile(file, 'utf8');
  assert.throws(() => validateLearningPathConfig({ id: 'default', nodes: [{ id: 'bad', order: 1 }] }), /subject|knowledgePoint|title|recommendedDifficulty|reward/);
  assert.throws(() => addLearningPathNode('default', { id: 'bad-node', order: 4, subject: 'math', knowledgePoint: 'add', title: 'Bad', reward: { exp: 1 } }), /recommendedDifficulty/);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('learning path challengeCount must be an integer from 3 to 5 and failed writes keep file unchanged', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const file = path.join(dir, 'default.json');
  const before = await readFile(file, 'utf8');
  const validNode = { id: 'math-mul', order: 4, subject: 'math', knowledgePoint: 'mul', title: '乘法挑战', recommendedDifficulty: 2, reward: { exp: 7, item: 'exp-candy-s' } };

  for (const challengeCount of ['abc', null, 2, 6, 3.5, '', false]) {
    assert.throws(
      () => validateLearningPathConfig({ id: 'default', nodes: [{ ...validNode, challengeCount }] }),
      /challengeCount.*3-5.*整数/,
      `challengeCount ${JSON.stringify(challengeCount)} should be rejected`,
    );
    assert.throws(() => addLearningPathNode('default', { ...validNode, challengeCount }), /challengeCount.*3-5.*整数/);
    assert.equal(await readFile(file, 'utf8'), before);
  }

  for (const challengeCount of [3, 4, 5, '3', '4', '5']) {
    assert.doesNotThrow(() => validateLearningPathConfig({ id: 'default', nodes: [{ ...validNode, challengeCount }] }));
  }
});

test('learning path admin mutations write only temp learning-path file', async t => {
  const dir = await withTempLearningPath(t, customPathConfig);
  const realDefault = await readFile(path.resolve(import.meta.dirname, '../server/data/learning-paths/default.json'), 'utf8');
  const added = addLearningPathNode('default', { id: 'science-animal-class', order: 4, subject: 'science', knowledgePoint: 'animal-class', title: '新增动物分类', recommendedDifficulty: 2, reward: { exp: 13, item: 'poke-ball' } });
  assert.equal(added.id, 'science-animal-class');
  const patched = patchLearningPathNode('default', 'science-animal-class', { enabled: false });
  assert.equal(patched.enabled, false);
  const tempContent = await readFile(path.join(dir, 'default.json'), 'utf8');
  assert.match(tempContent, /science-animal-class/);
  assert.match(tempContent, /"enabled": false/);
  assert.equal(await readFile(path.resolve(import.meta.dirname, '../server/data/learning-paths/default.json'), 'utf8'), realDefault);
  assert.equal(getLearningPathConfig('default').nodes.find(n => n.id === 'science-animal-class').enabled, false);
});

test('learning path uses persisted pathProgress over derived fallback and completion is idempotent', () => {
  const user = {
    profile: { grade: 3 },
    learning: { totalAnswered: 0, correctAnswered: 0, sessions: [] },
    pokemon: [{ instanceId: 'pet-1', level: 1, exp: 0, friendship: 0, active: true }],
    bag: [],
    pathProgress: {
      'math-add': { status: 'completed', completedAt: '2026-05-20T00:00:00.000Z', claimed: true, rewards: { exp: 12, item: 'exp-candy-s' } },
    },
  };

  const persistedPath = buildLearningPath(user);
  assert.equal(persistedPath.nodes.find(n => n.id === 'math-add').status, 'completed');
  assert.equal(persistedPath.nodes.find(n => n.id === 'english-vocab-color').status, 'available');
  assert.equal(persistedPath.nodes.find(n => n.id === 'chinese-pinyin').status, 'locked');

  const first = completeLearningPathNode(user, 'english-vocab-color', { now: '2026-05-20T01:00:00.000Z' });
  assert.equal(first.ok, true);
  assert.equal(first.alreadyCompleted, false);
  assert.equal(user.pathProgress['english-vocab-color'].claimed, true);
  assert.equal(user.bag.some(i => i.name === 'poke-ball' && i.qty === 1), true);

  const expAfterFirst = user.pokemon[0].exp;
  const bagQtyAfterFirst = user.bag.find(i => i.name === 'poke-ball').qty;
  const second = completeLearningPathNode(user, 'english-vocab-color', { now: '2026-05-20T02:00:00.000Z' });
  assert.equal(second.ok, true);
  assert.equal(second.alreadyCompleted, true);
  assert.equal(user.pokemon[0].exp, expAfterFirst);
  assert.equal(user.bag.find(i => i.name === 'poke-ball').qty, bagQtyAfterFirst);
});

test('learning path unlocks strictly one incomplete node at a time', () => {
  const fresh = buildLearningPath({ profile: { grade: 3 }, learning: { totalAnswered: 0, sessions: [] } });
  assert.deepEqual(fresh.nodes.slice(0, 4).map(n => n.status), ['available', 'locked', 'locked', 'locked']);

  const afterFirst = buildLearningPath({
    profile: { grade: 3 },
    pathProgress: {
      'math-add': { status: 'completed', completedAt: '2026-05-20T00:00:00.000Z', claimed: true },
    },
  });
  assert.deepEqual(afterFirst.nodes.slice(0, 4).map(n => n.status), ['completed', 'available', 'locked', 'locked']);

  const sparseProgress = buildLearningPath({
    profile: { grade: 3 },
    pathProgress: {
      'math-add': { status: 'completed', completedAt: '2026-05-20T00:00:00.000Z', claimed: true },
      'science-animal-class': { status: 'completed', completedAt: '2026-05-20T00:10:00.000Z', claimed: true },
    },
  });
  assert.deepEqual(sparseProgress.nodes.slice(0, 5).map(n => n.status), ['completed', 'available', 'locked', 'completed', 'locked']);
  assert.equal(sparseProgress.nextNode.id, 'english-vocab-color');

  const fallback = buildLearningPath({ profile: { grade: 4 }, learning: { totalAnswered: 7, sessions: [{ subject: 'math', correct: 4, total: 5 }] } });
  assert.deepEqual(fallback.nodes.slice(0, 4).map(n => n.status), ['completed', 'available', 'locked', 'locked']);
});

test('attempt-only path progress keeps legacy derived completions available', () => {
  const user = {
    profile: { grade: 4 },
    learning: {
      totalAnswered: 7,
      correctAnswered: 5,
      sessions: [{ subject: 'math', correct: 4, total: 5 }],
    },
    pathProgress: {},
  };

  const beforeAttempt = buildLearningPath(user);
  assert.equal(beforeAttempt.nodes.find(n => n.id === 'math-add').status, 'completed');
  assert.equal(beforeAttempt.nodes.find(n => n.id === 'english-vocab-color').status, 'available');

  recordLearningPathChallengeAttempt(user, 'english-vocab-color', {
    attemptId: 'legacy-attempt-1',
    status: 'in-progress',
    score: 0,
    total: 3,
    passed: false,
    startedAt: '2026-05-20T03:00:00.000Z',
  });

  const afterAttempt = buildLearningPath(user);
  assert.equal(afterAttempt.nodes.find(n => n.id === 'math-add').status, 'completed');
  assert.equal(afterAttempt.nodes.find(n => n.id === 'english-vocab-color').status, 'available');
  assert.equal(afterAttempt.nodes.find(n => n.id === 'chinese-pinyin').status, 'locked');
});

test('question bank schema rejects bad data and atomic writer leaves file unchanged', async () => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    assert.equal(validateQuestionBankData('math', { subject: 'math', templates: [{ id: 'bad' }], words: [] }), true);
    assert.throws(() => normalizeQuestionBank('math', { subject: 'math', templates: [{ id: 'bad' }], words: [] }), /没有可用题型/);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 2);
  assert.equal(warnings.every(w => w.includes('[question-bank] math/templates[0] kind=undefined')), true);

  const before = JSON.stringify(getQuestionBankSubject('math'));
  assert.throws(() => addQuestionBankItem('math', { id: 'schema-bad', kind: 'math-add', minGrade: 'not-a-number' }), /minGrade|schema/);
  const after = JSON.stringify(getQuestionBankSubject('math'));
  assert.equal(after, before);

  const tmp = await mkdtemp(path.join(tmpdir(), 'pet-paradise-qb-'));
  try {
    const file = path.join(tmp, 'math.json');
    await writeFile(file, '{"stable":true}\n');
    assert.throws(() => validateQuestionBankData('math', { subject: 'english', templates: [], words: [] }), /subject/);
    assert.equal(await readFile(file, 'utf8'), '{"stable":true}\n');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
