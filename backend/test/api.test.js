import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { computeFreeBalance } from '../src/game.js';

function createTempDir(prefix = 'vidinha-be-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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
      if (pair.endsWith('=')) {
        cookie = '';
      } else {
        cookie = pair;
      }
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
    async login(username, password = 'vidinha-local') {
      return request('POST', '/api/login', { username, password });
    },
  };
}

async function startTestApp(options = {}) {
  const dir = options.dir ?? createTempDir();
  const dataFile = options.dataFile ?? path.join(dir, 'vidinha.json');
  const app = createApp({
    port: 0,
    host: '127.0.0.1',
    dataFile,
    frontendDir: options.frontendDir ?? path.join(dir, 'no-frontend'),
    testMode: options.testMode ?? true,
    ...options.extra,
  });
  const { host, port } = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://${host}:${port}`;
  return { app, dir, dataFile, baseUrl };
}

test('Autenticação, cookie HttpOnly, /me, /logout e modo de teste desativado', async (t) => {
  const env = await startTestApp();
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  const client = createClient(env.baseUrl);

  // Sem sessão => 401
  const unauthMe = await client.request('GET', '/api/me');
  assert.equal(unauthMe.status, 401);
  assert.equal(typeof unauthMe.json.error, 'string');

  // Senha inválida => 401
  const badLogin = await client.login('lia', 'senha-errada');
  assert.equal(badLogin.status, 401);

  // Login válido => 200 + Set-Cookie HttpOnly
  const okLogin = await client.login('lia', 'vidinha-local');
  assert.equal(okLogin.status, 200);
  assert.deepEqual(okLogin.json, { id: 'child-lia', name: 'Lia', role: 'child' });
  const setCookie = okLogin.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  const savedCookie = client.getCookie();

  // GET /api/me autenticado
  const me = await client.request('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.deepEqual(me.json, { id: 'child-lia', name: 'Lia', role: 'child' });

  // Logout => 204 e invalida sessão no servidor
  const logout = await client.request('POST', '/api/logout');
  assert.equal(logout.status, 204);

  // Reusar cookie encerrado deve falhar com 401
  client.setCookie(savedCookie);
  const afterLogoutMe = await client.request('GET', '/api/me');
  assert.equal(afterLogoutMe.status, 401);

  const afterLogoutGame = await client.request('GET', '/api/game');
  assert.equal(afterLogoutGame.status, 401);

  // Em modo fora de teste (testMode: false), senha vidinha-local NÃO funciona
  const prodDir = createTempDir('vidinha-prod-test-');
  const prodEnv = await startTestApp({ dir: prodDir, testMode: false });
  t.after(async () => {
    await prodEnv.app.close();
    fs.rmSync(prodDir, { recursive: true, force: true });
  });
  const prodClient = createClient(prodEnv.baseUrl);
  const prodLogin = await prodClient.login('lia', 'vidinha-local');
  assert.equal(prodLogin.status, 401);

  // Mesmo apontando para arquivo com fixtures antigas, testMode: false bloqueia contas de teste
  const prodWithSeedFile = await startTestApp({
    dir: env.dir,
    dataFile: env.dataFile,
    testMode: false,
  });
  t.after(async () => {
    await prodWithSeedFile.app.close();
  });
  const prodClient2 = createClient(prodWithSeedFile.baseUrl);
  const prodLogin2 = await prodClient2.login('lia', 'vidinha-local');
  assert.equal(prodLogin2.status, 401);
});

test('Dois cenários de aceite completos via HTTP, reinício com versão crescente e consistência nos relatórios', async (t) => {
  const env = await startTestApp();
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  const child = createClient(env.baseUrl);
  const school = createClient(env.baseUrl);
  const parent = createClient(env.baseUrl);

  assert.equal((await child.login('lia')).status, 200);
  assert.equal((await school.login('escola')).status, 200);
  assert.equal((await parent.login('familia')).status, 200);

  // Estado inicial
  let res = await child.request('GET', '/api/game');
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 1);
  assert.equal(res.json.stage, 'task');

  // --- CENÁRIO 1: 2/3/4/1, lanche 2, transporte 3, doação 1 ---
  res = await child.request('POST', '/api/game', { version: 1, action: 'task' });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 2);
  assert.equal(res.json.stage, 'allocate');
  assert.equal(res.json.earned, 10);

  // Alocação inicial diferente, depois redistribuição na etapa shop
  res = await child.request('POST', '/api/game', {
    version: 2,
    action: 'allocate',
    pots: { save: 3, need: 3, want: 3, give: 1 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 3);
  assert.equal(res.json.stage, 'shop');
  assert.equal(res.json.spent, 0);

  // Redistribuição permitida em shop para 2, 3, 4, 1
  res = await child.request('POST', '/api/game', {
    version: 3,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 4);
  assert.equal(res.json.stage, 'shop');
  assert.equal(res.json.spent, 0);

  // Lanche de 2
  res = await child.request('POST', '/api/game', { version: 4, action: 'shop', price: 2 });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 5);
  assert.equal(res.json.stage, 'transport');
  assert.equal(res.json.snack, 2);
  assert.equal(res.json.spent, 2);

  // Pagamento do transporte (reserva vira gasto apenas aqui)
  res = await child.request('POST', '/api/game', { version: 5, action: 'transport' });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 6);
  assert.equal(res.json.stage, 'donate');
  assert.equal(res.json.spent, 5);

  // Doação de 1
  res = await child.request('POST', '/api/game', { version: 6, action: 'donate', amount: 1 });
  assert.equal(res.status, 200);
  const scenario1Game = res.json;
  assert.equal(scenario1Game.version, 7);
  assert.equal(scenario1Game.stage, 'done');
  assert.equal(scenario1Game.pots.save, 2);
  assert.equal(scenario1Game.spent, 5);
  assert.equal(scenario1Game.donated, 1);
  assert.equal(computeFreeBalance(scenario1Game), 2);

  // Relatório da escola e do responsável refletem o MESMO estado
  const schoolReport1 = await school.request('GET', '/api/children/child-lia/report');
  assert.equal(schoolReport1.status, 200);
  assert.deepEqual(schoolReport1.json, { name: 'Lia', game: scenario1Game });

  const familyReport1 = await parent.request('GET', '/api/family/report');
  assert.equal(familyReport1.status, 200);
  assert.deepEqual(familyReport1.json, { name: 'Lia', game: scenario1Game });

  // Lista da turma reflete estágio 'done'
  const classChildren1 = await school.request('GET', '/api/classes/turma-3a/children');
  assert.equal(classChildren1.status, 200);
  assert.deepEqual(classChildren1.json, [{ id: 'child-lia', name: 'Lia', stage: 'done' }]);

  // --- REINICIAR APÓS DONE (versão continua crescendo: 7 -> 8) ---
  res = await child.request('POST', '/api/game', { version: 7, action: 'restart' });
  assert.equal(res.status, 200);
  assert.equal(res.json.version, 8);
  assert.equal(res.json.stage, 'task');
  assert.equal(res.json.earned, 0);
  assert.equal(res.json.spent, 0);
  assert.equal(res.json.donated, 0);
  assert.equal(res.json.snack, null);

  // --- CENÁRIO 2: 2/3/4/1, lanche 4, transporte 3, doação 0 ---
  res = await child.request('POST', '/api/game', { version: 8, action: 'task' });
  assert.equal(res.status, 200);
  res = await child.request('POST', '/api/game', {
    version: 9,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  assert.equal(res.status, 200);
  res = await child.request('POST', '/api/game', { version: 10, action: 'shop', price: 4 });
  assert.equal(res.status, 200);
  res = await child.request('POST', '/api/game', { version: 11, action: 'transport' });
  assert.equal(res.status, 200);
  res = await child.request('POST', '/api/game', { version: 12, action: 'donate', amount: 0 });
  assert.equal(res.status, 200);

  const scenario2Game = res.json;
  assert.equal(scenario2Game.version, 13);
  assert.equal(scenario2Game.stage, 'done');
  assert.equal(scenario2Game.pots.save, 2);
  assert.equal(scenario2Game.spent, 7);
  assert.equal(scenario2Game.donated, 0);
  assert.equal(computeFreeBalance(scenario2Game), 1);

  const schoolReport2 = await school.request('GET', '/api/children/child-lia/report');
  const familyReport2 = await parent.request('GET', '/api/family/report');
  assert.deepEqual(schoolReport2.json, { name: 'Lia', game: scenario2Game });
  assert.deepEqual(familyReport2.json, { name: 'Lia', game: scenario2Game });
});

test('Duplicidade de ações (sequencial e concorrente) retorna 409 sem duplicar débito', async (t) => {
  const env = await startTestApp();
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  const child = createClient(env.baseUrl);
  assert.equal((await child.login('lia')).status, 200);

  await child.request('POST', '/api/game', { version: 1, action: 'task' });
  await child.request('POST', '/api/game', {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });

  // Envio simultâneo de dois cliques idênticos na compra do lanche (version: 3)
  const [r1, r2] = await Promise.all([
    child.request('POST', '/api/game', { version: 3, action: 'shop', price: 2 }),
    child.request('POST', '/api/game', { version: 3, action: 'shop', price: 2 }),
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  // Estado após duplicidade concorrente: apenas um débito de 2 moedas
  const afterConcurrent = await child.request('GET', '/api/game');
  assert.equal(afterConcurrent.status, 200);
  assert.equal(afterConcurrent.json.version, 4);
  assert.equal(afterConcurrent.json.stage, 'transport');
  assert.equal(afterConcurrent.json.spent, 2);
  assert.equal(afterConcurrent.json.pots.want, 2);

  // Envio sequencial duplicado do transporte com versão obsoleta
  const t1 = await child.request('POST', '/api/game', { version: 4, action: 'transport' });
  assert.equal(t1.status, 200);
  const t2 = await child.request('POST', '/api/game', { version: 4, action: 'transport' });
  assert.equal(t2.status, 409);

  const afterTransport = await child.request('GET', '/api/game');
  assert.equal(afterTransport.json.version, 5);
  assert.equal(afterTransport.json.spent, 5);
  assert.equal(afterTransport.json.pots.need, 0);
});

test('Isolamento entre perfis, entre escolas, acesso por outro ID e gestão de turmas', async (t) => {
  const env = await startTestApp();
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  const child = createClient(env.baseUrl);
  const parent = createClient(env.baseUrl);
  const school1 = createClient(env.baseUrl);
  const school2 = createClient(env.baseUrl);

  assert.equal((await child.login('lia')).status, 200);
  assert.equal((await parent.login('familia')).status, 200);
  assert.equal((await school1.login('escola')).status, 200);
  assert.equal((await school2.login('escola-b')).status, 200);

  // Criança não acessa rotas de escola nem de responsável
  assert.equal((await child.request('GET', '/api/classes')).status, 403);
  assert.equal((await child.request('POST', '/api/classes', { name: 'Turma X' })).status, 403);
  assert.equal((await child.request('GET', '/api/children/child-lia/report')).status, 403);
  assert.equal((await child.request('GET', '/api/family/report')).status, 403);

  // Responsável não joga, não vê turmas e não escolhe ID de outra criança
  assert.equal((await parent.request('GET', '/api/game')).status, 403);
  assert.equal((await parent.request('POST', '/api/game', { version: 1, action: 'task' })).status, 403);
  assert.equal((await parent.request('GET', '/api/classes')).status, 403);
  assert.equal((await parent.request('GET', '/api/children/child-pedro/report')).status, 403);
  assert.equal((await parent.request('GET', '/api/children/child-lia/report')).status, 403);

  // Mesmo tentando passar query string ?childId=child-pedro, responsável recebe apenas Lia
  const familyAttempt = await parent.request('GET', '/api/family/report?childId=child-pedro');
  assert.equal(familyAttempt.status, 200);
  assert.equal(familyAttempt.json.name, 'Lia');

  // Escola não joga e não acessa relatório familiar
  assert.equal((await school1.request('GET', '/api/game')).status, 403);
  assert.equal((await school1.request('GET', '/api/family/report')).status, 403);

  // Isolamento entre escolas: escola 1 vê apenas suas turmas (turma-3a, turma-3b)
  const school1Classes = await school1.request('GET', '/api/classes');
  assert.equal(school1Classes.status, 200);
  assert.deepEqual(
    school1Classes.json.map((c) => c.id),
    ['turma-3a', 'turma-3b']
  );

  // Escola 1 NÃO acessa turma ou criança da escola 2 (403)
  assert.equal((await school1.request('GET', '/api/classes/turma-4a/children')).status, 403);
  assert.equal((await school1.request('GET', '/api/children/child-caio/report')).status, 403);
  assert.equal(
    (
      await school1.request('PATCH', '/api/classes/turma-3a/children/child-lia', {
        targetClassId: 'turma-4a',
      })
    ).status,
    403
  );
  assert.equal(
    (
      await school1.request('PATCH', '/api/classes/turma-4a/children/child-caio', {
        targetClassId: 'turma-3a',
      })
    ).status,
    403
  );

  // Escola 2 NÃO acessa turma ou criança da escola 1 (403)
  assert.equal((await school2.request('GET', '/api/classes/turma-3a/children')).status, 403);
  assert.equal((await school2.request('GET', '/api/children/child-lia/report')).status, 403);

  // Gestão de turmas dentro da escola autorizada: criar turma + duplicidade 409 + transferir 204
  const created = await school1.request('POST', '/api/classes', { name: '3º Ano C' });
  assert.equal(created.status, 201);
  assert.equal(created.json.name, '3º Ano C');
  assert.equal(typeof created.json.id, 'string');

  const duplicateClass = await school1.request('POST', '/api/classes', { name: '3º Ano C' });
  assert.equal(duplicateClass.status, 409);

  const emptyClass = await school1.request('POST', '/api/classes', { name: '   ' });
  assert.equal(emptyClass.status, 400);

  // Transferir Lia de turma-3a para a nova turma 3º Ano C
  const transfer = await school1.request('PATCH', '/api/classes/turma-3a/children/child-lia', {
    targetClassId: created.json.id,
  });
  assert.equal(transfer.status, 204);

  // Transferir novamente da turma-3a falha com 409 (não está mais lá)
  const repeatTransfer = await school1.request('PATCH', '/api/classes/turma-3a/children/child-lia', {
    targetClassId: 'turma-3b',
  });
  assert.equal(repeatTransfer.status, 409);

  // Transferir para a mesma turma atual falha com 400
  const sameClassTransfer = await school1.request(
    'PATCH',
    `/api/classes/${created.json.id}/children/child-lia`,
    { targetClassId: created.json.id }
  );
  assert.equal(sameClassTransfer.status, 400);

  // Conferir listagem atualizada nas duas turmas
  const oldClassKids = await school1.request('GET', '/api/classes/turma-3a/children');
  assert.deepEqual(oldClassKids.json, []);
  const newClassKids = await school1.request('GET', `/api/classes/${created.json.id}/children`);
  assert.deepEqual(newClassKids.json, [{ id: 'child-lia', name: 'Lia', stage: 'task' }]);
});

test('Revogação de vínculos (familiar, matrícula e escolar) bloqueia acesso imediatamente com 403', async (t) => {
  const env = await startTestApp();
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  // 1. Contas pré-existentes com vínculo revogado
  const revokedParent = createClient(env.baseUrl);
  assert.equal((await revokedParent.login('familia-revogada')).status, 200);
  const revokedParentReport = await revokedParent.request('GET', '/api/family/report');
  assert.equal(revokedParentReport.status, 403);

  const revokedSchool = createClient(env.baseUrl);
  assert.equal((await revokedSchool.login('escola-revogada')).status, 200);
  assert.equal((await revokedSchool.request('GET', '/api/classes')).status, 403);
  assert.equal((await revokedSchool.request('GET', '/api/children/child-lia/report')).status, 403);

  // 2. Revogação em tempo real de vínculo familiar com sessão já autenticada
  const activeParent = createClient(env.baseUrl);
  assert.equal((await activeParent.login('familia')).status, 200);
  assert.equal((await activeParent.request('GET', '/api/family/report')).status, 200);

  assert.equal(env.app.store.revokeFamilyLink('parent-lia', 'child-lia'), true);
  assert.equal((await activeParent.request('GET', '/api/family/report')).status, 403);

  // 3. Revogação em tempo real de matrícula escolar de uma criança
  const activeSchool = createClient(env.baseUrl);
  assert.equal((await activeSchool.login('escola')).status, 200);
  assert.equal((await activeSchool.request('GET', '/api/children/child-pedro/report')).status, 200);

  assert.equal(env.app.store.revokeEnrollment('child-pedro', 'school-1'), true);
  assert.equal((await activeSchool.request('GET', '/api/children/child-pedro/report')).status, 403);
  const turma3b = await activeSchool.request('GET', '/api/classes/turma-3b/children');
  assert.equal(turma3b.status, 200);
  assert.deepEqual(turma3b.json, []);

  // 4. Revogação em tempo real do vínculo da gestão escolar
  assert.equal(env.app.store.revokeSchoolLink('school-user-1', 'school-1'), true);
  assert.equal((await activeSchool.request('GET', '/api/classes')).status, 403);
  assert.equal((await activeSchool.request('GET', '/api/children/child-lia/report')).status, 403);
});

test('Persistência local sobrevive reinicialização do servidor (sessão, partida e turmas)', async (t) => {
  const dir = createTempDir('vidinha-persist-');
  const dataFile = path.join(dir, 'vidinha.json');
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Primeira instância do servidor
  const first = await startTestApp({ dir, dataFile });
  const child = createClient(first.baseUrl);
  const school = createClient(first.baseUrl);

  assert.equal((await child.login('lia')).status, 200);
  assert.equal((await school.login('escola')).status, 200);

  await child.request('POST', '/api/game', { version: 1, action: 'task' });
  await child.request('POST', '/api/game', {
    version: 2,
    action: 'allocate',
    pots: { save: 2, need: 3, want: 4, give: 1 },
  });
  const newClass = await school.request('POST', '/api/classes', { name: '5º Ano Único' });
  assert.equal(newClass.status, 201);

  const childCookie = child.getCookie();
  const schoolCookie = school.getCookie();
  await first.app.close();

  // Segunda instância apontando para o mesmo arquivo de dados
  const second = await startTestApp({ dir, dataFile });
  t.after(async () => {
    await second.app.close();
  });

  const child2 = createClient(second.baseUrl);
  child2.setCookie(childCookie);
  const school2 = createClient(second.baseUrl);
  school2.setCookie(schoolCookie);

  // Sessão, estado do jogo e nova turma foram preservados
  const me = await child2.request('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.json.id, 'child-lia');

  const game = await child2.request('GET', '/api/game');
  assert.equal(game.status, 200);
  assert.equal(game.json.version, 3);
  assert.equal(game.json.stage, 'shop');
  assert.deepEqual(game.json.pots, { save: 2, need: 3, want: 4, give: 1 });

  const classes = await school2.request('GET', '/api/classes');
  assert.equal(classes.status, 200);
  assert.equal(classes.json.some((c) => c.name === '5º Ano Único'), true);
});

test('Servir frontend/ irmão quando presente e bloquear path traversal', async (t) => {
  const dir = createTempDir('vidinha-static-');
  const frontendDir = path.join(dir, 'frontend');
  fs.mkdirSync(frontendDir, { recursive: true });
  fs.writeFileSync(path.join(frontendDir, 'index.html'), '<!doctype html><h1>Vidinha</h1>', 'utf8');
  fs.writeFileSync(path.join(frontendDir, 'app.js'), 'console.log("ok");', 'utf8');
  fs.writeFileSync(path.join(dir, 'segredo.txt'), 'nao-expor', 'utf8');

  const env = await startTestApp({ dir, frontendDir });
  t.after(async () => {
    await env.app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const home = await fetch(`${env.baseUrl}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await home.text(), /Vidinha/);

  const script = await fetch(`${env.baseUrl}/app.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') ?? '', /application\/javascript/);

  const traversal = await fetch(`${env.baseUrl}/..%2Fsegredo.txt`);
  assert.equal(traversal.status, 403);
});

test('Validação de entrada HTTP (JSON malformado, IDs inexistentes e sessão expirada)', async (t) => {
  const env = await startTestApp({ extra: { sessionTtlMs: 80 } });
  t.after(async () => {
    await env.app.close();
    fs.rmSync(env.dir, { recursive: true, force: true });
  });

  // JSON malformado retorna 400 com { error: string }
  const badJsonRes = await fetch(`${env.baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalido',
  });
  assert.equal(badJsonRes.status, 400);
  const badJson = await badJsonRes.json();
  assert.equal(typeof badJson.error, 'string');

  // IDs inexistentes retornam 403 para escola autenticada
  const school = createClient(env.baseUrl);
  assert.equal((await school.login('escola')).status, 200);
  assert.equal((await school.request('GET', '/api/classes/turma-inexistente/children')).status, 403);
  assert.equal((await school.request('GET', '/api/children/crianca-inexistente/report')).status, 403);

  // Sessão expirada retorna 401
  await new Promise((resolve) => setTimeout(resolve, 120));
  const expiredMe = await school.request('GET', '/api/me');
  assert.equal(expiredMe.status, 401);
});
