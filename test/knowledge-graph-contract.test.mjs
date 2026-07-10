import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kindToKnowledgePoint, resolveKnowledgePoint } from '../server/data/kind-to-knowledge-point.mjs';
import { validateQuestionBankData } from '../server/game-logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUESTION_BANK_SUBJECTS = ['math', 'english', 'chinese', 'science', 'logic', 'history', 'geography'];

function readJson(relPath) {
  return JSON.parse(readFileSync(path.join(ROOT, relPath), 'utf8'));
}

function graphHasPoint(graph, id) {
  const [subject, chapter, point] = String(id || '').split('.');
  return Boolean(graph.subjects?.[subject]?.chapters?.[chapter]?.points?.[point]);
}

test('all question bank template kinds map to real knowledge graph points', () => {
  const graph = readJson('server/data/knowledge-graph.json');
  const missing = [];

  for (const subject of QUESTION_BANK_SUBJECTS) {
    const bank = readJson(`server/data/question-bank/${subject}.json`);
    for (const [index, template] of bank.templates.entries()) {
      const explicit = template.knowledgePoint;
      const mapped = explicit || kindToKnowledgePoint[template.kind];
      if (!mapped || !graphHasPoint(graph, mapped)) {
        missing.push(`${subject}/templates[${index}] kind=${template.kind} -> ${mapped || '(missing)'}`);
      }
    }
  }

  assert.deepEqual(missing, []);
});

test('junior english templates resolve to grade-appropriate knowledge points without warnings', () => {
  const expected = {
    'english-vocab-g7': 'english.vocabulary.advanced',
    'english-tense-g7': 'english.grammar.tense',
    'english-cloze-g8': 'english.reading.cloze',
    'english-translation-g9': 'english.writing.translation',
  };
  for (const [kind, point] of Object.entries(expected)) {
    assert.equal(resolveKnowledgePoint(kind), point);
  }

  const englishBank = readJson('server/data/question-bank/english.json');
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    assert.equal(validateQuestionBankData('english', englishBank), true);
  } finally {
    console.warn = originalWarn;
  }

  assert.deepEqual(warnings.filter(w => /\[knowledge-graph\]|\[question-bank\]/.test(w)), []);
});
