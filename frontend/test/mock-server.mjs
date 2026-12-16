import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function createFreshGame(version = 1) {
  return {
    version,
    stage: 'task',
    earned: 0,
    pots: { save: 0, need: 0, want: 0, give: 0 },
    snack: null,
    spent: 0,
    donated: 0,
    activities: [],
  };
}

function cloneGame(game) {
  return {
    ...game,
    pots: { ...game.pots },
    activities: [...game.activities],
  };
}

function createInitialStore() {
  const games = new Map([
    ['child-lia', createFreshGame(1)],
    ['child-caio', {
      version: 3,
      stage: 'shop',
      earned: 10,
      pots: { save: 2, need: 3, want: 4, give: 1 },
      snack: null,
      spent: 0,
      donated: 0,
      activities: [
        'Arrumou a mochila e recebeu 10 moedinhas.',
        'Dividiu as moedas nos potes (Guardar 2, Necessário 3, Desejo 4, Doar 1).',
      ],
    }],
    ['child-bia', {
      version: 6,
      stage: 'done',
      earned: 10,
      pots: { save: 2, need: 0, want: 2, give: 0 },
      snack: 2,
      spent: 5,
      donated: 1,
      activities: [
        'Arrumou a mochila e recebeu 10 moedinhas.',
        'Dividiu as moedas nos potes (Guardar 2, Necessário 3, Desejo 4, Doar 1).',
        'Escolheu um lanche de 2 moedinhas.',
        'Pagou 3 moedinhas pelo transporte.',
        'Doou 1 moedinha a um colega.',
      ],
    }],
    ['child-isa', createFreshGame(1)],
    ['child-other-school', createFreshGame(1)],
  ]);

  const users = [
    { id: 'child-lia', username: 'lia', password: 'vidinha-local', name: 'Lia', role: 'child', schoolId: 'school-1' },
    { id: 'school-1', username: 'escola', password: 'vidinha-local', name: 'Escola Jardim do Sol', role: 'school', schoolId: 'school-1' },
    { id: 'parent-1', username: 'familia', password: 'vidinha-local', name: 'Responsável de Lia', role: 'parent', childId: 'child-lia' },
  ];

  const children = new Map([
    ['child-lia', { id: 'child-lia', name: 'Lia', schoolId: 'school-1', classId: 'class-3a' }],
    ['child-caio', { id: 'child-caio', name: 'Caio', schoolId: 'school-1', classId: 'class-3a' }],
    ['child-bia', { id: 'child-bia', name: 'Bia', schoolId: 'school-1', classId: 'class-3a' }],
    ['child-isa', { id: 'child-isa', name: 'Isa', schoolId: 'school-1', classId: 'class-3b' }],
    ['child-other-school', { id: 'child-other-school', name: 'Outro', schoolId: 'school-2', classId: 'class-other' }],
  ]);

  const classes = new Map([
    ['class-3a', { id: 'class-3a', name: '3º ano A', schoolId: 'school-1' }],
    ['class-3b', { id: 'class-3b', name: '3º ano B', schoolId: 'school-1' }],
    ['class-other', { id: 'class-other', name: 'Outra escola', schoolId: 'school-2' }],
  ]);

  return {
    users,
    children,
    classes,
    games,
    sessions: new Map(),
    nextClassNum: 1,
  };
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendNoContent(res, extraHeaders = {}) {
  res.writeHead(204, { 'Cache-Control': 'no-store', ...extraHeaders });
  res.end();
}

function isNonNegInt(n) {
  return Number.isInteger(n) && n >= 0;
}

function applyGameAction(game, body) {
  if (!body || typeof body !== 'object') {
    return { status: 400, error: 'Corpo da requisição inválido.' };
  }
  if (!Number.isInteger(body.version) || body.version !== game.version) {
    return { status: 409, error: 'Versão desatualizada. Recarregue o jogo.' };
  }

  const next = cloneGame(game);
  const { action } = body;

  if (action === 'task') {
    if (next.stage !== 'task') {
      return { status: 400, error: 'A tarefa inicial já foi concluída.' };
    }
    next.earned = 10;
    next.stage = 'allocate';
    next.activities.push('Arrumou a mochila e recebeu 10 moedinhas.');
    next.version += 1;
    return { status: 200, game: next };
  }

  if (action === 'allocate') {
    if (next.stage !== 'allocate' && next.stage !== 'shop') {
      return { status: 400, error: 'Não é possível redistribuir os potes nesta etapa.' };
    }
    const p = body.pots;
    if (!p || !isNonNegInt(p.save) || !isNonNegInt(p.need) || !isNonNegInt(p.want) || !isNonNegInt(p.give)) {
      return { status: 400, error: 'Os valores dos potes devem ser números inteiros não negativos.' };
    }
    const sum = p.save + p.need + p.want + p.give;
    if (sum !== next.earned) {
      return { status: 400, error: `A soma dos potes precisa ser ${next.earned} moedas.` };
    }
    if (p.need < 3) {
      return { status: 400, error: 'Reserve pelo menos 3 moedas no pote Necessário para a passagem.' };
    }
    const wasShop = next.stage === 'shop';
    next.pots = { save: p.save, need: p.need, want: p.want, give: p.give };
    next.stage = 'shop';
    next.activities.push(wasShop
      ? `Redistribuiu os potes (Guardar ${p.save}, Necessário ${p.need}, Desejo ${p.want}, Doar ${p.give}).`
      : `Dividiu as moedas nos potes (Guardar ${p.save}, Necessário ${p.need}, Desejo ${p.want}, Doar ${p.give}).`);
    next.version += 1;
    return { status: 200, game: next };
  }

  if (action === 'shop') {
    if (next.stage !== 'shop') {
      return { status: 400, error: 'Você não está na etapa do mercadinho.' };
    }
    const { price } = body;
    if (price !== 0 && price !== 2 && price !== 4) {
      return { status: 400, error: 'Escolha um lanche de 2, 4 ou 0 moedas.' };
    }
    if (price > next.pots.want) {
      return { status: 400, error: 'Saldo insuficiente no pote Desejo para esse lanche.' };
    }
    next.pots.want -= price;
    next.spent += price;
    next.snack = price;
    next.stage = 'transport';
    next.activities.push(price === 0
      ? 'Escolheu pular o lanche no mercadinho.'
      : `Escolheu um lanche de ${price} moedinhas.`);
    next.version += 1;
    return { status: 200, game: next };
  }

  if (action === 'transport') {
    if (next.stage !== 'transport') {
      return { status: 400, error: 'Você não está na etapa do transporte.' };
    }
    if (next.pots.need < 3) {
      return { status: 400, error: 'Saldo insuficiente no pote Necessário para a passagem.' };
    }
    next.pots.need -= 3;
    next.spent += 3;
    next.stage = 'donate';
    next.activities.push('Pagou 3 moedinhas pelo transporte.');
    next.version += 1;
    return { status: 200, game: next };
  }

  if (action === 'donate') {
    if (next.stage !== 'donate') {
      return { status: 400, error: 'Você não está na etapa de doação.' };
    }
    const { amount } = body;
    if (!isNonNegInt(amount) || amount > next.pots.give) {
      return { status: 400, error: 'Escolha um valor de doação dentro do saldo do pote Doar.' };
    }
    next.pots.give -= amount;
    next.donated += amount;
    next.stage = 'done';
    next.activities.push(amount === 0
      ? 'Decidiu não doar hoje.'
      : `Doou ${amount} ${amount === 1 ? 'moedinha' : 'moedinhas'} a um colega.`);
    next.version += 1;
    return { status: 200, game: next };
  }

  if (action === 'restart') {
    if (next.stage !== 'done') {
      return { status: 400, error: 'Só é possível reiniciar após concluir o dia.' };
    }
    const restarted = createFreshGame(next.version + 1);
    return { status: 200, game: restarted };
  }

  return { status: 400, error: 'Ação desconhecida.' };
}

export function createMockServer() {
  let store = createInitialStore();

  function getSessionUser(req) {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies.vidinha_sid;
    if (!sid) return null;
    const userId = store.sessions.get(sid);
    if (!userId) return null;
    return store.users.find((u) => u.id === userId) || null;
  }

  async function serveStatic(req, res, pathname) {
    const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (safeRel.startsWith('test/') || safeRel === 'test' || safeRel.includes('..')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const fullPath = path.resolve(FRONTEND_DIR, safeRel);
    if (!fullPath.startsWith(FRONTEND_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    try {
      const content = await fs.readFile(fullPath);
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    const method = req.method;

    if (!pathname.startsWith('/api/')) {
      return serveStatic(req, res, pathname);
    }

    // POST /api/login
    if (method === 'POST' && pathname === '/api/login') {
      const body = await readJsonBody(req);
      if (!body || typeof body.username !== 'string' || typeof body.password !== 'string') {
        return sendJson(res, 400, { error: 'Informe usuário e senha.' });
      }
      const user = store.users.find((u) => u.username === body.username && u.password === body.password);
      if (!user) {
        return sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
      }
      const sid = crypto.randomBytes(16).toString('hex');
      store.sessions.set(sid, user.id);
      return sendJson(
        res,
        200,
        { id: user.id, name: user.name, role: user.role },
        { 'Set-Cookie': `vidinha_sid=${sid}; HttpOnly; Path=/; SameSite=Lax` },
      );
    }

    // POST /api/logout
    if (method === 'POST' && pathname === '/api/logout') {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.vidinha_sid) {
        store.sessions.delete(cookies.vidinha_sid);
      }
      return sendNoContent(res, {
        'Set-Cookie': 'vidinha_sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax',
      });
    }

    const user = getSessionUser(req);
    if (!user) {
      return sendJson(res, 401, { error: 'Sessão necessária.' });
    }

    // GET /api/me
    if (method === 'GET' && pathname === '/api/me') {
      return sendJson(res, 200, { id: user.id, name: user.name, role: user.role });
    }

    // GET /api/game
    if (method === 'GET' && pathname === '/api/game') {
      if (user.role !== 'child') {
        return sendJson(res, 403, { error: 'Apenas o perfil criança acessa o jogo.' });
      }
      const game = store.games.get(user.id) || createFreshGame(1);
      store.games.set(user.id, game);
      return sendJson(res, 200, cloneGame(game));
    }

    // POST /api/game
    if (method === 'POST' && pathname === '/api/game') {
      if (user.role !== 'child') {
        return sendJson(res, 403, { error: 'Apenas o perfil criança pode jogar.' });
      }
      const body = await readJsonBody(req);
      const current = store.games.get(user.id) || createFreshGame(1);
      const result = applyGameAction(current, body);
      if (result.status !== 200) {
        return sendJson(res, result.status, { error: result.error });
      }
      store.games.set(user.id, result.game);
      return sendJson(res, 200, cloneGame(result.game));
    }

    // GET /api/classes
    if (method === 'GET' && pathname === '/api/classes') {
      if (user.role !== 'school') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil escola.' });
      }
      const list = Array.from(store.classes.values())
        .filter((c) => c.schoolId === user.schoolId)
        .map(({ id, name }) => ({ id, name }));
      return sendJson(res, 200, list);
    }

    // POST /api/classes
    if (method === 'POST' && pathname === '/api/classes') {
      if (user.role !== 'school') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil escola.' });
      }
      const body = await readJsonBody(req);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name) {
        return sendJson(res, 400, { error: 'Informe um nome válido para a turma.' });
      }
      const id = `class-new-${store.nextClassNum++}`;
      const cls = { id, name, schoolId: user.schoolId };
      store.classes.set(id, cls);
      return sendJson(res, 201, { id, name });
    }

    // GET /api/classes/:id/children
    const classChildrenMatch = pathname.match(/^\/api\/classes\/([^/]+)\/children$/);
    if (method === 'GET' && classChildrenMatch) {
      if (user.role !== 'school') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil escola.' });
      }
      const classId = decodeURIComponent(classChildrenMatch[1]);
      const cls = store.classes.get(classId);
      if (!cls || cls.schoolId !== user.schoolId) {
        return sendJson(res, 403, { error: 'Turma não autorizada para esta escola.' });
      }
      const list = Array.from(store.children.values())
        .filter((ch) => ch.schoolId === user.schoolId && ch.classId === classId)
        .map((ch) => ({
          id: ch.id,
          name: ch.name,
          stage: (store.games.get(ch.id) || createFreshGame(1)).stage,
        }));
      return sendJson(res, 200, list);
    }

    // PATCH /api/classes/:id/children/:childId
    const transferMatch = pathname.match(/^\/api\/classes\/([^/]+)\/children\/([^/]+)$/);
    if (method === 'PATCH' && transferMatch) {
      if (user.role !== 'school') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil escola.' });
      }
      const sourceClassId = decodeURIComponent(transferMatch[1]);
      const childId = decodeURIComponent(transferMatch[2]);
      const body = await readJsonBody(req);
      const targetClassId = typeof body?.targetClassId === 'string' ? body.targetClassId : '';

      const sourceClass = store.classes.get(sourceClassId);
      const targetClass = store.classes.get(targetClassId);
      const child = store.children.get(childId);

      if (!sourceClass || sourceClass.schoolId !== user.schoolId || !targetClass || targetClass.schoolId !== user.schoolId) {
        return sendJson(res, 403, { error: 'Transferência permitida apenas entre turmas da própria escola.' });
      }
      if (!child || child.schoolId !== user.schoolId || child.classId !== sourceClassId) {
        return sendJson(res, 400, { error: 'Criança não encontrada na turma de origem.' });
      }
      child.classId = targetClassId;
      return sendNoContent(res);
    }

    // GET /api/children/:id/report
    const childReportMatch = pathname.match(/^\/api\/children\/([^/]+)\/report$/);
    if (method === 'GET' && childReportMatch) {
      if (user.role !== 'school') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil escola.' });
      }
      const childId = decodeURIComponent(childReportMatch[1]);
      const child = store.children.get(childId);
      if (!child || child.schoolId !== user.schoolId) {
        return sendJson(res, 403, { error: 'Criança fora do escopo desta escola.' });
      }
      const game = store.games.get(child.id) || createFreshGame(1);
      return sendJson(res, 200, { name: child.name, game: cloneGame(game) });
    }

    // GET /api/family/report
    if (method === 'GET' && pathname === '/api/family/report') {
      if (user.role !== 'parent') {
        return sendJson(res, 403, { error: 'Acesso restrito ao perfil responsável.' });
      }
      const child = store.children.get(user.childId);
      if (!child) {
        return sendJson(res, 403, { error: 'Nenhum vínculo familiar ativo.' });
      }
      const game = store.games.get(child.id) || createFreshGame(1);
      return sendJson(res, 200, { name: child.name, game: cloneGame(game) });
    }

    return sendJson(res, 404, { error: 'Rota não encontrada.' });
  });

  return {
    server,
    get store() {
      return store;
    },
    reset() {
      store = createInitialStore();
    },
    async start(port = 0) {
      await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
      const address = server.address();
      return `http://127.0.0.1:${address.port}`;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 4173;
  const mock = createMockServer();
  const url = await mock.start(port);
  console.log(`Vidinha front-end + API simulada em ${url}`);
  console.log('Contas locais de teste (senha: vidinha-local): lia | escola | familia');
}
