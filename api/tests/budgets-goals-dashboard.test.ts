import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';

describe('Orçamentos', () => {
  it('calcula gasto e percentual e copia para outro mês', async () => {
    const u = await createUser();
    const food = u.category('Alimentação').id;

    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: food, month: '2026-04', amount: 10000 }).expect(201);
    // Upsert atualiza o mesmo orçamento
    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: food, month: '2026-04', amount: 20000 }).expect(201);
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Mercado', amount: 5000, date: '2026-04-10', accountId: u.wallet.id, categoryId: food });

    const list = await request(app).get('/api/budgets?month=2026-04').set(u.auth).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ amount: 20000, spent: 5000, remaining: 15000, percentage: 25 });

    const copy = await request(app).post('/api/budgets/copy').set(u.auth).send({ from: '2026-04', to: '2026-05' }).expect(200);
    expect(copy.body.copied).toBe(1);
  });

  it('rejeita orçamento em categoria de receita e mês inválido', async () => {
    const u = await createUser();
    await request(app).post('/api/budgets').set(u.auth).send({ categoryId: u.category('Salário').id, month: '2026-04', amount: 100 }).expect(422);
    await request(app).get('/api/budgets?month=2026-13').set(u.auth).expect(422);
  });
});

describe('Metas', () => {
  it('cria, contribui, resgata e calcula progresso', async () => {
    const u = await createUser();
    const goal = await request(app).post('/api/goals').set(u.auth).send({ name: 'Viagem', targetAmount: 100000 }).expect(201);
    expect(goal.body.progress).toBe(0);

    const dep = await request(app).post(`/api/goals/${goal.body.id}/contribute`).set(u.auth).send({ amount: 25000 }).expect(200);
    expect(dep.body.progress).toBe(25);

    await request(app).post(`/api/goals/${goal.body.id}/contribute`).set(u.auth).send({ amount: -30000 }).expect(422);
    const done = await request(app).post(`/api/goals/${goal.body.id}/contribute`).set(u.auth).send({ amount: 75000 });
    expect(done.body.completed).toBe(true);

    await request(app).delete(`/api/goals/${goal.body.id}`).set(u.auth).expect(204);
  });
});

describe('Dashboard', () => {
  it('retorna visão geral do mês', async () => {
    const u = await createUser();
    const post = (body: object) =>
      request(app).post('/api/transactions').set(u.auth).send({ accountId: u.wallet.id, ...body }).expect(201);

    await post({ type: 'INCOME', description: 'Salário', amount: 300000, date: '2026-06-05', categoryId: u.category('Salário').id });
    await post({ type: 'EXPENSE', description: 'Mercado', amount: 50000, date: '2026-06-06', categoryId: u.category('Alimentação').id });
    await post({ type: 'EXPENSE', description: 'Uber', amount: 10000, date: '2026-06-07', categoryId: u.category('Transporte').id, paid: false });
    await post({ type: 'EXPENSE', description: 'Mês anterior', amount: 7000, date: '2026-05-20', categoryId: u.category('Lazer').id });

    const res = await request(app).get('/api/dashboard?month=2026-06').set(u.auth).expect(200);
    expect(res.body.current).toEqual({ income: 300000, expense: 60000, balance: 240000, pendingIncome: 0, pendingExpense: 10000 });
    expect(res.body.previous.expense).toBe(7000);
    expect(res.body.totalBalance).toBe(300000 - 50000 - 7000);
    expect(res.body.expensesByCategory[0]).toMatchObject({ name: 'Alimentação', amount: 50000 });
    expect(res.body.evolution).toHaveLength(6);
    expect(res.body.evolution.at(-1)).toMatchObject({ month: '2026-06', income: 300000, expense: 60000 });
    expect(res.body.upcomingTransactions).toHaveLength(1);
  });
});

describe('Perfil', () => {
  it('atualiza perfil e exclui conta com senha', async () => {
    const u = await createUser();
    const upd = await request(app).patch('/api/me').set(u.auth).send({ name: 'Novo Nome' }).expect(200);
    expect(upd.body.name).toBe('Novo Nome');
    await request(app).delete('/api/me').set(u.auth).send({ password: 'errada' }).expect(401);
    await request(app).delete('/api/me').set(u.auth).send({ password: u.password }).expect(204);
    await request(app).post('/api/auth/login').send({ email: u.email, password: u.password }).expect(401);
  });

  it('retorna 404 para rotas inexistentes', async () => {
    const u = await createUser();
    await request(app).get('/api/nao-existe').expect(401);
    const res = await request(app).get('/api/nao-existe').set(u.auth);
    expect(res.status).toBe(404);
  });
});
