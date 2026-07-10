#!/usr/bin/env node
import { lookup } from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import tls from 'node:tls';

function usage() {
  return `Usage: node scripts/collect-network-evidence.mjs [options]

Collects launch checklist #5 evidence for firewall + HTTPS readiness.
The command exits 0 only when the public URL is HTTPS, the healthcheck returns
HTTP 200 with status=="ok", DNS resolves, the TLS certificate validates, and
firewall handling has been explicitly recorded.

Options:
  --url <https-url>                  public app base URL, for example https://qwish.example.com
  --health-url <https-url>           health endpoint, default: <url>/api/health
  --port <n>                         upstream app port, default: 5177
  --firewall-mode <mode>             reverse-proxy | direct-public | internal-only
  --firewall-evidence <text>         operator note, ticket, rule id, or server command summary
  --timeout-ms <n>                   healthcheck timeout, default: 5000
  --report <file>                    write JSON evidence
  --json                             print JSON
  --help                             show this help

Examples:
  npm run prelaunch:network-evidence -- \\
    --url https://qwish.example.com \\
    --firewall-mode reverse-proxy \\
    --firewall-evidence "5177 bound to localhost; 443 open via Caddy" \\
    --report docs/prelaunch/network-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    url: process.env.PET_PARADISE_PUBLIC_URL || '',
    healthUrl: process.env.PET_PARADISE_HEALTHCHECK_URL || '',
    port: Number(process.env.PORT || 5177),
    firewallMode: process.env.PET_PARADISE_FIREWALL_MODE || '',
    firewallEvidence: process.env.PET_PARADISE_FIREWALL_EVIDENCE || '',
    timeoutMs: Number(process.env.PET_PARADISE_NETWORK_EVIDENCE_TIMEOUT_MS || 5000),
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url') args.url = argv[++i];
    else if (arg === '--health-url') args.healthUrl = argv[++i];
    else if (arg === '--port') args.port = Number(argv[++i]);
    else if (arg === '--firewall-mode') args.firewallMode = argv[++i];
    else if (arg === '--firewall-evidence') args.firewallEvidence = argv[++i];
    else if (arg === '--timeout-ms') args.timeoutMs = Number(argv[++i]);
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['url', 'healthUrl', 'firewallMode', 'firewallEvidence', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.port = Number.isFinite(args.port) && args.port > 0 ? Math.floor(args.port) : 5177;
  args.timeoutMs = Number.isFinite(args.timeoutMs) && args.timeoutMs > 0 ? Math.floor(args.timeoutMs) : 5000;
  return args;
}

function normalizeBaseUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

function defaultHealthUrl(baseUrl) {
  const health = new URL(baseUrl.toString());
  health.pathname = '/api/health';
  health.search = '';
  health.hash = '';
  return health;
}

function classifyPublicUrl(baseUrl) {
  const hostname = String(baseUrl?.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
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
      ? 'temporary tunnel URLs are rehearsal-only; rerun on the final production domain before launch'
      : classification === 'private-or-local'
        ? 'private/local URLs are rehearsal-only; rerun on the final public production domain before launch'
        : classification === 'missing-hostname'
          ? 'missing public hostname'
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
    if (a === 192 && b === 0 && ipv4[2] === 2) return true;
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

async function probeHealth(url, timeoutMs) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch {}
    const ok = res.status === 200 && body?.status === 'ok';
    return {
      ok,
      url: url.toString(),
      statusCode: res.status,
      status: body?.status || null,
      dataStore: body?.dataStore || body?.store || null,
      latencyMs: Date.now() - started,
      error: ok ? null : `expected HTTP 200 + status ok, got HTTP ${res.status} + status ${body?.status ?? 'null'}`,
    };
  } catch (err) {
    return {
      ok: false,
      url: url.toString(),
      statusCode: 0,
      status: null,
      dataStore: null,
      latencyMs: Date.now() - started,
      error: err?.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function skippedDnsProbe(baseUrl, reason) {
  return {
    ok: false,
    required: false,
    skipped: true,
    hostname: baseUrl?.hostname || null,
    addresses: [],
    error: reason,
  };
}

async function probeDns(baseUrl) {
  const hostname = baseUrl?.hostname || '';
  if (!hostname) return skippedDnsProbe(baseUrl, 'missing hostname');
  try {
    const records = await lookup(hostname, { all: true, verbatim: false });
    const addresses = records.map(record => ({
      address: record.address,
      family: record.family,
    }));
    return {
      ok: addresses.length > 0,
      required: true,
      skipped: false,
      hostname,
      addresses,
      error: addresses.length > 0 ? null : 'DNS lookup returned no addresses',
    };
  } catch (err) {
    return {
      ok: false,
      required: true,
      skipped: false,
      hostname,
      addresses: [],
      error: String(err?.message || err),
    };
  }
}

function skippedTlsProbe(baseUrl, reason) {
  return {
    ok: false,
    required: false,
    skipped: true,
    hostname: baseUrl?.hostname || null,
    port: Number(baseUrl?.port || 443),
    authorized: false,
    authorizationError: null,
    subject: null,
    issuer: null,
    subjectaltname: null,
    validFrom: null,
    validTo: null,
    daysUntilExpiry: null,
    latencyMs: 0,
    error: reason,
  };
}

function probeTls(baseUrl, timeoutMs) {
  const hostname = baseUrl?.hostname || '';
  if (!hostname) return Promise.resolve(skippedTlsProbe(baseUrl, 'missing hostname'));
  const port = Number(baseUrl?.port || 443);
  const started = Date.now();

  return new Promise(resolve => {
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const socket = tls.connect({
      host: hostname,
      port,
      servername: hostname,
      rejectUnauthorized: true,
      timeout: timeoutMs,
    });

    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate();
      const validToMs = Date.parse(cert?.valid_to || '');
      const daysUntilExpiry = Number.isFinite(validToMs)
        ? Math.floor((validToMs - Date.now()) / 86_400_000)
        : null;
      const ok = socket.authorized === true && Number.isFinite(validToMs) && validToMs > Date.now();
      finish({
        ok,
        required: true,
        skipped: false,
        hostname,
        port,
        authorized: socket.authorized === true,
        authorizationError: socket.authorizationError || null,
        subject: cert?.subject || null,
        issuer: cert?.issuer || null,
        subjectaltname: cert?.subjectaltname || null,
        validFrom: cert?.valid_from || null,
        validTo: cert?.valid_to || null,
        daysUntilExpiry,
        latencyMs: Date.now() - started,
        error: ok ? null : `TLS certificate is not launch-ready: ${socket.authorizationError || 'certificate missing or expired'}`,
      });
      socket.end();
    });

    socket.once('timeout', () => {
      socket.destroy();
      finish({
        ...skippedTlsProbe(baseUrl, `timeout after ${timeoutMs}ms`),
        required: true,
        skipped: false,
        latencyMs: Date.now() - started,
      });
    });

    socket.once('error', err => {
      finish({
        ...skippedTlsProbe(baseUrl, String(err?.message || err)),
        required: true,
        skipped: false,
        latencyMs: Date.now() - started,
      });
    });
  });
}

function firewallResult(args) {
  const allowedModes = new Set(['reverse-proxy', 'direct-public', 'internal-only']);
  const mode = String(args.firewallMode || '').trim();
  const evidence = String(args.firewallEvidence || '').trim();
  const ok = allowedModes.has(mode) && evidence.length >= 8;
  return {
    ok,
    port: args.port,
    mode: mode || null,
    evidence: evidence || null,
    allowedModes: [...allowedModes],
    error: ok ? null : 'record --firewall-mode and a concrete --firewall-evidence note before marking checklist #5 complete',
  };
}

export async function collectNetworkEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const baseUrl = normalizeBaseUrl(args.url);
  const healthUrl = normalizeBaseUrl(args.healthUrl) || (baseUrl ? defaultHealthUrl(baseUrl) : null);
  const https = baseUrl?.protocol === 'https:';
  const publicUrl = classifyPublicUrl(baseUrl);
  const health = healthUrl ? await probeHealth(healthUrl, args.timeoutMs) : {
    ok: false,
    url: args.healthUrl || null,
    statusCode: 0,
    status: null,
    dataStore: null,
    latencyMs: 0,
    error: 'missing valid --url or --health-url',
  };
  const firewall = firewallResult(args);
  const requiresFinalDomainProbes = !!baseUrl && https && publicUrl.productionReady === true;
  const [dns, tlsProbe] = requiresFinalDomainProbes
    ? await Promise.all([probeDns(baseUrl), probeTls(baseUrl, args.timeoutMs)])
    : [
        skippedDnsProbe(baseUrl, 'DNS probe is required only for the final public HTTPS production domain'),
        skippedTlsProbe(baseUrl, 'TLS certificate probe is required only for the final public HTTPS production domain'),
      ];
  const ok = requiresFinalDomainProbes
    && health.ok === true
    && firewall.ok === true
    && dns.ok === true
    && tlsProbe.ok === true;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [5],
      satisfiedByThisEvidence: ok,
    },
    url: baseUrl?.toString() || args.url || null,
    healthUrl: healthUrl?.toString() || args.healthUrl || null,
    https,
    publicUrl,
    healthcheck: health.ok === true,
    dns: dns.ok === true,
    tls: tlsProbe.ok === true,
    firewall,
    probes: { health, dns, tls: tlsProbe },
    errors: [
      !baseUrl ? 'missing or invalid --url' : '',
      baseUrl && !https ? 'public app URL must use https:// for launch' : '',
      publicUrl.error || '',
      health.ok !== true ? `healthcheck failed: ${health.error}` : '',
      firewall.ok !== true ? firewall.error : '',
      requiresFinalDomainProbes && dns.ok !== true ? `DNS probe failed: ${dns.error || 'no launch-ready DNS result'}` : '',
      requiresFinalDomainProbes && tlsProbe.ok !== true ? `TLS certificate probe failed: ${tlsProbe.error || 'no launch-ready TLS result'}` : '',
    ].filter(Boolean),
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
    const result = await collectNetworkEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] network evidence: ${result.url} health=${result.probes.health.latencyMs}ms firewall=${result.firewall.mode}`);
    } else {
      console.error(`[NO-GO] network evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[network-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
