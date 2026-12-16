import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const isProduction = process.env.NODE_ENV === 'production';
  const defaultTestMode = !isProduction;
  const testMode =
    overrides.testMode !== undefined
      ? Boolean(overrides.testMode)
      : parseBooleanEnv(process.env.VIDINHA_TEST_MODE, defaultTestMode);

  const port =
    overrides.port !== undefined
      ? Number(overrides.port)
      : Number(process.env.VIDINHA_PORT ?? process.env.PORT ?? 3000);

  const host = overrides.host ?? process.env.VIDINHA_HOST ?? '127.0.0.1';

  const dataFile =
    overrides.dataFile ??
    process.env.VIDINHA_DATA_FILE ??
    path.join(backendRoot, 'data', 'vidinha.json');

  const frontendDir =
    overrides.frontendDir !== undefined
      ? overrides.frontendDir
      : process.env.VIDINHA_FRONTEND_DIR ?? path.resolve(backendRoot, '..', 'frontend');

  const sessionTtlMs =
    overrides.sessionTtlMs !== undefined
      ? Number(overrides.sessionTtlMs)
      : Number(process.env.VIDINHA_SESSION_TTL_MS ?? 7 * 24 * 60 * 60 * 1000);

  return {
    backendRoot,
    port,
    host,
    dataFile,
    frontendDir,
    testMode,
    sessionTtlMs,
  };
}
