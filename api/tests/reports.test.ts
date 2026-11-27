import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { annual } from '../src/modules/reports/reports.service.js';

type User = Awaited<ReturnType<typeof createUser>>;

async function tx(u: User, type: 'INCOME' | 'EXPENSE', category: string, amount: number, date: string, description = category) {
  await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ type, description, amount, date: `${date}T12:00:00.000Z`, accountId: u.wallet.id, categoryId: u.category(category).id })
    .expect(201);
}

async function seed(u: User) {
  // 2024
  await tx(u, 'INCOME', 'Salário', 400000, '2024-03-05');
  await tx(u, 'EXPENSE', 'Alimentação', 100000, '2024-03-10');
  // 2025
  await tx(u, 'INCOME', 'Salário', 500000, '2025-01-05');
  await tx(u, 'INCOME', 'Salário', 500000, '2025-02-05');
  await tx(u, 'EXPENSE', 'Alimentação', 60000, '2025-01-10', 'Mercado');
  await tx(u, 'EXPENSE', 'Alimentação', 90000, '2025-02-10', 'Mercado');
  await tx(u, 'EXPENSE', 'Moradia', 200000, '2025-02-15', 'Aluguel');
  await tx(u, 'EXPENSE', 'Lazer', 30000, '2025-12-31', 'Réveillon');
  // Transferência não entra em relatórios
  const bank = await request(app).post('/api/accounts').set(u.auth).send({ name: 'Banco' });
  await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ type: 'TRANSFER', description: 'Reserva', amount: 99999, date: '2025-02-20', accountId: u.wallet.id, destinationAccountId: bank.body.id })
    .expect(201);
}

describe('Relatórios', () => {
  it('gera o relatório anual com comparação ao ano anterior', async () => {
    const u = await createUser();
    await seed(u);
    const { body } = await request(app).get('/api/reports/annual?year=2025').set(u.auth).expect(200);

    expect(body.year).toBe(2025);
    expect(body.monthsCounted).toBe(12);
    expect(body.months).toHaveLength(12);
    expect(body.months[0]).toEqual({ month: '2025-01', income: 500000, expense: 60000, balance: 440000 });
    expect(body.months[1]).toEqual({ month: '2025-02', income: 500000, expense: 290000, balance: 210000 });
    expect(body.months[11]).toMatchObject({ month: '2025-12', expense: 30000 });

    expect(body.totals).toEqual({ income: 1000000, expense: 380000, balance: 620000, savingsRate: 62, averageMonthlyExpense: 31667 });
    expect(body.previous).toMatchObject({ year: 2024, income: 400000, expense: 100000, balance: 300000, savingsRate: 75 });
    expect(body.changes).toEqual({ income: 150, expense: 280, balance: 106.7 });
  });

  it('detalha categorias por mês, participação e variação', async () => {
    const u = await createUser();
    await seed(u);
    const { body } = await request(app).get('/api/reports/annual?year=2025').set(u.auth).expect(200);

    expect(body.categories.map((c: { name: string; type: string }) => `${c.type}:${c.name}`)).toEqual([
      'EXPENSE:Moradia',
      'EXPENSE:Alimentação',
      'EXPENSE:Lazer',
      'INCOME:Salário',
    ]);
    const food = body.categories.find((c: { name: string }) => c.name === 'Alimentação');
    expect(food).toMatchObject({ total: 150000, previousTotal: 100000, change: 50, share: 39.5, average: 12500 });
    expect(food.monthly.slice(0, 3)).toEqual([60000, 90000, 0]);

    expect(body.highlights).toMatchObject({
      bestMonth: { month: '2025-01', balance: 440000 },
      worstMonth: { month: '2025-12', balance: -30000 },
      topExpenseCategory: { name: 'Moradia', total: 200000 },
    });
    expect(body.highlights.topTransactions.map((t: { description: string }) => t.description)).toEqual(['Aluguel', 'Mercado', 'Mercado', 'Réveillon']);
  });

  it('usa os meses decorridos para a média do ano corrente', async () => {
    const u = await createUser();
    await seed(u);
    const report = await annual(u.user.id, 2025, new Date('2025-03-15T15:00:00Z'));
    expect(report.monthsCounted).toBe(3);
    expect(report.totals.averageMonthlyExpense).toBe(Math.round(380000 / 3));
  });

  it('compara dois meses e dois anos por categoria', async () => {
    const u = await createUser();
    await seed(u);
    const months = await request(app).get('/api/reports/compare?a=2025-01&b=2025-02').set(u.auth).expect(200);
    expect(months.body.a).toMatchObject({ period: '2025-01', income: 500000, expense: 60000 });
    expect(months.body.b).toMatchObject({ period: '2025-02', expense: 290000 });
    expect(months.body.changes.expense).toBe(383.3);
    expect(months.body.categories[0]).toMatchObject({ name: 'Moradia', a: 0, b: 200000, diff: 200000, change: null });
    expect(months.body.categories[1]).toMatchObject({ name: 'Alimentação', a: 60000, b: 90000, diff: 30000, change: 50 });

    const years = await request(app).get('/api/reports/compare?a=2024&b=2025').set(u.auth).expect(200);
    expect(years.body.a.income).toBe(400000);
    expect(years.body.b.income).toBe(1000000);
  });

  it('valida parâmetros e isola usuários', async () => {
    const u = await createUser();
    const other = await createUser();
    await seed(u);
    await request(app).get('/api/reports/compare?a=2025-01&b=2025').set(u.auth).expect(422);
    await request(app).get('/api/reports/compare?a=2025-13&b=2025-01').set(u.auth).expect(422);
    await request(app).get('/api/reports/annual?year=1999').set(u.auth).expect(422);

    const empty = await request(app).get('/api/reports/annual?year=2025').set(other.auth).expect(200);
    expect(empty.body.totals).toMatchObject({ income: 0, expense: 0, savingsRate: null });
    expect(empty.body.categories).toEqual([]);
    expect(empty.body.highlights.bestMonth).toBeNull();
  });
});
