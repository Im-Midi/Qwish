// public-app-xss.test.mjs
// Extracted from test/public-app-security.test.mjs by Phase 5 (柯林, 2026-05-23 凌晨).
// These tests assert XSS escape safety (escapeHtml / escapeAttr / innerHTML).
// They are independent of UI selector / copy snapshots and should remain green
// across UI rewrites.  See test/public-app-ui-snapshot.test.mjs for the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test('frontend escapes learning path strings before innerHTML', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /function escapeHtml\s*\(/);
  assert.match(app, /function escapeAttr\s*\(/);
  assert.match(app, /escapeHtml\(n\.title\)/);
  assert.match(app, /escapeHtml\(n\.chapter/);
  assert.match(app, /escapeHtml\(chapter\)/);
  assert.match(app, /escapeHtml\(String\(n\.order\)\)/);
  assert.match(app, /escapeHtml\(n\.knowledgePoint\)/);
  assert.match(app, /escapeHtml\(n\.subjectName/);
  assert.match(app, /escapeHtml\(itemZh\(n\.reward\.item\)\)/);
  assert.match(app, /escapeAttr\(n\.id\)/);
  assert.match(app, /escapeHtml\(res\.node\.title\)/);
  assert.match(app, /escapeHtml\(next\.title\)/);
  assert.match(app, /const nextChapter = escapeHtml\(next\.chapter/);
  assert.match(app, /const pathRewardItem = escapeHtml\(itemZh\(res\.challenge\?\.completion\?\.rewards\?\.item\)\)/);
  assert.match(app, /data-node-id="\$\{escapeAttr\(next\.id\)\}"/);
});

test('admin learning path management escapes configurable strings', async () => {
  const js = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.match(js, /const esc = v => String\(v \?\? ''\)\.replace/);
  assert.match(js, /data-lp-id="\$\{esc\(p\.id\)\}"/);
  assert.match(js, /esc\(p\.title \|\| p\.id\)/);
  assert.match(js, /<tr data-node-id="\$\{esc\(n\.id\)\}">/);
  assert.match(js, /<td>\$\{esc\(n\.chapter \|\| '-'\)\}<\/td>/);
  assert.match(js, /esc\(n\.knowledgePoint\)/);
  assert.match(js, /<strong>\$\{esc\(n\.title\)\}<\/strong>/);
  assert.match(js, /esc\(n\.reward\?\.item \|\| '-'\)/);
});

test('frontend escapes bag and generated question strings before innerHTML and attributes', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeAttr\(i\.sprite \|\| '\/assets\/ui\/qiwsh-icon\.png'\)/);
  assert.match(app, /alt="\$\{escapeAttr\(i\.displayName \|\| i\.name\)\}"/);
  assert.match(app, /escapeHtml\(i\.displayName \|\| fmt\(i\.name\)\)/);
  assert.match(app, /escapeHtml\(i\.category\)/);
  assert.match(app, /escapeHtml\(i\.effect \|\| ''\)/);
  assert.match(app, /class="question-prompt">\$\{escapeHtml\(q\.prompt\)\}/);
  assert.match(app, /data-answer="\$\{escapeAttr\(c\)\}"/);
  assert.match(app, />\$\{escapeHtml\(c\)\}<\/button>/);
  assert.match(app, /const correctAnswer = escapeHtml\(res\.correctAnswer\)/);
});

test('admin question and AI review strings are escaped before innerHTML', async () => {
  const js = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.match(js, /box\.innerHTML = `<div class="status-bar error">\$\{esc\(data\.__error\)\}<\/div>`/);
  assert.match(js, /esc\(s\.name \|\| SUBJECT_LABELS\[s\.subject\] \|\| s\.subject\)/);
  assert.match(js, /<tr data-id="\$\{esc\(q\.id\)\}">/);
  assert.match(js, /value="\$\{esc\(q\.id\)\}"/);
  assert.match(js, /esc\(SUBJECT_LABELS\[q\.subject\] \|\| q\.subject\)/);
  assert.match(js, /<div style="font-weight:600;margin-bottom:6px">\$\{esc\(q\.question\)\}<\/div>/);
  assert.match(js, /esc\(c\)/);
  assert.match(js, /esc\(q\.explanation\)/);
  assert.match(js, /esc\(q\.knowledgePoint\)/);
});

test('frontend escapes wrongbook strings and admin error fallbacks before innerHTML', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /\$\{escapeHtml\(w\.subject\)\} \/ \$\{escapeHtml\(w\.knowledgePoint\)\}/);
  assert.match(app, /<p>\$\{escapeHtml\(w\.question\)\}<\/p>/);
  assert.match(app, /你的答案：\$\{escapeHtml\(w\.given \|\| '空'\)\}/);
  assert.match(app, /正确答案：<b>\$\{escapeHtml\(w\.answer\)\}<\/b>/);
  assert.match(app, /<small>\$\{escapeHtml\(w\.at\)\}<\/small>/);
  assert.match(app, /data-id="\$\{escapeAttr\(w\.id \|\| ''\)\}"/);
  assert.match(app, /原题：\$\{escapeHtml\(res\.reviewOf\.question\)\}/);
  assert.match(app, /<div class="locked-note">\$\{escapeHtml\(e\.message\)\}<\/div>/);
});

test('frontend wild capture page escapes dynamic encounter strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeHtml\(c\.displayName \|\| c\.name \|\| c\.id\)/);
  assert.match(app, /escapeHtml\(creatureRarityLabel\(c\.rarity\)\)/);
  assert.match(app, /escapeHtml\(c\.description \|\| '一只原创精灵。'\)/);
  assert.match(app, /const wildNameHtml = state\.wildEncounter\.pokemon\.displayName \? escapeHtml\(state\.wildEncounter\.pokemon\.displayName\) : escapeHtml\(wildPk\.name \|\| '野生精灵'\)/);
  assert.match(app, /escapeHtml\(state\.wildEncounter\.tierLabel/);
  assert.match(app, /escapeAttr\(wildCaptureCardSprite\('poke-ball'\)\)/);
  assert.match(app, /data-ball="\$\{escapeAttr\(ball\.id\)\}"/);
  assert.match(app, /剩余 \$\{escapeHtml\(String\(qty\)\)\}/);
  assert.match(app, />投出\$\{escapeHtml\(ball\.label\)\}/);
});

test('frontend escapes wild region map and pokedex navigation strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeHtml\(region\.name\)/);
  assert.match(app, /escapeHtml\(region\.description\)/);
  assert.match(app, /escapeHtml\(region\.rarityHint\)/);
  assert.match(app, /data-region-id="\$\{escapeAttr\(region\.id\)\}"/);
  assert.match(app, /escapeHtml\(state\.wildEncounter\.region\?\.name/);
  assert.match(app, /escapeHtml\(entry\.pokemon\.displayName/);
  assert.match(app, /escapeHtml\(String\(r\.summary\.seenCount\)\)/);
});

test('frontend escapes friend and chat related strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeHtml\(u\.username/);
  assert.match(app, /data-user-id="\$\{escapeAttr\(u\.id/);
  assert.match(app, /escapeHtml\(m\.content\)/);
  assert.match(app, /escapeHtml\(challenger\.username/);
  assert.match(app, /escapeHtml\(opponent\.username/);
  assert.match(app, /escapeHtml\(t\.move\?\.label/);
  assert.match(app, /class="friend-pk-badge \$\{escapeAttr\(resultClass\)\}"/);
  assert.match(app, /friend-pk-turn-effect \$\{escapeAttr\(friendBattleEffectClass\(t\.effectiveness\)\)\}/);
});

test('frontend escapes admin user management strings', async () => {
  const js = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.match(js, /<td>\$\{esc\(u\.schoolName \|\| '-'\)\}<\/td>/);
  assert.match(js, /<td><strong>\$\{esc\(u\.username\)\}<\/strong><\/td>/);
  assert.match(js, /data-edit="\$\{esc\(u\.id\)\}"/);
  assert.match(js, /data-toggle="\$\{esc\(u\.id\)\}"/);
  assert.match(js, /dashEsc\(r\.displayName \|\| r\.username \|\| '-'\)/);
  assert.match(js, /dashEsc\(r\.schoolName \|\| '-'\)/);
});

test('frontend escapes admin creature list and editor strings', async () => {
  const js = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.match(js, /const types = \(c\.types \|\| \[\]\)\.map\(t => `<span class="tag">\$\{esc\(typeLabel\(t\)\)\}<\/span>`\)\.join\(''\);/);
  assert.match(js, /<code class="text-sm">\$\{esc\(adminId\)\}<\/code>/);
  assert.match(js, /src="\$\{esc\(img\)\}"/);
  assert.match(js, /<td><strong>\$\{esc\(c\.displayName \|\| c\.name\)\}<\/strong><div class="text-sm text-muted">\$\{esc\(c\.name \|\| ''\)\}<\/div><\/td>/);
  assert.match(js, /data-id="\$\{esc\(adminId\)\}"/);
  assert.match(js, /value="\$\{esc\(data\.name \|\| ''\)\}"/);
  assert.match(js, /value="\$\{esc\(data\.displayName \|\| ''\)\}"/);
  assert.match(js, /<textarea name="description">\$\{esc\(data\.description \|\| ''\)\}<\/textarea>/);
  assert.match(js, /value="\$\{esc\(\(data\.abilities \|\| \[\]\)\.join\(','\)\)\}"/);
  assert.match(js, /title: isEdit \? `编辑精灵 #\$\{esc\(data\._adminId \|\| data\.id \|\| data\.no \|\| ''\)\}` : '新增精灵'/);
  assert.match(js, /data-evo="name" value="\$\{esc\(stage\.name \|\| ''\)\}"/);
  assert.match(js, /data-evo="displayName" value="\$\{esc\(stage\.displayName \|\| ''\)\}"/);
});

test('frontend escapes home dashboard user-controlled strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeHtml\(state\.user\.username\)/);
  assert.match(app, /escapeHtml\(goal\)/);
  assert.match(app, /escapeHtml\(nextAction\)/);
});

test('frontend escapes learning path challenge settlement strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /escapeHtml\(next\.chapter/);
});

test('frontend escapes co-op dungeon session strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /data-coop-invite="\$\{escapeAttr\(u\.id \|\| ''\)\}"/);
  assert.match(app, /escapeHtml\(session\.host\?\.username/);
  assert.match(app, /escapeHtml\(session\.partner\?\.username/);
  assert.match(app, /escapeHtml\(session\.dungeon\?\.name/);
  assert.match(app, /escapeHtml\(session\.status/);
});

test('frontend escapes compact achievement badge strings', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /<summary title="\$\{escapeAttr\(a\.name\)\}"/);
  assert.match(app, /escapeHtml\(a\.description \|\| ''\)/);
});

test('frontend admin dashboard uses escapeHtml for unsafe values', async () => {
  const js = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.match(js, /function dashEsc\s*\(/);
  assert.match(js, /dashEsc\(data\.__error \|\| '未知错误'\)/);
  assert.match(js, /dashEsc\(r\.displayName \|\| r\.username \|\| '-'\)/);
  assert.match(js, /const esc = v => String\(v \?\? ''\)\.replace/);
});

test('frontend common fallbacks and modal closes avoid inline event handlers', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  assert.match(app, /document\.addEventListener\('error', e => \{/);
  assert.match(app, /img\.dataset\.fallbackSrc/);
  assert.match(app, /document\.addEventListener\('click', e => \{/);
  assert.match(app, /\[data-modal-close\]/);
  assert.doesNotMatch(app, /onerror="this\.onerror=null;this\.src='\/assets\/ui\/spirit-logo\.svg'"/);
  assert.doesNotMatch(app, /onclick="this\.closest\('\.modal-overlay'\)\.remove\(\)"/);
  assert.ok((app.match(/data-fallback-src="\/assets\/ui\/spirit-logo\.svg"/g) || []).length >= 10,
    'common image fallbacks should use delegated data-fallback-src attributes');
  assert.ok((app.match(/data-modal-close="1"/g) || []).length >= 10,
    'common modal closes should use delegated data-modal-close attributes');
});

test('frontend image error handling avoids inline onerror attributes', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  const admin = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  assert.doesNotMatch(app, /\sonerror\s*=/);
  assert.doesNotMatch(admin, /\sonerror\s*=/);
  assert.match(app, /data-img-error-action="hide"/);
  assert.match(app, /data-fallback-src="\/assets\/avatars\/\$\{escapeAttr\(a\.id\)\}\.svg"/);
  assert.match(admin, /document\.addEventListener\('error', e => \{/);
  assert.match(admin, /data-img-error-action="fade missing-title"/);
  assert.match(admin, /data-fallback-src="\$\{esc\(iconSrc\)\}"/);
});

test('frontend script CSP no longer depends on inline event handlers', async () => {
  const app = await readFile(path.resolve(import.meta.dirname, '../public/app.js'), 'utf8');
  const admin = await readFile(path.resolve(import.meta.dirname, '../public/admin.js'), 'utf8');
  const screenshotTemplate = await readFile(path.resolve(import.meta.dirname, '../public/assets/ios/screenshot-templates.html'), 'utf8');
  const screenshotControls = await readFile(path.resolve(import.meta.dirname, '../public/assets/ios/screenshot-templates.js'), 'utf8');
  const server = await readFile(path.resolve(import.meta.dirname, '../server/index.mjs'), 'utf8');
  const inlineEventAttr = /\son(?:click|change|input|submit|error|load|mouseover|keydown|keyup)\s*=/;
  assert.doesNotMatch(app, inlineEventAttr);
  assert.doesNotMatch(admin, inlineEventAttr);
  assert.doesNotMatch(screenshotTemplate, inlineEventAttr);
  assert.match(app, /\[data-app-action\]/);
  assert.match(screenshotTemplate, /<script src="\.\/screenshot-templates\.js"><\/script>/);
  assert.doesNotMatch(screenshotTemplate, /<script>\s*\/\//);
  assert.match(screenshotControls, /addEventListener\('click'/);
  assert.match(screenshotControls, /URLSearchParams\(window\.location\.search\)/);
  assert.match(server, /"script-src 'self'"/);
  assert.doesNotMatch(server, /"script-src 'self' 'unsafe-inline'"/);
  assert.match(server, /"style-src 'self' 'unsafe-inline'"/);
});
