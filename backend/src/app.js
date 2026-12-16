import http from 'node:http';
import { resolveConfig } from './config.js';
import {
  HttpBodyError,
  readJsonBody,
  sendError,
  sendJson,
  sendNoContent,
  serveStaticFrontend,
} from './http.js';
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  parseCookies,
} from './security.js';
import { createStore } from './store.js';

function decodeSegment(raw) {
  try {
    const decoded = decodeURIComponent(raw);
    if (!decoded || decoded.includes('/')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function normalizePathname(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function createApp(overrides = {}) {
  const config = resolveConfig(overrides);
  const store = createStore({
    dataFile: config.dataFile,
    testMode: config.testMode,
    demoMode: config.demoMode,
    demoPassword: config.demoPassword,
    sessionSecret: config.sessionSecret,
    sessionTtlMs: config.sessionTtlMs,
  });

  function isSecureRequest(req) {
    if (config.cookieSecure) return true;
    if (req.socket?.encrypted) return true;
    const forwardedProto = req.headers?.['x-forwarded-proto'];
    if (typeof forwardedProto === 'string') {
      const firstProto = forwardedProto.split(',')[0].trim().toLowerCase();
      if (firstProto === 'https') return true;
    }
    return false;
  }

  function getSessionToken(req) {
    const cookies = parseCookies(req.headers.cookie);
    return cookies[SESSION_COOKIE_NAME] ?? null;
  }

  function requireAuth(req, res) {
    const token = getSessionToken(req);
    const user = store.getSessionUser(token);
    if (!user) {
      sendError(res, 401, 'Sessão não autenticada.');
      return null;
    }
    return user;
  }

  function requireRole(req, res, expectedRole) {
    const user = requireAuth(req, res);
    if (!user) return null;
    if (user.role !== expectedRole) {
      sendError(res, 403, 'Você não tem permissão para acessar este recurso.');
      return null;
    }
    return user;
  }

  async function handleApi(req, res, pathname) {
    const method = req.method ?? 'GET';

    // POST /api/login
    if (pathname === '/api/login') {
      if (method !== 'POST') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      if (config.demoConfigError || config.sessionConfigError) {
        sendError(res, 503, 'Ambiente de demonstração indisponível: configuração de segurança pendente.');
        return;
      }
      const body = await readJsonBody(req);
      const { username, password } = body;
      if (
        typeof username !== 'string' ||
        typeof password !== 'string' ||
        username.trim() === '' ||
        password === ''
      ) {
        sendError(res, 400, 'Informe usuário e senha válidos.');
        return;
      }

      const user = store.authenticate(username, password);
      if (!user) {
        sendError(res, 401, 'Usuário ou senha inválidos.');
        return;
      }

      // Replace previous cookie session if one existed
      const oldToken = getSessionToken(req);
      if (oldToken) {
        store.deleteSession(oldToken);
      }

      const session = store.createSession(user.id);
      const secure = isSecureRequest(req);
      sendJson(res, 200, user, {
        'Set-Cookie': buildSessionCookie(session.token, session.maxAgeSeconds, { secure }),
      });
      return;
    }

    // GET /api/me
    if (pathname === '/api/me') {
      if (method !== 'GET') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const user = requireAuth(req, res);
      if (!user) return;
      sendJson(res, 200, user);
      return;
    }

    // POST /api/logout
    if (pathname === '/api/logout') {
      if (method !== 'POST') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const token = getSessionToken(req);
      if (token) {
        store.deleteSession(token);
      }
      const secure = isSecureRequest(req);
      sendNoContent(res, {
        'Set-Cookie': buildClearSessionCookie({ secure }),
      });
      return;
    }

    // GET /api/game and POST /api/game
    if (pathname === '/api/game') {
      if (method === 'GET') {
        const user = requireRole(req, res, 'child');
        if (!user) return;
        const result = store.getChildGame(user.id);
        if (!result.ok) {
          sendError(res, result.status, result.error);
          return;
        }
        sendJson(res, 200, result.game);
        return;
      }

      if (method === 'POST') {
        const user = requireRole(req, res, 'child');
        if (!user) return;
        const body = await readJsonBody(req);
        const result = store.mutateChildGame(user.id, body);
        if (!result.ok) {
          sendError(res, result.status, result.error);
          return;
        }
        sendJson(res, 200, result.game);
        return;
      }

      sendError(res, 405, 'Método não permitido.');
      return;
    }

    // GET /api/classes and POST /api/classes
    if (pathname === '/api/classes') {
      if (method === 'GET') {
        const user = requireRole(req, res, 'school');
        if (!user) return;
        const result = store.listClassesForSchoolUser(user.id);
        if (!result.ok) {
          sendError(res, result.status, result.error);
          return;
        }
        sendJson(res, 200, result.classes);
        return;
      }

      if (method === 'POST') {
        const user = requireRole(req, res, 'school');
        if (!user) return;
        const body = await readJsonBody(req);
        const result = store.createClassForSchoolUser(user.id, body.name);
        if (!result.ok) {
          sendError(res, result.status, result.error);
          return;
        }
        sendJson(res, 201, result.classItem);
        return;
      }

      sendError(res, 405, 'Método não permitido.');
      return;
    }

    // GET /api/classes/:id/children
    const classChildrenMatch = /^\/api\/classes\/([^/]+)\/children$/.exec(pathname);
    if (classChildrenMatch) {
      if (method !== 'GET') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const user = requireRole(req, res, 'school');
      if (!user) return;
      const classId = decodeSegment(classChildrenMatch[1]);
      if (!classId) {
        sendError(res, 400, 'Identificador da turma inválido.');
        return;
      }
      const result = store.listChildrenInClassForSchoolUser(user.id, classId);
      if (!result.ok) {
        sendError(res, result.status, result.error);
        return;
      }
      sendJson(res, 200, result.children);
      return;
    }

    // PATCH /api/classes/:id/children/:childId
    const transferMatch = /^\/api\/classes\/([^/]+)\/children\/([^/]+)$/.exec(pathname);
    if (transferMatch) {
      if (method !== 'PATCH') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const user = requireRole(req, res, 'school');
      if (!user) return;
      const sourceClassId = decodeSegment(transferMatch[1]);
      const childId = decodeSegment(transferMatch[2]);
      if (!sourceClassId || !childId) {
        sendError(res, 400, 'Identificadores de turma ou criança inválidos.');
        return;
      }
      const body = await readJsonBody(req);
      const result = store.transferChildForSchoolUser(
        user.id,
        sourceClassId,
        childId,
        body.targetClassId
      );
      if (!result.ok) {
        sendError(res, result.status, result.error);
        return;
      }
      sendNoContent(res);
      return;
    }

    // GET /api/children/:id/report
    const childReportMatch = /^\/api\/children\/([^/]+)\/report$/.exec(pathname);
    if (childReportMatch) {
      if (method !== 'GET') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const user = requireRole(req, res, 'school');
      if (!user) return;
      const childId = decodeSegment(childReportMatch[1]);
      if (!childId) {
        sendError(res, 400, 'Identificador da criança inválido.');
        return;
      }
      const result = store.getChildReportForSchoolUser(user.id, childId);
      if (!result.ok) {
        sendError(res, result.status, result.error);
        return;
      }
      sendJson(res, 200, result.report);
      return;
    }

    // GET /api/family/report
    if (pathname === '/api/family/report') {
      if (method !== 'GET') {
        sendError(res, 405, 'Método não permitido.');
        return;
      }
      const user = requireRole(req, res, 'parent');
      if (!user) return;
      const result = store.getFamilyReportForParent(user.id);
      if (!result.ok) {
        sendError(res, result.status, result.error);
        return;
      }
      sendJson(res, 200, result.report);
      return;
    }

    sendError(res, 404, 'Rota da API não encontrada.');
  }

  async function handleRequest(req, res) {
    try {
      const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
      const rawPathname = parsedUrl.pathname;
      const pathname = normalizePathname(rawPathname);

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname);
        return;
      }

      if (!config.serveFrontend) {
        sendError(res, 404, 'Rota da API não encontrada.');
        return;
      }

      serveStaticFrontend(req, res, rawPathname, config.frontendDir);
    } catch (error) {
      if (error instanceof HttpBodyError) {
        sendError(res, error.status, error.message);
        return;
      }
      sendError(res, 500, 'Erro interno no servidor.');
    }
  }

  const server = http.createServer(handleRequest);

  function listen(port = config.port, host = config.host) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        const address = server.address();
        resolve({
          host: typeof address === 'object' && address ? address.address : host,
          port: typeof address === 'object' && address ? address.port : port,
        });
      });
    });
  }

  function close() {
    return new Promise((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  return {
    server,
    store,
    config,
    handleRequest,
    listen,
    close,
  };
}
