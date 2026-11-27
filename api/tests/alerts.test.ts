import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const sendNotification = vi.fn();
vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification } }));

const { app, createUser } = await import('./helpers.js');
const { list, toPushPayload } = await import('../src/modules/notifications/notifications.service.js');
const { addDaysToDay, todayIn } = await import('../src/lib/dates.js');
const { env } = await import('../src/config/env.js');

type User = Awaited<ReturnType<typeof createUser>>;
const today = () => todayIn(env.APP_TIMEZONE);
const month = () => today().slice(0, 7);
const day = (offset: number) => `${addDaysToDay(today(), offset)}T12:00:00.000Z`;

async function user(prefs: Record<string, unknown> = {}) {
  const u = await createUser();
  await request(app).patch('/api/me').set(u.auth).send(prefs).expect(200);
  return u;
}

async function spend(u: User, category: string, amount: number, extra: object = {}) {
  await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ type: 'EXPENSE', description: 'Gasto', amount, date: day(0), paid: true, accountId: u.wallet.id, categoryId: u.category(category).id, ...extra })
    .expect(201);
}

const notifications = (u: User) => request(app).get('/api/notifications').set(u.auth).expect(200);

beforeEach(() => sendNotification.mockReset().mockResolvedValue({ statusCode: 201 }));

describe('Alertas de orçamento', () => {
  it('avisa ao atingir o limite configurado e troca para estourado em 100%', async () => {
    const u = await user({ forecastAlertsEnabled: false });
    const budget = await request(app)
      .post('/api/budgets')
      .set(u.auth)
      .send({ categoryId: u.category('Alimentação').id, month: month(), amount: 10000 })
      .expect(201);

    await spend(u, 'Alimentação', 7000);
    expect((await notifications(u)).body.items).toEqual([]); // 70% < 80%

    await spend(u, 'Alimentação', 1500);
    let res = await notifications(u);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      kind: 'BUDGET',
      type: 'BUDGET_WARNING',
      amount: 8500,
      budget: { id: budget.body.id, categoryName: 'Alimentação', limit: 10000, spent: 8500, percentage: 85, month: month() },
      transaction: null,
      statement: null,
      forecast: null,
    });
    expect(res.body.summary).toMatchObject({ overdue: { count: 0 }, dueSoon: { count: 0 }, alerts: 1 });

    await spend(u, 'Alimentação', 2000);
    res = await notifications(u);
    expect(res.body.items.map((i: { type: string }) => i.type)).toEqual(['BUDGET_EXCEEDED']);
    expect(res.body.items[0].budget.percentage).toBe(105);

    // Aumentar o limite resolve o alerta
    await request(app).patch(`/api/budgets/${budget.body.id}`).set(u.auth).send({ amount: 50000 }).expect(200);
    expect((await notifications(u)).body.items).toEqual([]);
  });

  it('respeita o percentual e a preferência, e só olha o mês atual', async () => {
    const u = await user({ forecastAlertsEnabled: false, budgetAlertThreshold: 50 });
    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: u.category('Lazer').id, month: month(), amount: 10000 }).expect(201);
    // Orçamento de outro mês estourado não alerta
    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: u.category('Lazer').id, month: '2020-01', amount: 100 }).expect(201);
    await spend(u, 'Lazer', 100, { date: '2020-01-10T12:00:00.000Z' });
    await spend(u, 'Lazer', 5500);

    expect((await notifications(u)).body.items.map((i: { type: string }) => i.type)).toEqual(['BUDGET_WARNING']);

    await request(app).patch('/api/me').set(u.auth).send({ budgetAlertsEnabled: false }).expect(200);
    expect((await notifications(u)).body.items).toEqual([]);

    await request(app).patch('/api/me').set(u.auth).send({ budgetAlertThreshold: 40 }).expect(422);
    await request(app).patch('/api/me').set(u.auth).send({ budgetAlertThreshold: 100 }).expect(422);
  });

  it('gera o texto do push', async () => {
    const u = await user({ forecastAlertsEnabled: false });
    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: u.category('Compras').id, month: month(), amount: 20000 }).expect(201);
    await spend(u, 'Compras', 25000);
    const { items } = await list(u.user.id);
    expect(toPushPayload(items[0])).toMatchObject({
      title: 'Orçamento de Compras',
      body: expect.stringMatching(/^Limite estourado: R\$\s250,00 de R\$\s200,00 \(125%\)$/),
      url: '/budgets',
    });
  });
});

describe('Alerta de saldo previsto negativo', () => {
  it('aparece quando o saldo previsto fica negativo e some quando resolvido', async () => {
    const u = await user({ billRemindersEnabled: false, budgetAlertsEnabled: false });
    const bank = (await request(app).post('/api/accounts').set(u.auth).send({ name: 'Banco', initialBalance: 50000 })).body;
    const rent = await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Aluguel', amount: 80000, paid: false, date: day(10), accountId: bank.id, categoryId: u.category('Moradia').id })
      .expect(201);

    let res = await notifications(u);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      kind: 'FORECAST',
      type: 'BALANCE_FORECAST_NEGATIVE',
      dueDate: day(10).slice(0, 10),
      daysUntilDue: 10,
      amount: -30000,
      forecast: { date: day(10).slice(0, 10), balance: -30000 },
    });
    expect(toPushPayload(res.body.items[0])).toMatchObject({ title: 'Saldo previsto negativo', url: '/forecast' });

    // Valor muda, mesmo dia: o alerta é o mesmo, com valor atualizado
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Condomínio', amount: 10000, paid: false, date: day(12), accountId: bank.id, categoryId: u.category('Moradia').id })
      .expect(201);
    await request(app).post(`/api/notifications/${res.body.items[0].id}/read`).set(u.auth).expect(204);
    res = await notifications(u);
    expect(res.body.items[0]).toMatchObject({ read: true, amount: -30000 });

    await request(app).patch(`/api/transactions/${rent.body[0].id}`).set(u.auth).send({ amount: 90000 }).expect(200);
    res = await notifications(u);
    expect(res.body.items[0]).toMatchObject({ read: true, amount: -40000 });

    // Receita agendada antes resolve
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'INCOME', description: 'Salário', amount: 100000, paid: false, date: day(5), accountId: bank.id, categoryId: u.category('Salário').id })
      .expect(201);
    expect((await notifications(u)).body.items).toEqual([]);
  });

  it('ignora eventos além de 30 dias e respeita a preferência', async () => {
    const u = await user({ billRemindersEnabled: false, budgetAlertsEnabled: false });
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Distante', amount: 1000, paid: false, date: day(45), accountId: u.wallet.id, categoryId: u.category('Moradia').id })
      .expect(201);
    expect((await notifications(u)).body.items).toEqual([]);

    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Próxima', amount: 1000, paid: false, date: day(3), accountId: u.wallet.id, categoryId: u.category('Moradia').id })
      .expect(201);
    expect((await notifications(u)).body.items).toHaveLength(1);
    await request(app).patch('/api/me').set(u.auth).send({ forecastAlertsEnabled: false }).expect(200);
    expect((await notifications(u)).body.items).toEqual([]);
  });

  it('expõe as preferências no perfil', async () => {
    const u = await createUser();
    expect(u.user).toMatchObject({ budgetAlertsEnabled: true, budgetAlertThreshold: 80, forecastAlertsEnabled: true });
  });
});
