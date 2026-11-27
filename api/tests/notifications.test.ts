import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
/** Estes testes cobrem contas a pagar: o alerta de saldo previsto (testado à parte) fica desligado. */
async function billsUser() {
  const u = await createUser();
  await request(app).patch('/api/me').set(u.auth).send({ forecastAlertsEnabled: false }).expect(200);
  return u;
}

import { env } from '../src/config/env.js';
import { addDaysToDay, todayIn } from '../src/lib/dates.js';
import { sync } from '../src/modules/notifications/notifications.service.js';
import { prisma } from '../src/lib/prisma.js';

const today = () => todayIn(env.APP_TIMEZONE);
/** Data relativa a hoje, ao meio-dia UTC (como o frontend envia). */
const day = (offset: number) => `${addDaysToDay(today(), offset)}T12:00:00.000Z`;

type User = Awaited<ReturnType<typeof createUser>>;

async function bill(u: User, description: string, offset: number, extra: object = {}) {
  const res = await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({
      type: 'EXPENSE', description, amount: 10000, date: day(offset), paid: false,
      accountId: u.wallet.id, categoryId: u.category('Moradia').id, ...extra,
    })
    .expect(201);
  return res.body[0] as { id: string };
}

const getNotifications = (u: User) => request(app).get('/api/notifications').set(u.auth).expect(200);

describe('Notificações de contas a vencer', () => {
  it('gera alertas para contas vencidas e a vencer dentro da janela', async () => {
    const u = await billsUser();
    await bill(u, 'Aluguel', -3);
    await bill(u, 'Luz', 0);
    await bill(u, 'Internet', 2);
    await bill(u, 'Fora da janela', 5); // padrão: 3 dias de antecedência
    await bill(u, 'Já paga', 1, { paid: true });
    await bill(u, 'Muito antiga', -120);
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'INCOME', description: 'Receita pendente', amount: 500, date: day(1), paid: false, accountId: u.wallet.id, categoryId: u.category('Salário').id })
      .expect(201);

    const res = await getNotifications(u);
    expect(res.body.items.map((i: { transaction: { description: string }; type: string; daysUntilDue: number }) => [i.transaction.description, i.type, i.daysUntilDue])).toEqual([
      ['Aluguel', 'BILL_OVERDUE', -3],
      ['Luz', 'BILL_DUE_SOON', 0],
      ['Internet', 'BILL_DUE_SOON', 2],
    ]);
    expect(res.body.unreadCount).toBe(3);
    expect(res.body.summary).toEqual({ overdue: { count: 1, amount: 10000 }, dueSoon: { count: 2, amount: 20000 }, alerts: 0 });
    expect(res.body.items[0]).toMatchObject({ read: false, dueDate: day(-3).slice(0, 10), transaction: { account: { name: 'Carteira' }, category: { name: 'Moradia' } } });
    expect(res.body.items[0]).not.toHaveProperty('dedupeKey');
  });

  it('é idempotente e remove o alerta quando a conta é paga ou excluída', async () => {
    const u = await billsUser();
    const a = await bill(u, 'Aluguel', 1);
    const b = await bill(u, 'Condomínio', 1);

    await getNotifications(u);
    await Promise.all([sync(u.user.id), sync(u.user.id), sync(u.user.id)]);
    expect(await prisma.notification.count({ where: { userId: u.user.id } })).toBe(2);

    await request(app).patch(`/api/transactions/${a.id}`).set(u.auth).send({ paid: true }).expect(200);
    await request(app).delete(`/api/transactions/${b.id}`).set(u.auth).expect(200);
    const res = await getNotifications(u);
    expect(res.body.items).toHaveLength(0);
  });

  it('substitui o alerta quando a conta é reagendada e mantém o estado de leitura de quem não mudou', async () => {
    const u = await billsUser();
    const a = await bill(u, 'Aluguel', 1);
    await bill(u, 'Luz', 2);

    const first = await getNotifications(u);
    await request(app).post('/api/notifications/read-all').set(u.auth).expect(200);

    await request(app).patch(`/api/transactions/${a.id}`).set(u.auth).send({ date: day(-1) }).expect(200);
    const res = await getNotifications(u);
    const aluguel = res.body.items.find((i: { transaction: { id: string } }) => i.transaction.id === a.id);
    expect(aluguel).toMatchObject({ type: 'BILL_OVERDUE', daysUntilDue: -1, read: false });
    expect(aluguel.id).not.toBe(first.body.items[0].id);
    expect(res.body.items.find((i: { transaction: { description: string } }) => i.transaction.description === 'Luz').read).toBe(true);
    expect(res.body.unreadCount).toBe(1);
  });

  it('respeita as preferências do usuário', async () => {
    const u = await billsUser();
    await bill(u, 'Em 7 dias', 7);
    await bill(u, 'Hoje', 0);

    expect(u.user).toMatchObject({ billRemindersEnabled: true, notifyDaysBefore: 3 });
    expect((await getNotifications(u)).body.items).toHaveLength(1);

    await request(app).patch('/api/me').set(u.auth).send({ notifyDaysBefore: 7 }).expect(200);
    expect((await getNotifications(u)).body.items).toHaveLength(2);

    await request(app).patch('/api/me').set(u.auth).send({ notifyDaysBefore: 0 }).expect(200);
    const onlyToday = await getNotifications(u);
    expect(onlyToday.body.items.map((i: { transaction: { description: string } }) => i.transaction.description)).toEqual(['Hoje']);

    await request(app).patch('/api/me').set(u.auth).send({ billRemindersEnabled: false }).expect(200);
    expect((await getNotifications(u)).body).toMatchObject({ unreadCount: 0, items: [] });

    await request(app).patch('/api/me').set(u.auth).send({ notifyDaysBefore: 31 }).expect(422);
  });

  it('marca como lida individualmente e todas de uma vez, com isolamento entre usuários', async () => {
    const u = await billsUser();
    const other = await billsUser();
    await bill(u, 'A', 0);
    await bill(u, 'B', 1);
    const { body } = await getNotifications(u);

    await request(app).post(`/api/notifications/${body.items[0].id}/read`).set(other.auth).expect(404);
    await request(app).post(`/api/notifications/${body.items[0].id}/read`).set(u.auth).expect(204);
    // Marcar de novo não muda readAt
    const once = await getNotifications(u);
    await request(app).post(`/api/notifications/${body.items[0].id}/read`).set(u.auth).expect(204);
    expect((await getNotifications(u)).body.items[0].readAt).toBe(once.body.items[0].readAt);
    expect(once.body.unreadCount).toBe(1);

    const all = await request(app).post('/api/notifications/read-all').set(u.auth).expect(200);
    expect(all.body).toEqual({ updated: 1 });
    expect((await getNotifications(u)).body.unreadCount).toBe(0);
    expect((await getNotifications(other)).body.items).toHaveLength(0);
  });

  it('considera "hoje" no fuso configurado', () => {
    // 02:00 UTC de 1º/dez ainda é 30/nov em São Paulo (UTC-3)
    expect(todayIn('America/Sao_Paulo', new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30');
    expect(todayIn('UTC', new Date('2026-12-01T02:00:00Z'))).toBe('2026-12-01');
  });
});
