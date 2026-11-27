import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';

async function setup() {
  const u = await createUser();
  const bank = await request(app).post('/api/accounts').set(u.auth).send({ name: 'Banco', initialBalance: 100000 });
  return { ...u, bank: bank.body as { id: string } };
}

describe('Lançamentos', () => {
  it('cria receita, despesa e transferência e atualiza saldos', async () => {
    const u = await setup();
    const post = (body: object) => request(app).post('/api/transactions').set(u.auth).send(body);

    await post({ type: 'INCOME', description: 'Salário', amount: 500000, date: '2026-03-05', accountId: u.bank.id, categoryId: u.category('Salário').id }).expect(201);
    await post({ type: 'EXPENSE', description: 'Aluguel', amount: 150000, date: '2026-03-10', accountId: u.bank.id, categoryId: u.category('Moradia').id }).expect(201);
    await post({ type: 'TRANSFER', description: 'Saque', amount: 20000, date: '2026-03-11', accountId: u.bank.id, destinationAccountId: u.wallet.id }).expect(201);
    // Pendente não afeta saldo
    await post({ type: 'EXPENSE', description: 'Futuro', amount: 99999, date: '2026-03-28', paid: false, accountId: u.bank.id, categoryId: u.category('Lazer').id }).expect(201);

    const accounts = await request(app).get('/api/accounts').set(u.auth);
    const balance = (id: string) => accounts.body.find((a: { id: string }) => a.id === id).balance;
    expect(balance(u.bank.id)).toBe(100000 + 500000 - 150000 - 20000);
    expect(balance(u.wallet.id)).toBe(20000);
  });

  it('valida regras de negócio', async () => {
    const u = await setup();
    const post = (body: object) => request(app).post('/api/transactions').set(u.auth).send(body);
    const base = { description: 'X', amount: 100, date: '2026-03-01', accountId: u.bank.id };

    // Despesa sem categoria
    await post({ ...base, type: 'EXPENSE' }).expect(422);
    // Categoria de receita em despesa
    const mismatch = await post({ ...base, type: 'EXPENSE', categoryId: u.category('Salário').id });
    expect(mismatch.body.error.code).toBe('CATEGORY_TYPE_MISMATCH');
    // Transferência para a mesma conta
    await post({ ...base, type: 'TRANSFER', destinationAccountId: u.bank.id }).expect(422);
    // Valor negativo / decimal
    await post({ ...base, type: 'INCOME', categoryId: u.category('Salário').id, amount: -5 }).expect(422);
    await post({ ...base, type: 'INCOME', categoryId: u.category('Salário').id, amount: 10.5 }).expect(422);
    // Conta de outro usuário
    const other = await createUser();
    const res = await post({ ...base, type: 'INCOME', categoryId: u.category('Salário').id, accountId: other.wallet.id });
    expect(res.body.error.code).toBe('INVALID_ACCOUNT');
  });

  it('cria parcelamento distribuindo centavos e remove a série', async () => {
    const u = await setup();
    const res = await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({
        type: 'EXPENSE',
        description: 'Notebook',
        amount: 100000,
        date: '2026-01-31',
        accountId: u.bank.id,
        categoryId: u.category('Compras').id,
        recurrence: { mode: 'INSTALLMENTS', count: 3 },
      })
      .expect(201);

    expect(res.body).toHaveLength(3);
    expect(res.body.map((t: { amount: number }) => t.amount)).toEqual([33334, 33333, 33333]);
    expect(res.body[0].description).toBe('Notebook (1/3)');
    // 31/jan + 1 mês = 28/fev (último dia)
    expect(res.body[1].date.slice(0, 10)).toBe('2026-02-28');
    expect(res.body[1].paid).toBe(false);

    const del = await request(app).delete(`/api/transactions/${res.body[0].id}?scope=series`).set(u.auth).expect(200);
    expect(del.body.deleted).toBe(3);
  });

  it('lista com filtros, paginação e resumo', async () => {
    const u = await setup();
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Assinatura', amount: 1000, date: '2026-05-01', accountId: u.bank.id, categoryId: u.category('Assinaturas').id, recurrence: { mode: 'REPEAT', count: 5 } })
      .expect(201);
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'INCOME', description: 'Bônus', amount: 5000, date: '2026-05-15', accountId: u.bank.id, categoryId: u.category('Salário').id })
      .expect(201);

    const page = await request(app).get('/api/transactions?pageSize=2&page=2').set(u.auth).expect(200);
    expect(page.body.meta).toMatchObject({ page: 2, pageSize: 2, total: 6, totalPages: 3 });
    expect(page.body.data).toHaveLength(2);

    const may = await request(app).get('/api/transactions?month=2026-05').set(u.auth);
    expect(may.body.meta.total).toBe(2);
    expect(may.body.summary).toEqual({ income: 5000, expense: 1000, balance: 4000 });

    const search = await request(app).get('/api/transactions?search=bôn').set(u.auth);
    expect(search.body.meta.total).toBe(1);

    const pending = await request(app).get('/api/transactions?paid=false').set(u.auth);
    expect(pending.body.meta.total).toBe(4);

    const sorted = await request(app).get('/api/transactions?sort=amount&order=asc').set(u.auth);
    expect(sorted.body.data[0].amount).toBe(1000);
  });

  it('atualiza e exporta CSV', async () => {
    const u = await setup();
    const [tx] = (
      await request(app)
        .post('/api/transactions')
        .set(u.auth)
        .send({ type: 'EXPENSE', description: '=cmd', amount: 1234, date: '2026-02-02', accountId: u.bank.id, categoryId: u.category('Lazer').id })
    ).body;

    const upd = await request(app).patch(`/api/transactions/${tx.id}`).set(u.auth).send({ paid: false, amount: 4321 }).expect(200);
    expect(upd.body).toMatchObject({ paid: false, amount: 4321 });

    // Mudar tipo para transferência exige destino
    await request(app).patch(`/api/transactions/${tx.id}`).set(u.auth).send({ type: 'TRANSFER' }).expect(422);

    const csv = await request(app).get('/api/transactions/export').set(u.auth).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain("'=cmd");
    // Valores negativos continuam numéricos (sem o prefixo de proteção)
    expect(csv.text).toContain(';-43,21;');
    expect(csv.text).not.toContain("'-43,21");
  });
});
