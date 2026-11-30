import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';

/** Importa o serviço de push "do zero" com outro ambiente (chaves VAPID ausentes, geração ligada/desligada). */
async function freshPushService(overrides: Record<string, unknown>) {
  vi.resetModules();
  const real = await vi.importActual<typeof import('../src/config/env.js')>('../src/config/env.js');
  vi.doMock('../src/config/env.js', () => ({ env: { ...real.env, ...overrides } }));
  return import('../src/modules/push/push.service.js');
}

const base64url = /^[A-Za-z0-9_-]+$/;

beforeEach(async () => {
  vi.doUnmock('../src/config/env.js');
  await prisma.appSetting.deleteMany();
});

describe('Chaves VAPID', () => {
  it('usa as chaves do ambiente quando definidas', async () => {
    const push = await freshPushService({});
    expect(await push.initPush()).toEqual({ enabled: true, source: 'env' });
    expect(await prisma.appSetting.count()).toBe(0);
  });

  it('sem chaves no ambiente, gera um par válido, guarda no banco e reaproveita', async () => {
    const push = await freshPushService({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_AUTO_GENERATE: 'true' });
    expect(push.pushEnabled()).toBe(false);

    expect(await push.initPush()).toEqual({ enabled: true, source: 'database' });
    const key = push.pushPublicKey()!;
    expect(key).toMatch(base64url);
    expect(Buffer.from(key, 'base64url')).toHaveLength(65); // ponto P-256 não comprimido

    // Reinício do servidor: mesma chave (assinaturas existentes continuam válidas)
    const again = await freshPushService({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_AUTO_GENERATE: 'true' });
    await again.initPush();
    expect(again.pushPublicKey()).toBe(key);
    expect(await prisma.appSetting.count()).toBe(1);
  });

  it('instâncias subindo juntas ficam com o mesmo par', async () => {
    const push = await freshPushService({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined });
    const keys = await Promise.all(Array.from({ length: 5 }, () => push.storedVapidKeys()));
    expect(new Set(keys.map((k) => k.publicKey)).size).toBe(1);
    expect(await prisma.appSetting.count()).toBe(1);
  });

  it('com a geração desligada e sem chaves, o push fica desativado', async () => {
    const push = await freshPushService({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_AUTO_GENERATE: 'false' });
    expect(await push.initPush()).toEqual({ enabled: false, source: 'none' });
    expect(push.pushPublicKey()).toBeNull();
    expect(await prisma.appSetting.count()).toBe(0);
  });
});
