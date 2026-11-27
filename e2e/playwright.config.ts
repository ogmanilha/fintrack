import crypto from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

/** Par de chaves VAPID (P-256) gerado a cada execução: nada de segredo versionado. */
function vapidKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const priv = ecdh.getPrivateKey();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: Buffer.concat([Buffer.alloc(32 - priv.length), priv]).toString('base64url'),
  };
}
const VAPID = process.env.E2E_VAPID_PUBLIC_KEY
  ? { publicKey: process.env.E2E_VAPID_PUBLIC_KEY, privateKey: process.env.E2E_VAPID_PRIVATE_KEY! }
  : vapidKeys();
// Workers do Playwright reavaliam este arquivo: fixa as chaves geradas para todos
process.env.E2E_VAPID_PUBLIC_KEY = VAPID.publicKey;
process.env.E2E_VAPID_PRIVATE_KEY = VAPID.privateKey;

const API_PORT = 3334;
const WEB_PORT = 4173;
/** Servidor falso da Pluggy (conexão bancária); tests/bank.spec.ts prepara os dados por ele */
const PLUGGY_MOCK_PORT = 4598; // igual a PLUGGY em tests/bank.spec.ts
const CI = !!process.env.CI;

const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://finance:finance@localhost:5432/finance_e2e?schema=public';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo', // manter igual a BROWSER_TZ em tests/fixtures.ts
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      grepInvert: /@mobile/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      grep: /@mobile/,
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: [
    {
      command: 'npx tsx tests/support/pluggy-mock-server.ts',
      cwd: '../api',
      port: PLUGGY_MOCK_PORT,
      reuseExistingServer: !CI,
      timeout: 60_000,
      env: { PLUGGY_MOCK_PORT: String(PLUGGY_MOCK_PORT) },
    },
    {
      // Banco isolado: aplica migrations, recria o usuário demo e sobe a API
      command: 'npx prisma migrate deploy && npx tsx prisma/seed.ts && npx tsx src/server.ts',
      cwd: '../api',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: !CI,
      timeout: 120_000,
      stdout: 'ignore', // logs de acesso; erros continuam no stderr
      env: {
        NODE_ENV: 'production',
        PORT: String(API_PORT),
        DATABASE_URL,
        JWT_ACCESS_SECRET: 'e2e-access-secret-com-pelo-menos-32-caracteres',
        JWT_REFRESH_SECRET: 'e2e-refresh-secret-com-pelo-menos-32-caracteres',
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        COOKIE_SECURE: 'false',
        AUTH_RATE_LIMIT: '10000',
        VAPID_PUBLIC_KEY: VAPID.publicKey,
        VAPID_PRIVATE_KEY: VAPID.privateKey,
        NOTIFICATIONS_JOB_MINUTES: '0',
        PLUGGY_CLIENT_ID: 'test-client-id',
        PLUGGY_CLIENT_SECRET: 'test-client-secret',
        PLUGGY_API_URL: `http://127.0.0.1:${PLUGGY_MOCK_PORT}`,
        PLUGGY_INCLUDE_SANDBOX: 'true',
        BANK_SYNC_JOB_MINUTES: '0',
      },
    },
    {
      // Build de produção do frontend servido pelo `vite preview` (com proxy de /api)
      command: `npm run build && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: '../web',
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
      env: { VITE_API_PROXY: `http://localhost:${API_PORT}` },
    },
  ],
});
