import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { statementDates, statementForPayment, statementForPurchase, statementStatus } from '../src/lib/statements.js';
import { addDaysToDay, todayIn } from '../src/lib/dates.js';
import { env } from '../src/config/env.js';
import * as cards from '../src/modules/cards/cards.service.js';

const SAME_MONTH = { closingDay: 20, dueDay: 27 }; // fecha 20, vence 27 do mesmo mês
const NEXT_MONTH = { closingDay: 28, dueDay: 5 }; // fecha 28, vence 5 do mês seguinte

describe('Ciclo da fatura', () => {
  it('calcula datas quando o vencimento é no mesmo mês do fechamento', () => {
    expect(statementDates('2026-11', SAME_MONTH)).toEqual({
      month: '2026-11',
      periodStart: '2026-10-21',
      closingDate: '2026-11-20',
      dueDate: '2026-11-27',
      paymentWindowEnd: '2026-12-20',
    });
  });

  it('calcula datas quando o vencimento é no mês seguinte, inclusive na virada do ano', () => {
    expect(statementDates('2027-01', NEXT_MONTH)).toEqual({
      month: '2027-01',
      periodStart: '2026-11-29',
      closingDate: '2026-12-28',
      dueDate: '2027-01-05',
      paymentWindowEnd: '2027-01-28',
    });
  });

  it('atribui compras e pagamentos à fatura certa', () => {
    expect(statementForPurchase('2026-11-20', SAME_MONTH)).toBe('2026-11'); // dia do fechamento entra
    expect(statementForPurchase('2026-11-21', SAME_MONTH)).toBe('2026-12');
    expect(statementForPurchase('2026-12-28', NEXT_MONTH)).toBe('2027-01');
    expect(statementForPurchase('2026-12-29', NEXT_MONTH)).toBe('2027-02');

    expect(statementForPayment('2026-11-25', SAME_MONTH)).toBe('2026-11'); // após o fechamento
    expect(statementForPayment('2026-11-20', SAME_MONTH)).toBe('2026-10'); // no dia do fechamento ainda é a anterior
    expect(statementForPayment('2027-01-05', NEXT_MONTH)).toBe('2027-01');
  });

  it('define o status', () => {
    const d = statementDates('2026-11', SAME_MONTH);
    expect(statementStatus(d, 1000, 0, '2026-11-20')).toBe('OPEN');
    expect(statementStatus(d, 1000, 0, '2026-11-21')).toBe('CLOSED');
    expect(statementStatus(d, 1000, 0, '2026-11-28')).toBe('OVERDUE');
    expect(statementStatus(d, 1000, 1000, '2026-11-28')).toBe('PAID');
    expect(statementStatus(d, 0, 0, '2026-11-28')).toBe('PAID');
  });
});

type User = Awaited<ReturnType<typeof createUser>>;

async function setup() {
  const u = await createUser();
  const bank = await request(app).post('/api/accounts').set(u.auth).send({ name: 'Banco', initialBalance: 1000000 }).expect(201);
  const card = await request(app)
    .post('/api/accounts')
    .set(u.auth)
    .send({ name: 'Nubank', type: 'CREDIT_CARD', creditLimit: 500000, ...SAME_MONTH })
    .expect(201);
  return { ...u, bankId: bank.body.id as string, cardId: card.body.id as string };
}

async function charge(u: User & { cardId: string }, amount: number, date: string, extra: object = {}) {
  return request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ type: 'EXPENSE', description: 'Compra', amount, date: `${date}T12:00:00.000Z`, accountId: u.cardId, categoryId: u.category('Compras').id, ...extra })
    .expect(201);
}

describe('Faturas de cartão (API)', () => {
  it('soma compras do período, desconta estornos e mostra pagamentos', async () => {
    const u = await setup();
    await charge(u, 10000, '2025-10-21'); // primeiro dia do período da fatura de nov/2025
    await charge(u, 20000, '2025-11-20'); // dia do fechamento
    await charge(u, 99999, '2025-11-21'); // já é da fatura de dez/2025
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'INCOME', description: 'Estorno', amount: 5000, date: '2025-11-01T12:00:00.000Z', accountId: u.cardId, categoryId: u.category('Outras receitas').id })
      .expect(201);
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'TRANSFER', description: 'Pagamento', amount: 25000, date: '2025-11-25T12:00:00.000Z', accountId: u.bankId, destinationAccountId: u.cardId })
      .expect(201);

    const res = await request(app).get(`/api/accounts/${u.cardId}/statements/2025-11`).set(u.auth).expect(200);
    expect(res.body).toMatchObject({
      month: '2025-11',
      closingDate: '2025-11-20',
      dueDate: '2025-11-27',
      total: 25000,
      paid: 25000,
      remaining: 0,
      status: 'PAID',
      card: { name: 'Nubank', closingDay: 20, dueDay: 27, creditLimit: 500000 },
    });
    expect(res.body.transactions.map((t: { amount: number }) => t.amount)).toEqual([10000, 5000, 20000]);
    expect(res.body.payments).toHaveLength(1);

    const dec = await request(app).get(`/api/accounts/${u.cardId}/statements/2025-12`).set(u.auth);
    expect(dec.body).toMatchObject({ total: 99999, paid: 0, status: 'OVERDUE' });
  });

  it('parcelamentos no cartão caem nas faturas seguintes', async () => {
    const u = await setup();
    await charge(u, 30000, '2025-06-10', { recurrence: { mode: 'INSTALLMENTS', count: 3 } });
    for (const [m, amount] of [['2025-06', 10000], ['2025-07', 10000], ['2025-08', 10000], ['2025-09', 0]] as const) {
      const res = await request(app).get(`/api/accounts/${u.cardId}/statements/${m}`).set(u.auth);
      expect(res.body.total, m).toBe(amount);
    }
  });

  it('paga a fatura pelo endpoint, com valor e data padrão', async () => {
    const u = await setup();
    const today = todayIn(env.APP_TIMEZONE);
    // Compra no período da última fatura fechada
    const { openMonth } = (await request(app).get(`/api/accounts/${u.cardId}/statements`).set(u.auth)).body;
    const list = await request(app).get(`/api/accounts/${u.cardId}/statements?past=1&future=0`).set(u.auth).expect(200);
    const closed = list.body.statements.find((s: { month: string }) => s.month !== openMonth);
    await charge(u, 12345, closed.closingDate);

    // Fatura aberta não pode ser paga
    await request(app).post(`/api/accounts/${u.cardId}/statements/${openMonth}/pay`).set(u.auth).send({ fromAccountId: u.bankId }).expect(422);
    // Data antes do fechamento é rejeitada
    const early = await request(app)
      .post(`/api/accounts/${u.cardId}/statements/${closed.month}/pay`)
      .set(u.auth)
      .send({ fromAccountId: u.bankId, date: closed.closingDate });
    expect(early.body.error.code).toBe('INVALID_PAYMENT_DATE');

    const paid = await request(app)
      .post(`/api/accounts/${u.cardId}/statements/${closed.month}/pay`)
      .set(u.auth)
      .send({ fromAccountId: u.bankId })
      .expect(201);
    expect(paid.body.transaction).toMatchObject({ type: 'TRANSFER', amount: 12345, accountId: u.bankId, destinationAccountId: u.cardId });
    expect(paid.body.transaction.date.slice(0, 10)).toBe(today);
    expect(paid.body.transaction.description).toMatch(/^Pagamento fatura /);
    expect(paid.body.statement).toMatchObject({ remaining: 0, status: 'PAID' });

    const nothing = await request(app).post(`/api/accounts/${u.cardId}/statements/${closed.month}/pay`).set(u.auth).send({ fromAccountId: u.bankId });
    expect(nothing.body.error.code).toBe('NOTHING_TO_PAY');
    await request(app).post(`/api/accounts/${u.cardId}/statements/${closed.month}/pay`).set(u.auth).send({ fromAccountId: u.cardId }).expect(422);
  });

  it('lista faturas e resume o cartão na lista de contas', async () => {
    const u = await setup();
    const today = todayIn(env.APP_TIMEZONE);
    await charge(u, 40000, today); // fatura aberta
    await charge(u, 9000, addDaysToDay(today, 1), { paid: false }); // futura/pendente ainda conta no limite

    const list = await request(app).get(`/api/accounts/${u.cardId}/statements`).set(u.auth).expect(200);
    expect(list.body.statements).toHaveLength(9); // 6 anteriores + aberta + 2 futuras
    expect(list.body.statements[2]).toMatchObject({ month: list.body.openMonth, status: 'OPEN' });

    const accounts = await request(app).get('/api/accounts').set(u.auth);
    const card = accounts.body.find((a: { id: string }) => a.id === u.cardId);
    expect(card.card).toMatchObject({ creditLimit: 500000, used: 49000, available: 451000, dueStatement: null });
    expect(card.card.openStatement.total).toBeGreaterThanOrEqual(40000);
    expect(accounts.body.find((a: { id: string }) => a.id === u.bankId).card).toBeNull();
  });

  it('valida configuração do cartão', async () => {
    const u = await setup();
    await request(app).get(`/api/accounts/${u.bankId}/statements`).set(u.auth).expect(422);
    const bare = await request(app).post('/api/accounts').set(u.auth).send({ name: 'Sem ciclo', type: 'CREDIT_CARD' }).expect(201);
    const res = await request(app).get(`/api/accounts/${bare.body.id}/statements`).set(u.auth);
    expect(res.body.error.code).toBe('CARD_NOT_CONFIGURED');
    await request(app).post('/api/accounts').set(u.auth).send({ name: 'X', type: 'CREDIT_CARD', closingDay: 31 }).expect(422);
    const other = await createUser();
    await request(app).get(`/api/accounts/${u.cardId}/statements`).set(other.auth).expect(404);
  });

  it('notifica fatura fechada a vencer e some quando paga', async () => {
    const u = await setup();
    const now = new Date('2025-11-24T15:00:00Z'); // fatura de nov/2025 fechou dia 20, vence 27
    await charge(u, 33000, '2025-11-05');

    const first = await cards.payableStatements(u.user.id, now);
    expect(first.map((p) => [p.statement.month, p.statement.status, p.statement.remaining])).toEqual([['2025-11', 'CLOSED', 33000]]);

    const { list } = await import('../src/modules/notifications/notifications.service.js');
    const res = await list(u.user.id, now);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      kind: 'CARD_STATEMENT',
      type: 'BILL_DUE_SOON',
      daysUntilDue: 3,
      amount: 33000,
      transaction: null,
      statement: { accountName: 'Nubank', month: '2025-11', label: 'novembro/2025', amount: 33000 },
    });

    // Pagamento parcial: alerta continua com o restante
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'TRANSFER', description: 'Parcial', amount: 13000, date: '2025-11-24T12:00:00.000Z', accountId: u.bankId, destinationAccountId: u.cardId })
      .expect(201);
    expect((await list(u.user.id, now)).items[0].amount).toBe(20000);

    // Quitação remove o alerta
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'TRANSFER', description: 'Resto', amount: 20000, date: '2025-11-24T12:00:00.000Z', accountId: u.bankId, destinationAccountId: u.cardId })
      .expect(201);
    expect((await list(u.user.id, now)).items).toHaveLength(0);
  });
});
