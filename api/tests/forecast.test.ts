import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { forecast } from '../src/modules/forecast/forecast.service.js';

// "Hoje" fixo: 10/06/2025, 12h em São Paulo
const NOW = new Date('2025-06-10T15:00:00Z');
type User = Awaited<ReturnType<typeof createUser>>;

async function tx(u: User, body: Record<string, unknown>) {
  const res = await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ description: 'X', amount: 1000, paid: false, ...body, date: `${body.date}T12:00:00.000Z` })
    .expect(201);
  return res.body[0];
}

async function setup() {
  const u = await createUser();
  const bank = (await request(app).post('/api/accounts').set(u.auth).send({ name: 'Banco', initialBalance: 100000 })).body;
  const savings = (await request(app).post('/api/accounts').set(u.auth).send({ name: 'Poupança', type: 'SAVINGS', initialBalance: 50000 })).body;
  const card = (
    await request(app).post('/api/accounts').set(u.auth).send({ name: 'Nubank', type: 'CREDIT_CARD', closingDay: 20, dueDay: 27 })
  ).body;
  return { ...u, bank, savings, card };
}

describe('Previsão de saldo', () => {
  it('projeta pendências e faturas sobre o saldo das contas líquidas', async () => {
    const u = await setup();
    const exp = (description: string, amount: number, date: string, accountId = u.bank.id) =>
      tx(u, { type: 'EXPENSE', description, amount, date, accountId, categoryId: u.category('Moradia').id });

    await tx(u, { type: 'INCOME', description: 'Salário', amount: 300000, date: '2025-06-15', accountId: u.bank.id, categoryId: u.category('Salário').id });
    await exp('Aluguel', 200000, '2025-06-12');
    await exp('Luz atrasada', 15000, '2025-06-01'); // atrasada: entra hoje
    await exp('Muito antiga', 99999, '2025-01-01'); // fora da janela de 90 dias
    await exp('Depois do horizonte', 50000, '2025-09-01');
    // Compra no cartão (efetivada) → fatura de jun/2025 vence 27/06
    await tx(u, { type: 'EXPENSE', description: 'Mercado', amount: 40000, paid: true, date: '2025-06-05', accountId: u.card.id, categoryId: u.category('Alimentação').id });
    // Transferências pendentes entre contas líquidas e para o cartão não contam em dobro
    await tx(u, { type: 'TRANSFER', description: 'Reserva', amount: 10000, date: '2025-06-13', accountId: u.bank.id, destinationAccountId: u.savings.id });
    await tx(u, { type: 'TRANSFER', description: 'Pagar fatura', amount: 40000, date: '2025-06-25', accountId: u.bank.id, destinationAccountId: u.card.id });

    const f = await forecast(u.user.id, { days: 30, mode: 'scheduled' }, NOW);
    expect(f).toMatchObject({ from: '2025-06-10', to: '2025-07-10', days: 30, startingBalance: 150000, averages: null });
    expect(f.accounts.map((a) => a.name).sort()).toEqual(['Banco', 'Carteira', 'Poupança']);
    expect(f.daily).toHaveLength(31);

    expect(f.events.map((e) => [e.date, e.kind, e.description, e.amount, e.originalDate])).toEqual([
      ['2025-06-10', 'EXPENSE', 'Luz atrasada', -15000, '2025-06-01'],
      ['2025-06-12', 'EXPENSE', 'Aluguel', -200000, null],
      ['2025-06-15', 'INCOME', 'Salário', 300000, null],
      ['2025-06-27', 'CARD_STATEMENT', 'Fatura Nubank · junho/2025', -40000, null],
    ]);
    expect(f.events[3].statement).toEqual({ accountId: u.card.id, month: '2025-06' });

    const day = (d: string) => f.daily.find((x) => x.date === d)!;
    expect(day('2025-06-10').balance).toBe(135000);
    expect(day('2025-06-12')).toMatchObject({ balance: -65000, outflow: 200000 });
    expect(day('2025-06-15').balance).toBe(235000);
    expect(day('2025-06-27').balance).toBe(195000);
    expect(f.summary).toEqual({
      endBalance: 195000,
      totalIn: 300000,
      totalOut: 255000,
      lowest: { date: '2025-06-12', balance: -65000 },
      firstNegative: { date: '2025-06-12', balance: -65000 },
      overdueCount: 1,
    });
  });

  it('inclui parcelas futuras do cartão nas faturas seguintes', async () => {
    const u = await setup();
    await tx(u, {
      type: 'EXPENSE', description: 'TV', amount: 90000, date: '2025-06-05', accountId: u.card.id,
      categoryId: u.category('Compras').id, recurrence: { mode: 'INSTALLMENTS', count: 3 },
    });
    const f = await forecast(u.user.id, { days: 60, mode: 'scheduled' }, NOW);
    expect(f.events.filter((e) => e.kind === 'CARD_STATEMENT').map((e) => [e.date, e.amount])).toEqual([
      ['2025-06-27', -30000],
      ['2025-07-27', -30000],
    ]);
  });

  it('modo média soma o dia a dia dos últimos 90 dias (sem séries)', async () => {
    const u = await setup();
    // 90 dias antes de 10/06 = 12/03
    await tx(u, { type: 'INCOME', description: 'Freela', amount: 900000, paid: true, date: '2025-04-01', accountId: u.bank.id, categoryId: u.category('Freelance').id });
    await tx(u, { type: 'EXPENSE', description: 'Mercado', amount: 270000, paid: true, date: '2025-05-01', accountId: u.bank.id, categoryId: u.category('Alimentação').id });
    await tx(u, { type: 'EXPENSE', description: 'Muito antigo', amount: 500000, paid: true, date: '2025-02-01', accountId: u.bank.id, categoryId: u.category('Alimentação').id });
    await tx(u, {
      type: 'EXPENSE', description: 'Academia', amount: 9000, paid: true, date: '2025-04-05', accountId: u.bank.id,
      categoryId: u.category('Saúde').id, recurrence: { mode: 'REPEAT', count: 2 },
    }); // série: fora da média

    const f = await forecast(u.user.id, { days: 10, mode: 'average' }, NOW);
    expect(f.averages).toEqual({ dailyIncome: 10000, dailyExpense: 3000, windowDays: 90 });
    expect(f.daily[0].inflow).toBe(0); // hoje não recebe média
    expect(f.daily[1]).toMatchObject({ inflow: 10000, outflow: 3000 });
    // 10 dias de média (+R$ 70/dia) e a 2ª academia (05/05), criada pendente pela repetição, entra hoje como atrasada
    expect(f.summary.endBalance - f.startingBalance).toBe(10 * 7000 - 9000);
    expect(f.events).toEqual([expect.objectContaining({ description: 'Academia (2/2)', originalDate: '2025-05-05', amount: -9000 })]);
  });

  it('valida parâmetros pela API', async () => {
    const u = await setup();
    await request(app).get('/api/forecast?days=3').set(u.auth).expect(422);
    await request(app).get('/api/forecast?mode=x').set(u.auth).expect(422);
    const res = await request(app).get('/api/forecast').set(u.auth).expect(200);
    expect(res.body).toMatchObject({ days: 60, mode: 'scheduled', startingBalance: 150000 });
    expect(res.body.daily).toHaveLength(61);
  });
});
