#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const REQUIRED_SCREENS = [
  'login',
  'home',
  'warehouse',
  'wild',
  'gacha',
  'gacha-single',
  'gacha-ten',
  'shop',
  'shop-membership',
  'shop-coins',
  'shop-starshop',
  'profile',
];
const REQUIRED_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const REQUIRED_NATIVE_UI_SCREENSHOTS = [
  ...REQUIRED_SCREENS.map(screen => ({
    kind: 'compact',
    screen,
    fileName: `ios-native-ui-${screen}.png`,
    reviewGroup: 'screenReviews',
  })),
  ...REQUIRED_IPAD_SCREENS.map(screen => ({
    kind: 'ipad',
    screen,
    fileName: `ios-native-ui-ipad-${screen}.png`,
    reviewGroup: 'ipadScreenReviews',
  })),
];
const NATIVE_UI_READINESS_FILE = 'ios-native-ui-launch-readiness.json';
const REQUIRED_READINESS_CHECKS = [
  'nativeSwiftUiConfirmed',
  'noWebViewWrapperConfirmed',
  'safeAreaAndNavigationConfirmed',
  'loginSessionFlowConfirmed',
  'apiBackedDataConfirmed',
  'zodiacWildCaptureRuleVisible',
  'gachaProbabilityDisclosureVisible',
  'shopAppleIapDisclosureVisible',
  'minorPaymentLimitVisible',
  'shopGachaControlsVisible',
  'ipadRegularSidebarConfirmed',
  'screenshotsMatchNativeRun',
];
const REQUIRED_DEFECT_FLAGS = [
  'webViewOrBrowserPreview',
  'croppedOrOverflowingLayout',
  'missingCommerceDisclosure',
  'missingZodiacRule',
  'brokenImages',
  'blurredWarehouseSprite',
  'thirdPartyPaymentEntry',
  'ipadPhoneScaledLayout',
  'deadNavigationOrBackStack',
];
const REQUIRED_NATIVE_RUN_METADATA = [
  'nativeRunSessionId',
  'device',
  'baseUrl',
  'appBuild',
  'appCommit',
  'screenshotSet',
  'startedAt',
  'completedAt',
  'sameNativeRunConfirmed',
  'allScreenshotsFromSameRunConfirmed',
];
const SCREEN_LABELS = {
  login: 'Login / register',
  home: 'Home dashboard',
  warehouse: 'Pet warehouse',
  wild: 'Wild encounter',
  gacha: 'Gacha',
  'gacha-single': 'Gacha single pull',
  'gacha-ten': 'Gacha ten pull',
  shop: 'Shop',
  'shop-membership': 'Shop membership',
  'shop-coins': 'Shop coins/items',
  'shop-starshop': 'Shop star sets',
  profile: 'Profile',
};
const SCREEN_REVIEW_NOTES = {
  login: 'Show login/register form, native keyboard-safe layout, loading/error state if available.',
  home: 'Show authenticated home data from /api/me and gameplay summary.',
  warehouse: 'Show owned pets from native data flow, with no blurry or oversized animation preview.',
  wild: 'Show unified wild encounter entry and capture flow state.',
  gacha: 'Show compact native gacha page with segmented mode control, controls visible, and probability disclosure.',
  'gacha-single': 'Show native gacha with single-pull selected, current cost, projected balance, and primary summon button visible.',
  'gacha-ten': 'Show native gacha with ten-pull selected, discounted cost, projected balance, and primary summon button visible.',
  shop: 'Show compact native shop page with StoreKit-only digital goods and commerce disclosures.',
  'shop-membership': 'Show native shop membership segment with V1/V2/V3 membership rows, prices come from the App Store, and backend Apple IAP verification copy visible.',
  'shop-coins': 'Show native shop coins/items segment with coin pack and rename card Apple IAP rows visible.',
  'shop-starshop': 'Show native shop star set segment with star shop set list and App Store product price status visible.',
  profile: 'Show profile, logout, account deletion request/cancel entry points.',
};
const IPAD_SCREEN_LABELS = {
  home: 'iPad home sidebar',
  gacha: 'iPad gacha sidebar',
  shop: 'iPad shop sidebar',
};
const IPAD_SCREEN_REVIEW_NOTES = {
  home: 'Show regular-width iPad home with native NavigationSplitView sidebar visible, not a scaled iPhone TabView.',
  gacha: 'Show regular-width iPad gacha page with sidebar visible, probability disclosure readable, and controls not oversized.',
  shop: 'Show regular-width iPad shop page with sidebar visible, Apple IAP disclosure readable, and category controls not cropped.',
};
const SOURCE_SCREEN_BY_CAPTURE = {
  'gacha-single': 'gacha',
  'gacha-ten': 'gacha',
  'shop-membership': 'shop',
  'shop-coins': 'shop',
  'shop-starshop': 'shop',
};
const NATIVE_UI_COVERAGE_MATRIX = [
  {
    key: 'nativeSwiftUiConfirmed',
    type: 'check',
    artifacts: ['ios-native-ui-login.png', 'ios-native-ui-home.png', 'ios-native-ui-profile.png'],
    evidence: 'Screenshots must come from the native SwiftUI app target launched from Xcode.',
  },
  {
    key: 'noWebViewWrapperConfirmed',
    type: 'check',
    artifacts: ['ios-native-ui-login.png', 'ios-native-ui-home.png'],
    evidence: 'Run must show native controls, NavigationStack/TabView behavior, and no browser chrome or WebView preview.',
  },
  {
    key: 'safeAreaAndNavigationConfirmed',
    type: 'check',
    artifacts: ['ios-native-ui-home.png', 'ios-native-ui-shop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-profile.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png'],
    evidence: 'Safe areas, tab navigation, back navigation, and scroll boundaries must remain usable on the selected iPhone.',
  },
  {
    key: 'loginSessionFlowConfirmed',
    type: 'check',
    artifacts: ['ios-native-ui-login.png', 'ios-native-ui-home.png', 'ios-native-ui-profile.png'],
    evidence: 'Login/register, session restore, logout, and account deletion entry points must be visible and working.',
  },
  {
    key: 'apiBackedDataConfirmed',
    type: 'check',
    artifacts: ['ios-native-ui-home.png', 'ios-native-ui-warehouse.png', 'ios-native-ui-wild.png'],
    evidence: 'Native screens must show real API-backed user, pet, warehouse, wild, and commerce data.',
  },
  {
    key: 'zodiacWildCaptureRuleVisible',
    type: 'check',
    artifacts: ['ios-native-ui-wild.png', 'ios-native-ui-gacha.png'],
    evidence: 'Wild/gacha copy must say zodiac pets cannot be wild-caught and are fusion or shop/gacha only.',
  },
  {
    key: 'gachaProbabilityDisclosureVisible',
    type: 'check',
    artifacts: ['ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png'],
    evidence: 'Gacha page must show probability disclosure backed by launch rarity weights plus single/ten segmented pull states.',
  },
  {
    key: 'shopAppleIapDisclosureVisible',
    type: 'check',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png'],
    evidence: 'Shop page must show Apple IAP/App Store price and backend delivery/verification disclosure across membership, coins/items, and star set segments.',
  },
  {
    key: 'minorPaymentLimitVisible',
    type: 'check',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png'],
    evidence: 'Shop page must show minor payment limit or guardian/payment safety copy.',
  },
  {
    key: 'shopGachaControlsVisible',
    type: 'check',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png'],
    evidence: 'Shop category controls and gacha single/ten primary controls must not be cropped, hidden, or pushed outside the screen.',
  },
  {
    key: 'ipadRegularSidebarConfirmed',
    type: 'check',
    artifacts: REQUIRED_IPAD_SCREENS.map(screen => `ios-native-ui-ipad-${screen}.png`),
    evidence: 'iPad regular size class must show native NavigationSplitView sidebar layout, not a phone-scaled TabView.',
  },
  {
    key: 'screenshotsMatchNativeRun',
    type: 'check',
    artifacts: REQUIRED_NATIVE_UI_SCREENSHOTS.map(item => item.fileName),
    evidence: `All ${REQUIRED_NATIVE_UI_SCREENSHOTS.length} PNGs must be from the same native run, same device/channel, and same backend URL.`,
  },
  {
    key: 'webViewOrBrowserPreview',
    type: 'defect',
    artifacts: ['ios-native-ui-login.png', 'ios-native-ui-home.png'],
    evidence: 'Must remain false; screenshots cannot show browser chrome, WebView wrapper, or Capacitor shell.',
  },
  {
    key: 'croppedOrOverflowingLayout',
    type: 'defect',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png', 'ios-native-ui-profile.png'],
    evidence: 'Must remain false; no clipped buttons, unsafe-area overlap, or horizontal overflow.',
  },
  {
    key: 'missingCommerceDisclosure',
    type: 'defect',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png'],
    evidence: 'Must remain false; StoreKit, App Store price, probability, and fulfillment copy must be visible.',
  },
  {
    key: 'missingZodiacRule',
    type: 'defect',
    artifacts: ['ios-native-ui-wild.png', 'ios-native-ui-gacha.png'],
    evidence: 'Must remain false; zodiac acquisition rule must be visible in native review flow.',
  },
  {
    key: 'brokenImages',
    type: 'defect',
    artifacts: ['ios-native-ui-home.png', 'ios-native-ui-warehouse.png', 'ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png'],
    evidence: 'Must remain false; local creature/item/shop/gacha assets must render without blank placeholders.',
  },
  {
    key: 'blurredWarehouseSprite',
    type: 'defect',
    artifacts: ['ios-native-ui-warehouse.png'],
    evidence: 'Must remain false; warehouse animated sprite must not be oversized, blurry, or show frame-edge artifacts.',
  },
  {
    key: 'thirdPartyPaymentEntry',
    type: 'defect',
    artifacts: ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png'],
    evidence: 'Must remain false; native iOS shop cannot show WeChat, Alipay, wallet deduction, or test-payment entry.',
  },
  {
    key: 'ipadPhoneScaledLayout',
    type: 'defect',
    artifacts: REQUIRED_IPAD_SCREENS.map(screen => `ios-native-ui-ipad-${screen}.png`),
    evidence: 'Must remain false; universal iPad target cannot look like a stretched phone UI with only bottom tabs.',
  },
  {
    key: 'deadNavigationOrBackStack',
    type: 'defect',
    artifacts: ['ios-native-ui-home.png', 'ios-native-ui-profile.png'],
    evidence: 'Must remain false; tabs, back actions, logout, and account deletion navigation must not dead-end.',
  },
];
const FORBIDDEN_WRAPPER_MARKERS = /\b(import\s+WebKit|WKWebView|UIWebView|Capacitor|SFSafariViewController|WKNavigationDelegate|WKUIDelegate|WKScriptMessageHandler|loadRequest\(|public\/index\.html|WebViewRepresentable|WebContainerView)\b/;
const FORBIDDEN_WRAPPER_DEPENDENCY_MARKERS = /(@capacitor\/|capacitor-ios|cordova-ios|CordovaLib|Cordova\.framework|Capacitor\.framework|@ionic\/|ionic-framework|react-native|expo|WebKit\.framework|SafariServices\.framework|WKWebView|UIWebView|SFSafariViewController)/i;
const NATIVE_DELIVERY_SCAN_EXTENSIONS = new Set(['.swift', '.plist', '.entitlements', '.xcconfig', '.pbxproj', '.xcworkspacedata', '.storekit', '.json']);
const MIN_IOS_SCREENSHOT_WIDTH = 320;
const MIN_IOS_SCREENSHOT_HEIGHT = 568;

function usage() {
  return `Usage: node scripts/collect-ios-native-ui-evidence.mjs [options]

Collects iOS native UI evidence for ios:gate. It verifies the SwiftUI app entry
and screen source, runs QwishAppSmoke and QwishUISmoke by default, scans for
WebView wrapper markers, and requires real simulator/device screenshots before
the evidence can go green.

Options:
  --operator <name>                 operator name
  --device <text>                   simulator/device note, e.g. "iPhone 15 / iOS 18 simulator"
  --base-url <url>                  API base URL used by the native app
  --screenshots-dir <dir>           directory containing ios-native-ui-<screen>.png files
  --operator-checklist <file>       write a fillable native UI screenshot checklist
  --skip-smoke                      skip swift run QwishAppSmoke/QwishUISmoke (records an error)
  --skip-xcodebuild                 skip xcodebuild project readiness check (records an error)
  --report <file>                   write JSON evidence
  --json                            print JSON
  --help                            show this help

Required screenshot filenames:
  ${REQUIRED_NATIVE_UI_SCREENSHOTS.map(item => item.fileName).join(', ')}
  ${NATIVE_UI_READINESS_FILE}

Example:
  npm run ios:native-ui-evidence -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro Simulator / iOS 18" \\
    --base-url https://qwish.example.com \\
    --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-04 \\
    --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-06-04.md \\
    --report docs/prelaunch/ios-native-ui-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    device: '',
    baseUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    screenshotsDir: '',
    operatorChecklist: '',
    skipSmoke: false,
    skipXcodebuild: false,
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--base-url') args.baseUrl = argv[++i];
    else if (arg === '--screenshots-dir') args.screenshotsDir = argv[++i];
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--skip-smoke') args.skipSmoke = true;
    else if (arg === '--skip-xcodebuild') args.skipXcodebuild = true;
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'baseUrl', 'screenshotsDir', 'operatorChecklist', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.screenshotsDir) args.screenshotsDir = path.resolve(ROOT, args.screenshotsDir);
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

async function readTextIfExists(file) {
  if (!(await exists(file))) return '';
  return readFile(file, 'utf8');
}

async function listFilesRecursive(dir) {
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(async entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFilesRecursive(file);
    if (entry.isFile()) return [file];
    return [];
  }));
  return files.flat();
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

function screenshotPathHint(screenshotsDir, fileName) {
  if (!screenshotsDir) return `docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD/${fileName}`;
  return `${relativeFromRoot(screenshotsDir)}/${fileName}`;
}

function nativeUiCoverageRows() {
  return NATIVE_UI_COVERAGE_MATRIX
    .map(item => `| ${[
      markdownTableCell(item.key),
      markdownTableCell(item.type),
      markdownTableCell(item.artifacts.join(', ')),
      markdownTableCell(item.evidence),
    ].join(' | ')} |`)
    .join('\n');
}

export function markdownNativeUiChecklist({ operator, device, baseUrl, screenshotsDir, checklistFile }) {
  const dateLabel = dateLabelForChecklist(checklistFile);
  const screenshotsDirText = screenshotsDir
    ? relativeFromRoot(screenshotsDir)
    : `docs/prelaunch/ios-native-ui-screenshots-${dateLabel}`;
  const checklistText = relativeFromRoot(checklistFile) || `docs/prelaunch/ios-native-ui-operator-checklist-${dateLabel}.md`;
  const reportText = `docs/prelaunch/ios-native-ui-evidence-${dateLabel}.json`;
  const screenRows = REQUIRED_SCREENS
    .map(screen => `| ${[
      markdownTableCell(SCREEN_LABELS[screen]),
      markdownTableCell(`ios-native-ui-${screen}.png`),
      markdownTableCell(screenshotPathHint(screenshotsDir, `ios-native-ui-${screen}.png`)),
      markdownTableCell(SCREEN_REVIEW_NOTES[screen]),
      '[ ]',
    ].join(' | ')} |`)
    .join('\n');
  const ipadScreenRows = REQUIRED_IPAD_SCREENS
    .map(screen => `| ${[
      markdownTableCell(IPAD_SCREEN_LABELS[screen]),
      markdownTableCell(`ios-native-ui-ipad-${screen}.png`),
      markdownTableCell(screenshotPathHint(screenshotsDir, `ios-native-ui-ipad-${screen}.png`)),
      markdownTableCell(IPAD_SCREEN_REVIEW_NOTES[screen]),
      '[ ]',
    ].join(' | ')} |`)
    .join('\n');

  return `# iOS Native UI Operator Checklist (${dateLabel})

> This checklist is operator guidance only. It is not launch evidence until the screenshots below exist and \`npm run ios:native-ui-evidence\` returns GO.

## Run Metadata

- Operator: ${operator ? markdownTableCell(operator) : '<fill before run>'}
- Device / channel: ${device ? markdownTableCell(device) : '<iPhone simulator/device>'}
- Backend URL: ${baseUrl ? markdownTableCell(baseUrl) : '<production or staging backend URL>'}
- Screenshots directory: \`${screenshotsDirText}\`
- Native project: \`ios-native/QwishNative.xcodeproj\`

## Required Screenshots

Each screenshot must be a real PNG from the native iOS app target, not a web preview or browser capture. The evidence command rejects empty files, text placeholders, invalid PNG signatures, and tiny cropped images below ${MIN_IOS_SCREENSHOT_WIDTH}x${MIN_IOS_SCREENSHOT_HEIGHT}.
The screenshots directory must also include \`${NATIVE_UI_READINESS_FILE}\` confirming the native UI run did not use WebView/browser preview, did not crop or overflow key screens, and visibly includes zodiac, gacha probability, Apple IAP, and minor-payment disclosures.
The readiness file must include \`nativeRun\` metadata proving all ${REQUIRED_NATIVE_UI_SCREENSHOTS.length} screenshots came from the same native app run, same device/channel, same backend URL, same reviewed native build, and same git commit.
Each compact screenshot must have a \`screenReviews.<screen>\` entry, and each iPad screenshot must have an \`ipadScreenReviews.<screen>\` entry in \`${NATIVE_UI_READINESS_FILE}\` with \`reviewed=true\`, the reviewed PNG sha256, and a concrete operator note.

### Required iPhone / Compact Screenshots

| Screen | File | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
${screenRows}

### Required iPad Regular Screenshots

| Screen | File | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
${ipadScreenRows}

## Launch Coverage Matrix

Each \`${NATIVE_UI_READINESS_FILE}\` field must be backed by matching native screenshots and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
${nativeUiCoverageRows()}

## Operator Steps

- [ ] Open \`ios-native/QwishNative.xcodeproj\` in full Xcode and run the native app target.
- [ ] Confirm \`xcodebuild -version\` works from Terminal with the full Xcode developer directory, not only Command Line Tools.
- [ ] Confirm \`xcodebuild -list -project ios-native/QwishNative.xcodeproj\` lists the native app scheme \`Qwish\`.
- [ ] Confirm the app starts from the SwiftUI \`QwishApp\` entry and does not use WebView / Capacitor.
- [ ] Use the backend URL above and authenticate with a review-safe test account.
- [ ] Capture the ${REQUIRED_SCREENS.length} compact screens/states and ${REQUIRED_IPAD_SCREENS.length} iPad regular screens as PNGs with the exact filenames listed above.
- [ ] Confirm Tab / NavigationStack, safe areas, loading states, error states, and back navigation behave like a native iOS app.
- [ ] Confirm login/register/logout and \`/api/me\` work in the native app.
- [ ] Confirm home, warehouse, wild, gacha, shop, and profile load real API-backed data.
- [ ] On the gacha screenshots, confirm the native \`概率公示\` section is visible and reflects server-backed rarity odds from \`/api/gacha/info.rarityWeight\`.
- [ ] On \`ios-native-ui-gacha-single.png\`, select 单抽 and confirm \`本次消耗\`, \`剩余预估\`, and the primary summon button are visible.
- [ ] On \`ios-native-ui-gacha-ten.png\`, select 十连 and confirm discounted cost, projected balance, and the primary summon button are visible.
- [ ] On the gacha screenshots, confirm the 12 zodiac pet rule is visible: zodiac pets are not in the wild capture pool and can only be obtained through fusion or shop/gacha.
- [ ] On \`ios-native-ui-shop-membership.png\`, select 会员 and confirm V1/V2/V3 membership rows, prices come from the App Store, and backend Apple IAP verification copy are visible.
- [ ] On \`ios-native-ui-shop-coins.png\`, select 金币道具 and confirm coin pack, rename card, Apple IAP-only payment, and backend Apple signed-transaction verification copy are visible.
- [ ] On \`ios-native-ui-shop-starshop.png\`, select 套装 and confirm star shop set purchase rows and App Store product price status are visible.
- [ ] On the shop screenshots, confirm the native \`价格与发货\`, \`会员权益\`, and \`未成年人充值限制\` sections are visible where applicable.
- [ ] Confirm the native shop does not show WeChat, Alipay, wallet deduction, or test-payment entry points.
- [ ] Fill \`${NATIVE_UI_READINESS_FILE}\` after reviewing all ${REQUIRED_SCREENS.length} screenshots:

\`\`\`json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device>",
  "baseUrl": "<backend URL>",
  "reviewedAt": "${new Date().toISOString()}",
  "requiredNativeRunMetadata": ${JSON.stringify(REQUIRED_NATIVE_RUN_METADATA, null, 2).replace(/\n/g, '\n  ')},
  "nativeRun": {
    "nativeRunSessionId": "<stable id for this native UI screenshot run>",
    "device": "<iPhone simulator/device>",
    "baseUrl": "<backend URL>",
    "appBuild": "<bundle version/build>",
    "appCommit": "<git commit hash of reviewed native build>",
    "screenshotSet": "${screenshotsDirText}",
    "startedAt": null,
    "completedAt": null,
    "sameNativeRunConfirmed": false,
    "allScreenshotsFromSameRunConfirmed": false
  },
  "screenshots": {
${REQUIRED_SCREENS.map((screen, index) => `    "${screen}": "ios-native-ui-${screen}.png"${index === REQUIRED_SCREENS.length - 1 ? '' : ','}`).join('\n')}
  },
  "ipadScreenshots": {
${REQUIRED_IPAD_SCREENS.map((screen, index) => `    "${screen}": "ios-native-ui-ipad-${screen}.png"${index === REQUIRED_IPAD_SCREENS.length - 1 ? '' : ','}`).join('\n')}
  },
  "checks": {
${REQUIRED_READINESS_CHECKS.map((check, index) => `    "${check}": true${index === REQUIRED_READINESS_CHECKS.length - 1 ? '' : ','}`).join('\n')}
  },
  "defects": {
${REQUIRED_DEFECT_FLAGS.map((flag, index) => `    "${flag}": false${index === REQUIRED_DEFECT_FLAGS.length - 1 ? '' : ','}`).join('\n')}
  },
  "screenReviews": {
${REQUIRED_SCREENS.flatMap((screen, index) => [
    `    "${screen}": {`,
    '      "reviewed": true,',
    '      "screenshotSha256": "<sha256 of the reviewed PNG>",',
    `      "operatorNote": "${SCREEN_REVIEW_NOTES[screen]}"`,
    `    }${index === REQUIRED_SCREENS.length - 1 ? '' : ','}`,
  ]).join('\n')}
  },
  "ipadScreenReviews": {
${REQUIRED_IPAD_SCREENS.flatMap((screen, index) => [
    `    "${screen}": {`,
    '      "reviewed": true,',
    '      "screenshotSha256": "<sha256 of the reviewed PNG>",',
    `      "operatorNote": "${IPAD_SCREEN_REVIEW_NOTES[screen]}"`,
    `    }${index === REQUIRED_IPAD_SCREENS.length - 1 ? '' : ','}`,
  ]).join('\n')}
  }
}
\`\`\`

- [ ] Run the evidence command below and confirm \`ok: true\` before marking checklist items 8, 9, 10, 11, and 12 complete.

## Evidence Command

\`\`\`bash
npm run ios:native-ui-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device>" \\
  --base-url "<backend URL>" \\
  --screenshots-dir ${screenshotsDirText} \\
  --operator-checklist ${checklistText} \\
  --report ${reportText} \\
  --json
\`\`\`

## Gate Command

\`\`\`bash
npm run ios:gate -- \\
  --native-ui-evidence ${reportText} \\
  --json
\`\`\`
`;
}

async function writeOperatorChecklist(args) {
  await mkdir(path.dirname(args.operatorChecklist), { recursive: true });
  if (await exists(args.operatorChecklist)) {
    return {
      ok: true,
      mode: 'operator-checklist',
      createdAt: new Date().toISOString(),
      operatorChecklist: args.operatorChecklist,
      written: false,
      preserved: true,
      screens: REQUIRED_SCREENS,
      ipadScreens: REQUIRED_IPAD_SCREENS,
      requiredScreenshots: REQUIRED_NATIVE_UI_SCREENSHOTS.length,
      requiredCompactScreenshots: REQUIRED_SCREENS.length,
      requiredIpadScreenshots: REQUIRED_IPAD_SCREENS.length,
      readinessCoverageMatrix: NATIVE_UI_COVERAGE_MATRIX,
    };
  }
  await writeFile(args.operatorChecklist, markdownNativeUiChecklist({
    operator: args.operator,
    device: args.device,
    baseUrl: args.baseUrl,
    screenshotsDir: args.screenshotsDir,
    checklistFile: args.operatorChecklist,
  }));
  return {
    ok: true,
    mode: 'operator-checklist',
    createdAt: new Date().toISOString(),
    operatorChecklist: args.operatorChecklist,
    written: true,
    preserved: false,
    screens: REQUIRED_SCREENS,
    ipadScreens: REQUIRED_IPAD_SCREENS,
    requiredScreenshots: REQUIRED_NATIVE_UI_SCREENSHOTS.length,
    requiredCompactScreenshots: REQUIRED_SCREENS.length,
    requiredIpadScreenshots: REQUIRED_IPAD_SCREENS.length,
    readinessCoverageMatrix: NATIVE_UI_COVERAGE_MATRIX,
  };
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
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]);
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    return { width, height, ok: width > 0 && height > 0 };
  } catch {
    return { width: 0, height: 0, ok: false };
  }
}

async function readFileHeader(file, byteLength = 16) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function hasPngSignature(header) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return header.length >= pngSignature.length && header.subarray(0, pngSignature.length).equals(pngSignature);
}

function screenshotDimensionsOk(width, height) {
  return (width >= MIN_IOS_SCREENSHOT_WIDTH && height >= MIN_IOS_SCREENSHOT_HEIGHT)
    || (width >= MIN_IOS_SCREENSHOT_HEIGHT && height >= MIN_IOS_SCREENSHOT_WIDTH);
}

async function screenshotFileState(file) {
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
    const fileBytes = await readFile(file);
    const sha256 = createHash('sha256').update(fileBytes).digest('hex');
    const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = dimensions.ok && screenshotDimensionsOk(dimensions.width, dimensions.height);
    const errors = [
      fileStat.size > 0 ? '' : 'screenshot file is empty',
      validSignature ? '' : 'invalid PNG signature',
      validSignature && !dimensions.ok ? 'PNG dimensions could not be read' : '',
      validSignature && dimensions.ok && !dimensionsOk
        ? `screenshot dimensions below ${MIN_IOS_SCREENSHOT_WIDTH}x${MIN_IOS_SCREENSHOT_HEIGHT}`
        : '',
    ].filter(Boolean);
    return {
      present: true,
      bytes: fileStat.size,
      sha256,
      validSignature,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      ok: errors.length === 0,
      error: errors.length ? errors.join('; ') : null,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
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
    return {
      present: false,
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

function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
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

async function runSwiftSmoke(productName, skipSmoke) {
  if (skipSmoke) {
    return { ok: false, skipped: true, stdout: '', stderr: '', error: `${productName} was skipped` };
  }
  try {
    const result = await execFilePromise('swift', ['run', productName], {
      cwd: IOS_ROOT,
      timeout: 120000,
    });
    return {
      ok: new RegExp(`${productName} passed`).test(`${result.stdout}\n${result.stderr}`),
      skipped: false,
      stdout: result.stdout,
      stderr: result.stderr,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
      error: err?.message || String(err),
    };
  }
}

function parseXcodeList(jsonText) {
  try {
    const payload = JSON.parse(jsonText);
    const project = payload.project || {};
    return {
      schemes: Array.isArray(project.schemes) ? project.schemes : [],
      targets: Array.isArray(project.targets) ? project.targets : [],
      configurations: Array.isArray(project.configurations) ? project.configurations : [],
    };
  } catch {
    return { schemes: [], targets: [], configurations: [] };
  }
}

async function runXcodeProjectCheck(skipXcodebuild) {
  if (skipXcodebuild) {
    return {
      ok: false,
      skipped: true,
      version: null,
      developerDir: null,
      schemes: [],
      targets: [],
      configurations: [],
      stdoutTail: '',
      stderrTail: '',
      error: 'xcodebuild project readiness check was skipped',
    };
  }
  try {
    const [versionResult, developerDirResult, listResult] = await Promise.all([
      execFilePromise('xcodebuild', ['-version'], { timeout: 30000 }),
      execFilePromise('xcode-select', ['-p'], { timeout: 30000 }),
      execFilePromise('xcodebuild', ['-list', '-project', path.join(IOS_ROOT, 'QwishNative.xcodeproj'), '-json'], {
        timeout: 60000,
      }),
    ]);
    const parsed = parseXcodeList(listResult.stdout);
    const hasNativeScheme = parsed.schemes.includes('Qwish');
    const hasNativeTarget = parsed.targets.includes('Qwish');
    return {
      ok: hasNativeScheme && hasNativeTarget,
      skipped: false,
      version: versionResult.stdout.trim() || null,
      developerDir: developerDirResult.stdout.trim() || null,
      schemes: parsed.schemes,
      targets: parsed.targets,
      configurations: parsed.configurations,
      stdoutTail: listResult.stdout.split('\n').slice(-8).join('\n'),
      stderrTail: listResult.stderr.split('\n').slice(-8).join('\n'),
      error: hasNativeScheme && hasNativeTarget ? null : 'Qwish scheme/target missing from Xcode project list',
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      version: null,
      developerDir: null,
      schemes: [],
      targets: [],
      configurations: [],
      stdoutTail: String(err.stdout || '').split('\n').slice(-8).join('\n'),
      stderrTail: String(err.stderr || '').split('\n').slice(-8).join('\n'),
      error: err?.message || String(err),
    };
  }
}

export async function collectSourceState() {
  const appPath = path.join(ROOT, 'ios-native/Sources/QwishApp/QwishApp.swift');
  const appSupportPath = path.join(ROOT, 'ios-native/Sources/QwishAppSupport/QwishAppLaunchConfiguration.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const appSmokePath = path.join(ROOT, 'ios-native/Sources/QwishAppSmoke/main.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const packagePath = path.join(ROOT, 'ios-native/Package.swift');
  const app = await readTextIfExists(appPath);
  const appSupport = await readTextIfExists(appSupportPath);
  const ui = await readTextIfExists(uiPath);
  const appSmoke = await readTextIfExists(appSmokePath);
  const smoke = await readTextIfExists(smokePath);
  const pkg = await readTextIfExists(packagePath);
  const screens = Object.fromEntries(REQUIRED_SCREENS.map(screen => {
    const sourceScreen = SOURCE_SCREEN_BY_CAPTURE[screen] || screen;
    return [
      screen,
      new RegExp(`case ${sourceScreen}\\b`).test(ui)
        && new RegExp(`Qwish${sourceScreen[0].toUpperCase()}${sourceScreen.slice(1)}View|QwishLoginView`).test(ui),
    ];
  }));
  screens.login = /case login\b/.test(ui) && /QwishLoginView/.test(ui);
  const captureTargets = Object.fromEntries(REQUIRED_SCREENS.map(screen => [
    screen,
    new RegExp(`"${screen}"`).test(ui)
      && new RegExp(`ios-native-ui-${screen}\\.png`).test(ui),
  ]));
  const wrapperMatches = [
    { file: 'ios-native/Sources/QwishApp/QwishApp.swift', text: app },
    { file: 'ios-native/Sources/QwishAppSupport/QwishAppLaunchConfiguration.swift', text: appSupport },
    { file: 'ios-native/Sources/QwishUI/QwishNativeScreens.swift', text: ui },
    { file: 'ios-native/Sources/QwishAppSmoke/main.swift', text: appSmoke },
    { file: 'ios-native/Sources/QwishUISmoke/main.swift', text: smoke },
    { file: 'ios-native/Package.swift', text: pkg },
  ]
    .map(item => ({ file: item.file, matched: item.text.match(FORBIDDEN_WRAPPER_MARKERS)?.[0] || '' }))
    .filter(item => item.matched);
  return {
    files: { app: appPath, appSupport: appSupportPath, ui: uiPath, appSmoke: appSmokePath, smoke: smokePath, package: packagePath },
    appEntry: {
      hasMainApp: /struct QwishApp: App/.test(app),
      hasWindowGroup: /WindowGroup/.test(app),
      hasRootView: /QwishRootView\(/.test(app) && /apiConfiguration: launchConfiguration\.apiConfiguration/.test(app),
      hasBundleIdentifier: /bundleIdentifier = "com\.qwish\.petparadise"/.test(appSupport),
      hasLaunchConfiguration: /QwishAPIConfiguration\(baseURL:/.test(appSupport),
      hasCaptureTargetEnvironment: /captureTargetEnvironmentKey = "QWISH_CAPTURE_TARGET"/.test(appSupport)
        && /captureTargetID/.test(appSupport)
        && /launchConfiguration\.captureTargetID/.test(app),
      hasCaptureTargetRouting: /TabView\(selection: \$selectedScreen\)/.test(ui)
        && /initialCaptureTarget: captureTarget/.test(ui)
        && /QwishNativeCaptureTarget\.init\(rawValue:/.test(ui),
      hasIpadRegularSidebarRouting: /NavigationSplitView/.test(ui)
        && /horizontalSizeClass/.test(ui)
        && /regularSidebar/.test(ui)
        && /compactTabs/.test(ui),
    },
    screens,
    captureTargets,
    noWebViewWrapper: wrapperMatches.length === 0,
    wrapperMatches,
  };
}

export async function collectNativeDeliveryAudit(source) {
  const projectPath = path.join(IOS_ROOT, 'QwishNative.xcodeproj/project.pbxproj');
  const workspacePath = path.join(IOS_ROOT, 'QwishNative.xcodeproj/project.xcworkspace/contents.xcworkspacedata');
  const infoPath = path.join(IOS_ROOT, 'Xcode/QwishApp/Info.plist');
  const entitlementsPath = path.join(IOS_ROOT, 'Xcode/QwishApp/QwishApp.entitlements');
  const debugConfigPath = path.join(IOS_ROOT, 'Xcode/Config/Debug.xcconfig');
  const releaseConfigPath = path.join(IOS_ROOT, 'Xcode/Config/Release.xcconfig');
  const packageJsonPath = path.join(ROOT, 'package.json');
  const packageLockPath = path.join(ROOT, 'package-lock.json');
  const project = await readTextIfExists(projectPath);
  const workspace = await readTextIfExists(workspacePath);
  const info = await readTextIfExists(infoPath);
  const entitlements = await readTextIfExists(entitlementsPath);
  const debugConfig = await readTextIfExists(debugConfigPath);
  const releaseConfig = await readTextIfExists(releaseConfigPath);
  const dependencyFiles = [packageJsonPath, packageLockPath];
  const sourceFiles = (await listFilesRecursive(IOS_ROOT))
    .filter(file => !path.relative(IOS_ROOT, file).startsWith(`.build${path.sep}`))
    .filter(file => NATIVE_DELIVERY_SCAN_EXTENSIONS.has(path.extname(file)))
    .filter(file => !file.includes(`${path.sep}README.md`));
  const forbiddenWrapperMatches = [];
  for (const file of sourceFiles) {
    const text = await readTextIfExists(file);
    const match = text.match(FORBIDDEN_WRAPPER_MARKERS)?.[0] || '';
    if (match) forbiddenWrapperMatches.push({ file: relativeFromRoot(file), matched: match });
  }
  const forbiddenDependencyMatches = [];
  for (const file of dependencyFiles) {
    const text = await readTextIfExists(file);
    const match = text.match(FORBIDDEN_WRAPPER_DEPENDENCY_MARKERS)?.[0] || '';
    if (match) forbiddenDependencyMatches.push({ file: relativeFromRoot(file), matched: match });
  }

  const checks = {
    xcodeNativeApplicationTarget: /PBXNativeTarget/.test(project)
      && /name = Qwish;/.test(project)
      && /productType = "com\.apple\.product-type\.application"/.test(project)
      && /path = Sources\/QwishApp\/QwishApp\.swift/.test(project),
    swiftUiMainEntry: source.appEntry.hasMainApp === true
      && source.appEntry.hasWindowGroup === true
      && source.appEntry.hasRootView === true,
    localSwiftPackageLinked: /XCLocalSwiftPackageReference/.test(project)
      && /relativePath = "\."/.test(project)
      && /productName = QwishAppSupport/.test(project)
      && /productName = QwishUI/.test(project),
    nativeBundleConfiguration: /PRODUCT_BUNDLE_IDENTIFIER = com\.qwish\.petparadise/.test(`${debugConfig}\n${releaseConfig}`)
      && /INFOPLIST_FILE = Xcode\/QwishApp\/Info\.plist/.test(project)
      && /CODE_SIGN_ENTITLEMENTS = Xcode\/QwishApp\/QwishApp\.entitlements/.test(project)
      && /SUPPORTED_PLATFORMS = "iphoneos iphonesimulator"/.test(project)
      && /<key>LSRequiresIPhoneOS<\/key>/.test(info)
      && /<dict\/>/.test(entitlements),
    noBundledWebEntry: !/public\/index\.html|www\/index\.html|path = public;|path = www;|WebKit\.framework|SafariServices\.framework/.test(project),
    noWrapperMarkersInNativeSources: forbiddenWrapperMatches.length === 0,
    noWrapperPackageDependencies: forbiddenDependencyMatches.length === 0,
    requiredNativeScreensRegistered: REQUIRED_SCREENS.every(screen => source.screens[screen] === true),
    requiredNativeCaptureTargetsRegistered: REQUIRED_SCREENS.every(screen => source.captureTargets?.[screen] === true),
    nativeCaptureTargetLaunchSupported: source.appEntry.hasCaptureTargetEnvironment === true
      && source.appEntry.hasCaptureTargetRouting === true,
    nativeIpadRegularSidebarLayout: source.appEntry.hasIpadRegularSidebarRouting === true,
    workspacePresent: /<Workspace/.test(workspace),
  };
  const errors = Object.entries(checks)
    .filter(([, ok]) => ok !== true)
    .map(([key]) => `native delivery audit failed: ${key}`);
  if (forbiddenWrapperMatches.length) {
    errors.push(`native delivery audit found wrapper markers: ${forbiddenWrapperMatches.map(item => `${item.file}:${item.matched}`).join(', ')}`);
  }
  if (forbiddenDependencyMatches.length) {
    errors.push(`native delivery audit found wrapper package dependencies: ${forbiddenDependencyMatches.map(item => `${item.file}:${item.matched}`).join(', ')}`);
  }

  return {
    ok: errors.length === 0,
    checks,
    scannedFiles: sourceFiles.map(relativeFromRoot).sort(),
    scannedDependencyFiles: dependencyFiles.map(relativeFromRoot).sort(),
    forbiddenWrapperMatches,
    forbiddenDependencyMatches,
    evidenceFiles: {
      project: relativeFromRoot(projectPath),
      workspace: relativeFromRoot(workspacePath),
      infoPlist: relativeFromRoot(infoPath),
      entitlements: relativeFromRoot(entitlementsPath),
      debugConfig: relativeFromRoot(debugConfigPath),
      releaseConfig: relativeFromRoot(releaseConfigPath),
      packageJson: relativeFromRoot(packageJsonPath),
      packageLock: relativeFromRoot(packageLockPath),
      appEntry: relativeFromRoot(source.files.app),
      uiScreens: relativeFromRoot(source.files.ui),
      appSupport: relativeFromRoot(source.files.appSupport),
    },
    errors,
  };
}

async function collectScreenshots(screenshotsDir) {
  if (!screenshotsDir) {
    return REQUIRED_NATIVE_UI_SCREENSHOTS.map(item => ({
      kind: item.kind,
      screen: item.screen,
      fileName: item.fileName,
      reviewGroup: item.reviewGroup,
      file: null,
      present: false,
      bytes: 0,
      sha256: null,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: null,
    }));
  }
  const items = [];
  for (const item of REQUIRED_NATIVE_UI_SCREENSHOTS) {
    const file = path.join(screenshotsDir, item.fileName);
    const state = await screenshotFileState(file);
    items.push({
      kind: item.kind,
      screen: item.screen,
      fileName: item.fileName,
      reviewGroup: item.reviewGroup,
      file,
      present: state.present,
      bytes: state.bytes,
      sha256: state.sha256,
      validSignature: state.validSignature,
      width: state.width,
      height: state.height,
      dimensionsOk: state.dimensionsOk,
      ok: state.ok,
      error: state.error,
    });
  }
  return items;
}

function screenshotContentUniqueness(screenshots) {
  const seenSha256 = new Map();
  const duplicates = [];
  for (const screenshot of screenshots) {
    if (!screenshot.ok || !screenshot.sha256) continue;
    const current = {
      kind: screenshot.kind,
      screen: screenshot.screen,
      fileName: screenshot.fileName,
      file: screenshot.file ? relativeFromRoot(screenshot.file) : null,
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

async function nativeUiReadinessState(screenshotsDir, expectedDevice, expectedBaseUrl, screenshotStates = []) {
  const file = screenshotsDir ? path.join(screenshotsDir, NATIVE_UI_READINESS_FILE) : null;
  const baseState = {
    file,
    present: false,
    ok: false,
    requiredNativeRunMetadata: REQUIRED_NATIVE_RUN_METADATA,
    nativeRun: null,
    reviewer: null,
    device: null,
    baseUrl: null,
    reviewedAt: null,
    screenshots: {},
    ipadScreenshots: {},
    checks: {},
    defects: {},
    screenReviews: {},
    ipadScreenReviews: {},
    errors: [],
  };
  if (!file) return { ...baseState, errors: [`missing ${NATIVE_UI_READINESS_FILE}`] };
  if (!(await exists(file))) return { ...baseState, errors: [`missing ${NATIVE_UI_READINESS_FILE}`] };

  let payload;
  try {
    payload = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { ...baseState, present: true, errors: [`invalid ${NATIVE_UI_READINESS_FILE}: ${err?.message || String(err)}`] };
  }

  const screenshots = payload?.screenshots && typeof payload.screenshots === 'object' ? payload.screenshots : {};
  const ipadScreenshots = payload?.ipadScreenshots && typeof payload.ipadScreenshots === 'object' ? payload.ipadScreenshots : {};
  const checks = payload?.checks && typeof payload.checks === 'object' ? payload.checks : {};
  const defects = payload?.defects && typeof payload.defects === 'object' ? payload.defects : {};
  const screenReviews = payload?.screenReviews && typeof payload.screenReviews === 'object' ? payload.screenReviews : {};
  const ipadScreenReviews = payload?.ipadScreenReviews && typeof payload.ipadScreenReviews === 'object' ? payload.ipadScreenReviews : {};
  const nativeRun = payload?.nativeRun && typeof payload.nativeRun === 'object' ? payload.nativeRun : {};
  const declaredRunMetadata = Array.isArray(payload?.requiredNativeRunMetadata)
    ? payload.requiredNativeRunMetadata.map(item => String(item))
    : [];
  const missingRunMetadata = REQUIRED_NATIVE_RUN_METADATA.filter(item => !declaredRunMetadata.includes(item));
  const missingScreenshots = REQUIRED_SCREENS
    .filter(screen => String(screenshots[screen] || '') !== `ios-native-ui-${screen}.png`);
  const missingIpadScreenshots = REQUIRED_IPAD_SCREENS
    .filter(screen => String(ipadScreenshots[screen] || '') !== `ios-native-ui-ipad-${screen}.png`);
  const missingChecks = REQUIRED_READINESS_CHECKS.filter(check => checks[check] !== true);
  const failedDefects = REQUIRED_DEFECT_FLAGS.filter(flag => defects[flag] !== false);
  const screenshotByScreen = new Map(screenshotStates.map(item => [`${item.kind}:${item.screen}`, item]));
  const screenReviewErrors = REQUIRED_SCREENS.flatMap(screen => {
    const review = screenReviews[screen];
    const screenshot = screenshotByScreen.get(`compact:${screen}`);
    const expectedSha = screenshot?.sha256 || '';
    if (!review || typeof review !== 'object') return [`${screen} screenReview is required`];
    return [
      review.reviewed === true ? '' : `${screen} screenReview.reviewed must be true`,
      expectedSha ? '' : `${screen} screenshot sha256 is unavailable for screenReview binding`,
      expectedSha && review.screenshotSha256 !== expectedSha ? `${screen} screenReview.screenshotSha256 must match the reviewed screenshot` : '',
      String(review.operatorNote || '').trim().length >= 12 ? '' : `${screen} screenReview.operatorNote must describe the native UI observation`,
    ].filter(Boolean);
  });
  const ipadScreenReviewErrors = REQUIRED_IPAD_SCREENS.flatMap(screen => {
    const review = ipadScreenReviews[screen];
    const screenshot = screenshotByScreen.get(`ipad:${screen}`);
    const expectedSha = screenshot?.sha256 || '';
    if (!review || typeof review !== 'object') return [`${screen} ipadScreenReview is required`];
    return [
      review.reviewed === true ? '' : `${screen} ipadScreenReview.reviewed must be true`,
      expectedSha ? '' : `${screen} iPad screenshot sha256 is unavailable for ipadScreenReview binding`,
      expectedSha && review.screenshotSha256 !== expectedSha ? `${screen} ipadScreenReview.screenshotSha256 must match the reviewed iPad screenshot` : '',
      String(review.operatorNote || '').trim().length >= 12 ? '' : `${screen} ipadScreenReview.operatorNote must describe the iPad regular UI observation`,
    ].filter(Boolean);
  });
  const reviewedAt = String(payload?.reviewedAt || '');
  const reviewedAtOk = reviewedAt.length > 0 && Number.isFinite(Date.parse(reviewedAt));
  const startedAt = String(nativeRun.startedAt || '');
  const completedAt = String(nativeRun.completedAt || '');
  const startedAtOk = startedAt.length > 0 && Number.isFinite(Date.parse(startedAt));
  const completedAtOk = completedAt.length > 0 && Number.isFinite(Date.parse(completedAt));
  const nativeRunErrors = [
    missingRunMetadata.length ? `requiredNativeRunMetadata missing: ${missingRunMetadata.join(', ')}` : '',
    String(nativeRun.nativeRunSessionId || '').trim().length >= 8 && !looksLikePlaceholder(nativeRun.nativeRunSessionId)
      ? ''
      : 'nativeRun.nativeRunSessionId must be a real stable id',
    nativeRun.device === expectedDevice && !looksLikePlaceholder(nativeRun.device)
      ? ''
      : `nativeRun.device must match --device ${expectedDevice}`,
    nativeRun.baseUrl === expectedBaseUrl && validHttpUrl(nativeRun.baseUrl)
      ? ''
      : `nativeRun.baseUrl must match --base-url ${expectedBaseUrl}`,
    String(nativeRun.appBuild || '').trim().length >= 2 && !looksLikePlaceholder(nativeRun.appBuild)
      ? ''
      : 'nativeRun.appBuild must identify the reviewed native build',
    /^[a-f0-9]{7,40}$/i.test(String(nativeRun.appCommit || '')) && !looksLikePlaceholder(nativeRun.appCommit)
      ? ''
      : 'nativeRun.appCommit must be a git commit hash',
    normalizePathForComparison(nativeRun.screenshotSet) === normalizePathForComparison(screenshotsDir)
      ? ''
      : 'nativeRun.screenshotSet must match --screenshots-dir',
    startedAtOk ? '' : 'nativeRun.startedAt must be an ISO timestamp',
    completedAtOk ? '' : 'nativeRun.completedAt must be an ISO timestamp',
    startedAtOk && completedAtOk && Date.parse(completedAt) > Date.parse(startedAt)
      ? ''
      : startedAtOk && completedAtOk ? 'nativeRun.completedAt must be after nativeRun.startedAt' : '',
    nativeRun.sameNativeRunConfirmed === true ? '' : 'nativeRun.sameNativeRunConfirmed must be true',
    nativeRun.allScreenshotsFromSameRunConfirmed === true ? '' : 'nativeRun.allScreenshotsFromSameRunConfirmed must be true',
  ].filter(Boolean);
  const errors = [
    payload?.ok === true ? '' : 'native UI readiness ok must be true',
    String(payload?.reviewer || '').trim().length >= 2 ? '' : 'native UI readiness reviewer is required',
    payload?.device === expectedDevice ? '' : `native UI readiness device must match --device ${expectedDevice}`,
    payload?.baseUrl === expectedBaseUrl ? '' : `native UI readiness baseUrl must match --base-url ${expectedBaseUrl}`,
    reviewedAtOk ? '' : 'native UI readiness reviewedAt must be an ISO timestamp',
    missingScreenshots.length ? `native UI readiness screenshots missing or mismatched: ${missingScreenshots.join(', ')}` : '',
    missingIpadScreenshots.length ? `native UI readiness ipadScreenshots missing or mismatched: ${missingIpadScreenshots.join(', ')}` : '',
    nativeRunErrors.length ? `native UI readiness nativeRun metadata invalid: ${nativeRunErrors.join('; ')}` : '',
    missingChecks.length ? `native UI readiness checks must be true: ${missingChecks.join(', ')}` : '',
    failedDefects.length ? `native UI readiness defects must be false: ${failedDefects.join(', ')}` : '',
    screenReviewErrors.length ? `native UI readiness screenReviews invalid: ${screenReviewErrors.join('; ')}` : '',
    ipadScreenReviewErrors.length ? `native UI readiness ipadScreenReviews invalid: ${ipadScreenReviewErrors.join('; ')}` : '',
  ].filter(Boolean);

  return {
    file,
    present: true,
    ok: errors.length === 0,
    requiredNativeRunMetadata: declaredRunMetadata,
    nativeRun,
    reviewer: String(payload?.reviewer || '').trim() || null,
    device: payload?.device || null,
    baseUrl: payload?.baseUrl || null,
    reviewedAt: payload?.reviewedAt || null,
    screenshots,
    ipadScreenshots,
    checks,
    defects,
    screenReviews,
    ipadScreenReviews,
    errors,
  };
}

export async function collectIosNativeUiEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  if (args.operatorChecklist && !args.report) return writeOperatorChecklist(args);

  const [source, appSmoke, smoke, xcodeProject, screenshots] = await Promise.all([
    collectSourceState(),
    runSwiftSmoke('QwishAppSmoke', args.skipSmoke),
    runSwiftSmoke('QwishUISmoke', args.skipSmoke),
    runXcodeProjectCheck(args.skipXcodebuild),
    collectScreenshots(args.screenshotsDir),
  ]);
  const nativeUiReadiness = await nativeUiReadinessState(args.screenshotsDir, args.device, args.baseUrl, screenshots);
  const nativeDeliveryAudit = await collectNativeDeliveryAudit(source);
  let operatorChecklist = null;
  if (args.operatorChecklist) {
    const checklistResult = await writeOperatorChecklist(args);
    operatorChecklist = checklistResult.operatorChecklist;
  }
  const missingScreens = REQUIRED_SCREENS.filter(screen => source.screens[screen] !== true);
  const missingAppEntry = Object.entries(source.appEntry).filter(([, value]) => value !== true).map(([key]) => key);
  const missingScreenshots = screenshots.filter(item => item.present !== true).map(item => item.fileName || item.screen);
  const invalidScreenshots = screenshots.filter(item => item.present === true && item.ok !== true).map(item => item.fileName || item.screen);
  const screenshotContent = screenshotContentUniqueness(screenshots);
  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    String(args.device || '').trim().length < 4 ? 'missing --device simulator/device note' : '',
    !validHttpUrl(args.baseUrl) ? 'missing or invalid --base-url' : '',
    appSmoke.ok ? '' : `QwishAppSmoke did not pass${appSmoke.error ? `: ${appSmoke.error}` : ''}`,
    smoke.ok ? '' : `QwishUISmoke did not pass${smoke.error ? `: ${smoke.error}` : ''}`,
    xcodeProject.ok ? '' : `xcodebuild project readiness did not pass${xcodeProject.error ? `: ${xcodeProject.error}` : ''}`,
    nativeDeliveryAudit.ok ? '' : nativeDeliveryAudit.errors.join('; '),
    source.noWebViewWrapper ? '' : `WebView wrapper markers found: ${source.wrapperMatches.map(item => `${item.file}:${item.matched}`).join(', ')}`,
    missingAppEntry.length ? `missing SwiftUI app entry source: ${missingAppEntry.join(', ')}` : '',
    missingScreens.length ? `missing SwiftUI screen source: ${missingScreens.join(', ')}` : '',
    missingScreenshots.length ? `missing simulator/device screenshots: ${missingScreenshots.join(', ')}` : '',
    invalidScreenshots.length ? `invalid simulator/device screenshots: ${invalidScreenshots.join(', ')}` : '',
    screenshotContent.ok ? '' : `duplicate native UI screenshots: ${screenshotContent.duplicates.map(item => `${item.kind}.${item.screen} duplicates ${item.duplicateOf.kind}.${item.duplicateOf.screen}`).join('; ')}`,
    nativeUiReadiness.ok ? '' : `native UI readiness attestation failed: ${nativeUiReadiness.errors.join('; ')}`,
  ].filter(Boolean);
  const ok = errors.length === 0;

  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [8, 9, 10, 11, 12],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    device: String(args.device || '').trim() || null,
    baseUrl: args.baseUrl || null,
    noWebViewWrapper: source.noWebViewWrapper,
    nativeDeliveryAudit,
    appEntry: source.appEntry,
    screens: source.screens,
    appSmoke: {
      ok: appSmoke.ok,
      skipped: appSmoke.skipped,
      stdoutTail: appSmoke.stdout.split('\n').slice(-8).join('\n'),
      stderrTail: appSmoke.stderr.split('\n').slice(-8).join('\n'),
      error: appSmoke.error,
    },
    smoke: {
      ok: smoke.ok,
      skipped: smoke.skipped,
      stdoutTail: smoke.stdout.split('\n').slice(-8).join('\n'),
      stderrTail: smoke.stderr.split('\n').slice(-8).join('\n'),
      error: smoke.error,
    },
    xcodeProject,
    screenshotsDir: args.screenshotsDir || null,
    operatorChecklist,
    screenshots,
    screenshotContent,
    screenshotContentUnique: screenshotContent.ok,
    nativeUiReadiness,
    sourceFiles: source.files,
    wrapperMatches: source.wrapperMatches,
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
    const result = await collectIosNativeUiEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] iOS native UI operator checklist written: ${result.operatorChecklist}`);
    } else if (result.ok) {
      console.log('[OK] iOS native UI evidence is complete');
    } else {
      console.error(`[NO-GO] iOS native UI evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-native-ui-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
