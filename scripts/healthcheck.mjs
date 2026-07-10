#!/usr/bin/env node
import { setTimeout as delay } from 'node:timers/promises';

function parseArgs(argv) {
  const out = {
    url: process.env.PET_PARADISE_HEALTHCHECK_URL || 'http://127.0.0.1:5177/api/health',
    timeoutMs: Number(process.env.PET_PARADISE_HEALTHCHECK_TIMEOUT_MS || 5000),
    retries: Number(process.env.PET_PARADISE_HEALTHCHECK_RETRIES || 1),
    retryDelayMs: Number(process.env.PET_PARADISE_HEALTHCHECK_RETRY_DELAY_MS || 1000),
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url') out.url = argv[++i];
    else if (arg === '--timeout-ms') out.timeoutMs = Number(argv[++i]);
    else if (arg === '--retries') out.retries = Number(argv[++i]);
    else if (arg === '--retry-delay-ms') out.retryDelayMs = Number(argv[++i]);
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  out.timeoutMs = Number.isFinite(out.timeoutMs) && out.timeoutMs > 0 ? Math.floor(out.timeoutMs) : 5000;
  out.retries = Number.isFinite(out.retries) && out.retries > 0 ? Math.floor(out.retries) : 1;
  out.retryDelayMs = Number.isFinite(out.retryDelayMs) && out.retryDelayMs >= 0 ? Math.floor(out.retryDelayMs) : 1000;
  return out;
}

function usage() {
  return `Usage: node scripts/healthcheck.mjs [--url URL] [--timeout-ms 5000] [--retries 2] [--json]

Exits 0 only when the endpoint returns HTTP 200 and JSON status=="ok".
Environment defaults:
  PET_PARADISE_HEALTHCHECK_URL=http://127.0.0.1:5177/api/health
  PET_PARADISE_HEALTHCHECK_TIMEOUT_MS=5000
  PET_PARADISE_HEALTHCHECK_RETRIES=1
  PET_PARADISE_HEALTHCHECK_RETRY_DELAY_MS=1000`;
}

async function probe(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch {}
    const latencyMs = Date.now() - started;
    const healthy = res.status === 200 && body?.status === 'ok';
    return {
      ok: healthy,
      statusCode: res.status,
      latencyMs,
      status: body?.status || null,
      dataStore: body?.dataStore || body?.store || null,
      error: healthy ? null : `expected HTTP 200 + status ok, got HTTP ${res.status} + status ${body?.status ?? 'null'}`,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 0,
      latencyMs: Date.now() - started,
      status: null,
      dataStore: null,
      error: err?.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runHealthcheck(options) {
  let last = null;
  for (let i = 1; i <= options.retries; i++) {
    last = await probe(options.url, options.timeoutMs);
    last.attempt = i;
    last.url = options.url;
    if (last.ok) return last;
    if (i < options.retries) await delay(options.retryDelayMs);
  }
  return last;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const result = await runHealthcheck(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(`[OK] ${result.url} status=${result.status} latency=${result.latencyMs}ms dataStore=${result.dataStore || '-'}`);
  } else {
    console.error(`[ALERT] ${result.url} unhealthy: ${result.error}`);
  }
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('[healthcheck] fatal:', err?.message || err);
    process.exit(1);
  });
}
