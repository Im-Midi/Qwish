import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEST_DIR = path.join(ROOT, 'test');
const execFileAsync = promisify(execFile);

const SOURCE_INVENTORY_EXCLUDES = [
  'docs/MACBOOK_MEMORY_HANDOFF.md',
  'docs/prelaunch/',
];

async function hashFiles(files) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(await readFile(path.join(ROOT, file)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export async function collectTestInventory() {
  const entries = await readdir(TEST_DIR, { withFileTypes: true });
  const files = entries
    .filter(entry => entry.isFile() && /\.test\.mjs$/.test(entry.name))
    .map(entry => path.join('test', entry.name))
    .sort();

  return {
    fileCount: files.length,
    hash: await hashFiles(files),
    files,
  };
}

export async function collectLaunchSourceInventory() {
  const { stdout } = await execFileAsync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: ROOT,
    encoding: 'buffer',
    maxBuffer: 1024 * 1024 * 32,
  });
  const candidates = stdout.toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map(file => file.split(path.sep).join('/'))
    .filter(file => !SOURCE_INVENTORY_EXCLUDES.some(exclude => (
      exclude.endsWith('/') ? file.startsWith(exclude) : file === exclude
    )))
    .sort();
  const files = [];
  for (const file of candidates) {
    try {
      const metadata = await stat(path.join(ROOT, file));
      if (metadata.isFile()) files.push(file);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  return {
    fileCount: files.length,
    hash: await hashFiles(files),
    excluded: SOURCE_INVENTORY_EXCLUDES,
  };
}
