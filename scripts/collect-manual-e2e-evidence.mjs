#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PLAN = path.join(ROOT, 'docs/E2E_TEST_PLAN.md');
const DEFAULT_ARTIFACT_MANIFEST = path.join(ROOT, 'docs/E2E_ARTIFACT_MANIFEST.json');
const FALLBACK_ARTIFACT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const MIN_REVIEW_IMAGE_WIDTH = 320;
const MIN_REVIEW_IMAGE_HEIGHT = 240;
const LAUNCH_READINESS_FILE = 'manual-e2e-launch-readiness.json';
const REQUIRED_READINESS_CHECKS = [
  'zodiacWildCaptureBlocked',
  'wildCaptureUsesUnifiedRules',
  'zeroGifRuntimeConfirmed',
  'webpSheetCssStepsConfirmed',
  'shopGachaMacBookAirFitConfirmed',
  'gachaUiQualityReviewed',
  'assetLinksRendered',
  'animationVisualQualityReviewed',
  'rewardQuotaMathReviewed',
];
const REQUIRED_READINESS_DEFECT_FLAGS = [
  'brokenImages',
  'oversizedShopOrGachaLayout',
  'gachaUiConfusing',
  'gifRuntimeDependency',
  'zodiacWildCaptureAllowed',
  'animationGhostingOrBlackLine',
  'rewardOrQuotaMismatch',
];
const REQUIRED_MANUAL_RUN_METADATA = [
  'manualRunSessionId',
  'testedUrl',
  'browser',
  'deviceProfile',
  'appCommit',
  'accountPool',
  'startedAt',
  'completedAt',
  'allCasesFromSameRunConfirmed',
  'allArtifactsFromSameRunConfirmed',
];
const READINESS_REVIEW_MATRIX = [
  {
    key: 'zodiacWildCaptureBlocked',
    type: 'check',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-07'],
    evidence: 'Wild encounter/catch review confirms the 12 zodiac pets never appear as catchable wild targets.',
  },
  {
    key: 'wildCaptureUsesUnifiedRules',
    type: 'check',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-08'],
    evidence: 'Wild catch and quota behavior use the unified post-v1 rules with no legacy v1 branch.',
  },
  {
    key: 'zeroGifRuntimeConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Onboarding, battle/catch, and pokedex animation review show WebP sheet/CSS step runtime with no GIF dependency.',
  },
  {
    key: 'webpSheetCssStepsConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Motion uses snapped WebP sheet frames instead of fake rotating-layer WebP or GIF playback.',
  },
  {
    key: 'shopGachaMacBookAirFitConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-14'],
    evidence: 'MacBook Air 1440x800 run confirms shop and gacha primary controls, images, and disclosures remain visible.',
  },
  {
    key: 'gachaUiQualityReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Gacha screen visual hierarchy, draw controls, result reveal, and probability copy are readable and not confusing.',
  },
  {
    key: 'assetLinksRendered',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Starter, warehouse, pokedex, shop, and gacha assets render from valid local links without broken images.',
  },
  {
    key: 'animationVisualQualityReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Movement, capture, battle, pokedex, and gacha animation quality has no ghosting, black-line artifact, blur, or jitter.',
  },
  {
    key: 'rewardQuotaMathReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-03', 'E2E-PP-HP-05', 'E2E-PP-HP-07', 'E2E-PP-HP-08', 'E2E-PP-HP-12', 'E2E-PP-HP-13'],
    evidence: 'Exp, coins, item rewards, daily quota, streak, and weekend multiplier numbers match the expected product rules.',
  },
  {
    key: 'brokenImages',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Must remain false after checking starter, warehouse, pokedex, shop, and gacha images.',
  },
  {
    key: 'oversizedShopOrGachaLayout',
    type: 'defect',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Must remain false after MacBook Air 1440x800 shop/gacha review.',
  },
  {
    key: 'gachaUiConfusing',
    type: 'defect',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Must remain false after checking draw entry, probability text, result state, and post-draw recovery.',
  },
  {
    key: 'gifRuntimeDependency',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Must remain false after confirming no runtime GIF use in visible pet animation paths.',
  },
  {
    key: 'zodiacWildCaptureAllowed',
    type: 'defect',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-07'],
    evidence: 'Must remain false after wild encounter/catch review.',
  },
  {
    key: 'animationGhostingOrBlackLine',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Must remain false after checking sprite eyes/edges, catch effects, battle effects, and gacha reveal frames.',
  },
  {
    key: 'rewardOrQuotaMismatch',
    type: 'defect',
    cases: ['E2E-PP-HP-03', 'E2E-PP-HP-05', 'E2E-PP-HP-07', 'E2E-PP-HP-08', 'E2E-PP-HP-12', 'E2E-PP-HP-13'],
    evidence: 'Must remain false after reward and quota math review.',
  },
];

function usage() {
  return `Usage: node scripts/collect-manual-e2e-evidence.mjs [options]

Collects manual launch checklist #12 evidence for the 15 Happy Path scenarios
in docs/E2E_TEST_PLAN.md. This does not automate the manual pass; it records a
structured sign-off so launch:gate can verify that every HP case was covered.

Options:
  --plan <file>                E2E plan markdown, default docs/E2E_TEST_PLAN.md
  --artifact-manifest <file>   artifact source-of-truth, default docs/E2E_ARTIFACT_MANIFEST.json
  --operator <name>            tester/operator name
  --url <url>                  tested environment URL
  --browser <name>             browser/device used for the manual run
  --case <id=pass|fail>        repeat for each E2E-PP-HP-* case
  --all-pass                   mark every Happy Path case from the plan as pass
  --animation-reviewed         manual animation/visual effects checked
  --rewards-reviewed           manual reward numbers/items checked
  --feel-reviewed              manual gameplay feel/interaction checked
  --artifact-dir <dir>         directory containing E2E-PP-HP-xx screenshot/video artifacts
  --require-artifacts          require one screenshot/video artifact per Happy Path case
  --operator-checklist <file>  write a fillable Markdown checklist for the manual run
  --notes <text>               free-form notes
  --report <file>              write JSON evidence
  --json                       print JSON
  --help                       show this help

Example:
  npm run prelaunch:manual-e2e-evidence -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --browser "Chrome 126 / MacBook Air" \\
    --all-pass \\
    --animation-reviewed \\
    --rewards-reviewed \\
    --feel-reviewed \\
    --report docs/prelaunch/manual-e2e-evidence-2026-06-04.json \\
    --json`;
}

async function fileExists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const args = {
    plan: DEFAULT_PLAN,
    artifactManifest: DEFAULT_ARTIFACT_MANIFEST,
    operator: process.env.PET_PARADISE_E2E_OPERATOR || '',
    url: process.env.PET_PARADISE_E2E_URL || '',
    browser: process.env.PET_PARADISE_E2E_BROWSER || '',
    cases: new Map(),
    allPass: false,
    animationReviewed: false,
    rewardsReviewed: false,
    feelReviewed: false,
    artifactDir: '',
    requireArtifacts: false,
    operatorChecklist: '',
    notes: '',
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--plan') args.plan = argv[++i];
    else if (arg === '--artifact-manifest') args.artifactManifest = argv[++i];
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--case') {
      const raw = argv[++i] || '';
      const [id, status] = raw.split('=');
      if (!id || !status) throw new Error('--case requires id=pass|fail');
      args.cases.set(id.trim(), status.trim().toLowerCase());
    } else if (arg === '--all-pass') args.allPass = true;
    else if (arg === '--animation-reviewed') args.animationReviewed = true;
    else if (arg === '--rewards-reviewed') args.rewardsReviewed = true;
    else if (arg === '--feel-reviewed') args.feelReviewed = true;
    else if (arg === '--artifact-dir') args.artifactDir = argv[++i];
    else if (arg === '--require-artifacts') args.requireArtifacts = true;
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--notes') args.notes = argv[++i] || '';
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['plan', 'artifactManifest', 'operator', 'url', 'browser', 'artifactDir', 'operatorChecklist', 'notes', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.plan = path.resolve(ROOT, args.plan);
  args.artifactManifest = path.resolve(ROOT, args.artifactManifest);
  if (args.artifactDir) args.artifactDir = path.resolve(ROOT, args.artifactDir);
  return args;
}

async function readHappyPathCases(planFile) {
  const md = await readFile(planFile, 'utf8');
  const re = /^###\s+(E2E-PP-HP-\d{2})\s+(.+)$/gm;
  const matches = [...md.matchAll(re)];
  const cases = [];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const bodyStart = match.index + match[0].length;
    const nextCase = matches[index + 1];
    const nextSectionOffset = md.slice(bodyStart).search(/\n##\s+/);
    const bodyEnd = nextCase
      ? nextCase.index
      : nextSectionOffset >= 0
        ? bodyStart + nextSectionOffset
        : md.length;
    const body = md.slice(bodyStart, bodyEnd);
    cases.push({
      id: match[1],
      title: match[2].trim(),
      plan: {
        prerequisites: extractPlanFieldLines(body, '前置'),
        steps: extractPlanFieldLines(body, '步骤'),
        expectations: extractPlanFieldLines(body, '期望'),
        regressions: extractPlanFieldLines(body, '回归断言'),
      },
    });
  }
  return cases;
}

async function writeOperatorChecklist(file, content) {
  const alreadyExists = await fileExists(file);
  if (alreadyExists) {
    return { file, written: false, preserved: true };
  }
  await writeFile(file, content);
  return { file, written: true, preserved: false };
}

function extractPlanFieldLines(body, label) {
  const lines = String(body || '').split(/\r?\n/);
  const start = lines.findIndex(line => line.trim() === `**${label}**`);
  if (start < 0) return [];
  const collected = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (/^\*\*[^*]+\*\*$/.test(trimmed) || /^---+$/.test(trimmed) || /^#{2,3}\s+/.test(trimmed)) break;
    collected.push(line);
  }
  while (collected.length && !collected[0].trim()) collected.shift();
  while (collected.length && !collected[collected.length - 1].trim()) collected.pop();
  return collected;
}

function slashPath(file) {
  return file.split(path.sep).join('/');
}

function duplicateValues(values) {
  const seen = new Set();
  const dupes = new Set();
  for (const value of values) {
    if (seen.has(value)) dupes.add(value);
    seen.add(value);
  }
  return [...dupes];
}

async function readArtifactManifest(manifestFile, planFile, planCases) {
  const payload = JSON.parse(await readFile(manifestFile, 'utf8'));
  const manifestCases = Array.isArray(payload.cases) ? payload.cases : [];
  const requiredExtensions = Array.isArray(payload.requiredExtensions) ? payload.requiredExtensions : [];
  const planRelative = slashPath(path.relative(ROOT, planFile));
  const planIds = planCases.map(item => item.id);
  const planIdSet = new Set(planIds);
  const manifestIds = manifestCases.map(item => String(item.id || ''));
  const manifestIdSet = new Set(manifestIds);
  const duplicateIds = duplicateValues(manifestIds);
  const missingIds = planIds.filter(id => !manifestIdSet.has(id));
  const extraIds = manifestIds.filter(id => id && !planIdSet.has(id));
  const mismatchedTitles = manifestCases
    .filter(item => planIdSet.has(String(item.id || '')))
    .filter(item => {
      const planCase = planCases.find(planItem => planItem.id === item.id);
      return planCase && String(item.title || '') !== planCase.title;
    })
    .map(item => item.id);
  const invalidBasenames = manifestCases
    .filter(item => String(item.artifactBasename || '') !== String(item.id || ''))
    .map(item => item.id || '(missing id)');
  const invalidExtensions = requiredExtensions.filter(ext => !FALLBACK_ARTIFACT_EXTENSIONS.includes(ext));

  const errors = [
    payload.version !== 1 ? 'artifact manifest version must be 1' : '',
    slashPath(String(payload.planFile || '')) !== planRelative ? `artifact manifest planFile must be ${planRelative}` : '',
    requiredExtensions.length === 0 ? 'artifact manifest requiredExtensions is empty' : '',
    invalidExtensions.length ? `artifact manifest has unsupported extensions: ${invalidExtensions.join(', ')}` : '',
    duplicateValues(requiredExtensions).length ? `artifact manifest has duplicate extensions: ${duplicateValues(requiredExtensions).join(', ')}` : '',
    manifestCases.length !== planCases.length ? `artifact manifest case count ${manifestCases.length} does not match plan case count ${planCases.length}` : '',
    duplicateIds.length ? `artifact manifest duplicate case ids: ${duplicateIds.join(', ')}` : '',
    missingIds.length ? `artifact manifest missing plan case ids: ${missingIds.join(', ')}` : '',
    extraIds.length ? `artifact manifest has extra case ids: ${extraIds.join(', ')}` : '',
    mismatchedTitles.length ? `artifact manifest title mismatch: ${mismatchedTitles.join(', ')}` : '',
    invalidBasenames.length ? `artifact manifest artifactBasename must match id: ${invalidBasenames.join(', ')}` : '',
  ].filter(Boolean);

  return {
    ok: errors.length === 0,
    file: manifestFile,
    version: payload.version ?? null,
    planFile: payload.planFile || null,
    artifactDirPattern: payload.artifactDirPattern || null,
    requiredExtensions,
    requiredCases: manifestCases.length,
    errors,
    cases: manifestCases.map(item => ({
      id: item.id || null,
      title: item.title || null,
      artifactBasename: item.artifactBasename || null,
    })),
  };
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function classifyManualTestUrl(value) {
  let hostname = '';
  try {
    hostname = new URL(String(value || '')).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {}
  const temporaryHostPatterns = [
    /\.loca\.lt$/,
    /\.localtunnel\.me$/,
    /\.ngrok-free\.app$/,
    /\.ngrok\.io$/,
    /\.trycloudflare\.com$/,
  ];
  const temporaryTunnel = temporaryHostPatterns.some(pattern => pattern.test(hostname));
  const privateOrLocal = isPrivateOrLocalHost(hostname);
  const classification = !hostname
    ? 'missing-hostname'
    : temporaryTunnel
      ? 'temporary-tunnel'
      : privateOrLocal
        ? 'private-or-local'
        : 'public-domain';
  return {
    hostname: hostname || null,
    temporaryTunnel,
    privateOrLocal,
    classification,
    productionReady: classification === 'public-domain',
    error: classification === 'temporary-tunnel'
      ? 'temporary tunnel URLs are rehearsal-only; rerun manual Happy Path on the final public production domain before launch'
      : classification === 'private-or-local'
        ? 'private/local URLs are rehearsal-only; rerun manual Happy Path on the final public production domain before launch'
        : classification === 'missing-hostname'
          ? 'missing public hostname for manual Happy Path URL'
          : null,
  };
}

function isPrivateOrLocalHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (hostname.endsWith('.local') || hostname.endsWith('.lan')) return true;
  if (hostname.endsWith('.test') || hostname.endsWith('.example') || hostname.endsWith('.invalid')) return true;
  if (!hostname.includes('.') && !hostname.includes(':')) return true;

  const ipv4 = parseIpv4(hostname);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
    if (a === 203 && b === 0 && ipv4[2] === 113) return true;
    if (a >= 224) return true;
    return false;
  }

  const ipv6 = hostname.toLowerCase();
  if (ipv6 === '::' || ipv6 === '::1') return true;
  if (ipv6.startsWith('fc') || ipv6.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(ipv6)) return true;
  return false;
}

function parseIpv4(hostname) {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const numbers = parts.map(part => Number(part));
  if (numbers.some((part, index) => !Number.isInteger(part) || part < 0 || part > 255 || String(part) !== parts[index])) {
    return null;
  }
  return numbers;
}

function looksLikePlaceholder(value) {
  return /<|>|\b(todo|tbd|placeholder|fill|example|sample|demo)\b/i.test(String(value || ''));
}

function manualRunMetadataErrors(manualRun, expectedUrl, expectedBrowser) {
  const errors = [];
  if (!manualRun || typeof manualRun !== 'object') {
    return REQUIRED_MANUAL_RUN_METADATA.map(field => `manualRun.${field} is required`);
  }
  const manualRunSessionId = String(manualRun.manualRunSessionId || '').trim();
  const testedUrl = String(manualRun.testedUrl || '').trim();
  const browser = String(manualRun.browser || '').trim();
  const deviceProfile = String(manualRun.deviceProfile || '').trim();
  const appCommit = String(manualRun.appCommit || '').trim();
  const accountPool = Array.isArray(manualRun.accountPool)
    ? manualRun.accountPool.map(item => String(item || '').trim()).filter(Boolean)
    : [];
  const startedAt = String(manualRun.startedAt || '').trim();
  const completedAt = String(manualRun.completedAt || '').trim();
  const startedMs = Date.parse(startedAt);
  const completedMs = Date.parse(completedAt);

  if (manualRunSessionId.length < 8 || looksLikePlaceholder(manualRunSessionId)) {
    errors.push('manualRun.manualRunSessionId must be a real stable id with at least 8 characters');
  }
  if (testedUrl !== expectedUrl || !validUrl(testedUrl)) {
    errors.push(`manualRun.testedUrl must match --url ${expectedUrl}`);
  }
  if (browser !== expectedBrowser || looksLikePlaceholder(browser)) {
    errors.push(`manualRun.browser must match --browser ${expectedBrowser}`);
  }
  if (deviceProfile.length < 4 || looksLikePlaceholder(deviceProfile)) {
    errors.push('manualRun.deviceProfile must identify the reviewed device or viewport');
  }
  if (!/^[a-f0-9]{7,40}$/i.test(appCommit) || looksLikePlaceholder(appCommit)) {
    errors.push('manualRun.appCommit must be a real git commit hash for the reviewed build');
  }
  if (!accountPool.length || accountPool.some(value => value.length < 2 || looksLikePlaceholder(value))) {
    errors.push('manualRun.accountPool must list the real QA accounts used in the run');
  }
  if (!Number.isFinite(startedMs)) {
    errors.push('manualRun.startedAt must be an ISO timestamp');
  }
  if (!Number.isFinite(completedMs)) {
    errors.push('manualRun.completedAt must be an ISO timestamp');
  }
  if (Number.isFinite(startedMs) && Number.isFinite(completedMs) && completedMs < startedMs) {
    errors.push('manualRun.completedAt must be after manualRun.startedAt');
  }
  if (manualRun.allCasesFromSameRunConfirmed !== true) {
    errors.push('manualRun.allCasesFromSameRunConfirmed must be true');
  }
  if (manualRun.allArtifactsFromSameRunConfirmed !== true) {
    errors.push('manualRun.allArtifactsFromSameRunConfirmed must be true');
  }
  return errors;
}

function checklistDate(file) {
  const match = String(file || '').match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : new Date().toISOString().slice(0, 10);
}

async function pathExists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function artifactHeaderState(extension, header) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png') {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return png.every((byte, index) => header[index] === byte) ? null : 'PNG signature is missing';
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff ? null : 'JPEG signature is missing';
  }
  if (ext === '.mp4' || ext === '.mov') {
    return header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp' ? null : 'MP4/MOV ftyp box is missing';
  }
  return `unsupported artifact extension: ${ext}`;
}

async function artifactFileState(file) {
  const extension = path.extname(file).toLowerCase();
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return {
        file,
        exists: true,
        valid: false,
        bytes: 0,
        sha256: null,
        extension,
        mediaType: artifactMediaType(extension),
        width: 0,
        height: 0,
        dimensionsOk: false,
        error: 'artifact path is not a file',
      };
    }
    const header = await readArtifactHeader(file);
    const signatureError = artifactHeaderState(extension, header);
    const bytes = await readFile(file);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const dimensions = !signatureError ? await artifactDimensions(file, extension) : { width: 0, height: 0, ok: !isImageArtifact(extension) };
    const dimensionError = imageDimensionError(extension, dimensions);
    const valid = !signatureError && !dimensionError && fileStat.size > 0;
    return {
      file,
      exists: true,
      valid,
      bytes: fileStat.size,
      sha256,
      extension,
      mediaType: artifactMediaType(extension),
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk: dimensions.ok,
      error: signatureError || dimensionError || null,
    };
  } catch (err) {
    return {
      file,
      exists: false,
      valid: false,
      bytes: 0,
      sha256: null,
      extension,
      mediaType: artifactMediaType(extension),
      width: 0,
      height: 0,
      dimensionsOk: false,
      error: err?.message || String(err),
    };
  }
}

function artifactMediaType(extension) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') return 'image';
  if (ext === '.mp4' || ext === '.mov') return 'video';
  return 'unknown';
}

function isImageArtifact(extension) {
  return artifactMediaType(extension) === 'image';
}

async function artifactDimensions(file, extension) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png') return pngDimensions(await readArtifactHeader(file, 32));
  if (ext === '.jpg' || ext === '.jpeg') return jpegDimensions(await readFile(file));
  if (ext === '.mp4' || ext === '.mov') return { width: 0, height: 0, ok: true };
  return { width: 0, height: 0, ok: false };
}

function pngDimensions(header) {
  if (header.length < 24) return { width: 0, height: 0, ok: false };
  const width = header.readUInt32BE(16);
  const height = header.readUInt32BE(20);
  return {
    width,
    height,
    ok: width >= MIN_REVIEW_IMAGE_WIDTH && height >= MIN_REVIEW_IMAGE_HEIGHT,
  };
}

function jpegDimensions(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return { width: 0, height: 0, ok: false };
  }
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    const length = buffer.readUInt16BE(offset + 2);
    if (!Number.isFinite(length) || length < 2) break;
    const isStartOfFrame = (
      (marker >= 0xc0 && marker <= 0xc3)
      || (marker >= 0xc5 && marker <= 0xc7)
      || (marker >= 0xc9 && marker <= 0xcb)
      || (marker >= 0xcd && marker <= 0xcf)
    );
    if (isStartOfFrame && offset + 8 < buffer.length) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      return {
        width,
        height,
        ok: width >= MIN_REVIEW_IMAGE_WIDTH && height >= MIN_REVIEW_IMAGE_HEIGHT,
      };
    }
    offset += 2 + length;
  }
  return { width: 0, height: 0, ok: false };
}

function imageDimensionError(extension, dimensions) {
  if (!isImageArtifact(extension)) return null;
  if (dimensions.ok) return null;
  if (!dimensions.width || !dimensions.height) return 'image dimensions are unreadable';
  return `image artifact is too small: ${dimensions.width}x${dimensions.height}, minimum ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}`;
}

async function readArtifactHeader(file, byteLength = 32) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function manifestCaseById(artifactManifest, caseId) {
  return (artifactManifest.cases || []).find(item => item.id === caseId) || null;
}

function artifactCandidates(artifactDir, caseId, artifactManifest) {
  if (!artifactDir) return [];
  const manifestCase = manifestCaseById(artifactManifest, caseId);
  const basename = manifestCase?.artifactBasename || caseId;
  const extensions = artifactManifest.requiredExtensions?.length ? artifactManifest.requiredExtensions : FALLBACK_ARTIFACT_EXTENSIONS;
  return extensions.map(ext => path.join(artifactDir, `${basename}${ext}`));
}

async function collectArtifactState(artifactDir, planCases, artifactManifest) {
  if (!artifactDir) return {};
  const entries = await Promise.all(planCases.map(async item => {
    const manifestCase = manifestCaseById(artifactManifest, item.id);
    const expectedBasename = manifestCase?.artifactBasename || item.id;
    const expectedExtensions = artifactManifest.requiredExtensions?.length ? artifactManifest.requiredExtensions : FALLBACK_ARTIFACT_EXTENSIONS;
    const candidates = artifactCandidates(artifactDir, item.id, artifactManifest);
    const candidateStates = [];
    let found = null;
    for (const candidate of candidates) {
      if (await pathExists(candidate)) {
        const state = await artifactFileState(candidate);
        candidateStates.push(state);
        if (state.valid) {
          found = state;
          break;
        }
      }
    }
    const firstInvalid = candidateStates.find(state => state.exists && !state.valid) || null;
    return [item.id, {
      id: item.id,
      expectedBasename,
      expectedExtensions,
      candidates,
      checkedCandidates: candidateStates,
      file: found?.file || firstInvalid?.file || null,
      exists: Boolean(found || firstInvalid),
      valid: found?.valid === true,
      bytes: found?.bytes || firstInvalid?.bytes || 0,
      sha256: found?.sha256 || firstInvalid?.sha256 || null,
      mediaType: found?.mediaType || firstInvalid?.mediaType || artifactMediaType(path.extname(found?.file || firstInvalid?.file || candidates[0] || '')),
      width: found?.width || firstInvalid?.width || 0,
      height: found?.height || firstInvalid?.height || 0,
      dimensionsOk: found?.dimensionsOk === true || firstInvalid?.dimensionsOk === true,
      error: found ? null : firstInvalid?.error || null,
    }];
  }));
  return Object.fromEntries(entries);
}

function duplicateArtifactGroups(cases, artifacts) {
  const byHash = new Map();
  for (const item of cases) {
    const artifact = artifacts[item.id];
    if (!artifact?.valid || !artifact.sha256) continue;
    const group = byHash.get(artifact.sha256) || [];
    group.push(item.id);
    byHash.set(artifact.sha256, group);
  }
  return [...byHash.values()]
    .filter(group => group.length > 1)
    .map(group => group.sort());
}

function caseReviewErrors(payload, planCases, artifacts) {
  const caseReviews = payload?.caseReviews && typeof payload.caseReviews === 'object'
    ? payload.caseReviews
    : {};
  const errors = [];
  for (const item of planCases) {
    const review = caseReviews[item.id];
    if (!review || typeof review !== 'object') {
      errors.push(`${item.id} caseReview is required`);
      continue;
    }
    const note = String(review.operatorNote || '').trim();
    const expectedSha = artifacts?.[item.id]?.sha256 || '';
    if (review.passed !== true) errors.push(`${item.id} caseReview.passed must be true`);
    if (review.artifactReviewed !== true) errors.push(`${item.id} caseReview.artifactReviewed must be true`);
    if (note.length < 12) errors.push(`${item.id} caseReview.operatorNote must describe the observed pass`);
    if (!expectedSha) errors.push(`${item.id} artifact sha256 is unavailable for caseReview binding`);
    else if (review.artifactSha256 !== expectedSha) errors.push(`${item.id} caseReview.artifactSha256 must match the reviewed artifact`);
  }
  return errors;
}

async function launchReadinessState(artifactDir, expectedUrl, expectedBrowser, planCases = [], artifacts = {}) {
  const file = artifactDir ? path.join(artifactDir, LAUNCH_READINESS_FILE) : null;
  const baseState = {
    file,
    present: false,
    ok: false,
    reviewer: null,
    url: null,
    browser: null,
    reviewedAt: null,
    manualRun: {},
    checks: {},
    defects: {},
    caseReviews: {},
    errors: [],
  };
  if (!file) return { ...baseState, errors: [`missing ${LAUNCH_READINESS_FILE}`] };
  if (!(await pathExists(file))) return { ...baseState, errors: [`missing ${LAUNCH_READINESS_FILE}`] };

  let payload;
  try {
    payload = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { ...baseState, present: true, errors: [`invalid ${LAUNCH_READINESS_FILE}: ${err?.message || String(err)}`] };
  }

  const checks = payload?.checks && typeof payload.checks === 'object' ? payload.checks : {};
  const defects = payload?.defects && typeof payload.defects === 'object' ? payload.defects : {};
  const manualRun = payload?.manualRun && typeof payload.manualRun === 'object' ? payload.manualRun : {};
  const missingChecks = REQUIRED_READINESS_CHECKS.filter(check => checks[check] !== true);
  const failedDefects = REQUIRED_READINESS_DEFECT_FLAGS.filter(flag => defects[flag] !== false);
  const reviewedAt = String(payload?.reviewedAt || '');
  const reviewedAtOk = reviewedAt.length > 0 && Number.isFinite(Date.parse(reviewedAt));
  const invalidManualRun = manualRunMetadataErrors(manualRun, expectedUrl, expectedBrowser);
  const caseReviewValidationErrors = caseReviewErrors(payload, planCases, artifacts);
  const errors = [
    payload?.ok === true ? '' : 'launch readiness ok must be true',
    String(payload?.reviewer || '').trim().length >= 2 ? '' : 'launch readiness reviewer is required',
    payload?.url === expectedUrl ? '' : `launch readiness url must match --url ${expectedUrl}`,
    payload?.browser === expectedBrowser ? '' : `launch readiness browser must match --browser ${expectedBrowser}`,
    reviewedAtOk ? '' : 'launch readiness reviewedAt must be an ISO timestamp',
    invalidManualRun.length ? `launch readiness manualRun metadata invalid: ${invalidManualRun.join('; ')}` : '',
    missingChecks.length ? `launch readiness checks must be true: ${missingChecks.join(', ')}` : '',
    failedDefects.length ? `launch readiness defects must be false: ${failedDefects.join(', ')}` : '',
    caseReviewValidationErrors.length ? `launch readiness caseReviews invalid: ${caseReviewValidationErrors.join('; ')}` : '',
  ].filter(Boolean);

  return {
    file,
    present: true,
    ok: errors.length === 0,
    reviewer: String(payload?.reviewer || '').trim() || null,
    url: payload?.url || null,
    browser: payload?.browser || null,
    reviewedAt: payload?.reviewedAt || null,
    manualRun,
    checks,
    defects,
    caseReviews: payload?.caseReviews && typeof payload.caseReviews === 'object' ? payload.caseReviews : {},
    errors,
  };
}

function markdownChecklist({ planFile, artifactManifest, planCases, operator, url, browser, date }) {
  const artifactExtensions = artifactManifest.requiredExtensions?.length
    ? artifactManifest.requiredExtensions.map(ext => `\`${ext}\``).join(' / ')
    : '`.png` / `.jpg` / `.mp4` / `.mov`';
  const lines = [
    `# Manual Happy Path Operator Checklist (${date})`,
    '',
    `Plan: \`${path.relative(ROOT, planFile)}\``,
    `Artifact manifest: \`${path.relative(ROOT, artifactManifest.file)}\``,
    '',
    '## Run Info',
    '',
    `- Operator: ${operator || ''}`,
    `- URL: ${url || ''}`,
    `- Browser/device: ${browser || ''}`,
    '- Start time:',
    '- End time:',
    `- Artifact directory: \`${artifactManifest.artifactDirPattern || 'docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD'}\``,
    `- Required artifact naming: \`E2E-PP-HP-01\` + ${artifactExtensions} for each Happy Path.`,
    `- Required artifact file type: real PNG/JPEG screenshot or MP4/MOV video with a valid file signature; image artifacts below ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}, empty files, text placeholders, and duplicate artifact files reused across cases are rejected.`,
    '',
    '## Required Human Review',
    '',
    '- [ ] Animation / visual effects reviewed: movement, capture, battle, gacha.',
    '- [ ] Rewards reviewed: exp, coins, item quantities, quota changes.',
    '- [ ] Gameplay feel reviewed: layout, interaction latency, copy, no confusing dead ends.',
    '- [ ] Launch readiness attestation reviewed: zodiac capture rule, zero GIF runtime, WebP Sheet + CSS Steps animation, MacBook Air shop/gacha fit, image links, animation artifacts, reward/quota math.',
    '- [ ] One `manualRun.manualRunSessionId` covers all 15 Happy Paths, artifacts, QA accounts, and launch readiness review.',
    '- [ ] Each Happy Path has a `caseReviews` entry with `passed=true`, `artifactReviewed=true`, the reviewed artifact sha256, and a concrete operator note.',
    '- [ ] Final evidence URL is the final public production domain; local, private, ngrok, localtunnel, Cloudflare Tunnel, or other temporary rehearsal URLs are rejected.',
    '',
    '## Launch Readiness Coverage Matrix',
    '',
    'Each `manual-e2e-launch-readiness.json` field must be backed by at least one matching Happy Path artifact and operator note:',
    '',
    '| Field | Type | Happy Path coverage | Evidence note |',
    '|-------|------|---------------------|---------------|',
    ...READINESS_REVIEW_MATRIX.map(item => `| \`${item.key}\` | ${item.type} | ${item.cases.map(id => `\`${id}\``).join(', ')} | ${item.evidence} |`),
    '',
    'Create this file in the formal artifact directory after the human run:',
    '',
    `\`${artifactManifest.artifactDirPattern || 'docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD'}/${LAUNCH_READINESS_FILE}\``,
    '',
    '```json',
    '{',
    '  "ok": true,',
    '  "reviewer": "<测试人>",',
    '  "url": "<最终公网生产 URL>",',
    '  "browser": "<浏览器 / 设备>",',
    `  "reviewedAt": "${new Date().toISOString()}",`,
    '  "manualRun": {',
    '    "manualRunSessionId": "<stable id for this manual Happy Path run>",',
    '    "testedUrl": "<最终公网生产 URL>",',
    '    "browser": "<浏览器 / 设备>",',
    '    "deviceProfile": "<MacBook Air 1440x800 or reviewed device>",',
    '    "appCommit": "<git commit hash of reviewed build>",',
    '    "accountPool": ["<QA account labels used in this run>"],',
    `    "startedAt": "${new Date().toISOString()}",`,
    `    "completedAt": "${new Date().toISOString()}",`,
    '    "allCasesFromSameRunConfirmed": true,',
    '    "allArtifactsFromSameRunConfirmed": true',
    '  },',
    '  "checks": {',
    ...REQUIRED_READINESS_CHECKS.map((check, index) => `    "${check}": true${index === REQUIRED_READINESS_CHECKS.length - 1 ? '' : ','}`),
    '  },',
    '  "defects": {',
    ...REQUIRED_READINESS_DEFECT_FLAGS.map((flag, index) => `    "${flag}": false${index === REQUIRED_READINESS_DEFECT_FLAGS.length - 1 ? '' : ','}`),
    '  },',
    '  "caseReviews": {',
    ...planCases.flatMap((item, index) => [
      `    "${item.id}": {`,
      '      "passed": true,',
      '      "artifactReviewed": true,',
      '      "artifactSha256": "<sha256 of the reviewed artifact>",',
      '      "operatorNote": "<what was observed in this Happy Path>"',
      `    }${index === planCases.length - 1 ? '' : ','}`,
    ]),
    '  }',
    '}',
    '```',
    '',
    '## Happy Path Cases',
    '',
  ];

  for (const item of planCases) {
    const manifestCase = manifestCaseById(artifactManifest, item.id);
    const artifactBasename = manifestCase?.artifactBasename || item.id;
    lines.push(
      `### ${item.id} ${item.title}`,
      '',
      `- Required artifact basename: \`${artifactBasename}\``,
      '',
      '#### Plan Checkpoints',
      '',
      ...manualPlanBlock('前置', item.plan?.prerequisites),
      ...manualPlanBlock('步骤', item.plan?.steps),
      ...manualPlanBlock('期望', item.plan?.expectations),
      ...manualPlanBlock('回归断言', item.plan?.regressions),
      '',
      '#### Operator Sign-Off',
      '',
      '- [ ] Pass',
      '- [ ] Fail',
      '- Screenshot(s):',
      '- Video clip(s):',
      '- Reward / quota observations:',
      '- Animation / feel notes:',
      '- Launch readiness caseReview note:',
      '- Artifact sha256:',
      '- Bug link(s):',
      '',
    );
  }

  lines.push(
    '## Evidence Command After The Manual Run',
    '',
    'Run this only after all 15 Happy Path cases above are truly pass and the three human review boxes are checked:',
    '',
    '```bash',
    'npm run prelaunch:manual-e2e-evidence -- \\',
    '  --operator "<测试人>" \\',
    '  --url "<最终公网生产 URL>" \\',
    '  --browser "<浏览器 / 设备>" \\',
    '  --all-pass \\',
    '  --animation-reviewed \\',
    '  --rewards-reviewed \\',
    '  --feel-reviewed \\',
    '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
    '  --require-artifacts \\',
    `  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: ${LAUNCH_READINESS_FILE}" \\`,
    '  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
    '  --json',
    '```',
    '',
  );

  return `${lines.join('\n')}\n`;
}

function manualPlanBlock(label, sourceLines = []) {
  const content = sourceLines.filter(line => line.trim());
  if (!content.length) return [`**${label}**`, '', '- (not specified)', ''];
  return [
    `**${label}**`,
    '',
    ...content.map(line => line.trim()),
    '',
  ];
}

export async function collectManualE2eEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const planCases = await readHappyPathCases(args.plan);
  const artifactManifest = await readArtifactManifest(args.artifactManifest, args.plan, planCases);
  let checklistFile = '';
  let operatorChecklistResult = null;
  if (args.operatorChecklist) {
    checklistFile = path.resolve(args.operatorChecklist);
    await mkdir(path.dirname(checklistFile), { recursive: true });
    operatorChecklistResult = await writeOperatorChecklist(checklistFile, markdownChecklist({
      planFile: args.plan,
      artifactManifest,
      planCases,
      operator: args.operator,
      url: args.url,
      browser: args.browser,
      date: checklistDate(checklistFile),
    }));
  }
  const evidenceRequested = args.report || args.allPass || args.cases.size > 0
    || args.animationReviewed || args.rewardsReviewed || args.feelReviewed
    || args.artifactDir || args.requireArtifacts || args.notes;
  if (args.operatorChecklist && !evidenceRequested) {
    return {
      ok: artifactManifest.ok,
      mode: 'operator-checklist',
      createdAt: new Date().toISOString(),
      plan: args.plan,
      artifactManifest,
      requiredHappyPaths: planCases.length,
      readinessReviewMatrix: READINESS_REVIEW_MATRIX,
      operatorChecklist: checklistFile,
      operatorChecklistResult,
      errors: artifactManifest.errors,
    };
  }
  const planIds = new Set(planCases.map(c => c.id));
  const caseStatuses = new Map(args.cases);
  if (args.allPass) {
    for (const item of planCases) caseStatuses.set(item.id, 'pass');
  }

  const cases = planCases.map(item => ({
    id: item.id,
    title: item.title,
    status: caseStatuses.get(item.id) || 'missing',
  }));
  const unknownCaseIds = [...caseStatuses.keys()].filter(id => !planIds.has(id));
  const invalidStatuses = cases.filter(item => !['pass', 'fail', 'missing'].includes(item.status));
  const passed = cases.filter(item => item.status === 'pass');
  const failed = cases.filter(item => item.status === 'fail');
  const missing = cases.filter(item => item.status === 'missing');
  const manualReview = {
    animationReviewed: args.animationReviewed,
    rewardsReviewed: args.rewardsReviewed,
    feelReviewed: args.feelReviewed,
  };
  const publicUrl = classifyManualTestUrl(args.url);
  const artifacts = await collectArtifactState(args.artifactDir, planCases, artifactManifest);
  const launchReadiness = args.requireArtifacts
    ? await launchReadinessState(args.artifactDir, args.url, String(args.browser || '').trim(), planCases, artifacts)
    : null;
  const invalidArtifacts = args.requireArtifacts
    ? cases.filter(item => artifacts[item.id]?.exists === true && artifacts[item.id]?.valid !== true).map(item => item.id)
    : [];
  const missingArtifacts = args.requireArtifacts
    ? cases.filter(item => artifacts[item.id]?.exists !== true).map(item => item.id)
    : [];
  const duplicateArtifacts = args.requireArtifacts
    ? duplicateArtifactGroups(cases, artifacts)
    : [];
  const errors = [
    planCases.length !== 15 ? `expected 15 Happy Path cases in plan, found ${planCases.length}` : '',
    !artifactManifest.ok ? `artifact manifest invalid: ${artifactManifest.errors.join('; ')}` : '',
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    !validUrl(args.url) ? 'missing or invalid --url' : '',
    publicUrl.productionReady !== true ? publicUrl.error : '',
    String(args.browser || '').trim().length < 2 ? 'missing --browser' : '',
    unknownCaseIds.length ? `unknown case ids: ${unknownCaseIds.join(', ')}` : '',
    invalidStatuses.length ? `invalid statuses: ${invalidStatuses.map(i => `${i.id}=${i.status}`).join(', ')}` : '',
    failed.length ? `failed cases: ${failed.map(i => i.id).join(', ')}` : '',
    missing.length ? `missing cases: ${missing.map(i => i.id).join(', ')}` : '',
    !args.animationReviewed ? 'manual animation/visual effects review not confirmed' : '',
    !args.rewardsReviewed ? 'manual reward numbers/items review not confirmed' : '',
    !args.feelReviewed ? 'manual gameplay feel/interaction review not confirmed' : '',
    args.requireArtifacts && !args.artifactDir ? 'missing --artifact-dir' : '',
    missingArtifacts.length ? `missing Happy Path artifacts: ${missingArtifacts.join(', ')}` : '',
    invalidArtifacts.length ? `invalid Happy Path artifacts: ${invalidArtifacts.join(', ')}` : '',
    duplicateArtifacts.length ? `duplicate Happy Path artifacts: ${duplicateArtifacts.map(group => group.join('=')).join(', ')}` : '',
    args.requireArtifacts && !launchReadiness?.ok ? `launch readiness attestation failed: ${launchReadiness?.errors.join('; ')}` : '',
  ].filter(Boolean);

  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [12],
      satisfiedByThisEvidence: ok,
    },
    plan: args.plan,
    artifactManifest,
    operator: String(args.operator || '').trim() || null,
    url: args.url || null,
    publicUrl,
    browser: String(args.browser || '').trim() || null,
    notes: args.notes || '',
    requiredHappyPaths: 15,
    happyPathPassed: passed.length,
    happyPathFailed: failed.length,
    happyPathMissing: missing.length,
    manualReview,
    artifactDir: args.artifactDir || null,
    requireArtifacts: args.requireArtifacts,
    artifactsSatisfied: !args.requireArtifacts || (missingArtifacts.length === 0 && invalidArtifacts.length === 0 && duplicateArtifacts.length === 0),
    launchReadiness,
    readinessReviewMatrix: READINESS_REVIEW_MATRIX,
    artifacts,
    missingArtifacts,
    invalidArtifacts,
    duplicateArtifacts,
    cases,
    errors,
  };
  if (args.operatorChecklist) result.operatorChecklist = checklistFile;
  if (operatorChecklistResult) result.operatorChecklistResult = operatorChecklistResult;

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
    const result = await collectManualE2eEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] manual E2E operator checklist written: ${result.operatorChecklist}`);
    } else if (result.ok) {
      console.log(`[OK] manual E2E evidence: ${result.happyPathPassed}/${result.requiredHappyPaths} Happy Paths passed`);
    } else {
      console.error(`[NO-GO] manual E2E evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
