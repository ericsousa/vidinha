import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDemoPassword, validateSessionSecret } from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

function parseBooleanEnv(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

export function resolveConfig(overrides = {}) {
  const isCloud =
    overrides.isCloud !== undefined ? Boolean(overrides.isCloud) : Boolean(process.env.VERCEL);
  const isProduction = process.env.NODE_ENV === 'production';
  const defaultTestMode = !isProduction && !isCloud;

  const requestedTestMode =
    overrides.testMode !== undefined
      ? Boolean(overrides.testMode)
      : parseBooleanEnv(process.env.VIDINHA_TEST_MODE, defaultTestMode);

  // Nunca aceitar credenciais/modo de teste local na nuvem
  const testMode = isCloud ? false : requestedTestMode;

  const demoModeRequested =
    overrides.demoMode !== undefined
      ? Boolean(overrides.demoMode)
      : parseBooleanEnv(process.env.VIDINHA_DEMO_MODE, false);

  const rawDemoPassword =
    overrides.demoPassword !== undefined
      ? overrides.demoPassword
      : process.env.VIDINHA_DEMO_PASSWORD;

  let demoMode = false;
  let demoPassword = null;
  let demoConfigError = null;

  if (demoModeRequested) {
    const validation = validateDemoPassword(rawDemoPassword);
    if (validation.ok) {
      demoMode = true;
      demoPassword = rawDemoPassword;
    } else {
      demoConfigError = validation.reason;
    }
  }

  const rawSessionSecret =
    overrides.sessionSecret !== undefined
      ? overrides.sessionSecret
      : process.env.VIDINHA_SESSION_SECRET;

  const secretValidation = validateSessionSecret(rawSessionSecret);
  const sessionSecret = secretValidation.ok && secretValidation.enabled ? rawSessionSecret : null;
  const sessionConfigError = secretValidation.ok ? null : secretValidation.reason;

  const port =
    overrides.port !== undefined
      ? Number(overrides.port)
      : Number(process.env.VIDINHA_PORT ?? process.env.PORT ?? 3000);

  const host = overrides.host ?? process.env.VIDINHA_HOST ?? '127.0.0.1';

  const defaultDataFile = isCloud
    ? path.join(os.tmpdir(), 'vidinha-demo.json')
    : path.join(backendRoot, 'data', 'vidinha.json');

  const dataFile = overrides.dataFile ?? process.env.VIDINHA_DATA_FILE ?? defaultDataFile;

  const frontendDir =
    overrides.frontendDir !== undefined
      ? overrides.frontendDir
      : process.env.VIDINHA_FRONTEND_DIR ?? path.resolve(backendRoot, '..', 'frontend');

  const serveFrontend =
    overrides.serveFrontend !== undefined ? Boolean(overrides.serveFrontend) : !isCloud;

  const cookieSecure =
    overrides.cookieSecure !== undefined ? Boolean(overrides.cookieSecure) : isCloud;

  const sessionTtlMs =
    overrides.sessionTtlMs !== undefined
      ? Number(overrides.sessionTtlMs)
      : Number(process.env.VIDINHA_SESSION_TTL_MS ?? 7 * 24 * 60 * 60 * 1000);

  return {
    backendRoot,
    isCloud,
    port,
    host,
    dataFile,
    frontendDir,
    serveFrontend,
    cookieSecure,
    testMode,
    demoMode,
    demoModeRequested,
    demoPassword,
    demoConfigError,
    sessionSecret,
    sessionConfigError,
    sessionTtlMs,
  };
}
