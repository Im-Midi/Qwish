import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { registerAccountRoutes } from '../server/routes/routes-account.mjs';

async function startAccountApp(db) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: 1 };
    next();
  });
  const requireAuth = (_req, _res, next) => next();
  const mutateDb = async (fn) => fn(db);
  registerAccountRoutes(app, { requireAuth, mutateDb });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

test('account deletion can be initiated in-app and cancelled during retention', async () => {
  const db = {
    users: [{ id: 1, username: 'student_1', status: 'active' }],
    audit: [],
  };
  const { base, close } = await startAccountApp(db);
  try {
    const request = await fetch(`${base}/api/user/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'App Store review self-service deletion' }),
    });
    assert.equal(request.status, 200);
    const requested = await request.json();
    assert.equal(requested.ok, true);
    assert.equal(requested.retentionDays, 30);
    assert.equal(requested.status, 'delete_requested');
    assert.match(requested.deleteRequestedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.match(requested.deleteScheduledPurgeAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(db.users[0].status, 'delete_requested');
    assert.equal(db.users[0].deleteReason, 'App Store review self-service deletion');
    assert.equal(db.audit.at(-1).type, 'user-delete-account-request');

    const status = await fetch(`${base}/api/user/delete-account/status`);
    assert.equal(status.status, 200);
    const statusBody = await status.json();
    assert.equal(statusBody.status, 'delete_requested');
    assert.equal(statusBody.retentionDays, 30);
    assert.equal(statusBody.deleteReason, 'App Store review self-service deletion');

    const cancel = await fetch(`${base}/api/user/delete-account/cancel`, { method: 'POST' });
    assert.equal(cancel.status, 200);
    const cancelled = await cancel.json();
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.status, 'active');
    assert.equal(cancelled.hadRequest, true);
    assert.equal(db.users[0].status, 'active');
    assert.equal(db.users[0].deleteRequestedAt, undefined);
    assert.equal(db.users[0].deleteScheduledPurgeAt, undefined);
    assert.equal(db.users[0].deleteReason, undefined);
    assert.equal(db.audit.at(-1).type, 'user-delete-account-cancel');
  } finally {
    await close();
  }
});

test('account deletion refuses already deleted users', async () => {
  const db = {
    users: [{ id: 1, username: 'student_1', status: 'deleted' }],
    audit: [],
  };
  const { base, close } = await startAccountApp(db);
  try {
    const response = await fetch(`${base}/api/user/delete-account`, { method: 'POST' });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.match(body.error, /已删除/);
    assert.equal(db.audit.length, 0);
  } finally {
    await close();
  }
});
