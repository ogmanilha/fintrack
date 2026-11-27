import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const sendNotification = vi.fn();
vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification } }));

const { app, createUser } = await import('./helpers.js');
/** Estes testes cobrem contas a pagar: o alerta de saldo previsto (testado à parte) fica desligado. */
async function billsUser() {
  const u = await createUser();
  await request(app).patch('/api/me').set(u.auth).send({ forecastAlertsEnabled: false }).expect(200);
  return u;
}

const { prisma } = await import('../src/lib/prisma.js');
const { deliverPendingPushes } = await import('../src/modules/notifications/notifications.service.js');
const { addDaysToDay, todayIn } = await import('../src/lib/dates.js');
const { env } = await import('../src/config/env.js');

type User = Awaited<ReturnType<typeof createUser>>;

const sub = (n = 1) => ({
  endpoint: `https://push.example.test/send/${n}-${Math.random().toString(36).slice(2)}`,
  keys: { p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', auth: 'tBHItJI5svbpez7KI4CCXg' },
  userAgent: 'Vitest',
});

async function bill(u: User, description: string, offset: number) {
  await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({
      type: 'EXPENSE', description, amount: 12345, paid: false, accountId: u.wallet.id, categoryId: u.category('Moradia').id,
      date: `${addDaysToDay(todayIn(env.APP_TIMEZONE), offset)}T12:00:00.000Z`,
    })
    .expect(201);
}

beforeEach(() => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201 });
});

describe('Web Push', () => {
  it('expõe a chave pública', async () => {
    const u = await billsUser();
    const res = await request(app).get('/api/push/public-key').set(u.auth).expect(200);
    expect(res.body).toEqual({ enabled: true, publicKey: env.VAPID_PUBLIC_KEY });
  });

  it('registra, lista, transfere e remove assinaturas', async () => {
    const u = await billsUser();
    const other = await billsUser();
    const s = sub();
    await request(app).post('/api/push/subscriptions').set(u.auth).send(s).expect(201);
    await request(app).post('/api/push/subscriptions').set(u.auth).send(s).expect(201); // idempotente
    const list = await request(app).get('/api/push/subscriptions').set(u.auth).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ userAgent: 'Vitest' });
    expect(list.body[0]).not.toHaveProperty('auth');

    // Mesmo navegador, outro usuário logado: a assinatura muda de dono
    await request(app).post('/api/push/subscriptions').set(other.auth).send(s).expect(201);
    expect((await request(app).get('/api/push/subscriptions').set(u.auth)).body).toHaveLength(0);

    await request(app).delete('/api/push/subscriptions').set(other.auth).send({ endpoint: s.endpoint }).expect(204);
    expect(await prisma.pushSubscription.count()).toBe(0);

    await request(app).post('/api/push/subscriptions').set(u.auth).send({ endpoint: 'nao-e-url', keys: s.keys }).expect(422);
  });

  it('envia teste para todos os dispositivos e remove assinaturas expiradas', async () => {
    const u = await billsUser();
    await request(app).post('/api/push/test').set(u.auth).expect(422);

    const [a, b] = [sub(1), sub(2)];
    await request(app).post('/api/push/subscriptions').set(u.auth).send(a).expect(201);
    await request(app).post('/api/push/subscriptions').set(u.auth).send(b).expect(201);
    sendNotification.mockImplementation(async (target: { endpoint: string }) => {
      if (target.endpoint === b.endpoint) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      return { statusCode: 201 };
    });

    const res = await request(app).post('/api/push/test').set(u.auth).expect(200);
    expect(res.body).toEqual({ sent: 1, removed: 1, failed: 0 });
    const [target, payload, options] = sendNotification.mock.calls.find((c) => c[0].endpoint === a.endpoint)!;
    expect(target).toEqual({ endpoint: a.endpoint, keys: a.keys });
    expect(JSON.parse(payload)).toMatchObject({ title: 'FinTrack', url: '/' });
    expect(options).toMatchObject({ TTL: 86400 });
    expect(await prisma.pushSubscription.count({ where: { userId: u.user.id } })).toBe(1);
  });

  it('entrega alertas pendentes uma única vez', async () => {
    const u = await billsUser();
    await bill(u, 'Aluguel', 1);
    await bill(u, 'Internet', -2);
    await request(app).post('/api/push/subscriptions').set(u.auth).send(sub()).expect(201);

    const first = await deliverPendingPushes();
    expect(first.notifications).toBe(2);
    const payloads = sendNotification.mock.calls.map((c) => JSON.parse(c[1]));
    expect(payloads.map((p) => p.title).sort()).toEqual(['Aluguel', 'Internet']);
    const aluguel = payloads.find((p) => p.title === 'Aluguel');
    expect(aluguel.body).toMatch(/^R\$\s123,45 · vence amanhã · Carteira$/);
    expect(aluguel.url).toMatch(/^\/transactions\?month=\d{4}-\d{2}&search=Aluguel$/);

    sendNotification.mockClear();
    expect((await deliverPendingPushes()).notifications).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('não marca como enviado quando nenhum dispositivo recebeu', async () => {
    const u = await billsUser();
    await bill(u, 'Luz', 0);
    await request(app).post('/api/push/subscriptions').set(u.auth).send(sub()).expect(201);
    sendNotification.mockRejectedValue(Object.assign(new Error('timeout'), { statusCode: undefined }));
    expect((await deliverPendingPushes()).notifications).toBe(0);

    sendNotification.mockResolvedValue({ statusCode: 201 });
    expect((await deliverPendingPushes()).notifications).toBe(1);
  });

  it('agrupa em um resumo quando há muitos alertas e ignora os já lidos', async () => {
    const u = await billsUser();
    for (const [i, d] of ['A', 'B', 'C', 'D', 'E'].entries()) await bill(u, d, i - 2);
    await request(app).post('/api/push/subscriptions').set(u.auth).send(sub()).expect(201);
    const list = await request(app).get('/api/notifications').set(u.auth);
    await request(app).post(`/api/notifications/${list.body.items[0].id}/read`).set(u.auth).expect(204);

    await deliverPendingPushes();
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendNotification.mock.calls[0][1])).toMatchObject({
      title: 'FinTrack — itens que precisam de atenção',
      body: '4 alertas · 1 conta(s) vencida(s).',
      tag: 'ft-summary',
    });
  });
});
