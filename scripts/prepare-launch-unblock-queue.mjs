#!/usr/bin/env node
import 'dotenv/config';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runLaunchGate } from './launch-gate.mjs';
import { collectIosLaunchGate } from './ios-launch-gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const DEFAULT_BACKUP_ROOT = process.env.PET_PARADISE_BACKUP_ROOT || '/Users/ng/pet-paradise-prelaunch-backups';
const ARTIFACT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const IOS_NATIVE_UI_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const IOS_NATIVE_UI_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const IOS_STOREKIT_REVIEWS = [
  'ios-storekit-product-fetch',
  'ios-storekit-membership-purchase',
  'ios-storekit-coin-pack-purchase',
  'ios-storekit-starshop-purchase',
  'ios-storekit-rename-card-purchase',
  'ios-storekit-restore-purchase',
  'ios-storekit-backend-verification',
];
const IOS_STOREKIT_READINESS = 'ios-storekit-launch-readiness';
const IOS_ANIMATION_REVIEWS = [
  'ios-animation-movement',
  'ios-animation-capture',
  'ios-animation-battle',
  'ios-animation-gacha',
];
const REPO_PATH_DIRECTORIES = ['docs', 'ios-native', 'public', 'server', 'scripts', 'test'];

const NEXT_COMMANDS = {
  web: {
    'firewall-https': [
      '# Optional cutover pack: writes DNS/TLS/firewall/reverse-proxy checklist, Caddy/Nginx templates, and the matching iOS App Store reviewer backend evidence command.',
      'npm run prelaunch:network-cutover-pack -- \\',
      '  --operator "NG" \\',
      '  --domain qwish.example.com \\',
      '  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\',
      '  --test-account "<review test account stored in App Store Connect notes>" \\',
      '  --iap-notes "<StoreKit sandbox products and reviewer IAP notes>" \\',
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
      '',
      '# If this is part of the final human field run, the Web field capture coordinator prepares network cutover and E2E packs together.',
      'bash docs/prelaunch/manual-e2e-field-capture-YYYY-MM-DD.sh',
    ],
    'manual-e2e-happy-path': [
      '# Optional run pack: bundles preflights, operator checklist, artifact paths, and the final evidence command.',
      'npm run prelaunch:manual-e2e-run-pack -- \\',
      '  --operator "NG" \\',
      '  --url https://qwish.example.com \\',
      '  --browser "Chrome / MacBook Air" \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# After the run pack is written, use the Web field capture coordinator during the human Happy Path session.',
      'bash docs/prelaunch/manual-e2e-field-capture-YYYY-MM-DD.sh',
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
      '  --browser "Chrome / MacBook Air" \\',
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
      '# Optional human review board: show 15 cases, formal/candidate artifacts, and fail-closed readiness draft in one HTML page.',
      'npm run prelaunch:manual-e2e-review-board -- \\',
      '  --operator "NG" \\',
      '  --url https://qwish.example.com \\',
      '  --browser "Chrome / MacBook Air" \\',
      '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
      '  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional fail-closed launch readiness template for the formal artifact directory.',
      'npm run prelaunch:manual-e2e-readiness-template -- \\',
      '  --operator "NG" \\',
      '  --url https://qwish.example.com \\',
      '  --browser "Chrome / MacBook Air" \\',
      '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
      '  --json',
      '',
      '# If formal artifacts, final URL, or launch readiness are unclear:',
      'npm run prelaunch:manual-e2e-diagnostics -- \\',
      '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
      '  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
      '  --url https://qwish.example.com \\',
      '  --browser "Chrome / MacBook Air" \\',
      '  --report docs/prelaunch/manual-e2e-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      '# After one human run has covered all 15 Happy Paths, saved artifacts, filled manualRun metadata, and completed manual-e2e-launch-readiness.json:',
      'npm run prelaunch:manual-e2e-evidence -- \\',
      '  --operator "NG" \\',
      '  --url https://qwish.example.com \\',
      '  --browser "Chrome / MacBook Air" \\',
      '  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \\',
      '  --all-pass \\',
      '  --animation-reviewed \\',
      '  --rewards-reviewed \\',
      '  --feel-reviewed \\',
      '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
      '  --require-artifacts \\',
      '  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: manual-e2e-launch-readiness.json" \\',
      '  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    'browser-matrix': [
      'npm run prelaunch:browser-matrix-evidence -- \\',
      '  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-YYYY-MM-DD.md \\',
      '  --json',
      '',
      '# If Edge is installed but cannot open or edge-home.png is missing:',
      'npm run prelaunch:edge-diagnostics -- \\',
      '  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD \\',
      '  --url https://qwish.example.com \\',
      '  --probe-launch \\',
      '  --probe-screencapture \\',
      '  --timeout-ms 6000 \\',
      '  --report docs/prelaunch/edge-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      '# After Chrome / Firefox / Edge have each opened the target page and saved screenshots:',
      'npm run prelaunch:browser-matrix-evidence -- \\',
      '  --operator "NG" \\',
      '  --url https://qwish.example.com \\',
      '  --chrome "Chrome / pass: screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/chrome-home.png" \\',
      '  --firefox "Firefox / pass: screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/firefox-home.png" \\',
      '  --edge "Edge / pass: screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/edge-home.png" \\',
      '  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD \\',
      '  --require-screenshots \\',
      '  --probe-installed \\',
      '  --require-installed \\',
      '  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
  },
  ios: {
    'ios-native-ui': [
      '# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.',
      'npm run ios:native-run-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.',
      'bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh',
      '',
      '# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.',
      'npm run ios:native-review-board -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional native UI capture pack: writes a prompted Xcode/simulator screenshot helper.',
      'npm run ios:native-ui-capture-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone 15 Pro" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional fail-closed JSON templates: create readiness files to fill after real native review.',
      'npm run ios:readiness-templates -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# If full Xcode or simulator screenshots are missing:',
      'npm run ios:xcode-diagnostics -- \\',
      '  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --report docs/prelaunch/ios-xcode-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      '# After full Xcode, simulator/device, native screenshots, same-run nativeRun metadata, and ios-native-ui-launch-readiness.json are ready:',
      'npm run ios:native-ui-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --base-url https://qwish.example.com \\',
      '  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    'ios-storekit': [
      '# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.',
      'npm run ios:native-run-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.',
      'bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh',
      '',
      '# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.',
      'npm run ios:native-review-board -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional StoreKit review pack: writes fail-closed JSON templates and a sandbox capture helper.',
      'npm run ios:storekit-review-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# During the real StoreKit sandbox/TestFlight run, record transaction/order/restore/backend fields.',
      'bash docs/prelaunch/ios-storekit-sandbox-capture-YYYY-MM-DD.sh',
      '',
      '# Optional fail-closed JSON templates: create readiness files to fill after real StoreKit review.',
      'npm run ios:readiness-templates -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# If StoreKit product catalog, local manifest, or review files are unclear:',
      'npm run ios:storekit-diagnostics -- \\',
      '  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
      '  --report docs/prelaunch/ios-storekit-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      '# After App Store Connect/local StoreKit, sandbox review files, same-run storekitRun metadata, and ios-storekit-launch-readiness.json are ready:',
      'npm run ios:storekit-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    'ios-native-animation': [
      '# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.',
      'npm run ios:native-run-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.',
      'bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh',
      '',
      '# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.',
      'npm run ios:native-review-board -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional animation review pack: writes native media guide and fail-closed visual-quality template.',
      'npm run ios:animation-review-pack -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --renderer "SwiftUI Canvas" \\',
      '  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# Optional fail-closed JSON templates: create visual-quality attestation to fill after real native review.',
      'npm run ios:readiness-templates -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# If native visual review files are missing or unclear:',
      'npm run ios:animation-diagnostics -- \\',
      '  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
      '  --report docs/prelaunch/ios-animation-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      '# After movement / capture / battle / gacha native visual files, same-run capture metadata, and reduced-motion review are ready:',
      'npm run ios:animation-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --renderer "SwiftUI Canvas" \\',
      '  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    'ios-app-store-assets': [
      '# If the blocker is the reviewer backend, generate the coordinated final-domain cutover pack first so Web HTTPS and App Store Review Notes use the same public backend.',
      'npm run prelaunch:network-cutover-pack -- \\',
      '  --operator "NG" \\',
      '  --domain qwish.example.com \\',
      '  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\',
      '  --test-account "<review test account stored in App Store Connect notes>" \\',
      '  --iap-notes "<StoreKit sandbox products and reviewer IAP notes>" \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      'npm run ios:app-store-review-pack -- \\',
      '  --operator "NG" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --test-account "<review test account stored in App Store Connect notes>" \\',
      '  --iap-notes "<StoreKit sandbox notes>" \\',
      '  --output-dir docs/prelaunch \\',
      '  --json',
      '',
      '# After the pack is generated, run its screenshot helper and SHA binder, then fill ios-app-store-submission-readiness.json by hand.',
      'bash docs/prelaunch/ios-app-store-screenshot-capture-YYYY-MM-DD.sh',
      'node docs/prelaunch/ios-app-store-bind-readiness-YYYY-MM-DD.mjs',
      '',
      '# If App Store screenshots, reviewer backend notes, or submission readiness are unclear:',
      'npm run ios:app-store-diagnostics -- \\',
      '  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \\',
      '  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \\',
      '  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \\',
      '  --report docs/prelaunch/ios-app-store-diagnostics-YYYY-MM-DD.json \\',
      '  --json',
      '',
      'npm run ios:app-store-evidence -- \\',
      '  --operator "NG" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --test-account "<review test account>" \\',
      '  --iap-notes "<StoreKit sandbox notes>" \\',
      '  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \\',
      '  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
  },
};

const PRIORITY = {
  'firewall-https': 5,
  'manual-e2e-happy-path': 10,
  'browser-matrix': 20,
  'ios-native-ui': 30,
  'ios-storekit': 40,
  'ios-native-animation': 50,
  'ios-app-store-assets': 60,
};

const SUPPORTING_EVIDENCE_PREFIXES = {
  'firewall-https': [
    { label: 'Network/HTTPS evidence', prefix: 'network-evidence-', suffix: '.json' },
  ],
  'manual-e2e-happy-path': [
    { label: 'Manual E2E operator checklist', prefix: 'manual-e2e-operator-checklist-', suffix: '.md' },
    { label: 'Manual E2E run pack', prefix: 'manual-e2e-run-pack-', suffix: '.json' },
    { label: 'Manual E2E artifact pack', prefix: 'manual-e2e-artifact-pack-', suffix: '.json' },
    { label: 'Manual E2E fixture readiness', prefix: 'manual-e2e-fixtures-', suffix: '.json' },
    { label: 'Manual E2E API readiness', prefix: 'manual-e2e-api-readiness-', suffix: '.json' },
    { label: 'Manual E2E readiness preflight', prefix: 'manual-e2e-readiness-', suffix: '.json' },
    { label: 'Manual E2E candidate artifacts', prefix: 'manual-e2e-candidate-artifacts-', suffix: '.json', excludeIncludes: ['candidate-artifacts-validation'] },
    { label: 'Manual E2E candidate validation', prefix: 'manual-e2e-candidate-artifacts-validation-', suffix: '.json' },
    { label: 'Manual E2E review board', prefix: 'manual-e2e-review-board-', suffix: '.json' },
    { label: 'Manual E2E diagnostics', prefix: 'manual-e2e-diagnostics-', suffix: '.json' },
    { label: 'Shop/gacha layout diagnostics', prefix: 'shop-gacha-layout-diagnostics-', suffix: '.json' },
  ],
  'browser-matrix': [
    { label: 'Browser matrix operator checklist', prefix: 'browser-matrix-operator-checklist-', suffix: '.md' },
    { label: 'Edge diagnostics', prefix: 'edge-diagnostics-', suffix: '.json' },
  ],
  'ios-native-ui': [
    { label: 'iOS native run pack', prefix: 'ios-native-run-pack-', suffix: '.json' },
    { label: 'iOS native review board', prefix: 'ios-native-review-board-', suffix: '.json' },
    { label: 'iOS native UI capture pack', prefix: 'ios-native-ui-capture-pack-', suffix: '.json' },
    { label: 'iOS native UI operator checklist', prefix: 'ios-native-ui-operator-checklist-', suffix: '.md' },
    { label: 'iOS Xcode diagnostics', prefix: 'ios-xcode-diagnostics-', suffix: '.json' },
    { label: 'iOS SwiftPM smoke evidence', prefix: 'ios-swiftpm-smoke-', suffix: '.json' },
  ],
  'ios-storekit': [
    { label: 'iOS native run pack', prefix: 'ios-native-run-pack-', suffix: '.json' },
    { label: 'iOS native review board', prefix: 'ios-native-review-board-', suffix: '.json' },
    { label: 'iOS StoreKit review pack', prefix: 'ios-storekit-review-pack-', suffix: '.json' },
    { label: 'iOS StoreKit operator checklist', prefix: 'ios-storekit-operator-checklist-', suffix: '.md' },
    { label: 'iOS StoreKit diagnostics', prefix: 'ios-storekit-diagnostics-', suffix: '.json' },
    { label: 'iOS SwiftPM smoke evidence', prefix: 'ios-swiftpm-smoke-', suffix: '.json' },
  ],
  'ios-native-animation': [
    { label: 'iOS native run pack', prefix: 'ios-native-run-pack-', suffix: '.json' },
    { label: 'iOS native review board', prefix: 'ios-native-review-board-', suffix: '.json' },
    { label: 'iOS animation review pack', prefix: 'ios-animation-review-pack-', suffix: '.json' },
    { label: 'iOS animation operator checklist', prefix: 'ios-animation-operator-checklist-', suffix: '.md' },
    { label: 'iOS animation diagnostics', prefix: 'ios-animation-diagnostics-', suffix: '.json' },
    { label: 'iOS SwiftPM smoke evidence', prefix: 'ios-swiftpm-smoke-', suffix: '.json' },
  ],
};

function usage() {
  return `Usage: node scripts/prepare-launch-unblock-queue.mjs [options]

Runs Web launch:gate and iOS ios:gate, then writes one combined unblock queue
for the remaining human/device evidence. This command never marks evidence as
passed by itself; it only organizes current blockers and their next commands.

Options:
  --latest <file>                    prelaunch latest pointer
  --native-ui-evidence <file>        iOS native UI evidence, default latest docs/prelaunch/ios-native-ui-evidence-*.json
  --storekit-evidence <file>         iOS StoreKit evidence, default latest docs/prelaunch/ios-storekit-evidence-*.json
  --animation-evidence <file>        iOS animation evidence, default latest docs/prelaunch/ios-animation-evidence-*.json
  --app-store-evidence <file>        iOS App Store evidence, default latest docs/prelaunch/ios-app-store-evidence-*.json
  --output-dir <dir>                 output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>          filename label, default Asia/Shanghai today
  --json                             print JSON
  --help                             show this help

Example:
  npm run launch:unblock-queue -- \\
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
    nativeUiEvidence: '',
    storekitEvidence: '',
    animationEvidence: '',
    appStoreEvidence: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--native-ui-evidence') args.nativeUiEvidence = argv[++i];
    else if (arg === '--storekit-evidence') args.storekitEvidence = argv[++i];
    else if (arg === '--animation-evidence') args.animationEvidence = argv[++i];
    else if (arg === '--app-store-evidence') args.appStoreEvidence = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['latest', 'outputDir', 'dateLabel']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of ['nativeUiEvidence', 'storekitEvidence', 'animationEvidence', 'appStoreEvidence']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }

  for (const key of ['latest', 'nativeUiEvidence', 'storekitEvidence', 'animationEvidence', 'appStoreEvidence', 'outputDir']) {
    if (args[key]) args[key] = path.resolve(ROOT, args[key]);
  }
  return args;
}

async function pathExists(file) {
  if (!file) return false;
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function latestEvidence(prefix) {
  if (!(await pathExists(PRELAUNCH_DIR))) return '';
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

async function latestPrelaunchFile(prefix, suffix, options = {}) {
  if (!(await pathExists(PRELAUNCH_DIR))) return '';
  const excludeIncludes = options.excludeIncludes || [];
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries
    .filter(name => name.startsWith(prefix) && name.endsWith(suffix))
    .filter(name => !excludeIncludes.some(excluded => name.includes(excluded)))
    .sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

async function readJsonSummary(file) {
  if (!file || path.extname(file).toLowerCase() !== '.json') return null;
  try {
    const payload = JSON.parse(await readFile(file, 'utf8'));
    const summary = [];
    if (typeof payload.ok === 'boolean') summary.push(`ok=${payload.ok}`);
    if (payload.status) summary.push(`status=${payload.status}`);
    if (payload.publicUrl?.classification) summary.push(`publicUrl=${payload.publicUrl.classification}`);
    else if (payload.publicUrl?.temporaryTunnel === true) summary.push('publicUrl=temporary-tunnel');
    else if (payload.publicUrl?.privateOrLocal === true) summary.push('publicUrl=private-or-local');
    if (Array.isArray(payload.errors) && payload.errors.length) summary.push(`errors=${payload.errors.length}`);
    if (payload.hpReadinessSummary) {
      summary.push(`hpReadiness=${Number(payload.hpReadinessSummary.passed || 0)}/${Number(payload.hpReadinessSummary.total || 0)}`);
    }
    if (payload.preflightSummary) {
      summary.push(`preflights=${Number(payload.preflightSummary.passed || 0)}/${Number(payload.preflightSummary.total || 0)}`);
    }
    if (payload.checkSummary) {
      summary.push(`apiReadiness=${Number(payload.checkSummary.passed || 0)}/${Number(payload.checkSummary.total || 0)}`);
    }
    if (payload.artifactManifest?.requiredCases) {
      summary.push(`cases=${Number(payload.artifactManifest.requiredCases || 0)}`);
    }
    if (Array.isArray(payload.requiredArtifacts)) {
      const present = payload.requiredArtifacts.filter(item => item.present === true).length;
      summary.push(`formalArtifacts=${present}/${payload.requiredArtifacts.length}`);
    }
    if (payload.manualE2eCandidateArtifacts?.enabled === true) {
      summary.push(`candidateArtifacts=${Number(payload.manualE2eCandidateArtifacts.caseCount || 0)}/${Number(payload.manualE2eCandidateArtifacts.requiredHappyPaths || 0)}`);
    }
    if (payload.validation?.caseCount !== undefined) {
      summary.push(`validatedArtifacts=${Number(payload.validation.caseCount || 0)}/${Number(payload.validation.requiredHappyPaths || 0)}`);
    }
    if (payload.candidateArtifactsPresent !== undefined && payload.requiredCases !== undefined) {
      summary.push(`candidateArtifacts=${Number(payload.candidateArtifactsPresent || 0)}/${Number(payload.requiredCases || 0)}`);
    }
    if (payload.formalArtifactsPresent !== undefined && payload.requiredCases !== undefined) {
      summary.push(`formalArtifacts=${Number(payload.formalArtifactsPresent || 0)}/${Number(payload.requiredCases || 0)}`);
    }
    if (payload.artifactValidation) {
      summary.push(`formalArtifacts=${Number(payload.artifactValidation.valid || 0)}/${Number(payload.artifactValidation.total || 0)}`);
      if (Array.isArray(payload.artifactValidation.missing) && payload.artifactValidation.missing.length) {
        summary.push(`missingArtifacts=${payload.artifactValidation.missing.length}`);
      }
    }
    if (Number.isFinite(Number(payload.requiredScreenshots))) summary.push(`screens=${Number(payload.requiredScreenshots)}`);
    else if (Array.isArray(payload.requiredScreens)) summary.push(`screens=${payload.requiredScreens.length}`);
    else if (payload.requiredScreens !== undefined) summary.push(`screens=${Number(payload.requiredScreens || 0)}`);
    if (Array.isArray(payload.requiredReviews)) summary.push(`reviews=${payload.requiredReviews.length}`);
    else if (payload.requiredReviews !== undefined) summary.push(`reviews=${Number(payload.requiredReviews || 0)}`);
    if (payload.replacesManualEvidence === false) summary.push('replacesManualEvidence=false');
    if (payload.replacesManualSignoff === false) summary.push('replacesManualSignoff=false');
    if (payload.replacesIosGateEvidence === false) summary.push('replacesIosGateEvidence=false');
    if (payload.replacesNativeUiEvidence === false) summary.push('replacesNativeUiEvidence=false');
    if (payload.replacesStoreKitEvidence === false) summary.push('replacesStoreKitEvidence=false');
    if (payload.replacesAnimationEvidence === false) summary.push('replacesAnimationEvidence=false');
    if (payload.notLaunchEvidence === true) summary.push('notLaunchEvidence=true');
    if (payload.readinessDraftWritten !== undefined) summary.push(`readinessDraftWritten=${payload.readinessDraftWritten === true}`);
    if (payload.readinessDraftPreserved !== undefined) summary.push(`readinessDraftPreserved=${payload.readinessDraftPreserved === true}`);
    if (payload.requiresLaunchReadiness === true) summary.push('requiresLaunchReadiness=true');
    if (payload.requiresNativeRun === true) summary.push('requiresNativeRun=true');
    if (payload.requiresHumanReadiness === true || payload.requiresHumanRun === true) summary.push('requiresHumanReview=true');
    if (Array.isArray(payload.recommendations) && payload.recommendations.length) summary.push(`recommendations=${payload.recommendations.length}`);
    if (payload.targetUrl?.ok === true) summary.push(`targetUrl=${payload.targetUrl.status || 'ok'}`);
    if (payload.screencapture?.enabled === true) {
      summary.push(`screencapture=${payload.screencapture.ok === true ? 'pass' : 'fail'}`);
    }
    if (payload.screenshots && Array.isArray(payload.screenshots.items)) {
      const valid = Number(payload.screenshots.valid ?? payload.screenshots.items.filter(item => item.ok === true).length);
      const total = Number(payload.screenshots.total ?? payload.screenshots.items.length);
      summary.push(`screenshots=${valid}/${total}`);
      if (Array.isArray(payload.screenshots.invalid) && payload.screenshots.invalid.length) {
        summary.push(`invalidScreenshots=${payload.screenshots.invalid.length}`);
      }
    }
    if (Array.isArray(payload.reviews?.missing) && payload.reviews.missing.length) summary.push(`missing=${payload.reviews.missing.length}`);
    if (payload.swift?.ok === true) summary.push('swift=pass');
    if (Array.isArray(payload.products)) {
      const passed = payload.products.filter(item => item.ok === true).length;
      summary.push(`products=${passed}/${payload.products.length}`);
    }
    if (payload.nativeDeliveryAudit) {
      summary.push(`nativeDeliveryAudit=${payload.nativeDeliveryAudit.ok === true ? 'pass' : 'fail'}`);
      if (Array.isArray(payload.nativeDeliveryAudit.forbiddenWrapperMatches) || Array.isArray(payload.nativeDeliveryAudit.forbiddenDependencyMatches)) {
        const wrapperMatches = Number(payload.nativeDeliveryAudit.forbiddenWrapperMatches?.length || 0)
          + Number(payload.nativeDeliveryAudit.forbiddenDependencyMatches?.length || 0);
        summary.push(`wrapperMatches=${wrapperMatches}`);
      }
    }
    if (payload.reviewValidation) {
      summary.push(`reviewFiles=${Number(payload.reviewValidation.valid || 0)}/${Number(payload.reviewValidation.total || 0)}`);
      if (Array.isArray(payload.reviewValidation.invalidReviewFiles) && payload.reviewValidation.invalidReviewFiles.length) {
        summary.push(`invalidReviewFiles=${payload.reviewValidation.invalidReviewFiles.length}`);
      }
    }
    if (Array.isArray(payload.runs) && payload.runs.length) {
      const passed = payload.runs.filter(run => run.ok === true).length;
      const overflowMax = Math.max(0, ...payload.runs.map(run => Number(run.measurement?.horizontalOverflowPx || 0)));
      const brokenImages = payload.runs.reduce((total, run) => total + Number(run.measurement?.brokenImages?.length || 0), 0);
      summary.push(`layoutRuns=${passed}/${payload.runs.length}`);
      summary.push(`overflowMax=${overflowMax}`);
      summary.push(`brokenImages=${brokenImages}`);
      if (Array.isArray(payload.consoleErrors)) summary.push(`consoleErrors=${payload.consoleErrors.length}`);
      if (Array.isArray(payload.runtimeExceptions)) summary.push(`runtimeExceptions=${payload.runtimeExceptions.length}`);
      if (Array.isArray(payload.networkFailures)) summary.push(`networkFailures=${payload.networkFailures.length}`);
    }
    if (payload.readiness) {
      summary.push(`readiness=${payload.readiness.ok === true ? 'pass' : 'fail'}`);
    }
    return summary.join(', ') || null;
  } catch (err) {
    return `unreadable: ${err?.message || err}`;
  }
}

async function readJsonOptional(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function existingFileForExtensions(dir, basename, extensions = ARTIFACT_EXTENSIONS) {
  for (const extension of extensions) {
    const file = path.join(dir, `${basename}${extension}`);
    if (await pathExists(file)) return file;
  }
  return null;
}

async function artifactItem({ id, label, expectedFile, expectedPattern, extensions = ARTIFACT_EXTENSIONS }) {
  let foundFile = null;
  if (expectedFile) {
    foundFile = await pathExists(expectedFile) ? expectedFile : null;
  } else if (expectedPattern?.dir && expectedPattern?.basename) {
    foundFile = await existingFileForExtensions(expectedPattern.dir, expectedPattern.basename, extensions);
  }
  return {
    id,
    label,
    expected: expectedFile ? rel(expectedFile) : rel(path.join(expectedPattern.dir, `${expectedPattern.basename}{${extensions.join(',')}}`)),
    exists: Boolean(foundFile),
    file: foundFile ? rel(foundFile) : null,
  };
}

async function manualE2eRequiredArtifacts(dateLabel) {
  const manifestFile = path.join(ROOT, 'docs/E2E_ARTIFACT_MANIFEST.json');
  const manifest = await readJsonOptional(manifestFile);
  const artifactDir = path.join(ROOT, `docs/prelaunch/manual-e2e-artifacts-${dateLabel}`);
  const extensions = Array.isArray(manifest?.requiredExtensions) ? manifest.requiredExtensions : ARTIFACT_EXTENSIONS;
  const cases = Array.isArray(manifest?.cases) ? manifest.cases : [];
  const caseArtifacts = await Promise.all(cases.map(testCase => artifactItem({
    id: testCase.id,
    label: testCase.title,
    expectedPattern: { dir: artifactDir, basename: testCase.artifactBasename || testCase.id },
    extensions,
  })));
  const readinessFile = path.join(artifactDir, 'manual-e2e-launch-readiness.json');
  const readinessExists = await pathExists(readinessFile);
  return [
    ...caseArtifacts,
    {
      id: 'manual-e2e-launch-readiness',
      label: 'Manual E2E launch readiness attestation',
      expected: rel(readinessFile),
      exists: readinessExists,
      file: readinessExists ? rel(readinessFile) : null,
    },
  ];
}

async function browserMatrixRequiredArtifacts(gate, dateLabel) {
  const screenshotDir = path.join(ROOT, `docs/prelaunch/browser-matrix-screenshots-${dateLabel}`);
  const screenshots = gate.details?.screenshots || {};
  return Promise.all(['chrome', 'firefox', 'edge'].map(browser => artifactItem({
    id: `${browser}-home`,
    label: `${browser} home screenshot`,
    expectedFile: screenshots[browser]?.expectedFile || path.join(screenshotDir, `${browser}-home.png`),
  })));
}

async function iosNativeUiRequiredArtifacts(dateLabel) {
  const screenshotDir = path.join(ROOT, `docs/prelaunch/ios-native-ui-screenshots-${dateLabel}`);
  const screenshotArtifacts = await Promise.all(IOS_NATIVE_UI_SCREENS.map(screen => artifactItem({
    id: `ios-native-ui-${screen}`,
    label: `${screen} native UI screenshot`,
    expectedFile: path.join(screenshotDir, `ios-native-ui-${screen}.png`),
  })));
  const ipadScreenshotArtifacts = await Promise.all(IOS_NATIVE_UI_IPAD_SCREENS.map(screen => artifactItem({
    id: `ios-native-ui-ipad-${screen}`,
    label: `iPad ${screen} native UI screenshot`,
    expectedFile: path.join(screenshotDir, `ios-native-ui-ipad-${screen}.png`),
  })));
  const readinessFile = path.join(screenshotDir, 'ios-native-ui-launch-readiness.json');
  const readinessExists = await pathExists(readinessFile);
  return [
    ...screenshotArtifacts,
    ...ipadScreenshotArtifacts,
    {
      id: 'ios-native-ui-launch-readiness',
      label: 'iOS native UI launch readiness attestation',
      expected: rel(readinessFile),
      exists: readinessExists,
      file: readinessExists ? rel(readinessFile) : null,
    },
  ];
}

async function iosStorekitRequiredArtifacts(dateLabel) {
  const reviewDir = path.join(ROOT, `docs/prelaunch/ios-storekit-review-${dateLabel}`);
  const reviewItems = await Promise.all(IOS_STOREKIT_REVIEWS.map(review => artifactItem({
    id: review,
    label: `${review} sandbox review`,
    expectedFile: path.join(reviewDir, `${review}.json`),
  })));
  const readinessFile = path.join(reviewDir, `${IOS_STOREKIT_READINESS}.json`);
  const readinessExists = await pathExists(readinessFile);
  return [
    ...reviewItems,
    {
      id: IOS_STOREKIT_READINESS,
      label: 'iOS StoreKit launch readiness attestation',
      expected: rel(readinessFile),
      exists: readinessExists,
      file: readinessExists ? rel(readinessFile) : null,
    },
  ];
}

async function iosAnimationRequiredArtifacts(dateLabel) {
  const reviewDir = path.join(ROOT, `docs/prelaunch/ios-animation-review-${dateLabel}`);
  return Promise.all(IOS_ANIMATION_REVIEWS.map(review => artifactItem({
    id: review,
    label: `${review} native visual review`,
    expectedPattern: { dir: reviewDir, basename: review },
    extensions: ARTIFACT_EXTENSIONS,
  })));
}

async function requiredArtifactsFor(gate, dateLabel) {
  if (gate.id === 'manual-e2e-happy-path') return manualE2eRequiredArtifacts(dateLabel);
  if (gate.id === 'browser-matrix') return browserMatrixRequiredArtifacts(gate, dateLabel);
  if (gate.id === 'ios-native-ui') return iosNativeUiRequiredArtifacts(dateLabel);
  if (gate.id === 'ios-storekit') return iosStorekitRequiredArtifacts(dateLabel);
  if (gate.id === 'ios-native-animation') return iosAnimationRequiredArtifacts(dateLabel);
  return [];
}

function artifactSummary(items) {
  const existing = items.filter(item => item.exists).length;
  return {
    total: items.length,
    existing,
    missing: items.length - existing,
    missingIds: items.filter(item => !item.exists).map(item => item.id),
  };
}

async function supportingEvidenceFor(gateId) {
  const specs = SUPPORTING_EVIDENCE_PREFIXES[gateId] || [];
  const items = [];
  for (const spec of specs) {
    const file = await latestPrelaunchFile(spec.prefix, spec.suffix, {
      excludeIncludes: spec.excludeIncludes || [],
    });
    items.push({
      label: spec.label,
      file: file ? rel(file) : null,
      exists: Boolean(file),
      summary: file ? await readJsonSummary(file) : null,
    });
  }
  return items;
}

export function repoRelativePath(file) {
  if (!file) return null;
  const source = String(file);
  const normalized = source.replaceAll('\\', '/');
  if (!path.isAbsolute(source) && !/^[A-Za-z]:[\\/]/.test(source)) {
    return normalized.replace(/^\.\//, '');
  }

  const normalizedRoot = ROOT.replaceAll('\\', '/');
  if (normalized === normalizedRoot) return '.';
  if (normalized.startsWith(`${normalizedRoot}/`)) {
    return normalized.slice(normalizedRoot.length + 1);
  }

  for (const directory of REPO_PATH_DIRECTORIES) {
    const marker = `/${directory}/`;
    const index = normalized.lastIndexOf(marker);
    if (index >= 0) return normalized.slice(index + 1);
  }
  return path.relative(ROOT, source).split(path.sep).join('/');
}

function rel(file) {
  return repoRelativePath(file);
}

function nativeDeliveryAuditSummary(gate) {
  const details = gate.details || {};
  const audit = details.nativeDeliveryAudit;
  if (!audit && details.nativeDeliveryAuditOk === undefined) return null;

  const checks = audit?.checks || {};
  const checkEntries = Object.entries(checks);
  const failedChecks = checkEntries
    .filter(([, ok]) => ok !== true)
    .map(([name]) => name);
  const errors = Array.isArray(audit?.errors) ? audit.errors : [];
  const forbiddenWrapperMatches = Array.isArray(audit?.forbiddenWrapperMatches)
    ? audit.forbiddenWrapperMatches
    : [];
  const forbiddenDependencyMatches = Array.isArray(audit?.forbiddenDependencyMatches)
    ? audit.forbiddenDependencyMatches
    : [];
  const scannedFiles = Array.isArray(audit?.scannedFiles) ? audit.scannedFiles : [];

  return {
    ok: details.nativeDeliveryAuditOk === true && audit?.ok === true,
    checks: {
      passed: checkEntries.length - failedChecks.length,
      total: checkEntries.length,
      failed: failedChecks,
    },
    scannedFiles: scannedFiles.length,
    wrapperMatches: forbiddenWrapperMatches.length + forbiddenDependencyMatches.length,
    dependencyMatches: forbiddenDependencyMatches.length,
    evidenceFiles: audit?.evidenceFiles || {},
    errors,
  };
}

function nativeDeliveryAuditLine(gate) {
  const summary = nativeDeliveryAuditSummary(gate);
  if (!summary) return null;
  const result = summary.ok ? 'pass' : 'fail';
  const line = `Native delivery audit: ${result} (${summary.checks.passed}/${summary.checks.total} checks, scannedFiles=${summary.scannedFiles}, wrapperMatches=${summary.wrapperMatches})`;
  const problems = [
    ...summary.checks.failed.map(check => `failed check: ${check}`),
    ...summary.errors,
  ];
  return problems.length ? `${line}; ${problems.join('; ')}` : line;
}

function artifactManifestLine(manifest) {
  if (!manifest) return null;
  if (typeof manifest === 'string') return `Artifact manifest: ${manifest}`;
  if (typeof manifest !== 'object') return `Artifact manifest: ${String(manifest)}`;
  const parts = [];
  if (manifest.file) parts.push(rel(manifest.file));
  if ('ok' in manifest) parts.push(`ok=${manifest.ok === true}`);
  if ('requiredCases' in manifest) parts.push(`cases=${Number(manifest.requiredCases || 0)}`);
  if (Array.isArray(manifest.requiredExtensions) && manifest.requiredExtensions.length) {
    parts.push(`extensions=${manifest.requiredExtensions.join('/')}`);
  }
  if (Array.isArray(manifest.errors) && manifest.errors.length) parts.push(`errors=${manifest.errors.length}`);
  return `Artifact manifest: ${parts.length ? parts.join(', ') : JSON.stringify(manifest)}`;
}

function detailLines(gate) {
  const details = gate.details || {};
  const lines = [];
  if (details.expectedFile) lines.push(`Expected file: ${details.expectedFile}`);
  if (details.artifactManifest) lines.push(artifactManifestLine(details.artifactManifest));
  if (details.readinessPreflight) {
    const readiness = details.readinessPreflight;
    const file = rel(readiness.file);
    if (readiness.exists) {
      lines.push(`Readiness preflight: ${readiness.ok ? 'ready' : 'not ready'} (${readiness.caseCount || 0}/${readiness.requiredHappyPaths || 15} cases, file: ${file})`);
      lines.push(`Readiness replaces manual evidence: ${readiness.replacesManualEvidence === true ? 'yes' : 'no'}`);
    } else {
      lines.push('Readiness preflight: missing');
    }
  }
  const nativeAuditLine = nativeDeliveryAuditLine(gate);
  if (nativeAuditLine) lines.push(nativeAuditLine);
  if (Array.isArray(details.missingArtifacts) && details.missingArtifacts.length) {
    lines.push(`Missing artifacts: ${details.missingArtifacts.join(', ')}`);
  }
  if (details.screenshots && typeof details.screenshots === 'object') {
    const missingScreenshots = Object.values(details.screenshots)
      .filter(item => item && item.exists === false)
      .map(item => rel(item.expectedFile) || item.key)
      .filter(Boolean);
    if (missingScreenshots.length) lines.push(`Missing screenshots: ${missingScreenshots.join(', ')}`);
  }
  if (Array.isArray(details.missingScreens) && details.missingScreens.length) {
    lines.push(`Missing screens: ${details.missingScreens.join(', ')}`);
  }
  if (Array.isArray(details.missingReviews) && details.missingReviews.length) {
    lines.push(`Missing reviews: ${details.missingReviews.join(', ')}`);
  }
  if (Array.isArray(details.errors) && details.errors.length) {
    lines.push('Errors:');
    for (const error of details.errors) lines.push(`- ${error}`);
  }
  return lines;
}

async function queueItem({ platform, gate, dateLabel }) {
  const requiredArtifacts = await requiredArtifactsFor(gate, dateLabel);
  return {
    platform,
    id: gate.id,
    priority: PRIORITY[gate.id] || 999,
    checklist: gate.checklist || [],
    status: gate.status,
    summary: gate.summary,
    evidence: rel(gate.evidence),
    details: gate.details || {},
    nativeDeliveryAudit: nativeDeliveryAuditSummary(gate),
    detailLines: detailLines(gate),
    supportingEvidence: await supportingEvidenceFor(gate.id),
    requiredArtifacts: {
      summary: artifactSummary(requiredArtifacts),
      items: requiredArtifacts,
    },
    nextCommand: NEXT_COMMANDS[platform]?.[gate.id] || ['See the relevant launch checklist and evidence pack for this gate.'],
  };
}

function renderMarkdown({ queue, webGate, iosGate, jsonReport, markdownReport }) {
  const lines = [
    '# Qwish Launch Unblock Queue',
    '',
    `Generated at: ${queue.generatedAt}`,
    `Status: ${queue.status.toUpperCase()}`,
    `Queue JSON: ${path.relative(ROOT, jsonReport)}`,
    `Queue Markdown: ${path.relative(ROOT, markdownReport)}`,
    '',
    `Web: ${webGate.summary.passed}/${webGate.summary.totalGates} gates passed, ${webGate.summary.blockers} blockers.`,
    `iOS: ${iosGate.summary.passed}/${iosGate.summary.totalGates} gates passed, ${iosGate.summary.blockers} blockers.`,
    '',
    'This queue is only a blocker organizer. It does not replace human Happy Path review, browser screenshots, Xcode/simulator evidence, StoreKit sandbox evidence, or native animation visual review.',
    '',
  ];

  if (!queue.items.length) {
    lines.push('## Ready', '', 'No Web or iOS launch blockers are currently reported. Preserve the gate reports with release artifacts.', '');
  } else {
    lines.push('## Queue', '');
    for (const item of queue.items) {
      lines.push(`### ${item.priority}. ${item.platform.toUpperCase()} / ${item.id}`, '');
      lines.push(`Checklist: ${item.checklist.join(', ') || '-'}`);
      lines.push(`Reason: ${item.summary}`);
      if (item.evidence) lines.push(`Evidence: ${item.evidence}`);
      if (item.detailLines.length) {
        lines.push('', 'Details:', ...item.detailLines.map(line => line.startsWith('- ') ? line : `- ${line}`));
      }
      if (item.supportingEvidence?.length) {
        lines.push('', 'Supporting evidence:');
        for (const evidence of item.supportingEvidence) {
          const file = evidence.file || '(missing)';
          const summary = evidence.summary ? ` — ${evidence.summary}` : '';
          lines.push(`- ${evidence.label}: ${file}${summary}`);
        }
      }
      if (item.requiredArtifacts?.items?.length) {
        const summary = item.requiredArtifacts.summary;
        lines.push('', `Required artifacts: ${summary.existing}/${summary.total} present, ${summary.missing} missing.`);
        for (const artifact of item.requiredArtifacts.items) {
          const state = artifact.exists ? 'present' : 'missing';
          const file = artifact.file || artifact.expected;
          lines.push(`- [${state}] ${artifact.id}: ${file}`);
        }
      }
      lines.push('', 'Next command:', '', '```bash', ...item.nextCommand, '```', '');
    }
  }

  lines.push(
    '## Final Verification',
    '',
    '```bash',
    'npm run launch:gate -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json',
    'npm run ios:gate -- \\',
    '  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\',
    '  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
    '  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
    '  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \\',
    '  --json',
    '```',
    '',
  );
  return `${lines.join('\n')}\n`;
}

export async function prepareLaunchUnblockQueue(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const nativeUiEvidence = args.nativeUiEvidence || await latestEvidence('ios-native-ui-evidence-');
  const storekitEvidence = args.storekitEvidence || await latestEvidence('ios-storekit-evidence-');
  const animationEvidence = args.animationEvidence || await latestEvidence('ios-animation-evidence-');
  const appStoreEvidence = args.appStoreEvidence || await latestEvidence('ios-app-store-evidence-');

  const webGate = await runLaunchGate(['--latest', args.latest, '--json']);
  const iosGate = await collectIosLaunchGate({
    nativeUiEvidence,
    storekitEvidence,
    animationEvidence,
    appStoreEvidence,
  });

  const items = (await Promise.all([
    ...webGate.gates.filter(item => item.blocker).map(gate => queueItem({ platform: 'web', gate, dateLabel: args.dateLabel })),
    ...iosGate.gates.filter(item => item.blocker).map(gate => queueItem({ platform: 'ios', gate, dateLabel: args.dateLabel })),
  ])).sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

  const queue = {
    ok: items.length === 0,
    status: items.length === 0 ? 'go' : 'no-go',
    generatedAt: new Date().toISOString(),
    summary: {
      totalBlockers: items.length,
      web: webGate.summary,
      ios: iosGate.summary,
    },
    inputs: {
      latest: args.latest,
      nativeUiEvidence,
      storekitEvidence,
      animationEvidence,
      appStoreEvidence,
    },
    items,
  };

  const jsonReport = path.join(args.outputDir, `launch-unblock-queue-${args.dateLabel}.json`);
  const markdownReport = path.join(args.outputDir, `launch-unblock-queue-${args.dateLabel}.md`);
  await writeFile(jsonReport, `${JSON.stringify(queue, null, 2)}\n`);
  await writeFile(markdownReport, renderMarkdown({ queue, webGate, iosGate, jsonReport, markdownReport }));

  return {
    ok: queue.ok,
    status: queue.status,
    summary: queue.summary,
    jsonReport,
    markdownReport,
    blockers: items.map(item => `${item.platform}:${item.id}`),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareLaunchUnblockQueue();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] launch unblock queue: blockers=${result.summary.totalBlockers}`);
      console.log(`[OK] queue JSON: ${result.jsonReport}`);
      console.log(`[OK] queue Markdown: ${result.markdownReport}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[launch-unblock-queue] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
