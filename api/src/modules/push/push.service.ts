import webpush from 'web-push';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let enabled = false;
let publicKey: string | null = null;

/** Contato enviado aos serviços de push. A Apple exige `mailto:` ou `https:` válido. */
function vapidSubject() {
  return env.VAPID_SUBJECT?.trim() || env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || 'mailto:admin@example.com';
}

function applyKeys(keys: VapidKeys) {
  try {
    webpush.setVapidDetails(vapidSubject(), keys.publicKey, keys.privateKey);
    enabled = true;
    publicKey = keys.publicKey;
  } catch (err) {
    // Chaves inválidas não derrubam o servidor: o push só fica desativado
    enabled = false;
    publicKey = null;
    console.warn('Chaves VAPID inválidas — notificações push desativadas:', (err as Error).message);
  }
  return enabled;
}

const envKeys = (): VapidKeys | null => {
  const pub = env.VAPID_PUBLIC_KEY?.trim();
  const priv = env.VAPID_PRIVATE_KEY?.trim();
  return pub && priv ? { publicKey: pub, privateKey: priv } : null;
};

// Chaves do ambiente valem desde a importação (a app de testes não passa por initPush)
const fromEnv = envKeys();
if (fromEnv) applyKeys(fromEnv);

const VAPID_SETTING = 'vapid-keys';

/**
 * Chaves guardadas no banco; gera e grava um par novo na primeira vez.
 * Seguro com várias instâncias subindo juntas: só a primeira gravação vale e todas leem a mesma.
 */
export async function storedVapidKeys(): Promise<VapidKeys> {
  const existing = await prisma.appSetting.findUnique({ where: { key: VAPID_SETTING } });
  if (!existing) {
    const generated = webpush.generateVAPIDKeys();
    await prisma.appSetting.createMany({ data: [{ key: VAPID_SETTING, value: JSON.stringify(generated) }], skipDuplicates: true });
  }
  const row = existing ?? (await prisma.appSetting.findUniqueOrThrow({ where: { key: VAPID_SETTING } }));
  return JSON.parse(row.value) as VapidKeys;
}

/** Chamado na inicialização do servidor: sem chaves no ambiente, usa (ou cria) as do banco. */
export async function initPush(): Promise<{ enabled: boolean; source: 'env' | 'database' | 'none' }> {
  if (fromEnv) return { enabled, source: 'env' };
  if (env.VAPID_AUTO_GENERATE !== 'true') return { enabled: false, source: 'none' };
  return { enabled: applyKeys(await storedVapidKeys()), source: 'database' };
}

export const pushEnabled = () => enabled;
export const pushPublicKey = () => (enabled ? publicKey : null);

export interface PushPayload {
  title: string;
  body: string;
  /** Rota do app aberta ao clicar */
  url: string;
  /** Notificações com a mesma tag se substituem no sistema operacional */
  tag?: string;
}

export function assertEnabled() {
  if (!enabled) throw new AppError('Notificações push não estão configuradas no servidor', 503, 'PUSH_DISABLED');
}

export async function subscribe(
  userId: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string },
) {
  assertEnabled();
  // O mesmo navegador pode trocar de usuário: a assinatura passa a ser do usuário atual
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { userId, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent },
    update: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent },
  });
  return { id: sub.id };
}

export async function unsubscribe(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

export function listSubscriptions(userId: string) {
  return prisma.pushSubscription.findMany({
    where: { userId },
    select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

/** Envia para todos os dispositivos do usuário; assinaturas expiradas (404/410) são removidas. */
export async function sendToUser(userId: string, payload: PushPayload) {
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  const result = { sent: 0, removed: 0, failed: 0 };

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload),
          { TTL: 24 * 60 * 60, urgency: 'normal' },
        );
        result.sent++;
        await prisma.pushSubscription.update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } });
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          result.removed++;
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
        } else {
          result.failed++;
          console.warn(`Falha ao enviar push (status ${status ?? 'desconhecido'})`);
        }
      }
    }),
  );
  return result;
}

export async function sendTest(userId: string) {
  assertEnabled();
  const count = await prisma.pushSubscription.count({ where: { userId } });
  if (!count) throw new AppError('Nenhum dispositivo com push ativado', 422, 'NO_SUBSCRIPTIONS');
  return sendToUser(userId, { title: 'FinTrack', body: 'Notificações push funcionando ✅', url: '/', tag: 'ft-test' });
}
