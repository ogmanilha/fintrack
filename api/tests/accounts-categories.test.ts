import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';

describe('Contas', () => {
  it('CRUD completo com saldo calculado', async () => {
    const u = await createUser();
    const created = await request(app)
      .post('/api/accounts')
      .set(u.auth)
      .send({ name: 'Banco', type: 'CHECKING', initialBalance: 10000 })
      .expect(201);

    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Mercado', amount: 2500, date: '2026-01-10', accountId: created.body.id, categoryId: u.category('Alimentação').id })
      .expect(201);

    const got = await request(app).get(`/api/accounts/${created.body.id}`).set(u.auth).expect(200);
    expect(got.body.balance).toBe(7500);

    await request(app).patch(`/api/accounts/${created.body.id}`).set(u.auth).send({ archived: true }).expect(200);
    const list = await request(app).get('/api/accounts').set(u.auth);
    expect(list.body.find((a: { id: string }) => a.id === created.body.id)).toBeUndefined();
    const all = await request(app).get('/api/accounts?includeArchived=true').set(u.auth);
    expect(all.body.find((a: { id: string }) => a.id === created.body.id)).toBeDefined();

    await request(app).delete(`/api/accounts/${created.body.id}`).set(u.auth).expect(204);
    await request(app).get(`/api/accounts/${created.body.id}`).set(u.auth).expect(404);
  });

  it('isola dados entre usuários', async () => {
    const a = await createUser();
    const b = await createUser();
    await request(app).get(`/api/accounts/${a.wallet.id}`).set(b.auth).expect(404);
    await request(app).patch(`/api/accounts/${a.wallet.id}`).set(b.auth).send({ name: 'hack' }).expect(404);
    await request(app).delete(`/api/accounts/${a.wallet.id}`).set(b.auth).expect(404);
  });

  it('impede nome de conta duplicado', async () => {
    const u = await createUser();
    await request(app).post('/api/accounts').set(u.auth).send({ name: 'Carteira' }).expect(409);
  });
});

describe('Categorias', () => {
  it('cria, filtra, edita e remove', async () => {
    const u = await createUser();
    const c = await request(app)
      .post('/api/categories')
      .set(u.auth)
      .send({ name: 'Pets', type: 'EXPENSE', color: '#ff0000' })
      .expect(201);

    const incomes = await request(app).get('/api/categories?type=INCOME').set(u.auth);
    expect(incomes.body.every((x: { type: string }) => x.type === 'INCOME')).toBe(true);

    const upd = await request(app).patch(`/api/categories/${c.body.id}`).set(u.auth).send({ name: 'Animais' }).expect(200);
    expect(upd.body.name).toBe('Animais');

    await request(app).delete(`/api/categories/${c.body.id}`).set(u.auth).expect(204);
  });

  it('valida cor hexadecimal', async () => {
    const u = await createUser();
    await request(app).post('/api/categories').set(u.auth).send({ name: 'X', type: 'EXPENSE', color: 'red' }).expect(422);
  });
});
