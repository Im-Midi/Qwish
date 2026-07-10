#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectNativeDeliveryAudit,
  collectSourceState,
} from './collect-ios-native-ui-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const DEFAULT_PRODUCTS = [
  'QwishCoreSmoke',
  'QwishUISmoke',
  'QwishAppSmoke',
  'QwishAnimationSmoke',
];

function usage() {
  return `Usage: node scripts/collect-ios-swiftpm-smoke-evidence.mjs [options]

Runs native Swift Package smoke products and writes a structured prelaunch
evidence file. This does not replace Xcode simulator/device screenshots,
StoreKit sandbox review files, or native animation visual review files; it only
proves that the native Swift package layer compiles, its smoke tests pass, and
the source still satisfies the native delivery/no-wrapper audit.

Options:
  --product <name>          SwiftPM executable product to run; repeatable
  --report <file>           write JSON evidence
  --json                    print JSON
  --help                    show this help

Example:
  npm run ios:swiftpm-smoke -- \\
    --report docs/prelaunch/ios-swiftpm-smoke-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    products: [],
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--product') args.products.push(argv[++i]);
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  if (args.report && String(args.report).startsWith('-')) throw new Error('--report requires a value');
  args.products = args.products.length ? args.products : DEFAULT_PRODUCTS;
  args.products = args.products.map(product => String(product || '').trim()).filter(Boolean);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

function execFilePromise(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    execFile(command, args, options, (error, stdout, stderr) => {
      const durationMs = Date.now() - startedAt;
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        error.durationMs = durationMs;
        reject(error);
      } else {
        resolve({ stdout, stderr, durationMs });
      }
    });
  });
}

function tail(value) {
  return String(value || '').split('\n').slice(-10).join('\n').trim();
}

async function runSwiftVersion() {
  try {
    const result = await execFilePromise('swift', ['--version'], {
      cwd: IOS_ROOT,
      timeout: 30000,
    });
    return {
      ok: true,
      command: 'swift --version',
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim(),
      durationMs: result.durationMs,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      command: 'swift --version',
      stdout: String(err.stdout || '').trim(),
      stderr: String(err.stderr || '').trim(),
      durationMs: err.durationMs || null,
      error: err?.message || String(err),
    };
  }
}

async function runProduct(product) {
  try {
    const result = await execFilePromise('swift', ['run', product], {
      cwd: IOS_ROOT,
      timeout: 120000,
    });
    const output = `${result.stdout}\n${result.stderr}`;
    return {
      product,
      ok: new RegExp(`${product} passed`).test(output),
      command: `swift run ${product}`,
      durationMs: result.durationMs,
      stdoutTail: tail(result.stdout),
      stderrTail: tail(result.stderr),
      error: null,
    };
  } catch (err) {
    return {
      product,
      ok: false,
      command: `swift run ${product}`,
      durationMs: err.durationMs || null,
      stdoutTail: tail(err.stdout),
      stderrTail: tail(err.stderr),
      error: err?.message || String(err),
    };
  }
}

export async function collectIosSwiftPmSmokeEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const swift = await runSwiftVersion();
  const products = [];
  for (const product of args.products) {
    products.push(await runProduct(product));
  }
  const source = await collectSourceState();
  const nativeDeliveryAudit = await collectNativeDeliveryAudit(source);

  const errors = [
    swift.ok ? '' : `swift --version failed${swift.error ? `: ${swift.error}` : ''}`,
    ...products.map(item => item.ok ? '' : `${item.product} did not pass${item.error ? `: ${item.error}` : ''}`),
    nativeDeliveryAudit.ok ? '' : nativeDeliveryAudit.errors.join('; '),
  ].filter(Boolean);
  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [4, 5, 6, 7, 9, 10, 14, 17, 18],
      satisfiedByThisEvidence: ok,
      note: 'Compile/runtime smoke only; does not satisfy simulator screenshots, StoreKit sandbox, or native animation visual review.',
    },
    iosRoot: IOS_ROOT,
    swift,
    products,
    nativeDeliveryAudit,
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
    const result = await collectIosSwiftPmSmokeEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] iOS SwiftPM smoke passed: ${result.products.map(item => item.product).join(', ')}`);
    } else {
      console.error(`[NO-GO] iOS SwiftPM smoke incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-swiftpm-smoke] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
