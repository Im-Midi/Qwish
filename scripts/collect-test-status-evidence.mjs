#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectLaunchSourceInventory, collectTestInventory } from './test-inventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function usage() {
  return `Usage: node scripts/collect-test-status-evidence.mjs [options]

Records the latest full npm test result as structured launch evidence. Run
npm test first, then record the observed totals from the completed run.

Options:
  --operator <name>                 operator name
  --command <text>                  test command, default "npm test"
  --tested-at <iso>                 completed test timestamp, default now
  --tests <n>                       total test count
  --pass <n>                        passing test count
  --fail <n>                        failing test count, default 0
  --skip <n>                        skipped test count, default 0
  --cancelled <n>                   cancelled test count, default 0
  --todo <n>                        todo test count, default 0
  --notes <text>                    optional notes
  --report <file>                   write JSON evidence
  --json                            print JSON
  --help                            show this help

Example:
  npm run prelaunch:test-status-evidence -- \\
    --operator "NG" \\
    --tests 392 \\
    --pass 392 \\
    --fail 0 \\
    --skip 0 \\
    --report docs/prelaunch/test-status-evidence-2026-06-05.json \\
    --json`;
}

function parseNonNegativeInteger(value, label) {
  if (!/^\d+$/.test(String(value || ''))) throw new Error(`${label} must be a non-negative integer`);
  return Number(value);
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_OPERATOR || '',
    command: 'npm test',
    testedAt: new Date().toISOString(),
    tests: null,
    pass: null,
    fail: 0,
    skip: 0,
    cancelled: 0,
    todo: 0,
    notes: '',
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--command') args.command = argv[++i];
    else if (arg === '--tested-at') args.testedAt = argv[++i];
    else if (arg === '--tests') args.tests = parseNonNegativeInteger(argv[++i], '--tests');
    else if (arg === '--pass') args.pass = parseNonNegativeInteger(argv[++i], '--pass');
    else if (arg === '--fail') args.fail = parseNonNegativeInteger(argv[++i], '--fail');
    else if (arg === '--skip') args.skip = parseNonNegativeInteger(argv[++i], '--skip');
    else if (arg === '--cancelled') args.cancelled = parseNonNegativeInteger(argv[++i], '--cancelled');
    else if (arg === '--todo') args.todo = parseNonNegativeInteger(argv[++i], '--todo');
    else if (arg === '--notes') args.notes = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'command', 'testedAt', 'notes', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

export async function collectTestStatusEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  const testInventory = await collectTestInventory();
  const sourceInventory = await collectLaunchSourceInventory();

  const errors = [
    String(args.operator || '').trim().length >= 2 ? '' : 'missing --operator',
    String(args.command || '').trim() === 'npm test' ? '' : 'test command must be npm test',
    Number.isInteger(args.tests) ? '' : 'missing --tests',
    Number.isInteger(args.pass) ? '' : 'missing --pass',
    Number.isFinite(Date.parse(args.testedAt)) ? '' : '--tested-at must be an ISO timestamp',
    args.tests === args.pass + args.fail + args.skip + args.cancelled + args.todo
      ? ''
      : 'test totals do not add up',
    args.tests === args.pass ? '' : 'not all tests passed',
    args.fail === 0 ? '' : 'fail count must be 0',
    args.skip === 0 ? '' : 'skip count must be 0',
    args.cancelled === 0 ? '' : 'cancelled count must be 0',
    args.todo === 0 ? '' : 'todo count must be 0',
  ].filter(Boolean);
  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [11],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    command: args.command,
    testedAt: args.testedAt,
    tests: args.tests,
    pass: args.pass,
    fail: args.fail,
    skip: args.skip,
    cancelled: args.cancelled,
    todo: args.todo,
    testInventory,
    sourceInventory,
    notes: args.notes || null,
    errors,
  };

  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = args.report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await collectTestStatusEvidence();
    const wantsJson = process.argv.includes('--json');
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    }
    if (result.report && !wantsJson) console.log(`Wrote ${result.report}`);
    if (wantsJson) console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.error(err?.message || String(err));
    process.exit(2);
  }
}
