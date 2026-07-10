import { spawn } from 'node:child_process';
import { collectTestInventory, ROOT } from './test-inventory.mjs';

const testFiles = (await collectTestInventory()).files;

if (!testFiles.length) {
  console.error('No direct test/*.test.mjs files found.');
  process.exit(1);
}

const child = spawn(process.execPath, ['--test', ...testFiles], {
  cwd: ROOT,
  env: {
    ...process.env,
    DATA_STORE: process.env.DATA_STORE || 'json',
    SESSION_SECRET: process.env.SESSION_SECRET || 'ci-test-secret-32-chars-do-not-use-prod',
    PET_PARADISE_ADMIN_PASSWORD: process.env.PET_PARADISE_ADMIN_PASSWORD || 'TestAdmin_2026',
  },
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`Test runner terminated by ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
