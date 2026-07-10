#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REQUIRED_PAGES = ['home', 'battle', 'warehouse', 'pokedex', 'training'];

const PAGE_LABELS = {
  home: '首页',
  battle: '战斗',
  warehouse: '仓库',
  pokedex: '图鉴',
  training: '训练',
};

function usage() {
  return `Usage: node scripts/collect-console-evidence.mjs [options]

Collects launch checklist #13 evidence for manual/production F12 Console
checks across five core pages. This complements automated browser smoke.

Options:
  --operator <name>                tester/operator name
  --url <url>                      tested production or staging URL
  --browser <evidence>             browser version/device note
  --home <evidence>                home page F12 Console result
  --battle <evidence>              battle page F12 Console result
  --warehouse <evidence>           warehouse page F12 Console result
  --pokedex <evidence>             pokedex page F12 Console result
  --training <evidence>            training page F12 Console result
  --home-status <pass|fail>        default pass when --home is present
  --battle-status <pass|fail>      default pass when --battle is present
  --warehouse-status <pass|fail>   default pass when --warehouse is present
  --pokedex-status <pass|fail>     default pass when --pokedex is present
  --training-status <pass|fail>    default pass when --training is present
  --notes <text>                   free-form notes
  --report <file>                  write JSON evidence
  --json                           print JSON
  --help                           show this help

Example:
  npm run prelaunch:console-evidence -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --browser "Chrome 126 / MacBook Air" \\
    --home "F12 Console stayed clean for 5s" \\
    --battle "F12 Console stayed clean during wild battle" \\
    --warehouse "F12 Console stayed clean opening pet warehouse" \\
    --pokedex "F12 Console stayed clean opening pokedex" \\
    --training "F12 Console stayed clean opening training" \\
    --report docs/prelaunch/console-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: '',
    url: '',
    browser: '',
    pages: Object.fromEntries(REQUIRED_PAGES.map(key => [key, { evidence: '', status: '' }])),
    notes: '',
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--notes') args.notes = argv[++i] || '';
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else {
      const page = REQUIRED_PAGES.find(key => arg === `--${key}`);
      const pageStatus = REQUIRED_PAGES.find(key => arg === `--${key}-status`);
      if (page) args.pages[page].evidence = argv[++i];
      else if (pageStatus) args.pages[pageStatus].status = argv[++i];
      else throw new Error(`unknown argument: ${arg}`);
    }
  }

  for (const key of ['operator', 'url', 'browser', 'notes', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of REQUIRED_PAGES) {
    const item = args.pages[key];
    if (item.evidence && String(item.evidence).startsWith('-')) throw new Error(`--${key} requires a value`);
    if (item.status && String(item.status).startsWith('-')) throw new Error(`--${key}-status requires a value`);
  }
  return args;
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function normalizePage(key, item) {
  const evidence = String(item.evidence || '').trim();
  const status = String(item.status || (evidence ? 'pass' : 'missing')).trim().toLowerCase();
  const validStatus = ['pass', 'fail', 'missing'].includes(status);
  const ok = validStatus && status === 'pass' && evidence.length >= 8;
  return {
    key,
    label: PAGE_LABELS[key],
    ok,
    status: validStatus ? status : 'invalid',
    evidence: evidence || null,
    error: ok ? null : pageError(key, status, evidence, validStatus),
  };
}

function pageError(key, status, evidence, validStatus) {
  if (!validStatus) return `${key} has invalid status ${status}`;
  if (!evidence) return `${key} console evidence is missing`;
  if (evidence.length < 8) return `${key} console evidence is too short`;
  if (status !== 'pass') return `${key} console status is ${status}`;
  return `${key} console evidence is incomplete`;
}

export async function collectConsoleEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const pages = Object.fromEntries(REQUIRED_PAGES.map(key => [key, normalizePage(key, args.pages[key])]));
  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    !validUrl(args.url) ? 'missing or invalid --url' : '',
    String(args.browser || '').trim().length < 4 ? 'missing --browser' : '',
    ...REQUIRED_PAGES.map(key => pages[key].error || ''),
  ].filter(Boolean);
  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [13],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    url: args.url || null,
    browser: String(args.browser || '').trim() || null,
    requiredPages: REQUIRED_PAGES,
    pages,
    notes: args.notes || '',
    errors,
  };

  if (args.report) {
    const report = path.resolve(args.report);
    await mkdir(path.dirname(report), { recursive: true });
    await writeFile(report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await collectConsoleEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log('[OK] console evidence: five core pages passed');
    } else {
      console.error(`[NO-GO] console evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[console-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
