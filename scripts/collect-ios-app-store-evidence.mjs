#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_SCREENSHOTS = [1, 2, 3, 4, 5];
const IPHONE_SCREENSHOT_WIDTH = 1290;
const IPHONE_SCREENSHOT_HEIGHT = 2796;
const IPAD_SCREENSHOT_WIDTH = 2064;
const IPAD_SCREENSHOT_HEIGHT = 2752;
const SCREENSHOT_SPECS = {
  iphone: {
    key: 'iphone',
    label: 'iPhone 6.9 inch',
    prefix: 'qwish-screenshot',
    width: IPHONE_SCREENSHOT_WIDTH,
    height: IPHONE_SCREENSHOT_HEIGHT,
    queryDevice: 'iphone',
    reviewKey: 'screenshotReviews',
  },
  ipad: {
    key: 'ipad',
    label: 'iPad 13 inch',
    prefix: 'qwish-ipad-screenshot',
    width: IPAD_SCREENSHOT_WIDTH,
    height: IPAD_SCREENSHOT_HEIGHT,
    queryDevice: 'ipad',
    reviewKey: 'ipadScreenshotReviews',
  },
};
const PRIVACY_LABELS_FILE = path.join(ROOT, 'docs/IOS_APP_PRIVACY_LABELS.json');
const PRIVACY_MANIFEST_FILE = path.join(ROOT, 'ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy');
const APPLE_PRIVACY_DETAILS_URL = 'https://developer.apple.com/app-store/app-privacy-details/';
const REQUIRED_LINKED_PRIVACY_KEYS = ['contactInfo', 'identifiers', 'purchases', 'userContent', 'usageData', 'diagnostics'];
const REQUIRED_NOT_COLLECTED_PRIVACY_KEYS = ['preciseLocation', 'contacts', 'microphone', 'paymentCardCredentials'];
const REQUIRED_PRIVACY_MANIFEST_DATA_TYPES = [
  'NSPrivacyCollectedDataTypeName',
  'NSPrivacyCollectedDataTypeEmailAddress',
  'NSPrivacyCollectedDataTypePhoneNumber',
  'NSPrivacyCollectedDataTypeUserID',
  'NSPrivacyCollectedDataTypePurchaseHistory',
  'NSPrivacyCollectedDataTypeGameplayContent',
  'NSPrivacyCollectedDataTypeCustomerSupport',
  'NSPrivacyCollectedDataTypeOtherUserContent',
  'NSPrivacyCollectedDataTypeProductInteraction',
  'NSPrivacyCollectedDataTypeOtherUsageData',
  'NSPrivacyCollectedDataTypeOtherDiagnosticData',
];
const REQUIRED_SUBMISSION_METADATA = [
  'submissionRunSessionId',
  'backendUrl',
  'appBuild',
  'appCommit',
  'screenshotSet',
  'privacyLabelsVersion',
  'reviewNotesVersion',
  'startedAt',
  'completedAt',
  'appStoreConnectDraftConfirmed',
  'screenshotsFromSameBuildConfirmed',
  'reviewNotesMatchBackendConfirmed',
  'privacyLabelsReviewedForThisSubmission',
];
const CHECKLIST_ITEMS = [
  {
    key: 'icon1024',
    label: '1024 App Icon',
    evidence: 'public/assets/ios/app-icon-1024.png',
    focus: 'Must render 1024x1024, be opaque with no alpha channel, and match Qwish branding.',
  },
  {
    key: 'launchScreen',
    label: 'Launch Screen',
    evidence: 'public/assets/ios/launch-screen.svg',
    focus: 'Must be readable on iPhone launch and avoid web wrapper messaging.',
  },
  {
    key: 'nativeAssetCatalog',
    label: 'Native Xcode asset catalog',
    evidence: 'ios-native/Xcode/QwishApp/Assets.xcassets',
    focus: 'Must be wired into the native Xcode target with AppIcon, AccentColor, and LaunchBackground resources.',
  },
  {
    key: 'screenshots',
    label: 'Five 6.7 inch screenshots',
    evidence: 'docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD/qwish-screenshot-1..5.png',
    focus: 'Five native simulator/device PNGs must have valid signatures, be nonempty, exactly 1290x2796, unique by SHA256, and come from the reviewed native build.',
  },
  {
    key: 'ipadScreenshots',
    label: 'Five 13 inch iPad screenshots',
    evidence: 'docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD/qwish-ipad-screenshot-1..5.png',
    focus: 'Because the native target supports iPad, five native simulator/device PNGs must be nonempty, exactly 2064x2752, unique by SHA256, and bound to the reviewed native build.',
  },
  {
    key: 'privacyLabels',
    label: 'Privacy labels',
    evidence: 'docs/IOS_APP_PRIVACY_LABELS.json + docs/IOS_APP_STORE_SUBMISSION.md',
    focus: 'Must match actual account, contact, purchase, diagnostics, and learning data collection with linked/tracking declarations.',
  },
  {
    key: 'privacyManifest',
    label: 'Bundled privacy manifest',
    evidence: 'ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy',
    focus: 'Must be bundled in the native target and match App Store Connect privacy labels without tracking or undeclared required-reason APIs.',
  },
  {
    key: 'reviewNotes',
    label: 'Review notes',
    evidence: 'docs/IOS_APP_STORE_SUBMISSION.md',
    focus: 'Must include reviewer backend URL, test account, IAP sandbox notes, and core gameplay entry points.',
  },
  {
    key: 'accountDeletion',
    label: 'Account deletion',
    evidence: 'server/routes/routes-account.mjs + ios-native/Sources/QwishUI/QwishNativeScreens.swift',
    focus: 'Must show in-app delete request and cancel path, not only a web page.',
  },
  {
    key: 'minorProtection',
    label: 'Minor protection',
    evidence: 'public/privacy.html + docs/IOS_APP_STORE_SUBMISSION.md',
    focus: 'Must disclose minor protection and recharge limits.',
  },
];

function usage() {
  return `Usage: node scripts/collect-ios-app-store-evidence.mjs [options]

Collects iOS App Store asset/compliance evidence for ios:gate. This verifies
local source assets, native simulator/device screenshots, privacy declarations,
and submission copy. HTML screenshot mockups are rehearsal-only.

Options:
  --operator <name>                 operator name
  --backend-url <url>               reviewer backend URL
  --test-account <text>             reviewer test account note
  --iap-notes <text>                StoreKit sandbox / IAP review note
  --submission-readiness <file>     filled App Store submission readiness JSON
  --generate-screenshots            deprecated; returns NO-GO instead of generating HTML mockups
  --chrome <path>                   deprecated compatibility option
  --screenshot-dir <dir>            screenshot output dir
  --operator-checklist <file>       write a fillable App Store asset checklist
  --report <file>                   write JSON evidence
  --json                            print JSON
  --help                            show this help

Example:
  npm run ios:app-store-evidence -- \\
    --operator "NG" \\
    --backend-url https://qwish.example.com \\
    --test-account "reviewer@example.com / password stored in App Store Connect notes" \\
    --iap-notes "StoreKit sandbox products configured in App Store Connect" \\
    --submission-readiness docs/prelaunch/ios-app-store-review-2026-06-04/ios-app-store-submission-readiness.json \\
    --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-04 \\
    --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-2026-06-04.md \\
    --report docs/prelaunch/ios-app-store-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    testAccount: process.env.PET_PARADISE_IOS_TEST_ACCOUNT || '',
    iapNotes: process.env.PET_PARADISE_IOS_IAP_NOTES || '',
    submissionReadiness: '',
    generateScreenshots: false,
    chrome: process.env.PET_PARADISE_CHROME_PATH || '',
    screenshotDir: 'docs/prelaunch/ios-app-store-screenshots',
    operatorChecklist: '',
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--test-account') args.testAccount = argv[++i];
    else if (arg === '--iap-notes') args.iapNotes = argv[++i];
    else if (arg === '--submission-readiness') args.submissionReadiness = argv[++i];
    else if (arg === '--generate-screenshots') args.generateScreenshots = true;
    else if (arg === '--chrome') args.chrome = argv[++i];
    else if (arg === '--screenshot-dir') args.screenshotDir = argv[++i];
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'backendUrl', 'testAccount', 'iapNotes', 'submissionReadiness', 'chrome', 'screenshotDir', 'operatorChecklist', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.screenshotDir = path.resolve(ROOT, args.screenshotDir);
  if (args.submissionReadiness) args.submissionReadiness = path.resolve(ROOT, args.submissionReadiness);
  if (args.operatorChecklist) args.operatorChecklist = path.resolve(ROOT, args.operatorChecklist);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readText(file) {
  return readFile(file, 'utf8');
}

function markdownTableCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
}

function relativeFromRoot(file) {
  if (!file) return '';
  const relative = path.relative(ROOT, file);
  return relative.startsWith('..') ? file : relative;
}

function dateLabelForChecklist(file) {
  const match = String(file || '').match(/20\d{2}-\d{2}-\d{2}/);
  if (match) return match[0];
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function markdownAppStoreChecklist({ operator, backendUrl, testAccount, iapNotes, screenshotDir, checklistFile }) {
  const dateLabel = dateLabelForChecklist(checklistFile);
  const screenshotDirText = screenshotDir ? relativeFromRoot(screenshotDir) : `docs/prelaunch/ios-app-store-screenshots-${dateLabel}`;
  const submissionReadinessText = `docs/prelaunch/ios-app-store-review-${dateLabel}/ios-app-store-submission-readiness.json`;
  const checklistText = relativeFromRoot(checklistFile) || `docs/prelaunch/ios-app-store-operator-checklist-${dateLabel}.md`;
  const reportText = `docs/prelaunch/ios-app-store-evidence-${dateLabel}.json`;
  const itemRows = CHECKLIST_ITEMS
    .map(item => `| ${[
      markdownTableCell(item.label),
      markdownTableCell(item.evidence.replace('YYYY-MM-DD', dateLabel)),
      markdownTableCell(item.focus),
      '[ ]',
    ].join(' | ')} |`)
    .join('\n');
  const screenshotRows = [
    ...REQUIRED_SCREENSHOTS.map(index => `| iPhone | ${index} | ${screenshotDirText}/qwish-screenshot-${index}.png | 1290x2796 | [ ] |`),
    ...REQUIRED_SCREENSHOTS.map(index => `| iPad | ${index} | ${screenshotDirText}/qwish-ipad-screenshot-${index}.png | 2064x2752 | [ ] |`),
  ].join('\n');

  return `# iOS App Store Asset Operator Checklist (${dateLabel})

> This checklist is operator guidance only. It is not launch evidence until the assets, screenshots, legal copy, and review notes below exist and \`npm run ios:app-store-evidence\` returns GO.

## Run Metadata

- Operator: ${operator ? markdownTableCell(operator) : '<fill before run>'}
- Reviewer backend URL: ${backendUrl ? markdownTableCell(backendUrl) : '<production or staging backend URL>'}
- Test account note: ${testAccount ? markdownTableCell(testAccount) : '<App Store Connect reviewer account note>'}
- IAP notes: ${iapNotes ? markdownTableCell(iapNotes) : '<StoreKit sandbox notes>'}
- Screenshot directory: \`${screenshotDirText}\`
- Submission readiness: \`${submissionReadinessText}\`

## Required Assets And Compliance

| Item | Evidence | Review focus | Done |
| --- | --- | --- | --- |
${itemRows}

## Required Screenshots

| Device | Screenshot | Expected path | Required size | Done |
| --- | --- | --- | --- | --- |
${screenshotRows}

## Operator Steps

- [ ] Confirm \`public/assets/ios/app-icon-1024.png\` is an opaque, original 1024x1024 icon with no baked corner mask.
- [ ] Confirm \`public/assets/ios/launch-screen.svg\` is readable and brand-correct.
- [ ] Capture or replace the 5 iPhone App Store screenshots from the reviewed native Xcode build as 1290x2796 PNG files with valid signatures.
- [ ] Capture or replace the 5 iPad App Store screenshots from the same reviewed native Xcode build as 2064x2752 PNG files because the native target supports iPad.
- [ ] Do not use \`public/assets/ios/screenshot-templates.html\` or browser mockups as final App Store screenshots.
- [ ] Reject text placeholders, empty files, tiny images, cropped images, fake PNG filenames, or duplicate screenshot content before submission.
- [ ] Remove all legal placeholders from \`public/privacy.html\`, \`public/terms.html\`, and \`docs/IOS_APP_STORE_SUBMISSION.md\`.
- [ ] Fill App Privacy Labels from \`${relativeFromRoot(PRIVACY_LABELS_FILE)}\`, using Apple's App Privacy Details reference: ${APPLE_PRIVACY_DETAILS_URL}.
- [ ] Validate \`${relativeFromRoot(PRIVACY_MANIFEST_FILE)}\` and confirm the Xcode target bundles it as \`PrivacyInfo.xcprivacy\`.
- [ ] Confirm linked-to-user data covers contact info, identifiers, purchases, user content, usage data, and diagnostics; confirm tracking remains false.
- [ ] Add reviewer backend URL, test account, StoreKit sandbox notes, and core gameplay entry points to Review Notes.
- [ ] Fill \`${submissionReadinessText}\` after the App Store Connect draft, screenshots, privacy labels, Review Notes, backend URL, app build, app commit, and start/end timestamps all refer to the same submission run.
- [ ] Set \`submissionRun.appStoreConnectDraftConfirmed=true\`, \`screenshotsFromSameBuildConfirmed=true\`, \`reviewNotesMatchBackendConfirmed=true\`, and \`privacyLabelsReviewedForThisSubmission=true\` only after human review.
- [ ] Bind each \`screenshotReviews.<index>.sha256\` to the actual native iPhone screenshot file with \`shasum -a 256 ${screenshotDirText}/qwish-screenshot-<index>.png\`.
- [ ] Bind each \`ipadScreenshotReviews.<index>.sha256\` to the actual native iPad screenshot file with \`shasum -a 256 ${screenshotDirText}/qwish-ipad-screenshot-<index>.png\`.
- [ ] Confirm account deletion request/cancel is reachable in the native profile screen.
- [ ] Confirm minor protection and recharge-limit disclosures are present.
- [ ] Run the evidence command below and confirm \`ok: true\` before marking checklist items 20, 21, 22, 23, 24, and 25 complete.

## Final Evidence Command

\`\`\`bash
npm run ios:app-store-evidence -- \\
  --operator "<operator>" \\
  --backend-url "<backend URL>" \\
  --test-account "<reviewer test account note>" \\
  --iap-notes "<StoreKit sandbox notes>" \\
  --submission-readiness ${submissionReadinessText} \\
  --screenshot-dir ${screenshotDirText} \\
  --operator-checklist ${checklistText} \\
  --report ${reportText} \\
  --json
\`\`\`

## Gate Command

\`\`\`bash
npm run ios:gate -- \\
  --app-store-evidence ${reportText} \\
  --json
\`\`\`
`;
}

async function writeOperatorChecklist(args) {
  await mkdir(path.dirname(args.operatorChecklist), { recursive: true });
  await writeFile(args.operatorChecklist, markdownAppStoreChecklist({
    operator: args.operator,
    backendUrl: args.backendUrl,
    testAccount: args.testAccount,
    iapNotes: args.iapNotes,
    screenshotDir: args.screenshotDir,
    checklistFile: args.operatorChecklist,
  }));
  return {
    ok: true,
    mode: 'operator-checklist',
    createdAt: new Date().toISOString(),
    operatorChecklist: args.operatorChecklist,
    requiredScreenshots: REQUIRED_SCREENSHOTS.length * 2,
    requiredIphoneScreenshots: REQUIRED_SCREENSHOTS.length,
    requiredIpadScreenshots: REQUIRED_SCREENSHOTS.length,
    requiredItems: CHECKLIST_ITEMS.map(item => item.key),
  };
}

async function readJsonIfExists(file) {
  if (!await exists(file)) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

function arrayOfStrings(value) {
  return Array.isArray(value) ? value.map(item => String(item)).filter(Boolean) : [];
}

function privacyLabelsState({ submissionDoc }) {
  return readJsonIfExists(PRIVACY_LABELS_FILE).then(labels => {
    const base = {
      file: PRIVACY_LABELS_FILE,
      present: Boolean(labels),
      ok: false,
      version: labels?.version || null,
      appleSourceUrl: labels?.appleSourceUrl || null,
      tracking: labels?.tracking ?? null,
      privacyManifestFile: labels?.privacyManifestFile || null,
      privacyManifestDataTypes: arrayOfStrings(labels?.privacyManifestDataTypes),
      dataLinkedToUser: [],
      dataNotCollected: [],
      requiredLinkedKeys: REQUIRED_LINKED_PRIVACY_KEYS,
      requiredNotCollectedKeys: REQUIRED_NOT_COLLECTED_PRIVACY_KEYS,
      errors: [],
    };
    if (!labels) return { ...base, errors: ['missing iOS App Privacy Labels matrix'] };

    const linked = Array.isArray(labels.dataLinkedToUser) ? labels.dataLinkedToUser : [];
    const notCollected = Array.isArray(labels.dataNotCollected) ? labels.dataNotCollected : [];
    const linkedByKey = new Map(linked.map(item => [String(item?.key || ''), item]));
    const notCollectedByKey = new Map(notCollected.map(item => [String(item?.key || ''), item]));
    const missingLinked = REQUIRED_LINKED_PRIVACY_KEYS.filter(key => !linkedByKey.has(key));
    const missingNotCollected = REQUIRED_NOT_COLLECTED_PRIVACY_KEYS.filter(key => !notCollectedByKey.has(key));
    const manifestDataTypes = arrayOfStrings(labels.privacyManifestDataTypes);
    const missingManifestDataTypes = REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.filter(type => !manifestDataTypes.includes(type));
    const itemErrors = [];

    for (const key of REQUIRED_LINKED_PRIVACY_KEYS) {
      const item = linkedByKey.get(key);
      if (!item) continue;
      const purposes = arrayOfStrings(item.purposes);
      const examples = arrayOfStrings(item.examples);
      const sourceEvidence = arrayOfStrings(item.sourceEvidence);
      if (item.collected !== true) itemErrors.push(`${key}: collected must be true`);
      if (item.linkedToUser !== true) itemErrors.push(`${key}: linkedToUser must be true`);
      if (item.tracking !== false) itemErrors.push(`${key}: tracking must be false`);
      if (!String(item.appleDataType || '').trim()) itemErrors.push(`${key}: appleDataType is required`);
      if (purposes.length === 0) itemErrors.push(`${key}: purposes are required`);
      if (examples.length === 0) itemErrors.push(`${key}: examples are required`);
      if (sourceEvidence.length === 0) itemErrors.push(`${key}: sourceEvidence is required`);
      if (String(item.operatorNote || '').trim().length < 12) itemErrors.push(`${key}: operatorNote must describe the launch use`);
      if (!new RegExp(item.appleDataType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(submissionDoc)) {
        itemErrors.push(`${key}: submission doc must mention ${item.appleDataType}`);
      }
    }

    for (const key of REQUIRED_NOT_COLLECTED_PRIVACY_KEYS) {
      const item = notCollectedByKey.get(key);
      if (!item) continue;
      if (item.collected !== false) itemErrors.push(`${key}: collected must be false`);
      if (!String(item.appleDataType || '').trim()) itemErrors.push(`${key}: appleDataType is required`);
      if (String(item.operatorNote || '').trim().length < 12) itemErrors.push(`${key}: operatorNote must describe why it is not collected`);
    }

    const errors = [
      Number(labels.version) >= 1 ? '' : 'privacy labels version must be >= 1',
      String(labels.appleSourceUrl || '') === APPLE_PRIVACY_DETAILS_URL ? '' : 'privacy labels must cite Apple App Privacy Details URL',
      labels.tracking === false ? '' : 'privacy labels tracking must be false',
      labels.privacyManifestFile === 'ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy'
        ? ''
        : 'privacy labels must reference the bundled PrivacyInfo.xcprivacy file',
      missingManifestDataTypes.length ? `privacy labels missing manifest data type mappings: ${missingManifestDataTypes.join(', ')}` : '',
      missingLinked.length ? `privacy labels missing linked-to-user keys: ${missingLinked.join(', ')}` : '',
      missingNotCollected.length ? `privacy labels missing not-collected keys: ${missingNotCollected.join(', ')}` : '',
      ...itemErrors,
    ].filter(Boolean);

    return {
      ...base,
      ok: errors.length === 0,
      version: labels.version,
      appleSourceUrl: labels.appleSourceUrl,
      tracking: labels.tracking,
      privacyManifestFile: labels.privacyManifestFile,
      privacyManifestDataTypes: manifestDataTypes,
      lastReviewedAt: labels.lastReviewedAt || null,
      dataLinkedToUser: linked,
      dataNotCollected: notCollected,
      errors,
    };
  });
}

async function privacyManifestState() {
  const projectFile = path.join(ROOT, 'ios-native/QwishNative.xcodeproj/project.pbxproj');
  const [manifest, project] = await Promise.all([
    readText(PRIVACY_MANIFEST_FILE).catch(() => ''),
    readText(projectFile).catch(() => ''),
  ]);
  const present = Boolean(manifest.trim());
  const projectFileReference = /PrivacyInfo\.xcprivacy/.test(project);
  const projectResourcesPhase = /PrivacyInfo\.xcprivacy in Resources/.test(project);
  const declaresNoTracking = /<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(manifest);
  const trackingDomainsEmpty = /<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/.test(manifest);
  const accessedApiTypesEmpty = /<key>NSPrivacyAccessedAPITypes<\/key>\s*<array\/>/.test(manifest);
  const missingDataTypes = REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.filter(type => !manifest.includes(`<string>${type}</string>`));
  const linkedDeclarationCount = [...manifest.matchAll(/<key>NSPrivacyCollectedDataTypeLinked<\/key>\s*<true\/>/g)].length;
  const noTrackingDeclarationCount = [...manifest.matchAll(/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/g)].length;
  const errors = [
    present ? '' : 'missing PrivacyInfo.xcprivacy',
    projectFileReference ? '' : 'Xcode project must reference PrivacyInfo.xcprivacy',
    projectResourcesPhase ? '' : 'Xcode target resources phase must include PrivacyInfo.xcprivacy',
    declaresNoTracking ? '' : 'privacy manifest must declare NSPrivacyTracking=false',
    trackingDomainsEmpty ? '' : 'privacy manifest tracking domains must be empty',
    accessedApiTypesEmpty ? '' : 'privacy manifest required-reason API list must be present and empty for the current native source audit',
    missingDataTypes.length ? `privacy manifest missing collected data types: ${missingDataTypes.join(', ')}` : '',
    linkedDeclarationCount === REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.length
      ? ''
      : `privacy manifest must link all ${REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.length} collected data types to the account`,
    noTrackingDeclarationCount === REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.length
      ? ''
      : `privacy manifest must mark all ${REQUIRED_PRIVACY_MANIFEST_DATA_TYPES.length} collected data types as not used for tracking`,
  ].filter(Boolean);

  return {
    ok: errors.length === 0,
    file: PRIVACY_MANIFEST_FILE,
    projectFile,
    present,
    projectFileReference,
    projectResourcesPhase,
    declaresNoTracking,
    trackingDomainsEmpty,
    accessedApiTypesEmpty,
    requiredDataTypes: REQUIRED_PRIVACY_MANIFEST_DATA_TYPES,
    missingDataTypes,
    linkedDeclarationCount,
    noTrackingDeclarationCount,
    errors,
  };
}

function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function parseIpv4(hostname) {
  const parts = String(hostname || '').split('.');
  if (parts.length !== 4) return null;
  const numbers = parts.map(part => Number(part));
  if (numbers.some((part, index) => !Number.isInteger(part) || part < 0 || part > 255 || String(part) !== parts[index])) {
    return null;
  }
  return numbers;
}

function isPrivateOrReservedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.lan')) return true;
  if (host.endsWith('.test') || host.endsWith('.example') || host.endsWith('.invalid')) return true;
  if (host === 'example.com' || host.endsWith('.example.com')) return true;
  if (host === 'example.net' || host.endsWith('.example.net')) return true;
  if (host === 'example.org' || host.endsWith('.example.org')) return true;
  if (!host.includes('.') && !host.includes(':')) return true;

  const ipv4 = parseIpv4(host);
  if (ipv4) {
    const [a, b, c] = ipv4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
  }

  const ipv6 = host.toLowerCase();
  if (ipv6 === '::' || ipv6 === '::1') return true;
  if (ipv6.startsWith('fc') || ipv6.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(ipv6)) return true;
  return false;
}

function reviewerBackendState(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const temporaryTunnel = [
      /\.loca\.lt$/,
      /\.localtunnel\.me$/,
      /\.ngrok-free\.app$/,
      /\.ngrok\.io$/,
      /\.trycloudflare\.com$/,
    ].some(pattern => pattern.test(hostname));
    const privateOrReserved = isPrivateOrReservedHost(hostname);
    const https = url.protocol === 'https:';
    const ok = https && !temporaryTunnel && !privateOrReserved;
    return {
      ok,
      url: value || null,
      hostname,
      https,
      temporaryTunnel,
      privateOrReserved,
      error: ok ? null : [
        https ? '' : 'reviewer backend must use HTTPS',
        temporaryTunnel ? 'temporary tunnel backends are rehearsal-only' : '',
        privateOrReserved ? 'private/local/reserved reviewer backend hosts are not App Store review evidence' : '',
      ].filter(Boolean).join('; '),
    };
  } catch {
    return {
      ok: false,
      url: value || null,
      hostname: null,
      https: false,
      temporaryTunnel: false,
      privateOrReserved: false,
      error: 'missing or invalid reviewer backend URL',
    };
  }
}

function hasPlaceholder(text) {
  return /\[NG 待填|待填|qwish\.example\.com|xxICP备|admin 邮箱占位/.test(text);
}

function execFilePromise(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function imageDimensions(file) {
  try {
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'hasAlpha', file]);
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    const alphaValue = stdout.match(/hasAlpha:\s*(yes|no)/i)?.[1]?.toLowerCase();
    const hasAlpha = alphaValue === 'yes' ? true : (alphaValue === 'no' ? false : null);
    return { width, height, hasAlpha, ok: width > 0 && height > 0 };
  } catch {
    return { width: 0, height: 0, hasAlpha: null, ok: false };
  }
}

async function readFileHeader(file, byteLength = 16) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, byteLength, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function sha256File(file) {
  const buffer = await readFile(file);
  return createHash('sha256').update(buffer).digest('hex');
}

function hasPngSignature(header) {
  return header.length >= 8
    && header[0] === 0x89
    && header[1] === 0x50
    && header[2] === 0x4e
    && header[3] === 0x47
    && header[4] === 0x0d
    && header[5] === 0x0a
    && header[6] === 0x1a
    && header[7] === 0x0a;
}

function expectedAssetIconPixels(image) {
  const size = String(image?.size || '').split('x').map(part => Number(part));
  const scale = Number(String(image?.scale || '').replace('x', ''));
  if (size.length !== 2 || size.some(value => !Number.isFinite(value)) || !Number.isFinite(scale)) return null;
  return {
    width: Math.round(size[0] * scale),
    height: Math.round(size[1] * scale),
  };
}

async function nativeAssetCatalogState() {
  const projectFile = path.join(ROOT, 'ios-native/QwishNative.xcodeproj/project.pbxproj');
  const infoPlistFile = path.join(ROOT, 'ios-native/Xcode/QwishApp/Info.plist');
  const catalogDir = path.join(ROOT, 'ios-native/Xcode/QwishApp/Assets.xcassets');
  const appIconDir = path.join(catalogDir, 'AppIcon.appiconset');
  const appIconContentsFile = path.join(appIconDir, 'Contents.json');
  const accentColorFile = path.join(catalogDir, 'AccentColor.colorset/Contents.json');
  const launchBackgroundFile = path.join(catalogDir, 'LaunchBackground.colorset/Contents.json');
  const base = {
    ok: false,
    projectFile,
    infoPlistFile,
    catalogDir,
    appIconContentsFile,
    accentColorFile,
    launchBackgroundFile,
    projectResourcesPhase: false,
    projectAppIconSetting: false,
    projectAccentColorSetting: false,
    infoLaunchBackground: false,
    appIconImages: [],
    missingIconFiles: [],
    invalidIconFiles: [],
    requiredImages: {
      iosMarketing1024: false,
      iphone60pt3x: false,
      ipad83_5pt2x: false,
    },
    accentColorOk: false,
    launchBackgroundOk: false,
    errors: [],
  };

  try {
    const [project, infoPlist, appIconContents, accentColor, launchBackground] = await Promise.all([
      readText(projectFile).catch(() => ''),
      readText(infoPlistFile).catch(() => ''),
      readJsonIfExists(appIconContentsFile),
      readJsonIfExists(accentColorFile),
      readJsonIfExists(launchBackgroundFile),
    ]);
    const images = Array.isArray(appIconContents?.images) ? appIconContents.images : [];
    const appIconImages = [];
    const missingIconFiles = [];
    const invalidIconFiles = [];
    const seenFiles = new Map();

    for (const image of images) {
      const filename = String(image?.filename || '').trim();
      if (!filename) continue;
      const expectedPixels = expectedAssetIconPixels(image);
      const file = path.join(appIconDir, filename);
      const record = {
        filename,
        file,
        idiom: image.idiom || null,
        size: image.size || null,
        scale: image.scale || null,
        expectedWidth: expectedPixels?.width || 0,
        expectedHeight: expectedPixels?.height || 0,
        present: false,
        bytes: 0,
        validSignature: false,
        width: 0,
        height: 0,
        hasAlpha: null,
        dimensionsOk: false,
        ok: false,
        error: null,
      };

      if (!seenFiles.has(filename)) {
        if (!await exists(file)) {
          missingIconFiles.push(filename);
          seenFiles.set(filename, {
            present: false,
            bytes: 0,
            validSignature: false,
            width: 0,
            height: 0,
            hasAlpha: null,
            error: 'missing AppIcon PNG',
          });
        } else {
          const fileStat = await stat(file);
          const header = await readFileHeader(file);
          const validSignature = hasPngSignature(header);
          const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
          seenFiles.set(filename, {
            present: true,
            bytes: fileStat.size,
            validSignature,
            width: dimensions.width,
            height: dimensions.height,
            hasAlpha: dimensions.hasAlpha,
            error: validSignature ? null : 'invalid PNG signature',
          });
        }
      }

      const fileState = seenFiles.get(filename);
      const dimensionsOk = expectedPixels
        ? fileState.width === expectedPixels.width && fileState.height === expectedPixels.height
        : false;
      const error = fileState.error
        || (fileState.hasAlpha === true ? 'AppIcon PNG must not contain an alpha channel' : null)
        || (fileState.hasAlpha === null ? 'AppIcon PNG alpha state could not be verified' : null)
        || (dimensionsOk
          ? null
          : `expected ${expectedPixels?.width || 0}x${expectedPixels?.height || 0}, got ${fileState.width}x${fileState.height}`);
      Object.assign(record, {
        ...fileState,
        dimensionsOk,
        ok: fileState.bytes > 0 && fileState.validSignature && fileState.hasAlpha === false && dimensionsOk,
        error,
      });
      if (!record.ok) invalidIconFiles.push({ filename, error: record.error });
      appIconImages.push(record);
    }

    const requiredImages = {
      iosMarketing1024: images.some(item => item?.idiom === 'ios-marketing'
        && item?.size === '1024x1024'
        && item?.scale === '1x'
        && item?.filename === 'qwish-app-icon-1024.png'),
      iphone60pt3x: images.some(item => item?.idiom === 'iphone'
        && item?.size === '60x60'
        && item?.scale === '3x'),
      ipad83_5pt2x: images.some(item => item?.idiom === 'ipad'
        && item?.size === '83.5x83.5'
        && item?.scale === '2x'),
    };
    const accentColorOk = Array.isArray(accentColor?.colors)
      && accentColor.colors.some(item => item?.idiom === 'universal' && item?.color?.['color-space'] === 'srgb');
    const launchBackgroundOk = Array.isArray(launchBackground?.colors)
      && launchBackground.colors.some(item => item?.idiom === 'universal' && item?.color?.['color-space'] === 'srgb');
    const projectResourcesPhase = /Assets\.xcassets in Resources/.test(project);
    const projectAppIconSetting = /ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon/.test(project);
    const projectAccentColorSetting = /ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor/.test(project);
    const infoLaunchBackground = /<key>UILaunchScreen<\/key>/.test(infoPlist)
      && /<string>LaunchBackground<\/string>/.test(infoPlist);
    const errors = [
      projectResourcesPhase ? '' : 'Xcode target resources phase must include Assets.xcassets',
      projectAppIconSetting ? '' : 'Xcode build settings must set AppIcon',
      projectAccentColorSetting ? '' : 'Xcode build settings must set AccentColor',
      infoLaunchBackground ? '' : 'Info.plist launch screen must reference LaunchBackground',
      appIconImages.length >= 18 ? '' : 'AppIcon catalog must contain at least 18 iOS image entries',
      requiredImages.iosMarketing1024 ? '' : 'AppIcon catalog must include 1024x1024 ios-marketing icon',
      requiredImages.iphone60pt3x ? '' : 'AppIcon catalog must include iPhone 60pt @3x icon',
      requiredImages.ipad83_5pt2x ? '' : 'AppIcon catalog must include iPad 83.5pt @2x icon',
      missingIconFiles.length ? `missing AppIcon PNGs: ${missingIconFiles.join(', ')}` : '',
      invalidIconFiles.length ? `invalid AppIcon PNGs: ${invalidIconFiles.map(item => `${item.filename} (${item.error})`).join(', ')}` : '',
      accentColorOk ? '' : 'AccentColor colorset must contain a universal sRGB color',
      launchBackgroundOk ? '' : 'LaunchBackground colorset must contain a universal sRGB color',
    ].filter(Boolean);

    return {
      ...base,
      ok: errors.length === 0,
      projectResourcesPhase,
      projectAppIconSetting,
      projectAccentColorSetting,
      infoLaunchBackground,
      appIconImages,
      missingIconFiles,
      invalidIconFiles,
      requiredImages,
      accentColorOk,
      launchBackgroundOk,
      errors,
    };
  } catch (err) {
    return {
      ...base,
      errors: [err?.message || String(err)],
    };
  }
}

async function screenshotStatus(screenshotDir, spec = SCREENSHOT_SPECS.iphone) {
  const screenshots = [];
  for (const index of REQUIRED_SCREENSHOTS) {
    const file = path.join(screenshotDir, `${spec.prefix}-${index}.png`);
    const fileState = await screenshotFileState(file, spec);
    screenshots.push({
      index,
      device: spec.key,
      label: spec.label,
      file,
      ...fileState,
    });
  }
  return screenshots;
}

async function screenshotFileState(file, spec = SCREENSHOT_SPECS.iphone) {
  if (!await exists(file)) {
    return {
      present: false,
      bytes: 0,
      sha256: null,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: null,
    };
  }

  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return {
        present: true,
        bytes: 0,
        sha256: null,
        validSignature: false,
        width: 0,
        height: 0,
        dimensionsOk: false,
        ok: false,
        error: 'screenshot path is not a file',
      };
    }

    const header = await readFileHeader(file);
    const validSignature = hasPngSignature(header);
    const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = dimensions.width === spec.width && dimensions.height === spec.height;
    const ok = fileStat.size > 0 && validSignature && dimensionsOk;
    const sha256 = ok ? await sha256File(file) : null;
    const error = !validSignature
      ? 'invalid PNG signature'
      : !dimensionsOk
        ? `expected ${spec.width}x${spec.height}, got ${dimensions.width}x${dimensions.height}`
        : null;
    return {
      present: true,
      bytes: fileStat.size,
      sha256,
      validSignature,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      ok,
      error,
    };
  } catch (err) {
    return {
      present: true,
      bytes: 0,
      sha256: null,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: err?.message || String(err),
    };
  }
}

function screenshotContentUniqueness(screenshots) {
  const seenSha256 = new Map();
  const duplicates = [];
  for (const screenshot of screenshots) {
    if (!screenshot.ok || !screenshot.sha256) continue;
    const current = {
      device: screenshot.device,
      index: screenshot.index,
      file: relativeFromRoot(screenshot.file),
      sha256: screenshot.sha256,
    };
    if (seenSha256.has(screenshot.sha256)) {
      duplicates.push({
        ...current,
        duplicateOf: seenSha256.get(screenshot.sha256),
      });
    } else {
      seenSha256.set(screenshot.sha256, current);
    }
  }
  return {
    ok: duplicates.length === 0,
    duplicates,
    checkedFiles: screenshots.filter(item => item.ok && item.sha256).length,
  };
}

function reviewNotesReady({ backendUrl, testAccount, iapNotes, submissionDoc }) {
  return reviewerBackendState(backendUrl).ok
    && String(testAccount || '').trim().length >= 12
    && String(iapNotes || '').trim().length >= 12
    && /Review Notes/.test(submissionDoc)
    && !/REPLACE BEFORE SUBMISSION/.test(submissionDoc);
}

function looksLikePlaceholder(value) {
  return /<|>|todo|tbd|待填|placeholder|example|sample|fill/i.test(String(value ?? ''));
}

function normalizePathForComparison(value) {
  if (!value) return '';
  const stringValue = String(value);
  const resolved = path.isAbsolute(stringValue) ? stringValue : path.resolve(ROOT, stringValue);
  return path.normalize(resolved);
}

function requireMetadataList(payload, key, required, errors) {
  const declared = Array.isArray(payload?.[key]) ? payload[key].map(item => String(item)) : [];
  const missing = required.filter(item => !declared.includes(item));
  if (missing.length) errors.push(`${key} missing: ${missing.join(', ')}`);
}

async function submissionReadinessState({
  file,
  backendUrl,
  reviewerBackend,
  screenshotDir,
  screenshots,
  ipadScreenshots,
  privacyLabels,
}) {
  const base = {
    file: file || null,
    present: false,
    ok: false,
    requiredSubmissionMetadata: REQUIRED_SUBMISSION_METADATA,
    submissionRun: null,
    screenshotReviews: {},
    ipadScreenshotReviews: {},
    errors: [],
  };
  if (!file) return { ...base, errors: ['missing --submission-readiness'] };
  const payload = await readJsonIfExists(file);
  if (!payload) return { ...base, errors: ['missing App Store submission readiness JSON'] };

  const errors = [];
  const run = payload.submissionRun || {};
  requireMetadataList(payload, 'requiredSubmissionMetadata', REQUIRED_SUBMISSION_METADATA, errors);
  if (payload.ok !== true) errors.push('submission readiness ok must be true');
  if (payload.template === true || payload.notLaunchEvidence === true) errors.push('submission readiness template must be filled by a human');
  if (payload.kind !== 'ios-app-store-submission-readiness') errors.push('submission readiness kind must be ios-app-store-submission-readiness');
  const reviewedAt = String(payload.reviewedAt || '').trim();
  if (!reviewedAt || !Number.isFinite(Date.parse(reviewedAt))) {
    errors.push('submission readiness reviewedAt must be an ISO timestamp');
  }
  if (String(run.submissionRunSessionId || '').trim().length < 8 || looksLikePlaceholder(run.submissionRunSessionId)) {
    errors.push('submissionRun.submissionRunSessionId must be a real stable id');
  }
  if (String(run.backendUrl || '') !== String(backendUrl || '') || !reviewerBackend.ok) {
    errors.push('submissionRun.backendUrl must match the reviewer backend URL and be final public HTTPS');
  }
  if (String(run.appBuild || '').trim().length < 2 || looksLikePlaceholder(run.appBuild)) {
    errors.push('submissionRun.appBuild must be the reviewed native build');
  }
  if (!/^[a-f0-9]{7,40}$/i.test(String(run.appCommit || '')) || looksLikePlaceholder(run.appCommit)) {
    errors.push('submissionRun.appCommit must be a git commit hash');
  }
  if (normalizePathForComparison(run.screenshotSet) !== normalizePathForComparison(screenshotDir)) {
    errors.push('submissionRun.screenshotSet must match --screenshot-dir');
  }
  if (Number(run.privacyLabelsVersion) !== Number(privacyLabels.version)) {
    errors.push('submissionRun.privacyLabelsVersion must match docs/IOS_APP_PRIVACY_LABELS.json');
  }
  if (String(run.reviewNotesVersion || '').trim().length < 4 || looksLikePlaceholder(run.reviewNotesVersion)) {
    errors.push('submissionRun.reviewNotesVersion must identify the reviewed App Store submission notes');
  }
  const startedAt = String(run.startedAt || '').trim();
  const completedAt = String(run.completedAt || '').trim();
  const startedMs = Date.parse(startedAt);
  const completedMs = Date.parse(completedAt);
  if (!startedAt || !Number.isFinite(startedMs)) {
    errors.push('submissionRun.startedAt must be an ISO timestamp');
  }
  if (!completedAt || !Number.isFinite(completedMs)) {
    errors.push('submissionRun.completedAt must be an ISO timestamp');
  }
  if (Number.isFinite(startedMs) && Number.isFinite(completedMs) && completedMs <= startedMs) {
    errors.push('submissionRun.completedAt must be after submissionRun.startedAt');
  }
  for (const key of [
    'appStoreConnectDraftConfirmed',
    'screenshotsFromSameBuildConfirmed',
    'reviewNotesMatchBackendConfirmed',
    'privacyLabelsReviewedForThisSubmission',
  ]) {
    if (run[key] !== true) errors.push(`submissionRun.${key} must be true`);
  }

  const screenshotReviews = payload.screenshotReviews || {};
  const ipadScreenshotReviews = payload.ipadScreenshotReviews || {};
  for (const screenshot of screenshots) {
    const review = screenshotReviews[String(screenshot.index)] || screenshotReviews[screenshot.index] || {};
    if (review.reviewed !== true) errors.push(`screenshotReviews.${screenshot.index}.reviewed must be true`);
    if (String(review.operatorNote || '').trim().length < 12 || looksLikePlaceholder(review.operatorNote)) {
      errors.push(`screenshotReviews.${screenshot.index}.operatorNote must describe the reviewed screenshot`);
    }
    if (!screenshot.ok) {
      errors.push(`screenshotReviews.${screenshot.index} cannot pass because the screenshot file is invalid`);
    } else {
      const actualSha = screenshot.sha256 || await sha256File(screenshot.file);
      if (String(review.sha256 || '').toLowerCase() !== actualSha) {
        errors.push(`screenshotReviews.${screenshot.index}.sha256 must match qwish-screenshot-${screenshot.index}.png`);
      }
    }
  }
  for (const screenshot of ipadScreenshots) {
    const review = ipadScreenshotReviews[String(screenshot.index)] || ipadScreenshotReviews[screenshot.index] || {};
    if (review.reviewed !== true) errors.push(`ipadScreenshotReviews.${screenshot.index}.reviewed must be true`);
    if (String(review.operatorNote || '').trim().length < 12 || looksLikePlaceholder(review.operatorNote)) {
      errors.push(`ipadScreenshotReviews.${screenshot.index}.operatorNote must describe the reviewed iPad screenshot`);
    }
    if (!screenshot.ok) {
      errors.push(`ipadScreenshotReviews.${screenshot.index} cannot pass because the iPad screenshot file is invalid`);
    } else {
      const actualSha = screenshot.sha256 || await sha256File(screenshot.file);
      if (String(review.sha256 || '').toLowerCase() !== actualSha) {
        errors.push(`ipadScreenshotReviews.${screenshot.index}.sha256 must match qwish-ipad-screenshot-${screenshot.index}.png`);
      }
    }
  }

  return {
    ...base,
    present: true,
    ok: errors.length === 0,
    requiredSubmissionMetadata: payload.requiredSubmissionMetadata || [],
    submissionRun: run,
    screenshotReviews,
    ipadScreenshotReviews,
    errors,
  };
}

export async function collectIosAppStoreEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  if (args.operatorChecklist && !args.report) return writeOperatorChecklist(args);
  let operatorChecklist = null;
  if (args.operatorChecklist) {
    const checklistResult = await writeOperatorChecklist(args);
    operatorChecklist = checklistResult.operatorChecklist;
  }

  const iconPath = path.join(ROOT, 'public/assets/ios/app-icon-1024.png');
  const launchPath = path.join(ROOT, 'public/assets/ios/launch-screen.svg');
  const templatePath = path.join(ROOT, 'public/assets/ios/screenshot-templates.html');
  const privacyPath = path.join(ROOT, 'public/privacy.html');
  const termsPath = path.join(ROOT, 'public/terms.html');
  const submissionPath = path.join(ROOT, 'docs/IOS_APP_STORE_SUBMISSION.md');
  const routePath = path.join(ROOT, 'server/routes/routes-account.mjs');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');

  const generation = { requested: args.generateScreenshots, rehearsalOnly: true, chrome: null, generated: [], error: null };
  if (args.generateScreenshots) {
    generation.error = '--generate-screenshots is disabled for launch evidence; capture the native Xcode app with simulator/device tooling';
  }

  const [
    iconExists,
    launchExists,
    templateExists,
    privacyExists,
    termsExists,
    submissionExists,
    routeText,
    uiText,
  ] = await Promise.all([
    exists(iconPath),
    exists(launchPath),
    exists(templatePath),
    exists(privacyPath),
    exists(termsPath),
    exists(submissionPath),
    readText(routePath).catch(() => ''),
    readText(uiPath).catch(() => ''),
  ]);
  const [privacyText, termsText, submissionDoc] = await Promise.all([
    privacyExists ? readText(privacyPath) : '',
    termsExists ? readText(termsPath) : '',
    submissionExists ? readText(submissionPath) : '',
  ]);

  const iconDimensions = iconExists ? await imageDimensions(iconPath) : { width: 0, height: 0, hasAlpha: null, ok: false };
  const launchDimensions = launchExists ? await imageDimensions(launchPath) : { width: 0, height: 0, ok: false };
  const screenshots = await screenshotStatus(args.screenshotDir);
  const ipadScreenshots = await screenshotStatus(args.screenshotDir, SCREENSHOT_SPECS.ipad);
  const screenshotContent = screenshotContentUniqueness([...screenshots, ...ipadScreenshots]);
  const nativeAssetCatalog = await nativeAssetCatalogState();
  const privacyManifest = await privacyManifestState();
  const policyHasPlaceholders = hasPlaceholder(privacyText) || hasPlaceholder(termsText);
  const submissionHasPlaceholders = hasPlaceholder(submissionDoc);
  const privacyLabels = await privacyLabelsState({ submissionDoc });
  const reviewerBackend = reviewerBackendState(args.backendUrl);
  const submissionReadiness = await submissionReadinessState({
    file: args.submissionReadiness,
    backendUrl: args.backendUrl,
    reviewerBackend,
    screenshotDir: args.screenshotDir,
    screenshots,
    ipadScreenshots,
    privacyLabels,
  });

  const flags = {
    icon1024: iconExists
      && iconDimensions.width === 1024
      && iconDimensions.height === 1024
      && iconDimensions.hasAlpha === false,
    launchScreen: launchExists && launchDimensions.width > 0 && launchDimensions.height > 0,
    nativeAssetCatalog: nativeAssetCatalog.ok,
    screenshots: templateExists && screenshots.every(item => item.ok),
    ipadScreenshots: templateExists && ipadScreenshots.every(item => item.ok),
    screenshotContentUnique: screenshotContent.ok,
    privacyLabels: privacyExists && termsExists && submissionExists && privacyLabels.ok && /App Privacy Labels/.test(submissionDoc) && !policyHasPlaceholders,
    privacyManifest: privacyManifest.ok,
    reviewNotes: submissionExists && reviewNotesReady({ backendUrl: args.backendUrl, testAccount: args.testAccount, iapNotes: args.iapNotes, submissionDoc }) && !submissionHasPlaceholders,
    submissionReadiness: submissionReadiness.ok,
    accountDeletion: /\/api\/user\/delete-account/.test(routeText) && /申请删除账号/.test(uiText) && /撤销删除请求/.test(uiText),
    minorProtection: /未成年人保护/.test(privacyText) && /未成年人充值限额/.test(privacyText) && /未成年人保护/.test(submissionDoc),
  };

  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    !flags.icon1024 ? '1024 App Icon source is missing, not 1024x1024, or contains an alpha channel' : '',
    !flags.launchScreen ? 'Launch Screen source is missing or unreadable' : '',
    !flags.nativeAssetCatalog ? `Native Xcode asset catalog is incomplete${nativeAssetCatalog.errors.length ? `: ${nativeAssetCatalog.errors.join('; ')}` : ''}` : '',
    !templateExists ? 'screenshot template is missing' : '',
    !flags.screenshots ? '5 generated 1290x2796 screenshot PNGs are missing' : '',
    !flags.ipadScreenshots ? '5 generated 2064x2752 iPad screenshot PNGs are missing' : '',
    !flags.screenshotContentUnique ? `App Store screenshot content must be unique: ${screenshotContent.duplicates.map(item => `${item.device}.${item.index} duplicates ${item.duplicateOf.device}.${item.duplicateOf.index}`).join('; ')}` : '',
    generation.error ? `screenshot generation failed: ${generation.error}` : '',
    policyHasPlaceholders ? 'privacy/terms pages still contain NG legal placeholders' : '',
    !flags.privacyLabels ? `App Privacy Labels evidence is incomplete${privacyLabels.errors.length ? `: ${privacyLabels.errors.join('; ')}` : ''}` : '',
    !flags.privacyManifest ? `Bundled privacy manifest is incomplete${privacyManifest.errors.length ? `: ${privacyManifest.errors.join('; ')}` : ''}` : '',
    !validHttpUrl(args.backendUrl) ? 'missing or invalid --backend-url' : '',
    validHttpUrl(args.backendUrl) && !reviewerBackend.ok ? reviewerBackend.error : '',
    String(args.testAccount || '').trim().length < 12 ? 'missing --test-account review note' : '',
    String(args.iapNotes || '').trim().length < 12 ? 'missing --iap-notes review note' : '',
    submissionHasPlaceholders ? 'iOS App Store submission doc still contains placeholders' : '',
    !flags.reviewNotes ? 'Review Notes evidence is incomplete' : '',
    !flags.submissionReadiness ? `App Store submission readiness is incomplete${submissionReadiness.errors.length ? `: ${submissionReadiness.errors.join('; ')}` : ''}` : '',
    !flags.accountDeletion ? 'in-app account deletion path is incomplete' : '',
    !flags.minorProtection ? 'minor protection disclosure is incomplete' : '',
  ].filter(Boolean);
  const ok = errors.length === 0;

  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [20, 21, 22, 23, 24, 25],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    backendUrl: args.backendUrl || null,
    screenshotDir: args.screenshotDir,
    operatorChecklist,
    generation,
    assets: {
      icon: { file: iconPath, ...iconDimensions, ok: flags.icon1024 },
      launchScreen: { file: launchPath, ...launchDimensions, ok: flags.launchScreen },
      nativeAssetCatalog,
      screenshotTemplate: { file: templatePath, ok: templateExists },
      screenshots,
      ipadScreenshots,
      screenshotContent,
    },
    compliance: {
      privacyPolicy: { file: privacyPath, ok: privacyExists && !policyHasPlaceholders, hasPlaceholders: policyHasPlaceholders },
      terms: { file: termsPath, ok: termsExists && !policyHasPlaceholders, hasPlaceholders: policyHasPlaceholders },
      submission: { file: submissionPath, ok: submissionExists && !submissionHasPlaceholders, hasPlaceholders: submissionHasPlaceholders },
      reviewerBackend,
      privacyLabels,
      privacyManifest,
      submissionReadiness,
      accountDeletion: flags.accountDeletion,
      minorProtection: flags.minorProtection,
    },
    icon1024: flags.icon1024,
    launchScreen: flags.launchScreen,
    nativeAssetCatalog: flags.nativeAssetCatalog,
    screenshots: flags.screenshots,
    ipadScreenshots: flags.ipadScreenshots,
    screenshotContentUnique: flags.screenshotContentUnique,
    privacyLabels: flags.privacyLabels,
    privacyManifest: flags.privacyManifest,
    reviewNotes: flags.reviewNotes,
    submissionReadiness: flags.submissionReadiness,
    accountDeletion: flags.accountDeletion,
    minorProtection: flags.minorProtection,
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
    const result = await collectIosAppStoreEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] iOS App Store operator checklist written: ${result.operatorChecklist}`);
    } else if (result.ok) {
      console.log('[OK] iOS App Store asset evidence is complete');
    } else {
      console.error(`[NO-GO] iOS App Store asset evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-app-store-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
