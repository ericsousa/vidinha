import fs from 'node:fs';
import path from 'node:path';

const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

export function applySecurityHeaders(res, { isApi = false } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (isApi) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

export function sendJson(res, statusCode, data, extraHeaders = {}) {
  applySecurityHeaders(res, { isApi: true });
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export function sendError(res, statusCode, message, extraHeaders = {}) {
  sendJson(res, statusCode, { error: message }, extraHeaders);
}

export function sendNoContent(res, extraHeaders = {}) {
  applySecurityHeaders(res, { isApi: true });
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.writeHead(204);
  res.end();
}

export class HttpBodyError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseJsonText(raw) {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return {};
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new HttpBodyError(400, 'Corpo JSON inválido.');
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpBodyError(400, 'O corpo da requisição deve ser um objeto JSON.');
  }

  return parsed;
}

export async function readJsonBody(req) {
  const bodyDescriptor = Object.getOwnPropertyDescriptor(req, 'body');
  const hasPreparsedBody =
    req.readableEnded === true &&
    bodyDescriptor !== undefined &&
    !bodyDescriptor.get &&
    bodyDescriptor.value !== undefined;

  if (hasPreparsedBody) {
    const pre = bodyDescriptor.value;
    if (typeof pre === 'string') {
      if (Buffer.byteLength(pre, 'utf8') > MAX_BODY_BYTES) {
        throw new HttpBodyError(400, 'Corpo da requisição excede o limite permitido.');
      }
      return parseJsonText(pre);
    }
    if (Buffer.isBuffer(pre)) {
      if (pre.length > MAX_BODY_BYTES) {
        throw new HttpBodyError(400, 'Corpo da requisição excede o limite permitido.');
      }
      return parseJsonText(pre.toString('utf8'));
    }
    if (pre === null || typeof pre !== 'object' || Array.isArray(pre)) {
      throw new HttpBodyError(400, 'O corpo da requisição deve ser um objeto JSON.');
    }
    return pre;
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpBodyError(400, 'Corpo da requisição excede o limite permitido.');
    }
    chunks.push(buf);
  }

  return parseJsonText(Buffer.concat(chunks).toString('utf8'));
}

export function hasFrontendDirectory(frontendDir) {
  if (!frontendDir) return false;
  try {
    return fs.existsSync(frontendDir) && fs.statSync(frontendDir).isDirectory();
  } catch {
    return false;
  }
}

function isSafeRelativePath(rootDir, targetPath) {
  const relative = path.relative(rootDir, targetPath);
  if (relative === '') return true;
  if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
  return true;
}

function hasHiddenSegment(decodedPath) {
  return decodedPath
    .split('/')
    .some((segment) => segment.startsWith('.') && segment !== '');
}

export function serveStaticFrontend(req, res, pathname, frontendDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Método não permitido.');
    return;
  }

  if (!hasFrontendDirectory(frontendDir)) {
    sendError(res, 404, 'Front-end estático não encontrado nesta pasta.');
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendError(res, 400, 'Caminho inválido.');
    return;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    sendError(res, 400, 'Caminho inválido.');
    return;
  }

  const segments = decoded.split('/');
  if (segments.includes('..') || hasHiddenSegment(decoded)) {
    sendError(res, 403, 'Acesso negado ao recurso solicitado.');
    return;
  }

  const rootDir = path.resolve(frontendDir);
  const relativeRequest = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const candidate = path.resolve(rootDir, relativeRequest);

  if (!isSafeRelativePath(rootDir, candidate)) {
    sendError(res, 403, 'Acesso negado ao recurso solicitado.');
    return;
  }

  let fileToServe = null;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    fileToServe = candidate;
  } else if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    const dirIndex = path.join(candidate, 'index.html');
    if (fs.existsSync(dirIndex) && fs.statSync(dirIndex).isFile()) {
      fileToServe = dirIndex;
    }
  } else if (path.extname(relativeRequest) === '') {
    const htmlCandidate = `${candidate}.html`;
    const rootIndex = path.join(rootDir, 'index.html');
    if (isSafeRelativePath(rootDir, htmlCandidate) && fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
      fileToServe = htmlCandidate;
    } else if (fs.existsSync(rootIndex) && fs.statSync(rootIndex).isFile()) {
      fileToServe = rootIndex;
    }
  }

  if (!fileToServe) {
    sendError(res, 404, 'Arquivo não encontrado.');
    return;
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const content = fs.readFileSync(fileToServe);

  applySecurityHeaders(res, { isApi: false });
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': content.length,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(content);
}
