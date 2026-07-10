#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPORARY_HOST_PATTERNS = [
  /\.loca\.lt$/,
  /\.localtunnel\.me$/,
  /\.ngrok-free\.app$/,
  /\.ngrok\.io$/,
  /\.trycloudflare\.com$/,
];

function usage() {
  return `Usage: node scripts/prepare-network-cutover-pack.mjs [options]

Writes a production-domain network cutover pack for launch checklist #5. This
pack prepares DNS/TLS/firewall/reverse-proxy steps, but it does not satisfy
launch:gate; final proof still requires prelaunch:network-evidence on the real
production domain. It also prints the matching iOS App Store reviewer backend
evidence command so Web and App Store review notes use the same final HTTPS
backend.

Options:
  --operator <name>                  operator name, default $PET_PARADISE_NETWORK_OPERATOR
  --domain <domain-or-url>           final production domain, for example qwish.example.com
  --upstream-host <host>             upstream app host, default 127.0.0.1
  --upstream-port <n>                upstream app port, default 5177
  --firewall-mode <mode>             reverse-proxy | direct-public | internal-only, default reverse-proxy
  --firewall-evidence <text>         planned firewall/reverse-proxy evidence note
  --test-account <text>              App Store reviewer test account note, default $PET_PARADISE_IOS_REVIEW_TEST_ACCOUNT
  --iap-notes <text>                 App Store / StoreKit review notes, default $PET_PARADISE_IOS_IAP_NOTES
  --output-dir <dir>                 output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>          filename label, default Asia/Shanghai today
  --json                             print JSON
  --help                             show this help

Example:
  npm run prelaunch:network-cutover-pack -- \\
    --operator "NG" \\
    --domain qwish.example.com \\
    --firewall-evidence "5177 listens on localhost; 443 is served by Caddy" \\
    --output-dir docs/prelaunch \\
    --json`;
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
    operator: process.env.PET_PARADISE_NETWORK_OPERATOR || '',
    domain: process.env.PET_PARADISE_PUBLIC_URL || '',
    upstreamHost: process.env.PET_PARADISE_UPSTREAM_HOST || '127.0.0.1',
    upstreamPort: Number(process.env.PORT || 5177),
    firewallMode: process.env.PET_PARADISE_FIREWALL_MODE || 'reverse-proxy',
    firewallEvidence: process.env.PET_PARADISE_FIREWALL_EVIDENCE || '',
    testAccount: process.env.PET_PARADISE_IOS_REVIEW_TEST_ACCOUNT || '',
    iapNotes: process.env.PET_PARADISE_IOS_IAP_NOTES || '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--domain') args.domain = argv[++i];
    else if (arg === '--upstream-host') args.upstreamHost = argv[++i];
    else if (arg === '--upstream-port') args.upstreamPort = Number(argv[++i]);
    else if (arg === '--firewall-mode') args.firewallMode = argv[++i];
    else if (arg === '--firewall-evidence') args.firewallEvidence = argv[++i];
    else if (arg === '--test-account') args.testAccount = argv[++i];
    else if (arg === '--iap-notes') args.iapNotes = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (args.help) return args;

  for (const key of ['operator', 'domain', 'upstreamHost', 'firewallMode', 'firewallEvidence', 'testAccount', 'iapNotes', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.domain) throw new Error('--domain requires the final production domain or URL');
  if (!args.outputDir) throw new Error('--output-dir requires a value');
  args.upstreamPort = Number.isFinite(args.upstreamPort) && args.upstreamPort > 0 ? Math.floor(args.upstreamPort) : 5177;
  args.outputDir = path.resolve(ROOT, args.outputDir);
  return args;
}

function normalizeDomain(value) {
  const raw = String(value || '').trim();
  const url = raw.includes('://') ? new URL(raw) : new URL(`https://${raw}`);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const temporaryTunnel = TEMPORARY_HOST_PATTERNS.some(pattern => pattern.test(hostname));
  const placeholder = /\.example\.(com|net|org)$/.test(hostname) || hostname === 'example.com';
  const privateOrLocal = isPrivateOrLocalHost(hostname);
  const classification = !hostname
    ? 'missing-hostname'
    : temporaryTunnel
      ? 'temporary-tunnel'
      : placeholder
        ? 'example-domain'
        : privateOrLocal
          ? 'private-or-local'
          : 'public-domain';
  return {
    input: raw,
    hostname,
    url: `https://${hostname}/`,
    healthUrl: `https://${hostname}/api/health`,
    temporaryTunnel,
    placeholder,
    privateOrLocal,
    classification,
    productionReadyCandidate: classification === 'public-domain',
    errors: [
      temporaryTunnel ? 'temporary tunnel domains cannot be used for final launch evidence' : '',
      placeholder ? 'example domains are templates only; replace with the real production domain before launch' : '',
      privateOrLocal ? 'private/local domains cannot be used for final launch evidence' : '',
      !hostname ? 'missing public hostname' : '',
    ].filter(Boolean),
  };
}

function isPrivateOrLocalHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (hostname.endsWith('.local') || hostname.endsWith('.lan')) return true;
  if (hostname.endsWith('.test') || hostname.endsWith('.invalid')) return true;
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

function rel(file) {
  return file ? path.relative(ROOT, file).split(path.sep).join('/') : null;
}

function shellDouble(value) {
  return `"${String(value || '').replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$')}"`;
}

function commandLines(pack) {
  return {
    caddyValidate: [
      `caddy fmt --overwrite ${pack.files.caddyfile}`,
      `caddy validate --config ${pack.files.caddyfile}`,
    ],
    nginxValidate: [
      `sudo cp ${pack.files.nginx} /etc/nginx/sites-available/qwish.conf`,
      'sudo nginx -t',
      'sudo systemctl reload nginx',
    ],
    finalEvidence: [
      'npm run prelaunch:network-evidence -- \\',
      `  --url ${pack.domain.url} \\`,
      `  --firewall-mode ${pack.firewall.mode} \\`,
      `  --firewall-evidence "${pack.firewall.evidence}" \\`,
      `  --report docs/prelaunch/network-evidence-${pack.dateLabel}.json \\`,
      '  --json',
    ],
    appStoreReviewerEvidence: [
      'npm run ios:app-store-evidence -- \\',
      `  --operator ${shellDouble(pack.operator || 'NG')} \\`,
      `  --backend-url ${pack.domain.url} \\`,
      `  --test-account ${shellDouble(pack.appStoreReviewer.testAccount || '<review test account stored in App Store Connect notes>')} \\`,
      `  --iap-notes ${shellDouble(pack.appStoreReviewer.iapNotes || '<StoreKit sandbox products and reviewer IAP notes>')} \\`,
      `  --submission-readiness docs/prelaunch/ios-app-store-review-${pack.dateLabel}/ios-app-store-submission-readiness.json \\`,
      `  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-${pack.dateLabel} \\`,
      `  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-${pack.dateLabel}.md \\`,
      `  --report docs/prelaunch/ios-app-store-evidence-${pack.dateLabel}.json \\`,
      '  --json',
    ],
    launchGate: [
      'npm run launch:gate -- \\',
      '  --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \\',
      `  --network-evidence docs/prelaunch/network-evidence-${pack.dateLabel}.json \\`,
      `  --report docs/prelaunch/launch-gate-${pack.dateLabel}.json \\`,
      '  --json',
    ],
    iosGate: [
      'npm run ios:gate -- \\',
      '  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\',
      '  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
      '  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
      `  --app-store-evidence docs/prelaunch/ios-app-store-evidence-${pack.dateLabel}.json \\`,
      `  --report docs/prelaunch/ios-launch-gate-${pack.dateLabel}.json \\`,
      '  --json',
    ],
  };
}

function renderCaddyfile(pack) {
  return `${pack.domain.hostname} {
  encode gzip zstd
  reverse_proxy ${pack.upstream.host}:${pack.upstream.port}
  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains"
    X-Frame-Options "DENY"
    X-Content-Type-Options "nosniff"
  }
}
`;
}

function renderNginx(pack) {
  return `server {
  listen 80;
  server_name ${pack.domain.hostname};
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl http2;
  server_name ${pack.domain.hostname};

  # Configure ssl_certificate and ssl_certificate_key with your ACME certificate.
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Frame-Options "DENY" always;
  add_header X-Content-Type-Options "nosniff" always;

  location / {
    proxy_pass http://${pack.upstream.host}:${pack.upstream.port};
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
  }
}
`;
}

function renderMarkdown(pack) {
  const lines = [
    '# Network & App Store Reviewer Cutover Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Domain: ${pack.domain.hostname}`,
    `Public URL: ${pack.domain.url}`,
    `Upstream: ${pack.upstream.host}:${pack.upstream.port}`,
    '',
    'This pack does not satisfy launch:gate or ios:gate. Checklist #5 is complete only after the final production domain writes a passing network-evidence JSON. The iOS App Store reviewer backend is complete only after ios:app-store-evidence writes a passing JSON using the same final public HTTPS backend.',
    `Domain classification: ${pack.domain.classification}`,
    `App Store reviewer backend: ${pack.appStoreReviewer.backendUrl}`,
    '',
    '## Files',
    '',
    `- JSON: ${pack.files.json}`,
    `- Markdown: ${pack.files.markdown}`,
    `- Caddy template: ${pack.files.caddyfile}`,
    `- Nginx template: ${pack.files.nginx}`,
    '',
    '## Cutover Checklist',
    '',
    ...pack.checks.map(item => `- [ ] ${item}`),
    '',
    '## Caddy Validation',
    '',
    '```bash',
    ...pack.commands.caddyValidate,
    '```',
    '',
    '## Nginx Validation',
    '',
    '```bash',
    ...pack.commands.nginxValidate,
    '```',
    '',
    '## Final Network Evidence',
    '',
    '```bash',
    ...pack.commands.finalEvidence,
    '```',
    '',
    '## Final App Store Reviewer Backend Evidence',
    '',
    '```bash',
    ...pack.commands.appStoreReviewerEvidence,
    '```',
    '',
    '## Final Gate',
    '',
    '```bash',
    ...pack.commands.launchGate,
    '```',
    '',
    '## Final iOS Gate',
    '',
    '```bash',
    ...pack.commands.iosGate,
    '```',
    '',
  ];
  if (pack.domain.errors.length) {
    lines.push('## Domain Warnings', '', ...pack.domain.errors.map(error => `- ${error}`));
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export async function prepareNetworkCutoverPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const domain = normalizeDomain(args.domain);
  const evidenceNote = String(args.firewallEvidence || '').trim()
    || `${args.upstreamPort} listens on ${args.upstreamHost}; 443 terminates TLS at reverse proxy for ${domain.hostname}`;
  const pack = {
    ok: true,
    status: domain.productionReadyCandidate ? 'ready-for-final-domain-evidence' : 'template-needs-real-domain',
    createdAt: new Date().toISOString(),
    dateLabel: args.dateLabel,
    operator: args.operator || null,
    checklist: {
      items: [5, 20, 21, 22, 23, 24, 25],
      satisfiedByThisEvidence: false,
    },
    notLaunchEvidence: true,
    requiresFinalNetworkEvidence: true,
    requiresFinalAppStoreReviewerBackendEvidence: true,
    domain,
    upstream: {
      host: args.upstreamHost,
      port: args.upstreamPort,
    },
    firewall: {
      mode: args.firewallMode,
      evidence: evidenceNote,
    },
    appStoreReviewer: {
      backendUrl: domain.url,
      testAccount: args.testAccount || null,
      testAccountProvided: String(args.testAccount || '').trim().length >= 12,
      iapNotes: args.iapNotes || null,
      iapNotesProvided: String(args.iapNotes || '').trim().length >= 12,
      evidenceFile: `docs/prelaunch/ios-app-store-evidence-${args.dateLabel}.json`,
      operatorChecklist: `docs/prelaunch/ios-app-store-operator-checklist-${args.dateLabel}.md`,
      screenshotsDir: `docs/prelaunch/ios-app-store-screenshots-${args.dateLabel}`,
    },
    files: {
      json: rel(path.join(args.outputDir, `network-cutover-pack-${args.dateLabel}.json`)),
      markdown: rel(path.join(args.outputDir, `network-cutover-pack-${args.dateLabel}.md`)),
      caddyfile: rel(path.join(args.outputDir, `network-cutover-caddy-${args.dateLabel}.Caddyfile`)),
      nginx: rel(path.join(args.outputDir, `network-cutover-nginx-${args.dateLabel}.conf`)),
    },
    checks: [
      `DNS resolves ${domain.hostname} to the production host before evidence collection.`,
      `TLS certificate for ${domain.hostname} is trusted, hostname-valid, and not expired before evidence collection.`,
      `Public entry uses https://${domain.hostname}/ and is not a temporary tunnel.`,
      `${domain.hostname} is a real public DNS name, not localhost, a private IP, link-local host, .local/.lan/.test/.example, or an internal single-label hostname.`,
      `${args.upstreamHost}:${args.upstreamPort} is reachable only as intended by the reverse proxy/firewall policy.`,
      'Port 443 is open to users; raw app port is not unintentionally exposed.',
      'Reverse proxy forwards Host and X-Forwarded-Proto=https so production secure cookies work.',
      `GET ${domain.healthUrl} returns HTTP 200 and JSON status ok.`,
      'Run prelaunch:network-evidence and keep only a passing final-domain JSON for checklist #5.',
      'Run ios:app-store-evidence with the same final HTTPS backend before entering App Store Connect Review Notes.',
      'Confirm App Store Connect Review Notes, privacy URLs, terms URL, reviewer account, and IAP notes all match this final backend.',
    ],
  };
  pack.commands = commandLines(pack);

  await mkdir(args.outputDir, { recursive: true });
  const jsonFile = path.join(args.outputDir, `network-cutover-pack-${args.dateLabel}.json`);
  const markdownFile = path.join(args.outputDir, `network-cutover-pack-${args.dateLabel}.md`);
  const caddyFile = path.join(args.outputDir, `network-cutover-caddy-${args.dateLabel}.Caddyfile`);
  const nginxFile = path.join(args.outputDir, `network-cutover-nginx-${args.dateLabel}.conf`);
  await writeFile(caddyFile, renderCaddyfile(pack));
  await writeFile(nginxFile, renderNginx(pack));
  await writeFile(markdownFile, renderMarkdown(pack));
  await writeFile(jsonFile, `${JSON.stringify(pack, null, 2)}\n`);
  return { ...pack, jsonFile, markdownFile, caddyFile, nginxFile };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareNetworkCutoverPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[OK] network cutover pack: ${result.status}`);
      console.log(`[OK] markdown: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[network-cutover-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
