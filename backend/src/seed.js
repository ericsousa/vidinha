import { createInitialGameState } from './game.js';
import { hashPassword } from './security.js';

export const LOCAL_TEST_PASSWORD = 'vidinha-local';

export function createEmptyDatabase() {
  return {
    schemaVersion: 1,
    schools: [],
    users: [],
    classes: [],
    schoolLinks: [],
    enrollments: [],
    familyLinks: [],
    games: {},
    sessions: [],
    revokedSessionIds: [],
    userSessionNotBefore: {},
  };
}

function buildFictionalSeedDatabase(password, { isTestFixture = false, isDemoFixture = false }) {
  const passwordHash = () => hashPassword(password);

  return {
    schemaVersion: 1,
    schools: [
      { id: 'school-1', name: 'Escola Municipal Sol Nascente' },
      { id: 'school-2', name: 'Escola Estadual Horizonte' },
    ],
    users: [
      {
        id: 'child-lia',
        username: 'lia',
        name: 'Lia',
        role: 'child',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'child-pedro',
        username: 'pedro',
        name: 'Pedro',
        role: 'child',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'child-caio',
        username: 'caio',
        name: 'Caio',
        role: 'child',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'school-user-1',
        username: 'escola',
        name: 'Escola Sol Nascente',
        role: 'school',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'school-user-2',
        username: 'escola-b',
        name: 'Escola Horizonte',
        role: 'school',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'school-user-revoked',
        username: 'escola-revogada',
        name: 'Gestão Revogada',
        role: 'school',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'parent-lia',
        username: 'familia',
        name: 'Responsável da Lia',
        role: 'parent',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'parent-pedro',
        username: 'familia-pedro',
        name: 'Responsável do Pedro',
        role: 'parent',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
      {
        id: 'parent-revoked',
        username: 'familia-revogada',
        name: 'Responsável Revogado',
        role: 'parent',
        passwordHash: passwordHash(),
        active: true,
        isTestFixture,
        isDemoFixture,
      },
    ],
    classes: [
      { id: 'turma-3a', schoolId: 'school-1', name: '3º Ano A' },
      { id: 'turma-3b', schoolId: 'school-1', name: '3º Ano B' },
      { id: 'turma-4a', schoolId: 'school-2', name: '4º Ano A' },
    ],
    schoolLinks: [
      { userId: 'school-user-1', schoolId: 'school-1', status: 'active' },
      { userId: 'school-user-2', schoolId: 'school-2', status: 'active' },
      { userId: 'school-user-revoked', schoolId: 'school-1', status: 'revoked' },
    ],
    enrollments: [
      { childId: 'child-lia', schoolId: 'school-1', classId: 'turma-3a', status: 'active' },
      { childId: 'child-pedro', schoolId: 'school-1', classId: 'turma-3b', status: 'active' },
      { childId: 'child-caio', schoolId: 'school-2', classId: 'turma-4a', status: 'active' },
    ],
    familyLinks: [
      { parentId: 'parent-lia', childId: 'child-lia', status: 'active' },
      { parentId: 'parent-pedro', childId: 'child-pedro', status: 'active' },
      { parentId: 'parent-revoked', childId: 'child-lia', status: 'revoked' },
    ],
    games: {
      'child-lia': createInitialGameState(1),
      'child-pedro': createInitialGameState(1),
      'child-caio': createInitialGameState(1),
    },
    sessions: [],
    revokedSessionIds: [],
    userSessionNotBefore: {},
  };
}

export function createTestSeedDatabase() {
  return buildFictionalSeedDatabase(LOCAL_TEST_PASSWORD, {
    isTestFixture: true,
    isDemoFixture: false,
  });
}

export function createDemoSeedDatabase(demoPassword) {
  return buildFictionalSeedDatabase(demoPassword, {
    isTestFixture: false,
    isDemoFixture: true,
  });
}
