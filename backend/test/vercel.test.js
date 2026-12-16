import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createVercelHandler, normalizeVercelApiUrl } from '../../api/index.mjs';
import { createApp } from '../src/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

const STRONG_DEMO_PASSWORD = 'Vidinha!Demo#2026Strong';
const STRONG_SESSION_SECRET = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0';

function createTempDir(prefix = 'vidinha-vercel-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function startVercelHandlerServer(overrides = {}) {
  const dir = overrides.dir ?? createTempDir();
  const dataFile = overrides.dataFile ?? path.join(dir, 'vidinha-demo.json');
  const handler = createVercelHandler({
    dataFile,
    ...overrides.handlerOptions,
  });

  const server = http.createServer((req, res) => {
    handler(req, res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const { address, port } = server.address();
  const baseUrl = `http://${address}:${port}`;

  async function close() {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  return { server, handler, dir, dataFile, baseUrl, close };
}

function createClient(baseUrl) {
  let cookie = '';

  async function request(method, pathname, body) {
    const headers = {};
    if (cookie) {
      headers.Cookie = cookie;
    }
    let serialized;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serialized = JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers,
      body: serialized,
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      cookie = pair.endsWith('=') ? '' : pair;
    }

    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  return {
    request,
    getCookie: () => cookie,
    setCookie: (value) => {
      cookie = value;
    },
  };
}

test('normalizeVercelApiUrl preserva URL direta e reconstrói rewrites via __vidinha_path', () => {
  assert.equal(normalizeVercelApiUrl('/api/login'), '/api/login');
  assert.equal(normalizeVercelApiUrl('/api/classes/turma-3a/children'), '/api/classes/turma-3a/children');
  assert.equal(normalizeVercelApiUrl('/api?__vidinha_path=login'), '/api/login');
  assert.equal(
    normalizeVercelApiUrl('/api?__vidinha_path=classes/turma-3a/children'),
    '/api/classes/turma-3a/children'
  );
  assert.equal(
    normalizeVercelApiUrl('/api/index?__vidinha_path=family/report&childId=child-pedro'),
    '/api/family/report?childId=child-pedro'
  );
  assert.equal(
    normalizeVercelApiUrl('/api/login?__vidinha_path=login&extra=1'),
    '/api/login?extra=1'
  );
  assert.equal(normalizeVercelApiUrl('/api?__vidinha_path='), '/api');
});

test('Handler Vercel: login com senha forte, cookie Secure, sessão, jogo completo e rewrites /api/*', async (t) => {
  const env = await startVercelHandlerServer({
    handlerOptions: {
      demoMode: true,
      demoPassword: STRONG_DEMO_PASSWORD,
      sessionSecret: STRONG_SESSION_SECRET,
      testMode: true, // deve ser ignorado na nuvem
    },
  });
  t.after(async () => {
    await env.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  assert.equal(env.handler.app.config.testMode, false);
  assert.equal(env.handler.app.config.demoMode, true);

  const child = createClient(env.baseUrl);
  const school = createClient(env.baseUrl);

  // Nunca aceita a senha local na nuvem
  const localPassAttempt = await child.request('POST', '/api/login', {
    username: 'lia',
    password: 'vidinha-local',
  });
  assert.equal(localPassAttempt.status, 401);

  // Login via rewrite (?__vidinha_path=login) com senha forte da env var
  const loginRes = await child.request('POST', '/api?__vidinha_path=login', {
    username: 'lia',
    password: STRONG_DEMO_PASSWORD,
  });
  assert.equal(loginRes.status, 200);
  assert.deepEqual(loginRes.json, { id: 'child-lia', name: 'Lia', role: 'child' });
  const setCookie = loginRes.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Secure/i);

  const savedCookie = child.getCookie();

  // Sessão em /api/me (URL preservada) e /api?__vidinha_path=me (rewrite)
  const meDirect = await child.request('GET', '/api/me');
  assert.equal(meDirect.status, 200);
  assert.deepEqual(meDirect.json, { id: 'child-lia', name: 'Lia', role: 'child' });

  const meRewrite = await child.request('GET', '/api?__vidinha_path=me');
  assert.equal(meRewrite.status, 200);
  assert.deepEqual(meRewrite.json, { id: 'child-lia', name: 'Lia', role: 'child' });

  // Fluxo completo do jogo (Cenário 1)
  let game = await child.request('GET', '/api/game');
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'task');
  assert.equal(game.json.version, 1);

  game = await child.request('POST', '/api?__vidinha_path=game', { version: 1, action: 'task' });
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'allocate');

  game = await child.request('POST', '/api/game', {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'shop');

  game = await child.request('POST', '/api/game', { version: 3, action: 'shop', price: 2 });
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'transport');

  game = await child.request('POST', '/api/game', { version: 4, action: 'transport' });
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'donate');

  game = await child.request('POST', '/api/game', { version: 5, action: 'donate', amount: 1 });
  assert.equal(game.status, 200);
  assert.equal(game.json.stage, 'done');
  assert.equal(game.json.spent, 5);
  assert.equal(game.json.donated, 1);

  // Rota dinâmica via rewrite: escola lista alunos da turma-3a
  assert.equal(
    (
      await school.request('POST', '/api/login', {
        username: 'escola',
        password: STRONG_DEMO_PASSWORD,
      })
    ).status,
    200
  );
  const turma3a = await school.request('GET', '/api?__vidinha_path=classes/turma-3a/children');
  assert.equal(turma3a.status, 200);
  assert.deepEqual(turma3a.json, [{ id: 'child-lia', name: 'Lia', stage: 'done' }]);

  // Função serverless de API não serve arquivos estáticos
  const staticAttempt = await fetch(`${env.baseUrl}/index.html`);
  assert.equal(staticAttempt.status, 404);

  // Logout invalida cookie na instância
  const logout = await child.request('POST', '/api/logout');
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') ?? '', /Secure/i);

  child.setCookie(savedCookie);
  const afterLogout = await child.request('GET', '/api/me');
  assert.equal(afterLogout.status, 401);
});

test('Handler Vercel: sessão assinada (VIDINHA_SESSION_SECRET) permanece válida entre instâncias/cold starts', async (t) => {
  const dirA = createTempDir('vidinha-inst-a-');
  const dirB = createTempDir('vidinha-inst-b-');

  const instA = await startVercelHandlerServer({
    dir: dirA,
    handlerOptions: {
      demoMode: true,
      demoPassword: STRONG_DEMO_PASSWORD,
      sessionSecret: STRONG_SESSION_SECRET,
    },
  });
  const instB = await startVercelHandlerServer({
    dir: dirB,
    handlerOptions: {
      demoMode: true,
      demoPassword: STRONG_DEMO_PASSWORD,
      sessionSecret: STRONG_SESSION_SECRET,
    },
  });
  t.after(async () => {
    await instA.close();
    await instB.close();
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
  });

  // Login na instância A
  const clientA = createClient(instA.baseUrl);
  const login = await clientA.request('POST', '/api/login', {
    username: 'lia',
    password: STRONG_DEMO_PASSWORD,
  });
  assert.equal(login.status, 200);

  // Mesmo cookie autentica na instância B (outro /tmp)
  const clientB = createClient(instB.baseUrl);
  clientB.setCookie(clientA.getCookie());

  const meB = await clientB.request('GET', '/api/me');
  assert.equal(meB.status, 200);
  assert.deepEqual(meB.json, { id: 'child-lia', name: 'Lia', role: 'child' });

  const gameB = await clientB.request('GET', '/api/game');
  assert.equal(gameB.status, 200);
  assert.equal(gameB.json.stage, 'task');
});

test('Segurança na nuvem: bloqueia senha ausente, fraca, vidinha-local e fixtures locais pré-existentes', async (t) => {
  // 1. Demo ativado sem senha -> 503 (fail-closed)
  const missingEnv = await startVercelHandlerServer({
    handlerOptions: {
      demoMode: true,
      demoPassword: '',
    },
  });
  t.after(async () => {
    await missingEnv.close();
    fs.rmSync(missingEnv.dir, { recursive: true, force: true });
  });
  const c1 = createClient(missingEnv.baseUrl);
  assert.equal(
    (await c1.request('POST', '/api/login', { username: 'lia', password: 'vidinha-local' })).status,
    503
  );

  // 2. Demo ativado com senha fraca -> 503
  const weakEnv = await startVercelHandlerServer({
    handlerOptions: {
      demoMode: true,
      demoPassword: 'password123',
    },
  });
  t.after(async () => {
    await weakEnv.close();
    fs.rmSync(weakEnv.dir, { recursive: true, force: true });
  });
  const c2 = createClient(weakEnv.baseUrl);
  assert.equal(
    (await c2.request('POST', '/api/login', { username: 'lia', password: 'password123' })).status,
    503
  );

  // 3. Demo ativado com senha contendo vidinha-local -> 503
  const localReuseEnv = await startVercelHandlerServer({
    handlerOptions: {
      demoMode: true,
      demoPassword: 'Vidinha-Local#2026!',
    },
  });
  t.after(async () => {
    await localReuseEnv.close();
    fs.rmSync(localReuseEnv.dir, { recursive: true, force: true });
  });
  const c3 = createClient(localReuseEnv.baseUrl);
  assert.equal(
    (await c3.request('POST', '/api/login', { username: 'lia', password: 'Vidinha-Local#2026!' })).status,
    503
  );

  // 4. Mesmo apontando para arquivo com seed de teste local (vidinha-local), handler nuvem rejeita
  const sharedDir = createTempDir('vidinha-local-seed-');
  const sharedFile = path.join(sharedDir, 'vidinha.json');
  const localApp = createApp({ dataFile: sharedFile, testMode: true, isCloud: false });
  assert.ok(localApp.store.authenticate('lia', 'vidinha-local'));

  const cloudOverLocalFile = await startVercelHandlerServer({
    dir: sharedDir,
    dataFile: sharedFile,
    handlerOptions: {
      demoMode: false,
      testMode: true, // forçosamente ignorado na nuvem
    },
  });
  t.after(async () => {
    await cloudOverLocalFile.close();
    fs.rmSync(sharedDir, { recursive: true, force: true });
  });
  const c4 = createClient(cloudOverLocalFile.baseUrl);
  assert.equal(
    (await c4.request('POST', '/api/login', { username: 'lia', password: 'vidinha-local' })).status,
    401
  );
});

test('vercel.json buildCommand publica apenas arquivos estáticos de produção de frontend/ sem testes nem README', (t) => {
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  const outputDir = path.join(repoRoot, vercelConfig.outputDirectory);

  t.after(() => {
    fs.rmSync(outputDir, { recursive: true, force: true });
  });

  execSync(vercelConfig.buildCommand, { cwd: repoRoot, stdio: 'pipe' });

  assert.equal(fs.existsSync(outputDir), true);
  const files = fs.readdirSync(outputDir).sort();
  assert.deepEqual(files, [
    'api.js',
    'app.js',
    'game.js',
    'index.html',
    'parent.js',
    'report.js',
    'school.js',
    'styles.css',
    'ui.js',
  ]);
  assert.equal(fs.existsSync(path.join(outputDir, 'README.md')), false);
  assert.equal(fs.existsSync(path.join(outputDir, 'test')), false);
});
