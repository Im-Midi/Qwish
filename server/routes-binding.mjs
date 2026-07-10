// server/routes-binding.mjs
// Multi-role binding, guardian, and admin profile routes.
// Kept as a registrable module so tests can exercise the API contract without
// importing the full HTTP server.

export const GRADE_LEVEL_ENUM = [
  'kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6',
  'mg1', 'mg2', 'mg3', 'hg1', 'hg2', 'hg3',
  'college', 'master', 'phd',
];

export const POSITION_ENUM = ['student', 'parent', 'teacher', 'adult'];

const MINOR_GRADES = new Set([
  'kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6',
  'mg1', 'mg2', 'mg3',
]);

const GUARDIAN_BIND_GENERIC = '无法绑定该手机号，请确认对方信息或联系客服';

export const AVATAR_CATALOG = [
  { id: 1, name: '小学生男 1', tags: ['student', 'male', 'primary'] },
  { id: 2, name: '小学生男 2', tags: ['student', 'male', 'primary'] },
  { id: 3, name: '小学生女 1', tags: ['student', 'female', 'primary'] },
  { id: 4, name: '小学生女 2', tags: ['student', 'female', 'primary'] },
  { id: 5, name: '初中生男 1', tags: ['student', 'male', 'middle'] },
  { id: 6, name: '初中生男 2', tags: ['student', 'male', 'middle'] },
  { id: 7, name: '初中生女 1', tags: ['student', 'female', 'middle'] },
  { id: 8, name: '初中生女 2', tags: ['student', 'female', 'middle'] },
  { id: 9, name: '高中生男 1', tags: ['student', 'male', 'high'] },
  { id: 10, name: '高中生女 1', tags: ['student', 'female', 'high'] },
  { id: 11, name: '大学生男 1', tags: ['student', 'male', 'college'] },
  { id: 12, name: '大学生女 1', tags: ['student', 'female', 'college'] },
  { id: 13, name: '家长男', tags: ['parent', 'male'] },
  { id: 14, name: '家长女', tags: ['parent', 'female'] },
  { id: 15, name: '老师男', tags: ['teacher', 'male'] },
  { id: 16, name: '老师女', tags: ['teacher', 'female'] },
  { id: 17, name: '成人男', tags: ['adult', 'male'] },
  { id: 18, name: '成人女', tags: ['adult', 'female'] },
  { id: 19, name: '通用头像 1', tags: ['neutral'] },
  { id: 20, name: '通用头像 2', tags: ['neutral'] },
];

function httpError(message, status = 400, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function route(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (typeof next === 'function') return next(err);
      const status = Number(err?.status) || 500;
      return res.status(status).json({ error: err?.message || '服务器错误', code: err?.code });
    }
  };
}

function ensureAudit(db) {
  if (!Array.isArray(db.audit)) db.audit = [];
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
}

function safePublicUser(user = {}) {
  return {
    id: user.id,
    username: user.username,
    phone: user.phone || null,
    role: user.role,
    schoolRole: user.schoolRole || null,
    schoolId: user.schoolId || null,
    classId: user.classId || null,
    disabled: !!user.disabled,
    gradeLevel: user.gradeLevel || null,
    position: user.position || null,
    avatarId: Number(user.avatarId) || 1,
    guardianUserId: user.guardianUserId ?? null,
    guardianUserIds: Array.isArray(user.guardianUserIds) ? user.guardianUserIds : [],
    dependentUserIds: Array.isArray(user.dependentUserIds) ? user.dependentUserIds : [],
    dailyPlayTimeLimitMin: user.dailyPlayTimeLimitMin ?? null,
    todayPlayTimeMin: Number(user.todayPlayTimeMin) || 0,
    todayPlayDate: user.todayPlayDate || null,
    coins: Number(user.coins) || 0,
    bound: !!user.bound,
  };
}

function dependentView(child = {}) {
  const limit = child.dailyPlayTimeLimitMin ?? null;
  const played = Number(child.todayPlayTimeMin) || 0;
  return {
    ...safePublicUser(child),
    timeLimitMinutes: limit,
    playedMinutesToday: played,
  };
}

function findUser(db, id) {
  return (db.users || []).find(u => Number(u.id) === Number(id)) || null;
}

function findUserByPhone(db, phone) {
  return (db.users || []).find(u => u.phone && String(u.phone) === String(phone)) || null;
}

function paramId(req, ...names) {
  for (const name of names) {
    const raw = req.params?.[name];
    if (raw !== undefined && raw !== null && raw !== '') return Number(raw);
  }
  return NaN;
}

function validateGradeLevel(value, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError('gradeLevel 年级必填', 400);
    return null;
  }
  const gradeLevel = String(value).trim();
  if (!GRADE_LEVEL_ENUM.includes(gradeLevel)) throw httpError('年级取值无效', 400);
  return gradeLevel;
}

function validatePosition(value, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError('position 定位必填', 400);
    return null;
  }
  const position = String(value).trim();
  if (!POSITION_ENUM.includes(position)) throw httpError('position 定位取值无效', 400);
  return position;
}

function validateAvatarId(value, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError('avatarId 头像必填', 400);
    return null;
  }
  const avatarId = Number(value);
  if (!Number.isInteger(avatarId) || avatarId < 1 || avatarId > 20) {
    throw httpError('avatarId 头像范围必须为 1-20', 400);
  }
  return avatarId;
}

function canBeDependent(child = {}) {
  const age = Number(child.profile?.age);
  if (Number.isFinite(age) && age > 0) return age < 16;
  return !!child.gradeLevel && MINOR_GRADES.has(String(child.gradeLevel));
}

function assertGuardianAccount(user = {}) {
  const position = String(user.position || '').toLowerCase();
  const role = String(user.role || '').toLowerCase();
  if (position === 'parent' || role === 'parent' || role === 'guardian') return;
  throw httpError('需要家长身份', 403);
}

function guardianDependents(db, self) {
  const ids = new Set((Array.isArray(self.dependentUserIds) ? self.dependentUserIds : []).map(Number));
  for (const user of db.users || []) {
    if (Number(user.guardianUserId) === Number(self.id)) ids.add(Number(user.id));
    if (Array.isArray(user.guardianUserIds) && user.guardianUserIds.some(id => Number(id) === Number(self.id))) {
      ids.add(Number(user.id));
    }
  }
  return [...ids]
    .map(id => findUser(db, id))
    .filter(Boolean)
    .map(dependentView);
}

function hasGuardianAccess(parent, child) {
  if (!parent || !child) return false;
  const parentId = Number(parent.id);
  const childId = Number(child.id);
  const parentDeps = Array.isArray(parent.dependentUserIds) ? parent.dependentUserIds.map(Number) : [];
  const childGuardians = Array.isArray(child.guardianUserIds) ? child.guardianUserIds.map(Number) : [];
  return parentDeps.includes(childId)
    || Number(child.guardianUserId) === parentId
    || childGuardians.includes(parentId);
}

async function withWrite(deps, fn) {
  if (typeof deps.mutateDb === 'function') return deps.mutateDb(fn);
  const db = await deps.loadDb();
  const out = await fn(db);
  if (typeof deps.saveDb === 'function') await deps.saveDb(db);
  return out;
}

function writeAudit(db, entry) {
  ensureAudit(db);
  const full = { at: new Date().toISOString(), ...entry };
  db.audit.push(full);
  db.auditLogs.push(full);
}

function addItemsToUser(user, items = []) {
  user.items = Array.isArray(user.items) ? user.items : [];
  user.bag = Array.isArray(user.bag) ? user.bag : [];
  for (const raw of items) {
    const id = String(raw?.id || raw?.name || raw?.itemName || '').trim();
    const count = Number(raw?.count ?? raw?.qty ?? 1);
    if (!id) throw httpError('道具 id 必填', 400);
    if (!Number.isInteger(count) || count <= 0) throw httpError('道具数量必须为正整数', 400);
    const existingItem = user.items.find(item => String(item.id || item.name) === id);
    if (existingItem) existingItem.count = Number(existingItem.count || existingItem.qty || 0) + count;
    else user.items.push({ id, count });
    const existingBag = user.bag.find(item => String(item.name || item.id) === id);
    if (existingBag) existingBag.qty = Number(existingBag.qty || existingBag.count || 0) + count;
    else user.bag.push({ name: id, qty: count });
  }
}

export function registerBindingRoutes(app, deps) {
  const { requireAuth, requireAdmin, loadDb } = deps;
  if (typeof requireAuth !== 'function') throw new Error('registerBindingRoutes requires requireAuth');
  if (typeof requireAdmin !== 'function') throw new Error('registerBindingRoutes requires requireAdmin');
  if (typeof loadDb !== 'function') throw new Error('registerBindingRoutes requires loadDb');

  app.get('/api/avatars', route(async (req, res) => {
    res.json({ avatars: AVATAR_CATALOG });
  }));

  app.post('/api/me/bind', requireAuth, route(async (req, res) => {
    const body = req.body || {};
    const gradeLevel = validateGradeLevel(body.gradeLevel, { required: true });
    const position = validatePosition(body.position, { required: true });
    if (position === 'teacher') throw httpError('角色需由管理员分配，不可自助选择', 403);
    const avatarId = validateAvatarId(body.avatarId, { required: true });

    const out = await withWrite(deps, async db => {
      const user = findUser(db, req.session.userId);
      if (!user) throw httpError('用户不存在', 404);
      const before = {
        gradeLevel: user.gradeLevel,
        position: user.position,
        avatarId: user.avatarId,
        bound: !!user.bound,
      };
      user.gradeLevel = gradeLevel;
      user.position = position;
      user.avatarId = avatarId;
      user.bound = true;
      writeAudit(db, {
        type: 'me-bind',
        userId: user.id,
        before,
        after: { gradeLevel, position, avatarId, bound: true },
      });
      return { user: safePublicUser(user) };
    });
    res.json(out);
  }));

  app.get('/api/guardian/dependents', requireAuth, route(async (req, res) => {
    const db = await loadDb();
    const self = findUser(db, req.session.userId);
    if (!self) throw httpError('用户不存在', 404);
    assertGuardianAccount(self);
    res.json({ dependents: guardianDependents(db, self) });
  }));

  app.post('/api/guardian/bind-dependent', requireAuth, route(async (req, res) => {
    const phone = String(req.body?.dependentPhone || req.body?.childPhone || '').trim();
    if (!phone) throw httpError('请提供被监护人手机号', 400);

    const out = await withWrite(deps, async db => {
      const self = findUser(db, req.session.userId);
      if (!self) throw httpError('用户不存在', 404);
      assertGuardianAccount(self);
      const child = findUserByPhone(db, phone);
      if (!child) throw httpError(GUARDIAN_BIND_GENERIC, 400, { code: 'GUARDIAN_BIND_UNAVAILABLE' });
      if (Number(child.id) === Number(self.id)) throw httpError('不能将自己设为被监护人', 400);
      if (child.guardianUserId != null && Number(child.guardianUserId) !== Number(self.id)) {
        throw httpError(GUARDIAN_BIND_GENERIC, 400, { code: 'GUARDIAN_BIND_UNAVAILABLE' });
      }
      if (!canBeDependent(child)) {
        throw httpError(GUARDIAN_BIND_GENERIC, 400, { code: 'GUARDIAN_BIND_UNAVAILABLE' });
      }
      self.dependentUserIds = Array.from(new Set([...(self.dependentUserIds || []).map(Number), Number(child.id)]));
      child.guardianUserId = Number(self.id);
      child.guardianUserIds = Array.from(new Set([...(child.guardianUserIds || []).map(Number), Number(self.id)]));
      writeAudit(db, { type: 'guardian-bind', userId: self.id, targetUserId: child.id });
      return {
        self: safePublicUser(self),
        child: dependentView(child),
        dependents: guardianDependents(db, self),
      };
    });
    res.json(out);
  }));

  app.post('/api/guardian/grant-coins/:childId', requireAuth, route(async (req, res) => {
    const amount = Number(req.body?.amount);
    if (!Number.isInteger(amount) || amount <= 0) throw httpError('金币数量必须为正整数', 400);
    const childId = paramId(req, 'childId');
    if (!Number.isFinite(childId)) throw httpError('参数错误', 400);

    const out = await withWrite(deps, async db => {
      const self = findUser(db, req.session.userId);
      const child = findUser(db, childId);
      if (!self || !child) throw httpError('用户不存在', 404);
      if (!hasGuardianAccess(self, child)) throw httpError('无监护权限', 403, { code: 'NOT_GUARDIAN' });
      const selfCoins = Number(self.coins) || 0;
      if (selfCoins < amount) throw httpError('金币余额不足', 402);
      self.coins = selfCoins - amount;
      child.coins = (Number(child.coins) || 0) + amount;
      writeAudit(db, {
        type: 'guardian-grant-coins',
        userId: self.id,
        targetUserId: child.id,
        amount,
      });
      return {
        self: safePublicUser(self),
        child: dependentView(child),
        selfCoins: self.coins,
        childCoins: child.coins,
        granted: amount,
      };
    });
    res.json(out);
  }));

  app.post('/api/guardian/set-time-limit/:childId', requireAuth, route(async (req, res) => {
    const childId = paramId(req, 'childId');
    if (!Number.isFinite(childId)) throw httpError('参数错误', 400);
    const raw = req.body?.minutes ?? req.body?.limitMin;
    let minutes = null;
    if (raw !== null && raw !== undefined && raw !== '') {
      minutes = Number(raw);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
        throw httpError('时长需为 0-1440 的整数（分钟），传 null 取消限制', 400);
      }
    }

    const out = await withWrite(deps, async db => {
      const self = findUser(db, req.session.userId);
      const child = findUser(db, childId);
      if (!self || !child) throw httpError('用户不存在', 404);
      if (!hasGuardianAccess(self, child)) throw httpError('无监护权限', 403, { code: 'NOT_GUARDIAN' });
      const before = child.dailyPlayTimeLimitMin ?? null;
      child.dailyPlayTimeLimitMin = minutes;
      writeAudit(db, {
        type: 'guardian-set-time-limit',
        userId: self.id,
        targetUserId: child.id,
        before,
        after: minutes,
      });
      return { child: dependentView(child), childId, dailyPlayTimeLimitMin: minutes };
    });
    res.json(out);
  }));

  app.post('/api/admin/users/:id/grant-items', requireAdmin, route(async (req, res) => {
    const targetId = paramId(req, 'id', 'userId');
    if (!Number.isFinite(targetId)) throw httpError('参数错误', 400);
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const coins = body.coins === undefined || body.coins === null || body.coins === '' ? null : Number(body.coins);
    if (coins !== null && (!Number.isInteger(coins) || coins < 0 || coins > 100000)) {
      throw httpError('coins 必须为 0-100000 的整数', 400);
    }

    const out = await withWrite(deps, async db => {
      const user = findUser(db, targetId);
      if (!user) throw httpError('用户不存在', 404);
      if (items.length) addItemsToUser(user, items);
      if (coins !== null) user.coins = (Number(user.coins) || 0) + coins;
      writeAudit(db, {
        type: 'admin-grant-items',
        userId: req.session.userId,
        targetUserId: user.id,
        items,
        coins,
      });
      return { user: safePublicUser(user) };
    });
    res.json(out);
  }));

  app.patch('/api/admin/users/:id', requireAdmin, route(async (req, res) => {
    const targetId = paramId(req, 'id', 'userId');
    if (!Number.isFinite(targetId)) throw httpError('参数错误', 400);
    const body = req.body || {};

    const out = await withWrite(deps, async db => {
      const user = findUser(db, targetId);
      if (!user) throw httpError('用户不存在', 404);
      const before = {
        gradeLevel: user.gradeLevel,
        position: user.position,
        avatarId: user.avatarId,
        bound: !!user.bound,
      };
      if (body.gradeLevel !== undefined) user.gradeLevel = validateGradeLevel(body.gradeLevel);
      if (body.position !== undefined) user.position = validatePosition(body.position);
      if (body.avatarId !== undefined) user.avatarId = validateAvatarId(body.avatarId);
      if (body.bound !== undefined) user.bound = !!body.bound;
      if (body.gradeLevel !== undefined || body.position !== undefined || body.avatarId !== undefined) {
        user.bound = true;
      }
      writeAudit(db, {
        type: 'admin-user-patch',
        userId: req.session.userId,
        targetUserId: user.id,
        before,
        after: {
          gradeLevel: user.gradeLevel,
          position: user.position,
          avatarId: user.avatarId,
          bound: !!user.bound,
        },
      });
      return { user: safePublicUser(user) };
    });
    res.json(out);
  }));
}
