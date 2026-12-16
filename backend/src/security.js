import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'vidinha_session';
export const MIN_DEMO_PASSWORD_LENGTH = 12;
export const MIN_SESSION_SECRET_LENGTH = 32;

const LOCAL_TEST_PASSWORD_LOWER = 'vidinha-local';

export function validateDemoPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, reason: 'VIDINHA_DEMO_PASSWORD não informada.' };
  }
  if (password !== password.trim()) {
    return { ok: false, reason: 'VIDINHA_DEMO_PASSWORD não pode começar ou terminar com espaços.' };
  }
  if (password.length < MIN_DEMO_PASSWORD_LENGTH) {
    return {
      ok: false,
      reason: `VIDINHA_DEMO_PASSWORD deve ter pelo menos ${MIN_DEMO_PASSWORD_LENGTH} caracteres.`,
    };
  }
  if (password.toLowerCase().includes(LOCAL_TEST_PASSWORD_LOWER)) {
    return {
      ok: false,
      reason: 'VIDINHA_DEMO_PASSWORD não pode usar ou conter a senha local de teste.',
    };
  }

  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/[0-9]/.test(password)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(password)) classes += 1;
  if (classes < 3) {
    return {
      ok: false,
      reason:
        'VIDINHA_DEMO_PASSWORD deve combinar pelo menos 3 tipos: minúsculas, maiúsculas, números ou símbolos.',
    };
  }

  return { ok: true };
}

export function validateSessionSecret(secret) {
  if (secret === undefined || secret === null || secret === '') {
    return { ok: true, enabled: false };
  }
  if (typeof secret !== 'string' || secret.trim().length < MIN_SESSION_SECRET_LENGTH) {
    return {
      ok: false,
      enabled: false,
      reason: `VIDINHA_SESSION_SECRET deve ter pelo menos ${MIN_SESSION_SECRET_LENGTH} caracteres.`,
    };
  }
  return { ok: true, enabled: true };
}

export function signSessionToken({ userId, jti, issuedAt, expiresAt }, secret) {
  const payload = JSON.stringify({ u: userId, j: jti, i: issuedAt, e: expiresAt });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `v1.${payloadB64}.${sigB64}`;
}

export function verifySignedSessionToken(token, secret) {
  if (typeof token !== 'string' || typeof secret !== 'string' || secret === '') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return null;
  }
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }

  try {
    const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) {
      return null;
    }
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.u !== 'string' ||
      typeof parsed.j !== 'string' ||
      typeof parsed.i !== 'number' ||
      typeof parsed.e !== 'number'
    ) {
      return null;
    }
    return {
      userId: parsed.u,
      jti: parsed.j,
      issuedAt: parsed.i,
      expiresAt: parsed.e,
    };
  } catch {
    return null;
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function parseCookies(cookieHeader) {
  const cookies = Object.create(null);
  if (typeof cookieHeader !== 'string' || cookieHeader.trim() === '') {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function buildSessionCookie(token, maxAgeSeconds, { secure = false } = {}) {
  const secureAttr = secure ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secureAttr}`;
}

export function buildClearSessionCookie({ secure = false } = {}) {
  const secureAttr = secure ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureAttr}`;
}
