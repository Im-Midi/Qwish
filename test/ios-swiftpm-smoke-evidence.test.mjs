import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('iOS SwiftPM smoke evidence command is documented and scriptable', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const script = await readFile(path.join(root, 'scripts/collect-ios-swiftpm-smoke-evidence.mjs'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');

  assert.equal(pkg.scripts['ios:swiftpm-smoke'], 'node scripts/collect-ios-swiftpm-smoke-evidence.mjs');
  assert.match(script, /QwishCoreSmoke/);
  assert.match(script, /QwishUISmoke/);
  assert.match(script, /QwishAppSmoke/);
  assert.match(script, /QwishAnimationSmoke/);
  assert.match(script, /swift --version/);
  assert.match(script, /collectNativeDeliveryAudit/);
  assert.match(script, /nativeDeliveryAudit/);
  assert.match(script, /no-wrapper audit/);
  assert.match(script, /does not replace Xcode simulator\/device screenshots/);
  assert.match(script, /native delivery\/no-wrapper audit/);
  assert.match(checklist, /ios:swiftpm-smoke/);
  assert.match(runbook, /ios:swiftpm-smoke/);
  assert.match(releaseNotes, /ios:swiftpm-smoke/);
});
