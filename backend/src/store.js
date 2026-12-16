import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applyGameAction, createInitialGameState, serializeGameState } from './game.js';
import {
  LOCAL_TEST_PASSWORD,
  createDemoSeedDatabase,
  createEmptyDatabase,
  createTestSeedDatabase,
} from './seed.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  signSessionToken,
  verifyPassword,
  verifySignedSessionToken,
} from './security.js';

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const serialized = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (error) {
    if (error && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EXDEV')) {
      fs.writeFileSync(filePath, serialized, 'utf8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      return;
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw error;
  }
}

function normalizeName(value) {
  return value.trim().replace(/\s+/g, ' ');
}

export function createStore({
  dataFile,
  testMode = true,
  demoMode = false,
  demoPassword = null,
  sessionSecret = null,
  sessionTtlMs = 7 * 24 * 60 * 60 * 1000,
}) {
  let db;

  function persist() {
    atomicWriteJson(dataFile, db);
  }

  function isUserAllowed(user) {
    if (!user || user.active === false) {
      return false;
    }
    if (user.isTestFixture && !testMode) {
      return false;
    }
    if (user.isDemoFixture && !demoMode) {
      return false;
    }
    return true;
  }

  function ensureDemoSeedUpToDate() {
    if (!demoMode || !demoPassword) return;
    const demoUsers = db.users.filter((u) => u.isDemoFixture);
    if (demoUsers.length === 0) {
      if (db.users.length === 0) {
        db = createDemoSeedDatabase(demoPassword);
        persist();
      }
      return;
    }
    if (!verifyPassword(demoPassword, demoUsers[0].passwordHash)) {
      const now = Date.now();
      for (const user of demoUsers) {
        user.passwordHash = hashPassword(demoPassword);
        db.userSessionNotBefore[user.id] = now;
      }
      db.sessions = [];
      persist();
    }
  }

  function load() {
    if (fs.existsSync(dataFile)) {
      const raw = fs.readFileSync(dataFile, 'utf8');
      db = JSON.parse(raw);
      db.schools ??= [];
      db.users ??= [];
      db.classes ??= [];
      db.schoolLinks ??= [];
      db.enrollments ??= [];
      db.familyLinks ??= [];
      db.games ??= {};
      db.sessions ??= [];
      db.revokedSessionIds ??= [];
      db.userSessionNotBefore ??= {};
      ensureDemoSeedUpToDate();
    } else {
      if (demoMode && demoPassword) {
        db = createDemoSeedDatabase(demoPassword);
      } else if (testMode) {
        db = createTestSeedDatabase();
      } else {
        db = createEmptyDatabase();
      }
      persist();
    }
  }

  load();

  function toPublicUser(user) {
    return {
      id: user.id,
      name: user.name,
      role: user.role,
    };
  }

  function getUserById(userId) {
    return db.users.find((u) => u.id === userId) ?? null;
  }

  function authenticate(username, password) {
    if (demoMode && !testMode && typeof password === 'string' && password.toLowerCase() === LOCAL_TEST_PASSWORD) {
      return null;
    }
    const normalized = username.trim().toLowerCase();
    const user = db.users.find((u) => u.username.toLowerCase() === normalized);
    if (!isUserAllowed(user)) {
      return null;
    }
    if (!verifyPassword(password, user.passwordHash)) {
      return null;
    }
    return toPublicUser(user);
  }

  function pruneRevokedSessions(now) {
    const before = db.revokedSessionIds.length;
    db.revokedSessionIds = db.revokedSessionIds.filter((item) => item.expiresAt > now);
    return db.revokedSessionIds.length !== before;
  }

  function createSession(userId) {
    const now = Date.now();
    const expiresAt = now + sessionTtlMs;
    const maxAgeSeconds = Math.max(1, Math.floor(sessionTtlMs / 1000));

    if (sessionSecret) {
      const jti = crypto.randomBytes(16).toString('hex');
      const token = signSessionToken({ userId, jti, issuedAt: now, expiresAt }, sessionSecret);
      return { token, maxAgeSeconds };
    }

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    db.sessions.push({
      tokenHash,
      userId,
      createdAt: now,
      expiresAt,
    });
    persist();
    return { token, maxAgeSeconds };
  }

  function getSessionUser(token) {
    if (typeof token !== 'string' || token.trim() === '') {
      return null;
    }
    const now = Date.now();

    if (sessionSecret && token.startsWith('v1.')) {
      const signed = verifySignedSessionToken(token, sessionSecret);
      if (!signed || signed.expiresAt <= now) {
        return null;
      }
      if (pruneRevokedSessions(now)) {
        persist();
      }
      if (db.revokedSessionIds.some((item) => item.jti === signed.jti)) {
        return null;
      }
      const notBefore = db.userSessionNotBefore[signed.userId];
      if (typeof notBefore === 'number' && signed.issuedAt < notBefore) {
        return null;
      }
      const user = getUserById(signed.userId);
      if (!isUserAllowed(user)) {
        return null;
      }
      return toPublicUser(user);
    }

    const tokenHash = hashSessionToken(token);
    const sessionIndex = db.sessions.findIndex((s) => s.tokenHash === tokenHash);
    if (sessionIndex === -1) {
      return null;
    }

    const session = db.sessions[sessionIndex];
    if (session.expiresAt <= now) {
      db.sessions.splice(sessionIndex, 1);
      persist();
      return null;
    }

    const user = getUserById(session.userId);
    if (!isUserAllowed(user)) {
      db.sessions.splice(sessionIndex, 1);
      persist();
      return null;
    }

    return toPublicUser(user);
  }

  function deleteSession(token) {
    if (typeof token !== 'string' || token.trim() === '') {
      return false;
    }

    if (sessionSecret && token.startsWith('v1.')) {
      const signed = verifySignedSessionToken(token, sessionSecret);
      if (!signed) {
        return false;
      }
      const now = Date.now();
      pruneRevokedSessions(now);
      if (!db.revokedSessionIds.some((item) => item.jti === signed.jti)) {
        db.revokedSessionIds.push({ jti: signed.jti, expiresAt: signed.expiresAt });
        persist();
      }
      return true;
    }

    const tokenHash = hashSessionToken(token);
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
    if (db.sessions.length !== before) {
      persist();
      return true;
    }
    return false;
  }

  function revokeUserSessions(userId) {
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.userId !== userId);
    let changed = db.sessions.length !== before;
    if (sessionSecret) {
      db.userSessionNotBefore[userId] = Date.now();
      changed = true;
    }
    if (changed) {
      persist();
    }
  }

  function getAuthorizedSchoolId(schoolUserId) {
    const link = db.schoolLinks.find(
      (item) => item.userId === schoolUserId && item.status === 'active'
    );
    return link ? link.schoolId : null;
  }

  function getOrInitGame(childId) {
    if (!db.games[childId]) {
      db.games[childId] = createInitialGameState(1);
      persist();
    }
    return serializeGameState(db.games[childId]);
  }

  function getChildGame(childId) {
    const user = getUserById(childId);
    if (!user || user.role !== 'child' || user.active === false) {
      return { ok: false, status: 403, error: 'Perfil de criança indisponível.' };
    }
    return { ok: true, game: getOrInitGame(childId) };
  }

  function mutateChildGame(childId, payload) {
    const user = getUserById(childId);
    if (!user || user.role !== 'child' || user.active === false) {
      return { ok: false, status: 403, error: 'Perfil de criança indisponível.' };
    }
    const current = getOrInitGame(childId);
    const result = applyGameAction(current, payload);
    if (!result.ok) {
      return result;
    }
    db.games[childId] = serializeGameState(result.game);
    persist();
    return { ok: true, game: serializeGameState(db.games[childId]) };
  }

  function listClassesForSchoolUser(schoolUserId) {
    const schoolId = getAuthorizedSchoolId(schoolUserId);
    if (!schoolId) {
      return { ok: false, status: 403, error: 'Vínculo escolar não autorizado ou revogado.' };
    }
    const classes = db.classes
      .filter((c) => c.schoolId === schoolId)
      .map((c) => ({ id: c.id, name: c.name }));
    return { ok: true, classes };
  }

  function createClassForSchoolUser(schoolUserId, rawName) {
    const schoolId = getAuthorizedSchoolId(schoolUserId);
    if (!schoolId) {
      return { ok: false, status: 403, error: 'Vínculo escolar não autorizado ou revogado.' };
    }
    if (typeof rawName !== 'string') {
      return { ok: false, status: 400, error: 'Informe o nome da turma.' };
    }
    const name = normalizeName(rawName);
    if (name.length < 1 || name.length > 80) {
      return { ok: false, status: 400, error: 'O nome da turma deve ter entre 1 e 80 caracteres.' };
    }

    const duplicate = db.classes.some(
      (c) => c.schoolId === schoolId && c.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, status: 409, error: 'Já existe uma turma com esse nome nesta escola.' };
    }

    const newClass = {
      id: `turma-${crypto.randomBytes(6).toString('hex')}`,
      schoolId,
      name,
    };
    db.classes.push(newClass);
    persist();
    return { ok: true, classItem: { id: newClass.id, name: newClass.name } };
  }

  function listChildrenInClassForSchoolUser(schoolUserId, classId) {
    const schoolId = getAuthorizedSchoolId(schoolUserId);
    if (!schoolId) {
      return { ok: false, status: 403, error: 'Vínculo escolar não autorizado ou revogado.' };
    }

    const classItem = db.classes.find((c) => c.id === classId && c.schoolId === schoolId);
    if (!classItem) {
      return { ok: false, status: 403, error: 'Turma não autorizada para esta escola.' };
    }

    const enrollments = db.enrollments.filter(
      (e) => e.schoolId === schoolId && e.classId === classId && e.status === 'active'
    );

    const children = [];
    for (const enrollment of enrollments) {
      const child = getUserById(enrollment.childId);
      if (!child || child.role !== 'child' || child.active === false) continue;
      const game = getOrInitGame(child.id);
      children.push({
        id: child.id,
        name: child.name,
        stage: game.stage,
      });
    }

    return { ok: true, children };
  }

  function transferChildForSchoolUser(schoolUserId, sourceClassId, childId, targetClassId) {
    const schoolId = getAuthorizedSchoolId(schoolUserId);
    if (!schoolId) {
      return { ok: false, status: 403, error: 'Vínculo escolar não autorizado ou revogado.' };
    }

    if (typeof targetClassId !== 'string' || targetClassId.trim() === '') {
      return { ok: false, status: 400, error: 'Informe a turma de destino.' };
    }

    const sourceClass = db.classes.find((c) => c.id === sourceClassId && c.schoolId === schoolId);
    if (!sourceClass) {
      return { ok: false, status: 403, error: 'Turma de origem não autorizada para esta escola.' };
    }

    const targetClass = db.classes.find((c) => c.id === targetClassId && c.schoolId === schoolId);
    if (!targetClass) {
      return { ok: false, status: 403, error: 'Turma de destino não autorizada para esta escola.' };
    }

    if (sourceClass.id === targetClass.id) {
      return {
        ok: false,
        status: 400,
        error: 'A turma de destino deve ser diferente da turma atual.',
      };
    }

    const enrollment = db.enrollments.find(
      (e) => e.childId === childId && e.schoolId === schoolId && e.status === 'active'
    );
    if (!enrollment) {
      return {
        ok: false,
        status: 403,
        error: 'Criança sem vínculo ativo na escola autorizada.',
      };
    }

    if (enrollment.classId !== sourceClass.id) {
      return {
        ok: false,
        status: 409,
        error: 'A criança não está mais matriculada na turma de origem informada.',
      };
    }

    enrollment.classId = targetClass.id;
    persist();
    return { ok: true };
  }

  function getChildReportForSchoolUser(schoolUserId, childId) {
    const schoolId = getAuthorizedSchoolId(schoolUserId);
    if (!schoolId) {
      return { ok: false, status: 403, error: 'Vínculo escolar não autorizado ou revogado.' };
    }

    const enrollment = db.enrollments.find(
      (e) => e.childId === childId && e.schoolId === schoolId && e.status === 'active'
    );
    if (!enrollment) {
      return { ok: false, status: 403, error: 'Acesso negado ao relatório desta criança.' };
    }

    const child = getUserById(childId);
    if (!child || child.role !== 'child' || child.active === false) {
      return { ok: false, status: 403, error: 'Acesso negado ao relatório desta criança.' };
    }

    return {
      ok: true,
      report: {
        name: child.name,
        game: getOrInitGame(child.id),
      },
    };
  }

  function getFamilyReportForParent(parentUserId) {
    const link = db.familyLinks.find(
      (item) => item.parentId === parentUserId && item.status === 'active'
    );
    if (!link) {
      return { ok: false, status: 403, error: 'Vínculo familiar não encontrado ou revogado.' };
    }

    const child = getUserById(link.childId);
    if (!child || child.role !== 'child' || child.active === false) {
      return { ok: false, status: 403, error: 'Criança vinculada indisponível.' };
    }

    return {
      ok: true,
      report: {
        name: child.name,
        game: getOrInitGame(child.id),
      },
    };
  }

  // Link revocation helpers (for administrative/lifecycle control and tests)
  function revokeFamilyLink(parentId, childId) {
    let changed = false;
    for (const link of db.familyLinks) {
      if (link.parentId === parentId && (!childId || link.childId === childId) && link.status !== 'revoked') {
        link.status = 'revoked';
        changed = true;
      }
    }
    if (changed) persist();
    return changed;
  }

  function revokeEnrollment(childId, schoolId) {
    let changed = false;
    for (const enrollment of db.enrollments) {
      if (
        enrollment.childId === childId &&
        (!schoolId || enrollment.schoolId === schoolId) &&
        enrollment.status !== 'revoked'
      ) {
        enrollment.status = 'revoked';
        changed = true;
      }
    }
    if (changed) persist();
    return changed;
  }

  function revokeSchoolLink(userId, schoolId) {
    let changed = false;
    for (const link of db.schoolLinks) {
      if (link.userId === userId && (!schoolId || link.schoolId === schoolId) && link.status !== 'revoked') {
        link.status = 'revoked';
        changed = true;
      }
    }
    if (changed) persist();
    return changed;
  }

  return {
    dataFile,
    testMode,
    demoMode,
    authenticate,
    createSession,
    getSessionUser,
    deleteSession,
    revokeUserSessions,
    getChildGame,
    mutateChildGame,
    listClassesForSchoolUser,
    createClassForSchoolUser,
    listChildrenInClassForSchoolUser,
    transferChildForSchoolUser,
    getChildReportForSchoolUser,
    getFamilyReportForParent,
    revokeFamilyLink,
    revokeEnrollment,
    revokeSchoolLink,
  };
}
