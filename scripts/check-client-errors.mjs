#!/usr/bin/env node

function parseArgs(argv) {
  const out = {
    url: process.env.PET_PARADISE_CLIENT_ERRORS_URL || process.env.PET_PARADISE_BASE_URL || 'http://127.0.0.1:5177',
    token: process.env.PET_PARADISE_ADMIN_API_TOKEN || '',
    timeoutMs: Number(process.env.PET_PARADISE_CLIENT_ERRORS_TIMEOUT_MS || 5000),
    max: Number(process.env.PET_PARADISE_CLIENT_ERRORS_MAX || 0),
    clear: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url') out.url = argv[++i];
    else if (arg === '--token') out.token = argv[++i];
    else if (arg === '--timeout-ms') out.timeoutMs = Number(argv[++i]);
    else if (arg === '--max') out.max = Number(argv[++i]);
    else if (arg === '--clear') out.clear = true;
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  out.timeoutMs = Number.isFinite(out.timeoutMs) && out.timeoutMs > 0 ? Math.floor(out.timeoutMs) : 5000;
  out.max = Number.isFinite(out.max) && out.max >= 0 ? Math.floor(out.max) : 0;
  return out;
}

function usage() {
  return `Usage: node scripts/check-client-errors.mjs --url https://pet.example.com --token <admin-bearer-token> [--max 0] [--clear] [--json]

Checks /api/admin/client-errors and exits non-zero when the retained error count is above --max.
With --clear, it clears the list first and then verifies the count is <= --max.

Environment:
  PET_PARADISE_BASE_URL=https://pet.example.com
  PET_PARADISE_CLIENT_ERRORS_URL=https://pet.example.com/api/admin/client-errors
  PET_PARADISE_ADMIN_API_TOKEN=qwish_...
  PET_PARADISE_CLIENT_ERRORS_MAX=0
  PET_PARADISE_CLIENT_ERRORS_TIMEOUT_MS=5000`;
}

function endpointFromUrl(raw) {
  const url = new URL(raw);
  if (url.pathname.endsWith('/api/admin/client-errors')) return url.toString();
  url.pathname = (url.pathname.replace(/\/+$/, '') || '') + '/api/admin/client-errors';
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function requestJson(endpoint, { method, token, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
    if (!res.ok) {
      const msg = json?.error || json?.message || `HTTP ${res.status}`;
      throw Object.assign(new Error(msg), { status: res.status, json });
    }
    return json || {};
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error(`timeout after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function readErrors(endpoint, options) {
  const data = await requestJson(endpoint, { ...options, method: 'GET' });
  const errors = Array.isArray(data.errors) ? data.errors : [];
  return { data, count: errors.length, errors };
}

export async function runClientErrorsCheck(options) {
  if (!options.token) throw new Error('admin bearer token is required; set PET_PARADISE_ADMIN_API_TOKEN or pass --token');
  const endpoint = endpointFromUrl(options.url);
  const before = await readErrors(endpoint, options);
  let cleared = 0;
  let after = before;
  if (options.clear) {
    const out = await requestJson(endpoint, { ...options, method: 'DELETE' });
    cleared = Number(out.cleared || 0);
    after = await readErrors(endpoint, options);
  }
  const ok = after.count <= options.max;
  return {
    ok,
    endpoint,
    max: options.max,
    clear: options.clear,
    beforeCount: before.count,
    cleared,
    afterCount: after.count,
    latest: after.errors.slice(0, 5).map(e => ({
      at: e.at || e.createdAt || '',
      source: e.source || '',
      message: e.message || e.error || '',
      url: e.url || '',
    })),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const result = await runClientErrorsCheck(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(`[OK] client-errors after=${result.afterCount} max=${result.max} cleared=${result.cleared}`);
  } else {
    console.error(`[ALERT] client-errors after=${result.afterCount} max=${result.max}. Clear or inspect /admin.html#client-errors before launch.`);
    for (const e of result.latest) {
      console.error(`  ${e.at || '-'} ${e.source || '-'} ${e.url || '-'} ${e.message || '-'}`.slice(0, 260));
    }
  }
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('[check-client-errors] fatal:', err?.message || err);
    process.exit(1);
  });
}
