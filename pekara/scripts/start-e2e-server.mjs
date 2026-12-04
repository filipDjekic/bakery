import { loadEnvFile } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getIntegrationDatabaseUrl } from '../tests/helpers/db.ts';
loadEnvFile('.env.test');
getIntegrationDatabaseUrl({ ...process.env, NODE_ENV: 'test' });
const production =
  process.env.CI === 'true' || process.env.E2E_PRODUCTION === 'true';
const port = process.env.E2E_PORT ?? '3000';
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
  throw new Error('E2E_PORT must be an unprivileged TCP port.');
const origin = `http://127.0.0.1:${port}`;
Object.assign(process.env, {
  NODE_ENV: production ? 'production' : 'development',
  APP_URL: origin,
  BETTER_AUTH_URL: origin,
  TRUSTED_PROXY_MODE: 'local',
  EMAIL_ENABLED: 'false',
  BLOB_ENABLED: 'false',
  SENTRY_ENABLED: 'false',
  NEXT_PUBLIC_SENTRY_ENABLED: 'false',
  NEXT_TELEMETRY_DISABLED: '1',
  E2E_ISOLATED_DEV: production ? 'false' : 'true',
});
// Run the official CLI in this process so Playwright owns the server lifecycle.
// A nested spawned server can outlive Windows test teardown.
const next = fileURLToPath(
  new URL('../node_modules/next/dist/bin/next', import.meta.url),
);
process.argv = [
  process.execPath,
  next,
  production ? 'start' : 'dev',
  '-H',
  '127.0.0.1',
  '-p',
  port,
];
await import(pathToFileURL(next).href);
