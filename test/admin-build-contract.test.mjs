import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function exists(relPath) {
  try {
    await access(path.join(ROOT, relPath));
    return true;
  } catch {
    return false;
  }
}

test('admin console uses a Vite module entry while keeping Chart.js local', async () => {
  const html = await readFile(path.join(ROOT, 'public/admin.html'), 'utf8');
  const entry = await readFile(path.join(ROOT, 'public/admin-entry.js'), 'utf8');
  const admin = await readFile(path.join(ROOT, 'public/admin.js'), 'utf8');
  const css = await readFile(path.join(ROOT, 'public/admin.css'), 'utf8');

  assert.match(html, /<script\s+type="module"\s+src="\/admin-entry\.js"><\/script>/);
  assert.doesNotMatch(html, /<script\s+src="\/admin\.js"/);
  assert.doesNotMatch(html, /<script\s+src="\/vendor\/chart\.umd\.min\.js"/);
  assert.doesNotMatch(html, /id="adminMobileToggle"[^>]*style=/);

  assert.match(entry, /new URL\('\.\/vendor\/chart\.umd\.min\.js',\s*import\.meta\.url\)/);
  assert.match(entry, /await import\('\.\/admin\.js'\)/);
  assert.match(entry, /window\.Chart/);
  assert.match(admin, /typeof Chart === 'undefined'/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?\.admin-layout \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?\.admin-main \{[\s\S]*?grid-column: 1 \/ -1;[\s\S]*?width: 100%;/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?\.admin-mobile-toggle \{[\s\S]*?display: inline-flex/);
  assert.match(css, /@media \(min-width: 768px\)\s*\{[\s\S]*?\.admin-mobile-toggle \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?\.kpi-grid \{ grid-template-columns: 1fr; gap: 10px; \}/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?grid-template-areas:\s*"label value"\s*"hint value"/);
  assert.match(css, /@media \(max-width: 767px\)\s*\{[\s\S]*?\.kpi-value \{[\s\S]*?white-space: nowrap/);
  assert.equal(await exists('public/vendor/chart.umd.min.js'), true);
});
