import path from 'node:path';
import { appendFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { inspect } from 'node:util';

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;
const DEFAULT_TZ_OFFSET_HOURS = 8;
const TRUNCATED_MARKER = '\n...[truncated]\n';

function truthy(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function logDateKey(date = new Date(), tzOffsetHours = DEFAULT_TZ_OFFSET_HOURS) {
  const offsetMs = Number(tzOffsetHours || 0) * 60 * 60 * 1000;
  return new Date(date.getTime() + offsetMs).toISOString().slice(0, 10);
}

function formatArg(arg) {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack || arg.message;
  return inspect(arg, { depth: 5, breakLength: 160, maxArrayLength: 100 });
}

function clampLineToFileLimit(line, maxBytes) {
  const buf = Buffer.from(line);
  if (buf.length < maxBytes) return buf;
  const marker = Buffer.from(TRUNCATED_MARKER);
  const keep = Math.max(0, maxBytes - marker.length - 1);
  return Buffer.concat([buf.subarray(0, keep), marker]);
}

export function createFileLogger({
  logDir,
  maxBytes = DEFAULT_MAX_BYTES,
  prefix = 'server',
  now = () => new Date(),
  tzOffsetHours = DEFAULT_TZ_OFFSET_HOURS,
} = {}) {
  if (!logDir) throw new Error('logDir is required');
  const limit = Math.max(256, positiveInt(maxBytes, DEFAULT_MAX_BYTES));
  mkdirSync(logDir, { recursive: true });

  let currentKey = '';
  let sequence = 0;
  let currentFile = '';
  let currentBytes = 0;

  function fileFor(key, seq) {
    return path.join(logDir, seq === 0 ? `${prefix}-${key}.log` : `${prefix}-${key}.${seq}.log`);
  }

  function selectFile(nextBytes) {
    const key = logDateKey(now(), tzOffsetHours);
    if (key !== currentKey) {
      currentKey = key;
      sequence = 0;
      currentFile = '';
      currentBytes = 0;
    }

    while (!currentFile) {
      const candidate = fileFor(currentKey, sequence);
      const size = existsSync(candidate) ? statSync(candidate).size : 0;
      if (size > 0 && size + nextBytes >= limit) {
        sequence += 1;
        continue;
      }
      currentFile = candidate;
      currentBytes = size;
    }

    if (currentBytes > 0 && currentBytes + nextBytes >= limit) {
      sequence += 1;
      currentFile = fileFor(currentKey, sequence);
      currentBytes = existsSync(currentFile) ? statSync(currentFile).size : 0;
      if (currentBytes + nextBytes >= limit) {
        currentFile = '';
        return selectFile(nextBytes);
      }
    }

    return currentFile;
  }

  function write(level, args) {
    const ts = now().toISOString();
    const message = Array.from(args || []).map(formatArg).join(' ');
    const rawLine = `[${ts}] [${String(level || 'log').toUpperCase()}] ${message}\n`;
    const line = clampLineToFileLimit(rawLine, limit);
    const target = selectFile(line.length);
    appendFileSync(target, line);
    currentBytes += line.length;
    return target;
  }

  return {
    logDir,
    maxBytes: limit,
    write,
    currentFile: () => currentFile,
  };
}

export function installFileLogger({
  root,
  env = process.env,
  consoleObj = console,
  globalKey = '__petParadiseFileLogger',
} = {}) {
  if (truthy(env.PET_PARADISE_DISABLE_FILE_LOGS)) return { enabled: false, reason: 'disabled' };
  const enabled = truthy(env.PET_PARADISE_ENABLE_FILE_LOGS) || String(env.NODE_ENV || '').toLowerCase() === 'production';
  if (!enabled) return { enabled: false, reason: 'not-enabled' };
  if (globalThis[globalKey]) return { enabled: true, alreadyInstalled: true, ...globalThis[globalKey].meta };

  const logDir = path.resolve(env.PET_PARADISE_LOG_DIR || path.join(root || process.cwd(), 'logs'));
  const maxBytes = positiveInt(env.PET_PARADISE_LOG_MAX_BYTES, DEFAULT_MAX_BYTES);
  const tzOffsetHours = Number(env.PET_PARADISE_LOG_TZ_OFFSET_HOURS ?? DEFAULT_TZ_OFFSET_HOURS);
  const fileLogger = createFileLogger({ logDir, maxBytes, tzOffsetHours });
  const originals = {};

  for (const method of ['log', 'info', 'warn', 'error']) {
    originals[method] = typeof consoleObj[method] === 'function' ? consoleObj[method].bind(consoleObj) : () => {};
    consoleObj[method] = (...args) => {
      originals[method](...args);
      try {
        fileLogger.write(method, args);
      } catch (err) {
        originals.error?.('[file-logger] write failed:', err?.message || err);
      }
    };
  }

  const meta = { logDir, maxBytes: fileLogger.maxBytes };
  globalThis[globalKey] = { fileLogger, originals, meta };
  return { enabled: true, ...meta };
}
