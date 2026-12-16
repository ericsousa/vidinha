import { createApp } from '../backend/src/app.js';

const REWRITE_PARAM = '__vidinha_path';
const ENTRYPOINT_PATHS = new Set(['/api', '/api/', '/api/index', '/api/index/', '/api/index.mjs']);

export function normalizeVercelApiUrl(rawUrl = '/') {
  const parsed = new URL(rawUrl, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get(REWRITE_PARAM);
  parsed.searchParams.delete(REWRITE_PARAM);

  let pathname = parsed.pathname;
  if (ENTRYPOINT_PATHS.has(pathname) && rewrittenPath !== null) {
    const trimmed = rewrittenPath.replace(/^\/+/, '');
    if (trimmed === '') {
      pathname = '/api';
    } else {
      const encoded = trimmed
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
      pathname = `/api/${encoded}`;
    }
  }

  const query = parsed.searchParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function createVercelHandler(overrides = {}) {
  const app = createApp({
    isCloud: true,
    serveFrontend: false,
    ...overrides,
  });

  if (app.config.demoConfigError) {
    console.error(`[vidinha] Configuração de demo inválida: ${app.config.demoConfigError}`);
  }
  if (app.config.sessionConfigError) {
    console.error(`[vidinha] Configuração de sessão inválida: ${app.config.sessionConfigError}`);
  }

  async function handler(req, res) {
    req.url = normalizeVercelApiUrl(req.url ?? '/api');
    await app.handleRequest(req, res);
  }

  handler.app = app;
  return handler;
}

let cachedHandler = null;

export default async function handler(req, res) {
  if (!cachedHandler) {
    cachedHandler = createVercelHandler();
  }
  return cachedHandler(req, res);
}
