#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATES = [path.resolve(HELPER_DIR, '../..'), process.cwd()];
const ROOT = ROOT_CANDIDATES.find(candidate => existsSync(path.join(candidate, 'package.json'))) || ROOT_CANDIDATES[0];
const ARTIFACT_DIR = path.join(ROOT, 'docs/prelaunch/manual-e2e-artifacts-2026-06-13');
const READINESS_FILE = path.join(ARTIFACT_DIR, 'manual-e2e-launch-readiness.json');
const SESSION_MANIFEST_FILE = path.join(ARTIFACT_DIR, 'manual-e2e-run-session.json');
const REQUIRED_CASES = [
  {
    "id": "E2E-PP-HP-01",
    "basename": "E2E-PP-HP-01"
  },
  {
    "id": "E2E-PP-HP-02",
    "basename": "E2E-PP-HP-02"
  },
  {
    "id": "E2E-PP-HP-03",
    "basename": "E2E-PP-HP-03"
  },
  {
    "id": "E2E-PP-HP-04",
    "basename": "E2E-PP-HP-04"
  },
  {
    "id": "E2E-PP-HP-05",
    "basename": "E2E-PP-HP-05"
  },
  {
    "id": "E2E-PP-HP-06",
    "basename": "E2E-PP-HP-06"
  },
  {
    "id": "E2E-PP-HP-07",
    "basename": "E2E-PP-HP-07"
  },
  {
    "id": "E2E-PP-HP-08",
    "basename": "E2E-PP-HP-08"
  },
  {
    "id": "E2E-PP-HP-09",
    "basename": "E2E-PP-HP-09"
  },
  {
    "id": "E2E-PP-HP-10",
    "basename": "E2E-PP-HP-10"
  },
  {
    "id": "E2E-PP-HP-11",
    "basename": "E2E-PP-HP-11"
  },
  {
    "id": "E2E-PP-HP-12",
    "basename": "E2E-PP-HP-12"
  },
  {
    "id": "E2E-PP-HP-13",
    "basename": "E2E-PP-HP-13"
  },
  {
    "id": "E2E-PP-HP-14",
    "basename": "E2E-PP-HP-14"
  },
  {
    "id": "E2E-PP-HP-15",
    "basename": "E2E-PP-HP-15"
  }
];
const ARTIFACT_EXTENSIONS = [".png",".jpg",".jpeg",".mp4",".mov"];

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function findArtifact(basename) {
  for (const extension of ARTIFACT_EXTENSIONS) {
    const file = path.join(ARTIFACT_DIR, `${basename}${extension}`);
    if (await exists(file)) return file;
  }
  return null;
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function usableString(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.includes('<')
    && !value.includes('>');
}

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.requiredManualRunMetadata = [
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
readiness.manualRun = readiness.manualRun && typeof readiness.manualRun === 'object'
  ? readiness.manualRun
  : {};
readiness.manualRun.manualRunSessionId = usableString(readiness.manualRun.manualRunSessionId)
  ? readiness.manualRun.manualRunSessionId
  : (usableString(sessionManifest?.manualRunSessionId) ? sessionManifest.manualRunSessionId : '<stable id for this manual Happy Path run>');
readiness.manualRun.testedUrl = usableString(readiness.manualRun.testedUrl)
  ? readiness.manualRun.testedUrl
  : (usableString(sessionManifest?.testedUrl) ? sessionManifest.testedUrl : "https://metal-ways-hunt.loca.lt");
readiness.manualRun.browser = usableString(readiness.manualRun.browser)
  ? readiness.manualRun.browser
  : (usableString(sessionManifest?.browser) ? sessionManifest.browser : "Chrome / MacBook Air");
readiness.manualRun.deviceProfile = usableString(readiness.manualRun.deviceProfile)
  ? readiness.manualRun.deviceProfile
  : (usableString(sessionManifest?.deviceProfile) ? sessionManifest.deviceProfile : '<MacBook Air 1440x800 or reviewed device>');
readiness.manualRun.appCommit = usableString(readiness.manualRun.appCommit)
  ? readiness.manualRun.appCommit
  : (usableString(sessionManifest?.appCommit) ? sessionManifest.appCommit : '<git commit hash of reviewed build>');
readiness.manualRun.accountPool = Array.isArray(readiness.manualRun.accountPool)
  && readiness.manualRun.accountPool.some(usableString)
  ? readiness.manualRun.accountPool
  : (Array.isArray(sessionManifest?.accountPool) && sessionManifest.accountPool.some(usableString) ? sessionManifest.accountPool : ['<QA account labels used in this run>']);
readiness.manualRun.startedAt = readiness.manualRun.startedAt || sessionManifest?.startedAt || null;
readiness.manualRun.completedAt = readiness.manualRun.completedAt || sessionManifest?.completedAt || null;
if (readiness.manualRun.allCasesFromSameRunConfirmed !== true) readiness.manualRun.allCasesFromSameRunConfirmed = false;
if (readiness.manualRun.allArtifactsFromSameRunConfirmed !== true) readiness.manualRun.allArtifactsFromSameRunConfirmed = false;
readiness.caseReviews = readiness.caseReviews && typeof readiness.caseReviews === 'object'
  ? readiness.caseReviews
  : {};
readiness.sha256Binding = {
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  artifactDir: rel(ARTIFACT_DIR),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
};

const bound = [];
const missing = [];
for (const item of REQUIRED_CASES) {
  const file = await findArtifact(item.basename);
  if (!file) {
    missing.push(`${item.basename}{${ARTIFACT_EXTENSIONS.join(',')}}`);
    continue;
  }
  const digest = sha256(await readFile(file));
  const previous = readiness.caseReviews[item.id] && typeof readiness.caseReviews[item.id] === 'object'
    ? readiness.caseReviews[item.id]
    : {};
  readiness.caseReviews[item.id] = {
    passed: previous.passed === true,
    artifactReviewed: previous.artifactReviewed === true,
    artifactSha256: digest,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({ caseId: item.id, file: rel(file), sha256: digest });
}

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-manual-e2e-artifacts',
    artifactDir: rel(ARTIFACT_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

await writeFile(READINESS_FILE, `${JSON.stringify(readiness, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  readinessFile: rel(READINESS_FILE),
  bound,
  next: 'Set manualRun metadata, passed=true, artifactReviewed=true, operatorNote, checks=true, defects=false, and ok=true only after one real human Happy Path review run is complete, then run npm run prelaunch:manual-e2e-evidence.',
}, null, 2));
