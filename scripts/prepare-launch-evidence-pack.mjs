#!/usr/bin/env node
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runLaunchGate } from './launch-gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BACKUP_ROOT = process.env.PET_PARADISE_BACKUP_ROOT || '/Users/ng/pet-paradise-prelaunch-backups';

const COMMANDS = {
  'production-env': [
    'NODE_ENV=production npm run prelaunch:production-env-evidence -- \\',
    '  --operator "NG" \\',
    '  --report docs/prelaunch/production-env-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'firewall-https': [
    '# Optional cutover pack: writes DNS/TLS/firewall/reverse-proxy checklist plus Caddy/Nginx templates.',
    'npm run prelaunch:network-cutover-pack -- \\',
    '  --operator "NG" \\',
    '  --domain qwish.example.com \\',
    '  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\',
    '  --output-dir docs/prelaunch \\',
    '  --json',
    '',
    '# Final evidence after the real production domain is live; requires DNS and TLS certificate probes.',
    'npm run prelaunch:network-evidence -- \\',
    '  --url https://qwish.example.com \\',
    '  --firewall-mode reverse-proxy \\',
    '  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\',
    '  --report docs/prelaunch/network-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'external-backup': [
    'npm run backup:mirror-external -- \\',
    '  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \\',
    '  --dest /Volumes/QwishBackup/prelaunch \\',
    '  --dest /mnt/offsite/qwish/prelaunch \\',
    '  --evidence docs/prelaunch/external-backup-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'daily-backup-schedule': [
    'npm run prelaunch:daily-schedule-evidence -- \\',
    '  --backup-root /var/backups/pet-paradise/daily \\',
    '  --schedule-kind cron \\',
    '  --schedule-evidence "15 3 * * * cd /opt/pet-paradise && npm run backup:daily -- --backup-root /var/backups/pet-paradise/daily --json" \\',
    '  --report docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'prelaunch-backup-verify': [
    'npm run release:prepare-rollback -- --retag --backup-root /var/backups/pet-paradise/prelaunch',
    'npm run backup:verify -- --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json --json',
  ],
  'manual-e2e-happy-path': [
    '# Optional run pack: bundles preflights, operator checklist, artifact paths, and the final evidence command.',
    'npm run prelaunch:manual-e2e-run-pack -- \\',
    '  --operator "NG" \\',
    '  --url https://qwish.example.com \\',
    '  --browser "Chrome 126 / MacBook Air" \\',
    '  --output-dir docs/prelaunch \\',
    '  --json',
    '',
    '# Optional fixture dry-run: validate QA accounts and Happy Path prerequisites before touching the DB.',
    'npm run prelaunch:manual-e2e-fixtures -- \\',
    '  --db-file server/data/db.json \\',
    '  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \\',
    '  --json',
    '',
    '# Apply only to the staging/prelaunch JSON DB after backup verification.',
    'npm run prelaunch:manual-e2e-fixtures -- \\',
    '  --db-file server/data/db.json \\',
    '  --apply \\',
    '  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \\',
    '  --json',
    '',
    '# Optional API preflight: probe high-risk Happy Path APIs against temp fixtures; still non-gating.',
    'npm run prelaunch:manual-e2e-api-readiness -- \\',
    '  --report docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json \\',
    '  --json',
    '',
    '# Optional preflight: generate non-gating screenshots before the human Happy Path run.',
    'npm run prelaunch:manual-e2e-readiness -- \\',
    '  --url https://qwish.example.com \\',
    '  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\',
    '  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-YYYY-MM-DD \\',
    '  --report docs/prelaunch/manual-e2e-readiness-YYYY-MM-DD.json \\',
    '  --json',
    '',
    'npm run prelaunch:manual-e2e-evidence -- \\',
    '  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \\',
    '  --json',
    '',
    '# Optional formal artifact capture pack: creates manual artifact directory, screencapture helper, and candidate artifact command.',
    'npm run prelaunch:manual-e2e-artifact-pack -- \\',
    '  --operator "NG" \\',
    '  --url https://qwish.example.com \\',
    '  --browser "Chrome 126 / MacBook Air" \\',
    '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
    '  --output-dir docs/prelaunch \\',
    '  --json',
    '',
    '# Optional browser-CDP candidate artifacts: pre-fill E2E-PP-HP-01.png..15.png; still requires human readiness.',
    'npm run prelaunch:manual-e2e-candidate-artifacts -- \\',
    '  --url https://qwish.example.com \\',
    '  --timeout-ms 60000 \\',
    '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
    '  --report docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD.json \\',
    '  --json',
    '',
    '# Optional candidate artifact validation: verify PNG signatures, dimensions, and duplicate hashes before human review.',
    'npm run prelaunch:manual-e2e-candidate-validate -- \\',
    '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
    '  --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-YYYY-MM-DD.json \\',
    '  --json',
    '',
    'npm run prelaunch:manual-e2e-evidence -- \\',
    '  --operator "NG" \\',
    '  --url https://qwish.example.com \\',
    '  --browser "Chrome 126 / MacBook Air" \\',
    '  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \\',
    '  --all-pass \\',
    '  --animation-reviewed \\',
    '  --rewards-reviewed \\',
    '  --feel-reviewed \\',
    '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
    '  --require-artifacts \\',
    '  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/" \\',
    '  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'console-f12': [
    'npm run prelaunch:console-evidence -- \\',
    '  --operator "NG" \\',
    '  --url https://qwish.example.com \\',
    '  --browser "Chrome 126 / MacBook Air" \\',
    '  --home "F12 Console clean for 5s" \\',
    '  --battle "F12 Console clean during wild battle" \\',
    '  --warehouse "F12 Console clean opening pet warehouse" \\',
    '  --pokedex "F12 Console clean opening pokedex" \\',
    '  --training "F12 Console clean opening training" \\',
    '  --report docs/prelaunch/console-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
  'browser-matrix': [
    'npm run prelaunch:browser-matrix-evidence -- \\',
    '  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-YYYY-MM-DD.md \\',
    '  --json',
    '',
    'npm run prelaunch:edge-diagnostics -- \\',
    '  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD \\',
    '  --url https://qwish.example.com \\',
    '  --probe-launch \\',
    '  --timeout-ms 6000 \\',
    '  --report docs/prelaunch/edge-diagnostics-YYYY-MM-DD.json \\',
    '  --json',
    '',
    'npm run prelaunch:browser-matrix-evidence -- \\',
    '  --operator "NG" \\',
    '  --url https://qwish.example.com \\',
    '  --chrome "Chrome 126 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/chrome-home.png" \\',
    '  --firefox "Firefox 127 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/firefox-home.png" \\',
    '  --edge "Edge 126 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/edge-home.png" \\',
    '  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD \\',
    '  --require-screenshots \\',
    '  --probe-installed \\',
    '  --require-installed \\',
    '  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-YYYY-MM-DD.md \\',
    '  --report docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \\',
    '  --json',
  ],
};

function usage() {
  return `Usage: node scripts/prepare-launch-evidence-pack.mjs [options]

Runs launch:gate, writes the JSON report, and writes a Markdown evidence pack
with every blocker and the next command to collect missing evidence.

Options:
  --latest <file>              prelaunch latest pointer
  --output-dir <dir>           output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>    filename label, default Asia/Shanghai today
  --json                       print JSON
  --help                       show this help

Example:
  npm run prelaunch:evidence-pack -- \\
    --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \\
    --output-dir docs/prelaunch \\
    --json
`;
}

function shanghaiDateLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseArgs(argv) {
  const args = {
    latest: process.env.PET_PARADISE_LATEST_BACKUP || path.join(DEFAULT_BACKUP_ROOT, 'latest-prelaunch-backup.json'),
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['latest', 'outputDir', 'dateLabel']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.latest = path.resolve(ROOT, args.latest);
  args.outputDir = path.resolve(ROOT, args.outputDir);
  return args;
}

function commandFor(id) {
  return COMMANDS[id] || ['See docs/LAUNCH_CHECKLIST.md and docs/OPERATIONS_RUNBOOK.md for the required evidence command.'];
}

function renderMarkdown({ gate, jsonReport, markdownReport }) {
  const lines = [
    '# Qwish Launch Evidence Pack',
    '',
    `Generated at: ${gate.createdAt}`,
    `Status: ${gate.status.toUpperCase()}`,
    `Gate report: ${path.relative(ROOT, jsonReport)}`,
    `Evidence pack: ${path.relative(ROOT, markdownReport)}`,
    '',
    `Summary: ${gate.summary.passed}/${gate.summary.totalGates} gates passed, ${gate.summary.blockers} blockers.`,
    '',
    '## Gate Results',
    '',
    '| Gate | Checklist | Status | Evidence | Summary |',
    '|---|---:|---|---|---|',
    ...gate.gates.map(item => {
      const evidence = item.evidence ? path.relative(ROOT, item.evidence) : '-';
      return `| ${item.id} | ${item.checklist.join(', ')} | ${item.ok ? 'PASS' : 'BLOCK'} | ${evidence} | ${item.summary.replace(/\|/g, '/')} |`;
    }),
    '',
  ];

  const blockers = gate.gates.filter(item => item.blocker);
  if (blockers.length) {
    lines.push('## Missing Evidence', '');
    for (const item of blockers) {
      lines.push(`### ${item.id}`, '');
      lines.push(`Checklist: ${item.checklist.join(', ')}`);
      lines.push(`Reason: ${item.summary}`);
      if (item.details?.expectedFile) lines.push(`Expected file: ${item.details.expectedFile}`);
      lines.push('', 'Next command:', '', '```bash', ...commandFor(item.id), '```', '');
    }
  } else {
    lines.push('## Ready', '', 'All launch gates are green. Preserve this pack with the release artifacts.', '');
  }

  lines.push('## Final Gate Command', '', '```bash');
  lines.push('npm run launch:gate -- \\');
  lines.push(`  --latest ${path.relative(ROOT, gate.gates.find(item => item.id === 'prelaunch-backup-verify')?.evidence || '') || '<latest-prelaunch-backup.json>'} \\`);
  lines.push('  --production-env-evidence docs/prelaunch/production-env-evidence-YYYY-MM-DD.json \\');
  lines.push('  --external-evidence docs/prelaunch/external-backup-evidence-YYYY-MM-DD.json \\');
  lines.push('  --browser-smoke-report docs/prelaunch/browser-smoke-2026-06-04.json \\');
  lines.push('  --daily-schedule-evidence docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json \\');
  lines.push('  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\');
  lines.push('  --console-evidence docs/prelaunch/console-evidence-YYYY-MM-DD.json \\');
  lines.push('  --browser-matrix-evidence docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \\');
  lines.push('  --network-evidence docs/prelaunch/network-evidence-YYYY-MM-DD.json \\');
  lines.push('  --report docs/prelaunch/launch-gate-YYYY-MM-DD.json \\');
  lines.push('  --json');
  lines.push('```', '');
  return `${lines.join('\n')}\n`;
}

export async function prepareLaunchEvidencePack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const jsonReport = path.join(args.outputDir, `launch-gate-${args.dateLabel}.json`);
  const markdownReport = path.join(args.outputDir, `launch-evidence-pack-${args.dateLabel}.md`);
  const gate = await runLaunchGate(['--latest', args.latest, '--report', jsonReport, '--json']);
  const markdown = renderMarkdown({ gate, jsonReport, markdownReport });
  await writeFile(markdownReport, markdown);

  return {
    ok: gate.ok,
    status: gate.status,
    summary: gate.summary,
    jsonReport,
    markdownReport,
    blockers: gate.summary.blockerIds,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareLaunchEvidencePack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] launch evidence pack: ${result.summary.passed}/${result.summary.totalGates} passed, blockers=${result.summary.blockers}`);
      console.log(`[OK] gate report: ${result.jsonReport}`);
      console.log(`[OK] evidence pack: ${result.markdownReport}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[launch-evidence-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
